import React from 'react';
import type { MusicMode, PitchInfo } from '../music/theory';

interface PitchLabelProps {
  pitch: PitchInfo;
  mode: MusicMode;
  compact?: boolean;
  showAbsolute?: boolean;
}

/**
 * Dual-track Pitch Display Component:
 * - Chinese Mode: Movable-do Jianpu + Absolute Note Name
 *   Uses an explicit CSS Grid so the accidental (# / b) occupies an independent left slot
 *   next to the digit, while high/low octave dots are strictly centered over/under the digit column itself.
 * - Western Mode: Movable-do Solfege (Do, #Fa, bTi, etc.) + Absolute Note Name
 */
export const PitchLabel: React.FC<PitchLabelProps> = ({
  pitch,
  mode,
  compact = false,
  showAbsolute = true,
}) => {
  const { degreeParts, octaveOffset, absoluteNoteName } = pitch;
  const highDots = octaveOffset > 0 ? Math.min(3, octaveOffset) : 0;
  const lowDots = octaveOffset < 0 ? Math.min(3, Math.abs(octaveOffset)) : 0;

  return (
    <div className="flex flex-col items-center justify-center leading-none">
      {mode === 'chinese' ? (
        <div
          className="inline-grid items-center justify-items-center"
          style={{
            gridTemplateColumns: degreeParts.accidental ? 'auto auto' : 'auto',
            gridTemplateRows: compact ? '6px auto 6px' : '8px auto 8px',
          }}
        >
          {/* High octave dots — strictly in the digit column */}
          <div
            className="flex flex-col items-center justify-end gap-[1.5px] h-full"
            style={{
              gridColumn: degreeParts.accidental ? 2 : 1,
              gridRow: 1,
            }}
            aria-hidden="true"
          >
            {Array.from({ length: highDots }).map((_, idx) => (
              <span
                key={idx}
                className={`rounded-full bg-current ${
                  compact ? 'w-[3px] h-[3px]' : 'w-[3.5px] h-[3.5px]'
                }`}
              />
            ))}
          </div>

          {/* Independent left accidental slot */}
          {degreeParts.accidental && (
            <span
              className={`font-semibold leading-none pr-[1px] self-start ${
                compact ? 'text-[9px] -mt-[1px]' : 'text-[11px] -mt-[1px]'
              }`}
              style={{
                gridColumn: 1,
                gridRow: 2,
              }}
            >
              {degreeParts.accidental}
            </span>
          )}

          {/* Core Jianpu digit */}
          <span
            className={`font-bold leading-none tabular-nums ${
              compact ? 'text-[14px]' : 'text-[18px]'
            }`}
            style={{
              gridColumn: degreeParts.accidental ? 2 : 1,
              gridRow: 2,
            }}
          >
            {degreeParts.jianpuDigit}
          </span>

          {/* Low octave dots — strictly in the digit column */}
          <div
            className="flex flex-col items-center justify-start gap-[1.5px] h-full"
            style={{
              gridColumn: degreeParts.accidental ? 2 : 1,
              gridRow: 3,
            }}
            aria-hidden="true"
          >
            {Array.from({ length: lowDots }).map((_, idx) => (
              <span
                key={idx}
                className={`rounded-full bg-current ${
                  compact ? 'w-[3px] h-[3px]' : 'w-[3.5px] h-[3.5px]'
                }`}
              />
            ))}
          </div>
        </div>
      ) : (
        <div
          className={`flex items-baseline justify-center font-bold leading-none ${
            compact ? 'h-[26px] items-center text-[12px]' : 'h-[32px] items-center text-[15px]'
          }`}
        >
          {degreeParts.accidental && (
            <span className={compact ? 'text-[9px] mr-[0.5px]' : 'text-[11px] mr-[1px]'}>
              {degreeParts.accidental}
            </span>
          )}
          <span>{degreeParts.solfegeBase}</span>
        </div>
      )}

      {showAbsolute && (
        <span
          className={`font-medium opacity-75 leading-none mt-[1px] tabular-nums ${
            compact ? 'text-[9.5px]' : 'text-[11px]'
          }`}
        >
          {absoluteNoteName}
        </span>
      )}
    </div>
  );
};
