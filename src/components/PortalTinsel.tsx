import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  TINSEL_CLEANED_EVENT,
  TINSEL_RESTORE_EVENT,
  emitTinselDropped,
  emitTinselPickedUp,
  emitTinselShelfSnowClear,
  emitTinselState,
  setTinselCoveredLedgeIds,
  setTinselMotionPoints,
  type TinselCleanedDetail,
  type TinselMotionPoint,
} from '../engine/tinselEvents';
import {
  applyPluckImpulse,
  applyShelfTailImpulse,
  applyTailImpulse,
  BowFlightState,
  clearPersistedTinselState,
  computeTearGap,
  createBowFlightState,
  createLoosePiece,
  createPeeledTail,
  createShelfPeeledTail,
  createShelfTinselFromPiece,
  createSparkles,
  createTinselChain,
  createTinselTearState,
  didSegmentCrossStrip,
  findLoosePieceHit,
  FOIL_STARS,
  FOIL_STRANDS,
  FoilStrandLayer,
  FoilStrandSpec,
  getChainActivityIntensity,
  isChainActive,
  isDragActivelyStretching,
  isPersistedSideDamaged,
  launchBowFlight,
  loadPersistedTinselState,
  LooseRibbonNode,
  LooseTinselPiece,
  PeeledTailState,
  PersistedTinselSide,
  PersistedTinselState,
  pickupLoosePiece,
  resizeShelfTinsel,
  resizeTinselChain,
  sampleChainOffset,
  sampleChainSlope,
  sampleChainVelocity,
  savePersistedTinselState,
  settleChain,
  ShelfPeeledTail,
  ShelfTinselEnd,
  ShelfTinselStrip,
  stepBowFlight,
  stepLoosePiece,
  stepPeeledTail,
  stepShelfPeeledTail,
  stepShelfTinselSpread,
  stepSparkles,
  stepTinselChain,
  stepTinselWear,
  TINSEL_DRAG_ACTIVATE_PX,
  TINSEL_PEEL_BOTTOM_HIT_PX,
  TINSEL_PEEL_EDGE_HIT_PX,
  TINSEL_PLUCK_VELOCITY_FACTOR,
  TINSEL_REGROW_DELAY_MS,
  TINSEL_SHELF_MAX_PULL_PX,
  TINSEL_SHELF_PEEL_EDGE_HIT_PX,
  TINSEL_SHELF_ROOT_SECONDS,
  TINSEL_TILE_HEIGHT,
  TinselChain,
  TinselDragState,
  TinselLedge,
  TinselPeelEnd,
  TinselSide,
  TinselSparkle,
  TinselTearState,
} from '../engine/tinselPhysics';

// Hollow 5-pointed foil cutout star (outer + inner cutout via evenodd)
const HOLLOW_STAR_SVG_PATH =
  'M 0 -4.6 L 1.12 -1.54 L 4.37 -1.42 L 1.81 0.59 L 2.7 3.72 L 0 1.9 L -2.7 3.72 L -1.81 0.59 L -4.37 -1.42 L -1.12 -1.54 Z ' +
  'M 0 -2.15 L 0.52 -0.72 L 2.04 -0.66 L 0.85 0.28 L 1.26 1.74 L 0 0.89 L -1.26 1.74 L -0.85 0.28 L -2.04 -0.66 L -0.52 -0.72 Z';

const GLINT_Y_OFFSETS = [9, 21, 33, 47, 61, 74, 88, 102, 114];
const GLINT_X_OFFSETS = [-3.2, 2.8, -1.9, 3.4, -2.6, 1.7, -3.5, 2.9, -1.4];

interface StrandBatch {
  color: string;
  width: number;
  strands: FoilStrandSpec[];
}

function buildLayerBatches(layer: FoilStrandLayer, baseWidth: number): StrandBatch[] {
  const map = new Map<string, FoilStrandSpec[]>();
  for (const s of FOIL_STRANDS) {
    if (s.layer !== layer) continue;
    const arr = map.get(s.color);
    if (arr) arr.push(s);
    else map.set(s.color, [s]);
  }
  return Array.from(map.entries()).map(([color, strands]) => ({
    color,
    width: baseWidth,
    strands,
  }));
}

const UNDER_BATCHES = buildLayerBatches('under', 1.55);
const MID_BATCHES = buildLayerBatches('mid', 1.0);
const WISP_BATCHES = buildLayerBatches('wisp', 0.68);
const BACK_STARS = FOIL_STARS.filter((s) => !s.front);
const FRONT_STARS = FOIL_STARS.filter((s) => s.front);

const REST_ALPHA = 0.82;
const ACTIVE_ALPHA = 1.0;

interface ShellGeometry {
  leftX: number; // viewport X of left tinsel rest edge
  rightX: number; // viewport X of right tinsel rest edge
  topY: number; // viewport Y of strip top
  bottomY: number; // viewport Y of strip bottom
  height: number;
  scaleX: number;
  shellRect: DOMRect;
}

interface PeelDragState {
  side: TinselSide;
  end: TinselPeelEnd;
  grabFrac: number; // 0 = near glue seam (node 1), 1 = bottom dangling tip
  startCursorX: number;
  startCursorY: number;
  startNodeX: number; // strip-local X of grabbed node at pointerdown
  startNodeY: number; // strip-local Y of grabbed node at pointerdown
}

interface SideTails {
  upper: PeeledTailState | null;
  lower: PeeledTailState | null;
}

interface ShelfDragState {
  ledgeId: string;
  x: number; // shelf-local X in [0..width]
  rawDy: number; // cursorY - ledge.top
  startCursorX: number;
  startCursorY: number;
  hasStretched: boolean;
}

interface ShelfPeelDragState {
  ledgeId: string;
  end: ShelfTinselEnd;
  grabFrac: number;
  startCursorX: number;
  startCursorY: number;
  startNodeX: number; // shelf-local X
  startNodeY: number; // shelf-local Y
}

