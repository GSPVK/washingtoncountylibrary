import storyData from '../data/story.json';
import { stripAnsi } from './ansi';
import { CHRISTMAS_ASCII_ART } from './christmasArt';
import { getCommandHelpLines } from './commandHelp';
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
  resolveServerTarget,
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
  compileGrepRegex,
  parseGrepArgs,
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
  runWcCommand,
  runWhichCommand,
  runWhoOrWCommand,
} from './systemCommands';
import { runJournalctlCommand, runServiceCommand, runSystemctlCommand } from './systemd';
import {
  parseTinselCommandArgs,
  resolveTerminalTinselPalette,
} from './terminalTinsel';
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
  expandGlobPaths,
  getNodeDirect,
  getNodeWithTraversal,
  listDirectory,
  makeDir,
  normalizePath,
  openFileForEditor,
  readFileContent,
  removeNode,
  sliceUtf8Bytes,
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
  'tinsel',
  'мишура',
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

function pushCommandHelp(
  commandName: string,
  pushOut: (text: string, kind?: TerminalLine['kind']) => void
): boolean {
  const lines = getCommandHelpLines(commandName, 'help');
  if (!lines) return false;
  lines.forEach((l) => pushOut(l.text, l.kind));
  return true;
}

function hasHelpFlag(args: string[]): boolean {
  return args.includes('-h') || args.includes('--help');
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
    if (kind === 'error') {
      if (parsed.suppressStderr) return;
      if (parsed.mergeStderrToStdout) {
        if (!parsed.suppressStdout) {
          outputLines.push(mkLine('output', text));
        }
        return;
      }
      outputLines.push(mkLine('error', text));
      return;
    }
    if (parsed.suppressStdout) return;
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

  // Handle sudo help & timestamp invalidation before auth checks
  if (parsed.sudoMode === 'help') {
    pushCommandHelp('sudo', pushOut);
    return {
      nextState: {
        ...nextState,
        terminalLines: [...nextState.terminalLines, ...outputLines],
      },
    };
  }
  if (parsed.sudoMode === 'invalidate') {
    return {
      nextState: {
        ...nextState,
        sudoAuthenticatedServers: {
          ...nextState.sudoAuthenticatedServers,
          [nextState.activeServer]: false,
        },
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

    const targetSudoUser = parsed.sudoAsUser !== undefined ? parsed.sudoAsUser : 'root';
    if (parsed.sudoAsUser !== undefined) {
      if (!parsed.sudoAsUser) {
        pushOut("sudo: option requires an argument -- 'u'", 'error');
        return {
          nextState: {
            ...nextState,
            terminalLines: [...nextState.terminalLines, ...outputLines],
          },
        };
      }
      if (!server.users[targetSudoUser]) {
        pushOut(`sudo: unknown user: ${parsed.sudoAsUser}`, 'error');
        return {
          nextState: {
            ...nextState,
            terminalLines: [...nextState.terminalLines, ...outputLines],
          },
        };
      }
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

    if (parsed.sudoMode === 'validate') {
      return { nextState };
    }

    if (parsed.sudoMode === 'list') {
      pushOut(`Matching Defaults entries for ${nextState.activeUser} on ${server.hostname}:`);
      pushOut('    env_reset, mail_badpass, secure_path=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin');
      pushOut('');
      pushOut(`User ${nextState.activeUser} may run the following commands on ${server.hostname}:`);
      pushOut('    (ALL : ALL) ALL');
      return {
        nextState: {
          ...nextState,
          terminalLines: [...nextState.terminalLines, ...outputLines],
        },
      };
    }

    effectiveUser = targetSudoUser;
    if (parsed.sudoMode === 'shell') {
      const targetHome = server.users[targetSudoUser]?.homeDir ?? cwd;
      const isLoginShell = /\s(-i|--login)(\s|$)/.test(parsed.raw);
      const prevStack = nextState.userStackByServer?.[nextState.activeServer] ?? [];
      nextState = {
        ...nextState,
        activeUser: targetSudoUser,
        userStackByServer: {
          ...(nextState.userStackByServer ?? { 'LIB-WEB-01': [], BKUW300PS345672: [] }),
          [nextState.activeServer]: [...prevStack, nextState.activeUser],
        },
        cwdByServer: {
          ...nextState.cwdByServer,
          [nextState.activeServer]: isLoginShell ? targetHome : cwd,
        },
      };
      if (targetSudoUser === 'gspvk') {
        nextState = unlockAchievement(nextState, 'ach-root-gspvk');
      }
      return { nextState };
    }
  }

  if (parsed.command === 'sudo' && parsed.args.length === 0) {
    pushOut('usage: sudo [-l|-i|-s|-k|-v|-u user] <command>');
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
    'wc',
    'nano',
    'grep',
  ]);
  if (
    !skipWhatisitConfirm &&
    nextState.activeServer === 'LIB-WEB-01' &&
    WHATISIT_READ_COMMANDS.has(parsed.command)
  ) {
    const valuedFlagsByCmd: Record<string, Set<string>> = {
      head: new Set(['-n', '-c', '--lines', '--bytes']),
      tail: new Set(['-n', '-c', '--lines', '--bytes']),
      less: new Set(['-n']),
      more: new Set(['-n']),
      grep: new Set(['-e', '-m', '-A', '-B', '-C', '--regexp', '--max-count']),
    };
    const valued = valuedFlagsByCmd[parsed.command];
    const nonFlagArgs: string[] = [];
    for (let i = 0; i < parsed.args.length; i += 1) {
      const arg = parsed.args[i];
      if (arg === '--') {
        nonFlagArgs.push(...parsed.args.slice(i + 1));
        break;
      }
      if (valued?.has(arg)) {
        i += 1;
        continue;
      }
      if (arg.startsWith('-') || (parsed.command === 'less' || parsed.command === 'more') && /^\+\d+$/.test(arg)) {
        continue;
      }
      nonFlagArgs.push(arg);
    }
    const candidateArgs =
      parsed.command === 'grep' &&
      !parsed.args.some((a) => a === '-e' || a.startsWith('--regexp=') || /^-[^-]*e/.test(a))
        ? nonFlagArgs.slice(1)
        : nonFlagArgs;
    const expandedCandidates = candidateArgs.flatMap((arg) =>
      expandGlobPaths(root, cwd, effectiveHome, arg, effectiveUser, nextState.canonical.bonusUnlocked)
    );
    const targetsWhatisit = expandedCandidates.some((arg) => {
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
      const topic = parsed.args.find((a) => !a.startsWith('-'));
      if (topic) {
        const topicLines = getCommandHelpLines(topic, 'help');
        if (topicLines) {
          topicLines.forEach((l) => pushOut(l.text, l.kind));
        } else {
          pushOut(`-bash: help: no help topics match '${topic}'. Try 'help'.`, 'error');
        }
      } else {
        buildStructuredHelpLines(nextState.activeServer).forEach((line) =>
          pushOut(line.text, line.kind)
        );
      }
      break;
    }

    case 'man': {
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('man', pushOut);
        break;
      }
      const nonFlags = parsed.args.filter((a) => !a.startsWith('-'));
      const topic =
        nonFlags.length >= 2 && /^[1-8]$/.test(nonFlags[0]) ? nonFlags[1] : nonFlags[0];
      if (!topic) {
        pushOut('What manual page do you want?', 'error');
        break;
      }
      const manLines = getCommandHelpLines(topic, 'man');
      if (manLines) {
        manLines.forEach((l) => pushOut(l.text, l.kind));
      } else {
        pushOut(`No manual entry for ${topic}`, 'error');
      }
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
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('whoami', pushOut);
        break;
      }
      pushOut(effectiveUser);
      break;
    }

    case 'id': {
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('id', pushOut);
        break;
      }
      const uid = server.users[effectiveUser]?.uid ?? 1000;
      pushOut(`uid=${uid}(${effectiveUser}) gid=${uid}(${effectiveUser}) groups=${uid}(${effectiveUser})`);
      break;
    }

    case 'hostname': {
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('hostname', pushOut);
        break;
      }
      pushOut(server.hostname);
      break;
    }

    case 'pwd': {
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('pwd', pushOut);
        break;
      }
      pushOut(cwd);
      break;
    }

    case 'echo': {
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('echo', pushOut);
        break;
      }
      let suppressNewline = false;
      let interpretEscapes = false;
      let idx = 0;
      while (idx < parsed.args.length) {
        const tok = parsed.args[idx];
        if (!/^-[neE]+$/.test(tok)) break;
        if (tok.includes('n')) suppressNewline = true;
        if (tok.includes('e')) interpretEscapes = true;
        if (tok.includes('E')) interpretEscapes = false;
        idx += 1;
      }
      let text = parsed.args.slice(idx).join(' ');
      if (interpretEscapes) {
        text = text.replace(/\\([nt\\r])/g, (_m, ch: string) => {
          if (ch === 'n') return '\n';
          if (ch === 't') return '\t';
          if (ch === 'r') return '\r';
          return '\\';
        });
      }
      if (suppressNewline && text === '') {
        break;
      }
      for (const line of text.split('\n')) {
        pushOut(line);
      }
      break;
    }

    case 'date': {
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('date', pushOut);
        break;
      }
      pushOut(formatUnixDate());
      break;
    }

    case 'uname': {
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('uname', pushOut);
        break;
      }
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
      const res = runNeofetch(nextState, effectiveUser, parsed.args);
      res.lines.forEach((l) => pushOut(l.text, l.kind));
      break;
    }

    case 'systemctl': {
      const res = runSystemctlCommand(nextState, parsed.args, effectiveUser);
      nextState = res.nextState;
      res.lines.forEach((l) => pushOut(l.text, l.kind));
      break;
    }

    case 'service': {
      const res = runServiceCommand(nextState, parsed.args, effectiveUser);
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
        (/(?:^|\s)-?aux\w*/.test(psFlags) ||
          /(?:^|\s)-?ax\w*/.test(psFlags) ||
          psFlags.includes('-ef') ||
          psFlags.includes('-e') ||
          psFlags.includes('-a') ||
          psFlags.includes('-A') ||
          /\broot\b/.test(psFlags))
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
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp(parsed.command, pushOut);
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
          pushOut(`${parsed.command}: no archived listing for ${targetPath}`, 'error');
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
        `Usage: ${parsed.command} -info [-backup -short] | ${parsed.command} -ls <path> [-a]`,
        'error'
      );
      break;
    }

    case 'dmesg': {
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('dmesg', pushOut);
        break;
      }
      runDmesgCommand(nextState).forEach((l) => pushOut(l));
      break;
    }

    case 'netstat': {
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('netstat', pushOut);
        break;
      }
      runNetstatCommand(nextState, parsed.args).forEach((l) => pushOut(l));
      break;
    }

    case 'iptables': {
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('iptables', pushOut);
        break;
      }
      runIptablesCommand(nextState, parsed.args).lines.forEach((l) =>
        pushOut(l.text, l.kind)
      );
      nextState = unlockAchievement(nextState, 'ach-network-enjoyer');
      break;
    }

    case 'iptables-save': {
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('iptables-save', pushOut);
        break;
      }
      runIptablesSaveCommand(nextState, parsed.args).lines.forEach((l) =>
        pushOut(l.text, l.kind)
      );
      nextState = unlockAchievement(nextState, 'ach-network-enjoyer');
      break;
    }

    case 'lsof': {
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('lsof', pushOut);
        break;
      }
      runLsofCommand(nextState, parsed.args, effectiveUser).forEach((l) => pushOut(l));
      break;
    }

    case 'pstree': {
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('pstree', pushOut);
        break;
      }
      runPstreeCommand(nextState, parsed.args, effectiveUser).forEach((l) => pushOut(l));
      break;
    }

    case 'vmstat': {
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('vmstat', pushOut);
        break;
      }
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
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('iostat', pushOut);
        break;
      }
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
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('top', pushOut);
        break;
      }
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
      runUptimeCommand(nextState, parsed.args).lines.forEach((l) => pushOut(l.text, l.kind));
      break;
    }

    case 'who':
    case 'w': {
      runWhoOrWCommand(nextState, parsed.command, effectiveUser, parsed.args).lines.forEach((l) =>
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

    case 'wc': {
      runWcCommand(nextState, parsed.args, effectiveUser, effectiveHome).lines.forEach((l) =>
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
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('history', pushOut);
        break;
      }
      nextState.commandHistory.forEach((cmd, idx) => {
        pushOut(`${String(idx + 1).padStart(4, ' ')}  ${cmd}`);
      });
      break;
    }

    case 'ls': {
      if (parsed.args.includes('--help')) {
        pushCommandHelp('ls', pushOut);
        break;
      }
      let showAll = false;
      let almostAll = false;
      let long = false;
      let human = false;
      let directorySelf = false;
      let onePerLine = false;
      let sortTime = false;
      let sortSize = false;
      let reverse = false;
      let endOfFlags = false;
      let lsOptionError: string | null = null;
      const targets: string[] = [];

      for (let i = 0; i < parsed.args.length; i += 1) {
        const arg = parsed.args[i];
        if (!endOfFlags && arg === '--') {
          endOfFlags = true;
          continue;
        }
        if (!endOfFlags && arg === '--all') {
          showAll = true;
          continue;
        }
        if (!endOfFlags && arg === '--almost-all') {
          almostAll = true;
          continue;
        }
        if (!endOfFlags && arg === '--human-readable') {
          human = true;
          continue;
        }
        if (!endOfFlags && arg === '--directory') {
          directorySelf = true;
          continue;
        }
        if (!endOfFlags && arg === '--reverse') {
          reverse = true;
          continue;
        }
        if (!endOfFlags && (arg === '--color' || arg.startsWith('--color='))) {
          continue;
        }
        if (!endOfFlags && arg.startsWith('-') && arg.length > 1) {
          if (arg.startsWith('--')) {
            lsOptionError = `ls: unrecognized option '${arg}'`;
            break;
          }
          const chars = arg.slice(1);
          for (let c = 0; c < chars.length; c += 1) {
            const ch = chars[c];
            if (ch === 'a') showAll = true;
            else if (ch === 'A') almostAll = true;
            else if (ch === 'l') long = true;
            else if (ch === 'h') human = true;
            else if (ch === 'd') directorySelf = true;
            else if (ch === '1') onePerLine = true;
            else if (ch === 't') sortTime = true;
            else if (ch === 'S') sortSize = true;
            else if (ch === 'r') reverse = true;
            else if (ch === 'F' || ch === 'G' || ch === 'p') continue;
            else if (ch === 'w') {
              const rest = chars.slice(c + 1);
              if (!rest) i += 1;
              break;
            } else {
              lsOptionError = `ls: invalid option -- '${ch}'`;
              break;
            }
          }
          if (lsOptionError) break;
          continue;
        }
        targets.push(arg);
      }

      if (lsOptionError) {
        pushOut(lsOptionError, 'error');
        break;
      }

      const rawTargets = targets.length > 0 ? targets : [cwd];
      const expandedPaths = rawTargets.flatMap((t) =>
        expandGlobPaths(root, cwd, effectiveHome, t, effectiveUser, nextState.canonical.bonusUnlocked)
      );

      for (const target of expandedPaths) {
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
          { showAll, almostAll, long, human, directorySelf, onePerLine, sortTime, sortSize, reverse },
          nextState.canonical.bonusUnlocked
        );
        if (!res.ok) {
          pushOut(res.error, 'error');
        } else {
          if (expandedPaths.length > 1) pushOut(`${target}:`);
          res.lines.forEach((l) => pushOut(l));
        }
      }
      break;
    }

    case 'cd': {
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('cd', pushOut);
        break;
      }
      const rawTarget = parsed.args[0] ?? '~';
      let target = rawTarget;
      if (rawTarget === '-') {
        const prev = nextState.oldCwdByServer?.[nextState.activeServer];
        if (!prev) {
          pushOut('-bash: cd: OLDPWD not set', 'error');
          break;
        }
        target = prev;
      }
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
        if (rawTarget === '-') {
          pushOut(abs);
        }
        nextState = {
          ...nextState,
          oldCwdByServer: {
            ...(nextState.oldCwdByServer ?? {}),
            [nextState.activeServer]: cwd,
          },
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
      const cmdName = parsed.command;
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp(cmdName, pushOut);
        break;
      }

      let followMode = false;
      let numberAll = false;
      let numberNonBlank = false;
      let squeezeBlank = false;
      let showEnds = false;
      let showTabs = false;
      let quietHeader = false;
      let verboseHeader = false;
      let linesCount: number = 10;
      let fromStartLine: number | null = null;
      let excludeLastLines: number | null = null;
      let bytesCount: number | null = null;
      let endOfFlags = false;
      let optionError: string | null = null;
      const fileArgs: string[] = [];

      const parseLineSpec = (raw: string): boolean => {
        if (cmdName === 'tail' && /^\+\d+$/.test(raw)) {
          fromStartLine = Math.max(1, Number(raw.slice(1)));
          return true;
        }
        if (cmdName === 'head' && /^-\d+$/.test(raw)) {
          excludeLastLines = Number(raw.slice(1));
          return true;
        }
        const n = Number(raw);
        if (!Number.isInteger(n) || n < 0) return false;
        linesCount = n;
        fromStartLine = null;
        excludeLastLines = null;
        return true;
      };

      for (let i = 0; i < parsed.args.length; i += 1) {
        const arg = parsed.args[i];
        if (!endOfFlags && arg === '--') {
          endOfFlags = true;
          continue;
        }
        if (!endOfFlags && cmdName === 'cat') {
          if (arg === '--number') {
            numberAll = true;
            continue;
          }
          if (arg === '--number-nonblank') {
            numberNonBlank = true;
            continue;
          }
          if (arg === '--squeeze-blank') {
            squeezeBlank = true;
            continue;
          }
          if (arg === '--show-ends') {
            showEnds = true;
            continue;
          }
          if (arg === '--show-tabs') {
            showTabs = true;
            continue;
          }
          if (arg === '--show-all') {
            showEnds = true;
            showTabs = true;
            continue;
          }
        }
        if (!endOfFlags && (cmdName === 'head' || cmdName === 'tail')) {
          if (arg === '--quiet' || arg === '--silent') {
            quietHeader = true;
            continue;
          }
          if (arg === '--verbose') {
            verboseHeader = true;
            continue;
          }
          if (arg === '--follow' && cmdName === 'tail') {
            followMode = true;
            continue;
          }
          if (arg.startsWith('--lines=')) {
            const val = arg.slice('--lines='.length);
            if (!parseLineSpec(val)) {
              optionError = `${cmdName}: invalid number of lines: '${val}'`;
              break;
            }
            continue;
          }
          if (arg.startsWith('--bytes=')) {
            const val = arg.slice('--bytes='.length);
            const n = Number(val);
            if (!Number.isInteger(n) || n < 0) {
              optionError = `${cmdName}: invalid number of bytes: '${val}'`;
              break;
            }
            bytesCount = n;
            continue;
          }
          if (/^-\d+$/.test(arg)) {
            linesCount = Number(arg.slice(1));
            fromStartLine = null;
            excludeLastLines = null;
            continue;
          }
          if (arg === '-n' || arg === '--lines') {
            const val = parsed.args[i + 1];
            if (val === undefined || !parseLineSpec(val)) {
              optionError = `${cmdName}: invalid number of lines: '${val ?? ''}'`;
              break;
            }
            i += 1;
            continue;
          }
          if (arg === '-c' || arg === '--bytes') {
            const val = parsed.args[i + 1];
            const n = Number(val);
            if (val === undefined || !Number.isInteger(n) || n < 0) {
              optionError = `${cmdName}: invalid number of bytes: '${val ?? ''}'`;
              break;
            }
            bytesCount = n;
            i += 1;
            continue;
          }
        }
        if (!endOfFlags && arg.startsWith('-') && arg.length > 1) {
          if (arg.startsWith('--')) {
            optionError = `${cmdName}: unrecognized option '${arg}'`;
            break;
          }
          const chars = arg.slice(1);
          for (let c = 0; c < chars.length; c += 1) {
            const ch = chars[c];
            if (cmdName === 'cat') {
              if (ch === 'n') numberAll = true;
              else if (ch === 'b') numberNonBlank = true;
              else if (ch === 's') squeezeBlank = true;
              else if (ch === 'E') showEnds = true;
              else if (ch === 'T') showTabs = true;
              else if (ch === 'A') {
                showEnds = true;
                showTabs = true;
              } else if (ch === 'u' || ch === 'v') {
                continue;
              } else {
                optionError = `cat: invalid option -- '${ch}'`;
                break;
              }
            } else {
              if (ch === 'q') quietHeader = true;
              else if (ch === 'v') verboseHeader = true;
              else if (ch === 'f' && cmdName === 'tail') followMode = true;
              else if (ch === 'n') {
                const rest = chars.slice(c + 1);
                const val = rest || parsed.args[i + 1];
                if (val === undefined || !parseLineSpec(val)) {
                  optionError = `${cmdName}: invalid number of lines: '${val ?? ''}'`;
                  break;
                }
                if (!rest) i += 1;
                break;
              } else if (ch === 'c') {
                const rest = chars.slice(c + 1);
                const val = rest || parsed.args[i + 1];
                const n = Number(val);
                if (val === undefined || !Number.isInteger(n) || n < 0) {
                  optionError = `${cmdName}: invalid number of bytes: '${val ?? ''}'`;
                  break;
                }
                if (!rest) i += 1;
                bytesCount = n;
                break;
              } else {
                optionError = `${cmdName}: invalid option -- '${ch}'`;
                break;
              }
            }
          }
          if (optionError) break;
          continue;
        }
        fileArgs.push(arg);
      }

      if (optionError) {
        pushOut(optionError, 'error');
        break;
      }

      if (fileArgs.length === 0) {
        pushOut(`${cmdName}: missing file operand`, 'error');
        break;
      }

      const expandedFiles = fileArgs.flatMap((target) =>
        expandGlobPaths(root, cwd, effectiveHome, target, effectiveUser, nextState.canonical.bonusUnlocked)
      );

      let followAbsPath: string | null = null;
      const showHeaders = (cmdName === 'head' || cmdName === 'tail') && !quietHeader && (expandedFiles.length > 1 || verboseHeader);

      expandedFiles.forEach((target, fileIdx) => {
        const abs = normalizePath(cwd, target, effectiveHome);
        const res = readFileContent(
          root,
          abs,
          effectiveUser,
          nextState.canonical.bonusUnlocked,
          cmdName
        );
        if (!res.ok) {
          pushOut(res.error, 'error');
          return;
        }

        if (showHeaders) {
          if (fileIdx > 0) pushOut('');
          pushOut(`==> ${target} <==`, 'system');
        }

        if (bytesCount !== null && (cmdName === 'head' || cmdName === 'tail')) {
          const slicedText = sliceUtf8Bytes(res.content, bytesCount, cmdName === 'tail');
          const byteLines = slicedText === '' ? [] : slicedText.replace(/\n$/, '').split('\n');
          byteLines.forEach((l) => pushOut(l));
        } else {
          let lines = res.content === '' ? [''] : res.content.replace(/\n$/, '').split('\n');
          if (cmdName === 'head') {
            if (excludeLastLines !== null) {
              lines = excludeLastLines === 0 ? lines : lines.slice(0, Math.max(0, lines.length - excludeLastLines));
            } else {
              lines = linesCount === 0 ? [] : lines.slice(0, linesCount);
            }
          } else if (cmdName === 'tail') {
            if (fromStartLine !== null) {
              lines = lines.slice(fromStartLine - 1);
            } else {
              lines = linesCount === 0 ? [] : lines.slice(-linesCount);
            }
          } else if (cmdName === 'cat') {
            const processed: string[] = [];
            let prevBlank = false;
            let lineNum = 0;
            for (const rawLine of lines) {
              const isBlank = rawLine === '';
              if (squeezeBlank && isBlank && prevBlank) continue;
              prevBlank = isBlank;

              let formatted = rawLine;
              if (showTabs) formatted = formatted.replace(/\t/g, '^I');
              if (showEnds) formatted = `${formatted}$`;
              if (numberNonBlank) {
                if (!isBlank) {
                  lineNum += 1;
                  formatted = `${String(lineNum).padStart(6, ' ')}\t${formatted}`;
                }
              } else if (numberAll) {
                lineNum += 1;
                formatted = `${String(lineNum).padStart(6, ' ')}\t${formatted}`;
              }
              processed.push(formatted);
            }
            lines = processed;
          }
          lines.forEach((l) => pushOut(l));
        }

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
      });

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
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('chmod', pushOut);
        break;
      }
      let recursive = false;
      let endOfFlags = false;
      let chmodError: string | null = null;
      const operands: string[] = [];
      for (const arg of parsed.args) {
        if (!endOfFlags && arg === '--') {
          endOfFlags = true;
          continue;
        }
        if (!endOfFlags && arg === '--recursive') {
          recursive = true;
          continue;
        }
        if (!endOfFlags && (arg === '--verbose' || arg === '--changes' || arg === '--silent' || arg === '--quiet')) {
          continue;
        }
        if (!endOfFlags && arg.startsWith('-') && arg.length > 1) {
          // Support symbolic mode removing permissions like `-x` or `-rw` when no mode is set yet
          if (operands.length === 0 && /^-[rwx]+$/.test(arg)) {
            operands.push(arg);
            continue;
          }
          if (arg.startsWith('--')) {
            chmodError = `chmod: unrecognized option '${arg}'`;
            break;
          }
          for (const ch of arg.slice(1)) {
            if (ch === 'R') recursive = true;
            else if (ch === 'v' || ch === 'f' || ch === 'c') continue;
            else {
              chmodError = `chmod: invalid option -- '${ch}'`;
              break;
            }
          }
          if (chmodError) break;
          continue;
        }
        operands.push(arg);
      }
      if (chmodError) {
        pushOut(chmodError, 'error');
        break;
      }
      if (operands.length < 2) {
        pushOut('chmod: missing operand', 'error');
        break;
      }
      const [modeSpec, ...rawTargets] = operands;
      const targets = rawTargets.flatMap((t) =>
        expandGlobPaths(root, cwd, effectiveHome, t, effectiveUser, nextState.canonical.bonusUnlocked)
      );
      let currentRoot = root;
      for (const target of targets) {
        const abs = normalizePath(cwd, target, effectiveHome);
        const res = chmodNode(
          currentRoot,
          abs,
          modeSpec,
          effectiveUser,
          nextState.canonical.bonusUnlocked,
          recursive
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
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('mkdir', pushOut);
        break;
      }
      let recursive = false;
      let endOfFlags = false;
      let mkdirError: string | null = null;
      const targets: string[] = [];
      for (let i = 0; i < parsed.args.length; i += 1) {
        const arg = parsed.args[i];
        if (!endOfFlags && arg === '--') {
          endOfFlags = true;
          continue;
        }
        if (!endOfFlags && (arg === '--parents' || arg === '--verbose')) {
          if (arg === '--parents') recursive = true;
          continue;
        }
        if (!endOfFlags && (arg === '-m' || arg === '--mode')) {
          if (parsed.args[i + 1] === undefined) {
            mkdirError = `mkdir: option requires an argument -- 'm'`;
            break;
          }
          i += 1;
          continue;
        }
        if (!endOfFlags && arg.startsWith('--mode=')) {
          continue;
        }
        if (!endOfFlags && arg.startsWith('-') && arg.length > 1) {
          if (arg.startsWith('--')) {
            mkdirError = `mkdir: unrecognized option '${arg}'`;
            break;
          }
          for (const ch of arg.slice(1)) {
            if (ch === 'p') recursive = true;
            else if (ch === 'v') continue;
            else {
              mkdirError = `mkdir: invalid option -- '${ch}'`;
              break;
            }
          }
          if (mkdirError) break;
          continue;
        }
        targets.push(arg);
      }
      if (mkdirError) {
        pushOut(mkdirError, 'error');
        break;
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
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('nano', pushOut);
        break;
      }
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
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('touch', pushOut);
        break;
      }
      let endOfFlags = false;
      let touchError: string | null = null;
      const targets: string[] = [];
      for (let i = 0; i < parsed.args.length; i += 1) {
        const arg = parsed.args[i];
        if (!endOfFlags && arg === '--') {
          endOfFlags = true;
          continue;
        }
        if (!endOfFlags && (arg === '-t' || arg === '-d' || arg === '-r' || arg === '--date' || arg === '--reference')) {
          if (parsed.args[i + 1] === undefined) {
            touchError = `touch: option requires an argument -- '${arg.replace(/^-+/, '')}'`;
            break;
          }
          i += 1;
          continue;
        }
        if (!endOfFlags && (arg.startsWith('--date=') || arg.startsWith('--reference=') || arg === '--no-create')) {
          continue;
        }
        if (!endOfFlags && arg.startsWith('-') && arg.length > 1) {
          if (arg.startsWith('--')) {
            touchError = `touch: unrecognized option '${arg}'`;
            break;
          }
          for (const ch of arg.slice(1)) {
            if (ch === 'c' || ch === 'a' || ch === 'm' || ch === 'f') continue;
            touchError = `touch: invalid option -- '${ch}'`;
            break;
          }
          if (touchError) break;
          continue;
        }
        targets.push(arg);
      }
      if (touchError) {
        pushOut(touchError, 'error');
        break;
      }
      if (targets.length === 0) {
        pushOut('touch: missing file operand', 'error');
        break;
      }
      let currentRoot = root;
      for (const target of targets) {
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
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('cp', pushOut);
        break;
      }
      let recursive = false;
      let endOfFlags = false;
      let cpError: string | null = null;
      const operands: string[] = [];
      for (const arg of parsed.args) {
        if (!endOfFlags && arg === '--') {
          endOfFlags = true;
          continue;
        }
        if (!endOfFlags && arg.startsWith('-') && arg.length > 1) {
          for (const ch of arg.slice(1)) {
            if (ch === 'r' || ch === 'R' || ch === 'a') recursive = true;
            else if (ch === 'f' || ch === 'v' || ch === 'p') continue;
            else {
              cpError = `cp: invalid option -- '${ch}'`;
              break;
            }
          }
          if (cpError) break;
        } else {
          operands.push(arg);
        }
      }
      if (cpError) {
        pushOut(cpError, 'error');
        break;
      }
      if (operands.length < 2) {
        pushOut('cp: missing destination file operand', 'error');
        break;
      }
      const destArg = operands[operands.length - 1];
      const srcArgs = operands.slice(0, -1).flatMap((a) =>
        expandGlobPaths(root, cwd, effectiveHome, a, effectiveUser, nextState.canonical.bonusUnlocked)
      );
      const destAbs = normalizePath(cwd, destArg, effectiveHome);
      let currentRoot = root;
      let copiedAny = false;
      let lastCopiedDest: string | null = null;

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
          lastCopiedDest = res.finalDestPath;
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
          const reportedDir =
            (lastCopiedDest &&
              status.backupDirs.find(
                (dir) => lastCopiedDest === dir || lastCopiedDest.startsWith(`${dir}/`)
              )) ||
            status.backupDirs[0];
          pushOut(
            `[SYS] Verified mirror of fsociety artifacts archived at ${reportedDir}.`,
            'highlight'
          );
          pushOut(
            `[SYS] Original files in /root/fsociety/ remain intact. Run 'exit' to finish the incident review (run 'exit' again to disconnect).`,
            'system'
          );
        }
      }
      break;
    }

    case 'rm': {
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('rm', pushOut);
        break;
      }
      let recursive = false;
      let force = false;
      let endOfFlags = false;
      let rmError: string | null = null;
      const targets: string[] = [];
      for (const arg of parsed.args) {
        if (!endOfFlags && arg === '--') {
          endOfFlags = true;
          continue;
        }
        if (!endOfFlags && arg.startsWith('-') && arg.length > 1) {
          for (const ch of arg.slice(1)) {
            if (ch === 'r' || ch === 'R') recursive = true;
            else if (ch === 'f') force = true;
            else if (ch === 'v' || ch === 'i') continue;
            else {
              rmError = `rm: invalid option -- '${ch}'`;
              break;
            }
          }
          if (rmError) break;
        } else {
          targets.push(arg);
        }
      }
      if (rmError) {
        pushOut(rmError, 'error');
        break;
      }
      if (targets.length === 0) {
        pushOut('rm: missing operand', 'error');
        break;
      }
      const expandedTargets = targets.flatMap((t) =>
        expandGlobPaths(root, cwd, effectiveHome, t, effectiveUser, nextState.canonical.bonusUnlocked)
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
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('ip', pushOut);
        break;
      }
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
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('traceroute', pushOut);
        break;
      }
      const target = parsed.args[0];
      if (!target) {
        pushOut('Usage: traceroute <host>', 'error');
      } else {
        simulateTraceroute(server, target).forEach((l) => pushOut(l));
      }
      break;
    }

    case 'ssh': {
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('ssh', pushOut);
        break;
      }
      let sshUserOverride: string | undefined;
      let target: string | undefined;
      let invalidFlag: string | null = null;
      const valuedSshFlags = new Set(['-p', '-i', '-o', '-l', '-J', '-c', '-b', '-F']);
      for (let i = 0; i < parsed.args.length; i += 1) {
        const arg = parsed.args[i];
        if (arg === '--') {
          target = parsed.args[i + 1];
          break;
        }
        if (valuedSshFlags.has(arg)) {
          const val = parsed.args[i + 1];
          if (val === undefined) {
            invalidFlag = `ssh: option requires an argument -- ${arg.slice(1)}`;
            break;
          }
          if (arg === '-l') {
            sshUserOverride = val;
          }
          i += 1;
          continue;
        }
        if (arg.startsWith('-l') && arg.length > 2) {
          sshUserOverride = arg.slice(2);
          continue;
        }
        if (/^-(?:[piobFJc][^\s]+|[46qvTtNAX]+)$/.test(arg)) {
          continue;
        }
        if (arg.startsWith('-') && arg.length > 1) {
          invalidFlag = `ssh: unknown option -- ${arg.slice(1)}`;
          break;
        }
        target = arg;
        break;
      }
      if (invalidFlag) {
        pushOut(invalidFlag, 'error');
        break;
      }
      if (!target) {
        pushOut('usage: ssh [user@]hostname', 'error');
        break;
      }
      let sshUser = sshUserOverride ?? nextState.activeUser;
      let sshHost = target;
      if (target.includes('@')) {
        const atIdx = target.indexOf('@');
        const u = target.slice(0, atIdx);
        const h = target.slice(atIdx + 1);
        if (!u) {
          pushOut('ssh: missing username', 'error');
          break;
        }
        sshUser = u;
        sshHost = h;
      }
      if (!sshHost) {
        pushOut('ssh: missing hostname', 'error');
        break;
      }
      if (!resolveServerTarget(sshHost, nextState.activeServer)) {
        pushOut(`ssh: Could not resolve hostname ${sshHost}: Name or service not known`, 'error');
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
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('su', pushOut);
        break;
      }
      const isDash = parsed.args[0] === '-';
      const targetUser = isDash ? (parsed.args[1] ?? 'root') : (parsed.args[0] ?? 'root');
      const targetAccount = server.users[targetUser];
      if (!targetAccount) {
        pushOut(`Unknown id: ${targetUser}`, 'error');
        break;
      }
      // root (or sudo su) and passwordless accounts switch immediately and land in the target user's home directory.
      if (effectiveUser === 'root' || targetAccount.password === '') {
        const prevStack = nextState.userStackByServer?.[nextState.activeServer] ?? [];
        nextState = {
          ...nextState,
          activeUser: targetUser,
          userStackByServer: {
            ...(nextState.userStackByServer ?? { 'LIB-WEB-01': [], BKUW300PS345672: [] }),
            [nextState.activeServer]: [...prevStack, nextState.activeUser],
          },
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
      const currentStack = nextState.userStackByServer?.[nextState.activeServer] ?? [];
      if (currentStack.length > 0) {
        const prevUser = currentStack[currentStack.length - 1];
        const remainingStack = currentStack.slice(0, -1);
        const prevHome = server.users[prevUser]?.homeDir ?? `/home/${prevUser}`;
        nextState = {
          ...nextState,
          activeUser: prevUser,
          userStackByServer: {
            ...(nextState.userStackByServer ?? { 'LIB-WEB-01': [], BKUW300PS345672: [] }),
            [nextState.activeServer]: remainingStack,
          },
          cwdByServer: {
            ...nextState.cwdByServer,
            [nextState.activeServer]: prevHome,
          },
        };
        if (nextState.activeServer === 'BKUW300PS345672') {
          pushOut('logout');
          if (nextState.canonical.readReadme && nextState.ending === null) {
            pushOut(
              `[SSH] Session returned to ${prevUser}@BKUW300PS345672. Run "exit" to disconnect from CS30.`,
              'system'
            );
          }
        } else {
          pushOut(parsed.command);
        }
        break;
      }

      // Backward compatibility for older saves without userStackByServer on LIB-WEB-01
      if (
        !nextState.userStackByServer &&
        nextState.activeUser !== 'library-admin' &&
        nextState.activeServer === 'LIB-WEB-01'
      ) {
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
        const status = inspectFsocietyStatus(root);
        if (nextState.ending === null) {
          // If the payload itself was purged or wiped, finalize Ending A even if readme.txt was left behind.
          if (!status.dirExists || !status.hasDat) {
            nextState = applyEnding(nextState, 'A');
            pushOut('[AUDIT] /root/fsociety/fsociety00.dat purged from BKUW300PS345672.', 'highlight');
            pushOut('[AUDIT] System integrity restored. Ending A unlocked: Corporate Peace.', 'highlight');
            if (nextState.canonical.stealthMonitorSilenced) {
              pushOut(
                '[STEALTH] fsociety-monitor.service was stopped before purge — zero watchdog alerts forwarded.',
                'highlight'
              );
            }
            pushOut(
              '[SYS] Free-roam session kept open on CS30 — type "exit" again to disconnect to LIB-WEB-01.',
              'system'
            );
            break;
          }

          // Explain partial edit if user only removed/altered readme.txt while leaving fsociety00.dat on disk,
          // then still allow clean SSH disconnect back to LIB-WEB-01 so the user is never trapped on CS30.
          if (status.hasDat && !status.hasReadme) {
            pushOut(
              '[AUDIT] /root/fsociety partially altered: fsociety00.dat still remains on disk.',
              'error'
            );
            pushOut(
              '[HINT] Reconnect to CS30 and delete /root/fsociety/fsociety00.dat to finish purge (Ending A), or restore "LEAVE ME HERE" in /root/fsociety/readme.txt.',
              'system'
            );
          } else if (nextState.canonical.readReadme && status.originalsIntact) {
            if (status.hasBackupCopy) {
              nextState = applyEnding(nextState, 'C');
              pushOut(
                '[SYS] Ending unlocked. Free-roam session kept open on CS30 — type "exit" again to disconnect to LIB-WEB-01.',
                'system'
              );
              pushOut('[AUDIT] Originals preserved. Verified mirror archived. Ending C unlocked.', 'highlight');
              if (nextState.canonical.stealthMonitorSilenced) {
                pushOut(
                  '[STEALTH] fsociety-monitor.service was stopped before exit — zero watchdog alerts forwarded.',
                  'highlight'
                );
              }
              break;
            }
            const elliotProtocolComplete =
              nextState.discoveredClues.includes('elliot-astsu-info') &&
              nextState.discoveredClues.includes('elliot-ps-root') &&
              nextState.canonical.visitedFsocietyDir &&
              nextState.canonical.readReadme;
            if (elliotProtocolComplete) {
              nextState = applyEnding(nextState, 'D');
              pushOut(
                '[SYS] Ending unlocked. Free-roam session kept open on CS30 — type "exit" again to disconnect to LIB-WEB-01.',
                'system'
              );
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
            pushOut(
              '[SYS] Ending unlocked. Free-roam session kept open on CS30 — type "exit" again to disconnect to LIB-WEB-01.',
              'system'
            );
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

        // Disconnect back to origin server/user (LIB-WEB-01 / library-admin by default)
        const returnTarget = nextState.sshReturnByServer?.['BKUW300PS345672'] ?? {
          server: 'LIB-WEB-01' as const,
          user: 'library-admin',
        };
        const nextReturnMap = { ...(nextState.sshReturnByServer ?? {}) };
        delete nextReturnMap['BKUW300PS345672'];
        nextState = {
          ...nextState,
          activeServer: returnTarget.server,
          activeUser: returnTarget.user,
          sshReturnByServer: nextReturnMap,
          transitionPhase: 'idle',
        };
        pushOut('Connection to 10.30.14.30 closed.');
        break;
      }

      // If the player SSH'd back to LIB-WEB-01 from CS30, return to that session instead of closing VNC
      const libReturnTarget = nextState.sshReturnByServer?.['LIB-WEB-01'];
      if (libReturnTarget && libReturnTarget.server !== 'LIB-WEB-01') {
        const nextReturnMap = { ...(nextState.sshReturnByServer ?? {}) };
        delete nextReturnMap['LIB-WEB-01'];
        nextState = {
          ...nextState,
          activeServer: libReturnTarget.server,
          activeUser: libReturnTarget.user,
          sshReturnByServer: nextReturnMap,
          transitionPhase:
            libReturnTarget.server === 'BKUW300PS345672' ? 'ecorp_active' : 'idle',
        };
        pushOut('Connection to 10.12.4.18 closed.');
        break;
      }

      // On LIB-WEB-01 (root of stack): close VNC console back to Admin Portal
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
      if (
        nextState.discoveredClues.includes('hidden-lights') &&
        nextState.discoveredClues.includes('hidden-tinsel')
      ) {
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
      if (
        nextState.discoveredClues.includes('hidden-snow') &&
        nextState.discoveredClues.includes('hidden-tinsel')
      ) {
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

    case 'tinsel':
    case 'мишура': {
      const parsedTinsel = parseTinselCommandArgs(parsed.args);
      if (parsedTinsel.action === 'error') {
        pushOut(parsedTinsel.message, 'error');
        break;
      }
      const recordTinselHoliday = (s: GameState): GameState => {
        const updated = recordClue(s, 'hidden-tinsel');
        if (
          updated.discoveredClues.includes('hidden-snow') &&
          updated.discoveredClues.includes('hidden-lights')
        ) {
          return unlockAchievement(updated, 'ach-holiday-spirit');
        }
        return updated;
      };
      if (parsedTinsel.action === 'toggle') {
        const enabled = !nextState.tinselActive;
        const activeColor = nextState.tinselColor || 'current';
        nextState = { ...nextState, tinselActive: enabled, tinselColor: activeColor };
        if (enabled) nextState = recordTinselHoliday(nextState);
        const palette = resolveTerminalTinselPalette(activeColor, nextState.activeServer);
        pushOut(
          enabled
            ? `[VISUAL] Terminal perimeter tinsel activated (${palette.label}).`
            : '[VISUAL] Terminal perimeter tinsel deactivated.',
          'highlight'
        );
        break;
      }
      if (parsedTinsel.action === 'off') {
        nextState = { ...nextState, tinselActive: false };
        pushOut('[VISUAL] Terminal perimeter tinsel deactivated.', 'highlight');
        break;
      }
      if (parsedTinsel.action === 'on') {
        const activeColor = nextState.tinselColor || 'current';
        nextState = { ...nextState, tinselActive: true, tinselColor: activeColor };
        nextState = recordTinselHoliday(nextState);
        const palette = resolveTerminalTinselPalette(activeColor, nextState.activeServer);
        pushOut(`[VISUAL] Terminal perimeter tinsel activated (${palette.label}).`, 'highlight');
        break;
      }
      nextState = {
        ...nextState,
        tinselActive: true,
        tinselColor: parsedTinsel.color,
      };
      nextState = recordTinselHoliday(nextState);
      const palette = resolveTerminalTinselPalette(parsedTinsel.color, nextState.activeServer);
      pushOut(
        `[VISUAL] Terminal perimeter tinsel set to ${palette.label}.`,
        'highlight'
      );
      break;
    }

    case 'princest':
    case 'принцест': {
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
      if (hasHelpFlag(parsed.args)) {
        pushOut(`Usage: ${parsed.command} [options] command`);
        pushOut('Commands: update | install <pkg> | reinstall <pkg>');
        break;
      }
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
          parsed.args.find((arg) => {
            const lower = arg.toLowerCase();
            return !arg.startsWith('-') && lower !== 'install' && lower !== 'reinstall';
          }) ?? '';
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

    case 'whiterose': {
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
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('crontab', pushOut);
        break;
      }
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
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('ping', pushOut);
        break;
      }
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
      if (hasHelpFlag(parsed.args)) {
        pushCommandHelp('whois', pushOut);
        break;
      }
      let whoisError: string | null = null;
      let domainArg = '';
      for (const arg of parsed.args) {
        if (arg === '-H' || arg === '--hide-legal' || arg === '--verbose') {
          continue;
        }
        if (arg.startsWith('-') && arg.length > 1) {
          whoisError = `whois: invalid option -- '${arg.replace(/^-+/, '')}'`;
          break;
        }
        if (!domainArg) domainArg = arg;
      }
      if (whoisError) {
        pushOut(whoisError, 'error');
        break;
      }
      const domain = domainArg.trim().toLowerCase();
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

    case 'iddqd': {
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
      const existingReturn = nextState.sshReturnByServer?.BKUW300PS345672;
      const returnTarget =
        nextState.activeServer === 'BKUW300PS345672'
          ? existingReturn
          : { server: nextState.activeServer, user: nextState.activeUser };
      const nextReturnMap = { ...(nextState.sshReturnByServer ?? {}) };
      if (nextState.activeServer === 'LIB-WEB-01') {
        delete nextReturnMap['LIB-WEB-01'];
      }
      if (returnTarget) {
        nextReturnMap.BKUW300PS345672 = returnTarget;
      }
      const next: GameState = {
        ...recordClue(nextState, 'ecorp-ssh-connected'),
        activeServer: 'BKUW300PS345672',
        activeUser: targetUser,
        cwdByServer: {
          ...nextState.cwdByServer,
          BKUW300PS345672:
            targetServer.users[targetUser]?.homeDir ?? '/home/e_maint',
        },
        userStackByServer: {
          'LIB-WEB-01': nextState.userStackByServer?.['LIB-WEB-01'] ?? [],
          BKUW300PS345672: [],
        },
        sshReturnByServer: nextReturnMap,
        transitionPhase: 'dimming',
        terminalLines: [...nextState.terminalLines, ...outputLines, ...motdLines],
      };
      return {
        nextState: next,
        startEcorpTransition: true,
      };
    }

    case 'sort':
    case 'uniq': {
      const cmdName = parsed.command;
      const flagArgs: string[] = [];
      const fileArgs: string[] = [];
      let endOfFlags = false;
      for (const arg of parsed.args) {
        if (!endOfFlags && arg === '--') {
          endOfFlags = true;
          continue;
        }
        if (!endOfFlags && arg.startsWith('-') && arg.length > 1) {
          flagArgs.push(arg);
        } else {
          fileArgs.push(arg);
        }
      }
      if (fileArgs.length === 0) {
        pushOut(`Usage: ${cmdName} [options] <file...> (or pipe via | ${cmdName})`, 'error');
        break;
      }
      const expandedFiles = fileArgs.flatMap((t) =>
        expandGlobPaths(root, cwd, effectiveHome, t, effectiveUser, nextState.canonical.bonusUnlocked)
      );
      const collectedLines: string[] = [];
      let hadValidFile = false;
      for (const target of expandedFiles) {
        const abs = normalizePath(cwd, target, effectiveHome);
        const res = readFileContent(
          root,
          abs,
          effectiveUser,
          nextState.canonical.bonusUnlocked,
          cmdName
        );
        if (!res.ok) {
          pushOut(res.error, 'error');
          continue;
        }
        hadValidFile = true;
        const lines = res.content === '' ? [] : res.content.replace(/\n$/, '').split('\n');
        collectedLines.push(...lines);
      }
      if (hadValidFile) {
        const stageRes = executePipeStage(collectedLines, cmdName, flagArgs);
        if (!stageRes.ok) {
          pushOut(stageRes.error, 'error');
        } else {
          stageRes.lines.forEach((l) => pushOut(l));
        }
      }
      break;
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

function executePipeStage(
  lines: string[],
  cmd: string,
  args: string[]
): { ok: true; lines: string[] } | { ok: false; error: string } {
  if (cmd === 'cat') {
    const numberAll = args.includes('-n') || args.includes('--number');
    const numberNonBlank = args.includes('-b') || args.includes('--number-nonblank');
    const squeezeBlank = args.includes('-s') || args.includes('--squeeze-blank');
    const out: string[] = [];
    let prevBlank = false;
    let num = 0;
    for (const line of lines) {
      const clean = stripAnsi(line);
      const isBlank = clean === '';
      if (squeezeBlank && isBlank && prevBlank) continue;
      prevBlank = isBlank;
      if (numberNonBlank) {
        if (!isBlank) {
          num += 1;
          out.push(`${String(num).padStart(6, ' ')}\t${line}`);
        } else {
          out.push(line);
        }
      } else if (numberAll) {
        num += 1;
        out.push(`${String(num).padStart(6, ' ')}\t${line}`);
      } else {
        out.push(line);
      }
    }
    return { ok: true, lines: out };
  }

  if (cmd === 'less' || cmd === 'more') {
    const showNums = args.includes('-N');
    return {
      ok: true,
      lines: showNums
        ? lines.map((l, idx) => `${String(idx + 1).padStart(6, ' ')}  ${l}`)
        : lines,
    };
  }

  if (cmd === 'head' || cmd === 'tail') {
    let n = 10;
    let fromStart: number | null = null;
    let excludeLast: number | null = null;
    for (let i = 0; i < args.length; i += 1) {
      const arg = args[i];
      const setVal = (raw: string): boolean => {
        if (cmd === 'tail' && /^\+\d+$/.test(raw)) {
          fromStart = Math.max(1, Number(raw.slice(1)));
          return true;
        }
        if (cmd === 'head' && /^-\d+$/.test(raw)) {
          excludeLast = Number(raw.slice(1));
          return true;
        }
        const parsed = Number(raw);
        if (!Number.isInteger(parsed) || parsed < 0) return false;
        n = parsed;
        return true;
      };
      if (arg === '-n' || arg === '--lines') {
        if (!setVal(args[i + 1] ?? '')) {
          return { ok: false, error: `${cmd}: invalid number of lines` };
        }
        i += 1;
      } else if (arg.startsWith('--lines=')) {
        if (!setVal(arg.slice('--lines='.length))) {
          return { ok: false, error: `${cmd}: invalid number of lines` };
        }
      } else if (/^-n\d+$/.test(arg)) {
        n = Number(arg.slice(2));
      } else if (cmd === 'tail' && /^\+\d+$/.test(arg)) {
        fromStart = Math.max(1, Number(arg.slice(1)));
      } else if (/^-\d+$/.test(arg)) {
        n = Number(arg.slice(1));
      }
    }
    if (cmd === 'head') {
      if (excludeLast !== null) {
        return { ok: true, lines: lines.slice(0, Math.max(0, lines.length - excludeLast)) };
      }
      return { ok: true, lines: n === 0 ? [] : lines.slice(0, n) };
    }
    if (fromStart !== null) {
      return { ok: true, lines: lines.slice(fromStart - 1) };
    }
    return { ok: true, lines: n === 0 ? [] : lines.slice(-n) };
  }

  if (cmd === 'wc') {
    let showL = args.includes('-l') || args.includes('--lines');
    let showW = args.includes('-w') || args.includes('--words');
    let showC = args.includes('-c') || args.includes('--bytes');
    let showM = args.includes('-m') || args.includes('--chars');
    for (const arg of args) {
      if (arg.startsWith('-') && !arg.startsWith('--')) {
        if (arg.includes('l')) showL = true;
        if (arg.includes('w')) showW = true;
        if (arg.includes('c')) showC = true;
        if (arg.includes('m')) showM = true;
      }
    }
    if (!showL && !showW && !showC && !showM) {
      showL = true;
      showW = true;
      showC = true;
    }
    const cleanLines = lines.map((l) => stripAnsi(l));
    const lineCount = cleanLines.length;
    const joined = cleanLines.join('\n');
    const wordCount = joined.trim() === '' ? 0 : joined.trim().split(/\s+/).length;
    const charCount = lineCount === 0 ? 0 : Array.from(joined).length + 1;
    const byteCount = lineCount === 0 ? 0 : new TextEncoder().encode(joined).length + 1;
    const cols: string[] = [];
    if (showL) cols.push(String(lineCount));
    if (showW) cols.push(String(wordCount));
    if (showM) cols.push(String(charCount));
    if (showC) cols.push(String(byteCount));
    if (cols.length === 1) return { ok: true, lines: [cols[0]] };
    return { ok: true, lines: [cols.map((c) => c.padStart(6)).join(' ').trimStart()] };
  }

  if (cmd === 'sort') {
    let reverse = false;
    let numeric = false;
    let unique = false;
    let ignoreCase = false;
    for (const arg of args) {
      if (arg === '--reverse') reverse = true;
      else if (arg === '--numeric-sort') numeric = true;
      else if (arg === '--unique') unique = true;
      else if (arg === '--ignore-case') ignoreCase = true;
      else if (arg.startsWith('-') && !arg.startsWith('--')) {
        if (arg.includes('r')) reverse = true;
        if (arg.includes('n')) numeric = true;
        if (arg.includes('u')) unique = true;
        if (arg.includes('f')) ignoreCase = true;
      }
    }
    let sorted = [...lines].sort((a, b) => {
      const ca = stripAnsi(a);
      const cb = stripAnsi(b);
      if (numeric) {
        const na = parseFloat(ca) || 0;
        const nb = parseFloat(cb) || 0;
        if (na !== nb) return na - nb;
      }
      const sa = ignoreCase ? ca.toLowerCase() : ca;
      const sb = ignoreCase ? cb.toLowerCase() : cb;
      return sa.localeCompare(sb);
    });
    if (unique) {
      const seen = new Set<string>();
      sorted = sorted.filter((l) => {
        const k = ignoreCase ? stripAnsi(l).toLowerCase() : stripAnsi(l);
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
    }
    if (reverse) sorted.reverse();
    return { ok: true, lines: sorted };
  }

  if (cmd === 'uniq') {
    let count = false;
    let ignoreCase = false;
    let dupOnly = false;
    let uniqueOnly = false;
    for (const arg of args) {
      if (arg === '--count') count = true;
      else if (arg === '--ignore-case') ignoreCase = true;
      else if (arg === '--repeated') dupOnly = true;
      else if (arg === '--unique') uniqueOnly = true;
      else if (arg.startsWith('-') && !arg.startsWith('--')) {
        if (arg.includes('c')) count = true;
        if (arg.includes('i')) ignoreCase = true;
        if (arg.includes('d')) dupOnly = true;
        if (arg.includes('u')) uniqueOnly = true;
      }
    }
    const groups: Array<{ line: string; key: string; count: number }> = [];
    for (const line of lines) {
      const key = ignoreCase ? stripAnsi(line).toLowerCase() : stripAnsi(line);
      const last = groups[groups.length - 1];
      if (last && last.key === key) {
        last.count += 1;
      } else {
        groups.push({ line, key, count: 1 });
      }
    }
    const filtered = groups.filter((g) => {
      if (dupOnly) return g.count > 1;
      if (uniqueOnly) return g.count === 1;
      return true;
    });
    return {
      ok: true,
      lines: filtered.map((g) => (count ? `${String(g.count).padStart(7)} ${g.line}` : g.line)),
    };
  }

  if (cmd === 'grep' || cmd === 'cpuset') {
    const isCpuset = cmd === 'cpuset';
    const parsedGrep = isCpuset
      ? parseGrepArgs([])
      : parseGrepArgs(args);
    if (!parsedGrep.ok) {
      return { ok: false, error: parsedGrep.error };
    }
    const {
      ignoreCase,
      invert,
      recursive,
      countOnly,
      lineNumbers,
      extendedRegex,
      fixedStrings,
      wordMatch,
      filesWithMatches,
      onlyMatching,
      quiet,
      maxCount,
      beforeContext,
      afterContext,
      explicitPatterns,
      positional: pos,
    } = parsedGrep.options;

    if (!isCpuset && recursive) {
      return { ok: false, error: 'grep: -r is not supported on piped input' };
    }

    const patterns = isCpuset
      ? ['cpuset']
      : explicitPatterns.length > 0
        ? explicitPatterns
        : pos.length > 0
          ? [pos.join(' ')]
          : [];
    if (patterns.length === 0) {
      return { ok: true, lines };
    }
    const compiled = compileGrepRegex(patterns, {
      ignoreCase,
      extendedRegex,
      fixedStrings,
      wordMatch,
    });
    if (!compiled.ok) {
      return { ok: false, error: compiled.error };
    }
    const regex = compiled.regex;
    const matchedIdx = new Set<number>();
    lines.forEach((rawLine, idx) => {
      if (maxCount !== null && matchedIdx.size >= maxCount) return;
      const clean = stripAnsi(rawLine);
      regex.lastIndex = 0;
      const hit = regex.test(clean);
      if (invert ? !hit : hit) matchedIdx.add(idx);
    });

    if (quiet) return { ok: true, lines: [] };
    if (filesWithMatches) {
      return { ok: true, lines: matchedIdx.size > 0 ? ['(standard input)'] : [] };
    }
    if (countOnly) return { ok: true, lines: [String(matchedIdx.size)] };

    const toEmit = new Set<number>();
    for (const idx of matchedIdx) {
      const start = Math.max(0, idx - beforeContext);
      const end = Math.min(lines.length - 1, idx + afterContext);
      for (let k = start; k <= end; k += 1) toEmit.add(k);
    }

    const out: string[] = [];
    for (const idx of Array.from(toEmit).sort((a, b) => a - b)) {
      const clean = stripAnsi(lines[idx]);
      if (onlyMatching && matchedIdx.has(idx) && !invert) {
        regex.lastIndex = 0;
        const ms = clean.match(regex) ?? [];
        for (const m of ms) {
          out.push(lineNumbers ? `${idx + 1}:${m}` : m);
        }
      } else {
        const sep = matchedIdx.has(idx) ? ':' : '-';
        out.push(lineNumbers ? `${idx + 1}${sep}${lines[idx]}` : lines[idx]);
      }
    }
    return { ok: true, lines: out };
  }

  return { ok: false, error: `-bash: ${cmd}: command not found` };
}

function executeCommandPipeline(
  state: GameState,
  parts: string[],
  bypassSudoCheck = false,
  bypassWhatisitConfirm = false
): CommandResult {
  const firstResult = executeParsedCommand(state, parts[0], bypassSudoCheck, bypassWhatisitConfirm);
  if (firstResult.nextState.pendingPrompt && parts.length > 1) {
    return {
      ...firstResult,
      nextState: {
        ...firstResult.nextState,
        pendingPrompt: {
          ...firstResult.nextState.pendingPrompt,
          pendingPipelineParts: parts,
        },
      },
    };
  }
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

  let firstState = firstResult.nextState;
  const firstParsed = parseCommand(parts[0]);
  if (
    firstState.activeServer === 'BKUW300PS345672' &&
    firstParsed &&
    (firstParsed.command === 'ps' ||
      (firstParsed.command === 'sudo' && firstParsed.args.includes('ps'))) &&
    parts.slice(1).some((stage) => {
      const sp = parseCommand(stage);
      return (
        sp &&
        (sp.command === 'grep' || sp.command === 'egrep' || sp.command === 'fgrep') &&
        /\broot\b/i.test(sp.args.join(' '))
      );
    })
  ) {
    firstState = recordClue(firstState, 'elliot-ps-root');
  }
  const startLineCount = state.terminalLines.length;
  const firstAdded = firstState.terminalLines.slice(startLineCount);
  const firstErrorLines = firstAdded.filter((line) => line.kind === 'error');
  let lines = firstAdded
    .filter((line) => line.kind !== 'error')
    .map((line) => line.text);
  const extraErrorLines: string[] = [];

  for (const stage of parts.slice(1)) {
    const stageParsed = parseCommand(stage);
    if (!stageParsed) continue;
    const stageRes = executePipeStage(lines, stageParsed.command, stageParsed.args);
    if (!stageRes.ok) {
      if (!stageParsed.suppressStderr) {
        if (stageParsed.mergeStderrToStdout) {
          lines = stageParsed.suppressStdout ? [] : [stageRes.error];
          continue;
        }
        extraErrorLines.push(stageRes.error);
      }
      lines = [];
      break;
    }
    lines = stageParsed.suppressStdout ? [] : stageRes.lines;
  }

  const rebuiltLines: TerminalLine[] = [
    ...firstErrorLines,
    ...lines.map((text) => mkLine('output', text)),
    ...extraErrorLines.map((text) => mkLine('error', text)),
  ];
  return {
    nextState: {
      ...firstState,
      terminalLines: [...firstState.terminalLines.slice(0, startLineCount), ...rebuiltLines],
    },
    ...(firstResult.playSoundpad ? { playSoundpad: true } : {}),
    ...(firstResult.playSoundpadFile ? { playSoundpadFile: firstResult.playSoundpadFile } : {}),
  };
}

function expandBangBangOutsideQuotes(
  input: string,
  previousCommand: string | undefined
): { value: string; error: string | null } {
  let inSingle = false;
  let inDouble = false;
  let out = '';
  let found = false;
  const isBoundary = (ch: string | undefined) => ch === undefined || /[\s|;&()]/.test(ch);

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (ch === '\\' && !inSingle && i + 1 < input.length) {
      out += ch + input[i + 1];
      i += 1;
      continue;
    }
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      out += ch;
      continue;
    }
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      out += ch;
      continue;
    }
    if (
      !inSingle &&
      !inDouble &&
      ch === '!' &&
      input[i + 1] === '!' &&
      isBoundary(input[i - 1]) &&
      isBoundary(input[i + 2])
    ) {
      found = true;
      if (!previousCommand) {
        return { value: input, error: 'bash: !!: event not found' };
      }
      out += previousCommand;
      i += 1;
      continue;
    }
    out += ch;
  }

  return { value: found ? out : input, error: null };
}

export function cancelTerminalInput(state: GameState, currentInput: string): GameState {
  const promptParts = getPromptParts(state);
  if (state.pendingPrompt) {
    const displayText =
      state.pendingPrompt.type === 'whatisit-confirm' ? `${currentInput}^C` : '^C';
    return {
      ...state,
      pendingPrompt: null,
      terminalLines: [
        ...state.terminalLines,
        mkLine('command', `${state.pendingPrompt.promptLabel} ${displayText}`, {
          prompt: promptParts,
          commandText: displayText,
        }),
      ],
    };
  }
  const text = `${currentInput}^C`;
  return {
    ...state,
    terminalLines: [
      ...state.terminalLines,
      mkLine('command', `${promptParts.label} ${text}`, {
        prompt: promptParts,
        commandText: text,
      }),
    ],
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
        if (prompt.pendingPipelineParts && prompt.pendingPipelineParts.length > 1) {
          return executeCommandPipeline(clearedState, prompt.pendingPipelineParts, false, true);
        }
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
      const targetHome = auth.targetServer.users[auth.user]?.homeDir ?? `/home/${auth.user}`;
      const motdLines = auth.targetServer.motd.map((t) => mkLine('system', t));
      const isEnteringEcorp = targetId === 'BKUW300PS345672';
      const isSameServer = targetId === state.activeServer;
      const baseAfterClue = isEnteringEcorp
        ? recordClue(clearedState, 'ecorp-ssh-connected')
        : clearedState;
      const nextReturnMap = { ...(clearedState.sshReturnByServer ?? {}) };
      if (!isSameServer) {
        if (state.activeServer === 'LIB-WEB-01' && targetId === 'BKUW300PS345672') {
          delete nextReturnMap['LIB-WEB-01'];
        }
        nextReturnMap[targetId] = { server: state.activeServer, user: state.activeUser };
      }
      const prevStack = clearedState.userStackByServer?.[targetId] ?? [];
      const nextStack = isSameServer
        ? prevStack.length > 0
          ? [...prevStack, state.activeUser]
          : []
        : [];

      const nextState: GameState = {
        ...baseAfterClue,
        activeServer: targetId,
        activeUser: auth.user,
        cwdByServer: {
          ...clearedState.cwdByServer,
          [targetId]: targetHome,
        },
        userStackByServer: {
          ...(clearedState.userStackByServer ?? { 'LIB-WEB-01': [], BKUW300PS345672: [] }),
          [targetId]: nextStack,
        },
        sshReturnByServer: nextReturnMap,
        transitionPhase: isEnteringEcorp
          ? isSameServer
            ? state.transitionPhase
            : 'dimming'
          : 'idle',
        terminalLines: [
          ...clearedState.terminalLines,
          ...motdLines,
        ],
      };

      return {
        nextState,
        startEcorpTransition: isEnteringEcorp && !isSameServer,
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
      if (prompt.pendingPipelineParts && prompt.pendingPipelineParts.length > 1) {
        return executeCommandPipeline(authedState, prompt.pendingPipelineParts, true, false);
      }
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
      const prevStack = clearedState.userStackByServer?.[clearedState.activeServer] ?? [];
      let nextState: GameState = {
        ...clearedState,
        activeUser: prompt.targetUser,
        userStackByServer: {
          ...(clearedState.userStackByServer ?? { 'LIB-WEB-01': [], BKUW300PS345672: [] }),
          [clearedState.activeServer]: [...prevStack, clearedState.activeUser],
        },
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

  const previousCommand = state.commandHistory[state.commandHistory.length - 1];
  const expanded = expandBangBangOutsideQuotes(rawInput, previousCommand);
  const expansionError = expanded.error;
  const effectiveInput = expanded.value;

  const trimmed = effectiveInput.trim();
  const promptParts = getPromptParts(state);
  const cmdLine = mkLine('command', `${promptParts.label} ${effectiveInput}`, {
    prompt: promptParts,
    commandText: effectiveInput,
  });

  if (expansionError) {
    return {
      nextState: {
        ...state,
        terminalLines: [...state.terminalLines, cmdLine, mkLine('error', expansionError)],
      },
    };
  }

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
