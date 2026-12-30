import { buildStructuredHelpLines, getCommandHelpLines } from './commandHelp';
import { getServerConfig } from './network';
import { GameState, TerminalLine, VfsNode } from './types';
import {
  canExecute,
  canRead,
  expandGlobPaths,
  formatPermissions,
  getNodeWithTraversal,
  getUtf8ByteLength,
  normalizePath,
  readFileContent,
} from './vfs';

export { buildStructuredHelpLines };

export interface SimpleCommandOutput {
  lines: Array<{ kind: TerminalLine['kind']; text: string }>;
  clueIds?: string[];
  readReadme?: boolean;
  inspectedDat?: boolean;
}

export const PUBLIC_COMMANDS_BIN_MAP: Record<string, string> = {
  help: 'help is a shell builtin',
  man: '/usr/bin/man',
  clear: '/usr/bin/clear',
  history: 'history is a shell builtin',
  pwd: '/bin/pwd',
  echo: '/bin/echo',
  date: '/bin/date',
  whoami: '/usr/bin/whoami',
  id: '/usr/bin/id',
  hostname: '/bin/hostname',
  uname: '/bin/uname',
  uptime: '/usr/bin/uptime',
  who: '/usr/bin/who',
  w: '/usr/bin/w',
  env: '/usr/bin/env',
  printenv: '/bin/printenv',
  which: '/usr/bin/which',
  ls: '/bin/ls',
  cd: 'cd is a shell builtin',
  cat: '/bin/cat',
  head: '/usr/bin/head',
  tail: '/usr/bin/tail',
  less: '/usr/bin/less',
  more: '/bin/more',
  wc: '/usr/bin/wc',
  mkdir: '/bin/mkdir',
  touch: '/bin/touch',
  cp: '/bin/cp',
  rm: '/bin/rm',
  chmod: '/bin/chmod',
  nano: '/usr/bin/nano',
  find: '/usr/bin/find',
  grep: '/bin/grep',
  stat: '/usr/bin/stat',
  file: '/usr/bin/file',
  du: '/usr/bin/du',
  df: '/bin/df',
  free: '/usr/bin/free',
  ps: '/bin/ps',
  top: '/usr/bin/top',
  htop: '/usr/bin/htop',
  pstree: '/usr/bin/pstree',
  lsof: '/usr/bin/lsof',
  dmesg: '/bin/dmesg',
  vmstat: '/usr/bin/vmstat',
  iostat: '/usr/bin/iostat',
  watch: '/usr/bin/watch',
  neofetch: '/usr/bin/neofetch',
  systemctl: '/bin/systemctl',
  service: '/usr/sbin/service',
  journalctl: '/bin/journalctl',
  ip: '/sbin/ip',
  netstat: '/bin/netstat',
  iptables: '/sbin/iptables',
  'iptables-save': '/sbin/iptables-save',
  iftop: '/usr/sbin/iftop',
  nload: '/usr/bin/nload',
  ping: '/bin/ping',
  whois: '/usr/bin/whois',
  crontab: '/usr/bin/crontab',
  traceroute: '/usr/sbin/traceroute',
  ssh: '/usr/bin/ssh',
  sudo: '/usr/bin/sudo',
  su: '/bin/su',
  exit: 'exit is a shell builtin',
  logout: 'logout is a shell builtin',
  leave: 'leave is a shell builtin',
  reboot: '/sbin/reboot',
  shutdown: '/sbin/shutdown',
  poweroff: '/sbin/poweroff',
  halt: '/sbin/halt',
  apt: '/usr/bin/apt',
  'apt-get': '/usr/bin/apt-get',
  astsu: '/usr/local/sbin/astsu',
  astu: '/usr/local/sbin/astu',
  '/dir': '/usr/local/sbin/dir',
};

function helpOutputFor(commandName: string): SimpleCommandOutput {
  const lines = getCommandHelpLines(commandName, 'help') ?? [
    { kind: 'error' as const, text: `${commandName}: no help available` },
  ];
  return { lines };
}

export function runNeofetch(
  state: GameState,
  effectiveUser: string,
  args: string[] = []
): SimpleCommandOutput {
  if (args.includes('-h') || args.includes('--help')) {
    return helpOutputFor('neofetch');
  }
  const server = getServerConfig(state.activeServer);
  const hw = server.hardware;
  if (!hw) {
    return {
      lines: [
        {
          kind: 'error',
          text: `neofetch: unsupported or unconfigured system (${state.activeServer})`,
        },
      ],
    };
  }

  const servicesMap = state.services[state.activeServer] ?? {};
  const totalServices = Object.keys(servicesMap).length;
  const activeServices = Object.values(servicesMap).filter(
    (s) => s.activeState === 'active'
  ).length;
  const userCount = Object.keys(server.users).length;
  const diskPct = Math.round((hw.diskUsedGiB / hw.diskTotalGiB) * 100);
  const memPct = Math.round((hw.memoryUsedMiB / hw.memoryTotalMiB) * 100);

  const colorCode = hw.accentColor === 'red' ? '1;31' : '1;36';
  const labelCode = hw.accentColor === 'red' ? '1;33' : '1;34';

  const headerText = `${effectiveUser}@${server.hostname}`;
  const infoLines = [
    `\x1b[${colorCode}m${effectiveUser}\x1b[0m@\x1b[${colorCode}m${server.hostname}\x1b[0m`,
    '-'.repeat(headerText.length),
    `\x1b[${labelCode}mOS\x1b[0m: ${server.os} ${server.arch}`,
    `\x1b[${labelCode}mHost\x1b[0m: ${hw.hostModel}`,
    `\x1b[${labelCode}mKernel\x1b[0m: ${hw.kernelRelease}`,
    `\x1b[${labelCode}mUptime\x1b[0m: ${hw.uptimeText}`,
    `\x1b[${labelCode}mServices\x1b[0m: ${activeServices} active / ${totalServices} loaded (systemd)`,
    `\x1b[${labelCode}mShell\x1b[0m: ${hw.shell}`,
    `\x1b[${labelCode}mTerminal\x1b[0m: ${hw.terminal}`,
    `\x1b[${labelCode}mCPU\x1b[0m: ${hw.cpu}`,
    `\x1b[${labelCode}mMemory\x1b[0m: ${hw.memoryUsedMiB} MiB / ${hw.memoryTotalMiB} MiB (${memPct}%)`,
    `\x1b[${labelCode}mDisk (/)\x1b[0m: ${hw.diskUsedGiB.toFixed(1)} GiB / ${hw.diskTotalGiB.toFixed(1)} GiB (${diskPct}%)`,
    `\x1b[${labelCode}mUsers\x1b[0m: ${userCount} configured`,
    '',
    '\x1b[40m   \x1b[41m   \x1b[42m   \x1b[43m   \x1b[44m   \x1b[45m   \x1b[46m   \x1b[47m   \x1b[0m',
  ];

  const rowCount = Math.max(hw.asciiArt.length, infoLines.length);
  const blankLogo = ' '.repeat(hw.asciiArt[0]?.length ?? 30);
  const lines: SimpleCommandOutput['lines'] = [];

  for (let i = 0; i < rowCount; i++) {
    const logoPart = hw.asciiArt[i] ?? blankLogo;
    const infoPart = infoLines[i] ?? '';
    lines.push({
      kind: 'output',
      text: `\x1b[${colorCode}m${logoPart}\x1b[0m  ${infoPart}`,
    });
  }

  return { lines };
}

export interface ProcEntry {
  user: string;
  pid: number;
  ppid?: number;
  cpu: string;
  mem: string;
  vsz: number;
  rss: number;
  shr?: number;
  tty: string;
  stat: string;
  start: string;
  time: string;
  command: string;
}

export function buildProcessList(state: GameState, effectiveUser: string): ProcEntry[] {
  const server = getServerConfig(state.activeServer);
  const totalMemKiB = (server.hardware?.memoryTotalMiB ?? 1024) * 1024;
  const procs: ProcEntry[] = [
    {
      user: 'root',
      pid: 1,
      ppid: 0,
      cpu: '0.0',
      mem: '0.3',
      vsz: 19840,
      rss: 3120,
      shr: 1180,
      tty: '?',
      stat: 'Ss',
      start: 'Nov17',
      time: '0:04',
      command: '/sbin/init',
    },
    {
      user: 'root',
      pid: 2,
      ppid: 0,
      cpu: '0.0',
      mem: '0.0',
      vsz: 0,
      rss: 0,
      shr: 0,
      tty: '?',
      stat: 'S',
      start: 'Nov17',
      time: '0:00',
      command: '[kthreadd]',
    },
  ];

  const services = Object.values(state.services[state.activeServer] ?? {});
  for (const svc of services) {
    if (svc.activeState === 'active' && svc.pid !== null) {
      const memM = parseFloat(svc.memory) || 4;
      const rss = Math.round(memM * 1024);
      const vsz = rss * 4;
      const memPct = ((rss / totalMemKiB) * 100).toFixed(1);
      procs.push({
        user: svc.user,
        pid: svc.pid,
        ppid: 1,
        cpu: svc.name.includes('monitor') ? '0.3' : '0.1',
        mem: memPct,
        vsz,
        rss,
        shr: Math.round(rss * 0.35),
        tty: '?',
        stat: 'Ss',
        start: 'Nov17',
        time: '0:12',
        command: svc.execStart,
      });
    }
  }

  procs.push({
    user: effectiveUser,
    pid: 4812,
    ppid: 1,
    cpu: '0.0',
    mem: '0.2',
    vsz: 21420,
    rss: 3480,
    shr: 1620,
    tty: 'pts/0',
    stat: 'Ss',
    start: '02:00',
    time: '0:00',
    command: '-bash',
  });

  return procs.sort((a, b) => a.pid - b.pid);
}

