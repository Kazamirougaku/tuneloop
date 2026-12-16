export type MusicMode = 'chinese' | 'western';
export type TongyinBase = '5' | '1';

export type KeyName =
  | 'C'
  | 'Db'
  | 'D'
  | 'Eb'
  | 'E'
  | 'F'
  | 'F#'
  | 'Gb'
  | 'G'
  | 'Ab'
  | 'A'
  | 'Bb'
  | 'B';

export const SCORE_KEY_OPTIONS: readonly KeyName[] = [
  'C',
  'Db',
  'D',
  'Eb',
  'E',
  'F',
  'F#',
  'Gb',
  'G',
  'Ab',
  'A',
  'Bb',
  'B',
] as const;

export const STANDARD_12_KEYS: readonly KeyName[] = [
  'C',
  'Db',
  'D',
  'Eb',
  'E',
  'F',
  'F#',
  'G',
  'Ab',
  'A',
  'Bb',
  'B',
] as const;

export const KEY_PITCH_CLASS: Record<KeyName, number> = {
  C: 0,
  Db: 1,
  D: 2,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  Ab: 8,
  A: 9,
  Bb: 10,
  B: 11,
};

export const RELATIVE_MINOR_NAME: Record<KeyName, string> = {
  C: 'A',
  Db: 'Bb',
  D: 'B',
  Eb: 'C',
  E: 'C#',
  F: 'D',
  'F#': 'D#',
  Gb: 'Eb',
  G: 'E',
  Ab: 'F',
  A: 'F#',
  Bb: 'G',
  B: 'G#',
};

const FLAT_KEYS = new Set<KeyName>(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb']);

const SHARP_NOTE_NAMES = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
] as const;

const FLAT_NOTE_NAMES = [
  'C',
  'Db',
  'D',
  'Eb',
  'E',
  'F',
  'Gb',
  'G',
  'Ab',
  'A',
  'Bb',
  'B',
] as const;

export interface ScaleDegreeParts {
  accidental: '' | '#' | 'b';
  jianpuDigit: string;
  solfegeBase: string;
  jianpuText: string;
  solfegeText: string;
}

const SHARP_DEGREES: readonly Omit<ScaleDegreeParts, 'jianpuText' | 'solfegeText'>[] = [
  { accidental: '', jianpuDigit: '1', solfegeBase: 'Do' },
  { accidental: '#', jianpuDigit: '1', solfegeBase: 'Do' },
  { accidental: '', jianpuDigit: '2', solfegeBase: 'Re' },
  { accidental: '#', jianpuDigit: '2', solfegeBase: 'Re' },
  { accidental: '', jianpuDigit: '3', solfegeBase: 'Mi' },
  { accidental: '', jianpuDigit: '4', solfegeBase: 'Fa' },
  { accidental: '#', jianpuDigit: '4', solfegeBase: 'Fa' },
  { accidental: '', jianpuDigit: '5', solfegeBase: 'Sol' },
  { accidental: '#', jianpuDigit: '5', solfegeBase: 'Sol' },
  { accidental: '', jianpuDigit: '6', solfegeBase: 'La' },
  { accidental: '#', jianpuDigit: '6', solfegeBase: 'La' },
  { accidental: '', jianpuDigit: '7', solfegeBase: 'Ti' },
];

const FLAT_DEGREES: readonly Omit<ScaleDegreeParts, 'jianpuText' | 'solfegeText'>[] = [
  { accidental: '', jianpuDigit: '1', solfegeBase: 'Do' },
  { accidental: 'b', jianpuDigit: '2', solfegeBase: 'Re' },
  { accidental: '', jianpuDigit: '2', solfegeBase: 'Re' },
  { accidental: 'b', jianpuDigit: '3', solfegeBase: 'Mi' },
  { accidental: '', jianpuDigit: '3', solfegeBase: 'Mi' },
  { accidental: '', jianpuDigit: '4', solfegeBase: 'Fa' },
  { accidental: 'b', jianpuDigit: '5', solfegeBase: 'Sol' },
  { accidental: '', jianpuDigit: '5', solfegeBase: 'Sol' },
  { accidental: 'b', jianpuDigit: '6', solfegeBase: 'La' },
  { accidental: '', jianpuDigit: '6', solfegeBase: 'La' },
  { accidental: 'b', jianpuDigit: '7', solfegeBase: 'Ti' },
  { accidental: '', jianpuDigit: '7', solfegeBase: 'Ti' },
];

/**
 * Returns true if the given key uses flats (F, Bb, Eb, Ab, Db, Gb).
 * Sharp/natural keys (C, G, D, A, E, B, F#) return false.
 */
export function isFlatKey(key: KeyName): boolean {
  return FLAT_KEYS.has(key);
}

