import { useEffect, useMemo, useState } from 'react';
import { getServerConfig } from '../engine/network';
import { buildProcessList, ProcEntry } from '../engine/systemCommands';
import { GameState, LiveMonitorSpec } from '../engine/types';

export type { LiveMonitorSpec };

interface LiveMonitorViewProps {
  spec: LiveMonitorSpec;
  state: GameState;
  effectiveUser: string;
  onRunWatchCommand: (cmd: string) => string[];
  onExit: () => void;
}

function makeBar(pct: number, width: number, fillChar = '#'): string {
  const filled = Math.min(width, Math.max(0, Math.round((pct / 100) * width)));
  return fillChar.repeat(filled) + ' '.repeat(width - filled);
}

export function LiveMonitorView({
  spec,
  state,
  effectiveUser,
  onRunWatchCommand,
  onExit,
}: LiveMonitorViewProps) {
  const [tick, setTick] = useState(0);
  const [topSort, setTopSort] = useState<'cpu' | 'mem' | 'time'>('mem');
  const [ifaceIdx, setIfaceIdx] = useState(0);

  const server = getServerConfig(state.activeServer);
  const hw = server.hardware;
  const isCs30 = state.activeServer === 'BKUW300PS345672';

  const intervalMs = spec.mode === 'watch' ? Math.max(1000, spec.intervalSec * 1000) : 1000;

  useEffect(() => {
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setTick((t) => t + 1);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey && (e.key === 'c' || e.key === 'C')) || e.key === 'q' || e.key === 'Q' || e.key === 'Escape') {
        e.preventDefault();
        onExit();
        return;
      }
      if (spec.mode === 'top') {
        if (e.key === 'p' || e.key === 'P') setTopSort('cpu');
        else if (e.key === 'm' || e.key === 'M') setTopSort('mem');
        else if (e.key === 't' || e.key === 'T') setTopSort('time');
      } else if (spec.mode === 'nload' || spec.mode === 'iftop') {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Tab') {
          e.preventDefault();
          setIfaceIdx((i) => (i + 1) % Math.max(1, server.interfaces.length));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onExit, server.interfaces.length, spec.mode]);

  const watchLines = useMemo(() => {
    if (spec.mode !== 'watch') return [];
    return onRunWatchCommand(spec.command);
    // Re-evaluate every tick so watch displays live clock/changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spec, tick, state]);

  if (spec.mode === 'watch') {
    const nowStr = new Date().toString().slice(0, 24);
    return (
      <div
        data-testid="live-monitor-view"
        data-mode="watch"
        className="flex flex-1 flex-col overflow-hidden bg-[#06090e] p-3 font-terminal text-[12.5px] leading-[1.4] text-[#d9e2ec]"
      >
        <div className="mb-2 flex items-center justify-between border-b border-[#1e293b] pb-1 text-[11.5px] text-[#93c5fd]">
          <span>Every {spec.intervalSec.toFixed(1)}s: {spec.command}</span>
          <span className="tabular-nums">{server.hostname}: {nowStr}</span>
        </div>
        <div className="flex-1 overflow-y-auto whitespace-pre-wrap break-words">
          {watchLines.map((line, i) => (
            <div key={i}>{line || '\u00A0'}</div>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-[#1e293b] pt-1.5 text-[11px] text-[#64748b]">
          <button
            type="button"
            data-testid="live-monitor-quit"
            onClick={onExit}
            className="cursor-pointer border border-[#334155] bg-[#111827] px-2 py-0.5 font-semibold text-[#e2e8f0] hover:bg-[#1e293b]"
          >
            q Quit
          </button>
          <span>
            Press <code className="text-[#e2e8f0]">Ctrl+C</code> or <code className="text-[#e2e8f0]">q</code> to exit watch
          </span>
        </div>
      </div>
    );
  }

  if (spec.mode === 'iftop') {
    const iface = server.interfaces[ifaceIdx % server.interfaces.length]?.name ?? 'eth0';
    const services = state.services[state.activeServer] ?? {};
    const flows = isCs30
      ? [
          { local: '10.30.14.30:22', remote: '10.30.0.18:51842', txBase: 14.2, rxBase: 8.4 },
          { local: '10.30.14.30:443', remote: '10.30.0.1:49811', txBase: 4.8, rxBase: 2.1 },
          ...(services['fsociety-monitor.service']?.activeState === 'active'
            ? [{ local: '127.0.0.1:31337', remote: '127.0.0.1:44102', txBase: 0.9, rxBase: 0.9 }]
            : []),
        ]
      : [
          { local: '10.30.0.18:49210', remote: '10.30.14.30:22', txBase: 9.6, rxBase: 16.4 },
          ...(services['nginx.service']?.activeState === 'active'
            ? [{ local: '10.12.4.18:80', remote: '10.12.4.92:50144', txBase: 28.4, rxBase: 3.2 }]
            : []),
          ...(services['postgresql.service']?.activeState === 'active'
            ? [{ local: '127.0.0.1:5432', remote: '127.0.0.1:48210', txBase: 2.2, rxBase: 1.8 }]
            : []),
        ];

    const liveFlows = flows.map((f, i) => {
      const tx = Math.max(0.2, f.txBase + Math.sin(tick * 1.1 + i * 1.9) * (f.txBase * 0.35));
      const rx = Math.max(0.2, f.rxBase + Math.cos(tick * 0.9 + i * 1.3) * (f.rxBase * 0.35));
      return { ...f, tx, rx };
    });
    const totalTx = liveFlows.reduce((a, f) => a + f.tx, 0);
    const totalRx = liveFlows.reduce((a, f) => a + f.rx, 0);

    return (
      <div
        data-testid="live-monitor-view"
        data-mode="iftop"
        className="flex flex-1 flex-col overflow-hidden bg-[#05080c] p-3 font-terminal text-[12px] text-[#e2e8f0]"
      >
        <div className="mb-1 flex items-center justify-between text-[#38bdf8] border-b border-[#1e293b] pb-1">
          <span>iftop — interface: {iface} ({server.hostname})</span>
          <span className="tabular-nums text-[#94a3b8]">12.5Kb     25.0Kb     50.0Kb     100Kb</span>
        </div>
        <div className="flex-1 space-y-2 py-2 overflow-y-auto tabular-nums">
          {liveFlows.map((f, i) => (
            <div key={i} className="space-y-0.5">
              <div className="flex justify-between gap-4">
                <span className="truncate">{f.local.padEnd(22)} =&gt; {f.remote}</span>
                <span className="text-[#4ade80] shrink-0">{f.tx.toFixed(1)}Kb</span>
              </div>
              <div className="bg-[#0f172a] h-2 w-full">
                <div
                  className="h-2 bg-[#4ade80] transition-[width] duration-300"
                  style={{ width: `${Math.min(100, (f.tx / 60) * 100)}%` }}
                />
              </div>
              <div className="flex justify-between gap-4 text-[#93c5fd]">
                <span className="truncate">{' '.repeat(22)} &lt;=</span>
                <span className="shrink-0">{f.rx.toFixed(1)}Kb</span>
              </div>
            </div>
          ))}
        </div>
        <div className="border-t border-[#1e293b] pt-2 text-[11.5px] space-y-1 tabular-nums text-[#cbd5e1]">
          <div>TX: cum: {((totalTx * (tick + 1)) / 8).toFixed(1)}KB   rate: <span className="text-[#4ade80]">{totalTx.toFixed(1)}Kb/s</span></div>
          <div>RX: cum: {((totalRx * (tick + 1)) / 8).toFixed(1)}KB   rate: <span className="text-[#93c5fd]">{totalRx.toFixed(1)}Kb/s</span></div>
          <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-[#64748b]">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="live-monitor-quit"
                onClick={onExit}
                className="cursor-pointer border border-[#334155] bg-[#111827] px-2 py-0.5 font-semibold text-[#e2e8f0] hover:bg-[#1e293b]"
              >
                q Quit
              </button>
              {server.interfaces.length > 1 && (
                <button
                  type="button"
                  onClick={() => setIfaceIdx((i) => (i + 1) % Math.max(1, server.interfaces.length))}
                  className="cursor-pointer border border-[#334155] bg-[#111827] px-2 py-0.5 font-semibold text-[#e2e8f0] hover:bg-[#1e293b]"
                >
                  Tab Next iface
                </button>
              )}
            </div>
            <span>Tab: switch iface · q / Ctrl+C: quit</span>
          </div>
        </div>
      </div>
    );
  }

  if (spec.mode === 'nload') {
    const ifaceObj = server.interfaces[ifaceIdx % server.interfaces.length] ?? server.interfaces[0];
    const inRate = Math.max(2.1, (isCs30 ? 48.2 : 31.4) + Math.sin(tick * 0.95) * 19.6);
    const outRate = Math.max(1.4, (isCs30 ? 22.8 : 64.1) + Math.cos(tick * 0.8) * 24.3);
    const inBars = Array.from({ length: 42 }, (_, i) =>
      Math.max(1, Math.min(8, Math.round(3 + Math.sin((tick + i) * 0.45) * 2.5 + Math.cos((tick + i) * 0.2) * 1.5)))
    );
    const outBars = Array.from({ length: 42 }, (_, i) =>
      Math.max(1, Math.min(8, Math.round(2.5 + Math.cos((tick + i) * 0.5) * 2.5)))
    );
    const rows = [8, 7, 6, 5, 4, 3, 2, 1];

    return (
      <div
        data-testid="live-monitor-view"
        data-mode="nload"
        className="flex flex-1 flex-col overflow-hidden bg-[#05080c] p-3 font-terminal text-[12px] text-[#e2e8f0] tabular-nums"
      >
        <div className="border-b border-[#1e293b] pb-1 text-[#4ade80] font-bold">
          Device {ifaceObj?.name ?? 'eth0'} [{ifaceObj?.ip ?? '10.12.4.18'}] ({ifaceIdx + 1}/{server.interfaces.length}):
        </div>
        <div className="flex-1 overflow-y-auto space-y-4 py-2">
          <div>
            <div className="text-[#93c5fd] mb-1">Incoming:</div>
            <div className="leading-[1.05] text-[#4ade80] whitespace-pre">
              {rows.map((r) => (
                <div key={r}>{inBars.map((b) => (b >= r ? '#' : ' ')).join('')}</div>
              ))}
            </div>
            <div className="mt-1 text-[#cbd5e1]">
              Curr: {inRate.toFixed(2)} kBit/s · Avg: {(inRate * 0.92).toFixed(2)} kBit/s · Ttl: {(14.2 + tick * 0.08).toFixed(2)} MByte
            </div>
          </div>
          <div>
            <div className="text-[#93c5fd] mb-1">Outgoing:</div>
            <div className="leading-[1.05] text-[#facc15] whitespace-pre">
              {rows.map((r) => (
                <div key={r}>{outBars.map((b) => (b >= r ? '#' : ' ')).join('')}</div>
              ))}
            </div>
            <div className="mt-1 text-[#cbd5e1]">
              Curr: {outRate.toFixed(2)} kBit/s · Avg: {(outRate * 0.89).toFixed(2)} kBit/s · Ttl: {(22.8 + tick * 0.12).toFixed(2)} MByte
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-[#1e293b] pt-1.5 text-[11px] text-[#64748b]">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="live-monitor-quit"
              onClick={onExit}
              className="cursor-pointer border border-[#334155] bg-[#111827] px-2 py-0.5 font-semibold text-[#e2e8f0] hover:bg-[#1e293b]"
            >
              q Quit
            </button>
            {server.interfaces.length > 1 && (
              <button
                type="button"
                onClick={() => setIfaceIdx((i) => (i + 1) % Math.max(1, server.interfaces.length))}
                className="cursor-pointer border border-[#334155] bg-[#111827] px-2 py-0.5 font-semibold text-[#e2e8f0] hover:bg-[#1e293b]"
              >
                Tab Next device
              </button>
            )}
          </div>
          <span>
            Arrow Left/Right or Tab: switch device · q / Ctrl+C: quit · [{makeBar(Math.min(100, inRate), 10, '=')}]
          </span>
        </div>
      </div>
    );
  }

  // Live interactive `top`
  const procs = buildProcessList(state, effectiveUser);
  const nowTime = new Date().toTimeString().slice(0, 8);
  const totalMem = hw?.memoryTotalMiB ?? 1024;
  const usedMem = Math.min(totalMem - 24, Math.round((hw?.memoryUsedMiB ?? 418) + Math.sin(tick * 0.5) * 6));
  const freeMem = totalMem - usedMem;
  const baseLoad = hw?.loadAverage.map(Number) ?? [0.04, 0.08, 0.05];
  const load1 = Math.max(0.01, baseLoad[0] + Math.sin(tick * 0.6) * 0.03);
  const load5 = Math.max(0.01, baseLoad[1] + Math.cos(tick * 0.3) * 0.02);
  const cpuUs = (isCs30 ? 2.8 : 1.2) + Math.abs(Math.sin(tick * 0.9)) * 1.9;
  const cpuSy = 0.4 + Math.abs(Math.cos(tick * 1.1)) * 0.5;
  const cpuId = Math.max(0, 100 - cpuUs - cpuSy);

  const enriched: Array<ProcEntry & { liveCpu: number }> = procs.map((p, i) => ({
    ...p,
    liveCpu: Math.round(((parseFloat(p.cpu) || 0) + (i % 2 === 0 ? Math.abs(Math.sin(tick + i)) * 0.4 : 0)) * 10) / 10,
  }));
  enriched.sort((a, b) => {
    if (topSort === 'cpu') return b.liveCpu - a.liveCpu || a.pid - b.pid;
    if (topSort === 'time') return b.time.localeCompare(a.time);
    return b.rss - a.rss;
  });

  return (
    <div
      data-testid="live-monitor-view"
      data-mode="top"
      className="flex flex-1 flex-col overflow-hidden bg-[#06090e] p-3 font-terminal text-[12px] leading-[1.4] text-[#d9e2ec] tabular-nums"
    >
      <div className="space-y-0.5 mb-2">
        <div>top - {nowTime} up {hw?.uptimeText ?? '14 days'},  1 user,  load average: {load1.toFixed(2)}, {load5.toFixed(2)}, {baseLoad[2].toFixed(2)}</div>
        <div>Tasks: {String(enriched.length).padStart(3)} total,   1 running, {String(enriched.length - 1).padStart(3)} sleeping,   0 stopped,   0 zombie</div>
        <div>%Cpu(s):  {cpuUs.toFixed(1)} us,  {cpuSy.toFixed(1)} sy,  0.0 ni, {cpuId.toFixed(1)} id,  0.0 wa,  0.0 hi,  0.0 si</div>
        <div>MiB Mem : {String(totalMem).padStart(7)}.0 total, {String(freeMem).padStart(7)}.0 free, {String(usedMem).padStart(7)}.0 used,    128.0 buff/cache</div>
      </div>
      <div className="bg-[#e2e8f0] text-[#05080c] font-bold px-1 whitespace-pre">
        {'  PID USER      PR  NI    VIRT    RES  S  %CPU  %MEM     TIME+ COMMAND'}
      </div>
      <div className="flex-1 overflow-y-auto whitespace-pre px-1 py-0.5">
        {enriched.map((p) => (
          <div key={`${p.pid}-${p.command}`}>
            {`${String(p.pid).padStart(5)} ${p.user.padEnd(9)} 20   0 ${String(p.vsz).padStart(7)} ${String(p.rss).padStart(6)}  ${p.stat[0]}  ${p.liveCpu.toFixed(1).padStart(4)}  ${p.mem.padStart(4)}   ${p.time.padStart(6)} ${p.command}`}
          </div>
        ))}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-2 border-t border-[#1e293b] pt-1.5 text-[11px] text-[#64748b]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="live-monitor-quit"
            onClick={onExit}
            className="cursor-pointer border border-[#334155] bg-[#111827] px-2 py-0.5 font-semibold text-[#e2e8f0] hover:bg-[#1e293b]"
          >
            q Quit
          </button>
          <button
            type="button"
            onClick={() => setTopSort('cpu')}
            className={`cursor-pointer border px-1.5 py-0.5 font-semibold ${
              topSort === 'cpu'
                ? 'border-[#38bdf8] bg-[#0f172a] text-[#38bdf8]'
                : 'border-[#334155] bg-[#111827] text-[#cbd5e1] hover:bg-[#1e293b]'
            }`}
          >
            P CPU
          </button>
          <button
            type="button"
            onClick={() => setTopSort('mem')}
            className={`cursor-pointer border px-1.5 py-0.5 font-semibold ${
              topSort === 'mem'
                ? 'border-[#38bdf8] bg-[#0f172a] text-[#38bdf8]'
                : 'border-[#334155] bg-[#111827] text-[#cbd5e1] hover:bg-[#1e293b]'
            }`}
          >
            M MEM
          </button>
          <button
            type="button"
            onClick={() => setTopSort('time')}
            className={`cursor-pointer border px-1.5 py-0.5 font-semibold ${
              topSort === 'time'
                ? 'border-[#38bdf8] bg-[#0f172a] text-[#38bdf8]'
                : 'border-[#334155] bg-[#111827] text-[#cbd5e1] hover:bg-[#1e293b]'
            }`}
          >
            T TIME
          </button>
        </div>
        <span>Sort: {topSort.toUpperCase()} (P: CPU · M: MEM · T: TIME) · q / Ctrl+C: quit</span>
      </div>
    </div>
  );
}
