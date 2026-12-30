import { ServerId, TerminalLine } from './types';

export interface HelpLine {
  kind: TerminalLine['kind'];
  text: string;
}

interface CommandDoc {
  synopsis: string;
  summary: string;
  options: Array<[string, string]>;
  examples: string[];
}

const COMMAND_DOCS: Record<string, CommandDoc> = {
  help: {
    synopsis: 'help [command]',
    summary: 'Display categorized terminal command reference or detailed help for a specific command.',
    options: [
      ['[command]', 'Show syntax, options, and examples for a single command'],
    ],
    examples: ['help', 'help systemctl', 'help tail'],
  },
  man: {
    synopsis: 'man [section] <command>',
    summary: 'Format and display the on-line manual page for a terminal command.',
    options: [
      ['<command>', 'Command name to look up in the manual index'],
    ],
    examples: ['man systemctl', 'man grep', 'man 8 iptables'],
  },
  clear: {
    synopsis: 'clear',
    summary: 'Clear the terminal viewport scrollback buffer (shortcut: Ctrl+L; Ctrl+C cancels input or prompts when no text is selected).',
    options: [],
    examples: ['clear'],
  },
  echo: {
    synopsis: 'echo [-neE] [--help] [string...]',
    summary: 'Write arguments separated by spaces to terminal output (usable with | pipes).',
    options: [
      ['-n', 'Do not emit an empty trailing line'],
      ['-e', 'Enable interpretation of backslash escapes (\\n, \\t, \\r, \\\\)'],
      ['-E', 'Disable interpretation of backslash escapes (default)'],
    ],
    examples: ['echo hello world', 'echo -e "alpha\\nbeta" | grep -i beta'],
  },
  history: {
    synopsis: 'history',
    summary: 'Print the numbered history of commands executed in this session.',
    options: [],
    examples: ['history', '!!'],
  },
  pwd: {
    synopsis: 'pwd',
    summary: 'Print the full pathname of the current working directory.',
    options: [],
    examples: ['pwd'],
  },
  date: {
    synopsis: 'date',
    summary: 'Display the current system date and time.',
    options: [],
    examples: ['date'],
  },
  ls: {
    synopsis: 'ls [-laAh1trSd] [--help] [path...]',
    summary: 'List directory contents, metadata, permissions, and sizes (supports * and ? globs).',
    options: [
      ['-a, --all', 'Include entries starting with . (including . and .. in -l)'],
      ['-A', 'Include hidden dotfiles except . and ..'],
      ['-l', 'Use a long listing format (mode, owner, group, size, date)'],
      ['-h, --human-readable', 'With -l, print human-readable sizes (K, M)'],
      ['-t', 'Sort entries by modification time, newest first'],
      ['-S', 'Sort entries by file size, largest first'],
      ['-r', 'Reverse the sorting order'],
      ['-1', 'List one file per line'],
      ['-d', 'List directory entries themselves instead of their contents'],
    ],
    examples: ['ls -la /var/log', 'ls -lh /var/log/*.log'],
  },
  cd: {
    synopsis: 'cd [dir]',
    summary: 'Change the current working directory (defaults to home directory ~).',
    options: [],
    examples: ['cd /var/log', 'cd ~', 'cd ..'],
  },
  cat: {
    synopsis: 'cat [-nbsAET] [--help] <file...>',
    summary: 'Concatenate files and print them to the terminal output (supports globs like *.log).',
    options: [
      ['-n, --number', 'Number all output lines'],
      ['-b, --number-nonblank', 'Number nonempty output lines'],
      ['-s, --squeeze-blank', 'Suppress repeated empty output lines'],
      ['-E', 'Display $ at end of each line'],
      ['-T', 'Display TAB characters as ^I'],
      ['-A', 'Equivalent to -ET'],
    ],
    examples: ['cat /etc/hosts', 'cat -n README.txt', 'cat /var/log/*.log'],
  },
  head: {
    synopsis: 'head [-n N | -N] [-c N] [-q|-v] [--help] <file...>',
    summary: 'Output the first N lines (default 10) of each file (supports globs).',
    options: [
      ['-n, --lines=[-]N', 'Print the first N lines (or all but the last N lines with -N)'],
      ['-c, --bytes=N', 'Print the first N bytes of each file'],
      ['-q, --quiet', 'Never print filename headers for multiple files'],
      ['-v, --verbose', 'Always print filename headers'],
    ],
    examples: ['head -n 20 /var/log/syslog', 'head -5 /etc/hosts'],
  },
  tail: {
    synopsis: 'tail [-n N | -n +N | -N] [-c N] [-f] [-q|-v] [--help] <file...>',
    summary: 'Output the last N lines (default 10) of each file, or stream live log updates with -f.',
    options: [
      ['-n, --lines=[+]N', 'Output the last N lines (or start from line N with +N)'],
      ['-c, --bytes=N', 'Output the last N bytes of each file'],
      ['-f, --follow', 'Stream live simulated log updates until Ctrl+C'],
      ['-q, --quiet', 'Never print filename headers for multiple files'],
      ['-v, --verbose', 'Always print filename headers'],
    ],
    examples: ['tail -n 20 /var/log/syslog', 'tail -f /var/log/syslog'],
  },
  less: {
    synopsis: 'less [-N] [+N] [--help] <file...>',
    summary: 'Display file contents with header and (END) markers (supports globs).',
    options: [
      ['-N', 'Show line numbers'],
      ['+N', 'Start output from line N'],
    ],
    examples: ['less /var/log/syslog', 'less -N /etc/hosts'],
  },
  more: {
    synopsis: 'more [-N] [+N] [--help] <file...>',
    summary: 'Display file contents page-by-page style (supports globs).',
    options: [
      ['-N', 'Show line numbers'],
      ['+N', 'Start output from line N'],
    ],
    examples: ['more README.txt', 'more /var/log/syslog'],
  },
  wc: {
    synopsis: 'wc [-lwc] [--help] [file...]',
    summary: 'Print newline, word, and byte counts for files (also works in pipes like `| wc -l`).',
    options: [
      ['-l, --lines', 'Print only newline counts'],
      ['-w, --words', 'Print only word counts'],
      ['-c, --bytes', 'Print only byte counts'],
    ],
    examples: ['wc -l /var/log/auth.log', 'cat /var/log/syslog | grep WARNING | wc -l'],
  },
  mkdir: {
    synopsis: 'mkdir [-p] [--help] <dir...>',
    summary: 'Create directories if they do not already exist.',
    options: [
      ['-p, --parents', 'Make parent directories as needed without error if existing'],
    ],
    examples: ['mkdir -p ~/projects/backup'],
  },
  touch: {
    synopsis: 'touch [--help] <file...>',
    summary: 'Create empty files or update modification timestamps of existing files.',
    options: [],
    examples: ['touch ~/notes.txt'],
  },
  cp: {
    synopsis: 'cp [-r|-R|-a] [--help] <src...> <dst>',
    summary: 'Copy files or directories (supports globs such as *.txt).',
    options: [
      ['-r, -R, -a', 'Copy directories recursively'],
    ],
    examples: ['cp notes.txt notes.bak', 'cp -r ~/projects ~/backup/'],
  },
  rm: {
    synopsis: 'rm [-r|-R|-f] [--help] <path...>',
    summary: 'Remove files or directories from the filesystem (supports globs).',
    options: [
      ['-r, -R', 'Remove directories and their contents recursively'],
      ['-f', 'Ignore nonexistent files without error'],
    ],
    examples: ['rm -rf ./build', 'rm notes.txt'],
  },
  chmod: {
    synopsis: 'chmod <mode> <path...>',
    summary: 'Change file or directory permission mode bits (octal like 600 or symbolic like u+rw).',
    options: [
      ['<mode>', 'Octal (000..777) or symbolic ([ugoa][+-=][rwx]) permission spec'],
    ],
    examples: ['chmod 600 notes.txt', 'chmod +x script.sh'],
  },
  find: {
    synopsis: 'find [path...] [-name pat] [-iname pat] [-type f|d] [-maxdepth N] [-mindepth N] [-perm mode] [-user name] [-empty]',
    summary: 'Search directory trees while respecting VFS permissions.',
    options: [
      ['-name, -iname <pat>', 'Match filename with glob pattern (case-sensitive / insensitive)'],
      ['-type <f|d>', 'Filter by regular file (f) or directory (d)'],
      ['-maxdepth, -mindepth <N>', 'Limit directory traversal depth'],
      ['-perm <mode>', 'Match exact octal permissions (e.g. 000 or 0600)'],
      ['-user <name>', 'Match owner username'],
      ['-empty', 'Match empty files or empty directories'],
    ],
    examples: ['find . -name "*.txt" 2>/dev/null', 'find /var/log -maxdepth 2 -type f'],
  },
  grep: {
    synopsis: 'grep [-inrcvwElHoq] [-E|-F] [-e pat] [-m N] [-A|-B|-C N] [--help] <pattern> [file...]',
    summary: 'Search files (or piped input) for lines matching a pattern.',
    options: [
      ['-i, --ignore-case', 'Ignore case distinctions'],
      ['-n, --line-number', 'Prefix each matching line with its 1-based line number'],
      ['-r, -R, --recursive', 'Search directories recursively'],
      ['-c, --count', 'Print only a count of matching lines per file'],
      ['-v, --invert-match', 'Invert match (select non-matching lines)'],
      ['-E, --extended-regexp', 'Interpret pattern as an extended regular expression'],
      ['-F, --fixed-strings', 'Interpret pattern as fixed literal text'],
      ['-w, --word-regexp', 'Match only whole words'],
      ['-l, --files-with-matches', 'Print only names of files with matches'],
      ['-h / -H', 'Suppress / force filename prefix (--no-filename / --with-filename)'],
      ['-o, --only-matching', 'Print only the matched text portion'],
      ['-q, --quiet, --silent', 'Quiet mode (suppress output)'],
      ['-e, --regexp=<pat>', 'Specify pattern explicitly (repeatable)'],
      ['-m, --max-count=<N>', 'Stop after N matching lines per file'],
      ['-A/-B/-C <N>', 'Print N lines of trailing/leading/surrounding context'],
      ['--', 'Stop parsing flags (remaining arguments are pattern/files)'],
    ],
    examples: ['grep -in "error" /var/log/syslog', 'grep --ignore-case --line-number "pattern" file.txt', 'ps aux | grep -i process'],
  },
  stat: {
    synopsis: 'stat [-c FORMAT | --format=FORMAT] [-f] [--help] <path...>',
    summary: 'Display detailed file/directory status, permissions, UID/GID, size, and timestamps.',
    options: [
      ['-c, --format=<fmt>', 'Use custom format (%a octal, %A perms, %n name, %s size, %U owner, %G group, %u uid, %F type)'],
      ['-f', 'Display filesystem status instead of file status'],
    ],
    examples: ['stat /etc/hosts', 'stat -c "%a %U %n" notes.txt'],
  },
  file: {
    synopsis: 'file [-b] [-i] [--help] <path...>',
    summary: 'Determine file type from VFS node metadata and contents.',
    options: [
      ['-b, --brief', 'Do not prepend filenames to output lines'],
      ['-i, --mime', 'Output MIME type strings'],
    ],
    examples: ['file README.txt', 'file -bi /etc/hosts'],
  },
  du: {
    synopsis: 'du [-hsac] [-d N | --max-depth=N] [--help] [path...]',
    summary: 'Estimate file and directory disk space usage.',
    options: [
      ['-h, --human-readable', 'Print sizes in human-readable format (e.g. 4.0K)'],
      ['-s, --summarize', 'Display only a total for each argument'],
      ['-a, --all', 'Write counts for all files, not just directories'],
      ['-c, --total', 'Produce a grand total'],
      ['-d, --max-depth=<N>', 'Print directory totals at most N levels deep'],
    ],
    examples: ['du -sh ~', 'du -hd 1 /var'],
  },
  nano: {
    synopsis: 'nano [file]',
    summary: 'Open the interactive terminal text editor (Ctrl+O Save, Ctrl+X Exit).',
    options: [],
    examples: ['nano notes.txt', 'nano ~/notes.txt'],
  },
  neofetch: {
    synopsis: 'neofetch',
    summary: 'Display styled ASCII hardware, OS, kernel, memory, and systemd summary.',
    options: [],
    examples: ['neofetch'],
  },
  uname: {
    synopsis: 'uname [-a|-s|-r|-n|-m|-o]',
    summary: 'Print system kernel and architecture information.',
    options: [
      ['-a', 'Print all kernel/host/architecture details'],
      ['-r', 'Print kernel release'],
      ['-n', 'Print network node hostname'],
      ['-m', 'Print machine hardware name'],
    ],
    examples: ['uname -a', 'uname -r'],
  },
  hostname: {
    synopsis: 'hostname',
    summary: 'Display the hostname of the active host.',
    options: [],
    examples: ['hostname'],
  },
  uptime: {
    synopsis: 'uptime',
    summary: 'Display current time, system uptime, user count, and load averages.',
    options: [],
    examples: ['uptime'],
  },
  dmesg: {
    synopsis: 'dmesg',
    summary: 'Print kernel boot and hardware ring buffer messages.',
    options: [],
    examples: ['dmesg', 'dmesg | grep -i error'],
  },
  df: {
    synopsis: 'df [-h] [--help]',
    summary: 'Report filesystem disk space usage.',
    options: [
      ['-h, --human-readable', 'Print sizes in powers of 1024 (G, M, K)'],
    ],
    examples: ['df -h'],
  },
  free: {
    synopsis: 'free [-h|-m|-k] [--help]',
    summary: 'Display amount of free and used memory in the system.',
    options: [
      ['-h, --human', 'Show human-readable units (Gi, Mi)'],
      ['-m', 'Display amounts in mebibytes'],
    ],
    examples: ['free -h', 'free -m'],
  },
  vmstat: {
    synopsis: 'vmstat [delay [count]]',
    summary: 'Report virtual memory, I/O, system, and CPU activity (streams until Ctrl+C if count omitted).',
    options: [],
    examples: ['vmstat', 'vmstat 1 3'],
  },
  iostat: {
    synopsis: 'iostat [delay [count]]',
    summary: 'Report CPU utilization and block device I/O statistics.',
    options: [],
    examples: ['iostat', 'iostat 2'],
  },
  env: {
    synopsis: 'env',
    summary: 'Print current shell environment variables.',
    options: [],
    examples: ['env'],
  },
  printenv: {
    synopsis: 'printenv [VARIABLE...]',
    summary: 'Print all or selected environment variable values.',
    options: [],
    examples: ['printenv HOSTNAME', 'printenv USER HOME'],
  },
  which: {
    synopsis: 'which <command...>',
    summary: 'Locate executable command paths in PATH.',
    options: [],
    examples: ['which systemctl iptables', 'which ls cat'],
  },
  ps: {
    synopsis: 'ps [aux | -ef | -e | -a | -u user | -p pid]',
    summary: 'Report a snapshot of current virtual processes.',
    options: [
      ['aux / -ef / -e / -a', 'Show all processes on the host with owner, PID, memory, and command'],
      ['-u <user>', 'Filter processes by effective username'],
      ['-p <pid>', 'Filter processes by exact PID'],
    ],
    examples: ['ps aux', 'ps aux | grep sshd', 'ps -u root'],
  },
  pstree: {
    synopsis: 'pstree [-p]',
    summary: 'Display running processes as a tree.',
    options: [
      ['-p', 'Show PIDs alongside process names'],
    ],
    examples: ['pstree -p'],
  },
  lsof: {
    synopsis: 'lsof [filter]',
    summary: 'List open files and listening network sockets held by active services.',
    options: [
      ['[filter]', 'Filter rows by process name, user, or path/port'],
    ],
    examples: ['lsof', 'lsof sshd'],
  },
  top: {
    synopsis: 'top [-b] [-n 1]',
    summary: 'Open interactive process monitor (q to exit) or print static batch snapshot with -b.',
    options: [
      ['-b / -n N', 'Batch mode — print a single static snapshot to the terminal'],
    ],
    examples: ['top', 'top -b -n 1'],
  },
  htop: {
    synopsis: 'htop',
    summary: 'Open full-screen interactive process viewer (q or Esc to exit).',
    options: [],
    examples: ['htop'],
  },
  watch: {
    synopsis: 'watch [-n seconds] <command>',
    summary: 'Execute a command repeatedly in a live-updating view.',
    options: [
      ['-n <sec>', 'Specify update interval in seconds (1..60, default 2)'],
    ],
    examples: ['watch -n 1 date', 'watch -n 2 "systemctl is-active nginx"'],
  },
  systemctl: {
    synopsis: 'systemctl [OPTIONS] <SUBCOMMAND> [UNIT...]',
    summary: 'Inspect and control systemd services and unit files on the current host.',
    options: [
      ['list-units', 'List loaded units and active states (default if omitted)'],
      ['list-unit-files', 'List installed unit files and enabled/disabled preset states'],
      ['list-dependencies [unit]', 'Show unit dependency tree'],
      ['status <unit...>', 'Show runtime status, Loaded/Docs/PID/Tasks/Memory/CPU/CGroup, and recent logs'],
      ['show [-p P] [--value] <unit...>', 'Dump machine-readable Key=Value unit attributes'],
      ['cat <unit...>', 'Print the .service unit configuration file'],
      ['start | stop | restart | reload <unit...>', 'Control service runtime state (requires sudo/root)'],
      ['try-restart | reload-or-restart <unit...>', 'Conditionally restart or reload active services (requires sudo/root)'],
      ['enable | disable [--now] <unit...>', 'Enable or disable autostart (and optionally start/stop now with --now)'],
      ['is-active | is-enabled | is-failed <unit...>', 'Check unit state cleanly'],
      ['daemon-reload', 'Reload systemd manager configuration (requires sudo/root)'],
      ['-l, --full, --no-pager, -q', 'Full non-truncated output / quiet check mode'],
      ['-n, --lines=<N>', 'Number of journal lines shown in status (default 4)'],
      ['--state=<state>, --type=<type>, --failed', 'Filter units in list-units'],
    ],
    examples: [
      'systemctl list-units',
      'systemctl status nginx.service -n 10',
      'systemctl cat nginx.service',
      'systemctl show nginx -p ActiveState,MainPID,ExecStart',
      'sudo systemctl restart nginx.service',
    ],
  },
  service: {
    synopsis: 'service <unit> <status|start|stop|restart|reload> | service --status-all',
    summary: 'Classic SysV-style service wrapper forwarding to the host service manager.',
    options: [
      ['--status-all', 'List status of all managed services'],
    ],
    examples: ['service nginx status', 'sudo service nginx restart', 'service --status-all'],
  },
  journalctl: {
    synopsis: 'journalctl [-u unit] [-n N] [-f] [-r] [-b] [-k] [-p prio] [--no-pager]',
    summary: 'Query and inspect systemd journal log entries.',
    options: [
      ['-u, --unit=<unit>', 'Show entries only for the specified service unit (repeatable)'],
      ['-n, --lines=<N>', 'Show the most recent N log entries'],
      ['-f, --follow', 'Show simulated live follow buffer marker'],
      ['-r, --reverse', 'Show newest entries first'],
      ['-b, --boot', 'Show entries from the current boot'],
      ['-k, --dmesg', 'Include kernel ring buffer messages'],
      ['-p <err|warning|info>', 'Filter entries by severity level'],
    ],
    examples: ['journalctl -u nginx.service -n 20', 'journalctl -r -n 10'],
  },
  ip: {
    synopsis: 'ip [addr|route]',
    summary: 'Show network interfaces, addresses, and kernel routing table.',
    options: [
      ['addr, a, address', 'Display network interfaces and IPv4 addresses'],
      ['route, r', 'Display IP routing table'],
    ],
    examples: ['ip addr', 'ip route'],
  },
  netstat: {
    synopsis: 'netstat [-tulnp|-an]',
    summary: 'Print listening sockets, active network connections, and owning PID/program.',
    options: [
      ['-t / -u / -a / -n / -l', 'Show TCP/UDP/all/listening numeric sockets'],
      ['-p', 'Show PID/Program name for each socket'],
    ],
    examples: ['netstat -tulnp'],
  },
  iptables: {
    synopsis: 'iptables [-t filter|nat] -L|-S [chain] [-n] [-v] [-x] [--line-numbers]',
    summary: 'Inspect active Netfilter/iptables firewall rules (read-only).',
    options: [
      ['-L, --list [chain]', 'List rules in all or specified chain'],
      ['-S, --list-rules [chain]', 'Print rules in iptables-save specification syntax'],
      ['-t, --table <filter|nat>', 'Select table (default: filter)'],
      ['-n, -v, -x, --line-numbers', 'Numeric output, packet/byte counters, exact numbers, rule numbers'],
    ],
    examples: ['iptables -L -n -v --line-numbers', 'iptables -t nat -S'],
  },
  'iptables-save': {
    synopsis: 'iptables-save [-t filter|nat] [-c]',
    summary: 'Dump current iptables tables in restore-compatible format.',
    options: [
      ['-t, --table <table_name>', 'Dump only filter or nat table'],
    ],
    examples: ['iptables-save', 'iptables-save -t filter'],
  },
  iftop: {
    synopsis: 'iftop',
    summary: 'Open interactive real-time bandwidth flow monitor.',
    options: [],
    examples: ['iftop'],
  },
  nload: {
    synopsis: 'nload',
    summary: 'Open interactive incoming/outgoing network traffic graphs.',
    options: [],
    examples: ['nload'],
  },
  ping: {
    synopsis: 'ping [-c count] <host>',
    summary: 'Send live ICMP ECHO_REQUEST packets to network hosts.',
    options: [
      ['-c <count>', 'Stop after sending count packets (default: continuous until Ctrl+C)'],
    ],
    examples: ['ping -c 4 example.com', 'ping -c 4 localhost'],
  },
  whois: {
    synopsis: 'whois <domain>',
    summary: 'Query domain registration records.',
    options: [],
    examples: ['whois example.com', 'whois example.org'],
  },
  crontab: {
    synopsis: 'crontab [-l]',
    summary: 'Display scheduled background cron jobs for the host.',
    options: [
      ['-l', 'List current crontab entries (read-only)'],
    ],
    examples: ['crontab -l'],
  },
  traceroute: {
    synopsis: 'traceroute <host>',
    summary: 'Print the network route packets take to a host.',
    options: [],
    examples: ['traceroute example.com'],
  },
  ssh: {
    synopsis: 'ssh [user@]<host>',
    summary: 'Connect to a remote host over OpenSSH.',
    options: [],
    examples: ['ssh user@example.com', 'ssh admin@192.0.2.10'],
  },
  whoami: {
    synopsis: 'whoami',
    summary: 'Print effective user ID name.',
    options: [],
    examples: ['whoami'],
  },
  id: {
    synopsis: 'id',
    summary: 'Print current effective user UID, GID, and group memberships.',
    options: [],
    examples: ['id'],
  },
  who: {
    synopsis: 'who',
    summary: 'Show who is currently logged on.',
    options: [],
    examples: ['who'],
  },
  w: {
    synopsis: 'w',
    summary: 'Show who is logged on and what they are running.',
    options: [],
    examples: ['w'],
  },
  sudo: {
    synopsis: 'sudo [-l | -i | -s | -k | -v | -u user] <command>',
    summary: 'Execute a command as superuser (root) or another permitted user.',
    options: [
      ['-l, --list', 'List allowed sudo privileges for the current user'],
      ['-i, -s', 'Start an interactive root shell'],
      ['-u <user>', 'Run command as specified user'],
      ['-v', 'Validate/extend cached sudo credentials'],
      ['-k', 'Invalidate cached sudo credentials'],
    ],
    examples: ['sudo -l', 'sudo systemctl restart nginx.service', 'sudo -s'],
  },
  su: {
    synopsis: 'su [-] [user]',
    summary: 'Switch active user account (defaults to root).',
    options: [
      ['-', 'Reset to target user environment and home directory'],
    ],
    examples: ['su', 'su -', 'su - root'],
  },
  exit: {
    synopsis: 'exit | logout | leave',
    summary: 'Exit elevated user shell, close SSH session, or close VNC console.',
    options: [],
    examples: ['exit', 'logout', 'leave'],
  },
  logout: {
    synopsis: 'logout | exit | leave',
    summary: 'Close active user/SSH session cleanly.',
    options: [],
    examples: ['logout'],
  },
  leave: {
    synopsis: 'leave | exit | logout',
    summary: 'Leave the current shell or remote SSH session.',
    options: [],
    examples: ['leave'],
  },
  '/dir': {
    synopsis: '/dir',
    summary: 'Evaluate a host-specific root directive.',
    options: [],
    examples: ['/dir'],
  },
  astsu: {
    synopsis: 'astsu -info [-backup -short] | astsu -ls <path> [-a]',
    summary: 'Backup and archive inspection utility (alias: astu).',
    options: [
      ['-info, -backup, -short', 'Inspect backup node status, routing, DNS, and backup target'],
      ['-ls <path> [-a]', 'Inspect archived directory listing'],
    ],
    examples: ['astsu -info -backup -short', 'astsu -ls ./example/ -a'],
  },
  astu: {
    synopsis: 'astu -info [-backup -short] | astu -ls <path> [-a]',
    summary: 'Alias for astsu - backup and archive inspection utility.',
    options: [
      ['-info, -backup, -short', 'Inspect backup node status, routing, DNS, and backup target'],
      ['-ls <path> [-a]', 'Inspect archived directory listing'],
    ],
    examples: ['astu -info', 'astu -ls ./example/ -a'],
  },
};

