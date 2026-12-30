import { useEffect, useMemo, useRef, useState } from 'react';
import { getServerConfig } from '../engine/network';
import { buildProcessList, ProcEntry } from '../engine/systemCommands';
import { GameState } from '../engine/types';

export type HtopSortKey =
  | 'pid'
  | 'user'
  | 'pri'
  | 'ni'
  | 'virt'
  | 'res'
  | 'shr'
  | 'state'
  | 'cpu'
  | 'mem'
  | 'time'
  | 'command';

interface HtopViewProps {
  state: GameState;
  effectiveUser: string;
  onExit: () => void;
}

type HtopDialog = 'help' | 'setup' | 'sort' | 'kill' | null;
type PromptMode = 'search' | 'filter' | null;
type SetupTab = 'meters' | 'header' | 'display';

interface HtopSettings {
  showCpuMeters: boolean;
  showMemoryMeters: boolean;
  showSystemSummary: boolean;
  showHostInfo: boolean;
  showKernelThreads: boolean;
  updateIntervalSec: number;
}

const DEFAULT_SETTINGS: HtopSettings = {
  showCpuMeters: true,
  showMemoryMeters: true,
  showSystemSummary: true,
  showHostInfo: true,
  showKernelThreads: true,
  updateIntervalSec: 1,
};

const SETUP_TABS: Array<{ id: SetupTab; label: string }> = [
  { id: 'meters', label: 'Meters' },
  { id: 'header', label: 'Header layout' },
  { id: 'display', label: 'Display options' },
];

interface HtopProc extends ProcEntry {
  liveCpu: number;
  liveTime: string;
  isRunning: boolean;
}

interface DisplayProc extends HtopProc {
  treePrefix: string;
}

const SORT_ORDER: HtopSortKey[] = [
  'pid',
  'user',
  'pri',
  'ni',
  'virt',
  'res',
  'shr',
  'state',
  'cpu',
  'mem',
  'time',
  'command',
];

const SORT_LABELS: Record<HtopSortKey, string> = {
  pid: 'PID',
  user: 'USER',
  pri: 'PRI',
  ni: 'NI',
  virt: 'VIRT',
  res: 'RES',
  shr: 'SHR',
  state: 'S',
  cpu: 'CPU%',
  mem: 'MEM%',
  time: 'TIME+',
  command: 'Command',
};

const KILL_SIGNALS = ['SIGTERM', 'SIGKILL', 'SIGINT', 'SIGHUP', 'SIGSTOP', 'SIGCONT'];

