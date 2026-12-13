/** Shared data contracts for the BriefReady pipeline (see plan.md §3). */

export type Category =
  | 'Deliverables'
  | 'Features'
  | 'Constraints'
  | 'DatesAndTimeline'
  | 'Responsibilities';

export type FindingStatus = 'Confirmed' | 'Unclear' | 'Missing';

/** What the LLM provider returns for a single requirement. */
export interface LlmFinding {
  category: Category;
  status: FindingStatus;
  /**
   * Word-for-word span of the client message.
   * `null` is allowed only when `status === 'Missing'` (fixed-checklist items,
   * never quoted by design). The guardrail rejects any non-null quote that
   * cannot be found in the source text.
   */
  exact_quote: string | null;
  /** One line on why this matters for the timeline or deliverables. */
  risk_note: string;
  /** Question to send the client; required for Missing/Unclear, null for Confirmed. */
  clarification_question: string | null;
  /**
   * For findings addressing a fixed checklist decision: the key of the fixed scoping-checklist item
   * this row was generated against (one of `SCOPING_CHECKLIST`). Null when no checklist decision applies.
   * This keeps Missing generation anchored to the checklist, not model intent.
   */
  item_key: string | null;
}

/** A finding after the deterministic guardrail has run. */
export interface VerifiedFinding extends LlmFinding {
  /** Stable index within the verified report — used by the UI for quote pinning. */
  id: number;
  /** Span in the raw source buffer, when the quote verified (never for Missing). */
  span: [number, number] | null;
}

export interface GuardrailReport {
  findings: VerifiedFinding[];
  droppedCount: number;
  /** True when the input had no extractable context and processing was skipped. */
  noContext: boolean;
}

export type BriefFieldStatus = 'confirmed' | 'unclear' | 'to_be_confirmed';

export interface BriefField {
  key: string;
  label: string;
  value: string;
  status: BriefFieldStatus;
  /** Which verified finding filled this field (null for defaults). */
  quoteId: number | null;
  /** Checklist item key this field represents, when it is a fixed checklist slot. */
  item_key: string | null;
  question?: string;
}

export interface BriefSection {
  category: Category;
  title: string;
  fields: BriefField[];
}

/** A clarification question ranked for the client message. */
export interface RankedQuestion {
  id: number;
  finding: VerifiedFinding;
  score: number;
}

export interface AssembledBrief {
  sections: BriefSection[];
  questions: RankedQuestion[];
  droppedCount: number;
}

export interface ProviderOptions {
  /** Called with a 0–1 progress fraction when the input would be truncated. */
  onWarning?: (message: string) => void;
}

/**
 * The single seam between UI and model. Implementations: MockProvider
 * (default, offline) and LlmProvider (via the hosted API).
 * Round 3 can add providers without touching the rest of the pipeline.
 */
export interface FindingProvider {
  name: string;
  extractFindings(rawInput: string, opts?: ProviderOptions): Promise<LlmFinding[]>;
}
