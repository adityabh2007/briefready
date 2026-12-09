import { describe, expect, it } from 'vitest';
import { assembleFindings, rankQuestions, renderClientMessage } from './assembler';
import type { VerifiedFinding } from './types';

const findings: VerifiedFinding[] = [
  {
    id: 0,
    category: 'DatesAndTimeline',
    status: 'Missing',
    exact_quote: null,
    risk_note: 'No deadline stated',
    clarification_question: 'What is the firm delivery date?',
    item_key: 'deadline',
    span: null,
  },
  {
    id: 1,
    category: 'Features',
    status: 'Unclear',
    exact_quote: 'modern looking',
    risk_note: 'Subjective design',
    clarification_question: 'What does “modern” mean to you?',
    item_key: null,
    span: [4, 18],
  },
  {
    id: 2,
    category: 'Deliverables',
    status: 'Confirmed',
    exact_quote: 'website',
    risk_note: 'A website is the deliverable',
    clarification_question: null,
    item_key: null,
    span: [10, 17],
  },
];

describe('assembler', () => {
  it('ranks Missing + schedule questions above Confirmed items', () => {
    const ranked = rankQuestions(findings);
    expect(ranked.length).toBe(2); // Confirmed items are not questions
    expect(ranked[0].finding.status).toBe('Missing');
    expect(ranked[0].finding.category).toBe('DatesAndTimeline');
    expect(ranked[1].finding.status).toBe('Unclear');
  });

  it('defaults open brief fields to to_be_confirmed and fills confirmed facts', () => {
    const brief = assembleFindings(findings, 0);
    const features = brief.sections.find((s) => s.category === 'Features');
    expect(features?.fields[0].status).toBe('unclear');
    const deliverables = brief.sections.find((s) => s.category === 'Deliverables');
    expect(deliverables?.fields[0].status).toBe('confirmed');
    const dates = brief.sections.find((s) => s.category === 'DatesAndTimeline');
    expect(dates?.fields[0].status).toBe('to_be_confirmed');
  });

  it('renders a numbered client message from ranked questions only', () => {
    const msg = renderClientMessage(assembleFindings(findings, 0));
    expect(msg).toContain('1.');
    expect(msg).toContain('What is the firm delivery date?');
    expect(msg).not.toContain('A website is the deliverable'); // confirmed items excluded
  });

  it('applies the deterministic dimension weighting (schedule > features)', () => {
    const a = rankQuestions(findings);
    const scheduleScore = a.find((q) => q.finding.category === 'DatesAndTimeline')?.score;
    const featureScore = a.find((q) => q.finding.category === 'Features')?.score;
    expect(scheduleScore).toBeGreaterThan(featureScore!);
  });
});