function formatHtopUptime(totalSeconds: number): string {
  const days = Math.floor(totalSeconds / 86400);
  const rem1 = totalSeconds % 86400;
  const hrs = Math.floor(rem1 / 3600);
  const mins = Math.floor((rem1 % 3600) / 60);
  const secs = rem1 % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${days} days, ${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

function parseTimeToSeconds(timeStr: string): number {
  const parts = timeStr.split(':').map(Number);
  if (parts.length === 2) return (parts[0] || 0) * 60 + (parts[1] || 0);
  return 0;
}

function formatHtopTime(baseSec: number, tick: number, active: boolean): string {
  const total = baseSec + (active ? Math.floor(tick / 4) : 0);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  const centi = active ? (tick * 17) % 100 : 0;
  return `${mins}:${String(secs).padStart(2, '0')}.${String(centi).padStart(2, '0')}`;
}

function formatVirtRes(kib: number): string {
  if (kib === 0) return '0';
  if (kib >= 1024 * 1024) return `${(kib / (1024 * 1024)).toFixed(1)}G`;
  if (kib >= 1024) return `${Math.round(kib / 1024)}M`;
  return `${kib}`;
}

function procMatchesQuery(proc: ProcEntry, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    proc.command.toLowerCase().includes(q) ||
    proc.user.toLowerCase().includes(q) ||
    String(proc.pid).includes(q) ||
    String(proc.ppid ?? '').includes(q)
  );
}

function compareHtopProcs(
  a: HtopProc,
  b: HtopProc,
  sortBy: HtopSortKey,
  niceMap: Record<number, number>
): number {
  switch (sortBy) {
    case 'pid':
      return a.pid - b.pid;
    case 'user':
      return a.user.localeCompare(b.user) || a.pid - b.pid;
    case 'pri':
      return a.pid - b.pid;
    case 'ni':
      return (niceMap[a.pid] ?? 0) - (niceMap[b.pid] ?? 0) || a.pid - b.pid;
    case 'virt':
      return b.vsz - a.vsz || a.pid - b.pid;
    case 'res':
      return b.rss - a.rss || a.pid - b.pid;
    case 'shr':
      return (b.shr ?? 0) - (a.shr ?? 0) || a.pid - b.pid;
    case 'state':
      return a.stat.localeCompare(b.stat) || a.pid - b.pid;
    case 'cpu':
      return b.liveCpu - a.liveCpu || a.pid - b.pid;
    case 'mem':
      return parseFloat(b.mem) - parseFloat(a.mem) || a.pid - b.pid;
    case 'time':
      return (
        parseTimeToSeconds(b.liveTime) - parseTimeToSeconds(a.liveTime) ||
        a.pid - b.pid
      );
    case 'command':
      return a.command.localeCompare(b.command) || a.pid - b.pid;
    default:
      return a.pid - b.pid;
  }
}

function orderProcesses(
  procs: HtopProc[],
  sortBy: HtopSortKey,
  treeView: boolean,
  niceMap: Record<number, number>
): DisplayProc[] {
  const cmp = (a: HtopProc, b: HtopProc) => compareHtopProcs(a, b, sortBy, niceMap);
  if (!treeView) {
    return procs
      .slice()
      .sort(cmp)
      .map((p) => ({ ...p, treePrefix: '' }));
  }

  const byPid = new Map<number, HtopProc>();
  for (const p of procs) byPid.set(p.pid, p);

  const children = new Map<number, HtopProc[]>();
  const roots: HtopProc[] = [];
  for (const p of procs) {
    const ppid = p.ppid ?? 0;
    if (ppid > 0 && ppid !== p.pid && byPid.has(ppid)) {
      const list = children.get(ppid) ?? [];
      list.push(p);
      children.set(ppid, list);
    } else {
      roots.push(p);
    }
  }
  roots.sort(cmp);
  for (const list of children.values()) list.sort(cmp);

  const out: DisplayProc[] = [];
  const visited = new Set<number>();
  const walk = (
    proc: HtopProc,
    ancestorPrefix: string,
    branch: string,
    depth: number
  ) => {
    if (visited.has(proc.pid)) return;
    visited.add(proc.pid);
    const prefix = depth === 0 ? '' : ancestorPrefix + branch;
    out.push({ ...proc, treePrefix: prefix });
    const kids = children.get(proc.pid) ?? [];
    const childAncestor =
      depth === 0 ? '' : ancestorPrefix + (branch === '└─ ' ? '   ' : '│  ');
    kids.forEach((kid, idx) => {
      walk(kid, childAncestor, idx === kids.length - 1 ? '└─ ' : '├─ ', depth + 1);
    });
  };

  for (const root of roots) walk(root, '', '', 0);
  for (const p of procs) {
    if (!visited.has(p.pid)) walk(p, '', '', 0);
  }
  return out;
}

function CpuBar({
  index,
  userPct,
  sysPct,
}: {
  index: number;
  userPct: number;
  sysPct: number;
}) {
  const totalBars = 22;
  const totalPct = Math.min(100, userPct + sysPct);
  const userBars = Math.round((userPct / 100) * totalBars);
  const sysBars = Math.round((sysPct / 100) * totalBars);
  const emptyBars = Math.max(0, totalBars - userBars - sysBars);

  return (
    <div className="flex items-center gap-1 whitespace-pre font-terminal text-[12px] leading-[1.3]">
      <span className="w-3 text-[#38bdf8] font-bold text-right">{index}</span>
      <span className="text-[#e2e8f0]">[</span>
      <span className="text-[#4ade80]">{'|'.repeat(userBars)}</span>
      <span className="text-[#f87171]">{'|'.repeat(sysBars)}</span>
      <span className="text-[#334155]">{' '.repeat(emptyBars)}</span>
      <span className="w-12 text-right text-[#94a3b8] tabular-nums">
        {totalPct.toFixed(1)}%
      </span>
      <span className="text-[#e2e8f0]">]</span>
    </div>
  );
}

function ResourceBar({
  label,
  used,
  total,
  cache = 0,
  unit = 'M',
}: {
  label: string;
  used: number;
  total: number;
  cache?: number;
  unit?: string;
}) {
  const totalBars = 22;
  const usedBars = Math.max(1, Math.round((used / total) * totalBars));
  const cacheBars = Math.min(
    Math.max(0, totalBars - usedBars),
    Math.round((cache / total) * totalBars)
  );
  const emptyBars = Math.max(0, totalBars - usedBars - cacheBars);

  return (
    <div className="flex items-center gap-1 whitespace-pre font-terminal text-[12px] leading-[1.3]">
      <span className="w-3 text-[#38bdf8] font-bold">{label}</span>
      <span className="text-[#e2e8f0]">[</span>
      <span className="text-[#4ade80]">{'|'.repeat(usedBars)}</span>
      <span className="text-[#facc15]">{'|'.repeat(cacheBars)}</span>
      <span className="text-[#334155]">{' '.repeat(emptyBars)}</span>
      <span className="w-16 text-right text-[#94a3b8] tabular-nums">
        {used}/{total}
        {unit}
      </span>
      <span className="text-[#e2e8f0]">]</span>
    </div>
  );
}

export function HtopView({ state, effectiveUser, onExit }: HtopViewProps) {
  const [tick, setTick] = useState(0);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [sortBy, setSortBy] = useState<HtopSortKey>('cpu');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [dialog, setDialog] = useState<HtopDialog>(null);
  const [setupTab, setSetupTab] = useState<SetupTab>('meters');
  const [promptMode, setPromptMode] = useState<PromptMode>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterQuery, setFilterQuery] = useState('');
  const [sortMenuIdx, setSortMenuIdx] = useState(0);
  const [killSignalIdx, setKillSignalIdx] = useState(0);
  const [treeView, setTreeView] = useState(false);
  const [niceMap, setNiceMap] = useState<Record<number, number>>({});
  const [settings, setSettings] = useState<HtopSettings>(DEFAULT_SETTINGS);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const filterInputRef = useRef<HTMLInputElement>(null);

  const server = getServerConfig(state.activeServer);
  const hw = server.hardware;
  const isEcorp = state.activeServer === 'BKUW300PS345672';
  const cpuCores = hw?.cpuCores ?? (isEcorp ? 4 : 2);
  const cpuThreads = hw?.cpuThreads ?? cpuCores;
  const cpuCount = Math.min(cpuThreads, 8);
  const totalMem = hw?.memoryTotalMiB ?? 1024;
  const baseUsedMem = hw?.memoryUsedMiB ?? 418;
  const baseLoad = hw?.loadAverage.map(Number) ?? [0.04, 0.08, 0.05];
  const baseUptimeSec = (hw?.uptimeMinutes ?? 20542) * 60;

  const baseProcs = useMemo(
    () => buildProcessList(state, effectiveUser),
    [state, effectiveUser]
  );

  // Live refresh matching real htop cadence (configurable from F2 Setup)
  useEffect(() => {
    const id = window.setInterval(() => {
      setTick((t) => t + 1);
    }, settings.updateIntervalSec * 1000);
    return () => window.clearInterval(id);
  }, [settings.updateIntervalSec]);

  useEffect(() => {
    if (promptMode === 'search') {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    } else if (promptMode === 'filter') {
      filterInputRef.current?.focus();
      filterInputRef.current?.select();
    }
  }, [promptMode]);

  // Real htop status messages are transient
  useEffect(() => {
    if (!statusMsg) return;
    const id = window.setTimeout(() => setStatusMsg(null), 3500);
    return () => window.clearTimeout(id);
  }, [statusMsg]);

  // Derived fluctuating metrics per tick
  const liveProcs = useMemo(() => {
    const rows: HtopProc[] = baseProcs
      .filter((p) => settings.showKernelThreads || !p.command.startsWith('['))
      .map((p, i) => {
        const baseCpu = parseFloat(p.cpu) || 0;
        const jitter =
          p.command.includes('watchdog') || p.command.includes('postgres') || p.command.includes('nginx')
            ? ((Math.sin(tick * 1.1 + i * 2.3) + 1) * 0.45)
            : p.command.includes('bash')
              ? ((tick + i) % 3 === 0 ? 0.3 : 0.0)
              : 0;
        const liveCpu = Math.round((baseCpu + jitter) * 10) / 10;
        const isRunning =
          p.command.includes('htop') || (i === baseProcs.length - 1 && tick % 2 === 0);
        return {
          ...p,
          liveCpu,
          liveTime: formatHtopTime(parseTimeToSeconds(p.time), tick, liveCpu > 0),
          isRunning,
        };
      });

    // Include htop itself in the process table
    rows.push({
      user: effectiveUser,
      pid: 4920,
      ppid: 4812,
      cpu: '0.7',
      mem: '0.4',
      vsz: 16480,
      rss: 4120,
      shr: 2240,
      tty: 'pts/0',
      stat: 'R+',
      start: 'now',
      time: '0:01',
      command: 'htop',
      liveCpu: Math.round((0.6 + ((Math.sin(tick * 0.8) + 1) * 0.35)) * 10) / 10,
      liveTime: formatHtopTime(1, tick, true),
      isRunning: true,
    });
    return rows;
  }, [baseProcs, effectiveUser, settings.showKernelThreads, tick]);

  const filteredProcs = useMemo(
    () =>
      filterQuery.trim()
        ? liveProcs.filter((p) => procMatchesQuery(p, filterQuery))
        : liveProcs,
    [filterQuery, liveProcs]
  );

  const visibleRows = useMemo(
    () => orderProcesses(filteredProcs, sortBy, treeView, niceMap),
    [filteredProcs, niceMap, sortBy, treeView]
  );

  const safeSelectedIdx = Math.min(selectedIdx, Math.max(0, visibleRows.length - 1));
  const selectedProc = visibleRows[safeSelectedIdx];

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const searchMatchIndices = useMemo(() => {
    if (!normalizedSearch) return [];
    const matches: number[] = [];
    visibleRows.forEach((p, idx) => {
      if (procMatchesQuery(p, normalizedSearch)) matches.push(idx);
    });
    return matches;
  }, [normalizedSearch, visibleRows]);

  const cpuBars = useMemo(() => {
    return Array.from({ length: cpuCount }, (_, idx) => {
      const baseU = isEcorp ? 3.2 + (idx % 2) * 1.4 : 1.6 + idx * 0.9;
      const userPct = Math.max(0.2, baseU + Math.sin(tick * 0.9 + idx * 1.7) * 2.1);
      const sysPct = Math.max(0.1, 0.7 + Math.cos(tick * 0.7 + idx * 1.3) * 0.6);
      return { index: idx + 1, userPct, sysPct };
    });
  }, [cpuCount, isEcorp, tick]);

  const liveMemUsed = Math.min(
    totalMem - 32,
    Math.max(128, Math.round(baseUsedMem + Math.sin(tick * 0.45) * 6))
  );
  const liveCache = isEcorp ? 640 : 196;
  const liveSwapUsed = isEcorp ? 24 : 12;
  const liveSwapTotal = isEcorp ? 2048 : 512;
  const load1 = Math.max(0.01, baseLoad[0] + Math.sin(tick * 0.6) * 0.04);
  const load5 = Math.max(0.01, baseLoad[1] + Math.cos(tick * 0.25) * 0.02);
  const load15 = baseLoad[2];
  const thrCount =
    liveProcs.length + Math.max(isEcorp ? 64 : 9, cpuThreads - liveProcs.length);

  const openDialog = (next: Exclude<HtopDialog, null>) => {
    setPromptMode(null);
    setStatusMsg(null);
    if (next === 'sort') {
      setSortMenuIdx(Math.max(0, SORT_ORDER.indexOf(sortBy)));
    } else if (next === 'kill') {
      if (!selectedProc) {
        setDialog(null);
        setStatusMsg('No process selected.');
        return;
      }
      setKillSignalIdx(0);
    } else if (next === 'setup') {
      setSetupTab('meters');
    }
    setDialog(next);
  };

  const openPrompt = (mode: Exclude<PromptMode, null>) => {
    setDialog(null);
    setStatusMsg(null);
    setPromptMode(mode);
  };

  const toggleSortBy = (next: HtopSortKey) => {
    setSortBy(next);
    setStatusMsg(null);
  };

  const adjustNice = (delta: number) => {
    if (!selectedProc) {
      setStatusMsg('No process selected.');
      return;
    }
    const current = niceMap[selectedProc.pid] ?? 0;
    const next = Math.max(-20, Math.min(19, current + delta));
    setNiceMap((prev) => ({ ...prev, [selectedProc.pid]: next }));
    setStatusMsg(
      `Reniced PID ${selectedProc.pid} (${selectedProc.command.split(' ')[0]}) to NI ${next}.`
    );
  };

  const confirmKill = () => {
    if (!selectedProc) {
      setDialog(null);
      return;
    }
    const signal = KILL_SIGNALS[killSignalIdx] ?? 'SIGTERM';
    setStatusMsg(
      effectiveUser === 'root'
        ? `Cannot send ${signal} to PID ${selectedProc.pid} from monitor — use 'systemctl stop <unit>'`
        : `Cannot kill PID ${selectedProc.pid}: Operation not permitted (try 'sudo systemctl stop <unit>')`
    );
    setDialog(null);
  };

  const jumpToSearchMatch = (direction: 1 | -1) => {
    if (!normalizedSearch) return;
    if (searchMatchIndices.length === 0) {
      setStatusMsg(`Search: no matches for "${searchQuery.trim()}"`);
      return;
    }
    const next = searchMatchIndices.find((idx) =>
      direction > 0 ? idx > safeSelectedIdx : idx < safeSelectedIdx
    );
    const wrapped =
      direction > 0
        ? searchMatchIndices[0]
        : searchMatchIndices[searchMatchIndices.length - 1];
    setSelectedIdx(next ?? wrapped);
    setStatusMsg(null);
  };

  useEffect(() => {
    const handleFKey = (key: string) => {
      switch (key) {
        case 'F1':
          if (dialog === 'help') setDialog(null);
          else openDialog('help');
          break;
        case 'F2':
          if (dialog === 'setup') setDialog(null);
          else openDialog('setup');
          break;
        case 'F3':
          if (promptMode === 'search') setPromptMode(null);
          else openPrompt('search');
          break;
        case 'F4':
          if (promptMode === 'filter') setPromptMode(null);
          else openPrompt('filter');
          break;
        case 'F5':
          setDialog(null);
          setPromptMode(null);
          setTreeView((prev) => !prev);
          setStatusMsg(null);
          break;
        case 'F6':
          if (dialog === 'sort') setDialog(null);
          else openDialog('sort');
          break;
        case 'F7':
          adjustNice(-1);
          break;
        case 'F8':
          adjustNice(1);
          break;
        case 'F9':
          if (dialog === 'kill') setDialog(null);
          else openDialog('kill');
          break;
        case 'F10':
          onExit();
          break;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const fKeyMatch = /^F(10|[1-9])$/.exec(e.key);
      if (fKeyMatch) {
        e.preventDefault();
        handleFKey(e.key);
        return;
      }

      if (dialog && e.key === 'Escape') {
        e.preventDefault();
        setDialog(null);
        return;
      }

      const target = e.target as HTMLElement | null;
      const isTextEntry = Boolean(
        target &&
          ((target.tagName === 'INPUT' && (target as HTMLInputElement).type !== 'checkbox') ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
      );
      if (isTextEntry) return;

      if (e.ctrlKey || e.metaKey || e.altKey) {
        if (e.ctrlKey && (e.key === 'c' || e.key === 'C')) {
          e.preventDefault();
          onExit();
        } else if (e.ctrlKey && (e.key === 'f' || e.key === 'F')) {
          e.preventDefault();
          openPrompt('search');
        }
        return;
      }

      if (dialog) {
        if (dialog === 'help') {
          if (e.key === 'q' || e.key === 'Q') {
            e.preventDefault();
            setDialog(null);
          }
          return;
        }
        if (dialog === 'setup') {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const idx = SETUP_TABS.findIndex((t) => t.id === setupTab);
            const delta = e.key === 'ArrowDown' ? 1 : -1;
            setSetupTab(SETUP_TABS[(idx + delta + SETUP_TABS.length) % SETUP_TABS.length].id);
          }
          return;
        }
        if (dialog === 'sort') {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setSortMenuIdx((i) => (i + 1) % SORT_ORDER.length);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setSortMenuIdx((i) => (i - 1 + SORT_ORDER.length) % SORT_ORDER.length);
          } else if (e.key === 'Enter') {
            e.preventDefault();
            toggleSortBy(SORT_ORDER[sortMenuIdx] ?? 'cpu');
            setDialog(null);
          } else if (e.key === 'q' || e.key === 'Q') {
            e.preventDefault();
            setDialog(null);
          }
          return;
        }
        if (dialog === 'kill') {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setKillSignalIdx((i) => (i + 1) % KILL_SIGNALS.length);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setKillSignalIdx((i) => (i - 1 + KILL_SIGNALS.length) % KILL_SIGNALS.length);
          } else if (e.key === 'Enter') {
            e.preventDefault();
            confirmKill();
          } else if (e.key === 'q' || e.key === 'Q') {
            e.preventDefault();
            setDialog(null);
          }
          return;
        }
        return;
      }

      if (promptMode) return;

      if (e.key === 'q' || e.key === 'Q' || e.key === 'Escape') {
        e.preventDefault();
        onExit();
        return;
      }

      if (e.key === '/') {
        e.preventDefault();
        openPrompt('search');
        return;
      }
      if (e.key === '\\') {
        e.preventDefault();
        openPrompt('filter');
        return;
      }

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIdx((prev) => Math.min(visibleRows.length - 1, prev + 1));
        setStatusMsg(null);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIdx((prev) => Math.max(0, prev - 1));
        setStatusMsg(null);
      } else if (e.key === 'PageDown') {
        e.preventDefault();
        setSelectedIdx((prev) => Math.min(visibleRows.length - 1, prev + 10));
        setStatusMsg(null);
      } else if (e.key === 'PageUp') {
        e.preventDefault();
        setSelectedIdx((prev) => Math.max(0, prev - 10));
        setStatusMsg(null);
      } else if (e.key === 'Home') {
        e.preventDefault();
        setSelectedIdx(0);
        setStatusMsg(null);
      } else if (e.key === 'End') {
        e.preventDefault();
        setSelectedIdx(Math.max(0, visibleRows.length - 1));
        setStatusMsg(null);
      } else if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        toggleSortBy('cpu');
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        toggleSortBy('mem');
      } else if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        toggleSortBy('time');
      } else if (e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        openDialog('kill');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    dialog,
    setupTab,
    promptMode,
    sortMenuIdx,
    killSignalIdx,
    visibleRows,
    selectedProc,
    safeSelectedIdx,
    niceMap,
    effectiveUser,
    onExit,
    normalizedSearch,
    searchMatchIndices,
    searchQuery,
    sortBy,
  ]);

  const handlePromptKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, mode: PromptMode) => {
    if (e.ctrlKey && (e.key === 'u' || e.key === 'U')) {
      e.preventDefault();
      e.stopPropagation();
      if (mode === 'search') setSearchQuery('');
      else setFilterQuery('');
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setPromptMode(null);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      if (mode === 'search') {
        jumpToSearchMatch(1);
      } else {
        setPromptMode(null);
      }
      return;
    }
    if (mode === 'search' && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      e.stopPropagation();
      jumpToSearchMatch(e.key === 'ArrowDown' ? 1 : -1);
    }
  };

  const footerItems: Array<{ key: string; label: string; onClick: () => void }> = [
    { key: 'F1', label: 'Help', onClick: () => (dialog === 'help' ? setDialog(null) : openDialog('help')) },
    { key: 'F2', label: 'Setup', onClick: () => (dialog === 'setup' ? setDialog(null) : openDialog('setup')) },
    { key: 'F3', label: 'Search', onClick: () => (promptMode === 'search' ? setPromptMode(null) : openPrompt('search')) },
    { key: 'F4', label: 'Filter', onClick: () => (promptMode === 'filter' ? setPromptMode(null) : openPrompt('filter')) },
    {
      key: 'F5',
      label: 'Tree',
      onClick: () => {
        setDialog(null);
        setPromptMode(null);
        setTreeView((prev) => !prev);
        setStatusMsg(null);
      },
    },
    { key: 'F6', label: 'SortBy', onClick: () => (dialog === 'sort' ? setDialog(null) : openDialog('sort')) },
    { key: 'F7', label: 'Nice -', onClick: () => adjustNice(-1) },
    { key: 'F8', label: 'Nice +', onClick: () => adjustNice(1) },
    { key: 'F9', label: 'Kill', onClick: () => (dialog === 'kill' ? setDialog(null) : openDialog('kill')) },
    { key: 'F10', label: 'Quit', onClick: onExit },
  ];

  const searchMatchCount = searchMatchIndices.length;

  return (
    <div
      data-testid="htop-view"
      className="relative flex flex-1 flex-col overflow-hidden bg-[#06090e] font-terminal text-[12px] text-[#e2e8f0] select-none"
    >
      {/* Top meters panel */}
      {(settings.showCpuMeters || settings.showMemoryMeters || settings.showSystemSummary) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1 border-b border-[#1e293b] px-3 py-2.5 bg-[#05080c]">
          {(settings.showCpuMeters || settings.showMemoryMeters) && (
            <div className="space-y-0.5">
              {settings.showCpuMeters &&
                cpuBars.map((bar) => (
                  <CpuBar
                    key={bar.index}
                    index={bar.index}
                    userPct={bar.userPct}
                    sysPct={bar.sysPct}
                  />
                ))}
              {settings.showMemoryMeters && (
                <>
                  <ResourceBar label="M" used={liveMemUsed} total={totalMem} cache={liveCache} />
                  <ResourceBar label="S" used={liveSwapUsed} total={liveSwapTotal} />
                </>
              )}
            </div>
          )}
          {settings.showSystemSummary && (
            <div className="flex flex-col justify-center space-y-0.5 text-[12px] text-[#cbd5e1] tabular-nums">
              <div>
                <span className="text-[#38bdf8] font-bold">Tasks:</span> {liveProcs.length},{' '}
                {thrCount} thr; <span className="text-[#4ade80]">1 running</span>
              </div>
              <div>
                <span className="text-[#38bdf8] font-bold">Load average:</span>{' '}
                {load1.toFixed(2)} {load5.toFixed(2)} {load15.toFixed(2)}
              </div>
              <div>
                <span className="text-[#38bdf8] font-bold">Uptime:</span>{' '}
                {formatHtopUptime(baseUptimeSec + tick)}
              </div>
              {settings.showHostInfo && (
                <>
                  <div className="text-[11px] text-[#64748b]">
                    Host: {server.hostname} · Sort:{' '}
                    <span className="text-[#4ade80]">{SORT_LABELS[sortBy]}</span>
                    {treeView ? ' · Tree' : ''}
                  </div>
                  <div className="text-[11px] text-[#64748b]">
                    CPU: {cpuCores}C / {cpuThreads}T
                    {cpuThreads > cpuCount ? ` (showing ${cpuCount} threads)` : ''}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {(filterQuery.trim() || searchQuery.trim()) && (
        <div className="whitespace-pre border-b border-[#1e293b] bg-[#0a0f17] px-3 py-px text-[11px] text-[#64748b]">
          {filterQuery.trim() ? `Filter: ${filterQuery.trim()}` : ''}
          {filterQuery.trim() && searchQuery.trim() ? '   ' : ''}
          {searchQuery.trim()
            ? `Search: ${searchQuery.trim()} (${searchMatchCount} ${searchMatchCount === 1 ? 'match' : 'matches'})`
            : ''}
        </div>
      )}

      {/* Table Header */}
      <div className="overflow-x-auto flex-1 flex flex-col">
        <div className="min-w-[720px] flex-1 flex flex-col">
          <div className="bg-[#15803d] px-2 py-0.5 font-bold text-[#04130a] whitespace-pre">
            {`${'PID'.padStart(5)} ${'USER'.padEnd(13)} ${'PRI'.padStart(3)} ${'NI'.padStart(3)} ${'VIRT'.padStart(6)} ${'RES'.padStart(6)} ${'SHR'.padStart(6)} S ${'CPU%'.padStart(5)} ${'MEM%'.padStart(5)} ${'TIME+'.padStart(9)} Command`}
          </div>

          <div className="flex-1 overflow-y-auto px-0 py-0.5">
            {visibleRows.length === 0 && (
              <div className="px-2 py-2 text-[#94a3b8]">No matching processes.</div>
            )}
            {visibleRows.map((p, idx) => {
              const isSelected = idx === safeSelectedIdx;
              const isWatchdog = p.command.includes('watchdog-helper');
              const isSearchMatch =
                normalizedSearch !== '' && procMatchesQuery(p, normalizedSearch);
              const nice = niceMap[p.pid] ?? 0;
              return (
                <div
                  key={`${p.pid}-${p.command}`}
                  onClick={() => setSelectedIdx(idx)}
                  className={`px-2 py-px whitespace-pre cursor-pointer ${
                    isSelected
                      ? 'bg-[#0891b2] text-[#041016] font-bold'
                      : isSearchMatch
                        ? 'bg-[#3f3410] text-[#fde68a]'
                        : isWatchdog
                          ? 'text-[#fde68a]'
                          : 'text-[#e2e8f0] hover:bg-[#0f172a]'
                  }`}
                >
                  {`${String(p.pid).padStart(5)} ${p.user.padEnd(13)} ${'20'.padStart(3)} ${String(nice).padStart(3)} ${formatVirtRes(p.vsz).padStart(6)} ${formatVirtRes(p.rss).padStart(6)} ${formatVirtRes(p.shr ?? Math.round(p.rss * 0.35)).padStart(6)} ${p.isRunning ? 'R' : 'S'} ${p.liveCpu.toFixed(1).padStart(5)} ${p.mem.padStart(5)} ${p.liveTime.padStart(9)} ${p.treePrefix}${p.command}`}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {statusMsg && (
        <div className="border-t border-[#334155] bg-[#1e1b18] px-3 py-1 text-[11px] text-[#fca5a5]">
          {statusMsg}
        </div>
      )}

      {/* Classic htop F-key Footer Bar, replaced by the prompt line while searching/filtering */}
      {promptMode ? (
        <div className="flex items-center gap-2 border-t border-[#1e293b] bg-[#0a0f17] px-2 py-1 text-[12px]">
          <span className="font-bold text-[#38bdf8]">
            {promptMode === 'search' ? 'Search:' : 'Filter:'}
          </span>
          <input
            ref={promptMode === 'search' ? searchInputRef : filterInputRef}
            type="text"
            value={promptMode === 'search' ? searchQuery : filterQuery}
            onChange={(e) =>
              promptMode === 'search'
                ? setSearchQuery(e.target.value)
                : setFilterQuery(e.target.value)
            }
            onKeyDown={(e) => handlePromptKeyDown(e, promptMode)}
            aria-label={promptMode === 'search' ? 'htop search' : 'htop filter'}
            autoComplete="off"
            spellCheck={false}
            className="min-w-[100px] flex-1 border-0 bg-transparent p-0 font-terminal text-[12px] text-[#f1f5f9] outline-none"
          />
          <span className="whitespace-nowrap text-[11px] text-[#64748b]">
            {promptMode === 'search'
              ? `${searchMatchCount} matches · Enter next · Esc close · Ctrl+U clear`
              : `${filteredProcs.length} shown · Enter close · Esc close · Ctrl+U clear`}
          </span>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 border-t border-[#1e293b] bg-[#0a0f17] px-2 py-1 text-[11px]">
          {footerItems.map((item) => (
            <button
              key={item.key}
              type="button"
              data-testid={`htop-${item.key}`}
              onClick={item.onClick}
              className={`inline-flex cursor-pointer items-center hover:brightness-110 ${
                item.key === 'F6' || item.key === 'F9' ? 'ml-1.5' : ''
              }`}
            >
              <span className="text-[#e2e8f0] font-bold">{item.key}</span>
              <span className="bg-[#0891b2] px-1 text-[#041016] font-semibold">{item.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Full-screen TUI Help */}
      {dialog === 'help' && (
        <div
          role="dialog"
          aria-label="htop help"
          className="absolute inset-0 z-20 flex flex-col bg-[#06090e] text-[#e2e8f0]"
        >
          <div className="flex items-center justify-between border-b border-[#1e293b] bg-[#0a0f17] px-3 py-1">
            <span>
              <span className="font-bold text-[#38bdf8]">htop</span> help
            </span>
            <button
              type="button"
              onClick={() => setDialog(null)}
              className="cursor-pointer border border-[#334155] bg-[#111827] px-2 py-0.5 text-[11px] text-[#e2e8f0] hover:bg-[#1e293b]"
            >
              Esc Close
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-4 py-3 text-[12px] leading-[1.55]">
            <div className="mb-3 text-[#94a3b8]">
              htop — interactive process viewer. Use the function keys or the listed shortcuts.
            </div>
            <div className="grid grid-cols-1 gap-x-8 gap-y-1 sm:grid-cols-2">
              <div className="space-y-1">
                <div className="font-bold text-[#38bdf8]">Function keys</div>
                <div><span className="inline-block w-16 text-[#4ade80]">F1</span> Help</div>
                <div><span className="inline-block w-16 text-[#4ade80]">F2</span> Setup</div>
                <div><span className="inline-block w-16 text-[#4ade80]">F3</span> Search</div>
                <div><span className="inline-block w-16 text-[#4ade80]">F4</span> Filter</div>
                <div><span className="inline-block w-16 text-[#4ade80]">F5</span> Tree view</div>
                <div><span className="inline-block w-16 text-[#4ade80]">F6</span> SortBy</div>
                <div><span className="inline-block w-16 text-[#4ade80]">F7 / F8</span> Nice - / Nice +</div>
                <div><span className="inline-block w-16 text-[#4ade80]">F9 / k</span> Kill</div>
                <div><span className="inline-block w-16 text-[#4ade80]">F10 / q</span> Quit</div>
              </div>
              <div className="space-y-1">
                <div className="font-bold text-[#38bdf8]">Navigation</div>
                <div><span className="inline-block w-28 text-[#4ade80]">↑ / ↓</span> Select process</div>
                <div><span className="inline-block w-28 text-[#4ade80]">PgUp / PgDn</span> Move 10 rows</div>
                <div><span className="inline-block w-28 text-[#4ade80]">Home / End</span> First / last process</div>
                <div><span className="inline-block w-28 text-[#4ade80]">P / M / T</span> Sort by CPU / MEM / TIME</div>
                <div><span className="inline-block w-28 text-[#4ade80]">/ / \</span> Search / Filter</div>
                <div><span className="inline-block w-28 text-[#4ade80]">Ctrl+F</span> Search</div>
                <div><span className="inline-block w-28 text-[#4ade80]">Ctrl+C</span> Quit</div>
                <div><span className="inline-block w-28 text-[#4ade80]">Esc</span> Close prompt/dialog</div>
              </div>
            </div>
          </div>
          <div className="border-t border-[#1e293b] bg-[#0a0f17] px-3 py-1 text-[11px] text-[#64748b]">
            Press Esc or q to close help
          </div>
        </div>
      )}

      {/* Full-screen TUI Setup */}
      {dialog === 'setup' && (
        <div
          role="dialog"
          aria-label="htop setup"
          className="absolute inset-0 z-20 flex flex-col bg-[#06090e] text-[#e2e8f0]"
        >
          <div className="flex items-center justify-between border-b border-[#1e293b] bg-[#0a0f17] px-3 py-1">
            <span>
              <span className="font-bold text-[#38bdf8]">htop</span> Setup
            </span>
            <button
              type="button"
              onClick={() => setDialog(null)}
              className="cursor-pointer border border-[#334155] bg-[#111827] px-2 py-0.5 text-[11px] text-[#e2e8f0] hover:bg-[#1e293b]"
            >
              Esc Close
            </button>
          </div>
          <div className="flex min-h-0 flex-1">
            <div className="w-44 shrink-0 border-r border-[#1e293b] bg-[#080d14] py-2">
              <div className="px-3 pb-1 text-[10.5px] uppercase tracking-wider text-[#64748b]">
                Categories
              </div>
              {SETUP_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSetupTab(tab.id)}
                  className={`block w-full cursor-pointer px-3 py-1 text-left text-[12px] ${
                    setupTab === tab.id
                      ? 'bg-[#0891b2] font-bold text-[#041016]'
                      : 'text-[#cbd5e1] hover:bg-[#0f172a]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-3 text-[12px]">
              {setupTab === 'meters' && (
                <div className="space-y-2">
                  <div className="mb-2 font-bold text-[#38bdf8]">Meters</div>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={settings.showCpuMeters}
                      onChange={(e) =>
                        setSettings((prev) => ({ ...prev, showCpuMeters: e.target.checked }))
                      }
                      className="accent-[#0891b2]"
                    />
                    CPU meters
                  </label>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={settings.showMemoryMeters}
                      onChange={(e) =>
                        setSettings((prev) => ({ ...prev, showMemoryMeters: e.target.checked }))
                      }
                      className="accent-[#0891b2]"
                    />
                    Memory / Swap meters
                  </label>
                </div>
              )}
              {setupTab === 'header' && (
                <div className="space-y-2">
                  <div className="mb-2 font-bold text-[#38bdf8]">Header layout</div>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={settings.showSystemSummary}
                      onChange={(e) =>
                        setSettings((prev) => ({ ...prev, showSystemSummary: e.target.checked }))
                      }
                      className="accent-[#0891b2]"
                    />
                    Tasks / Load average / Uptime summary
                  </label>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={settings.showHostInfo}
                      onChange={(e) =>
                        setSettings((prev) => ({ ...prev, showHostInfo: e.target.checked }))
                      }
                      className="accent-[#0891b2]"
                    />
                    Host / CPU / Sort summary
                  </label>
                </div>
              )}
              {setupTab === 'display' && (
                <div className="space-y-2">
                  <div className="mb-2 font-bold text-[#38bdf8]">Display options</div>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={settings.showKernelThreads}
                      onChange={(e) =>
                        setSettings((prev) => ({ ...prev, showKernelThreads: e.target.checked }))
                      }
                      className="accent-[#0891b2]"
                    />
                    Show kernel threads
                  </label>
                  <label className="flex items-center gap-2 pt-1">
                    <span>Update interval:</span>
                    <select
                      value={settings.updateIntervalSec}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          updateIntervalSec: Number(e.target.value),
                        }))
                      }
                      className="border border-[#334155] bg-[#05080c] px-1.5 py-0.5 text-[#e2e8f0]"
                    >
                      <option value={1}>1 second</option>
                      <option value={2}>2 seconds</option>
                      <option value={5}>5 seconds</option>
                    </select>
                  </label>
                  <div className="pt-3">
                    <button
                      type="button"
                      onClick={() => setSettings(DEFAULT_SETTINGS)}
                      className="cursor-pointer border border-[#334155] bg-[#111827] px-2 py-1 text-[11px] text-[#e2e8f0] hover:bg-[#1e293b]"
                    >
                      Reset defaults
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center justify-between border-t border-[#1e293b] bg-[#0a0f17] px-3 py-1 text-[11px] text-[#64748b]">
            <span>↑/↓ switch section · Space toggle · Esc/F2 close</span>
            <button
              type="button"
              onClick={() => setDialog(null)}
              className="cursor-pointer border border-[#0891b2] bg-[#0e7490] px-3 py-0.5 text-[11px] font-bold text-[#041016] hover:brightness-110"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* TUI SortBy menu */}
      {dialog === 'sort' && (
        <div className="absolute inset-0 z-20 flex items-start justify-center bg-black/35 pt-16">
          <div
            role="dialog"
            aria-label="htop sort by"
            className="w-[280px] border border-[#94a3b8] bg-[#05080c] font-terminal text-[12px] shadow-[0_8px_24px_rgba(0,0,0,0.55)]"
          >
            <div className="border-b border-[#334155] bg-[#111827] px-2 py-0.5 font-bold text-[#38bdf8]">
              SortBy
            </div>
            <div className="py-1">
              {SORT_ORDER.map((key, idx) => (
                <button
                  key={key}
                  type="button"
                  onMouseEnter={() => setSortMenuIdx(idx)}
                  onClick={() => {
                    toggleSortBy(key);
                    setDialog(null);
                  }}
                  className={`block w-full cursor-pointer px-3 py-0.5 text-left text-[12px] ${
                    idx === sortMenuIdx
                      ? 'bg-[#0891b2] font-bold text-[#041016]'
                      : 'text-[#cbd5e1] hover:bg-[#0f172a]'
                  }`}
                >
                  {SORT_LABELS[key]}
                </button>
              ))}
            </div>
            <div className="border-t border-[#334155] px-2 py-0.5 text-[10.5px] text-[#64748b]">
              ↑/↓ select · Enter apply · Esc cancel
            </div>
          </div>
        </div>
      )}

      {/* TUI Kill signal menu */}
      {dialog === 'kill' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/35">
          <div
            role="dialog"
            aria-label="htop send signal"
            className="w-[440px] max-w-[92%] border border-[#94a3b8] bg-[#05080c] font-terminal text-[12px] shadow-[0_8px_24px_rgba(0,0,0,0.55)]"
          >
            <div className="border-b border-[#334155] bg-[#111827] px-2 py-0.5 font-bold text-[#f87171]">
              Send Signal
            </div>
            <div className="border-b border-[#1e293b] px-2 py-1 text-[11px] text-[#94a3b8]">
              {selectedProc
                ? `PID ${selectedProc.pid} (${selectedProc.user}) — ${selectedProc.command}`
                : 'No process selected'}
            </div>
            <div className="py-1">
              {KILL_SIGNALS.map((signal, idx) => (
                <button
                  key={signal}
                  type="button"
                  onMouseEnter={() => setKillSignalIdx(idx)}
                  onClick={() => setKillSignalIdx(idx)}
                  className={`block w-full cursor-pointer px-3 py-0.5 text-left text-[12px] ${
                    idx === killSignalIdx
                      ? 'bg-[#0891b2] font-bold text-[#041016]'
                      : 'text-[#cbd5e1] hover:bg-[#0f172a]'
                  }`}
                >
                  {signal}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between border-t border-[#334155] px-2 py-1">
              <span className="text-[10.5px] text-[#64748b]">↑/↓ Enter send · Esc cancel</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setDialog(null)}
                  className="cursor-pointer border border-[#334155] bg-[#111827] px-2 py-0.5 text-[11px] text-[#e2e8f0] hover:bg-[#1e293b]"
                >
                  Cancel (Esc)
                </button>
                <button
                  type="button"
                  onClick={confirmKill}
                  className="cursor-pointer border border-[#f87171] bg-[#7f1d1d] px-2 py-0.5 text-[11px] font-bold text-white hover:brightness-110"
                >
                  Send ({KILL_SIGNALS[killSignalIdx]})
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
