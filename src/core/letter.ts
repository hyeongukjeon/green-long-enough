/** Fills the fixed letter form. No language model, so the numbers are exactly the ones on screen. */
import type { Lang, Strings } from '../i18n';
import { holdsIfLengthIsOff, round1 } from './calc';
import { middleOf, resultOf, type Draft } from './draft';
import { RULES, SOURCES, type RuleId } from './rules';

export interface LetterOptions {
  name: string;
  rule: RuleId | 'none';
}

export interface LetterSection {
  title: string;
  lines: string[];
}

export interface Letter {
  notice: string | null;
  subject: string;
  opening: string[];
  sections: LetterSection[];
  closing: string[];
}

export function writeLetter(draft: Draft, options: LetterOptions, t: Strings, lang: Lang): Letter | null {
  const r = resultOf(draft);
  if (!r || r.verdict !== 'short') return null;
  const d = t.doc;
  const place = draft.place.trim() || d.unnamed;

  const where = [place];
  if (draft.ends) {
    const [lng, lat] = middleOf(draft.ends);
    const at = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    where.push(`${at}  https://www.openstreetmap.org/?mlat=${lat.toFixed(5)}&mlon=${lng.toFixed(5)}#map=19/${lat.toFixed(5)}/${lng.toFixed(5)}`);
  }
  where.push(d.length[draft.lengthFrom](r.lengthM));

  const measured = [d.method, d.runs(draft.runs.map((run) => run.s.toFixed(1)).join(', '), r.greenS, draft.runs.length)];
  const when = whenMeasured(draft, lang);
  if (when) measured.push(d.when(when));

  const sum = [d.walking(r.lengthM, r.speed, round1(r.lengthM / r.speed))];
  if (r.delayS > 0) sum.push(d.delay(r.delayS, r.needS));
  sum.push(d.short(r.needS, r.greenS, r.gapS), d.left(r.remainingM));
  if (holdsIfLengthIsOff(r, 1)) sum.push(d.firm);

  const sections: LetterSection[] = [
    { title: d.where, lines: where },
    { title: d.measured, lines: measured },
    { title: d.sum, lines: sum },
    { title: d.whySpeed, lines: [draft.speedId === 'own' ? d.speed.own(r.speed) : d.speed[draft.speedId]] },
  ];

  const sources = new Set<string>();
  if (draft.speedId === 'us') sources.add(SOURCES.mutcd);
  else if (draft.speedId !== 'own') sources.add(SOURCES.study);

  if (options.rule !== 'none') {
    const rule = RULES[options.rule];
    const need = rule.seconds(r.lengthM);
    const below = round1(need - r.greenS);
    sections.push({
      title: d.ruleTitle,
      lines: [d.rule[options.rule](need), below > 0 ? d.ruleBelow(r.greenS, below) : d.ruleMet(r.greenS)],
    });
    sources.add(rule.source);
  }

  sections.push({ title: d.ask, lines: d.asks(r.gapS).map((line, i) => `${i + 1}. ${line}`) });
  if (sources.size > 0) sections.push({ title: d.sources, lines: [...sources] });

  const name = options.name.trim();
  return {
    notice: draft.origin === 'sample' ? d.sampleLine : draft.origin === 'practice' ? d.practiceLine : null,
    subject: d.subject(place),
    opening: [d.greeting, d.opening(r.gapS, r.speed)],
    sections,
    closing: name ? [d.note, name] : [d.note],
  };
}

export function letterText(letter: Letter): string {
  const parts = [
    ...(letter.notice ? [letter.notice] : []),
    letter.subject,
    ...letter.opening,
    ...letter.sections.map((s) => [s.title, ...s.lines].join('\n')),
    ...letter.closing,
  ];
  return parts.join('\n\n') + '\n';
}

function whenMeasured(draft: Draft, lang: Lang): string | null {
  const times = draft.runs.map((r) => r.at).filter(Boolean).sort();
  const first = times[0];
  if (!first) return null;
  return new Intl.DateTimeFormat(lang === 'ko' ? 'ko-KR' : 'en-US', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(first));
}
