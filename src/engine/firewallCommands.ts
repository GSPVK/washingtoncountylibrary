import { GameState } from './types';

export interface FirewallLine {
  text: string;
  kind: 'output' | 'error';
}

export interface FirewallResult {
  lines: FirewallLine[];
}

type TableName = 'filter' | 'nat';
type Proto = 'all' | 'tcp' | 'udp' | 'icmp';
type Policy = 'ACCEPT' | 'DROP';

interface Rule {
  target: string;
  prot: Proto;
  source?: string;
  destination?: string;
  inIf?: string;
  outIf?: string;
  outIfNegated?: boolean;
  state?: string;
  ctstate?: string;
  dport?: number;
  dports?: number[];
  icmpType?: string;
  natTo?: string;
  rejectWith?: string;
  packets: number;
  bytes: number;
}

interface Chain {
  name: string;
  policy?: Policy;
  policyPackets?: number;
  policyBytes?: number;
  references?: number;
  rules: Rule[];
}

const F2B_SSHD_BANNED = '203.0.113.47';
const F2B_API_BANNED = '198.51.100.23';

const PORT_NAMES: Record<number, string> = {
  22: 'ssh',
  53: 'domain',
  80: 'http',
  123: 'ntp',
  443: 'https',
  5432: 'postgresql',
  6379: 'redis',
};

const output = (texts: string[]): FirewallResult => ({
  lines: texts.map((text) => ({ text, kind: 'output' as const })),
});

const error = (...texts: string[]): FirewallResult => ({
  lines: texts.map((text) => ({ text, kind: 'error' as const })),
});

function r(
  target: string,
  prot: Proto,
  packets: number,
  bytes: number,
  extra: Partial<Rule> = {}
): Rule {
  return { target, prot, packets, bytes, ...extra };
}

function isCs30(state: GameState): boolean {
  return state.activeServer === 'BKUW300PS345672';
}

function isBackupEnabled(state: GameState): boolean {
  return Boolean(state.services['LIB-WEB-01']?.['library-backup.service']?.enabled);
}

function getService(state: GameState, unit: string) {
  return state.services[state.activeServer]?.[unit];
}

function buildCs30Filter(state: GameState): Chain[] {
  const fail2ban = getService(state, 'fail2ban.service')?.activeState === 'active';
  const docker = getService(state, 'docker.service')?.activeState === 'active';
  const postgres = getService(state, 'postgresql.service')?.activeState === 'active';
  const inputRules: Rule[] = [
    ...(fail2ban
      ? [
          r('f2b-sshd', 'tcp', 4120, 384200, { dports: [22] }),
          r('f2b-ecorp-api', 'tcp', 9830, 1204400, { dports: [443] }),
        ]
      : []),
    r('ACCEPT', 'all', 184230, 12844120, { state: 'RELATED,ESTABLISHED' }),
    r('ACCEPT', 'all', 9204, 842110, { inIf: 'lo' }),
    r('ACCEPT', 'tcp', 1810, 248220, { source: '10.30.0.0/16', dport: 22 }),
    r('ACCEPT', 'icmp', 512, 43008, { source: '10.30.0.0/16', icmpType: 'echo-request' }),
    ...(postgres
      ? [r('ACCEPT', 'tcp', 1288, 92240, { source: '10.30.0.18/32', dport: 5432 })]
      : []),
    r('ACCEPT', 'tcp', 48210, 32940112, { dport: 443 }),
    r('DROP', 'all', 1284, 94120),
  ];

  const forwardRules: Rule[] = [
    ...(docker
      ? [
          r('DOCKER', 'all', 18420, 1820440, { outIf: 'docker0' }),
          r('ACCEPT', 'all', 16400, 1620110, {
            outIf: 'docker0',
            ctstate: 'RELATED,ESTABLISHED',
          }),
          r('ACCEPT', 'all', 28610, 2810440, {
            inIf: 'docker0',
            outIf: 'docker0',
            outIfNegated: true,
          }),
          r('ACCEPT', 'all', 420, 38200, { inIf: 'docker0', outIf: 'docker0' }),
        ]
      : []),
    r('DROP', 'all', 0, 0),
  ];

  const chains: Chain[] = [
    {
      name: 'INPUT',
      policy: 'DROP',
      policyPackets: 0,
      policyBytes: 0,
      rules: inputRules,
    },
    {
      name: 'FORWARD',
      policy: 'DROP',
      policyPackets: 0,
      policyBytes: 0,
      rules: forwardRules,
    },
    {
      name: 'OUTPUT',
      policy: 'ACCEPT',
      policyPackets: 51240,
      policyBytes: 9840124,
      rules: [r('ACCEPT', 'all', 51240, 9840124)],
    },
  ];

  if (docker) {
    chains.push({ name: 'DOCKER', references: 1, rules: [] });
  }

  if (fail2ban) {
    chains.push({
      name: 'f2b-sshd',
      references: 1,
      rules: [
        r('REJECT', 'tcp', 418, 41220, {
          source: `${F2B_SSHD_BANNED}/32`,
          rejectWith: 'icmp-port-unreachable',
        }),
        r('RETURN', 'all', 3702, 343000),
      ],
    });
    chains.push({
      name: 'f2b-ecorp-api',
      references: 1,
      rules: [
        r('REJECT', 'tcp', 962, 128440, {
          source: `${F2B_API_BANNED}/32`,
          rejectWith: 'tcp-reset',
        }),
        r('RETURN', 'all', 8868, 1076000),
      ],
    });
  }

  return chains;
}

