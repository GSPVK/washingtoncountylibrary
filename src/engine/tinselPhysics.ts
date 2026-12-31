export type TinselSide = 'left' | 'right';

export interface TinselNode {
  y: number;
  dx: number;
  vx: number;
}

export interface TinselChain {
  height: number;
  segmentPx: number;
  nodes: TinselNode[];
}

export interface TinselDragState {
  side: TinselSide;
  y: number; // local Y inside strip [0, height]
  rawDx: number; // desired horizontal offset relative to rest edge
  startCursorX?: number;
  startCursorY?: number;
  hasStretched?: boolean;
}

export interface TinselSparkle {
  x: number; // local X offset relative to rest edge
  y: number; // local Y inside strip
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vRot: number;
  life: number;
  maxLife: number;
  color: string;
  isStar: boolean;
  seed: number;
}

export type FoilStrandLayer = 'under' | 'mid' | 'wisp';

export interface FoilStrandSpec {
  layer: FoilStrandLayer;
  yInTile: number;
  side: -1 | 1;
  reach: number;
  dy: number;
  color: string;
  width: number;
}

export interface FoilStarSpec {
  xOffset: number; // relative to strip center
  yInTile: number;
  stemXOffset: number;
  stemYInTile: number;
  rot: number;
  scale: number;
  fill: string;
  stroke: string;
  front: boolean; // false = tucked behind outer wisps, true = popping out in front
}

export const TINSEL_TILE_HEIGHT = 120;
export const TINSEL_SEGMENT_PX = 24;
export const TINSEL_MAX_PULL_PX = 56;
export const TINSEL_SHELF_MAX_PULL_PX = TINSEL_MAX_PULL_PX / 3;
export const TINSEL_PLUCK_MAX_IMPULSE = 95;
export const TINSEL_PLUCK_VELOCITY_FACTOR = 0.065;
export const TINSEL_TEAR_HOLD_SECONDS = 3.0;
export const TINSEL_STRETCH_TEAR_MIN_PX = 16;
export const TINSEL_DRAG_ACTIVATE_PX = 8;
export const TINSEL_TEAR_PIECE_HEIGHT_PX = 148;
export const TINSEL_REGROW_DELAY_MS = 5000;
export const TINSEL_LOOSE_NODE_COUNT = 10;

export function isDragActivelyStretching(drag: TinselDragState | null): boolean {
  if (!drag) return false;
  return Boolean(drag.hasStretched) && Math.abs(drag.rawDx) >= TINSEL_STRETCH_TEAR_MIN_PX;
}

// Direct complement (~32°) warm amber-copper gold palette for falling sparkles
const SPARKLE_COLORS = [
  '#f5c266',
  '#e59936',
  '#d98229',
  '#fdedca',
  '#eeae4a',
  '#fff8e8',
];

const UNDER_PALETTE = [
  '#471f08',
  '#5c290c',
  '#733510',
  '#8a4114',
  '#a14e19',
];

const MID_PALETTE = [
  '#b55d1c',
  '#c96e22',
  '#d98229',
  '#e59936',
  '#eeae4a',
  '#f5c266',
];

const WISP_PALETTE = [
  '#f7d082',
  '#fae0a6',
  '#fdedca',
  '#fff8e8',
];

function hashRand(i: number, salt: number): number {
  const s = Math.sin(i * (12.9898 + salt * 7.13) + salt * 3.17) * (43758.5453 + salt * 1123.7);
  return s - Math.floor(s);
}

// 3-layer dense muted-garnet foil tinsel (~242 strands per 120px tile), slimmer footprint
export const FOIL_STRANDS: FoilStrandSpec[] = (() => {
  const strands: FoilStrandSpec[] = [];

  // Layer 1: Thicker dark wine underlayer (creates opaque fluffy body)
  const underCount = 84;
  for (let i = 0; i < underCount; i++) {
    const r1 = hashRand(i, 1);
    const r2 = hashRand(i, 2);
    const r3 = hashRand(i, 3);
    const side: -1 | 1 = i % 2 === 0 ? -1 : 1;
    strands.push({
      layer: 'under',
      yInTile: (i * TINSEL_TILE_HEIGHT) / underCount,
      side,
      reach: 5.0 + r1 * 4.2,
      dy: (r2 - 0.38) * 11.5,
      color: UNDER_PALETTE[Math.floor(r3 * UNDER_PALETTE.length)],
      width: 1.45 + r1 * 0.45,
    });
  }

  // Layer 2: Dense muted-garnet metallic mid-strands at varied natural angles
  const midCount = 120;
  for (let i = 0; i < midCount; i++) {
    const r1 = hashRand(i, 4);
    const r2 = hashRand(i, 5);
    const r3 = hashRand(i, 6);
    const side: -1 | 1 = i % 2 === 0 ? 1 : -1;
    strands.push({
      layer: 'mid',
      yInTile: (i * TINSEL_TILE_HEIGHT) / midCount,
      side,
      reach: 4.4 + r1 * 6.0,
      dy: (r2 - 0.32) * 13.5,
      color: MID_PALETTE[Math.floor(r3 * MID_PALETTE.length)],
      width: 0.85 + r1 * 0.3,
    });
  }

  // Layer 3: Soft dusty-rose outer wisps for delicate foil texture
  const wispCount = 38;
  for (let i = 0; i < wispCount; i++) {
    const r1 = hashRand(i, 7);
    const r2 = hashRand(i, 8);
    const r3 = hashRand(i, 9);
    const side: -1 | 1 = i % 2 === 0 ? -1 : 1;
    strands.push({
      layer: 'wisp',
      yInTile: (i * TINSEL_TILE_HEIGHT) / wispCount,
      side,
      reach: 7.4 + r1 * 4.8,
      dy: (r2 - 0.4) * 15.5,
      color: WISP_PALETTE[Math.floor(r3 * WISP_PALETTE.length)],
      width: 0.62 + r1 * 0.22,
    });
  }

  return strands;
})();

export const FOIL_STARS: FoilStarSpec[] = [
  { xOffset: -9.5, yInTile: 11, stemXOffset: -1.1, stemYInTile: 14, rot: -0.31, scale: 0.92, fill: '#f5c266', stroke: '#4d220a', front: true },
  { xOffset: 9.0, yInTile: 22, stemXOffset: 1.1, stemYInTile: 24, rot: 0.38, scale: 0.86, fill: '#d98229', stroke: '#3d1906', front: false },
  { xOffset: -8.2, yInTile: 35, stemXOffset: -0.9, stemYInTile: 33, rot: 0.24, scale: 0.82, fill: '#e59936', stroke: '#3d1906', front: false },
  { xOffset: 9.9, yInTile: 46, stemXOffset: 1.1, stemYInTile: 43, rot: -0.45, scale: 0.98, fill: '#fae0a6', stroke: '#612c0d', front: true },
  { xOffset: -9.8, yInTile: 58, stemXOffset: -1.0, stemYInTile: 56, rot: -0.14, scale: 0.94, fill: '#eeae4a', stroke: '#4d220a', front: true },
  { xOffset: 8.8, yInTile: 69, stemXOffset: 0.9, stemYInTile: 71, rot: 0.26, scale: 0.84, fill: '#c96e22', stroke: '#3d1906', front: false },
  { xOffset: -8.7, yInTile: 81, stemXOffset: -1.0, stemYInTile: 78, rot: 0.49, scale: 0.88, fill: '#fff4d6', stroke: '#612c0d', front: true },
  { xOffset: 9.6, yInTile: 93, stemXOffset: 1.0, stemYInTile: 91, rot: -0.24, scale: 0.94, fill: '#e59936', stroke: '#4d220a', front: true },
  { xOffset: -9.2, yInTile: 104, stemXOffset: -1.0, stemYInTile: 107, rot: -0.42, scale: 0.82, fill: '#d98229', stroke: '#3d1906', front: false },
  { xOffset: 9.4, yInTile: 113, stemXOffset: 1.0, stemYInTile: 115, rot: 0.16, scale: 0.9, fill: '#f5c266', stroke: '#4d220a', front: true },
];

export function createTinselChain(height: number, segmentPx = TINSEL_SEGMENT_PX): TinselChain {
  const safeHeight = Math.max(segmentPx * 4, height);
  const count = Math.max(5, Math.ceil(safeHeight / segmentPx) + 1);
  const nodes: TinselNode[] = [];
  for (let i = 0; i < count; i++) {
    const y = i === count - 1 ? safeHeight : i * segmentPx;
    nodes.push({ y, dx: 0, vx: 0 });
  }
  return { height: safeHeight, segmentPx, nodes };
}

export function resizeTinselChain(chain: TinselChain, newHeight: number): TinselChain {
  const next = createTinselChain(newHeight, chain.segmentPx);
  for (let i = 1; i < next.nodes.length - 1; i++) {
    const y = next.nodes[i].y;
    next.nodes[i].dx = sampleChainOffset(chain, y);
    next.nodes[i].vx = sampleChainVelocity(chain, y);
  }
  return next;
}

