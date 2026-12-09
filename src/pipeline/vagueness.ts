/**
 * Deterministic vagueness detector (plan.md §3.3 F3) — no LLM involved.
 *
 * Two parts:
 *  1. A lexicon of subjective words/expressions that create ambiguity.
 *  2. A FIXED scoping checklist of open decisions that must be resolved before
 *     work can start. `Missing` LLM findings are generated against this list
 *     (never against the model's interpretation of client intent).
 */

import type { Category } from './types';

export interface VagueTerm {
  /** Match key, lowercased, word-boundaried. */
  term: string;
  /** One-line note on what decision this leaves open. */
  note: string;
}

export const VAGUE_LEXICON: VagueTerm[] = [
  { term: 'modern', note: '“Modern” is subjective — pin down which look & feel, reference sites, or design system the client means.' },
  { term: 'simple', note: '“Simple” hides scope — clarify what features must exist and what must be cut.' },
  { term: 'quickly', note: '“Quickly” is not a date — get an explicit deadline and what ships if it slips.' },
  { term: 'asap', note: '“ASAP” is not a deadline — confirm the actual date and any milestone split.' },
  { term: 'nice', note: '“Nice” is subjective — agree on concrete acceptance criteria instead.' },
  { term: 'clean', note: '“Clean” is subjective — define which screens/styles it applies to and get visual references.' },
  { term: 'professional', note: '“Professional” is subjective — get reference examples of the bar being asked for.' },
  { term: 'basic', note: '“Basic” hides scope — list exactly which features count as “basic”.' },
  { term: 'fast', note: '“Fast” needs a metric — decide target load time / page count / content volume.' },
  { term: 'few', note: '“Few” is uncountable — get exact counts (pages, items, revisions).' },
  { term: 'some', note: '“Some” is uncountable — get exact counts or a concrete list.' },
  { term: 'approximately', note: 'Approximate values block scheduling — confirm exact dates/budget/counts.' },
  { term: 'roughly', note: 'Approximate values block scheduling — confirm exact dates/budget/counts.' },
  { term: 'around', note: 'Approximate values block scheduling — confirm exact dates/budget/counts.' },
  { term: 'maybe', note: '“Maybe” is an open decision — decide whether this is in scope or not.' },
  { term: 'ideally', note: '“Ideally” masks a must-have — rank it: required, desirable, or out of scope?' },
  { term: 'etc', note: '“etc.” leaves the list open — get the complete list of items.' },
  { term: 'similar', note: '“Similar to X” needs the reference — link the X and confirm what exactly to copy.' },
];

/** Fixed checklist: open decisions that a scope always has. LLM `Missing` findings are drawn from here only. */
export const SCOPING_CHECKLIST: { key: string; category: Category; label: string; question: string }[] = [
  { key: 'page_count', category: 'Deliverables', label: 'Page / screen count', question: 'How many pages (or screens) does this need, and can you list them?' },
  { key: 'content_owner', category: 'Responsibilities', label: 'Content owner', question: 'Who provides the final text/images, and when will they be ready?' },
  { key: 'host_provider', category: 'Constraints', label: 'Hosting / platform', question: 'Where will this be hosted, and is there an existing account we should use?' },
  { key: 'deadline', category: 'DatesAndTimeline', label: 'Deadline', question: 'What is the firm delivery date, and are there intermediate milestones?' },
  { key: 'acceptance_criteria', category: 'Features', label: 'Acceptance criteria', question: 'What does “done” look like? Can you define how you will test each deliverable?' },
  { key: 'budget', category: 'Constraints', label: 'Budget / commercial terms', question: 'What is the budget range or preferred engagement model (fixed quote, retainer, hourly)?' },
  { key: 'revision_rounds', category: 'Constraints', label: 'Revision rounds', question: 'How many rounds of revisions are included in the price, and what counts as a new request?' },
  { key: 'success_metric', category: 'Features', label: 'Success metric', question: 'How will you measure that this worked? (traffic, conversions, sign-ups, …)' },
];

export interface VaguenessHit {
  term: string;
  note: string;
  span: [number, number];
}

/** Scan the normalised source for lexicon terms; returns raw-buffer spans. */
export function detectVagueTerms(norm: string, normToRaw: number[], rawLength: number): VaguenessHit[] {
  const hits: VaguenessHit[] = [];
  for (const { term, note } of VAGUE_LEXICON) {
    const re = new RegExp(`(?<!\\w)${escapeRegExp(term)}(?![\\w-])`, 'gi');
    let m: RegExpExecArray | null;
    while ((m = re.exec(norm)) !== null) {
      const startNorm = m.index;
      const endNorm = startNorm + term.length;
      const startRaw = normToRaw[startNorm] ?? startNorm;
      const endRaw = endNorm < normToRaw.length ? (normToRaw[endNorm] ?? rawLength) : rawLength;
      hits.push({ term: m[0].toLowerCase(), note, span: [startRaw, endRaw] });
    }
  }
  hits.sort((a, b) => a.span[0] - b.span[0]);
  return hits;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
