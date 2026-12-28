import { useEffect, useState } from 'react';
import { SIX_SEVEN_ASCII_FRAMES } from '../engine/sixSevenArt';

export function SixSevenArt() {
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setFrame((current) => (current + 1) % SIX_SEVEN_ASCII_FRAMES.length);
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, []);

  return (
    <pre
      data-testid="six-seven-art"
      data-frame={frame}
      className="m-0 w-fit min-w-max text-[#d9e2ec]"
    >
      {SIX_SEVEN_ASCII_FRAMES[frame]}
    </pre>
  );
}
