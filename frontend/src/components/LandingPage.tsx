import {
  ArrowRight,
  BarChart3,
  Bot,
  CheckCircle2,
  Compass,
  Cpu,
  Database,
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
    title: 'Intake & HITL Guard',
    subtitle: 'Role · City · Level',
    description:
      'Parses role, location, and seniority. Missing any dimension pauses LangGraph cleanly for Human-in-the-Loop clarification.',
    icon: Bot,
    accent: 'text-[#F3DFA2]',
    border: 'border-[#E2C275]/20 hover:border-[#E2C275]/50',
    badge: 'bg-[#E2C275]/10 text-[#F3DFA2] border-[#E2C275]/25',
  },
  {
    step: '02',
    title: 'Multi-Source Retrieval',
    subtitle: 'Adzuna · JSearch · Remotive',
    description:
      'Optionally pauses for Search Plan approval, queries live job boards in parallel, deduplicates postings, and auto-broadens thin markets.',
    icon: FileSearch,
    accent: 'text-[#D48C70]',
    border: 'border-[#D48C70]/20 hover:border-[#D48C70]/50',
    badge: 'bg-[#D48C70]/10 text-[#EAB099] border-[#D48C70]/25',
  },
  {
    step: '03',
    title: 'Deterministic Python Math',
    subtitle: 'Zero LLM Arithmetic',
    description:
      'Matches role-tailored skills in milliseconds with 0 extra LLM tokens, normalizing salaries and computing P25 / Median / P75.',
    icon: Cpu,
    accent: 'text-[#8FB996]',
    border: 'border-[#8FB996]/20 hover:border-[#8FB996]/50',
    badge: 'bg-[#8FB996]/10 text-[#B4D8BA] border-[#8FB996]/25',
  },
  {
    step: '04',
    title: 'Evidence-Backed Strategy',
    subtitle: 'Joveo Campaign Ready',
    description:
      'Delivers an executive dashboard with posting-level citations, Draft JD skill gap checks, ad posture, and Markdown/JSON export.',
    icon: BarChart3,
    accent: 'text-[#FAF6EE]',
    border: 'border-white/15 hover:border-[#E2C275]/45',
    badge: 'bg-white/5 text-[#FAF6EE] border-white/15',
  },
]

const QUICK_SAMPLES = [
  { label: 'Data Analyst, Bangalore', tag: 'HITL Level Check' },
  { label: 'Senior Data Analyst, Bangalore', tag: 'Clear · INR Lakhs' },
  { label: 'Engineer, Texas', tag: 'Full Clarification' },
]

