import { useEffect, useState } from 'react';
import { NEW_YEAR_ASCII_FRAMES } from '../engine/newYearArt';

export function NewYearArt() {
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setFrame((current) => (current + 1) % NEW_YEAR_ASCII_FRAMES.length);
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, []);

  return (
    <pre
      data-testid="new-year-art"
      data-frame={frame}
      className="m-0 w-fit min-w-max text-[#fde047]"
    >
      {NEW_YEAR_ASCII_FRAMES[frame]}
    </pre>
  );
}
