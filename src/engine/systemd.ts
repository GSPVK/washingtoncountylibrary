import { getCommandHelpLines } from './commandHelp';
import { runDmesgCommand } from './debianDiagnostics';
import { GameState, JournalEntry, SystemdServiceState } from './types';
import { getNodeDirect } from './vfs';

export function normalizeUnitName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return trimmed.includes('.') ? trimmed : `${trimmed}.service`;
}

function formatJournalTimestamp(date: Date = new Date()): string {
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${months[date.getMonth()]} ${String(date.getDate()).padStart(2, ' ')} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function journalTimestampSortKey(ts: string): number {
  const months: Record<string, number> = {
    Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5,
    Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11,
  };
  const m = ts.trim().match(/^([A-Z][a-z]{2})\s+(\d{1,2})\s+(\d{2}):(\d{2}):(\d{2})$/);
  if (!m) return 0;
  const mon = months[m[1]] ?? 0;
  const day = Number(m[2]);
  const hh = Number(m[3]);
  const mm = Number(m[4]);
  const ss = Number(m[5]);
  // Story logs sit in Nov; treat runtime Jan-Oct wraparound as next year relative to Nov
  const yearOffset = mon < 10 ? 1 : 0;
  return (((((yearOffset * 12 + mon) * 32 + day) * 24 + hh) * 60 + mm) * 60 + ss);
}

function compareJournalTimestamps(a: string, b: string): number {
  return journalTimestampSortKey(a) - journalTimestampSortKey(b);
}

function formatStartedTimestamp(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())} UTC`;
}

function nextVirtualPid(services: Record<string, SystemdServiceState>): number {
  let maxPid = 4100;
  for (const svc of Object.values(services)) {
    if (svc.pid && svc.pid > maxPid) {
      maxPid = svc.pid;
    }
  }
  return maxPid + 7;
}

function parseMemoryBytes(memLabel: string): number {
  const match = memLabel.trim().match(/^(\d+(?:\.\d+)?)\s*([KMG]?B?)$/i);
  if (!match) return 0;
  const val = Number(match[1]);
  const unit = (match[2] || 'B').toUpperCase();
  if (unit.startsWith('G')) return Math.round(val * 1024 * 1024 * 1024);
  if (unit.startsWith('M')) return Math.round(val * 1024 * 1024);
  if (unit.startsWith('K')) return Math.round(val * 1024);
  return Math.round(val);
}

function getUnitFileInfo(
  state: GameState,
  unit: SystemdServiceState
): { path: string; diskContent: string | null } {
  const etcPath = `/etc/systemd/system/${unit.name}`;
  const node = getNodeDirect(state.filesystems[state.activeServer], etcPath);
  if (node && node.type === 'file') {
    return { path: etcPath, diskContent: node.content ?? '' };
  }
  const libPath = `/lib/systemd/system/${unit.name}`;
  return { path: libPath, diskContent: null };
}

function renderUnitFileText(state: GameState, unit: SystemdServiceState): string[] {
  const info = getUnitFileInfo(state, unit);
  const out = [`# ${info.path}`];
  if (info.diskContent !== null) {
    out.push(...info.diskContent.replace(/\n$/, '').split('\n'));
    return out;
  }
  out.push('[Unit]');
  out.push(`Description=${unit.description}`);
  out.push('After=network.target');
  out.push('');
  out.push('[Service]');
  out.push(`Type=${unit.type}`);
  if (unit.user !== 'root') {
    out.push(`User=${unit.user}`);
  }
  out.push(`ExecStart=${unit.execStart}`);
  out.push('Restart=on-failure');
  out.push('');
  out.push('[Install]');
  out.push('WantedBy=multi-user.target');
  return out;
}

function buildUnitProperties(
  state: GameState,
  unit: SystemdServiceState
): Array<[string, string]> {
  const info = getUnitFileInfo(state, unit);
  const isActive = unit.activeState === 'active';
  const memBytes = isActive ? parseMemoryBytes(unit.memory) : 0;
  const tasks = isActive ? (unit.name.includes('nginx') || unit.name.includes('postgres') ? 4 : 1) : 0;
  return [
    ['Id', unit.name],
    ['Names', unit.name],
    ['Description', unit.description],
    ['LoadState', unit.loadState],
    ['ActiveState', unit.activeState],
    ['SubState', unit.subState],
    ['UnitFileState', unit.enabled ? 'enabled' : 'disabled'],
    ['UnitFilePreset', 'enabled'],
    ['FragmentPath', info.path],
    ['Type', unit.type],
    ['User', unit.user],
    ['Group', unit.user],
    ['MainPID', String(isActive && unit.pid !== null ? unit.pid : 0)],
    ['ExecStart', `{ path=${unit.execStart.split(' ')[0]} ; argv[]=${unit.execStart} }`],
    ['MemoryCurrent', isActive ? String(memBytes) : '[not set]'],
    ['TasksCurrent', isActive ? String(tasks) : '[not set]'],
    ['ActiveEnterTimestamp', unit.startedAt],
    ['Restart', unit.type === 'oneshot' ? 'no' : 'on-failure'],
    ['WantedBy', 'multi-user.target'],
    ['After', unit.name === 'network.service' ? 'systemd-journald.service' : 'network.target'],
  ];
}

