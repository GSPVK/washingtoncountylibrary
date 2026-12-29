import { useEffect, useId, useLayoutEffect, useMemo, useRef } from 'react';
import {
  FOIL_STARS,
  FOIL_STRANDS,
  FoilStrandLayer,
  FoilStrandSpec,
  TINSEL_TILE_HEIGHT,
} from '../engine/tinselPhysics';
import {
  remapStrandColor,
  resolveTerminalTinselPalette,
  TinselPalette,
} from '../engine/terminalTinsel';
import { ServerId } from '../engine/types';
import { SilverRibbonBowSvg } from './PortalTinsel';

const HOLLOW_STAR_SVG_PATH =
  'M 0 -4.6 L 1.12 -1.54 L 4.37 -1.42 L 1.81 0.59 L 2.7 3.72 L 0 1.9 L -2.7 3.72 L -1.81 0.59 L -4.37 -1.42 L -1.12 -1.54 Z ' +
  'M 0 -2.15 L 0.52 -0.72 L 2.04 -0.66 L 0.85 0.28 L 1.26 1.74 L 0 0.89 L -1.26 1.74 L -0.85 0.28 L -2.04 -0.66 L -0.52 -0.72 Z';

const GLINT_Y_OFFSETS = [9, 21, 33, 47, 61, 74, 88, 102, 114];
const GLINT_X_OFFSETS = [-3.2, 2.8, -1.9, 3.4, -2.6, 1.7, -3.5, 2.9, -1.4];

const BACK_STARS = FOIL_STARS.filter((s) => !s.front);
const FRONT_STARS = FOIL_STARS.filter((s) => s.front);

const CANVAS_PAD = 25;
const FRAME_OUTSET = 5;

interface StrandBatch {
  color: string;
  width: number;
  strands: FoilStrandSpec[];
}

function buildPaletteLayerBatches(
  layer: FoilStrandLayer,
  baseWidth: number,
  palette: TinselPalette
): StrandBatch[] {
  const map = new Map<string, FoilStrandSpec[]>();
  for (const s of FOIL_STRANDS) {
    if (s.layer !== layer) continue;
    const mappedColor = remapStrandColor(s.color, layer, palette);
    const arr = map.get(mappedColor);
    if (arr) arr.push(s);
    else map.set(mappedColor, [s]);
  }
  return Array.from(map.entries()).map(([color, strands]) => ({
    color,
    width: baseWidth,
    strands,
  }));
}

interface PerimeterEdge {
  x0: number;
  y0: number;
  ux: number;
  uy: number;
  nx: number;
  ny: number;
  len: number;
  angle: number;
  tileOffset: number;
  mirrorX: number;
}

interface TerminalTinselProps {
  serverId: ServerId;
  colorMode: string;
}

