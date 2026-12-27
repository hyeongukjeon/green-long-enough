/** Two-tap stopwatch: one tap when the walk light comes on, one when it turns steady red. */

export const MAX_RUNS = 3;
/** No real walk signal is this short, so treat it as a slip of the finger. */
export const SHORTEST_RUN_S = 3;
/** Nobody waits this long on purpose; the second tap was probably missed. */
export const LONGEST_RUN_S = 180;

export type Watch = { state: 'idle' } | { state: 'running'; startedAt: number };
export type TapOutcome =
  | { kind: 'started'; watch: Watch }
  | { kind: 'finished'; watch: Watch; seconds: number }
  | { kind: 'too-short'; watch: Watch }
  | { kind: 'too-long'; watch: Watch };

const idle: Watch = { state: 'idle' };

/** `at` is in milliseconds on the same clock for both taps. */
export function tap(watch: Watch, at: number): TapOutcome {
  if (watch.state === 'idle') return { kind: 'started', watch: { state: 'running', startedAt: at } };
  const seconds = Math.round((at - watch.startedAt) / 100) / 10;
  if (seconds < SHORTEST_RUN_S) return { kind: 'too-short', watch: idle };
  if (seconds > LONGEST_RUN_S) return { kind: 'too-long', watch: idle };
  return { kind: 'finished', watch: idle, seconds };
}
