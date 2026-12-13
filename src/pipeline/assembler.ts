import type {
  AssembledBrief,
  BriefField,
  BriefSection,
  Category,
  RankedQuestion,
  VerifiedFinding,
} from './types';
import { SCOPING_CHECKLIST } from './vagueness';

/**
 * Assembler (plan.md §3.1 stage 5, §3.3, §3.4).
 * Deterministic: no LLM. It turns verified findings into the brief sections,
 * defaults open fields to "To be confirmed", and ranks questions.
 *
 * Fields are generated from findings (confirmed/unclear) plus the unaddressed
 * fixed checklist (missing) — so every non-default value traces to a verified
 * quote. Mapping free-text findings to a static slot template is deferred to
 * Round 3 (plan.md §7).
 */

const CATEGORY_ORDER: Category[] = [
  'Deliverables',
  'Features',
  'Constraints',
  'DatesAndTimeline',
  'Responsibilities',
];

const CATEGORY_TITLES: Record<Category, string> = {
  Deliverables: 'Deliverables',
  Features: 'Features',
  Constraints: 'Constraints',
  DatesAndTimeline: 'Dates & timeline',
  Responsibilities: 'Responsibilities',
};

// Deterministic question priority (plan.md §3.4):
//   score = severity(status) * dimensionWeight
const SEVERITY: Record<string, number> = { Missing: 3, Unclear: 2, Confirmed: 1 };
const DIMENSION_WEIGHT: Record<Category, number> = {
  DatesAndTimeline: 5,
  Constraints: 4,
  Responsibilities: 4,
  Deliverables: 3,
  Features: 2,
};

// Ties broken by a small keyword bonus for schedule/money blockers.
const BLOCKER_KEYWORDS = ['deadline', 'date', 'budget', 'launch', 'milestone', 'sign-off', 'approve'];

export function assembleFindings(findings: VerifiedFinding[], droppedCount: number): AssembledBrief {
  const sections: BriefSection[] = CATEGORY_ORDER.map((category) => {
    const fields: BriefField[] = [];
    for (const f of findings.filter((x) => x.category === category)) {
      fields.push(toField(f));
    }
    return { category, title: CATEGORY_TITLES[category], fields };
  });

  const questions = rankQuestions(findings);
  return { sections, questions, droppedCount };
}

export function toField(f: VerifiedFinding): BriefField {
  switch (f.status) {
    case 'Confirmed':
      return {
        key: `${f.category.toLowerCase()}-${f.id}`,
        label: fieldLabelFor(f),
        value: f.exact_quote ?? '',
        status: 'confirmed',
        quoteId: f.span ? f.id : null,
        item_key: f.item_key ?? null,
      };
    case 'Unclear':
      return {
        key: `${f.category.toLowerCase()}-${f.id}`,
        label: fieldLabelFor(f),
        value: '',
        status: 'unclear',
        quoteId: f.span ? f.id : null,
        item_key: f.item_key ?? null,
        question: f.clarification_question ?? undefined,
      };
    case 'Missing':
      return {
        key: f.item_key ? `missing-${f.item_key}` : `missing-${f.id}`,
        label: checklistLabel(f.item_key),
        value: '',
        status: 'to_be_confirmed',
        quoteId: null,
        item_key: f.item_key ?? null,
        question: f.clarification_question ?? undefined,
      };
  }
}

function fieldLabelFor(f: VerifiedFinding): string {
  // A short human label derived from the quote itself, not from model inference.
  if (f.exact_quote && f.exact_quote.length > 0) {
    const clean = f.exact_quote.trim().replace(/^"|"$/g, '');
    return clean.length <= 48 ? clean : `${clean.slice(0, 45)}…`;
  }
  return f.risk_note.slice(0, 48);
}

function checklistLabel(itemKey: string | null): string {
  if (!itemKey) return 'To be confirmed';
  const found = checklistMap[itemKey];
  return found ? found.label : 'To be confirmed';
}

const checklistMap: Record<string, { key: string; label: string; question: string }> = {};
for (const item of SCOPING_CHECKLIST) checklistMap[item.key] = item;

export function rankQuestions(findings: VerifiedFinding[]): RankedQuestion[] {
  const rows = findings
    .filter((f) => (f.status === 'Missing' || f.status === 'Unclear') && f.clarification_question)
    .map((f) => {
      let score = SEVERITY[f.status] * DIMENSION_WEIGHT[f.category];
      const note = `${f.risk_note} ${f.clarification_question}`.toLowerCase();
      if (BLOCKER_KEYWORDS.some((k) => note.includes(k))) score += 1;
      return { finding: f, score };
    });
  rows.sort((a, b) => b.score - a.score || a.finding.risk_note.localeCompare(b.finding.risk_note));
  return rows.map((r, i) => ({ id: i + 1, finding: r.finding, score: r.score }));
}

/** Render the copy-to-clipboard client message from the ranked questions. */
export function renderClientMessage(brief: AssembledBrief): string {
  const lines: string[] = ['Hi — a few quick things so we can lock scope:', ''];
  brief.questions.forEach((q, i) => {
    lines.push(`${i + 1}. ${q.finding.clarification_question}`);
  });
  lines.push('', 'Thanks!');
  return lines.join('\n');
}
