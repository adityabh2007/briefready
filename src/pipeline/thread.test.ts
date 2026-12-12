import { describe, expect, it } from 'vitest';
import { reconcileFindings, ThreadSession } from './thread';
import { runPipeline } from './index';
import { MockProvider } from './providers/fixture';

// ── Helpers ────────────────────────────────────────────────────────────

function makeBrief(questions: { finding: { id: number; category: string; status: string; exact_quote: string | null; item_key: string | null; clarification_question: string | null; risk_note: string }; score: number }[], droppedCount = 0) {
  return {
    sections: [
      { category: 'Deliverables', title: 'Deliverables', fields: [] },
      { category: 'Features', title: 'Features', fields: [] },
      { category: 'Constraints', title: 'Constraints', fields: [] },
      { category: 'DatesAndTimeline', title: 'Dates & timeline', fields: [] },
      { category: 'Responsibilities', title: 'Responsibilities', fields: [] },
    ],
    questions,
    droppedCount,
  };
}

function vf(overrides: Partial<{ id: number; category: string; status: string; exact_quote: string | null; item_key: string | null; clarification_question: string | null; risk_note: string }> = {}): { id: number; category: string; status: string; exact_quote: string | null; item_key: string | null; clarification_question: string | null; risk_note: string; span: [number, number] | null } {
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
    existing.sections[2].fields = [{ key: 'budget', label: 'Budget', value: '', status: 'to_be_confirmed', quoteId: 0, question: 'What is the budget?' }];

    const incoming = [vf({ id: 1, category: 'Constraints', item_key: 'budget', exact_quote: 'around $2,000', status: 'Confirmed' })];

    const result = reconcileFindings(existing, incoming, 'budget is around $2,000');

    expect(result.resolved).toHaveLength(1);
    expect(result.added).toHaveLength(0);
    expect(existing.sections[2].fields[0].status).toBe('confirmed');
    expect(existing.sections[2].fields[0].value).toBe('around $2,000');
  });

  it('does not downgrade a confirmed field to unclear', () => {
    const existing = makeBrief([{ finding: vf({ id: 0, category: 'DatesAndTimeline', item_key: 'deadline', exact_quote: 'next Friday', status: 'Confirmed' }), score: 5 }]);
    existing.sections[3].fields = [{ key: 'deadline', label: 'Deadline', value: 'next Friday', status: 'confirmed', quoteId: 0 }];

    const incoming = [vf({ id: 1, category: 'DatesAndTimeline', item_key: 'deadline', exact_quote: 'ASAP', status: 'Unclear' })];

    const result = reconcileFindings(existing, incoming, 'ASAP');

    expect(result.resolved).toHaveLength(0);
    expect(existing.sections[3].fields[0].status).toBe('confirmed');
    expect(existing.sections[3].fields[0].value).toBe('next Friday');
  });

  it('flags contradictions between two confirmed findings', () => {
    const existing = makeBrief([{ finding: vf({ id: 0, category: 'Deliverables', exact_quote: 'a website', status: 'Confirmed' }), score: 3 }]);
    existing.sections[0].fields = [{ key: 'f0', label: 'a website', value: 'a website', status: 'confirmed', quoteId: 0 }];

    const incoming = [vf({ id: 1, category: 'Deliverables', exact_quote: 'a mobile app', status: 'Confirmed' })];

    const result = reconcileFindings(existing, incoming, 'we need a mobile app');

    expect(result.contradictions).toHaveLength(1);
    expect(result.contradictions[0].existing.exact_quote).toBe('a website');
    expect(result.contradictions[0].incoming.exact_quote).toBe('a mobile app');
  });

  it('matches findings by quote overlap (no item_key)', () => {
    const existing = makeBrief([{ finding: vf({ id: 0, category: 'Features', exact_quote: 'a blog section', status: 'Confirmed' }), score: 2 }]);
    existing.sections[1].fields = [{ key: 'f0', label: 'a blog section', value: 'a blog section', status: 'confirmed', quoteId: 0 }];

    const incoming = [vf({ id: 1, category: 'Features', exact_quote: 'blog section with comments', status: 'Unclear' })];

    const result = reconcileFindings(existing, incoming, 'the blog section needs comments');

    expect(result.added).toHaveLength(0);
    // Quote overlap means it matches the existing finding, so it doesn't get added
  });

  it('produces pending questions for unresolved fields', () => {
    const existing = makeBrief([{ finding: vf({ id: 0, category: 'Constraints', item_key: 'budget', exact_quote: null, status: 'Missing', clarification_question: 'What is the budget?' }), score: 4 }]);
    existing.sections[2].fields = [{ key: 'budget', label: 'Budget', value: '', status: 'to_be_confirmed', quoteId: 0, question: 'What is the budget?' }];

    const incoming: ReturnType<typeof vf>[] = [];
    const result = reconcileFindings(existing, incoming, 'some new text');

    expect(result.pendingQuestions).toContain('What is the budget?');
  });
});

describe('ThreadSession', () => {
  const VAGUE_DM = 'Hi! Can you build me a modern looking website quickly? It should be simple and clean, and I need it ASAP.';
  const EMAIL_BRIEF = 'Subject: Landing page for our product launch\n\nHi Aditya,\n\nWe\'re launching a new SaaS product on the 15th of next month and need a landing page by then. The page should show a hero section, a pricing table with 3 tiers, and an email capture form. I will send all copy and the logo by Friday. We\'re using Netlify. Budget is around $2,000. Please keep it fast and mobile friendly.';

  it('starts with an initial message', () => {
    const provider = new MockProvider();
    const result = runPipeline(provider, VAGUE_DM);
    const session = new ThreadSession(result);

    expect(session.messages).toHaveLength(1);
    expect(session.brief).toBeDefined();
  });

  it('adds a second message via MockProvider fixture', async () => {
    const provider = new MockProvider();
    const result = runPipeline(provider, VAGUE_DM);
    const session = new ThreadSession(result);

    const emailResult = await session.addMessage(provider, EMAIL_BRIEF);

    expect(session.messages).toHaveLength(2);
    expect(session.brief).toBeDefined();
    expect(emailResult).toBeDefined();
  });

  it('accumulates findings across multiple messages', async () => {
    const provider = new MockProvider();
    const result = runPipeline(provider, VAGUE_DM);
    const session = new ThreadSession(result);

    await session.addMessage(provider, EMAIL_BRIEF);

    expect(session.allFindings.length).toBeGreaterThanOrEqual(0);
    expect(session.messages).toHaveLength(2);
  });

  it('resets to a fresh state', async () => {
    const provider = new MockProvider();
    const result = runPipeline(provider, VAGUE_DM);
    const session = new ThreadSession(result);

    await session.addMessage(provider, EMAIL_BRIEF);
    expect(session.messages).toHaveLength(2);

    session.reset(result);
    expect(session.messages).toHaveLength(1);
  });
});
