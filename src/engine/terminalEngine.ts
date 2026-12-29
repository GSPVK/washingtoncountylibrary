import storyData from '../data/story.json';
import { CHRISTMAS_ASCII_ART } from './christmasArt';
import { NEW_YEAR_ASCII_FRAMES } from './newYearArt';
import { ROBOT_ASCII_ART_FIRST, ROBOT_ASCII_ART_SECOND } from './robotArt';
import { SIX_SEVEN_ASCII_FRAMES } from './sixSevenArt';
import {
  formatIostatHeader,
  formatVmstatHeader,
  runDmesgCommand,
  runLsofCommand,
  runNetstatCommand,
  runPstreeCommand,
  sampleIostatBlock,
  sampleVmstatRow,
} from './debianDiagnostics';
import { ElliotThought, getElliotThoughtForStage } from './elliotThoughts';
import { runIptablesCommand, runIptablesSaveCommand } from './firewallCommands';
import {
  formatIpAddr,
  formatIpRoute,
  getServerConfig,
  simulateTraceroute,
  verifySshCredentials,
} from './network';
import { parseCommand } from './parser';
import {
  formatPingHeader,
  parsePingArgs,
  PingLaunchSpec,
  resolvePingTarget,
} from './ping';
import {
  applyEnding,
  evaluatePostFilesystemChange,
  inspectFsocietyStatus,
  unlockAchievement,
} from './story';
import {
  buildStructuredHelpLines,
  runDfCommand,
  runDuCommand,
  runEnvCommand,
  runFileCommand,
  runFindCommand,
  runFreeCommand,
  runGrepCommand,
  runLessCommand,
  runMoreCommand,
  runNeofetch,
  runPsCommand,
  runStatCommand,
  runTopCommand,
  runUptimeCommand,
  runWhichCommand,
  runWhoOrWCommand,
} from './systemCommands';
import { runJournalctlCommand, runSystemctlCommand } from './systemd';
import {
  GameState,
  LiveMonitorSpec,
  LiveStreamSpec,
  PromptParts,
  ServerId,
  TerminalLine,
} from './types';
import {
  chmodNode,
  copyNode,
  getNodeDirect,
  getNodeWithTraversal,
  listDirectory,
  makeDir,
  normalizePath,
  openFileForEditor,
  readFileContent,
  removeNode,
  splitParentAndName,
  touchFile,
  writeFileContent,
} from './vfs';

// Bonus / Easter-egg commands are case-insensitive; preview cheats stay case-sensitive.
const FIXED_SOUNDPAD_PHRASE_FILES: Record<string, string> = {
  'уолтер': 'uolter-uberi_QD0Bjz4.mp3',
  'walter': 'uolter-uberi_QD0Bjz4.mp3',
  'hasta la vista': 'brave-french-soldier-hasta-la-vista-baby.mp3',
  'hasta la vista baby': 'brave-french-soldier-hasta-la-vista-baby.mp3',
  hastalavistababy: 'brave-french-soldier-hasta-la-vista-baby.mp3',
  hastalavista: 'brave-french-soldier-hasta-la-vista-baby.mp3',
  sus: 'among-us-role-reveal-sound-effect.mp3',
};

const BONUS_COMMAND_NAMES = new Set([
  'matrix',
  'fsociety',
  'hello',
  'love',
  'iddqd',
  'redwheelbarrow',
  'whiterose',
  'snow',
  'lights',
  'garland',
  'princest',
  'принцест',
  'christmas',
  'christmasu',
  'рождество',
  'bakamitai',
  'mrrobot',
  'robot',
  'elliot',
  'autism',
  'аутизм',
  'щперма',
  'awootism',
  '67',
  'sixseven',
  'zelda',
  'зельда',
  'triforce',
  'трифорс',
]);

export function formatUnixDate(date: Date = new Date()): string {
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  const pad = (n: number) => String(n).padStart(2, '0');
  let tz = 'UTC';
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' }).formatToParts(date);
    tz = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'UTC';
  } catch {
    tz = 'UTC';
  }
  return `${days[date.getDay()]} ${months[date.getMonth()]} ${String(date.getDate()).padStart(2, ' ')} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())} ${tz} ${date.getFullYear()}`;
}

let lineSeq = 0;
function mkLine(
  kind: TerminalLine['kind'],
  text: string,
  extra?: Partial<Pick<TerminalLine, 'prompt' | 'commandText'>>
): TerminalLine {
  lineSeq += 1;
  return { id: `ln-${Date.now()}-${lineSeq}`, kind, text, ...extra };
}

export function getPromptParts(state: GameState): PromptParts {
  if (state.pendingPrompt) {
    return {
      kind: 'password',
      label: state.pendingPrompt.promptLabel,
      serverId: state.activeServer,
    };
  }
  const server = getServerConfig(state.activeServer);
  const userObj = server.users[state.activeUser];
  const homeDir = userObj?.homeDir ?? `/home/${state.activeUser}`;
  const cwd = state.cwdByServer[state.activeServer];
  const displayCwd =
    cwd === homeDir
      ? '~'
      : cwd.startsWith(`${homeDir}/`)
        ? `~${cwd.slice(homeDir.length)}`
        : cwd;
  const symbol: '#' | '$' = state.activeUser === 'root' ? '#' : '$';
  return {
    kind: 'shell',
    user: state.activeUser,
    host: server.hostname,
    cwd: displayCwd,
    symbol,
    label: `${state.activeUser}@${server.hostname}:${displayCwd}${symbol}`,
    serverId: state.activeServer,
  };
}

export function getPromptString(state: GameState): string {
  return getPromptParts(state).label;
}

function recordClue(state: GameState, clueId: string): GameState {
  if (state.discoveredClues.includes(clueId)) return state;
  return {
    ...state,
    discoveredClues: [...state.discoveredClues, clueId],
  };
}

function expandWildcardArg(
  state: GameState,
  arg: string,
  effectiveUser: string
): string[] {
  if (!arg.includes('*')) return [arg];
  const server = getServerConfig(state.activeServer);
  const homeDir = server.users[effectiveUser]?.homeDir ?? `/home/${effectiveUser}`;
  const cwd = state.cwdByServer[state.activeServer];
  const abs = normalizePath(cwd, arg, homeDir);
  const { parentPath, name } = splitParentAndName(abs);
  if (name !== '*') return [arg];
  const root = state.filesystems[state.activeServer];
  const listed = listDirectory(
    root,
    parentPath,
    effectiveUser,
    { showAll: false, long: false },
    state.canonical.bonusUnlocked
  );
  if (!listed.ok || listed.entries.length === 0) return [arg];
  return listed.entries.map((entry) =>
    parentPath === '/' ? `/${entry}` : `${parentPath}/${entry}`
  );
}

function checkCanonicalUnlock(state: GameState): {
  nextState: GameState;
  bonusLines: TerminalLine[];
} {
  if (
    state.activeServer === 'BKUW300PS345672' &&
    !state.canonical.bonusUnlocked &&
    state.canonical.usedDirCommand &&
    state.canonical.visitedFsocietyDir &&
    state.canonical.readReadme &&
    state.canonical.inspectedDat
  ) {
    const nextState: GameState = {
      ...state,
      canonical: {
        ...state.canonical,
        bonusUnlocked: true,
      },
    };
    return {
      nextState: recordClue(nextState, 'canonical-bonus-unlocked'),
      bonusLines: [
        mkLine(
          'highlight',
          '[fsociety] Canonical sequence matched. Hidden fragment revealed: /root/fsociety/.hellofriend.log'
        ),
      ],
    };
  }
  return { nextState: state, bonusLines: [] };
}

export interface NanoLaunchSpec {
  filePath: string | null;
  initialContent: string;
  isNewFile: boolean;
  effectiveUser: string;
}

export interface CommandResult {
  nextState: GameState;
  clearTerminal?: boolean;
  startEcorpTransition?: boolean;
  closeConsole?: boolean;
  openNano?: NanoLaunchSpec;
  openElliotThought?: ElliotThought;
  startPing?: PingLaunchSpec;
  openHtop?: boolean;
  openMonitor?: LiveMonitorSpec;
  startStream?: LiveStreamSpec;
  /** Start the timed `apt-get install feelings` joke sequence in the UI */
  startFeelingsInstall?: boolean;
  /** Cheat preview: show a random achievement toast without unlocking/archiving it */
  cheatPreviewAchievement?: boolean;
  /** Cheat preview: show a random ending dialog without recording it in game state */
  cheatPreviewEnding?: boolean;
  /** Play a random sound from assets/soundpad in the UI */
  playSoundpad?: boolean;
  /** Play a specific sound file from assets/soundpad in the UI */
  playSoundpadFile?: string;
}

export interface FeelingsInstallLine {
  text: string;
  kind: 'output' | 'error';
  delayMs: number;
}

