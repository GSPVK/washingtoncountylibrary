import React, { useEffect, useRef, useState } from 'react';
import { Award, RotateCcw, X } from 'lucide-react';
import { parseAnsiSegments } from '../engine/ansi';
import { ElliotThought } from '../engine/elliotThoughts';
import { resolveTabCompletion } from '../engine/tabComplete';
import { getPromptParts, NanoLaunchSpec } from '../engine/terminalEngine';
import { GameState, LiveMonitorSpec, PromptParts, ServerId, TerminalLine } from '../engine/types';
import { ChristmasArt } from './ChristmasArt';
import { NewYearArt } from './NewYearArt';
import { SixSevenArt } from './SixSevenArt';
import { DosThoughtModal } from './DosThoughtModal';
import { HolidayGarland } from './HolidayGarland';
import { HtopView } from './HtopView';
import { LiveMonitorView } from './LiveMonitorView';
import { NanoEditor } from './NanoEditor';
import { TerminalTinsel } from './TerminalTinsel';
import { XmmsPlayer, XmmsPlayerProps } from './XmmsPlayer';

interface TerminalWindowProps {
  state: GameState;
  activeNano: NanoLaunchSpec | null;
  activeThought: ElliotThought | null;
  activeHtop?: boolean;
  activeMonitor?: LiveMonitorSpec | null;
  isPinging?: boolean;
  isStreaming?: boolean;
  isInstalling?: boolean;
  streamLabel?: string | null;
  musicPlayer?: XmmsPlayerProps | null;
  onStopPing?: () => void;
  onExitHtop?: () => void;
  onExitMonitor?: () => void;
  onRunWatchCommand?: (cmd: string) => string[];
  onExecuteInput: (input: string) => void;
  onCancelInput?: (currentInput: string) => void;
  onSaveNano: (
    targetPath: string,
    content: string,
    effectiveUser: string
  ) => { ok: true; savedPath: string; linesWritten: number } | { ok: false; error: string };
  onExitNano: () => void;
  onCloseThought: () => void;
  onCloseConsole: () => void;
  onShowEnding: () => void;
  onResetGame: () => void;
}

function PromptSpan({ parts }: { parts: PromptParts }) {
  if (parts.kind === 'password') {
    return (
      <span data-testid="terminal-prompt" className="font-bold text-[#fbbf24]">
        {parts.label}
      </span>
    );
  }

  const isRoot = parts.user === 'root';
  const isEcorp = parts.serverId === 'BKUW300PS345672';

  const userClass = isRoot
    ? 'font-bold text-[#f87171]'
    : isEcorp
      ? 'font-bold text-[#38bdf8]'
      : 'font-bold text-[#4ade80]';

  const hostClass = isRoot
    ? 'font-bold text-[#fca5a5]'
    : isEcorp
      ? 'font-bold text-[#93c5fd]'
      : 'font-bold text-[#86efac]';

  const sepClass = isEcorp ? 'text-[#64748b]' : 'text-[#94a3b8]';
  const cwdClass = isEcorp ? 'font-bold text-[#fbbf24]' : 'font-bold text-[#60a5fa]';
  const symClass = isRoot ? 'font-bold text-[#f87171]' : 'text-[#cbd5e1]';

  return (
    <span data-testid="terminal-prompt" className="select-text">
      <span data-testid="prompt-user" className={userClass}>
        {parts.user}
      </span>
      <span className={sepClass}>@</span>
      <span data-testid="prompt-host" className={hostClass}>
        {parts.host}
      </span>
      <span className={sepClass}>:</span>
      <span data-testid="prompt-cwd" className={cwdClass}>
        {parts.cwd}
      </span>
      <span data-testid="prompt-symbol" className={symClass}>
        {parts.symbol}
      </span>
    </span>
  );
}

