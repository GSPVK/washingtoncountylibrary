import { Pause, Play } from 'lucide-react';

export interface XmmsPlayerProps {
  paused: boolean;
  /** 0..1 */
  volume: number;
  elapsedSec: number;
  onTogglePause: () => void;
  onVolumeChange: (volume: number) => void;
}

const METER_SEGMENTS = 16;

function formatTime(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function XmmsPlayer({
  paused,
  volume,
  elapsedSec,
  onTogglePause,
  onVolumeChange,
}: XmmsPlayerProps) {
  const percent = Math.round(volume * 100);
  const litSegments = Math.round(volume * METER_SEGMENTS);

  return (
    <div className="xmms-player font-terminal" role="region" aria-label="XMMS music player">
      <div className="xmms-lcd" aria-live="off">
        <div className="xmms-lcd-top">
          <span className="xmms-track-name">robottheme.mp3</span>
          <span className="xmms-loop">LOOP</span>
        </div>
        <div className="xmms-lcd-bottom">
          <span className="xmms-time">{formatTime(elapsedSec)}</span>
          <span className="xmms-state">{paused ? 'PAUSED' : 'PLAYING'}</span>
        </div>
      </div>

      <button
        type="button"
        onClick={onTogglePause}
        aria-label={paused ? 'Resume robottheme.mp3' : 'Pause robottheme.mp3'}
        aria-pressed={paused}
        className="xmms-toggle"
      >
        {paused ? (
          <Play className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Pause className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        <span>{paused ? 'PLAY' : 'PAUSE'}</span>
      </button>

      <div className="xmms-volume">
        <div className="xmms-volume-head">
          <span>VOL</span>
          <span className="tabular-nums">{percent}%</span>
        </div>
        <div className="xmms-volume-controls">
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={percent}
            onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
            aria-label="Music volume"
            className="xmms-slider"
          />
          <div className="xmms-meter" aria-hidden="true">
            {Array.from({ length: METER_SEGMENTS }, (_, i) => {
              const lit = i < litSegments;
              const tone =
                i >= 13 ? 'xmms-seg-red' : i >= 9 ? 'xmms-seg-yellow' : 'xmms-seg-green';
              return (
                <span
                  key={i}
                  className={`xmms-seg ${lit ? tone : ''}`}
                />
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
