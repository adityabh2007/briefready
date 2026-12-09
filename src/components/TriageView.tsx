import type { Category, VerifiedFinding } from '@/pipeline/types';
import type { VaguenessHit } from '@/pipeline/vagueness';

/**
 * Triage pane (plan.md F2 + F3): findings grouped by the five dimensions,
 * each with a status badge; vague-term flags listed below with the decision
 * still to be made. Clicking a Confirmed/Unclear finding pins its quote in
 * the source pane (quote pinning, F1).
 */
const CATEGORY_ORDER: Category[] = [
  'Deliverables',
  'Features',
  'Constraints',
  'DatesAndTimeline',
  'Responsibilities',
];

const STATUS_STYLES: Record<string, string> = {
  Confirmed: 'bg-emerald-100 text-emerald-800 ring-emerald-300',
  Unclear: 'bg-amber-100 text-amber-800 ring-amber-300',
  Missing: 'bg-slate-200 text-slate-700 ring-slate-300',
};

interface Props {
  findings: VerifiedFinding[];
  vagueHits: VaguenessHit[];
  activeFinding: number | null;
  onPin: (finding: VerifiedFinding | null) => void;
}

export function TriageView({ findings, vagueHits, activeFinding, onPin }: Props) {
  return (
    <div className="space-y-4">
      {CATEGORY_ORDER.filter((c) => findings.some((f) => f.category === c)).map((c) => (
        <div key={c}>
          <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">{c === 'DatesAndTimeline' ? 'Dates & timeline' : c}</h3>
          <ul className="space-y-1.5">
            {findings.filter((f) => f.category === c).map((f) => {
              const pinnable = f.status !== 'Missing' && f.span !== null;
              const active = activeFinding === f.id;
              return (
                <li key={f.id}>
                  <button
                    type="button"
                    disabled={!pinnable}
                    onClick={() => onPin(active ? null : f)}
                    className={`w-full rounded-lg border p-2 text-left text-sm transition ${
                      active
                        ? 'border-emerald-400 bg-emerald-50 ring-1 ring-emerald-300'
                        : pinnable
                          ? 'border-slate-200 bg-white hover:border-emerald-300'
                          : 'cursor-default border-slate-200 bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <span
                        className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${STATUS_STYLES[f.status]}`}
                      >
                        {f.status}
                      </span>
                      <span className="min-w-0">
                        {f.exact_quote ? (
                          <span className="block font-mono text-xs text-slate-700">“{f.exact_quote}”</span>
                        ) : (
                          <span className="block text-xs italic text-slate-600">Not stated in the message</span>
                        )}
                        <span className="mt-0.5 block text-xs text-slate-600">{f.risk_note}</span>
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}

      {vagueHits.length > 0 && (
        <div>
          <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-amber-800">
            Vague / open terms ({vagueHits.length})
          </h3>
          <ul className="space-y-1">
            {vagueHits.map((h, i) => (
              <li key={`${h.span[0]}-${i}`} className="rounded-lg bg-amber-50 px-2 py-1.5 text-xs text-amber-900">
                <span className="font-mono font-semibold">{h.term}</span> — {h.note}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