export function softClampPull(rawDx: number, maxPull = TINSEL_MAX_PULL_PX): number {
  if (rawDx === 0) return 0;
  return maxPull * Math.tanh(rawDx / (maxPull * 0.92));
}

export function sampleChainOffset(chain: TinselChain, y: number): number {
  const { nodes, height, segmentPx } = chain;
  if (nodes.length === 0) return 0;
  const clampedY = Math.max(0, Math.min(height, y));
  const idx = Math.min(nodes.length - 2, Math.floor(clampedY / segmentPx));
  const a = nodes[idx];
  const b = nodes[idx + 1];
  const span = Math.max(1, b.y - a.y);
  const t = Math.max(0, Math.min(1, (clampedY - a.y) / span));
  return a.dx + (b.dx - a.dx) * t;
}

export function sampleChainVelocity(chain: TinselChain, y: number): number {
  const { nodes, height, segmentPx } = chain;
  if (nodes.length === 0) return 0;
  const clampedY = Math.max(0, Math.min(height, y));
  const idx = Math.min(nodes.length - 2, Math.floor(clampedY / segmentPx));
  const a = nodes[idx];
  const b = nodes[idx + 1];
  const span = Math.max(1, b.y - a.y);
  const t = Math.max(0, Math.min(1, (clampedY - a.y) / span));
  return a.vx + (b.vx - a.vx) * t;
}

export function sampleChainSlope(chain: TinselChain, y: number): number {
  const delta = 10;
  const xPrev = sampleChainOffset(chain, y - delta);
  const xNext = sampleChainOffset(chain, y + delta);
  return (xNext - xPrev) / (delta * 2);
}

export function applyPluckImpulse(
  chain: TinselChain,
  y: number,
  impulseVx: number,
  radiusPx = 68,
  maxImpulse = TINSEL_PLUCK_MAX_IMPULSE
): void {
  const { nodes } = chain;
  const cappedImpulse = Math.max(-maxImpulse, Math.min(maxImpulse, impulseVx));
  for (let i = 1; i < nodes.length - 1; i++) {
    const dist = Math.abs(nodes[i].y - y);
    if (dist <= radiusPx) {
      const falloff = Math.cos((dist / radiusPx) * (Math.PI / 2));
      nodes[i].vx += cappedImpulse * falloff * falloff;
    }
  }
}

export function stepTinselChain(
  chain: TinselChain,
  dtRaw: number,
  drag: { y: number; rawDx: number; maxPull?: number } | null
): void {
  const dt = Math.min(0.032, Math.max(0.001, dtRaw));
  const substeps = dt > 0.016 ? 2 : 1;
  const h = dt / substeps;
  const nodes = chain.nodes;
  const n = nodes.length;
  if (n < 3) return;

  const kAnchor = 68;
  const kNeighbor = 320;
  const damping = 6.4;

  const targetDx = drag
    ? drag.maxPull !== undefined
      ? (softClampPull(drag.rawDx) * drag.maxPull) / TINSEL_MAX_PULL_PX
      : softClampPull(drag.rawDx)
    : 0;
  const grabRadius = 46;

  for (let step = 0; step < substeps; step++) {
    const nextAcc = new Float64Array(n);

    for (let i = 1; i < n - 1; i++) {
      const cur = nodes[i];
      const prev = nodes[i - 1];
      const next = nodes[i + 1];

      let acc =
        -kAnchor * cur.dx +
        kNeighbor * (prev.dx - 2 * cur.dx + next.dx) -
        damping * cur.vx;

      if (drag) {
        const dist = Math.abs(cur.y - drag.y);
        if (dist <= grabRadius) {
          const weight = Math.cos((dist / grabRadius) * (Math.PI / 2));
          acc += 960 * weight * (targetDx - cur.dx) - 20 * weight * cur.vx;
        }
      }

      nextAcc[i] = acc;
    }

    for (let i = 1; i < n - 1; i++) {
      nodes[i].vx += nextAcc[i] * h;
      nodes[i].dx += nodes[i].vx * h;
    }

    if (drag) {
      for (let i = 1; i < n - 1; i++) {
        const dist = Math.abs(nodes[i].y - drag.y);
        if (dist <= 18) {
          const blend = 1 - dist / 18;
          nodes[i].dx += (targetDx - nodes[i].dx) * blend * 0.72;
        }
      }
    }
  }
}

export function isChainActive(chain: TinselChain): boolean {
  for (let i = 1; i < chain.nodes.length - 1; i++) {
    if (Math.abs(chain.nodes[i].dx) > 0.08 || Math.abs(chain.nodes[i].vx) > 0.25) {
      return true;
    }
  }
  return false;
}

export function settleChain(chain: TinselChain): void {
  for (let i = 0; i < chain.nodes.length; i++) {
    chain.nodes[i].dx = 0;
    chain.nodes[i].vx = 0;
  }
}

export function createSparkles(
  originX: number,
  originY: number,
  count: number,
  baseVx = 0,
  rng: () => number = Math.random
): TinselSparkle[] {
  const list: TinselSparkle[] = [];
  for (let i = 0; i < count; i++) {
    const spreadVx = (rng() - 0.5) * 95 + baseVx * (0.18 + rng() * 0.22);
    const vy = -24 - rng() * 52;
    const maxLife = 0.85 + rng() * 0.75;
    list.push({
      x: originX + (rng() - 0.5) * 18,
      y: originY + (rng() - 0.5) * 28,
      vx: Math.max(-160, Math.min(160, spreadVx)),
      vy,
      size: 2.0 + rng() * 2.5,
      rot: rng() * Math.PI * 2,
      vRot: (rng() - 0.5) * 11,
      life: 0,
      maxLife,
      color: SPARKLE_COLORS[Math.floor(rng() * SPARKLE_COLORS.length)],
      isStar: rng() < 0.3,
      seed: rng() * Math.PI * 2,
    });
  }
  return list;
}

export function stepSparkles(sparkles: TinselSparkle[], dtRaw: number): TinselSparkle[] {
  const dt = Math.min(0.04, Math.max(0.001, dtRaw));
  const alive: TinselSparkle[] = [];
  const dragFactor = Math.exp(-2.1 * dt);

  for (let i = 0; i < sparkles.length; i++) {
    const p = sparkles[i];
    const nextLife = p.life + dt;
    if (nextLife >= p.maxLife) continue;

    const flutterAx = Math.sin(nextLife * 10.5 + p.seed) * 42;
    const vx = (p.vx + flutterAx * dt) * dragFactor;
    const vy = p.vy + 185 * dt;

    alive.push({
      ...p,
      x: p.x + vx * dt,
      y: p.y + vy * dt,
      vx,
      vy,
      rot: p.rot + p.vRot * dt,
      life: nextLife,
    });
  }
  return alive;
}

export function didSegmentCrossStrip(
  prevX: number,
  currX: number,
  edgeX: number,
  halfWidth: number
): boolean {
  const minX = Math.min(prevX, currX);
  const maxX = Math.max(prevX, currX);
  return maxX >= edgeX - halfWidth && minX <= edgeX + halfWidth;
}

export type TinselTearPhase = 'intact' | 'torn' | 'regrowing' | 'peeling' | 'removed';
export type TinselPeelEnd = 'upper' | 'lower';

export const TINSEL_STORAGE_KEY = 'wcpl_tinsel_state_v1';
export const TINSEL_UPPER_DETACH_Y = 16; // reaches silver bow at top
export const TINSEL_LOWER_DETACH_MARGIN = 22; // reaches portal footer at bottom
export const TINSEL_PEEL_EDGE_HIT_PX = 34;
export const TINSEL_PEEL_BOTTOM_HIT_PX = 56;
export const TINSEL_PEEL_MAX_SPEED_PX_PER_SEC = 240;
export const TINSEL_PEEL_PULL_GAIN = 2.8;

export interface TinselTearState {
  phase: TinselTearPhase;
  wearSeconds: number;
  gapTopY: number;
  gapBottomY: number;
  regrowProgress: number; // 0..1 fade-in once regrowing starts
}

export function createTinselTearState(): TinselTearState {
  return {
    phase: 'intact',
    wearSeconds: 0,
    gapTopY: 0,
    gapBottomY: 0,
    regrowProgress: 1,
  };
}

export function getChainActivityIntensity(chain: TinselChain): {
  maxAbsDx: number;
  maxAbsVx: number;
  isShakingHard: boolean;
} {
  let maxAbsDx = 0;
  let maxAbsVx = 0;
  for (let i = 1; i < chain.nodes.length - 1; i++) {
    const adx = Math.abs(chain.nodes[i].dx);
    const avx = Math.abs(chain.nodes[i].vx);
    if (adx > maxAbsDx) maxAbsDx = adx;
    if (avx > maxAbsVx) maxAbsVx = avx;
  }
  return {
    maxAbsDx,
    maxAbsVx,
    // True during vigorous side-to-side flicking or deep repeated tugging
    isShakingHard: maxAbsDx >= 11 || maxAbsVx >= 38,
  };
}

