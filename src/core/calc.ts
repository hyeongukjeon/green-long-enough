/**
 * All the arithmetic, with no screen code in it.
 *
 * Every value the app shows is rounded to 0.1 before it is used in the next
 * step. That way a person at city hall can redo the sums from the letter with a
 * pocket calculator and get the same answer.
 */

export type Verdict = 'short' | 'exact' | 'enough';

export interface CrossingInput {
  /** Kerb to kerb, in metres. */
  lengthM: number;
  /** Walk signal on until steady red, in seconds. */
  greenS: number;
  /** Walking speed in metres per second. */
  speed: number;
  /** Seconds before the person sets off. */
  delayS: number;
}

export interface CrossingResult extends CrossingInput {
  /** Seconds this person needs. */
  needS: number;
  /** needS minus greenS. Above zero means the light is too short. */
  gapS: number;
  verdict: Verdict;
  /** Metres from the starting kerb when the light turns red. */
  reachedM: number;
  /** Metres still to go when the light turns red. */
  remainingM: number;
}

/** Longest and shortest values the app accepts. */
export const LIMITS = {
  lengthM: { min: 2, max: 80 },
  speed: { min: 0.2, max: 2.5 },
  delayS: { min: 0, max: 15 },
} as const;

/** Rounds to one decimal. The tiny offset undoes floating point noise like 1.05 * 10 = 10.499999. */
export function round1(value: number): number {
  return Math.round(value * 10 + Math.sign(value) * 1e-9) / 10;
}

export function assess(input: CrossingInput): CrossingResult {
  const lengthM = round1(input.lengthM);
  const greenS = round1(input.greenS);
  const delayS = round1(input.delayS);
  const { speed } = input;
  if (!(lengthM > 0) || !(speed > 0) || !(greenS >= 0) || !(delayS >= 0)) {
    throw new RangeError('Length and speed must be above zero; times cannot be negative.');
  }

  const needS = round1(round1(lengthM / speed) + delayS);
  const gapS = round1(needS - greenS);
  const verdict: Verdict = gapS > 0 ? 'short' : gapS < 0 ? 'enough' : 'exact';

  let remainingM = 0;
  if (verdict === 'short') {
    // A shortfall always leaves something to walk, so never print "0.0 m to go".
    remainingM = Math.min(lengthM, Math.max(0.1, round1(gapS * speed)));
  }
  return {
    lengthM,
    greenS,
    speed,
    delayS,
    needS,
    gapS,
    verdict,
    reachedM: round1(lengthM - remainingM),
    remainingM,
  };
}

/** Speed needed to finish exactly on time, rounded up to 0.01 m/s. Null when no speed would do. */
export function speedNeeded(lengthM: number, greenS: number, delayS: number): number | null {
  const walking = round1(greenS) - round1(delayS);
  if (walking <= 0) return null;
  return Math.ceil((round1(lengthM) / walking) * 100 - 1e-9) / 100;
}

/** Does the answer stay the same if the length is wrong by this much in the kinder direction? */
export function holdsIfLengthIsOff(input: CrossingInput, offM: number): boolean {
  const base = assess(input);
  if (base.verdict === 'exact') return false;
  const shifted = base.verdict === 'short' ? base.lengthM - offM : base.lengthM + offM;
  if (shifted <= 0) return false;
  return assess({ ...input, lengthM: shifted }).verdict === base.verdict;
}

/** Middle value of the runs. With two runs that is the point halfway between them. */
export function middle(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const upper = sorted[mid]!;
  return round1(sorted.length % 2 === 1 ? upper : (sorted[mid - 1]! + upper) / 2);
}

/** Gap between the longest and shortest run. A big gap means the light changes its own timing. */
export function spread(values: readonly number[]): number {
  if (values.length < 2) return 0;
  return round1(Math.max(...values) - Math.min(...values));
}