function buildCs30Nat(state: GameState): Chain[] {
  const docker = getService(state, 'docker.service')?.activeState === 'active';
  return [
    { name: 'PREROUTING', policy: 'ACCEPT', rules: [] },
    { name: 'INPUT', policy: 'ACCEPT', rules: [] },
    { name: 'OUTPUT', policy: 'ACCEPT', rules: [] },
    {
      name: 'POSTROUTING',
      policy: 'ACCEPT',
      rules: docker
        ? [
            r('MASQUERADE', 'all', 30520, 28401100, {
              source: '172.17.0.0/16',
              outIf: 'docker0',
              outIfNegated: true,
            }),
          ]
        : [],
    },
  ];
}

function buildLibFilter(state: GameState): Chain[] {
  const backup = isBackupEnabled(state);

  const inputRules: Rule[] = [
    r('ACCEPT', 'all', 24118, 1820441, { state: 'RELATED,ESTABLISHED' }),
    r('ACCEPT', 'all', 3104, 288012, { inIf: 'lo' }),
    r('ACCEPT', 'icmp', 412, 25872, {
      source: '10.12.4.0/24',
      icmpType: 'echo-request',
    }),
    r('ACCEPT', 'tcp', 986, 148220, { dport: 22 }),
    r('ACCEPT', 'tcp', 15230, 8841204, { dport: 80 }),
    r('DROP', 'all', 731, 48210),
  ];

  const outputRules: Rule[] = [
    r('ACCEPT', 'all', 3104, 288012, { outIf: 'lo' }),
    r('ACCEPT', 'all', 18990, 9321140, { state: 'RELATED,ESTABLISHED' }),
    r('ACCEPT', 'udp', 204, 18360, { dport: 53 }),
    r('ACCEPT', 'udp', 4512, 434220, { dport: 123 }),
    r('ACCEPT', 'tcp', 720, 64200, { dport: 80 }),
    r('ACCEPT', 'tcp', 512, 84200, { dport: 443 }),
    r('ACCEPT', 'tcp', 14, 2890, { dport: 22 }),
    ...(backup
      ? [
          r('ACCEPT', 'tcp', 1288, 92240, {
            outIf: 'tun0',
            destination: '10.30.14.30/32',
            dport: 5432,
          }),
        ]
      : []),
    r('DROP', 'all', 62, 4128),
  ];

  return [
    {
      name: 'INPUT',
      policy: 'DROP',
      policyPackets: 0,
      policyBytes: 0,
      rules: inputRules,
    },
    {
      name: 'FORWARD',
      policy: 'DROP',
      policyPackets: 0,
      policyBytes: 0,
      rules: [r('DROP', 'all', 0, 0)],
    },
    {
      name: 'OUTPUT',
      policy: 'DROP',
      policyPackets: 0,
      policyBytes: 0,
      rules: outputRules,
    },
  ];
}

function buildLibNat(state: GameState): Chain[] {
  const backup = isBackupEnabled(state);
  return [
    { name: 'PREROUTING', policy: 'ACCEPT', rules: [] },
    { name: 'INPUT', policy: 'ACCEPT', rules: [] },
    { name: 'OUTPUT', policy: 'ACCEPT', rules: [] },
    {
      name: 'POSTROUTING',
      policy: 'ACCEPT',
      rules: backup
        ? [
            r('SNAT', 'tcp', 1288, 92240, {
              source: '10.12.4.18/32',
              destination: '10.30.14.30/32',
              outIf: 'tun0',
              dport: 5432,
              natTo: '10.30.0.18',
            }),
          ]
        : [],
    },
  ];
}