export interface SystemdCommandOutput {
  nextState: GameState;
  lines: Array<{ kind: 'output' | 'error' | 'system' | 'highlight'; text: string }>;
}

interface ParsedSystemctlArgs {
  help: boolean;
  full: boolean;
  all: boolean;
  noLegend: boolean;
  quiet: boolean;
  now: boolean;
  failedOnly: boolean;
  valueOnly: boolean;
  linesCount: number;
  stateFilter: string | null;
  typeFilter: string | null;
  properties: string[];
  positional: string[];
  error?: string;
}

function parseSystemctlArgs(args: string[]): ParsedSystemctlArgs {
  const parsed: ParsedSystemctlArgs = {
    help: false,
    full: false,
    all: false,
    noLegend: false,
    quiet: false,
    now: false,
    failedOnly: false,
    valueOnly: false,
    linesCount: 4,
    stateFilter: null,
    typeFilter: null,
    properties: [],
    positional: [],
  };

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--no-pager') continue;
    if (arg === '-h' || arg === '--help') {
      parsed.help = true;
      continue;
    }
    if (arg === '-l' || arg === '--full') {
      parsed.full = true;
      continue;
    }
    if (arg === '-a' || arg === '--all') {
      parsed.all = true;
      continue;
    }
    if (arg === '--no-legend' || arg === '--plain') {
      parsed.noLegend = true;
      continue;
    }
    if (arg === '-q' || arg === '--quiet') {
      parsed.quiet = true;
      continue;
    }
    if (arg === '--now') {
      parsed.now = true;
      continue;
    }
    if (arg === '--failed') {
      parsed.failedOnly = true;
      continue;
    }
    if (arg === '--value') {
      parsed.valueOnly = true;
      continue;
    }
    if (arg.startsWith('--type=')) {
      parsed.typeFilter = arg.slice('--type='.length).toLowerCase();
      continue;
    }
    if (arg === '-t' || arg === '--type') {
      const val = args[i + 1];
      if (!val) {
        parsed.error = `systemctl: option '${arg}' requires an argument`;
        return parsed;
      }
      parsed.typeFilter = val.toLowerCase();
      i += 1;
      continue;
    }
    if (arg.startsWith('--state=')) {
      parsed.stateFilter = arg.slice('--state='.length).toLowerCase();
      continue;
    }
    if (arg.startsWith('--lines=')) {
      const n = Number(arg.slice('--lines='.length));
      if (!Number.isInteger(n) || n < 0) {
        parsed.error = `systemctl: invalid lines count '${arg.slice('--lines='.length)}'`;
        return parsed;
      }
      parsed.linesCount = n;
      continue;
    }
    if (arg === '-n' || arg === '--lines') {
      const val = args[i + 1];
      const n = Number(val);
      if (val === undefined || !Number.isInteger(n) || n < 0) {
        parsed.error = `systemctl: invalid lines count '${val ?? ''}'`;
        return parsed;
      }
      parsed.linesCount = n;
      i += 1;
      continue;
    }
    if (arg === '-p' || arg === '--property') {
      const val = args[i + 1];
      if (!val) {
        parsed.error = `systemctl: option '${arg}' requires an argument`;
        return parsed;
      }
      parsed.properties.push(...val.split(',').map((s) => s.trim()).filter(Boolean));
      i += 1;
      continue;
    }
    if (arg.startsWith('--property=')) {
      const val = arg.slice('--property='.length);
      parsed.properties.push(...val.split(',').map((s) => s.trim()).filter(Boolean));
      continue;
    }
    if (arg.startsWith('-') && arg.length > 1) {
      // Handle combined short flags like -la or -n10
      if (/^-n\d+$/.test(arg)) {
        parsed.linesCount = Number(arg.slice(2));
        continue;
      }
      if (!arg.startsWith('--')) {
        for (const ch of arg.slice(1)) {
          if (ch === 'l') parsed.full = true;
          else if (ch === 'a') parsed.all = true;
          else if (ch === 'q') parsed.quiet = true;
          else if (ch === 'h') parsed.help = true;
          else {
            parsed.error = `systemctl: invalid option -- '${ch}'`;
            return parsed;
          }
        }
        continue;
      }
      parsed.error = `systemctl: unrecognized option '${arg}'`;
      return parsed;
    }

    parsed.positional.push(arg);
  }

  return parsed;
}

