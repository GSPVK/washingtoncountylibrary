import { getServerConfig } from './network';
import { GameState, ServerId } from './types';
import { getNodeWithTraversal, listDirectory, normalizePath } from './vfs';

const BASE_KNOWN_COMMANDS = [
  'help',
  'man',
  'whoami',
  'id',
  'hostname',
  'pwd',
  'echo',
  'date',
  'uname',
  'uptime',
  'who',
  'w',
  'env',
  'printenv',
  'which',
  'neofetch',
  'systemctl',
  'service',
  'journalctl',
  'ps',
  'pstree',
  'lsof',
  'dmesg',
  'vmstat',
  'iostat',
  'top',
  'htop',
  'watch',
  'df',
  'du',
  'free',
  'clear',
  'history',
  'ls',
  'cd',
  'cat',
  'head',
  'tail',
  'less',
  'more',
  'wc',
  'sort',
  'uniq',
  'find',
  'grep',
  'stat',
  'file',
  'chmod',
  'cp',
  'rm',
  'mkdir',
  'touch',
  'nano',
  'ip',
  'netstat',
  'iptables',
  'iptables-save',
  'iftop',
  'nload',
  'ping',
  'whois',
  'crontab',
  'traceroute',
  'ssh',
  'sudo',
  'su',
  'exit',
  'logout',
  'leave',
  'reboot',
  'shutdown',
  'poweroff',
  'halt',
  'apt',
  'apt-get',
  '/dir',
];

const SYSTEMCTL_SUBCOMMANDS = [
  'list-units',
  'list-unit-files',
  'list-dependencies',
  'status',
  'show',
  'cat',
  'start',
  'stop',
  'restart',
  'reload',
  'try-restart',
  'condrestart',
  'reload-or-restart',
  'enable',
  'disable',
  'is-active',
  'is-enabled',
  'is-failed',
  'daemon-reload',
  'mask',
  'unmask',
  'help',
];

const SYSTEMCTL_UNIT_OPS = new Set([
  'status',
  'show',
  'cat',
  'start',
  'stop',
  'restart',
  'reload',
  'try-restart',
  'condrestart',
  'reload-or-restart',
  'enable',
  'disable',
  'is-active',
  'is-enabled',
  'is-failed',
  'list-dependencies',
  'mask',
  'unmask',
]);

const PIPE_STAGE_COMMANDS = [
  'grep',
  'head',
  'tail',
  'wc',
  'sort',
  'uniq',
  'cat',
  'less',
  'more',
];

export function getKnownCommands(serverId: ServerId): string[] {
  if (serverId === 'BKUW300PS345672') {
    return [...BASE_KNOWN_COMMANDS, 'astsu', 'astu'];
  }
  return BASE_KNOWN_COMMANDS;
}

function longestCommonPrefix(items: string[]): string {
  if (items.length === 0) return '';
  let prefix = items[0];
  for (let i = 1; i < items.length; i += 1) {
    const item = items[i];
    let j = 0;
    while (j < prefix.length && j < item.length && prefix[j] === item[j]) {
      j += 1;
    }
    prefix = prefix.slice(0, j);
    if (!prefix) break;
  }
  return prefix;
}

function completeFromCandidates(
  candidates: string[],
  prefix: string,
  appendSpaceOnSingle = true
): string | null {
  const unique = Array.from(new Set(candidates)).sort((a, b) => a.localeCompare(b));
  const matches = unique.filter((item) => item.startsWith(prefix));
  if (matches.length === 0) return null;
  if (matches.length === 1) {
    return appendSpaceOnSingle ? `${matches[0]} ` : matches[0];
  }
  const lcp = longestCommonPrefix(matches);
  if (lcp.length > prefix.length) {
    return lcp;
  }
  return null;
}