/**
 * Compact key label for headers/banners ("1=G" for Chinese, "Major G" for Western).
 */
export function formatKeyLabel(key: KeyName, mode: MusicMode): string {
  return mode === 'chinese' ? `1=${key}` : `Major ${key}`;
}

/**
 * Full key label including relative minor for selectors & guidance cards.
 * Chinese: "1=C (minor A)"
 * Western: "Major C / minor A"
 */
export function formatKeyWithMinor(key: KeyName, mode: MusicMode): string {
  const minor = RELATIVE_MINOR_NAME[key];
  return mode === 'chinese' ? `1=${key} (minor ${minor})` : `Major ${key} / minor ${minor}`;
}

/**
 * Shortest semitone shift from music reference key M to score key S, in [-5, +6].
 */
export function calculateAutoSemitoneShift(scoreKey: KeyName, musicKey: KeyName): number {
  const s = KEY_PITCH_CLASS[scoreKey];
  const m = KEY_PITCH_CLASS[musicKey];
  let d = (s - m + 12) % 12;
  if (d > 6) {
    d -= 12;
  }
  return d;
}

/**
 * Get scale degree parts (accidental, jianpu digit, solfege base) for a degree 0..11.
 */
export function getScaleDegreeParts(degree: number, useFlats: boolean): ScaleDegreeParts {
  const norm = ((degree % 12) + 12) % 12;
  const base = useFlats ? FLAT_DEGREES[norm] : SHARP_DEGREES[norm];
  return {
    ...base,
    jianpuText: `${base.accidental}${base.jianpuDigit}`,
    solfegeText: `${base.accidental}${base.solfegeBase}`,
  };
}

export interface ChineseInstrumentHint {
  mode: 'chinese';
  tongyinPitchClass: number;
  degree: number;
  degreeParts: ScaleDegreeParts;
  fingeringDegree: number;
  fingeringParts: ScaleDegreeParts;
  fingeringLabel: string;
  label: string;
  shortLabel: string;
}

export interface WesternInstrumentHint {
  mode: 'western';
  writtenPitchClass: number;
  writtenKey: KeyName;
  semitoneShift: number;
  fingeringDegree: number;
  fingeringParts: ScaleDegreeParts;
  fingeringLabel: string;
  label: string;
  shortLabel: string;
}

export type InstrumentHint = ChineseInstrumentHint | WesternInstrumentHint;

const WRITTEN_KEY_BY_PC: readonly KeyName[] = [
  'C',
  'Db',
  'D',
  'Eb',
  'E',
  'F',
  'F#',
  'G',
  'Ab',
  'A',
  'Bb',
  'B',
];

/**
 * Calculate performance key / Tongyin + instrument fingering hint from Score Key S and Instrument Key I.
 */
export function calculateInstrumentHint(
  scoreKey: KeyName,
  instrumentKey: KeyName,
  mode: MusicMode,
  tongyinBase: TongyinBase
): InstrumentHint {
  const s = KEY_PITCH_CLASS[scoreKey];
  const i = KEY_PITCH_CLASS[instrumentKey];

  // Fingering degree: which native degree on Instrument I sounds the Score tonic S
  // e.g. Score=G(7), Instrument=D(2) => (7 - 2 + 12) % 12 = 5 => degree 4 => "指法 4 = G"
  const fingeringDegree = (s - i + 12) % 12;
  const fingeringParts = getScaleDegreeParts(fingeringDegree, isFlatKey(scoreKey));
  const fingeringLabel = `指法 ${fingeringParts.jianpuText} = ${scoreKey}`;

  if (mode === 'chinese') {
    const tongyinPc = tongyinBase === '5' ? (i + 7) % 12 : i;
    const deg = (tongyinPc - s + 12) % 12;
    const parts = getScaleDegreeParts(deg, isFlatKey(scoreKey));
    const instPrefix = tongyinBase === '5' ? `${instrumentKey}調笛` : `${instrumentKey}調`;
    return {
      mode: 'chinese',
      tongyinPitchClass: tongyinPc,
      degree: deg,
      degreeParts: parts,
      fingeringDegree,
      fingeringParts,
      fingeringLabel,
      label: `筒音作 ${parts.jianpuText} ｜ ${fingeringLabel}`,
      shortLabel: `${instPrefix}：筒音作${parts.jianpuText} (${fingeringParts.jianpuText}=${scoreKey})`,
    };
  }

  const w = fingeringDegree;
  const semitoneShift = w > 6 ? w - 12 : w;
  const writtenKey = WRITTEN_KEY_BY_PC[w];
  const shiftStr =
    semitoneShift === 0
      ? '原調'
      : `${semitoneShift > 0 ? `+${semitoneShift}` : semitoneShift} 半音`;

  return {
    mode: 'western',
    writtenPitchClass: w,
    writtenKey,
    semitoneShift,
    fingeringDegree,
    fingeringParts,
    fingeringLabel,
    label: `Major ${writtenKey}（${shiftStr}）｜ ${fingeringLabel}`,
    shortLabel: `${instrumentKey}樂器：Major ${writtenKey} (${fingeringParts.jianpuText}=${scoreKey})`,
  };
}

