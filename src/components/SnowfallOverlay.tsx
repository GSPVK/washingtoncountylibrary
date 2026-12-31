import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  clampTinselTargetX,
  createShovelerDialogueState,
  getShovelerThankYouLine,
  getShovelerTinselBetrayedLine,
  getShovelerTinselBusySnowLine,
  getShovelerTinselCleanLine,
  getShovelerTinselDumpedOnMeLine,
  getShovelerTinselJusticeLine,
  getShovelerTinselRelievedLine,
  getShovelerTinselSnatchLine,
  getTinselZone,
  isTinselBetween,
  nextShovelerLine,
  pickNextZoneTinselJobIndex,
  recordTinselToss,
  shouldPauseShovelerTimer,
  shouldResetSnowCycleOnResize,
  SHOVELER_BUBBLE_DURATION_MS,
  SHOVELER_HELPED_PAUSE_SECONDS,
  SHOVELER_RAGE_QUIT_COOLDOWN_SECONDS,
  type ShovelerSide,
} from '../engine/shovelerDialogue';
import {
  emitTinselCleaned,
  getTinselCoveredLedgeIds,
  getTinselMotionPoints,
  TINSEL_DROPPED_EVENT,
  TINSEL_PICKED_UP_EVENT,
  TINSEL_SHELF_SNOW_CLEAR_EVENT,
  type TinselDroppedDetail,
  type TinselPickedUpDetail,
  type TinselShelfSnowClearDetail,
} from '../engine/tinselEvents';
import { optionalAssets } from '../utils/optionalAssets';

const snowshovelGif = optionalAssets.snowshovelGif;
const snowshovelWalkPng = optionalAssets.snowshovelWalkPng;

interface SnowfallOverlayProps {
  active: boolean;
  paused?: boolean;
}

// Shared timing: the bottom snowbank fills over this period; shovelers appear at 1.5x.
const SNOW_BANK_FILL_SECONDS = 60;
const SHOVELER_DELAY_SECONDS = SNOW_BANK_FILL_SECONDS * 1.5;
const SNOW_CYCLE_PAUSE_SECONDS = 5;
const SHOVELER_SPEED = 56;
const SHOVELER_MAX_WIDTH = 112;
const SHOVELER_MIN_MARGIN = 24;
const CENTER_REVEAL_TEXT = 'Happy New Year :3';

interface BgFlake {
  x: number;
  y: number;
  char: string;
  fontSize: number;
  vy: number;
  vxBase: number;
  phase: number;
  swayAmp: number;
  swaySpeed: number;
  alpha: number;
  /** Temporary velocity impulse from the cursor "blowing" nearby snow */
  pushX: number;
  pushY: number;
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  char: string;
  fontSize: number;
  alpha: number;
  life: number;
  maxLife: number;
  wobble: number;
}

// Same glyph alphabet as the terminal `christmas` snow animation, kept white here.
const SNOW_CHARS = ['*', '.', '·', '*', '.'];
const SNOW_FONT_FAMILY = '"Courier New", Courier, monospace';