export function runPsCommand(
  state: GameState,
  args: string[],
  effectiveUser: string
): SimpleCommandOutput {
  if (args.includes('-h') || args.includes('--help')) {
    return helpOutputFor('ps');
  }

  let showAll = false;
  let filterUser: string | null = null;
  let filterPid: number | null = null;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (
      arg === 'aux' ||
      arg === '-aux' ||
      arg === 'ax' ||
      arg === '-ax' ||
      arg === 'axu' ||
      arg === '-axu' ||
      arg === '-ef' ||
      arg === '-e' ||
      arg === '-A' ||
      arg === '-a'
    ) {
      showAll = true;
    } else if (arg === '-u' || arg === '-U' || arg === '--user') {
      const val = args[i + 1];
      if (!val) {
        return { lines: [{ kind: 'error', text: `ps: option '${arg}' requires an argument` }] };
      }
      filterUser = val;
      showAll = true;
      i += 1;
    } else if (arg.startsWith('--user=')) {
      filterUser = arg.slice('--user='.length);
      showAll = true;
    } else if (arg.startsWith('-u') && arg.length > 2) {
      filterUser = arg.slice(2);
      showAll = true;
    } else if (arg === '-p' || arg === '--pid') {
      const val = args[i + 1];
      const pidNum = Number(val);
      if (!val || !Number.isInteger(pidNum)) {
        return { lines: [{ kind: 'error', text: `ps: invalid process ID '${val ?? ''}'` }] };
      }
      filterPid = pidNum;
      showAll = true;
      i += 1;
    } else if (arg.startsWith('-p') && arg.length > 2) {
      const pidNum = Number(arg.slice(2));
      if (!Number.isInteger(pidNum)) {
        return { lines: [{ kind: 'error', text: `ps: invalid process ID '${arg.slice(2)}'` }] };
      }
      filterPid = pidNum;
      showAll = true;
    } else if (arg.startsWith('-')) {
      for (const ch of arg.slice(1)) {
        if ('efaxwl'.includes(ch)) {
          showAll = true;
        } else {
          return { lines: [{ kind: 'error', text: `ps: unsupported option '${arg}'` }] };
        }
      }
    }
  }

  let procs = buildProcessList(state, effectiveUser);
  if (filterUser) {
    procs = procs.filter((p) => p.user === filterUser);
  }
  if (filterPid !== null) {
    procs = procs.filter((p) => p.pid === filterPid);
  }

  if (showAll) {
    const lines: SimpleCommandOutput['lines'] = [
      {
        kind: 'output',
        text: `${'USER'.padEnd(14)}${'PID'.padStart(6)} ${'%CPU'.padStart(4)} ${'%MEM'.padStart(4)} ${'VSZ'.padStart(8)} ${'RSS'.padStart(7)} ${'TTY'.padEnd(7)}${'STAT'.padEnd(6)}${'START'.padEnd(7)}${'TIME'.padStart(5)} COMMAND`,
      },
    ];
    for (const p of procs) {
      lines.push({
        kind: 'output',
        text: `${p.user.padEnd(14)}${String(p.pid).padStart(6)} ${p.cpu.padStart(4)} ${p.mem.padStart(4)} ${String(p.vsz).padStart(8)} ${String(p.rss).padStart(7)} ${p.tty.padEnd(7)}${p.stat.padEnd(6)}${p.start.padEnd(7)}${p.time.padStart(5)} ${p.command}`,
      });
    }
    if ((!filterUser || filterUser === effectiveUser) && filterPid === null) {
      lines.push({
        kind: 'output',
        text: `${effectiveUser.padEnd(14)}${String(4899).padStart(6)}  0.0  0.1    15220    1840 pts/0  R+     02:01   0:00 ps ${args.join(' ')}`,
      });
    }
    return { lines };
  }

  const lines: SimpleCommandOutput['lines'] = [
    { kind: 'output', text: `  PID TTY          TIME CMD` },
    { kind: 'output', text: ` 4812 pts/0    00:00:00 bash` },
    { kind: 'output', text: ` 4899 pts/0    00:00:00 ps` },
  ];
  return { lines };
}

export function runTopCommand(state: GameState, effectiveUser: string): SimpleCommandOutput {
  const server = getServerConfig(state.activeServer);
  const hw = server.hardware;
  const procs = buildProcessList(state, effectiveUser);
  const now = new Date();
  const hhmmss = now.toTimeString().slice(0, 8);
  const totalMem = hw?.memoryTotalMiB ?? 1024;
  const usedMem = hw?.memoryUsedMiB ?? 418;
  const freeMem = totalMem - usedMem;
  const load = hw?.loadAverage ?? ['0.04', '0.08', '0.05'];

  const lines: SimpleCommandOutput['lines'] = [
    {
      kind: 'output',
      text: `top - ${hhmmss} up ${hw?.uptimeText ?? '14 days'},  1 user,  load average: ${load.join(', ')}`,
    },
    {
      kind: 'output',
      text: `Tasks: ${String(procs.length).padStart(3)} total,   1 running, ${String(procs.length - 1).padStart(3)} sleeping,   0 stopped,   0 zombie`,
    },
    {
      kind: 'output',
      text: `%Cpu(s):  1.2 us,  0.4 sy,  0.0 ni, 98.4 id,  0.0 wa,  0.0 hi,  0.0 si`,
    },
    {
      kind: 'output',
      text: `MiB Mem : ${String(totalMem).padStart(7)}.0 total, ${String(freeMem).padStart(7)}.0 free, ${String(usedMem).padStart(7)}.0 used,    128.0 buff/cache`,
    },
    { kind: 'output', text: '' },
    {
      kind: 'output',
      text: `\x1b[7m${'  PID USER      PR  NI    VIRT    RES  S  %CPU  %MEM     TIME+ COMMAND'.padEnd(76)}\x1b[0m`,
    },
  ];

  const sorted = [...procs].sort((a, b) => b.rss - a.rss);
  for (const p of sorted) {
    lines.push({
      kind: 'output',
      text: `${String(p.pid).padStart(5)} ${p.user.padEnd(9)} 20   0 ${String(p.vsz).padStart(7)} ${String(p.rss).padStart(6)}  ${p.stat[0]}  ${p.cpu.padStart(4)}  ${p.mem.padStart(4)}   ${p.time.padStart(6)} ${p.command}`,
    });
  }
  lines.push({
    kind: 'system',
    text: '[top: static process snapshot rendered]',
  });
  return { lines };
}

