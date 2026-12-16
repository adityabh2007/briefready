/**
 * Thread consolidation: accumulate findings across multiple client messages
 * and reconcile them into a single, evolving brief.
 *
 * Rules:
 *  1. Match new findings to existing findings by item_key (checklist items).
 *  2. Match by category + quote overlap for free-form findings.
 *  3. When a match is found:
 *     - If the existing field is to_be_confirmed/unclear and the new finding
 *       is Confirmed → resolve the field (upgrade to confirmed).
 *     - If both are Confirmed with different content → flag as a contradiction.
 *  4. Findings with no match are added as new entries.
 */

import type {
  AssembledBrief,
  BriefSection,
  VerifiedFinding,
  FindingProvider,
} from './types';
import { assembleFindings, rankQuestions, renderClientMessage, toField } from './assembler';
import { SourceBuffer } from './sourceBuffer';
import { runGuardrail } from './guardrail';
import { resolveDomain, type VaguenessHit } from './vagueness';

// ── PipelineResult type (defined locally to avoid circular import on ./index) ──

export interface PipelineResult {
  source: string;
  sourceBuffer: SourceBuffer;
  vagueHits: VaguenessHit[];
  report: { findings: VerifiedFinding[]; droppedCount: number; noContext: boolean };
  brief: AssembledBrief;
  clientMessage: string;
  /** Detected project domain. */
  domain: string;
}

/** Run the full pipeline inline (avoids importing from ./index which re-exports this module). */
async function runPipelineForThread(provider: FindingProvider, text: string): Promise<PipelineResult> {
  const { domain, checklist: domainChecklist, lexicon: domainLexicon } = resolveDomain(text);
  const sourceBuffer = new SourceBuffer(text, domainLexicon);
  sourceBuffer.validateInput();
  const rawFindings = sourceBuffer.hasContext() ? await provider.extractFindings(text) : [];
  const report = runGuardrail(sourceBuffer, rawFindings, domainChecklist);

  if (!report.noContext) {
    for (const item of domainChecklist) {
      if (report.findings.some(f => f.item_key === item.key)) continue;
      report.findings.push({
        id: report.findings.length, category: item.category, status: 'Missing',
        exact_quote: null, span: null, item_key: item.key,
        risk_note: item.label + ': not verified; please confirm',
        clarification_question: item.question,
      });
    }
  }

  const brief = assembleFindings(report.findings, report.droppedCount);
  const vagueHits = sourceBuffer.vagueHits();

  return {
    source: text,
    sourceBuffer,
    vagueHits,
    report,
    brief,
    clientMessage: report.noContext ? '' : renderClientMessage(brief),
    domain,
  };
}

// ── Types ──────────────────────────────────────────────────────────────

export interface ThreadMessage {
  id: string;
  text: string;
  timestamp: number;
  result: PipelineResult;
}

export interface ReconciliationResult {
  brief: AssembledBrief;
  added: VerifiedFinding[];
  resolved: VerifiedFinding[];
  contradictions: { existing: VerifiedFinding; incoming: VerifiedFinding }[];
  pendingQuestions: string[];
}

export interface ThreadState {
  messages: ThreadMessage[];
  unifiedBrief: AssembledBrief;
  allFindings: VerifiedFinding[];
}

// ── Core reconciliation ─────────────────────────────────────────────────

/**
 * Match an incoming finding against existing findings.
 * Returns the matched existing finding, or null.
 */
function findMatch(
  incoming: VerifiedFinding,
  existingFindings: VerifiedFinding[],
): VerifiedFinding | null {
  // Priority 1: exact item_key match
  if (incoming.item_key) {
    const byKey = existingFindings.find(f => f.item_key === incoming.item_key);
    if (byKey) return byKey;
  }

  // Priority 2: category + quote overlap for free-form findings.
  if (incoming.exact_quote) {
    const sameCategory = existingFindings.filter(f => f.category === incoming.category);
    for (const existing of sameCategory) {
      if (existing.exact_quote && quotesOverlap(incoming.exact_quote, existing.exact_quote)) {
        return existing;
      }
    }
  }

  // Priority 3: same category, both confirmed → contradiction candidate.
  // Two confirmed findings in one category that don't quote-overlap still
  // represent conflicting scope, so match them to surface the contradiction.
  if (incoming.status === 'Confirmed') {
    const byCategory = existingFindings.find(
      (f) => f.category === incoming.category && f.status === 'Confirmed',
    );
    if (byCategory) return byCategory;
  }

  return null;
}

/**
 * Reconcile new findings against an existing brief, producing an updated brief.
 */
