import { useEffect, useState } from 'react';
import { ACHIEVEMENTS, ALL_ACHIEVEMENTS, ENDINGS } from '../engine/story';
import { EndingId } from '../engine/types';
import { ACHIEVEMENT_TITLE_COLOR } from './achievementPalette';

interface EndingModalProps {
  ending: EndingId;
  unlockedAchievements: string[];
  bonusUnlocked: boolean;
  stealthMonitorSilenced?: boolean;
  vaultNote?: string | null;
  vaultNotePath?: string | null;
  onContinueExploring: () => void;
  onResetGame: () => void;
}

export function EndingModal({
  ending,
  unlockedAchievements,
  bonusUnlocked,
  stealthMonitorSilenced = false,
  vaultNote = null,
  vaultNotePath = null,
  onContinueExploring,
  onResetGame,
}: EndingModalProps) {
  const [confirmingReset, setConfirmingReset] = useState(false);

  useEffect(() => {
    setConfirmingReset(false);
  }, [ending]);

  useEffect(() => {
    if (!ending) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
      const key = event.key.toLowerCase();
      if (confirmingReset) {
        if (event.code === 'Escape' || event.code === 'KeyN' || key === 'n' || event.code === 'KeyR' || key === 'r') {
          event.preventDefault();
          event.stopPropagation();
          setConfirmingReset(false);
        } else if (event.code === 'KeyY' || key === 'y' || event.code === 'Enter') {
          event.preventDefault();
          event.stopPropagation();
          setConfirmingReset(false);
          onResetGame();
        }
        return;
      }
      const isReturnHotkey = event.code === 'KeyR' || key === 'r';
      const isResetHotkey = event.code === 'KeyE' || key === 'e';
      if (isReturnHotkey) {
        event.preventDefault();
        event.stopPropagation();
        onContinueExploring();
      } else if (isResetHotkey) {
        event.preventDefault();
        event.stopPropagation();
        setConfirmingReset(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [confirmingReset, ending, onContinueExploring, onResetGame]);

  if (!ending) return null;
  const info = ENDINGS[ending];
  const ach = ACHIEVEMENTS[ending];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ending-dialog-title"
      className="tv-desktop fixed inset-0 z-40 flex items-center justify-center p-4 sm:p-6"
    >
      <div className="tv-window w-full max-w-2xl">
        <div className="tv-titlebar flex items-center justify-between gap-2 bg-[#C0C0C0] px-3 py-1.5">
          <span
            aria-hidden="true"
            className="text-xs leading-none"
            style={{ color: ACHIEVEMENT_TITLE_COLOR }}
          >
            ■
          </span>
          <h2
            id="ending-dialog-title"
            className="font-mrrobot min-w-0 text-center text-lg leading-tight sm:text-2xl"
            style={{ color: ACHIEVEMENT_TITLE_COLOR }}
          >
            {info.title}
          </h2>
          <span
            aria-hidden="true"
            className="text-xs leading-none"
            style={{ color: ACHIEVEMENT_TITLE_COLOR }}
          >
            ■
          </span>
        </div>

        <div className="font-terminal px-3 pb-3 pt-2 text-black sm:px-4 sm:pb-4">
          <p className="text-[11px] uppercase tracking-wide text-[#00004d]">
            Session Concluded · Achievement: {ach.title}
          </p>
          <p className="mt-1.5 text-sm font-bold leading-snug text-black">{info.headline}</p>

          <p className="mt-2 text-[12.5px] leading-relaxed text-black">{info.summary}</p>

          <div className="tv-epilogue mt-3 px-3 py-2.5 text-xs leading-relaxed">
            {info.epilogue}
          </div>

          {vaultNote && (
            <div className="mt-3 border border-[#000080] bg-[#fcfcfc] px-3 py-2 text-[11px] leading-relaxed text-[#00004d]">
              <span className="font-bold">
                {vaultNotePath ? `Note sealed at ${vaultNotePath}:` : 'Note sealed with your backup copy:'}
              </span>{' '}
              “{vaultNote}”
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] leading-snug text-black tabular-nums">
            <span>
              Achievements unlocked: {unlockedAchievements.length} / {ALL_ACHIEVEMENTS.length}
            </span>
            <span aria-hidden="true" className="text-[#000080]">
              ·
            </span>
            <span>Canonical bonus file: {bonusUnlocked ? 'Discovered' : 'Undiscovered'}</span>
            {stealthMonitorSilenced && (
              <>
                <span aria-hidden="true" className="text-[#000080]">
                  ·
                </span>
                <span className="font-bold text-[#006400]">Watchdog: Silenced (0 alerts)</span>
              </>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-end gap-3 border-t-2 border-t-[#404040] pt-3">
            {confirmingReset ? (
              <>
                <span className="mr-auto text-[11px] font-bold text-[#8b0000]">
                  Erase all progress and start over?
                </span>
                <button
                  type="button"
                  onClick={() => setConfirmingReset(false)}
                  aria-keyshortcuts="N"
                  className="tv-button tv-button-primary"
                >
                  [<span className="tv-hotkey">N</span>o, Keep]
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmingReset(false);
                    onResetGame();
                  }}
                  aria-keyshortcuts="Y"
                  className="tv-button tv-button-danger"
                >
                  [<span className="tv-hotkey">Y</span>es, Reset]
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onContinueExploring}
                  aria-keyshortcuts="R"
                  className="tv-button tv-button-primary"
                >
                  [<span className="tv-hotkey">R</span>eturn to Terminal]
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingReset(true)}
                  aria-keyshortcuts="E"
                  className="tv-button tv-button-danger"
                >
                  [r<span className="tv-hotkey">E</span>set Progress]
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
