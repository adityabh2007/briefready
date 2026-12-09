import { useMemo, useState } from 'react';
import {
  FIXTURES,
  GeminiProvider,
  MockProvider,
  noContextMessage,
  runPipeline,
} from '@/pipeline';
import type { FindingProvider } from '@/pipeline/types';
import type { PipelineResult } from '@/pipeline';
import { BriefView } from '@/components/BriefView';
import { QuestionsView } from '@/components/QuestionsView';
import { SegmentedSource } from '@/components/SegmentedSource';
import { TriageView } from '@/components/TriageView';

type Tab = 'triage' | 'brief' | 'questions';

export default function App() {
  const [input, setInput] = useState('');
  const [provider, setProvider] = useState<'mock' | 'gemini'>('mock');
  const [geminiKey, setGeminiKey] = useState('');
  const [geminiModel, setGeminiModel] = useState('');

  const [result, setResult] = useState<PipelineResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('triage');
  const [pinned, setPinned] = useState<number | null>(null);

  const activeSpan = useMemo<[number, number] | null>(() => {
    if (pinned === null || !result) return null;
    return result.report.findings.find((f) => f.id === pinned)?.span ?? null;
  }, [pinned, result]);

  async function run(text: string) {
    setBusy(true);
    setError(null);
    setPinned(null);
    setResult(null);
    try {
      const p: FindingProvider =
        provider === 'gemini'
          ? new GeminiProvider({ apiKey: geminiKey, model: geminiModel || undefined })
          : new MockProvider();
      const res = await runPipeline(p, text, {
        onWarning: (m) => setError(m),
      });
      setResult(res);
      setTab('triage');
      if (res.report.noContext) setError(noContextMessage());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-6">
      <header className="mb-8 border-b border-slate-200 pb-6">
        <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-emerald-700">A clearer start to every project</p>
        <h1 className="text-4xl font-bold tracking-tight text-slate-900">BriefReady</h1>
        <p className="mt-1 text-sm text-slate-600">
          Paste a client's first message. Get a grounded, editable brief and a prioritised list of
          clarification questions — nothing is assumed, every fact traces back to a quote.
        </p>
      </header>

      {/* Intake (stage 1) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <label htmlFor="intake" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
          Client message / email / chat
        </label>
        <textarea
          id="intake"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          rows={5}
          placeholder='e.g. "Hi! Can you build me a modern looking website quickly? It should be simple and I need it ASAP."'
          className="w-full resize-y rounded-xl border border-slate-200 p-3 text-sm outline-none focus:ring-2 focus:ring-emerald-300"
        />

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-600">Try a sample:</span>
          {FIXTURES.map((f) => (
            <button
              key={f.id}
              disabled={busy}
              type="button"
              onClick={() => {
                setInput(f.input);
                run(f.input);
              }}
              className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600 hover:border-emerald-300 hover:bg-emerald-50"
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span>Provider:</span>
            <div className="flex overflow-hidden rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setProvider('mock')}
                className={`px-3 py-1.5 font-medium ${provider === 'mock' ? 'bg-slate-800 text-white' : 'bg-white text-slate-600'}`}
              >
                Sample demo
              </button>
              <button
                type="button"
                onClick={() => setProvider('gemini')}
                className={`px-3 py-1.5 font-medium ${provider === 'gemini' ? 'bg-slate-800 text-white' : 'bg-white text-slate-600'}`}
              >
                Gemini API
              </button>
            </div>
            {provider === 'gemini' && (
              <input
                type="password"
                aria-label="Gemini API key"
                autoComplete="off"
                value={geminiKey}
                onChange={(e) => setGeminiKey(e.target.value)}
                placeholder="Gemini API key (free from aistudio.google.com)"
                className="w-72 rounded-lg border border-slate-200 px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-emerald-300"
              />
            )}
            {provider === 'gemini' && (
              <input
                aria-label="Gemini model"
                value={geminiModel}
                onChange={(e) => setGeminiModel(e.target.value)}
                placeholder="model (default from environment or gemini-2.5-flash)"
                className="w-52 rounded-lg border border-slate-200 px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-emerald-300"
              />
            )}
          </div>
          <button
            type="button"
            disabled={busy || input.trim().length === 0}
            onClick={() => run(input)}
            className="rounded-xl bg-emerald-700 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy ? 'Scoping…' : 'Build brief'}
          </button>
        </div>
        <p className="mt-2 text-[11px] text-slate-600">
          BriefReady keeps no database. Gemini mode sends your message to Google, subject to its data policies.
          English-first analysis; review all findings before sharing.
        </p>
      </div>

      <p className="mt-3 text-xs text-slate-600">{input.trim() ? input.trim().split(/\s+/).length : 0} words · Up to 1,500 words · {provider === 'mock' ? 'Choose a sample to explore. Use Gemini for your own messages.' : 'Your key stays in this tab.'}</p>
      {!result && !busy && <div className="my-8 grid gap-4 sm:grid-cols-3">{['01 · Inspect the evidence', '02 · Resolve the unknowns', '03 · Send better questions'].map((label) => <div key={label} className="rounded-xl border border-slate-200 bg-white/70 p-5 text-sm font-medium text-slate-600">{label}</div>)}</div>}
      {error && (
        <div role="status" className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          {error}
        </div>
      )}

      {result && !result.report.noContext && (
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Source pane (left) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Original message
              </h2>
              {result.report.droppedCount > 0 && (
                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700 ring-1 ring-rose-300">
                  {result.report.droppedCount} unverified item{result.report.droppedCount > 1 ? 's' : ''} dropped by guardrail
                </span>
              )}
            </div>
            <SegmentedSource text={result.source} vagueHits={result.vagueHits} activeSpan={activeSpan} />
            <div className="mt-3 flex gap-4 border-t border-slate-100 pt-2 text-[11px] text-slate-600">
              <span>
                <span className="mr-1 inline-block h-3 w-3 rounded bg-amber-200 align-middle" />
                vague term
              </span>
              <span>
                <span className="mr-1 inline-block h-3 w-3 rounded bg-emerald-400 align-middle" />
                pinned quote
              </span>
            </div>
          </div>

          {/* Triage / brief / questions pane (right) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex gap-1 rounded-xl bg-slate-100 p-1">
              {(['triage', 'brief', 'questions'] as Tab[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={tab === t}
                  onClick={() => setTab(t)}
                  className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold capitalize ${
                    tab === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-700'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            {tab === 'triage' && (
              <TriageView
                findings={result.report.findings}
                vagueHits={result.vagueHits}
                activeFinding={pinned}
                onPin={(f) => setPinned(f ? f.id : null)}
              />
            )}
            <div hidden={tab !== 'brief'}><BriefView clientMessage={result.clientMessage} brief={result.brief} onPinQuote={(id) => setPinned(id)} /></div>
            {tab === 'questions' && (
              <QuestionsView
                brief={result.brief}
                clientMessage={result.clientMessage}
                onPin={(id) => setPinned(id)}
              />
            )}
          </div>
        </div>
      )}
    </main>
  );
}