export function LandingPage({ onLaunch }: LandingPageProps) {
  return (
    <div className="relative min-h-[calc(100vh-64px)] overflow-hidden bg-grid-pattern">
      {/* Subtle Ambient Obsidian & Champagne Glows */}
      <div className="pointer-events-none absolute -top-40 left-1/3 h-[460px] w-[760px] -translate-x-1/2 rounded-full bg-[#E2C275]/10 blur-[140px]" />
      <div className="pointer-events-none absolute top-56 -right-24 h-80 w-80 rounded-full bg-[#8FB996]/8 blur-[130px]" />

      <div className="relative mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:py-16">
        {/* Asymmetric Split Hero */}
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 animate-fade-up">
          {/* Left Editorial Column */}
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2.5 rounded-full border border-[#E2C275]/35 bg-[#E2C275]/10 px-3.5 py-1.5 text-xs font-medium text-[#F3DFA2]">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#E2C275] opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#E2C275]" />
              </span>
              LangGraph Autonomous Pipeline · Joveo Intelligence
            </div>

            <h1 className="text-4xl font-bold tracking-tight text-[#FAF6EE] sm:text-5xl lg:text-[3.6rem] leading-[1.06]">
              Turn Hiring Requests Into{' '}
              <span className="font-editorial italic font-normal text-[#F3DFA2] tracking-normal text-[1.12em]">
                Evidence-Backed
              </span>{' '}
              Market Briefs.
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-[#C8C1B4] sm:text-lg">
              Clarify ambiguous briefs with Human-in-the-Loop checkpoints, aggregate live job
              postings across markets, and compute exact compensation bands in Python—zero
              hallucinated numbers.
            </p>

            {/* Primary CTAs */}
            <div className="flex flex-wrap items-center gap-3.5 pt-1">
              <button
                onClick={() => onLaunch()}
                className="group inline-flex items-center gap-2.5 rounded-xl bg-gradient-to-r from-[#E2C275] via-[#F3DFA2] to-[#C5A059] px-7 py-3.5 text-sm font-bold text-[#09090B] shadow-[0_0_32px_rgba(226,194,117,0.28)] transition-all duration-200 hover:scale-[1.02] hover:shadow-[0_0_44px_rgba(226,194,117,0.46)] cursor-pointer"
              >
                <Compass className="h-4 w-4 transition-transform duration-300 group-hover:rotate-45" />
                <span>Launch Scout Workspace</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
              </button>

              <a
                href="#architecture"
                className="inline-flex items-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-5 py-3.5 text-sm font-medium text-[#FAF6EE] transition-colors hover:border-[#E2C275]/40 hover:bg-white/[0.08]"
              >
                <Zap className="h-4 w-4 text-[#E2C275]" />
                Explore Pipeline
              </a>
            </div>

            {/* Quick-try Sample Prompts */}
            <div className="pt-2">
              <div className="mb-2 font-mono text-[10px] uppercase tracking-widest text-[#8E887E]">
                Quick-Launch Presets
              </div>
              <div className="flex flex-wrap gap-2">
                {QUICK_SAMPLES.map((sample) => (
                  <button
                    key={sample.label}
                    onClick={() => onLaunch(sample.label)}
                    className="group inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#141419]/90 px-3 py-2 text-xs text-[#D6CFC2] transition-all hover:border-[#E2C275]/45 hover:bg-[#E2C275]/10 hover:text-[#FAF6EE] cursor-pointer"
                  >
                    <Sparkles className="h-3 w-3 text-[#E2C275]" />
                    <span className="font-medium">{sample.label}</span>
                    <span className="rounded bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-[#8E887E]">
                      {sample.tag}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Layered Terminal Preview */}
          <div className="lg:col-span-5">
            <div className="glass-card overflow-hidden rounded-2xl border border-[#E2C275]/25 shadow-[0_28px_80px_-20px_rgba(0,0,0,0.9)]">
              <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.02] px-4 py-3">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#D48C70]/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#E2C275]/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#8FB996]/80" />
                  <span className="ml-2 font-mono text-[11px] text-[#8E887E]">
                    Senior Data Analyst · Bangalore
                  </span>
                </div>
                <span className="rounded-full border border-[#E2C275]/35 bg-[#E2C275]/12 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#F3DFA2]">
                  Competitive
                </span>
              </div>

              <div className="space-y-3.5 p-5">
                {/* Mini Live Node Strip */}
                <div className="flex items-center justify-between rounded-xl border border-white/8 bg-[#09090B]/90 px-3.5 py-2.5 font-mono text-[10px]">
                  {['Intake', 'Plan', 'Fetch', 'Extract', 'Brief'].map((step, i) => (
                    <div key={step} className="flex items-center gap-1.5 text-[#8FB996]">
                      <CheckCircle2 className="h-3 w-3" />
                      <span>{step}</span>
                      {i < 4 && <span className="text-white/15 ml-1">→</span>}
                    </div>
                  ))}
                </div>

                {/* Compensation Card */}
                <div className="rounded-xl border border-white/8 bg-[#0B0B0E]/90 p-4">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-[#8E887E]">
                      Median Annual Pay (INR)
                    </span>
                    <span className="font-mono text-[10px] text-[#8FB996]">P25–P75 Spread</span>
                  </div>
                  <div className="mt-1.5 text-2xl font-bold text-[#F3DFA2] tabular-nums">
                    ₹16.50 Lakhs
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#A8A196]">
                    P25 ₹12.80 Lakhs · P75 ₹21.40 Lakhs
                  </div>
                  <div className="mt-3 relative h-2 w-full rounded-full bg-white/10">
                    <div className="absolute left-[22%] w-[52%] top-0 h-2 rounded-full bg-[#E2C275]/40" />
                    <div className="absolute left-[48%] top-0 h-2 w-1.5 -translate-x-1/2 rounded-full bg-[#F3DFA2]" />
                  </div>
                </div>

                {/* Top Skills */}
                <div className="rounded-xl border border-white/8 bg-[#0B0B0E]/90 p-4 space-y-2.5">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[#8E887E]">
                    Extracted Skill Demand
                  </div>
                  {[
                    { name: 'SQL', pct: 86, color: 'bg-[#E2C275]' },
                    { name: 'Python', pct: 79, color: 'bg-[#E2C275]' },
                    { name: 'Power BI', pct: 64, color: 'bg-[#8FB996]' },
                  ].map((s) => (
                    <div key={s.name} className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="font-medium text-[#FAF6EE]">{s.name}</span>
                        <span className="font-mono text-[#A8A196]">{s.pct}%</span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-white/10">
                        <div className={`h-1.5 rounded-full ${s.color}`} style={{ width: `${s.pct}%` }} />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between px-1 font-mono text-[10px] text-[#8E887E]">
                  <span className="inline-flex items-center gap-1 text-[#8FB996]">
                    <ShieldCheck className="h-3.5 w-3.5" /> 0% LLM Math
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Layers className="h-3.5 w-3.5 text-[#E2C275]" /> Posting Evidence IDs
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Database className="h-3.5 w-3.5 text-[#D48C70]" /> SQLite Persisted
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 4-Stage Pipeline Bento */}
        <section id="architecture" className="mt-20">
          <div className="mb-8 flex flex-col items-start justify-between gap-2 sm:flex-row sm:items-end">
            <div>
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.22em] text-[#E2C275]">
                Architecture
              </span>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#FAF6EE] sm:text-3xl">
                Four Stages from Prompt to Strategy
              </h2>
            </div>
            <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[#8E887E]">
              <GitBranch className="h-3.5 w-3.5 text-[#E2C275]" />
              Real-time SSE + Human-in-the-Loop
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FLOW_STEPS.map((item) => {
              const Icon = item.icon
              return (
                <div
                  key={item.step}
                  className={`glass-card glass-card-interactive relative overflow-hidden rounded-2xl border p-5 ${item.border}`}
                >
                  <div className="flex items-center justify-between">
                    <span className={`rounded-lg border px-2 py-0.5 font-mono text-[10px] font-semibold ${item.badge}`}>
                      STAGE {item.step}
                    </span>
                    <Icon className={`h-4 w-4 ${item.accent}`} />
                  </div>
                  <h3 className="mt-4 text-base font-bold text-[#FAF6EE]">{item.title}</h3>
                  <div className={`mt-0.5 font-mono text-[11px] ${item.accent}`}>{item.subtitle}</div>
                  <p className="mt-2.5 text-xs leading-relaxed text-[#A8A196]">{item.description}</p>
                </div>
              )
            })}
          </div>
        </section>
      </div>
    </div>
  )
}