export function SilverRibbonBowSvg({ uid }: { uid: string }) {
  const tailGradId = `${uid}-tail`;
  const loopGradId = `${uid}-loop`;
  const knotGradId = `${uid}-knot`;

  return (
    <svg
      viewBox="-14 -9 28 28"
      className="h-full w-full overflow-visible drop-shadow-[0_1px_2px_rgba(10,16,28,0.48)]"
    >
      <defs>
        <linearGradient id={tailGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#90a1b5" />
          <stop offset="55%" stopColor="#e2eaf2" />
          <stop offset="100%" stopColor="#aebed0" />
        </linearGradient>
        <linearGradient id={loopGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#7c8ea3" />
          <stop offset="32%" stopColor="#f1f5f9" />
          <stop offset="70%" stopColor="#cfdbe8" />
          <stop offset="100%" stopColor="#8fa0b5" />
        </linearGradient>
        <linearGradient id={knotGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f8fafc" />
          <stop offset="50%" stopColor="#cbd6e3" />
          <stop offset="100%" stopColor="#6f8196" />
        </linearGradient>
      </defs>

      {/* Left & right swallowtail hanging ribbons */}
      {[-1, 1].map((side) => (
        <g key={side}>
          <path
            d={`M ${side * 1.4} 1.5 Q ${side * 5.2} 7.8 ${side * 7.6} 15.2 L ${side * 4.5} 12.8 L ${side * 2.6} 16.0 Q ${side * 1.8} 8.8 ${side * 0.2} 2.0 Z`}
            fill={`url(#${tailGradId})`}
            stroke="#3a4c61"
            strokeWidth="0.78"
            strokeLinejoin="round"
          />
          <path
            d={`M ${side * 1.1} 3.6 Q ${side * 3.4} 8.0 ${side * 4.5} 12.0`}
            fill="none"
            stroke="rgba(255,255,255,0.72)"
            strokeWidth="0.65"
            strokeLinecap="round"
          />
        </g>
      ))}

      {/* Main satin bow wings */}
      {[-1, 1].map((side) => (
        <g key={side}>
          <path
            d={`M 0 0 C ${side * 5.5} -7.2 ${side * 12.4} -5.8 ${side * 11.4} 0.2 C ${side * 10.6} 5.2 ${side * 4.6} 4.4 0 1.2 Z`}
            fill={`url(#${loopGradId})`}
            stroke="#3a4c61"
            strokeWidth="0.8"
            strokeLinejoin="round"
          />
          <path
            d={`M ${side * 1.8} 0.3 Q ${side * 6.0} -1.6 ${side * 8.6} 0.1`}
            fill="none"
            stroke="rgba(46,63,84,0.42)"
            strokeWidth="0.85"
            strokeLinecap="round"
          />
          <path
            d={`M ${side * 2.6} -2.5 Q ${side * 6.4} -4.4 ${side * 9.2} -2.2`}
            fill="none"
            stroke="rgba(255,255,255,0.84)"
            strokeWidth="0.7"
            strokeLinecap="round"
          />
        </g>
      ))}

      {/* Center knot */}
      <rect
        x="-2.7"
        y="-2.6"
        width="5.4"
        height="5.4"
        rx="1.6"
        fill={`url(#${knotGradId})`}
        stroke="#3a4c61"
        strokeWidth="0.78"
      />
      <circle cx="-0.7" cy="-0.9" r="0.85" fill="rgba(255,255,255,0.86)" />
    </svg>
  );
}

export function PortalTinsel() {
  const uid = useId().replace(/:/g, '');
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const leftCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rightCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const shelfCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const leftBowRef = useRef<HTMLDivElement | null>(null);
  const rightBowRef = useRef<HTMLDivElement | null>(null);
  const leftHandleRef = useRef<HTMLDivElement | null>(null);
  const rightHandleRef = useRef<HTMLDivElement | null>(null);

  const [draggingSide, setDraggingSide] = useState<TinselSide | null>(null);
  const [leftMotionState, setLeftMotionState] = useState<'idle' | 'dragging' | 'vibrating'>('idle');
  const [rightMotionState, setRightMotionState] = useState<'idle' | 'dragging' | 'vibrating'>('idle');
  const [hasFixedOverlay, setHasFixedOverlay] = useState(false);
  const [hasShelfOverlay, setHasShelfOverlay] = useState(false);

  const leftChainRef = useRef<TinselChain>(createTinselChain(1600));
  const rightChainRef = useRef<TinselChain>(createTinselChain(1600));
  const leftTearRef = useRef<TinselTearState>(createTinselTearState());
  const rightTearRef = useRef<TinselTearState>(createTinselTearState());
  const leftTailsRef = useRef<SideTails>({ upper: null, lower: null });
  const rightTailsRef = useRef<SideTails>({ upper: null, lower: null });
  const leftBowFlightRef = useRef<BowFlightState>(createBowFlightState());
  const rightBowFlightRef = useRef<BowFlightState>(createBowFlightState());
  const hydratedRef = useRef(false);

  const leftAlphaRef = useRef<number>(REST_ALPHA);
  const rightAlphaRef = useRef<number>(REST_ALPHA);
  const hoveredSideRef = useRef<TinselSide | null>(null);
  const leftSparklesRef = useRef<TinselSparkle[]>([]);
  const rightSparklesRef = useRef<TinselSparkle[]>([]);
  const looseSparklesRef = useRef<TinselSparkle[]>([]);
  // Array of independent loose pieces so BOTH sides can be torn/peeled without blocking each other!
  const loosePiecesRef = useRef<LooseTinselPiece[]>([]);
  const dragRef = useRef<TinselDragState | null>(null);
  const peelDragRef = useRef<PeelDragState | null>(null);
  const pieceCounterRef = useRef<number>(0);
  const regrowTimersRef = useRef<{ left: number | null; right: number | null }>({
    left: null,
    right: null,
  });
  const fallbackTimersRef = useRef<Map<string, number>>(new Map());
  const activeTailVisibilityRef = useRef(false);

  const rafRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number>(0);
  const lastPluckRef = useRef<{ left: number; right: number }>({ left: 0, right: 0 });
  const lastDragSparkleRef = useRef<number>(0);
  const lastPointerRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const cursorPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const starPathRef = useRef<Path2D | null>(null);
  const ledgeRectsRef = useRef<Map<string, TinselLedge>>(new Map());
  const shelfStripsRef = useRef<ShelfTinselStrip[]>([]);
  const shelfDragRef = useRef<ShelfDragState | null>(null);
  const shelfPeelDragRef = useRef<ShelfPeelDragState | null>(null);
  const lastShelfPluckRef = useRef<Map<string, number>>(new Map());
  const shelfRootTimerRef = useRef<number | null>(null);
  const idleSleepStartedAtRef = useRef<number>(0);

  const syncCoveredLedges = useCallback(() => {
    const ids = new Set<string>();
    const strips = shelfStripsRef.current;
    for (let i = 0; i < strips.length; i++) {
      ids.add(strips[i].ledgeId);
    }
    setTinselCoveredLedgeIds(ids);
  }, []);

  const getCarriedPiece = useCallback((): LooseTinselPiece | null => {
    const list = loosePiecesRef.current;
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].phase === 'carried') return list[i];
    }
    return null;
  }, []);

  const hasVisibleDanglingTail = useCallback((): boolean => {
    for (const tails of [leftTailsRef.current, rightTailsRef.current]) {
      if (tails.upper && !tails.upper.detached && tails.upper.peeledLength > 1) return true;
      if (tails.lower && !tails.lower.detached && tails.lower.peeledLength > 1) return true;
    }
    const strips = shelfStripsRef.current;
    for (let i = 0; i < strips.length; i++) {
      const s = strips[i];
      if (!ledgeRectsRef.current.has(s.ledgeId)) continue;
      if (s.leftTail && !s.leftTail.detached && s.leftTail.peeledLength > 1) return true;
      if (s.rightTail && !s.rightTail.detached && s.rightTail.peeledLength > 1) return true;
    }
    return false;
  }, []);

  const syncOverlayVisibility = useCallback(() => {
    const pieces = loosePiecesRef.current;
    let hasShelfPiece = false;
    let hasViewportPiece = false;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (p.phase === 'resting' && p.restingSurface === 'ledge') {
        hasShelfPiece = true;
      } else {
        hasViewportPiece = true;
      }
    }
    let hasShelfStrip = false;
    let hasActiveShelfTail = Boolean(shelfPeelDragRef.current || shelfDragRef.current);
    const strips = shelfStripsRef.current;
    for (let i = 0; i < strips.length; i++) {
      const s = strips[i];
      if (ledgeRectsRef.current.has(s.ledgeId) || ledgeRectsRef.current.size === 0) {
        hasShelfStrip = true;
      }
      if (
        s.spreading ||
        isChainActive(s.chain) ||
        (s.leftTail && !s.leftTail.detached && s.leftTail.active) ||
        (s.rightTail && !s.rightTail.detached && s.rightTail.active)
      ) {
        hasActiveShelfTail = true;
      }
    }
    const hasActiveDanglingTail = (() => {
      if (peelDragRef.current) return true;
      for (const tails of [leftTailsRef.current, rightTailsRef.current]) {
        for (const tail of [tails.upper, tails.lower]) {
          if (tail && !tail.detached && tail.active) return true;
        }
      }
      return hasActiveShelfTail;
    })();
    const needShelf = hasShelfPiece || hasShelfStrip || hasVisibleDanglingTail();
    const needFixed =
      hasViewportPiece ||
      looseSparklesRef.current.length > 0 ||
      dragRef.current !== null ||
      hasActiveDanglingTail;
    setHasShelfOverlay((prev) => (prev === needShelf ? prev : needShelf));
    setHasFixedOverlay((prev) => (prev === needFixed ? prev : needFixed));
  }, [hasVisibleDanglingTail]);

  const readLedgesAndSyncRestingPieces = useCallback((): {
    ledges: TinselLedge[];
    wokeAny: boolean;
  } => {
    const els = document.querySelectorAll<HTMLElement>('[data-snow-ledge]');
    const prevMap = ledgeRectsRef.current;
    const nextMap = new Map<string, TinselLedge>();
    const ledges: TinselLedge[] = [];

    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      const rect = el.getBoundingClientRect();
      if (rect.width < 28 || rect.height < 4) continue;
      const id = el.dataset.snowLedge || `ledge-${i}`;
      const ledge: TinselLedge = {
        id,
        left: rect.left,
        right: rect.right,
        top: rect.top,
      };
      nextMap.set(id, ledge);
      ledges.push(ledge);
    }

    let wokeAny = false;
    const pieces = loosePiecesRef.current;
    for (let i = 0; i < pieces.length; i++) {
      const piece = pieces[i];
      if (piece.phase !== 'resting' || piece.restingSurface !== 'ledge' || !piece.restingLedgeId) {
        continue;
      }
      const curr = nextMap.get(piece.restingLedgeId);
      if (!curr) {
        piece.phase = 'falling';
        piece.restingSurface = null;
        piece.restingLedgeId = null;
        piece.restAgeSeconds = 0;
        piece.floorContactSeconds = 0;
        wokeAny = true;
        continue;
      }
      const prev = prevMap.get(piece.restingLedgeId);
      if (prev) {
        const dx = curr.left - prev.left;
        const dy = curr.top - prev.top;
        if (dx !== 0 || dy !== 0) {
          for (let k = 0; k < piece.nodes.length; k++) {
            piece.nodes[k].x += dx;
            piece.nodes[k].y += dy;
            piece.nodes[k].px += dx;
            piece.nodes[k].py += dy;
          }
          piece.landedX += dx;
          piece.landedY += dy;
        }
      }
    }

    const strips = shelfStripsRef.current;
    for (let i = 0; i < strips.length; i++) {
      const strip = strips[i];
      const curr = nextMap.get(strip.ledgeId);
      if (!curr) continue;
      strip.lastLedgeLeft = curr.left;
      strip.lastLedgeTop = curr.top;
      const newWidth = Math.max(40, curr.right - curr.left);
      if (Math.abs(newWidth - strip.width) >= 1) {
        resizeShelfTinsel(strip, newWidth);
      }
    }

    ledgeRectsRef.current = nextMap;
    return { ledges, wokeAny };
  }, []);

  const getGeometry = useCallback((): ShellGeometry | null => {
    const shell = anchorRef.current?.parentElement;
    if (!shell) return null;
    const shellRect = shell.getBoundingClientRect();
    const topY = shellRect.top + 4;
    const bottomY = shellRect.bottom - 2;
    const height = Math.max(120, bottomY - topY);
    const isMobile = window.innerWidth < 640;
    const scaleX = isMobile ? 0.56 : 1;
    const edgeOutset = isMobile ? 2 : 3.5;
    return {
      leftX: shellRect.left - edgeOutset,
      rightX: shellRect.right + edgeOutset,
      topY,
      bottomY,
      height,
      scaleX,
      shellRect,
    };
  }, []);

  const syncChainHeights = useCallback((height: number) => {
    if (Math.abs(leftChainRef.current.height - height) > 12) {
      leftChainRef.current = resizeTinselChain(leftChainRef.current, height);
    }
    if (Math.abs(rightChainRef.current.height - height) > 12) {
      rightChainRef.current = resizeTinselChain(rightChainRef.current, height);
    }
  }, []);

  const buildPersistedSide = useCallback((side: TinselSide): PersistedTinselSide | undefined => {
    const tear = side === 'left' ? leftTearRef.current : rightTearRef.current;
    const tails = side === 'left' ? leftTailsRef.current : rightTailsRef.current;
    if (tear.phase === 'removed') {
      return { removed: true };
    }
    if (tear.phase !== 'peeling') return undefined;
    const entry: PersistedTinselSide = {
      origGapTopY: tear.gapTopY,
      origGapBottomY: tear.gapBottomY,
      upperDetached: Boolean(tails.upper?.detached),
      lowerDetached: Boolean(tails.lower?.detached),
      upperAnchorY: tails.upper?.anchorY,
      lowerAnchorY: tails.lower?.anchorY,
    };
    return isPersistedSideDamaged(entry) ? entry : undefined;
  }, []);

  const persistCurrentState = useCallback(() => {
    const next: PersistedTinselState = {
      left: buildPersistedSide('left'),
      right: buildPersistedSide('right'),
    };
    savePersistedTinselState(next);
    const damaged = isPersistedSideDamaged(next.left) || isPersistedSideDamaged(next.right);
    emitTinselState({ damaged });
  }, [buildPersistedSide]);

  const hydrateFromStorage = useCallback(
    (height: number) => {
      if (hydratedRef.current) return;
      hydratedRef.current = true;
      const saved = loadPersistedTinselState();

      const applySide = (side: TinselSide, data?: PersistedTinselSide) => {
        if (!data || !isPersistedSideDamaged(data)) return;
        const tear = side === 'left' ? leftTearRef.current : rightTearRef.current;
        const tails = side === 'left' ? leftTailsRef.current : rightTailsRef.current;
        const bowFlight = side === 'left' ? leftBowFlightRef.current : rightBowFlightRef.current;

        if (data.removed) {
          tear.phase = 'removed';
          tails.upper = null;
          tails.lower = null;
          bowFlight.active = false;
          bowFlight.offscreen = true;
          return;
        }

        const maxOrigTop = Boolean(data.lowerDetached) ? height : height - 170;
        const origTop = Math.max(34, Math.min(maxOrigTop, data.origGapTopY ?? height * 0.3));
        const origBottom = Boolean(data.lowerDetached)
          ? Math.min(height, Math.max(origTop, data.origGapBottomY ?? height))
          : Math.max(
              origTop + 60,
              Math.min(height - 28, data.origGapBottomY ?? origTop + 148)
            );
        tear.phase = 'peeling';
        tear.gapTopY = origTop;
        tear.gapBottomY = origBottom;
        tear.regrowProgress = 0;

        const upperDetached = Boolean(data.upperDetached);
        const lowerDetached = Boolean(data.lowerDetached);
        const upperAnchor = Math.max(0, Math.min(origTop, data.upperAnchorY ?? origTop));
        const lowerAnchor = Math.max(origBottom, Math.min(height, data.lowerAnchorY ?? origBottom));

        tails.upper = createPeeledTail('upper', origTop, upperAnchor, upperDetached);
        tails.lower = createPeeledTail('lower', origBottom, lowerAnchor, lowerDetached);
        if (upperDetached) {
          bowFlight.active = false;
          bowFlight.offscreen = true;
        }
        if (upperDetached && lowerDetached) {
          tear.phase = 'removed';
        }
      };

      applySide('left', saved.left);
      applySide('right', saved.right);
      const damaged = isPersistedSideDamaged(saved.left) || isPersistedSideDamaged(saved.right);
      emitTinselState({ damaged });
      syncOverlayVisibility();
    },
    [syncOverlayVisibility]
  );

  // Position silver bows: document-absolute above snowdrifts (z-[16]), OR fixed flying offscreen when launched!
  const syncBowTransforms = useCallback((geom: ShellGeometry, reposition: boolean) => {
    const applySide = (
      el: HTMLDivElement | null,
      side: TinselSide,
      chain: TinselChain,
      tear: TinselTearState,
      tails: SideTails,
      flight: BowFlightState,
      alpha: number
    ) => {
      if (!el) return;
      const size = 28 * geom.scaleX;
      const mirror = side === 'left' ? 1 : -1;

      if (flight.active) {
        el.style.display = '';
        el.style.position = 'fixed';
        el.style.zIndex = '26';
        el.style.left = `${flight.x}px`;
        el.style.top = `${flight.y}px`;
        el.style.width = `${size}px`;
        el.style.height = `${size}px`;
        el.style.visibility = 'visible';
        el.style.opacity = '1';
        el.style.transform = `translate(-50%, -50%) scaleX(${mirror}) rotate(${flight.rotDeg}deg)`;
        return;
      }

      const regrowingBow = tear.phase === 'regrowing' && tear.gapTopY <= 1;
      if (!regrowingBow && (flight.offscreen || tear.phase === 'removed' || tails.upper?.detached)) {
        el.style.display = 'none';
        el.style.opacity = '0';
        el.style.visibility = 'hidden';
        return;
      }

      const wasFixedOrHidden = el.style.position === 'fixed' || el.style.display === 'none';
      el.style.display = '';
      el.style.position = 'absolute';
      el.style.zIndex = '16';
      el.style.visibility = 'visible';
      if (reposition || wasFixedOrHidden) {
        const docX = (side === 'left' ? geom.leftX : geom.rightX) + window.scrollX;
        const docY = geom.topY + 2 * geom.scaleX + window.scrollY;
        el.style.left = `${docX}px`;
        el.style.top = `${docY}px`;
      }
      const slope = sampleChainSlope(chain, 26);
      const vx = sampleChainVelocity(chain, 26);
      const tiltDeg = Math.max(-13, Math.min(13, (slope * 0.45 + vx * 0.0009) * (180 / Math.PI)));
      el.style.width = `${size}px`;
      el.style.height = `${size}px`;
      el.style.opacity = `${regrowingBow ? alpha * tear.regrowProgress : alpha}`;
      el.style.transform = `translate(-50%, -32%) scaleX(${mirror}) rotate(${tiltDeg}deg)`;
    };

    applySide(
      leftBowRef.current,
      'left',
      leftChainRef.current,
      leftTearRef.current,
      leftTailsRef.current,
      leftBowFlightRef.current,
      leftAlphaRef.current
    );
    applySide(
      rightBowRef.current,
      'right',
      rightChainRef.current,
      rightTearRef.current,
      rightTailsRef.current,
      rightBowFlightRef.current,
      rightAlphaRef.current
    );
  }, []);

  // Reusable Verlet ribbon renderer (used on full-viewport overlay so peeling NEVER clips!)
  const drawRibbonAlongNodes = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      nodes: LooseRibbonNode[],
      length: number,
      segmentLen: number,
      offsetX: number,
      offsetY: number,
      side: TinselSide,
      scaleX: number,
      starPath: Path2D | null,
      opacity: number
    ) => {
      const n = nodes.length;
      if (n < 2 || length < 2) return;
      const mirrorX = side === 'left' ? 1 : -1;
      const safeSeg = Math.max(1, segmentLen);
      const tileSpan = Math.max(1, length / TINSEL_TILE_HEIGHT);
      const tileCount = Math.ceil(tileSpan);

      const sampleRibbon = (arcDist: number) => {
        const segIdx = Math.max(0, Math.min(n - 2, Math.floor(arcDist / safeSeg)));
        const t = Math.max(0, Math.min(1, (arcDist - segIdx * safeSeg) / safeSeg));
        const a = nodes[segIdx];
        const b = nodes[segIdx + 1];
        const tx = b.x - a.x;
        const ty = b.y - a.y;
        const len = Math.hypot(tx, ty) || 1;
        const ux = tx / len;
        const uy = ty / len;
        return {
          x: offsetX + a.x + tx * t,
          y: offsetY + a.y + ty * t,
          ux,
          uy,
          nx: -uy,
          ny: ux,
          angle: Math.atan2(uy, ux) - Math.PI / 2,
        };
      };

      const drawStarList = (stars: typeof FOIL_STARS) => {
        for (let tile = 0; tile < tileCount; tile++) {
          for (let i = 0; i < stars.length; i++) {
            const star = stars[i];
            const arcY = tile * TINSEL_TILE_HEIGHT + star.yInTile;
            if (arcY > length) continue;
            const pt = sampleRibbon(arcY);
            const tipX = pt.x + pt.nx * star.xOffset * mirrorX * scaleX;
            const tipY = pt.y + pt.ny * star.xOffset * mirrorX * scaleX;
            ctx.beginPath();
            ctx.moveTo(pt.x, pt.y);
            ctx.lineTo(tipX, tipY);
            ctx.strokeStyle = '#a8551a';
            ctx.lineWidth = 1.05 * scaleX;
            ctx.stroke();
            if (starPath) {
              ctx.save();
              ctx.translate(tipX, tipY);
              ctx.rotate(pt.angle + star.rot * mirrorX);
              ctx.scale(star.scale * scaleX, star.scale * scaleX);
              ctx.fillStyle = star.fill;
              ctx.fill(starPath, 'evenodd');
              ctx.strokeStyle = star.stroke;
              ctx.lineWidth = 0.62;
              ctx.stroke(starPath);
              ctx.restore();
            }
          }
        }
      };

      const drawLayer = (batches: StrandBatch[]) => {
        ctx.lineCap = 'round';
        for (let b = 0; b < batches.length; b++) {
          const batch = batches[b];
          ctx.lineWidth = batch.width * scaleX;
          ctx.beginPath();
          for (let tile = 0; tile < tileCount; tile++) {
            for (let sIdx = 0; sIdx < batch.strands.length; sIdx++) {
              const s = batch.strands[sIdx];
              const arcY = tile * TINSEL_TILE_HEIGHT + s.yInTile;
              if (arcY > length) continue;
              const pt = sampleRibbon(arcY);
              const out = s.side * mirrorX * s.reach * scaleX;
              const along = s.dy * scaleX;
              ctx.moveTo(pt.x, pt.y);
              ctx.lineTo(pt.x + pt.nx * out + pt.ux * along, pt.y + pt.ny * out + pt.uy * along);
            }
          }
          ctx.strokeStyle = batch.color;
          ctx.stroke();
        }
      };

      ctx.save();
      ctx.globalAlpha = opacity;
      drawStarList(BACK_STARS);

      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const px = offsetX + nodes[i].x;
        const py = offsetY + nodes[i].y;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#3f1b07';
      ctx.lineWidth = 4.0 * scaleX;
      ctx.stroke();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = '#e59936';
      ctx.lineWidth = 1.35 * scaleX;
      ctx.stroke();
      ctx.setLineDash([]);

      drawLayer(UNDER_BATCHES);
      drawLayer(MID_BATCHES);
      drawLayer(WISP_BATCHES);
      drawStarList(FRONT_STARS);
      ctx.restore();
    },
    []
  );

  // Determine glued vertical spans currently visible on the portal edge
  const getGluedRanges = useCallback(
    (tear: TinselTearState, tails: SideTails, height: number): Array<[number, number]> => {
      if (tear.phase === 'removed') return [];
      if (tear.phase === 'intact') return [[0, height]];
      const ranges: Array<[number, number]> = [];
      const upperEnd = tails.upper ? (tails.upper.detached ? 0 : tails.upper.anchorY) : tear.gapTopY;
      const lowerStart = tails.lower
        ? tails.lower.detached
          ? height
          : tails.lower.anchorY
        : tear.gapBottomY;
      if (upperEnd > 1) ranges.push([0, upperEnd]);
      if (lowerStart < height - 1) ranges.push([lowerStart, height]);
      return ranges;
    },
    []
  );

  const isInVisibleRanges = (ranges: Array<[number, number]>, y: number): boolean => {
    for (let i = 0; i < ranges.length; i++) {
      if (y >= ranges[i][0] && y <= ranges[i][1]) return true;
    }
    return false;
  };

  const drawStars = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      stars: typeof FOIL_STARS,
      chain: TinselChain,
      ranges: Array<[number, number]>,
      restX: number,
      stripTopY: number,
      tileOffsetY: number,
      firstTileIdx: number,
      lastTileIdx: number,
      minVisY: number,
      maxVisY: number,
      mirrorX: number,
      scaleX: number,
      starPath: Path2D | null,
      baseAlpha: number
    ) => {
      ctx.globalAlpha = baseAlpha;
      for (let tIdx = firstTileIdx; tIdx <= lastTileIdx; tIdx++) {
        const tileTop = tileOffsetY + tIdx * TINSEL_TILE_HEIGHT;
        for (let sIdx = 0; sIdx < stars.length; sIdx++) {
          const star = stars[sIdx];
          const localY = tileTop + star.yInTile;
          if (localY < minVisY || localY > maxVisY) continue;
          if (!isInVisibleRanges(ranges, localY)) continue;

          const stemLocalY = tileTop + star.stemYInTile;
          const dxStar = sampleChainOffset(chain, localY);
          const dxStem = sampleChainOffset(chain, stemLocalY);
          const slope = sampleChainSlope(chain, localY);
          const vx = sampleChainVelocity(chain, localY);

          const xCenter = restX + dxStar;
          const xStemBase = restX + dxStem + star.stemXOffset * mirrorX * scaleX;
          const xTip = xCenter + star.xOffset * mirrorX * scaleX;
          const yTip = stripTopY + localY;
          const yStemBase = stripTopY + stemLocalY;

          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(xStemBase, yStemBase);
          ctx.lineTo(xTip, yTip);
          ctx.strokeStyle = '#a8551a';
          ctx.lineWidth = 1.05 * scaleX;
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(xStemBase, yStemBase);
          ctx.lineTo(xTip, yTip);
          ctx.strokeStyle = 'rgba(255, 240, 210, 0.62)';
          ctx.lineWidth = 0.42 * scaleX;
          ctx.stroke();

          if (starPath) {
            const wobble = Math.max(-0.42, Math.min(0.42, vx * 0.002));
            const rot = star.rot * mirrorX + slope * 0.5 + wobble;
            ctx.save();
            ctx.translate(xTip, yTip);
            ctx.rotate(rot);
            ctx.scale(star.scale * scaleX, star.scale * scaleX);
            ctx.fillStyle = star.fill;
            ctx.fill(starPath, 'evenodd');
            ctx.strokeStyle = star.stroke;
            ctx.lineWidth = 0.62;
            ctx.lineJoin = 'round';
            ctx.stroke(starPath);
            ctx.restore();
          }
        }
      }
    },
    []
  );

  const drawStrandBatches = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      batches: StrandBatch[],
      chain: TinselChain,
      ranges: Array<[number, number]>,
      restX: number,
      stripTopY: number,
      tileOffsetY: number,
      firstTileIdx: number,
      lastTileIdx: number,
      minVisY: number,
      maxVisY: number,
      mirrorX: number,
      scaleX: number
    ) => {
      ctx.lineCap = 'round';
      for (let b = 0; b < batches.length; b++) {
        const batch = batches[b];
        ctx.lineWidth = batch.width * scaleX;
        ctx.beginPath();
        for (let tIdx = firstTileIdx; tIdx <= lastTileIdx; tIdx++) {
          const tileTop = tileOffsetY + tIdx * TINSEL_TILE_HEIGHT;
          for (let sIdx = 0; sIdx < batch.strands.length; sIdx++) {
            const s = batch.strands[sIdx];
            const y1 = tileTop + s.yInTile;
            if (y1 < minVisY || y1 > maxVisY) continue;
            if (!isInVisibleRanges(ranges, y1)) continue;

            const dx = sampleChainOffset(chain, y1);
            const slope = sampleChainSlope(chain, y1);
            const x1 = restX + dx;
            const y2 = y1 + s.dy;
            const dx2 = dx + slope * s.dy * 0.45;
            const x2 = restX + dx2 + s.side * mirrorX * s.reach * scaleX;

            ctx.moveTo(x1, stripTopY + y1);
            ctx.lineTo(x2, stripTopY + y2);
          }
        }
        ctx.strokeStyle = batch.color;
        ctx.stroke();
      }
    },
    []
  );

  const drawSparkles = useCallback(
    (ctx: CanvasRenderingContext2D, list: TinselSparkle[], stripTopY: number, canvasH: number) => {
      if (list.length === 0) return;

      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        const vy = stripTopY + p.y;
        if (vy < -20 || vy > canvasH + 20) continue;

        const lifeRatio = p.life / p.maxLife;
        const fade = lifeRatio > 0.65 ? Math.max(0, 1 - (lifeRatio - 0.65) / 0.35) : 1;
        const shimmer = 0.68 + 0.32 * Math.sin(p.life * 22 + p.seed);
        const alpha = fade * shimmer;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, vy);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;

        if (p.isStar) {
          const r = p.size * 1.35;
          const inner = p.size * 0.42;
          ctx.beginPath();
          ctx.moveTo(0, -r);
          ctx.lineTo(inner, -inner);
          ctx.lineTo(r, 0);
          ctx.lineTo(inner, inner);
          ctx.lineTo(0, r);
          ctx.lineTo(-inner, inner);
          ctx.lineTo(-r, 0);
          ctx.lineTo(-inner, -inner);
          ctx.closePath();
          ctx.fill();
        } else {
          const flipScale = Math.max(0.25, Math.abs(Math.cos(p.life * 11 + p.seed)));
          ctx.scale(1, flipScale);
          ctx.fillRect(-p.size * 0.65, -p.size * 0.45, p.size * 1.3, p.size * 0.9);
        }
        ctx.restore();
      }
    },
    []
  );

  const drawGluedStripContent = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      side: TinselSide,
      chain: TinselChain,
      tear: TinselTearState,
      tails: SideTails,
      restX: number,
      stripTopY: number,
      scaleX: number,
      alpha: number
    ) => {
      if (!starPathRef.current && typeof Path2D !== 'undefined') {
        starPathRef.current = new Path2D(HOLLOW_STAR_SVG_PATH);
      }
      const starPath = starPathRef.current;

      const isLeft = side === 'left';
      const tileOffsetY = isLeft ? 0 : 44;
      const mirrorX = isLeft ? 1 : -1;
      const minVisY = 0;
      const maxVisY = chain.height;
      const firstTileIdx = Math.floor((minVisY - tileOffsetY) / TINSEL_TILE_HEIGHT) - 1;
      const lastTileIdx = Math.ceil((maxVisY - tileOffsetY) / TINSEL_TILE_HEIGHT) + 1;

      const gluedRanges = getGluedRanges(tear, tails, chain.height);
      if (gluedRanges.length === 0) return;

      ctx.save();
      ctx.globalAlpha = alpha;

      drawStars(
        ctx,
        BACK_STARS,
        chain,
        gluedRanges,
        restX,
        stripTopY,
        tileOffsetY,
        firstTileIdx,
        lastTileIdx,
        minVisY,
        maxVisY,
        mirrorX,
        scaleX,
        starPath,
        alpha
      );

      const drawSpineSegment = (fromY: number, toY: number, segAlpha: number) => {
        if (toY <= fromY) return;
        ctx.save();
        ctx.globalAlpha = segAlpha;
        ctx.beginPath();
        ctx.moveTo(restX + sampleChainOffset(chain, fromY), stripTopY + fromY);
        for (let i = 0; i < chain.nodes.length; i++) {
          const node = chain.nodes[i];
          if (node.y <= fromY || node.y >= toY) continue;
          ctx.lineTo(restX + node.dx, stripTopY + node.y);
        }
        ctx.lineTo(restX + sampleChainOffset(chain, toY), stripTopY + toY);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#3f1b07';
        ctx.lineWidth = 4.0 * scaleX;
        ctx.stroke();

        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = '#e59936';
        ctx.lineWidth = 1.35 * scaleX;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      };

      for (let r = 0; r < gluedRanges.length; r++) {
        drawSpineSegment(gluedRanges[r][0], gluedRanges[r][1], alpha);
      }

      drawStrandBatches(ctx, UNDER_BATCHES, chain, gluedRanges, restX, stripTopY, tileOffsetY, firstTileIdx, lastTileIdx, minVisY, maxVisY, mirrorX, scaleX);
      drawStrandBatches(ctx, MID_BATCHES, chain, gluedRanges, restX, stripTopY, tileOffsetY, firstTileIdx, lastTileIdx, minVisY, maxVisY, mirrorX, scaleX);
      drawStrandBatches(ctx, WISP_BATCHES, chain, gluedRanges, restX, stripTopY, tileOffsetY, firstTileIdx, lastTileIdx, minVisY, maxVisY, mirrorX, scaleX);

      // Regrow fade-in (only when user hasn't started peeling)
      if (tear.phase === 'regrowing' && tear.regrowProgress > 0.02) {
        const gapRange: Array<[number, number]> = [[tear.gapTopY, tear.gapBottomY]];
        ctx.save();
        ctx.globalAlpha = alpha * tear.regrowProgress;
        drawSpineSegment(tear.gapTopY, tear.gapBottomY, alpha * tear.regrowProgress);
        drawStrandBatches(ctx, UNDER_BATCHES, chain, gapRange, restX, stripTopY, tileOffsetY, firstTileIdx, lastTileIdx, tear.gapTopY, tear.gapBottomY, mirrorX, scaleX);
        drawStrandBatches(ctx, MID_BATCHES, chain, gapRange, restX, stripTopY, tileOffsetY, firstTileIdx, lastTileIdx, tear.gapTopY, tear.gapBottomY, mirrorX, scaleX);
        drawStrandBatches(ctx, WISP_BATCHES, chain, gapRange, restX, stripTopY, tileOffsetY, firstTileIdx, lastTileIdx, tear.gapTopY, tear.gapBottomY, mirrorX, scaleX);
        ctx.restore();
      }

      drawStars(
        ctx,
        FRONT_STARS,
        chain,
        gluedRanges,
        restX,
        stripTopY,
        tileOffsetY,
        firstTileIdx,
        lastTileIdx,
        minVisY,
        maxVisY,
        mirrorX,
        scaleX,
        starPath,
        alpha
      );

      ctx.fillStyle = 'rgba(255, 246, 228, 0.78)';
      ctx.beginPath();
      for (let tIdx = firstTileIdx; tIdx <= lastTileIdx; tIdx++) {
        const tileTop = tileOffsetY + tIdx * TINSEL_TILE_HEIGHT;
        for (let g = 0; g < GLINT_Y_OFFSETS.length; g++) {
          const localY = tileTop + GLINT_Y_OFFSETS[g];
          if (localY < minVisY || localY > maxVisY) continue;
          if (!isInVisibleRanges(gluedRanges, localY)) continue;
          const gx = restX + sampleChainOffset(chain, localY) + GLINT_X_OFFSETS[g] * 0.72 * mirrorX * scaleX;
          const gy = stripTopY + localY;
          const r = 0.7 * scaleX;
          ctx.moveTo(gx + r, gy);
          ctx.arc(gx, gy, r, 0, Math.PI * 2);
        }
      }
      ctx.fill();
      ctx.restore();
    },
    [drawStars, drawStrandBatches, getGluedRanges]
  );

  const drawHorizontalGluedStripContent = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      strip: ShelfTinselStrip,
      ledgeLeft: number,
      ledgeTop: number,
      scaleX: number,
      alpha: number
    ) => {
      const fromX = Math.max(0, strip.gluedLeft);
      const toX = Math.min(strip.width, strip.gluedRight);
      if (toX - fromX <= 1.5) return;

      if (!starPathRef.current && typeof Path2D !== 'undefined') {
        starPathRef.current = new Path2D(HOLLOW_STAR_SVG_PATH);
      }
      const starPath = starPathRef.current;
      const chain = strip.chain;
      const firstTileIdx = Math.floor(fromX / TINSEL_TILE_HEIGHT) - 1;
      const lastTileIdx = Math.ceil(toX / TINSEL_TILE_HEIGHT) + 1;

      const drawHorizStars = (stars: typeof FOIL_STARS) => {
        ctx.globalAlpha = alpha;
        for (let tIdx = firstTileIdx; tIdx <= lastTileIdx; tIdx++) {
          const tileStart = tIdx * TINSEL_TILE_HEIGHT;
          for (let sIdx = 0; sIdx < stars.length; sIdx++) {
            const star = stars[sIdx];
            const localX = tileStart + star.yInTile;
            if (localX < fromX || localX > toX) continue;
            const stemLocalX = tileStart + star.stemYInTile;
            const dyStar = sampleChainOffset(chain, localX);
            const dyStem = sampleChainOffset(chain, stemLocalX);
            const slope = sampleChainSlope(chain, localX);
            const vy = sampleChainVelocity(chain, localX);
            const invLen = 1 / Math.hypot(1, slope);
            const ux = invLen;
            const uy = slope * invLen;
            const nx = -uy;
            const ny = ux;

            const xTip = ledgeLeft + localX + nx * star.xOffset * scaleX;
            const yTip = ledgeTop + dyStar + ny * star.xOffset * scaleX;
            const xStemBase = ledgeLeft + stemLocalX + nx * star.stemXOffset * scaleX;
            const yStemBase = ledgeTop + dyStem + ny * star.stemXOffset * scaleX;

            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(xStemBase, yStemBase);
            ctx.lineTo(xTip, yTip);
            ctx.strokeStyle = '#a8551a';
            ctx.lineWidth = 1.05 * scaleX;
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(xStemBase, yStemBase);
            ctx.lineTo(xTip, yTip);
            ctx.strokeStyle = 'rgba(255, 240, 210, 0.62)';
            ctx.lineWidth = 0.42 * scaleX;
            ctx.stroke();

            if (starPath) {
              const wobble = Math.max(-0.42, Math.min(0.42, vy * 0.002));
              const rot = Math.atan2(uy, ux) - Math.PI / 2 + star.rot + wobble;
              ctx.save();
              ctx.translate(xTip, yTip);
              ctx.rotate(rot);
              ctx.scale(star.scale * scaleX, star.scale * scaleX);
              ctx.fillStyle = star.fill;
              ctx.fill(starPath, 'evenodd');
              ctx.strokeStyle = star.stroke;
              ctx.lineWidth = 0.62;
              ctx.lineJoin = 'round';
              ctx.stroke(starPath);
              ctx.restore();
            }
          }
        }
      };

      const drawHorizBatches = (batches: StrandBatch[]) => {
        ctx.lineCap = 'round';
        for (let b = 0; b < batches.length; b++) {
          const batch = batches[b];
          ctx.lineWidth = batch.width * scaleX;
          ctx.beginPath();
          for (let tIdx = firstTileIdx; tIdx <= lastTileIdx; tIdx++) {
            const tileStart = tIdx * TINSEL_TILE_HEIGHT;
            for (let sIdx = 0; sIdx < batch.strands.length; sIdx++) {
              const s = batch.strands[sIdx];
              const localX = tileStart + s.yInTile;
              if (localX < fromX || localX > toX) continue;
              const dy = sampleChainOffset(chain, localX);
              const slope = sampleChainSlope(chain, localX);
              const invLen = 1 / Math.hypot(1, slope);
              const ux = invLen;
              const uy = slope * invLen;
              const nx = -uy;
              const ny = ux;
              const x1 = ledgeLeft + localX;
              const y1 = ledgeTop + dy;
              const x2 = x1 + ux * s.dy * scaleX + nx * s.side * s.reach * scaleX;
              const y2 = y1 + uy * s.dy * scaleX + ny * s.side * s.reach * scaleX;
              ctx.moveTo(x1, y1);
              ctx.lineTo(x2, y2);
            }
          }
          ctx.strokeStyle = batch.color;
          ctx.stroke();
        }
      };

      ctx.save();
      ctx.globalAlpha = alpha;
      drawHorizStars(BACK_STARS);

      ctx.beginPath();
      ctx.moveTo(ledgeLeft + fromX, ledgeTop + sampleChainOffset(chain, fromX));
      for (let i = 0; i < chain.nodes.length; i++) {
        const node = chain.nodes[i];
        if (node.y <= fromX || node.y >= toX) continue;
        ctx.lineTo(ledgeLeft + node.y, ledgeTop + node.dx);
      }
      ctx.lineTo(ledgeLeft + toX, ledgeTop + sampleChainOffset(chain, toX));
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#3f1b07';
      ctx.lineWidth = 4.0 * scaleX;
      ctx.stroke();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = '#e59936';
      ctx.lineWidth = 1.35 * scaleX;
      ctx.stroke();
      ctx.setLineDash([]);

      drawHorizBatches(UNDER_BATCHES);
      drawHorizBatches(MID_BATCHES);
      drawHorizBatches(WISP_BATCHES);
      drawHorizStars(FRONT_STARS);

      ctx.fillStyle = 'rgba(255, 246, 228, 0.78)';
      ctx.beginPath();
      for (let tIdx = firstTileIdx; tIdx <= lastTileIdx; tIdx++) {
        const tileStart = tIdx * TINSEL_TILE_HEIGHT;
        for (let g = 0; g < GLINT_Y_OFFSETS.length; g++) {
          const localX = tileStart + GLINT_Y_OFFSETS[g];
          if (localX < fromX || localX > toX) continue;
          const dy = sampleChainOffset(chain, localX);
          const gx = ledgeLeft + localX;
          const gy = ledgeTop + dy + GLINT_X_OFFSETS[g] * 0.72 * scaleX;
          const r = 0.7 * scaleX;
          ctx.moveTo(gx + r, gy);
          ctx.arc(gx, gy, r, 0, Math.PI * 2);
        }
      }
      ctx.fill();
      ctx.restore();
    },
    []
  );

  // Document-absolute shelf canvas: renders shelf-resting pieces & dangling tails locked to DOM shelves with ZERO scroll lag!
  const drawShelfCanvas = useCallback(
    (geom: ShellGeometry) => {
      const canvas = shelfCanvasRef.current;
      if (!canvas) return;

      const scrollX = window.scrollX;
      const scrollY = window.scrollY;
      const docClientW = document.documentElement.clientWidth || window.innerWidth;
      let docLeft = Math.max(0, Math.floor(geom.shellRect.left + scrollX - 140));
      let docRight = Math.min(
        docClientW + scrollX,
        Math.ceil(geom.shellRect.right + scrollX + 140)
      );
      let docTop = Math.max(0, Math.floor(geom.shellRect.top + scrollY - 50));
      let docBottom = Math.ceil(geom.shellRect.bottom + scrollY + 18);

      const pieces = loosePiecesRef.current;
      for (let i = 0; i < pieces.length; i++) {
        const p = pieces[i];
        if (p.phase !== 'resting' || p.restingSurface !== 'ledge') continue;
        for (let k = 0; k < p.nodes.length; k++) {
          const nd = p.nodes[k];
          docLeft = Math.max(0, Math.min(docLeft, Math.floor(nd.x + scrollX - 32)));
          docRight = Math.min(docClientW + scrollX, Math.max(docRight, Math.ceil(nd.x + scrollX + 32)));
          docTop = Math.max(0, Math.min(docTop, Math.floor(nd.y + scrollY - 32)));
          docBottom = Math.max(docBottom, Math.ceil(nd.y + scrollY + 32));
        }
      }

      const strips = shelfStripsRef.current;
      for (let i = 0; i < strips.length; i++) {
        const s = strips[i];
        const l = ledgeRectsRef.current.get(s.ledgeId);
        if (!l) continue;
        const tailHang = Math.max(
          140,
          s.leftTail && !s.leftTail.detached ? s.leftTail.peeledLength + 40 : 0,
          s.rightTail && !s.rightTail.detached ? s.rightTail.peeledLength + 40 : 0
        );
        docLeft = Math.max(0, Math.min(docLeft, Math.floor(l.left + scrollX - 36)));
        docRight = Math.min(docClientW + scrollX, Math.max(docRight, Math.ceil(l.right + scrollX + 36)));
        docTop = Math.max(0, Math.min(docTop, Math.floor(l.top + scrollY - 40)));
        docBottom = Math.max(docBottom, Math.ceil(l.top + scrollY + tailHang));
      }

      const cssW = Math.max(1, docRight - docLeft);
      const cssH = Math.max(1, docBottom - docTop);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);

      canvas.style.left = `${docLeft}px`;
      canvas.style.top = `${docTop}px`;
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      if (!starPathRef.current && typeof Path2D !== 'undefined') {
        starPathRef.current = new Path2D(HOLLOW_STAR_SVG_PATH);
      }
      const starPath = starPathRef.current;

      const originViewportX = docLeft - scrollX;
      const originViewportY = docTop - scrollY;

      // 1. Dangling / actively peeled tails from both sides
      const overlayMountedForActive = Boolean(overlayCanvasRef.current);
      const activePeelDrag = peelDragRef.current;
      for (const side of ['left', 'right'] as const) {
        const tails = side === 'left' ? leftTailsRef.current : rightTailsRef.current;
        const alpha = side === 'left' ? leftAlphaRef.current : rightAlphaRef.current;
        const restX = (side === 'left' ? geom.leftX : geom.rightX) - originViewportX;
        const stripTopY = geom.topY - originViewportY;

        for (const end of ['upper', 'lower'] as const) {
          const tail = tails[end];
          if (!tail || tail.detached || tail.peeledLength <= 1) continue;
          // Active/swinging tails are drawn on the full-viewport overlay so they never clip.
          // Keep a shelf-canvas fallback while the overlay canvas hasn't mounted yet.
          const renderedOnOverlay =
            overlayMountedForActive &&
            ((activePeelDrag?.side === side && activePeelDrag?.end === end) || tail.active);
          if (renderedOnOverlay) continue;
          drawRibbonAlongNodes(
            ctx,
            tail.nodes,
            tail.peeledLength,
            tail.segmentLen,
            restX,
            stripTopY,
            side,
            geom.scaleX,
            starPath,
            alpha
          );
        }
      }

      // 2. All shelf-resting pieces (pixel-locked to DOM shelves)
      for (let i = 0; i < pieces.length; i++) {
        const piece = pieces[i];
        if (piece.phase !== 'resting' || piece.restingSurface !== 'ledge') continue;
        drawRibbonAlongNodes(
          ctx,
          piece.nodes,
          piece.length,
          piece.segmentLen,
          -originViewportX,
          -originViewportY,
          piece.side,
          geom.scaleX,
          starPath,
          piece.opacity
        );
      }

      // 3. Horizontal Shelf Tinsel Strips + resting peeled shelf tails (pixel-locked to DOM shelves)
      const activeShelfDragId = overlayMountedForActive ? shelfDragRef.current?.ledgeId ?? null : null;
      const activeShelfPeel = shelfPeelDragRef.current;
      for (let i = 0; i < strips.length; i++) {
        const strip = strips[i];
        const ledge = ledgeRectsRef.current.get(strip.ledgeId);
        if (!ledge) continue;
        const lLeft = ledge.left - originViewportX;
        const lTop = ledge.top - originViewportY;
        const stripOnOverlay =
          overlayMountedForActive &&
          (activeShelfDragId === strip.ledgeId || strip.spreading || isChainActive(strip.chain));
        if (!stripOnOverlay) {
          drawHorizontalGluedStripContent(ctx, strip, lLeft, lTop, geom.scaleX, ACTIVE_ALPHA);
        }
        for (const end of ['left', 'right'] as const) {
          const tail = end === 'left' ? strip.leftTail : strip.rightTail;
          if (!tail || tail.detached || tail.peeledLength <= 1) continue;
          const renderedOnOverlay =
            overlayMountedForActive &&
            ((activeShelfPeel?.ledgeId === strip.ledgeId && activeShelfPeel?.end === end) ||
              tail.active);
          if (renderedOnOverlay) continue;
          drawRibbonAlongNodes(
            ctx,
            tail.nodes,
            tail.peeledLength,
            tail.segmentLen,
            lLeft,
            lTop,
            strip.sourceSide,
            geom.scaleX,
            starPath,
            ACTIVE_ALPHA
          );
        }
      }
    },
    [drawHorizontalGluedStripContent, drawRibbonAlongNodes]
  );

  // Full-viewport overlay: renders carried / falling / floor-resting pieces & sparkles (and shelf fallback before shelfCanvas mounts)
  const drawOverlayCanvas = useCallback(
    (geom: ShellGeometry) => {
      const canvas = overlayCanvasRef.current;
      if (!canvas) return;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const targetW = Math.round(vw * dpr);
      const targetH = Math.round(vh * dpr);

      canvas.style.width = `${vw}px`;
      canvas.style.height = `${vh}px`;

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);

      if (!starPathRef.current && typeof Path2D !== 'undefined') {
        starPathRef.current = new Path2D(HOLLOW_STAR_SVG_PATH);
      }
      const starPath = starPathRef.current;
      const shelfCanvasMounted = Boolean(shelfCanvasRef.current);

      // 1. Dangling tails fallback ONLY if shelfCanvas hasn't mounted yet
      if (!shelfCanvasMounted) {
        for (const side of ['left', 'right'] as const) {
          const tails = side === 'left' ? leftTailsRef.current : rightTailsRef.current;
          const alpha = side === 'left' ? leftAlphaRef.current : rightAlphaRef.current;
          const restX = side === 'left' ? geom.leftX : geom.rightX;
          const stripTopY = geom.topY;

          if (tails.upper && !tails.upper.detached && tails.upper.peeledLength > 1) {
            drawRibbonAlongNodes(
              ctx,
              tails.upper.nodes,
              tails.upper.peeledLength,
              tails.upper.segmentLen,
              restX,
              stripTopY,
              side,
              geom.scaleX,
              starPath,
              alpha
            );
          }
          if (tails.lower && !tails.lower.detached && tails.lower.peeledLength > 1) {
            drawRibbonAlongNodes(
              ctx,
              tails.lower.nodes,
              tails.lower.peeledLength,
              tails.lower.segmentLen,
              restX,
              stripTopY,
              side,
              geom.scaleX,
              starPath,
              alpha
            );
          }
        }
      }

      // 1b. Active strip drag / active peeled or swinging tails: full-viewport, never clipped
      const drag = dragRef.current;
      if (drag) {
        const side = drag.side;
        const chain = side === 'left' ? leftChainRef.current : rightChainRef.current;
        const tear = side === 'left' ? leftTearRef.current : rightTearRef.current;
        const tails = side === 'left' ? leftTailsRef.current : rightTailsRef.current;
        const alpha = side === 'left' ? leftAlphaRef.current : rightAlphaRef.current;
        const restX = side === 'left' ? geom.leftX : geom.rightX;
        drawGluedStripContent(ctx, side, chain, tear, tails, restX, geom.topY, geom.scaleX, alpha);
      }
      const peelDrag = peelDragRef.current;
      for (const side of ['left', 'right'] as const) {
        const tails = side === 'left' ? leftTailsRef.current : rightTailsRef.current;
        const alpha = side === 'left' ? leftAlphaRef.current : rightAlphaRef.current;
        const restX = side === 'left' ? geom.leftX : geom.rightX;
        for (const end of ['upper', 'lower'] as const) {
          const tail = tails[end];
          if (!tail || tail.detached || tail.peeledLength <= 1) continue;
          const isActivePeel =
            peelDrag?.side === side && peelDrag?.end === end;
          if (!isActivePeel && !tail.active) continue;
          drawRibbonAlongNodes(
            ctx,
            tail.nodes,
            tail.peeledLength,
            tail.segmentLen,
            restX,
            geom.topY,
            side,
            geom.scaleX,
            starPath,
            alpha
          );
        }
      }

      // 1c. Active/animating shelf strips & swinging shelf peeled tails (never clip)
      const strips = shelfStripsRef.current;
      const activeShelfDragId = shelfDragRef.current?.ledgeId ?? null;
      const activeShelfPeel = shelfPeelDragRef.current;
      for (let i = 0; i < strips.length; i++) {
        const strip = strips[i];
        const ledge = ledgeRectsRef.current.get(strip.ledgeId);
        if (!ledge) continue;
        if (
          !shelfCanvasMounted ||
          activeShelfDragId === strip.ledgeId ||
          strip.spreading ||
          isChainActive(strip.chain)
        ) {
          drawHorizontalGluedStripContent(
            ctx,
            strip,
            ledge.left,
            ledge.top,
            geom.scaleX,
            ACTIVE_ALPHA
          );
        }
        for (const end of ['left', 'right'] as const) {
          const tail = end === 'left' ? strip.leftTail : strip.rightTail;
          if (!tail || tail.detached || tail.peeledLength <= 1) continue;
          const isPeeling =
            activeShelfPeel?.ledgeId === strip.ledgeId && activeShelfPeel?.end === end;
          if (!shelfCanvasMounted || isPeeling || tail.active) {
            drawRibbonAlongNodes(
              ctx,
              tail.nodes,
              tail.peeledLength,
              tail.segmentLen,
              ledge.left,
              ledge.top,
              strip.sourceSide,
              geom.scaleX,
              starPath,
              ACTIVE_ALPHA
            );
          }
        }
      }

      // 2. Viewport-space loose pieces (carried / falling / floor-resting)
      const pieces = loosePiecesRef.current;
      for (let i = 0; i < pieces.length; i++) {
        const piece = pieces[i];
        if (shelfCanvasMounted && piece.phase === 'resting' && piece.restingSurface === 'ledge') {
          continue;
        }
        drawRibbonAlongNodes(
          ctx,
          piece.nodes,
          piece.length,
          piece.segmentLen,
          0,
          0,
          piece.side,
          geom.scaleX,
          starPath,
          piece.opacity
        );
      }

      // 3. Overlay sparkles
      drawSparkles(ctx, looseSparklesRef.current, 0, vh);
    },
    [drawGluedStripContent, drawHorizontalGluedStripContent, drawRibbonAlongNodes, drawSparkles]
  );

  // Side canvases draw static glued strips (active drag/peel is promoted to the full-viewport overlay so it never clips)
  const renderSideCanvas = useCallback(
    (
      canvas: HTMLCanvasElement | null,
      side: TinselSide,
      chain: TinselChain,
      tear: TinselTearState,
      tails: SideTails,
      sparkles: TinselSparkle[],
      restEdgeViewportX: number,
      stripTopViewportY: number,
      scaleX: number,
      alpha: number,
      includeGlued = true
    ) => {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(1, rect.width);
      const cssH = Math.max(1, rect.height);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      const restX = restEdgeViewportX - rect.left;
      const stripTopY = stripTopViewportY - rect.top;

      if (includeGlued) {
        drawGluedStripContent(ctx, side, chain, tear, tails, restX, stripTopY, scaleX, alpha);
      }

      drawSparkles(ctx, sparkles, stripTopY, cssH);
    },
    [drawGluedStripContent, drawSparkles]
  );

  const renderFrame = useCallback(
    (repositionBows = false) => {
      const geom = getGeometry();
      if (!geom) return;
      syncChainHeights(geom.height);
      hydrateFromStorage(geom.height);
      if (repositionBows) {
        readLedgesAndSyncRestingPieces();
      }

      const activeDragSide = overlayCanvasRef.current ? dragRef.current?.side ?? null : null;
      renderSideCanvas(
        leftCanvasRef.current,
        'left',
        leftChainRef.current,
        leftTearRef.current,
        leftTailsRef.current,
        leftSparklesRef.current,
        geom.leftX,
        geom.topY,
        geom.scaleX,
        leftAlphaRef.current,
        activeDragSide !== 'left'
      );
      renderSideCanvas(
        rightCanvasRef.current,
        'right',
        rightChainRef.current,
        rightTearRef.current,
        rightTailsRef.current,
        rightSparklesRef.current,
        geom.rightX,
        geom.topY,
        geom.scaleX,
        rightAlphaRef.current,
        activeDragSide !== 'right'
      );
      syncBowTransforms(geom, repositionBows);
      drawShelfCanvas(geom);
      drawOverlayCanvas(geom);
    },
    [
      drawOverlayCanvas,
      drawShelfCanvas,
      getGeometry,
      hydrateFromStorage,
      readLedgesAndSyncRestingPieces,
      renderSideCanvas,
      syncBowTransforms,
      syncChainHeights,
    ]
  );

  const spawnSparklesAt = useCallback(
    (side: TinselSide, localY: number, count: number, baseVx = 0, localXOffset = 0) => {
      const geom = getGeometry();
      const canvas = side === 'left' ? leftCanvasRef.current : rightCanvasRef.current;
      if (!geom || !canvas) return;

      const chain = side === 'left' ? leftChainRef.current : rightChainRef.current;
      const restEdgeX = side === 'left' ? geom.leftX : geom.rightX;
      const restX = restEdgeX - canvas.getBoundingClientRect().left;
      const originX = restX + sampleChainOffset(chain, localY) + localXOffset;

      const created = createSparkles(originX, localY, count, baseVx);
      const bucketRef = side === 'left' ? leftSparklesRef : rightSparklesRef;
      const merged = bucketRef.current.concat(created);
      bucketRef.current = merged.length > 48 ? merged.slice(merged.length - 48) : merged;
    },
    [getGeometry]
  );

  const cancelRegrow = useCallback((side: TinselSide) => {
    const existing = regrowTimersRef.current[side];
    if (existing !== null) {
      window.clearTimeout(existing);
      regrowTimersRef.current[side] = null;
    }
  }, []);

  const scheduleRegrow = useCallback(
    (side: TinselSide, wake: () => void, allowPeelRestore = false) => {
      cancelRegrow(side);
      const tear = side === 'left' ? leftTearRef.current : rightTearRef.current;
      const canRegrow =
        tear.phase === 'torn' ||
        (allowPeelRestore && (tear.phase === 'peeling' || tear.phase === 'removed'));
      if (!canRegrow) return;
      regrowTimersRef.current[side] = window.setTimeout(() => {
        regrowTimersRef.current[side] = null;
        const current = side === 'left' ? leftTearRef.current : rightTearRef.current;
        const tails = side === 'left' ? leftTailsRef.current : rightTailsRef.current;
        const bowFlight = side === 'left' ? leftBowFlightRef.current : rightBowFlightRef.current;
        const chain = side === 'left' ? leftChainRef.current : rightChainRef.current;
        if (current.phase === 'torn') {
          current.phase = 'regrowing';
          current.regrowProgress = 0;
          const midY = (current.gapTopY + current.gapBottomY) / 2;
          spawnSparklesAt(side, midY, 5, 0);
          wake();
          return;
        }
        if (allowPeelRestore && (current.phase === 'peeling' || current.phase === 'removed')) {
          if (current.phase === 'removed' || (tails.upper?.detached && tails.lower?.detached)) {
            current.gapTopY = 0;
            current.gapBottomY = chain.height;
            tails.upper = null;
            tails.lower = null;
            bowFlight.active = false;
            bowFlight.offscreen = false;
          } else if (tails.upper?.detached && !tails.lower?.detached) {
            current.gapTopY = 0;
            current.gapBottomY = tails.lower
              ? Math.max(current.gapBottomY, tails.lower.anchorY)
              : Math.max(40, tails.upper.origEdgeY);
            tails.upper = null;
            tails.lower = null;
            bowFlight.active = false;
            bowFlight.offscreen = false;
          } else if (tails.lower?.detached && !tails.upper?.detached) {
            current.gapTopY = tails.upper
              ? Math.min(current.gapTopY, tails.upper.anchorY)
              : Math.max(0, tails.lower.origEdgeY);
            current.gapBottomY = chain.height;
            tails.upper = null;
            tails.lower = null;
          } else {
            current.gapTopY = tails.upper
              ? Math.min(current.gapTopY, tails.upper.anchorY)
              : current.gapTopY;
            current.gapBottomY = tails.lower
              ? Math.max(current.gapBottomY, tails.lower.anchorY)
              : current.gapBottomY;
            tails.upper = null;
            tails.lower = null;
          }
          current.phase = 'regrowing';
          current.regrowProgress = 0;
          const midY = (current.gapTopY + current.gapBottomY) / 2;
          spawnSparklesAt(side, midY, 7, 0);
          persistCurrentState();
          syncOverlayVisibility();
          wake();
        }
      }, TINSEL_REGROW_DELAY_MS);
    },
    [cancelRegrow, persistCurrentState, spawnSparklesAt, syncOverlayVisibility]
  );

  const tickRef = useRef<(now: number) => void>(() => {});

  const ensureAnimating = useCallback(() => {
    if (shelfRootTimerRef.current !== null) {
      window.clearTimeout(shelfRootTimerRef.current);
      shelfRootTimerRef.current = null;
    }
    if (rafRef.current === null && idleSleepStartedAtRef.current > 0) {
      const sleptSec = Math.max(0, (performance.now() - idleSleepStartedAtRef.current) / 1000);
      idleSleepStartedAtRef.current = 0;
      if (sleptSec > 0) {
        const list = loosePiecesRef.current;
        for (let i = 0; i < list.length; i++) {
          const p = list[i];
          if (p.phase === 'resting' && p.restingSurface === 'ledge' && !p.fadingOut) {
            p.restAgeSeconds += sleptSec;
          }
        }
      }
    }
    if (rafRef.current === null) {
      lastFrameTimeRef.current = performance.now();
      rafRef.current = window.requestAnimationFrame((t) => tickRef.current(t));
    }
  }, []);

  const triggerTearOff = useCallback(
    (
      side: TinselSide,
      localY: number,
      cursorX: number,
      cursorY: number,
      stickyCursor: boolean,
      vx = 0
    ) => {
      // Only block if cursor is literally already carrying another piece right now
      if (getCarriedPiece() !== null) return;
      const geom = getGeometry();
      if (!geom) return;
      const tear = side === 'left' ? leftTearRef.current : rightTearRef.current;
      if (tear.phase !== 'intact') return;

      const chain = side === 'left' ? leftChainRef.current : rightChainRef.current;
      const gap = computeTearGap(chain.height, localY);
      tear.phase = 'torn';
      tear.wearSeconds = 0;
      tear.gapTopY = gap.gapTopY;
      tear.gapBottomY = gap.gapBottomY;
      tear.regrowProgress = 0;

      const tails = side === 'left' ? leftTailsRef.current : rightTailsRef.current;
      tails.upper = createPeeledTail('upper', gap.gapTopY, gap.gapTopY, false);
      tails.lower = createPeeledTail('lower', gap.gapBottomY, gap.gapBottomY, false);

      if (dragRef.current?.side === side) {
        dragRef.current = null;
        setDraggingSide(null);
        document.body.style.cursor = '';
      }

      pieceCounterRef.current += 1;
      const pieceId = `tinsel-${side}-${pieceCounterRef.current}`;
      loosePiecesRef.current.push(
        createLoosePiece(
          pieceId,
          side,
          cursorX,
          cursorY,
          stickyCursor,
          gap.gapBottomY - gap.gapTopY,
          undefined,
          vx,
          'piece'
        )
      );
      syncOverlayVisibility();

      spawnSparklesAt(side, gap.gapTopY, 6, vx * 0.25);
      spawnSparklesAt(side, gap.gapBottomY, 4, -vx * 0.2);
      looseSparklesRef.current = looseSparklesRef.current.concat(
        createSparkles(cursorX, cursorY, 6, vx * 0.25)
      );
      ensureAnimating();
    },
    [ensureAnimating, getCarriedPiece, getGeometry, spawnSparklesAt, syncOverlayVisibility]
  );

  const detachPeeledEnd = useCallback(
    (side: TinselSide, end: TinselPeelEnd, cursorX: number, cursorY: number) => {
      const geom = getGeometry();
      if (!geom) return;
      const tear = side === 'left' ? leftTearRef.current : rightTearRef.current;
      const tails = side === 'left' ? leftTailsRef.current : rightTailsRef.current;
      const tail = tails[end];
      if (!tail || tail.detached) return;

      const remainingLength =
        end === 'upper'
          ? Math.max(84, tail.origEdgeY)
          : Math.max(84, geom.height - tail.origEdgeY);

      tail.detached = true;
      tail.active = false;
      tail.nodes = [];
      cancelRegrow(side);

      if (peelDragRef.current?.side === side && peelDragRef.current.end === end) {
        peelDragRef.current = null;
        setDraggingSide(null);
        document.body.style.cursor = '';
      }

      // Upper strip completely torn off -> launch silver bow flying off the page!
      if (end === 'upper') {
        const bowX = side === 'left' ? geom.leftX : geom.rightX;
        const bowY = geom.topY + 2 * geom.scaleX;
        const flight = launchBowFlight(side, bowX, bowY, side === 'left' ? -180 : 180);
        if (side === 'left') leftBowFlightRef.current = flight;
        else rightBowFlightRef.current = flight;
        looseSparklesRef.current = looseSparklesRef.current.concat(
          createSparkles(bowX, bowY, 10, flight.vx * 0.3)
        );
      }

      const isFullyRemoved =
        (!tails.upper || tails.upper.detached) &&
        (!tails.lower || tails.lower.detached);
      tear.phase = isFullyRemoved ? 'removed' : 'peeling';

      // Push detached strip onto the loose pieces array (never overwrites other dropped pieces!)
      pieceCounterRef.current += 1;
      const pieceId = `tinsel-strip-${side}-${end}-${pieceCounterRef.current}`;
      loosePiecesRef.current.push(
        createLoosePiece(
          pieceId,
          side,
          cursorX,
          cursorY,
          false, // drops when user releases mouse button
          Math.min(280, remainingLength),
          12,
          0,
          isFullyRemoved ? 'removed' : 'strip'
        )
      );
      syncOverlayVisibility();

      spawnSparklesAt(side, tail.anchorY, 8, side === 'left' ? -90 : 90);
      persistCurrentState();
      ensureAnimating();
    },
    [
      cancelRegrow,
      ensureAnimating,
      getGeometry,
      persistCurrentState,
      spawnSparklesAt,
      syncOverlayVisibility,
    ]
  );

  const dropCarriedPiece = useCallback(() => {
    const piece = getCarriedPiece();
    if (!piece) return;
    piece.phase = 'falling';
    piece.restAgeSeconds = 0;
    piece.floorContactSeconds = 0;
    if (
      !dragRef.current &&
      !peelDragRef.current &&
      !shelfDragRef.current &&
      !shelfPeelDragRef.current &&
      document.body.style.cursor === 'grabbing'
    ) {
      document.body.style.cursor = '';
    }
    ensureAnimating();
  }, [ensureAnimating, getCarriedPiece]);

  const restoreAllTinsel = useCallback(() => {
    cancelRegrow('left');
    cancelRegrow('right');
    if (shelfRootTimerRef.current !== null) {
      window.clearTimeout(shelfRootTimerRef.current);
      shelfRootTimerRef.current = null;
    }
    idleSleepStartedAtRef.current = 0;
    for (const timer of fallbackTimersRef.current.values()) {
      window.clearTimeout(timer);
    }
    fallbackTimersRef.current.clear();

    clearPersistedTinselState();
    dragRef.current = null;
    peelDragRef.current = null;
    shelfDragRef.current = null;
    shelfPeelDragRef.current = null;
    setDraggingSide(null);
    document.body.style.cursor = '';

    leftTearRef.current = createTinselTearState();
    rightTearRef.current = createTinselTearState();
    leftTailsRef.current = { upper: null, lower: null };
    rightTailsRef.current = { upper: null, lower: null };
    leftBowFlightRef.current = createBowFlightState();
    rightBowFlightRef.current = createBowFlightState();
    settleChain(leftChainRef.current);
    settleChain(rightChainRef.current);
    loosePiecesRef.current = [];
    shelfStripsRef.current = [];
    syncCoveredLedges();
    setTinselMotionPoints([]);
    syncOverlayVisibility();

    spawnSparklesAt('left', 40, 8, -40);
    spawnSparklesAt('right', 40, 8, 40);
    emitTinselState({ damaged: false });
    renderFrame(true);
    ensureAnimating();
  }, [cancelRegrow, ensureAnimating, renderFrame, spawnSparklesAt, syncCoveredLedges, syncOverlayVisibility]);

  const detachShelfStripToCarried = useCallback(
    (strip: ShelfTinselStrip, cursorX: number, cursorY: number) => {
      if (shelfDragRef.current?.ledgeId === strip.ledgeId) {
        shelfDragRef.current = null;
      }
      if (shelfPeelDragRef.current?.ledgeId === strip.ledgeId) {
        shelfPeelDragRef.current = null;
      }
      if (document.body.style.cursor === 'grabbing') {
        document.body.style.cursor = '';
      }

      const idx = shelfStripsRef.current.indexOf(strip);
      if (idx >= 0) {
        shelfStripsRef.current.splice(idx, 1);
      }
      syncCoveredLedges();

      const gluedSpan = Math.max(0, strip.gluedRight - strip.gluedLeft);
      const leftPeeled =
        strip.leftTail && !strip.leftTail.detached ? strip.leftTail.peeledLength : 0;
      const rightPeeled =
        strip.rightTail && !strip.rightTail.detached ? strip.rightTail.peeledLength : 0;
      const totalLen = Math.min(280, Math.max(96, gluedSpan + leftPeeled + rightPeeled));

      pieceCounterRef.current += 1;
      const pieceId = `tinsel-shelf-${strip.ledgeId}-${pieceCounterRef.current}`;
      loosePiecesRef.current.push(
        createLoosePiece(
          pieceId,
          strip.sourceSide,
          cursorX,
          cursorY,
          false,
          totalLen,
          12,
          0,
          'piece'
        )
      );

      const midX = strip.lastLedgeLeft + (strip.gluedLeft + strip.gluedRight) * 0.5;
      looseSparklesRef.current = looseSparklesRef.current.concat(
        createSparkles(cursorX, cursorY, 7, 0),
        createSparkles(midX, strip.lastLedgeTop, 5, 0)
      );
      syncOverlayVisibility();
      ensureAnimating();
    },
    [ensureAnimating, syncCoveredLedges, syncOverlayVisibility]
  );

  const findShelfPeelHit = useCallback(
    (
      strip: ShelfTinselStrip,
      ledge: TinselLedge,
      clientX: number,
      clientY: number
    ): { end: ShelfTinselEnd; nodeIdx: number; dist: number } | null => {
      const localX = clientX - ledge.left;
      const localY = clientY - ledge.top;
      let best: { end: ShelfTinselEnd; nodeIdx: number; dist: number } | null = null;
      for (const end of ['left', 'right'] as const) {
        const tail = end === 'left' ? strip.leftTail : strip.rightTail;
        if (!tail || tail.detached || tail.peeledLength <= 1) continue;
        let bestDist = Math.hypot(localX - tail.anchorOffset, localY);
        let bestIdx = 0;
        for (let i = 1; i < tail.nodes.length; i++) {
          const d = Math.hypot(localX - tail.nodes[i].x, localY - tail.nodes[i].y);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        }
        if (bestDist <= TINSEL_PEEL_EDGE_HIT_PX && (!best || bestDist < best.dist)) {
          best = { end, nodeIdx: bestIdx, dist: bestDist };
        }
      }
      return best;
    },
    []
  );

  const findShelfStripHit = useCallback(
    (
      clientX: number,
      clientY: number,
      target: EventTarget | null
    ): { strip: ShelfTinselStrip; ledge: TinselLedge; localX: number } | null => {
      const isInteractiveTarget =
        target instanceof Element &&
        Boolean(target.closest('button, a, input, select, textarea, [role="button"], [role="tab"]'));
      const strips = shelfStripsRef.current;
      for (let i = 0; i < strips.length; i++) {
        const strip = strips[i];
        const ledge = ledgeRectsRef.current.get(strip.ledgeId);
        if (!ledge) continue;
        const localX = clientX - ledge.left;
        if (localX < strip.gluedLeft - 10 || localX > strip.gluedRight + 10) continue;
        const clampedX = Math.max(0, Math.min(strip.width, localX));
        const dy = sampleChainOffset(strip.chain, clampedX);
        const relY = clientY - (ledge.top + dy);
        if (relY < -11 || relY > 10) continue;
        if (clientY > ledge.top + 4 && isInteractiveTarget) continue;
        return { strip, ledge, localX };
      }
      return null;
    },
    []
  );

  const startShelfPeelDrag = useCallback(
    (
      strip: ShelfTinselStrip,
      end: ShelfTinselEnd,
      e: PointerEvent | React.PointerEvent,
      grabbedNodeIdx?: number
    ) => {
      const tail = end === 'left' ? strip.leftTail : strip.rightTail;
      let grabFrac = 0;
      let startNodeX = tail ? tail.anchorOffset : end === 'left' ? 0 : strip.width;
      let startNodeY = 0;
      if (tail && tail.nodes.length >= 2 && typeof grabbedNodeIdx === 'number' && grabbedNodeIdx >= 1) {
        const clampedIdx = Math.max(1, Math.min(tail.nodes.length - 1, grabbedNodeIdx));
        grabFrac = clampedIdx / (tail.nodes.length - 1);
        startNodeX = tail.nodes[clampedIdx].x;
        startNodeY = tail.nodes[clampedIdx].y;
      }
      shelfPeelDragRef.current = {
        ledgeId: strip.ledgeId,
        end,
        grabFrac,
        startCursorX: e.clientX,
        startCursorY: e.clientY,
        startNodeX,
        startNodeY,
      };
      cursorPosRef.current = { x: e.clientX, y: e.clientY };
      if (e.pointerType === 'mouse') {
        document.body.style.cursor = 'grabbing';
      }
      looseSparklesRef.current = looseSparklesRef.current.concat(
        createSparkles(
          strip.lastLedgeLeft + (tail ? tail.anchorOffset : startNodeX),
          strip.lastLedgeTop,
          3,
          end === 'left' ? -30 : 30
        )
      );
      syncOverlayVisibility();
      ensureAnimating();
    },
    [ensureAnimating, syncOverlayVisibility]
  );

  const tick = useCallback(
    (now: number) => {
      if (shelfRootTimerRef.current !== null) {
        window.clearTimeout(shelfRootTimerRef.current);
        shelfRootTimerRef.current = null;
      }
      idleSleepStartedAtRef.current = 0;

      const dt = lastFrameTimeRef.current
        ? Math.min(0.032, (now - lastFrameTimeRef.current) / 1000)
        : 0.016;
      lastFrameTimeRef.current = now;

      const geom = getGeometry();
      const stripHeight = geom ? geom.height : leftChainRef.current.height;
      const drag = dragRef.current;
      const peelDrag = peelDragRef.current;

      stepTinselChain(
        leftChainRef.current,
        dt,
        drag && drag.side === 'left' ? { y: drag.y, rawDx: drag.rawDx } : null
      );
      stepTinselChain(
        rightChainRef.current,
        dt,
        drag && drag.side === 'right' ? { y: drag.y, rawDx: drag.rawDx } : null
      );

      // Update wear for intact sides ONLY while actively stretching (never from residual post-release sway or plain clicks)
      const leftStretching = drag?.side === 'left' && isDragActivelyStretching(drag);
      const rightStretching = drag?.side === 'right' && isDragActivelyStretching(drag);
      const leftIntensity = getChainActivityIntensity(leftChainRef.current);
      const rightIntensity = getChainActivityIntensity(rightChainRef.current);
      const leftWorn = stepTinselWear(
        leftTearRef.current,
        dt,
        leftStretching && leftIntensity.isShakingHard
      );
      const rightWorn = stepTinselWear(
        rightTearRef.current,
        dt,
        rightStretching && rightIntensity.isShakingHard
      );

      if (drag && getCarriedPiece() === null) {
        const activeStretching = drag.side === 'left' ? leftStretching : rightStretching;
        const activeWorn = drag.side === 'left' ? leftWorn : rightWorn;
        if (activeStretching && activeWorn) {
          triggerTearOff(
            drag.side,
            drag.y,
            cursorPosRef.current.x,
            cursorPosRef.current.y,
            false,
            drag.rawDx * 2
          );
        }
      }

      // Smooth fade-in once 5s post-cleanup timer finishes (including restored peeled/removed sides)
      let completedAnyRegrow = false;
      for (const side of ['left', 'right'] as const) {
        const tear = side === 'left' ? leftTearRef.current : rightTearRef.current;
        if (tear.phase === 'regrowing') {
          tear.regrowProgress = Math.min(1, tear.regrowProgress + dt * 1.9);
          if (tear.regrowProgress >= 1) {
            tear.phase = 'intact';
            tear.wearSeconds = 0;
            tear.gapTopY = 0;
            tear.gapBottomY = 0;
            tear.regrowProgress = 1;
            const tails = side === 'left' ? leftTailsRef.current : rightTailsRef.current;
            tails.upper = null;
            tails.lower = null;
            completedAnyRegrow = true;
          }
        }
      }
      if (completedAnyRegrow) {
        persistCurrentState();
        if (geom) syncBowTransforms(geom, true);
        syncOverlayVisibility();
      }

      // Step dangling / peeling tails on vertical sides
      let tailsActive = false;
      for (const side of ['left', 'right'] as const) {
        const tails = side === 'left' ? leftTailsRef.current : rightTailsRef.current;
        for (const end of ['upper', 'lower'] as const) {
          const tail = tails[end];
          if (!tail || tail.detached) continue;
          const isPeelingThis = peelDrag?.side === side && peelDrag.end === end;
          const grabNodeIdx =
            isPeelingThis && peelDrag
              ? tail.nodes.length >= 2
                ? peelDrag.grabFrac >= 0.99
                  ? tail.nodes.length - 1
                  : Math.max(1, Math.min(tail.nodes.length - 1, Math.round(peelDrag.grabFrac * (tail.nodes.length - 1))))
                : 1
              : undefined;
          const target =
            isPeelingThis && geom && peelDrag
              ? {
                  x: peelDrag.startNodeX + (cursorPosRef.current.x - peelDrag.startCursorX),
                  y: peelDrag.startNodeY + (cursorPosRef.current.y - peelDrag.startCursorY),
                }
              : null;
          const res = stepPeeledTail(tail, stripHeight, dt, target, grabNodeIdx);
          if (res.peeledMore && now - lastDragSparkleRef.current > 95) {
            lastDragSparkleRef.current = now;
            spawnSparklesAt(side, tail.anchorY, 1, side === 'left' ? -45 : 45);
            syncOverlayVisibility();
          }
          if (res.detachedNow) {
            detachPeeledEnd(side, end, cursorPosRef.current.x, cursorPosRef.current.y);
          } else if (tail.active || isPeelingThis) {
            tailsActive = true;
          }
        }
      }

      // Step flying silver bows
      const leftBowFlying = stepBowFlight(
        leftBowFlightRef.current,
        dt,
        window.innerWidth,
        window.innerHeight
      );
      const rightBowFlying = stepBowFlight(
        rightBowFlightRef.current,
        dt,
        window.innerWidth,
        window.innerHeight
      );

      // Step ALL loose carried / falling / resting pieces against shelves and floor
      const { ledges, wokeAny } = readLedgesAndSyncRestingPieces();
      let anyLooseAnimating = false;
      const pieces = loosePiecesRef.current;
      let removedAnyPiece = false;
      let surfaceTransitioned = wokeAny;
      for (let i = pieces.length - 1; i >= 0; i--) {
        const piece = pieces[i];
        const prevPhase = piece.phase;
        const justLanded = stepLoosePiece(
          piece,
          dt,
          cursorPosRef.current.x,
          cursorPosRef.current.y,
          window.innerWidth,
          window.innerHeight,
          ledges
        );
        if (piece.phase !== prevPhase) {
          surfaceTransitioned = true;
        }
        if (justLanded) {
          surfaceTransitioned = true;
          const surface = piece.restingSurface === 'ledge' ? 'ledge' : 'floor';
          emitTinselDropped({
            id: piece.id,
            side: piece.side,
            x: piece.landedX,
            y: piece.landedY,
            kind: piece.kind,
            surface,
          });
          const snowActive = Boolean(document.querySelector('[data-snow-layer="drifts"]'));
          if (!snowActive && surface !== 'ledge') {
            const existing = fallbackTimersRef.current.get(piece.id);
            if (existing !== undefined) window.clearTimeout(existing);
            const timerId = window.setTimeout(() => {
              fallbackTimersRef.current.delete(piece.id);
              const target = loosePiecesRef.current.find((p) => p.id === piece.id);
              if (target && !target.fadingOut) {
                target.fadingOut = true;
                looseSparklesRef.current = looseSparklesRef.current.concat(
                  createSparkles(target.landedX, target.landedY, 6, 0)
                );
                scheduleRegrow(target.side, ensureAnimating);
                ensureAnimating();
              }
            }, 2500);
            fallbackTimersRef.current.set(piece.id, timerId);
          }
        }

        // Shelf rooting: after 5s motionless on a free shelf, smoothly stretch across the full shelf and regrow source side
        if (
          !piece.fadingOut &&
          piece.phase === 'resting' &&
          piece.restingSurface === 'ledge' &&
          piece.restingLedgeId &&
          piece.restAgeSeconds >= TINSEL_SHELF_ROOT_SECONDS &&
          !shelfStripsRef.current.some((s) => s.ledgeId === piece.restingLedgeId)
        ) {
          const currLedge = ledges.find((l) => l.id === piece.restingLedgeId);
          if (currLedge) {
            const newStrip = createShelfTinselFromPiece(piece, currLedge);
            shelfStripsRef.current.push(newStrip);
            const fallbackTimer = fallbackTimersRef.current.get(piece.id);
            if (fallbackTimer !== undefined) {
              window.clearTimeout(fallbackTimer);
              fallbackTimersRef.current.delete(piece.id);
            }
            pieces.splice(i, 1);
            removedAnyPiece = true;
            surfaceTransitioned = true;
            syncCoveredLedges();
            emitTinselShelfSnowClear({ ledgeId: currLedge.id });
            const midX =
              currLedge.left + (newStrip.startLeftOffset + newStrip.startRightOffset) * 0.5;
            looseSparklesRef.current = looseSparklesRef.current.concat(
              createSparkles(midX, currLedge.top, 8, 0)
            );
            scheduleRegrow(piece.side, ensureAnimating, true);
            continue;
          }
        }

        if (piece.fadingOut && piece.opacity <= 0.01) {
          pieces.splice(i, 1);
          removedAnyPiece = true;
        } else if (
          piece.phase !== 'resting' ||
          piece.fadingOut ||
          piece.restAgeSeconds < 0.8
        ) {
          anyLooseAnimating = true;
        }
      }

      // Step anchored horizontal shelf tinsel strips (smooth spread, spring wiggle, left/right edge peeling)
      let shelfAnimating = false;
      const shelfDrag = shelfDragRef.current;
      const shelfPeelDrag = shelfPeelDragRef.current;
      const strips = shelfStripsRef.current;
      for (let sIdx = strips.length - 1; sIdx >= 0; sIdx--) {
        const strip = strips[sIdx];
        const currLedge = ledges.find((l) => l.id === strip.ledgeId);
        if (currLedge) {
          strip.lastLedgeLeft = currLedge.left;
          strip.lastLedgeTop = currLedge.top;
        }
        const spreadingNow = stepShelfTinselSpread(strip, dt);
        if (spreadingNow) {
          shelfAnimating = true;
        }

        stepTinselChain(
          strip.chain,
          dt,
          shelfDrag && shelfDrag.ledgeId === strip.ledgeId
            ? { y: shelfDrag.x, rawDx: shelfDrag.rawDy, maxPull: TINSEL_SHELF_MAX_PULL_PX }
            : null
        );
        if (isChainActive(strip.chain)) {
          shelfAnimating = true;
        }

        let detachedStrip = false;
        for (const end of ['left', 'right'] as const) {
          const tail = end === 'left' ? strip.leftTail : strip.rightTail;
          if (!tail || tail.detached) continue;
          const isPeelingThis =
            shelfPeelDrag?.ledgeId === strip.ledgeId && shelfPeelDrag?.end === end;
          const grabNodeIdx =
            isPeelingThis && shelfPeelDrag
              ? tail.nodes.length >= 2
                ? shelfPeelDrag.grabFrac >= 0.99
                  ? tail.nodes.length - 1
                  : Math.max(
                      1,
                      Math.min(
                        tail.nodes.length - 1,
                        Math.round(shelfPeelDrag.grabFrac * (tail.nodes.length - 1))
                      )
                    )
                : 1
              : undefined;
          const otherBoundaryOffset =
            end === 'left'
              ? strip.rightTail && !strip.rightTail.detached
                ? strip.rightTail.anchorOffset
                : strip.width
              : strip.leftTail && !strip.leftTail.detached
                ? strip.leftTail.anchorOffset
                : 0;
          const target =
            isPeelingThis && currLedge && shelfPeelDrag
              ? {
                  x: shelfPeelDrag.startNodeX + (cursorPosRef.current.x - shelfPeelDrag.startCursorX),
                  y: shelfPeelDrag.startNodeY + (cursorPosRef.current.y - shelfPeelDrag.startCursorY),
                }
              : null;
          const res = stepShelfPeeledTail(
            tail,
            strip.width,
            otherBoundaryOffset,
            dt,
            target,
            grabNodeIdx
          );
          if (res.peeledMore && now - lastDragSparkleRef.current > 95) {
            lastDragSparkleRef.current = now;
            looseSparklesRef.current = looseSparklesRef.current.concat(
              createSparkles(
                strip.lastLedgeLeft + tail.anchorOffset,
                strip.lastLedgeTop,
                1,
                end === 'left' ? 35 : -35
              )
            );
            surfaceTransitioned = true;
          }
          if (res.detachedNow) {
            detachShelfStripToCarried(strip, cursorPosRef.current.x, cursorPosRef.current.y);
            detachedStrip = true;
            break;
          } else if (tail.active || isPeelingThis) {
            shelfAnimating = true;
          }
        }
        if (!detachedStrip && shelfStripsRef.current[sIdx] === strip) {
          strip.gluedLeft = strip.spreading
            ? strip.gluedLeft
            : strip.leftTail && !strip.leftTail.detached
              ? strip.leftTail.anchorOffset
              : 0;
          strip.gluedRight = strip.spreading
            ? strip.gluedRight
            : strip.rightTail && !strip.rightTail.detached
              ? strip.rightTail.anchorOffset
              : strip.width;
        }
      }

      if (removedAnyPiece || surfaceTransitioned) {
        syncOverlayVisibility();
      }

      let hasActiveTailNow = Boolean(
        peelDragRef.current || shelfPeelDragRef.current || shelfDragRef.current
      );
      if (!hasActiveTailNow) {
        for (const side of ['left', 'right'] as const) {
          const tails = side === 'left' ? leftTailsRef.current : rightTailsRef.current;
          for (const end of ['upper', 'lower'] as const) {
            const tail = tails[end];
            if (tail && !tail.detached && tail.active) {
              hasActiveTailNow = true;
              break;
            }
          }
          if (hasActiveTailNow) break;
        }
      }
      if (!hasActiveTailNow) {
        for (let sIdx = 0; sIdx < shelfStripsRef.current.length; sIdx++) {
          const s = shelfStripsRef.current[sIdx];
          if (
            s.spreading ||
            isChainActive(s.chain) ||
            (s.leftTail && !s.leftTail.detached && s.leftTail.active) ||
            (s.rightTail && !s.rightTail.detached && s.rightTail.active)
          ) {
            hasActiveTailNow = true;
            break;
          }
        }
      }
      if (activeTailVisibilityRef.current !== hasActiveTailNow) {
        activeTailVisibilityRef.current = hasActiveTailNow;
        syncOverlayVisibility();
      }

      // Publish dense moving tinsel points so SnowfallOverlay blows snow & feather-dusts shelves cleanly
      const motionPoints: TinselMotionPoint[] = [];
      const pushSampledNode = (
        x: number,
        y: number,
        px: number,
        py: number,
        minSpeed = 12
      ): { vx: number; vy: number } | null => {
        const vx = Math.max(-900, Math.min(900, (x - px) / dt));
        const vy = Math.max(-900, Math.min(900, (y - py) / dt));
        if (vx * vx + vy * vy >= minSpeed * minSpeed) {
          motionPoints.push({ x, y, vx, vy, duster: true });
          return { vx, vy };
        }
        return null;
      };

      for (let i = 0; i < pieces.length; i++) {
        const piece = pieces[i];
        if (piece.phase !== 'carried' && piece.phase !== 'falling') continue;
        const nodes = piece.nodes;
        const n = nodes.length;
        if (n < 2) continue;
        const minSpeed = piece.phase === 'carried' ? 10 : 18;
        let prevSampled: { vx: number; vy: number } | null = null;
        for (let idx = 0; idx < n; idx++) {
          const nd = nodes[idx];
          const pushed = pushSampledNode(nd.x, nd.y, nd.px, nd.py, minSpeed);
          if (idx > 0 && (pushed || prevSampled)) {
            const prevNd = nodes[idx - 1];
            const segDist = Math.hypot(nd.x - prevNd.x, nd.y - prevNd.y);
            if (segDist > 10) {
              const mx = (prevNd.x + nd.x) * 0.5;
              const my = (prevNd.y + nd.y) * 0.5;
              const mpx = (prevNd.px + nd.px) * 0.5;
              const mpy = (prevNd.py + nd.py) * 0.5;
              pushSampledNode(mx, my, mpx, mpy, minSpeed * 0.8);
            }
          }
          prevSampled = pushed;
        }
      }

      if (geom) {
        for (const side of ['left', 'right'] as const) {
          const tails = side === 'left' ? leftTailsRef.current : rightTailsRef.current;
          const restEdgeX = side === 'left' ? geom.leftX : geom.rightX;
          for (const end of ['upper', 'lower'] as const) {
            const tail = tails[end];
            if (!tail || tail.detached || tail.nodes.length < 2) continue;
            const isPeelingThis = peelDrag?.side === side && peelDrag.end === end;
            if (!tail.active && !isPeelingThis) continue;
            const nodes = tail.nodes;
            const n = nodes.length;
            for (let idx = 1; idx < n; idx++) {
              const nd = nodes[idx];
              pushSampledNode(
                restEdgeX + nd.x,
                geom.topY + nd.y,
                restEdgeX + nd.px,
                geom.topY + nd.py,
                14
              );
            }
          }
        }
      }

      for (let sIdx = 0; sIdx < shelfStripsRef.current.length; sIdx++) {
        const strip = shelfStripsRef.current[sIdx];
        const ledge = ledgeRectsRef.current.get(strip.ledgeId);
        if (!ledge) continue;
        if (isChainActive(strip.chain)) {
          for (let k = 1; k < strip.chain.nodes.length - 1; k += 2) {
            const nd = strip.chain.nodes[k];
            if (nd.y < strip.gluedLeft || nd.y > strip.gluedRight) continue;
            const vy = Math.max(-900, Math.min(900, nd.vx));
            if (Math.abs(vy) >= 18) {
              motionPoints.push({
                x: ledge.left + nd.y,
                y: ledge.top + nd.dx,
                vx: 0,
                vy,
                duster: true,
              });
            }
          }
        }
        for (const end of ['left', 'right'] as const) {
          const tail = end === 'left' ? strip.leftTail : strip.rightTail;
          if (!tail || tail.detached || tail.nodes.length < 2) continue;
          const isPeelingThis =
            shelfPeelDrag?.ledgeId === strip.ledgeId && shelfPeelDrag?.end === end;
          if (!tail.active && !isPeelingThis) continue;
          for (let idx = 1; idx < tail.nodes.length; idx++) {
            const nd = tail.nodes[idx];
            pushSampledNode(
              ledge.left + nd.x,
              ledge.top + nd.y,
              ledge.left + nd.px,
              ledge.top + nd.py,
              14
            );
          }
        }
      }
      setTinselMotionPoints(motionPoints);

      if (leftSparklesRef.current.length > 0) {
        leftSparklesRef.current = stepSparkles(leftSparklesRef.current, dt);
      }
      if (rightSparklesRef.current.length > 0) {
        rightSparklesRef.current = stepSparkles(rightSparklesRef.current, dt);
      }
      if (looseSparklesRef.current.length > 0) {
        looseSparklesRef.current = stepSparkles(looseSparklesRef.current, dt);
        if (looseSparklesRef.current.length === 0) {
          syncOverlayVisibility();
        }
      }

      const leftActive = isChainActive(leftChainRef.current);
      const rightActive = isChainActive(rightChainRef.current);

      const leftTargetAlpha =
        drag?.side === 'left' ||
        peelDrag?.side === 'left' ||
        hoveredSideRef.current === 'left' ||
        leftActive
          ? ACTIVE_ALPHA
          : REST_ALPHA;
      const rightTargetAlpha =
        drag?.side === 'right' ||
        peelDrag?.side === 'right' ||
        hoveredSideRef.current === 'right' ||
        rightActive
          ? ACTIVE_ALPHA
          : REST_ALPHA;

      const alphaBlend = 1 - Math.exp(-10 * dt);
      leftAlphaRef.current += (leftTargetAlpha - leftAlphaRef.current) * alphaBlend;
      rightAlphaRef.current += (rightTargetAlpha - rightAlphaRef.current) * alphaBlend;

      const leftAlphaSettled = Math.abs(leftTargetAlpha - leftAlphaRef.current) < 0.004;
      const rightAlphaSettled = Math.abs(rightTargetAlpha - rightAlphaRef.current) < 0.004;
      if (leftAlphaSettled) leftAlphaRef.current = leftTargetAlpha;
      if (rightAlphaSettled) rightAlphaRef.current = rightTargetAlpha;

      setLeftMotionState((prev) => {
        const next =
          drag?.side === 'left' || peelDrag?.side === 'left'
            ? 'dragging'
            : leftActive
              ? 'vibrating'
              : 'idle';
        return prev === next ? prev : next;
      });
      setRightMotionState((prev) => {
        const next =
          drag?.side === 'right' || peelDrag?.side === 'right'
            ? 'dragging'
            : rightActive
              ? 'vibrating'
              : 'idle';
        return prev === next ? prev : next;
      });

      renderFrame(false);

      const regrowingAny =
        leftTearRef.current.phase === 'regrowing' ||
        rightTearRef.current.phase === 'regrowing';

      const wearCooling =
        leftTearRef.current.wearSeconds > 0 || rightTearRef.current.wearSeconds > 0;

      const stillRunning =
        drag !== null ||
        peelDrag !== null ||
        shelfDrag !== null ||
        shelfPeelDrag !== null ||
        leftActive ||
        rightActive ||
        tailsActive ||
        shelfAnimating ||
        leftBowFlying ||
        rightBowFlying ||
        anyLooseAnimating ||
        regrowingAny ||
        wearCooling ||
        !leftAlphaSettled ||
        !rightAlphaSettled ||
        leftSparklesRef.current.length > 0 ||
        rightSparklesRef.current.length > 0 ||
        looseSparklesRef.current.length > 0;

      if (stillRunning) {
        rafRef.current = window.requestAnimationFrame((t) => tickRef.current(t));
      } else {
        settleChain(leftChainRef.current);
        settleChain(rightChainRef.current);
        setTinselMotionPoints([]);
        rafRef.current = null;
        lastFrameTimeRef.current = 0;
        renderFrame(false);

        let minRootRemainingSec = Infinity;
        for (let i = 0; i < pieces.length; i++) {
          const p = pieces[i];
          if (
            !p.fadingOut &&
            p.phase === 'resting' &&
            p.restingSurface === 'ledge' &&
            p.restingLedgeId &&
            !shelfStripsRef.current.some((s) => s.ledgeId === p.restingLedgeId)
          ) {
            const rem = Math.max(0, TINSEL_SHELF_ROOT_SECONDS - p.restAgeSeconds);
            if (rem < minRootRemainingSec) minRootRemainingSec = rem;
          }
        }
        idleSleepStartedAtRef.current = now;
        if (minRootRemainingSec < Infinity) {
          shelfRootTimerRef.current = window.setTimeout(() => {
            shelfRootTimerRef.current = null;
            ensureAnimating();
          }, Math.max(20, Math.ceil(minRootRemainingSec * 1000)));
        }
      }
    },
    [
      detachPeeledEnd,
      detachShelfStripToCarried,
      ensureAnimating,
      getCarriedPiece,
      getGeometry,
      persistCurrentState,
      readLedgesAndSyncRestingPieces,
      renderFrame,
      scheduleRegrow,
      spawnSparklesAt,
      syncBowTransforms,
      syncCoveredLedges,
      syncOverlayVisibility,
      triggerTearOff,
    ]
  );

  tickRef.current = tick;

  const findPeelHit = useCallback(
    (
      side: TinselSide,
      clientX: number,
      clientY: number,
      geom: ShellGeometry
    ): { end: TinselPeelEnd; nodeIdx: number; dist: number } | null => {
      const tear = side === 'left' ? leftTearRef.current : rightTearRef.current;
      if (tear.phase === 'intact' || tear.phase === 'removed') return null;
      const tails = side === 'left' ? leftTailsRef.current : rightTailsRef.current;
      const restX = side === 'left' ? geom.leftX : geom.rightX;
      const localX = clientX - restX;
      const localY = clientY - geom.topY;

      const checkTail = (tail: PeeledTailState | null): { nodeIdx: number; dist: number } => {
        if (!tail || tail.detached) return { nodeIdx: 0, dist: Infinity };
        let bestDist = Math.hypot(localX, localY - tail.anchorY);
        let bestIdx = 0;
        for (let i = 1; i < tail.nodes.length; i++) {
          const d = Math.hypot(localX - tail.nodes[i].x, localY - tail.nodes[i].y);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        }
        return { nodeIdx: bestIdx, dist: bestDist };
      };

      const upper = checkTail(tails.upper);
      const lower = checkTail(tails.lower);
      const winner = upper.dist <= lower.dist ? { end: 'upper' as const, ...upper } : { end: 'lower' as const, ...lower };
      if (winner.dist > TINSEL_PEEL_EDGE_HIT_PX) return null;
      return winner;
    },
    []
  );

  const startPeelDrag = useCallback(
    (
      side: TinselSide,
      end: TinselPeelEnd,
      e: PointerEvent | React.PointerEvent,
      grabbedNodeIdx?: number
    ) => {
      cancelRegrow(side);
      const tear = side === 'left' ? leftTearRef.current : rightTearRef.current;
      if (tear.phase !== 'removed') {
        tear.phase = 'peeling';
      }
      const tails = side === 'left' ? leftTailsRef.current : rightTailsRef.current;
      const tail = tails[end];
      let grabFrac = 0;
      let startNodeX = 0;
      let startNodeY = tail ? tail.anchorY : 0;
      if (tail && tail.nodes.length >= 2 && typeof grabbedNodeIdx === 'number' && grabbedNodeIdx >= 1) {
        const clampedIdx = Math.max(1, Math.min(tail.nodes.length - 1, grabbedNodeIdx));
        grabFrac = clampedIdx / (tail.nodes.length - 1);
        startNodeX = tail.nodes[clampedIdx].x;
        startNodeY = tail.nodes[clampedIdx].y;
      }

      peelDragRef.current = {
        side,
        end,
        grabFrac,
        startCursorX: e.clientX,
        startCursorY: e.clientY,
        startNodeX,
        startNodeY,
      };
      setDraggingSide(side);
      cursorPosRef.current = { x: e.clientX, y: e.clientY };
      if (e.pointerType === 'mouse') {
        document.body.style.cursor = 'grabbing';
      }
      if (tail) {
        spawnSparklesAt(side, tail.anchorY, 3, side === 'left' ? -40 : 40);
      }
      syncOverlayVisibility();
      persistCurrentState();
      ensureAnimating();
    },
    [cancelRegrow, ensureAnimating, persistCurrentState, spawnSparklesAt, syncOverlayVisibility]
  );

  const handleStripPointerDown = useCallback(
    (side: TinselSide, e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (getCarriedPiece() !== null) return;

      const geom = getGeometry();
      if (!geom) return;
      syncChainHeights(geom.height);
      const tear = side === 'left' ? leftTearRef.current : rightTearRef.current;
      if (tear.phase === 'removed') return;

      // Priority 1: grab the exact node on an exposed torn edge or dangling tail
      const peelHit = findPeelHit(side, e.clientX, e.clientY, geom);
      if (peelHit) {
        if (e.pointerType === 'mouse') e.preventDefault();
        startPeelDrag(side, peelHit.end, e, peelHit.nodeIdx);
        return;
      }

      const localY = Math.max(12, Math.min(geom.height - 12, e.clientY - geom.topY));
      const tails = side === 'left' ? leftTailsRef.current : rightTailsRef.current;
      const ranges = getGluedRanges(tear, tails, geom.height);
      if (!isInVisibleRanges(ranges, localY)) return;

      // Priority 2: clicking anywhere on the remaining glued piece peels from the seam without jumping the dangling tail
      if (tear.phase === 'torn' || tear.phase === 'peeling') {
        const hasUpper = Boolean(tails.upper && !tails.upper.detached);
        const hasLower = Boolean(tails.lower && !tails.lower.detached);
        if (hasUpper || hasLower) {
          let chosen: TinselPeelEnd;
          if (hasUpper && !hasLower) {
            chosen = 'upper';
          } else if (hasLower && !hasUpper) {
            chosen = 'lower';
          } else {
            const upperDist = Math.abs(localY - (tails.upper?.anchorY ?? tear.gapTopY));
            const lowerDist = Math.abs(localY - (tails.lower?.anchorY ?? tear.gapBottomY));
            chosen = upperDist <= lowerDist ? 'upper' : 'lower';
          }
          if (e.pointerType === 'mouse') e.preventDefault();
          // Pass nodeIdx = 0 so we peel smoothly from the glue seam instead of teleporting the hanging tip upward
          startPeelDrag(side, chosen, e, 0);
          return;
        }
      }

      // Priority 3: intact tinsel can be peeled directly from the very bottom edge (no middle rip needed)
      if (tear.phase === 'intact' && localY >= geom.height - TINSEL_PEEL_BOTTOM_HIT_PX) {
        if (e.pointerType === 'mouse') e.preventDefault();
        tear.phase = 'peeling';
        tear.wearSeconds = 0;
        tear.gapTopY = geom.height;
        tear.gapBottomY = geom.height;
        tear.regrowProgress = 0;
        tails.upper = createPeeledTail('upper', geom.height, geom.height, false);
        tails.lower = createPeeledTail('lower', geom.height, geom.height, true);
        startPeelDrag(side, 'upper', e, 0);
        return;
      }

      if (e.pointerType === 'mouse') {
        e.preventDefault();
      }

      cursorPosRef.current = { x: e.clientX, y: e.clientY };

      // Start with zero pull & hasStretched=false so a plain click near the edge cannot snap or tear
      dragRef.current = {
        side,
        y: localY,
        rawDx: 0,
        startCursorX: e.clientX,
        startCursorY: e.clientY,
        hasStretched: false,
      };
      setDraggingSide(side);
      setLeftMotionState((prev) => (side === 'left' ? 'dragging' : prev));
      setRightMotionState((prev) => (side === 'right' ? 'dragging' : prev));

      if (e.pointerType === 'mouse') {
        document.body.style.cursor = 'grabbing';
      }

      spawnSparklesAt(side, localY, 2, 0);
      syncOverlayVisibility();
      ensureAnimating();
    },
    [
      ensureAnimating,
      findPeelHit,
      getCarriedPiece,
      getGeometry,
      getGluedRanges,
      spawnSparklesAt,
      startPeelDrag,
      syncChainHeights,
      syncOverlayVisibility,
    ]
  );

  // Listen for shoveler finishing cleanup & footer Restore Tinsel / Reset Progress
  useEffect(() => {
    const onCleaned = (event: Event) => {
      const detail = (event as CustomEvent<TinselCleanedDetail>).detail;
      if (!detail) return;
      const fallback = fallbackTimersRef.current.get(detail.id);
      if (fallback !== undefined) {
        window.clearTimeout(fallback);
        fallbackTimersRef.current.delete(detail.id);
      }
      const piece = loosePiecesRef.current.find((p) => p.id === detail.id);
      if (piece) {
        piece.fadingOut = true;
        looseSparklesRef.current = looseSparklesRef.current.concat(
          createSparkles(piece.landedX, piece.landedY, 8, 0)
        );
      }
      scheduleRegrow(detail.side, ensureAnimating);
      ensureAnimating();
    };
    const onRestore = () => restoreAllTinsel();

    window.addEventListener(TINSEL_CLEANED_EVENT, onCleaned);
    window.addEventListener(TINSEL_RESTORE_EVENT, onRestore);
    return () => {
      window.removeEventListener(TINSEL_CLEANED_EVENT, onCleaned);
      window.removeEventListener(TINSEL_RESTORE_EVENT, onRestore);
      for (const timer of fallbackTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      fallbackTimersRef.current.clear();
      if (regrowTimersRef.current.left !== null) window.clearTimeout(regrowTimersRef.current.left);
      if (regrowTimersRef.current.right !== null) window.clearTimeout(regrowTimersRef.current.right);
      if (shelfRootTimerRef.current !== null) window.clearTimeout(shelfRootTimerRef.current);
    };
  }, [ensureAnimating, restoreAllTinsel, scheduleRegrow]);

  // Keep viewport hit-testing in sync on scroll WITHOUT redrawing shelfCanvasRef (which scrolls natively with DOM!),
  // and redraw fixed overlayCanvasRef / resize / tab layout changes cleanly.
  useEffect(() => {
    if (!hasShelfOverlay && !hasFixedOverlay) return;
    readLedgesAndSyncRestingPieces();
    const onScrollSync = () => {
      const { wokeAny } = readLedgesAndSyncRestingPieces();
      if (hasFixedOverlay) {
        const geom = getGeometry();
        if (geom) drawOverlayCanvas(geom);
      }
      if (wokeAny) ensureAnimating();
    };
    const onLayoutSync = () => {
      const { wokeAny } = readLedgesAndSyncRestingPieces();
      syncOverlayVisibility();
      const geom = getGeometry();
      if (geom) {
        if (hasShelfOverlay) drawShelfCanvas(geom);
        if (hasFixedOverlay) drawOverlayCanvas(geom);
      }
      if (wokeAny) ensureAnimating();
    };
    window.addEventListener('scroll', onScrollSync, { passive: true });
    window.addEventListener('resize', onLayoutSync);
    let mutTimer: number | null = null;
    const mutationObserver =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => {
            if (mutTimer !== null) return;
            mutTimer = window.setTimeout(() => {
              mutTimer = null;
              onLayoutSync();
            }, 45);
          })
        : null;
    mutationObserver?.observe(document.body, { childList: true, subtree: true });
    return () => {
      window.removeEventListener('scroll', onScrollSync);
      window.removeEventListener('resize', onLayoutSync);
      mutationObserver?.disconnect();
      if (mutTimer !== null) window.clearTimeout(mutTimer);
    };
  }, [
    drawOverlayCanvas,
    drawShelfCanvas,
    ensureAnimating,
    getGeometry,
    hasFixedOverlay,
    hasShelfOverlay,
    readLedgesAndSyncRestingPieces,
    syncOverlayVisibility,
  ]);

  // Global pointer tracking: drag, peel, sway tails, tear-off on 3s shake, click/Esc/release to drop
  useEffect(() => {
    const endDrag = (withBurst: boolean) => {
      if (peelDragRef.current) {
        const finishedPeel = peelDragRef.current;
        peelDragRef.current = null;
        setDraggingSide(null);
        document.body.style.cursor = '';
        const tear = finishedPeel.side === 'left' ? leftTearRef.current : rightTearRef.current;
        const tails = finishedPeel.side === 'left' ? leftTailsRef.current : rightTailsRef.current;
        const geom = getGeometry();
        if (
          geom &&
          tear.phase === 'peeling' &&
          tear.gapTopY >= geom.height - 4 &&
          tails.lower?.detached &&
          tails.upper &&
          !tails.upper.detached &&
          tails.upper.peeledLength < 2
        ) {
          // A plain click at the bottom without pulling shouldn't permanently mark the tinsel as torn
          tear.phase = 'intact';
          tear.gapTopY = 0;
          tear.gapBottomY = 0;
          tear.regrowProgress = 1;
          tails.upper = null;
          tails.lower = null;
          syncOverlayVisibility();
        }
        persistCurrentState();
        syncOverlayVisibility();
        ensureAnimating();
      }
      if (shelfPeelDragRef.current) {
        const finishedShelfPeel = shelfPeelDragRef.current;
        shelfPeelDragRef.current = null;
        document.body.style.cursor = '';
        const strip = shelfStripsRef.current.find((s) => s.ledgeId === finishedShelfPeel.ledgeId);
        if (strip) {
          const tail = finishedShelfPeel.end === 'left' ? strip.leftTail : strip.rightTail;
          if (tail && !tail.detached && tail.peeledLength < 2) {
            if (finishedShelfPeel.end === 'left') {
              strip.leftTail = null;
              strip.gluedLeft = 0;
            } else {
              strip.rightTail = null;
              strip.gluedRight = strip.width;
            }
          }
        }
        syncOverlayVisibility();
        ensureAnimating();
      }
      if (shelfDragRef.current) {
        const currentShelfDrag = shelfDragRef.current;
        shelfDragRef.current = null;
        document.body.style.cursor = '';
        const ledge = ledgeRectsRef.current.get(currentShelfDrag.ledgeId);
        if (withBurst && ledge) {
          const pullAbs = Math.abs(currentShelfDrag.rawDy);
          const count = pullAbs > 55 ? 7 : pullAbs > 24 ? 4 : 2;
          looseSparklesRef.current = looseSparklesRef.current.concat(
            createSparkles(ledge.left + currentShelfDrag.x, ledge.top, count, 0)
          );
        }
        syncOverlayVisibility();
        ensureAnimating();
      }
      const current = dragRef.current;
      if (!current) return;
      dragRef.current = null;
      setDraggingSide(null);
      document.body.style.cursor = '';

      if (withBurst) {
        const pullAbs = Math.abs(current.rawDx);
        const count = pullAbs > 65 ? 8 : pullAbs > 30 ? 5 : 3;
        spawnSparklesAt(
          current.side,
          current.y,
          count,
          -Math.sign(current.rawDx) * Math.min(180, pullAbs * 2.2)
        );
      }
      syncOverlayVisibility();
      ensureAnimating();
    };

    const onPointerDownGlobal = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const carried = getCarriedPiece();
      if (carried && carried.stickyCursor) {
        dropCarriedPiece();
        return;
      }
      if (carried || peelDragRef.current || dragRef.current || shelfDragRef.current || shelfPeelDragRef.current) {
        return;
      }

      // Priority 1: pick up already-dropped (resting or falling) tinsel piece to move it around
      if (loosePiecesRef.current.length > 0 || shelfStripsRef.current.length > 0) {
        readLedgesAndSyncRestingPieces();
      }
      const looseHit = findLoosePieceHit(loosePiecesRef.current, e.clientX, e.clientY);
      if (looseHit) {
        if (e.pointerType === 'mouse') e.preventDefault();
        const fallbackTimer = fallbackTimersRef.current.get(looseHit.piece.id);
        if (fallbackTimer !== undefined) {
          window.clearTimeout(fallbackTimer);
          fallbackTimersRef.current.delete(looseHit.piece.id);
        }
        const wasDropped =
          looseHit.piece.phase === 'resting' || looseHit.piece.phase === 'falling';
        pickupLoosePiece(looseHit.piece, e.clientX, e.clientY, looseHit.nodeIdx);
        cursorPosRef.current = { x: e.clientX, y: e.clientY };
        if (e.pointerType === 'mouse') {
          document.body.style.cursor = 'grabbing';
        }
        if (wasDropped) {
          emitTinselPickedUp({
            id: looseHit.piece.id,
            side: looseHit.piece.side,
            x: e.clientX,
            y: e.clientY,
          });
        }
        looseSparklesRef.current = looseSparklesRef.current.concat(
          createSparkles(e.clientX, e.clientY, 4, 0)
        );
        syncOverlayVisibility();
        ensureAnimating();
        return;
      }

      // Priority 2: grab a swinging peeled tail on portal sides at its exact touched node
      const geom = getGeometry();
      if (!geom) return;
      for (const side of ['left', 'right'] as const) {
        const hit = findPeelHit(side, e.clientX, e.clientY, geom);
        if (hit) {
          const tails = side === 'left' ? leftTailsRef.current : rightTailsRef.current;
          const tail = tails[hit.end];
          if (tail && tail.peeledLength > 4) {
            e.preventDefault();
            startPeelDrag(side, hit.end, e, hit.nodeIdx);
            return;
          }
        }
      }

      // Priority 3: grab a dangling peeled tail on an anchored horizontal shelf strip
      for (let sIdx = 0; sIdx < shelfStripsRef.current.length; sIdx++) {
        const strip = shelfStripsRef.current[sIdx];
        const ledge = ledgeRectsRef.current.get(strip.ledgeId);
        if (!ledge) continue;
        const hit = findShelfPeelHit(strip, ledge, e.clientX, e.clientY);
        if (hit) {
          const tail = hit.end === 'left' ? strip.leftTail : strip.rightTail;
          if (tail && tail.peeledLength > 4) {
            if (e.pointerType === 'mouse') e.preventDefault();
            startShelfPeelDrag(strip, hit.end, e, hit.nodeIdx);
            return;
          }
        }
      }

      // Priority 4: horizontal shelf tinsel (peel from left/right edge, or pull center flexibly without tearing)
      const shelfHit = findShelfStripHit(e.clientX, e.clientY, e.target);
      if (shelfHit) {
        const { strip, ledge, localX } = shelfHit;
        if (e.pointerType === 'mouse') e.preventDefault();
        if (!strip.spreading) {
          const distLeft = Math.abs(localX - strip.gluedLeft);
          const distRight = Math.abs(localX - strip.gluedRight);
          const nearLeft = distLeft <= TINSEL_SHELF_PEEL_EDGE_HIT_PX;
          const nearRight = distRight <= TINSEL_SHELF_PEEL_EDGE_HIT_PX;
          const hasLeftTail = Boolean(
            strip.leftTail && !strip.leftTail.detached && strip.leftTail.peeledLength > 1
          );
          const hasRightTail = Boolean(
            strip.rightTail && !strip.rightTail.detached && strip.rightTail.peeledLength > 1
          );

          if (nearLeft || nearRight) {
            let chosenEnd: ShelfTinselEnd;
            if (nearLeft && !nearRight) chosenEnd = 'left';
            else if (nearRight && !nearLeft) chosenEnd = 'right';
            else chosenEnd = distLeft <= distRight ? 'left' : 'right';

            if (chosenEnd === 'left') {
              if (!strip.leftTail) {
                strip.leftTail = createShelfPeeledTail('left', strip.width, strip.gluedLeft);
              }
            } else if (!strip.rightTail) {
              strip.rightTail = createShelfPeeledTail('right', strip.width, strip.gluedRight);
            }
            startShelfPeelDrag(strip, chosenEnd, e, 0);
            return;
          }
          if (hasLeftTail && !hasRightTail && distLeft <= TINSEL_SHELF_PEEL_EDGE_HIT_PX * 1.5) {
            startShelfPeelDrag(strip, 'left', e, 0);
            return;
          }
          if (hasRightTail && !hasLeftTail && distRight <= TINSEL_SHELF_PEEL_EDGE_HIT_PX * 1.5) {
            startShelfPeelDrag(strip, 'right', e, 0);
            return;
          }
        }

        const clampedX = Math.max(12, Math.min(strip.width - 12, localX));
        cursorPosRef.current = { x: e.clientX, y: e.clientY };
        shelfDragRef.current = {
          ledgeId: strip.ledgeId,
          x: clampedX,
          rawDy: 0,
          startCursorX: e.clientX,
          startCursorY: e.clientY,
          hasStretched: false,
        };
        if (e.pointerType === 'mouse') {
          document.body.style.cursor = 'grabbing';
        }
        looseSparklesRef.current = looseSparklesRef.current.concat(
          createSparkles(ledge.left + clampedX, ledge.top, 2, 0)
        );
        syncOverlayVisibility();
        ensureAnimating();
        return;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && getCarriedPiece()) {
        dropCarriedPiece();
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      cursorPosRef.current = { x: e.clientX, y: e.clientY };
      const geom = getGeometry();
      if (!geom) return;

      if (peelDragRef.current || shelfPeelDragRef.current) {
        ensureAnimating();
        return;
      }

      const shelfDrag = shelfDragRef.current;
      if (shelfDrag) {
        const strip = shelfStripsRef.current.find((s) => s.ledgeId === shelfDrag.ledgeId);
        const ledge = strip ? ledgeRectsRef.current.get(strip.ledgeId) : undefined;
        if (strip && ledge) {
          const clampedX = Math.max(12, Math.min(strip.width - 12, e.clientX - ledge.left));
          shelfDrag.x = clampedX;
          const moveDist = Math.hypot(
            e.clientX - shelfDrag.startCursorX,
            e.clientY - shelfDrag.startCursorY
          );
          if (!shelfDrag.hasStretched) {
            if (moveDist < TINSEL_DRAG_ACTIVATE_PX) {
              shelfDrag.rawDy = 0;
              ensureAnimating();
              return;
            }
            shelfDrag.hasStretched = true;
          }
          const rawDy = e.clientY - ledge.top;
          const deltaDy = Math.abs(rawDy - shelfDrag.rawDy);
          shelfDrag.rawDy = rawDy;
          if (deltaDy > 10 && now - lastDragSparkleRef.current > 110) {
            lastDragSparkleRef.current = now;
            looseSparklesRef.current = looseSparklesRef.current.concat(
              createSparkles(
                ledge.left + clampedX,
                ledge.top + Math.max(-14, Math.min(14, rawDy * 0.2)),
                1,
                0
              )
            );
          }
        }
        ensureAnimating();
        return;
      }

      const drag = dragRef.current;
      if (drag) {
        const restX = drag.side === 'left' ? geom.leftX : geom.rightX;
        const localY = Math.max(12, Math.min(geom.height - 12, e.clientY - geom.topY));
        drag.y = localY;

        const moveDist =
          typeof drag.startCursorX === 'number' && typeof drag.startCursorY === 'number'
            ? Math.hypot(e.clientX - drag.startCursorX, e.clientY - drag.startCursorY)
            : Math.abs(e.clientX - restX);

        if (!drag.hasStretched) {
          if (moveDist < TINSEL_DRAG_ACTIVATE_PX) {
            drag.rawDx = 0;
            ensureAnimating();
            return;
          }
          drag.hasStretched = true;
        }

        const rawDx = e.clientX - restX;
        const prevRawDx = drag.rawDx;
        const deltaDx = Math.abs(rawDx - prevRawDx);
        drag.rawDx = rawDx;

        if (deltaDx > 16 && isDragActivelyStretching(drag)) {
          const tear = drag.side === 'left' ? leftTearRef.current : rightTearRef.current;
          stepTinselWear(tear, 0.016, false, Math.min(0.12, deltaDx * 0.0022));
        }

        if (deltaDx > 10 && now - lastDragSparkleRef.current > 110) {
          lastDragSparkleRef.current = now;
          spawnSparklesAt(drag.side, localY, 1, (rawDx - prevRawDx) * 3.5);
        }
        ensureAnimating();
        return;
      }

      if (getCarriedPiece()) {
        ensureAnimating();
        return;
      }

      // Show grab cursor whenever hovering over a resting/falling loose piece, shelf strip, or dangling peeled tail
      if (e.pointerType === 'mouse') {
        const overLoose =
          loosePiecesRef.current.length > 0 &&
          findLoosePieceHit(loosePiecesRef.current, e.clientX, e.clientY) !== null;
        const overTail =
          !overLoose &&
          hasVisibleDanglingTail() &&
          ((['left', 'right'] as const).some((side) => {
            const hit = findPeelHit(side, e.clientX, e.clientY, geom);
            if (!hit) return false;
            const tails = side === 'left' ? leftTailsRef.current : rightTailsRef.current;
            const tail = tails[hit.end];
            return Boolean(tail && tail.peeledLength > 4);
          }) ||
            shelfStripsRef.current.some((strip) => {
              const ledge = ledgeRectsRef.current.get(strip.ledgeId);
              if (!ledge) return false;
              const hit = findShelfPeelHit(strip, ledge, e.clientX, e.clientY);
              if (!hit) return false;
              const tail = hit.end === 'left' ? strip.leftTail : strip.rightTail;
              return Boolean(tail && tail.peeledLength > 4);
            }));
        const overShelfStrip =
          !overLoose &&
          !overTail &&
          findShelfStripHit(e.clientX, e.clientY, e.target) !== null;
        const shouldGrab = overLoose || overTail || overShelfStrip;
        if (shouldGrab && document.body.style.cursor !== 'grab') {
          document.body.style.cursor = 'grab';
        } else if (!shouldGrab && document.body.style.cursor === 'grab') {
          document.body.style.cursor = '';
        }
      }

      if (e.pointerType !== 'mouse') {
        lastPointerRef.current = null;
        return;
      }

      const prev = lastPointerRef.current;
      lastPointerRef.current = { x: e.clientX, y: e.clientY, time: now };
      if (!prev) return;

      const dtSec = Math.max(0.004, (now - prev.time) / 1000);
      if (dtSec > 0.12) return;

      const vx = (e.clientX - prev.x) / dtSec;
      const vy = (e.clientY - prev.y) / dtSec;

      if (Math.abs(vy) >= 95 && shelfStripsRef.current.length > 0) {
        for (let sIdx = 0; sIdx < shelfStripsRef.current.length; sIdx++) {
          const strip = shelfStripsRef.current[sIdx];
          const ledge = ledgeRectsRef.current.get(strip.ledgeId);
          if (!ledge) continue;
          const localX = e.clientX - ledge.left;
          if (localX < strip.gluedLeft - 10 || localX > strip.gluedRight + 10) continue;
          const lastAt = lastShelfPluckRef.current.get(strip.ledgeId) ?? 0;
          if (now - lastAt <= 190) continue;
          if (!didSegmentCrossStrip(prev.y, e.clientY, ledge.top, 16)) continue;
          lastShelfPluckRef.current.set(strip.ledgeId, now);
          const clampedX = Math.max(12, Math.min(strip.width - 12, localX));
          applyPluckImpulse(strip.chain, clampedX, vy * TINSEL_PLUCK_VELOCITY_FACTOR, 68);
          if (strip.leftTail && !strip.leftTail.detached && strip.leftTail.peeledLength > 4) {
            applyShelfTailImpulse(strip.leftTail, clampedX, vx * 0.45, vy * 0.55);
          }
          if (strip.rightTail && !strip.rightTail.detached && strip.rightTail.peeledLength > 4) {
            applyShelfTailImpulse(strip.rightTail, clampedX, vx * 0.45, vy * 0.55);
          }
          syncOverlayVisibility();
          ensureAnimating();
        }
      }

      if (Math.abs(vx) < 95) return;

      const hitHalf = 18 * geom.scaleX;
      const inLeftY = e.clientY >= geom.topY + 6 && e.clientY <= geom.bottomY - 4;
      const inRightY = e.clientY >= geom.topY + 26 && e.clientY <= geom.bottomY - 4;

      const handleFlick = (side: TinselSide) => {
        const tear = side === 'left' ? leftTearRef.current : rightTearRef.current;
        if (tear.phase === 'removed') return;

        const tails = side === 'left' ? leftTailsRef.current : rightTailsRef.current;
        const localY = Math.max(12, Math.min(geom.height - 12, e.clientY - geom.topY));
        const ranges = getGluedRanges(tear, tails, geom.height);

        let nudgedTail = false;
        if (tails.upper && !tails.upper.detached && tails.upper.peeledLength > 4) {
          applyTailImpulse(tails.upper, localY, vx * 0.65);
          nudgedTail = true;
        }
        if (tails.lower && !tails.lower.detached && tails.lower.peeledLength > 4) {
          applyTailImpulse(tails.lower, localY, vx * 0.65);
          nudgedTail = true;
        }

        if (!isInVisibleRanges(ranges, localY)) {
          if (nudgedTail) ensureAnimating();
          return;
        }

        const chain = side === 'left' ? leftChainRef.current : rightChainRef.current;
        applyPluckImpulse(chain, localY, vx * TINSEL_PLUCK_VELOCITY_FACTOR, 68);

        if (tear.phase === 'intact') {
          const wornReady = stepTinselWear(
            tear,
            0.016,
            false,
            Math.abs(vx) > 220 ? 0.28 : 0.14
          );
          if (wornReady && getCarriedPiece() === null) {
            triggerTearOff(side, localY, e.clientX, e.clientY, true, vx * 0.45);
            return;
          }
        }
        ensureAnimating();
      };

      if (
        inLeftY &&
        now - lastPluckRef.current.left > 190 &&
        didSegmentCrossStrip(prev.x, e.clientX, geom.leftX, hitHalf)
      ) {
        lastPluckRef.current.left = now;
        handleFlick('left');
      } else if (
        inRightY &&
        now - lastPluckRef.current.right > 190 &&
        didSegmentCrossStrip(prev.x, e.clientX, geom.rightX, hitHalf)
      ) {
        lastPluckRef.current.right = now;
        handleFlick('right');
      }
    };

    const onPointerUp = () => {
      endDrag(true);
      const carried = getCarriedPiece();
      if (carried && !carried.stickyCursor) {
        dropCarriedPiece();
      }
    };

    const onMouseLeave = () => {
      if (getCarriedPiece()) {
        dropCarriedPiece();
      }
    };

    const onPointerCancel = () => endDrag(false);
    const onBlur = () => {
      endDrag(false);
      if (getCarriedPiece()) {
        dropCarriedPiece();
      }
    };

    window.addEventListener('pointerdown', onPointerDownGlobal);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', onBlur);
    document.addEventListener('mouseleave', onMouseLeave);

    return () => {
      document.body.style.cursor = '';
      window.removeEventListener('pointerdown', onPointerDownGlobal);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('mouseleave', onMouseLeave);
    };
  }, [
    dropCarriedPiece,
    ensureAnimating,
    findPeelHit,
    findShelfPeelHit,
    findShelfStripHit,
    getCarriedPiece,
    getGeometry,
    getGluedRanges,
    hasVisibleDanglingTail,
    persistCurrentState,
    readLedgesAndSyncRestingPieces,
    spawnSparklesAt,
    startPeelDrag,
    startShelfPeelDrag,
    syncOverlayVisibility,
    triggerTearOff,
  ]);

  // Initial paint + resize sync ONLY (zero scroll listener when idle!)
  useEffect(() => {
    renderFrame(true);
    const onResize = () => {
      renderFrame(true);
    };

    window.addEventListener('resize', onResize);

    const shell = anchorRef.current?.parentElement;
    let observer: ResizeObserver | null = null;
    if (shell && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(onResize);
      observer.observe(shell);
    }

    return () => {
      window.removeEventListener('resize', onResize);
      observer?.disconnect();
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
      setTinselMotionPoints([]);
    };
  }, [renderFrame]);

  // Synchronously paint shelf/fixed overlay canvases right on mount before browser paint (zero 1-frame flicker on surface transition)
  useLayoutEffect(() => {
    if (!hasShelfOverlay && !hasFixedOverlay) return;
    readLedgesAndSyncRestingPieces();
    const geom = getGeometry();
    if (!geom) return;
    if (hasShelfOverlay) drawShelfCanvas(geom);
    if (hasFixedOverlay) drawOverlayCanvas(geom);
  }, [
    drawOverlayCanvas,
    drawShelfCanvas,
    getGeometry,
    hasFixedOverlay,
    hasShelfOverlay,
    readLedgesAndSyncRestingPieces,
  ]);

  return (
    <>
      {/* Zero-size anchor so we locate the parent .wcpl-portal-shell bounds */}
      <div ref={anchorRef} aria-hidden="true" className="hidden" />

      {/* Two narrow absolute canvases flush with shell bottom — zero extra scroll height below footer */}
      <canvas
        ref={leftCanvasRef}
        aria-hidden="true"
        data-testid="portal-tinsel-canvas-left"
        className="pointer-events-none absolute -top-[18px] -left-[92px] z-20 h-[calc(100%+18px)] w-[166px]"
      />
      <canvas
        ref={rightCanvasRef}
        aria-hidden="true"
        data-testid="portal-tinsel-canvas-right"
        className="pointer-events-none absolute -top-[18px] -right-[92px] z-20 h-[calc(100%+18px)] w-[166px]"
      />

      {/* Silver ribbon bows portaled into document.body at z-[16] — above snowdrifts (z-[15]), fly offscreen when upper strip is ripped */}
      {typeof document !== 'undefined' &&
        createPortal(
          <>
            <div
              ref={leftBowRef}
              aria-hidden="true"
              data-testid="portal-tinsel-bow-left"
              className="pointer-events-none absolute top-0 left-0 z-[16] h-0 w-0 select-none"
            >
              <SilverRibbonBowSvg uid={`${uid}-bl`} />
            </div>
            <div
              ref={rightBowRef}
              aria-hidden="true"
              data-testid="portal-tinsel-bow-right"
              className="pointer-events-none absolute top-0 left-0 z-[16] h-0 w-0 select-none"
            >
              <SilverRibbonBowSvg uid={`${uid}-br`} />
            </div>
          </>,
          document.body
        )}

      {/* Document-absolute canvas for shelf-resting pieces & dangling tails: scrolls with DOM in hardware lockstep (zero jitter) */}
      {hasShelfOverlay &&
        typeof document !== 'undefined' &&
        createPortal(
          <canvas
            ref={shelfCanvasRef}
            aria-hidden="true"
            data-testid="portal-tinsel-shelf-canvas"
            className="pointer-events-none absolute top-0 left-0 z-[25]"
          />,
          document.body
        )}

      {/* Full-viewport overlay canvas mounted ONLY while any piece is carried/falling/floor-resting or sparkling */}
      {hasFixedOverlay &&
        typeof document !== 'undefined' &&
        createPortal(
          <canvas
            ref={overlayCanvasRef}
            aria-hidden="true"
            data-testid="portal-tinsel-loose-canvas"
            className="pointer-events-none fixed inset-0 z-[25] h-full w-full"
          />,
          document.body
        )}

      {/* Slim interactive hit strips along the outer edge of the portal */}
      <div
        ref={leftHandleRef}
        aria-hidden="true"
        data-testid="portal-tinsel-left"
        data-motion={leftMotionState}
        onPointerEnter={() => {
          hoveredSideRef.current = 'left';
          ensureAnimating();
        }}
        onPointerLeave={() => {
          if (hoveredSideRef.current === 'left') hoveredSideRef.current = null;
          ensureAnimating();
        }}
        onPointerDown={(e) => handleStripPointerDown('left', e)}
        className={`absolute top-[6px] bottom-[4px] -left-[12px] sm:-left-[16px] z-20 w-[19px] sm:w-[25px] touch-pan-y select-none ${
          draggingSide === 'left' ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      />
      <div
        ref={rightHandleRef}
        aria-hidden="true"
        data-testid="portal-tinsel-right"
        data-motion={rightMotionState}
        onPointerEnter={() => {
          hoveredSideRef.current = 'right';
          ensureAnimating();
        }}
        onPointerLeave={() => {
          if (hoveredSideRef.current === 'right') hoveredSideRef.current = null;
          ensureAnimating();
        }}
        onPointerDown={(e) => handleStripPointerDown('right', e)}
        className={`absolute top-[26px] bottom-[4px] -right-[12px] sm:-right-[16px] z-20 w-[19px] sm:w-[25px] touch-pan-y select-none ${
          draggingSide === 'right' ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      />
    </>
  );
}