export function stepTinselWear(
  tear: TinselTearState,
  dtRaw: number,
  shakingHard: boolean,
  boostSeconds = 0
): boolean {
  if (tear.phase !== 'intact') return false;
  const dt = Math.min(0.05, Math.max(0.001, dtRaw));
  if (shakingHard || boostSeconds > 0) {
    tear.wearSeconds = Math.min(
      TINSEL_TEAR_HOLD_SECONDS,
      tear.wearSeconds + (shakingHard ? dt : 0) + boostSeconds
    );
  } else {
    // Cool down gently so casual brushes never rip it, while brief pauses preserve shake buildup
    tear.wearSeconds = Math.max(0, tear.wearSeconds - dt * 0.42);
  }
  return tear.wearSeconds >= TINSEL_TEAR_HOLD_SECONDS;
}

export function computeTearGap(
  chainHeight: number,
  centerY: number,
  pieceHeight = TINSEL_TEAR_PIECE_HEIGHT_PX
): { gapTopY: number; gapBottomY: number } {
  const safeHeight = Math.max(pieceHeight + 72, chainHeight);
  const minTop = 34; // keep the silver bow & top anchor intact
  const maxBottom = safeHeight - 28;
  let gapTopY = centerY - pieceHeight / 2;
  let gapBottomY = gapTopY + pieceHeight;
  if (gapTopY < minTop) {
    gapTopY = minTop;
    gapBottomY = minTop + pieceHeight;
  }
  if (gapBottomY > maxBottom) {
    gapBottomY = maxBottom;
    gapTopY = Math.max(minTop, maxBottom - pieceHeight);
  }
  return { gapTopY, gapBottomY };
}

export interface LooseRibbonNode {
  x: number;
  y: number;
  px: number; // previous x (Verlet integration)
  py: number; // previous y
}

export type LooseTinselPhase = 'carried' | 'falling' | 'resting';

export interface TinselLedge {
  id: string;
  left: number;
  right: number;
  top: number;
}

export type LooseTinselSurface = 'floor' | 'ledge';

export interface LooseTinselPiece {
  id: string;
  side: TinselSide;
  kind: 'piece' | 'strip' | 'removed';
  phase: LooseTinselPhase;
  stickyCursor: boolean; // true = drops on click/Esc; false = drops on mouseup
  grabNodeIdx: number; // node index currently held by cursor when phase === 'carried'
  length: number;
  segmentLen: number;
  nodes: LooseRibbonNode[];
  landedX: number;
  landedY: number;
  restingSurface?: LooseTinselSurface | null;
  restingLedgeId?: string | null;
  restAgeSeconds: number;
  floorContactSeconds: number;
  dropSeed: number;
  opacity: number;
  fadingOut: boolean;
}

export function createLoosePiece(
  id: string,
  side: TinselSide,
  anchorX: number,
  anchorY: number,
  stickyCursor: boolean,
  length = TINSEL_TEAR_PIECE_HEIGHT_PX,
  nodeCount = TINSEL_LOOSE_NODE_COUNT,
  initialVx = 0,
  kind: 'piece' | 'strip' | 'removed' = 'piece'
): LooseTinselPiece {
  const safeLen = Math.max(36, length);
  const safeNodes = Math.max(6, Math.min(20, nodeCount));
  const segmentLen = safeLen / (safeNodes - 1);
  const nodes: LooseRibbonNode[] = [];
  for (let i = 0; i < safeNodes; i++) {
    const x = anchorX - initialVx * 0.008 * i;
    const y = anchorY + i * segmentLen;
    nodes.push({ x, y, px: x - initialVx * 0.014, py: y });
  }
  return {
    id,
    side,
    kind,
    phase: 'carried',
    stickyCursor,
    grabNodeIdx: 0,
    length: safeLen,
    segmentLen,
    nodes,
    landedX: anchorX,
    landedY: anchorY + safeLen,
    restingSurface: null,
    restingLedgeId: null,
    restAgeSeconds: 0,
    floorContactSeconds: 0,
    dropSeed: Math.random() * Math.PI * 2,
    opacity: 1,
    fadingOut: false,
  };
}

export const TINSEL_LOOSE_HIT_PX = 26;

function pointToSegmentDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): { dist: number; t: number } {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 0.0001) {
    return { dist: Math.hypot(px - ax, py - ay), t: 0 };
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
  return { dist: Math.hypot(px - (ax + abx * t), py - (ay + aby * t)), t };
}

export function findLoosePieceHit(
  pieces: readonly LooseTinselPiece[],
  x: number,
  y: number,
  hitRadiusPx = TINSEL_LOOSE_HIT_PX
): { piece: LooseTinselPiece; nodeIdx: number; dist: number } | null {
  let best: { piece: LooseTinselPiece; nodeIdx: number; dist: number } | null = null;
  for (let p = pieces.length - 1; p >= 0; p--) {
    const piece = pieces[p];
    if (piece.fadingOut || (piece.phase !== 'resting' && piece.phase !== 'falling')) continue;
    const nodes = piece.nodes;
    if (nodes.length === 0) continue;
    for (let i = 0; i < nodes.length; i++) {
      const d = Math.hypot(x - nodes[i].x, y - nodes[i].y);
      if (d <= hitRadiusPx && (!best || d < best.dist)) {
        best = { piece, nodeIdx: i, dist: d };
      }
      if (i < nodes.length - 1) {
        const seg = pointToSegmentDist(x, y, nodes[i].x, nodes[i].y, nodes[i + 1].x, nodes[i + 1].y);
        if (seg.dist <= hitRadiusPx && (!best || seg.dist < best.dist)) {
          const nodeIdx = seg.t >= 0.5 ? i + 1 : i;
          best = { piece, nodeIdx, dist: seg.dist };
        }
      }
    }
  }
  return best;
}

export function pickupLoosePiece(
  piece: LooseTinselPiece,
  cursorX: number,
  cursorY: number,
  nodeIdx = 0
): void {
  const maxIdx = Math.max(0, piece.nodes.length - 1);
  const clampedIdx = Math.max(0, Math.min(maxIdx, Math.round(nodeIdx)));
  piece.phase = 'carried';
  piece.stickyCursor = false;
  piece.grabNodeIdx = clampedIdx;
  piece.restingSurface = null;
  piece.restingLedgeId = null;
  piece.restAgeSeconds = 0;
  piece.floorContactSeconds = 0;
  piece.fadingOut = false;
  piece.opacity = 1;
  if (piece.nodes[clampedIdx]) {
    // Anchor only the grabbed node; let the rest hang smoothly without jumping
    piece.nodes[clampedIdx].px = piece.nodes[clampedIdx].x;
    piece.nodes[clampedIdx].py = piece.nodes[clampedIdx].y;
    piece.nodes[clampedIdx].x = cursorX;
    piece.nodes[clampedIdx].y = cursorY;
  }
}

function findSupportingLedge(
  prevX: number,
  x: number,
  prevY: number,
  nextY: number,
  ledges: readonly TinselLedge[],
  isCarried: boolean,
  cursorY: number,
  floorY: number,
  pinnedLedgeId: string | null = null
): TinselLedge | null {
  let best: TinselLedge | null = null;
  for (let i = 0; i < ledges.length; i++) {
    const ledge = ledges[i];
    const isPinnedLedge = pinnedLedgeId !== null && ledge.id === pinnedLedgeId;
    if (!isPinnedLedge && (ledge.top >= floorY - 4 || ledge.top < 0)) continue;
    if (x < ledge.left - 3 || x > ledge.right + 3) continue;
    // Allow dragging the held ribbon intentionally down past a shelf without getting snagged
    if (isCarried && cursorY > ledge.top + 26) continue;
    const enteredFromSide = prevX < ledge.left - 2 || prevX > ledge.right + 2;
    const topTolerance = enteredFromSide ? 1.5 : 3;
    if (prevY <= ledge.top + topTolerance && nextY >= ledge.top) {
      if (!best || ledge.top < best.top) {
        best = ledge;
      }
    }
  }
  return best;
}

function findNearestSurfaceY(
  x: number,
  y: number,
  ledges: readonly TinselLedge[],
  floorY: number
): number {
  let bestY = floorY;
  for (let i = 0; i < ledges.length; i++) {
    const ledge = ledges[i];
    if (ledge.top >= floorY - 4 || ledge.top < 0) continue;
    if (x < ledge.left - 3 || x > ledge.right + 3) continue;
    if (ledge.top >= y - 3 && ledge.top < bestY) {
      bestY = ledge.top;
    }
  }
  return bestY;
}