export function runDfCommand(state: GameState, args: string[]): SimpleCommandOutput {
  if (args.includes('--help')) {
    return helpOutputFor('df');
  }
  const human = args.includes('-h') || args.includes('--human-readable');
  const hw = getServerConfig(state.activeServer).hardware;
  const dev = hw?.diskDevice ?? '/dev/sda1';
  const totalG = hw?.diskTotalGiB ?? 20.0;
  const usedG = hw?.diskUsedGiB ?? 6.4;
  const availG = Math.max(0, totalG - usedG);
  const pct = Math.round((usedG / totalG) * 100);
  const memM = hw?.memoryTotalMiB ?? 1024;
  const tmpM = Math.round(memM / 2);

  if (human) {
    return {
      lines: [
        { kind: 'output', text: `${'Filesystem'.padEnd(24)}${'Size'.padStart(6)} ${'Used'.padStart(6)} ${'Avail'.padStart(6)} ${'Use%'.padStart(5)} Mounted on` },
        { kind: 'output', text: `${dev.padEnd(24)}${`${totalG.toFixed(1)}G`.padStart(6)} ${`${usedG.toFixed(1)}G`.padStart(6)} ${`${availG.toFixed(1)}G`.padStart(6)} ${`${pct}%`.padStart(5)} /` },
        { kind: 'output', text: `${'udev'.padEnd(24)}${'10M'.padStart(6)} ${'112K'.padStart(6)} ${'9.9M'.padStart(6)} ${'2%'.padStart(5)} /dev` },
        { kind: 'output', text: `${'tmpfs'.padEnd(24)}${`${tmpM}M`.padStart(6)} ${'0'.padStart(6)} ${`${tmpM}M`.padStart(6)} ${'0%'.padStart(5)} /dev/shm` },
        { kind: 'output', text: `${'/dev/sda2'.padEnd(24)}${'488M'.padStart(6)} ${'64M'.padStart(6)} ${'399M'.padStart(6)} ${'14%'.padStart(5)} /boot` },
      ],
    };
  }

  const totalK = Math.round(totalG * 1024 * 1024);
  const usedK = Math.round(usedG * 1024 * 1024);
  const availK = totalK - usedK;
  return {
    lines: [
      { kind: 'output', text: `${'Filesystem'.padEnd(24)}${'1K-blocks'.padStart(10)} ${'Used'.padStart(10)} ${'Available'.padStart(10)} ${'Use%'.padStart(5)} Mounted on` },
      { kind: 'output', text: `${dev.padEnd(24)}${String(totalK).padStart(10)} ${String(usedK).padStart(10)} ${String(availK).padStart(10)} ${`${pct}%`.padStart(5)} /` },
      { kind: 'output', text: `${'tmpfs'.padEnd(24)}${String(tmpM * 1024).padStart(10)} ${'0'.padStart(10)} ${String(tmpM * 1024).padStart(10)} ${'0%'.padStart(5)} /dev/shm` },
    ],
  };
}

export function runFreeCommand(state: GameState, args: string[]): SimpleCommandOutput {
  if (args.includes('--help')) {
    return helpOutputFor('free');
  }
  const human = args.includes('-h') || args.includes('--human');
  const inMiB = args.includes('-m');
  const hw = getServerConfig(state.activeServer).hardware;
  const totalM = hw?.memoryTotalMiB ?? 1024;
  const usedM = hw?.memoryUsedMiB ?? 418;
  const buffM = 128;
  const freeM = Math.max(0, totalM - usedM - buffM);
  const availM = freeM + buffM;

  if (human) {
    const fmt = (m: number) =>
      m >= 1024 ? `${(m / 1024).toFixed(1)}Gi` : `${m}Mi`;
    return {
      lines: [
        { kind: 'output', text: `              total        used        free      shared  buff/cache   available` },
        {
          kind: 'output',
          text: `Mem:      ${fmt(totalM).padStart(9)}   ${fmt(usedM).padStart(9)}   ${fmt(freeM).padStart(9)}      12Mi   ${fmt(buffM).padStart(9)}   ${fmt(availM).padStart(9)}`,
        },
        {
          kind: 'output',
          text: `Swap:         2.0Gi          0B       2.0Gi`,
        },
      ],
    };
  }

  const mult = inMiB ? 1 : 1024;
  return {
    lines: [
      { kind: 'output', text: `              total        used        free      shared  buff/cache   available` },
      {
        kind: 'output',
        text: `Mem:     ${String(totalM * mult).padStart(10)}  ${String(usedM * mult).padStart(10)}  ${String(freeM * mult).padStart(10)}  ${String(12 * mult).padStart(10)}  ${String(buffM * mult).padStart(10)}  ${String(availM * mult).padStart(10)}`,
      },
      {
        kind: 'output',
        text: `Swap:    ${String(2048 * mult).padStart(10)}  ${'0'.padStart(10)}  ${String(2048 * mult).padStart(10)}`,
      },
    ],
  };
}

function formatBytesHuman(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}K`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}M`;
}

export function runDuCommand(
  state: GameState,
  args: string[],
  effectiveUser: string,
  effectiveHome: string
): SimpleCommandOutput {
  if (args.includes('--help')) {
    return helpOutputFor('du');
  }

  let human = false;
  let summarize = false;
  let includeAllFiles = false;
  let showTotal = false;
  let maxDepth: number | null = null;
  let endOfFlags = false;
  const targets: string[] = [];

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (!endOfFlags && arg === '--') {
      endOfFlags = true;
      continue;
    }
    if (!endOfFlags && arg === '--human-readable') {
      human = true;
      continue;
    }
    if (!endOfFlags && arg === '--summarize') {
      summarize = true;
      continue;
    }
    if (!endOfFlags && arg === '--all') {
      includeAllFiles = true;
      continue;
    }
    if (!endOfFlags && arg === '--total') {
      showTotal = true;
      continue;
    }
    if (!endOfFlags && arg.startsWith('--max-depth=')) {
      const n = Number(arg.slice('--max-depth='.length));
      if (!Number.isInteger(n) || n < 0) {
        return { lines: [{ kind: 'error', text: `du: invalid maximum depth '${arg.slice('--max-depth='.length)}'` }] };
      }
      maxDepth = n;
      continue;
    }
    if (!endOfFlags && (arg === '-d' || arg === '--max-depth')) {
      const val = args[i + 1];
      const n = Number(val);
      if (val === undefined || !Number.isInteger(n) || n < 0) {
        return { lines: [{ kind: 'error', text: `du: invalid maximum depth '${val ?? ''}'` }] };
      }
      maxDepth = n;
      i += 1;
      continue;
    }
    if (!endOfFlags && arg.startsWith('-') && arg.length > 1) {
      if (arg.startsWith('--')) {
        return { lines: [{ kind: 'error', text: `du: unrecognized option '${arg}'` }] };
      }
      const chars = arg.slice(1);
      for (let c = 0; c < chars.length; c += 1) {
        const ch = chars[c];
        if (ch === 'h') human = true;
        else if (ch === 's') summarize = true;
        else if (ch === 'a') includeAllFiles = true;
        else if (ch === 'c') showTotal = true;
        else if (ch === 'd') {
          const rest = chars.slice(c + 1);
          const val = rest || args[i + 1];
          const n = Number(val);
          if (!val || !Number.isInteger(n) || n < 0) {
            return { lines: [{ kind: 'error', text: `du: invalid maximum depth '${val ?? ''}'` }] };
          }
          if (!rest) i += 1;
          maxDepth = n;
          break;
        } else {
          return { lines: [{ kind: 'error', text: `du: invalid option -- '${ch}'` }] };
        }
      }
      continue;
    }
    targets.push(arg);
  }

  const root = state.filesystems[state.activeServer];
  const cwd = state.cwdByServer[state.activeServer];
  const expandedTargets =
    targets.length > 0
      ? targets.flatMap((t) =>
          expandGlobPaths(root, cwd, effectiveHome, t, effectiveUser, state.canonical.bonusUnlocked)
        )
      : ['.'];
  const lines: SimpleCommandOutput['lines'] = [];

  const formatSize = (bytes: number) =>
    human ? formatBytesHuman(bytes) : String(Math.ceil(bytes / 1024));

  const computeSize = (
    node: VfsNode,
    absPath: string,
    depth: number,
    displayTarget: string
  ): number => {
    if (node.type === 'file') {
      const fileSize = Math.max(
        1,
        node.content !== undefined ? getUtf8ByteLength(node.content) : (node.size ?? 0)
      );
      if (depth === 0 || (includeAllFiles && !summarize && (maxDepth === null || depth <= maxDepth))) {
        lines.push({ kind: 'output', text: `${formatSize(fileSize).padEnd(8)}${displayTarget}` });
      }
      return fileSize;
    }

    if (!canRead(node, effectiveUser) || !canExecute(node, effectiveUser)) {
      lines.push({ kind: 'error', text: `du: cannot read directory '${absPath}': Permission denied` });
      return 4096;
    }

    let total = 4096;
    for (const [childName, child] of Object.entries(node.children ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
      if (child.hiddenUntilUnlocked && !state.canonical.bonusUnlocked) continue;
      const childAbs = absPath === '/' ? `/${childName}` : `${absPath}/${childName}`;
      const childDisplay =
        displayTarget === '/' ? `/${childName}` : `${displayTarget.replace(/\/+$/, '')}/${childName}`;
      if (child.type === 'dir') {
        total += computeSize(child, childAbs, depth + 1, childDisplay);
      } else {
        const fSize =
          child.content !== undefined ? getUtf8ByteLength(child.content) : (child.size ?? 0);
        total += fSize;
        if (includeAllFiles && !summarize && (maxDepth === null || depth + 1 <= maxDepth)) {
          lines.push({ kind: 'output', text: `${formatSize(fSize).padEnd(8)}${childDisplay}` });
        }
      }
    }

    const withinDepth = maxDepth === null || depth <= maxDepth;
    const shouldEmitDir = depth === 0 || (!summarize && withinDepth);
    if (shouldEmitDir) {
      lines.push({ kind: 'output', text: `${formatSize(total).padEnd(8)}${displayTarget}` });
    }
    return total;
  };

  let grandTotal = 0;
  for (const target of expandedTargets) {
    const abs = normalizePath(cwd, target, effectiveHome);
    const lookup = getNodeWithTraversal(root, abs, effectiveUser, state.canonical.bonusUnlocked);
    if (lookup.error === 'EACCES') {
      lines.push({ kind: 'error', text: `du: cannot access '${target}': Permission denied` });
      continue;
    }
    if (lookup.error === 'ENOENT' || !lookup.node) {
      lines.push({ kind: 'error', text: `du: cannot access '${target}': No such file or directory` });
      continue;
    }
    grandTotal += computeSize(lookup.node, abs, 0, target);
  }

  if (showTotal) {
    lines.push({ kind: 'output', text: `${formatSize(grandTotal).padEnd(8)}total` });
  }

  return { lines };
}

