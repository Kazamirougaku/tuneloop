import { describe, expect, it } from 'vitest';
import {
  calculateAutoSemitoneShift,
  calculateInstrumentHint,
  formatKeyWithMinor,
  formatTranspositionBanner,
  getA4Frequency,
  getDroneScalePitches,
  getPitchInfo,
  isFlatKey,
  midiToFrequency,
} from './theory';

describe('music/theory', () => {
  describe('isFlatKey', () => {
    it('identifies flat keys correctly', () => {
      for (const k of ['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb'] as const) {
        expect(isFlatKey(k)).toBe(true);
      }
    });

    it('identifies sharp and natural keys correctly', () => {
      for (const k of ['C', 'G', 'D', 'A', 'E', 'B', 'F#'] as const) {
        expect(isFlatKey(k)).toBe(false);
      }
    });
  });

  describe('formatKeyWithMinor', () => {
    it('includes relative minor for Chinese and Western modes', () => {
      expect(formatKeyWithMinor('C', 'chinese')).toBe('1=C (minor A)');
      expect(formatKeyWithMinor('C', 'western')).toBe('Major C / minor A');
      expect(formatKeyWithMinor('G', 'chinese')).toBe('1=G (minor E)');
      expect(formatKeyWithMinor('F', 'western')).toBe('Major F / minor D');
      expect(formatKeyWithMinor('Bb', 'western')).toBe('Major Bb / minor G');
    });
  });

  describe('calculateAutoSemitoneShift', () => {
    it('computes shortest distance in [-5, +6]', () => {
      expect(calculateAutoSemitoneShift('D', 'G')).toBe(-5);
      expect(calculateAutoSemitoneShift('G', 'C')).toBe(-5);
      expect(calculateAutoSemitoneShift('C', 'G')).toBe(5);
      expect(calculateAutoSemitoneShift('F#', 'C')).toBe(6);
      expect(calculateAutoSemitoneShift('Gb', 'C')).toBe(6);
      expect(calculateAutoSemitoneShift('C', 'C')).toBe(0);
      expect(calculateAutoSemitoneShift('D', 'C')).toBe(2);
      expect(calculateAutoSemitoneShift('Bb', 'C')).toBe(-2);
    });
  });

  describe('calculateInstrumentHint - Chinese mode', () => {
    it('D調笛作5基準吹 1=G -> 筒音作 2 ｜ 指法 4 = G', () => {
      const hint = calculateInstrumentHint('G', 'D', 'chinese', '5');
      expect(hint.mode).toBe('chinese');
      if (hint.mode === 'chinese') {
        expect(hint.degree).toBe(2);
        expect(hint.degreeParts.jianpuText).toBe('2');
        expect(hint.fingeringLabel).toBe('指法 4 = G');
        expect(hint.label).toBe('筒音作 2 ｜ 指法 4 = G');
      }
    });

    it('C調陶笛作1基準吹 1=F -> 筒音作 5 ｜ 指法 4 = F', () => {
      const hint = calculateInstrumentHint('F', 'C', 'chinese', '1');
      expect(hint.mode).toBe('chinese');
      if (hint.mode === 'chinese') {
        expect(hint.degree).toBe(7);
        expect(hint.degreeParts.jianpuText).toBe('5');
        expect(hint.fingeringLabel).toBe('指法 4 = F');
        expect(hint.label).toBe('筒音作 5 ｜ 指法 4 = F');
      }
    });

    it('D調笛作5基準吹 1=D -> 筒音作 5 ｜ 指法 1 = D', () => {
      const hint = calculateInstrumentHint('D', 'D', 'chinese', '5');
      expect(hint.mode).toBe('chinese');
      if (hint.mode === 'chinese') {
        expect(hint.degreeParts.jianpuText).toBe('5');
        expect(hint.fingeringLabel).toBe('指法 1 = D');
      }
    });

    it('uses flat accidental in flat score keys and sharp accidental in sharp score keys', () => {
      const sharpHint = calculateInstrumentHint('B', 'C', 'chinese', '1');
      if (sharpHint.mode === 'chinese') {
        expect(sharpHint.degreeParts.jianpuText).toBe('#1');
      }
      const flatHint = calculateInstrumentHint('Gb', 'G', 'chinese', '1');
      if (flatHint.mode === 'chinese') {
        expect(flatHint.degreeParts.jianpuText).toBe('b2');
      }
    });
  });

  describe('calculateInstrumentHint - Western mode', () => {
    it('D instrument playing Major G score -> Major F (+5 semitones) ｜ 指法 4 = G', () => {
      const hint = calculateInstrumentHint('G', 'D', 'western', '5');
      expect(hint.mode).toBe('western');
      if (hint.mode === 'western') {
        expect(hint.writtenKey).toBe('F');
        expect(hint.semitoneShift).toBe(5);
        expect(hint.fingeringLabel).toBe('指法 4 = G');
        expect(hint.label).toBe('Major F（+5 半音）｜ 指法 4 = G');
      }
    });

    it('Bb clarinet playing C score -> Major D (+2 semitones) ｜ 指法 2 = C', () => {
      const hint = calculateInstrumentHint('C', 'Bb', 'western', '5');
      expect(hint.mode).toBe('western');
      if (hint.mode === 'western') {
        expect(hint.writtenKey).toBe('D');
        expect(hint.semitoneShift).toBe(2);
        expect(hint.label).toBe('Major D（+2 半音）｜ 指法 2 = C');
      }
    });

    it('Eb sax playing C score -> Major A (-3 semitones)', () => {
      const hint = calculateInstrumentHint('C', 'Eb', 'western', '5');
      expect(hint.mode).toBe('western');
      if (hint.mode === 'western') {
        expect(hint.writtenKey).toBe('A');
        expect(hint.semitoneShift).toBe(-3);
      }
    });
  });

  describe('getDroneScalePitches - instrument-aligned scale starting at 1', () => {
    it('starts on D4 as 1 for D instrument and keeps all 12 notes in same octave', () => {
      const pitches = getDroneScalePitches('D', 0, 0);
      expect(pitches).toHaveLength(12);
      expect(pitches[0].absoluteNoteName).toBe('D4');
      expect(pitches[0].degreeParts.jianpuText).toBe('1');
      expect(pitches[0].octaveOffset).toBe(0);
      expect(pitches[5].absoluteNoteName).toBe('G4');
      expect(pitches[5].degreeParts.jianpuText).toBe('4');
      expect(pitches[11].absoluteNoteName).toBe('C#5');
      expect(pitches[11].degreeParts.jianpuText).toBe('7');
      expect(pitches[11].octaveOffset).toBe(0);
    });

    it('shifts entire row cleanly by octaveOffset', () => {
      const low = getDroneScalePitches('D', -1, 0);
      expect(low[0].absoluteNoteName).toBe('D3');
      expect(low[0].octaveOffset).toBe(-1);
      const high = getDroneScalePitches('D', 1, 0);
      expect(high[0].absoluteNoteName).toBe('D5');
      expect(high[0].octaveOffset).toBe(1);
    });
  });

  describe('getPitchInfo - movable-do, accidentals, and octave dots', () => {
    it('follows 4th-octave tonic reference for 1=C', () => {
      const c4 = getPitchInfo(60, 'C');
      expect(c4.absoluteNoteName).toBe('C4');
      expect(c4.degreeParts.jianpuText).toBe('1');
      expect(c4.octaveOffset).toBe(0);

      const b4 = getPitchInfo(71, 'C');
      expect(b4.absoluteNoteName).toBe('B4');
      expect(b4.degreeParts.jianpuText).toBe('7');
      expect(b4.octaveOffset).toBe(0);

      const c5 = getPitchInfo(72, 'C');
      expect(c5.absoluteNoteName).toBe('C5');
      expect(c5.degreeParts.jianpuText).toBe('1');
      expect(c5.octaveOffset).toBe(1);

      const b3 = getPitchInfo(59, 'C');
      expect(b3.absoluteNoteName).toBe('B3');
      expect(b3.degreeParts.jianpuText).toBe('7');
      expect(b3.octaveOffset).toBe(-1);
    });

    it('uses movable-do and sharp accidentals for 1=G', () => {
      const g4 = getPitchInfo(67, 'G');
      expect(g4.absoluteNoteName).toBe('G4');
      expect(g4.degreeParts.jianpuText).toBe('1');
      expect(g4.degreeParts.solfegeText).toBe('Do');
      expect(g4.octaveOffset).toBe(0);

      const cs5 = getPitchInfo(73, 'G');
      expect(cs5.absoluteNoteName).toBe('C#5');
      expect(cs5.degreeParts.jianpuText).toBe('#4');
      expect(cs5.degreeParts.solfegeText).toBe('#Fa');
      expect(cs5.octaveOffset).toBe(0);
    });

    it('uses flat accidentals for flat keys like 1=F and 1=Bb', () => {
      const bb4 = getPitchInfo(70, 'F');
      expect(bb4.absoluteNoteName).toBe('Bb4');
      expect(bb4.degreeParts.jianpuText).toBe('4');
      expect(bb4.octaveOffset).toBe(0);

      const gb4 = getPitchInfo(66, 'F');
      expect(gb4.absoluteNoteName).toBe('Gb4');
      expect(gb4.degreeParts.jianpuText).toBe('b2');
      expect(gb4.degreeParts.solfegeText).toBe('bRe');
    });
  });

  describe('frequency tuning', () => {
    it('computes A4=440Hz at 0 cents and ~427.5..452.9Hz at ±50 cents', () => {
      expect(getA4Frequency(0)).toBeCloseTo(440, 4);
      expect(getA4Frequency(-50)).toBeCloseTo(427.474, 2);
      expect(getA4Frequency(50)).toBeCloseTo(452.893, 2);
      expect(midiToFrequency(69, 0)).toBeCloseTo(440, 4);
      expect(midiToFrequency(81, 0)).toBeCloseTo(880, 4);
    });
  });

  describe('formatTranspositionBanner', () => {
    it('formats Chinese mode banner with Tongyin and fingering', () => {
      const text = formatTranspositionBanner({
        mode: 'chinese',
        scoreKey: 'G',
        instrumentKey: 'D',
        musicKey: 'C',
        tongyinBase: '5',
        semitones: -5,
      });
      expect(text).toBe('1=G ｜ D調笛：筒音作2 (4=G) ｜ 音樂 -5 半音');
    });
  });
});