export const TINSEL_MAX_SHELF_OVERHANG_RATIO = 0.6;

interface LedgeOverhangStats {
  leftOverhang: number;
  rightOverhang: number;
  overhangingCount: number;
  dominantSideCount: number;
  overhangRatio: number;
  slipDir: -1 | 1;
}

function getLedgeOverhangStats(
  nodes: readonly LooseRibbonNode[],
  ledge: TinselLedge
): LedgeOverhangStats {
  const centerX = (ledge.left + ledge.right) * 0.5;
  let leftOverhang = 0;
  let rightOverhang = 0;
  for (let i = 0; i < nodes.length; i++) {
    const nd = nodes[i];
    if (nd.x < ledge.left - 3 || (nd.y > ledge.top + 4 && nd.x < centerX)) {
      leftOverhang += 1;
    } else if (nd.x > ledge.right + 3 || (nd.y > ledge.top + 4 && nd.x >= centerX)) {
      rightOverhang += 1;
    }
  }
  const n = Math.max(1, nodes.length);
  const dominantSideCount = Math.max(leftOverhang, rightOverhang);
  const slipDir: -1 | 1 = rightOverhang >= leftOverhang ? 1 : -1;
  return {
    leftOverhang,
    rightOverhang,
    overhangingCount: leftOverhang + rightOverhang,
    dominantSideCount,
    overhangRatio: dominantSideCount / n,
    slipDir,
  };
}

export function stepLoosePiece(
  piece: LooseTinselPiece,
  dtRaw: number,
  cursorX: number,
  cursorY: number,
  viewportW: number,
  viewportH: number,
  ledges: readonly TinselLedge[] = []
): boolean /* returns true on the exact frame it transitions from falling -> resting */ {
  const dt = Math.min(0.032, Math.max(0.001, dtRaw));
  const nodes = piece.nodes;
  const n = nodes.length;
  const floorY = viewportH - 11;
  const minX = 18;
  const maxX = Math.max(minX + 10, viewportW - 18);
  const prevXs = new Float64Array(n);
  const prevYs = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    prevXs[i] = nodes[i].x;
    prevYs[i] = nodes[i].y;
  }

  if (piece.phase === 'resting') {
    if (!piece.fadingOut && piece.restingSurface === 'ledge' && piece.restingLedgeId) {
      let pinnedLedge: TinselLedge | null = null;
      for (let i = 0; i < ledges.length; i++) {
        if (ledges[i].id === piece.restingLedgeId) {
          pinnedLedge = ledges[i];
          break;
        }
      }
      if (pinnedLedge) {
        const overhang = getLedgeOverhangStats(nodes, pinnedLedge);
        if (overhang.overhangRatio > TINSEL_MAX_SHELF_OVERHANG_RATIO) {
          piece.phase = 'falling';
          piece.restingSurface = null;
          piece.restingLedgeId = null;
          piece.restAgeSeconds = 0;
          piece.floorContactSeconds = 0;
        }
      }
    }
  }

  if (piece.phase === 'resting') {
    piece.restAgeSeconds += dt;
    if (piece.fadingOut) {
      piece.opacity = Math.max(0, piece.opacity - dt * 2.2);
    }
    // Keep softly settling residual vertical motion / sway without snapping
    if (piece.restAgeSeconds < 0.75) {
      const pinnedLedgeId = piece.restingSurface === 'ledge' ? piece.restingLedgeId : null;
      const isLedgePiece = piece.restingSurface === 'ledge';
      const settleDt2 = dt * dt;
      const settleDamping = 0.82;
      for (let i = 0; i < n; i++) {
        const node = nodes[i];
        const vx = (node.x - node.px) * settleDamping;
        const vy = (node.y - node.py) * settleDamping;
        node.px = node.x;
        node.py = node.y;
        const supportLedge = findSupportingLedge(
          prevXs[i],
          node.x,
          prevYs[i],
          node.y + 2,
          ledges,
          false,
          cursorY,
          floorY,
          pinnedLedgeId
        );
        const onFloor = !isLedgePiece && node.y >= floorY - 1.5;
        const onSurface = onFloor || supportLedge !== null;
        node.x += vx * (onSurface ? 0.62 : 1);
        node.y += vy + 460 * settleDt2;
      }
      for (let it = 0; it < 4; it++) {
        for (let i = 0; i < n - 1; i++) {
          const a = nodes[i];
          const b = nodes[i + 1];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy) || 0.0001;
          const diff = (dist - piece.segmentLen) / dist;
          a.x += dx * diff * 0.5;
          a.y += dy * diff * 0.5;
          b.x -= dx * diff * 0.5;
          b.y -= dy * diff * 0.5;
        }
        for (let i = 0; i < n; i++) {
          const ledge = findSupportingLedge(
            prevXs[i],
            nodes[i].x,
            prevYs[i],
            nodes[i].y,
            ledges,
            false,
            cursorY,
            floorY,
            pinnedLedgeId
          );
          if (ledge) {
            nodes[i].y = ledge.top;
          }
          if (!isLedgePiece && nodes[i].y > floorY) nodes[i].y = floorY;
          if (nodes[i].x < minX) nodes[i].x = minX;
          if (nodes[i].x > maxX) nodes[i].x = maxX;
        }
      }
      // Static grip keeps settled shelf pieces from slowly creeping off when balanced
      const maxSettleGrip = 260 * settleDt2;
      for (let i = 0; i < n; i++) {
        const ledge = findSupportingLedge(
          prevXs[i],
          nodes[i].x,
          prevYs[i],
          nodes[i].y + 1,
          ledges,
          false,
          cursorY,
          floorY,
          pinnedLedgeId
        );
        if (ledge) {
          const dx = nodes[i].x - prevXs[i];
          if (Math.abs(dx) <= maxSettleGrip) {
            nodes[i].x = prevXs[i];
          } else {
            nodes[i].x -= Math.sign(dx) * maxSettleGrip;
          }
        }
      }
    }
    return false;
  }

  const isCarried = piece.phase === 'carried';
  const gravity = isCarried ? 980 : 500;
  const airDamping = isCarried ? 0.94 : 0.935;
  const dt2 = dt * dt;
  const fallbackDir = Math.cos(piece.dropSeed) >= 0 ? 1 : -1;
  // Natural lean direction: if ribbon is already tilted near the surface, tip that way
  const leanDx = nodes[0].x - nodes[n - 1].x;
  const toppleDir = Math.abs(leanDx) > 3 ? (leanDx >= 0 ? 1 : -1) : fallbackDir;
  const heldIdx = isCarried
    ? Math.max(0, Math.min(n - 1, piece.grabNodeIdx ?? 0))
    : -1;

  for (let i = 0; i < n; i++) {
    if (i === heldIdx) continue;
    const node = nodes[i];
    const surfaceY = findNearestSurfaceY(node.x, node.y, ledges, floorY);
    const heightAboveSurface = Math.max(0, surfaceY - node.y);
    const onLedge =
      findSupportingLedge(
        prevXs[i],
        node.x,
        prevYs[i],
        node.y + 2,
        ledges,
        isCarried,
        cursorY,
        floorY
      ) !== null;
    const onFloor = node.y >= floorY - 1.5;
    // Apply friction once per step (not multiplied across 6 constraint iterations) so contact feels soft, not glued
    const damping =
      piece.phase === 'falling' && onLedge
        ? 0.62
        : piece.phase === 'falling' && onFloor
          ? 0.8
          : airDamping;
    const vx = (node.x - node.px) * damping;
    const vy = (node.y - node.py) * damping;
    node.px = node.x;
    node.py = node.y;

    const airRatio = Math.min(1, heightAboveSurface / 28);
    const flutter =
      piece.phase === 'falling'
        ? Math.sin(piece.restAgeSeconds * 6.2 + piece.dropSeed + i * 0.6) *
          340 *
          airRatio
        : 0;
    // Gently fold/buckle still-airborne nodes onto the shelf or floor directly beneath them
    // (skip horizontal buckling when hanging over open void past a shelf edge so overhangs drape downward)
    const hasSurfaceBeneath = heightAboveSurface <= piece.length + 28;
    const buckleFactor =
      piece.phase === 'falling' && piece.floorContactSeconds > 0 && hasSurfaceBeneath
        ? Math.min(1, heightAboveSurface / Math.max(36, piece.length * 0.45)) *
          Math.min(1, 0.35 + piece.floorContactSeconds * 2.4)
        : 0;
    const curlBias = Math.sin(i * 0.85 + piece.dropSeed) * 0.28;
    const toppleAx = buckleFactor * (toppleDir + curlBias) * 460;

    node.x += vx + (flutter + toppleAx) * dt2;
    node.y += vy + gravity * dt2;
  }

  if (piece.phase === 'falling') {
    piece.restAgeSeconds += dt;
  }

  if (heldIdx >= 0) {
    nodes[heldIdx].x = cursorX;
    nodes[heldIdx].y = cursorY;
    nodes[heldIdx].px = cursorX;
    nodes[heldIdx].py = cursorY;
  }

  // Distance constraints (keep ribbon length realistic and flexible)
  const iterations = 6;
  const nodeLedge: Array<TinselLedge | null> = new Array(n).fill(null);
  for (let it = 0; it < iterations; it++) {
    if (heldIdx >= 0) {
      nodes[heldIdx].x = cursorX;
      nodes[heldIdx].y = cursorY;
    }
    for (let i = 0; i < n - 1; i++) {
      const a = nodes[i];
      const b = nodes[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 0.0001;
      const diff = (dist - piece.segmentLen) / dist;
      const aPinned = i === heldIdx;
      const bPinned = i + 1 === heldIdx;
      if (aPinned && !bPinned) {
        b.x -= dx * diff;
        b.y -= dy * diff;
      } else if (!aPinned && bPinned) {
        a.x += dx * diff;
        a.y += dy * diff;
      } else if (!aPinned && !bPinned) {
        a.x += dx * diff * 0.5;
        a.y += dy * diff * 0.5;
        b.x -= dx * diff * 0.5;
        b.y -= dy * diff * 0.5;
      }
    }

    // Collide softly with shelf ledges, viewport bottom & horizontal margins
    for (let i = 0; i < n; i++) {
      if (i === heldIdx) continue;
      const ledge = findSupportingLedge(
        prevXs[i],
        nodes[i].x,
        prevYs[i],
        nodes[i].y,
        ledges,
        isCarried,
        cursorY,
        floorY
      );
      if (ledge) {
        nodes[i].y = ledge.top;
      }
      if (it === iterations - 1) {
        nodeLedge[i] = ledge;
      }
      if (nodes[i].y > floorY) {
        nodes[i].y = floorY;
      }
      if (nodes[i].x < minX) nodes[i].x = minX;
      if (nodes[i].x > maxX) nodes[i].x = maxX;
    }
  }

  if (piece.phase === 'falling') {
    let minY = Infinity;
    let maxY = -Infinity;
    let sumX = 0;
    let maxSpeed = 0;
    let touchingFloor = false;
    const ledgeCounts = new Map<string, { ledge: TinselLedge; count: number }>();

    for (let i = 0; i < n; i++) {
      if (nodes[i].y < minY) minY = nodes[i].y;
      if (nodes[i].y > maxY) maxY = nodes[i].y;
      sumX += nodes[i].x;
      if (nodes[i].y >= floorY - 2) {
        touchingFloor = true;
      }
      const l = nodeLedge[i];
      if (l) {
        const entry = ledgeCounts.get(l.id);
        if (entry) entry.count += 1;
        else ledgeCounts.set(l.id, { ledge: l, count: 1 });
      }
    }

    let dominantLedge: TinselLedge | null = null;
    let dominantLedgeCount = 0;
    for (const entry of ledgeCounts.values()) {
      if (entry.count > dominantLedgeCount) {
        dominantLedgeCount = entry.count;
        dominantLedge = entry.ledge;
      }
    }
    const touchingLedge = dominantLedge !== null && dominantLedgeCount > 0;
    const dominantOverhang = dominantLedge
      ? getLedgeOverhangStats(nodes, dominantLedge)
      : null;
    const shouldSlipOffLedge =
      dominantOverhang !== null &&
      dominantOverhang.overhangRatio > TINSEL_MAX_SHELF_OVERHANG_RATIO;

    // Horizontal static shelf friction: balanced shelf contact holds an overhang (<= 60%) in place,
    // while > 60% overhang loses grip and slides off the ledge cleanly.
    if (shouldSlipOffLedge && dominantLedge && dominantOverhang) {
      const excess = Math.min(
        0.4,
        dominantOverhang.overhangRatio - TINSEL_MAX_SHELF_OVERHANG_RATIO
      );
      const slipStep = dominantOverhang.slipDir * (180 + excess * 700) * dt2;
      for (let i = 0; i < n; i++) {
        if (nodeLedge[i] === dominantLedge) {
          nodes[i].x = Math.max(minX, Math.min(maxX, nodes[i].x + slipStep));
        }
      }
    } else {
      const maxStaticGrip = 340 * dt2;
      for (let i = 0; i < n; i++) {
        if (nodeLedge[i] !== null) {
          const dx = nodes[i].x - prevXs[i];
          if (Math.abs(dx) <= maxStaticGrip) {
            nodes[i].x = prevXs[i];
          } else {
            nodes[i].x -= Math.sign(dx) * maxStaticGrip;
          }
        }
      }
    }

    for (let i = 0; i < n; i++) {
      const sp = Math.hypot(nodes[i].x - nodes[i].px, nodes[i].y - nodes[i].py);
      if (sp > maxSpeed) maxSpeed = sp;
    }

    if (touchingFloor || touchingLedge) {
      piece.floorContactSeconds += dt;
    } else {
      piece.floorContactSeconds = 0;
    }

    // Settle onto floor first if touching viewport bottom
    const settledFlatFloor = floorY - minY <= 26 && maxSpeed < 1.35;
    if (touchingFloor && (settledFlatFloor || piece.floorContactSeconds >= 1.45)) {
      piece.phase = 'resting';
      piece.restingSurface = 'floor';
      piece.restingLedgeId = null;
      piece.restAgeSeconds = 0;
      const centerX = Math.max(32, Math.min(viewportW - 32, sumX / n));
      piece.landedX = centerX;
      piece.landedY = floorY;
      return true;
    }

    // Settle onto a shelf ledge quickly (so it survives scrolling) as long as <= 60% overhangs the edge
    if (!touchingFloor && touchingLedge && dominantLedge && dominantOverhang && !shouldSlipOffLedge) {
      const flatOnLedge =
        dominantOverhang.overhangingCount === 0 &&
        dominantLedgeCount >= Math.ceil(n * 0.4) &&
        dominantLedge.top - minY <= 26 &&
        maxY - dominantLedge.top <= 16;
      const stableDrape =
        dominantOverhang.overhangingCount > 0 &&
        dominantLedgeCount >= Math.max(1, Math.floor(n * 0.35)) &&
        maxSpeed < 0.65 &&
        (maxY >= dominantLedge.top + 5 || piece.floorContactSeconds >= 0.25);
      const flatTimeout = flatOnLedge && piece.floorContactSeconds >= 0.65;
      if ((flatOnLedge && maxSpeed < 1.35) || stableDrape || flatTimeout) {
        piece.phase = 'resting';
        piece.restingSurface = 'ledge';
        piece.restingLedgeId = dominantLedge.id;
        piece.restAgeSeconds = 0;
        const centerX = Math.max(32, Math.min(viewportW - 32, sumX / n));
        piece.landedX = centerX;
        piece.landedY = dominantLedge.top;
        return true;
      }
    }
  }

  return false;
}