function buildIptables(state: GameState, table: TableName): Chain[] {
  if (isCs30(state)) {
    return table === 'nat' ? buildCs30Nat(state) : buildCs30Filter(state);
  }
  return table === 'nat' ? buildLibNat(state) : buildLibFilter(state);
}

function formatCounter(value: number, exact: boolean): string {
  if (exact || value < 1000) return String(value);
  if (value < 10000) return `${(value / 1000).toFixed(1)}K`;
  if (value < 1000000) return `${Math.round(value / 1000)}K`;
  return `${(value / 1000000).toFixed(1)}M`;
}

function displayAddr(addr: string | undefined, numeric: boolean): string {
  if (!addr || addr === '0.0.0.0/0') return numeric ? '0.0.0.0/0' : 'anywhere';
  if (addr.endsWith('/32')) return numeric ? addr : addr.slice(0, -3);
  return addr;
}

function portName(port: number, numeric: boolean): string {
  if (numeric) return String(port);
  return PORT_NAMES[port] ?? String(port);
}

function ruleExtra(rule: Rule, numeric: boolean): string {
  const parts: string[] = [];
  if (rule.state) parts.push(`state ${rule.state}`);
  if (rule.ctstate) parts.push(`ctstate ${rule.ctstate}`);
  if (rule.icmpType) {
    const icmp = numeric && rule.icmpType === 'echo-request' ? '8' : rule.icmpType;
    parts.push(`icmp type ${icmp}`);
  }
  if (rule.dports) {
    parts.push(
      `multiport dports ${rule.dports.map((port) => portName(port, numeric)).join(',')}`
    );
  } else if (rule.dport !== undefined) {
    parts.push(`${rule.prot} dpt:${portName(rule.dport, numeric)}`);
  }
  if (rule.natTo) parts.push(`to:${rule.natTo}`);
  if (rule.rejectWith) parts.push(`reject-with ${rule.rejectWith}`);
  return parts.join(' ');
}

function ruleSpec(chainName: string, rule: Rule): string {
  const parts = ['-A', chainName];
  if (rule.source) parts.push('-s', rule.source);
  if (rule.destination) parts.push('-d', rule.destination);
  if (rule.inIf) parts.push('-i', rule.inIf);
  if (rule.outIf) {
    if (rule.outIfNegated) parts.push('!');
    parts.push('-o', rule.outIf);
  }
  if (rule.prot !== 'all') parts.push('-p', rule.prot);
  if (rule.state) parts.push('-m', 'state', '--state', rule.state);
  if (rule.ctstate) parts.push('-m', 'conntrack', '--ctstate', rule.ctstate);
  if (rule.icmpType) {
    parts.push(
      '-m',
      'icmp',
      '--icmp-type',
      rule.icmpType === 'echo-request' ? '8' : rule.icmpType
    );
  }
  if (rule.dports) {
    parts.push('-m', 'multiport', '--dports', rule.dports.join(','));
  } else if (rule.dport !== undefined) {
    parts.push('-m', rule.prot, '--dport', String(rule.dport));
  }
  parts.push('-j', rule.target);
  if (rule.natTo) {
    parts.push(
      rule.target === 'DNAT' ? '--to-destination' : '--to-source',
      rule.natTo
    );
  }
  if (rule.rejectWith) parts.push('--reject-with', rule.rejectWith);
  return parts.join(' ');
}

interface ListOptions {
  numeric: boolean;
  verbose: boolean;
  lineNumbers: boolean;
  exact: boolean;
}

