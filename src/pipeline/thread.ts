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
  VerifiedFinding,
} from './types';
import { assembleFindings } from './assembler';
import { SourceBuffer } from './sourceBuffer';
import { runGuardrail } from './guardrail';
import { SCOPING_CHECKLIST, detectVagueTerms, type VaguenessHit } from './vagueness';
import { runPipeline, type PipelineResult, type FindingProvider } from './index';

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

// ── Types ──────────────────────────────────────────────────────────────

export interface ThreadMessage {
  id: string;
  text: string;
  timestamp: number;
  result: {
    source: string;
    sourceBuffer: SourceBuffer;
    vagueHits: VaguenessHit[];
    report: { findings: VerifiedFinding[]; droppedCount: number; noContext: boolean };
    brief: AssembledBrief;
    clientMessage: string;
  };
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

  // Priority 2: category + quote overlap
  if (incoming.exact_quote) {
    const sameCategory = existingFindings.filter(f => f.category === incoming.category);
    for (const existing of sameCategory) {
      if (existing.exact_quote && quotesOverlap(incoming.exact_quote, existing.exact_quote)) {
        return existing;
      }
    }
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

  // Track which existing findings were matched
  const matchedIds = new Set<number>();

  for (const incomingFinding of incoming) {
    const match = findMatch(incomingFinding, existingFindings);

    if (match === null) {
      // No match → add as new finding
      added.push(incomingFinding);
      continue;
    }

    matchedIds.add(match.id);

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

  // Build merged findings list: existing unmatched + all added
  const unmatchedExisting = existingFindings.filter(f => !matchedIds.has(f.id));
  const mergedFindings = [...unmatchedExisting, ...added];
  const mergedBrief = assembleFindings(mergedFindings, existing.droppedCount);

  // Collect pending questions
  const pendingQuestions: string[] = [];
  for (const section of mergedBrief.sections) {
    for (const field of section.fields) {
      if (field.status === 'to_be_confirmed' || field.status === 'unclear') {
        if (field.question) pendingQuestions.push(field.question);
      }
    }
  }

  return {
    brief: mergedBrief,
    added,
    resolved,
    contradictions,
    pendingQuestions,
  };
}

/** Find the brief field populated by a given finding. */
function findFieldForFinding(brief: AssembledBrief, finding: VerifiedFinding): BriefSection['fields'][0] | undefined {
  for (const section of brief.sections) {
    const field = section.fields.find(f => f.quoteId === finding.id);
    if (field) return field;
  }
  return undefined;
}

/** Check if two quotes overlap or one contains the other. */
function quotesOverlap(a: string, b: string): boolean {
  const normA = a.toLowerCase().replace(/\s+/g, ' ').trim();
  const normB = b.toLowerCase().replace(/\s+/g, ' ').trim();
  if (normA === normB) return true;
  return normA.includes(normB) || normB.includes(normA);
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
    this._allFindings = [...result.report.findings];
    this._unifiedBrief = result.brief;
  }

  get messages(): readonly ThreadMessage[] { return this._messages; }
  get brief(): AssembledBrief { return this._unifiedBrief; }
  get allFindings(): readonly VerifiedFinding[] { return this._allFindings; }

  async addMessage(
    provider: { extractFindings(rawInput: string): Promise<VerifiedFinding[]> },
    text: string,
  ): Promise<ReconciliationResult> {
    // Run the pipeline on the new message alone
    const result = runPipeline(provider, text);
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
