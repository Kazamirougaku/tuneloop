import React from 'react';
import { Minus, Plus, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import type { KeyName, MusicMode } from '../music/theory';
import {
  formatKeyLabel,
  getA4Frequency,
  getDroneScalePitches,
  KEY_PITCH_CLASS,
} from '../music/theory';
import type { DroneTone } from '../storage/settingsStore';
import { PitchLabel } from './PitchLabel';

const SPEED_PRESETS = [50, 75, 80, 100, 125, 150] as const;

const DRONE_TONES: readonly { id: DroneTone; label: string }[] = [
  { id: 'clarinet', label: '豎笛' },
  { id: 'flute', label: '長笛' },
  { id: 'sine', label: '正弦波' },
];

interface TabPracticeProps {
  mode: MusicMode;
  scoreKey: KeyName;
  instrumentKey: KeyName | null;
  speed: number;
  onSpeedChange: (speed: number) => void;
  droneTone: DroneTone;
  onDroneToneChange: (tone: DroneTone) => void;
  droneOctaveOffset: number;
  activeDroneDegree: number | null;
  onDroneDegreeToggle: (degree: number) => void;
  onDroneOctaveShift: (deltaOctaves: -1 | 1) => void;
  a4CentsOffset: number;
  onA4CentsChange: (cents: number) => void;
  musicVolume: number;
  musicMuted: boolean;
  onMusicVolumeChange: (vol: number) => void;
  onMusicMuteToggle: () => void;
  droneVolume: number;
  droneMuted: boolean;
  onDroneVolumeChange: (vol: number) => void;
  onDroneMuteToggle: () => void;
}

export const TabPractice: React.FC<TabPracticeProps> = ({
  mode,
  scoreKey,
  instrumentKey,
  speed,
  onSpeedChange,
  droneTone,
  onDroneToneChange,
  droneOctaveOffset,
  activeDroneDegree,
  onDroneDegreeToggle,
  onDroneOctaveShift,
  a4CentsOffset,
  onA4CentsChange,
  musicVolume,
  musicMuted,
  onMusicVolumeChange,
  onMusicMuteToggle,
  droneVolume,
  droneMuted,
  onDroneVolumeChange,
  onDroneMuteToggle,
}) => {
  // Drone scale aligns to Instrument Key (defaults to Score Key when instrument follows score)
  const droneKey = instrumentKey ?? scoreKey;
  const scalePitches = getDroneScalePitches(droneKey, droneOctaveOffset, a4CentsOffset);
  const playingPitch =
    activeDroneDegree !== null ? scalePitches[activeDroneDegree] ?? null : null;
  const a4Hz = getA4Frequency(a4CentsOffset);

  const hasSeparateScoreTonic =
    instrumentKey !== null && KEY_PITCH_CLASS[instrumentKey] !== KEY_PITCH_CLASS[scoreKey];
  const scoreTonicDegree = hasSeparateScoreTonic
    ? (KEY_PITCH_CLASS[scoreKey] - KEY_PITCH_CLASS[droneKey] + 12) % 12
    : -1;

  const canShiftDown = droneOctaveOffset > -2;
  const canShiftUp = droneOctaveOffset < 2;

  return (
    <div className="flex flex-col gap-2 px-2.5 py-2 h-full justify-between max-w-2xl mx-auto w-full">
      {/* 1. Playback Speed Card */}
      <section
        className="rounded-xl border px-3 py-2 flex flex-col gap-1.5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              播放速度
            </span>
            <button
              type="button"
              onClick={() => onSpeedChange(100)}
              title="點擊重設為 100%"
              className="text-sm font-bold tabular-nums px-1.5 py-0.5 rounded-md transition-colors"
              style={{
                backgroundColor: speed === 100 ? 'transparent' : 'var(--accent-soft)',
                color: speed === 100 ? 'var(--text-primary)' : 'var(--accent)',
              }}
            >
              {speed}%
            </button>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onSpeedChange(Math.max(50, speed - 1))}
              className="w-6 h-6 rounded-md flex items-center justify-center border active:scale-95 transition-transform"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
              aria-label="速度減 1%"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onSpeedChange(Math.min(300, speed + 1))}
              className="w-6 h-6 rounded-md flex items-center justify-center border active:scale-95 transition-transform"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
              aria-label="速度加 1%"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <input
          type="range"
          min={50}
          max={300}
          step={1}
          value={speed}
          onChange={(e) => onSpeedChange(Number(e.target.value))}
          className="app-slider w-full"
          aria-label="播放速度滑桿"
        />

        <div className="grid grid-cols-6 gap-1">
          {SPEED_PRESETS.map((preset) => {
            const active = speed === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => onSpeedChange(preset)}
                className="py-1 rounded-md text-[11px] font-semibold tabular-nums border transition-colors active:scale-95"
                style={{
                  backgroundColor: active ? 'var(--accent)' : 'var(--bg-elevated)',
                  borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                  color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                }}
              >
                {preset}%
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Drone Player Card (No separate power button; tap pitch directly to play/stop; Button 1 is always 1/Do) */}
      <section
        className="rounded-xl border px-3 py-2 flex flex-col gap-1.5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {/* Drone Header: Label + Tones + Octave Shift */}
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="text-xs font-semibold shrink-0"
              style={{ color: 'var(--text-secondary)' }}
              title={`長音唱名對齊：${formatKeyLabel(droneKey, mode)}`}
            >
              長音
            </span>

            <div
              className="flex rounded-lg p-0.5 border"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              {DRONE_TONES.map((t) => {
                const active = droneTone === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onDroneToneChange(t.id)}
                    className="px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap"
                    style={{
                      backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                      color: active ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={!canShiftDown}
              onClick={() => onDroneOctaveShift(-1)}
              className="px-2 py-1 rounded-md text-[11px] font-bold border disabled:opacity-35 active:scale-95 transition-transform"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              -8va
            </button>
            <button
              type="button"
              disabled={!canShiftUp}
              onClick={() => onDroneOctaveShift(1)}
              className="px-2 py-1 rounded-md text-[11px] font-bold border disabled:opacity-35 active:scale-95 transition-transform"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              +8va
            </button>
          </div>
        </div>

        {/* 12 Mini Pitch Buttons (6 x 2 grid; Button 0 is ALWAYS tonic 1/Do of instrument key) */}
        <div className="grid grid-cols-6 gap-1">
          {scalePitches.map((info, deg) => {
            const isActivePlaying = activeDroneDegree === deg;
            const isScoreTonic = deg === scoreTonicDegree;

            return (
              <button
                key={deg}
                type="button"
                onClick={() => onDroneDegreeToggle(deg)}
                aria-pressed={isActivePlaying}
                className="relative rounded-lg border py-1 px-0.5 flex items-center justify-center transition-all active:scale-95"
                style={{
                  backgroundColor: isActivePlaying ? 'var(--accent)' : 'var(--bg-elevated)',
                  borderColor: isActivePlaying
                    ? 'var(--accent)'
                    : isScoreTonic
                      ? 'var(--wave-a)'
                      : info.isTonic
                        ? 'var(--border-strong)'
                        : 'var(--border-subtle)',
                  color: isActivePlaying ? 'var(--accent-text)' : 'var(--text-primary)',
                }}
              >
                {info.isTonic && (
                  <span
                    className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full"
                    style={{
                      backgroundColor: isActivePlaying ? 'var(--accent-text)' : 'var(--accent)',
                    }}
                    title={`樂器主音 (${formatKeyLabel(droneKey, mode)})`}
                  />
                )}
                {isScoreTonic && (
                  <span
                    className="absolute top-0.5 left-0.5 w-1.5 h-1.5 rounded-full"
                    style={{
                      backgroundColor: isActivePlaying ? 'var(--accent-text)' : 'var(--wave-a)',
                    }}
                    title={`樂譜主音 (${formatKeyLabel(scoreKey, mode)})`}
                  />
                )}
                <PitchLabel pitch={info} mode={mode} compact />
              </button>
            );
          })}
        </div>

        {/* Reference A4 Pitch Fine-Tune Bar (±50 cents) */}
        <div className="flex flex-col gap-1 pt-0.5">
          <div className="flex items-center justify-between text-[11px] tabular-nums">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="shrink-0" style={{ color: 'var(--text-secondary)' }}>
                A4 = <strong style={{ color: 'var(--text-primary)' }}>{a4Hz.toFixed(1)} Hz</strong>
              </span>
              <span style={{ color: 'var(--text-muted)' }}>|</span>
              {playingPitch ? (
                <span style={{ color: 'var(--accent)' }} className="font-semibold truncate">
                  {playingPitch.absoluteNoteName} {playingPitch.frequency.toFixed(1)} Hz
                </span>
              ) : (
                <span style={{ color: 'var(--text-muted)' }} className="truncate">
                  {formatKeyLabel(droneKey, mode)}・點擊發聲
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => onA4CentsChange(0)}
              className="flex items-center gap-0.5 font-semibold px-1.5 py-0.5 rounded transition-colors shrink-0"
              style={{
                backgroundColor: a4CentsOffset === 0 ? 'transparent' : 'var(--accent-soft)',
                color: a4CentsOffset === 0 ? 'var(--text-muted)' : 'var(--accent)',
              }}
              title="重設基準音為 A4 = 440.0 Hz"
            >
              <span>
                {a4CentsOffset > 0 ? `+${a4CentsOffset}` : a4CentsOffset} ¢
              </span>
              {a4CentsOffset !== 0 && <RotateCcw className="w-2.5 h-2.5 ml-0.5" />}
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onA4CentsChange(Math.max(-50, a4CentsOffset - 1))}
              className="w-6 h-6 shrink-0 rounded-md flex items-center justify-center border active:scale-95"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
              aria-label="降 1 音分"
            >
              <Minus className="w-3 h-3" />
            </button>
            <input
              type="range"
              min={-50}
              max={50}
              step={1}
              value={a4CentsOffset}
              onChange={(e) => onA4CentsChange(Number(e.target.value))}
              className="app-slider flex-1"
              aria-label="基準音音分微調"
            />
            <button
              type="button"
              onClick={() => onA4CentsChange(Math.min(50, a4CentsOffset + 1))}
              className="w-6 h-6 shrink-0 rounded-md flex items-center justify-center border active:scale-95"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
              aria-label="升 1 音分"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        </div>
      </section>

      {/* 3. Independent Music & Drone Volume Mixers */}
      <section
        className="rounded-xl border px-3 py-2 flex flex-col gap-1.5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {/* Music Volume */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onMusicMuteToggle}
            className="w-7 h-7 shrink-0 rounded-lg flex items-center justify-center border transition-colors active:scale-95"
            style={{
              backgroundColor: musicMuted ? 'var(--danger-soft)' : 'var(--bg-elevated)',
              borderColor: musicMuted ? 'var(--danger)' : 'var(--border-subtle)',
              color: musicMuted ? 'var(--danger)' : 'var(--text-primary)',
            }}
            aria-label={musicMuted ? '取消音樂靜音' : '音樂靜音'}
          >
            {musicMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
          <span className="text-xs font-semibold w-8 shrink-0" style={{ color: 'var(--text-secondary)' }}>
            音樂
          </span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(musicVolume * 100)}
            onChange={(e) => onMusicVolumeChange(Number(e.target.value) / 100)}
            className="app-slider flex-1"
            aria-label="音樂音量"
          />
          <span
            className="text-[11px] font-semibold tabular-nums w-8 text-right shrink-0"
            style={{ color: musicMuted ? 'var(--danger)' : 'var(--text-muted)' }}
          >
            {musicMuted ? '靜音' : `${Math.round(musicVolume * 100)}%`}
          </span>
        </div>

        {/* Drone Volume */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onDroneMuteToggle}
            className="w-7 h-7 shrink-0 rounded-lg flex items-center justify-center border transition-colors active:scale-95"
            style={{
              backgroundColor: droneMuted ? 'var(--danger-soft)' : 'var(--bg-elevated)',
              borderColor: droneMuted ? 'var(--danger)' : 'var(--border-subtle)',
              color: droneMuted ? 'var(--danger)' : 'var(--text-primary)',
            }}
            aria-label={droneMuted ? '取消長音靜音' : '長音靜音'}
          >
            {droneMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
          <span className="text-xs font-semibold w-8 shrink-0" style={{ color: 'var(--text-secondary)' }}>
            長音
          </span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(droneVolume * 100)}
            onChange={(e) => onDroneVolumeChange(Number(e.target.value) / 100)}
            className="app-slider flex-1"
            aria-label="長音音量"
          />
          <span
            className="text-[11px] font-semibold tabular-nums w-8 text-right shrink-0"
            style={{ color: droneMuted ? 'var(--danger)' : 'var(--text-muted)' }}
          >
            {droneMuted ? '靜音' : `${Math.round(droneVolume * 100)}%`}
          </span>
        </div>
      </section>
    </div>
  );
};
