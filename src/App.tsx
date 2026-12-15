import { useMemo, useState } from 'react';
import {
  FIXTURES,
  LlmProvider,
  MockProvider,
  noContextMessage,
  runPipeline,
} from '@/pipeline';
import type { FindingProvider } from '@/pipeline/types';
import type { PipelineResult } from '@/pipeline';
import { SegmentedSource } from '@/components/SegmentedSource';
import type { VerifiedFinding, BriefField, AssembledBrief } from '@/pipeline/types';
import type { VaguenessHit } from '@/pipeline/vagueness';

type View = 'analyze' | 'resolve';
type Filter = 'all' | 'open' | 'confirmed';

export default function App() {
  const [input, setInput] = useState('');
  const [provider, setProvider] = useState<'mock' | 'llm'>('mock');
  const [result, setResult] = useState<PipelineResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const [view, setView] = useState<View>('analyze');
  const [copiedId, setCopiedId] = useState<number | 'all' | null>(null);
  const [resolved, setResolved] = useState<Record<number, { value: string; confirm: boolean }>>({});

  const activeSpan = useMemo<[number, number] | null>(() => {
    if (pinned === null || !result) return null;
    return result.report.findings.find((f) => f.id === pinned)?.span ?? null;
  }, [pinned, result]);

  const stats = useMemo(() => {
    if (!result) return { total: 0, confirmed: 0, open: 0, questions: 0, vague: 0 };
    const findings = result.report.findings;
    const confirmed = findings.filter((f) => f.status === 'Confirmed').length;
    const open = findings.filter((f) => f.status === 'Unclear' || f.status === 'Missing').length;
    return { total: findings.length, confirmed, open, questions: result.brief.questions.length, vague: result.vagueHits.length };
  }, [result]);

  const progressPct = stats.total > 0 ? Math.round((stats.confirmed / stats.total) * 100) : 0;

  async function run(text: string, mode = provider) {
    setBusy(true);
    setError(null);
    setPinned(null);
    setResult(null);
    setResolved({});
    setView('analyze');
    try {
      const p: FindingProvider = mode === 'llm' ? new LlmProvider() : new MockProvider();
      const res = await runPipeline(p, text, { onWarning: (m) => setError(m) });
      setResult(res);
      if (res.report.noContext) setError(noContextMessage());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function copy(text: string, id: number | 'all') {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    }).catch(() => window.prompt('Copy manually:', text));
  }

  function resolveFinding(finding: VerifiedFinding, confirm: boolean, value?: string) {
    setResolved((prev) => ({ ...prev, [finding.id]: { value: value ?? finding.exact_quote ?? '', confirm } }));
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-4">
      {/* Header */}
      <header className="mb-5 flex items-center justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">BriefReady</h1>
            {result && !result.report.noContext && (
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-300">
                {progressPct}% confirmed
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-600">
            Paste a client message. Get a grounded brief and prioritised questions.
          </p>
        </div>
        {result && !result.report.noContext && (
          <div className="flex gap-1.5 rounded-xl bg-slate-100 p-1">
            <TabButton active={view === 'analyze'} onClick={() => setView('analyze')}>
              {stats.questions} question{stats.questions !== 1 ? 's' : ''}
            </TabButton>
            <TabButton active={view === 'resolve'} onClick={() => setView('resolve')}>
              Resolve ({stats.open})
            </TabButton>
          </div>
        )}
      </header>

      {/* Intake */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <label htmlFor="intake" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
          Client message / email / chat
        </label>
        <textarea
          id="intake"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          rows={4}
          placeholder='e.g. "Hi! Can you build me a modern looking website quickly?"'
          className="w-full resize-y rounded-xl border border-slate-200 p-3 text-sm outline-none focus:ring-2 focus:ring-emerald-300"
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-600">Try:</span>
          {FIXTURES.map((f) => (
            <button key={f.id} type="button" disabled={busy} onClick={() => { setInput(f.input); setProvider('mock'); run(f.input, 'mock'); }}
              className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-600 hover:border-emerald-300 hover:bg-emerald-50 disabled:opacity-40">
              {f.label}
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-600">Provider:</span>
            <div className="flex overflow-hidden rounded-lg border border-slate-200">
              <button type="button" aria-pressed={provider === 'mock'} onClick={() => setProvider('mock')}
                className={`px-2.5 py-1 font-medium ${provider === 'mock' ? 'bg-slate-800 text-white' : 'bg-white text-slate-600'}`}>Sample</button>
              <button type="button" aria-pressed={provider === 'llm'} onClick={() => setProvider('llm')}
                className={`px-2.5 py-1 font-medium ${provider === 'llm' ? 'bg-slate-800 text-white' : 'bg-white text-slate-600'}`}>LLM API</button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-600">{input.trim() ? `${input.trim().split(/\s+/).length}w` : ''}</span>
            <button type="button" disabled={busy || !input.trim()} onClick={() => run(input)}
              className="rounded-xl bg-emerald-700 px-4 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-40">
              {busy ? 'Scoping…' : 'Build brief'}
            </button>
          </div>
        </div>
      </section>

      {/* Progress bar */}
      {result && !result.report.noContext && stats.total > 0 && (
        <div className="mt-3 flex items-center gap-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
            <div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${progressPct}%` }} />
          </div>
          <span className="text-[11px] text-slate-600">{stats.confirmed}/{stats.total}</span>
        </div>
      )}

      {/* Errors */}
      {error && (
        <div role="status" className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          {error}
        </div>
      )}

      {/* Results */}
      {result && !result.report.noContext && (
        <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-5">
          {/* Source */}
          <div className="xl:col-span-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-600">Original message</h2>
              {result.report.droppedCount > 0 && (
                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700 ring-1 ring-rose-300">
                  {result.report.droppedCount} dropped
                </span>
              )}
            </div>
            <div className="max-h-[60vh] overflow-y-auto rounded-lg bg-slate-50 p-3">
              <SegmentedSource text={result.source} vagueHits={result.vagueHits} activeSpan={activeSpan} />
            </div>
            <div className="mt-2 flex gap-3 text-[11px] text-slate-600">
              <span><span className="mr-1 inline-block h-3 w-3 rounded bg-amber-200 align-middle" /> vague</span>
              <span><span className="mr-1 inline-block h-3 w-3 rounded bg-emerald-400 align-middle" /> pinned</span>
            </div>
          </div>

          {/* Content */}
          <div className="xl:col-span-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            {view === 'analyze' && (
              <AnalyzeView
                brief={result.brief}
                questions={result.brief.questions}
                clientMessage={result.clientMessage}
                findings={result.report.findings}
                vagueHits={result.vagueHits}
                resolved={resolved}
                onResolve={resolveFinding}
                onPin={(id) => setPinned(id)}
                onCopy={copy}
                copiedId={copiedId}
              />
            )}
            {view === 'resolve' && (
              <ResolveView
                findings={result.report.findings}
                resolved={resolved}
                onResolve={resolveFinding}
                onPin={(id) => setPinned(id)}
              />
            )}
          </div>
        </div>
      )}
      <footer className="mt-8 border-t border-slate-200 pt-3 text-center text-[11px] text-slate-500">
        BriefReady · AdiNcorp · {new Date().getFullYear()}
      </footer>
    </main>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-700'}`}>
      {children}
    </button>
  );
}

/* ═══════════════════════════════════════════════════════════
   ANALYZE VIEW
   ═══════════════════════════════════════════════════════════ */

interface AnalyzeProps {
  brief: AssembledBrief;
  questions: { id: number; finding: VerifiedFinding; score: number }[];
  clientMessage: string;
  findings: VerifiedFinding[];
  vagueHits: VaguenessHit[];
  resolved: Record<number, { value: string; confirm: boolean }>;
  onResolve: (f: VerifiedFinding, confirm: boolean, value?: string) => void;
  onPin: (id: number) => void;
  onCopy: (text: string, id: number | 'all') => void;
  copiedId: number | 'all' | null;
}

function AnalyzeView({ brief, questions, clientMessage, findings, vagueHits, resolved, onResolve, onPin, onCopy, copiedId }: AnalyzeProps) {
  const [filter, setFilter] = useState<Filter>('all');
  const openItems = findings.filter((f) => f.status !== 'Confirmed');
  const resolvedCount = Object.keys(resolved).length;

  const confirmedCount = brief.sections.flatMap((s) => s.fields).filter((f: BriefField) => f.status === 'confirmed').length;
  const totalCount = brief.sections.flatMap((s) => s.fields).length;

  const sectionsWithContent = brief.sections.map((section) => {
    const filtered = section.fields.filter((f: BriefField) => {
      if (filter === 'open') return f.status !== 'confirmed';
      if (filter === 'confirmed') return f.status === 'confirmed';
      return true;
    });
    return { ...section, filtered };
  }).filter((s) => s.filtered.length > 0);

  const findingMap = useMemo(() => {
    const m = new Map<number, VerifiedFinding>();
    for (const f of findings) m.set(f.id, f);
    return m;
  }, [findings]);

  return (
    <div className="space-y-5">
      {/* Quick stats */}
      <div className="grid grid-cols-4 gap-2">
        <Stat label="Confirmed" value={confirmedCount} color="bg-emerald-100 text-emerald-700 ring-emerald-300" />
        <Stat label="Open" value={openItems.length} color="bg-amber-100 text-amber-700 ring-amber-300" />
        <Stat label="Questions" value={questions.length} color="bg-slate-100 text-slate-700 ring-slate-300" />
        <Stat label="Resolved" value={resolvedCount} color="bg-violet-100 text-violet-700 ring-violet-300" />
      </div>

      {/* Findings by dimension */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            Findings ({totalCount})
          </h3>
          <div className="flex gap-1">
            {(['all', 'open', 'confirmed'] as const).map((f) => (
              <button key={f} type="button" onClick={() => setFilter(f)}
                className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${filter === f ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
                {f}
              </button>
            ))}
          </div>
        </div>
        <div className="max-h-[35vh] space-y-2 overflow-y-auto pr-1">
          {sectionsWithContent.map((section) => (
            <div key={section.category} className="rounded-lg border border-slate-100 bg-slate-50/50 p-2.5">
              <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                {section.title}
                <span className="ml-1.5 font-normal text-slate-600 normal-case">
                  ({section.fields.filter((f) => f.status === 'confirmed').length}/{section.filtered.length})
                </span>
              </h4>
              <div className="space-y-1.5">
                {section.filtered.map((field) => {
                  const finding = field.quoteId !== null ? findingMap.get(field.quoteId) : null;
                  const fieldResolved = field.quoteId !== null ? resolved[field.quoteId] : undefined;
                  const isConfirmed = fieldResolved ? fieldResolved.confirm : field.status === 'confirmed';
                  return (
                    <div key={field.key}
                      className="group flex items-start gap-2 rounded-md bg-white px-2.5 py-2 text-xs ring-1 ring-slate-100">
                      <StatusBadge status={fieldResolved ? (fieldResolved.confirm ? 'confirmed' : 'unclear') : field.status} />
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-slate-700">{field.label}</div>
                        <div className={`mt-0.5 truncate text-xs ${isConfirmed ? 'text-slate-400' : 'text-slate-700'}`}>
                          {fieldResolved ? fieldResolved.value : (field.value || '—')}
                        </div>
                        {finding?.exact_quote && (
                          <div className="mt-0.5 truncate font-mono text-[10px] text-slate-600">
                            &ldquo;{finding.exact_quote}&rdquo;
                          </div>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1 opacity-0 transition group-hover:opacity-100">
                        {fieldResolved ? (
                          <button onClick={() => field.quoteId !== null && onResolve(findings.find((f) => f.id === field.quoteId)!, false)}
                            className="rounded px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-100">undo</button>
                        ) : field.status !== 'confirmed' ? (
                          <>
                            <button onClick={() => field.quoteId !== null && onResolve(findings.find((f) => f.id === field.quoteId)!, true)}
                              className="rounded px-1.5 py-0.5 text-[10px] text-emerald-700 hover:bg-emerald-50">confirm</button>
                            <button onClick={() => field.quoteId !== null && onResolve(findings.find((f) => f.id === field.quoteId)!, false)}
                              className="rounded px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-100">dismiss</button>
                          </>
                        ) : null}
                        {field.quoteId !== null && (
                          <button onClick={() => { const id = field.quoteId; if (id !== null) onPin(id); }}
                            className="rounded px-1.5 py-0.5 text-[10px] text-emerald-700 hover:bg-emerald-50">pin</button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Questions */}
      <div>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
          Questions to ask <span className="font-normal normal-case text-slate-600">({questions.length}{openItems.length > 0 ? ` · ${openItems.length} unresolved` : ''})</span>
        </h3>
        {questions.length === 0 ? (
          <p className="rounded-lg bg-emerald-50 p-3 text-xs text-emerald-700">Every dimension is confirmed. Ready to send.</p>
        ) : (
          <ol className="max-h-[28vh] space-y-1.5 overflow-y-auto pr-1">
            {questions.map((q) => (
              <li key={q.id} className="flex items-start gap-2 rounded-lg bg-slate-50 px-2.5 py-2 group">
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-slate-800 text-[10px] font-bold text-white">{q.id}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-slate-800">{q.finding.clarification_question}</p>
                  {q.finding.exact_quote && (
                    <p className="mt-0.5 text-[10px] text-slate-600">
                      <button onClick={() => q.finding.span && onPin(q.finding.id)} className="font-mono hover:text-emerald-700 hover:underline">
                        &ldquo;{q.finding.exact_quote}&rdquo;
                      </button>
                    </p>
                  )}
                </div>
                <button onClick={() => onCopy(q.finding.clarification_question!, q.id)}
                  className="shrink-0 rounded px-1.5 py-0.5 text-[10px] text-slate-600 opacity-0 group-hover:opacity-100 hover:bg-slate-100">
                  {copiedId === q.id ? '✓' : 'copy'}
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>

      {/* Client message */}
      {clientMessage && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">Client message</span>
            <button onClick={() => onCopy(clientMessage, 'all')} className="rounded px-2 py-0.5 text-[10px] font-medium text-emerald-700 hover:bg-emerald-50">
              {copiedId === 'all' ? 'Copied ✓' : 'Copy all'}
            </button>
          </div>
          <pre className="whitespace-pre-wrap rounded-lg bg-white p-2.5 text-[11px] leading-5 text-slate-700 ring-1 ring-slate-100">{clientMessage}</pre>
        </div>
      )}

      {/* Vague terms — collapsible */}
      {vagueHits.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer text-xs font-semibold text-amber-700 hover:text-amber-800">
            Vague terms ({vagueHits.length})
          </summary>
          <div className="mt-2 space-y-1">
            {vagueHits.map((h) => (
              <div key={h.span[0]} className="flex items-start gap-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs">
                <span className="shrink-0 font-mono font-semibold text-amber-800">&ldquo;{h.term}&rdquo;</span>
                <span className="text-amber-900">{h.note}</span>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   RESOLVE VIEW — single-action confirm/dismiss cards
   ═══════════════════════════════════════════════════════════ */

interface ResolveProps {
  findings: VerifiedFinding[];
  resolved: Record<number, { value: string; confirm: boolean }>;
  onResolve: (f: VerifiedFinding, confirm: boolean, value?: string) => void;
  onPin: (id: number) => void;
}

function ResolveView({ findings, resolved, onResolve, onPin }: ResolveProps) {
  const openItems = findings.filter((f) => f.status !== 'Confirmed');
  const confirmedCount = findings.filter((f) => f.status === 'Confirmed').length;

  if (openItems.length === 0) {
    return (
      <div className="py-10 text-center">
        <div className="text-4xl mb-2">✓</div>
        <h3 className="text-sm font-semibold text-slate-700">All open items resolved</h3>
        <p className="mt-1 text-xs text-slate-600">
          {confirmedCount} confirmed finding{confirmedCount !== 1 ? 's' : ''} in the brief.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-600">
        {openItems.length} item{openItems.length !== 1 ? 's' : ''} need a decision. Confirm to add to the brief, or dismiss to skip.
      </p>
      <div className="max-h-[60vh] space-y-2 overflow-y-auto pr-1">
        {openItems.map((finding) => {
          const isResolved = resolved[finding.id];
          return (
            <div key={finding.id}
              className={`rounded-lg border p-3 ${isResolved ? (isResolved.confirm ? 'border-emerald-200 bg-emerald-50' : 'border-slate-200 bg-slate-50 opacity-60') : 'border-slate-200 bg-white'}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <StatusBadge status={finding.status} />
                    <span className="text-[11px] font-medium text-slate-600">
                      {finding.category === 'DatesAndTimeline' ? 'Dates & timeline' : finding.category}
                    </span>
                  </div>
                  {finding.exact_quote && (
                    <p className="mt-1 font-mono text-xs text-slate-700">&ldquo;{finding.exact_quote}&rdquo;</p>
                  )}
                  <p className="mt-0.5 text-[11px] text-slate-600">{finding.risk_note}</p>
                  {finding.clarification_question && (
                    <p className="mt-1 rounded-md bg-amber-50 px-2 py-1 text-[11px] text-amber-800 italic">
                      {finding.clarification_question}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 flex-col gap-1">
                  {isResolved ? (
                    <button onClick={() => onResolve(finding, !isResolved.confirm)}
                      className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] text-slate-600 hover:bg-slate-50">undo</button>
                  ) : (
                    <>
                      <button onClick={() => { const val = finding.exact_quote ?? finding.clarification_question ?? ''; onResolve(finding, true, val); }}
                        className="rounded-md bg-emerald-700 px-2 py-1 text-[10px] font-semibold text-white hover:bg-emerald-800">Confirm</button>
                      <button onClick={() => onResolve(finding, false)}
                        className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] text-slate-600 hover:bg-slate-50">Dismiss</button>
                    </>
                  )}
                  {finding.span && (
                    <button onClick={() => onPin(finding.id)}
                      className="rounded-md px-2 py-0.5 text-[10px] text-emerald-700 hover:bg-emerald-50">Pin</button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ─── Shared ─── */

function Stat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className={`rounded-lg px-2.5 py-2 text-center ring-1 ${color}`}>
      <div className="text-lg font-bold">{value}</div>
      <div className="text-[10px] font-medium">{label}</div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { cls: string; label: string }> = {
    Confirmed: { cls: 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-300', label: 'confirmed' },
    confirmed: { cls: 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-300', label: 'confirmed' },
    Unclear: { cls: 'bg-amber-100 text-amber-700 ring-1 ring-amber-300', label: 'unclear' },
    unclear: { cls: 'bg-amber-100 text-amber-700 ring-1 ring-amber-300', label: 'unclear' },
    Missing: { cls: 'bg-slate-100 text-slate-700 ring-1 ring-slate-300', label: 'open' },
    'to_be_confirmed': { cls: 'bg-slate-100 text-slate-700 ring-1 ring-slate-300', label: 'open' },
  };
  const s = map[status] ?? map['Missing'];
  return <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${s.cls}`}>{s.label}</span>;
}
