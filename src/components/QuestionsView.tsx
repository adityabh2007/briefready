import { useState } from 'react';
import type { AssembledBrief } from '@/pipeline/types';

/**
 * Priority list of clarification questions + one-click copy of the client
 * message (plan.md F5). Questions are pre-ranked by the deterministic
 * priority score; the user can also copy any single question.
 */
interface Props {
  brief: AssembledBrief;
  clientMessage: string;
  onPin: (findingId: number) => void;
}

export function QuestionsView({ brief, clientMessage, onPin }: Props) {
  const [copied, setCopied] = useState<'all' | number | null>(null);

  async function copy(text: string, tag: 'all' | number) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(tag);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      // Clipboard may be blocked (permissions / non-secure context).
      window.prompt('Copy this manually:', text);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
          <h3 className="text-sm font-semibold text-slate-800">Questions for the client</h3>
          <button
            type="button"
            onClick={() => copy(clientMessage, 'all')}
            className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
          >
            {copied === 'all' ? 'Copied ✓' : 'Copy all as message'}
          </button>
        </div>
        {brief.questions.length === 0 ? (
          <p className="px-3 py-4 text-xs italic text-slate-600">
            No open questions — every dimension was confirmed in the message.
          </p>
        ) : (
          <ol className="divide-y divide-slate-100">
            {brief.questions.map((q, i) => (
              <li key={q.id} className="px-3 py-2.5">
                <div className="flex items-start gap-2">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-800 text-[11px] font-bold text-white">
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-slate-800">{q.finding.clarification_question}</p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {q.finding.category} · {q.finding.status} · {q.finding.risk_note}
                    </p>
                  </div>
                  {q.finding.span && (
                    <button
                      type="button"
                      onClick={() => onPin(q.finding.id)}
                      className="shrink-0 text-[11px] text-emerald-700 hover:underline"
                    >
                      pin quote
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => copy(q.finding.clarification_question!, q.id)}
                    className="shrink-0 text-[11px] text-slate-600 hover:underline"
                  >
                    {copied === q.id ? 'copied ✓' : 'copy'}
                  </button>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>

      {clientMessage && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="mb-1 text-xs font-semibold text-slate-600">Ready-to-send message</p>
          <pre className="whitespace-pre-wrap rounded-lg bg-white p-3 text-xs leading-6 text-slate-700 shadow-sm">
            {clientMessage}
          </pre>
        </div>
      )}
    </div>
  );
}
