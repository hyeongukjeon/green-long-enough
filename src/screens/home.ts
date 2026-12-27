import type { App, Screen } from '../app';
import { resultOf, sampleDraft } from '../core/draft';
import { SOURCES } from '../core/rules';
import { h, link } from '../ui/dom';

export function home(app: App): Screen {
  const t = app.t.home;
  const sample = resultOf(sampleDraft('home'))!;
  const started = app.draft.origin !== 'sample' && (app.draft.lengthM !== null || app.draft.runs.length > 0);
  const node = h(
    'div',
    { class: 'home' },
    h('p', { class: 'caption' }, t.caption(sample.lengthM, sample.greenS, sample.speed)),
    h('h1', {}, t.title),
    h('p', { class: 'lead' }, t.lead),
    h(
      'div',
      { class: 'actions' },
      h('button', { type: 'button', class: 'main', onclick: app.startNew }, t.start),
      h('button', { type: 'button', onclick: app.startSample }, t.sample),
      started && h('a', { class: 'button', href: resultOf(app.draft) ? '#/result' : app.draft.lengthM === null ? '#/length' : '#/time' }, t.resume),
    ),
    h(
      'div',
      { class: 'notes' },
      h('section', {}, h('h2', {}, t.factTitle), h('p', {}, t.fact), h('p', {}, link(SOURCES.study, t.factSource))),
      h('section', {}, h('h2', {}, t.privacyTitle), h('p', {}, t.privacy)),
    ),
  );
  return {
    node,
    ready() {
      app.picture.set(sample);
      app.picture.play();
    },
  };
}
