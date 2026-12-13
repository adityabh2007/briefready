/**
 * Deterministic vagueness detector (plan.md §3.3 F3) — no LLM involved.
 *
 * Two parts:
 *  1. A lexicon of subjective words/expressions that create ambiguity.
 *  2. A FIXED scoping checklist of open decisions that must be resolved before
 *     work can start. `Missing` LLM findings are generated against this list
 *     (never against the model's interpretation of client intent).
 *
 * Round 3: domain-scoping profiles layer extra checklist items and vague terms
 * on top of the base set when a message matches a known project type.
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
export interface ScopingChecklistItem {
  key: string;
  category: Category;
  label: string;
  question: string;
}

export const SCOPING_CHECKLIST: ScopingChecklistItem[] = [
  { key: 'page_count', category: 'Deliverables', label: 'Page / screen count', question: 'How many pages (or screens) does this need, and can you list them?' },
  { key: 'content_owner', category: 'Responsibilities', label: 'Content owner', question: 'Who provides the final text/images, and when will they be ready?' },
  { key: 'host_provider', category: 'Constraints', label: 'Hosting / platform', question: 'Where will this be hosted, and is there an existing account we should use?' },
  { key: 'deadline', category: 'DatesAndTimeline', label: 'Deadline', question: 'What is the firm delivery date, and are there intermediate milestones?' },
  { key: 'acceptance_criteria', category: 'Features', label: 'Acceptance criteria', question: 'What does “done” look like? Can you define how you will test each deliverable?' },
  { key: 'budget', category: 'Constraints', label: 'Budget / commercial terms', question: 'What is the budget range or preferred engagement model (fixed quote, retainer, hourly)?' },
  { key: 'revision_rounds', category: 'Constraints', label: 'Revision rounds', question: 'How many rounds of revisions are included in the price, and what counts as a new request?' },
  { key: 'success_metric', category: 'Features', label: 'Success metric', question: 'How will you measure that this worked? (traffic, conversions, sign-ups, …)' },
];

// ── Domain scoping profiles (Round 3) ───────────────────────────────────
// Each profile adds domain-specific checklist items and vague terms that
// generic scoping misses. Profiles compose: base checklist is always present,
// domain extras are layered on top when the domain is detected.

const DOMAIN_SIGNALS: Record<string, { keywords: string[]; name: string }> = {
  web:       { keywords: ['website', 'web app', 'landing page', 'wordpress', 'shopify', 'wix', 'squarespace', 'frontend', 'backend', 'fullstack', 'react', 'vue', 'next.js', 'nextjs', 'cms', 'seo', 'hosting', 'netlify', 'vercel', 'domain name', 'dns', 'ssl'], name: 'Web' },
  mobile:    { keywords: ['ios', 'android', 'iphone', 'app store', 'play store', 'mobile app', 'flutter', 'react native', 'swift', 'kotlin', 'push notification', 'app', 'native app'], name: 'Mobile' },
  ecommerce: { keywords: ['shop', 'ecommerce', 'e-commerce', 'shopify', 'woocommerce', 'magento', 'stripe', 'paypal', 'payment gateway', 'shipping', 'inventory', 'product catalog', 'checkout', 'cart', 'pos'], name: 'E-commerce' },
  brand:     { keywords: ['logo', 'branding', 'brand identity', 'visual identity', 'style guide', 'typography', 'color palette', 'illustration', 'packaging', 'rebrand'], name: 'Brand' },
};

const DOMAIN_CHECKLIST_EXTRA: Record<string, ScopingChecklistItem[]> = {
  web: [
    { key: 'cms', category: 'Features', label: 'CMS needed?', question: 'Does this need a content management system (WordPress, Contentful, etc.)?' },
    { key: 'seo', category: 'Features', label: 'SEO requirements', question: 'Do you have SEO requirements (meta tags, structured data, sitemap, analytics)?' },
    { key: 'browser_support', category: 'Constraints', label: 'Browser / device support', question: 'Which browsers and devices must this support (Chrome, Safari, IE11, etc.)?' },
    { key: 'third_party_integrations', category: 'Features', label: 'Third-party integrations', question: 'Are there any external services to integrate (CRM, email, analytics, payment)?' },
  ],
  mobile: [
    { key: 'platforms', category: 'Deliverables', label: 'Target platforms', question: 'Which platforms: iOS, Android, or both? Do you need a PWA?' },
    { key: 'native_features', category: 'Features', label: 'Native features', question: 'Does this need camera, GPS, push notifications, offline mode, or biometrics?' },
    { key: 'app_store_assets', category: 'Deliverables', label: 'App store listing assets', question: 'Do you need help with App Store / Play Store screenshots and descriptions?' },
  ],
  ecommerce: [
    { key: 'payment_methods', category: 'Features', label: 'Payment methods', question: 'Which payment methods are needed (card, PayPal, BNPL, bank transfer)?' },
    { key: 'shipping', category: 'Features', label: 'Shipping / delivery', question: 'How should shipping work (zones, rates, tracking, digital delivery)?' },
    { key: 'inventory', category: 'Features', label: 'Inventory management', question: 'Do you need stock tracking, variants (size/color), and low-stock alerts?' },
    { key: 'product_catalog_size', category: 'Deliverables', label: 'Catalog size', question: 'How many products / SKUs will the catalog hold initially?' },
  ],
  brand: [
    { key: 'deliverables_brand', category: 'Deliverables', label: 'Brand deliverables needed', question: 'Which assets do you need: logo, color palette, typography, stationery, social templates?' },
    { key: 'existing_assets', category: 'Responsibilities', label: 'Existing brand assets', question: 'Do you have any existing logo, fonts, or brand guidelines to work from?' },
    { key: 'brand_guidelines', category: 'Features', label: 'Brand guidelines document', question: 'Do you need a formal brand guidelines / style guide document?' },
  ],
};

const DOMAIN_LEXICON_EXTRA: Record<string, VagueTerm[]> = {
  web: [
    { term: 'scalable', note: '”Scalable” needs a target — confirm expected traffic, data volume, or user count.' },
    { term: 'responsive', note: '”Responsive” is a baseline — confirm breakpoints, mobile-first vs desktop-first approach.' },
    { term: 'modern stack', note: '”Modern stack” is subjective — list the specific technologies or ask for a recommendation.' },
    { term: 'fast', note: '”Fast” needs a metric — target Lighthouse score, load time, or Core Web Vitals.' },
  ],
  mobile: [
    { term: 'smooth', note: '”Smooth” needs a frame-rate target — confirm 60fps, acceptable loading skeletons, or transition style.' },
    { term: 'intuitive', note: '”Intuitive” is subjective — reference competitor apps or define the core user journey.' },
    { term: 'offline', note: '”Offline” needs scope — which features, how much data, sync strategy?' },
  ],
  ecommerce: [
    { term: 'secure', note: '”Secure” needs specifics — SSL, PCI compliance, GDPR, data retention policy?' },
    { term: 'automated', note: '”Automated” needs boundaries — confirm which workflows (invoicing, shipping, restocking) are automated.' },
    { term: 'user-friendly checkout', note: '”User-friendly checkout” needs definition — guest checkout, saved addresses, express pay?' },
  ],
  brand: [
    { term: 'stand out', note: '”Stand out” is subjective — identify competitors and what makes your brand different.' },
    { term: 'timeless', note: '”Timeless” vs “trendy” are opposites — pick a direction and give reference years/eras.' },
    { term: 'professional', note: '”Professional” needs reference examples — share logos you admire in your sector.' },
  ],
};

export type DomainId = 'generic' | 'web' | 'mobile' | 'ecommerce' | 'brand';

export function detectDomain(text: string): DomainId {
  const lower = text.toLowerCase();
  let best: { id: string; score: number } = { id: 'generic', score: 0 };
  for (const [id, profile] of Object.entries(DOMAIN_SIGNALS)) {
    const score = profile.keywords.filter(kw => lower.includes(kw)).length;
    if (score > best.score) best = { id, score };
  }
  return best.id as DomainId;
}

export function getDomainChecklist(domain: DomainId): ScopingChecklistItem[] {
  const extras = DOMAIN_CHECKLIST_EXTRA[domain] ?? [];
  const seen = new Set(SCOPING_CHECKLIST.map(i => i.key));
  return [...SCOPING_CHECKLIST, ...extras.filter(i => !seen.has(i.key))];
}

export function getDomainLexicon(domain: DomainId): VagueTerm[] {
  if (domain === 'generic') return VAGUE_LEXICON;
  const extras = DOMAIN_LEXICON_EXTRA[domain] ?? [];
  const seen = new Set(VAGUE_LEXICON.map(v => v.term.toLowerCase()));
  return [...VAGUE_LEXICON, ...extras.filter(v => !seen.has(v.term.toLowerCase()))];
}

export function getDomainName(domain: DomainId): string {
  if (domain === 'generic') return 'General';
  return DOMAIN_SIGNALS[domain]?.name ?? 'General';
}

/** Detect domain and return (domainId, mergedChecklist, mergedLexicon). */
export function resolveDomain(
  text: string,
): { domain: DomainId; checklist: ScopingChecklistItem[]; lexicon: VagueTerm[] } {
  const domain = detectDomain(text);
  return {
    domain,
    checklist: getDomainChecklist(domain),
    lexicon: getDomainLexicon(domain),
  };
}

export interface VaguenessHit {
  term: string;
  note: string;
  span: [number, number];
}

/** Scan the normalised source for lexicon terms; returns raw-buffer spans. */
export function detectVagueTerms(norm: string, normToRaw: number[], rawLength: number, lexicon?: VagueTerm[]): VaguenessHit[] {
  const terms = lexicon ?? VAGUE_LEXICON;
  const hits: VaguenessHit[] = [];
  for (const { term, note } of terms) {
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
