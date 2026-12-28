import { FSOCIETY_MASK_ASCII, hasConnectedToCs30 } from '../engine/libraryEasterEggs';
import { GameState } from '../engine/types';

interface FsocietyHiddenPageProps {
  state: GameState;
  onReturnHome: () => void;
}

export function FsocietyHiddenPage({ state, onReturnHome }: FsocietyHiddenPageProps) {
  const cs30Reached = hasConnectedToCs30(state);
  const secondaryLines: string[] = [];

  if (cs30Reached) {
    secondaryLines.push('You made it further than expected.');
  }
  if (state.canonical.readReadme) {
    secondaryLines.push('Folder lock bypassed. The quiet note was read.');
  }
  if (state.canonical.stealthMonitorSilenced) {
    secondaryLines.push('Watchdog silenced. No trace forwarded.');
  }
  if (state.ending === 'A') {
    secondaryLines.push('Audit clean. Something missing from memory.');
  } else if (state.ending === 'B') {
    secondaryLines.push('Still sleeping behind root permissions.');
  } else if (state.ending === 'C') {
    secondaryLines.push('Originals intact. Verified mirror preserved beyond the fence.');
  } else if (state.ending === 'D') {
    secondaryLines.push('Same commands as Elliot. Same silence in the machine.');
  }

  return (
    <div
      data-testid="fsociety-hidden-page"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-y-auto bg-[#05070a] px-4 py-8 text-[#e2e8f0]"
    >
      <div className="w-full max-w-2xl text-center">
        <div className="mb-3 flex items-center justify-between border-b border-[#1e293b] pb-1.5 font-terminal text-[10.5px] text-[#64748b]">
          <span>NODE: UNINDEXED // 0xFS0C</span>
          <span>STATUS: DORMANT</span>
        </div>

        <pre className="mx-auto my-3 w-fit max-w-full overflow-x-auto text-left font-terminal text-[5.5px] sm:text-[8.5px] md:text-[9.5px] leading-[1.08] text-[#f1f5f9] whitespace-pre select-text">
          {FSOCIETY_MASK_ASCII.join('\n')}
        </pre>

        <div className="mt-4 space-y-1.5 font-terminal">
          <p className="text-[14px] sm:text-[15px] font-bold tracking-[0.2em] text-[#f87171]">
            ARE YOU SEEING THIS?
            <span className="ml-1 inline-block h-[14px] w-[7px] translate-y-[2px] animate-pulse bg-[#f87171]" />
          </p>
          <p className="text-[12px] text-[#cbd5e1]">
            The system is not what it seems.
          </p>
          {secondaryLines.map((line, idx) => (
            <p key={idx} className="pt-0.5 text-[11.5px] text-[#86efac]">
              {line}
            </p>
          ))}
        </div>

        <div className="mt-8 border-t border-[#1e293b] pt-3 font-terminal text-[11px]">
          <button
            type="button"
            onClick={onReturnHome}
            className="text-[#64748b] hover:text-[#e2e8f0] transition-colors cursor-pointer"
          >
            &laquo; cd /
          </button>
        </div>
      </div>
    </div>
  );
}
