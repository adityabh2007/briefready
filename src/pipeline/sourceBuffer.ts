import { detectVagueTerms, type VagueTerm } from './vagueness';

/** Immutable raw text plus Unicode-normalised matching offsets. */
export class SourceBuffer {
  readonly raw: string;
  private norm = '';
  private starts: number[] = [];
  private ends: number[] = [];
  private _domainLexicon: VagueTerm[] | null = null;

  constructor(raw: string, domainLexicon?: VagueTerm[]) {
    this.raw = raw;
    this._domainLexicon = domainLexicon ?? null;
    for (const match of raw.matchAll(/\P{M}\p{M}*|\p{M}+/gu)) {
      const start = match.index!;
      for (const ch of match[0].normalize('NFKC').toLowerCase()) {
        const value = /\s/u.test(ch) ? ' ' : ch;
        if (value === ' ' && (!this.norm || this.norm.endsWith(' '))) continue;
        this.norm += value;
        for (let i = 0; i < value.length; i++) {
          this.starts.push(start);
          this.ends.push(start + match[0].length);
        }
      }
    }
  }

  wordCount(): number { return this.raw.trim().split(/\s+/u).filter(Boolean).length; }

  estimateTokens(): number {
    return Math.ceil(Math.max(this.wordCount() / 0.75, this.raw.length / 3)) + 64;
  }

  hasContext(): boolean {
    const words = this.raw.toLowerCase().match(/\p{L}+/gu) ?? [];
    return words.length >= 6 && new Set(words).size >= 4;
  }

  sentences(): string[] {
    return this.raw.match(/[^.!?。！？]+[.!?。！？]*/gu)?.map(s => s.trim()).filter(Boolean) ?? [];
  }

  tokenBudgetWarning(): string | null {
    return this.estimateTokens() > 6000
      ? 'Input exceeds the estimated 6,000-token budget. Shorten the message; nothing will be silently truncated.'
      : null;
  }

  validateInput(): void {
    if (this.wordCount() > 1500 || this.raw.length > 16000 || this.tokenBudgetWarning()) {
      throw new Error('Please shorten your message to 1,500 words and 16,000 characters before sending.');
    }
  }

  locate(needle: string): [number, number] | null {
    const normal = new SourceBuffer(needle).norm.trim();
    if (!normal) return null;
    const index = this.norm.indexOf(normal);
    return index < 0 ? null : [this.starts[index], this.ends[index + normal.length - 1]];
  }

  rawSpan(span: [number, number]): string { return this.raw.slice(...span); }

  vagueHits() {
    const lexicon = this._domainLexicon ?? undefined;
    return detectVagueTerms(this.norm, this.starts, this.raw.length, lexicon).map(hit => {
      const start = this.starts.indexOf(hit.span[0]);
      return { ...hit, span: [hit.span[0], this.ends[start + hit.term.length - 1]] as [number, number] };
    });
  }
}
