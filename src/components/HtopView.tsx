import { useEffect, useMemo, useState } from 'react';
import { getServerConfig } from '../engine/network';
import { buildProcessList, ProcEntry } from '../engine/systemCommands';
import { GameState } from '../engine/types';

export type HtopSortKey = 'cpu' | 'mem' | 'time' | 'pid';

interface HtopViewProps {
  state: GameState;
  effectiveUser: string;
  onExit: () => void;
}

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

const SORT_ORDER: HtopSortKey[] = ['cpu', 'mem', 'time', 'pid'];
const SORT_LABELS: Record<HtopSortKey, string> = {
  cpu: 'CPU%',
  mem: 'MEM%',
  time: 'TIME+',
  pid: 'PID',
};

export function HtopView({ state, effectiveUser, onExit }: HtopViewProps) {
  const [tick, setTick] = useState(0);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [sortBy, setSortBy] = useState<HtopSortKey>('cpu');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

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

  // Live 1-second refresh matching real htop cadence
  useEffect(() => {
    const id = window.setInterval(() => {
      setTick((t) => t + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Derived fluctuating metrics per tick
  const liveProcs = useMemo(() => {
    const rows: Array<ProcEntry & { liveCpu: number; liveTime: string; isRunning: boolean }> =
      baseProcs.map((p, i) => {
        const baseCpu = parseFloat(p.cpu) || 0;
        const jitter =
          p.command.includes('watchdog') || p.command.includes('postgres') || p.command.includes('nginx')
            ? ((Math.sin(tick * 1.1 + i * 2.3) + 1) * 0.45)
            : p.command.includes('bash')
              ? ((tick + i) % 3 === 0 ? 0.3 : 0.0)
              : 0;
        const liveCpu = Math.round((baseCpu + jitter) * 10) / 10;
        const isRunning = p.command.includes('htop') || (i === baseProcs.length - 1 && tick % 2 === 0);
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
      cpu: '0.7',
      mem: '0.4',
      vsz: 16480,
      rss: 4120,
      tty: 'pts/0',
      stat: 'R+',
      start: 'now',
      time: '0:01',
      command: 'htop',
      liveCpu: Math.round((0.6 + ((Math.sin(tick * 0.8) + 1) * 0.35)) * 10) / 10,
      liveTime: formatHtopTime(1, tick, true),
      isRunning: true,
    });

    rows.sort((a, b) => {
      if (sortBy === 'cpu') return b.liveCpu - a.liveCpu || a.pid - b.pid;
      if (sortBy === 'mem') return parseFloat(b.mem) - parseFloat(a.mem) || a.pid - b.pid;
      if (sortBy === 'time') return parseTimeToSeconds(b.time) - parseTimeToSeconds(a.time) || a.pid - b.pid;
      return a.pid - b.pid;
    });
    return rows;
  }, [baseProcs, effectiveUser, sortBy, tick]);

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
  const thrCount = liveProcs.length + Math.max(isEcorp ? 64 : 9, cpuThreads - liveProcs.length);

  // Clamp selection if services stopped/changed
  const safeSelectedIdx = Math.min(selectedIdx, Math.max(0, liveProcs.length - 1));

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && (e.key === 'c' || e.key === 'C')) {
        e.preventDefault();
        onExit();
        return;
      }
      if (e.key === 'q' || e.key === 'Q' || e.key === 'Escape' || e.key === 'F10') {
        e.preventDefault();
        onExit();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIdx((prev) => Math.min(liveProcs.length - 1, prev + 1));
        setStatusMsg(null);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIdx((prev) => Math.max(0, prev - 1));
        setStatusMsg(null);
      } else if (e.key === 'F6') {
        e.preventDefault();
        setSortBy((prev) => SORT_ORDER[(SORT_ORDER.indexOf(prev) + 1) % SORT_ORDER.length]);
        setStatusMsg(null);
      } else if (e.key === 'P' || e.key === 'p') {
        e.preventDefault();
        setSortBy('cpu');
      } else if (e.key === 'M' || e.key === 'm') {
        e.preventDefault();
        setSortBy('mem');
      } else if (e.key === 'T' || e.key === 't') {
        e.preventDefault();
        setSortBy('time');
      } else if (e.key === 'F9' || e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        const target = liveProcs[safeSelectedIdx];
        if (!target) return;
        setStatusMsg(
          effectiveUser === 'root'
            ? `Cannot send signal to PID ${target.pid} from monitor — use 'systemctl stop <unit>'`
            : `Cannot kill PID ${target.pid}: Operation not permitted (try 'sudo systemctl stop <unit>')`
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [effectiveUser, liveProcs, onExit, safeSelectedIdx]);

  const cycleSort = () => {
    setSortBy((prev) => SORT_ORDER[(SORT_ORDER.indexOf(prev) + 1) % SORT_ORDER.length]);
  };

  return (
    <div
      data-testid="htop-view"
      className="flex flex-1 flex-col overflow-hidden bg-[#06090e] font-terminal text-[12px] text-[#e2e8f0] select-none"
    >
      {/* Top meters panel */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1 border-b border-[#1e293b] px-3 py-2.5 bg-[#05080c]">
        <div className="space-y-0.5">
          {cpuBars.map((bar) => (
            <CpuBar
              key={bar.index}
              index={bar.index}
              userPct={bar.userPct}
              sysPct={bar.sysPct}
            />
          ))}
          <ResourceBar label="M" used={liveMemUsed} total={totalMem} cache={liveCache} />
          <ResourceBar label="S" used={liveSwapUsed} total={liveSwapTotal} />
        </div>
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
          <div className="text-[11px] text-[#64748b]">
            Host: {server.hostname} · Sort: <span className="text-[#4ade80]">{SORT_LABELS[sortBy]}</span>
          </div>
          <div className="text-[11px] text-[#64748b]">
            CPU: {cpuCores}C / {cpuThreads}T
            {cpuThreads > cpuCount ? ` (showing ${cpuCount} threads)` : ''}
          </div>
        </div>
      </div>

      {/* Table Header */}
      <div className="overflow-x-auto flex-1 flex flex-col">
        <div className="min-w-[660px] flex-1 flex flex-col">
          <div className="bg-[#15803d] px-2 py-0.5 font-bold text-[#04130a] whitespace-pre">
            {`${'PID'.padStart(5)} ${'USER'.padEnd(13)} ${'PRI'.padStart(3)} ${'NI'.padStart(3)} ${'VIRT'.padStart(6)} ${'RES'.padStart(6)} S ${'CPU%'.padStart(5)} ${'MEM%'.padStart(5)} ${'TIME+'.padStart(9)} Command`}
          </div>

          <div className="flex-1 overflow-y-auto px-0 py-0.5">
            {liveProcs.map((p, idx) => {
              const isSelected = idx === safeSelectedIdx;
              const isWatchdog = p.command.includes('watchdog-helper');
              return (
                <div
                  key={`${p.pid}-${p.command}`}
                  onClick={() => setSelectedIdx(idx)}
                  className={`px-2 py-[1px] whitespace-pre cursor-pointer ${
                    isSelected
                      ? 'bg-[#0891b2] text-[#041016] font-bold'
                      : isWatchdog
                        ? 'text-[#fde68a]'
                        : 'text-[#e2e8f0] hover:bg-[#0f172a]'
                  }`}
                >
                  {`${String(p.pid).padStart(5)} ${p.user.padEnd(13)} ${'20'.padStart(3)} ${'0'.padStart(3)} ${formatVirtRes(p.vsz).padStart(6)} ${formatVirtRes(p.rss).padStart(6)} ${p.isRunning ? 'R' : 'S'} ${p.liveCpu.toFixed(1).padStart(5)} ${p.mem.padStart(5)} ${p.liveTime.padStart(9)} ${p.command}`}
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

      {/* Classic htop F-key Footer Bar */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 border-t border-[#1e293b] bg-[#0a0f17] px-2 py-1 text-[11px]">
        {[
          { key: 'F1', label: 'Help', onClick: () => setStatusMsg('Keys: ↑/↓ select · F6/P/M/T sort · F9/k signal · q/F10/Ctrl+C quit') },
          { key: 'F2', label: 'Setup', onClick: undefined },
          { key: 'F3', label: 'Search', onClick: undefined },
          { key: 'F4', label: 'Filter', onClick: undefined },
          { key: 'F5', label: 'Tree', onClick: undefined },
          { key: 'F6', label: 'SortBy', onClick: cycleSort },
          { key: 'F9', label: 'Kill', onClick: () => setStatusMsg("Use 'sudo systemctl stop <unit>' to stop system daemons.") },
          { key: 'F10', label: 'Quit', onClick: onExit },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={item.onClick}
            className={`inline-flex items-center ${item.onClick ? 'cursor-pointer hover:brightness-110' : 'cursor-default opacity-80'}`}
          >
            <span className="text-[#e2e8f0] font-bold">{item.key}</span>
            <span className="bg-[#0891b2] px-1 text-[#041016] font-semibold">{item.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
