import { useEffect, useState } from 'react'
import { Compass, Play, RotateCcw, Settings2, Sparkles } from 'lucide-react'
import { BriefDashboard } from './components/BriefDashboard'
import { PipelineTrace } from './components/PipelineTrace'
import { streamScoutSSE } from './sse'
import type { AgentConfig, CompletePayload, InterruptPayload, NodeEvent } from './types'

export function App() {
  const [config, setConfig] = useState<AgentConfig | null>(null)
  const [provider, setProvider] = useState('groq')
  const [model, setModel] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [jobsProvider, setJobsProvider] = useState('auto')
  const [currency, setCurrency] = useState('INR')
  const [skipPlanReview, setSkipPlanReview] = useState(true)

  const [rawRequest, setRawRequest] = useState('')
  const [draftJd, setDraftJd] = useState('')

  const [isRunning, setIsRunning] = useState(false)
  const [threadId, setThreadId] = useState<string | null>(null)
  const [events, setEvents] = useState<NodeEvent[]>([])
  const [interrupt, setInterrupt] = useState<InterruptPayload | null>(null)
  const [clarifyAnswers, setClarifyAnswers] = useState<Record<string, string>>({})
  const [planTitles, setPlanTitles] = useState('')
  const [planLocation, setPlanLocation] = useState('')
  const [planDays, setPlanDays] = useState(30)

  const [result, setResult] = useState<CompletePayload | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    fetch('/api/config')
      .then((r) => r.json())
      .then((cfg: AgentConfig) => {
        setConfig(cfg)
        setProvider(cfg.env_provider || 'groq')
        setModel(cfg.env_model || cfg.default_models[cfg.env_provider] || '')
        setJobsProvider(cfg.env_jobs_provider || 'auto')
      })
      .catch(() => {})
  }, [])

  const handleProviderChange = (next: string) => {
    setProvider(next)
    if (config) {
      setModel(
        next === config.env_provider && config.env_model
          ? config.env_model
          : config.default_models[next] || '',
      )
    }
  }

  const sseHandlers = {
    onStarted: (tid: string) => setThreadId(tid),
    onNodeUpdate: (ev: NodeEvent) => setEvents((prev) => [...prev, ev]),
    onInterrupt: (tid: string, payload: InterruptPayload) => {
      setThreadId(tid)
      setInterrupt(payload)
      setIsRunning(false)
      if (payload.type === 'clarification') {
        const init: Record<string, string> = {}
        ;(payload.questions || []).forEach((q) => {
          init[q] = ''
        })
        setClarifyAnswers(init)
      } else if (payload.type === 'plan_review') {
        setPlanTitles((payload.search_plan?.title_variants || []).join(', '))
        setPlanLocation(payload.search_plan?.location || '')
        setPlanDays(payload.search_plan?.date_days || 30)
      }
    },
    onComplete: (data: CompletePayload) => {
      setResult(data)
      setInterrupt(null)
      setIsRunning(false)
    },
    onError: (msg: string) => {
      setErrorMsg(msg)
      setIsRunning(false)
    },
  }

  const startRun = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!rawRequest.trim()) return
    setIsRunning(true)
    setEvents([])
    setResult(null)
    setInterrupt(null)
    setErrorMsg(null)

    try {
      await streamScoutSSE(
        '/api/scout/start',
        {
          raw_request: rawRequest.trim(),
          draft_jd: draftJd.trim() || null,
          currency,
          skip_plan_review: skipPlanReview,
          llm_provider: provider,
          llm_model: model.trim() || null,
          llm_api_key: apiKey.trim() || null,
          jobs_provider: jobsProvider,
        },
        sseHandlers,
      )
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
      setIsRunning(false)
    }
  }

  const resumeRun = async (resumeValue: unknown) => {
    if (!threadId) return
    setIsRunning(true)
    setInterrupt(null)
    setErrorMsg(null)

    try {
      await streamScoutSSE(
        '/api/scout/resume',
        {
          thread_id: threadId,
          resume_value: resumeValue,
          llm_provider: provider,
          llm_model: model.trim() || null,
          llm_api_key: apiKey.trim() || null,
          jobs_provider: jobsProvider,
        },
        sseHandlers,
      )
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
      setIsRunning(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-zinc-900">
      {/* Top Bar */}
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-700 text-white">
              <Compass className="h-4 w-4" />
            </div>
            <div>
              <span className="text-sm font-bold tracking-tight text-zinc-900">
                Talent Market Scout
              </span>
              <span className="ml-2 rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 font-mono text-[10px] text-stone-600">
                LangGraph + Joveo
              </span>
            </div>
          </div>
          <button
            onClick={() => {
              setEvents([])
              setResult(null)
              setInterrupt(null)
              setErrorMsg(null)
              setThreadId(null)
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            New Session
          </button>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12">
        {/* Left Sidebar: Agent Configuration */}
        <aside className="lg:col-span-3 space-y-4">
          <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs space-y-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-stone-500">
              <Settings2 className="h-3.5 w-3.5" />
              Configuration
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700">LLM Provider</label>
              <select
                value={provider}
                onChange={(e) => handleProviderChange(e.target.value)}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs focus:border-emerald-600 focus:outline-none"
              >
                {(config?.providers || ['groq', 'gemini', 'openai', 'anthropic', 'ollama']).map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700">LLM Model</label>
              <input
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="e.g. openai/gpt-oss-20b"
                className="mt-1 w-full rounded-lg border border-stone-300 px-2.5 py-1.5 font-mono text-xs focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700">
                API Key <span className="text-stone-400">(optional if in .env)</span>
              </label>
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="Override .env key"
                className="mt-1 w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700">Jobs Data Source</label>
              <select
                value={jobsProvider}
                onChange={(e) => setJobsProvider(e.target.value)}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs focus:border-emerald-600 focus:outline-none"
              >
                <option value="all">All Sources (Adzuna + JSearch)</option>
                <option value="adzuna">Adzuna</option>
                <option value="jsearch">JSearch (OpenWebNinja / RapidAPI)</option>
                <option value="remotive">Remotive (Remote only)</option>
                <option value="auto">Auto</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700">Preferred Currency</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs focus:border-emerald-600 focus:outline-none"
              >
                {['INR', 'USD', 'GBP', 'EUR', 'CAD', 'AUD'].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <label className="flex items-center gap-2 pt-1 text-xs text-stone-700 cursor-pointer">
              <input
                type="checkbox"
                checked={!skipPlanReview}
                onChange={(e) => setSkipPlanReview(!e.target.checked)}
                className="rounded border-stone-300 text-emerald-600 focus:ring-emerald-600"
              />
              Pause to review Search Plan (HITL #2)
            </label>
          </div>
        </aside>

        {/* Main Workspace */}
        <main className="lg:col-span-9 space-y-5">
          {/* Prompt Form */}
          <form
            onSubmit={startRun}
            className="rounded-xl border border-stone-200 bg-white p-5 shadow-xs space-y-4"
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-stone-700">Hiring Request</label>
                <input
                  value={rawRequest}
                  onChange={(e) => setRawRequest(e.target.value)}
                  placeholder="e.g. 'Data Analyst, Bangalore' or 'Engineer, Texas'"
                  className="mt-1.5 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {['Data Analyst, Bangalore', 'Data Analyst', 'Engineer, Texas'].map((ex) => (
                    <button
                      type="button"
                      key={ex}
                      onClick={() => setRawRequest(ex)}
                      className="rounded-md border border-stone-200 bg-stone-50 px-2 py-0.5 text-[11px] text-stone-600 hover:bg-stone-100"
                    >
                      <Sparkles className="mr-1 inline h-2.5 w-2.5 text-emerald-600" />
                      {ex}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700">
                  Optional Draft JD <span className="font-normal text-stone-400">(for Skill Gap Check)</span>
                </label>
                <textarea
                  rows={3}
                  value={draftJd}
                  onChange={(e) => setDraftJd(e.target.value)}
                  placeholder="Paste an existing job description to compare against market demand..."
                  className="mt-1.5 w-full rounded-lg border border-stone-300 px-3 py-2 text-xs focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isRunning || !rawRequest.trim()}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <Play className="h-4 w-4" />
                {isRunning ? 'Scouting Market...' : 'Scout Talent Market'}
              </button>
            </div>
          </form>

          {/* Live LangGraph Execution Trace */}
          {(events.length > 0 || isRunning || interrupt) && (
            <PipelineTrace
              events={events}
              isRunning={isRunning}
              isPaused={Boolean(interrupt)}
              totalMs={result?.total_ms}
            />
          )}

          {/* Error Banner */}
          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              <strong>Agent execution failed:</strong> {errorMsg}
            </div>
          )}

          {/* HITL Pause Card */}
          {interrupt && (
            <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-5 space-y-4">
              {interrupt.type === 'clarification' ? (
                <>
                  <div>
                    <h3 className="text-sm font-bold text-amber-900">
                      Human-in-the-Loop Pause: Clarification Needed
                    </h3>
                    <p className="text-xs text-amber-800">
                      The request is missing key details. Answer below to resume the LangGraph run.
                    </p>
                  </div>
                  <div className="space-y-3">
                    {(interrupt.questions || []).map((q, i) => (
                      <div key={q}>
                        <label className="block text-xs font-medium text-amber-950">
                          {i + 1}. {q}
                        </label>
                        <input
                          value={clarifyAnswers[q] || ''}
                          onChange={(e) =>
                            setClarifyAnswers((prev) => ({ ...prev, [q]: e.target.value }))
                          }
                          className="mt-1 w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-sm focus:border-emerald-600 focus:outline-none"
                        />
                      </div>
                    ))}
                  </div>
                  <button
                    onClick={() => resumeRun(clarifyAnswers)}
                    className="rounded-lg bg-amber-700 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-800"
                  >
                    Resume Agent
                  </button>
                </>
              ) : (
                <>
                  <div>
                    <h3 className="text-sm font-bold text-amber-900">
                      Human-in-the-Loop Pause: Review Search Plan
                    </h3>
                    <p className="text-xs text-amber-800">
                      Adjust title variants, location, or lookback window before fetching jobs.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-amber-950">
                        Title Variants (comma-separated)
                      </label>
                      <input
                        value={planTitles}
                        onChange={(e) => setPlanTitles(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-amber-950">Location</label>
                      <input
                        value={planLocation}
                        onChange={(e) => setPlanLocation(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                  <button
                    onClick={() =>
                      resumeRun({
                        title_variants: planTitles
                          .split(',')
                          .map((t) => t.trim())
                          .filter(Boolean),
                        location: planLocation.trim(),
                        date_days: Number(planDays) || 30,
                      })
                    }
                    className="rounded-lg bg-amber-700 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-800"
                  >
                    Approve & Fetch Postings
                  </button>
                </>
              )}
            </div>
          )}

          {/* Final Market Brief Dashboard */}
          {result && <BriefDashboard data={result} />}
        </main>
      </div>
    </div>
  )
}

export default App
