import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, Compass, History, Home, Play, RotateCcw, Settings2, Sparkles, Square, X } from 'lucide-react'
import { AmbientBackground } from './components/AmbientBackground'
import { BriefDashboard } from './components/BriefDashboard'
import { LandingPage } from './components/LandingPage'
import { PipelineTrace } from './components/PipelineTrace'
import { streamScoutSSE } from './sse'
import type { AgentConfig, CompletePayload, InterruptPayload, NodeEvent, RecentRunSummary } from './types'

export function App() {
  const [view, setView] = useState<'landing' | 'workspace'>('landing')
  const [showConfig, setShowConfig] = useState(false)

  const [config, setConfig] = useState<AgentConfig | null>(null)
  const [provider, setProvider] = useState('groq')
  const [model, setModel] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [baseUrl, setBaseUrl] = useState('')
  const [jobsProvider, setJobsProvider] = useState('auto')
  const [currency, setCurrency] = useState('INR')
  const [dateDays, setDateDays] = useState(30)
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
  const [planSeniority, setPlanSeniority] = useState('')
  const [planDays, setPlanDays] = useState(30)

  const [result, setResult] = useState<CompletePayload | null>(null)
  const [recentRuns, setRecentRuns] = useState<RecentRunSummary[]>([])
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const refreshRecentRuns = () => {
    fetch('/api/runs')
      .then((r) => (r.ok ? r.json() : []))
      .then((items: RecentRunSummary[]) => setRecentRuns(items))
      .catch(() => {})
  }

  useEffect(() => {
    fetch('/api/config')
      .then((r) => r.json())
      .then((cfg: AgentConfig) => {
        setConfig(cfg)
        setProvider(cfg.env_provider || 'groq')
        setModel(cfg.env_model || cfg.default_models[cfg.env_provider] || '')
        setJobsProvider(cfg.env_jobs_provider || 'auto')
      })
      .catch(() => { })
    refreshRecentRuns()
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
          ; (payload.questions || []).forEach((q) => {
            init[q] = ''
          })
        setClarifyAnswers(init)
      } else if (payload.type === 'plan_review') {
        setPlanTitles((payload.search_plan?.title_variants || []).join(', '))
        setPlanLocation(payload.search_plan?.location || '')
        setPlanSeniority(payload.seniority || '')
        setPlanDays(payload.search_plan?.date_days || 30)
      }
    },
    onComplete: (data: CompletePayload) => {
      setResult(data)
      setInterrupt(null)
      setIsRunning(false)
      refreshRecentRuns()
      // Automatically minimize the spotlight overlay after a brief beat so Market Brief is visible
      window.setTimeout(() => {
        setIsTimelineFocused(false)
      }, 650)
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
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    setIsRunning(true)
    setIsTimelineFocused(true)
    setShowConfig(false)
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
          date_days: dateDays,
          skip_plan_review: skipPlanReview,
          llm_provider: provider,
          llm_model: model.trim() || null,
          llm_api_key: apiKey.trim() || null,
          llm_base_url: baseUrl.trim() || null,
          jobs_provider: jobsProvider,
        },
        sseHandlers,
        controller.signal,
      )
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      setErrorMsg(err instanceof Error ? err.message : String(err))
      setIsRunning(false)
      setIsTimelineFocused(false)
    }
  }

  const resumeRun = async (resumeValue: unknown) => {
    if (!threadId) return
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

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
          llm_base_url: baseUrl.trim() || null,
          jobs_provider: jobsProvider,
        },
        sseHandlers,
        controller.signal,
      )
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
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

  const loadRecentRun = async (tid: string) => {
    abortRef.current?.abort()
    setIsRunning(false)
    setInterrupt(null)
    setErrorMsg(null)
    setIsTimelineFocused(false)
    try {
      const r = await fetch(`/api/runs/${tid}`)
      if (!r.ok) throw new Error(`Failed to load run (${r.status})`)
      const data: CompletePayload = await r.json()
      setThreadId(data.thread_id)
      setResult(data)
      setEvents(
        (data.execution_trace || []).length > 0
          ? [
              {
                node: 'write_brief',
                elapsed_ms: data.total_ms || 0,
                trace: data.execution_trace || [],
                errors: data.errors || [],
              },
            ]
          : [],
      )
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
    }
  }

  const deleteRecentRun = async (e: React.MouseEvent, tid: string) => {
    e.stopPropagation()
    try {
      const r = await fetch(`/api/runs/${tid}`, { method: 'DELETE' })
      if (!r.ok) return
      setRecentRuns((prev) => prev.filter((item) => item.thread_id !== tid))
      if (threadId === tid) {
        resetSession()
      }
    } catch {
      // ignore transient errors
    }
  }

  const resetSession = () => {
    abortRef.current?.abort()
    setIsRunning(false)
    setEvents([])
    setResult(null)
    setInterrupt(null)
    setErrorMsg(null)
    setThreadId(null)
    setRawRequest('')
    setDraftJd('')
    setClarifyAnswers({})
    setPlanTitles('')
    setPlanLocation('')
    setPlanSeniority('')
    setIsTimelineFocused(false)
  }

  return (
    <div className="relative min-h-screen text-[#FAF6EE]">
      <AmbientBackground />
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#09090B]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => setView('landing')}
            className="flex items-center gap-3 text-left transition-opacity hover:opacity-90 cursor-pointer"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#F3DFA2] via-[#E2C275] to-[#B89852] text-[#09090B] shadow-[0_0_20px_rgba(226,194,117,0.28)]">
              <Compass className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold tracking-tight text-[#FAF6EE]">
                  Talent Market Scout
                </span>

              </div>
              <p className="hidden text-[11px] text-[#8E887E] sm:block">
                Real-Time Compensation &amp; Skill Intelligence
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setView('landing')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${view === 'landing'
                  ? 'border border-[#E2C275]/40 bg-[#E2C275]/15 text-[#F3DFA2]'
                  : 'border border-white/10 bg-white/[0.04] text-[#C8C1B4] hover:bg-white/10'
                }`}
            >
              <Home className="h-3.5 w-3.5" />
              Overview
            </button>

            <button
              type="button"
              onClick={() => setView('workspace')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${view === 'workspace'
                  ? 'border border-[#E2C275]/40 bg-[#E2C275]/15 text-[#F3DFA2]'
                  : 'border border-white/10 bg-white/[0.04] text-[#C8C1B4] hover:bg-white/10'
                }`}
            >
              <Compass className="h-3.5 w-3.5" />
              Workspace
            </button>

            {view === 'workspace' && (
              <button
                type="button"
                onClick={resetSession}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-[#C8C1B4] transition-colors hover:bg-white/10 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                New Session
              </button>
            )}
          </div>
        </div>
      </header>

      {view === 'landing' ? (
        <div className="relative z-10">
          <LandingPage onLaunch={handleLaunchWorkspace} />
        </div>
      ) : (
        <main className="relative z-10 mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6 animate-fade-up">
          {/* Full-Width Command Deck + Collapsible Configuration */}
          <form onSubmit={startRun} className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
            {/* Top Status & Config Toggle Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3.5">
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#8FB996] opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-[#8FB996]" />
                </span>
                <span className="font-mono uppercase tracking-wider text-[#E2C275] font-semibold">
                  Scout Command Deck
                </span>
                <span className="text-white/15">•</span>
                <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[#C8C1B4]">
                  {provider}
                  {model ? ` · ${model}` : ''}
                </span>
                <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[#C8C1B4]">
                  src: {jobsProvider}
                </span>
                <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[#C8C1B4]">
                  {currency}
                </span>
                <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[#C8C1B4]">
                  {dateDays}d lookback
                </span>
              </div>

              <button
                type="button"
                onClick={() => setShowConfig((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-[#FAF6EE] transition-colors hover:border-[#E2C275]/40 hover:bg-[#E2C275]/10 cursor-pointer"
              >
                <Settings2 className="h-3.5 w-3.5 text-[#E2C275]" />
                <span>Configure</span>
                {showConfig ? (
                  <ChevronUp className="h-3.5 w-3.5 text-[#8E887E]" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-[#8E887E]" />
                )}
              </button>
            </div>

            {/* Collapsible Inline Configuration Drawer */}
            {showConfig && (
              <div className="grid grid-cols-1 gap-3.5 rounded-xl border border-[#E2C275]/20 bg-[#0B0B0E] p-4 sm:grid-cols-2 lg:grid-cols-6 animate-fade-up">
                <div>
                  <label className="block text-[11px] font-medium text-[#C8C1B4]">LLM Provider</label>
                  <select
                    value={provider}
                    onChange={(e) => handleProviderChange(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#141418] px-2.5 py-1.5 text-xs text-[#FAF6EE] focus:border-[#E2C275] focus:outline-none"
                  >
                    {(config?.providers || ['groq', 'gemini', 'openai', 'anthropic', 'ollama', 'openai_compatible']).map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#C8C1B4]">LLM Model</label>
                  <input
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="e.g. openai/gpt-oss-20b"
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#141418] px-2.5 py-1.5 font-mono text-xs text-[#FAF6EE] placeholder-[#6F6A61] focus:border-[#E2C275] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#C8C1B4]">API Key (optional)</label>
                  <input
                    type="password"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder="Override .env key"
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#141418] px-2.5 py-1.5 text-xs text-[#FAF6EE] placeholder-[#6F6A61] focus:border-[#E2C275] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#C8C1B4]">Jobs Data Source</label>
                  <select
                    value={jobsProvider}
                    onChange={(e) => setJobsProvider(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#141418] px-2.5 py-1.5 text-xs text-[#FAF6EE] focus:border-[#E2C275] focus:outline-none"
                  >
                    <option value="all">All Sources (Adzuna + JSearch)</option>
                    <option value="adzuna">Adzuna</option>
                    <option value="jsearch">JSearch (OpenWebNinja / RapidAPI)</option>
                    <option value="remotive">Remotive (Remote only)</option>
                    <option value="auto">Auto</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#C8C1B4]">Preferred Currency</label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#141418] px-2.5 py-1.5 text-xs text-[#FAF6EE] focus:border-[#E2C275] focus:outline-none"
                  >
                    {['INR', 'USD', 'GBP', 'EUR', 'CAD', 'AUD'].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#C8C1B4]">Lookback Window</label>
                  <select
                    value={dateDays}
                    onChange={(e) => setDateDays(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#141418] px-2.5 py-1.5 text-xs text-[#FAF6EE] focus:border-[#E2C275] focus:outline-none"
                  >
                    <option value={7}>Last 7 days</option>
                    <option value={14}>Last 14 days</option>
                    <option value={30}>Last 30 days (Default)</option>
                    <option value={60}>Last 60 days</option>
                    <option value={90}>Last 90 days</option>
                  </select>
                </div>

                {(provider === 'ollama' || provider === 'openai_compatible') && (
                  <div className="sm:col-span-2 lg:col-span-3">
                    <label className="block text-[11px] font-medium text-[#C8C1B4]">
                      Local Endpoint Base URL
                    </label>
                    <input
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                      placeholder={provider === 'ollama' ? 'http://localhost:11434' : 'http://localhost:1234/v1'}
                      className="mt-1 w-full rounded-lg border border-white/10 bg-[#141418] px-2.5 py-1.5 font-mono text-xs text-[#FAF6EE] placeholder-[#6F6A61] focus:border-[#E2C275] focus:outline-none"
                    />
                  </div>
                )}

                <div className="sm:col-span-2 lg:col-span-6 rounded-lg border border-[#E2C275]/25 bg-[#E2C275]/5 px-3 py-2 text-[11px] text-[#E2C275]">
                  <strong>Live Deployment Note:</strong> Only <strong>Gemini</strong> and <strong>Groq</strong> have pre-configured server API keys. To use OpenAI, Anthropic, or other providers, enter your own API key above.
                </div>

                <label className="sm:col-span-2 lg:col-span-6 flex items-center gap-2 pt-1 text-xs text-[#C8C1B4] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!skipPlanReview}
                    onChange={(e) => setSkipPlanReview(!e.target.checked)}
                    className="rounded border-white/20 bg-[#141418] text-[#E2C275] focus:ring-[#E2C275]"
                  />
                  Pause to review Search Plan before fetching postings (HITL #2)
                </label>
              </div>
            )}

            {/* Main Inputs */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
              <div className="md:col-span-6 space-y-2">
                <label className="block text-xs font-semibold text-[#FAF6EE]">Hiring Request</label>
                <input
                  value={rawRequest}
                  onChange={(e) => setRawRequest(e.target.value)}
                  placeholder="e.g. 'Senior Data Analyst, Bangalore' or 'Engineer, Texas'"
                  className="w-full rounded-xl border border-white/12 bg-[#09090B] px-3.5 py-2.5 text-sm text-[#FAF6EE] placeholder-[#6F6A61] focus:border-[#E2C275] focus:outline-none"
                />
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {['Data Analyst, Bangalore', 'Senior Data Analyst, Bangalore', 'Engineer, Texas'].map((ex) => (
                    <button
                      type="button"
                      key={ex}
                      onClick={() => setRawRequest(ex)}
                      className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-[#C8C1B4] transition-colors hover:border-[#E2C275]/45 hover:bg-[#E2C275]/10 hover:text-[#FAF6EE] cursor-pointer"
                    >
                      <Sparkles className="mr-1 inline h-2.5 w-2.5 text-[#E2C275]" />
                      {ex}
                    </button>
                  ))}
                </div>
              </div>

              <div className="md:col-span-6">
                <label className="block text-xs font-semibold text-[#FAF6EE]">
                  Optional Draft JD <span className="font-normal text-[#8E887E]">(for Skill Gap Check)</span>
                </label>
                <textarea
                  rows={3}
                  value={draftJd}
                  onChange={(e) => setDraftJd(e.target.value)}
                  placeholder="Paste an existing job description to compare against market demand..."
                  className="mt-2 w-full rounded-xl border border-white/12 bg-[#09090B] px-3.5 py-2 text-xs text-[#FAF6EE] placeholder-[#6F6A61] focus:border-[#E2C275] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              {isRunning && (
                <button
                  type="button"
                  onClick={() => {
                    abortRef.current?.abort()
                    setIsRunning(false)
                    setIsTimelineFocused(false)
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-200 transition-colors hover:bg-rose-500/20 cursor-pointer"
                >
                  <Square className="h-3.5 w-3.5" />
                  Cancel Run
                </button>
              )}
              <button
                type="submit"
                disabled={isRunning || !rawRequest.trim()}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#E2C275] via-[#F3DFA2] to-[#C5A059] px-6 py-2.5 text-sm font-bold text-[#09090B] shadow-[0_0_24px_rgba(226,194,117,0.28)] transition-all hover:scale-[1.02] hover:shadow-[0_0_34px_rgba(226,194,117,0.45)] disabled:opacity-40 disabled:hover:scale-100 cursor-pointer"
              >
                <Play className="h-4 w-4" />
                {isRunning ? 'Scouting Market...' : 'Scout Talent Market'}
              </button>
            </div>
          </form>

          {/* Recent Runs Strip */}
          {recentRuns.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-2.5">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#8E887E]">
                <History className="h-3.5 w-3.5 text-[#E2C275]" />
                Recent Runs
              </span>
              {recentRuns.slice(0, 6).map((run) => (
                <div
                  key={run.thread_id}
                  className={`group inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] transition-colors ${
                    threadId === run.thread_id
                      ? 'border-[#E2C275]/50 bg-[#E2C275]/15 text-[#F3DFA2]'
                      : 'border-white/10 bg-white/[0.04] text-[#C8C1B4] hover:border-[#E2C275]/40 hover:text-[#FAF6EE]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => loadRecentRun(run.thread_id)}
                    className="inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span className="font-medium">
                      {run.role} — {run.location}
                    </span>
                    <span className="font-mono text-[10px] text-[#8E887E]">
                      ({run.postings_count})
                    </span>
                  </button>
                  <button
                    type="button"
                    title="Delete run"
                    onClick={(e) => deleteRecentRun(e, run.thread_id)}
                    className="ml-0.5 rounded p-0.5 text-[#8E887E] opacity-0 transition-opacity hover:bg-white/10 hover:text-rose-300 group-hover:opacity-100 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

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
              onResumeClarify={() => {
                const hasAnswer = Object.values(clarifyAnswers).some((v) => v.trim().length > 0)
                if (!hasAnswer) {
                  setErrorMsg('Please answer at least one clarifying question before resuming.')
                  return
                }
                resumeRun(clarifyAnswers)
              }}
              planTitles={planTitles}
              onPlanTitlesChange={setPlanTitles}
              planLocation={planLocation}
              onPlanLocationChange={setPlanLocation}
              planSeniority={planSeniority}
              onPlanSeniorityChange={setPlanSeniority}
              onResumePlan={() =>
                resumeRun({
                  title_variants: planTitles
                    .split(',')
                    .map((t) => t.trim())
                    .filter(Boolean),
                  location: planLocation.trim(),
                  seniority: planSeniority.trim() || null,
                  date_days: Number(planDays) || 30,
                })
              }
              hasResult={Boolean(result)}
            />
          )}

          {/* Error Banner */}
          {errorMsg && (
            <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4 text-sm text-rose-200">
              <strong>Agent execution failed:</strong> {errorMsg}
            </div>
          )}

          {/* Final Market Brief Dashboard */}
          {result && <BriefDashboard data={result} />}

          {/* Workspace Empty-State Gallery */}
          {!result && !isRunning && events.length === 0 && !interrupt && (
            <section className="grid grid-cols-1 gap-4 pt-1 md:grid-cols-3">
              {[
                {
                  title: 'Senior Data Analyst, Bangalore',
                  badge: 'INR Lakhs · Clear',
                  desc: 'Full market brief with INR Lakhs compensation spread, SQL/Python demand, and evidence IDs.',
                  currency: 'INR',
                },
                {
                  title: 'Data Analyst, Bangalore',
                  badge: 'HITL Role-Level Guard',
                  desc: 'Demonstrates dynamic LangGraph pause asking for target seniority before querying jobs.',
                  currency: 'INR',
                },
                {
                  title: 'Senior Firmware Engineer, Texas',
                  badge: 'Hardware · USD',
                  desc: 'Role-tailored embedded & firmware skill extraction (C++, RTOS, SPI, Zephyr) across Texas.',
                  currency: 'USD',
                },
              ].map((preset) => (
                <button
                  key={preset.title}
                  type="button"
                  onClick={() => {
                    setRawRequest(preset.title)
                    setCurrency(preset.currency)
                  }}
                  className="glass-card glass-card-interactive group rounded-2xl p-5 text-left cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md border border-[#E2C275]/25 bg-[#E2C275]/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#F3DFA2]">
                      {preset.badge}
                    </span>
                    <Sparkles className="h-3.5 w-3.5 text-[#8E887E] transition-colors group-hover:text-[#E2C275]" />
                  </div>
                  <div className="mt-3 text-sm font-bold text-[#FAF6EE] group-hover:text-[#F3DFA2] transition-colors">
                    {preset.title}
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#A8A196]">{preset.desc}</p>
                </button>
              ))}
            </section>
          )}
        </main>
      )}
    </div>
  )
}

export default App
