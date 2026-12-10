import { useEffect, useMemo, useRef } from 'react';
import type { VaguenessHit } from '@/pipeline/vagueness';

/**
 * Renders the raw client message with deterministic highlight spans.
 * Vague terms are always highlighted; the single "active" quote (pinned from
 * the triage/brief panes) is highlighted more strongly and scrolled into view.
 *
 * Spans come from the immutable SourceBuffer (plan.md invariant 3), never from
 * the DOM, so they stay aligned across re-renders and edits.
 */
interface Props {
  text: string;
  vagueHits: VaguenessHit[];
  activeSpan: [number, number] | null;
}

interface Segment {
  key: number;
  text: string;
  kind: 'plain' | 'vague' | 'quote';
}

export function SegmentedSource({ text, vagueHits, activeSpan }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  // Vague spans and the active span must not overlap; where they do, the
  // active quote wins (it is the thing the user is verifying right now).
  const segments = useMemo<Segment[]>(() => {
    const marks = new Map<number, 'vague' | 'quote'>();
    for (const h of vagueHits) {
      for (let i = h.span[0]; i < h.span[1]; i += 1) marks.set(i, 'vague');
    }
    if (activeSpan) {
      for (let i = activeSpan[0]; i < activeSpan[1]; i += 1) marks.set(i, 'quote');
    }

    const segs: Segment[] = [];
    let i = 0;
    while (i < text.length) {
      const kind = marks.get(i);
      if (kind === undefined) {
        let j = i + 1;
        while (j < text.length && marks.get(j) === undefined) j += 1;
        segs.push({ key: i, text: text.slice(i, j), kind: 'plain' });
        i = j;
      } else {
        let j = i + 1;
        while (j < text.length && marks.get(j) === kind) j += 1;
        segs.push({ key: i, text: text.slice(i, j), kind });
        i = j;
      }
    }
    return segs;
  }, [text, vagueHits, activeSpan]);

  useEffect(() => {
    if (activeSpan && ref.current) {
      const el = ref.current.querySelector('[data-hl="quote"]');
      // Finish pin navigation before another click or focus scroll can interrupt it.
      el?.scrollIntoView({ behavior: 'instant', block: 'center' });
    }
  }, [activeSpan]);

  return (
    <div ref={ref} className="whitespace-pre-wrap break-words text-sm leading-7 font-mono">
      {segments.map((s) =>
        s.kind === 'plain' ? (
          <span key={s.key}>{s.text}</span>
        ) : s.kind === 'vague' ? (
          <span key={s.key} data-hl="vague" title={vagueHits.find((h) => h.span[0] <= s.key && h.span[1] > s.key)?.note} className="hl-vague">
            {s.text}
          </span>
        ) : (
          <span key={s.key} data-hl="quote" className="hl-quote-active">
            {s.text}
          </span>
        ),
      )}
    </div>
  );
}