export function runSystemctlCommand(
  state: GameState,
  args: string[],
  effectiveUser: string
): SystemdCommandOutput {
  const serverServices = state.services[state.activeServer] ?? {};
  const opts = parseSystemctlArgs(args);
  const lines: SystemdCommandOutput['lines'] = [];

  if (opts.error) {
    lines.push({ kind: 'error', text: opts.error });
    return { nextState: state, lines };
  }

  if (opts.help || opts.positional[0] === 'help') {
    const helpLines = getCommandHelpLines('systemctl', 'help') ?? [];
    return {
      nextState: state,
      lines: helpLines.map((l) => ({
        kind: (l.kind === 'error' || l.kind === 'system' || l.kind === 'highlight'
          ? l.kind
          : 'output') as 'output' | 'error' | 'system' | 'highlight',
        text: l.text,
      })),
    };
  }

  const sub = opts.positional[0] ?? 'list-units';
  const targetArgs = opts.positional.slice(1);

  if (sub === 'list-units') {
    if (opts.typeFilter && opts.typeFilter !== 'service') {
      if (!opts.noLegend) {
        lines.push({ kind: 'system', text: '0 loaded units listed.' });
      }
      return { nextState: state, lines };
    }
    let units = Object.values(serverServices).sort((a, b) => a.name.localeCompare(b.name));
    if (opts.failedOnly) {
      units = units.filter((u) => u.activeState === 'failed');
    } else if (opts.stateFilter) {
      units = units.filter(
        (u) => u.activeState === opts.stateFilter || u.subState === opts.stateFilter
      );
    }
    if (!opts.noLegend) {
      lines.push({
        kind: 'output',
        text: `${'UNIT'.padEnd(28)}${'LOAD'.padEnd(9)}${'ACTIVE'.padEnd(10)}${'SUB'.padEnd(10)}DESCRIPTION`,
      });
    }
    for (const unit of units) {
      const activeColor =
        unit.activeState === 'active'
          ? `\x1b[32m${unit.activeState.padEnd(10)}\x1b[0m`
          : unit.activeState === 'failed'
            ? `\x1b[31m${unit.activeState.padEnd(10)}\x1b[0m`
            : `\x1b[90m${unit.activeState.padEnd(10)}\x1b[0m`;
      lines.push({
        kind: 'output',
        text: `${unit.name.padEnd(28)}${unit.loadState.padEnd(9)}${activeColor}${unit.subState.padEnd(10)}${unit.description}`,
      });
    }
    if (!opts.noLegend) {
      lines.push({ kind: 'output', text: '' });
      lines.push({
        kind: 'system',
        text: `${units.length} loaded units listed. Use 'systemctl status <unit>' for details.`,
      });
    }
    return { nextState: state, lines };
  }

  if (sub === 'list-unit-files') {
    const units = Object.values(serverServices).sort((a, b) => a.name.localeCompare(b.name));
    if (!opts.noLegend) {
      lines.push({
        kind: 'output',
        text: `${'UNIT FILE'.padEnd(30)}${'STATE'.padEnd(14)}VENDOR PRESET`,
      });
    }
    for (const unit of units) {
      const stateLabel = unit.enabled ? 'enabled' : 'disabled';
      const coloredState = unit.enabled
        ? `\x1b[32m${stateLabel.padEnd(14)}\x1b[0m`
        : `\x1b[33m${stateLabel.padEnd(14)}\x1b[0m`;
      lines.push({
        kind: 'output',
        text: `${unit.name.padEnd(30)}${coloredState}enabled`,
      });
    }
    if (!opts.noLegend) {
      lines.push({ kind: 'output', text: '' });
      lines.push({ kind: 'system', text: `${units.length} unit files listed.` });
    }
    return { nextState: state, lines };
  }

  if (sub === 'list-dependencies') {
    const unitRaw = targetArgs[0];
    if (!unitRaw || unitRaw === 'multi-user.target') {
      const units = Object.values(serverServices).sort((a, b) => a.name.localeCompare(b.name));
      lines.push({ kind: 'output', text: '\x1b[1;32m●\x1b[0m multi-user.target' });
      units.forEach((u, idx) => {
        const branch = idx === units.length - 1 ? '└─' : '├─';
        const dot = u.activeState === 'active' ? '\x1b[32m●\x1b[0m' : '\x1b[90m○\x1b[0m';
        lines.push({ kind: 'output', text: `${branch}${dot} ${u.name}` });
      });
      return { nextState: state, lines };
    }
    const unitName = normalizeUnitName(unitRaw);
    const unit = serverServices[unitName];
    if (!unit) {
      lines.push({ kind: 'error', text: `Unit ${unitName} could not be found.` });
      return { nextState: state, lines };
    }
    const dot = unit.activeState === 'active' ? '\x1b[32m●\x1b[0m' : '\x1b[90m○\x1b[0m';
    lines.push({ kind: 'output', text: `${dot} ${unit.name}` });
    const deps =
      unit.name === 'fsociety-monitor.service'
        ? ['auditd.service', 'ecorp-monitor.service', 'systemd-journald.service']
        : unit.name === 'network.service'
          ? ['systemd-journald.service']
          : ['network.target', 'system.slice'];
    deps.forEach((dep, idx) => {
      const branch = idx === deps.length - 1 ? '└─' : '├─';
      const depState = serverServices[dep];
      const depDot =
        !depState || depState.activeState === 'active' ? '\x1b[32m●\x1b[0m' : '\x1b[90m○\x1b[0m';
      lines.push({ kind: 'output', text: `${branch}${depDot} ${dep}` });
    });
    return { nextState: state, lines };
  }

  if (sub === 'daemon-reload') {
    if (effectiveUser !== 'root') {
      lines.push({
        kind: 'error',
        text: "Failed to reload daemon: Interactive authentication required. (Try 'sudo systemctl daemon-reload')",
      });
      return { nextState: state, lines };
    }
    if (!opts.quiet) {
      lines.push({ kind: 'system', text: 'Systemd unit configuration reloaded.' });
    }
    return { nextState: state, lines };
  }

  const unitOps = new Set([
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
    'mask',
    'unmask',
  ]);

  if (unitOps.has(sub)) {
    if (targetArgs.length === 0) {
      lines.push({
        kind: 'error',
        text: `systemctl: '${sub}' requires a unit name (e.g. systemctl ${sub} ${Object.keys(serverServices)[0] ?? 'ssh.service'})`,
      });
      return { nextState: state, lines };
    }

    // Mutating operations require root / sudo
    const mutatingOps = new Set([
      'start',
      'stop',
      'restart',
      'reload',
      'try-restart',
      'condrestart',
      'reload-or-restart',
      'enable',
      'disable',
      'mask',
      'unmask',
    ]);
    if (mutatingOps.has(sub)) {
      const firstUnitName = normalizeUnitName(targetArgs[0]);
      if (effectiveUser !== 'root') {
        lines.push({
          kind: 'error',
          text: `Failed to ${sub} ${firstUnitName}: Interactive authentication required. (Permission denied — try 'sudo systemctl ${sub} ${firstUnitName}')`,
        });
        return { nextState: state, lines };
      }
    }

    if (sub === 'mask' || sub === 'unmask') {
      const unitName = normalizeUnitName(targetArgs[0]);
      lines.push({
        kind: 'error',
        text: `Failed to ${sub} ${unitName}: unit masking is locked by host policy (use 'systemctl stop' or 'systemctl disable').`,
      });
      return { nextState: state, lines };
    }

    let updatedServices: Record<string, SystemdServiceState> = { ...serverServices };
    let stateChanged = false;

    for (let uIdx = 0; uIdx < targetArgs.length; uIdx += 1) {
      const unitName = normalizeUnitName(targetArgs[uIdx]);
      const unit = updatedServices[unitName];
      if (!unit) {
        lines.push({ kind: 'error', text: `Unit ${unitName} could not be found.` });
        continue;
      }

      if (sub === 'is-active') {
        if (!opts.quiet) lines.push({ kind: 'output', text: unit.activeState });
        continue;
      }

      if (sub === 'is-enabled') {
        if (!opts.quiet) lines.push({ kind: 'output', text: unit.enabled ? 'enabled' : 'disabled' });
        continue;
      }

      if (sub === 'is-failed') {
        if (!opts.quiet) lines.push({ kind: 'output', text: unit.activeState === 'failed' ? 'failed' : unit.activeState });
        continue;
      }

      if (sub === 'cat') {
        if (uIdx > 0) lines.push({ kind: 'output', text: '' });
        for (const l of renderUnitFileText(state, unit)) {
          lines.push({ kind: 'output', text: l });
        }
        continue;
      }

      if (sub === 'show') {
        if (uIdx > 0) lines.push({ kind: 'output', text: '' });
        const props = buildUnitProperties(state, unit);
        const filterSet =
          opts.properties.length > 0
            ? new Set(opts.properties.map((p) => p.toLowerCase()))
            : null;
        for (const [k, v] of props) {
          if (filterSet && !filterSet.has(k.toLowerCase())) continue;
          lines.push({
            kind: 'output',
            text: opts.valueOnly ? v : `${k}=${v}`,
          });
        }
        continue;
      }

      if (sub === 'status') {
        if (uIdx > 0) lines.push({ kind: 'output', text: '' });
        const isActive = unit.activeState === 'active';
        const info = getUnitFileInfo(state, unit);
        const shortName = unit.name.replace(/\.service$/, '');
        const dot = isActive
          ? '\x1b[1;32m●\x1b[0m'
          : unit.activeState === 'failed'
            ? '\x1b[1;31m●\x1b[0m'
            : '\x1b[90m○\x1b[0m';
        const activeBadge = isActive
          ? `\x1b[1;32m${unit.activeState} (${unit.subState})\x1b[0m`
          : `\x1b[90m${unit.activeState} (${unit.subState})\x1b[0m`;

        lines.push({ kind: 'output', text: `${dot} ${unit.name} - ${unit.description}` });
        lines.push({
          kind: 'output',
          text: `   Loaded: ${unit.loadState} (${info.path}; ${unit.enabled ? 'enabled' : 'disabled'}; vendor preset: enabled)`,
        });
        lines.push({
          kind: 'output',
          text: `   Active: ${activeBadge} since ${unit.startedAt}`,
        });
        lines.push({
          kind: 'output',
          text: `     Docs: man:${shortName}(8)`,
        });
        lines.push({
          kind: 'output',
          text: `     Type: ${unit.type} (User=${unit.user})`,
        });
        if (isActive && unit.pid !== null) {
          const procBin = unit.execStart.split(' ')[0].split('/').pop() ?? shortName;
          const taskCount = unit.name.includes('nginx') || unit.name.includes('postgres') ? 4 : 1;
          lines.push({
            kind: 'output',
            text: ` Main PID: ${unit.pid} (${procBin})`,
          });
          lines.push({
            kind: 'output',
            text: `    Tasks: ${taskCount} (limit: 4915)`,
          });
          lines.push({
            kind: 'output',
            text: `   Memory: ${unit.memory}`,
          });
          lines.push({
            kind: 'output',
            text: `   CGroup: /system.slice/${unit.name}`,
          });
          lines.push({
            kind: 'output',
            text: `           └─${unit.pid} ${unit.execStart}`,
          });
        }
        lines.push({ kind: 'output', text: `  Process: ExecStart=${unit.execStart}` });
        if (opts.linesCount > 0) {
          const recentLogs = unit.logs.slice(-opts.linesCount);
          if (recentLogs.length > 0) {
            lines.push({ kind: 'output', text: '' });
            for (const entry of recentLogs) {
              const pidTag = entry.pid !== null ? `[${entry.pid}]` : '';
              lines.push({
                kind: 'output',
                text: `${entry.timestamp} ${state.activeServer} ${shortName}${pidTag}: ${entry.message}`,
              });
            }
          }
        }
        continue;
      }

      const nextUnit: SystemdServiceState = {
        ...unit,
        logs: [...unit.logs],
      };
      const ts = formatJournalTimestamp();
      const startedStamp = formatStartedTimestamp();
      stateChanged = true;

      const performStart = () => {
        if (nextUnit.activeState === 'active' && nextUnit.type !== 'oneshot') {
          if (!opts.quiet) {
            lines.push({ kind: 'system', text: `${nextUnit.name} is already active.` });
          }
          return;
        }
        if (nextUnit.type === 'oneshot') {
          const jobPid = nextVirtualPid(updatedServices);
          nextUnit.activeState = 'active';
          nextUnit.subState = 'exited';
          nextUnit.pid = null;
          nextUnit.startedAt = startedStamp;
          nextUnit.logs.push({
            timestamp: ts,
            unit: nextUnit.name,
            pid: jobPid,
            message: `Executed oneshot task: ${nextUnit.execStart}`,
          });
        } else {
          const newPid = nextVirtualPid(updatedServices);
          nextUnit.activeState = 'active';
          nextUnit.subState = 'running';
          nextUnit.pid = newPid;
          nextUnit.startedAt = startedStamp;
          nextUnit.logs.push({
            timestamp: ts,
            unit: nextUnit.name,
            pid: newPid,
            message: `Started ${nextUnit.description}.`,
          });
        }
        if (!opts.quiet) lines.push({ kind: 'system', text: `Started ${nextUnit.name}.` });
      };

      const performStop = () => {
        if (nextUnit.activeState === 'inactive') {
          if (!opts.quiet) {
            lines.push({ kind: 'system', text: `${nextUnit.name} is already inactive.` });
          }
          return;
        }
        const prevPid = nextUnit.pid;
        nextUnit.activeState = 'inactive';
        nextUnit.subState = 'dead';
        nextUnit.pid = null;
        nextUnit.startedAt = startedStamp;
        nextUnit.logs.push({
          timestamp: ts,
          unit: nextUnit.name,
          pid: prevPid,
          message: `Stopped ${nextUnit.description}.`,
        });
        if (!opts.quiet) lines.push({ kind: 'system', text: `Stopped ${nextUnit.name}.` });
      };

      if (sub === 'start') {
        performStart();
      } else if (sub === 'stop') {
        performStop();
      } else if (sub === 'restart' || sub === 'reload-or-restart') {
        const prevPid = nextUnit.pid;
        const newPid = nextUnit.type === 'oneshot' ? null : nextVirtualPid(updatedServices);
        nextUnit.activeState = 'active';
        nextUnit.subState = nextUnit.type === 'oneshot' ? 'exited' : 'running';
        nextUnit.pid = newPid;
        nextUnit.startedAt = startedStamp;
        nextUnit.logs.push({
          timestamp: ts,
          unit: nextUnit.name,
          pid: prevPid,
          message: `Stopping ${nextUnit.description}...`,
        });
        nextUnit.logs.push({
          timestamp: ts,
          unit: nextUnit.name,
          pid: newPid,
          message: `Restarted ${nextUnit.description}.`,
        });
        if (!opts.quiet) lines.push({ kind: 'system', text: `Restarted ${nextUnit.name}.` });
      } else if (sub === 'reload') {
        if (nextUnit.activeState !== 'active') {
          lines.push({
            kind: 'error',
            text: `${nextUnit.name} is not active, cannot reload.`,
          });
          continue;
        }
        nextUnit.logs.push({
          timestamp: ts,
          unit: nextUnit.name,
          pid: nextUnit.pid,
          message: `Reloaded ${nextUnit.description}.`,
        });
        if (!opts.quiet) lines.push({ kind: 'system', text: `Reloaded ${nextUnit.name}.` });
      } else if (sub === 'try-restart' || sub === 'condrestart') {
        if (nextUnit.activeState !== 'active') {
          if (!opts.quiet) {
            lines.push({ kind: 'system', text: `${nextUnit.name} is inactive — skipped try-restart.` });
          }
          continue;
        }
        const newPid = nextUnit.type === 'oneshot' ? null : nextVirtualPid(updatedServices);
        nextUnit.pid = newPid;
        nextUnit.startedAt = startedStamp;
        nextUnit.logs.push({
          timestamp: ts,
          unit: nextUnit.name,
          pid: newPid,
          message: `Restarted ${nextUnit.description}.`,
        });
        if (!opts.quiet) lines.push({ kind: 'system', text: `Restarted ${nextUnit.name}.` });
      } else if (sub === 'enable') {
        nextUnit.enabled = true;
        nextUnit.logs.push({
          timestamp: ts,
          unit: nextUnit.name,
          pid: nextUnit.pid,
          message: `Created symlink /etc/systemd/system/multi-user.target.wants/${nextUnit.name}.`,
        });
        if (!opts.quiet) {
          lines.push({
            kind: 'system',
            text: `Created symlink /etc/systemd/system/multi-user.target.wants/${nextUnit.name} -> /etc/systemd/system/${nextUnit.name}.`,
          });
        }
        if (opts.now) {
          performStart();
        }
      } else if (sub === 'disable') {
        nextUnit.enabled = false;
        nextUnit.logs.push({
          timestamp: ts,
          unit: nextUnit.name,
          pid: nextUnit.pid,
          message: `Removed /etc/systemd/system/multi-user.target.wants/${nextUnit.name}.`,
        });
        if (!opts.quiet) {
          lines.push({
            kind: 'system',
            text: `Removed /etc/systemd/system/multi-user.target.wants/${nextUnit.name}.`,
          });
        }
        if (opts.now) {
          performStop();
        }
      }

      updatedServices[nextUnit.name] = nextUnit;
    }

    if (!stateChanged) {
      return { nextState: state, lines };
    }
    return {
      nextState: {
        ...state,
        services: {
          ...state.services,
          [state.activeServer]: updatedServices,
        },
      },
      lines,
    };
  }

  lines.push({
    kind: 'error',
    text: `Unknown operation '${sub}'. Try 'systemctl --help' for supported subcommands.`,
  });
  return { nextState: state, lines };
}

