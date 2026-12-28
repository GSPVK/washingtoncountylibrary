import { useMemo, useState } from 'react';
import { CHRISTMAS_ASCII_ART } from '../engine/christmasArt';

const SNOW_CHARS = ['*', '.', '·', '*', '.'];
const SNOWFLAKE_COUNT = 46;

function seededRandom(index: number, salt: number): number {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

interface ChristmasArtProps {
  text?: string;
}

export function ChristmasArt({ text = CHRISTMAS_ASCII_ART }: ChristmasArtProps) {
  const [prefersReduced] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  const flakes = useMemo(
    () =>
      Array.from({ length: SNOWFLAKE_COUNT }, (_, index) => ({
        id: index,
        char: SNOW_CHARS[index % SNOW_CHARS.length],
        leftPct: 1 + seededRandom(index, 1) * 98,
        duration: 6.5 + seededRandom(index, 2) * 6.5,
        delay: -(seededRandom(index, 3) * 11),
        opacity: 0.45 + seededRandom(index, 4) * 0.45,
      })),
    []
  );

  if (prefersReduced) {
    return (
      <pre
        data-testid="christmas-art"
        className="christmas-art m-0 w-fit min-w-max text-[#4ade80]"
      >
        {text}
      </pre>
    );
  }

  return (
    <div
      data-testid="christmas-art"
      className="christmas-art-wrap relative inline-block max-w-full overflow-hidden"
    >
      <pre className="christmas-art relative z-10 m-0 w-fit min-w-max text-[#4ade80]">
        {text}
      </pre>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
        {flakes.map((flake) => (
          <span
            key={flake.id}
            data-testid="christmas-snowflake"
            className="christmas-snowflake"
            style={{
              left: `${flake.leftPct}%`,
              animationDuration: `${flake.duration}s`,
              animationDelay: `${flake.delay}s`,
              opacity: flake.opacity,
            }}
          >
            {flake.char}
          </span>
        ))}
      </div>
    </div>
  );
}