export function runUptimeCommand(state: GameState, args: string[] = []): SimpleCommandOutput {
  if (args.includes('-h') || args.includes('--help')) {
    return helpOutputFor('uptime');
  }
  const hw = getServerConfig(state.activeServer).hardware;
  const hhmmss = new Date().toTimeString().slice(0, 8);
  const load = hw?.loadAverage ?? ['0.04', '0.08', '0.05'];
  return {
    lines: [
      {
        kind: 'output',
        text: ` ${hhmmss} up ${hw?.uptimeText ?? '14 days,  6:22'},  1 user,  load average: ${load.join(', ')}`,
      },
    ],
  };
}

export function runWhoOrWCommand(
  state: GameState,
  cmd: 'who' | 'w',
  effectiveUser: string,
  args: string[] = []
): SimpleCommandOutput {
  if (args.includes('-h') || args.includes('--help')) {
    return helpOutputFor(cmd);
  }
  const remoteIp =
    state.activeServer === 'LIB-WEB-01' ? '10.12.4.1' : '10.30.0.18';
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const dateStamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;

  if (cmd === 'who') {
    return {
      lines: [
        {
          kind: 'output',
          text: `${effectiveUser.padEnd(16)}pts/0        ${dateStamp} (${remoteIp})`,
        },
      ],
    };
  }

  const hw = getServerConfig(state.activeServer).hardware;
  const hhmmss = now.toTimeString().slice(0, 8);
  return {
    lines: [
      {
        kind: 'output',
        text: ` ${hhmmss} up ${hw?.uptimeText ?? '14 days'},  1 user,  load average: ${(hw?.loadAverage ?? ['0.04', '0.08', '0.05']).join(', ')}`,
      },
      {
        kind: 'output',
        text: `USER             TTY      FROM             LOGIN@   IDLE   JCPU   PCPU WHAT`,
      },
      {
        kind: 'output',
        text: `${effectiveUser.padEnd(17)}pts/0    ${remoteIp.padEnd(17)}${pad(now.getHours())}:${pad(now.getMinutes())}   0.00s  0.04s  0.00s w`,
      },
    ],
  };
}

export function runEnvCommand(
  state: GameState,
  cmd: 'env' | 'printenv',
  args: string[],
  effectiveUser: string,
  effectiveHome: string
): SimpleCommandOutput {
  if (args.includes('-h') || args.includes('--help')) {
    return helpOutputFor(cmd);
  }
  const server = getServerConfig(state.activeServer);
  const envMap: Record<string, string> = {
    USER: effectiveUser,
    LOGNAME: effectiveUser,
    HOME: effectiveHome,
    HOSTNAME: server.hostname,
    PWD: state.cwdByServer[state.activeServer],
    SHELL: '/bin/bash',
    TERM: server.hardware?.terminal ?? 'xterm-256color',
    PATH: '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
    LANG: 'en_US.UTF-8',
  };

  if (cmd === 'printenv' && args.length > 0) {
    const lines: SimpleCommandOutput['lines'] = [];
    for (const key of args) {
      if (key in envMap) {
        lines.push({ kind: 'output', text: envMap[key] });
      }
    }
    return { lines };
  }

  return {
    lines: Object.entries(envMap).map(([k, v]) => ({
      kind: 'output',
      text: `${k}=${v}`,
    })),
  };
}

export function runWhichCommand(args: string[]): SimpleCommandOutput {
  if (args.includes('-h') || args.includes('--help')) {
    return helpOutputFor('which');
  }
  const targets = args.filter((a) => a !== '-a');
  if (targets.length === 0) {
    return { lines: [{ kind: 'error', text: 'usage: which [-a] <command>' }] };
  }
  const lines: SimpleCommandOutput['lines'] = [];
  for (const cmd of targets) {
    if (cmd.startsWith('-')) {
      lines.push({ kind: 'error', text: `which: invalid option '${cmd}'` });
      continue;
    }
    const resolved = PUBLIC_COMMANDS_BIN_MAP[cmd];
    if (resolved) {
      lines.push({ kind: 'output', text: resolved });
    } else {
      lines.push({
        kind: 'error',
        text: `which: no ${cmd} in (/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin)`,
      });
    }
  }
  return { lines };
}

export function runFileCommand(
  state: GameState,
  args: string[],
  effectiveUser: string,
  effectiveHome: string
): SimpleCommandOutput {
  let brief = false;
  let mime = false;
  let endOfFlags = false;
  const targets: string[] = [];

  for (const arg of args) {
    if (!endOfFlags && arg === '--') {
      endOfFlags = true;
      continue;
    }
    if (!endOfFlags && (arg === '-h' || arg === '--help')) {
      return helpOutputFor('file');
    }
    if (!endOfFlags && (arg === '-b' || arg === '--brief')) {
      brief = true;
      continue;
    }
    if (!endOfFlags && (arg === '-i' || arg === '--mime' || arg === '--mime-type')) {
      mime = true;
      continue;
    }
    if (!endOfFlags && arg.startsWith('-') && arg.length > 1) {
      if (arg.startsWith('--')) {
        return { lines: [{ kind: 'error', text: `file: unrecognized option '${arg}'` }] };
      }
      for (const ch of arg.slice(1)) {
        if (ch === 'b') brief = true;
        else if (ch === 'i') mime = true;
        else if (ch === 'L' || ch === 's' || ch === 'z') continue;
        else {
          return { lines: [{ kind: 'error', text: `file: invalid option -- '${ch}'` }] };
        }
      }
      continue;
    }
    targets.push(arg);
  }

  if (targets.length === 0) {
    return { lines: [{ kind: 'error', text: 'Usage: file [-bi] <path...>' }] };
  }

  const root = state.filesystems[state.activeServer];
  const cwd = state.cwdByServer[state.activeServer];
  const expandedTargets = targets.flatMap((t) =>
    expandGlobPaths(root, cwd, effectiveHome, t, effectiveUser, state.canonical.bonusUnlocked)
  );
  const lines: SimpleCommandOutput['lines'] = [];

  for (const target of expandedTargets) {
    const abs = normalizePath(cwd, target, effectiveHome);
    const lookup = getNodeWithTraversal(root, abs, effectiveUser, state.canonical.bonusUnlocked);
    const emitResult = (desc: string) => {
      lines.push({ kind: 'output', text: brief ? desc : `${target}: ${desc}` });
    };

    if (lookup.error === 'EACCES') {
      lines.push({ kind: 'error', text: `${target}: cannot open (${target}): Permission denied` });
      continue;
    }
    if (lookup.error === 'ENOENT' || !lookup.node) {
      lines.push({ kind: 'error', text: `${target}: cannot open (${target}): No such file or directory` });
      continue;
    }
    if (lookup.node.type === 'dir') {
      emitResult(mime ? 'inode/directory; charset=binary' : 'directory');
      continue;
    }
    if (!canRead(lookup.node, effectiveUser)) {
      lines.push({ kind: 'error', text: `${target}: regular file, no read permission` });
      continue;
    }
    const content = lookup.node.content ?? '';
    if (content.length === 0) {
      emitResult(mime ? 'inode/x-empty; charset=binary' : 'empty');
    } else if (mime) {
      if (target.endsWith('.html')) {
        emitResult('text/html; charset=us-ascii');
      } else {
        emitResult('text/plain; charset=us-ascii');
      }
    } else if (target.endsWith('.dat')) {
      emitResult('ASCII text, structured payload header');
    } else if (target.endsWith('.html')) {
      emitResult('HTML document, ASCII text');
    } else if (target.endsWith('.service')) {
      emitResult('systemd unit configuration, ASCII text');
    } else {
      emitResult('ASCII text');
    }
  }
  return { lines };
}

