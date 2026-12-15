/**
 * Default provider (plan.md Phase 2): returns canned findings so the whole app
 * works with no API key, no network, and no nondeterminism. Each fixture pairs
 * an input text with its expected findings; inputs that don't match a fixture
 * fall back to a generic, honest "no context" response.
 */
import type { FindingProvider, LlmFinding, ProviderOptions } from '../types';

/** A canned client reply to one of a fixture's open questions. */
export interface FixtureReply {
  label: string;
  input: string;
  findings: LlmFinding[];
}

export interface Fixture {
  id: string;
  label: string;
  input: string;
  findings: LlmFinding[];
  /** Bundled follow-up replies (thread demo, works offline). */
  replies?: FixtureReply[];
}

export const FIXTURES: Fixture[] = [
  {
    id: 'vague-oneliner',
    label: 'Vague one-line DM',
    input: 'Hi! Can you build me a modern looking website quickly? It should be simple and clean, and I need it ASAP.',
    findings: [
      {
        category: 'Deliverables',
        status: 'Confirmed',
        exact_quote: 'website',
        risk_note: 'A website is the deliverable; page count is not stated.',
        clarification_question: 'How many pages does the website need, and can you list them?',
        item_key: null,
      },
      {
        category: 'Features',
        status: 'Unclear',
        exact_quote: 'modern looking',
        risk_note: '“Modern” is subjective — no design reference was given.',
        clarification_question: 'Can you share 1–2 reference sites you like the look of?',
        item_key: null,
      },
      {
        category: 'Constraints',
        status: 'Unclear',
        exact_quote: 'simple',
        risk_note: '“Simple” hides scope — feature set is undefined.',
        clarification_question: 'Which features must be in the first version, and which can wait?',
        item_key: null,
      },
      {
        category: 'DatesAndTimeline',
        status: 'Unclear',
        exact_quote: 'quickly',
        risk_note: 'No firm date; schedule risk if “quickly” and “ASAP” mean different things.',
        clarification_question: 'What is the exact deadline, and is there a launch event tied to it?',
        item_key: null,
      },
      {
        category: 'DatesAndTimeline',
        status: 'Missing',
        exact_quote: null,
        risk_note: 'No deadline stated anywhere in the message.',
        clarification_question: 'What is the firm delivery date, and are there intermediate milestones?',
        item_key: 'deadline',
      },
      {
        category: 'Constraints',
        status: 'Missing',
        exact_quote: null,
        risk_note: 'No budget or commercial terms mentioned — blocks pricing.',
        clarification_question: 'What is the budget range or preferred engagement model (fixed quote, retainer, hourly)?',
        item_key: 'budget',
      },
      {
        category: 'Responsibilities',
        status: 'Missing',
        exact_quote: null,
        risk_note: 'It is not stated who supplies content (text, images, logos).',
        clarification_question: 'Who provides the final text/images, and when will they be ready?',
        item_key: 'content_owner',
      },
      {
        category: 'Features',
        status: 'Missing',
        exact_quote: null,
        risk_note: 'No acceptance criteria defined — “done” is unmeasurable.',
        clarification_question: 'What does “done” look like? Can you define how you will test each deliverable?',
        item_key: 'acceptance_criteria',
      },
    ],
  },
  {
    id: 'email-brief',
    label: 'Email brief snippet',
    input:
      "Subject: Landing page for our product launch\n\nHi Aditya,\n\nWe're launching a new SaaS product on the 15th of next month and need a landing page by then. The page should show a hero section, a pricing table with 3 tiers, and an email capture form. I will send all copy and the logo by Friday. We're using Netlify. Budget is around $2,000. Please keep it fast and mobile friendly.",
    findings: [
      {
        category: 'Deliverables',
        status: 'Confirmed',
        exact_quote: 'need a landing page',
        risk_note: 'Landing page is the deliverable.',
        clarification_question: null,
        item_key: null,
      },
      {
        category: 'Features',
        status: 'Confirmed',
        exact_quote: 'a hero section, a pricing table with 3 tiers, and an email capture form',
        risk_note: 'Feature set is explicitly listed.',
        clarification_question: null,
        item_key: null,
      },
      {
        category: 'DatesAndTimeline',
        status: 'Confirmed',
        exact_quote: 'launching a new SaaS product on the 15th of next month',
        risk_note: 'Launch date is stated; build deadline is “by then”.',
        clarification_question: null,
        item_key: null,
      },
      {
        category: 'Responsibilities',
        status: 'Confirmed',
        exact_quote: 'I will send all copy and the logo by Friday',
        risk_note: 'Client owns copy/logo, due Friday — schedule risk if it slips.',
        clarification_question: null,
        item_key: null,
      },
      {
        category: 'Constraints',
        status: 'Confirmed',
        exact_quote: "We're using Netlify",
        risk_note: 'Hosting platform is fixed: Netlify.',
        clarification_question: null,
        item_key: 'host_provider',
      },
      {
        category: 'Constraints',
        status: 'Unclear',
        exact_quote: 'around $2,000',
        risk_note: '“Around” makes the budget soft — confirm it is a firm ceiling.',
        clarification_question: 'Is $2,000 a firm ceiling, and what happens to scope if we go over it?',
        item_key: null,
      },
      {
        category: 'Features',
        status: 'Unclear',
        exact_quote: 'keep it fast',
        risk_note: '“Fast” has no metric — decide a target (e.g. Lighthouse score).',
        clarification_question: 'What performance target do you have in mind (e.g. Lighthouse ≥ 90)?',
        item_key: null,
      },
      {
        category: 'Constraints',
        status: 'Missing',
        exact_quote: null,
        risk_note: 'Revision rounds are not mentioned — open decision.',
        clarification_question: 'How many rounds of revisions are included in the price, and what counts as a new request?',
        item_key: 'revision_rounds',
      },
    ],
    // Bundled follow-up: an offline-safe client reply that the thread feature
    // can consolidate. It confirms the soft budget (resolving "around $2,000")
    // and adds a new feature request (a blog with comments).
    replies: [
      {
        label: 'Firm budget + add blog',
        input:
          'To be clear: $2,000 is a firm ceiling, so please hold scope to it. Also, please add a blog with comments.',
        findings: [
          {
            category: 'Constraints',
            status: 'Confirmed',
            exact_quote: '$2,000 is a firm ceiling',
            risk_note: 'Budget is now a firm ceiling; scope is capped at $2,000.',
            clarification_question: null,
            item_key: 'budget',
          },
          {
            category: 'Features',
            status: 'Unclear',
            exact_quote: 'add a blog with comments',
            risk_note: 'New feature added in a follow-up: blog with comment support — scope unclear.',
            clarification_question: 'How many blog posts at launch, and who writes and moderates the comments?',
            item_key: null,
          },
        ],
      },
    ],
  },
  {
    id: 'contradictory',
    label: 'Self-contradicting email',
    input:
      "Hi, we need a big new marketing site with 12+ pages including blogs, a shop, and a booking system, and we'd love it to be super simple and basic so we can manage it ourselves easily. Also we want it launched next week. Thanks!",
    findings: [
      {
        category: 'Deliverables',
        status: 'Confirmed',
        exact_quote: '12+ pages including blogs, a shop, and a booking system',
        risk_note: 'Feature set is named but large.',
        clarification_question: null,
        item_key: null,
      },
      {
        category: 'Constraints',
        status: 'Unclear',
        exact_quote: 'super simple and basic so we can manage it ourselves easily',
        risk_note: 'Contradicts a 12+ page site with shop + booking — “simple to manage” vs “big and complex”.',
        clarification_question: 'Which matters more: the full feature set, or self-management simplicity? Should some features be cut?',
        item_key: null,
      },
      {
        category: 'DatesAndTimeline',
        status: 'Unclear',
        exact_quote: 'launched next week',
        risk_note: '“Next week” is a relative date — confirm the exact day and scope trade-off.',
        clarification_question: 'Which exact date is “next week”, and if it slips, which features move to phase 2?',
        item_key: null,
      },
      {
        category: 'Constraints',
        status: 'Missing',
        exact_quote: null,
        risk_note: 'No budget mentioned for a large multi-feature build.',
        clarification_question: 'What is the budget range or preferred engagement model?',
        item_key: 'budget',
      },
    ],
  },
  {
    id: 'near-empty',
    label: 'Near-empty message',
    input: 'Hi',
    findings: [],
  },
];

/** Normalise for comparison: collapse whitespace. */
function normText(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

/**
 * Bundled replies that a given client message supports (for the offline thread
 * demo). Empty for fixtures without replies.
 */
export function repliesForInput(rawInput: string): FixtureReply[] {
  const norm = normText(rawInput);
  const fixture = FIXTURES.find((f) => normText(f.input) === norm);
  return fixture?.replies ?? [];
}

export class MockProvider implements FindingProvider {
  readonly name = 'MockProvider (fixtures, offline)';

  extractFindings(rawInput: string, _opts?: ProviderOptions): Promise<LlmFinding[]> {
    const norm = normText(rawInput);
    // A fixture's first message OR one of its bundled replies is a known input.
    const match = FIXTURES.find((f) => {
      if (normText(f.input) === norm) return true;
      return (f.replies ?? []).some((r) => normText(r.input) === norm);
    });
    // Known demo inputs return their canned findings. Anything else is honest:
    // in Sample mode there's no model, so arbitrary text can't be analysed —
    // the UI offers LLM for that.
    if (!match) throw new Error('Sample demo supports bundled examples only. Select LLM to analyse your own message.');
    return Promise.resolve(match.findings);
  }
}