export function TerminalTinsel({ serverId, colorMode }: TerminalTinselProps) {
  const uid = useId().replace(/:/g, '');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const starPathRef = useRef<Path2D | null>(null);

  const palette = useMemo(
    () => resolveTerminalTinselPalette(colorMode, serverId),
    [colorMode, serverId]
  );

  const layerBatches = useMemo(
    () => ({
      under: buildPaletteLayerBatches('under', 1.5, palette),
      mid: buildPaletteLayerBatches('mid', 0.96, palette),
      wisp: buildPaletteLayerBatches('wisp', 0.65, palette),
    }),
    [palette]
  );

  const paintPerimeter = useRef<() => void>(() => {});

  paintPerimeter.current = () => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const w = container.clientWidth;
    const h = container.clientHeight;
    if (w < 20 || h < 20) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = w + CANVAS_PAD * 2;
    const cssH = h + CANVAS_PAD * 2;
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

    if (!starPathRef.current && typeof Path2D !== 'undefined') {
      starPathRef.current = new Path2D(HOLLOW_STAR_SVG_PATH);
    }
    const starPath = starPathRef.current;

    const isMobile = window.innerWidth < 640;
    const scaleX = isMobile ? 0.72 : 0.92;
    const ox = CANVAS_PAD - FRAME_OUTSET;
    const oy = CANVAS_PAD - FRAME_OUTSET;
    const fw = w + FRAME_OUTSET * 2;
    const fh = h + FRAME_OUTSET * 2;

    const edges: PerimeterEdge[] = [
      // Top edge: left -> right (outward points up)
      {
        x0: ox,
        y0: oy,
        ux: 1,
        uy: 0,
        nx: 0,
        ny: -1,
        len: fw,
        angle: -Math.PI / 2,
        tileOffset: 0,
        mirrorX: 1,
      },
      // Right edge: top -> bottom (outward points right)
      {
        x0: ox + fw,
        y0: oy,
        ux: 0,
        uy: 1,
        nx: 1,
        ny: 0,
        len: fh,
        angle: 0,
        tileOffset: 36,
        mirrorX: -1,
      },
      // Bottom edge: right -> left (outward points down)
      {
        x0: ox + fw,
        y0: oy + fh,
        ux: -1,
        uy: 0,
        nx: 0,
        ny: 1,
        len: fw,
        angle: Math.PI / 2,
        tileOffset: 18,
        mirrorX: 1,
      },
      // Left edge: bottom -> top (outward points left)
      {
        x0: ox,
        y0: oy + fh,
        ux: 0,
        uy: -1,
        nx: -1,
        ny: 0,
        len: fh,
        angle: Math.PI,
        tileOffset: 54,
        mirrorX: -1,
      },
    ];

    const drawStarList = (stars: typeof FOIL_STARS) => {
      for (let eIdx = 0; eIdx < edges.length; eIdx++) {
        const edge = edges[eIdx];
        const firstTile = -1;
        const lastTile = Math.ceil(edge.len / TINSEL_TILE_HEIGHT) + 1;
        for (let t = firstTile; t <= lastTile; t++) {
          const tileBase = t * TINSEL_TILE_HEIGHT - edge.tileOffset;
          for (let i = 0; i < stars.length; i++) {
            const star = stars[i];
            const arc = tileBase + star.yInTile;
            if (arc < 0 || arc > edge.len) continue;
            const stemArc = tileBase + star.stemYInTile;

            const bx = edge.x0 + edge.ux * stemArc + edge.nx * star.stemXOffset * edge.mirrorX * scaleX;
            const by = edge.y0 + edge.uy * stemArc + edge.ny * star.stemXOffset * edge.mirrorX * scaleX;
            const tx = edge.x0 + edge.ux * arc + edge.nx * star.xOffset * edge.mirrorX * scaleX;
            const ty = edge.y0 + edge.uy * arc + edge.ny * star.xOffset * edge.mirrorX * scaleX;

            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(bx, by);
            ctx.lineTo(tx, ty);
            ctx.strokeStyle = palette.stemColor;
            ctx.lineWidth = 1.0 * scaleX;
            ctx.stroke();

            if (starPath) {
              const fillColor = palette.starFills[(i + t + eIdx) % palette.starFills.length];
              ctx.save();
              ctx.translate(tx, ty);
              ctx.rotate(edge.angle + star.rot * edge.mirrorX);
              ctx.scale(star.scale * scaleX, star.scale * scaleX);
              ctx.fillStyle = fillColor;
              ctx.fill(starPath, 'evenodd');
              ctx.strokeStyle = star.front ? palette.starStrokeLight : palette.starStrokeDark;
              ctx.lineWidth = 0.62;
              ctx.lineJoin = 'round';
              ctx.stroke(starPath);
              ctx.restore();
            }
          }
        }
      }
    };

    const drawStrandLayer = (batches: StrandBatch[]) => {
      ctx.lineCap = 'round';
      for (let b = 0; b < batches.length; b++) {
        const batch = batches[b];
        ctx.lineWidth = batch.width * scaleX;
        ctx.beginPath();
        for (let eIdx = 0; eIdx < edges.length; eIdx++) {
          const edge = edges[eIdx];
          const firstTile = -1;
          const lastTile = Math.ceil(edge.len / TINSEL_TILE_HEIGHT) + 1;
          for (let t = firstTile; t <= lastTile; t++) {
            const tileBase = t * TINSEL_TILE_HEIGHT - edge.tileOffset;
            for (let sIdx = 0; sIdx < batch.strands.length; sIdx++) {
              const s = batch.strands[sIdx];
              const arc = tileBase + s.yInTile;
              if (arc < 0 || arc > edge.len) continue;
              const px = edge.x0 + edge.ux * arc;
              const py = edge.y0 + edge.uy * arc;
              const out = s.side * edge.mirrorX * s.reach * scaleX;
              const along = s.dy * scaleX;
              ctx.moveTo(px, py);
              ctx.lineTo(px + edge.nx * out + edge.ux * along, py + edge.ny * out + edge.uy * along);
            }
          }
        }
        ctx.strokeStyle = batch.color;
        ctx.stroke();
      }
    };

    ctx.save();
    ctx.globalAlpha = 0.94;

    drawStarList(BACK_STARS);

    // Braided core cord around the whole terminal perimeter
    ctx.beginPath();
    ctx.rect(ox, oy, fw, fh);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = palette.cordDark;
    ctx.lineWidth = 3.8 * scaleX;
    ctx.stroke();

    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = palette.cordDash;
    ctx.lineWidth = 1.3 * scaleX;
    ctx.stroke();
    ctx.setLineDash([]);

    drawStrandLayer(layerBatches.under);
    drawStrandLayer(layerBatches.mid);
    drawStrandLayer(layerBatches.wisp);
    drawStarList(FRONT_STARS);

    // Specular metallic glints
    ctx.fillStyle = palette.glintColor;
    ctx.beginPath();
    for (let eIdx = 0; eIdx < edges.length; eIdx++) {
      const edge = edges[eIdx];
      const firstTile = -1;
      const lastTile = Math.ceil(edge.len / TINSEL_TILE_HEIGHT) + 1;
      for (let t = firstTile; t <= lastTile; t++) {
        const tileBase = t * TINSEL_TILE_HEIGHT - edge.tileOffset;
        for (let g = 0; g < GLINT_Y_OFFSETS.length; g++) {
          const arc = tileBase + GLINT_Y_OFFSETS[g];
          if (arc < 0 || arc > edge.len) continue;
          const off = GLINT_X_OFFSETS[g] * 0.72 * edge.mirrorX * scaleX;
          const gx = edge.x0 + edge.ux * arc + edge.nx * off;
          const gy = edge.y0 + edge.uy * arc + edge.ny * off;
          const r = 0.68 * scaleX;
          ctx.moveTo(gx + r, gy);
          ctx.arc(gx, gy, r, 0, Math.PI * 2);
        }
      }
    }
    ctx.fill();
    ctx.restore();
  };

  useLayoutEffect(() => {
    paintPerimeter.current();
  }, [palette, layerBatches]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onResize = () => paintPerimeter.current();
    window.addEventListener('resize', onResize);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(onResize);
      observer.observe(el);
    }
    return () => {
      window.removeEventListener('resize', onResize);
      observer?.disconnect();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      data-testid="terminal-tinsel"
      data-tinsel-palette={palette.id}
      className="pointer-events-none absolute inset-0 z-40 select-none"
    >
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute"
        style={{
          left: -CANVAS_PAD,
          top: -CANVAS_PAD,
          width: `calc(100% + ${CANVAS_PAD * 2}px)`,
          height: `calc(100% + ${CANVAS_PAD * 2}px)`,
        }}
      />
      {/* Top-corner silver ribbon bows mirroring the main portal framing */}
      <div
        data-testid="terminal-tinsel-bow-left"
        className="pointer-events-none absolute h-[22px] w-[22px] sm:h-[25px] sm:w-[25px] -translate-x-[45%] -translate-y-[32%]"
        style={{ top: -FRAME_OUTSET, left: -FRAME_OUTSET }}
      >
        <SilverRibbonBowSvg uid={`${uid}-tbl`} />
      </div>
      <div
        data-testid="terminal-tinsel-bow-right"
        className="pointer-events-none absolute h-[22px] w-[22px] sm:h-[25px] sm:w-[25px] translate-x-[45%] -translate-y-[32%] -scale-x-100"
        style={{ top: -FRAME_OUTSET, right: -FRAME_OUTSET }}
      >
        <SilverRibbonBowSvg uid={`${uid}-tbr`} />
      </div>
    </div>
  );
}
