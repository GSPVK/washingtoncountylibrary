import { getServerConfig } from './network';
import { GameState, TerminalLine, VfsNode } from './types';
import {
  canExecute,
  canRead,
  formatPermissions,
  getNodeWithTraversal,
  normalizePath,
  readFileContent,
} from './vfs';

export interface SimpleCommandOutput {
  lines: Array<{ kind: TerminalLine['kind']; text: string }>;
  clueIds?: string[];
  readReadme?: boolean;
  inspectedDat?: boolean;
}

export const PUBLIC_COMMANDS_BIN_MAP: Record<string, string> = {
  help: 'help is a shell builtin',
  clear: '/usr/bin/clear',
  history: 'history is a shell builtin',
  pwd: '/bin/pwd',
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
  mkdir: '/bin/mkdir',
  touch: '/usr/bin/touch',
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
  '/dir': '/usr/local/sbin/dir',
};

export function runNeofetch(state: GameState, effectiveUser: string): SimpleCommandOutput {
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
  cpu: string;
  mem: string;
  vsz: number;
  rss: number;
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
      cpu: '0.0',
      mem: '0.3',
      vsz: 19840,
      rss: 3120,
      tty: '?',
      stat: 'Ss',
      start: 'Nov17',
      time: '0:04',
      command: '/sbin/init',
    },
    {
      user: 'root',
      pid: 2,
      cpu: '0.0',
      mem: '0.0',
      vsz: 0,
      rss: 0,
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
        cpu: svc.name.includes('monitor') ? '0.3' : '0.1',
        mem: memPct,
        vsz,
        rss,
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
    cpu: '0.0',
    mem: '0.2',
    vsz: 21420,
    rss: 3480,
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
  const flags = args.join(' ');
  const showAll =
    flags.includes('aux') || flags.includes('-ef') || flags.includes('-a') || flags.includes('-e');
  const procs = buildProcessList(state, effectiveUser);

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
    lines.push({
      kind: 'output',
      text: `${effectiveUser.padEnd(14)}${String(4899).padStart(6)}  0.0  0.1    15220    1840 pts/0  R+     02:01   0:00 ps ${args.join(' ')}`,
    });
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
  const human = args.includes('-h');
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
  const human = args.includes('-h');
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
  let human = false;
  let summarize = false;
  const targets: string[] = [];

  for (const arg of args) {
    if (arg.startsWith('-') && arg.length > 1) {
      if (arg.includes('h')) human = true;
      if (arg.includes('s')) summarize = true;
    } else {
      targets.push(arg);
    }
  }

  const root = state.filesystems[state.activeServer];
  const cwd = state.cwdByServer[state.activeServer];
  const paths = targets.length > 0 ? targets : ['.'];
  const lines: SimpleCommandOutput['lines'] = [];

  const computeSize = (
    node: VfsNode,
    absPath: string,
    emitDirs: boolean
  ): number => {
    if (node.type === 'file') {
      return Math.max(1, node.content?.length ?? node.size ?? 0);
    }
    if (!canRead(node, effectiveUser) || !canExecute(node, effectiveUser)) {
      lines.push({ kind: 'error', text: `du: cannot read directory '${absPath}': Permission denied` });
      return 4096;
    }
    let total = 4096;
    for (const [childName, child] of Object.entries(node.children ?? {})) {
      if (child.hiddenUntilUnlocked && !state.canonical.bonusUnlocked) continue;
      const childPath = absPath === '/' ? `/${childName}` : `${absPath}/${childName}`;
      if (child.type === 'dir') {
        total += computeSize(child, childPath, emitDirs);
      } else {
        total += child.content?.length ?? child.size ?? 0;
      }
    }
    if (emitDirs) {
      const displaySize = human ? formatBytesHuman(total) : String(Math.ceil(total / 1024));
      lines.push({ kind: 'output', text: `${displaySize.padEnd(8)}${absPath}` });
    }
    return total;
  };

  for (const target of paths) {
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
    const size = computeSize(lookup.node, abs, !summarize && lookup.node.type === 'dir');
    if (summarize || lookup.node.type === 'file') {
      const displaySize = human ? formatBytesHuman(size) : String(Math.ceil(size / 1024));
      lines.push({ kind: 'output', text: `${displaySize.padEnd(8)}${target}` });
    }
  }

  return { lines };
}