/* -------------------------------------------------------------------------- */
/*  Dual-edge peeling (upper -> bow, lower -> footer) & bow launch physics    */
/* -------------------------------------------------------------------------- */

export interface PeeledTailState {
  end: TinselPeelEnd;
  anchorY: number; // strip-local Y where tinsel is still glued to the frame
  origEdgeY: number; // original torn gap edge (gapTopY for upper, gapBottomY for lower)
  peeledLength: number; // >= 0 length of dangling unglued ribbon
  detached: boolean; // true once fully peeled off & removed
  nodes: LooseRibbonNode[]; // strip-local Verlet nodes (x relative to rest edge, y relative to strip top)
  segmentLen: number;
  active: boolean; // true while swinging; sleeps when settled
}

export function createPeeledTail(
  end: TinselPeelEnd,
  origEdgeY: number,
  anchorY = origEdgeY,
  detached = false
): PeeledTailState {
  const peeledLength = Math.max(0, end === 'upper' ? origEdgeY - anchorY : anchorY - origEdgeY);
  const tail: PeeledTailState = {
    end,
    anchorY,
    origEdgeY,
    peeledLength,
    detached,
    nodes: [],
    segmentLen: 14,
    active: false,
  };
  if (peeledLength > 1 && !detached) {
    rebuildTailNodes(tail, peeledLength);
  }
  return tail;
}

function getTailNodeCount(length: number): number {
  return Math.max(4, Math.min(18, Math.ceil(length / 18) + 1));
}