export function runServiceCommand(
  state: GameState,
  args: string[],
  effectiveUser: string
): SystemdCommandOutput {
  if (args.includes('-h') || args.includes('--help')) {
    const helpLines = getCommandHelpLines('service', 'help') ?? [];
    return {
      nextState: state,
      lines: helpLines.map((l) => ({
        kind: (l.kind === 'error' || l.kind === 'system' || l.kind === 'highlight'
          ? l.kind
          : 'output') as 'output' | 'error' | 'system' | 'highlight',
        text: l.text,
      })),
    };
  }

  const serverServices = state.services[state.activeServer] ?? {};
  if (args.includes('--status-all')) {
    const units = Object.values(serverServices).sort((a, b) => a.name.localeCompare(b.name));
    return {
      nextState: state,
      lines: units.map((u) => ({
        kind: 'output',
        text: ` [ ${u.activeState === 'active' ? '+' : '-'} ]  ${u.name.replace(/\.service$/, '')}`,
      })),
    };
  }

  if (args.length < 2) {
    return {
      nextState: state,
      lines: [
        {
          kind: 'error',
          text: 'Usage: service <service> status|start|stop|restart|reload | service --status-all',
        },
      ],
    };
  }

  const [unit, action, ...rest] = args;
  return runSystemctlCommand(state, [action, unit, ...rest], effectiveUser);
}

