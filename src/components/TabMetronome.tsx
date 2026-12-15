import React, { useRef, useState } from 'react';
import { Hand, Minus, Play, Plus, Square, Volume2, VolumeX } from 'lucide-react';

interface TabMetronomeProps {
  running: boolean;
  onToggle: () => void;
  bpm: number;
  onBpmChange: (bpm: number) => void;
  beatsPerMeasure: number;
  onBeatsChange: (beats: number) => void;
  accentFirstBeat: boolean;
  onAccentChange: (accent: boolean) => void;
  volume: number;
  muted: boolean;
  onVolumeChange: (vol: number) => void;
  onMuteToggle: () => void;
}

const BEAT_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

export const TabMetronome: React.FC<TabMetronomeProps> = ({
  running,
  onToggle,
  bpm,
  onBpmChange,
  beatsPerMeasure,
  onBeatsChange,
  accentFirstBeat,
  onAccentChange,
  volume,
  muted,
  onVolumeChange,
  onMuteToggle,
}) => {
  const tapTimesRef = useRef<number[]>([]);
  const [tapCount, setTapCount] = useState(0);
  const [bpmInput, setBpmInput] = useState<string | null>(null);

  const handleTapTempo = () => {
    const now = performance.now();
    const history = tapTimesRef.current;

    if (history.length > 0 && now - history[history.length - 1] > 2000) {
      tapTimesRef.current = [now];
      setTapCount(1);
      return;
    }

    history.push(now);
    // Keep up to 9 timestamps (8 intervals)
    if (history.length > 9) {
      history.shift();
    }
    setTapCount(history.length);

    if (history.length >= 2) {
      let sum = 0;
      for (let i = 1; i < history.length; i++) {
        sum += history[i] - history[i - 1];
      }
      const avgMs = sum / (history.length - 1);
      if (avgMs > 0) {
        const measuredBpm = Math.round(60000 / avgMs);
        onBpmChange(Math.max(30, Math.min(400, measuredBpm)));
      }
    }
  };

  const commitBpmInput = () => {
    if (bpmInput !== null) {
      const parsed = parseInt(bpmInput, 10);
      if (!Number.isNaN(parsed)) {
        onBpmChange(Math.max(30, Math.min(400, parsed)));
      }
      setBpmInput(null);
    }
  };

  return (
    <div className="flex flex-col gap-3 px-3 py-3 max-w-2xl mx-auto w-full">
      {/* Main BPM & Play/Tap Card */}
      <section
        className="rounded-xl border p-4 flex flex-col gap-3.5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {/* BPM Display + Direct Input */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <input
              type="number"
              inputMode="numeric"
              min={30}
              max={400}
              value={bpmInput !== null ? bpmInput : bpm}
              onFocus={() => setBpmInput(String(bpm))}
              onChange={(e) => setBpmInput(e.target.value)}
              onBlur={commitBpmInput}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitBpmInput();
                  (e.target as HTMLInputElement).blur();
                }
              }}
              className="w-24 text-4xl font-extrabold tabular-nums bg-transparent border-b-2 focus:outline-none text-left"
              style={{
                color: 'var(--text-primary)',
                borderColor: bpmInput !== null ? 'var(--accent)' : 'var(--border-subtle)',
              }}
              aria-label="BPM 數值"
            />
            <span className="text-sm font-bold tracking-wide" style={{ color: 'var(--text-muted)' }}>
              BPM
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {[-5, -1, 1, 5].map((delta) => (
              <button
                key={delta}
                type="button"
                onClick={() => onBpmChange(Math.max(30, Math.min(400, bpm + delta)))}
                className="px-2 py-1.5 rounded-lg text-xs font-bold tabular-nums border active:scale-95 transition-transform"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                {delta > 0 ? `+${delta}` : delta}
              </button>
            ))}
          </div>
        </div>

        {/* BPM Slider */}
        <div className="flex items-center gap-2">
          <span className="text-[11px] tabular-nums font-medium" style={{ color: 'var(--text-muted)' }}>
            30
          </span>
          <input
            type="range"
            min={30}
            max={400}
            step={1}
            value={bpm}
            onChange={(e) => onBpmChange(Number(e.target.value))}
            className="app-slider flex-1"
            aria-label="BPM 滑桿"
          />
          <span className="text-[11px] tabular-nums font-medium" style={{ color: 'var(--text-muted)' }}>
            400
          </span>
        </div>

        {/* Start/Stop & Tap Tempo Buttons */}
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={onToggle}
            className="py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2 border transition-all active:scale-98"
            style={{
              backgroundColor: running ? 'var(--danger)' : 'var(--accent)',
              borderColor: running ? 'var(--danger)' : 'var(--accent)',
              color: running ? '#ffffff' : 'var(--accent-text)',
            }}
          >
            {running ? (
              <>
                <Square className="w-4 h-4 fill-current" />
                <span>停止節拍器</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" />
                <span>開始節拍器</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleTapTempo}
            className="py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2 border transition-all active:scale-95"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            <Hand className="w-4 h-4" />
            <span>Tap 測速</span>
            {tapCount >= 2 && (
              <span
                className="text-[10px] px-1.5 py-0.5 rounded-full font-semibold"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent)',
                }}
              >
                {tapCount}
              </span>
            )}
          </button>
        </div>
      </section>

      {/* Beats per measure & Downbeat Accent Card */}
      <section
        className="rounded-xl border p-3.5 flex flex-col gap-3"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
            每小節拍數
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onBeatsChange(Math.max(1, beatsPerMeasure - 1))}
              className="w-7 h-7 rounded-lg flex items-center justify-center border active:scale-95"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
              aria-label="減少拍數"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="w-8 text-center font-bold text-sm tabular-nums">{beatsPerMeasure} 拍</span>
            <button
              type="button"
              onClick={() => onBeatsChange(Math.min(12, beatsPerMeasure + 1))}
              className="w-7 h-7 rounded-lg flex items-center justify-center border active:scale-95"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
              aria-label="增加拍數"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-6 gap-1.5">
          {BEAT_OPTIONS.map((b) => {
            const active = beatsPerMeasure === b;
            return (
              <button
                key={b}
                type="button"
                onClick={() => onBeatsChange(b)}
                className="py-1.5 rounded-lg text-xs font-bold tabular-nums border transition-colors active:scale-95"
                style={{
                  backgroundColor: active ? 'var(--accent)' : 'var(--bg-elevated)',
                  borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                  color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                }}
              >
                {b}
              </button>
            );
          })}
        </div>

        <div
          className="flex items-center justify-between pt-2 border-t"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex flex-col">
            <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
              首拍加重音
            </span>
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              開啟時第 1 拍發出高音重音 Click
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={accentFirstBeat}
            onClick={() => onAccentChange(!accentFirstBeat)}
            className="w-12 h-7 rounded-full p-0.5 transition-colors flex items-center"
            style={{
              backgroundColor: accentFirstBeat ? 'var(--accent)' : 'var(--border-strong)',
              justifyContent: accentFirstBeat ? 'flex-end' : 'flex-start',
            }}
          >
            <span className="w-6 h-6 rounded-full bg-white shadow-sm block" />
          </button>
        </div>
      </section>

      {/* Independent Metronome Volume Card */}
      <section
        className="rounded-xl border px-3.5 py-3 flex items-center gap-2.5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <button
          type="button"
          onClick={onMuteToggle}
          className="w-8 h-8 shrink-0 rounded-lg flex items-center justify-center border transition-colors active:scale-95"
          style={{
            backgroundColor: muted ? 'var(--danger-soft)' : 'var(--bg-elevated)',
            borderColor: muted ? 'var(--danger)' : 'var(--border-subtle)',
            color: muted ? 'var(--danger)' : 'var(--text-primary)',
          }}
          aria-label={muted ? '取消節拍器靜音' : '節拍器靜音'}
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
        <span className="text-xs font-semibold shrink-0" style={{ color: 'var(--text-secondary)' }}>
          節拍器音量
        </span>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={Math.round(volume * 100)}
          onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
          className="app-slider flex-1"
          aria-label="節拍器音量"
        />
        <span
          className="text-xs font-semibold tabular-nums w-9 text-right shrink-0"
          style={{ color: muted ? 'var(--danger)' : 'var(--text-muted)' }}
        >
          {muted ? '靜音' : `${Math.round(volume * 100)}%`}
        </span>
      </section>
    </div>
  );
};
