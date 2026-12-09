import { exportBrief } from '@/pipeline/exportBrief';
import { useState } from 'react';
import type { AssembledBrief, BriefField } from '@/pipeline/types';

/**
 * Editable facts-only brief + checklist (plan.md F4). Confirmed facts are
 * pre-filled and inline-editable; open fields default to "To be confirmed".
 * Editing a field is local to the session (invariant 4: nothing is stored).
 */
interface Props {
  brief: AssembledBrief;
  clientMessage: string;
  onPinQuote: (findingId: number) => void;
}

export function BriefView({ brief, clientMessage, onPinQuote }: Props) {
  // Keep user edits session-local: seed values from the assembled brief, then
  // let the user override. `useState` initialiser runs once per brief.
  const [edits, setEdits] = useState<Record<string, string>>({});

  const allFields = brief.sections.flatMap((s) => s.fields);
  const done = allFields.filter((f) => f.status === 'confirmed' && !(f.key in edits)).length;
  const open = allFields.length - done;

  function download() {
    const url = URL.createObjectURL(new Blob([exportBrief(brief, edits, clientMessage)], { type: 'text/markdown;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'briefready-brief.md';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="space-y-4">
      <button type="button" onClick={download} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800">Download brief (.md)</button>
      <div className="flex items-center gap-3 rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-600">
        <span className="font-semibold text-slate-700">Checklist</span>
        <span>{done} confirmed</span>
        <span className="text-slate-300">•</span>
        <span>{open} to be confirmed</span>
      </div>

      {brief.sections.map((section) => (
        <section key={section.category} className="rounded-xl border border-slate-200 bg-white p-3">
          <h3 className="mb-2 text-sm font-semibold text-slate-800">{section.title} <span className="text-xs font-normal text-slate-600">{section.fields.filter((f) => f.status === 'confirmed' && !(f.key in edits)).length}/{section.fields.length} confirmed</span></h3>
          {section.fields.length === 0 ? (
            <p className="text-xs italic text-slate-600">Nothing captured for this dimension.</p>
          ) : (
            <ul className="space-y-2">
              {section.fields.map((f) => (
                <BriefFieldRow
                  key={f.key}
                  field={f.key in edits ? { ...f, status: 'to_be_confirmed' } : f}
                  value={edits[f.key] ?? f.value}
                  onChange={(v) => setEdits((e) => ({ ...e, [f.key]: v }))}
                  onPin={() => f.quoteId !== null && onPinQuote(f.quoteId)}
                />
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}

function BriefFieldRow({
  field,
  value,
  onChange,
  onPin,
}: {
  field: BriefField;
  value: string;
  onChange: (v: string) => void;
  onPin: () => void;
}) {
  const badge =
    field.status === 'confirmed' ? (
      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-300">
        confirmed
      </span>
    ) : field.status === 'unclear' ? (
      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700 ring-1 ring-amber-300">
        unclear
      </span>
    ) : (
      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-300">
        to be confirmed
      </span>
    );

  return (
    <li className="text-sm">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-600">{field.label}</span>
        <div className="flex items-center gap-2">
          {field.quoteId !== null && (
            <button
              type="button"
              onClick={onPin}
              className="text-[11px] text-emerald-700 hover:underline"
              title="Show the source quote"
            >
              pin quote
            </button>
          )}
          {badge}
        </div>
      </div>
      <input
        aria-label={field.label}
        value={value}
        placeholder="To be confirmed…"
        onChange={(e) => onChange(e.target.value)}
        className={`w-full rounded-lg border px-2.5 py-1.5 text-sm outline-none focus:ring-2 ${
          field.status === 'confirmed'
            ? 'border-slate-200 focus:ring-emerald-300'
            : 'border-dashed border-slate-300 bg-slate-50 focus:ring-amber-300'
        }`}
      />
      {field.question && (
        <p className="mt-1 text-xs italic text-slate-600">Q: {field.question}</p>
      )}
    </li>
  );
}
