import { useEffect, useRef } from 'react';

interface SnowfallOverlayProps {
  active: boolean;
}

interface BgFlake {
  x: number;
  y: number;
  r: number;
  vy: number;
  vxBase: number;
  phase: number;
  swayAmp: number;
  swaySpeed: number;
  alpha: number;
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  life: number;
  maxLife: number;
  wobble: number;
}

interface LedgeDrift {
  el: HTMLElement;
  rect: DOMRect;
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

export function SnowfallOverlay({ active }: SnowfallOverlayProps) {
  const bgCanvasRef = useRef<HTMLCanvasElement>(null);
  const fgCanvasRef = useRef<HTMLCanvasElement>(null);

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

    // Background gentle falling snow (behind the centered portal sheet)
    const flakeCount = Math.min(110, Math.max(55, Math.round((width * height) / 14000)));
    const bgFlakes: BgFlake[] = Array.from({ length: flakeCount }, () => {
      const depth = Math.random(); // 0 = far, 1 = near
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        r: 1.0 + depth * 2.5,
        vy: 16 + depth * 32,
        vxBase: (Math.random() - 0.5) * 6,
        phase: Math.random() * Math.PI * 2,
        swayAmp: 8 + depth * 18,
        swaySpeed: 0.45 + Math.random() * 0.75,
        alpha: 0.28 + depth * 0.52,
      };
    });

