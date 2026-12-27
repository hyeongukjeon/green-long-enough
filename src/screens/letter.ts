import type { App, Screen } from '../app';
import { resultOf } from '../core/draft';
import { letterText, writeLetter } from '../core/letter';
import { RULES, type RuleId } from '../core/rules';
import { fill, h, link, uid } from '../ui/dom';

const CHOICES: readonly (RuleId | 'none')[] = ['none', 'us', 'kr', 'kr-zone'];

export function letter(app: App): Screen {
  const t = app.t.letter;
  const r = resultOf(app.draft);
  if (!r || r.verdict !== 'short') {
    return {
      node: h(
        'div',
        {},
        h('h1', {}, t.title),
        h('p', { class: 'lead' }, r ? t.notNeeded : app.t.result.missing),
        h('button', { type: 'button', class: 'main', onclick: () => app.go(r ? 'result' : 'length') }, r ? t.back : app.t.result.toStart),
      ),
    };
  }

  const options = app.letterOptions;
  const paper = h('article', { class: 'paper', 'aria-label': t.preview, tabindex: 0 });
  const copyNote = h('p', { class: 'message' });
  const ruleNote = h('p', { class: 'small' });

  const current = () => writeLetter(app.draft, options, app.t, app.lang)!;

  function draw(): void {
    const l = current();
    fill(
      paper,
      l.notice && h('p', { class: 'paper-notice' }, l.notice),
      h('h2', {}, l.subject),
      ...l.opening.map((p) => h('p', {}, p)),
      ...l.sections.map((s) => h('section', {}, h('h3', {}, s.title), ...s.lines.map(line))),
      ...l.closing.map((p) => h('p', {}, p)),
    );
    ruleNote.textContent = options.rule === 'none' ? '' : t.ruleShort(RULES[options.rule].seconds(r!.lengthM), r!.greenS);
  }

  const placeId = uid('place');
  const nameId = uid('name');
  const ruleId = uid('rule');
  const place = h('input', {
    id: placeId,
    type: 'text',
    value: app.draft.place,
    'aria-describedby': `${placeId}-hint`,
    oninput: () => {
      app.update({ place: place.value });
      draw();
    },
  });
  const name = h('input', {
    id: nameId,
    type: 'text',
    autocomplete: 'name',
    value: options.name,
    oninput: () => {
      options.name = name.value;
      draw();
    },
  });
  const rule = h(
    'select',
    {
      id: ruleId,
      onchange: () => {
        options.rule = rule.value as RuleId | 'none';
        draw();
      },
    },
    ...CHOICES.map((id) => h('option', { value: id, selected: id === options.rule }, t.rules[id])),
  );

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(letterText(current()));
      copyNote.textContent = t.copied;
    } catch {
      copyNote.textContent = t.copyFailed;
      getSelection()?.selectAllChildren(paper);
    }
    app.say(copyNote.textContent);
  }

  draw();
  return {
    node: h(
      'div',
      { class: 'letter' },
      h('h1', {}, t.title),
      h('p', { class: 'lead' }, t.lead),
      h(
        'div',
        { class: 'split split-letter' },
        h(
          'div',
          { class: 'panel' },
          h('div', { class: 'field' }, h('label', { for: placeId }, t.place), place, h('p', { class: 'small', id: `${placeId}-hint` }, t.placeHint)),
          h('div', { class: 'field' }, h('label', { for: nameId }, t.name), name),
          h('div', { class: 'field' }, h('label', { for: ruleId }, t.rule), rule, ruleNote),
          h(
            'div',
            { class: 'actions' },
            h('button', { type: 'button', class: 'main', onclick: () => void copy() }, t.copy),
            h('button', { type: 'button', onclick: () => print() }, t.print),
          ),
          copyNote,
        ),
        paper,
      ),
    ),
  };
}

/** A letter line, with any web address in it made clickable. */
function line(text: string): HTMLElement {
  const [before, ...rest] = text.split(/(https?:\/\/\S+)/);
  return h('p', {}, before, ...rest.map((part) => (part.startsWith('http') ? link(part, part) : part)));
}
