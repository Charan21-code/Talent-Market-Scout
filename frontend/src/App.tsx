import { useEffect, useState } from 'react'
import { Compass, Home, Play, RotateCcw, Settings2, Sparkles } from 'lucide-react'
import { BriefDashboard } from './components/BriefDashboard'
import { LandingPage } from './components/LandingPage'
import { PipelineTrace } from './components/PipelineTrace'
import { streamScoutSSE } from './sse'
import type { AgentConfig, CompletePayload, InterruptPayload, NodeEvent } from './types'

export function App() {
  const [view, setView] = useState<'landing' | 'workspace'>('landing')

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
  const [isTimelineFocused, setIsTimelineFocused] = useState(false)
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
      setIsTimelineFocused(true)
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
      setIsTimelineFocused(false)
    },
  }

  const startRun = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!rawRequest.trim()) return
    setIsRunning(true)
    setIsTimelineFocused(true)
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
      setIsTimelineFocused(false)
    }
  }

  const resumeRun = async (resumeValue: unknown) => {
    if (!threadId) return
    setIsRunning(true)
    setIsTimelineFocused(true)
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
      setIsTimelineFocused(false)
    }
  }

  const handleLaunchWorkspace = (prefill?: string) => {
    if (prefill) {
      setRawRequest(prefill)
    }
    setView('workspace')
  }

  const resetSession = () => {
    setEvents([])
    setResult(null)
    setInterrupt(null)
    setErrorMsg(null)
    setThreadId(null)
    setIsTimelineFocused(false)
  }

  return (
    <div className="min-h-screen text-zinc-100">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#090B10]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => setView('landing')}
            className="flex items-center gap-3 text-left transition-opacity hover:opacity-90 cursor-pointer"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 text-zinc-950 shadow-[0_0_20px_rgba(16,185,129,0.35)]">
              <Compass className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold tracking-tight text-white">
                  Talent Market Scout
                </span>
                <span className="rounded-md border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                  LangGraph + Joveo
                </span>
              </div>
              <p className="hidden text-[11px] text-zinc-400 sm:block">
                Real-Time Compensation &amp; Skill Intelligence
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setView('landing')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                view === 'landing'
                  ? 'border border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                  : 'border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
              }`}
            >
              <Home className="h-3.5 w-3.5" />
              Overview
            </button>

            <button
              type="button"
              onClick={() => setView('workspace')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                view === 'workspace'
                  ? 'border border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                  : 'border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
              }`}
            >
              <Compass className="h-3.5 w-3.5" />
              Workspace
            </button>

            {view === 'workspace' && (
              <button
                type="button"
                onClick={resetSession}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/10 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                New Session
              </button>
            )}
          </div>
        </div>
      </header>

      {view === 'landing' ? (
        <LandingPage onLaunch={handleLaunchWorkspace} />
      ) : (
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12 animate-fade-up">
          {/* Left Sidebar: Agent Configuration */}
          <aside className="lg:col-span-3 space-y-4">
            <div className="glass-card rounded-2xl p-4 space-y-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
                <Settings2 className="h-3.5 w-3.5" />
                Configuration
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300">LLM Provider</label>
                <select
                  value={provider}
                  onChange={(e) => handleProviderChange(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B0E16] px-2.5 py-2 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                >
                  {(config?.providers || ['groq', 'gemini', 'openai', 'anthropic', 'ollama']).map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300">LLM Model</label>
                <input
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="e.g. openai/gpt-oss-20b"
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B0E16] px-2.5 py-2 font-mono text-xs text-zinc-100 placeholder-zinc-600 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300">
                  API Key <span className="text-zinc-500">(optional if in .env)</span>
                </label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="Override .env key"
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B0E16] px-2.5 py-2 text-xs text-zinc-100 placeholder-zinc-600 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300">Jobs Data Source</label>
                <select
                  value={jobsProvider}
                  onChange={(e) => setJobsProvider(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B0E16] px-2.5 py-2 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                >
                  <option value="all">All Sources (Adzuna + JSearch)</option>
                  <option value="adzuna">Adzuna</option>
                  <option value="jsearch">JSearch (OpenWebNinja / RapidAPI)</option>
                  <option value="remotive">Remotive (Remote only)</option>
                  <option value="auto">Auto</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300">Preferred Currency</label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B0E16] px-2.5 py-2 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                >
                  {['INR', 'USD', 'GBP', 'EUR', 'CAD', 'AUD'].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-2 pt-1 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!skipPlanReview}
                  onChange={(e) => setSkipPlanReview(!e.target.checked)}
                  className="rounded border-white/20 bg-[#0B0E16] text-emerald-500 focus:ring-emerald-500"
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
              className="glass-card rounded-2xl p-5 space-y-4"
            >
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-zinc-300">Hiring Request</label>
                  <input
                    value={rawRequest}
                    onChange={(e) => setRawRequest(e.target.value)}
                    placeholder="e.g. 'Data Analyst, Bangalore' or 'Engineer, Texas'"
                    className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0B0E16] px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 focus:border-emerald-500 focus:outline-none"
                  />
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {['Data Analyst, Bangalore', 'Data Analyst', 'Engineer, Texas'].map((ex) => (
                      <button
                        type="button"
                        key={ex}
                        onClick={() => setRawRequest(ex)}
                        className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-300 transition-colors hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-white cursor-pointer"
                      >
                        <Sparkles className="mr-1 inline h-2.5 w-2.5 text-emerald-400" />
                        {ex}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-300">
                    Optional Draft JD <span className="font-normal text-zinc-500">(for Skill Gap Check)</span>
                  </label>
                  <textarea
                    rows={3}
                    value={draftJd}
                    onChange={(e) => setDraftJd(e.target.value)}
                    placeholder="Paste an existing job description to compare against market demand..."
                    className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0B0E16] px-3.5 py-2 text-xs text-white placeholder-zinc-600 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={isRunning || !rawRequest.trim()}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-5 py-2.5 text-sm font-bold text-zinc-950 shadow-[0_0_24px_rgba(16,185,129,0.3)] transition-all hover:scale-[1.02] hover:shadow-[0_0_32px_rgba(16,185,129,0.5)] disabled:opacity-40 disabled:hover:scale-100 cursor-pointer"
                >
                  <Play className="h-4 w-4" />
                  {isRunning ? 'Scouting Market...' : 'Scout Talent Market'}
                </button>
              </div>
            </form>

            {/* Live LangGraph Execution Trace + Spotlight Overlay */}
            {(events.length > 0 || isRunning || interrupt) && (
              <PipelineTrace
                events={events}
                isRunning={isRunning}
                isPaused={Boolean(interrupt)}
                totalMs={result?.total_ms}
                isFocused={isTimelineFocused}
                onToggleFocus={setIsTimelineFocused}
                interrupt={interrupt}
                clarifyAnswers={clarifyAnswers}
                onClarifyChange={(q, val) =>
                  setClarifyAnswers((prev) => ({ ...prev, [q]: val }))
                }
                onResumeClarify={() => resumeRun(clarifyAnswers)}
                planTitles={planTitles}
                onPlanTitlesChange={setPlanTitles}
                planLocation={planLocation}
                onPlanLocationChange={setPlanLocation}
                onResumePlan={() =>
                  resumeRun({
                    title_variants: planTitles
                      .split(',')
                      .map((t) => t.trim())
                      .filter(Boolean),
                    location: planLocation.trim(),
                    date_days: Number(planDays) || 30,
                  })
                }
                hasResult={Boolean(result)}
              />
            )}

            {/* Error Banner */}
            {errorMsg && (
              <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">
                <strong>Agent execution failed:</strong> {errorMsg}
              </div>
            )}

            {/* Final Market Brief Dashboard */}
            {result && <BriefDashboard data={result} />}
          </main>
        </div>
      )}
    </div>
  )
}

export default App