    // Subtle delicate foreground wisps drifting near edges/header
    const wispCount = 16;
    const fgWisps: BgFlake[] = Array.from({ length: wispCount }, () => {
      const depth = Math.random();
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        r: 1.1 + depth * 1.4,
        vy: 22 + depth * 24,
        vxBase: 2 + Math.random() * 5,
        phase: Math.random() * Math.PI * 2,
        swayAmp: 12 + depth * 12,
        swaySpeed: 0.6 + Math.random() * 0.6,
        alpha: 0.14 + depth * 0.22,
      };
    });

    const bursts: BurstParticle[] = [];
    const ledgeMap = new Map<HTMLElement, LedgeDrift>();
    let ledges: LedgeDrift[] = [];

    const syncLedges = () => {
      const els = Array.from(document.querySelectorAll<HTMLElement>('[data-snow-ledge]'));
      const activeSet = new Set(els);

      // Remove detached elements
      for (const el of ledgeMap.keys()) {
        if (!activeSet.has(el)) ledgeMap.delete(el);
      }

      ledges = [];
      els.forEach((el, idx) => {
        const rect = el.getBoundingClientRect();
        if (rect.width < 28 || rect.height < 4) return;
        const maxHeight = Number(el.dataset.snowLedgeMax || 9);
        const desiredBins = Math.max(6, Math.ceil(rect.width / BIN_SIZE) + 1);
        const existing = ledgeMap.get(el);

        if (existing && Math.abs(existing.heights.length - desiredBins) <= 2) {
          existing.rect = rect;
          existing.maxHeight = maxHeight;
          ledges.push(existing);
        } else {
          const seeded = buildSeededDrift(desiredBins, maxHeight, idx * 2.17 + 0.8);
          const created: LedgeDrift = {
            el,
            rect,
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
    };

    const updateLedgeRects = () => {
      for (const ledge of ledges) {
        ledge.rect = ledge.el.getBoundingClientRect();
      }
    };

    syncLedges();

    // Pointer brush / shake-off handler
    let lastPointerX: number | null = null;
    let lastPointerY: number | null = null;
    let lastPointerTime = performance.now();

    const brushAt = (px: number, py: number, vx: number, vy: number) => {
      const speed = Math.min(900, Math.hypot(vx, vy));
      const swipePower = Math.max(0.45, Math.min(1.6, speed / 260));

      for (const ledge of ledges) {
        const r = ledge.rect;
        if (r.width < 28 || r.bottom < -40 || r.top > height + 40) continue;

        // Interactive band around top edge of element
        if (px < r.left - 18 || px > r.right + 18) continue;
        if (py < r.top - 26 || py > r.top + 20) continue;

        const binCount = ledge.heights.length;
        const brushRadiusPx = 24 + swipePower * 16;
        const centerBin = (px - r.left) / ledge.binSize;
        const radiusBins = brushRadiusPx / ledge.binSize;

        let displacedTotal = 0;

        for (let i = 0; i < binCount; i++) {
          const dist = Math.abs(i - centerBin);
          if (dist > radiusBins) continue;
          const current = ledge.heights[i];
          if (current <= 0.35) continue;

          const falloff = Math.cos((dist / radiusBins) * (Math.PI / 2));
          const remove = Math.min(current, (2.6 + swipePower * 5.2) * falloff);
          ledge.heights[i] = Math.max(0, current - remove);
          displacedTotal += remove;

          // Slight snow slumping onto adjacent outer ridge
          if (dist > radiusBins * 0.6 && i > 0 && i < binCount - 1) {
            const side = i < centerBin ? -1 : 1;
            const neighbor = i + side;
            if (ledge.heights[neighbor] < ledge.maxHeight * 1.15) {
              ledge.heights[neighbor] += remove * 0.14;
            }
          }
        }

        if (displacedTotal > 0.25) {
          ledge.cooldown = 3.2;
          const spawnCount = Math.min(26, Math.max(5, Math.round(displacedTotal * 1.25)));
          for (let p = 0; p < spawnCount; p++) {
            if (bursts.length > 260) break;
            const spreadX = (Math.random() - 0.5) * brushRadiusPx * 1.2;
            const dirVx = Math.max(-180, Math.min(180, vx * 0.22)) + (Math.random() - 0.5) * 95;
            const dirVy = -20 - Math.random() * 68 + Math.min(60, Math.max(-40, vy * 0.15));
            const maxLife = 0.7 + Math.random() * 0.9;
            bursts.push({
              x: Math.max(r.left, Math.min(r.right, px + spreadX)),
              y: r.top - 1 - Math.random() * 5,
              vx: dirVx,
              vy: dirVy,
              r: 1.2 + Math.random() * 2.1,
              alpha: 0.72 + Math.random() * 0.28,
              life: 0,
              maxLife,
              wobble: Math.random() * Math.PI * 2,
            });
          }
        }
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const now = performance.now();
      const dt = Math.max(0.008, (now - lastPointerTime) / 1000);
      const vx = lastPointerX === null ? 0 : (e.clientX - lastPointerX) / dt;
      const vy = lastPointerY === null ? 0 : (e.clientY - lastPointerY) / dt;

      if (!prefersReducedMotion) {
        brushAt(e.clientX, e.clientY, vx, vy);
      }

      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      lastPointerTime = now;
    };

    const handleScroll = () => {
      updateLedgeRects();
    };

    const handleResize = () => {
      resizeCanvases();
      syncLedges();
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleResize);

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

    const drawDrift = (ctx: CanvasRenderingContext2D, ledge: LedgeDrift) => {
      const r = ledge.rect;
      if (r.width < 28 || r.bottom < -30 || r.top > height + 30) return;

      const hs = ledge.heights;
      const n = hs.length;
      if (n < 3) return;

      const hasVisibleSnow = hs.some((h) => h > 0.3);
      if (!hasVisibleSnow) return;

      const x0 = r.left - 1;
      const yBase = r.top + 2; // hug the top border seam cleanly
      const stepX = (r.width + 2) / (n - 1);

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

    const drawStaticReducedMotion = () => {
      bgCtx.clearRect(0, 0, width, height);
      for (const f of bgFlakes) {
        bgCtx.beginPath();
        bgCtx.arc(f.x, f.y, f.r * 0.85, 0, Math.PI * 2);
        bgCtx.fillStyle = `rgba(255, 255, 255, ${f.alpha * 0.55})`;
        bgCtx.fill();
      }
      fgCtx.clearRect(0, 0, width, height);
      for (const ledge of ledges) {
        drawDrift(fgCtx, ledge);
      }
    };

    if (prefersReducedMotion) {
      drawStaticReducedMotion();
      const handleReducedScroll = () => {
        updateLedgeRects();
        drawStaticReducedMotion();
      };
      window.addEventListener('scroll', handleReducedScroll, { passive: true });
      return () => {
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('scroll', handleScroll);
        window.removeEventListener('scroll', handleReducedScroll);
        window.removeEventListener('resize', handleResize);
        mutationObserver.disconnect();
        if (syncTimer !== null) window.clearTimeout(syncTimer);
      };
    }

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let frameCount = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;
      frameCount += 1;

      // Refresh DOM rects periodically so dynamic content height changes stay aligned
      if (frameCount % 30 === 0) {
        updateLedgeRects();
      }

      // 1. Background snow canvas (behind main portal)
      bgCtx.clearRect(0, 0, width, height);
      for (const f of bgFlakes) {
        f.y += f.vy * dt;
        const sway = Math.sin(elapsed * f.swaySpeed + f.phase) * f.swayAmp;
        f.x += (f.vxBase + sway * 0.14) * dt;

        if (f.y > height + 10) {
          f.y = -8;
          f.x = Math.random() * width;
        }
        if (f.x < -12) f.x = width + 10;
        if (f.x > width + 12) f.x = -10;

        bgCtx.beginPath();
        bgCtx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        bgCtx.fillStyle = `rgba(255, 255, 255, ${f.alpha})`;
        bgCtx.fill();
      }

      // 2. Foreground snowdrifts + wisps + brush-off burst particles
      fgCtx.clearRect(0, 0, width, height);

      // Slowly regrow snowdrifts after being brushed off
      let totalSnow = 0;
      for (const ledge of ledges) {
        if (ledge.cooldown > 0) {
          ledge.cooldown = Math.max(0, ledge.cooldown - dt);
        }
        const growRate = ledge.cooldown > 0 ? 0.06 : 0.42;
        const hs = ledge.heights;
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
        drawDrift(fgCtx, ledge);
      }

      // Subtle foreground ambient wisps
      for (const w of fgWisps) {
        w.y += w.vy * dt;
        const sway = Math.sin(elapsed * w.swaySpeed + w.phase) * w.swayAmp;
        w.x += (w.vxBase + sway * 0.16) * dt;
        if (w.y > height + 8) {
          w.y = -6;
          w.x = Math.random() * width;
        }
        if (w.x > width + 8) w.x = -6;
        if (w.x < -8) w.x = width + 6;

        fgCtx.beginPath();
        fgCtx.arc(w.x, w.y, w.r, 0, Math.PI * 2);
        fgCtx.fillStyle = `rgba(255, 255, 255, ${w.alpha})`;
        fgCtx.fill();
      }

      // Brush-off falling snow bursts
      for (let i = bursts.length - 1; i >= 0; i--) {
        const p = bursts[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          bursts.splice(i, 1);
          continue;
        }
        p.vy += 175 * dt; // soft snow gravity
        p.vx *= 1 - 1.45 * dt; // air drag
        p.x += (p.vx + Math.sin(elapsed * 5 + p.wobble) * 14) * dt;
        p.y += p.vy * dt;

        const fade = 1 - p.life / p.maxLife;
        fgCtx.beginPath();
        fgCtx.arc(p.x, p.y, p.r * (0.6 + fade * 0.4), 0, Math.PI * 2);
        fgCtx.fillStyle = `rgba(255, 255, 255, ${p.alpha * fade})`;
        fgCtx.fill();
      }

      if (frameCount % 20 === 0) {
        fgCanvas.dataset.snowTotal = String(Math.round(totalSnow));
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleResize);
      mutationObserver.disconnect();
      if (syncTimer !== null) window.clearTimeout(syncTimer);
    };
  }, [active]);

  if (!active) return null;

  return (
    <>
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
    </>
  );
}
