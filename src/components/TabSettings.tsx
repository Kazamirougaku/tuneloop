import React, { useState } from 'react';
import { Check, Download, Minus, Moon, Plus, RotateCcw, Sun, Trash2 } from 'lucide-react';
import {
  buildExportFileName,
  estimateExportSizeBytes,
  type ExportFormat,
} from '../audio/AudioExporter';
import type { KeyName, MusicMode, TongyinBase } from '../music/theory';
import {
  calculateInstrumentHint,
  formatKeyLabel,
  formatKeyWithMinor,
  formatSignedSemitones,
  SCORE_KEY_OPTIONS,
  STANDARD_12_KEYS,
} from '../music/theory';
import { MAX_AUDIO_HISTORY, type AudioHistorySummary } from '../storage/audioDb';
import type { ThemeMode } from '../storage/settingsStore';

export interface ExportRequest {
  applyPitch: boolean;
  applyAbRange: boolean;
  applySpeed: boolean;
  format: ExportFormat;
  fileName: string;
}

const EXPORT_FORMATS: readonly { id: ExportFormat; label: string; sub: string }[] = [
  { id: 'mp3', label: 'MP3', sub: '192kbps 小檔' },
  { id: 'flac', label: 'FLAC', sub: '無損壓縮' },
  { id: 'wav', label: 'WAV', sub: '原始無壓縮' },
];

interface TabSettingsProps {
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
  mode: MusicMode;
  onModeChange: (mode: MusicMode) => void;
  tongyinBase: TongyinBase;
  onTongyinBaseChange: (base: TongyinBase) => void;
  scoreKey: KeyName;
  onScoreKeyChange: (key: KeyName) => void;
  instrumentKey: KeyName | null;
  onInstrumentKeyChange: (key: KeyName | null) => void;
  musicKey: KeyName | null;
  onMusicKeyChange: (key: KeyName | null) => void;
  semitones: number;
  onSemitonesChange: (semitones: number) => void;
  speed: number;
  duration: number;
  abA: number;
  abB: number;
  hasTrack: boolean;
  onExportAudio: (req: ExportRequest, onProgress: (percent: number) => void) => Promise<void>;
  cachedFileName: string | null;
  audioHistory: AudioHistorySummary[];
  onClearCachedAudio: () => void;
  onResetAllSettings: () => void;
}

function formatFileSize(bytes: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const totalSec = Math.floor(sec);
  const mins = Math.floor(totalSec / 60);
  const remSec = totalSec % 60;
  return `${mins}:${remSec < 10 ? '0' : ''}${remSec}`;
}