function drawSnowGlyph(
  ctx: CanvasRenderingContext2D,
  char: string,
  x: number,
  y: number,
  fontSize: number,
  alpha: number
) {
  ctx.font = `${fontSize}px ${SNOW_FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
  ctx.fillText(char, x, y);
}

interface LedgeDrift {
  el: HTMLElement;
  /** Viewport-space rect (kept in sync for pointer hit-testing) */
  rect: DOMRect;
  /** Document-space top-left (used by the scroll-locked shelf canvas) */
  docLeft: number;
  docTop: number;
  binSize: number;
  maxHeight: number;
  heights: number[];
  targets: number[];
  /** Natural rounded taper at ledge edges */
  edgeMask: number[];
  cooldown: number;
}

const BIN_SIZE = 7;

function buildSeededDrift(binCount: number, maxHeight: number, seedOffset: number): {
  heights: number[];
  edgeMask: number[];
  targets: number[];
} {
  const heights: number[] = [];
  const edgeMask: number[] = [];
  const targets: number[] = [];

  for (let i = 0; i < binCount; i++) {
    const t = binCount > 1 ? i / (binCount - 1) : 0.5;
    // Soft rounded falloff near left and right edges of each element
    const edgeDist = Math.min(t, 1 - t);
    const mask = edgeDist < 0.08 ? Math.pow(edgeDist / 0.08, 0.55) : 1;
    // Organic gentle pillows using stacked harmonics
    const wave =
      0.58 +
      0.22 * Math.sin(i * 0.27 + seedOffset) +
      0.13 * Math.cos(i * 0.61 + seedOffset * 1.7) +
      0.07 * Math.sin(i * 1.13 + seedOffset * 0.6);
    const h = Math.max(0.8, Math.min(maxHeight, maxHeight * wave * mask));
    heights.push(h);
    targets.push(h);
    edgeMask.push(mask);
  }

  return { heights, edgeMask, targets };
}

export function SnowfallOverlay({ active, paused = false }: SnowfallOverlayProps) {
  const bgCanvasRef = useRef<HTMLCanvasElement>(null);
  const fgCanvasRef = useRef<HTMLCanvasElement>(null);
  const shelfCanvasRef = useRef<HTMLCanvasElement>(null);
  const leftShovelerRef = useRef<HTMLImageElement>(null);
  const rightShovelerRef = useRef<HTMLImageElement>(null);
  const leftBubbleRef = useRef<HTMLDivElement>(null);
  const rightBubbleRef = useRef<HTMLDivElement>(null);
  const leftBubbleTextRef = useRef<HTMLSpanElement>(null);
  const rightBubbleTextRef = useRef<HTMLSpanElement>(null);
  const leftBubbleTailRef = useRef<HTMLSpanElement>(null);
  const rightBubbleTailRef = useRef<HTMLSpanElement>(null);
  const pausedRef = useRef<boolean>(paused);
  const resumeLoopRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const wasPaused = pausedRef.current;
    pausedRef.current = paused;
    if (active && wasPaused && !paused) {
      resumeLoopRef.current?.();
    }
  }, [active, paused]);

  useEffect(() => {
    if (!active) return;

    const bgCanvas = bgCanvasRef.current;
    const fgCanvas = fgCanvasRef.current;
    if (!bgCanvas || !fgCanvas) return;

    const bgCtx = bgCanvas.getContext('2d');
    const fgCtx = fgCanvas.getContext('2d');
    if (!bgCtx || !fgCtx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resizeCanvases = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      bgCanvas.width = Math.round(width * dpr);
      bgCanvas.height = Math.round(height * dpr);
      bgCanvas.style.width = `${width}px`;
      bgCanvas.style.height = `${height}px`;
      bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

      fgCanvas.width = Math.round(width * dpr);
      fgCanvas.height = Math.round(height * dpr);
      fgCanvas.style.width = `${width}px`;
      fgCanvas.style.height = `${height}px`;
      fgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resizeCanvases();

    // Background gentle falling snow (behind the centered portal sheet) — doubled density
    const flakeCount = Math.min(220, Math.max(110, Math.round((width * height) / 7000)));
    const bgFlakes: BgFlake[] = Array.from({ length: flakeCount }, (_, index) => {
      const depth = Math.random(); // 0 = far, 1 = near
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        char: SNOW_CHARS[index % SNOW_CHARS.length],
        fontSize: 9 + depth * 7,
        vy: 16 + depth * 32,
        vxBase: (Math.random() - 0.5) * 6,
        phase: Math.random() * Math.PI * 2,
        swayAmp: 8 + depth * 18,
        swaySpeed: 0.45 + Math.random() * 0.75,
        alpha: 0.28 + depth * 0.52,
        pushX: 0,
        pushY: 0,
      };
    });

    // Subtle delicate foreground wisps drifting near edges/header — doubled density
    const wispCount = 32;
    const fgWisps: BgFlake[] = Array.from({ length: wispCount }, (_, index) => {
      const depth = Math.random();
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        char: SNOW_CHARS[(index + 2) % SNOW_CHARS.length],
        fontSize: 8 + depth * 5,
        vy: 22 + depth * 24,
        vxBase: 2 + Math.random() * 5,
        phase: Math.random() * Math.PI * 2,
        swayAmp: 12 + depth * 12,
        swaySpeed: 0.6 + Math.random() * 0.6,
        alpha: 0.14 + depth * 0.22,
        pushX: 0,
        pushY: 0,
      };
    });

    // Bottom-of-viewport snowbank (kept clear of the centered portal shell)
    const BANK_STEP = 14;
    let bankBins = Math.max(2, Math.ceil(width / BANK_STEP) + 1);
    let bankHeights: number[] = [];
    let bankAdds: number[] = [];
    let bankRemoved: number[] = [];
    let bankRefillStart: number[] = [];
    let bankBrushCooldown: number[] = [];
    let bankUserBrushed: boolean[] = [];

    const seedBank = () => {
      bankBins = Math.max(2, Math.ceil(width / BANK_STEP) + 1);

      // Raise a soft snow mound over the centered New Year message area so
      // the inscription is completely buried when snow is full.
      const shell = document.querySelector<HTMLElement>('.wcpl-portal-shell');
      const shellRect = shell?.getBoundingClientRect();
      const moundLeft = shellRect ? Math.max(0, shellRect.left) : 0;
      const moundRight = shellRect ? Math.min(width, shellRect.right) : width;
      const moundCenter = (moundLeft + moundRight) / 2;
      const moundCenterWidth = moundRight - moundLeft;
      const moundFontSize = moundCenterWidth < 360 ? 14 : 18;
      let moundTextWidth = CENTER_REVEAL_TEXT.length * moundFontSize * 0.62;
      try {
        bgCtx.save();
        bgCtx.font = `${moundFontSize}px "MrRobot", "Courier New", monospace`;
        moundTextWidth = bgCtx.measureText(CENTER_REVEAL_TEXT).width;
        bgCtx.restore();
      } catch {
        // Fallback estimate is already assigned above
      }
      const moundCoreHalf = Math.min(
        Math.max(0, moundCenterWidth * 0.46),
        moundTextWidth / 2 + 20
      );
      const moundFeather = 26;
      const moundMinHeight = moundFontSize >= 18 ? 38 : 34;

      bankHeights = Array.from({ length: bankBins }, (_, i) => {
        const wave =
          0.55 +
          0.24 * Math.sin(i * 0.21) +
          0.15 * Math.sin(i * 0.47 + 1.3) +
          0.06 * Math.cos(i * 0.93);
        const baseH = Math.max(5, 25 * wave);
        if (moundCenterWidth < 120) return baseH;
        const binX = i * BANK_STEP;
        const dist = Math.abs(binX - moundCenter);
        if (dist >= moundCoreHalf + moundFeather) return baseH;
        const t =
          dist <= moundCoreHalf
            ? 1
            : 1 - (dist - moundCoreHalf) / moundFeather;
        const smooth = t * t * (3 - 2 * t);
        const targetMound = Math.max(moundMinHeight, baseH + 16);
        return baseH + (targetMound - baseH) * smooth;
      });
      bankAdds = new Array<number>(bankBins).fill(0);
      bankRemoved = new Array<number>(bankBins).fill(0);
      bankRefillStart = new Array<number>(bankBins).fill(0);
      bankBrushCooldown = new Array<number>(bankBins).fill(0);
      bankUserBrushed = new Array<boolean>(bankBins).fill(false);
    };
    seedBank();
    // First cycle starts from an empty snowbank and grows to full height.
    bankRemoved = [...bankHeights];
    bankRefillStart = [...bankHeights];

    const bankBinAt = (x: number) =>
      Math.max(0, Math.min(bankBins - 1, Math.round(x / BANK_STEP)));

    const getBankHeight = (bin: number) => {
      const i = Math.max(0, Math.min(bankBins - 1, bin));
      return Math.max(0, bankHeights[i] + bankAdds[i] - bankRemoved[i]);
    };

    const drawBottomBank = (ctx: CanvasRenderingContext2D, forceFull = false) => {
      const yBase = height + 1;
      const xStart = 0;
      const xEnd = width;
      if (xEnd - xStart < 8) return;
      const pts: Array<{ x: number; y: number }> = [];
      const startBin = 0;
      const endBin = bankBins - 1;
      for (let i = startBin; i <= endBin; i++) {
        const x = Math.max(xStart, Math.min(xEnd, i * BANK_STEP));
        const h = forceFull
          ? bankHeights[i] + bankAdds[i]
          : getBankHeight(i);
        pts.push({ x, y: yBase - h });
      }
      if (pts.length < 2) return;

      const maxH = Math.max(...pts.map((p) => yBase - p.y), 0);
      if (maxH < 0.25) return;

      const buildPath = (offsetY: number) => {
        ctx.beginPath();
        ctx.moveTo(xStart, yBase);
        ctx.lineTo(pts[0].x, pts[0].y + offsetY);
        for (let i = 1; i < pts.length; i++) {
          const prev = pts[i - 1];
          const cur = pts[i];
          const midX = (prev.x + cur.x) * 0.5;
          const midY = (prev.y + cur.y) * 0.5 + offsetY;
          ctx.quadraticCurveTo(prev.x, prev.y + offsetY, midX, midY);
        }
        const last = pts[pts.length - 1];
        ctx.lineTo(last.x, last.y + offsetY);
        ctx.lineTo(xEnd, yBase);
        ctx.closePath();
      };

      buildPath(1.5);
      ctx.fillStyle = 'rgba(16, 40, 72, 0.16)';
      ctx.fill();

      buildPath(0);
      const grad = ctx.createLinearGradient(0, yBase - maxH - 3, 0, yBase);
      // Fully opaque snow so buried canvas secrets cannot ghost through the drift
      grad.addColorStop(0, 'rgb(255, 255, 255)');
      grad.addColorStop(0.65, 'rgb(241, 247, 253)');
      grad.addColorStop(1, 'rgb(202, 220, 240)');
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.strokeStyle = 'rgba(145, 174, 210, 0.42)';
      ctx.lineWidth = 0.8;
      ctx.stroke();

      // Crisp white ridge line along the top of the settled snow
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y + 0.7);
      for (let i = 1; i < pts.length; i++) {
        const prev = pts[i - 1];
        const cur = pts[i];
        const midX = (prev.x + cur.x) * 0.5;
        const midY = (prev.y + cur.y) * 0.5 + 0.7;
        ctx.quadraticCurveTo(prev.x, prev.y + 0.7, midX, midY);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last.x, last.y + 0.7);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.lineWidth = 1.1;
      ctx.stroke();
    };

    const bursts: BurstParticle[] = [];
    const ledgeMap = new Map<HTMLElement, LedgeDrift>();
    let ledges: LedgeDrift[] = [];
    let shelfCanvasLeft = 0;
    let shelfCanvasTop = 0;
    let shelfCanvasCssWidth = 0;
    let shelfCanvasCssHeight = 0;

    const layoutShelfCanvas = () => {
      const canvas = shelfCanvasRef.current;
      if (!canvas) return;
      if (ledges.length === 0) {
        canvas.style.display = 'none';
        shelfCanvasCssWidth = 0;
        shelfCanvasCssHeight = 0;
        return;
      }

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const ledge of ledges) {
        const width = ledge.rect.width;
        if (width < 28) continue;
        minX = Math.min(minX, ledge.docLeft - 4);
        maxX = Math.max(maxX, ledge.docLeft + width + 4);
        minY = Math.min(minY, ledge.docTop - ledge.maxHeight - 6);
        maxY = Math.max(maxY, ledge.docTop + 10);
      }
      if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
        canvas.style.display = 'none';
        shelfCanvasCssWidth = 0;
        shelfCanvasCssHeight = 0;
        return;
      }

      const docLeft = Math.max(0, Math.floor(minX));
      const docTop = Math.max(0, Math.floor(minY));
      const cssW = Math.max(1, Math.ceil(maxX) - docLeft);
      const cssH = Math.max(1, Math.ceil(maxY) - docTop);
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);

      canvas.style.display = '';
      canvas.style.left = `${docLeft}px`;
      canvas.style.top = `${docTop}px`;
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      shelfCanvasLeft = docLeft;
      shelfCanvasTop = docTop;
      shelfCanvasCssWidth = cssW;
      shelfCanvasCssHeight = cssH;
    };

    const syncLedges = () => {
      const els = Array.from(document.querySelectorAll<HTMLElement>('[data-snow-ledge]'));
      const activeSet = new Set(els);

      // Remove detached elements
      for (const el of ledgeMap.keys()) {
        if (!activeSet.has(el)) ledgeMap.delete(el);
      }

      const scrollX = window.scrollX;
      const scrollY = window.scrollY;

      ledges = [];
      els.forEach((el, idx) => {
        const rect = el.getBoundingClientRect();
        if (rect.width < 28 || rect.height < 4) return;
        const maxHeight = Number(el.dataset.snowLedgeMax || 9);
        const desiredBins = Math.max(6, Math.ceil(rect.width / BIN_SIZE) + 1);
        const existing = ledgeMap.get(el);
        const docLeft = rect.left + scrollX;
        const docTop = rect.top + scrollY;

        if (existing && Math.abs(existing.heights.length - desiredBins) <= 2) {
          existing.rect = rect;
          existing.docLeft = docLeft;
          existing.docTop = docTop;
          existing.maxHeight = maxHeight;
          ledges.push(existing);
        } else {
          const seeded = buildSeededDrift(desiredBins, maxHeight, idx * 2.17 + 0.8);
          const ledgeId = el.dataset.snowLedge || '';
          if (ledgeId && getTinselCoveredLedgeIds().has(ledgeId)) {
            seeded.heights.fill(0);
          }
          const created: LedgeDrift = {
            el,
            rect,
            docLeft,
            docTop,
            binSize: BIN_SIZE,
            maxHeight,
            heights: seeded.heights,
            targets: seeded.targets,
            edgeMask: seeded.edgeMask,
            cooldown: 0,
          };
          ledgeMap.set(el, created);
          ledges.push(created);
        }
      });

      layoutShelfCanvas();
    };

    const updateLedgeViewportRects = () => {
      const scrollX = window.scrollX;
      const scrollY = window.scrollY;
      for (const ledge of ledges) {
        const width = ledge.rect.width;
        const height = ledge.rect.height;
        ledge.rect = new DOMRect(
          ledge.docLeft - scrollX,
          ledge.docTop - scrollY,
          width,
          height
        );
      }
    };

    const updateLedgeRects = () => {
      const scrollX = window.scrollX;
      const scrollY = window.scrollY;
      for (const ledge of ledges) {
        const rect = ledge.el.getBoundingClientRect();
        ledge.rect = rect;
        ledge.docLeft = rect.left + scrollX;
        ledge.docTop = rect.top + scrollY;
      }
      layoutShelfCanvas();
    };

    syncLedges();

    // Two side snow-shovelers (Garfield) that clear the bottom snowbank
    type ShovelerPhase = 'idle' | 'in' | 'pause' | 'out' | 'done';
    interface ShovelerState {
      phase: ShovelerPhase;
      x: number;
      startX: number;
      targetX: number;
      width: number;
      dir: 1 | -1;
      flip: boolean;
      userClearedAmount: number;
      helpedThisCycle: boolean;
      pauseRemaining: number;
      tinselJob: TinselDroppedDetail | null;
      tinselHeld: boolean;
      returningFromTinsel: boolean;
      rageExiting: boolean;
    }

    const leftShoveler: ShovelerState = {
      phase: 'idle',
      x: 0,
      startX: 0,
      targetX: 0,
      width: 0,
      dir: 1,
      flip: false,
      userClearedAmount: 0,
      helpedThisCycle: false,
      pauseRemaining: 0,
      tinselJob: null,
      tinselHeld: false,
      returningFromTinsel: false,
      rageExiting: false,
    };
    const rightShoveler: ShovelerState = {
      phase: 'idle',
      x: 0,
      startX: 0,
      targetX: 0,
      width: 0,
      dir: -1,
      flip: true,
      userClearedAmount: 0,
      helpedThisCycle: false,
      pauseRemaining: 0,
      tinselJob: null,
      tinselHeld: false,
      returningFromTinsel: false,
      rageExiting: false,
    };
    const pendingTinselJobs: TinselDroppedDetail[] = [];
    const crossZoneReactedIds = new Set<string>();
    const busySnowSpokenIds = new Set<string>();
    const busySnowBubbleCooldownUntil: Record<ShovelerSide, number> = {
      left: 0,
      right: 0,
    };
    const pieceOriginZone = new Map<string, ShovelerSide>();
    const pieceLastZone = new Map<string, ShovelerSide>();
    const pieceHadCrossZoneToss = new Set<string>();
    const pieceReturnToOrigin = new Set<string>();
    let tossTimestamps: number[] = [];
    let rageQuitCooldownRemaining = 0;
    let tinselCleanedCount = 0;
    let tinselSnatchCount = 0;
    let tinselRelievedCount = 0;
    let tinselDumpedCount = 0;
    let tinselBusySnowCount = 0;
    let tinselBetrayedCount = 0;
    let tinselJusticeCount = 0;
    let shovelersStarted = false;
    let startedAnyShoveler = false;
    let helpedCountInCycle = 0;
    let shovelBurstAccum = 0;
    let bankCycleElapsed = 0;
    let bankPauseRemaining = 0;
    let portalLeftLimit = 0;
    let portalRightLimit = width;
    let centerEverFullyGrown = false;
    let centerUserClearedAmount = 0;

    const updatePortalLimits = () => {
      const shell = document.querySelector<HTMLElement>('.wcpl-portal-shell');
      const rect = shell?.getBoundingClientRect();
      portalLeftLimit = rect ? Math.max(0, rect.left) : 0;
      portalRightLimit = rect ? Math.min(width, rect.right) : width;
    };
    updatePortalLimits();

    const isCenterSnowFull = (): boolean => {
      let hasCenterBin = false;
      for (let i = 0; i < bankBins; i++) {
        const binX = i * BANK_STEP;
        if (binX <= portalLeftLimit - 1 || binX >= portalRightLimit + 1) continue;
        hasCenterBin = true;
        if (getBankHeight(i) < bankHeights[i] * 0.92) return false;
      }
      return hasCenterBin;
    };

    const drawCenterNewYearReveal = (ctx: CanvasRenderingContext2D) => {
      if (!centerEverFullyGrown || centerUserClearedAmount < 1) return;
      const centerWidth = portalRightLimit - portalLeftLimit;
      if (centerWidth < 120) return;

      // Draw the full message underneath the snowbank; the bank painted afterwards
      // naturally hides the letters wherever snow is still present.
      const centerX = (portalLeftLimit + portalRightLimit) / 2;
      const fontSize = centerWidth < 360 ? 14 : 18;
      ctx.save();
      ctx.font = `${fontSize}px "MrRobot", "Courier New", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 4;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(CENTER_REVEAL_TEXT, centerX, height - 13);
      ctx.restore();
    };

    // Preload the static walking frame so the turnaround swap has no flicker
    if (snowshovelWalkPng) {
      const walkFramePreload = new Image();
      walkFramePreload.src = snowshovelWalkPng;
    }

    const resetBankForFreshCycle = () => {
      seedBank();
      bankRemoved = [...bankHeights];
      bankRefillStart = [...bankHeights];
      bankCycleElapsed = 0;
      bankPauseRemaining = 0;
      shovelersStarted = false;
      startedAnyShoveler = false;
      helpedCountInCycle = 0;
      shovelBurstAccum = 0;
      for (const s of [leftShoveler, rightShoveler]) {
        if (s.tinselJob && !s.tinselHeld) {
          pendingTinselJobs.unshift(s.tinselJob);
        }
        s.tinselJob = null;
        s.tinselHeld = false;
        s.returningFromTinsel = false;
        s.rageExiting = false;
        s.phase = 'idle';
        s.userClearedAmount = 0;
        s.helpedThisCycle = false;
        s.pauseRemaining = 0;
      }
      centerEverFullyGrown = false;
      centerUserClearedAmount = 0;
      updatePortalLimits();
      renderShoveler(leftShovelerRef.current, leftShoveler, false, 'left');
      renderShoveler(rightShovelerRef.current, rightShoveler, false, 'right');
      dispatchNextTinselJob();
    };

    let dialogueState = createShovelerDialogueState();
    const activeBubbles: Record<
      ShovelerSide,
      { text: string; expiresAt: number } | null
    > = {
      left: null,
      right: null,
    };

    const getBubbleRefs = (side: ShovelerSide) =>
      side === 'left'
        ? {
            box: leftBubbleRef.current,
            text: leftBubbleTextRef.current,
            tail: leftBubbleTailRef.current,
          }
        : {
            box: rightBubbleRef.current,
            text: rightBubbleTextRef.current,
            tail: rightBubbleTailRef.current,
          };

    const hideBubble = (side: ShovelerSide) => {
      const { box } = getBubbleRefs(side);
      if (box) {
        box.style.opacity = '0';
        box.style.visibility = 'hidden';
      }
    };

    const updateBubblePosition = (
      side: ShovelerSide,
      img: HTMLImageElement,
      s: ShovelerState,
      visible: boolean
    ) => {
      const { box, text, tail } = getBubbleRefs(side);
      if (!box || !text || !tail) return;

      const bubble = activeBubbles[side];
      const now = performance.now();
      if (!visible || !bubble || now >= bubble.expiresAt) {
        if (bubble && now >= bubble.expiresAt) {
          activeBubbles[side] = null;
        }
        hideBubble(side);
        return;
      }

      if (text.textContent !== bubble.text) {
        text.textContent = bubble.text;
      }

      const bubbleW = box.offsetWidth || 180;
      const imgH = img.getBoundingClientRect().height || s.width || 64;
      const minLeft = 8;
      const maxLeft = Math.max(minLeft, width - bubbleW - 8);
      const desiredLeft = s.x - bubbleW / 2;
      const boxLeft = Math.min(maxLeft, Math.max(minLeft, desiredLeft));
      const boxBottomOffset = Math.round(imgH + 14);

      const rawTailLeft = s.x - boxLeft - 6;
      const tailLeft = Math.min(Math.max(10, bubbleW - 22), Math.max(10, rawTailLeft));

      box.style.transform = `translate3d(${boxLeft}px, ${-boxBottomOffset}px, 0)`;
      tail.style.left = `${tailLeft}px`;
      box.style.visibility = 'visible';
      box.style.opacity = '1';
    };

    const renderShoveler = (
      img: HTMLImageElement | null,
      s: ShovelerState,
      visible: boolean,
      side: ShovelerSide
    ) => {
      if (!img || !snowshovelGif || !snowshovelWalkPng) return;
      if (!visible) {
        img.style.opacity = '0';
        img.style.pointerEvents = 'none';
        img.style.cursor = 'default';
        hideBubble(side);
        return;
      }
      const desiredSrc =
        s.phase === 'out' || s.phase === 'pause' || s.tinselHeld
          ? snowshovelWalkPng
          : snowshovelGif;
      if (img.getAttribute('src') !== desiredSrc) {
        img.setAttribute('src', desiredSrc);
      }
      img.style.width = `${s.width}px`;
      img.style.transform = `translate3d(${s.x - s.width / 2}px, 0, 0) scaleX(${s.flip ? -1 : 1})`;
      // Bring shoveler in front of the portal footer when walking out to sweep up dropped tinsel
      img.style.zIndex = s.tinselJob || s.returningFromTinsel || s.rageExiting ? '17' : '';
      img.style.opacity = '1';
      img.style.pointerEvents = 'auto';
      img.style.cursor = 'pointer';
      updateBubblePosition(side, img, s, true);
    };

    const startTinselJob = (side: ShovelerSide, job: TinselDroppedDetail) => {
      updatePortalLimits();
      const s = side === 'left' ? leftShoveler : rightShoveler;
      const isLeft = side === 'left';
      const margin = isLeft ? portalLeftLimit : width - portalRightLimit;
      const spriteWidth = Math.min(
        SHOVELER_MAX_WIDTH,
        Math.max(44, Math.max(margin, 72) * 0.72)
      );
      const startX = isLeft ? -spriteWidth / 2 : width + spriteWidth / 2;
      const targetX = clampTinselTargetX(side, job.x, width);
      s.width = spriteWidth;
      s.startX = startX;
      s.x = startX;
      s.targetX = targetX;
      s.dir = targetX >= startX ? 1 : -1;
      s.flip = s.dir === -1;
      s.pauseRemaining = 0;
      s.tinselJob = job;
      s.tinselHeld = false;
      s.returningFromTinsel = false;
      s.phase = 'in';
    };

    const clearPieceTracking = (id: string) => {
      crossZoneReactedIds.delete(id);
      busySnowSpokenIds.delete(id);
      pieceOriginZone.delete(id);
      pieceLastZone.delete(id);
      pieceHadCrossZoneToss.delete(id);
      pieceReturnToOrigin.delete(id);
    };

    const removePendingJobById = (id: string) => {
      for (let i = pendingTinselJobs.length - 1; i >= 0; i--) {
        if (pendingTinselJobs[i].id === id) {
          pendingTinselJobs.splice(i, 1);
        }
      }
    };

    const triggerRageQuit = () => {
      rageQuitCooldownRemaining = SHOVELER_RAGE_QUIT_COOLDOWN_SECONDS;
      tossTimestamps = [];

      // Both shovelers silently hide their bubbles and abandon the scene for 15s
      for (const side of ['left', 'right'] as const) {
        activeBubbles[side] = null;
        hideBubble(side);
        const s = side === 'left' ? leftShoveler : rightShoveler;
        if (s.tinselJob) {
          removePendingJobById(s.tinselJob.id);
          pendingTinselJobs.push(s.tinselJob);
        }
        s.tinselJob = null;
        s.tinselHeld = false;
        s.returningFromTinsel = false;
        s.pauseRemaining = 0;

        const isVisible = s.phase === 'in' || s.phase === 'pause' || s.phase === 'out';
        if (isVisible) {
          const isLeft = side === 'left';
          const exitX = isLeft ? -Math.max(s.width, 44) / 2 : width + Math.max(s.width, 44) / 2;
          s.startX = exitX;
          s.targetX = exitX;
          s.dir = isLeft ? -1 : 1;
          s.flip = s.dir === -1;
          s.phase = 'out';
          s.rageExiting = true;
          const img = isLeft ? leftShovelerRef.current : rightShovelerRef.current;
          renderShoveler(img, s, true, side);
        } else {
          s.rageExiting = false;
        }
      }
    };

    const maybeShowCrossZoneReaction = (side: ShovelerSide, job: TinselDroppedDetail) => {
      if (crossZoneReactedIds.has(job.id)) return;
      const originSide = job.handedOffFrom ?? job.side;
      if (originSide === side) return;
      crossZoneReactedIds.add(job.id);

      const isReturnToOrigin = pieceReturnToOrigin.has(job.id);
      const grumpyLine = isReturnToOrigin
        ? getShovelerTinselBetrayedLine(tinselBetrayedCount++)
        : getShovelerTinselDumpedOnMeLine(tinselDumpedCount++);
      showShovelerBubble(side, grumpyLine, false);

      // If this was dropped directly onto the other side while origin shoveler is visible, let them react too
      if (!job.handedOffFrom) {
        const other = originSide === 'left' ? leftShoveler : rightShoveler;
        const otherVisible =
          other.phase === 'in' || other.phase === 'pause' || other.phase === 'out';
        if (otherVisible && !other.rageExiting) {
          const happyLine = isReturnToOrigin
            ? getShovelerTinselJusticeLine(tinselJusticeCount++)
            : getShovelerTinselRelievedLine(tinselRelievedCount++);
          showShovelerBubble(originSide, happyLine, false);
        }
      }
    };

    const hasPendingZoneJob = (side: ShovelerSide): boolean =>
      pickNextZoneTinselJobIndex(pendingTinselJobs, side, 0, width) !== -1;

    const assignNextZoneTinselJob = (side: ShovelerSide, s: ShovelerState): boolean => {
      const nextIdx = pickNextZoneTinselJobIndex(pendingTinselJobs, side, s.x, width);
      if (nextIdx === -1) return false;
      const [nextJob] = pendingTinselJobs.splice(nextIdx, 1);
      s.tinselJob = nextJob;
      s.tinselHeld = false;
      s.returningFromTinsel = false;
      s.targetX = clampTinselTargetX(side, nextJob.x, width);
      s.dir = s.targetX >= s.x ? 1 : -1;
      s.flip = s.dir === -1;
      s.pauseRemaining = 0;
      s.phase = 'in';
      maybeShowCrossZoneReaction(side, nextJob);
      const img = side === 'left' ? leftShovelerRef.current : rightShovelerRef.current;
      renderShoveler(img, s, true, side);
      return true;
    };

    const dispatchNextTinselJob = () => {
      if (
        !snowshovelGif ||
        !snowshovelWalkPng ||
        pendingTinselJobs.length === 0 ||
        rageQuitCooldownRemaining > 0
      ) {
        return;
      }

      for (const side of ['left', 'right'] as const) {
        const s = side === 'left' ? leftShoveler : rightShoveler;
        if (s.tinselJob || s.tinselHeld || s.rageExiting) continue;

        // Already walking back out after a tinsel cleanup: turn around right here for more pieces in this zone
        if (s.returningFromTinsel && s.phase === 'out') {
          assignNextZoneTinselJob(side, s);
          continue;
        }

        if ((s.phase === 'idle' || s.phase === 'done') && !s.returningFromTinsel) {
          const entryX = side === 'left' ? 0 : width;
          const nextIdx = pickNextZoneTinselJobIndex(pendingTinselJobs, side, entryX, width);
          if (nextIdx === -1) continue;
          const [job] = pendingTinselJobs.splice(nextIdx, 1);
          startTinselJob(side, job);
          maybeShowCrossZoneReaction(side, job);
          const img = side === 'left' ? leftShovelerRef.current : rightShovelerRef.current;
          renderShoveler(img, s, true, side);
        }
      }
    };

    const reducedMotionCleanupTimers = new Map<string, number>();
    const clearReducedMotionTimer = (id: string) => {
      const existing = reducedMotionCleanupTimers.get(id);
      if (existing !== undefined) {
        window.clearTimeout(existing);
        reducedMotionCleanupTimers.delete(id);
      }
    };

    const handleTinselPickedUp = (event: Event) => {
      const detail = (event as CustomEvent<TinselPickedUpDetail>).detail;
      if (!detail || typeof detail.id !== 'string') return;
      if (prefersReducedMotion) {
        clearReducedMotionTimer(detail.id);
        return;
      }
      if (!snowshovelGif || !snowshovelWalkPng) return;
      removePendingJobById(detail.id);
      crossZoneReactedIds.delete(detail.id);

      if (rageQuitCooldownRemaining > 0) return;

      for (const side of ['left', 'right'] as const) {
        const s = side === 'left' ? leftShoveler : rightShoveler;
        if (s.tinselJob?.id !== detail.id || s.rageExiting) continue;
        s.tinselHeld = true;
        const line = getShovelerTinselSnatchLine(tinselSnatchCount);
        tinselSnatchCount += 1;
        showShovelerBubble(side, line, false);
        const img = side === 'left' ? leftShovelerRef.current : rightShovelerRef.current;
        renderShoveler(
          img,
          s,
          s.phase === 'in' || s.phase === 'pause' || s.phase === 'out',
          side
        );
      }
    };

    const handleTinselDropped = (event: Event) => {
      const detail = (event as CustomEvent<TinselDroppedDetail>).detail;
      if (!detail || typeof detail.id !== 'string' || typeof detail.x !== 'number') return;
      if (prefersReducedMotion) {
        clearReducedMotionTimer(detail.id);
        if (detail.surface === 'ledge') {
          return;
        }
        const timerId = window.setTimeout(() => {
          reducedMotionCleanupTimers.delete(detail.id);
          emitTinselCleaned({ id: detail.id, side: detail.side });
        }, 1200);
        reducedMotionCleanupTimers.set(detail.id, timerId);
        return;
      }
      if (!snowshovelGif || !snowshovelWalkPng) return;

      const newSide: ShovelerSide = getTinselZone(detail.x, width);

      // Pieces draped onto DOM shelves stay decorative; just release any waiting floor shoveler
      if (detail.surface === 'ledge') {
        removePendingJobById(detail.id);
        clearPieceTracking(detail.id);
        for (const side of ['left', 'right'] as const) {
          const s = side === 'left' ? leftShoveler : rightShoveler;
          if (s.tinselJob?.id === detail.id) {
            s.tinselHeld = false;
            s.tinselJob = null;
            s.returningFromTinsel = true;
            s.phase = 'pause';
            s.pauseRemaining = 1.0;
            const img = side === 'left' ? leftShovelerRef.current : rightShovelerRef.current;
            renderShoveler(img, s, true, side);
          }
        }
        dispatchNextTinselJob();
        return;
      }

      // During rage-quit cooldown, keep newly dropped tinsel queued silently until cooldown ends
      if (rageQuitCooldownRemaining > 0) {
        if (!pieceOriginZone.has(detail.id)) {
          pieceOriginZone.set(detail.id, newSide);
        }
        pieceLastZone.set(detail.id, newSide);
        removePendingJobById(detail.id);
        pendingTinselJobs.push(detail);
        return;
      }

      const prevTrackedZone = pieceLastZone.get(detail.id);
      const hasPreviousDrop = prevTrackedZone !== undefined;
      if (!pieceOriginZone.has(detail.id)) {
        pieceOriginZone.set(detail.id, newSide);
      }
      const isCrossZoneFromPrev = hasPreviousDrop
        ? prevTrackedZone !== newSide
        : detail.side !== newSide;
      const isReturnToOrigin =
        isCrossZoneFromPrev &&
        pieceHadCrossZoneToss.has(detail.id) &&
        pieceOriginZone.get(detail.id) === newSide;

      const checkAndHandleCrossZoneToss = (): boolean /* true if rage-quit triggered */ => {
        if (!isCrossZoneFromPrev) return false;
        const result = recordTinselToss(tossTimestamps, Date.now());
        tossTimestamps = result.timestamps;
        if (result.triggered) {
          removePendingJobById(detail.id);
          pendingTinselJobs.push(detail);
          triggerRageQuit();
          return true;
        }
        pieceHadCrossZoneToss.add(detail.id);
        if (isReturnToOrigin) pieceReturnToOrigin.add(detail.id);
        else pieceReturnToOrigin.delete(detail.id);
        return false;
      };

      // If a shoveler is already out for this exact piece, turn them around or hand off across zones
      for (const side of ['left', 'right'] as const) {
        const s = side === 'left' ? leftShoveler : rightShoveler;
        if (s.tinselJob?.id !== detail.id) continue;
        const img = side === 'left' ? leftShovelerRef.current : rightShovelerRef.current;

        if (newSide === side) {
          s.tinselHeld = false;
          s.tinselJob = detail;
          s.targetX = clampTinselTargetX(side, detail.x, width);
          s.dir = s.targetX >= s.x ? 1 : -1;
          s.flip = s.dir === -1;
          s.phase = 'in';
          renderShoveler(img, s, true, side);
          return;
        }

        if (checkAndHandleCrossZoneToss()) {
          pieceLastZone.set(detail.id, newSide);
          return;
        }
        pieceLastZone.set(detail.id, newSide);

        // Dropped in the opposite zone: relieved ("Ha!") or justice served ("Justice!")
        s.tinselJob = null;
        s.tinselHeld = false;
        s.returningFromTinsel = true;
        s.phase = 'pause';
        s.pauseRemaining = 1.4;
        const happyLine = isReturnToOrigin
          ? getShovelerTinselJusticeLine(tinselJusticeCount++)
          : getShovelerTinselRelievedLine(tinselRelievedCount++);
        showShovelerBubble(side, happyLine, false);
        renderShoveler(img, s, true, side);

        removePendingJobById(detail.id);
        crossZoneReactedIds.delete(detail.id);
        const handoffJob: TinselDroppedDetail = { ...detail, handedOffFrom: side };
        pendingTinselJobs.push(handoffJob);

        // If the receiving shoveler is already visible (e.g. shoveling snow), let them react immediately
        const targetShoveler = newSide === 'left' ? leftShoveler : rightShoveler;
        const targetVisible =
          targetShoveler.phase === 'in' ||
          targetShoveler.phase === 'pause' ||
          targetShoveler.phase === 'out';
        if (targetVisible && !targetShoveler.rageExiting) {
          maybeShowCrossZoneReaction(newSide, handoffJob);
        }

        dispatchNextTinselJob();
        return;
      }

      if (checkAndHandleCrossZoneToss()) {
        pieceLastZone.set(detail.id, newSide);
        return;
      }
      pieceLastZone.set(detail.id, newSide);

      removePendingJobById(detail.id);
      crossZoneReactedIds.delete(detail.id);

      const zoneShoveler = newSide === 'left' ? leftShoveler : rightShoveler;
      const queuedJob: TinselDroppedDetail =
        hasPreviousDrop && isCrossZoneFromPrev
          ? { ...detail, handedOffFrom: prevTrackedZone }
          : detail;

      // If this zone's shoveler is busy clearing snow, keep going & grumble once (anti-spam)
      const isBusyShovelingSnow =
        (zoneShoveler.phase === 'in' ||
          zoneShoveler.phase === 'pause' ||
          zoneShoveler.phase === 'out') &&
        !zoneShoveler.tinselJob &&
        !zoneShoveler.returningFromTinsel &&
        !zoneShoveler.rageExiting;

      if (isBusyShovelingSnow) {
        if (isCrossZoneFromPrev) {
          maybeShowCrossZoneReaction(newSide, queuedJob);
          if (hasPreviousDrop && prevTrackedZone) {
            const other = prevTrackedZone === 'left' ? leftShoveler : rightShoveler;
            const otherVisible =
              other.phase === 'in' || other.phase === 'pause' || other.phase === 'out';
            if (otherVisible && !other.rageExiting) {
              const happyLine = isReturnToOrigin
                ? getShovelerTinselJusticeLine(tinselJusticeCount++)
                : getShovelerTinselRelievedLine(tinselRelievedCount++);
              showShovelerBubble(prevTrackedZone, happyLine, false);
            }
          }
        } else if (!busySnowSpokenIds.has(detail.id)) {
          const nowMs = performance.now();
          busySnowSpokenIds.add(detail.id);
          if (nowMs >= busySnowBubbleCooldownUntil[newSide]) {
            busySnowBubbleCooldownUntil[newSide] = nowMs + 2500;
            showShovelerBubble(
              newSide,
              getShovelerTinselBusySnowLine(tinselBusySnowCount++),
              false
            );
          }
        }
        pendingTinselJobs.push(queuedJob);
        return;
      }

      // If this zone's shoveler is walking toward a farther piece, sweep this closer on-the-way piece first
      if (
        zoneShoveler.phase === 'in' &&
        zoneShoveler.tinselJob &&
        !zoneShoveler.tinselHeld
      ) {
        const clampedNewX = clampTinselTargetX(newSide, detail.x, width);
        if (isTinselBetween(zoneShoveler.x, zoneShoveler.targetX, clampedNewX)) {
          pendingTinselJobs.push(zoneShoveler.tinselJob);
          zoneShoveler.tinselJob = queuedJob;
          zoneShoveler.targetX = clampedNewX;
          zoneShoveler.dir = clampedNewX >= zoneShoveler.x ? 1 : -1;
          zoneShoveler.flip = zoneShoveler.dir === -1;
          maybeShowCrossZoneReaction(newSide, queuedJob);
          const img = newSide === 'left' ? leftShovelerRef.current : rightShovelerRef.current;
          renderShoveler(img, zoneShoveler, true, newSide);
          return;
        }
      }

      pendingTinselJobs.push(queuedJob);
      dispatchNextTinselJob();
    };
    window.addEventListener(TINSEL_DROPPED_EVENT, handleTinselDropped);
    window.addEventListener(TINSEL_PICKED_UP_EVENT, handleTinselPickedUp);

    const setupShovelers = () => {
      shovelersStarted = true;
      updatePortalLimits();
      const leftLimit = portalLeftLimit;
      const rightLimit = portalRightLimit;

      const setupSide = (
        s: ShovelerState,
        margin: number,
        isLeft: boolean
      ) => {
        if (s.tinselJob || s.returningFromTinsel) {
          startedAnyShoveler = true;
          return;
        }
        if (margin < SHOVELER_MIN_MARGIN) {
          s.phase = 'done';
          return;
        }
        const spriteWidth = Math.min(
          SHOVELER_MAX_WIDTH,
          Math.max(26, margin * 0.72)
        );
        const gap = 4;
        const startX = isLeft ? -spriteWidth / 2 : width + spriteWidth / 2;
        const targetX = isLeft
          ? leftLimit - spriteWidth / 2 - gap
          : rightLimit + spriteWidth / 2 + gap;
        if (Math.abs(targetX - startX) < 12) {
          s.phase = 'done';
          return;
        }
        s.width = spriteWidth;
        s.startX = startX;
        s.x = startX;
        s.targetX = targetX;
        s.dir = isLeft ? 1 : -1;
        s.flip = !isLeft;
        s.userClearedAmount = 0;
        s.helpedThisCycle = false;
        s.pauseRemaining = 0;
        s.phase = 'in';
        startedAnyShoveler = true;
      };

      setupSide(leftShoveler, leftLimit, true);
      setupSide(rightShoveler, width - rightLimit, false);
      renderShoveler(
        leftShovelerRef.current,
        leftShoveler,
        leftShoveler.phase === 'in' || leftShoveler.phase === 'pause' || leftShoveler.phase === 'out',
        'left'
      );
      renderShoveler(
        rightShovelerRef.current,
        rightShoveler,
        rightShoveler.phase === 'in' || rightShoveler.phase === 'pause' || rightShoveler.phase === 'out',
        'right'
      );
    };

    const spawnShovelBurst = (
      s: ShovelerState,
      frontX: number,
      bankHeight: number
    ) => {
      if (bursts.length > 260) return;
      const facing = s.dir;
      const maxLife = 0.55 + Math.random() * 0.65;
      bursts.push({
        x: Math.max(
          0,
          Math.min(width, frontX + (Math.random() - 0.5) * 26)
        ),
        y: height - 4 - Math.random() * Math.min(28, Math.max(8, bankHeight + 6)),
        vx: facing * (55 + Math.random() * 80) + (Math.random() - 0.5) * 50,
        vy: -35 - Math.random() * 75,
        char: SNOW_CHARS[Math.floor(Math.random() * SNOW_CHARS.length)],
        fontSize: 8.5 + Math.random() * 3.5,
        alpha: 0.72 + Math.random() * 0.28,
        life: 0,
        maxLife,
        wobble: Math.random() * Math.PI * 2,
      });
    };

    const clearBankInFront = (s: ShovelerState, dt: number) => {
      if (s.phase !== 'in' && s.phase !== 'out') return;
      const facing: 1 | -1 = s.dir;
      const frontX = s.x + facing * s.width * 0.3;
      const reach = s.width * 0.55;
      const startBin = Math.max(0, Math.floor((frontX - reach) / BANK_STEP));
      const endBin = Math.min(bankBins - 1, Math.ceil((frontX + reach) / BANK_STEP));
      const bankHeightAtFront = getBankHeight(bankBinAt(frontX));
      let removedTotal = 0;

      for (let i = startBin; i <= endBin; i++) {
        const binX = i * BANK_STEP;
        // Keep the snow under the central site panel untouched
        if (binX > portalLeftLimit - 1 && binX < portalRightLimit + 1) continue;
        const dist = Math.abs(binX - frontX);
        if (dist > reach) continue;
        const falloff = 0.45 + 0.55 * (1 - dist / reach);
        const current = getBankHeight(i);
        if (current <= 0.3) continue;
        const remove = Math.min(current, 18 * dt * falloff);
        bankRemoved[i] += remove;
        removedTotal += remove;
      }

      if (removedTotal > 0.01) {
        shovelBurstAccum += removedTotal;
        while (shovelBurstAccum >= 4.5) {
          shovelBurstAccum -= 4.5;
          spawnShovelBurst(s, frontX, bankHeightAtFront);
        }
      }
    };

    const isSideZoneCleared = (side: ShovelerSide): boolean => {
      let hasAnyBin = false;
      for (let i = 0; i < bankBins; i++) {
        const binX = i * BANK_STEP;
        const inZone =
          side === 'left'
            ? binX <= portalLeftLimit - 1
            : binX >= portalRightLimit + 1;
        if (!inZone) continue;
        hasAnyBin = true;
        if (getBankHeight(i) > 0.5) return false;
      }
      return hasAnyBin;
    };

    const showShovelerBubble = (
      side: ShovelerSide,
      text: string,
      hideOther = true
    ) => {
      const s = side === 'left' ? leftShoveler : rightShoveler;
      const img = side === 'left' ? leftShovelerRef.current : rightShovelerRef.current;
      activeBubbles[side] = {
        text,
        expiresAt: performance.now() + SHOVELER_BUBBLE_DURATION_MS,
      };
      if (hideOther) {
        const other: ShovelerSide = side === 'left' ? 'right' : 'left';
        activeBubbles[other] = null;
        hideBubble(other);
      }
      if (img) {
        updateBubblePosition(side, img, s, true);
      }
    };

    const maybeTriggerHelped = (side: ShovelerSide, s: ShovelerState) => {
      if (s.phase !== 'in' || s.helpedThisCycle) return;
      if (s.userClearedAmount < 1.5) return;
      if (!isSideZoneCleared(side)) return;

      s.helpedThisCycle = true;
      s.phase = 'pause';
      s.pauseRemaining = SHOVELER_HELPED_PAUSE_SECONDS;
      const line = getShovelerThankYouLine(helpedCountInCycle);
      helpedCountInCycle += 1;
      showShovelerBubble(side, line);
    };

    const updateShoveler = (
      s: ShovelerState,
      img: HTMLImageElement | null,
      dt: number,
      side: ShovelerSide
    ) => {
      if (s.tinselHeld) {
        renderShoveler(
          img,
          s,
          s.phase === 'in' || s.phase === 'pause' || s.phase === 'out',
          side
        );
        return;
      }
      if (s.phase === 'pause') {
        s.pauseRemaining -= dt;
        if (s.pauseRemaining <= 0) {
          if (s.returningFromTinsel && assignNextZoneTinselJob(side, s)) {
            return;
          }
          s.phase = 'out';
          s.targetX = s.startX;
          const exitDir: 1 | -1 = side === 'left' ? -1 : 1;
          s.dir = exitDir;
          s.flip = exitDir === -1;
        }
      } else if (s.phase === 'in' || s.phase === 'out') {
        const step = SHOVELER_SPEED * dt;
        if (s.dir === 1) s.x = Math.min(s.targetX, s.x + step);
        else s.x = Math.max(s.targetX, s.x - step);

        if (!s.tinselJob && !s.returningFromTinsel && !s.rageExiting) {
          clearBankInFront(s, dt);
        }

        if (s.phase === 'in' && !s.tinselJob && !s.rageExiting) {
          maybeTriggerHelped(side, s);
        }

        if (s.phase === 'in' || s.phase === 'out') {
          const reached =
            s.dir === 1 ? s.x >= s.targetX - 0.01 : s.x <= s.targetX + 0.01;
          if (reached) {
            if (s.phase === 'in' && s.tinselJob) {
              const sweptJob = s.tinselJob;
              s.tinselJob = null;
              s.returningFromTinsel = true;
              clearPieceTracking(sweptJob.id);
              emitTinselCleaned({ id: sweptJob.id, side: sweptJob.side });
              for (let i = 0; i < 6; i++) {
                spawnShovelBurst(s, sweptJob.x, 8);
              }
              const line = getShovelerTinselCleanLine(tinselCleanedCount, sweptJob.kind);
              tinselCleanedCount += 1;
              showShovelerBubble(side, line);
              s.phase = 'pause';
              s.pauseRemaining = hasPendingZoneJob(side)
                ? 0.9
                : SHOVELER_HELPED_PAUSE_SECONDS;
            } else if (s.phase === 'in') {
              s.phase = 'out';
              s.targetX = s.startX;
              s.dir = s.dir === 1 ? -1 : 1;
              s.flip = s.dir === -1;
            } else if (s.rageExiting) {
              s.rageExiting = false;
              s.phase = shovelersStarted ? 'done' : 'idle';
            } else {
              s.phase = s.returningFromTinsel && !shovelersStarted ? 'idle' : 'done';
              s.returningFromTinsel = false;
            }
          }
        }
      }
      renderShoveler(
        img,
        s,
        s.phase === 'in' || s.phase === 'pause' || s.phase === 'out',
        side
      );
    };

    const handleShovelerClick = (side: ShovelerSide) => {
      const s = side === 'left' ? leftShoveler : rightShoveler;
      const img = side === 'left' ? leftShovelerRef.current : rightShovelerRef.current;
      // Keep the thank-you bubble readable during the pre-turnaround pause,
      // and don't override reaction bubbles while holding tinsel or rage-exiting
      if (!img || s.tinselHeld || s.rageExiting || (s.phase !== 'in' && s.phase !== 'out')) return;

      const result = nextShovelerLine(dialogueState, side);
      dialogueState = result.nextState;
      showShovelerBubble(side, result.text);

      const frontX = s.x + s.dir * s.width * 0.25;
      const bankH = getBankHeight(bankBinAt(frontX));
      for (let i = 0; i < 5; i++) {
        spawnShovelBurst(s, frontX, Math.max(10, bankH));
      }
    };

    const handleLeftShovelerClick = () => handleShovelerClick('left');
    const handleRightShovelerClick = () => handleShovelerClick('right');
    const leftImgEl = leftShovelerRef.current;
    const rightImgEl = rightShovelerRef.current;
    leftImgEl?.addEventListener('click', handleLeftShovelerClick);
    rightImgEl?.addEventListener('click', handleRightShovelerClick);

    // Pointer brush / shake-off handler
    let lastPointerX: number | null = null;
    let lastPointerY: number | null = null;
    let lastPointerTime = performance.now();

    const brushAt = (
      px: number,
      py: number,
      vx: number,
      vy: number,
      radiusScale = 1,
      powerScale = 1,
      isDuster = false
    ) => {
      const speed = Math.min(900, Math.hypot(vx, vy));
      const swipePower = Math.max(0.45, Math.min(1.6, speed / 260)) * powerScale;
      const dusterPower = Math.max(0.85, Math.min(2.5, speed / 145)) * powerScale;
      // Feather-duster tinsel reaches wider & deeper around shelves and wipes snow like light dust
      const brushRadiusPx = isDuster
        ? (24 + Math.min(10, dusterPower * 4.2)) * radiusScale
        : (10 + Math.min(4, swipePower * 2.5)) * radiusScale;
      const ledgeMarginX = isDuster ? 16 : 8;
      const ledgeAboveY = isDuster ? 24 : 16;
      const ledgeBelowY = isDuster ? 16 : 8;

      for (const ledge of ledges) {
        const r = ledge.rect;
        if (r.width < 28 || r.bottom < -40 || r.top > height + 40) continue;

        // Interactive band around top edge of element
        if (px < r.left - ledgeMarginX || px > r.right + ledgeMarginX) continue;
        if (py < r.top - ledgeAboveY || py > r.top + ledgeBelowY) continue;

        const binCount = ledge.heights.length;
        const centerBin = (px - r.left) / ledge.binSize;
        const radiusBins = brushRadiusPx / ledge.binSize;

        let displacedTotal = 0;

        for (let i = 0; i < binCount; i++) {
          const dist = Math.abs(i - centerBin);
          if (dist > radiusBins) continue;
          const current = ledge.heights[i];
          if (current <= 0.35) continue;

          const falloff = Math.cos((dist / radiusBins) * (Math.PI / 2));
          const remove = isDuster
            ? Math.min(current, (5.8 + dusterPower * 9.5) * Math.max(0.45, falloff))
            : Math.min(current, (2.2 + swipePower * 3.8) * falloff);
          ledge.heights[i] = Math.max(0, current - remove);
          displacedTotal += remove;

          // Slight snow slumping onto adjacent outer ridge for finger brush; feather duster flicks dust airborne
          if (!isDuster && dist > radiusBins * 0.6 && i > 0 && i < binCount - 1) {
            const side = i < centerBin ? -1 : 1;
            const neighbor = i + side;
            if (ledge.heights[neighbor] < ledge.maxHeight * 1.15) {
              ledge.heights[neighbor] += remove * 0.14;
            }
          }
        }

        if (displacedTotal > 0.25) {
          ledge.cooldown = isDuster ? 4.2 : 3.2;
          const spawnCount = Math.min(
            isDuster ? 22 : 18,
            Math.max(3, Math.round(displacedTotal * (isDuster ? 1.35 : 1.15)))
          );
          for (let p = 0; p < spawnCount; p++) {
            if (bursts.length > 400) break;
            const spreadX = (Math.random() - 0.5) * brushRadiusPx * 1.2;
            const dirVx = Math.max(-180, Math.min(180, vx * 0.22)) + (Math.random() - 0.5) * 95;
            const dirVy = -20 - Math.random() * 68 + Math.min(60, Math.max(-40, vy * 0.15));
            bursts.push({
              x: Math.max(r.left, Math.min(r.right, px + spreadX)),
              y: r.top - 1 - Math.random() * 5,
              vx: dirVx,
              vy: dirVy,
              char: SNOW_CHARS[p % SNOW_CHARS.length],
              fontSize: 8.5 + Math.random() * 3.5,
              alpha: 0.72 + Math.random() * 0.28,
              life: 0,
              maxLife: 1,
              wobble: Math.random() * Math.PI * 2,
            });
          }
        }
      }

      // Allow brushing the bottom snowbank:
      // - center (under portal): always brushable with heavy-snow resistance
      // - left/right sides: brushable only while that side's shoveler is actively entering
      if (py >= height - 48) {
        const bankPowerScale = isDuster ? 0.55 * powerScale : powerScale;
        const bankSwipePower = Math.max(0.45, Math.min(1.6, speed / 260)) * bankPowerScale;
        const bankBrushRadius = (14 + Math.min(4, bankSwipePower * 2.5)) * radiusScale;
        const startBin = Math.max(0, Math.floor((px - bankBrushRadius) / BANK_STEP));
        const endBin = Math.min(bankBins - 1, Math.ceil((px + bankBrushRadius) / BANK_STEP));
        let clearedLeft = 0;
        let clearedRight = 0;
        let clearedCenter = 0;
        let avgDepthRatio = 0;
        let hitBins = 0;

        for (let i = startBin; i <= endBin; i++) {
          const binX = i * BANK_STEP;
          let targetSide: ShovelerSide | 'center' | null = null;
          if (binX <= portalLeftLimit - 1) {
            if (leftShoveler.phase === 'in') targetSide = 'left';
          } else if (binX >= portalRightLimit + 1) {
            if (rightShoveler.phase === 'in') targetSide = 'right';
          } else {
            targetSide = 'center';
          }
          if (!targetSide) continue;

          const dist = Math.abs(binX - px);
          if (dist > bankBrushRadius) continue;
          const current = getBankHeight(i);
          if (current <= 0.1) continue;

          const maxBinHeight = Math.max(1, bankHeights[i] + bankAdds[i]);
          const depthRatio = Math.max(0, Math.min(1, current / maxBinHeight));
          // Packed deep snow resists brushing so it takes multiple passes to carve through
          const resistance = 1 - depthRatio * 0.68;
          const falloff = Math.cos((dist / bankBrushRadius) * (Math.PI / 2));
          const basePower =
            targetSide === 'center' ? 3.2 + bankSwipePower * 4.0 : 4.5 + bankSwipePower * 6.5;
          const remove = Math.min(
            current,
            basePower * Math.max(0.35, falloff) * Math.max(0.28, resistance)
          );
          bankRemoved[i] += remove;
          avgDepthRatio += depthRatio;
          hitBins += 1;

          if (targetSide === 'left') {
            leftShoveler.userClearedAmount += remove;
            clearedLeft += remove;
          } else if (targetSide === 'right') {
            rightShoveler.userClearedAmount += remove;
            clearedRight += remove;
          } else {
            centerUserClearedAmount += remove;
            clearedCenter += remove;
            bankUserBrushed[i] = true;
            // Keep freshly cleared center tunnel open long enough to read the message
            bankBrushCooldown[i] = centerEverFullyGrown ? 18 : 6;
          }
        }

        const totalBankCleared = clearedLeft + clearedRight + clearedCenter;
        if (totalBankCleared > 0.2 && bursts.length <= 400) {
          const heaviness = hitBins > 0 ? avgDepthRatio / hitBins : 0;
          const spawnCount = Math.min(10, Math.max(2, Math.round(totalBankCleared * 0.55)));
          for (let p = 0; p < spawnCount; p++) {
            if (bursts.length > 400) break;
            bursts.push({
              x: Math.max(0, Math.min(width, px + (Math.random() - 0.5) * bankBrushRadius)),
              y: Math.min(height - 2, Math.max(height - 32, py + (Math.random() - 0.5) * 6)),
              vx:
                (Math.max(-160, Math.min(160, vx * 0.2)) + (Math.random() - 0.5) * 80) *
                (1 - heaviness * 0.45),
              vy: (-35 - Math.random() * 65) * (1 - heaviness * 0.4),
              char: SNOW_CHARS[p % SNOW_CHARS.length],
              fontSize: 8.5 + Math.random() * 3.5 + heaviness * 1.5,
              alpha: 0.72 + Math.random() * 0.28,
              life: 0,
              maxLife: 1,
              wobble: Math.random() * Math.PI * 2,
            });
          }
        }

        if (clearedLeft > 0) maybeTriggerHelped('left', leftShoveler);
        if (clearedRight > 0) maybeTriggerHelped('right', rightShoveler);
      }
    };

    const blowFlakes = (
      flakes: BgFlake[],
      px: number,
      py: number,
      vx: number,
      vy: number,
      radius = 105,
      strength = 1
    ) => {
      const speed = Math.min(1200, Math.hypot(vx, vy));
      const windX = Math.max(-650, Math.min(650, vx * 0.5)) * strength;
      const windY = Math.max(-420, Math.min(420, vy * 0.32)) * strength;

      for (const f of flakes) {
        const dx = f.x - px;
        const dy = f.y - py;
        const dist = Math.hypot(dx, dy);
        if (dist > radius) continue;

        const falloff = 1 - dist / radius;
        const nx = dist > 0.001 ? dx / dist : 0;
        const ny = dist > 0.001 ? dy / dist : 0;
        const burst = (38 + speed * 0.2) * falloff * strength;

        f.pushX += nx * burst + windX * falloff * 0.45;
        f.pushY += ny * burst + windY * falloff * 0.4;

        const pushMag = Math.hypot(f.pushX, f.pushY);
        if (pushMag > 340) {
          const scale = 340 / pushMag;
          f.pushX *= scale;
          f.pushY *= scale;
        }
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (pausedRef.current) return;
      const now = performance.now();
      const dt = Math.max(0.008, (now - lastPointerTime) / 1000);
      const vx = lastPointerX === null ? 0 : (e.clientX - lastPointerX) / dt;
      const vy = lastPointerY === null ? 0 : (e.clientY - lastPointerY) / dt;

      if (!prefersReducedMotion) {
        const cvx = Math.max(-900, Math.min(900, vx));
        const cvy = Math.max(-900, Math.min(900, vy));
        if (lastPointerX !== null && lastPointerY !== null) {
          const dx = e.clientX - lastPointerX;
          const dy = e.clientY - lastPointerY;
          const dist = Math.hypot(dx, dy);
          const steps = Math.min(10, Math.max(1, Math.ceil(dist / 10)));
          for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            brushAt(lastPointerX + dx * t, lastPointerY + dy * t, cvx, cvy);
          }
        } else {
          brushAt(e.clientX, e.clientY, cvx, cvy);
        }
        blowFlakes(bgFlakes, e.clientX, e.clientY, vx, vy);
        blowFlakes(fgWisps, e.clientX, e.clientY, vx, vy);
      }

      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      lastPointerTime = now;
    };

    const handleScroll = () => {
      // The shelf canvas is document-absolute and scrolls natively with the DOM.
      // Only refresh viewport-space rects used for pointer hit-testing; avoid
      // re-measuring/redrawing on scroll so drifts never lag behind shelves.
      updateLedgeViewportRects();
    };

    const handleResize = () => {
      const prevWidth = width;
      resizeCanvases();
      syncLedges();
      updatePortalLimits();
      if (shouldResetSnowCycleOnResize(prevWidth, width)) {
        resetBankForFreshCycle();
      }
      if (prefersReducedMotion && !pausedRef.current) {
        drawStaticReducedMotion();
      }
    };

    const handleShelfSnowClear = (event: Event) => {
      const detail = (event as CustomEvent<TinselShelfSnowClearDetail>).detail;
      if (!detail?.ledgeId) return;
      for (const ledge of ledges) {
        if (ledge.el.dataset.snowLedge !== detail.ledgeId) continue;
        const r = ledge.rect;
        const hs = ledge.heights;
        let clearedAny = 0;
        for (let i = 0; i < hs.length; i++) {
          if (hs[i] > 0.25) {
            clearedAny += hs[i];
          }
          hs[i] = 0;
        }
        ledge.cooldown = 4.5;
        if (clearedAny > 0.5 && !prefersReducedMotion && bursts.length < 360) {
          const spawnCount = Math.min(24, Math.max(6, Math.round(clearedAny * 0.25)));
          for (let p = 0; p < spawnCount; p++) {
            if (bursts.length >= 400) break;
            const px = r.left + Math.random() * Math.max(20, r.width);
            bursts.push({
              x: px,
              y: r.top - 1 - Math.random() * 4,
              vx: (Math.random() - 0.5) * 145,
              vy: -28 - Math.random() * 72,
              char: SNOW_CHARS[p % SNOW_CHARS.length],
              fontSize: 8.5 + Math.random() * 3.5,
              alpha: 0.72 + Math.random() * 0.28,
              life: 0,
              maxLife: 1,
              wobble: Math.random() * Math.PI * 2,
            });
          }
        }
      }
      if (prefersReducedMotion && !pausedRef.current) {
        redrawShelfDrifts();
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleResize);
    window.addEventListener(TINSEL_SHELF_SNOW_CLEAR_EVENT, handleShelfSnowClear);

    // Watch for view/tab switches adding or removing [data-snow-ledge] elements
    let syncTimer: number | null = null;
    const mutationObserver = new MutationObserver(() => {
      if (syncTimer !== null) return;
      syncTimer = window.setTimeout(() => {
        syncTimer = null;
        syncLedges();
      }, 60);
    });
    mutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });

    const drawDrift = (
      ctx: CanvasRenderingContext2D,
      ledge: LedgeDrift,
      originLeft: number,
      originTop: number
    ) => {
      const widthPx = ledge.rect.width;
      if (widthPx < 28) return;

      const hs = ledge.heights;
      const n = hs.length;
      if (n < 3) return;

      const hasVisibleSnow = hs.some((h) => h > 0.3);
      if (!hasVisibleSnow) return;

      const x0 = ledge.docLeft - originLeft - 1;
      const yBase = ledge.docTop - originTop + 2; // hug the top border seam cleanly
      const stepX = (widthPx + 2) / (n - 1);

      const buildDriftPath = (offsetY: number) => {
        ctx.beginPath();
        ctx.moveTo(x0, yBase + 1.5 + offsetY);
        for (let i = 0; i < n; i++) {
          const px = x0 + i * stepX;
          const py = yBase - hs[i] + offsetY;
          if (i === 0) {
            ctx.lineTo(px, py);
          } else {
            const prevX = x0 + (i - 1) * stepX;
            const prevY = yBase - hs[i - 1] + offsetY;
            const midX = (prevX + px) * 0.5;
            const midY = (prevY + py) * 0.5;
            ctx.quadraticCurveTo(prevX, prevY, midX, midY);
          }
        }
        ctx.lineTo(x0 + (n - 1) * stepX, yBase + 1.5 + offsetY);
        ctx.closePath();
      };

      // Fast, zero-blur layered contact shadow
      ctx.save();
      buildDriftPath(1.6);
      ctx.fillStyle = 'rgba(16, 40, 72, 0.2)';
      ctx.fill();

      // Soft top-to-bottom snow shading
      buildDriftPath(0);
      const grad = ctx.createLinearGradient(0, yBase - ledge.maxHeight - 2, 0, yBase + 2);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
      grad.addColorStop(0.68, 'rgba(241, 247, 253, 0.95)');
      grad.addColorStop(1, 'rgba(202, 220, 240, 0.92)');
      ctx.fillStyle = grad;
      ctx.fill();

      // Delicate bottom rim sheen so drift reads cleanly on white/light bars too
      ctx.strokeStyle = 'rgba(145, 174, 210, 0.42)';
      ctx.lineWidth = 0.8;
      ctx.stroke();

      // Crisp specular white ridge line across top edge
      ctx.beginPath();
      for (let i = 1; i < n - 1; i++) {
        const px = x0 + i * stepX;
        const py = yBase - hs[i] + 0.7;
        if (i === 1) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      ctx.restore();
    };

    const redrawShelfDrifts = () => {
      const canvas = shelfCanvasRef.current;
      if (!canvas || shelfCanvasCssWidth <= 0 || shelfCanvasCssHeight <= 0) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, shelfCanvasCssWidth, shelfCanvasCssHeight);
      for (const ledge of ledges) {
        drawDrift(ctx, ledge, shelfCanvasLeft, shelfCanvasTop);
      }
    };

    const drawStaticReducedMotion = () => {
      bgCtx.clearRect(0, 0, width, height);
      for (const f of bgFlakes) {
        drawSnowGlyph(bgCtx, f.char, f.x, f.y, f.fontSize, f.alpha * 0.55);
      }
      drawBottomBank(bgCtx, true);
      fgCtx.clearRect(0, 0, width, height);
      redrawShelfDrifts();
    };

    if (prefersReducedMotion) {
      if (!pausedRef.current) {
        drawStaticReducedMotion();
      }
      resumeLoopRef.current = () => {
        updateLedgeRects();
        drawStaticReducedMotion();
      };
      const handleReducedScroll = () => {
        if (pausedRef.current) return;
        updateLedgeRects();
        drawStaticReducedMotion();
      };
      window.addEventListener('scroll', handleReducedScroll, { passive: true });
      return () => {
        resumeLoopRef.current = null;
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('scroll', handleScroll);
        window.removeEventListener('scroll', handleReducedScroll);
        window.removeEventListener('resize', handleResize);
        window.removeEventListener(TINSEL_DROPPED_EVENT, handleTinselDropped);
        window.removeEventListener(TINSEL_PICKED_UP_EVENT, handleTinselPickedUp);
        window.removeEventListener(TINSEL_SHELF_SNOW_CLEAR_EVENT, handleShelfSnowClear);
        for (const timerId of reducedMotionCleanupTimers.values()) {
          window.clearTimeout(timerId);
        }
        reducedMotionCleanupTimers.clear();
        leftImgEl?.removeEventListener('click', handleLeftShovelerClick);
        rightImgEl?.removeEventListener('click', handleRightShovelerClick);
        mutationObserver.disconnect();
        if (syncTimer !== null) window.clearTimeout(syncTimer);
      };
    }

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let frameCount = 0;

    const tick = (now: number) => {
      if (pausedRef.current) {
        rafId = 0;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;
      frameCount += 1;

      // Refresh DOM rects periodically so dynamic content height changes stay aligned
      if (frameCount % 30 === 0) {
        updateLedgeRects();
      }

      const pushDecay = Math.exp(-2.4 * dt);

      if (rageQuitCooldownRemaining > 0) {
        rageQuitCooldownRemaining = Math.max(0, rageQuitCooldownRemaining - dt);
      }

      const timerPausedForTinsel = shouldPauseShovelerTimer({
        leftHasTinselJob: Boolean(leftShoveler.tinselJob),
        rightHasTinselJob: Boolean(rightShoveler.tinselJob),
        leftReturningFromTinsel: leftShoveler.returningFromTinsel,
        rightReturningFromTinsel: rightShoveler.returningFromTinsel,
        pendingJobsCount: pendingTinselJobs.length,
        rageQuitCooldownActive:
          rageQuitCooldownRemaining > 0 ||
          leftShoveler.rageExiting ||
          rightShoveler.rageExiting,
      });

      if (!timerPausedForTinsel) {
        if (bankPauseRemaining > 0) {
          bankPauseRemaining = Math.max(0, bankPauseRemaining - dt);
        } else {
          bankCycleElapsed += dt;
        }
      }

      for (let i = 0; i < bankBins; i++) {
        if (bankBrushCooldown[i] > 0) {
          bankBrushCooldown[i] = Math.max(0, bankBrushCooldown[i] - dt);
        }
      }

      // Regrow only the snow that was cleared:
      // untouched bins share the exact 60s curve; user-brushed center bins regrow smoothly
      // at the same rate after cooldown instead of snapping back up in a single frame.
      const fillInProgress =
        !timerPausedForTinsel &&
        bankPauseRemaining <= 0 &&
        bankCycleElapsed > 0 &&
        bankCycleElapsed < SNOW_BANK_FILL_SECONDS;
      const p = fillInProgress ? Math.min(1, bankCycleElapsed / SNOW_BANK_FILL_SECONDS) : 1;
      const fill = 1 - Math.pow(1 - p, 3);
      for (let i = 0; i < bankBins; i++) {
        if (bankUserBrushed[i]) {
          if (bankBrushCooldown[i] > 0 || bankPauseRemaining > 0 || timerPausedForTinsel) continue;
          const growPerSec = bankHeights[i] / SNOW_BANK_FILL_SECONDS;
          bankRemoved[i] = Math.max(0, bankRemoved[i] - growPerSec * dt);
          if (bankRemoved[i] <= 0.01) {
            bankRemoved[i] = 0;
            bankUserBrushed[i] = false;
          }
        } else if (fillInProgress) {
          bankRemoved[i] = bankRefillStart[i] * (1 - fill);
        }
      }

      if (!centerEverFullyGrown && isCenterSnowFull()) {
        centerEverFullyGrown = true;
      }

      if (
        !shovelersStarted &&
        !timerPausedForTinsel &&
        bankPauseRemaining <= 0 &&
        bankCycleElapsed >= SHOVELER_DELAY_SECONDS
      ) {
        setupShovelers();
      }
      dispatchNextTinselJob();
      updateShoveler(leftShoveler, leftShovelerRef.current, dt, 'left');
      updateShoveler(rightShoveler, rightShovelerRef.current, dt, 'right');

      const bothShovelersDone =
        leftShoveler.phase === 'done' && rightShoveler.phase === 'done';
      if (shovelersStarted && startedAnyShoveler && bothShovelersDone) {
        // Cycle complete: keep uncleared snow in place, refill only cleared areas.
        bankRefillStart = [...bankRemoved];
        bankCycleElapsed = 0;
        bankPauseRemaining = SNOW_CYCLE_PAUSE_SECONDS;
        shovelersStarted = false;
        startedAnyShoveler = false;
        helpedCountInCycle = 0;
        shovelBurstAccum = 0;
        leftShoveler.phase = 'idle';
        leftShoveler.userClearedAmount = 0;
        leftShoveler.helpedThisCycle = false;
        leftShoveler.pauseRemaining = 0;
        rightShoveler.phase = 'idle';
        rightShoveler.userClearedAmount = 0;
        rightShoveler.helpedThisCycle = false;
        rightShoveler.pauseRemaining = 0;
        renderShoveler(leftShovelerRef.current, leftShoveler, false, 'left');
        renderShoveler(rightShovelerRef.current, rightShoveler, false, 'right');
      }

      // Moving detached tinsel pieces & peeling tails blow falling snow and feather-dust ledges
      const tinselMotionPoints = getTinselMotionPoints();
      for (let i = 0; i < tinselMotionPoints.length; i++) {
        const pt = tinselMotionPoints[i];
        blowFlakes(bgFlakes, pt.x, pt.y, pt.vx, pt.vy, 78, 0.6);
        blowFlakes(fgWisps, pt.x, pt.y, pt.vx, pt.vy, 78, 0.6);
        brushAt(pt.x, pt.y, pt.vx, pt.vy, 1, 1, Boolean(pt.duster));
      }

      // 1. Background snow canvas (behind main portal)
      bgCtx.clearRect(0, 0, width, height);
      for (const f of bgFlakes) {
        const sway = Math.sin(elapsed * f.swaySpeed + f.phase) * f.swayAmp;
        f.x += (f.vxBase + sway * 0.14 + f.pushX) * dt;
        f.y += (f.vy + f.pushY) * dt;
        f.pushX *= pushDecay;
        f.pushY *= pushDecay;

        if (f.x < -12) f.x = width + 10;
        if (f.x > width + 12) f.x = -10;

        const bankBin = bankBinAt(f.x);
        const bankHeight = getBankHeight(bankBin);
        const bankTop = height - bankHeight;

        if (f.pushY >= -20 && f.y >= bankTop) {
          // Snow settles softly into the bottom drift (unless paused or freshly brushed)
          if (bankPauseRemaining <= 0 && bankBrushCooldown[bankBin] <= 0) {
            bankAdds[bankBin] = Math.min(14, bankAdds[bankBin] + 0.14);
          }
          f.y = -8;
          f.x = Math.random() * width;
          f.pushX = 0;
          f.pushY = 0;
        } else if (f.y > height + 10 || f.y < -45) {
          f.y = f.y < -45 ? height + 8 : -8;
          f.x = Math.random() * width;
          f.pushX = 0;
          f.pushY = 0;
        }

        drawSnowGlyph(bgCtx, f.char, f.x, f.y, f.fontSize, f.alpha);
      }

      // Draw revealed New Year message behind the center snowbank once snow has grown full
      drawCenterNewYearReveal(bgCtx);

      // Bottom snowbank drawn on the background layer behind the site panel
      drawBottomBank(bgCtx);

      // 2. Fixed foreground layer: ambient wisps + brush-off burst particles
      fgCtx.clearRect(0, 0, width, height);

      // Slowly regrow shelf snowdrifts after being brushed off (unless covered by shelf tinsel)
      const coveredLedges = getTinselCoveredLedgeIds();
      let totalSnow = 0;
      for (const ledge of ledges) {
        const ledgeId = ledge.el.dataset.snowLedge || '';
        const hs = ledge.heights;
        if (ledgeId && coveredLedges.has(ledgeId)) {
          ledge.cooldown = Math.max(ledge.cooldown, 1.5);
          for (let i = 0; i < hs.length; i++) {
            if (hs[i] > 0) {
              hs[i] = Math.max(0, hs[i] - 18 * dt);
            }
          }
          continue;
        }
        if (ledge.cooldown > 0) {
          ledge.cooldown = Math.max(0, ledge.cooldown - dt);
        }
        const growRate = ledge.cooldown > 0 ? 0.06 : 0.42;
        for (let i = 0; i < hs.length; i++) {
          const target = ledge.targets[i];
          if (hs[i] < target) {
            hs[i] = Math.min(target, hs[i] + growRate * dt * ledge.edgeMask[i]);
          } else if (hs[i] > target + 0.05) {
            // Gently settle snow bumped onto neighbor ridges
            hs[i] = Math.max(target, hs[i] - 0.55 * dt);
          }
          totalSnow += hs[i];
        }
      }

      // Shelf drifts live on a document-absolute canvas (scroll-locked to DOM shelves)
      redrawShelfDrifts();

      // Subtle foreground ambient wisps
      for (const w of fgWisps) {
        const sway = Math.sin(elapsed * w.swaySpeed + w.phase) * w.swayAmp;
        w.x += (w.vxBase + sway * 0.16 + w.pushX) * dt;
        w.y += (w.vy + w.pushY) * dt;
        w.pushX *= pushDecay;
        w.pushY *= pushDecay;
        if (w.y > height + 8 || w.y < -45) {
          w.y = w.y < -45 ? height + 6 : -6;
          w.x = Math.random() * width;
          w.pushX = 0;
          w.pushY = 0;
        }
        if (w.x > width + 8) w.x = -6;
        if (w.x < -8) w.x = width + 6;

        drawSnowGlyph(fgCtx, w.char, w.x, w.y, w.fontSize, w.alpha);
      }

      // Brush-off falling snow bursts (never fade out — fly until leaving viewport)
      for (let i = bursts.length - 1; i >= 0; i--) {
        const p = bursts[i];
        p.vy += 175 * dt; // soft snow gravity
        p.vx *= 1 - 1.45 * dt; // air drag
        p.x += (p.vx + Math.sin(elapsed * 5 + p.wobble) * 14) * dt;
        p.y += p.vy * dt;

        if (p.y > height + 24 || p.x < -30 || p.x > width + 30) {
          bursts.splice(i, 1);
          continue;
        }

        drawSnowGlyph(fgCtx, p.char, p.x, p.y, p.fontSize, p.alpha);
      }

      if (frameCount % 20 === 0) {
        fgCanvas.dataset.snowTotal = String(Math.round(totalSnow));
      }

      rafId = window.requestAnimationFrame(tick);
    };

    resumeLoopRef.current = () => {
      updateLedgeRects();
      lastTime = performance.now();
      if (!rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    if (!pausedRef.current) {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      resumeLoopRef.current = null;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener(TINSEL_DROPPED_EVENT, handleTinselDropped);
      window.removeEventListener(TINSEL_PICKED_UP_EVENT, handleTinselPickedUp);
      window.removeEventListener(TINSEL_SHELF_SNOW_CLEAR_EVENT, handleShelfSnowClear);
      leftImgEl?.removeEventListener('click', handleLeftShovelerClick);
      rightImgEl?.removeEventListener('click', handleRightShovelerClick);
      mutationObserver.disconnect();
      if (syncTimer !== null) window.clearTimeout(syncTimer);
    };
  }, [active]);

  if (!active) return null;

  return (
    <div aria-hidden="true" className={paused ? 'hidden' : undefined}>
      <canvas
        ref={bgCanvasRef}
        aria-hidden="true"
        data-snow-layer="background"
        className="pointer-events-none fixed inset-0 z-0"
      />
      <canvas
        ref={fgCanvasRef}
        aria-hidden="true"
        data-snow-layer="drifts"
        className="pointer-events-none fixed inset-0 z-[15]"
      />
      {typeof document !== 'undefined' &&
        createPortal(
          <canvas
            ref={shelfCanvasRef}
            aria-hidden="true"
            data-snow-layer="shelf-drifts"
            data-testid="snow-shelf-drifts-canvas"
            className={`pointer-events-none absolute top-0 left-0 z-[14] ${
              paused ? 'hidden' : ''
            }`}
          />,
          document.body
        )}
      {snowshovelGif && snowshovelWalkPng && (
        <>
          <img
            ref={leftShovelerRef}
            src={snowshovelGif}
            alt="Snow shoveler"
            draggable={false}
            data-testid="snow-shoveler-left"
            className="pointer-events-none fixed bottom-0 left-0 z-[2] h-auto select-none opacity-0"
          />
          <img
            ref={rightShovelerRef}
            src={snowshovelGif}
            alt="Snow shoveler"
            draggable={false}
            data-testid="snow-shoveler-right"
            className="pointer-events-none fixed bottom-0 left-0 z-[2] h-auto select-none opacity-0"
          />
          <div
            ref={leftBubbleRef}
            role="status"
            aria-live="polite"
            data-testid="snow-shoveler-bubble-left"
            className="pointer-events-none invisible fixed bottom-0 left-0 z-[18] max-w-[205px] rounded-[6px] border border-black bg-[#FFFFCC] px-2.5 py-1.5 font-[Tahoma,Arial,sans-serif] text-[11px] leading-snug text-black opacity-0 shadow-[2px_2px_0_rgba(0,0,0,0.45)]"
          >
            <span ref={leftBubbleTextRef} />
            <span
              ref={leftBubbleTailRef}
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-[8px] h-0 w-0 border-x-[6px] border-t-[7px] border-x-transparent border-t-black"
            >
              <span className="absolute -left-[5px] -top-[8px] h-0 w-0 border-x-[5px] border-t-[7px] border-x-transparent border-t-[#FFFFCC]" />
            </span>
          </div>
          <div
            ref={rightBubbleRef}
            role="status"
            aria-live="polite"
            data-testid="snow-shoveler-bubble-right"
            className="pointer-events-none invisible fixed bottom-0 left-0 z-[18] max-w-[205px] rounded-[6px] border border-black bg-[#FFFFCC] px-2.5 py-1.5 font-[Tahoma,Arial,sans-serif] text-[11px] leading-snug text-black opacity-0 shadow-[2px_2px_0_rgba(0,0,0,0.45)]"
          >
            <span ref={rightBubbleTextRef} />
            <span
              ref={rightBubbleTailRef}
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-[8px] h-0 w-0 border-x-[6px] border-t-[7px] border-x-transparent border-t-black"
            >
              <span className="absolute -left-[5px] -top-[8px] h-0 w-0 border-x-[5px] border-t-[7px] border-x-transparent border-t-[#FFFFCC]" />
            </span>
          </div>
        </>
      )}
    </div>
  );
}
