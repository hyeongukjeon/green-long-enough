import { describe, expect, it } from 'vitest';
import { assess, holdsIfLengthIsOff, middle, round1, speedNeeded, spread } from './calc';
import { RULES } from './rules';
import { tap, type Watch } from './stopwatch';

const base = { lengthM: 20, greenS: 18, speed: 0.77, delayS: 0 };

describe('assess', () => {
  it('reports a light that is too short', () => {
    // 20 / 0.77 = 25.97, shown as 26.0
    expect(assess(base)).toMatchObject({ needS: 26, gapS: 8, verdict: 'short', remainingM: 6.2, reachedM: 13.8 });
  });

  it('reports a light that is exactly long enough', () => {
    expect(assess({ ...base, greenS: 26 })).toMatchObject({ gapS: 0, verdict: 'exact', remainingM: 0, reachedM: 20 });
  });

  it('reports a light with time to spare', () => {
    expect(assess({ ...base, greenS: 30.5 })).toMatchObject({ gapS: -4.5, verdict: 'enough', remainingM: 0, reachedM: 20 });
  });

  it('adds the start delay', () => {
    expect(assess({ ...base, delayS: 2.5 })).toMatchObject({ needS: 28.5, gapS: 10.5 });
  });

  it('keeps the person on the kerb when the delay uses up the green', () => {
    expect(assess({ ...base, greenS: 5, delayS: 8 })).toMatchObject({ verdict: 'short', reachedM: 0, remainingM: 20 });
  });

  it('never says 0.0 m to go while also saying the light is short', () => {
    const r = assess({ lengthM: 10, greenS: 33.2, speed: 0.3, delayS: 0 });
    expect(r.gapS).toBe(0.1);
    expect(r.remainingM).toBe(0.1);
  });

  it('prints sums that a reader can redo by hand, for every size of crossing', () => {
    for (let l = 20; l <= 800; l += 7) {
      for (const speed of [0.3, 0.77, 1.07, 1.2, 1.9]) {
        for (const greenS of [4.4, 12.34, 27.05, 61]) {
          for (const delayS of [0, 1.5]) {
            const r = assess({ lengthM: l / 10, greenS, speed, delayS });
            expect(round1(round1(r.lengthM / r.speed) + r.delayS)).toBe(r.needS);
            expect(round1(r.needS - r.greenS)).toBe(r.gapS);
            expect(round1(r.reachedM + r.remainingM)).toBe(r.lengthM);
            expect(r.reachedM).toBeGreaterThanOrEqual(0);
          }
        }
      }
    }
  });

  it('refuses values that make no sense', () => {
    expect(() => assess({ ...base, speed: 0 })).toThrow(RangeError);
    expect(() => assess({ ...base, lengthM: -3 })).toThrow(RangeError);
    expect(() => assess({ ...base, greenS: Number.NaN })).toThrow(RangeError);
  });
});

describe('speedNeeded', () => {
  it('rounds up so the printed speed really is fast enough', () => {
    expect(speedNeeded(20, 18, 0)).toBe(1.12);
    expect(speedNeeded(18, 18, 0)).toBe(1);
  });
  it('gives nothing when the delay eats all the green', () => {
    expect(speedNeeded(20, 5, 5)).toBeNull();
  });
});

describe('holdsIfLengthIsOff', () => {
  it('stands when the shortfall is large', () => expect(holdsIfLengthIsOff(base, 1)).toBe(true));
  it('falls when one metre would change the answer', () => {
    expect(holdsIfLengthIsOff({ ...base, greenS: 25.5 }, 1)).toBe(false);
    expect(holdsIfLengthIsOff({ ...base, greenS: 26.5 }, 1)).toBe(false);
  });
  it('never stands on an exact match', () => expect(holdsIfLengthIsOff({ ...base, greenS: 26 }, 1)).toBe(false));
});

describe('runs', () => {
  it('uses the middle of three', () => expect(middle([18.4, 17.8, 18])).toBe(18));
  it('uses the single run', () => expect(middle([18.4])).toBe(18.4));
  it('uses the halfway point of two', () => expect(middle([18, 19])).toBe(18.5));
  it('has nothing to say about no runs', () => expect(middle([])).toBeNull());
  it('is not thrown off by one bad tap', () => expect(middle([18, 60, 18.2])).toBe(18.2));
  it('measures how far apart the runs are', () => {
    expect(spread([18, 25.3, 18.2])).toBe(7.3);
    expect(spread([18])).toBe(0);
  });
});

describe('published rules', () => {
  it('matches the examples Seoul gives for a 20 m crossing', () => {
    expect(RULES.kr.seconds(20)).toBe(27);
    expect(RULES['kr-zone'].seconds(20)).toBe(36);
  });
  it('follows MUTCD 4I.06 paragraph 14: 60 ft plus 6 ft at 3 ft/s is 22 s', () => {
    expect(RULES.us.seconds(60 * 0.3048)).toBe(22);
  });
});

describe('stopwatch', () => {
  const idle: Watch = { state: 'idle' };
  it('times from the first tap to the second', () => {
    const first = tap(idle, 1000);
    expect(first.kind).toBe('started');
    expect(tap(first.watch, 19_040)).toEqual({ kind: 'finished', seconds: 18, watch: idle });
  });
  it('drops a double tap', () => {
    expect(tap(tap(idle, 0).watch, 400).kind).toBe('too-short');
  });
  it('drops a run that was left going', () => {
    expect(tap(tap(idle, 0).watch, 400_000).kind).toBe('too-long');
  });
});