export function rebuildTailNodes(tail: PeeledTailState, newLength: number): void {
  const clampedLen = Math.max(0, newLength);
  tail.peeledLength = clampedLen;
  if (clampedLen < 1) {
    tail.nodes = [];
    tail.active = false;
    return;
  }
  const desiredCount = getTailNodeCount(clampedLen);
  const nextSegLen = clampedLen / (desiredCount - 1);

  if (tail.nodes.length === 0) {
    const nodes: LooseRibbonNode[] = [];
    for (let i = 0; i < desiredCount; i++) {
      const y = tail.anchorY + i * nextSegLen;
      nodes.push({ x: 0, y, px: 0, py: y });
    }
    tail.nodes = nodes;
    tail.segmentLen = nextSegLen;
    return;
  }

  // Resample existing nodes smoothly so peeling feels continuous without jumping
  const old = tail.nodes;
  const oldMaxIdx = old.length - 1;
  const nextNodes: LooseRibbonNode[] = [];
  for (let i = 0; i < desiredCount; i++) {
    if (i === 0) {
      nextNodes.push({ x: 0, y: tail.anchorY, px: 0, py: tail.anchorY });
      continue;
    }
    const f = (i / (desiredCount - 1)) * oldMaxIdx;
    const i0 = Math.min(oldMaxIdx, Math.floor(f));
    const i1 = Math.min(oldMaxIdx, i0 + 1);
    const t = f - i0;
    const x = old[i0].x + (old[i1].x - old[i0].x) * t;
    const y = old[i0].y + (old[i1].y - old[i0].y) * t;
    const px = old[i0].px + (old[i1].px - old[i0].px) * t;
    const py = old[i0].py + (old[i1].py - old[i0].py) * t;
    nextNodes.push({ x, y, px, py });
  }
  tail.nodes = nextNodes;
  tail.segmentLen = nextSegLen;
}

export function applyTailImpulse(
  tail: PeeledTailState,
  localY: number,
  impulseVx: number
): void {
  if (tail.detached || tail.nodes.length < 2) return;
  const capped = Math.max(-220, Math.min(220, impulseVx)) * 0.016;
  for (let i = 1; i < tail.nodes.length; i++) {
    const dist = Math.abs(tail.nodes[i].y - localY);
    if (dist < 64) {
      const w = 1 - dist / 64;
      tail.nodes[i].px -= capped * w;
    }
  }
  tail.active = true;
}

export interface StepPeeledTailResult {
  peeledMore: boolean;
  detachedNow: boolean;
}

