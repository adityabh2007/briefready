import { describe, expect, it } from 'vitest';
import { reconcileFindings, ThreadSession, type PipelineResult } from './thread';
import type { AssembledBrief, BriefField, Category, FindingStatus, VerifiedFinding } from './types';
import { SourceBuffer } from './sourceBuffer';
import { MockProvider } from './providers/fixture';
import { runGuardrail } from './guardrail';
import { assembleFindings, renderClientMessage } from './assembler';

// ── Helpers ────────────────────────────────────────────────────────────

function makeBrief(
  questions: { finding: VerifiedFinding; score: number }[],
  droppedCount = 0,
): AssembledBrief {
  return {
    sections: [
      { category: 'Deliverables' as const, title: 'Deliverables', fields: [] as BriefField[] },
      { category: 'Features' as const, title: 'Features', fields: [] as BriefField[] },
      { category: 'Constraints' as const, title: 'Constraints', fields: [] as BriefField[] },
      { category: 'DatesAndTimeline' as const, title: 'Dates & timeline', fields: [] as BriefField[] },
      { category: 'Responsibilities' as const, title: 'Responsibilities', fields: [] as BriefField[] },
    ],
    questions: questions.map((q, i) => ({ id: i + 1, ...q })),
    droppedCount,
  };
}

