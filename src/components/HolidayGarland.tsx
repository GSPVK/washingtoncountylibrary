import { useLayoutEffect, useRef, useState } from 'react';

const BULB_COLORS = [
  { body: '#ffd65c', glow: 'rgba(255, 214, 92, 0.72)', cap: '#2b3a2e' }, // warm gold
  { body: '#ef4444', glow: 'rgba(239, 68, 68, 0.68)', cap: '#2b3a2e' },  // cherry red
  { body: '#22c55e', glow: 'rgba(34, 197, 94, 0.65)', cap: '#2b3a2e' },  // pine green
  { body: '#60a5fa', glow: 'rgba(96, 165, 250, 0.7)', cap: '#2b3a2e' },  // winter blue
];

const BULB_COUNT = 22;
const GARLAND_HEIGHT = 28;

export function HolidayGarland({
  interactive = true,
  bulbCount = BULB_COUNT,
  sagCount = 4,
  width: widthProp = 920,
}: {
  interactive?: boolean;
  bulbCount?: number;
  sagCount?: number;
  width?: number;
} = {}) {
  const [swayingIdx, setSwayingIdx] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(widthProp);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const nextWidth = el.clientWidth;
      if (nextWidth > 0) {
        setWidth((prev) => (Math.abs(prev - nextWidth) < 0.5 ? prev : nextWidth));
      }
    };

    updateWidth();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateWidth);
      return () => window.removeEventListener('resize', updateWidth);
    }

    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, [widthProp]);

  const height = GARLAND_HEIGHT;
  const safeSagCount = Math.max(1, sagCount);
  const safeBulbCount = Math.max(1, bulbCount);
  const span = width / safeSagCount;

  // Build drooping cable path across the top of the header
  const wireParts: string[] = [`M 0 3`];
  for (let s = 0; s < safeSagCount; s++) {
    const x1 = s * span;
    const xMid = x1 + span * 0.5;
    const x2 = x1 + span;
    wireParts.push(`Q ${xMid} 20 ${x2} 3`);
  }
  const wireD = wireParts.join(' ');

  const getWireY = (x: number): number => {
    const localX = x % span;
    const t = localX / span;
    // Quadratic Bezier y(t) with y0=3, y1=20, y2=3
    return (1 - t) * (1 - t) * 3 + 2 * (1 - t) * t * 20 + t * t * 3;
  };

  const bulbs = Array.from({ length: safeBulbCount }, (_, idx) => {
    const x = ((idx + 0.5) * width) / safeBulbCount;
    const y = getWireY(x);
    const palette = BULB_COLORS[idx % BULB_COLORS.length];
    return { idx, x, y, palette, group: idx % 2 === 0 ? 'a' : 'b' };
  });

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[28px] overflow-hidden select-none"
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="block h-full w-full overflow-visible"
      >
        {/* Dark green classic garland cable */}
        <path
          d={wireD}
          fill="none"
          stroke="#13261a"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path
          d={wireD}
          fill="none"
          stroke="#274732"
          strokeWidth="0.9"
          strokeDasharray="6 4"
        />

        {/* Retro glass incandescent bulbs */}
        {bulbs.map((b) => {
          const isSwaying = swayingIdx === b.idx;
          return (
            <g
              key={b.idx}
              transform={`translate(${b.x}, ${b.y})`}
              className={`${
                interactive ? 'pointer-events-auto cursor-default' : ''
              } ${b.group === 'a' ? 'garland-twinkle-a' : 'garland-twinkle-b'}`}
              onMouseEnter={
                interactive
                  ? () => {
                      setSwayingIdx(b.idx);
                      window.setTimeout(() => {
                        setSwayingIdx((curr) => (curr === b.idx ? null : curr));
                      }, 650);
                    }
                  : undefined
              }
            >
              <g className={isSwaying ? 'garland-bulb-sway' : undefined}>
                {/* Soft outer halo */}
                <circle cx="0" cy="8.5" r="7.5" fill={b.palette.glow} opacity="0.34" />
                {/* Socket */}
                <rect x="-2" y="-1" width="4" height="4.2" rx="0.6" fill={b.palette.cap} />
                {/* Bulb teardrop */}
                <path
                  d="M -2.2 3 C -3.8 5.2 -3.4 9.5 0 11.4 C 3.4 9.5 3.8 5.2 2.2 3 Z"
                  fill={b.palette.body}
                  stroke="rgba(0,0,0,0.22)"
                  strokeWidth="0.5"
                />
                {/* Tiny specular highlight */}
                <ellipse cx="-1.1" cy="6.2" rx="0.8" ry="1.8" fill="rgba(255,255,255,0.75)" />
              </g>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