export function runStatCommand(
  state: GameState,
  args: string[],
  effectiveUser: string,
  effectiveHome: string
): SimpleCommandOutput {
  let customFormat: string | null = null;
  let fsMode = false;
  let endOfFlags = false;
  const targets: string[] = [];

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (!endOfFlags && arg === '--') {
      endOfFlags = true;
      continue;
    }
    if (!endOfFlags && (arg === '-h' || arg === '--help')) {
      return helpOutputFor('stat');
    }
    if (!endOfFlags && (arg === '-f' || arg === '--file-system')) {
      fsMode = true;
      continue;
    }
    if (!endOfFlags && (arg === '-c' || arg === '--format')) {
      const val = args[i + 1];
      if (!val) {
        return { lines: [{ kind: 'error', text: `stat: option '${arg}' requires an argument` }] };
      }
      customFormat = val;
      i += 1;
      continue;
    }
    if (!endOfFlags && arg.startsWith('--format=')) {
      customFormat = arg.slice('--format='.length);
      continue;
    }
    if (!endOfFlags && arg.startsWith('-c') && arg.length > 2) {
      customFormat = arg.slice(2);
      continue;
    }
    if (!endOfFlags && (arg === '-L' || arg === '--dereference')) {
      continue;
    }
    if (!endOfFlags && arg.startsWith('-') && arg.length > 1) {
      return { lines: [{ kind: 'error', text: `stat: invalid option '${arg}'` }] };
    }
    targets.push(arg);
  }

  if (targets.length === 0) {
    return { lines: [{ kind: 'error', text: 'stat: missing operand' }] };
  }

  const server = getServerConfig(state.activeServer);
  const root = state.filesystems[state.activeServer];
  const cwd = state.cwdByServer[state.activeServer];
  const expandedTargets = targets.flatMap((t) =>
    expandGlobPaths(root, cwd, effectiveHome, t, effectiveUser, state.canonical.bonusUnlocked)
  );
  const lines: SimpleCommandOutput['lines'] = [];

  for (const target of expandedTargets) {
    const abs = normalizePath(cwd, target, effectiveHome);
    const lookup = getNodeWithTraversal(root, abs, effectiveUser, state.canonical.bonusUnlocked);
    if (lookup.error === 'EACCES') {
      lines.push({ kind: 'error', text: `stat: cannot stat '${target}': Permission denied` });
      continue;
    }
    if (lookup.error === 'ENOENT' || !lookup.node) {
      lines.push({ kind: 'error', text: `stat: cannot stat '${target}': No such file or directory` });
      continue;
    }
    const node = lookup.node;
    const size =
      node.type === 'dir'
        ? 4096
        : node.content !== undefined
          ? getUtf8ByteLength(node.content)
          : (node.size ?? 0);
    const blocks = Math.max(8, Math.ceil(size / 512));
    const kindLabel = node.type === 'dir' ? 'directory' : node.content === '' ? 'regular empty file' : 'regular file';
    const octalMode = node.mode.toString(8).padStart(4, '0');
    const shortOctal = node.mode.toString(8);
    const perms = formatPermissions(node);
    const uid = server.users[node.owner]?.uid ?? 1000;

    if (fsMode) {
      lines.push({ kind: 'output', text: `  File: "${target}"` });
      lines.push({ kind: 'output', text: `    ID: 80100000000 Namelen: 255     Type: ext2/ext3` });
      lines.push({ kind: 'output', text: `Block size: 4096       Fundamental block size: 4096` });
      continue;
    }

    if (customFormat !== null) {
      const formatted = customFormat
        .replace(/%a/g, shortOctal)
        .replace(/%A/g, perms)
        .replace(/%n/g, target)
        .replace(/%s/g, String(size))
        .replace(/%U/g, node.owner)
        .replace(/%G/g, node.group)
        .replace(/%u/g, String(uid))
        .replace(/%g/g, String(uid))
        .replace(/%F/g, kindLabel)
        .replace(/%y/g, `${node.modifiedAt}:00`);
      lines.push({ kind: 'output', text: formatted });
      continue;
    }

    lines.push({ kind: 'output', text: `  File: ${target}` });
    lines.push({
      kind: 'output',
      text: `  Size: ${String(size).padEnd(12)}Blocks: ${String(blocks).padEnd(11)}IO Block: 4096   ${kindLabel}`,
    });
    lines.push({
      kind: 'output',
      text: `Access: (${octalMode}/${perms})  Uid: (${String(uid).padStart(4)}/${node.owner.padEnd(13)})   Gid: (${String(uid).padStart(4)}/${node.group.padEnd(13)})`,
    });
    lines.push({ kind: 'output', text: `Modify: ${node.modifiedAt}:00` });
  }
  return { lines };
}

export function runWcCommand(
  state: GameState,
  args: string[],
  effectiveUser: string,
  effectiveHome: string
): SimpleCommandOutput {
  let showLines = false;
  let showWords = false;
  let showBytes = false;
  let showChars = false;
  let endOfFlags = false;
  const targets: string[] = [];

  for (const arg of args) {
    if (!endOfFlags && arg === '--') {
      endOfFlags = true;
      continue;
    }
    if (!endOfFlags && (arg === '-h' || arg === '--help')) {
      return helpOutputFor('wc');
    }
    if (!endOfFlags && arg === '--lines') {
      showLines = true;
      continue;
    }
    if (!endOfFlags && arg === '--words') {
      showWords = true;
      continue;
    }
    if (!endOfFlags && arg === '--bytes') {
      showBytes = true;
      continue;
    }
    if (!endOfFlags && arg === '--chars') {
      showChars = true;
      continue;
    }
    if (!endOfFlags && arg.startsWith('-') && arg.length > 1) {
      if (arg.startsWith('--')) {
        return { lines: [{ kind: 'error', text: `wc: unrecognized option '${arg}'` }] };
      }
      for (const ch of arg.slice(1)) {
        if (ch === 'l') showLines = true;
        else if (ch === 'w') showWords = true;
        else if (ch === 'c') showBytes = true;
        else if (ch === 'm') showChars = true;
        else {
          return { lines: [{ kind: 'error', text: `wc: invalid option -- '${ch}'` }] };
        }
      }
      continue;
    }
    targets.push(arg);
  }

  if (!showLines && !showWords && !showBytes && !showChars) {
    showLines = true;
    showWords = true;
    showBytes = true;
  }

  if (targets.length === 0) {
    return { lines: [{ kind: 'error', text: 'Usage: wc [-lwcm] <file...> (or pipe via | wc -l)' }] };
  }

  const root = state.filesystems[state.activeServer];
  const cwd = state.cwdByServer[state.activeServer];
  const expandedTargets = targets.flatMap((t) =>
    expandGlobPaths(root, cwd, effectiveHome, t, effectiveUser, state.canonical.bonusUnlocked)
  );

  const lines: SimpleCommandOutput['lines'] = [];
  let totalLines = 0;
  let totalWords = 0;
  let totalChars = 0;
  let totalBytes = 0;
  let fileCount = 0;

  const formatRow = (l: number, w: number, m: number, c: number, label: string) => {
    const parts: string[] = [];
    if (showLines) parts.push(String(l).padStart(6));
    if (showWords) parts.push(String(w).padStart(6));
    if (showChars) parts.push(String(m).padStart(6));
    if (showBytes) parts.push(String(c).padStart(6));
    return `${parts.join(' ')} ${label}`.trimStart();
  };

  for (const target of expandedTargets) {
    const abs = normalizePath(cwd, target, effectiveHome);
    const res = readFileContent(root, abs, effectiveUser, state.canonical.bonusUnlocked, 'wc');
    if (!res.ok) {
      lines.push({ kind: 'error', text: res.error });
      continue;
    }
    const content = res.content;
    const lineCount = content === '' ? 0 : content.replace(/\n$/, '').split('\n').length;
    const wordCount = content.trim() === '' ? 0 : content.trim().split(/\s+/).length;
    const charCount = Array.from(content).length;
    const byteCount = getUtf8ByteLength(content);
    totalLines += lineCount;
    totalWords += wordCount;
    totalChars += charCount;
    totalBytes += byteCount;
    fileCount += 1;
    lines.push({
      kind: 'output',
      text: formatRow(lineCount, wordCount, charCount, byteCount, target),
    });
  }

  if (fileCount > 1) {
    lines.push({
      kind: 'output',
      text: formatRow(totalLines, totalWords, totalChars, totalBytes, 'total'),
    });
  }

  return { lines };
}

function globToRegex(pattern: string, caseInsensitive: boolean): RegExp {
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.');
  return new RegExp(`^${escaped}$`, caseInsensitive ? 'i' : '');
}

