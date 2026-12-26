import { GameState, JournalEntry, SystemdServiceState } from './types';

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

export interface SystemdCommandOutput {
  nextState: GameState;
  lines: Array<{ kind: 'output' | 'error' | 'system' | 'highlight'; text: string }>;
}

export function runSystemctlCommand(
  state: GameState,
  args: string[],
  effectiveUser: string
): SystemdCommandOutput {
  const serverServices = state.services[state.activeServer] ?? {};
  const cleanArgs = args.filter((a) => a !== '--no-pager' && a !== '--all' && !a.startsWith('--type='));
  const sub = cleanArgs[0] ?? 'list-units';

  const lines: SystemdCommandOutput['lines'] = [];

  if (sub === 'list-units') {
    const units = Object.values(serverServices).sort((a, b) => a.name.localeCompare(b.name));
    lines.push({
      kind: 'output',
      text: `${'UNIT'.padEnd(28)}${'LOAD'.padEnd(9)}${'ACTIVE'.padEnd(10)}${'SUB'.padEnd(10)}DESCRIPTION`,
    });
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
    lines.push({ kind: 'output', text: '' });
    lines.push({
      kind: 'system',
      text: `${units.length} loaded units listed. Use 'systemctl status <unit>' for details.`,
    });
    return { nextState: state, lines };
  }

  if (sub === 'list-unit-files') {
    const units = Object.values(serverServices).sort((a, b) => a.name.localeCompare(b.name));
    lines.push({
      kind: 'output',
      text: `${'UNIT FILE'.padEnd(30)}${'STATE'.padEnd(14)}VENDOR PRESET`,
    });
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
    lines.push({ kind: 'output', text: '' });
    lines.push({ kind: 'system', text: `${units.length} unit files listed.` });
    return { nextState: state, lines };
  }

  const targetRaw = cleanArgs[1];
  if (
    sub === 'status' ||
    sub === 'start' ||
    sub === 'stop' ||
    sub === 'restart' ||
    sub === 'enable' ||
    sub === 'disable' ||
    sub === 'is-active' ||
    sub === 'is-enabled'
  ) {
    if (!targetRaw) {
      lines.push({
        kind: 'error',
        text: `systemctl: '${sub}' requires a unit name (e.g. systemctl ${sub} ${Object.keys(serverServices)[0] ?? 'ssh.service'})`,
      });
      return { nextState: state, lines };
    }

    const unitName = normalizeUnitName(targetRaw);
    const unit = serverServices[unitName];
    if (!unit) {
      lines.push({ kind: 'error', text: `Unit ${unitName} could not be found.` });
      return { nextState: state, lines };
    }

    if (sub === 'is-active') {
      lines.push({ kind: 'output', text: unit.activeState });
      return { nextState: state, lines };
    }

    if (sub === 'is-enabled') {
      lines.push({ kind: 'output', text: unit.enabled ? 'enabled' : 'disabled' });
      return { nextState: state, lines };
    }

    if (sub === 'status') {
      const dot =
        unit.activeState === 'active'
          ? '\x1b[1;32m●\x1b[0m'
          : unit.activeState === 'failed'
            ? '\x1b[1;31m●\x1b[0m'
            : '\x1b[90m○\x1b[0m';
      const activeBadge =
        unit.activeState === 'active'
          ? `\x1b[1;32m${unit.activeState} (${unit.subState})\x1b[0m`
          : `\x1b[90m${unit.activeState} (${unit.subState})\x1b[0m`;

      lines.push({ kind: 'output', text: `${dot} ${unit.name} - ${unit.description}` });
      lines.push({
        kind: 'output',
        text: `   Loaded: ${unit.loadState} (/etc/systemd/system/${unit.name}; ${unit.enabled ? 'enabled' : 'disabled'})`,
      });
      lines.push({
        kind: 'output',
        text: `   Active: ${activeBadge} since ${unit.startedAt}`,
      });
      lines.push({
        kind: 'output',
        text: `     Type: ${unit.type} (User=${unit.user})`,
      });
      if (unit.pid !== null) {
        lines.push({
          kind: 'output',
          text: ` Main PID: ${unit.pid} (${unit.execStart.split(' ')[0].split('/').pop()})`,
        });
      }
      lines.push({ kind: 'output', text: `   Memory: ${unit.memory}` });
      lines.push({ kind: 'output', text: `  Process: ExecStart=${unit.execStart}` });
      const recentLogs = unit.logs.slice(-4);
      if (recentLogs.length > 0) {
        lines.push({ kind: 'output', text: '' });
        for (const entry of recentLogs) {
          const pidTag = entry.pid !== null ? `[${entry.pid}]` : '';
          lines.push({
            kind: 'output',
            text: `${entry.timestamp} ${state.activeServer} ${unit.name.replace(/\.service$/, '')}${pidTag}: ${entry.message}`,
          });
        }
      }
      return { nextState: state, lines };
    }

    // Mutating operations require root / sudo
    if (effectiveUser !== 'root') {
      lines.push({
        kind: 'error',
        text: `Failed to ${sub} ${unit.name}: Interactive authentication required. (Permission denied — try 'sudo systemctl ${sub} ${unit.name}')`,
      });
      return { nextState: state, lines };
    }

    const updatedServices: Record<string, SystemdServiceState> = { ...serverServices };
    const nextUnit: SystemdServiceState = {
      ...unit,
      logs: [...unit.logs],
    };
    const ts = formatJournalTimestamp();
    const startedStamp = formatStartedTimestamp();

    if (sub === 'start') {
      if (nextUnit.activeState === 'active' && nextUnit.type !== 'oneshot') {
        lines.push({ kind: 'system', text: `${nextUnit.name} is already active.` });
        return { nextState: state, lines };
      }
      if (nextUnit.type === 'oneshot') {
        const jobPid = nextVirtualPid(serverServices);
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
        const newPid = nextVirtualPid(serverServices);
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
      lines.push({ kind: 'system', text: `Started ${nextUnit.name}.` });
    } else if (sub === 'stop') {
      if (nextUnit.activeState === 'inactive') {
        lines.push({ kind: 'system', text: `${nextUnit.name} is already inactive.` });
        return { nextState: state, lines };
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
      lines.push({ kind: 'system', text: `Stopped ${nextUnit.name}.` });
    } else if (sub === 'restart') {
      const prevPid = nextUnit.pid;
      const newPid = nextUnit.type === 'oneshot' ? null : nextVirtualPid(serverServices);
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
      lines.push({ kind: 'system', text: `Restarted ${nextUnit.name}.` });
    } else if (sub === 'enable') {
      nextUnit.enabled = true;
      nextUnit.logs.push({
        timestamp: ts,
        unit: nextUnit.name,
        pid: nextUnit.pid,
        message: `Created symlink /etc/systemd/system/multi-user.target.wants/${nextUnit.name}.`,
      });
      lines.push({
        kind: 'system',
        text: `Created symlink /etc/systemd/system/multi-user.target.wants/${nextUnit.name} -> /etc/systemd/system/${nextUnit.name}.`,
      });
    } else if (sub === 'disable') {
      nextUnit.enabled = false;
      nextUnit.logs.push({
        timestamp: ts,
        unit: nextUnit.name,
        pid: nextUnit.pid,
        message: `Removed /etc/systemd/system/multi-user.target.wants/${nextUnit.name}.`,
      });
      lines.push({
        kind: 'system',
        text: `Removed /etc/systemd/system/multi-user.target.wants/${nextUnit.name}.`,
      });
    }

    updatedServices[nextUnit.name] = nextUnit;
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
    text: `Unknown operation '${sub}'. Try: list-units, list-unit-files, status, start, stop, restart, enable, disable, is-active, is-enabled.`,
  });
  return { nextState: state, lines };
}

export function runJournalctlCommand(
  state: GameState,
  args: string[]
): SystemdCommandOutput {
  const serverServices = state.services[state.activeServer] ?? {};
  const lines: SystemdCommandOutput['lines'] = [];

  let unitFilter: string | null = null;
  let limit: number | null = null;
  let followMode = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--no-pager') continue;
    if (arg === '-f' || arg === '--follow') {
      followMode = true;
      continue;
    }
    if (arg === '-u' || arg === '--unit') {
      const nextVal = args[i + 1];
      if (!nextVal) {
        lines.push({ kind: 'error', text: `journalctl: option '${arg}' requires an argument` });
        return { nextState: state, lines };
      }
      unitFilter = normalizeUnitName(nextVal);
      i += 1;
      continue;
    }
    if (arg.startsWith('--unit=')) {
      unitFilter = normalizeUnitName(arg.slice('--unit='.length));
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
    if (arg.startsWith('-')) {
      lines.push({ kind: 'error', text: `journalctl: invalid option '${arg}'` });
      return { nextState: state, lines };
    }
  }

  let collected: JournalEntry[] = [];
  if (unitFilter) {
    const targetUnit = serverServices[unitFilter];
    if (!targetUnit) {
      lines.push({ kind: 'system', text: `-- No entries for unit ${unitFilter} --` });
      return { nextState: state, lines };
    }
    collected = [...targetUnit.logs];
  } else {
    for (const svc of Object.values(serverServices)) {
      collected.push(...svc.logs);
    }
    collected.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  }

  if (collected.length === 0) {
    lines.push({ kind: 'system', text: '-- No entries --' });
    return { nextState: state, lines };
  }

  const effectiveLimit = limit ?? (followMode ? 10 : collected.length);
  const slice = collected.slice(-effectiveLimit);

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