function replaceActiveToken(
  segment: string,
  parts: string[],
  endsWithSpace: boolean,
  replacement: string
): string {
  const leadingWs = segment.match(/^\s*/)?.[0] ?? '';
  if (parts.length === 0) {
    return `${leadingWs}${replacement}`;
  }
  if (endsWithSpace) {
    return `${segment}${replacement}`;
  }
  const lastToken = parts[parts.length - 1];
  const cutIdx = segment.lastIndexOf(lastToken);
  if (cutIdx < 0) return `${segment}${replacement}`;
  return `${segment.slice(0, cutIdx)}${replacement}`;
}

function findLastUnquotedPipe(input: string): number {
  let quote: '"' | "'" | null = null;
  let escaped = false;
  let lastPipe = -1;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && quote !== "'") {
      escaped = true;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '|') {
      lastPipe = i;
    }
  }
  return lastPipe;
}

export function resolveTabCompletion(state: GameState, inputVal: string): string | null {
  const pipeIdx = findLastUnquotedPipe(inputVal);
  const prefixBeforePipe = pipeIdx >= 0 ? inputVal.slice(0, pipeIdx + 1) : '';
  const segment = pipeIdx >= 0 ? inputVal.slice(pipeIdx + 1) : inputVal;

  const trimmedLeft = segment.trimStart();
  const endsWithSpace = /\s$/.test(trimmedLeft) || (segment.length > 0 && trimmedLeft.length === 0);
  const parts = trimmedLeft.length === 0 ? [] : trimmedLeft.trimEnd().split(/\s+/);
  const currentToken = endsWithSpace ? '' : (parts[parts.length - 1] ?? '');

  const commandPool =
    pipeIdx >= 0 ? PIPE_STAGE_COMMANDS : getKnownCommands(state.activeServer);

  // Stage 1: completing the first command token (or command immediately after `sudo`)
  if (parts.length === 0 || (parts.length === 1 && !endsWithSpace)) {
    const completed = completeFromCandidates(commandPool, currentToken, true);
    if (!completed) return null;
    return `${prefixBeforePipe}${replaceActiveToken(segment, parts, endsWithSpace, completed)}`;
  }

  // Handle sudo wrapper
  let effectiveUser = state.activeUser;
  let cmdParts = parts;
  let inSudoHeader = false;
  let completingSudoUser = false;
  if (parts[0] === 'sudo') {
    effectiveUser = 'root';
    let idx = 1;
    while (idx < parts.length) {
      const tok = parts[idx];
      if (!endsWithSpace && idx === parts.length - 1) {
        break;
      }
      if (tok === '-u' || tok === '--user') {
        const hasCompletedUserArg = endsWithSpace ? idx + 1 < parts.length : idx + 1 < parts.length - 1;
        if (!hasCompletedUserArg) {
          completingSudoUser = true;
          break;
        }
        idx += 2;
        continue;
      }
      if (tok.startsWith('-')) {
        idx += 1;
        continue;
      }
      break;
    }
    if (completingSudoUser) {
      const serverUsers = Object.keys(getServerConfig(state.activeServer).users);
      const completed = completeFromCandidates(serverUsers, currentToken, true);
      if (!completed) return null;
      return `${prefixBeforePipe}${replaceActiveToken(segment, parts, endsWithSpace, completed)}`;
    }
    const isStillOnCmd =
      (endsWithSpace && idx >= parts.length) ||
      (!endsWithSpace && idx === parts.length - 1 && !currentToken.startsWith('-'));
    if (isStillOnCmd) {
      inSudoHeader = true;
    } else {
      cmdParts = parts.slice(idx);
    }
  }

  if (inSudoHeader) {
    const completed = completeFromCandidates(commandPool, currentToken, true);
    if (!completed) return null;
    return `${prefixBeforePipe}${replaceActiveToken(segment, parts, endsWithSpace, completed)}`;
  }

  const cmd = cmdParts[0];
  const argsBeforeCurrent = endsWithSpace ? cmdParts.slice(1) : cmdParts.slice(1, -1);

  // `help`, `man`, `which` complete command names
  if (cmd === 'help' || cmd === 'man' || cmd === 'which') {
    if (!currentToken.startsWith('-')) {
      const completed = completeFromCandidates(getKnownCommands(state.activeServer), currentToken, true);
      if (!completed) return null;
      return `${prefixBeforePipe}${replaceActiveToken(segment, parts, endsWithSpace, completed)}`;
    }
  }

  // `systemctl` completes subcommands and unit names
  if (cmd === 'systemctl' && !currentToken.startsWith('-')) {
    const nonFlagArgs = argsBeforeCurrent.filter((a) => !a.startsWith('-'));
    const unitNames = Object.keys(state.services[state.activeServer] ?? {});
    if (nonFlagArgs.length === 0) {
      const completed = completeFromCandidates(SYSTEMCTL_SUBCOMMANDS, currentToken, true);
      if (!completed) return null;
      return `${prefixBeforePipe}${replaceActiveToken(segment, parts, endsWithSpace, completed)}`;
    }
    const sub = nonFlagArgs[0];
    if (SYSTEMCTL_UNIT_OPS.has(sub)) {
      const completed = completeFromCandidates(unitNames, currentToken, true);
      if (!completed) return null;
      return `${prefixBeforePipe}${replaceActiveToken(segment, parts, endsWithSpace, completed)}`;
    }
  }

  // `service` completes short service name and actions
  if (cmd === 'service' && !currentToken.startsWith('-')) {
    const unitShortNames = Object.keys(state.services[state.activeServer] ?? {}).map((u) =>
      u.replace(/\.service$/, '')
    );
    const nonFlagArgs = argsBeforeCurrent.filter((a) => !a.startsWith('-'));
    if (nonFlagArgs.length === 0) {
      const completed = completeFromCandidates(unitShortNames, currentToken, true);
      if (!completed) return null;
      return `${prefixBeforePipe}${replaceActiveToken(segment, parts, endsWithSpace, completed)}`;
    }
    if (nonFlagArgs.length === 1) {
      const completed = completeFromCandidates(
        ['status', 'start', 'stop', 'restart', 'reload'],
        currentToken,
        true
      );
      if (!completed) return null;
      return `${prefixBeforePipe}${replaceActiveToken(segment, parts, endsWithSpace, completed)}`;
    }
  }

  // `journalctl -u <unit>` / `--unit=<unit>`
  if (cmd === 'journalctl') {
    const prevArg = argsBeforeCurrent[argsBeforeCurrent.length - 1];
    const unitNames = Object.keys(state.services[state.activeServer] ?? {});
    if (prevArg === '-u' || prevArg === '--unit') {
      const completed = completeFromCandidates(unitNames, currentToken, true);
      if (!completed) return null;
      return `${prefixBeforePipe}${replaceActiveToken(segment, parts, endsWithSpace, completed)}`;
    }
    if (currentToken.startsWith('--unit=')) {
      const subPrefix = currentToken.slice('--unit='.length);
      const completed = completeFromCandidates(unitNames, subPrefix, true);
      if (!completed) return null;
      return `${prefixBeforePipe}${replaceActiveToken(segment, parts, endsWithSpace, `--unit=${completed}`)}`;
    }
  }

  // `tinsel` / `мишура` completes preset colors and toggles
  if ((cmd === 'tinsel' || cmd === 'мишура') && !currentToken.startsWith('-')) {
    if (argsBeforeCurrent.length === 0) {
      const tinselCandidates = [
        'main',
        'current',
        'other',
        'red',
        'green',
        'blue',
        'cyan',
        'purple',
        'silver',
        'gold',
        'on',
        'off',
      ];
      const completed = completeFromCandidates(tinselCandidates, currentToken, true);
      if (!completed) return null;
      return `${prefixBeforePipe}${replaceActiveToken(segment, parts, endsWithSpace, completed)}`;
    }
  }

  // `su` completes server usernames
  if (cmd === 'su' && !currentToken.startsWith('-')) {
    const nonFlagArgs = argsBeforeCurrent.filter((a) => !a.startsWith('-'));
    if (nonFlagArgs.length === 0) {
      const serverUsers = Object.keys(getServerConfig(state.activeServer).users);
      const completed = completeFromCandidates(serverUsers, currentToken, true);
      if (!completed) return null;
      return `${prefixBeforePipe}${replaceActiveToken(segment, parts, endsWithSpace, completed)}`;
    }
  }

  // `ssh` completes known CS30 host targets (preserving optional user@ prefix)
  if (cmd === 'ssh' && !currentToken.startsWith('-')) {
    const sshValuedFlags = new Set(['-p', '-i', '-o', '-l', '-J', '-c', '-b', '-F']);
    let expectingFlagVal = false;
    let hasHostArg = false;
    for (const arg of argsBeforeCurrent) {
      if (expectingFlagVal) {
        expectingFlagVal = false;
        continue;
      }
      if (sshValuedFlags.has(arg)) {
        expectingFlagVal = true;
        continue;
      }
      if (arg.startsWith('-')) continue;
      hasHostArg = true;
    }
    if (!hasHostArg && !expectingFlagVal) {
      const atIdx = currentToken.indexOf('@');
      const userPrefix = atIdx >= 0 ? currentToken.slice(0, atIdx + 1) : '';
      const hostPrefix = atIdx >= 0 ? currentToken.slice(atIdx + 1) : currentToken;
      const hostCandidates =
        state.activeServer === 'LIB-WEB-01'
          ? ['10.30.14.30', 'cs30', 'cs30.ecorp.internal', 'BKUW300PS345672']
          : ['10.30.14.30', 'localhost', '127.0.0.1'];
      const completed = completeFromCandidates(hostCandidates, hostPrefix, true);
      if (!completed) return null;
      return `${prefixBeforePipe}${replaceActiveToken(segment, parts, endsWithSpace, `${userPrefix}${completed}`)}`;
    }
  }

  // Fallback: VFS path completion
  if (currentToken.startsWith('-') && !currentToken.includes('/')) {
    return null;
  }

  const server = getServerConfig(state.activeServer);
  const home = server.users[effectiveUser]?.homeDir ?? `/home/${effectiveUser}`;
  const cwd = state.cwdByServer[state.activeServer];
  const root = state.filesystems[state.activeServer];

  if (currentToken === '~') {
    return `${prefixBeforePipe}${replaceActiveToken(segment, parts, endsWithSpace, '~/')}`;
  }

  const slashIdx = currentToken.lastIndexOf('/');
  const dirPart = slashIdx >= 0 ? currentToken.slice(0, slashIdx + 1) : '';
  const filePrefix = slashIdx >= 0 ? currentToken.slice(slashIdx + 1) : currentToken;
  const targetDir = dirPart ? normalizePath(cwd, dirPart, home) : cwd;

  const listed = listDirectory(
    root,
    targetDir,
    effectiveUser,
    { showAll: filePrefix.startsWith('.'), long: false },
    state.canonical.bonusUnlocked
  );
  if (!listed.ok) return null;

  const matches = listed.entries.filter((entry) => entry.startsWith(filePrefix));
  if (matches.length === 0) return null;

  if (matches.length === 1) {
    const matchName = matches[0];
    const matchAbs = targetDir === '/' ? `/${matchName}` : `${targetDir}/${matchName}`;
    const nodeLookup = getNodeWithTraversal(
      root,
      matchAbs,
      effectiveUser,
      state.canonical.bonusUnlocked
    );
    const suffix = nodeLookup.node?.type === 'dir' ? '/' : ' ';
    return `${prefixBeforePipe}${replaceActiveToken(segment, parts, endsWithSpace, `${dirPart}${matchName}${suffix}`)}`;
  }

  const lcp = longestCommonPrefix(matches);
  if (lcp.length > filePrefix.length) {
    return `${prefixBeforePipe}${replaceActiveToken(segment, parts, endsWithSpace, `${dirPart}${lcp}`)}`;
  }
  return null;
}