export function getCommandHelpLines(
  commandName: string,
  mode: 'help' | 'man' = 'help'
): HelpLine[] | null {
  const key = commandName.trim();
  const doc = COMMAND_DOCS[key] ?? COMMAND_DOCS[key.toLowerCase()];
  if (!doc) return null;

  const lines: HelpLine[] = [];
  if (mode === 'man') {
    lines.push({ kind: 'system', text: `${key.toUpperCase()}(1)                   User Commands                   ${key.toUpperCase()}(1)` });
    lines.push({ kind: 'output', text: '' });
    lines.push({ kind: 'output', text: '\x1b[1;36mNAME\x1b[0m' });
    lines.push({ kind: 'output', text: `       ${key} - ${doc.summary}` });
    lines.push({ kind: 'output', text: '' });
    lines.push({ kind: 'output', text: '\x1b[1;36mSYNOPSIS\x1b[0m' });
    lines.push({ kind: 'output', text: `       ${doc.synopsis}` });
  } else {
    lines.push({ kind: 'output', text: `\x1b[1;36mUsage:\x1b[0m ${doc.synopsis}` });
    lines.push({ kind: 'output', text: `  ${doc.summary}` });
  }

  if (doc.options.length > 0) {
    lines.push({ kind: 'output', text: '' });
    lines.push({ kind: 'output', text: `\x1b[1;36m${mode === 'man' ? 'OPTIONS' : 'Options / Subcommands:'}\x1b[0m` });
    for (const [opt, desc] of doc.options) {
      lines.push({ kind: 'output', text: `  \x1b[1;37m${opt.padEnd(32)}\x1b[0m${desc}` });
    }
  }

  if (doc.examples.length > 0) {
    lines.push({ kind: 'output', text: '' });
    lines.push({ kind: 'output', text: `\x1b[1;36m${mode === 'man' ? 'EXAMPLES' : 'Examples:'}\x1b[0m` });
    for (const ex of doc.examples) {
      lines.push({ kind: 'output', text: `  ${ex}` });
    }
  }

  return lines;
}

