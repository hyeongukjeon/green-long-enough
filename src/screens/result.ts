import type { App, Screen } from '../app';
import { holdsIfLengthIsOff, LIMITS, speedNeeded, type CrossingResult } from '../core/calc';
import { resultOf, type SpeedId } from '../core/draft';
import { SPEEDS } from '../core/rules';
import { fill, h, numberFrom, uid } from '../ui/dom';

export function result(app: App): Screen {
  const t = app.t.result;
  const first = resultOf(app.draft);
  if (!first) {
    return {
      node: h('div', {}, h('h1', {}, app.t.step.result), h('p', { class: 'lead' }, t.missing), h('button', { type: 'button', class: 'main', onclick: () => app.go('length') }, t.toStart)),
      ready() {
        const { lengthM, speed, delayS } = app.draft;
        app.picture.set({ lengthM: lengthM ?? 20, speed, delayS, greenS: null });
        app.picture.show(0, 'red');
      },
    };
  }

  const answer = h('div', { class: 'answer' });
  const sum = h('section', { class: 'sum' });
  const delayValue = h('output', {});
  const ownId = uid('own');
  const ownError = h('p', { class: 'error', id: `${ownId}-error`, hidden: true });
  const own = h('input', {
    id: ownId,
    type: 'text',
    inputmode: 'decimal',
    autocomplete: 'off',
    value: app.draft.speedId === 'own' ? app.draft.speed : '',
    'aria-describedby': `${ownId}-error`,
    oninput: () => useOwn(),
  });
  const ownBox = h('div', { class: 'own', hidden: app.draft.speedId !== 'own' }, h('label', { for: ownId }, t.ownLabel), own, ownError);

  function useOwn(): void {
    const { min, max } = LIMITS.speed;
    const v = numberFrom(own.value);
    const ok = v >= min && v <= max;
    const wrong = own.value.trim() !== '' && !ok;
    ownError.hidden = !wrong;
    ownError.textContent = wrong ? t.ownError(min, max) : '';
    own.setAttribute('aria-invalid', String(wrong));
    if (ok) change({ speedId: 'own', speed: Math.round(v * 100) / 100 });
  }

  function choose(id: SpeedId): void {
    ownBox.hidden = id !== 'own';
    if (id === 'own') {
      own.focus();
      useOwn();
      return;
    }
    change({ speedId: id, speed: SPEEDS.find((s) => s.id === id)!.value });
  }

  function change(to: { speedId?: SpeedId; speed?: number; delayS?: number }): void {
    app.update(to);
    draw();
    const r = resultOf(app.draft)!;
    app.picture.set(r);
    app.picture.play();
    app.say(`${headline(r)}. ${body(r)}`);
  }

  const headline = (r: CrossingResult) => (r.verdict === 'short' ? t.short(r.gapS) : r.verdict === 'exact' ? t.exact : t.enough(-r.gapS));
  const body = (r: CrossingResult) =>
    r.verdict === 'short' ? (r.reachedM === 0 ? t.neverStarts : t.shortBody(r.remainingM)) : r.verdict === 'exact' ? t.exactBody : t.enoughBody;

  function draw(): void {
    const r = resultOf(app.draft)!;
    const { origin, runs } = app.draft;
    const needed = r.verdict === 'short' ? speedNeeded(r.lengthM, r.greenS, r.delayS) : null;
    const flag = origin === 'sample' ? t.sample : origin === 'practice' ? t.practice : runs.length === 1 ? t.single : null;
    const save = h(
      'button',
      {
        type: 'button',
        onclick: () => {
          const ok = app.keep();
          save.textContent = ok ? t.saved : t.save;
          app.say(ok ? t.saved : app.t.list.storageFull);
          if (!ok) save.after(h('p', { class: 'error' }, app.t.list.storageFull));
        },
      },
      t.save,
    );
    fill(
      answer,
      h('h1', { class: `verdict verdict-${r.verdict}`, tabindex: -1 }, headline(r)),
      h('p', { class: 'lead' }, body(r)),
      flag && h('p', { class: 'note' }, flag),
      h(
        'div',
        { class: 'actions' },
        r.verdict === 'short' && h('button', { type: 'button', class: 'main', onclick: () => app.go('letter') }, t.letter),
        save,
        h('button', { type: 'button', onclick: () => app.picture.play() }, t.replay),
      ),
    );
    fill(
      sum,
      h('h2', {}, t.sumTitle),
      h(
        'dl',
        {},
        h('div', {}, h('dt', {}, t.need, h('small', {}, t.walk(r.lengthM, r.speed), r.delayS > 0 && `, ${t.plusDelay(r.delayS)}`)), h('dd', {}, app.t.sec(r.needS))),
        h('div', {}, h('dt', {}, t.have, h('small', {}, app.t.time.used(runs.length, r.greenS))), h('dd', {}, app.t.sec(r.greenS))),
        h('div', { class: `total verdict-${r.verdict}` }, h('dt', {}, t.diff[r.verdict]), h('dd', {}, app.t.sec(Math.abs(r.gapS)))),
      ),
      needed !== null && h('p', {}, t.neededSpeed(needed.toFixed(2))),
      h('p', {}, holdsIfLengthIsOff(r, 1) ? t.firm : t.notFirm),
    );
    delayValue.textContent = r.delayS.toFixed(0);
  }

  const group = uid('speed');
  const option = (id: SpeedId, label: string, note: string, value?: number, source?: string) =>
    h(
      'div',
      { class: 'speed' },
      h(
        'label',
        {},
        h('input', { type: 'radio', name: group, checked: app.draft.speedId === id, onchange: () => choose(id) }),
        h('span', { class: 'speed-text' }, h('b', {}, label), h('small', {}, note)),
        value !== undefined && h('span', { class: 'speed-value' }, String(value), h('small', {}, 'm/s')),
      ),
      source && h('a', { href: source, target: '_blank', rel: 'noopener', 'aria-label': `${t.source}: ${label}` }, t.source),
    );
  const nudge = (by: number) => {
    const { min, max } = LIMITS.delayS;
    const delayS = Math.min(max, Math.max(min, app.draft.delayS + by));
    if (delayS !== app.draft.delayS) change({ delayS });
  };

  draw();
  return {
    node: h(
      'div',
      { class: 'result' },
      answer,
      h(
        'div',
        { class: 'split' },
        h(
          'fieldset',
          { class: 'who' },
          h('legend', {}, t.speedTitle),
          ...SPEEDS.map((s) => option(s.id, t.speeds[s.id], t.speeds[`${s.id}Note`], s.value, s.source)),
          option('own', t.speeds.own, t.speeds.ownNote),
          ownBox,
          h(
            'div',
            { class: 'delay', role: 'group', 'aria-label': t.delay },
            h('span', {}, t.delay),
            h('button', { type: 'button', 'aria-label': t.less, onclick: () => nudge(-1) }, '−'),
            delayValue,
            h('button', { type: 'button', 'aria-label': t.moreSec, onclick: () => nudge(1) }, '+'),
          ),
        ),
        sum,
      ),
    ),
    ready() {
      app.picture.set(resultOf(app.draft)!);
      app.picture.play();
    },
  };
}