export function runFindCommand(
  state: GameState,
  args: string[],
  effectiveUser: string,
  effectiveHome: string
): SimpleCommandOutput {
  if (args.includes('--help') || (args.length === 1 && args[0] === '-h')) {
    return helpOutputFor('find');
  }

  const startTargets: string[] = [];
  let namePattern: string | null = null;
  let caseInsensitive = false;
  let typeFilter: 'f' | 'd' | null = null;
  let maxDepth: number | null = null;
  let minDepth: number | null = null;
  let permFilter: number | null = null;
  let userFilter: string | null = null;
  let emptyOnly = false;

  let i = 0;
  while (i < args.length && !args[i].startsWith('-')) {
    startTargets.push(args[i]);
    i += 1;
  }
  if (startTargets.length === 0) {
    startTargets.push('.');
  }

  for (; i < args.length; i++) {
    const arg = args[i];
    if (arg === '-name' || arg === '-iname') {
      const val = args[i + 1];
      if (!val) {
        return { lines: [{ kind: 'error', text: `find: missing argument to '${arg}'` }] };
      }
      namePattern = val;
      caseInsensitive = arg === '-iname';
      i += 1;
    } else if (arg === '-type') {
      const val = args[i + 1];
      if (val !== 'f' && val !== 'd') {
        return { lines: [{ kind: 'error', text: `find: Unknown argument to -type: ${val ?? ''}` }] };
      }
      typeFilter = val;
      i += 1;
    } else if (arg === '-maxdepth') {
      const val = args[i + 1];
      const n = Number(val);
      if (val === undefined || !Number.isInteger(n) || n < 0) {
        return { lines: [{ kind: 'error', text: `find: invalid argument '${val ?? ''}' to '-maxdepth'` }] };
      }
      maxDepth = n;
      i += 1;
    } else if (arg === '-mindepth') {
      const val = args[i + 1];
      const n = Number(val);
      if (val === undefined || !Number.isInteger(n) || n < 0) {
        return { lines: [{ kind: 'error', text: `find: invalid argument '${val ?? ''}' to '-mindepth'` }] };
      }
      minDepth = n;
      i += 1;
    } else if (arg === '-perm') {
      const val = args[i + 1];
      if (!val || !/^[0-7]{3,4}$/.test(val)) {
        return { lines: [{ kind: 'error', text: `find: invalid mode '${val ?? ''}'` }] };
      }
      permFilter = parseInt(val, 8) & 0o777;
      i += 1;
    } else if (arg === '-user') {
      const val = args[i + 1];
      if (!val) {
        return { lines: [{ kind: 'error', text: "find: missing argument to '-user'" }] };
      }
      userFilter = val;
      i += 1;
    } else if (arg === '-empty') {
      emptyOnly = true;
    } else if (arg === '-print') {
      // default behavior
    } else {
      return { lines: [{ kind: 'error', text: `find: unknown predicate '${arg}'` }] };
    }
  }

  const root = state.filesystems[state.activeServer];
  const cwd = state.cwdByServer[state.activeServer];
  const nameRe = namePattern ? globToRegex(namePattern, caseInsensitive) : null;
  const lines: SimpleCommandOutput['lines'] = [];

  for (const startTarget of startTargets) {
    const startAbs = normalizePath(cwd, startTarget, effectiveHome);
    const startLookup = getNodeWithTraversal(root, startAbs, effectiveUser, state.canonical.bonusUnlocked);

    if (startLookup.error === 'EACCES') {
      lines.push({ kind: 'error', text: `find: '${startTarget}': Permission denied` });
      continue;
    }
    if (startLookup.error === 'ENOENT' || !startLookup.node) {
      lines.push({ kind: 'error', text: `find: '${startTarget}': No such file or directory` });
      continue;
    }

    const walk = (node: VfsNode, displayPath: string, nodeName: string, depth: number) => {
      const depthAllowed = minDepth === null || depth >= minDepth;
      const typeMatches =
        !typeFilter ||
        (typeFilter === 'f' && node.type === 'file') ||
        (typeFilter === 'd' && node.type === 'dir');
      const nameMatches = !nameRe || nameRe.test(nodeName);
      const permMatches = permFilter === null || (node.mode & 0o777) === permFilter;
      const userMatches = userFilter === null || node.owner === userFilter;
      const emptyMatches =
        !emptyOnly ||
        (node.type === 'file'
          ? (node.content ?? '').length === 0
          : Object.keys(node.children ?? {}).length === 0);

      if (depthAllowed && typeMatches && nameMatches && permMatches && userMatches && emptyMatches) {
        lines.push({ kind: 'output', text: displayPath });
      }

      if (node.type === 'dir' && (maxDepth === null || depth < maxDepth)) {
        if (!canRead(node, effectiveUser) || !canExecute(node, effectiveUser)) {
          lines.push({ kind: 'error', text: `find: '${displayPath}': Permission denied` });
          return;
        }
        const keys = Object.keys(node.children ?? {}).sort((a, b) => a.localeCompare(b));
        for (const k of keys) {
          const child = node.children![k];
          if (child.hiddenUntilUnlocked && !state.canonical.bonusUnlocked) continue;
          const nextDisplay = displayPath === '/' ? `/${k}` : `${displayPath.replace(/\/+$/, '')}/${k}`;
          walk(child, nextDisplay, k, depth + 1);
        }
      }
    };

    walk(startLookup.node, startAbs, startLookup.node.name, 0);
  }

  return { lines };
}

function trackFileInspectionClues(
  state: GameState,
  absPath: string,
  acc: { clues: string[]; readReadme: boolean; inspectedDat: boolean }
) {
  if (absPath === '/etc/hosts' || absPath === '/etc/network/interfaces') {
    acc.clues.push('lib-network-hosts');
  }
  if (absPath === '/opt/library/backup.conf') {
    acc.clues.push('lib-backup-conf');
  }
  if (
    absPath === '/opt/library/ecorp_relay.cred' ||
    absPath === '/var/log/wcpl-sync.log'
  ) {
    acc.clues.push('lib-ssh-creds');
  }
  if (absPath === '/var/log/auth.log' || absPath === '/var/log/syslog') {
    acc.clues.push('lib-logs');
  }
  if (state.activeServer === 'BKUW300PS345672' && absPath === '/root/fsociety/readme.txt') {
    acc.readReadme = true;
    acc.clues.push('cs30-readme');
  }
  if (state.activeServer === 'BKUW300PS345672' && absPath === '/root/fsociety/fsociety00.dat') {
    acc.inspectedDat = true;
    acc.clues.push('cs30-dat');
  }
}

function brePatternToJsRegex(rawPat: string): string {
  let out = '';
  for (let i = 0; i < rawPat.length; i += 1) {
    const ch = rawPat[i];
    if (ch === '\\' && i + 1 < rawPat.length) {
      const next = rawPat[i + 1];
      if (next === '+' || next === '?' || next === '(' || next === ')' || next === '{' || next === '}' || next === '|') {
        out += next;
      } else {
        out += `\\${next}`;
      }
      i += 1;
      continue;
    }
    if (ch === '+' || ch === '?' || ch === '(' || ch === ')' || ch === '{' || ch === '}' || ch === '|') {
      out += `\\${ch}`;
      continue;
    }
    out += ch;
  }
  return out;
}

export function compileGrepRegex(
  patterns: string[],
  options: { ignoreCase: boolean; extendedRegex: boolean; fixedStrings: boolean; wordMatch: boolean }
): { ok: true; regex: RegExp } | { ok: false; error: string } {
  try {
    const parts = patterns.map((rawPat) => {
      let source = options.fixedStrings
        ? rawPat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        : options.extendedRegex
          ? rawPat
          : brePatternToJsRegex(rawPat);
      if (options.wordMatch) {
        source = `\\b(?:${source})\\b`;
      }
      return `(?:${source})`;
    });
    const combined = parts.join('|');
    const regex = new RegExp(combined, options.ignoreCase ? 'gi' : 'g');
    return { ok: true, regex };
  } catch (err) {
    return {
      ok: false,
      error: `grep: invalid regular expression (${err instanceof Error ? err.message : 'syntax error'})`,
    };
  }
}

export interface ParsedGrepOptions {
  ignoreCase: boolean;
  lineNumbers: boolean;
  recursive: boolean;
  countOnly: boolean;
  invert: boolean;
  extendedRegex: boolean;
  fixedStrings: boolean;
  wordMatch: boolean;
  filesWithMatches: boolean;
  forceFilename: boolean | null;
  onlyMatching: boolean;
  quiet: boolean;
  maxCount: number | null;
  beforeContext: number;
  afterContext: number;
  explicitPatterns: string[];
  positional: string[];
}