// Delays are time gaps BEFORE each line appears; they mimic real apt-get/dpkg pacing.
export const FEELINGS_INSTALL_OUTPUT: FeelingsInstallLine[] = [
  // apt-get reads package indices and resolves dependencies
  { text: 'Reading package lists... Done', kind: 'output', delayMs: 950 },
  { text: 'Building dependency tree... Done', kind: 'output', delayMs: 700 },
  { text: 'The following NEW packages will be installed:', kind: 'output', delayMs: 420 },
  { text: '  feelings (v1.04) empathy vulnerability', kind: 'output', delayMs: 380 },
  { text: '0 upgraded, 3 newly installed, 0 to remove.', kind: 'output', delayMs: 360 },
  { text: 'Need to get 404 kB of archives.', kind: 'output', delayMs: 520 },
  // unpacking takes the longest, like a real dpkg unpack / pre-install step
  { text: 'Unpacking feelings (1.04) ...', kind: 'output', delayMs: 850 },
  {
    text: 'dpkg: error processing archive feelings_1.04.deb (--unpack):',
    kind: 'error',
    delayMs: 3600,
  },
  {
    text: " Dependency conflict: 'feelings' breaks 'robot-kernel-shield' (version 5.09).",
    kind: 'error',
    delayMs: 650,
  },
  {
    text: " Removing 'feelings' to prevent fatal system panic...",
    kind: 'error',
    delayMs: 1250,
  },
  { text: 'Errors were encountered while processing:', kind: 'error', delayMs: 600 },
  { text: ' feelings_1.04.deb', kind: 'error', delayMs: 480 },
  {
    text: 'E: Sub-process /usr/bin/dpkg returned an error code (1)',
    kind: 'error',
    delayMs: 700,
  },
];

