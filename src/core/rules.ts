/**
 * Published ways of working out how long a walk signal should last.
 * Only rules read in the original source belong here. Each one carries its link.
 */
import { round1 } from './calc';

export type RuleId = 'us' | 'kr' | 'kr-zone';

export interface Rule {
  id: RuleId;
  source: string;
  /** Seconds from the start of the walk signal to steady red. */
  seconds(lengthM: number): number;
}

const FOOT = 0.3048;

export const RULES: Record<RuleId, Rule> = {
  /**
   * MUTCD 11th edition, section 4I.06, paragraph 14 (guidance): the walk interval plus the
   * clearance time should let someone who starts 6 feet behind the kerb cross at 3 feet per second.
   * The better known 3.5 feet per second only covers people who set off as WALK ends, so it is
   * the wrong yardstick for the whole green time measured here.
   */
  us: {
    id: 'us',
    source: 'https://mutcd.fhwa.dot.gov/pdfs/11th_Edition/part4.pdf',
    seconds: (lengthM) => round1((round1(lengthM) + 6 * FOOT) / (3 * FOOT)),
  },
  /** Seoul city, 16 October 2024: 1 second per metre plus 7 seconds to step off. 20 m gives 27 s. */
  kr: {
    id: 'kr',
    source: 'https://www.seoul.go.kr/news/news_report.do?nttNo=420933',
    seconds: (lengthM) => Math.ceil(round1(lengthM) / 1 + 7 - 1e-9),
  },
  /** Same page: down to 0.7 m/s in protected zones for older people and children. 20 m gives 36 s. */
  'kr-zone': {
    id: 'kr-zone',
    source: 'https://www.seoul.go.kr/news/news_report.do?nttNo=420933',
    seconds: (lengthM) => Math.ceil(round1(lengthM) / 0.7 + 7 - 1e-9),
  },
};

export const SOURCES = {
  study: 'https://academic.oup.com/ageing/article/54/12/afaf345/8371949',
  mutcd: 'https://mutcd.fhwa.dot.gov/pdfs/11th_Edition/part4.pdf',
  seoul: 'https://www.seoul.go.kr/news/news_report.do?nttNo=420933',
} as const;

export const SPEEDS = [
  { id: 'slow', value: 0.77, source: SOURCES.study },
  { id: 'us', value: 1.07, source: SOURCES.mutcd },
  { id: 'assumed', value: 1.2, source: SOURCES.study },
] as const;