export function buildStructuredHelpLines(serverId?: ServerId): HelpLine[] {
  const h = (title: string): HelpLine => ({ kind: 'output', text: `\x1b[1;36m${title}\x1b[0m` });
  const c = (syntax: string, desc: string): HelpLine => ({
    kind: 'output',
    text: `  \x1b[1;37m${syntax.padEnd(33)}\x1b[0m${desc}`,
  });

  const lines: HelpLine[] = [
    h('BASIC COMMANDS'),
    c('help [command] / man <cmd>', 'Show this reference or detailed help for one command'),
    c('clear', 'Clear the terminal viewport (Ctrl+L)'),
    c('history', 'Display command history for this session'),
    c('pwd', 'Print current working directory'),
    c('echo [-neE] [text...]', 'Print text to output (works in | pipes)'),
    c('date', 'Display current system date and time'),
    { kind: 'output', text: '' },

    h('FILESYSTEM'),
    c('ls [-laAh1trSd] [path]', 'List directory contents (supports * and ? globs)'),
    c('cd [path]', 'Change current working directory'),
    c('cat [-nbsAET] <file...>', 'Display full file contents'),
    c('head [-n N] <file...>', 'Show first N lines of file(s) (default 10)'),
    c('tail [-n N] [-f] <file...>', 'Show last N lines (default 10; live follow with -f)'),
    c('less <file> [-N]', 'View file contents with header/EOF markers'),
    c('more <file>', 'Display file contents (classic pager; supports [-N])'),
    c('wc [-lwc] [file...]', 'Count lines, words, and bytes (also in | pipes)'),
    c('sort / uniq [flags]', 'Pipe filters (| sort -rnuf, | uniq -icdu)'),
    c('mkdir [-p] <dir>', 'Create directory (with parents using -p)'),
    c('touch <file>', 'Create empty file or update timestamp'),
    c('cp [-r] <src> <dst>', 'Copy files or directories'),
    c('rm [-rf] <path>', 'Remove files or directories'),
    c('chmod <mode> <path>', 'Change file or directory permissions'),
    c('find [path] [-name|-type ...]', 'Search directory hierarchy safely'),
    c('grep [-inrcvwElo] [-e pat] ...', 'Search for matching lines in files or pipes'),
    c('stat [-c fmt] <path>', 'Display file status, permissions, and owner'),
    c('file [-bi] <path>', 'Determine file type or MIME type'),
    c('du [-hsac] [-d N] [path]', 'Estimate file and directory space usage'),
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
    c('ps [aux|-ef|-u user|-p pid]', 'Display running virtual processes'),
    c('pstree [-p]', 'Display process tree hierarchy'),
    c('lsof [filter]', 'List open files and listening sockets'),
    c('top [-b -n 1]', 'Interactive process monitor (or static batch)'),
    c('htop', 'Interactive full-screen process viewer'),
    c('watch [-n sec] <cmd>', 'Execute a command repeatedly in real time'),
    c('systemctl <action> [unit]', 'Manage systemd units (list-units, status, show, cat, start/stop/restart/reload, enable/disable, is-active/enabled/failed, list-unit-files, list-dependencies, daemon-reload)'),
    c('service <unit> <action>', 'SysV-style service control alias (--status-all)'),
    c('journalctl [-u unit] [-n N] [-f]', 'Inspect systemd service logs (-r, -b, -k, -p)'),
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
    c('sudo [-l|-i|-s|-u user] <cmd>', 'Execute command as superuser (or check privileges with -l)'),
    c('su [-] [user]', 'Switch user account'),
    c('exit / logout / leave', 'Exit current user shell or close SSH session'),
    { kind: 'output', text: '' },

    h('SPECIAL COMMANDS'),
    c('/dir', 'Evaluate a host-specific root directive'),
  ];

  if (serverId === 'BKUW300PS345672') {
    lines.push(c('astsu / astu [-info|-ls]', 'Inspect backup metadata and archived listing'));
  }

  return lines;
}

export const DOCUMENTED_COMMAND_NAMES = Object.keys(COMMAND_DOCS);