export function stepPeeledTail(
  tail: PeeledTailState,
  stripHeight: number,
  dtRaw: number,
  dragTarget: { x: number; y: number } | null,
  grabNodeIdxRaw?: number
): StepPeeledTailResult {
  if (tail.detached) return { peeledMore: false, detachedNow: false };

  const dt = Math.min(0.032, Math.max(0.001, dtRaw));
  let peeledMore = false;
  let detachedNow = false;

  const initialCount = tail.nodes.length;
  const resolveGrabIdx = (len: number) => {
    if (len < 2) return 0;
    if (typeof grabNodeIdxRaw !== 'number') return len - 1;
    return Math.max(1, Math.min(len - 1, Math.round(grabNodeIdxRaw)));
  };

  if (dragTarget) {
    tail.active = true;
    const pullDist = Math.hypot(dragTarget.x, dragTarget.y - tail.anchorY);
    const grabIdx = resolveGrabIdx(initialCount);
    const heldArcLen = initialCount >= 2 ? grabIdx * tail.segmentLen : tail.peeledLength;
    const threshold = Math.max(10, heldArcLen + 10);

    if (pullDist > threshold) {
      const deltaPeel = Math.min(
        TINSEL_PEEL_MAX_SPEED_PX_PER_SEC * dt,
        (pullDist - threshold) * TINSEL_PEEL_PULL_GAIN * dt
      );
      if (deltaPeel > 0.01) {
        if (tail.end === 'upper') {
          tail.anchorY = Math.max(0, tail.anchorY - deltaPeel);
          rebuildTailNodes(tail, tail.origEdgeY - tail.anchorY);
          peeledMore = true;
          if (tail.anchorY <= TINSEL_UPPER_DETACH_Y) {
            detachedNow = true;
          }
        } else {
          tail.anchorY = Math.min(stripHeight, tail.anchorY + deltaPeel);
          rebuildTailNodes(tail, tail.anchorY - tail.origEdgeY);
          peeledMore = true;
          if (tail.anchorY >= stripHeight - TINSEL_LOWER_DETACH_MARGIN) {
            detachedNow = true;
          }
        }
      }
    } else if (tail.peeledLength < 2 && pullDist > 7) {
      const initial = Math.min(96 * dt, (pullDist - 5) * 1.45 * dt);
      if (initial > 0.01) {
        if (tail.end === 'upper') {
          tail.anchorY = Math.max(0, tail.anchorY - initial);
          rebuildTailNodes(tail, tail.origEdgeY - tail.anchorY);
        } else {
          tail.anchorY = Math.min(stripHeight, tail.anchorY + initial);
          rebuildTailNodes(tail, tail.anchorY - tail.origEdgeY);
        }
        peeledMore = true;
      }
    }
  }

  const nodes = tail.nodes;
  const n = nodes.length;
  if (n < 2) {
    return { peeledMore, detachedNow };
  }

  if (!tail.active && !dragTarget) {
    return { peeledMore, detachedNow };
  }

  const activeGrabIdx = dragTarget ? resolveGrabIdx(n) : -1;
  const gravity = 820;
  const damping = dragTarget ? 0.91 : 0.935;
  const dt2 = dt * dt;

  for (let i = 1; i < n; i++) {
    if (dragTarget && i === activeGrabIdx) continue;
    const node = nodes[i];
    const vx = (node.x - node.px) * damping;
    const vy = (node.y - node.py) * damping;
    node.px = node.x;
    node.py = node.y;
    node.x += vx;
    node.y += vy + gravity * dt2;
  }

  const pinGrab = () => {
    if (dragTarget && activeGrabIdx >= 1 && activeGrabIdx < n) {
      const held = nodes[activeGrabIdx];
      held.x = dragTarget.x;
      held.y = dragTarget.y;
      held.px = dragTarget.x;
      held.py = dragTarget.y;
    }
  };

  for (let it = 0; it < 6; it++) {
    nodes[0].x = 0;
    nodes[0].y = tail.anchorY;
    pinGrab();
    for (let i = 0; i < n - 1; i++) {
      const a = nodes[i];
      const b = nodes[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 0.0001;
      const diff = (dist - tail.segmentLen) / dist;
      const aPinned = i === 0 || i === activeGrabIdx;
      const bPinned = i + 1 === activeGrabIdx;
      if (aPinned && !bPinned) {
        b.x -= dx * diff;
        b.y -= dy * diff;
      } else if (!aPinned && bPinned) {
        a.x += dx * diff;
        a.y += dy * diff;
      } else if (!aPinned && !bPinned) {
        a.x += dx * diff * 0.5;
        a.y += dy * diff * 0.5;
        b.x -= dx * diff * 0.5;
        b.y -= dy * diff * 0.5;
      }
    }
  }

  nodes[0].px = nodes[0].x;
  nodes[0].py = nodes[0].y;

  if (!dragTarget) {
    let maxSpeedSq = 0;
    for (let i = 1; i < n; i++) {
      const vx = nodes[i].x - nodes[i].px;
      const vy = nodes[i].y - nodes[i].py;
      const sp = vx * vx + vy * vy;
      if (sp > maxSpeedSq) maxSpeedSq = sp;
    }
    if (maxSpeedSq < 0.004) {
      tail.active = false;
      for (let i = 1; i < n; i++) {
        nodes[i].px = nodes[i].x;
        nodes[i].py = nodes[i].y;
      }
    }
  }

  return { peeledMore, detachedNow };
}

export interface BowFlightState {
  active: boolean;
  offscreen: boolean;
  x: number; // viewport X
  y: number; // viewport Y
  vx: number;
  vy: number;
  rotDeg: number;
  vRotDeg: number;
}

export function createBowFlightState(): BowFlightState {
  return {
    active: false,
    offscreen: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    rotDeg: 0,
    vRotDeg: 0,
  };
}

export function launchBowFlight(
  side: TinselSide,
  startX: number,
  startY: number,
  extraVx = 0
): BowFlightState {
  const dir = side === 'left' ? -1 : 1;
  return {
    active: true,
    offscreen: false,
    x: startX,
    y: startY,
    vx: dir * (280 + Math.abs(extraVx) * 0.25),
    vy: -360,
    rotDeg: 0,
    vRotDeg: dir * 620,
  };
}

export function stepBowFlight(
  bow: BowFlightState,
  dtRaw: number,
  viewportW: number,
  viewportH: number
): boolean /* true if still animating */ {
  if (!bow.active) return false;
  const dt = Math.min(0.032, Math.max(0.001, dtRaw));
  bow.vy += 760 * dt;
  bow.x += bow.vx * dt;
  bow.y += bow.vy * dt;
  bow.rotDeg += bow.vRotDeg * dt;

  if (bow.y > viewportH + 120 || bow.x < -140 || bow.x > viewportW + 140) {
    bow.active = false;
    bow.offscreen = true;
    return false;
  }
  return true;
}

export interface PersistedTinselSide {
  removed?: boolean;
  origGapTopY?: number;
  origGapBottomY?: number;
  upperDetached?: boolean;
  lowerDetached?: boolean;
  upperAnchorY?: number;
  lowerAnchorY?: number;
}

export interface PersistedTinselState {
  left?: PersistedTinselSide;
  right?: PersistedTinselSide;
}

export function isPersistedSideDamaged(side?: PersistedTinselSide): boolean {
  if (!side) return false;
  return Boolean(
    side.removed ||
      side.upperDetached ||
      side.lowerDetached ||
      (typeof side.upperAnchorY === 'number' &&
        typeof side.origGapTopY === 'number' &&
        side.upperAnchorY < side.origGapTopY - 0.5) ||
      (typeof side.lowerAnchorY === 'number' &&
        typeof side.origGapBottomY === 'number' &&
        side.lowerAnchorY > side.origGapBottomY + 0.5)
  );
}

export function loadPersistedTinselState(): PersistedTinselState {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(TINSEL_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as PersistedTinselState;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed;
  } catch {
    return {};
  }
}

export function savePersistedTinselState(state: PersistedTinselState): void {
  if (typeof window === 'undefined') return;
  try {
    const damaged = isPersistedSideDamaged(state.left) || isPersistedSideDamaged(state.right);
    if (!damaged) {
      window.localStorage.removeItem(TINSEL_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(TINSEL_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

export function clearPersistedTinselState(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(TINSEL_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function hasPersistedTinselDamage(): boolean {
  const s = loadPersistedTinselState();
  return isPersistedSideDamaged(s.left) || isPersistedSideDamaged(s.right);
}

/* -------------------------------------------------------------------------- */
/*  Horizontal Shelf Tinsel: 5s settle -> smooth spread & edge-only peeling   */
/* -------------------------------------------------------------------------- */

export const TINSEL_SHELF_ROOT_SECONDS = 5.0;
export const TINSEL_SHELF_SPREAD_SECONDS = 0.95;
export const TINSEL_SHELF_PEEL_EDGE_HIT_PX = 42;
export const TINSEL_SHELF_DETACH_SPAN_PX = 20;

export type ShelfTinselEnd = 'left' | 'right';

export interface ShelfPeeledTail {
  end: ShelfTinselEnd;
  anchorOffset: number; // 0..width relative to ledge.left where glued strip ends
  origEdgeOffset: number; // 0 for left edge, width for right edge
  peeledLength: number;
  detached: boolean;
  nodes: LooseRibbonNode[]; // shelf-local coords (x relative to ledge.left, y relative to ledge.top)
  segmentLen: number;
  active: boolean;
}

export interface ShelfTinselStrip {
  id: string;
  ledgeId: string;
  sourceSide: TinselSide;
  width: number;
  gluedLeft: number;
  gluedRight: number;
  spreading: boolean;
  spreadElapsed: number;
  spreadDuration: number;
  startLeftOffset: number;
  startRightOffset: number;
  chain: TinselChain; // parametric X along shelf [0..width], `dx` is vertical deflection relative to ledge.top
  leftTail: ShelfPeeledTail | null;
  rightTail: ShelfPeeledTail | null;
  lastLedgeLeft: number;
  lastLedgeTop: number;
}

export function createShelfTinselFromPiece(
  piece: LooseTinselPiece,
  ledge: TinselLedge
): ShelfTinselStrip {
  const width = Math.max(40, ledge.right - ledge.left);
  let minNodeX = Infinity;
  let maxNodeX = -Infinity;
  for (let i = 0; i < piece.nodes.length; i++) {
    const x = piece.nodes[i].x;
    if (x < minNodeX) minNodeX = x;
    if (x > maxNodeX) maxNodeX = x;
  }
  const minSpan = Math.min(width, 24);
  const startLeftOffset = Math.max(0, Math.min(width - minSpan, minNodeX - ledge.left));
  const startRightOffset = Math.max(
    startLeftOffset + minSpan,
    Math.min(width, maxNodeX - ledge.left)
  );

  const chain = createTinselChain(width, TINSEL_SEGMENT_PX);
  // Seed initial subtle wave from resting piece height offsets so it relaxes smoothly onto ledge.top
  if (piece.nodes.length >= 2) {
    for (let i = 1; i < chain.nodes.length - 1; i++) {
      const localX = chain.nodes[i].y;
      if (localX < startLeftOffset || localX > startRightOffset) continue;
      const worldX = ledge.left + localX;
      let bestDist = Infinity;
      let bestDy = 0;
      for (let k = 0; k < piece.nodes.length; k++) {
        const d = Math.abs(piece.nodes[k].x - worldX);
        if (d < bestDist) {
          bestDist = d;
          bestDy = piece.nodes[k].y - ledge.top;
        }
      }
      chain.nodes[i].dx = Math.max(-14, Math.min(18, bestDy * 0.65));
    }
  }

  return {
    id: `shelf-${piece.id}`,
    ledgeId: ledge.id,
    sourceSide: piece.side,
    width,
    gluedLeft: startLeftOffset,
    gluedRight: startRightOffset,
    spreading: true,
    spreadElapsed: 0,
    spreadDuration: TINSEL_SHELF_SPREAD_SECONDS,
    startLeftOffset,
    startRightOffset,
    chain,
    leftTail: null,
    rightTail: null,
    lastLedgeLeft: ledge.left,
    lastLedgeTop: ledge.top,
  };
}

export function stepShelfTinselSpread(strip: ShelfTinselStrip, dtRaw: number): boolean {
  if (!strip.spreading) {
    strip.gluedLeft = strip.leftTail && !strip.leftTail.detached ? strip.leftTail.anchorOffset : 0;
    strip.gluedRight =
      strip.rightTail && !strip.rightTail.detached ? strip.rightTail.anchorOffset : strip.width;
    return false;
  }
  const dt = Math.min(0.032, Math.max(0.001, dtRaw));
  strip.spreadElapsed = Math.min(strip.spreadDuration, strip.spreadElapsed + dt);
  const t = strip.spreadDuration > 0 ? strip.spreadElapsed / strip.spreadDuration : 1;
  const ease = 1 - Math.pow(1 - t, 3);
  strip.gluedLeft = strip.startLeftOffset * (1 - ease);
  strip.gluedRight = strip.startRightOffset + (strip.width - strip.startRightOffset) * ease;
  if (strip.spreadElapsed >= strip.spreadDuration) {
    strip.spreading = false;
    strip.gluedLeft = 0;
    strip.gluedRight = strip.width;
    return false;
  }
  return true;
}

export function resizeShelfTinsel(strip: ShelfTinselStrip, newWidthRaw: number): void {
  const newWidth = Math.max(40, newWidthRaw);
  const prevWidth = Math.max(1, strip.width);
  if (Math.abs(newWidth - prevWidth) < 0.5) return;
  const scale = newWidth / prevWidth;
  strip.width = newWidth;
  strip.chain = resizeTinselChain(strip.chain, newWidth);
  strip.startLeftOffset *= scale;
  strip.startRightOffset *= scale;
  strip.gluedLeft *= scale;
  strip.gluedRight *= scale;
  if (strip.leftTail) {
    strip.leftTail.origEdgeOffset = 0;
    strip.leftTail.anchorOffset = Math.max(0, Math.min(newWidth, strip.leftTail.anchorOffset * scale));
    for (let i = 0; i < strip.leftTail.nodes.length; i++) {
      strip.leftTail.nodes[i].x *= scale;
      strip.leftTail.nodes[i].px *= scale;
    }
  }
  if (strip.rightTail) {
    strip.rightTail.origEdgeOffset = newWidth;
    strip.rightTail.anchorOffset = Math.max(0, Math.min(newWidth, strip.rightTail.anchorOffset * scale));
    for (let i = 0; i < strip.rightTail.nodes.length; i++) {
      strip.rightTail.nodes[i].x *= scale;
      strip.rightTail.nodes[i].px *= scale;
    }
  }
}

export function createShelfPeeledTail(
  end: ShelfTinselEnd,
  stripWidth: number,
  anchorOffset = end === 'left' ? 0 : stripWidth
): ShelfPeeledTail {
  const origEdgeOffset = end === 'left' ? 0 : stripWidth;
  const peeledLength = Math.max(
    0,
    end === 'left' ? anchorOffset - origEdgeOffset : origEdgeOffset - anchorOffset
  );
  const tail: ShelfPeeledTail = {
    end,
    anchorOffset,
    origEdgeOffset,
    peeledLength,
    detached: false,
    nodes: [],
    segmentLen: 14,
    active: false,
  };
  if (peeledLength > 1) {
    rebuildShelfTailNodes(tail, peeledLength);
  }
  return tail;
}

export function rebuildShelfTailNodes(tail: ShelfPeeledTail, newLength: number): void {
  const clampedLen = Math.max(0, newLength);
  tail.peeledLength = clampedLen;
  if (clampedLen < 1) {
    tail.nodes = [];
    tail.active = false;
    return;
  }
  const desiredCount = getTailNodeCount(clampedLen);
  const nextSegLen = clampedLen / (desiredCount - 1);

  if (tail.nodes.length === 0) {
    const nodes: LooseRibbonNode[] = [];
    for (let i = 0; i < desiredCount; i++) {
      const y = i * nextSegLen;
      nodes.push({ x: tail.anchorOffset, y, px: tail.anchorOffset, py: y });
    }
    tail.nodes = nodes;
    tail.segmentLen = nextSegLen;
    return;
  }

  const old = tail.nodes;
  const oldMaxIdx = old.length - 1;
  const nextNodes: LooseRibbonNode[] = [];
  for (let i = 0; i < desiredCount; i++) {
    if (i === 0) {
      nextNodes.push({ x: tail.anchorOffset, y: 0, px: tail.anchorOffset, py: 0 });
      continue;
    }
    const f = (i / (desiredCount - 1)) * oldMaxIdx;
    const i0 = Math.min(oldMaxIdx, Math.floor(f));
    const i1 = Math.min(oldMaxIdx, i0 + 1);
    const t = f - i0;
    const x = old[i0].x + (old[i1].x - old[i0].x) * t;
    const y = old[i0].y + (old[i1].y - old[i0].y) * t;
    const px = old[i0].px + (old[i1].px - old[i0].px) * t;
    const py = old[i0].py + (old[i1].py - old[i0].py) * t;
    nextNodes.push({ x, y, px, py });
  }
  tail.nodes = nextNodes;
  tail.segmentLen = nextSegLen;
}

export function applyShelfTailImpulse(
  tail: ShelfPeeledTail,
  localX: number,
  impulseVx: number,
  impulseVy: number
): void {
  if (tail.detached || tail.nodes.length < 2) return;
  const capVx = Math.max(-220, Math.min(220, impulseVx)) * 0.014;
  const capVy = Math.max(-180, Math.min(180, impulseVy)) * 0.014;
  for (let i = 1; i < tail.nodes.length; i++) {
    const dist = Math.abs(tail.nodes[i].x - localX);
    if (dist < 64) {
      const w = 1 - dist / 64;
      tail.nodes[i].px -= capVx * w;
      tail.nodes[i].py -= capVy * w;
    }
  }
  tail.active = true;
}

export function stepShelfPeeledTail(
  tail: ShelfPeeledTail,
  stripWidth: number,
  otherBoundaryOffset: number,
  dtRaw: number,
  dragTarget: { x: number; y: number } | null,
  grabNodeIdxRaw?: number
): StepPeeledTailResult {
  if (tail.detached) return { peeledMore: false, detachedNow: false };

  const dt = Math.min(0.032, Math.max(0.001, dtRaw));
  let peeledMore = false;
  let detachedNow = false;

  const initialCount = tail.nodes.length;
  const resolveGrabIdx = (len: number) => {
    if (len < 2) return 0;
    if (typeof grabNodeIdxRaw !== 'number') return len - 1;
    return Math.max(1, Math.min(len - 1, Math.round(grabNodeIdxRaw)));
  };

  if (dragTarget) {
    tail.active = true;
    const pullDist = Math.hypot(dragTarget.x - tail.anchorOffset, dragTarget.y);
    const grabIdx = resolveGrabIdx(initialCount);
    const heldArcLen = initialCount >= 2 ? grabIdx * tail.segmentLen : tail.peeledLength;
    const threshold = Math.max(10, heldArcLen + 10);

    if (pullDist > threshold) {
      const deltaPeel = Math.min(
        TINSEL_PEEL_MAX_SPEED_PX_PER_SEC * dt,
        (pullDist - threshold) * TINSEL_PEEL_PULL_GAIN * dt
      );
      if (deltaPeel > 0.01) {
        if (tail.end === 'left') {
          const limit = Math.max(0, Math.min(stripWidth, otherBoundaryOffset));
          tail.anchorOffset = Math.min(limit, tail.anchorOffset + deltaPeel);
          rebuildShelfTailNodes(tail, tail.anchorOffset - tail.origEdgeOffset);
          peeledMore = true;
          if (limit - tail.anchorOffset <= TINSEL_SHELF_DETACH_SPAN_PX) {
            detachedNow = true;
          }
        } else {
          const limit = Math.max(0, Math.min(stripWidth, otherBoundaryOffset));
          tail.anchorOffset = Math.max(limit, tail.anchorOffset - deltaPeel);
          rebuildShelfTailNodes(tail, tail.origEdgeOffset - tail.anchorOffset);
          peeledMore = true;
          if (tail.anchorOffset - limit <= TINSEL_SHELF_DETACH_SPAN_PX) {
            detachedNow = true;
          }
        }
      }
    } else if (tail.peeledLength < 2 && pullDist > 7) {
      const initial = Math.min(96 * dt, (pullDist - 5) * 1.45 * dt);
      if (initial > 0.01) {
        if (tail.end === 'left') {
          const limit = Math.max(0, Math.min(stripWidth, otherBoundaryOffset));
          tail.anchorOffset = Math.min(limit, tail.anchorOffset + initial);
          rebuildShelfTailNodes(tail, tail.anchorOffset - tail.origEdgeOffset);
          if (limit - tail.anchorOffset <= TINSEL_SHELF_DETACH_SPAN_PX) {
            detachedNow = true;
          }
        } else {
          const limit = Math.max(0, Math.min(stripWidth, otherBoundaryOffset));
          tail.anchorOffset = Math.max(limit, tail.anchorOffset - initial);
          rebuildShelfTailNodes(tail, tail.origEdgeOffset - tail.anchorOffset);
          if (tail.anchorOffset - limit <= TINSEL_SHELF_DETACH_SPAN_PX) {
            detachedNow = true;
          }
        }
        peeledMore = true;
      }
    }
  }

  const nodes = tail.nodes;
  const n = nodes.length;
  if (n < 2) {
    return { peeledMore, detachedNow };
  }

  if (!tail.active && !dragTarget) {
    return { peeledMore, detachedNow };
  }

  const activeGrabIdx = dragTarget ? resolveGrabIdx(n) : -1;
  const gravity = 820;
  const damping = dragTarget ? 0.91 : 0.935;
  const dt2 = dt * dt;

  for (let i = 1; i < n; i++) {
    if (dragTarget && i === activeGrabIdx) continue;
    const node = nodes[i];
    const vx = (node.x - node.px) * damping;
    const vy = (node.y - node.py) * damping;
    node.px = node.x;
    node.py = node.y;
    node.x += vx;
    node.y += vy + gravity * dt2;
  }

  const pinGrab = () => {
    if (dragTarget && activeGrabIdx >= 1 && activeGrabIdx < n) {
      const held = nodes[activeGrabIdx];
      held.x = dragTarget.x;
      held.y = dragTarget.y;
      held.px = dragTarget.x;
      held.py = dragTarget.y;
    }
  };

  for (let it = 0; it < 6; it++) {
    nodes[0].x = tail.anchorOffset;
    nodes[0].y = 0;
    pinGrab();
    for (let i = 0; i < n - 1; i++) {
      const a = nodes[i];
      const b = nodes[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 0.0001;
      const diff = (dist - tail.segmentLen) / dist;
      const aPinned = i === 0 || i === activeGrabIdx;
      const bPinned = i + 1 === activeGrabIdx;
      if (aPinned && !bPinned) {
        b.x -= dx * diff;
        b.y -= dy * diff;
      } else if (!aPinned && bPinned) {
        a.x += dx * diff;
        a.y += dy * diff;
      } else if (!aPinned && !bPinned) {
        a.x += dx * diff * 0.5;
        a.y += dy * diff * 0.5;
        b.x -= dx * diff * 0.5;
        b.y -= dy * diff * 0.5;
      }
    }
  }

  nodes[0].px = nodes[0].x;
  nodes[0].py = nodes[0].y;

  if (!dragTarget) {
    let maxSpeedSq = 0;
    for (let i = 1; i < n; i++) {
      const vx = nodes[i].x - nodes[i].px;
      const vy = nodes[i].y - nodes[i].py;
      const sp = vx * vx + vy * vy;
      if (sp > maxSpeedSq) maxSpeedSq = sp;
    }
    if (maxSpeedSq < 0.004) {
      tail.active = false;
      for (let i = 1; i < n; i++) {
        nodes[i].px = nodes[i].x;
        nodes[i].py = nodes[i].y;
      }
    }
  }

  return { peeledMore, detachedNow };
}


