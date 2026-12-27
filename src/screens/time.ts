import type { App, Screen } from '../app';
import { middle, spread } from '../core/calc';
import { greenOf } from '../core/draft';
import { MAX_RUNS, tap, type Watch } from '../core/stopwatch';
import { fill, h } from '../ui/dom';
import type { Light } from '../ui/picture';

/** Pretend signal: red, then a walk light with a flashing end, over and over. */
const PRETEND = { wait: 4, green: 10, flash: 5 };
/** Runs further apart than this suggest that the signal changes its own timing. */
const VARIES_S = 2;
const EMPTY_LENGTH_M = 20;

export function time(app: App): Screen {
  const t = app.t.time;
  let watch: Watch = { state: 'idle' };
  let practising = app.draft.origin === 'practice';
  let pretendFrom = performance.now();
  let frame = 0;
  let handled = false;
  let wake: WakeLockSentinel | null = null;

  const buttonText = h('span', { class: 'lens-word' });
  const buttonClock = h('span', { class: 'lens-clock', 'aria-hidden': 'true' });
  const button = h('button', { type: 'button', class: 'lens-button' }, buttonText, buttonClock);
  const message = h('p', { class: 'message' });
  const runs = h('div', { class: 'runs' });
  const bench = h('div', { class: 'bench' });

  // Take the time at the moment of touch, not when the finger lifts. Screen readers send
  // only a click, so a click counts when no touch or key came before it.
  button.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    handled = true;
    press(e.timeStamp);
  });
  button.addEventListener('keydown', (e) => {
    if (e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return;
    handled = true;
    press(e.timeStamp);
  });
  button.addEventListener('click', (e) => {
    if (!handled) press(e.timeStamp);
    handled = false;
  });
  button.addEventListener('contextmenu', (e) => e.preventDefault());

  function press(at: number): void {
    const out = tap(watch, at);
    watch = out.watch;
    switch (out.kind) {
      case 'started':
        tell(t.startedLive);
        void stayAwake();
        break;
      case 'finished': {
        const run = { s: out.seconds, at: new Date().toISOString() };
        // A fourth time pushes out the oldest one.
        const kept = app.draft.runs.slice(-(MAX_RUNS - 1));
        app.update({ runs: [...kept, run], origin: practising ? 'practice' : 'measured' });
        tell(t.finishedLive(out.seconds));
        letSleep();
        break;
      }
      case 'too-short':
        tell(t.tooShort);
        break;
      case 'too-long':
        tell(t.tooLong);
        letSleep();
        break;
    }
    draw();
  }

  function tell(text: string): void {
    message.textContent = text;
    app.say(text);
  }

  async function stayAwake(): Promise<void> {
    try {
      wake = (await navigator.wakeLock?.request('screen')) ?? null;
    } catch {
      wake = null; // Not every browser allows it, and timing works without it.
    }
  }

  function letSleep(): void {
    void wake?.release().catch(() => undefined);
    wake = null;
  }

  function hidden(): void {
    if (document.visibilityState !== 'hidden' || watch.state !== 'running') return;
    // Clocks may pause while the screen is off, so this run cannot be trusted.
    watch = { state: 'idle' };
    message.textContent = t.hidden;
    draw();
  }

  function pretendLight(now: number): Light {
    const { wait, green, flash } = PRETEND;
    const at = ((now - pretendFrom) / 1000) % (wait + green + flash);
    return at < wait ? 'red' : at < wait + green ? 'green' : 'flash';
  }

  function tick(): void {
    const now = performance.now();
    const running = watch.state === 'running' ? Math.max(0, (now - watch.startedAt) / 1000) : null;
    const clock = running === null ? '' : app.t.sec(running);
    buttonClock.textContent = clock;
    const light: Light = practising ? pretendLight(now) : running === null ? 'red' : 'green';
    app.picture.show(running ?? 0, light, clock);
    frame = requestAnimationFrame(tick);
  }

  function setPractising(on: boolean): void {
    practising = on;
    watch = { state: 'idle' };
    pretendFrom = performance.now();
    message.textContent = '';
    // Pretend times and real times never mix.
    if ((app.draft.origin === 'practice') !== on || app.draft.origin === 'sample') {
      app.update({ runs: [], origin: on ? 'practice' : 'measured' });
    }
    openBench();
  }

  function draw(): void {
    const running = watch.state === 'running';
    button.classList.toggle('running', running);
    buttonText.textContent = running ? t.tapStop : t.tapStart;

    const { runs: list, lengthM } = app.draft;
    const used = middle(list.map((r) => r.s));
    const apart = spread(list.map((r) => r.s));
    fill(
      runs,
      h('h2', {}, t.runs),
      list.length === 0
        ? h('p', {}, t.noRuns)
        : h(
            'ol',
            {},
            ...list.map((r, i) =>
              h(
                'li',
                {},
                h('span', {}, t.run(i + 1)),
                h('strong', {}, app.t.sec(r.s)),
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'plain',
                    'aria-label': t.remove(i + 1),
                    onclick: () => {
                      app.update({ runs: list.filter((x) => x !== r) });
                      draw();
                    },
                  },
                  t.removeShort,
                ),
              ),
            ),
          ),
      used !== null && h('p', { class: 'used' }, t.used(list.length, used)),
      used !== null && list.length < MAX_RUNS && h('p', {}, t.more(MAX_RUNS - list.length)),
      apart > VARIES_S && h('p', { class: 'note' }, t.varies(apart)),
      used !== null &&
        h(
          'button',
          { type: 'button', class: 'main', disabled: running, onclick: () => app.go(lengthM === null ? 'length' : 'result') },
          lengthM === null ? t.needLength : t.next,
        ),
    );
  }

  function openBench(): void {
    fill(
      bench,
      h('p', { class: practising ? 'note' : 'lead' }, practising ? t.practiceOn : t.lead),
      practising && h('p', { class: 'lead' }, t.lead),
      h(
        'div',
        { class: 'split' },
        h('div', { class: 'lens-side' }, button, message),
        h(
          'div',
          { class: 'panel' },
          runs,
          h('button', { type: 'button', class: 'plain', onclick: () => setPractising(!practising) }, practising ? t.practiceOff : t.practice),
        ),
      ),
    );
    draw();
  }

  function openSafety(): void {
    fill(
      bench,
      h(
        'section',
        { class: 'safety' },
        h('h2', {}, t.safetyTitle),
        h('p', {}, t.safety),
        h(
          'div',
          { class: 'actions' },
          h('button', { type: 'button', class: 'main', onclick: () => (openBench(), button.focus()) }, t.ready),
          h('button', { type: 'button', onclick: () => (setPractising(true), button.focus()) }, t.practice),
        ),
      ),
    );
  }

  return {
    node: h('div', { class: 'time' }, h('h1', {}, t.title), bench),
    ready() {
      const { lengthM, speed, delayS } = app.draft;
      // The sample's times were made up, so they must not carry over into a real measurement.
      if (app.draft.origin === 'sample') app.update({ runs: [], origin: 'measured' });
      app.picture.set({ lengthM: lengthM ?? EMPTY_LENGTH_M, speed, delayS, greenS: null });
      if (greenOf(app.draft) === null) openSafety();
      else openBench();
      document.addEventListener('visibilitychange', hidden);
      tick();
    },
    leave() {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', hidden);
      letSleep();
    },
  };
}
