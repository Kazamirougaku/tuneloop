import type { KeyName, MusicMode, TongyinBase } from '../music/theory';
import { SCORE_KEY_OPTIONS, STANDARD_12_KEYS } from '../music/theory';

export type ThemeMode = 'light' | 'midnight';
export type DroneTone = 'clarinet' | 'flute' | 'sine';
export type ActiveTab = 'practice' | 'metronome' | 'settings';

export interface AppSettings {
  theme: ThemeMode;
  mode: MusicMode;
  tongyinBase: TongyinBase;
  scoreKey: KeyName;
  instrumentKey: KeyName | null;
  musicKey: KeyName | null;
  speed: number; // 50..300 (%)
  semitones: number; // -12..12
  droneTone: DroneTone;
  droneOctaveOffset: number; // -2..+2 octaves relative to 4th-octave instrument tonic
  a4CentsOffset: number; // -50..50
  bpm: number; // 30..400
  beatsPerMeasure: number; // 1..12
  accentFirstBeat: boolean;
  musicVolume: number; // 0..1
  musicMuted: boolean;
  droneVolume: number; // 0..1
  droneMuted: boolean;
  metronomeVolume: number; // 0..1
  metronomeMuted: boolean;
  abA: number; // seconds
  abB: number | null; // seconds, null = end of track
  abLoopEnabled: boolean;
  activeTab: ActiveTab;
}

const STORAGE_KEY = 'instrument_practice_pwa_settings_v1';

function detectDefaultTheme(): ThemeMode {
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'midnight';
  }
  return 'midnight';
}

export function getDefaultSettings(): AppSettings {
  return {
    theme: detectDefaultTheme(),
    mode: 'chinese',
    tongyinBase: '5',
    scoreKey: 'C',
    instrumentKey: null,
    musicKey: null,
    speed: 100,
    semitones: 0,
    droneTone: 'clarinet',
    droneOctaveOffset: 0,
    a4CentsOffset: 0,
    bpm: 90,
    beatsPerMeasure: 4,
    accentFirstBeat: true,
    musicVolume: 0.85,
    musicMuted: false,
    droneVolume: 0.5,
    droneMuted: false,
    metronomeVolume: 0.7,
    metronomeMuted: false,
    abA: 0,
    abB: null,
    abLoopEnabled: false,
    activeTab: 'practice',
  };
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function isValidKey(val: unknown, list: readonly KeyName[]): val is KeyName {
  return typeof val === 'string' && list.includes(val as KeyName);
}

export function loadSettings(): AppSettings {
  const defaults = getDefaultSettings();
  if (typeof window === 'undefined') return defaults;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;

    return {
      theme: parsed.theme === 'light' || parsed.theme === 'midnight' ? parsed.theme : defaults.theme,
      mode: parsed.mode === 'chinese' || parsed.mode === 'western' ? parsed.mode : defaults.mode,
      tongyinBase: parsed.tongyinBase === '1' || parsed.tongyinBase === '5' ? parsed.tongyinBase : defaults.tongyinBase,
      scoreKey: isValidKey(parsed.scoreKey, SCORE_KEY_OPTIONS) ? parsed.scoreKey : defaults.scoreKey,
      instrumentKey:
        parsed.instrumentKey === null
          ? null
          : isValidKey(parsed.instrumentKey, STANDARD_12_KEYS)
            ? parsed.instrumentKey
            : defaults.instrumentKey,
      musicKey:
        parsed.musicKey === null
          ? null
          : isValidKey(parsed.musicKey, STANDARD_12_KEYS)
            ? parsed.musicKey
            : defaults.musicKey,
      speed: Math.round(clamp(Number(parsed.speed ?? defaults.speed), 50, 300)),
      semitones: Math.round(clamp(Number(parsed.semitones ?? defaults.semitones), -12, 12)),
      droneTone:
        parsed.droneTone === 'clarinet' || parsed.droneTone === 'flute' || parsed.droneTone === 'sine'
          ? parsed.droneTone
          : defaults.droneTone,
      droneOctaveOffset: Math.round(
        clamp(Number(parsed.droneOctaveOffset ?? defaults.droneOctaveOffset), -2, 2)
      ),
      a4CentsOffset: Math.round(clamp(Number(parsed.a4CentsOffset ?? defaults.a4CentsOffset), -50, 50)),
      bpm: Math.round(clamp(Number(parsed.bpm ?? defaults.bpm), 30, 400)),
      beatsPerMeasure: Math.round(clamp(Number(parsed.beatsPerMeasure ?? defaults.beatsPerMeasure), 1, 12)),
      accentFirstBeat:
        typeof parsed.accentFirstBeat === 'boolean' ? parsed.accentFirstBeat : defaults.accentFirstBeat,
      musicVolume: clamp(Number(parsed.musicVolume ?? defaults.musicVolume), 0, 1),
      musicMuted: typeof parsed.musicMuted === 'boolean' ? parsed.musicMuted : defaults.musicMuted,
      droneVolume: clamp(Number(parsed.droneVolume ?? defaults.droneVolume), 0, 1),
      droneMuted: typeof parsed.droneMuted === 'boolean' ? parsed.droneMuted : defaults.droneMuted,
      metronomeVolume: clamp(Number(parsed.metronomeVolume ?? defaults.metronomeVolume), 0, 1),
      metronomeMuted:
        typeof parsed.metronomeMuted === 'boolean' ? parsed.metronomeMuted : defaults.metronomeMuted,
      abA: Math.max(0, Number.isFinite(Number(parsed.abA)) ? Number(parsed.abA) : 0),
      abB:
        parsed.abB === null || parsed.abB === undefined
          ? null
          : Math.max(0, Number.isFinite(Number(parsed.abB)) ? Number(parsed.abB) : 0),
      abLoopEnabled: typeof parsed.abLoopEnabled === 'boolean' ? parsed.abLoopEnabled : defaults.abLoopEnabled,
      activeTab:
        parsed.activeTab === 'practice' ||
        parsed.activeTab === 'metronome' ||
        parsed.activeTab === 'settings'
          ? parsed.activeTab
          : defaults.activeTab,
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: AppSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or private mode errors
  }
}

export function clearStoredSettings(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}