function renderList(chains: Chain[], opts: ListOptions): string[] {
  const targetWidth = Math.max(
    10,
    ...chains.flatMap((chain) => chain.rules.map((rule) => rule.target.length))
  );
  const lines: string[] = [];
  chains.forEach((chain, index) => {
    if (index > 0) lines.push('');
    const counters =
      opts.verbose
        ? ` ${chain.policyPackets ?? 0} packets, ${chain.policyBytes ?? 0} bytes`
        : '';
    const detail = chain.policy
      ? `(policy ${chain.policy}${counters})`
      : `(${chain.references ?? 1} references)`;
    lines.push(`Chain ${chain.name} ${detail}`);

    const header: string[] = [];
    if (opts.lineNumbers) header.push('num  ');
    if (opts.verbose) header.push(' pkts bytes ');
    header.push(`${'target'.padEnd(targetWidth)} prot opt `);
    if (opts.verbose) header.push('in     out    ');
    header.push('source               destination');
    lines.push(header.join(''));

    chain.rules.forEach((rule, ruleIndex) => {
      const cols: string[] = [];
      if (opts.lineNumbers) cols.push(String(ruleIndex + 1).padEnd(5));
      if (opts.verbose) {
        cols.push(formatCounter(rule.packets, opts.exact).padStart(5));
        cols.push(' ');
        cols.push(formatCounter(rule.bytes, opts.exact).padStart(5));
        cols.push(' ');
      }
      cols.push(rule.target.padEnd(targetWidth));
      cols.push(' ');
      cols.push(rule.prot.padEnd(4));
      cols.push(' --  ');
      if (opts.verbose) {
        cols.push((rule.inIf ?? '*').padEnd(6));
        cols.push(' ');
        const outIf = rule.outIf
          ? `${rule.outIfNegated ? '!' : ''}${rule.outIf}`
          : '*';
        cols.push(outIf.padEnd(6));
        cols.push(' ');
      }
      cols.push(displayAddr(rule.source, opts.numeric).padEnd(20));
      cols.push(' ');
      cols.push(displayAddr(rule.destination, opts.numeric).padEnd(20));
      const extra = ruleExtra(rule, opts.numeric);
      if (extra) cols.push(` ${extra}`);
      lines.push(cols.join('').trimEnd());
    });
  });
  return lines;
}

function renderRules(chains: Chain[], chainName?: string): string[] {
  const selected = chainName
    ? chains.filter((chain) => chain.name === chainName)
    : chains;
  const lines: string[] = [];
  for (const chain of selected) {
    if (chain.policy) {
      lines.push(`-P ${chain.name} ${chain.policy}`);
    }
    for (const rule of chain.rules) {
      lines.push(ruleSpec(chain.name, rule));
    }
  }
  return lines;
}

function buildIptablesSave(state: GameState, tableFilter?: TableName): string[] {
  const cs30 = isCs30(state);
  const version = cs30 ? '1.4.21' : '1.4.2';
  const stamp = cs30
    ? 'Tue Nov 17 02:16:00 2015'
    : 'Tue Nov 17 02:14:15 2015';
  const tables: TableName[] = tableFilter ? [tableFilter] : ['filter', 'nat'];
  const lines: string[] = [];
  for (const table of tables) {
    const chains = buildIptables(state, table);
    lines.push(`# Generated by iptables-save v${version} on ${stamp}`);
    lines.push(`*${table}`);
    for (const chain of chains) {
      lines.push(
        `:${chain.name} ${chain.policy ?? '-'} [${chain.policyPackets ?? 0}:${chain.policyBytes ?? 0}]`
      );
    }
    for (const chain of chains) {
      for (const rule of chain.rules) {
        lines.push(ruleSpec(chain.name, rule));
      }
    }
    lines.push('COMMIT');
    lines.push(`# Completed on ${stamp}`);
  }
  return lines;
}

interface IptablesOptions {
  mode: 'list' | 'rules' | null;
  table: string;
  numeric: boolean;
  verbose: boolean;
  lineNumbers: boolean;
  exact: boolean;
  chain?: string;
  modifying: boolean;
  check: boolean;
  version: boolean;
  help: boolean;
  missingTable: boolean;
  invalid?: string;
}