export function parseGrepArgs(
  args: string[]
): { ok: true; options: ParsedGrepOptions } | { ok: false; error: string } {
  let ignoreCase = false;
  let lineNumbers = false;
  let recursive = false;
  let countOnly = false;
  let invert = false;
  let extendedRegex = false;
  let fixedStrings = false;
  let wordMatch = false;
  let filesWithMatches = false;
  let forceFilename: boolean | null = null;
  let onlyMatching = false;
  let quiet = false;
  let maxCount: number | null = null;
  let beforeContext = 0;
  let afterContext = 0;
  const explicitPatterns: string[] = [];
  const positional: string[] = [];
  let endOfFlags = false;

  const parseIntArg = (raw: string | undefined): number | null => {
    const n = Number(raw);
    if (raw === undefined || !Number.isInteger(n) || n < 0) return null;
    return n;
  };

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (!endOfFlags && arg === '--') {
      endOfFlags = true;
      continue;
    }
    if (!endOfFlags && (arg === '--color' || arg.startsWith('--color='))) {
      continue;
    }
    if (!endOfFlags && arg === '--extended-regexp') {
      extendedRegex = true;
      continue;
    }
    if (!endOfFlags && arg === '--fixed-strings') {
      fixedStrings = true;
      continue;
    }
    if (!endOfFlags && arg === '--ignore-case') {
      ignoreCase = true;
      continue;
    }
    if (!endOfFlags && arg === '--line-number') {
      lineNumbers = true;
      continue;
    }
    if (!endOfFlags && arg === '--invert-match') {
      invert = true;
      continue;
    }
    if (!endOfFlags && arg === '--recursive') {
      recursive = true;
      continue;
    }
    if (!endOfFlags && arg === '--count') {
      countOnly = true;
      continue;
    }
    if (!endOfFlags && arg === '--word-regexp') {
      wordMatch = true;
      continue;
    }
    if (!endOfFlags && arg === '--files-with-matches') {
      filesWithMatches = true;
      continue;
    }
    if (!endOfFlags && arg === '--no-filename') {
      forceFilename = false;
      continue;
    }
    if (!endOfFlags && arg === '--with-filename') {
      forceFilename = true;
      continue;
    }
    if (!endOfFlags && arg === '--only-matching') {
      onlyMatching = true;
      continue;
    }
    if (!endOfFlags && (arg === '--quiet' || arg === '--silent')) {
      quiet = true;
      continue;
    }
    if (!endOfFlags && arg.startsWith('--regexp=')) {
      explicitPatterns.push(arg.slice('--regexp='.length));
      continue;
    }
    if (!endOfFlags && arg.startsWith('--max-count=')) {
      const rawVal = arg.slice('--max-count='.length);
      const n = parseIntArg(rawVal);
      if (n === null) {
        return { ok: false, error: `grep: invalid max count '${rawVal}'` };
      }
      maxCount = n;
      continue;
    }
    if (!endOfFlags && arg.startsWith('-') && arg.length > 1) {
      if (arg.startsWith('--')) {
        return { ok: false, error: `grep: unrecognized option '${arg}'` };
      }
      const chars = arg.slice(1);
      for (let c = 0; c < chars.length; c += 1) {
        const ch = chars[c];
        if (ch === 'i') ignoreCase = true;
        else if (ch === 'n') lineNumbers = true;
        else if (ch === 'r' || ch === 'R') recursive = true;
        else if (ch === 'c') countOnly = true;
        else if (ch === 'v') invert = true;
        else if (ch === 'E') extendedRegex = true;
        else if (ch === 'F') fixedStrings = true;
        else if (ch === 'w') wordMatch = true;
        else if (ch === 'l') filesWithMatches = true;
        else if (ch === 'h') forceFilename = false;
        else if (ch === 'H') forceFilename = true;
        else if (ch === 'o') onlyMatching = true;
        else if (ch === 'q') quiet = true;
        else if (ch === 'e') {
          const rest = chars.slice(c + 1);
          const pat = rest || args[i + 1];
          if (pat === undefined) {
            return { ok: false, error: "grep: option requires an argument -- 'e'" };
          }
          if (!rest) i += 1;
          explicitPatterns.push(pat);
          break;
        } else if (ch === 'm' || ch === 'A' || ch === 'B' || ch === 'C') {
          const rest = chars.slice(c + 1);
          const rawVal = rest || args[i + 1];
          const n = parseIntArg(rawVal);
          if (n === null) {
            return { ok: false, error: `grep: invalid numeric argument '${rawVal ?? ''}' for '-${ch}'` };
          }
          if (!rest) i += 1;
          if (ch === 'm') maxCount = n;
          else if (ch === 'A') afterContext = n;
          else if (ch === 'B') beforeContext = n;
          else {
            beforeContext = n;
            afterContext = n;
          }
          break;
        } else {
          return { ok: false, error: `grep: invalid option -- '${ch}'` };
        }
      }
      continue;
    }
    positional.push(arg);
  }

  return {
    ok: true,
    options: {
      ignoreCase,
      lineNumbers,
      recursive,
      countOnly,
      invert,
      extendedRegex,
      fixedStrings,
      wordMatch,
      filesWithMatches,
      forceFilename,
      onlyMatching,
      quiet,
      maxCount,
      beforeContext,
      afterContext,
      explicitPatterns,
      positional,
    },
  };
}

export function runGrepCommand(
  state: GameState,
  args: string[],
  effectiveUser: string,
  effectiveHome: string
): SimpleCommandOutput {
  if (args.includes('--help')) {
    return helpOutputFor('grep');
  }

  const parsedArgs = parseGrepArgs(args);
  if (!parsedArgs.ok) {
    return { lines: [{ kind: 'error', text: parsedArgs.error }] };
  }
  const {
    ignoreCase,
    lineNumbers,
    recursive,
    countOnly,
    invert,
    extendedRegex,
    fixedStrings,
    wordMatch,
    filesWithMatches,
    forceFilename,
    onlyMatching,
    quiet,
    maxCount,
    beforeContext,
    afterContext,
    explicitPatterns,
    positional,
  } = parsedArgs.options;

  let patterns: string[] = [...explicitPatterns];
  let targets: string[] = [...positional];
  if (patterns.length === 0) {
    if (targets.length === 0) {
      return { lines: [{ kind: 'error', text: 'Usage: grep [-inrcvwEloq] [-e pat] <pattern> <file...>' }] };
    }
    patterns = [targets[0]];
    targets = targets.slice(1);
  }

  if (targets.length === 0) {
    return {
      lines: [{ kind: 'error', text: 'grep: missing file operand (use `cmd | grep ...` for piped input)' }],
    };
  }

  const compiled = compileGrepRegex(patterns, {
    ignoreCase,
    extendedRegex,
    fixedStrings,
    wordMatch,
  });
  if (!compiled.ok) {
    return { lines: [{ kind: 'error', text: compiled.error }] };
  }
  const matchRe = compiled.regex;

  const root = state.filesystems[state.activeServer];
  const cwd = state.cwdByServer[state.activeServer];
  const expandedTargets = targets.flatMap((t) =>
    expandGlobPaths(root, cwd, effectiveHome, t, effectiveUser, state.canonical.bonusUnlocked)
  );
  const lines: SimpleCommandOutput['lines'] = [];
  const clueAcc = { clues: [] as string[], readReadme: false, inspectedDat: false };
  const showFilename =
    forceFilename !== null ? forceFilename : expandedTargets.length > 1 || recursive;

  const searchFile = (absPath: string, displayLabel: string) => {
    const res = readFileContent(root, absPath, effectiveUser, state.canonical.bonusUnlocked, 'grep');
    if (!res.ok) {
      lines.push({ kind: 'error', text: res.error });
      return;
    }
    trackFileInspectionClues(state, absPath, clueAcc);
    const fileLines = res.content.replace(/\n$/, '').split('\n');
    const matchedIndices = new Set<number>();

    fileLines.forEach((rawLine, idx) => {
      if (maxCount !== null && matchedIndices.size >= maxCount) return;
      matchRe.lastIndex = 0;
      const hasMatch = matchRe.test(rawLine);
      const keep = invert ? !hasMatch : hasMatch;
      if (keep) matchedIndices.add(idx);
    });

    if (quiet) return;

    if (filesWithMatches) {
      if (matchedIndices.size > 0) {
        lines.push({ kind: 'output', text: displayLabel });
      }
      return;
    }

    if (countOnly) {
      lines.push({
        kind: 'output',
        text: showFilename ? `${displayLabel}:${matchedIndices.size}` : String(matchedIndices.size),
      });
      return;
    }

    if (matchedIndices.size === 0) return;

    // Collect match + context lines
    const indicesToPrint = new Set<number>();
    for (const idx of matchedIndices) {
      const start = Math.max(0, idx - beforeContext);
      const end = Math.min(fileLines.length - 1, idx + afterContext);
      for (let k = start; k <= end; k += 1) {
        indicesToPrint.add(k);
      }
    }

    const sortedIndices = Array.from(indicesToPrint).sort((a, b) => a - b);
    let prevPrinted: number | null = null;

    for (const idx of sortedIndices) {
      if ((beforeContext > 0 || afterContext > 0) && prevPrinted !== null && idx > prevPrinted + 1) {
        lines.push({ kind: 'output', text: '--' });
      }
      prevPrinted = idx;

      const rawLine = fileLines[idx];
      const isDirectMatch = matchedIndices.has(idx);
      const sep = isDirectMatch ? ':' : '-';

      if (onlyMatching && isDirectMatch && !invert) {
        matchRe.lastIndex = 0;
        const matches = rawLine.match(matchRe) ?? [];
        for (const m of matches) {
          const prefixParts: string[] = [];
          if (showFilename) prefixParts.push(`\x1b[35m${displayLabel}\x1b[0m`);
          if (lineNumbers) prefixParts.push(`\x1b[32m${idx + 1}\x1b[0m`);
          const prefix = prefixParts.length > 0 ? `${prefixParts.join(':')}${sep}` : '';
          lines.push({ kind: 'output', text: `${prefix}\x1b[1;31m${m}\x1b[0m` });
        }
        continue;
      }

      const renderedLine =
        invert || !isDirectMatch
          ? rawLine
          : rawLine.replace(matchRe, (m) => `\x1b[1;31m${m}\x1b[0m`);
      const prefixParts: string[] = [];
      if (showFilename) prefixParts.push(`\x1b[35m${displayLabel}\x1b[0m`);
      if (lineNumbers) prefixParts.push(`\x1b[32m${idx + 1}\x1b[0m`);
      const prefix = prefixParts.length > 0 ? `${prefixParts.join(':')}${sep}` : '';
      lines.push({ kind: 'output', text: `${prefix}${renderedLine}` });
    }
  };

  const searchDir = (node: VfsNode, absPath: string) => {
    if (!canRead(node, effectiveUser) || !canExecute(node, effectiveUser)) {
      lines.push({ kind: 'error', text: `grep: ${absPath}: Permission denied` });
      return;
    }
    for (const key of Object.keys(node.children ?? {}).sort()) {
      const child = node.children![key];
      if (child.hiddenUntilUnlocked && !state.canonical.bonusUnlocked) continue;
      const nextAbs = absPath === '/' ? `/${key}` : `${absPath}/${key}`;
      if (child.type === 'dir') searchDir(child, nextAbs);
      else searchFile(nextAbs, nextAbs);
    }
  };

  for (const target of expandedTargets) {
    const abs = normalizePath(cwd, target, effectiveHome);
    const lookup = getNodeWithTraversal(root, abs, effectiveUser, state.canonical.bonusUnlocked);
    if (lookup.error === 'EACCES') {
      lines.push({ kind: 'error', text: `grep: ${target}: Permission denied` });
      continue;
    }
    if (lookup.error === 'ENOENT' || !lookup.node) {
      lines.push({ kind: 'error', text: `grep: ${target}: No such file or directory` });
      continue;
    }
    if (lookup.node.type === 'dir') {
      if (recursive) searchDir(lookup.node, abs);
      else lines.push({ kind: 'error', text: `grep: ${target}: Is a directory` });
      continue;
    }
    searchFile(abs, target);
  }

  return {
    lines,
    clueIds: clueAcc.clues,
    readReadme: clueAcc.readReadme,
    inspectedDat: clueAcc.inspectedDat,
  };
}