export function runUptimeCommand(state: GameState): SimpleCommandOutput {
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
  effectiveUser: string
): SimpleCommandOutput {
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
  if (args.length === 0) {
    return { lines: [{ kind: 'error', text: 'usage: which <command>' }] };
  }
  const lines: SimpleCommandOutput['lines'] = [];
  for (const cmd of args) {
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
  if (args.length === 0) {
    return { lines: [{ kind: 'error', text: 'Usage: file <path>' }] };
  }
  const root = state.filesystems[state.activeServer];
  const cwd = state.cwdByServer[state.activeServer];
  const lines: SimpleCommandOutput['lines'] = [];

  for (const target of args) {
    const abs = normalizePath(cwd, target, effectiveHome);
    const lookup = getNodeWithTraversal(root, abs, effectiveUser, state.canonical.bonusUnlocked);
    if (lookup.error === 'EACCES') {
      lines.push({ kind: 'error', text: `${target}: cannot open (${target}): Permission denied` });
      continue;
    }
    if (lookup.error === 'ENOENT' || !lookup.node) {
      lines.push({ kind: 'error', text: `${target}: cannot open (${target}): No such file or directory` });
      continue;
    }
    if (lookup.node.type === 'dir') {
      lines.push({ kind: 'output', text: `${target}: directory` });
      continue;
    }
    if (!canRead(lookup.node, effectiveUser)) {
      lines.push({ kind: 'error', text: `${target}: regular file, no read permission` });
      continue;
    }
    const content = lookup.node.content ?? '';
    if (content.length === 0) {
      lines.push({ kind: 'output', text: `${target}: empty` });
    } else if (target.endsWith('.dat')) {
      lines.push({ kind: 'output', text: `${target}: ASCII text, structured payload header` });
    } else if (target.endsWith('.html')) {
      lines.push({ kind: 'output', text: `${target}: HTML document, ASCII text` });
    } else if (target.endsWith('.service')) {
      lines.push({ kind: 'output', text: `${target}: systemd unit configuration, ASCII text` });
    } else {
      lines.push({ kind: 'output', text: `${target}: ASCII text` });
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
  if (args.length === 0) {
    return { lines: [{ kind: 'error', text: 'stat: missing operand' }] };
  }
  const server = getServerConfig(state.activeServer);
  const root = state.filesystems[state.activeServer];
  const cwd = state.cwdByServer[state.activeServer];
  const lines: SimpleCommandOutput['lines'] = [];

  for (const target of args) {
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
    const size = node.type === 'dir' ? 4096 : (node.content?.length ?? node.size ?? 0);
    const blocks = Math.max(8, Math.ceil(size / 512));
    const kindLabel = node.type === 'dir' ? 'directory' : node.content === '' ? 'regular empty file' : 'regular file';
    const octalMode = node.mode.toString(8).padStart(4, '0');
    const perms = formatPermissions(node);
    const uid = server.users[node.owner]?.uid ?? 1000;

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
  let startTarget = '.';
  let namePattern: string | null = null;
  let caseInsensitive = false;
  let typeFilter: 'f' | 'd' | null = null;

  let i = 0;
  if (args[0] && !args[0].startsWith('-')) {
    startTarget = args[0];
    i = 1;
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
    } else {
      return { lines: [{ kind: 'error', text: `find: unknown predicate '${arg}'` }] };
    }
  }

  const root = state.filesystems[state.activeServer];
  const cwd = state.cwdByServer[state.activeServer];
  const startAbs = normalizePath(cwd, startTarget, effectiveHome);
  const startLookup = getNodeWithTraversal(root, startAbs, effectiveUser, state.canonical.bonusUnlocked);

  if (startLookup.error === 'EACCES') {
    return { lines: [{ kind: 'error', text: `find: '${startTarget}': Permission denied` }] };
  }
  if (startLookup.error === 'ENOENT' || !startLookup.node) {
    return { lines: [{ kind: 'error', text: `find: '${startTarget}': No such file or directory` }] };
  }

  const nameRe = namePattern ? globToRegex(namePattern, caseInsensitive) : null;
  const lines: SimpleCommandOutput['lines'] = [];

  function walk(node: VfsNode, displayPath: string, nodeName: string) {
    const typeMatches =
      !typeFilter ||
      (typeFilter === 'f' && node.type === 'file') ||
      (typeFilter === 'd' && node.type === 'dir');
    const nameMatches = !nameRe || nameRe.test(nodeName);
    if (typeMatches && nameMatches) {
      lines.push({ kind: 'output', text: displayPath });
    }

    if (node.type === 'dir') {
      if (!canRead(node, effectiveUser) || !canExecute(node, effectiveUser)) {
        lines.push({ kind: 'error', text: `find: '${displayPath}': Permission denied` });
        return;
      }
      const keys = Object.keys(node.children ?? {}).sort((a, b) => a.localeCompare(b));
      for (const k of keys) {
        const child = node.children![k];
        if (child.hiddenUntilUnlocked && !state.canonical.bonusUnlocked) continue;
        const nextDisplay = displayPath === '/' ? `/${k}` : `${displayPath.replace(/\/+$/, '')}/${k}`;
        walk(child, nextDisplay, k);
      }
    }
  }

  walk(startLookup.node, startAbs, startLookup.node.name);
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

export function runGrepCommand(
  state: GameState,
  args: string[],
  effectiveUser: string,
  effectiveHome: string
): SimpleCommandOutput {
  let ignoreCase = false;
  let lineNumbers = false;
  let recursive = false;
  let countOnly = false;
  let invert = false;
  const positional: string[] = [];

  for (const arg of args) {
    if (arg.startsWith('-') && arg.length > 1) {
      if (arg.includes('i')) ignoreCase = true;
      if (arg.includes('n')) lineNumbers = true;
      if (arg.includes('r') || arg.includes('R')) recursive = true;
      if (arg.includes('c')) countOnly = true;
      if (arg.includes('v')) invert = true;
    } else {
      positional.push(arg);
    }
  }

  if (positional.length < 2) {
    return {
      lines: [{ kind: 'error', text: 'Usage: grep [-inrcv] <pattern> <file...>' }],
    };
  }

  const [pattern, ...targets] = positional;
  const root = state.filesystems[state.activeServer];
  const cwd = state.cwdByServer[state.activeServer];
  const lines: SimpleCommandOutput['lines'] = [];
  const clueAcc = { clues: [] as string[], readReadme: false, inspectedDat: false };
  const multiTarget = targets.length > 1 || recursive;

  const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matchRe = new RegExp(escaped, ignoreCase ? 'gi' : 'g');

  const searchFile = (absPath: string, displayLabel: string) => {
    const res = readFileContent(root, absPath, effectiveUser, state.canonical.bonusUnlocked);
    if (!res.ok) {
      lines.push({ kind: 'error', text: res.error.replace(/^cat:/, 'grep:') });
      return;
    }
    trackFileInspectionClues(state, absPath, clueAcc);
    const fileLines = res.content.replace(/\n$/, '').split('\n');
    let matchCount = 0;

    fileLines.forEach((rawLine, idx) => {
      matchRe.lastIndex = 0;
      const hasMatch = matchRe.test(rawLine);
      const keep = invert ? !hasMatch : hasMatch;
      if (!keep) return;
      matchCount += 1;
      if (countOnly) return;

      const highlighted = invert
        ? rawLine
        : rawLine.replace(matchRe, (m) => `\x1b[1;31m${m}\x1b[0m`);
      const prefixParts: string[] = [];
      if (multiTarget) prefixParts.push(`\x1b[35m${displayLabel}\x1b[0m`);
      if (lineNumbers) prefixParts.push(`\x1b[32m${idx + 1}\x1b[0m`);
      const prefix = prefixParts.length > 0 ? `${prefixParts.join(':')}:` : '';
      lines.push({ kind: 'output', text: `${prefix}${highlighted}` });
    });

    if (countOnly) {
      lines.push({
        kind: 'output',
        text: multiTarget ? `${displayLabel}:${matchCount}` : String(matchCount),
      });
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

  for (const target of targets) {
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

export function runLessCommand(
  state: GameState,
  args: string[],
  effectiveUser: string,
  effectiveHome: string
): SimpleCommandOutput {
  const target = args.find((a) => !a.startsWith('-'));
  if (!target) {
    return { lines: [{ kind: 'error', text: 'Missing filename ("less <file>")' }] };
  }
  const abs = normalizePath(state.cwdByServer[state.activeServer], target, effectiveHome);
  const res = readFileContent(
    state.filesystems[state.activeServer],
    abs,
    effectiveUser,
    state.canonical.bonusUnlocked
  );
  if (!res.ok) {
    return { lines: [{ kind: 'error', text: res.error.replace(/^cat:/, 'less:') }] };
  }

  const clueAcc = { clues: [] as string[], readReadme: false, inspectedDat: false };
  trackFileInspectionClues(state, abs, clueAcc);

  const fileLines = res.content.replace(/\n$/, '').split('\n');
  const lines: SimpleCommandOutput['lines'] = [
    { kind: 'system', text: `--- less: ${abs} (${fileLines.length} lines) ---` },
    ...fileLines.map((l) => ({ kind: 'output' as const, text: l })),
    { kind: 'system', text: `(END)` },
  ];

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
  const target = args.find((a) => !a.startsWith('-'));
  if (!target) {
    return { lines: [{ kind: 'error', text: 'Missing filename ("more <file>")' }] };
  }
  const abs = normalizePath(state.cwdByServer[state.activeServer], target, effectiveHome);
  const res = readFileContent(
    state.filesystems[state.activeServer],
    abs,
    effectiveUser,
    state.canonical.bonusUnlocked
  );
  if (!res.ok) {
    return { lines: [{ kind: 'error', text: res.error.replace(/^cat:/, 'more:') }] };
  }

  const clueAcc = { clues: [] as string[], readReadme: false, inspectedDat: false };
  trackFileInspectionClues(state, abs, clueAcc);
  const fileLines = res.content.replace(/\n$/, '').split('\n');
  const lines: SimpleCommandOutput['lines'] = fileLines.map((l) => ({
    kind: 'output' as const,
    text: l,
  }));

  return {
    lines,
    clueIds: clueAcc.clues,
    readReadme: clueAcc.readReadme,
    inspectedDat: clueAcc.inspectedDat,
  };
}

export function buildStructuredHelpLines(): Array<{ kind: TerminalLine['kind']; text: string }> {
  const h = (title: string) => ({ kind: 'output' as const, text: `\x1b[1;36m${title}\x1b[0m` });
  const c = (syntax: string, desc: string) => ({
    kind: 'output' as const,
    text: `  \x1b[1;37m${syntax.padEnd(33)}\x1b[0m${desc}`,
  });

  return [
    h('BASIC COMMANDS'),
    c('help', 'Show this categorized command reference'),
    c('clear', 'Clear the terminal viewport (Ctrl+L)'),
    c('history', 'Display command history for this session'),
    c('pwd', 'Print current working directory'),
    c('date', 'Display current system date and time'),
    { kind: 'output', text: '' },

    h('FILESYSTEM'),
    c('ls [-l] [-a] [path]', 'List directory contents'),
    c('cd [path]', 'Change current working directory'),
    c('cat <file>', 'Display full file contents'),
    c('head <file>', 'Show first 10 lines of a file'),
    c('tail [-f] <file>', 'Show last 10 lines (follow live with -f)'),
    c('less <file>', 'View file contents with header/EOF markers'),
    c('more <file>', 'Display file contents (classic pager, like cat here)'),
    c('mkdir [-p] <dir>', 'Create directory (with parents using -p)'),
    c('touch <file>', 'Create empty file or update timestamp'),
    c('cp [-r] <src> <dst>', 'Copy files or directories'),
    c('rm [-rf] <path>', 'Remove files or directories'),
    c('chmod <mode> <path>', 'Change file or directory permissions'),
    c('find [path] [-name pat]', 'Search directory hierarchy safely'),
    c('grep [-inrcv] <pat> <file>', 'Search for matching lines in files'),
    c('stat <path>', 'Display file status, permissions, and owner'),
    c('file <path>', 'Determine file type'),
    c('du [-sh] [path]', 'Estimate file and directory space usage'),
    { kind: 'output', text: '' },

    h('FILE EDITING'),
    c('nano [file]', 'Open interactive GNU nano text editor'),
    { kind: 'output', text: '' },

    h('SYSTEM INFORMATION'),
    c('neofetch', 'Display styled OS and server hardware info'),
    c('uname [-a|-r|-m|-n]', 'Show kernel and architecture details'),
    c('hostname', 'Display current server hostname'),
    c('uptime', 'Show server uptime and load average'),
    c('dmesg', 'Print kernel boot and hardware ring buffer'),
    c('df [-h]', 'Display filesystem disk usage'),
    c('free [-h|-m]', 'Display memory usage'),
    c('vmstat [delay [count]]', 'Live virtual memory and CPU statistics'),
    c('iostat [delay [count]]', 'Live CPU and block device I/O statistics'),
    c('env / printenv [VAR]', 'Show environment variables'),
    c('which <command>', 'Locate an executable command'),
    { kind: 'output', text: '' },

    h('PROCESSES & SERVICES'),
    c('ps [aux]', 'Display running virtual processes'),
    c('pstree [-p]', 'Display process tree hierarchy'),
    c('lsof [filter]', 'List open files and listening sockets'),
    c('top [-b -n 1]', 'Interactive process monitor (or static batch)'),
    c('htop', 'Interactive full-screen process viewer'),
    c('watch [-n sec] <cmd>', 'Execute a command repeatedly in real time'),
    c('systemctl <action> [unit]', 'Manage systemd units (list-units, status, start/stop/restart, enable/disable, is-active, is-enabled, list-unit-files)'),
    c('journalctl [-u unit] [-n N] [-f]', 'Inspect systemd service logs'),
    { kind: 'output', text: '' },

    h('NETWORKING'),
    c('ip [addr|route]', 'Show network interfaces or routing table'),
    c('netstat [-tulnp|-an]', 'Show listening sockets and active connections'),
    c('iftop', 'Live bandwidth monitor by connection flow'),
    c('nload', 'Live incoming/outgoing network traffic graphs'),
    c('ping [-c N] <host>', 'Send live ICMP echo requests'),
    c('iptables [-L|-S] [-t filter|nat]', 'Inspect firewall rules (read-only)'),
    c('iptables-save [-t table]', 'Dump firewall rules in restore format'),
    c('whois <domain>', 'Query domain registration info'),
    c('traceroute <host>', 'Trace network path to target host'),
    c('crontab -l', 'Display scheduled cron jobs'),
    c('ssh [user@]<host>', 'Open remote SSH session'),
    { kind: 'output', text: '' },

    h('USER MANAGEMENT'),
    c('whoami', 'Print current effective username'),
    c('id', 'Print user UID/GID and groups'),
    c('who / w', 'Show logged-in session details'),
    c('sudo <command>', 'Execute command with superuser privileges'),
    c('su [user]', 'Switch user account'),
    c('exit / logout', 'Exit current user shell or close SSH session'),
    { kind: 'output', text: '' },

    h('SPECIAL COMMANDS'),
    c('/dir', 'Inspect non-standard CS30 root directive (CS30 node)'),
  ];
}