function parseIptablesArgs(args: string[]): IptablesOptions {
  const opts: IptablesOptions = {
    mode: null,
    table: 'filter',
    numeric: false,
    verbose: false,
    lineNumbers: false,
    exact: false,
    modifying: false,
    check: false,
    version: false,
    help: false,
    missingTable: false,
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '-t' || arg === '--table') {
      const next = args[i + 1];
      if (next === undefined) {
        opts.missingTable = true;
      } else {
        opts.table = next.toLowerCase();
        i++;
      }
      continue;
    }
    if (arg.startsWith('--table=')) {
      opts.table = arg.slice('--table='.length).toLowerCase();
      continue;
    }
    if (arg === '--list') {
      opts.mode = 'list';
    } else if (arg === '--list-rules') {
      opts.mode = 'rules';
    } else if (arg === '--numeric') {
      opts.numeric = true;
    } else if (arg === '--verbose') {
      opts.verbose = true;
    } else if (arg === '--line-numbers') {
      opts.lineNumbers = true;
    } else if (arg === '--exact') {
      opts.exact = true;
    } else if (arg === '--version') {
      opts.version = true;
    } else if (arg === '--help') {
      opts.help = true;
    } else if (arg === '--check') {
      opts.check = true;
    } else if (
      [
        '--append',
        '--insert',
        '--delete',
        '--flush',
        '--zero',
        '--policy',
        '--new-chain',
        '--delete-chain',
        '--rename-chain',
        '--replace',
      ].includes(arg)
    ) {
      opts.modifying = true;
    } else if (arg.startsWith('--')) {
      opts.invalid = arg;
    } else if (arg.startsWith('-') && arg.length > 1) {
      const chars = arg.slice(1);
      for (let c = 0; c < chars.length; c++) {
        const ch = chars[c];
        if (ch === 't') {
          const rest = chars.slice(c + 1);
          if (rest) {
            opts.table = rest.toLowerCase();
          } else if (args[i + 1] !== undefined) {
            opts.table = args[i + 1].toLowerCase();
            i++;
          } else {
            opts.missingTable = true;
          }
          break;
        }
        if (ch === 'L') opts.mode = 'list';
        else if (ch === 'S') opts.mode = 'rules';
        else if (ch === 'n') opts.numeric = true;
        else if (ch === 'v') opts.verbose = true;
        else if (ch === 'x') opts.exact = true;
        else if (ch === 'V') opts.version = true;
        else if (ch === 'h') opts.help = true;
        else if (ch === 'C') opts.check = true;
        else if ('AIDFZPNXER'.includes(ch)) opts.modifying = true;
        else opts.invalid = `-${ch}`;
      }
    } else if (!opts.chain) {
      opts.chain = arg;
    } else {
      opts.invalid = arg;
    }
  }

  return opts;
}

export function runIptablesCommand(
  state: GameState,
  args: string[]
): FirewallResult {
  const opts = parseIptablesArgs(args);
  const cs30 = isCs30(state);
  const version = `iptables v${cs30 ? '1.4.21' : '1.4.2'}`;
  const sandbox = cs30 ? 'E-CORP maintenance sandbox' : 'restricted maintenance shell';

  if (opts.modifying) {
    return error(`iptables: Operation not permitted in ${sandbox}`);
  }
  if (opts.help) {
    return output([
      version,
      'Usage: iptables [-t table] -L|-S [chain] [options]',
      'Read-only firewall inspection is enabled on this host.',
    ]);
  }
  if (opts.version) {
    return output([version]);
  }
  if (opts.check) {
    return error('iptables: Bad rule (does a matching rule exist in that chain?).');
  }
  if (opts.missingTable) {
    return error('iptables: option "-t" requires an argument');
  }
  if (opts.table !== 'filter' && opts.table !== 'nat') {
    return error(
      'iptables: Table does not exist (do you need to insmod?)',
      'Perhaps iptables or your kernel needs to be upgraded.'
    );
  }
  if (opts.invalid) {
    return error(`iptables: unknown option "${opts.invalid}"`);
  }
  if (!opts.mode) {
    return error(
      'iptables: no command specified',
      "Try 'iptables -h' or 'iptables --help' for more information."
    );
  }

  const table = opts.table as TableName;
  const chains = buildIptables(state, table);
  if (opts.chain && !chains.some((chain) => chain.name === opts.chain)) {
    return error('iptables: No chain/target/match by that name.');
  }
  if (opts.mode === 'list') {
    const selected = opts.chain
      ? chains.filter((chain) => chain.name === opts.chain)
      : chains;
    return output(renderList(selected, opts));
  }
  return output(renderRules(chains, opts.chain));
}

export function runIptablesSaveCommand(
  state: GameState,
  args: string[]
): FirewallResult {
  let tableFilter: TableName | undefined;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '-t' || arg === '--table') {
      const value = (args[i + 1] ?? '').toLowerCase();
      if (value !== 'filter' && value !== 'nat') {
        return error('iptables-save: Table does not exist (do you need to insmod?)');
      }
      tableFilter = value;
      i++;
    } else if (arg.startsWith('--table=')) {
      const value = arg.slice('--table='.length).toLowerCase();
      if (value !== 'filter' && value !== 'nat') {
        return error('iptables-save: Table does not exist (do you need to insmod?)');
      }
      tableFilter = value;
    } else if (arg === '-h' || arg === '--help') {
      return output([
        'Usage: iptables-save [-c] [-t table]',
        'Dump read-only iptables rules in iptables-restore format.',
      ]);
    } else if (arg === '-c' || arg === '--counters') {
      continue;
    } else {
      return error(`iptables-save: unknown option "${arg}"`);
    }
  }
  return output(buildIptablesSave(state, tableFilter));
}
