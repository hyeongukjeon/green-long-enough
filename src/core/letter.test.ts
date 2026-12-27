import { describe, expect, it } from 'vitest';
import { STRINGS } from '../i18n';
import { newDraft, sampleDraft, type Draft } from './draft';
import { letterText, writeLetter } from './letter';

const measured: Draft = {
  ...newDraft('x'),
  place: 'Main St at 3rd Ave',
  ends: [
    [-73.98856, 40.75916],
    [-73.98842, 40.75925],
  ],
  lengthM: 20,
  runs: [17.8, 18, 18.3].map((s) => ({ s, at: '2027-01-05T01:20:00.000Z' })),
};
const plain = { name: '', rule: 'none' } as const;

describe('letter', () => {
  it('carries the same numbers as the result', () => {
    const text = letterText(writeLetter(measured, plain, STRINGS.en, 'en')!);
    expect(text).toContain('20.0 m ÷ 0.77 m/s = 26.0 s');
    expect(text).toContain('26.0 s needed - 18.0 s measured = 8.0 s short');
    expect(text).toContain('17.8, 18.0, 18.3 seconds');
    expect(text).toContain('6.2 m of road');
    expect(text).toContain('40.75921, -73.98849');
    expect(text).not.toContain('SAMPLE');
  });

  it('marks sample and practice numbers at the very top, in both languages', () => {
    const practice: Draft = { ...measured, origin: 'practice' };
    expect(letterText(writeLetter(sampleDraft('s'), plain, STRINGS.en, 'en')!)).toMatch(/^SAMPLE ONLY/);
    expect(letterText(writeLetter(practice, plain, STRINGS.en, 'en')!)).toMatch(/^PRACTICE ONLY/);
    expect(letterText(writeLetter(sampleDraft('s'), plain, STRINGS.ko, 'ko')!)).toMatch(/^예시입니다/);
  });

  it('does not invent a measuring date for the sample', () => {
    expect(letterText(writeLetter(sampleDraft('s'), plain, STRINGS.en, 'en')!)).not.toContain('Measured on');
  });

  it('writes nothing when the light is long enough', () => {
    expect(writeLetter({ ...measured, speed: 1.2, speedId: 'assumed' }, plain, STRINGS.en, 'en')).toBeNull();
  });

  it('says so when the signal meets the rule but the person still cannot make it', () => {
    const slow: Draft = { ...measured, runs: [{ s: 24.5, at: '' }] };
    const text = letterText(writeLetter(slow, { name: 'J. Doe', rule: 'us' }, STRINGS.en, 'en')!);
    expect(text).toContain('that is 23.9 seconds');
    expect(text).toContain('meets this rule');
    expect(text.trimEnd().endsWith('J. Doe')).toBe(true);
  });

  it('compares with the Seoul rule', () => {
    const text = letterText(writeLetter(measured, { name: '', rule: 'kr' }, STRINGS.ko, 'ko')!);
    expect(text).toContain('27초입니다');
    expect(text).toContain('9.0초 짧습니다');
  });

  it('never calls the light illegal or dangerous', () => {
    for (const lang of ['en', 'ko'] as const) {
      const text = letterText(writeLetter(measured, { name: '', rule: 'us' }, STRINGS[lang], lang)!);
      expect(text).not.toMatch(/illegal|violat|dangerous|불법|위법|위험/i);
    }
  });
});