function inferLegacyPrompt(
  line: TerminalLine,
  fallbackServerId: ServerId
): { prompt: PromptParts; commandText: string } | null {
  if (line.prompt) {
    return { prompt: line.prompt, commandText: line.commandText ?? '' };
  }
  const match = line.text.match(
    /^([a-zA-Z0-9_-]+)@([A-Za-z0-9_-]+):([^\s]+)([#$])(?:\s([\s\S]*))?$/
  );
  if (!match) return null;
  const [, user, host, cwd, symbol, rest = ''] = match;
  const serverId: ServerId = host === 'BKUW300PS345672' ? 'BKUW300PS345672' : fallbackServerId;
  return {
    prompt: {
      kind: 'shell',
      user,
      host,
      cwd,
      symbol: symbol as '#' | '$',
      label: `${user}@${host}:${cwd}${symbol}`,
      serverId,
    },
    commandText: rest,
  };
}

function renderTextWithLinks(text: string): React.ReactNode {
  if (!text || !/https?:\/\//.test(text)) return text;
  const nodes: React.ReactNode[] = [];
  const urlPattern = /https?:\/\/[^\s]+/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let linkIndex = 0;
  while ((match = urlPattern.exec(text)) !== null) {
    let url = match[0];
    let trailing = '';
    while (/[.,;:)\]]$/.test(url)) {
      trailing = url.slice(-1) + trailing;
      url = url.slice(0, -1);
    }
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    if (url) {
      nodes.push(
        <a
          key={`terminal-link-${linkIndex}`}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="break-all text-[#7dd3fc] underline decoration-dotted underline-offset-2 hover:text-[#bae6fd]"
        >
          {url}
        </a>
      );
      linkIndex += 1;
    }
    if (trailing) {
      nodes.push(trailing);
    }
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes.length > 0 ? nodes : text;
}

const TerminalLineRow = React.memo(function TerminalLineRow({
  line,
  activeServer,
  isEcorpTheme,
}: {
  line: TerminalLine;
  activeServer: ServerId;
  isEcorpTheme: boolean;
}) {
  if (line.kind === 'command') {
    const parsedCmd = inferLegacyPrompt(line, activeServer);
    if (parsedCmd) {
      return (
        <div
          data-line-kind="command"
          className="whitespace-pre-wrap break-words"
        >
          <PromptSpan parts={parsedCmd.prompt} />
          {parsedCmd.commandText ? (
            <span data-testid="prompt-command-text" className="text-[#f8fafc]">
              {' '}
              {parsedCmd.commandText}
            </span>
          ) : null}
        </div>
      );
    }
    return (
      <div
        data-line-kind="command"
        className="whitespace-pre-wrap break-words text-[#f8fafc]"
      >
        {line.text || '\u00A0'}
      </div>
    );
  }

  if (line.kind === 'christmas') {
    return (
      <div data-line-kind="christmas" className="my-1">
        <ChristmasArt text={line.text} />
      </div>
    );
  }

  if (line.kind === 'newyear') {
    return (
      <div data-line-kind="newyear" className="my-1">
        <NewYearArt />
      </div>
    );
  }

  if (line.kind === 'sixseven') {
    return (
      <div data-line-kind="sixseven" className="my-1">
        <SixSevenArt />
      </div>
    );
  }

  let colorClass = 'text-[#d9e2ec]';
  if (line.kind === 'error') colorClass = 'text-[#f87171]';
  else if (line.kind === 'system')
    colorClass = isEcorpTheme ? 'text-[#93c5fd]' : 'text-[#86efac]';
  else if (line.kind === 'highlight') colorClass = 'text-[#6ee7b7] font-bold';
  else if (line.kind === 'ascii') colorClass = 'text-[#f87171] font-bold';

  const segments = parseAnsiSegments(line.text);

  return (
    <div
      data-line-kind={line.kind}
      className={`whitespace-pre-wrap break-words ${colorClass}`}
    >
      {segments.length === 1 && Object.keys(segments[0].style).length === 0 ? (
        segments[0].text ? renderTextWithLinks(segments[0].text) : '\u00A0'
      ) : (
        segments.map((seg, idx) => (
          <span
            key={idx}
            style={{
              color: seg.style.fg,
              backgroundColor: seg.style.bg,
              fontWeight: seg.style.bold ? 700 : undefined,
              opacity: seg.style.dim ? 0.65 : undefined,
              fontStyle: seg.style.italic ? 'italic' : undefined,
              textDecoration: seg.style.underline ? 'underline' : undefined,
            }}
          >
            {renderTextWithLinks(seg.text)}
          </span>
        ))
      )}
    </div>
  );
});

export function TerminalWindow({
  state,
  activeNano,
  activeThought,
  activeHtop = false,
  activeMonitor = null,
  isPinging = false,
  isStreaming = false,
  isInstalling = false,
  streamLabel = null,
  musicPlayer = null,
  onStopPing,
  onExitHtop,
  onExitMonitor,
  onRunWatchCommand,
  onExecuteInput,
  onCancelInput,
  onSaveNano,
  onExitNano,
  onCloseThought,
  onCloseConsole,
  onShowEnding,
  onResetGame,
}: TerminalWindowProps) {
  const [inputVal, setInputVal] = useState('');
  const [historyIdx, setHistoryIdx] = useState<number | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const confirmResetTimerRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const snowCanvasRef = useRef<HTMLCanvasElement>(null);
  const draggedSelectionRef = useRef(false);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    return () => {
      if (confirmResetTimerRef.current !== null) {
        window.clearTimeout(confirmResetTimerRef.current);
      }
    };
  }, []);

  const isEcorpTheme =
    state.activeServer === 'BKUW300PS345672' ||
    state.transitionPhase === 'ecorp_handshake' ||
    state.transitionPhase === 'ecorp_active';

  const promptParts = getPromptParts(state);
  const isPasswordPrompt =
    Boolean(state.pendingPrompt) && state.pendingPrompt?.type !== 'whatisit-confirm';

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [state.terminalLines, state.pendingPrompt]);

  const isLiveStreaming = isPinging || isStreaming;
  const isPromptHidden = isLiveStreaming || isInstalling;

  // Like a real shell boot: keep the prompt hidden until the E-CORP transition output has fully printed.
  const isTransitionPrinting =
    state.transitionPhase === 'dimming' ||
    state.transitionPhase === 'fading_ui' ||
    state.transitionPhase === 'ecorp_handshake';

  useEffect(() => {
    if (
      !activeNano &&
      !activeThought &&
      !activeHtop &&
      !activeMonitor &&
      !isPromptHidden &&
      !isTransitionPrinting
    ) {
      inputRef.current?.focus();
    }
  }, [
    state.activeServer,
    state.consoleOpen,
    state.transitionPhase,
    activeNano,
    activeThought,
    activeHtop,
    activeMonitor,
    isPromptHidden,
    isTransitionPrinting,
  ]);

  // Capture Ctrl+C while ping, tail -f, vmstat, or iostat is actively streaming
  useEffect(() => {
    if (!isLiveStreaming) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && (e.key === 'c' || e.key === 'C')) {
        e.preventDefault();
        onStopPing?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isLiveStreaming, onStopPing]);

  // Matrix rain background canvas when `matrix` hidden command is active
  useEffect(() => {
    if (!state.matrixActive || activeNano || activeHtop || activeMonitor) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const glyphs = '01FSOCIETY9X#A7B2C8';
    const fontSize = 13;
    let cols = 10;
    let drops: number[] = [];

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const width = Math.max(1, parent.clientWidth);
      const height = Math.max(1, parent.clientHeight);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      cols = Math.max(10, Math.floor(width / fontSize));
      drops = Array.from({ length: cols }, () => Math.floor(Math.random() * 25));
    };
    resize();
    const parent = canvas.parentElement;
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' && parent
        ? new ResizeObserver(resize)
        : null;
    resizeObserver?.observe(parent ?? canvas);
    window.addEventListener('resize', resize);

    const draw = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      ctx.fillStyle = 'rgba(5, 7, 10, 0.14)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = 'rgba(34, 197, 94, 0.34)';
      ctx.font = `${fontSize}px monospace`;
      for (let i = 0; i < drops.length; i++) {
        const ch = glyphs[Math.floor(Math.random() * glyphs.length)];
        ctx.fillText(ch, i * fontSize, drops[i] * fontSize);
        if (drops[i] * fontSize > canvas.height && Math.random() > 0.975) {
          drops[i] = 0;
        }
        drops[i] += 1;
      }
    };

    draw();
    if (prefersReduced) return;

    const interval = window.setInterval(draw, 100);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('resize', resize);
      resizeObserver?.disconnect();
    };
  }, [state.matrixActive, activeNano, activeHtop, activeMonitor]);

  // Terminal snowfall background canvas when `snow` hidden command is active
  useEffect(() => {
    if (!state.snowActive || activeNano || activeHtop || activeMonitor) return;
    const canvas = snowCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let width = 1;
    let height = 1;
    let flakes: Array<{
      x: number;
      y: number;
      r: number;
      vy: number;
      vx: number;
      phase: number;
      swayAmp: number;
      alpha: number;
    }> = [];

    const seedFlakes = () => {
      const count = Math.max(36, Math.min(120, Math.round((width * height) / 9000)));
      flakes = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 0.8 + Math.random() * 2,
        vy: 22 + Math.random() * 38,
        vx: -10 + Math.random() * 20,
        phase: Math.random() * Math.PI * 2,
        swayAmp: 6 + Math.random() * 14,
        alpha: 0.35 + Math.random() * 0.45,
      }));
    };

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      width = Math.max(1, parent.clientWidth);
      height = Math.max(1, parent.clientHeight);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      seedFlakes();
    };
    resize();
    const parent = canvas.parentElement;
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' && parent ? new ResizeObserver(resize) : null;
    resizeObserver?.observe(parent ?? canvas);
    window.addEventListener('resize', resize);

    const draw = (dt: number) => {
      ctx.clearRect(0, 0, width, height);
      for (const flake of flakes) {
        flake.phase += dt * 0.0017;
        flake.x += (flake.vx + Math.sin(flake.phase) * flake.swayAmp) * dt * 0.001;
        flake.y += flake.vy * dt * 0.001;
        if (flake.y - flake.r > height) {
          flake.y = -flake.r;
          flake.x = Math.random() * width;
        }
        if (flake.x < -flake.r) flake.x = width + flake.r;
        if (flake.x > width + flake.r) flake.x = -flake.r;
        ctx.beginPath();
        ctx.fillStyle = `rgba(226, 236, 248, ${flake.alpha})`;
        ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    if (prefersReduced) {
      draw(0);
      return () => {
        window.removeEventListener('resize', resize);
        resizeObserver?.disconnect();
      };
    }

    let rafId = 0;
    let lastTime = performance.now();
    const step = (now: number) => {
      const dt = Math.min(50, now - lastTime);
      lastTime = now;
      if (typeof document === 'undefined' || !document.hidden) {
        draw(dt);
      }
      rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      resizeObserver?.disconnect();
    };
  }, [state.snowActive, activeNano, activeHtop, activeMonitor]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const submitted = inputVal;
    setInputVal('');
    setHistoryIdx(null);
    onExecuteInput(submitted);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.ctrlKey && (e.key === 'c' || e.key === 'C')) {
      const hasInputSelection =
        e.currentTarget.selectionStart !== null &&
        e.currentTarget.selectionEnd !== null &&
        e.currentTarget.selectionStart !== e.currentTarget.selectionEnd;
      const hasWindowSelection =
        typeof window !== 'undefined' && Boolean(window.getSelection()?.toString());
      if (hasInputSelection || hasWindowSelection) {
        return;
      }
      e.preventDefault();
      const current = inputVal;
      setInputVal('');
      setHistoryIdx(null);
      onCancelInput?.(current);
      return;
    }

    if (state.pendingPrompt) return;

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (state.commandHistory.length === 0) return;
      const nextIdx =
        historyIdx === null
          ? state.commandHistory.length - 1
          : Math.max(0, historyIdx - 1);
      setHistoryIdx(nextIdx);
      setInputVal(state.commandHistory[nextIdx] ?? '');
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIdx === null) return;
      if (historyIdx >= state.commandHistory.length - 1) {
        setHistoryIdx(null);
        setInputVal('');
      } else {
        const nextIdx = historyIdx + 1;
        setHistoryIdx(nextIdx);
        setInputVal(state.commandHistory[nextIdx] ?? '');
      }
    } else if (e.ctrlKey && (e.key === 'l' || e.key === 'L')) {
      e.preventDefault();
      onExecuteInput('clear');
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const completed = resolveTabCompletion(state, inputVal);
      if (completed !== null) {
        setInputVal(completed);
      }
    }
  };

  const titleText =
    state.activeServer === 'LIB-WEB-01'
      ? 'VNC Console — LIB-WEB-01'
      : 'E-CORP INTERNAL TERMINAL — BKUW300PS345672 (CS30)';

  return (
    <>
      {!isEcorpTheme && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-20 bg-[#0b1629]/35"
        />
      )}
      <section
        aria-label={titleText}
        data-testid="terminal-window"
        data-server={state.activeServer}
        data-transition={state.transitionPhase}
        className={`fixed z-30 flex flex-col shadow-2xl transition-[background-color,border-color] duration-700 ${
          isEcorpTheme
            ? 'inset-4 md:inset-10 border border-[#2c3444] bg-[#07090d]'
            : 'inset-x-3 bottom-3 top-14 md:inset-x-12 md:top-16 md:bottom-8 border-2 border-[#3b557a] bg-[#0b1017]'
        }`}
        onMouseDown={(e) => {
          draggedSelectionRef.current = false;
          pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
        }}
        onMouseUp={(e) => {
          const start = pointerDownPosRef.current;
          pointerDownPosRef.current = null;
          const movedDistance = start
            ? Math.hypot(e.clientX - start.x, e.clientY - start.y)
            : 0;
          if (movedDistance <= 3) {
            draggedSelectionRef.current = false;
            return;
          }
          const selection = window.getSelection();
          draggedSelectionRef.current = Boolean(
            selection &&
              !selection.isCollapsed &&
              selection.toString().trim().length > 0 &&
              selection.anchorNode &&
              e.currentTarget.contains(selection.anchorNode)
          );
        }}
        onClick={(e) => {
          if (draggedSelectionRef.current) {
            // A mouse drag just selected text in the terminal: keep the selection instead of stealing focus.
            draggedSelectionRef.current = false;
            return;
          }
          if (e.detail > 1) {
            // Double/triple click selects a word or line — let the browser keep that selection.
            return;
          }
          if (
            !activeNano &&
            !activeThought &&
            !activeHtop &&
            !activeMonitor &&
            !isPromptHidden &&
            !isTransitionPrinting
          ) {
            inputRef.current?.focus();
          }
        }}
      >
        {state.tinselActive && (
          <TerminalTinsel
            serverId={state.activeServer}
            colorMode={state.tinselColor}
          />
        )}
      {/* Window Title Bar */}
      <div
        className={`relative z-20 flex items-center justify-between gap-3 px-3 py-2 select-none ${
          isEcorpTheme
            ? 'border-b border-[#1f2633] bg-[#0e121a] text-[#d1d5db]'
            : 'wcpl-panel-header border-b border-[#163460] text-white'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-terminal text-xs font-bold tracking-wide truncate">
            {titleText}
          </span>
          <span className="hidden sm:inline font-terminal text-[11px] opacity-75 whitespace-nowrap">
            · {state.activeUser}@{state.activeServer}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {state.ending && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onShowEnding();
              }}
              className="inline-flex items-center gap-1 border border-[#475569] bg-[#1e293b] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#334155] whitespace-nowrap"
            >
              <Award className="h-3 w-3" aria-hidden="true" />
              View Ending
            </button>
          )}
          {confirmReset ? (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (confirmResetTimerRef.current !== null) {
                    window.clearTimeout(confirmResetTimerRef.current);
                    confirmResetTimerRef.current = null;
                  }
                  setConfirmReset(false);
                  onResetGame();
                }}
                className="inline-flex items-center gap-1 border border-[#fca5a5] bg-[#991b1b] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#b91c1c] whitespace-nowrap"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (confirmResetTimerRef.current !== null) {
                    window.clearTimeout(confirmResetTimerRef.current);
                    confirmResetTimerRef.current = null;
                  }
                  setConfirmReset(false);
                }}
                className="inline-flex items-center gap-1 border border-white/25 bg-black/25 px-2 py-1 text-[11px] font-medium text-white hover:bg-black/45 whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setConfirmReset(true);
                if (confirmResetTimerRef.current !== null) {
                  window.clearTimeout(confirmResetTimerRef.current);
                }
                confirmResetTimerRef.current = window.setTimeout(() => {
                  confirmResetTimerRef.current = null;
                  setConfirmReset(false);
                }, 5000);
              }}
              className="inline-flex items-center gap-1 border border-white/25 bg-black/25 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-black/45 whitespace-nowrap"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Reset
            </button>
          )}
          {(state.activeServer === 'LIB-WEB-01' || Boolean(state.ending)) && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCloseConsole();
              }}
              aria-label="Close VNC Console"
              className="inline-flex items-center gap-1 border border-white/30 bg-[#173663] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#1e4680] whitespace-nowrap"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Close
            </button>
          )}
        </div>

        {state.garlandActive && (
          <div
            data-testid="terminal-garland"
            className="pointer-events-none absolute inset-x-0 top-full z-30 flex h-[28px] w-full overflow-hidden"
          >
            {Array.from({ length: 10 }, (_, index) => (
              <div
                key={index}
                data-testid="terminal-garland-tile"
                className="relative h-full w-[420px] shrink-0 overflow-hidden"
              >
                <HolidayGarland
                  interactive={false}
                  bulbCount={12}
                  sagCount={3}
                  width={420}
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Terminal Output Viewport or GNU nano Interactive Editor */}
      {activeNano ? (
        <div className="relative flex flex-1 overflow-hidden p-2 bg-[#06090e]">
          <NanoEditor
            filePath={activeNano.filePath}
            initialContent={activeNano.initialContent}
            isNewFile={activeNano.isNewFile}
            isEcorpTheme={isEcorpTheme}
            onSave={(targetPath, content) =>
              onSaveNano(targetPath, content, activeNano.effectiveUser)
            }
            onExit={onExitNano}
          />
        </div>
      ) : activeHtop ? (
        <HtopView
          state={state}
          effectiveUser={state.activeUser}
          onExit={() => onExitHtop?.()}
        />
      ) : activeMonitor ? (
        <LiveMonitorView
          spec={activeMonitor}
          state={state}
          effectiveUser={state.activeUser}
          onRunWatchCommand={(cmd) => onRunWatchCommand?.(cmd) ?? []}
          onExit={() => onExitMonitor?.()}
        />
      ) : (
        <>
          <div className="relative flex-1 overflow-hidden">
            {state.matrixActive && (
              <canvas
                ref={canvasRef}
                data-testid="matrix-canvas"
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 h-full w-full"
              />
            )}
            {state.snowActive && (
              <canvas
                ref={snowCanvasRef}
                data-testid="snow-canvas"
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-[5] h-full w-full"
              />
            )}

            <div
              ref={scrollRef}
              className="relative z-10 h-full overflow-y-auto p-4 font-terminal text-[13px] leading-[1.45] text-[#d9e2ec] select-text"
            >
              <div className="relative z-10 space-y-0.5">
                {state.terminalLines.map((line) => (
                  <TerminalLineRow
                    key={line.id}
                    line={line}
                    activeServer={state.activeServer}
                    isEcorpTheme={isEcorpTheme}
                  />
                ))}

                {/* Active Prompt Row (hidden while commands are running or the CS30 transition is still printing) */}
                {!isPromptHidden && !isTransitionPrinting && (
                  <form onSubmit={handleSubmit} className="mt-1 flex items-center gap-1.5">
                    <label
                      htmlFor="terminal-command-input"
                      className="shrink-0"
                    >
                      <PromptSpan parts={promptParts} />
                    </label>
                    <div className="relative flex flex-1 items-center">
                      <input
                        ref={inputRef}
                        id="terminal-command-input"
                        aria-label="Terminal command input"
                        type={isPasswordPrompt ? 'password' : 'text'}
                        value={inputVal}
                        onChange={(e) => setInputVal(e.target.value)}
                        onKeyDown={handleKeyDown}
                        autoComplete="off"
                        autoCapitalize="off"
                        autoCorrect="off"
                        spellCheck={false}
                        className="w-full bg-transparent font-terminal text-[13px] text-white outline-none caret-white"
                      />
                      {!inputVal && !isPasswordPrompt && (
                        <span
                          aria-hidden="true"
                          className="terminal-cursor pointer-events-none absolute left-0 inline-block h-4 w-2 bg-[#d9e2ec]"
                        />
                      )}
                    </div>
                  </form>
                )}
              </div>
            </div>
          </div>

          {/* Subtle Terminal Footer Hint */}
          <div
            className={`flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 font-terminal text-[11px] ${
              isEcorpTheme
                ? 'border-t border-[#1c2330] bg-[#0b0e14] text-[#8b95a5]'
                : 'border-t border-[#1f3452] bg-[#0e1726] text-[#9fb3c8]'
            }`}
          >
            <span className="flex flex-wrap items-center gap-2">
              {isInstalling ? (
                <>
                  Installing <code className="text-white">feelings</code> (1.04) ...
                </>
              ) : isLiveStreaming ? (
                <>
                  <span>
                    Press <code className="text-white">Ctrl+C</code> to interrupt {streamLabel ?? 'stream'}
                  </span>
                  {onStopPing && (
                    <button
                      type="button"
                      data-testid="terminal-stop-stream"
                      onClick={(e) => {
                        e.stopPropagation();
                        onStopPing();
                      }}
                      className={`cursor-pointer border px-2 py-0.5 text-[11px] font-semibold ${
                        isEcorpTheme
                          ? 'border-[#3b475c] bg-[#151b24] text-[#e2e8f0] hover:bg-[#1f2937]'
                          : 'border-[#2b4c78] bg-[#132238] text-[#e2e8f0] hover:bg-[#1d3557]'
                      }`}
                    >
                      ^C Stop
                    </button>
                  )}
                </>
              ) : (
                <>
                  Type <code className="text-white">help</code> for available commands · Up/Down for history · Tab to complete
                </>
              )}
            </span>
            <span className="tabular-nums">
              CWD: {state.cwdByServer[state.activeServer]}
            </span>
          </div>
        </>
      )}

      {musicPlayer && <XmmsPlayer {...musicPlayer} />}

      {activeThought && (
        <DosThoughtModal thought={activeThought} onClose={onCloseThought} />
      )}
    </section>
    </>
  );
}