export function reconcileFindings(
  existing: AssembledBrief,
  incoming: VerifiedFinding[],
  _incomingSource: string,
): ReconciliationResult {
  const added: VerifiedFinding[] = [];
  const resolved: VerifiedFinding[] = [];
  const contradictions: { existing: VerifiedFinding; incoming: VerifiedFinding }[] = [];

  // Flatten all existing findings into one array
  const existingFindings: VerifiedFinding[] = [];
  for (const q of existing.questions) {
    existingFindings.push(q.finding);
  }

  // Existing findings that a follow-up upgraded to confirmed — their stale
  // clarification_question must drop out of the re-ranked question list.
  const upgradedExisting: VerifiedFinding[] = [];

  for (const incomingFinding of incoming) {
    const match = findMatch(incomingFinding, existingFindings);

    if (match === null) {
      // No match → add as new finding
      added.push(incomingFinding);
      continue;
    }

    // Find the brief field corresponding to the matched finding
    const existingField = findFieldForFinding(existing, match);

    if (!existingField) continue;

    // Resolution logic
    const existingIsOpen = existingField.status === 'to_be_confirmed' || existingField.status === 'unclear';
    const incomingIsConfirmed = incomingFinding.status === 'Confirmed';

    if (existingIsOpen && incomingIsConfirmed) {
      // Resolve the open field with the confirmed value
      existingField.value = incomingFinding.exact_quote ?? '';
      existingField.status = 'confirmed';
      existingField.quoteId = incomingFinding.id;
      resolved.push(incomingFinding);
      // The original finding (e.g. "budget is to_be_confirmed") is now covered
      // by the confirmed one, so it should no longer raise its own question.
      upgradedExisting.push(match);
    } else if (
      existingField.status === 'confirmed' &&
      incomingIsConfirmed &&
      incomingFinding.exact_quote !== existingField.value
    ) {
      // Two confirmed findings with different content → contradiction
      contradictions.push({ existing: match, incoming: incomingFinding });
    }
    // All other cases: keep existing (incoming is weaker or same)
  }

  // Merge newly added findings into the existing brief as new fields.
  for (const finding of added) {
    const section = existing.sections.find((s) => s.category === finding.category);
    if (section) {
      section.fields.push(toField(finding));
    }
  }

  // Re-rank the question list so it tracks the reconciled brief: findings a
  // follow-up upgraded to confirmed no longer raise questions, and any newly
  // added open findings do. This keeps brief.questions (the "Questions to ask"
  // panel and the copy-all client message) consistent with the fields.
  const upgradedIds = new Set(upgradedExisting.map((f) => f.id));
  const finalFindings: VerifiedFinding[] = [
    ...existingFindings.filter((f) => !upgradedIds.has(f.id)),
    ...added,
  ];
  existing.questions = rankQuestions(finalFindings);

  // Collect pending questions from the (in-place mutated) existing brief.
  const pendingQuestions: string[] = [];
  for (const section of existing.sections) {
    for (const field of section.fields) {
      if (
        (field.status === 'to_be_confirmed' || field.status === 'unclear') &&
        field.question
      ) {
        pendingQuestions.push(field.question);
      }
    }
  }

  return {
    brief: existing,
    added,
    resolved,
    contradictions,
    pendingQuestions,
  };
}

/** Find the brief field populated by a given finding. */
function findFieldForFinding(brief: AssembledBrief, finding: VerifiedFinding): BriefSection['fields'][0] | undefined {
  for (const section of brief.sections) {
    const field = section.fields.find(
      (f) =>
        f.quoteId === finding.id ||
        (finding.item_key && f.item_key === finding.item_key),
    );
    if (field) return field;
  }
  return undefined;
}

/** Check if two quotes are meaningfully the same topic. */
function quotesOverlap(a: string, b: string): boolean {
  const normA = a.toLowerCase().replace(/\s+/g, ' ').trim();
  const normB = b.toLowerCase().replace(/\s+/g, ' ').trim();
  if (normA === normB) return true;
  if (normA.includes(normB) || normB.includes(normA)) return true;
  // Fall back to shared content words so near-paraphrases still match:
  // "a blog section" vs "blog section with comments" share "blog section".
  const shared = [...contentWords(normA)].filter((w) => contentWords(normB).has(w));
  return shared.length >= 1;
}

/** Content words of a quote (stopwords stripped) for fuzzy overlap matching. */
function contentWords(text: string): Set<string> {
  const stopwords = new Set([
    'a', 'an', 'the', 'and', 'or', 'but', 'is', 'are', 'was', 'were', 'be',
    'it', 'its', 'to', 'of', 'in', 'for', 'with', 'on', 'at', 'by', 'from',
    'this', 'that', 'i', 'you', 'we', 'they', 'my', 'your', 'our', 'as',
    'so', 'can', 'will', 'just', 'need', 'want',
  ]);
  return new Set(text.split(/\s+/).filter((w) => w.length > 0 && !stopwords.has(w)));
}

// ── Thread session management ──────────────────────────────────────────

export class ThreadSession {
  private _messages: ThreadMessage[] = [];
  private _allFindings: VerifiedFinding[] = [];
  private _unifiedBrief: AssembledBrief;

  constructor(initialResult: PipelineResult) {
    const result = initialResult;
    this._messages = [{
      id: crypto.randomUUID(),
      text: result.source,
      timestamp: Date.now(),
      result,
    }];
    this._allFindings = [...(result.report?.findings ?? [])];
    this._unifiedBrief = result.brief;
  }

  get messages(): readonly ThreadMessage[] { return this._messages; }
  get brief(): AssembledBrief { return this._unifiedBrief; }
  get allFindings(): readonly VerifiedFinding[] { return this._allFindings; }

  /**
   * Add a new client message, run the pipeline on it, reconcile against the
   * accumulated brief, and return the reconciliation result.
   */
  async addMessage(
    provider: FindingProvider,
    text: string,
  ): Promise<ReconciliationResult> {
    const result = await runPipelineForThread(provider, text);

    const message: ThreadMessage = {
      id: crypto.randomUUID(),
      text,
      timestamp: Date.now(),
      result,
    };

    // Reconcile against the existing brief
    const reconciliation = reconcileFindings(this._unifiedBrief, result.report.findings, text);

    // Update state
    this._messages.push(message);
    this._allFindings = [...this._allFindings, ...reconciliation.added];
    this._unifiedBrief = reconciliation.brief;

    return reconciliation;
  }

  /** Clear the thread and start fresh. */
  reset(initialResult: PipelineResult): void {
    this._messages = [{
      id: crypto.randomUUID(),
      text: initialResult.source,
      timestamp: Date.now(),
      result: initialResult,
    }];
    this._allFindings = [...initialResult.report.findings];
    this._unifiedBrief = initialResult.brief;
  }
}
