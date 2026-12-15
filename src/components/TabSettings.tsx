import React, { useState } from 'react';
import { Minus, Moon, Plus, RotateCcw, Sun, Trash2 } from 'lucide-react';
import type { KeyName, MusicMode, TongyinBase } from '../music/theory';
import {
  calculateInstrumentHint,
  formatKeyLabel,
  formatSignedSemitones,
  SCORE_KEY_OPTIONS,
  STANDARD_12_KEYS,
} from '../music/theory';
import type { ThemeMode } from '../storage/settingsStore';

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
  cachedFileName: string | null;
  cachedFileSize: number | null;
  onClearCachedAudio: () => void;
  onResetAllSettings: () => void;
}

function formatFileSize(bytes: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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
  cachedFileName,
  cachedFileSize,
  onClearCachedAudio,
  onResetAllSettings,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);

  const instrumentHint = instrumentKey
    ? calculateInstrumentHint(scoreKey, instrumentKey, mode, tongyinBase)
    : null;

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
          <div className="flex items-center justify-between gap-2 text-xs font-bold" style={{ color: 'var(--accent)' }}>
            <span>樂譜：{formatKeyLabel(scoreKey, mode)}</span>
            <span>音樂移調：{formatSignedSemitones(semitones)}</span>
          </div>
          {instrumentHint ? (
            <div className="text-sm font-extrabold" style={{ color: 'var(--text-primary)' }}>
              {instrumentHint.label}
            </div>
          ) : (
            <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              選擇「樂器調性」可即時顯示{mode === 'chinese' ? '筒音作 X 提示' : '移調樂器記譜調性'}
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
                  {formatKeyLabel(k, mode)}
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
              <option value="">無（不指定）</option>
              {STANDARD_12_KEYS.map((k) => (
                <option key={k} value={k}>
                  {mode === 'chinese' ? `${k} 調樂器` : `${k} 調 (${k})`}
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
              <option value="">無（手動移調）</option>
              {STANDARD_12_KEYS.map((k) => (
                <option key={k} value={k}>
                  {formatKeyLabel(k, mode)}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Manual Pitch Shift ±12 & Octave Controls */}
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
              onClick={() => onSemitonesChange(-12)}
              className="py-1.5 px-1 rounded-lg text-[11px] font-bold border whitespace-nowrap active:scale-95"
              style={{
                backgroundColor: semitones === -12 ? 'var(--accent)' : 'var(--bg-elevated)',
                borderColor: semitones === -12 ? 'var(--accent)' : 'var(--border-subtle)',
                color: semitones === -12 ? 'var(--accent-text)' : 'var(--text-primary)',
              }}
            >
              降八度 -12
            </button>
            <button
              type="button"
              onClick={() => onSemitonesChange(Math.max(-12, semitones - 1))}
              className="py-1.5 px-1 rounded-lg text-xs font-bold border flex items-center justify-center gap-0.5 whitespace-nowrap active:scale-95"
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
              onClick={() => onSemitonesChange(Math.min(12, semitones + 1))}
              className="py-1.5 px-1 rounded-lg text-xs font-bold border flex items-center justify-center gap-0.5 whitespace-nowrap active:scale-95"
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
              onClick={() => onSemitonesChange(12)}
              className="py-1.5 px-1 rounded-lg text-[11px] font-bold border whitespace-nowrap active:scale-95"
              style={{
                backgroundColor: semitones === 12 ? 'var(--accent)' : 'var(--bg-elevated)',
                borderColor: semitones === 12 ? 'var(--accent)' : 'var(--border-subtle)',
                color: semitones === 12 ? 'var(--accent-text)' : 'var(--text-primary)',
              }}
            >
              升八度 +12
            </button>
          </div>
        </div>
      </section>

      {/* 3. System Settings */}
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

        {/* Clear Cached Audio */}
        <div
          className="flex items-center justify-between gap-2 pt-2.5 border-t"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex flex-col min-w-0">
            <span className="text-xs font-semibold">暫存音訊檔案</span>
            <span className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
              {cachedFileName
                ? `${cachedFileName}${cachedFileSize ? ` (${formatFileSize(cachedFileSize)})` : ''}`
                : '目前無暫存音檔'}
            </span>
          </div>
          <button
            type="button"
            disabled={!cachedFileName}
            onClick={onClearCachedAudio}
            className="px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1 shrink-0 disabled:opacity-40 active:scale-95"
            style={{
              backgroundColor: 'var(--danger-soft)',
              borderColor: 'var(--danger)',
              color: 'var(--danger)',
            }}
          >
            <Trash2 className="w-3.5 h-3.5" />
            清除快取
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
