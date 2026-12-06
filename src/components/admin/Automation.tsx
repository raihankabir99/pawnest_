import { useState } from 'react';
import { CheckCircle2, Lock, Plug, ShieldCheck, Sparkles } from 'lucide-react';
import {
  GUARDED_ACTIONS,
  SAFE_ACTION_OPTIONS,
  automationStatus,
  requestAiPhrasing,
  updateAutomation,
  useAutomation,
  validateEndpoint,
} from '../../lib/automation';
import { Field, Panel, Pill } from './ui';

const SAMPLE_QUESTION = 'Do you deliver to Khobar?';
const SAMPLE_GROUNDED =
  'Yes — we deliver supplies and habitats across Al Ahsa, Dammam, Khobar and Riyadh, with free delivery on larger orders. Live birds are handed over in person or delivered by a member of our team after the visit.';

/**
 * The desk's AI & automation field. It edits non-secret configuration only:
 * mode, endpoint, model and the safe action switches. Guarded actions are
 * listed so the boundary is visible, and are never editable here.
 */
export default function AutomationView() {
  const config = useAutomation();
  const status = automationStatus(config);
  const [form, setForm] = useState({
    endpoint: config.endpoint,
    model: config.model,
    maxReplyChars: config.maxReplyChars,
    citeSources: config.citeSources,
  });
  const [problem, setProblem] = useState('');
  const [savedAt, setSavedAt] = useState('');
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<{ ok: boolean; message: string } | null>(null);

  const saveEndpoint = () => {
    const issue = validateEndpoint(form.endpoint);
    if (issue) {
      setProblem(issue);
      return;
    }
    updateAutomation({
      endpoint: form.endpoint.trim().replace(/\/$/, ''),
      model: form.model.trim(),
      maxReplyChars: form.maxReplyChars,
      citeSources: form.citeSources,
    });
    setProblem('');
    setSavedAt(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }));
  };

  const runTest = async () => {
    setTesting(true);
    setTest(null);
    const started = performance.now();
    const reply = await requestAiPhrasing({
      question: SAMPLE_QUESTION,
      grounded: SAMPLE_GROUNDED,
      source: 'knowledge',
    });
    const ms = Math.round(performance.now() - started);
    setTesting(false);
    setTest(
      reply
        ? {
            ok: true,
            message: `Phrased in ${ms} ms — ${reply.length} characters, prices and guardrails intact.`,
          }
        : {
            ok: false,
            message:
              'No usable reply — Aseel keeps the grounded answer. Check the endpoint, its CORS headers and the model key on the server.',
          },
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-hairline bg-white px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone={status.effective === 'ai-assisted' ? 'gold' : 'emerald'}>{status.label}</Pill>
          <span className="text-[10.5px] text-stone">
            {status.effective === 'ai-assisted'
              ? `Grounded answers, rephrased by ${config.model}.`
              : 'Answers come from the catalogue, knowledge base and journal.'}
          </span>
        </div>
        <a
          href="#automation-contract"
          className="text-[10.5px] font-semibold text-emerald underline underline-offset-4"
        >
          Endpoint contract
        </a>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <Panel
          title="Conversation mode"
          description="Grounded means no model call at all — the safest setting for a kiosk."
        >
          <div className="grid gap-2 p-5 sm:grid-cols-2">
            {(
              [
                {
                  id: 'grounded' as const,
                  title: 'Grounded only',
                  body: 'Aseel answers from the showroom record, the live catalogue, your knowledge base and the care journal. Nothing leaves the browser unless a form is submitted.',
                },
                {
                  id: 'ai-assisted' as const,
                  title: 'AI-assisted phrasing',
                  body: 'The same grounded answer is sent to your own endpoint to be rephrased. Facts, prices, the stock caveat and medical refusals are protected and kept.',
                },
              ]
            ).map((option) => {
              const active = config.mode === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updateAutomation({ mode: option.id })}
                  className={`rounded-2xl border px-4 py-3 text-start transition ${
                    active
                      ? 'border-emerald bg-emerald-mist'
                      : 'border-hairline bg-white hover:border-emerald/40'
                  }`}
                >
                  <span className="flex items-center gap-2 text-[12px] font-bold text-ink">
                    {active ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald" aria-hidden="true" />
                    ) : (
                      <span
                        className="h-3.5 w-3.5 rounded-full border border-hairline"
                        aria-hidden="true"
                      />
                    )}
                    {option.title}
                  </span>
                  <span className="mt-1 block text-[10.5px] leading-relaxed text-stone">
                    {option.body}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="border-t border-hairline px-5 py-3 text-[10.5px] leading-relaxed text-stone">
            {status.detail}
          </p>
        </Panel>

        <Panel title="Safe actions" description="What Aseel may do on its own. All local-first.">
          <ul className="divide-y divide-hairline">
            {SAFE_ACTION_OPTIONS.map((option) => {
              const on = config.actions[option.key];
              return (
                <li key={option.key} className="flex items-start justify-between gap-4 px-5 py-3">
                  <div className="min-w-0">
                    <p className="text-[12px] font-semibold text-ink">{option.label}</p>
                    <p className="mt-0.5 text-[10.5px] leading-relaxed text-stone">{option.hint}</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={on}
                    aria-label={`${option.label}: ${on ? 'on' : 'off'}`}
                    onClick={() =>
                      updateAutomation({
                        actions: { ...config.actions, [option.key]: !on },
                      })
                    }
                    className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition ${
                      on ? 'bg-emerald' : 'bg-hairline'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
                        on ? 'start-[22px]' : 'start-0.5'
                      }`}
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <Panel
          title="Endpoint & reply policy"
          description="A non-secret address of your own AI function. The model key stays on the server."
        >
          <div className="grid gap-3 p-5 sm:grid-cols-2">
            <Field
              label="AI function endpoint"
              hint="POST, JSON in and JSON out. Leave empty to keep grounded-only answers."
              className="sm:col-span-2"
            >
              <input
                value={form.endpoint}
                onChange={(event) => {
                  setForm({ ...form, endpoint: event.target.value });
                  setProblem('');
                }}
                placeholder="https://<project>.supabase.co/functions/v1/paw-nest-ai"
                spellCheck={false}
                dir="ltr"
                className="input-field font-mono text-[11px]"
              />
            </Field>
            <Field label="Model name" hint="Sent to your function; it decides what to run.">
              <input
                value={form.model}
                onChange={(event) => setForm({ ...form, model: event.target.value })}
                spellCheck={false}
                dir="ltr"
                className="input-field font-mono text-[11px]"
              />
            </Field>
            <Field label="Maximum reply length" hint="Characters. 200–2000.">
              <input
                type="number"
                min={200}
                max={2000}
                step={50}
                value={form.maxReplyChars}
                onChange={(event) =>
                  setForm({ ...form, maxReplyChars: Number(event.target.value) })
                }
                className="input-field text-[12px]"
              />
            </Field>
            <label className="flex items-start gap-2 text-[10.5px] leading-relaxed text-stone sm:col-span-2">
              <input
                type="checkbox"
                checked={form.citeSources}
                onChange={(event) => setForm({ ...form, citeSources: event.target.checked })}
                className="mt-0.5 h-3.5 w-3.5 accent-emerald"
              />
              Ask the model to keep the citation wording, so the source line under a reply still
              matches the catalogue, knowledge base or journal entry behind it.
            </label>
          </div>
          {problem && (
            <p role="alert" className="px-5 pb-2 text-[10.5px] leading-relaxed text-terracotta">
              {problem}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline px-5 py-3">
            <span className="text-[10px] text-stone">
              {savedAt ? `Saved at ${savedAt}` : 'Shown to this browser only until saved.'}
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void runTest()}
                disabled={testing || !config.endpoint}
                className="btn-outline px-3 py-1.5 text-[10.5px]"
              >
                <Plug className="h-3 w-3" aria-hidden="true" />
                {testing ? 'Testing…' : 'Test saved settings'}
              </button>
              <button type="button" onClick={saveEndpoint} className="btn-primary px-4 py-2 text-[11px]">
                Save endpoint
              </button>
            </div>
          </div>
          {test && (
            <p
              role="status"
              className={`mx-5 mb-4 rounded-xl border px-3 py-2 text-[10.5px] leading-relaxed ${
                test.ok
                  ? 'border-emerald/25 bg-emerald-mist text-emerald'
                  : 'border-gold/40 bg-sand/70 text-stone'
              }`}
            >
              {test.message}
            </p>
          )}
        </Panel>

        <div className="space-y-4">
          <Panel
            title="Guarded actions"
            description="Deliberately not switchable here — they need a staff session on the server."
          >
            <ul className="divide-y divide-hairline">
              {GUARDED_ACTIONS.map((action) => (
                <li key={action.label} className="flex items-start gap-2.5 px-5 py-3">
                  <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stone" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-[11.5px] font-semibold text-ink">{action.label}</p>
                    <p className="mt-0.5 text-[10.5px] leading-relaxed text-stone">{action.reason}</p>
                  </div>
                </li>
              ))}
            </ul>
            <p className="flex items-start gap-2 border-t border-hairline px-5 py-3 text-[10px] leading-relaxed text-stone">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-ink" aria-hidden="true" />
              Aseel prepares, a person confirms. WhatsApp stays the customer’s own send, and the desk
              confirms stock and orders in the chat.
            </p>
          </Panel>

          <Panel
            title="Where the key lives"
            description="Never in this browser — not in localStorage, not in the build."
          >
            <div className="space-y-2 p-5 text-[10.5px] leading-relaxed text-stone">
              <p className="flex items-start gap-2">
                <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-ink" aria-hidden="true" />
                Put the model key in the endpoint’s own secrets (for Supabase, that is{' '}
                <code className="font-mono text-[10px] text-emerald">supabase secrets set</code> on
                the function). This panel only stores the address it is reached at.
              </p>
              <p>
                Anything that looks like a key or token is refused by this field, so a copied URL
                cannot leak a credential into the kiosk cache.
              </p>
            </div>
          </Panel>
        </div>
      </div>

      <Panel
        title="Endpoint contract"
        description="Implement this in your function; nothing else is requested from it."
      >
        <div id="automation-contract" className="grid gap-3 p-5 text-[10.5px] leading-relaxed text-stone lg:grid-cols-2">
          <div>
            <p className="mb-1 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-stone">
              Request · POST JSON
            </p>
            <pre className="overflow-x-auto rounded-xl bg-ivory p-3 font-mono text-[10px] leading-relaxed text-ink">
{`{
  "question": "…",
  "grounded": "the answer Aseel already trusts",
  "source": "catalog | knowledge | journal | showroom",
  "model": "pawnest-aseel",
  "maxChars": 600,
  "policy": { "citeSources": true, "keepGuardrails": true },
  "history": [{ "role": "visitor", "text": "…" }]
}`}
            </pre>
          </div>
          <div>
            <p className="mb-1 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-stone">
              Response
            </p>
            <pre className="overflow-x-auto rounded-xl bg-ivory p-3 font-mono text-[10px] leading-relaxed text-ink">
{`{ "answer": "rephrased answer only" }`}
            </pre>
            <p className="mt-2">
              A reply that drops a quoted price, or arrives empty, late or with an error, is
              discarded — the visitor sees the grounded answer instead. The medical refusal is never
              sent to the endpoint at all.
            </p>
          </div>
        </div>
      </Panel>
    </div>
  );
}