export function runJournalctlCommand(
  state: GameState,
  args: string[]
): SystemdCommandOutput {
  const serverServices = state.services[state.activeServer] ?? {};
  const lines: SystemdCommandOutput['lines'] = [];

  const unitFilters: string[] = [];
  let limit: number | null = null;
  let followMode = false;
  let reverseMode = false;
  let kernelOnly = false;
  let priorityFilter: string | null = null;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--no-pager' || arg === '-b' || arg === '--boot' || arg === '-a' || arg === '--all') {
      continue;
    }
    if (arg === '-h' || arg === '--help') {
      const helpLines = getCommandHelpLines('journalctl', 'help') ?? [];
      return {
        nextState: state,
        lines: helpLines.map((l) => ({
          kind: (l.kind === 'error' || l.kind === 'system' || l.kind === 'highlight'
            ? l.kind
            : 'output') as 'output' | 'error' | 'system' | 'highlight',
          text: l.text,
        })),
      };
    }
    if (arg === '-f' || arg === '--follow') {
      followMode = true;
      continue;
    }
    if (arg === '-r' || arg === '--reverse') {
      reverseMode = true;
      continue;
    }
    if (arg === '-k' || arg === '--dmesg') {
      kernelOnly = true;
      continue;
    }
    if (arg === '-p' || arg === '--priority') {
      const nextVal = args[i + 1];
      if (!nextVal) {
        lines.push({ kind: 'error', text: `journalctl: option '${arg}' requires an argument` });
        return { nextState: state, lines };
      }
      priorityFilter = nextVal.toLowerCase();
      i += 1;
      continue;
    }
    if (arg.startsWith('--priority=')) {
      priorityFilter = arg.slice('--priority='.length).toLowerCase();
      continue;
    }
    if (arg === '-u' || arg === '--unit') {
      const nextVal = args[i + 1];
      if (!nextVal) {
        lines.push({ kind: 'error', text: `journalctl: option '${arg}' requires an argument` });
        return { nextState: state, lines };
      }
      unitFilters.push(normalizeUnitName(nextVal));
      i += 1;
      continue;
    }
    if (arg.startsWith('--unit=')) {
      unitFilters.push(normalizeUnitName(arg.slice('--unit='.length)));
      continue;
    }
    if (arg === '-n' || arg === '--lines') {
      const nextVal = args[i + 1];
      const parsed = Number(nextVal);
      if (!nextVal || !Number.isInteger(parsed) || parsed <= 0) {
        lines.push({ kind: 'error', text: `journalctl: invalid lines count '${nextVal ?? ''}'` });
        return { nextState: state, lines };
      }
      limit = parsed;
      i += 1;
      continue;
    }
    if (arg.startsWith('-n') && arg.length > 2) {
      const rawNum = arg.slice(2);
      const parsed = Number(rawNum);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        lines.push({ kind: 'error', text: `journalctl: invalid lines count '${rawNum}'` });
        return { nextState: state, lines };
      }
      limit = parsed;
      continue;
    }
    if (arg.startsWith('--lines=')) {
      const rawNum = arg.slice('--lines='.length);
      const parsed = Number(rawNum);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        lines.push({ kind: 'error', text: `journalctl: invalid lines count '${rawNum}'` });
        return { nextState: state, lines };
      }
      limit = parsed;
      continue;
    }
    if (arg.startsWith('--since=') || arg.startsWith('--until=')) {
      continue;
    }
    if (arg === '--since' || arg === '--until') {
      i += 1;
      continue;
    }
    if (arg.startsWith('-') && !arg.startsWith('--') && arg.length > 2) {
      // Support combined short flags like -rn or -fu or -xe
      const chars = arg.slice(1);
      for (let c = 0; c < chars.length; c += 1) {
        const ch = chars[c];
        if (ch === 'f') followMode = true;
        else if (ch === 'r') reverseMode = true;
        else if (ch === 'k') kernelOnly = true;
        else if (ch === 'b' || ch === 'a' || ch === 'x' || ch === 'e') continue;
        else if (ch === 'u') {
          const rest = chars.slice(c + 1);
          const val = rest || args[i + 1];
          if (!val) {
            lines.push({ kind: 'error', text: "journalctl: option '-u' requires an argument" });
            return { nextState: state, lines };
          }
          if (!rest) i += 1;
          unitFilters.push(normalizeUnitName(val));
          break;
        } else if (ch === 'n') {
          const rest = chars.slice(c + 1);
          const val = rest || args[i + 1];
          const parsed = Number(val);
          if (!val || !Number.isInteger(parsed) || parsed <= 0) {
            lines.push({ kind: 'error', text: `journalctl: invalid lines count '${val ?? ''}'` });
            return { nextState: state, lines };
          }
          if (!rest) i += 1;
          limit = parsed;
          break;
        } else {
          lines.push({ kind: 'error', text: `journalctl: invalid option '-${ch}'` });
          return { nextState: state, lines };
        }
      }
      continue;
    }
    if (arg.startsWith('-')) {
      lines.push({ kind: 'error', text: `journalctl: invalid option '${arg}'` });
      return { nextState: state, lines };
    }
  }

  let collected: JournalEntry[] = [];
  if (kernelOnly) {
    collected = runDmesgCommand(state).map((msg) => ({
      timestamp: 'Nov 17 01:01:38',
      unit: 'kernel',
      pid: null,
      message: msg.replace(/^\[\s*[\d.]+\]\s*/, ''),
    }));
  } else if (unitFilters.length > 0) {
    for (const unitName of unitFilters) {
      const targetUnit = serverServices[unitName];
      if (targetUnit) {
        collected.push(...targetUnit.logs);
      }
    }
    if (collected.length === 0) {
      lines.push({
        kind: 'system',
        text: `-- No entries for unit ${unitFilters.join(', ')} --`,
      });
      return { nextState: state, lines };
    }
    if (unitFilters.length > 1) {
      collected.sort((a, b) => compareJournalTimestamps(a.timestamp, b.timestamp));
    }
  } else {
    for (const svc of Object.values(serverServices)) {
      collected.push(...svc.logs);
    }
    collected.sort((a, b) => compareJournalTimestamps(a.timestamp, b.timestamp));
  }

  if (priorityFilter) {
    if (priorityFilter === 'err' || priorityFilter === 'error' || priorityFilter === '3') {
      collected = collected.filter((e) => /error|fail|anomaly|alert|denied/i.test(e.message));
    } else if (priorityFilter === 'warning' || priorityFilter === 'warn' || priorityFilter === '4') {
      collected = collected.filter((e) => /warn|error|fail|anomaly|suppressed|alert/i.test(e.message));
    }
  }

  if (collected.length === 0) {
    lines.push({ kind: 'system', text: '-- No entries --' });
    return { nextState: state, lines };
  }

  const ordered = reverseMode ? [...collected].reverse() : collected;
  const effectiveLimit = limit ?? (followMode ? 10 : ordered.length);
  const slice = reverseMode ? ordered.slice(0, effectiveLimit) : ordered.slice(-effectiveLimit);

  for (const entry of slice) {
    const unitShort = entry.unit.replace(/\.service$/, '');
    const pidPart = entry.pid !== null ? `[${entry.pid}]` : '';
    lines.push({
      kind: 'output',
      text: `${entry.timestamp} ${state.activeServer} ${unitShort}${pidPart}: ${entry.message}`,
    });
  }

  if (followMode) {
    lines.push({
      kind: 'system',
      text: '-- Follow mode (-f) is simulated: displaying latest buffered entries (no live stream). --',
    });
  }

  return { nextState: state, lines };
}
