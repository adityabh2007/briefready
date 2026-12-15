/**
 * End-to-end pipeline orchestrator (plan.md §3.1, Figure 2):
 *
 *   InputLayer ─▶ Preprocessing ─▶ LLMExtraction ─▶ Guardrail ─▶ Assembler ─▶ (UI)
 *
 * `runPipeline` is the only entry point the UI uses; it guarantees that the UI
 * renders Assembler output only (invariant 2) and that every highlight maps to
 * the immutable source buffer (invariant 3).
 */
import { assembleFindings, renderClientMessage } from './assembler';
import { runGuardrail } from './guardrail';
import type {
  AssembledBrief,
  FindingProvider,
  GuardrailReport,
  ProviderOptions,
} from './types';
import { resolveDomain } from './vagueness';
import { SourceBuffer } from './sourceBuffer';
import type { VaguenessHit } from './vagueness';

export { assembleFindings, renderClientMessage, rankQuestions } from './assembler';
export { runGuardrail } from './guardrail';
export { MockProvider, FIXTURES, repliesForInput } from './providers/fixture';
export type { Fixture, FixtureReply } from './providers/fixture';
export { LlmProvider } from './providers/llm';
export { SourceBuffer } from './sourceBuffer';
export { VAGUE_LEXICON, SCOPING_CHECKLIST, detectVagueTerms, resolveDomain, getDomainName, getDomainChecklist, getDomainLexicon } from './vagueness';
export type { VaguenessHit, DomainId } from './vagueness';
export { ThreadSession, reconcileFindings } from './thread';
export type { ReconciliationResult, ThreadMessage } from './thread';
export type {
  AssembledBrief,
  BriefField,
  BriefSection,
  Category,
  FindingProvider,
  FindingStatus,
  GuardrailReport,
  LlmFinding,
  ProviderOptions,
  RankedQuestion,
  VerifiedFinding,
} from './types';

export interface PipelineResult {
  /** The raw source text (frozen; the only thing ever displayed in the left pane). */
  source: string;
  /** Normalised source + offset map used by the UI for quote pinning. */
  sourceBuffer: SourceBuffer;
  /** Deterministic vagueness hits on the source (highlighting for the left pane). */
  vagueHits: VaguenessHit[];
  /** Guardrail output; `report.noContext` means the input was blocked. */
  report: GuardrailReport;
  /** Assembled brief + ranked questions, ready for the UI. */
  brief: AssembledBrief;
  /** Pre-rendered client message (copy-to-clipboard). */
  clientMessage: string;
  /** Domain detected from the input text. */
  domain: string;
}

export async function runPipeline(
  provider: FindingProvider,
  rawInput: string,
  opts?: ProviderOptions,
): Promise<PipelineResult> {
  // Resolve domain profile before running the pipeline.
  const { domain, checklist: domainChecklist, lexicon: domainLexicon } = resolveDomain(rawInput);

  // 1–2. Input layer + preprocessing: freeze the buffer, warn on truncation.
  const sourceBuffer = new SourceBuffer(rawInput, domainLexicon);
  sourceBuffer.validateInput();
  if ([...rawInput].some(char => char.charCodeAt(0) > 127)) opts?.onWarning?.('English-first analysis: review non-English text carefully.');
  const budgetWarning = sourceBuffer.tokenBudgetWarning();
  if (budgetWarning) opts?.onWarning?.(budgetWarning);

  // 3. LLM extraction (MockProvider by default — works fully offline).
  const rawFindings = sourceBuffer.hasContext() ? await provider.extractFindings(rawInput, opts) : [];

  // 4. Guardrail: drop unsupported / unverifiable entries.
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
  // 5. Assembler: brief sections, defaults, ranked questions.
  const brief = assembleFindings(report.findings, report.droppedCount);

  // 6. Brief studio input: the client message + deterministic vague-term spans.
  const vagueHits = sourceBuffer.vagueHits();

  return {
    source: rawInput,
    sourceBuffer,
    vagueHits,
    report,
    brief,
    clientMessage: report.noContext ? '' : renderClientMessage(brief),
    domain,
  };
}

/**
 * Convenience for the no-context block (feature F6): a very short or empty
 * paste is blocked before any API call, with a message asking for context.
 */
export function noContextMessage(): string {
  return 'That message has too little context to extract scope from. Paste a longer client request — a few sentences of what they actually need.';
}