/**
 * Calculate A4 reference frequency from cents offset (-50..+50).
 */
export function getA4Frequency(centsOffset: number): number {
  return 440 * Math.pow(2, centsOffset / 1200);
}

/**
 * Calculate 12-TET frequency for a MIDI note with A4 cents offset.
 */
export function midiToFrequency(midi: number, a4CentsOffset: number = 0): number {
  const a4 = getA4Frequency(a4CentsOffset);
  return a4 * Math.pow(2, (midi - 69) / 12);
}

export interface PitchInfo {
  midi: number;
  pitchClass: number;
  absoluteNoteName: string;
  absolutePitchName: string;
  absoluteOctave: number;
  degree: number;
  degreeParts: ScaleDegreeParts;
  /** Octave offset relative to 4th-octave reference tonic (0 = middle, +1 = 1 high dot, -1 = 1 low dot) */
  octaveOffset: number;
  isTonic: boolean;
  frequency: number;
}

/**
 * Get full dual-track pitch display info (movable-do Jianpu / Solfege + absolute pitch)
 * for any MIDI note relative to a reference key (instrument key or score key).
 */
export function getPitchInfo(
  midi: number,
  referenceKey: KeyName,
  a4CentsOffset: number = 0
): PitchInfo {
  const pc = ((midi % 12) + 12) % 12;
  const absoluteOctave = Math.floor(midi / 12) - 1;
  const useFlats = isFlatKey(referenceKey);
  const absolutePitchName = useFlats ? FLAT_NOTE_NAMES[pc] : SHARP_NOTE_NAMES[pc];
  const absoluteNoteName = `${absolutePitchName}${absoluteOctave}`;

  const tonicMidi = 60 + KEY_PITCH_CLASS[referenceKey];
  const diff = midi - tonicMidi;
  const octaveOffset = Math.floor(diff / 12);
  const degree = ((diff % 12) + 12) % 12;
  const degreeParts = getScaleDegreeParts(degree, useFlats);

  return {
    midi,
    pitchClass: pc,
    absoluteNoteName,
    absolutePitchName,
    absoluteOctave,
    degree,
    degreeParts,
    octaveOffset,
    isTonic: degree === 0,
    frequency: midiToFrequency(midi, a4CentsOffset),
  };
}

/**
 * Build the 12-note drone scale row aligned to the instrument key (Button 0 is always tonic "1"/"Do").
 * octaveOffset 0 starts at 4th-octave tonic (e.g. D4..C#5 for D key, C4..B4 for C key).
 */
export function getDroneScalePitches(
  instrumentKey: KeyName,
  octaveOffset: number,
  a4CentsOffset: number = 0
): PitchInfo[] {
  const baseTonicMidi = 60 + KEY_PITCH_CLASS[instrumentKey] + octaveOffset * 12;
  return Array.from({ length: 12 }, (_, deg) =>
    getPitchInfo(baseTonicMidi + deg, instrumentKey, a4CentsOffset)
  );
}

export function formatSignedSemitones(semitones: number): string {
  if (semitones === 0) return '0 半音';
  return `${semitones > 0 ? `+${semitones}` : semitones} 半音`;
}

/**
 * Build the 1-line transposition summary banner for the pinned header.
 */
export function formatTranspositionBanner(params: {
  mode: MusicMode;
  scoreKey: KeyName;
  instrumentKey: KeyName | null;
  musicKey: KeyName | null;
  tongyinBase: TongyinBase;
  semitones: number;
}): string {
  const { mode, scoreKey, instrumentKey, musicKey, tongyinBase, semitones } = params;
  const parts: string[] = [formatKeyLabel(scoreKey, mode)];

  if (instrumentKey) {
    const hint = calculateInstrumentHint(scoreKey, instrumentKey, mode, tongyinBase);
    parts.push(hint.shortLabel);
  }

  if (semitones !== 0) {
    parts.push(`音樂 ${formatSignedSemitones(semitones)}`);
  } else if (musicKey) {
    parts.push(`音樂原調 (${musicKey})`);
  } else if (!instrumentKey) {
    parts.push('原調・點擊設定移調');
  }

  return parts.join(' ｜ ');
}