function vf(overrides: Partial<{ id: number; category: Category; status: FindingStatus; exact_quote: string | null; item_key: string | null; clarification_question: string | null; risk_note: string }> = {}): { id: number; category: Category; status: FindingStatus; exact_quote: string | null; item_key: string | null; clarification_question: string | null; risk_note: string; span: [number, number] | null } {
  return {
    id: overrides.id ?? 0,
    category: overrides.category ?? 'Deliverables',
    status: overrides.status ?? 'Confirmed',
    exact_quote: overrides.exact_quote ?? null,
    item_key: overrides.item_key ?? null,
    clarification_question: overrides.clarification_question ?? null,
    risk_note: overrides.risk_note ?? '',
    span: overrides.exact_quote ? [0, overrides.exact_quote.length] : null,
  };
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('reconcileFindings', () => {
  it('adds new findings with no match', () => {
    const existing = makeBrief([{ finding: vf({ id: 0, category: 'Deliverables', item_key: 'page_count' }), score: 3 }]);
    const incoming = [vf({ id: 1, category: 'Features', exact_quote: 'a blog', item_key: null })];

    const result = reconcileFindings(existing, incoming, 'some text');

    expect(result.added).toHaveLength(1);
    expect(result.added[0].category).toBe('Features');
    expect(result.resolved).toHaveLength(0);
    expect(result.contradictions).toHaveLength(0);
  });

  it('resolves a to_be_confirmed field when a Confirmed finding matches by item_key', () => {
    const existing = makeBrief([{ finding: vf({ id: 0, category: 'Constraints', item_key: 'budget', exact_quote: null, status: 'Missing' }), score: 4 }]);
    existing.sections[2].fields = [{ key: 'budget', label: 'Budget', value: '', status: 'to_be_confirmed', quoteId: 0, item_key: 'budget', question: 'What is the budget?' }];

    const incoming = [vf({ id: 1, category: 'Constraints', item_key: 'budget', exact_quote: 'around $2,000', status: 'Confirmed' })];

    const result = reconcileFindings(existing, incoming, 'budget is around $2,000');

    expect(result.resolved).toHaveLength(1);
    expect(result.added).toHaveLength(0);
    expect(existing.sections[2].fields[0].status).toBe('confirmed');
    expect(existing.sections[2].fields[0].value).toBe('around $2,000');
  });

  it('does not downgrade a confirmed field to unclear', () => {
    const existing = makeBrief([{ finding: vf({ id: 0, category: 'DatesAndTimeline', item_key: 'deadline', exact_quote: 'next Friday', status: 'Confirmed' }), score: 5 }]);
    existing.sections[3].fields = [{ key: 'deadline', label: 'Deadline', value: 'next Friday', status: 'confirmed', quoteId: 0, item_key: null }];

    const incoming = [vf({ id: 1, category: 'DatesAndTimeline', item_key: 'deadline', exact_quote: 'ASAP', status: 'Unclear' })];

    const result = reconcileFindings(existing, incoming, 'ASAP');

    expect(result.resolved).toHaveLength(0);
    expect(existing.sections[3].fields[0].status).toBe('confirmed');
    expect(existing.sections[3].fields[0].value).toBe('next Friday');
  });

  it('flags contradictions between two confirmed findings', () => {
    const existing = makeBrief([{ finding: vf({ id: 0, category: 'Deliverables', exact_quote: 'a website', status: 'Confirmed' }), score: 3 }]);
    existing.sections[0].fields = [{ key: 'f0', label: 'a website', value: 'a website', status: 'confirmed', quoteId: 0, item_key: null }];

    const incoming = [vf({ id: 1, category: 'Deliverables', exact_quote: 'a mobile app', status: 'Confirmed' })];

    const result = reconcileFindings(existing, incoming, 'we need a mobile app');

    expect(result.contradictions).toHaveLength(1);
    expect(result.contradictions[0].existing.exact_quote).toBe('a website');
    expect(result.contradictions[0].incoming.exact_quote).toBe('a mobile app');
  });

  it('matches findings by quote overlap (no item_key)', () => {
    const existing = makeBrief([{ finding: vf({ id: 0, category: 'Features', exact_quote: 'a blog section', status: 'Confirmed' }), score: 2 }]);
    existing.sections[1].fields = [{ key: 'f0', label: 'a blog section', value: 'a blog section', status: 'confirmed', quoteId: 0, item_key: null }];

    const incoming = [vf({ id: 1, category: 'Features', exact_quote: 'blog section with comments', status: 'Unclear' })];

    const result = reconcileFindings(existing, incoming, 'the blog section needs comments');

    expect(result.added).toHaveLength(0);
  });

  it('produces pending questions for unresolved fields', () => {
    const existing = makeBrief([{ finding: vf({ id: 0, category: 'Constraints', item_key: 'budget', exact_quote: null, status: 'Missing', clarification_question: 'What is the budget?' }), score: 4 }]);
    existing.sections[2].fields = [{ key: 'budget', label: 'Budget', value: '', status: 'to_be_confirmed', quoteId: 0, item_key: 'budget', question: 'What is the budget?' }];

    const incoming: ReturnType<typeof vf>[] = [];
    const result = reconcileFindings(existing, incoming, 'some new text');

    expect(result.pendingQuestions).toContain('What is the budget?');
  });
});

describe('ThreadSession', () => {
  const VAGUE_DM = 'Hi! Can you build me a modern looking website quickly? It should be simple and clean, and I need it ASAP.';
  const EMAIL_BRIEF = 'Subject: Landing page for our product launch\n\nHi Aditya,\n\nWe\'re launching a new SaaS product on the 15th of next month and need a landing page by then. The page should show a hero section, a pricing table with 3 tiers, and an email capture form. I will send all copy and the logo by Friday. We\'re using Netlify. Budget is around $2,000. Please keep it fast and mobile friendly.';

  async function buildResult(text: string): Promise<PipelineResult> {
    const provider = new MockProvider();
    const sourceBuffer = new SourceBuffer(text);
    sourceBuffer.validateInput();
    const rawFindings = sourceBuffer.hasContext()
      ? await provider.extractFindings(text)
      : [];
    const verified = rawFindings.map((f, i) => ({ ...f, id: i } as any));
    const report = runGuardrail(sourceBuffer, verified as any);
    if (!report.noContext) {
      const checklistKeys = ['page_count', 'content_owner', 'host_provider', 'deadline', 'acceptance_criteria', 'budget', 'revision_rounds', 'success_metric'];
      for (const key of checklistKeys) {
        if (report.findings.some((f: any) => f.item_key === key)) continue;
        const item = { page_count: { category: 'Deliverables', label: 'Page / screen count', question: 'How many pages does this need?' }, content_owner: { category: 'Responsibilities', label: 'Content owner', question: 'Who provides the content?' }, host_provider: { category: 'Constraints', label: 'Hosting / platform', question: 'Where will this be hosted?' }, deadline: { category: 'DatesAndTimeline', label: 'Deadline', question: 'What is the firm delivery date?' }, acceptance_criteria: { category: 'Features', label: 'Acceptance criteria', question: 'What does "done" look like?' }, budget: { category: 'Constraints', label: 'Budget', question: 'What is the budget range?' }, revision_rounds: { category: 'Constraints', label: 'Revision rounds', question: 'How many revision rounds are included?' }, success_metric: { category: 'Features', label: 'Success metric', question: 'How will you measure success?' } }[key] as any;
        report.findings.push({
          id: report.findings.length, category: item.category, status: 'Missing',
          exact_quote: null, span: null, item_key: key,
          risk_note: item.label + ': not verified; please confirm',
          clarification_question: item.question,
        } as any);
      }
    }
    const brief = assembleFindings(report.findings, report.droppedCount);
    return {
      source: text,
      sourceBuffer,
      vagueHits: sourceBuffer.vagueHits(),
      report,
      brief,
      clientMessage: report.noContext ? '' : renderClientMessage(brief),
      domain: 'generic',
    };
  }

  it('starts with an initial message', async () => {
    const result = await buildResult(VAGUE_DM);
    const session = new ThreadSession(result);
    expect(session.messages).toHaveLength(1);
    expect(session.brief).toBeDefined();
  });

  it('adds a second message and returns reconciliation', async () => {
    const initial = await buildResult(VAGUE_DM);
    const session = new ThreadSession(initial);

    const provider = new MockProvider();
    const emailResult = await session.addMessage(provider, EMAIL_BRIEF);

    expect(session.messages).toHaveLength(2);
    expect(session.brief).toBeDefined();
    expect(emailResult).toBeDefined();
  });

  it('accumulates findings across multiple messages', async () => {
    const initial = await buildResult(VAGUE_DM);
    const session = new ThreadSession(initial);

    const provider = new MockProvider();
    await session.addMessage(provider, EMAIL_BRIEF);

    expect(session.messages).toHaveLength(2);
  });

  it('resets to a fresh state', async () => {
    const initial = await buildResult(VAGUE_DM);
    const session = new ThreadSession(initial);

    const provider = new MockProvider();
    await session.addMessage(provider, EMAIL_BRIEF);
    expect(session.messages).toHaveLength(2);

    session.reset(initial);
    expect(session.messages).toHaveLength(1);
    expect(session.brief).toBe(initial.brief);
  });

  it('resolves an unresolved field when client answers in a follow-up', async () => {
    const initial = await buildResult(VAGUE_DM);
    const session = new ThreadSession(initial);

    // Send a follow-up with explicit host info (email brief has "We are using Netlify" as Confirmed)
    const provider = new MockProvider();
    const result = await session.addMessage(provider, EMAIL_BRIEF);

    // host_provider should now be resolved from to_be_confirmed → confirmed
    const resolvedSection = session.brief.sections.find(s => s.category === 'Constraints');
    const resolvedHost = resolvedSection?.fields.find(f => f.item_key === 'host_provider');
    expect(resolvedHost?.status).toBe('confirmed');
    expect(result.resolved.length).toBeGreaterThan(0);
  });

  it('keeps a confirmed field unchanged when client sends a weaker follow-up', async () => {
    const initial = await buildResult(EMAIL_BRIEF);
    const session = new ThreadSession(initial);

    const provider = new MockProvider();
    await session.addMessage(provider, VAGUE_DM);

    // Deliverables should remain confirmed
    const delSection = session.brief.sections.find(s => s.category === 'Deliverables');
    const confirmedFields = delSection?.fields.filter(f => f.status === 'confirmed');
    expect(confirmedFields?.length).toBeGreaterThan(0);
  });
});
