import React, { useEffect, useRef } from 'react';
import { ElliotThought } from '../engine/elliotThoughts';

interface DosThoughtModalProps {
  thought: ElliotThought;
  onClose: () => void;
}

export function DosThoughtModal({ thought, onClose }: DosThoughtModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    modalRef.current?.focus();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [onClose]);

  return (
    <div
      ref={modalRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="dos-thought-title"
      data-testid="dos-thought-modal"
      onClick={(e) => {
        e.stopPropagation();
      }}
      onMouseDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className="absolute inset-0 z-40 flex items-center justify-center bg-black/55 p-4 font-terminal outline-none select-none"
    >
      {/* Classic MS-DOS Blue Dialog with 1:1 hard pixel black drop shadow */}
      <div
        className="relative w-full max-w-lg bg-[#0000aa] p-3 text-[#ffffff]"
        style={{
          boxShadow: '12px 12px 0px #000000',
        }}
      >
        {/* Outer classic DOS double-line frame */}
        <div className="relative border-2 border-[#ffffff] p-[3px]">
          <div className="border border-[#ffffff] px-5 pb-5 pt-6">
            {/* Centered Title interrupting top DOS border */}
            <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-[#0000aa] px-2.5">
              <h2
                id="dos-thought-title"
                className="font-terminal text-[13px] font-bold tracking-wide text-[#ffff55] whitespace-nowrap"
              >
                {thought.title}
              </h2>
            </div>

            <div className="space-y-3 text-[13px] leading-[1.55] text-[#e5e5e5]">
              {thought.paragraphs.map((para, idx) => (
                <p key={idx}>{para}</p>
              ))}
            </div>

            <div className="mt-5 flex flex-col items-center gap-2 pointer-events-none">
              <div
                aria-hidden="true"
                className="bg-[#aaaaaa] px-6 py-1 font-terminal text-[13px] font-bold text-[#000000] ring-2 ring-[#ffff55]"
                style={{
                  boxShadow: '4px 4px 0px #000000',
                }}
              >
                &lt; OK &gt;
              </div>
              <span className="text-[11px] text-[#55ffff]">
                Press ENTER or ESC to resume terminal
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
