import { TransitionPhase } from '../engine/types';
import { optionalAssets } from '../utils/optionalAssets';

interface VisualEffectsLayerProps {
  transitionPhase: TransitionPhase;
}

export function VisualEffectsLayer({ transitionPhase }: VisualEffectsLayerProps) {
  if (transitionPhase === 'idle') return null;

  const ecorpBg = optionalAssets.ecorpBg;
  const isActive = transitionPhase === 'ecorp_active';
  const isHandshake = transitionPhase === 'ecorp_handshake';
  const isFading = transitionPhase === 'fading_ui';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-20 transition-colors duration-1000"
      style={{
        backgroundColor: isActive
          ? '#06080c'
          : isHandshake
            ? 'rgba(6, 8, 12, 0.94)'
            : isFading
              ? 'rgba(8, 12, 20, 0.80)'
              : 'rgba(10, 16, 28, 0.55)',
      }}
    >
      {isActive && (
        <>
          <div
            aria-hidden="true"
            data-testid="ecorp-backdrop"
            className="ecorp-backdrop pointer-events-none absolute inset-0"
            style={
              ecorpBg
                ? {
                    backgroundImage: `url(${ecorpBg})`,
                    backgroundRepeat: 'repeat',
                    backgroundSize: '150px auto',
                    backgroundPosition: 'center',
                  }
                : undefined
            }
          />
          <div className="ecorp-overlay-fade relative flex h-full w-full flex-col justify-between p-6">
            <div className="flex items-center justify-between border-b border-[#1c2330] pb-2 font-terminal text-[11px] tracking-widest text-[#6b7280] uppercase">
              <span>E-CORP INTERNAL INFRASTRUCTURE // NODE BKUW300PS345672</span>
              <span>CLUSTER: CS30</span>
            </div>
            <div className="flex items-center justify-between border-t border-[#1c2330] pt-2 font-terminal text-[11px] text-[#4b5563]">
              <span>ALL INTERNAL COMMANDS SUBJECT TO CENTRAL AUDIT</span>
              <span>TUNNEL: 10.30.14.30</span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