export const TabSettings: React.FC<TabSettingsProps> = ({
  theme,
  onThemeChange,
  mode,
  onModeChange,
  tongyinBase,
  onTongyinBaseChange,
  scoreKey,
  onScoreKeyChange,
  instrumentKey,
  onInstrumentKeyChange,
  musicKey,
  onMusicKeyChange,
  semitones,
  onSemitonesChange,
  speed,
  duration,
  abA,
  abB,
  hasTrack,
  onExportAudio,
  cachedFileName,
  audioHistory,
  onClearCachedAudio,
  onResetAllSettings,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);

  // Export options & progress state
  const [exportFormat, setExportFormat] = useState<ExportFormat>('mp3');
  const [applyPitch, setApplyPitch] = useState(true);
  const [applyAbRange, setApplyAbRange] = useState(true);
  const [applySpeed, setApplySpeed] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const instrumentHint = instrumentKey
    ? calculateInstrumentHint(scoreKey, instrumentKey, mode, tongyinBase)
    : null;

  const exportRangeSec = hasTrack
    ? applyAbRange
      ? Math.max(0, abB - abA)
      : duration
    : 0;
  const effectiveSpeed = applySpeed ? speed : 100;
  const estimatedOutSec = exportRangeSec / (effectiveSpeed / 100);
  const estimatedBytes = estimateExportSizeBytes(estimatedOutSec, exportFormat);

  const previewExportName = buildExportFileName({
    originalFileName: cachedFileName,
    applyPitch,
    semitones,
    applySpeed,
    speedPercent: speed,
    applyAbRange,
    abA,
    abB,
    duration,
    format: exportFormat,
  });

  const handleExportClick = async () => {
    if (!hasTrack || exporting) return;
    setExporting(true);
    setExportProgress(0);
    setExportError(null);
    setExportSuccess(null);

    try {
      await onExportAudio(
        {
          applyPitch,
          applyAbRange,
          applySpeed,
          format: exportFormat,
          fileName: previewExportName,
        },
        (pct) => setExportProgress(pct)
      );
      setExportSuccess(`已匯出 ${previewExportName}`);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : '匯出音訊失敗，請稍後再試。');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 px-3 py-3 max-w-2xl mx-auto w-full pb-6">
      {/* 1. Music System Mode & Tongyin Base */}
      <section
        className="rounded-xl border p-3.5 flex flex-col gap-3"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
            樂制模式
          </span>
          <div
            className="grid grid-cols-2 p-0.5 rounded-lg border"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <button
              type="button"
              onClick={() => onModeChange('chinese')}
              className="px-3 py-1 rounded-md text-xs font-bold transition-colors"
              style={{
                backgroundColor: mode === 'chinese' ? 'var(--accent)' : 'transparent',
                color: mode === 'chinese' ? 'var(--accent-text)' : 'var(--text-secondary)',
              }}
            >
              國樂 (1=C)
            </button>
            <button
              type="button"
              onClick={() => onModeChange('western')}
              className="px-3 py-1 rounded-md text-xs font-bold transition-colors"
              style={{
                backgroundColor: mode === 'western' ? 'var(--accent)' : 'transparent',
                color: mode === 'western' ? 'var(--accent-text)' : 'var(--text-secondary)',
              }}
            >
              西洋樂 (Major)
            </button>
          </div>
        </div>

        {mode === 'chinese' && (
          <div
            className="flex flex-col gap-1.5 pt-2 border-t"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              樂器筒音基準
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onTongyinBaseChange('5')}
                className="py-1.5 px-2 rounded-lg text-xs font-semibold border transition-colors"
                style={{
                  backgroundColor: tongyinBase === '5' ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                  borderColor: tongyinBase === '5' ? 'var(--accent)' : 'var(--border-subtle)',
                  color: tongyinBase === '5' ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                作 5（笛、簫、嗩吶）
              </button>
              <button
                type="button"
                onClick={() => onTongyinBaseChange('1')}
                className="py-1.5 px-2 rounded-lg text-xs font-semibold border transition-colors"
                style={{
                  backgroundColor: tongyinBase === '1' ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                  borderColor: tongyinBase === '1' ? 'var(--accent)' : 'var(--border-subtle)',
                  color: tongyinBase === '1' ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                作 1（陶笛、直笛、哨笛）
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 2. Transposition Settings (Score S / Instrument I / Music M) */}
      <section
        className="rounded-xl border p-3.5 flex flex-col gap-3"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
            移調與調性設定
          </h2>
          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            變更樂譜/音樂調性將自動計算移調
          </span>
        </div>

        {/* Live Guidance Callout */}
        <div
          className="rounded-lg px-3 py-2.5 border flex flex-col gap-1"
          style={{
            backgroundColor: 'var(--accent-soft)',
            borderColor: 'var(--accent)',
          }}
        >
          <div className="flex items-center justify-between gap-2 text-xs font-bold flex-wrap" style={{ color: 'var(--accent)' }}>
            <span>樂譜：{formatKeyWithMinor(scoreKey, mode)}</span>
            <span>音樂移調：{formatSignedSemitones(semitones)}</span>
          </div>
          {instrumentHint ? (
            <div className="text-sm font-extrabold" style={{ color: 'var(--text-primary)' }}>
              {instrumentHint.label}
            </div>
          ) : (
            <div className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              樂器跟隨樂譜（指法 1 = {scoreKey}）｜ 長音對齊 {formatKeyLabel(scoreKey, mode)}
            </div>
          )}
        </div>

        {/* 3 Key Selectors */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {/* Score Key S */}
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
              樂譜調性 (S)
            </span>
            <select
              value={scoreKey}
              onChange={(e) => onScoreKeyChange(e.target.value as KeyName)}
              className="rounded-lg border px-2.5 py-2 text-sm font-bold focus:outline-none"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              {SCORE_KEY_OPTIONS.map((k) => (
                <option key={k} value={k}>
                  {formatKeyWithMinor(k, mode)}
                </option>
              ))}
            </select>
          </label>

          {/* Music Reference Key M */}
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
              音樂參考調性 (M)
            </span>
            <select
              value={musicKey ?? ''}
              onChange={(e) =>
                onMusicKeyChange(e.target.value ? (e.target.value as KeyName) : null)
              }
              className="rounded-lg border px-2.5 py-2 text-sm font-bold focus:outline-none"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="">跟隨樂譜（原調 0 半音）</option>
              {STANDARD_12_KEYS.map((k) => (
                <option key={k} value={k}>
                  {formatKeyWithMinor(k, mode)}
                </option>
              ))}
            </select>
          </label>

          {/* Instrument Key I */}
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
              樂器調性 (I)
            </span>
            <select
              value={instrumentKey ?? ''}
              onChange={(e) =>
                onInstrumentKeyChange(e.target.value ? (e.target.value as KeyName) : null)
              }
              className="rounded-lg border px-2.5 py-2 text-sm font-bold focus:outline-none"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="">跟隨樂譜 ({formatKeyLabel(scoreKey, mode)})</option>
              {STANDARD_12_KEYS.map((k) => (
                <option key={k} value={k}>
                  {formatKeyWithMinor(k, mode)}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Manual Pitch Shift ±12 & Relative Octave Controls */}
        <div
          className="flex flex-col gap-2 pt-2.5 border-t"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              手動升降 Key（微調 ±12 半音）
            </span>
            <span
              className="text-sm font-extrabold tabular-nums"
              style={{ color: semitones === 0 ? 'var(--text-primary)' : 'var(--accent)' }}
            >
              {formatSignedSemitones(semitones)}
            </span>
          </div>

          <input
            type="range"
            min={-12}
            max={12}
            step={1}
            value={semitones}
            onChange={(e) => onSemitonesChange(Number(e.target.value))}
            className="app-slider w-full"
            aria-label="移調半音滑桿"
          />

          <div className="grid grid-cols-[1.35fr_0.75fr_1fr_0.75fr_1.35fr] gap-1.5">
            <button
              type="button"
              disabled={semitones - 12 < -12}
              onClick={() => onSemitonesChange(semitones - 12)}
              className="py-1.5 px-1 rounded-lg text-[11px] font-bold border whitespace-nowrap disabled:opacity-35 active:scale-95"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
              title="以目前設定再降 12 半音（低八度）"
            >
              降八度 -12
            </button>
            <button
              type="button"
              disabled={semitones <= -12}
              onClick={() => onSemitonesChange(Math.max(-12, semitones - 1))}
              className="py-1.5 px-1 rounded-lg text-xs font-bold border flex items-center justify-center gap-0.5 whitespace-nowrap disabled:opacity-35 active:scale-95"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <Minus className="w-3 h-3" />1
            </button>
            <button
              type="button"
              onClick={() => onSemitonesChange(0)}
              className="py-1.5 px-1 rounded-lg text-[11px] font-bold border whitespace-nowrap active:scale-95"
              style={{
                backgroundColor: semitones === 0 ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                borderColor: semitones === 0 ? 'var(--accent)' : 'var(--border-subtle)',
                color: semitones === 0 ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              原調 0
            </button>
            <button
              type="button"
              disabled={semitones >= 12}
              onClick={() => onSemitonesChange(Math.min(12, semitones + 1))}
              className="py-1.5 px-1 rounded-lg text-xs font-bold border flex items-center justify-center gap-0.5 whitespace-nowrap disabled:opacity-35 active:scale-95"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <Plus className="w-3 h-3" />1
            </button>
            <button
              type="button"
              disabled={semitones + 12 > 12}
              onClick={() => onSemitonesChange(semitones + 12)}
              className="py-1.5 px-1 rounded-lg text-[11px] font-bold border whitespace-nowrap disabled:opacity-35 active:scale-95"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
              title="以目前設定再升 12 半音（高八度）"
            >
              升八度 +12
            </button>
          </div>
        </div>
      </section>

      {/* 3. Export Processed Audio (Above System Settings) */}
      <section
        className="rounded-xl border p-3.5 flex flex-col gap-3"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
            匯出樂曲
          </h2>
          <span
            className="text-[10px] font-bold px-2 py-0.5 rounded-full"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--text-muted)',
            }}
          >
            100% 離線轉檔
          </span>
        </div>

        {/* Export Format Selector (MP3 192kbps / FLAC / WAV) */}
        <div className="grid grid-cols-3 gap-1.5">
          {EXPORT_FORMATS.map((fmt) => {
            const active = exportFormat === fmt.id;
            return (
              <button
                key={fmt.id}
                type="button"
                disabled={exporting}
                onClick={() => setExportFormat(fmt.id)}
                className="py-1.5 px-2 rounded-lg border flex flex-col items-center justify-center transition-colors disabled:opacity-50"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                  borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                  color: active ? 'var(--accent)' : 'var(--text-primary)',
                }}
              >
                <span className="text-xs font-extrabold leading-tight">{fmt.label}</span>
                <span
                  className="text-[10px] leading-tight mt-0.5"
                  style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }}
                >
                  {fmt.sub}
                </span>
              </button>
            );
          })}
        </div>

        {/* Option 1: Apply Pitch Shift */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-col">
            <span className="text-xs font-semibold">套用移調設定</span>
            <span className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
              目前：{formatSignedSemitones(semitones)}
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={applyPitch}
            onClick={() => setApplyPitch((v) => !v)}
            className="w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0"
            style={{
              backgroundColor: applyPitch ? 'var(--accent)' : 'var(--border-strong)',
              justifyContent: applyPitch ? 'flex-end' : 'flex-start',
            }}
          >
            <span className="w-5 h-5 rounded-full bg-white shadow-sm block" />
          </button>
        </div>

        {/* Option 2: Apply AB Range Trim */}
        <div
          className="flex items-center justify-between gap-2 pt-2.5 border-t"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex flex-col">
            <span className="text-xs font-semibold">套用 AB 區間裁切</span>
            <span className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {hasTrack
                ? applyAbRange
                  ? `區間 ${formatTime(abA)} – ${formatTime(abB)}（共 ${formatTime(abB - abA)}）`
                  : `完整全曲 0:00 – ${formatTime(duration)}`
                : '尚未匯入音訊檔案'}
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={applyAbRange}
            onClick={() => setApplyAbRange((v) => !v)}
            className="w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0"
            style={{
              backgroundColor: applyAbRange ? 'var(--accent)' : 'var(--border-strong)',
              justifyContent: applyAbRange ? 'flex-end' : 'flex-start',
            }}
          >
            <span className="w-5 h-5 rounded-full bg-white shadow-sm block" />
          </button>
        </div>

        {/* Option 3: Optional Speed Scaling */}
        <div
          className="flex items-center justify-between gap-2 pt-2.5 border-t"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex flex-col">
            <span className="text-xs font-semibold">同時套用播放速度</span>
            <span className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
              目前：{speed}%（預設關閉，開啟可匯出慢速練習檔）
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={applySpeed}
            onClick={() => setApplySpeed((v) => !v)}
            className="w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0"
            style={{
              backgroundColor: applySpeed ? 'var(--accent)' : 'var(--border-strong)',
              justifyContent: applySpeed ? 'flex-end' : 'flex-start',
            }}
          >
            <span className="w-5 h-5 rounded-full bg-white shadow-sm block" />
          </button>
        </div>

        {/* Output Preview & Export Action */}
        <div
          className="flex flex-col gap-2 pt-2.5 border-t"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          {hasTrack && (
            <div
              className="flex items-center justify-between gap-2 text-[11px] px-2.5 py-1.5 rounded-lg"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                color: 'var(--text-secondary)',
              }}
            >
              <span className="truncate font-semibold" title={previewExportName}>
                {previewExportName}
              </span>
              <span className="shrink-0 tabular-nums font-bold" style={{ color: 'var(--accent)' }}>
                {formatTime(estimatedOutSec)} · 約 {formatFileSize(estimatedBytes)}
              </span>
            </div>
          )}

          {exporting && (
            <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-elevated)' }}>
              <div
                className="h-full transition-all duration-150"
                style={{
                  width: `${Math.max(5, exportProgress)}%`,
                  backgroundColor: 'var(--accent)',
                }}
              />
            </div>
          )}

          <button
            type="button"
            disabled={!hasTrack || exporting}
            onClick={handleExportClick}
            className="w-full py-2.5 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 transition-all disabled:opacity-40 active:scale-98"
            style={{
              backgroundColor: 'var(--accent)',
              borderColor: 'var(--accent)',
              color: 'var(--accent-text)',
            }}
          >
            <Download className="w-4 h-4" />
            <span>
              {!hasTrack
                ? '請先於上方匯入音樂'
                : exporting
                  ? `正在編碼為 ${exportFormat.toUpperCase()}... ${exportProgress}%`
                  : `匯出樂曲 (.${exportFormat})`}
            </span>
          </button>

          {exportSuccess && (
            <div
              className="text-[11px] font-semibold flex items-center gap-1.5"
              style={{ color: 'var(--wave-a)' }}
            >
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{exportSuccess}</span>
            </div>
          )}

          {exportError && (
            <div className="text-[11px] font-semibold" style={{ color: 'var(--danger)' }}>
              {exportError}
            </div>
          )}
        </div>
      </section>

      {/* 4. System Settings */}
      <section
        className="rounded-xl border p-3.5 flex flex-col gap-3"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <h2 className="text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
          系統設定
        </h2>

        {/* Theme Switcher */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold">布景主題</span>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onThemeChange('light')}
              className="px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1.5 transition-colors"
              style={{
                backgroundColor: theme === 'light' ? 'var(--accent)' : 'var(--bg-elevated)',
                borderColor: theme === 'light' ? 'var(--accent)' : 'var(--border-subtle)',
                color: theme === 'light' ? 'var(--accent-text)' : 'var(--text-secondary)',
              }}
            >
              <Sun className="w-3.5 h-3.5" />
              白天模式
            </button>
            <button
              type="button"
              onClick={() => onThemeChange('midnight')}
              className="px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1.5 transition-colors"
              style={{
                backgroundColor: theme === 'midnight' ? 'var(--accent)' : 'var(--bg-elevated)',
                borderColor: theme === 'midnight' ? 'var(--accent)' : 'var(--border-subtle)',
                color: theme === 'midnight' ? 'var(--accent-text)' : 'var(--text-secondary)',
              }}
            >
              <Moon className="w-3.5 h-3.5" />
              黑夜藍模式
            </button>
          </div>
        </div>

        {/* Clear Cached Audio History */}
        <div
          className="flex items-center justify-between gap-2 pt-2.5 border-t"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex flex-col min-w-0">
            <span className="text-xs font-semibold">暫存音訊紀錄（最多 {MAX_AUDIO_HISTORY} 筆）</span>
            <span className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
              {audioHistory.length > 0
                ? `已保存 ${audioHistory.length} / ${MAX_AUDIO_HISTORY} 筆（共 ${formatFileSize(
                    audioHistory.reduce((sum, item) => sum + (item.size || 0), 0)
                  )}）`
                : '目前無暫存音檔'}
            </span>
          </div>
          <button
            type="button"
            disabled={audioHistory.length === 0 && !cachedFileName}
            onClick={onClearCachedAudio}
            className="px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1 shrink-0 disabled:opacity-40 active:scale-95"
            style={{
              backgroundColor: 'var(--danger-soft)',
              borderColor: 'var(--danger)',
              color: 'var(--danger)',
            }}
          >
            <Trash2 className="w-3.5 h-3.5" />
            清除全部
          </button>
        </div>

        {/* Reset All Settings */}
        <div
          className="flex items-center justify-between gap-2 pt-2.5 border-t"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex flex-col">
            <span className="text-xs font-semibold">重設所有設定</span>
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              恢復速度、移調、長音、節拍器與音量為預設值
            </span>
          </div>
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1 shrink-0 active:scale-95"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              重設設定
            </button>
          ) : (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetAllSettings();
                  setConfirmReset(false);
                }}
                className="px-2.5 py-1.5 rounded-lg text-xs font-bold border"
                style={{
                  backgroundColor: 'var(--danger)',
                  borderColor: 'var(--danger)',
                  color: '#ffffff',
                }}
              >
                確認重設
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
