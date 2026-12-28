import { useEffect } from 'react';
import { ALL_ACHIEVEMENTS } from '../engine/story';
import { ACHIEVEMENT_TOAST_COLOR } from './achievementPalette';

interface AchievementToastProps {
  achievementId: string | null;
  onDismiss: () => void;
}

export function AchievementToast({ achievementId, onDismiss }: AchievementToastProps) {
  const isVisible = Boolean(achievementId);

  useEffect(() => {
    if (!isVisible) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.metaKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const isEditable = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
      );
      const isInteractive = Boolean(
        target &&
          typeof target.closest === 'function' &&
          target.closest('button, a, input, textarea, select, [role="button"]')
      );

      if (event.key === 'Escape') {
        event.preventDefault();
        onDismiss();
        return;
      }

      const key = event.key.toLowerCase();
      const isEnter = event.key === 'Enter';
      const isX = event.code === 'KeyX' || key === 'x';
      if ((isEnter || isX) && !isEditable && !isInteractive) {
        event.preventDefault();
        onDismiss();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isVisible, onDismiss]);

  if (!achievementId) return null;
  const ach = ALL_ACHIEVEMENTS.find((a) => a.id === achievementId);
  if (!ach) return null;

  return (
    <aside
      role="status"
      aria-live="polite"
      aria-keyshortcuts="Escape Enter X"
      tabIndex={0}
      onClick={onDismiss}
      className="guru-toast steam-toast-enter fixed bottom-4 right-4 z-50 w-80 cursor-pointer font-terminal select-none"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="guru-blink text-[13px] font-bold leading-none tracking-[0.18em] text-[#ff2a1a]">
          GURU MEDITATION
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDismiss();
          }}
          aria-label="Dismiss achievement notification"
          className="shrink-0 text-[11px] font-bold leading-none text-[#ff6b5e] hover:text-[#ffff55] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#ffff55]"
        >
          [X]
        </button>
      </div>

      <div className="mt-2 border-t border-[#7a1a14] pt-2">
        <div className="text-[10px] uppercase tracking-[0.14em] text-[#ff7b6e]">
          Achievement Unlocked
        </div>
        <div
          className="font-mrrobot mt-1 text-2xl leading-none"
          style={{ color: ACHIEVEMENT_TOAST_COLOR }}
        >
          {ach.title}
        </div>
        {ach.subtitle && (
          <div className="mt-1.5 text-[11px] font-bold leading-snug text-[#ffb4aa]">
            {ach.subtitle}
          </div>
        )}
        <div className="mt-2 space-y-0.5 text-[11px] leading-snug text-[#ff9f95]">
          {ach.lines.map((line, i) => (
            <p key={i} className="m-0">
              {line}
            </p>
          ))}
        </div>
      </div>

      <div className="mt-2 border-t border-[#7a1a14] pt-1.5 text-[10px] leading-snug text-[#d05248]">
        Software Failure. Press left mouse button or ESC / ENTER / X to continue.
      </div>
    </aside>
  );
}
