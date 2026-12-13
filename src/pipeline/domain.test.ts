import { describe, expect, it } from 'vitest';
import {
  detectDomain,
  getDomainChecklist,
  getDomainLexicon,
  getDomainName,
  resolveDomain,
  VAGUE_LEXICON,
  SCOPING_CHECKLIST,
} from './vagueness';

describe('detectDomain', () => {
  it('returns web for website/landing page inputs', () => {
    expect(detectDomain('We need a new website with a landing page and SEO.')).toBe('web');
  });

  it('returns mobile for iOS/Android inputs', () => {
    expect(detectDomain('Build an iOS app for the App Store with push notifications.')).toBe('mobile');
  });

  it('returns ecommerce for shop/payment inputs', () => {
    expect(detectDomain('We need an ecommerce shop with Stripe payments and shipping.')).toBe('ecommerce');
  });

  it('returns brand for logo/branding inputs', () => {
    expect(detectDomain('We need a new logo and brand identity with a style guide.')).toBe('brand');
  });

  it('returns generic for inputs with no domain signal', () => {
    expect(detectDomain('Hi, can you help me build something?')).toBe('generic');
  });

  it('picks the domain with the most keyword hits', () => {
    // "shopify website" hits both ecommerce and web, but web has more keywords
    const result = detectDomain('Build a Shopify website with a custom storefront.');
    expect(result).toBe('web');
  });
});

describe('getDomainChecklist', () => {
  it('returns base checklist for generic domain', () => {
    const items = getDomainChecklist('generic');
    expect(items.length).toBe(SCOPING_CHECKLIST.length);
  });

  it('adds domain-specific items for web', () => {
    const items = getDomainChecklist('web');
    const keys = items.map(i => i.key);
    // Base items present
    expect(keys).toContain('budget');
    expect(keys).toContain('deadline');
    // Web-specific items added
    expect(keys).toContain('cms');
    expect(keys).toContain('seo');
    expect(keys).toContain('browser_support');
    expect(keys).toContain('third_party_integrations');
    // No duplicates
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('adds domain-specific items for mobile', () => {
    const items = getDomainChecklist('mobile');
    const keys = items.map(i => i.key);
    expect(keys).toContain('platforms');
    expect(keys).toContain('native_features');
    expect(keys).toContain('app_store_assets');
  });

  it('adds domain-specific items for ecommerce', () => {
    const items = getDomainChecklist('ecommerce');
    const keys = items.map(i => i.key);
    expect(keys).toContain('payment_methods');
    expect(keys).toContain('shipping');
    expect(keys).toContain('inventory');
    expect(keys).toContain('product_catalog_size');
  });

  it('adds domain-specific items for brand', () => {
    const items = getDomainChecklist('brand');
    const keys = items.map(i => i.key);
    expect(keys).toContain('deliverables_brand');
    expect(keys).toContain('existing_assets');
    expect(keys).toContain('brand_guidelines');
  });
});

describe('getDomainLexicon', () => {
  it('returns base lexicon for generic', () => {
    expect(getDomainLexicon('generic')).toEqual(VAGUE_LEXICON);
  });

  it('extends lexicon for web domain', () => {
    const lexicon = getDomainLexicon('web');
    const terms = lexicon.map(v => v.term);
    // Base terms present
    expect(terms).toContain('modern');
    expect(terms).toContain('fast');
    // Web-specific terms added
    expect(terms).toContain('scalable');
    expect(terms).toContain('responsive');
    expect(terms).toContain('modern stack');
    // No duplicates
    expect(new Set(terms).size).toBe(terms.length);
  });

  it('extends lexicon for mobile domain', () => {
    const lexicon = getDomainLexicon('mobile');
    const terms = lexicon.map(v => v.term);
    expect(terms).toContain('smooth');
    expect(terms).toContain('intuitive');
    expect(terms).toContain('offline');
  });

  it('extends lexicon for ecommerce domain', () => {
    const lexicon = getDomainLexicon('ecommerce');
    const terms = lexicon.map(v => v.term);
    expect(terms).toContain('secure');
    expect(terms).toContain('automated');
    expect(terms).toContain('user-friendly checkout');
  });
});

describe('getDomainName', () => {
  it('returns "General" for generic', () => {
    expect(getDomainName('generic')).toBe('General');
  });
  it('returns proper name for known domains', () => {
    expect(getDomainName('web')).toBe('Web');
    expect(getDomainName('mobile')).toBe('Mobile');
    expect(getDomainName('ecommerce')).toBe('E-commerce');
    expect(getDomainName('brand')).toBe('Brand');
  });
});

describe('resolveDomain', () => {
  it('returns domain, checklist, and lexicon for a web request', () => {
    const text = 'Build me a modern website with a CMS and SEO.';
    const result = resolveDomain(text);
    expect(result.domain).toBe('web');
    expect(result.checklist.length).toBeGreaterThan(SCOPING_CHECKLIST.length);
    expect(result.lexicon.length).toBeGreaterThan(VAGUE_LEXICON.length);
  });

  it('returns generic for vague input', () => {
    const result = resolveDomain('Hello there');
    expect(result.domain).toBe('generic');
    expect(result.checklist.length).toBe(SCOPING_CHECKLIST.length);
    expect(result.lexicon.length).toBe(VAGUE_LEXICON.length);
  });
});