function executeParsedCommand(
  state: GameState,
  rawCommand: string,
  bypassSudoCheck = false,
  skipWhatisitConfirm = false
): CommandResult {
  const parsed = parseCommand(rawCommand);
  if (!parsed) {
    return { nextState: state };
  }
  const lowerCommandName = parsed.command.toLowerCase();
  if (BONUS_COMMAND_NAMES.has(lowerCommandName)) {
    parsed.command = lowerCommandName;
  }

  let nextState: GameState = { ...state };
  const server = getServerConfig(nextState.activeServer);
  const root = nextState.filesystems[nextState.activeServer];
  const cwd = nextState.cwdByServer[nextState.activeServer];
  const currentUserObj = server.users[nextState.activeUser];
  const userHome = currentUserObj?.homeDir ?? `/home/${nextState.activeUser}`;

  const outputLines: TerminalLine[] = [];
  const pushOut = (text: string, kind: TerminalLine['kind'] = 'output') => {
    outputLines.push(mkLine(kind, text));
  };

  // Case-insensitive Russian phrase Easter eggs (punctuation and extra spaces are ignored).
  const normalizedPhrase = parsed.raw
    .trim()
    .toLowerCase()
    .replace(/[?,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (
    normalizedPhrase === '2027' ||
    normalizedPhrase === 'newyear' ||
    normalizedPhrase === 'new year'
  ) {
    pushOut(NEW_YEAR_ASCII_FRAMES[0], 'newyear');
    return {
      nextState: {
        ...nextState,
        terminalLines: [...nextState.terminalLines, ...outputLines],
      },
    };
  }
  const fixedSoundpadFile = FIXED_SOUNDPAD_PHRASE_FILES[normalizedPhrase];
  if (fixedSoundpadFile) {
    return {
      nextState: {
        ...nextState,
        terminalLines: [...nextState.terminalLines, ...outputLines],
      },
      playSoundpadFile: fixedSoundpadFile,
    };
  }
  if (normalizedPhrase === 'записки нет') {
    pushOut('пиписки нет', 'highlight');
    nextState = unlockAchievement(nextState, 'ach-no-achievement');
    return {
      nextState: {
        ...nextState,
        terminalLines: [...nextState.terminalLines, ...outputLines],
      },
    };
  }
  if (normalizedPhrase === 'ну что спать') {
    pushOut('zzzzzz', 'highlight');
    nextState = unlockAchievement(nextState, 'ach-oyasumi-pahom');
    return {
      nextState: {
        ...nextState,
        terminalLines: [...nextState.terminalLines, ...outputLines],
      },
    };
  }

  // Handle sudo privilege escalation
  let effectiveUser = nextState.activeUser;
  if (parsed.isSudo) {
    // Easter egg: gspvk is not in sudoers, except for the joke `install feelings` package.
    const isGspvkFeelingsSudo =
      nextState.activeUser === 'gspvk' &&
      (parsed.command === 'apt-get' || parsed.command === 'apt') &&
      parsed.args.some((arg) => {
        const lower = arg.toLowerCase();
        return lower === 'install' || lower === 'reinstall';
      }) &&
      parsed.args.some((arg) => arg.toLowerCase() === 'feelings');
    if (!currentUserObj?.canSudo && !isGspvkFeelingsSudo) {
      pushOut(`${nextState.activeUser} is not in the sudoers file. This incident will be reported.`, 'error');
      return {
        nextState: {
          ...nextState,
          terminalLines: [...nextState.terminalLines, ...outputLines],
        },
      };
    }
    const alreadyAuthed =
      nextState.activeUser === 'root' ||
      isGspvkFeelingsSudo ||
      bypassSudoCheck ||
      Boolean(nextState.sudoAuthenticatedServers[nextState.activeServer]);

    if (!alreadyAuthed) {
      return {
        nextState: {
          ...nextState,
          pendingPrompt: {
            type: 'sudo-password',
            targetUser: nextState.activeUser,
            pendingCommand: rawCommand,
            promptLabel: `[sudo] password for ${nextState.activeUser}:`,
          },
        },
      };
    }
    effectiveUser = 'root';
    if (parsed.command === 'su' || parsed.command === '-i') {
      nextState = {
        ...nextState,
        activeUser: 'root',
        cwdByServer: {
          ...nextState.cwdByServer,
          [nextState.activeServer]: cwd,
        },
      };
      return { nextState };
    }
  }

  if (parsed.command === 'sudo' && parsed.args.length === 0) {
    pushOut('usage: sudo <command>');
    return {
      nextState: {
        ...nextState,
        terminalLines: [...nextState.terminalLines, ...outputLines],
      },
    };
  }

  const effectiveHome = server.users[effectiveUser]?.homeDir ?? userHome;

  // Linux-style confirmation before opening gspvk's secret command list.
  const WHATISIT_PATH = '/home/gspvk/whatisit.txt';
  const WHATISIT_READ_COMMANDS = new Set([
    'cat',
    'head',
    'tail',
    'less',
    'more',
    'nano',
    'grep',
  ]);
  if (
    !skipWhatisitConfirm &&
    nextState.activeServer === 'LIB-WEB-01' &&
    WHATISIT_READ_COMMANDS.has(parsed.command)
  ) {
    const nonFlagArgs = parsed.args.filter((arg) => !arg.startsWith('-'));
    const candidateArgs =
      parsed.command === 'grep' ? nonFlagArgs.slice(1) : nonFlagArgs;
    const targetsWhatisit = candidateArgs.some((arg) => {
      const abs = normalizePath(cwd, arg, effectiveHome);
      if (abs !== WHATISIT_PATH) return false;
      const lookup = getNodeWithTraversal(
        root,
        abs,
        effectiveUser,
        nextState.canonical.bonusUnlocked
      );
      return Boolean(lookup.node);
    });
    if (targetsWhatisit) {
      pushOut(
        'whatisit.txt contains secret terminal commands. Try guessing them yourself first.',
        'system'
      );
      return {
        nextState: {
          ...nextState,
          terminalLines: [...nextState.terminalLines, ...outputLines],
          pendingPrompt: {
            type: 'whatisit-confirm',
            targetUser: nextState.activeUser,
            pendingCommand: rawCommand,
            promptLabel: 'Open whatisit.txt? [y/n]',
          },
        },
      };
    }
  }

  switch (parsed.command) {
    case 'help': {
      buildStructuredHelpLines().forEach((line) => pushOut(line.text, line.kind));
      break;
    }

    case 'clear': {
      return {
        nextState: {
          ...nextState,
          terminalLines: [],
        },
        clearTerminal: true,
      };
    }

    case 'whoami': {
      pushOut(effectiveUser);
      break;
    }

    case 'id': {
      const uid = server.users[effectiveUser]?.uid ?? 1000;
      pushOut(`uid=${uid}(${effectiveUser}) gid=${uid}(${effectiveUser}) groups=${uid}(${effectiveUser})`);
      break;
    }

    case 'hostname': {
      pushOut(server.hostname);
      break;
    }

    case 'pwd': {
      pushOut(cwd);
      break;
    }

    case 'date': {
      pushOut(formatUnixDate());
      break;
    }

    case 'uname': {
      const flag = parsed.args[0];
      if (flag === '-a') {
        pushOut(server.kernel);
      } else if (flag === '-r') {
        pushOut(
          server.hardware?.kernelRelease ??
            (server.id === 'LIB-WEB-01' ? '2.6.26-2-686' : '2.6.26-2-amd64')
        );
      } else if (flag === '-m') {
        pushOut(server.arch);
      } else if (flag === '-n') {
        pushOut(server.hostname);
      } else {
        pushOut('Linux');
      }
      break;
    }

    case 'neofetch': {
      const res = runNeofetch(nextState, effectiveUser);
      res.lines.forEach((l) => pushOut(l.text, l.kind));
      break;
    }

    case 'systemctl': {
      const res = runSystemctlCommand(nextState, parsed.args, effectiveUser);
      nextState = res.nextState;
      res.lines.forEach((l) => pushOut(l.text, l.kind));
      break;
    }

    case 'journalctl': {
      const res = runJournalctlCommand(nextState, parsed.args);
      nextState = res.nextState;
      res.lines.forEach((l) => pushOut(l.text, l.kind));
      break;
    }

    case 'ps': {
      runPsCommand(nextState, parsed.args, effectiveUser).lines.forEach((l) =>
        pushOut(l.text, l.kind)
      );
      const psFlags = parsed.args.join(' ');
      if (
        nextState.activeServer === 'BKUW300PS345672' &&
        (psFlags.includes('aux') || psFlags.includes('-ef') || psFlags.includes('-e') || psFlags.includes('-a'))
      ) {
        nextState = recordClue(nextState, 'elliot-ps-root');
      }
      break;
    }

    case 'astsu':
    case 'astu': {
      if (nextState.activeServer !== 'BKUW300PS345672') {
        pushOut(`-bash: ${parsed.command}: command not found`, 'error');
        break;
      }
      const astsuArgs = parsed.args.map((arg) => arg.toLowerCase());
      if (astsuArgs.includes('-info') || astsuArgs.includes('-backup')) {
        const node = server.id;
        [
          `server: ${node}`,
          `status: Online [IDLE / TRAFFIC REROUTED TO ${node}]`,
          'server:',
          'server: default gateway:',
          'server: domain: EVDBUSRG32U',
          'server: DNS: 45.85.123.10; 45.85.124.10; 45.85.125.10',
          'server: DNS gateway: 145.23.12.11',
          `bkup: ${node}`,
        ].forEach((line) => pushOut(line));
        nextState = recordClue(nextState, 'elliot-astsu-info');
        break;
      }
      if (astsuArgs.includes('-ls')) {
        const targetPath = parsed.args.find((arg) => !arg.startsWith('-'));
        const normalizedTarget = targetPath?.replace(/^\.\//, '');
        if (normalizedTarget && !/(^|\/)root\/fsociety\/?$/.test(normalizedTarget)) {
          pushOut(`astsu: no archived listing for ${targetPath}`, 'error');
          break;
        }
        [
          'drwxr-xr-x 2 ER280652 root 4096 May 09 02:14 .',
          'drwx------ 4 root     root 4096 May 09 01:50 ..',
          '-rw------- 1 ER280652 root 8492 May 09 02:14 fsociety00.dat',
          '-rw------- 1 ER280652 root   82 May 09 02:14 readme.txt',
        ].forEach((line) => pushOut(line));
        nextState = {
          ...nextState,
          canonical: { ...nextState.canonical, visitedFsocietyDir: true },
        };
        nextState = recordClue(nextState, 'cs30-fsociety-dir');
        break;
      }
      pushOut(
        `Usage: ${parsed.command} -info [-backup -short] | ${parsed.command} -ls ./root/fsociety/ -a`,
        'error'
      );
      break;
    }

    case 'dmesg': {
      runDmesgCommand(nextState).forEach((l) => pushOut(l));
      break;
    }

    case 'netstat': {
      runNetstatCommand(nextState, parsed.args).forEach((l) => pushOut(l));
      break;
    }

    case 'iptables': {
      runIptablesCommand(nextState, parsed.args).lines.forEach((l) =>
        pushOut(l.text, l.kind)
      );
      nextState = unlockAchievement(nextState, 'ach-network-enjoyer');
      break;
    }

    case 'iptables-save': {
      runIptablesSaveCommand(nextState, parsed.args).lines.forEach((l) =>
        pushOut(l.text, l.kind)
      );
      nextState = unlockAchievement(nextState, 'ach-network-enjoyer');
      break;
    }

    case 'lsof': {
      runLsofCommand(nextState, parsed.args, effectiveUser).forEach((l) => pushOut(l));
      break;
    }

    case 'pstree': {
      runPstreeCommand(nextState, parsed.args, effectiveUser).forEach((l) => pushOut(l));
      break;
    }

    case 'vmstat': {
      const nums = parsed.args.filter((a) => !a.startsWith('-'));
      const delaySec = nums[0] !== undefined ? Number(nums[0]) : 1;
      const countVal = nums[1] !== undefined ? Number(nums[1]) : null;
      if (!Number.isFinite(delaySec) || delaySec <= 0) {
        pushOut(`vmstat: invalid delay '${nums[0]}'`, 'error');
        break;
      }
      if (countVal !== null && (!Number.isInteger(countVal) || countVal <= 0)) {
        pushOut(`vmstat: invalid count '${nums[1]}'`, 'error');
        break;
      }
      formatVmstatHeader().forEach((l) => pushOut(l));
      pushOut(sampleVmstatRow(nextState, 0));
      if (countVal === 1) {
        break;
      }
      return {
        nextState: {
          ...nextState,
          terminalLines: [...nextState.terminalLines, ...outputLines],
        },
        startStream: {
          kind: 'vmstat',
          intervalMs: Math.min(60, Math.max(1, delaySec)) * 1000,
          count: countVal,
        },
      };
    }

    case 'iostat': {
      const nums = parsed.args.filter((a) => !a.startsWith('-'));
      const delaySec = nums[0] !== undefined ? Number(nums[0]) : 2;
      const countVal = nums[1] !== undefined ? Number(nums[1]) : null;
      if (!Number.isFinite(delaySec) || delaySec <= 0) {
        pushOut(`iostat: invalid delay '${nums[0]}'`, 'error');
        break;
      }
      if (countVal !== null && (!Number.isInteger(countVal) || countVal <= 0)) {
        pushOut(`iostat: invalid count '${nums[1]}'`, 'error');
        break;
      }
      formatIostatHeader(nextState).forEach((l) => pushOut(l));
      sampleIostatBlock(nextState, 0).forEach((l) => pushOut(l));
      if (countVal === 1) {
        break;
      }
      return {
        nextState: {
          ...nextState,
          terminalLines: [...nextState.terminalLines, ...outputLines],
        },
        startStream: {
          kind: 'iostat',
          intervalMs: Math.min(60, Math.max(1, delaySec)) * 1000,
          count: countVal,
        },
      };
    }

    case 'top': {
      nextState = unlockAchievement(nextState, 'ach-task-manager');
      const isBatch = parsed.args.some(
        (a) => a === '-b' || a.startsWith('-b') || a === '-n' || a.startsWith('-n')
      );
      if (isBatch) {
        runTopCommand(nextState, effectiveUser).lines.forEach((l) => pushOut(l.text, l.kind));
        break;
      }
      return {
        nextState: {
          ...nextState,
          terminalLines: [...nextState.terminalLines, ...outputLines],
        },
        openMonitor: { mode: 'top' },
      };
    }

    case 'iftop': {
      nextState = unlockAchievement(nextState, 'ach-task-manager');
      return {
        nextState: {
          ...nextState,
          terminalLines: [...nextState.terminalLines, ...outputLines],
        },
        openMonitor: { mode: 'iftop' },
      };
    }

    case 'nload': {
      nextState = unlockAchievement(nextState, 'ach-task-manager');
      return {
        nextState: {
          ...nextState,
          terminalLines: [...nextState.terminalLines, ...outputLines],
        },
        openMonitor: { mode: 'nload' },
      };
    }

    case 'watch': {
      let intervalSec = 2;
      const cmdParts: string[] = [];
      for (let i = 0; i < parsed.args.length; i += 1) {
        const arg = parsed.args[i];
        if (arg === '-n' && i + 1 < parsed.args.length) {
          const parsedInt = Number(parsed.args[i + 1]);
          if (!Number.isFinite(parsedInt) || parsedInt <= 0) {
            pushOut(`watch: invalid interval '${parsed.args[i + 1]}'`, 'error');
            intervalSec = -1;
            break;
          }
          intervalSec = Math.min(60, Math.max(1, parsedInt));
          i += 1;
        } else if (arg.startsWith('-n=')) {
          const parsedInt = Number(arg.slice(3));
          if (!Number.isFinite(parsedInt) || parsedInt <= 0) {
            pushOut(`watch: invalid interval '${arg.slice(3)}'`, 'error');
            intervalSec = -1;
            break;
          }
          intervalSec = Math.min(60, Math.max(1, parsedInt));
        } else if (/^-n\d+(\.\d+)?$/.test(arg)) {
          intervalSec = Math.min(60, Math.max(1, Number(arg.slice(2))));
        } else {
          cmdParts.push(arg);
        }
      }
      if (intervalSec < 0) break;
      const watchCmd = cmdParts.join(' ').trim();
      if (!watchCmd) {
        pushOut('Usage: watch [-n seconds] <command>', 'error');
        break;
      }
      const subParsed = parseCommand(watchCmd);
      const blockedWatch = new Set([
        'watch',
        'top',
        'htop',
        'nano',
        'iftop',
        'nload',
        'ping',
        'vmstat',
        'iostat',
        'ssh',
        'su',
        'clear',
        'exit',
        'logout',
        'leave',
      ]);
      if (
        subParsed &&
        (blockedWatch.has(subParsed.command) ||
          (subParsed.command === 'tail' && subParsed.args.some((a) => a.startsWith('-') && a.includes('f'))))
      ) {
        pushOut(`watch: interactive or streaming command '${subParsed.command}' is not supported inside watch`, 'error');
        break;
      }
      return {
        nextState: {
          ...nextState,
          terminalLines: [...nextState.terminalLines, ...outputLines],
        },
        openMonitor: {
          mode: 'watch',
          command: watchCmd,
          intervalSec,
        },
      };
    }

    case 'htop': {
      nextState = unlockAchievement(nextState, 'ach-task-manager');
      return {
        nextState: {
          ...nextState,
          terminalLines: [...nextState.terminalLines, ...outputLines],
        },
        openHtop: true,
      };
    }

    case 'df': {
      runDfCommand(nextState, parsed.args).lines.forEach((l) => pushOut(l.text, l.kind));
      break;
    }

    case 'free': {
      runFreeCommand(nextState, parsed.args).lines.forEach((l) => pushOut(l.text, l.kind));
      break;
    }

    case 'du': {
      runDuCommand(nextState, parsed.args, effectiveUser, effectiveHome).lines.forEach((l) =>
        pushOut(l.text, l.kind)
      );
      break;
    }

    case 'uptime': {
      runUptimeCommand(nextState).lines.forEach((l) => pushOut(l.text, l.kind));
      break;
    }

    case 'who':
    case 'w': {
      runWhoOrWCommand(nextState, parsed.command, effectiveUser).lines.forEach((l) =>
        pushOut(l.text, l.kind)
      );
      break;
    }

    case 'env':
    case 'printenv': {
      runEnvCommand(nextState, parsed.command, parsed.args, effectiveUser, effectiveHome).lines.forEach(
        (l) => pushOut(l.text, l.kind)
      );
      break;
    }

    case 'which': {
      runWhichCommand(parsed.args).lines.forEach((l) => pushOut(l.text, l.kind));
      break;
    }

    case 'file': {
      runFileCommand(nextState, parsed.args, effectiveUser, effectiveHome).lines.forEach((l) =>
        pushOut(l.text, l.kind)
      );
      break;
    }

    case 'stat': {
      runStatCommand(nextState, parsed.args, effectiveUser, effectiveHome).lines.forEach((l) =>
        pushOut(l.text, l.kind)
      );
      break;
    }

    case 'find': {
      runFindCommand(nextState, parsed.args, effectiveUser, effectiveHome).lines.forEach((l) =>
        pushOut(l.text, l.kind)
      );
      break;
    }

    case 'grep': {
      const res = runGrepCommand(nextState, parsed.args, effectiveUser, effectiveHome);
      res.lines.forEach((l) => pushOut(l.text, l.kind));
      (res.clueIds ?? []).forEach((cid) => {
        nextState = recordClue(nextState, cid);
      });
      if (res.readReadme) {
        nextState = { ...nextState, canonical: { ...nextState.canonical, readReadme: true } };
      }
      if (res.inspectedDat) {
        nextState = { ...nextState, canonical: { ...nextState.canonical, inspectedDat: true } };
      }
      break;
    }

    case 'less':
    case 'more': {
      const res =
        parsed.command === 'more'
          ? runMoreCommand(nextState, parsed.args, effectiveUser, effectiveHome)
          : runLessCommand(nextState, parsed.args, effectiveUser, effectiveHome);
      res.lines.forEach((l) => pushOut(l.text, l.kind));
      (res.clueIds ?? []).forEach((cid) => {
        nextState = recordClue(nextState, cid);
      });
      if (res.readReadme) {
        nextState = { ...nextState, canonical: { ...nextState.canonical, readReadme: true } };
      }
      if (res.inspectedDat) {
        nextState = { ...nextState, canonical: { ...nextState.canonical, inspectedDat: true } };
      }
      break;
    }

    case 'history': {
      nextState.commandHistory.forEach((cmd, idx) => {
        pushOut(`${String(idx + 1).padStart(4, ' ')}  ${cmd}`);
      });
      break;
    }

    case 'ls': {
      let showAll = false;
      let long = false;
      const targets: string[] = [];
      for (const arg of parsed.args) {
        if (arg.startsWith('-') && arg.length > 1) {
          if (arg.includes('a')) showAll = true;
          if (arg.includes('l')) long = true;
        } else {
          targets.push(arg);
        }
      }
      const paths = targets.length > 0 ? targets : [cwd];
      for (const target of paths) {
        const abs = normalizePath(cwd, target, effectiveHome);
        if (abs === '/root/fsociety' && nextState.activeServer === 'BKUW300PS345672') {
          const check = getNodeWithTraversal(root, abs, effectiveUser, nextState.canonical.bonusUnlocked);
          if (!check.error) {
            nextState = {
              ...nextState,
              canonical: { ...nextState.canonical, visitedFsocietyDir: true },
            };
            nextState = recordClue(nextState, 'cs30-fsociety-dir');
          }
        }
        const res = listDirectory(
          root,
          abs,
          effectiveUser,
          { showAll, long },
          nextState.canonical.bonusUnlocked
        );
        if (!res.ok) {
          pushOut(res.error, 'error');
        } else {
          if (paths.length > 1) pushOut(`${target}:`);
          res.lines.forEach((l) => pushOut(l));
        }
      }
      break;
    }

    case 'cd': {
      const target = parsed.args[0] ?? '~';
      const abs = normalizePath(cwd, target, effectiveHome);
      const lookup = getNodeWithTraversal(
        root,
        abs,
        effectiveUser,
        nextState.canonical.bonusUnlocked
      );
      if (lookup.error === 'EACCES') {
        pushOut(`-bash: cd: ${target}: Permission denied`, 'error');
      } else if (lookup.error === 'ENOENT' || !lookup.node) {
        pushOut(`-bash: cd: ${target}: No such file or directory`, 'error');
      } else if (lookup.node.type !== 'dir') {
        pushOut(`-bash: cd: ${target}: Not a directory`, 'error');
      } else {
        nextState = {
          ...nextState,
          cwdByServer: {
            ...nextState.cwdByServer,
            [nextState.activeServer]: abs,
          },
        };
        if (abs === '/root/fsociety' && nextState.activeServer === 'BKUW300PS345672') {
          nextState = {
            ...nextState,
            canonical: { ...nextState.canonical, visitedFsocietyDir: true },
          };
          nextState = recordClue(nextState, 'cs30-fsociety-dir');
        }
      }
      break;
    }

    case 'cat':
    case 'head':
    case 'tail': {
      const followMode =
        parsed.command === 'tail' &&
        parsed.args.some((a) => a.startsWith('-') && a.length > 1 && a.includes('f'));
      const fileArgs = parsed.args.filter((a) => !a.startsWith('-'));
      if (fileArgs.length === 0) {
        pushOut(`${parsed.command}: missing file operand`, 'error');
        break;
      }
      let followAbsPath: string | null = null;
      for (const target of fileArgs) {
        const abs = normalizePath(cwd, target, effectiveHome);
        const res = readFileContent(
          root,
          abs,
          effectiveUser,
          nextState.canonical.bonusUnlocked
        );
        if (!res.ok) {
          pushOut(res.error, 'error');
        } else {
          let lines = res.content.replace(/\n$/, '').split('\n');
          if (parsed.command === 'head') lines = lines.slice(0, 10);
          if (parsed.command === 'tail') lines = lines.slice(-10);
          lines.forEach((l) => pushOut(l));
          if (followMode) {
            followAbsPath = abs;
          }

          // Track key ARG clues
          if (abs === '/etc/hosts' || abs === '/etc/network/interfaces') {
            nextState = recordClue(nextState, 'lib-network-hosts');
          }
          if (abs === '/opt/library/backup.conf') {
            nextState = recordClue(nextState, 'lib-backup-conf');
          }
          if (abs === '/opt/library/ecorp_relay.cred' || abs === '/var/log/wcpl-sync.log') {
            nextState = recordClue(nextState, 'lib-ssh-creds');
          }
          if (abs === '/var/log/auth.log' || abs === '/var/log/syslog') {
            nextState = recordClue(nextState, 'lib-logs');
          }
          if (
            nextState.activeServer === 'BKUW300PS345672' &&
            abs === '/root/fsociety/readme.txt'
          ) {
            nextState = {
              ...nextState,
              canonical: { ...nextState.canonical, readReadme: true },
            };
            nextState = recordClue(nextState, 'cs30-readme');
          }
          if (
            nextState.activeServer === 'BKUW300PS345672' &&
            abs === '/root/fsociety/fsociety00.dat'
          ) {
            nextState = {
              ...nextState,
              canonical: { ...nextState.canonical, inspectedDat: true },
            };
            nextState = recordClue(nextState, 'cs30-dat');
          }
        }
      }
      if (followMode && followAbsPath) {
        let updated: GameState = {
          ...nextState,
          terminalLines: [...nextState.terminalLines, ...outputLines],
        };
        const canonicalCheck = checkCanonicalUnlock(updated);
        updated = canonicalCheck.nextState;
        if (canonicalCheck.bonusLines.length > 0) {
          updated = {
            ...updated,
            terminalLines: [...updated.terminalLines, ...canonicalCheck.bonusLines],
          };
        }
        return {
          nextState: updated,
          startStream: {
            kind: 'tail-f',
            absPath: followAbsPath,
          },
        };
      }
      break;
    }

    case 'chmod': {
      if (parsed.args.length < 2) {
        pushOut('chmod: missing operand', 'error');
        break;
      }
      const [modeSpec, ...targets] = parsed.args;
      let currentRoot = root;
      for (const target of targets) {
        const abs = normalizePath(cwd, target, effectiveHome);
        const res = chmodNode(
          currentRoot,
          abs,
          modeSpec,
          effectiveUser,
          nextState.canonical.bonusUnlocked
        );
        if (!res.ok) {
          pushOut(res.error, 'error');
        } else {
          currentRoot = res.nextRoot;
        }
      }
      nextState = {
        ...nextState,
        filesystems: {
          ...nextState.filesystems,
          [nextState.activeServer]: currentRoot,
        },
      };
      break;
    }

    case 'mkdir': {
      let recursive = false;
      const targets: string[] = [];
      for (const arg of parsed.args) {
        if (arg === '-p') recursive = true;
        else targets.push(arg);
      }
      if (targets.length === 0) {
        pushOut('mkdir: missing operand', 'error');
        break;
      }
      let currentRoot = root;
      for (const target of targets) {
        const abs = normalizePath(cwd, target, effectiveHome);
        const res = makeDir(currentRoot, abs, effectiveUser, recursive);
        if (!res.ok) {
          pushOut(res.error, 'error');
        } else {
          currentRoot = res.nextRoot;
        }
      }
      nextState = {
        ...nextState,
        filesystems: {
          ...nextState.filesystems,
          [nextState.activeServer]: currentRoot,
        },
      };
      break;
    }

    case 'nano': {
      const target = parsed.args[0];
      if (!target) {
        const home = effectiveHome;
        // Unnamed buffer still requires knowing cwd when saving; open interactive nano directly
        void home;
        return {
          nextState: {
            ...nextState,
            terminalLines: [...nextState.terminalLines, ...outputLines],
          },
          openNano: {
            filePath: null,
            initialContent: '',
            isNewFile: true,
            effectiveUser,
          },
        };
      }
      const abs = normalizePath(cwd, target, effectiveHome);
      const res = openFileForEditor(
        root,
        abs,
        effectiveUser,
        nextState.canonical.bonusUnlocked
      );
      if (!res.ok) {
        pushOut(res.error, 'error');
        break;
      }
      if (
        !res.isNewFile &&
        nextState.activeServer === 'BKUW300PS345672' &&
        abs === '/root/fsociety/readme.txt'
      ) {
        nextState = {
          ...nextState,
          canonical: { ...nextState.canonical, readReadme: true },
        };
        nextState = recordClue(nextState, 'cs30-readme');
      }
      if (
        !res.isNewFile &&
        nextState.activeServer === 'BKUW300PS345672' &&
        abs === '/root/fsociety/fsociety00.dat'
      ) {
        nextState = {
          ...nextState,
          canonical: { ...nextState.canonical, inspectedDat: true },
        };
        nextState = recordClue(nextState, 'cs30-dat');
      }
      let updatedState: GameState = {
        ...nextState,
        terminalLines: [...nextState.terminalLines, ...outputLines],
      };
      const canonicalCheck = checkCanonicalUnlock(updatedState);
      updatedState = canonicalCheck.nextState;
      if (canonicalCheck.bonusLines.length > 0) {
        updatedState = {
          ...updatedState,
          terminalLines: [...updatedState.terminalLines, ...canonicalCheck.bonusLines],
        };
      }
      return {
        nextState: updatedState,
        openNano: {
          filePath: abs,
          initialContent: res.content,
          isNewFile: res.isNewFile,
          effectiveUser,
        },
      };
    }

    case 'touch': {
      if (parsed.args.length === 0) {
        pushOut('touch: missing file operand', 'error');
        break;
      }
      let currentRoot = root;
      for (const target of parsed.args) {
        const abs = normalizePath(cwd, target, effectiveHome);
        const res = touchFile(
          currentRoot,
          abs,
          effectiveUser,
          nextState.canonical.bonusUnlocked
        );
        if (!res.ok) pushOut(res.error, 'error');
        else currentRoot = res.nextRoot;
      }
      nextState = {
        ...nextState,
        filesystems: {
          ...nextState.filesystems,
          [nextState.activeServer]: currentRoot,
        },
      };
      break;
    }

    case 'cp': {
      let recursive = false;
      const operands: string[] = [];
      for (const arg of parsed.args) {
        if (arg === '-r' || arg === '-R' || arg === '-a') {
          recursive = true;
        } else {
          operands.push(arg);
        }
      }
      if (operands.length < 2) {
        pushOut('cp: missing destination file operand', 'error');
        break;
      }
      const destArg = operands[operands.length - 1];
      const srcArgs = operands.slice(0, -1).flatMap((a) =>
        expandWildcardArg(nextState, a, effectiveUser)
      );
      const destAbs = normalizePath(cwd, destArg, effectiveHome);
      let currentRoot = root;
      let copiedAny = false;

      for (const srcArg of srcArgs) {
        const srcAbs = normalizePath(cwd, srcArg, effectiveHome);
        const res = copyNode(
          currentRoot,
          srcAbs,
          destAbs,
          effectiveUser,
          recursive,
          nextState.canonical.bonusUnlocked
        );
        if (!res.ok) {
          pushOut(res.error, 'error');
        } else {
          currentRoot = res.nextRoot;
          copiedAny = true;
        }
      }
      nextState = {
        ...nextState,
        filesystems: {
          ...nextState.filesystems,
          [nextState.activeServer]: currentRoot,
        },
      };
      if (copiedAny && nextState.activeServer === 'BKUW300PS345672') {
        const status = inspectFsocietyStatus(currentRoot);
        if (status.originalsIntact && status.hasBackupCopy) {
          pushOut(
            `[SYS] Verified mirror of fsociety artifacts archived at ${status.backupDirs[0]}.`,
            'highlight'
          );
          pushOut(
            `[SYS] Original files in /root/fsociety/ remain intact. Run 'exit' to close the session.`,
            'system'
          );
        }
      }
      break;
    }

    case 'rm': {
      let recursive = false;
      let force = false;
      const targets: string[] = [];
      for (const arg of parsed.args) {
        if (arg.startsWith('-') && arg.length > 1) {
          if (arg.includes('r') || arg.includes('R')) recursive = true;
          if (arg.includes('f')) force = true;
        } else {
          targets.push(arg);
        }
      }
      if (targets.length === 0) {
        pushOut('rm: missing operand', 'error');
        break;
      }
      const expandedTargets = targets.flatMap((t) =>
        expandWildcardArg(nextState, t, effectiveUser)
      );
      if (expandedTargets.some((t) => normalizePath(cwd, t, effectiveHome) === '/')) {
        pushOut(
          '[AUDIT] Request logged. E-CORP already owns everything worth deleting. Nice try.',
          'highlight'
        );
        nextState = unlockAchievement(nextState, 'ach-nice-try');
        break;
      }
      let currentRoot = root;
      for (const target of expandedTargets) {
        const abs = normalizePath(cwd, target, effectiveHome);
        const res = removeNode(
          currentRoot,
          abs,
          effectiveUser,
          { recursive, force },
          nextState.canonical.bonusUnlocked
        );
        if (!res.ok) {
          pushOut(res.error, 'error');
        } else {
          currentRoot = res.nextRoot;
        }
      }
      nextState = {
        ...nextState,
        filesystems: {
          ...nextState.filesystems,
          [nextState.activeServer]: currentRoot,
        },
      };
      const evalRes = evaluatePostFilesystemChange(nextState);
      nextState = evalRes.nextState;
      evalRes.messages.forEach((m) => pushOut(m, 'highlight'));
      break;
    }

    case 'ip': {
      const sub = parsed.args[0] ?? 'addr';
      if (sub === 'addr' || sub === 'a' || sub === 'address') {
        formatIpAddr(server).forEach((l) => pushOut(l));
        nextState = recordClue(nextState, 'lib-ip-addr');
      } else if (sub === 'route' || sub === 'r') {
        formatIpRoute(server).forEach((l) => pushOut(l));
        nextState = recordClue(nextState, 'lib-ip-route');
      } else {
        pushOut(`Object "${sub}" is unknown, try "ip addr" or "ip route".`, 'error');
      }
      break;
    }

    case 'traceroute': {
      const target = parsed.args[0];
      if (!target) {
        pushOut('Usage: traceroute <host>', 'error');
      } else {
        simulateTraceroute(server, target).forEach((l) => pushOut(l));
      }
      break;
    }

    case 'ssh': {
      const target = parsed.args[0];
      if (!target) {
        pushOut('usage: ssh [user@]hostname', 'error');
        break;
      }
      let sshUser = nextState.activeUser;
      let sshHost = target;
      if (target.includes('@')) {
        const [u, h] = target.split('@', 2);
        sshUser = u;
        sshHost = h;
      }
      if (!sshHost) {
        pushOut('ssh: missing hostname', 'error');
        break;
      }
      return {
        nextState: {
          ...nextState,
          terminalLines: [...nextState.terminalLines, ...outputLines],
          pendingPrompt: {
            type: 'ssh-password',
            targetUser: sshUser,
            targetHost: sshHost,
            promptLabel: `${sshUser}@${sshHost}'s password:`,
          },
        },
      };
    }

    case 'su': {
      const targetUser = parsed.args[0] === '-' ? (parsed.args[1] ?? 'root') : (parsed.args[0] ?? 'root');
      const targetAccount = server.users[targetUser];
      if (!targetAccount) {
        pushOut(`Unknown id: ${targetUser}`, 'error');
        break;
      }
      // root and passwordless accounts switch immediately and land in the target user's home directory.
      if (nextState.activeUser === 'root' || targetAccount.password === '') {
        nextState = {
          ...nextState,
          activeUser: targetUser,
          cwdByServer: {
            ...nextState.cwdByServer,
            [nextState.activeServer]: targetAccount.homeDir,
          },
        };
        if (targetUser === 'gspvk') {
          nextState = unlockAchievement(nextState, 'ach-root-gspvk');
        }
        break;
      }
      return {
        nextState: {
          ...nextState,
          terminalLines: [...nextState.terminalLines, ...outputLines],
          pendingPrompt: {
            type: 'su-password',
            targetUser,
            promptLabel: 'Password:',
          },
        },
      };
    }

    case 'exit':
    case 'logout':
    case 'leave': {
      if (nextState.activeUser !== 'library-admin' && nextState.activeServer === 'LIB-WEB-01') {
        const adminHome = server.users['library-admin']?.homeDir ?? '/home/library-admin';
        nextState = {
          ...nextState,
          activeUser: 'library-admin',
          cwdByServer: {
            ...nextState.cwdByServer,
            'LIB-WEB-01': adminHome,
          },
        };
        pushOut(parsed.command);
        break;
      }

      if (nextState.activeServer === 'BKUW300PS345672') {
        if (nextState.activeUser === 'root') {
          const maintHome = server.users['e_maint']?.homeDir ?? '/home/e_maint';
          nextState = {
            ...nextState,
            activeUser: 'e_maint',
            cwdByServer: {
              ...nextState.cwdByServer,
              'BKUW300PS345672': maintHome,
            },
          };
          pushOut('logout');
          if (nextState.canonical.readReadme && nextState.ending === null) {
            pushOut('[SSH] Session returned to e_maint@BKUW300PS345672. Run "exit" to disconnect from CS30.', 'system');
          }
          break;
        }

        const status = inspectFsocietyStatus(root);
        if (nextState.canonical.readReadme && nextState.ending === null) {
          if (status.originalsIntact && status.hasBackupCopy) {
            nextState = applyEnding(nextState, 'C');
            pushOut('Connection to 10.30.14.30 closed.', 'system');
            pushOut('[AUDIT] Originals preserved. Verified mirror archived. Ending C unlocked.', 'highlight');
            if (nextState.canonical.stealthMonitorSilenced) {
              pushOut(
                '[STEALTH] fsociety-monitor.service was stopped before exit — zero watchdog alerts forwarded.',
                'highlight'
              );
            }
            break;
          }
          if (status.originalsIntact) {
            const elliotProtocolComplete =
              nextState.discoveredClues.includes('elliot-astsu-info') &&
              nextState.discoveredClues.includes('elliot-ps-root') &&
              nextState.canonical.visitedFsocietyDir &&
              nextState.canonical.readReadme;
            if (elliotProtocolComplete) {
              nextState = applyEnding(nextState, 'D');
              pushOut('Connection to 10.30.14.30 closed.', 'system');
              pushOut(
                '[SCRIPT] Same commands, same silence. Ending D unlocked: The Elliot Protocol.',
                'highlight'
              );
              if (nextState.canonical.stealthMonitorSilenced) {
                pushOut(
                  '[STEALTH] fsociety-monitor.service was stopped before exit — zero watchdog alerts forwarded.',
                  'highlight'
                );
              }
              break;
            }
            nextState = applyEnding(nextState, 'B');
            pushOut('Connection to 10.30.14.30 closed.', 'system');
            pushOut('[FSOCIETY] Leave me here. Ending B unlocked: Leave Me Here.', 'highlight');
            if (nextState.canonical.stealthMonitorSilenced) {
              pushOut(
                '[STEALTH] fsociety-monitor.service was stopped before exit — zero watchdog alerts forwarded.',
                'highlight'
              );
            }
            break;
          }
        }

        // Disconnect back to LIB-WEB-01 if README wasn't read yet
        nextState = {
          ...nextState,
          activeServer: 'LIB-WEB-01',
          activeUser: 'library-admin',
          transitionPhase: 'idle',
        };
        pushOut('Connection to 10.30.14.30 closed.');
        break;
      }

      // On LIB-WEB-01 as library-admin: close VNC console back to Admin Portal
      pushOut('Session closed.');
      return {
        nextState: {
          ...nextState,
          consoleOpen: false,
          terminalLines: [...nextState.terminalLines, ...outputLines],
        },
        closeConsole: true,
      };
    }

    // Canonical pilot command (/dir)
    case '/dir': {
      if (nextState.activeServer === 'BKUW300PS345672') {
        nextState = {
          ...nextState,
          canonical: { ...nextState.canonical, usedDirCommand: true },
        };
        nextState = recordClue(nextState, 'canonical-dir');
        pushOut('[NON-STANDARD DIRECTIVE // PILOT SEQUENCE]', 'system');
        const fsocietyDir = getNodeDirect(root, '/root/fsociety');
        if (fsocietyDir) {
          pushOut('drwx------  root  root  /root/fsociety');
          if (fsocietyDir.children?.['fsociety00.dat']) {
            pushOut('-rw-------  root  root  /root/fsociety/fsociety00.dat');
          }
          if (fsocietyDir.children?.['readme.txt']) {
            pushOut('-rw-r--r--  root  root  /root/fsociety/readme.txt');
          }
        } else {
          pushOut('(no /root/fsociety directory present)');
        }
      } else {
        pushOut('-bash: /dir: No such file or directory (not an active E-CORP CS30 node)', 'error');
      }
      break;
    }

    // Hidden Easter egg commands (deliberately omitted from help)
    case 'matrix': {
      const enabled = !nextState.matrixActive;
      nextState = { ...nextState, matrixActive: enabled };
      pushOut(
        enabled
          ? '[VISUAL] Matrix glyph stream activated behind terminal.'
          : '[VISUAL] Matrix glyph stream deactivated.',
        'highlight'
      );
      break;
    }

    case 'snow': {
      const enabled = !nextState.snowActive;
      nextState = { ...nextState, snowActive: enabled };
      nextState = recordClue(nextState, 'hidden-snow');
      if (nextState.discoveredClues.includes('hidden-lights')) {
        nextState = unlockAchievement(nextState, 'ach-holiday-spirit');
      }
      pushOut(
        enabled
          ? '[VISUAL] Terminal snowfall activated.'
          : '[VISUAL] Terminal snowfall deactivated.',
        'highlight'
      );
      break;
    }

    case 'lights':
    case 'garland': {
      const enabled = !nextState.garlandActive;
      nextState = { ...nextState, garlandActive: enabled };
      nextState = recordClue(nextState, 'hidden-lights');
      if (nextState.discoveredClues.includes('hidden-snow')) {
        nextState = unlockAchievement(nextState, 'ach-holiday-spirit');
      }
      pushOut(
        enabled
          ? '[VISUAL] Terminal garland lights activated.'
          : '[VISUAL] Terminal garland lights deactivated.',
        'highlight'
      );
      break;
    }

    case 'princest':
    case 'принцест':
    case 'Princest':
    case 'Принцест': {
      pushOut('https://youtu.be/trK8ZP_4lo4?si=jU_Zp9EltkSqp5OG', 'highlight');
      nextState = unlockAchievement(nextState, 'ach-ytp-enjoyer');
      break;
    }

    case 'christmas':
    case 'christmasu':
    case 'рождество': {
      pushOut(CHRISTMAS_ASCII_ART, 'christmas');
      break;
    }

    case 'bakamitai': {
      pushOut('you really hafta play yakuza 0!', 'highlight');
      nextState = unlockAchievement(nextState, 'ach-real-yakuza');
      break;
    }

    case 'mrrobot':
    case 'robot':
    case 'elliot': {
      const invocation = (nextState.robotArtInvocationCount ?? 0) + 1;
      nextState = { ...nextState, robotArtInvocationCount: invocation };
      nextState = unlockAchievement(nextState, 'ach-hello-friend');
      const useAlternate =
        parsed.command !== 'elliot' && invocation > 1 && Math.random() < 0.5;
      pushOut(useAlternate ? ROBOT_ASCII_ART_SECOND : ROBOT_ASCII_ART_FIRST);
      break;
    }

    case 'autism':
    case 'аутизм':
    case 'щперма':
    case 'awootism': {
      nextState = unlockAchievement(nextState, 'ach-awootism');
      return {
        nextState: {
          ...nextState,
          terminalLines: [...nextState.terminalLines, ...outputLines],
        },
        playSoundpad: true,
      };
    }

    case '67':
    case 'sixseven': {
      nextState = unlockAchievement(nextState, 'ach-67');
      pushOut(SIX_SEVEN_ASCII_FRAMES[0], 'sixseven');
      return {
        nextState: {
          ...nextState,
          terminalLines: [...nextState.terminalLines, ...outputLines],
        },
        playSoundpadFile: '67-on-a-merry-rizzmass.mp3',
      };
    }

    case 'zelda':
    case 'зельда':
    case 'triforce':
    case 'трифорс': {
      pushOut('\x1b[93m ▲\x1b[0m');
      pushOut('\x1b[93m▲ ▲\x1b[0m');
      nextState = unlockAchievement(nextState, 'ach-okarina');
      break;
    }

    case 'fsociety': {
      storyData.hiddenCommands.fsocietyAscii.forEach((line) => pushOut(line, 'ascii'));
      nextState = recordClue(nextState, 'hidden-fsociety');
      break;
    }

    case 'hello': {
      pushOut(storyData.hiddenCommands.helloResponse, 'highlight');
      nextState = recordClue(nextState, 'hidden-hello');
      break;
    }

    case 'love': {
      pushOut('bash: love: command not found', 'error');
      pushOut("Try 'sudo apt-get install feelings'", 'system');
      nextState = recordClue(nextState, 'hidden-love');
      break;
    }

    case 'apt-get':
    case 'apt': {
      const argsLower = parsed.args.map((arg) => arg.toLowerCase());
      const isInstall = argsLower.includes('install') || argsLower.includes('reinstall');
      if (isInstall && argsLower.includes('feelings')) {
        return {
          nextState: {
            ...nextState,
            terminalLines: [...nextState.terminalLines, ...outputLines],
          },
          startFeelingsInstall: true,
        };
      }
      if (argsLower.length === 0) {
        pushOut(`${parsed.command}: missing command`, 'error');
      } else if (isInstall) {
        const pkg =
          parsed.args.find((arg) => !arg.startsWith('-') && arg.toLowerCase() !== 'install') ?? '';
        pushOut(`E: Unable to locate package ${pkg}`, 'error');
      } else if (argsLower[0] === 'update') {
        pushOut('Reading package lists... Done');
        pushOut('Building dependency tree... Done');
      } else {
        pushOut(`E: Invalid operation ${parsed.args[0]}`, 'error');
      }
      break;
    }

    case 'redwheelbarrow': {
      if (nextState.activeServer === 'LIB-WEB-01') {
        const lines = [
          'so much depends',
          'upon',
          '',
          'a red wheel',
          'barrow',
          '',
          'glazed with rain',
          'water',
          '',
          'beside the white',
          'chickens.',
        ];
        lines.forEach((line) => pushOut(line, 'system'));
        pushOut('— W. C. Williams, framed near the periodicals desk', 'highlight');
        nextState = recordClue(nextState, 'hidden-redwheelbarrow');
        if (nextState.discoveredClues.includes('hidden-whiterose')) {
          nextState = unlockAchievement(nextState, 'ach-time-circle');
        }
      } else {
        pushOut('-bash: redwheelbarrow: command not found', 'error');
      }
      break;
    }

    case 'whiterose':
    case 'WhiteRose':
    case 'WHITEROSE': {
      if (nextState.activeServer === 'BKUW300PS345672') {
        pushOut(
          '[whiterose] Time is a construct. Reset the tape as many times as you like — I will still meet you at the same hour.',
          'highlight'
        );
        pushOut('[whiterose] Tick. Tock. The next New Year is already scheduled.');
        nextState = recordClue(nextState, 'hidden-whiterose');
        if (nextState.discoveredClues.includes('hidden-redwheelbarrow')) {
          nextState = unlockAchievement(nextState, 'ach-time-circle');
        }
      } else {
        pushOut(`-bash: ${parsed.command}: command not found`, 'error');
      }
      break;
    }

    case 'reboot':
    case 'shutdown':
    case 'poweroff':
    case 'halt': {
      if (nextState.activeServer === 'BKUW300PS345672') {
        pushOut(
          `[DENIED] CS30 uptime is monitored by ecorp-monitor.service. ${parsed.command} requires an E-CORP change ticket.`,
          'error'
        );
      } else {
        pushOut(
          `${parsed.command}: Operation not permitted in restricted maintenance shell`,
          'error'
        );
      }
      break;
    }

    case 'crontab': {
      const flag = parsed.args[0];
      if (flag === '-l' || !flag) {
        if (nextState.activeServer === 'LIB-WEB-01') {
          pushOut('# Edit this file to introduce tasks to be run by cron.');
          pushOut('# m h  dom mon dow   command');
          pushOut('16 2 * * * /usr/local/bin/wcpl-sync --conf /opt/library/backup.conf >/dev/null 2>&1');
        } else {
          pushOut('# CS30 root maintenance schedule (audit mirror)');
          pushOut('16 2 * * * /usr/local/sbin/watchdog-helper --verify /root/fsociety --quiet');
          pushOut('*/15 * * * * /usr/local/bin/ecorp-healthcheck --silent');
        }
      } else {
        pushOut(`crontab: ${flag}: Operation not permitted in restricted maintenance shell`, 'error');
      }
      break;
    }

    case 'ping': {
      const parsedPing = parsePingArgs(parsed.args);
      if (!parsedPing.ok) {
        pushOut(parsedPing.error, 'error');
        break;
      }
      const resolved = resolvePingTarget(parsedPing.host);
      if (!resolved.ok) {
        pushOut(resolved.error, 'error');
        break;
      }
      pushOut(formatPingHeader(resolved.spec));
      return {
        nextState: {
          ...nextState,
          terminalLines: [...nextState.terminalLines, ...outputLines],
        },
        startPing: {
          target: resolved.spec,
          count: parsedPing.count,
        },
      };
    }

    case 'whois': {
      const domain = (parsed.args[0] ?? '').trim().toLowerCase();
      if (!domain) {
        pushOut('Usage: whois <domain>', 'error');
        break;
      }
      if (domain.includes('allsafe')) {
        pushOut('Domain Name: ALLSAFESECURITY.COM');
        pushOut('Registrant Organization: Allsafe Cybersecurity, LLC');
        pushOut('Admin Contact: Gideon Goddard (New York, NY)');
        pushOut('Status: clientTransferProhibited');
      } else if (domain.includes('steelmountain')) {
        pushOut('Domain Name: STEELMOUNTAIN.COM');
        pushOut('Registrant Organization: Steel Mountain Data Storage Corp.');
        pushOut('Remarks: Regional cold-storage archive — air-gapped backups only.');
      } else if (domain.includes('evilcorp') || domain.includes('e-corp')) {
        pushOut('Domain Name: E-CORP.COM');
        pushOut('Registrant Organization: E Corp Global Holdings');
        pushOut('Tech Contact: Infrastructure Security Division (BKUW300)');
        pushOut('Remarks: 70% of global consumer credit ledger.');
      } else if (domain.includes('fsociety')) {
        pushOut(`No match for domain "${domain.toUpperCase()}".`);
        pushOut('>>> Last update of whois database: 2015-11-17T02:16:00Z <<<');
      } else if (domain.includes('wcpl')) {
        pushOut('Domain Name: WCPL.LIB.US');
        pushOut('Registrant Organization: Washington County Public Library');
        pushOut('Tech Liaison: G. Moss (Managed Hosting: E-CORP Enterprise Solutions)');
      } else {
        pushOut(`No match for domain "${domain.toUpperCase()}".`, 'error');
      }
      break;
    }

    case 'iddqd':
    case 'IDDQD': {
      nextState = unlockAchievement(nextState, 'ach-second-opinion');
      const thought = getElliotThoughtForStage(nextState);
      return {
        nextState: {
          ...nextState,
          terminalLines: [...nextState.terminalLines, ...outputLines],
        },
        openElliotThought: thought,
      };
    }

    // Case-sensitive cheat commands for previewing UI without affecting progress.
    case 'IWANTACHIEVEMENT': {
      pushOut(
        '[CHEAT] Previewing a random achievement — progress and archive are untouched.',
        'highlight'
      );
      return {
        nextState: {
          ...nextState,
          terminalLines: [...nextState.terminalLines, ...outputLines],
        },
        cheatPreviewAchievement: true,
      };
    }

    case 'IWANTENDING': {
      pushOut(
        '[CHEAT] Previewing a random ending — progress and archive are untouched.',
        'highlight'
      );
      return {
        nextState: {
          ...nextState,
          terminalLines: [...nextState.terminalLines, ...outputLines],
        },
        cheatPreviewEnding: true,
      };
    }

    case 'SSHTOCS30': {
      const targetServer = getServerConfig('BKUW300PS345672');
      const targetUser = 'e_maint';
      const motdLines = targetServer.motd.map((t) => mkLine('system', t));
      const next: GameState = {
        ...recordClue(nextState, 'ecorp-ssh-connected'),
        activeServer: 'BKUW300PS345672',
        activeUser: targetUser,
        cwdByServer: {
          ...nextState.cwdByServer,
          BKUW300PS345672:
            targetServer.users[targetUser]?.homeDir ?? '/home/e_maint',
        },
        transitionPhase: 'dimming',
        terminalLines: [...nextState.terminalLines, ...outputLines, ...motdLines],
      };
      return {
        nextState: next,
        startEcorpTransition: true,
      };
    }

    default: {
      pushOut(`-bash: ${parsed.command}: command not found`, 'error');
      break;
    }
  }

  nextState = {
    ...nextState,
    terminalLines: [...nextState.terminalLines, ...outputLines],
  };

  const canonicalCheck = checkCanonicalUnlock(nextState);
  nextState = canonicalCheck.nextState;
  if (canonicalCheck.bonusLines.length > 0) {
    nextState = {
      ...nextState,
      terminalLines: [...nextState.terminalLines, ...canonicalCheck.bonusLines],
    };
  }

  return { nextState };
}

function splitCommandPipeline(raw: string): string[] {
  const parts: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escaped = false;
  for (const ch of raw) {
    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\' && quote !== "'") {
      current += ch;
      escaped = true;
      continue;
    }
    if (quote) {
      current += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === '|') {
      parts.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  parts.push(current.trim());
  return parts.filter((part) => part.length > 0);
}

function executeCommandPipeline(state: GameState, parts: string[]): CommandResult {
  const firstResult = executeParsedCommand(state, parts[0], false);
  if (
    firstResult.nextState.pendingPrompt ||
    firstResult.clearTerminal ||
    firstResult.startEcorpTransition ||
    firstResult.closeConsole ||
    firstResult.openNano ||
    firstResult.openElliotThought ||
    firstResult.startPing ||
    firstResult.openHtop ||
    firstResult.openMonitor ||
    firstResult.startStream ||
    firstResult.startFeelingsInstall ||
    firstResult.cheatPreviewAchievement ||
    firstResult.cheatPreviewEnding
  ) {
    return firstResult;
  }

  const firstState = firstResult.nextState;
  const startLineCount = state.terminalLines.length;
  let lines = firstState.terminalLines.slice(startLineCount).map((line) => line.text);
  const extraErrorLines: string[] = [];

  for (const stage of parts.slice(1)) {
    const stageParsed = parseCommand(stage);
    if (!stageParsed) continue;
    if (stageParsed.command === 'grep' || stageParsed.command === 'cpuset') {
      const isCpuset = stageParsed.command === 'cpuset';
      const ignoreCase = stageParsed.args.includes('-i');
      const invert = stageParsed.args.includes('-v');
      const pattern = isCpuset
        ? 'cpuset'
        : stageParsed.args.filter((arg) => !arg.startsWith('-')).join(' ');
      if (pattern) {
        const needle = ignoreCase ? pattern.toLowerCase() : pattern;
        lines = lines.filter((line) => {
          const haystack = ignoreCase ? line.toLowerCase() : line;
          const matched = haystack.includes(needle);
          return invert ? !matched : matched;
        });
      }
    } else {
      extraErrorLines.push(`-bash: ${stageParsed.command}: command not found`);
      break;
    }
  }

  const rebuiltLines: TerminalLine[] = [
    ...lines.map((text) => mkLine('output', text)),
    ...extraErrorLines.map((text) => mkLine('error', text)),
  ];
  return {
    nextState: {
      ...firstState,
      terminalLines: [...firstState.terminalLines.slice(0, startLineCount), ...rebuiltLines],
    },
  };
}

export function processTerminalInput(state: GameState, rawInput: string): CommandResult {
  // Handle interactive password prompts (ssh, sudo, su)
  if (state.pendingPrompt) {
    const prompt = state.pendingPrompt;
    const promptParts = getPromptParts(state);
    const isConfirmPrompt = prompt.type === 'whatisit-confirm';
    const shownAnswer = isConfirmPrompt ? rawInput.trim() : '********';
    const maskedLine = mkLine('command', `${prompt.promptLabel} ${shownAnswer}`, {
      prompt: promptParts,
      commandText: shownAnswer,
    });
    const clearedState: GameState = {
      ...state,
      pendingPrompt: null,
      terminalLines: [...state.terminalLines, maskedLine],
    };

    if (prompt.type === 'whatisit-confirm') {
      const answer = rawInput.trim().toLowerCase();
      if (answer === 'y' || answer === 'yes') {
        return executeParsedCommand(
          clearedState,
          prompt.pendingCommand ?? '',
          false,
          true
        );
      }
      if (answer === 'n' || answer === 'no') {
        return {
          nextState: {
            ...clearedState,
            terminalLines: [
              ...clearedState.terminalLines,
              mkLine('system', 'Cancelled.'),
            ],
          },
        };
      }
      return {
        nextState: {
          ...clearedState,
          pendingPrompt: prompt,
          terminalLines: [
            ...clearedState.terminalLines,
            mkLine('error', 'Please answer y or n.'),
          ],
        },
      };
    }

    if (prompt.type === 'ssh-password') {
      const auth = verifySshCredentials(
        state.activeServer,
        prompt.targetHost ?? '',
        prompt.targetUser,
        rawInput
      );
      if (!auth.ok) {
        return {
          nextState: {
            ...clearedState,
            terminalLines: [
              ...clearedState.terminalLines,
              mkLine('error', auth.error),
            ],
          },
        };
      }
      const targetId: ServerId = auth.targetServer.id;
      const motdLines = auth.targetServer.motd.map((t) => mkLine('system', t));
      const isEnteringEcorp = targetId === 'BKUW300PS345672';

      const nextState: GameState = {
        ...recordClue(clearedState, 'ecorp-ssh-connected'),
        activeServer: targetId,
        activeUser: auth.user,
        transitionPhase: isEnteringEcorp ? 'dimming' : 'idle',
        terminalLines: [
          ...clearedState.terminalLines,
          ...motdLines,
        ],
      };

      return {
        nextState,
        startEcorpTransition: isEnteringEcorp,
      };
    }

    if (prompt.type === 'sudo-password') {
      const server = getServerConfig(state.activeServer);
      const userObj = server.users[prompt.targetUser];
      if (!userObj || userObj.password !== rawInput) {
        return {
          nextState: {
            ...clearedState,
            terminalLines: [
              ...clearedState.terminalLines,
              mkLine('error', 'Sorry, try again.'),
            ],
          },
        };
      }
      const authedState: GameState = {
        ...clearedState,
        sudoAuthenticatedServers: {
          ...clearedState.sudoAuthenticatedServers,
          [state.activeServer]: true,
        },
      };
      if (prompt.pendingCommand) {
        return executeParsedCommand(authedState, prompt.pendingCommand, true);
      }
      return { nextState: authedState };
    }

    if (prompt.type === 'su-password') {
      const server = getServerConfig(state.activeServer);
      const userObj = server.users[prompt.targetUser];
      if (!userObj || userObj.password !== rawInput) {
        return {
          nextState: {
            ...clearedState,
            terminalLines: [
              ...clearedState.terminalLines,
              mkLine('error', 'su: Authentication failure'),
            ],
          },
        };
      }
      const targetHome = userObj.homeDir ?? `/home/${prompt.targetUser}`;
      let nextState: GameState = {
        ...clearedState,
        activeUser: prompt.targetUser,
        cwdByServer: {
          ...clearedState.cwdByServer,
          [clearedState.activeServer]: targetHome,
        },
      };
      if (prompt.targetUser === 'gspvk') {
        nextState = unlockAchievement(nextState, 'ach-root-gspvk');
      }
      return { nextState };
    }
  }

  const rawTrimmed = rawInput.trim();
  let expansionError: string | null = null;
  let effectiveInput = rawInput;
  if (/(^|\s)!!(?=\s|$)/.test(rawTrimmed)) {
    const previousCommand = state.commandHistory[state.commandHistory.length - 1];
    if (!previousCommand) {
      expansionError = 'bash: !!: event not found';
    } else {
      effectiveInput = rawInput.replace(
        /(^|\s)!!(?=\s|$)/g,
        (_match, leadingSpace: string) => `${leadingSpace}${previousCommand}`
      );
    }
  }

  const trimmed = effectiveInput.trim();
  const promptParts = getPromptParts(state);
  const cmdLine = mkLine('command', `${promptParts.label} ${effectiveInput}`, {
    prompt: promptParts,
    commandText: effectiveInput,
  });
  const withHistory: GameState = {
    ...state,
    commandHistory:
      trimmed.length > 0
        ? [...state.commandHistory.filter((cmd) => cmd !== trimmed), trimmed]
        : state.commandHistory,
    terminalLines: [...state.terminalLines, cmdLine],
  };

  if (!trimmed) {
    return { nextState: withHistory };
  }

  if (expansionError) {
    return {
      nextState: {
        ...withHistory,
        terminalLines: [...withHistory.terminalLines, mkLine('error', expansionError)],
      },
    };
  }

  const pipelineParts = splitCommandPipeline(trimmed);
  if (pipelineParts.length > 1) {
    return executeCommandPipeline(withHistory, pipelineParts);
  }

  return executeParsedCommand(withHistory, trimmed, false);
}

export function saveNanoFile(
  state: GameState,
  targetPath: string,
  content: string,
  effectiveUser: string
):
  | {
      ok: true;
      nextState: GameState;
      savedPath: string;
      linesWritten: number;
    }
  | { ok: false; error: string } {
  const trimmed = targetPath.trim();
  if (!trimmed) {
    return { ok: false, error: 'Cancelled: empty file name.' };
  }
  const server = getServerConfig(state.activeServer);
  const effectiveHome =
    server.users[effectiveUser]?.homeDir ?? `/home/${effectiveUser}`;
  const cwd = state.cwdByServer[state.activeServer];
  const abs = normalizePath(cwd, trimmed, effectiveHome);
  const root = state.filesystems[state.activeServer];

  const writeRes = writeFileContent(
    root,
    abs,
    content,
    effectiveUser,
    state.canonical.bonusUnlocked
  );
  if (!writeRes.ok) {
    return { ok: false, error: writeRes.error };
  }

  let nextState: GameState = {
    ...state,
    filesystems: {
      ...state.filesystems,
      [state.activeServer]: writeRes.nextRoot,
    },
  };

  const evalRes = evaluatePostFilesystemChange(nextState);
  nextState = evalRes.nextState;
  if (evalRes.messages.length > 0) {
    nextState = {
      ...nextState,
      terminalLines: [
        ...nextState.terminalLines,
        ...evalRes.messages.map((m) => mkLine('highlight', m)),
      ],
    };
  }

  const linesWritten = content === '' ? 0 : content.split('\n').length;
  return {
    ok: true,
    nextState,
    savedPath: abs,
    linesWritten,
  };
}