type PagerParseResult =
  | { kind: 'help' }
  | { kind: 'error'; error: string }
  | { kind: 'ok'; showLineNumbers: boolean; startLine: number; targets: string[] };

function parsePagerArgs(cmd: 'less' | 'more', args: string[]): PagerParseResult {
  let showLineNumbers = false;
  let startLine = 1;
  let endOfFlags = false;
  const targets: string[] = [];

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (!endOfFlags && arg === '--') {
      endOfFlags = true;
      continue;
    }
    if (!endOfFlags && (arg === '-h' || arg === '--help')) {
      return { kind: 'help' };
    }
    if (!endOfFlags && /^\+\d+$/.test(arg)) {
      startLine = Math.max(1, Number(arg.slice(1)));
      continue;
    }
    if (!endOfFlags && arg === '-N') {
      showLineNumbers = true;
      continue;
    }
    if (!endOfFlags && arg === '-n') {
      i += 1; // page size hint, accept cleanly
      continue;
    }
    if (!endOfFlags && arg.startsWith('-') && arg.length > 1) {
      if (/^-\d+$/.test(arg) || ['-S', '-R', '-X', '-F', '-e', '-c', '-f', '-r'].includes(arg)) {
        continue;
      }
      return { kind: 'error', error: `${cmd}: invalid option -- '${arg}'` };
    }
    targets.push(arg);
  }

  return { kind: 'ok', showLineNumbers, startLine, targets };
}

export function runLessCommand(
  state: GameState,
  args: string[],
  effectiveUser: string,
  effectiveHome: string
): SimpleCommandOutput {
  const parsed = parsePagerArgs('less', args);
  if (parsed.kind === 'help') return helpOutputFor('less');
  if (parsed.kind === 'error') return { lines: [{ kind: 'error', text: parsed.error }] };
  if (parsed.targets.length === 0) {
    return { lines: [{ kind: 'error', text: 'Missing filename ("less <file>")' }] };
  }

  const root = state.filesystems[state.activeServer];
  const cwd = state.cwdByServer[state.activeServer];
  const expandedTargets = parsed.targets.flatMap((t) =>
    expandGlobPaths(root, cwd, effectiveHome, t, effectiveUser, state.canonical.bonusUnlocked)
  );
  const clueAcc = { clues: [] as string[], readReadme: false, inspectedDat: false };
  const lines: SimpleCommandOutput['lines'] = [];

  for (let idx = 0; idx < expandedTargets.length; idx += 1) {
    const target = expandedTargets[idx];
    const abs = normalizePath(cwd, target, effectiveHome);
    const res = readFileContent(root, abs, effectiveUser, state.canonical.bonusUnlocked, 'less');
    if (!res.ok) {
      lines.push({ kind: 'error', text: res.error });
      continue;
    }

    trackFileInspectionClues(state, abs, clueAcc);
    if (idx > 0) lines.push({ kind: 'output', text: '' });

    const allLines = res.content.replace(/\n$/, '').split('\n');
    const slice = allLines.slice(parsed.startLine - 1);
    lines.push({ kind: 'system', text: `--- less: ${abs} (${allLines.length} lines) ---` });
    slice.forEach((l, offset) => {
      const lineText = parsed.showLineNumbers
        ? `${String(parsed.startLine + offset).padStart(6, ' ')}  ${l}`
        : l;
      lines.push({ kind: 'output', text: lineText });
    });
    lines.push({ kind: 'system', text: `(END)` });
  }

  return {
    lines,
    clueIds: clueAcc.clues,
    readReadme: clueAcc.readReadme,
    inspectedDat: clueAcc.inspectedDat,
  };
}

export function runMoreCommand(
  state: GameState,
  args: string[],
  effectiveUser: string,
  effectiveHome: string
): SimpleCommandOutput {
  const parsed = parsePagerArgs('more', args);
  if (parsed.kind === 'help') return helpOutputFor('more');
  if (parsed.kind === 'error') return { lines: [{ kind: 'error', text: parsed.error }] };
  if (parsed.targets.length === 0) {
    return { lines: [{ kind: 'error', text: 'Missing filename ("more <file>")' }] };
  }

  const root = state.filesystems[state.activeServer];
  const cwd = state.cwdByServer[state.activeServer];
  const expandedTargets = parsed.targets.flatMap((t) =>
    expandGlobPaths(root, cwd, effectiveHome, t, effectiveUser, state.canonical.bonusUnlocked)
  );
  const clueAcc = { clues: [] as string[], readReadme: false, inspectedDat: false };
  const lines: SimpleCommandOutput['lines'] = [];

  for (let idx = 0; idx < expandedTargets.length; idx += 1) {
    const target = expandedTargets[idx];
    const abs = normalizePath(cwd, target, effectiveHome);
    const res = readFileContent(root, abs, effectiveUser, state.canonical.bonusUnlocked, 'more');
    if (!res.ok) {
      lines.push({ kind: 'error', text: res.error });
      continue;
    }

    trackFileInspectionClues(state, abs, clueAcc);
    if (expandedTargets.length > 1) {
      if (idx > 0) lines.push({ kind: 'output', text: '' });
      lines.push({ kind: 'system', text: '::::::::::::::' });
      lines.push({ kind: 'system', text: target });
      lines.push({ kind: 'system', text: '::::::::::::::' });
    }

    const allLines = res.content.replace(/\n$/, '').split('\n');
    const slice = allLines.slice(parsed.startLine - 1);
    slice.forEach((l, offset) => {
      const lineText = parsed.showLineNumbers
        ? `${String(parsed.startLine + offset).padStart(6, ' ')}  ${l}`
        : l;
      lines.push({ kind: 'output', text: lineText });
    });
  }

  return {
    lines,
    clueIds: clueAcc.clues,
    readReadme: clueAcc.readReadme,
    inspectedDat: clueAcc.inspectedDat,
  };
}
