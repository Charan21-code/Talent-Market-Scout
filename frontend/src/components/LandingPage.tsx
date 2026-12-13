import {
  ArrowRight,
  BarChart3,
  Bot,
  Compass,
  Cpu,
  FileSearch,
  GitBranch,
  Layers,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react'

interface LandingPageProps {
  onLaunch: (prefillRequest?: string) => void
}

const FLOW_STEPS = [
  {
    step: '01',
    title: 'Intake & HITL Clarify',
    subtitle: 'Ambiguity Guard',
    description:
      'Parses your hiring request and draft JD. If role or location is vague, the LangGraph agent pauses for Human-in-the-Loop clarification.',
    icon: Bot,
    accent: 'text-cyan-400',
    border: 'border-cyan-500/25 hover:border-cyan-400/50',
    glow: 'from-cyan-500/15 to-transparent',
    badge: 'bg-cyan-500/10 text-cyan-300 border-cyan-500/20',
  },
  {
    step: '02',
    title: 'Plan & Multi-Source Fetch',
    subtitle: 'Live Job Markets',
    description:
      'Generates title variants, optionally pauses for Search Plan approval, and fetches live postings from Adzuna, JSearch, and Remotive—auto-broadening if volume is low.',
    icon: FileSearch,
    accent: 'text-emerald-400',
    border: 'border-emerald-500/25 hover:border-emerald-400/50',
    glow: 'from-emerald-500/15 to-transparent',
    badge: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20',
  },
  {
    step: '03',
    title: 'Parallel Extract & Python Math',
    subtitle: 'Zero LLM Math',
    description:
      'Fans out postings in parallel batches via LangGraph Send, canonicalizes skills, and computes P25 / Median / P75 compensation deterministically in Python.',
    icon: Cpu,
    accent: 'text-amber-400',
    border: 'border-amber-500/25 hover:border-amber-400/50',
    glow: 'from-amber-500/15 to-transparent',
    badge: 'bg-amber-500/10 text-amber-300 border-amber-500/20',
  },
  {
    step: '04',
    title: 'Evidence-Backed Market Brief',
    subtitle: 'Joveo Strategy',
    description:
      'Delivers an interactive intelligence dashboard with posting-level citations, JD skill gap checks, ad bidding posture, and Markdown/JSON export.',
    icon: BarChart3,
    accent: 'text-violet-400',
    border: 'border-violet-500/25 hover:border-violet-400/50',
    glow: 'from-violet-500/15 to-transparent',
    badge: 'bg-violet-500/10 text-violet-300 border-violet-500/20',
  },
]

const HIGHLIGHTS = [
  {
    icon: ShieldCheck,
    title: 'Deterministic Analytics',
    text: 'Every salary band, percentile, and skill frequency is computed in Python before the LLM writes a single word.',
  },
  {
    icon: GitBranch,
    title: 'Interactive LangGraph Timeline',
    text: 'Watch every node execute in real time with live SSE streaming, parallel fan-outs, and human checkpoints.',
  },
  {
    icon: Layers,
    title: 'Posting-Level Provenance',
    text: 'Every insight links back to the exact live job postings analysed—inspectable in the Evidence Explorer.',
  },
]

const QUICK_SAMPLES = [
  { label: 'Data Analyst, Bangalore', tag: 'Clear + INR Lakhs' },
  { label: 'Engineer, Texas', tag: 'Triggers HITL Clarify' },
  { label: 'Data Analyst', tag: 'Missing Location HITL' },
]

export function LandingPage({ onLaunch }: LandingPageProps) {
  return (
    <div className="relative min-h-[calc(100vh-64px)] overflow-hidden bg-grid-pattern">
      {/* Ambient Animated Orbs */}
      <div className="pointer-events-none absolute -top-32 left-1/2 h-[460px] w-[760px] -translate-x-1/2 rounded-full bg-emerald-500/10 blur-[120px]" />
      <div className="pointer-events-none absolute top-48 -left-24 h-72 w-72 rounded-full bg-cyan-500/10 blur-[100px] animate-float-slow" />
      <div
        className="pointer-events-none absolute bottom-16 -right-24 h-80 w-80 rounded-full bg-violet-500/10 blur-[110px] animate-float-slow"
        style={{ animationDelay: '2s' }}
      />

      <div className="relative mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:py-16">
        {/* Hero Section */}
        <div className="mx-auto max-w-4xl text-center animate-fade-up">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-medium text-emerald-300 shadow-[0_0_24px_rgba(16,185,129,0.18)]">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
            </span>
            LangGraph Autonomous Pipeline + Joveo Market Intelligence
          </div>

          <h1 className="mt-6 text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-6xl leading-[1.1]">
            Turn Hiring Requests Into{' '}
            <span className="bg-gradient-to-r from-emerald-400 via-cyan-300 to-emerald-300 bg-clip-text text-transparent">
              Evidence-Backed
            </span>{' '}
            Market Briefs
          </h1>

          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-zinc-400 sm:text-lg">
            Talent Market Scout autonomously plans job searches, fetches live postings,
            extracts canonical skills in parallel, and computes exact compensation bands in
            Python—so recruiters and hiring managers launch campaigns with verified market data.
          </p>

          {/* Primary CTA + Quick Samples */}
          <div className="mt-8 flex flex-col items-center justify-center gap-4 sm:flex-row">
            <button
              onClick={() => onLaunch()}
              className="group relative inline-flex items-center gap-2.5 overflow-hidden rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-7 py-3.5 text-sm font-bold text-zinc-950 shadow-[0_0_30px_rgba(16,185,129,0.35)] transition-all duration-200 hover:scale-[1.02] hover:shadow-[0_0_40px_rgba(16,185,129,0.55)] active:scale-[0.99] cursor-pointer"
            >
              <Compass className="h-4 w-4 transition-transform duration-300 group-hover:rotate-45" />
              <span>Launch Scout Workspace</span>
              <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
            </button>

            <a
              href="#how-it-works"
              className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-6 py-3.5 text-sm font-medium text-zinc-200 transition-colors hover:border-white/20 hover:bg-white/10"
            >
              <Zap className="h-4 w-4 text-amber-400" />
              See How It Works
            </a>
          </div>

          {/* Quick-try Sample Prompts */}
          <div className="mt-7 flex flex-wrap items-center justify-center gap-2">
            <span className="text-xs font-medium text-zinc-500 mr-1">Quick try:</span>
            {QUICK_SAMPLES.map((sample) => (
              <button
                key={sample.label}
                onClick={() => onLaunch(sample.label)}
                className="group inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#141925]/90 px-3 py-1.5 text-xs text-zinc-300 transition-all hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-white cursor-pointer"
              >
                <Sparkles className="h-3 w-3 text-emerald-400 transition-transform group-hover:scale-110" />
                <span className="font-medium">{sample.label}</span>
                <span className="rounded bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                  {sample.tag}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* 4-Step Flow Explainer */}
        <section id="how-it-works" className="mt-20">
          <div className="mb-8 flex flex-col items-center text-center">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-emerald-400">
              Agent Execution Flow
            </span>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Four Stages from Prompt to Strategy
            </h2>
            <p className="mt-2 max-w-xl text-sm text-zinc-400">
              Every run streams live over Server-Sent Events (SSE) with full visibility into
              each LangGraph node, retry loop, and human-in-the-loop checkpoint.
            </p>
          </div>

          <div className="relative grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
            {FLOW_STEPS.map((item, idx) => {
              const Icon = item.icon
              return (
                <div
                  key={item.step}
                  style={{ animationDelay: `${idx * 90}ms` }}
                  className={`group relative overflow-hidden rounded-2xl border bg-[#121722]/90 p-5 backdrop-blur-md transition-all duration-300 hover:-translate-y-1 animate-fade-up ${item.border}`}
                >
                  <div
                    className={`pointer-events-none absolute inset-0 bg-gradient-to-b opacity-0 transition-opacity duration-300 group-hover:opacity-100 ${item.glow}`}
                  />
                  <div className="relative flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5">
                      <Icon className={`h-5 w-5 ${item.accent}`} />
                    </div>
                    <span className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${item.badge}`}>
                      STEP {item.step}
                    </span>
                  </div>

                  <div className="relative mt-4">
                    <div className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">
                      {item.subtitle}
                    </div>
                    <h3 className="mt-1 text-base font-bold text-white">{item.title}</h3>
                    <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                      {item.description}
                    </p>
                  </div>

                  {idx < FLOW_STEPS.length - 1 && (
                    <div className="mt-4 hidden items-center gap-1.5 font-mono text-[10px] text-zinc-500 lg:flex">
                      <span>Next stage</span>
                      <ArrowRight className="h-3 w-3 text-emerald-400/70 transition-transform group-hover:translate-x-1" />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>

        {/* Architecture Highlights */}
        <section className="mt-14 grid grid-cols-1 gap-4 md:grid-cols-3">
          {HIGHLIGHTS.map((h) => {
            const Icon = h.icon
            return (
              <div
                key={h.title}
                className="glass-card rounded-2xl p-5 transition-colors hover:border-white/15"
              >
                <div className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 text-emerald-400 shrink-0" />
                  <h3 className="text-sm font-semibold text-white">{h.title}</h3>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-zinc-400">{h.text}</p>
              </div>
            )
          })}
        </section>
      </div>
    </div>
  )
}
