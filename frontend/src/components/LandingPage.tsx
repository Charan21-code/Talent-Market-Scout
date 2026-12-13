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
    subtitle: 'Role, City & Level Guard',
    description:
      'Parses your hiring request across role, city, and seniority level. If any dimension is missing, LangGraph pauses for Human-in-the-Loop clarification.',
    icon: Bot,
    accent: 'text-[#F3DFA2]',
    border: 'border-[#E2C275]/20 hover:border-[#E2C275]/50',
    glow: 'from-[#E2C275]/12 to-transparent',
    badge: 'bg-[#E2C275]/10 text-[#F3DFA2] border-[#E2C275]/25',
  },
  {
    step: '02',
    title: 'Plan & Multi-Source Fetch',
    subtitle: 'Live Job Markets',
    description:
      'Generates title variants, optionally pauses for Search Plan approval, and fetches live postings from Adzuna, JSearch, and Remotive—auto-broadening if volume is low.',
    icon: FileSearch,
    accent: 'text-[#D48C70]',
    border: 'border-[#D48C70]/20 hover:border-[#D48C70]/50',
    glow: 'from-[#D48C70]/12 to-transparent',
    badge: 'bg-[#D48C70]/10 text-[#EAB099] border-[#D48C70]/25',
  },
  {
    step: '03',
    title: 'Parallel Extract & Python Math',
    subtitle: 'Zero LLM Math',
    description:
      'Fans out postings in parallel batches via LangGraph Send, canonicalizes skills, and computes P25 / Median / P75 compensation deterministically in Python.',
    icon: Cpu,
    accent: 'text-[#8FB996]',
    border: 'border-[#8FB996]/20 hover:border-[#8FB996]/50',
    glow: 'from-[#8FB996]/12 to-transparent',
    badge: 'bg-[#8FB996]/10 text-[#B4D8BA] border-[#8FB996]/25',
  },
  {
    step: '04',
    title: 'Evidence-Backed Market Brief',
    subtitle: 'Joveo Strategy',
    description:
      'Delivers an executive intelligence dashboard with posting-level citations, JD skill gap checks, ad bidding posture, and Markdown/JSON export.',
    icon: BarChart3,
    accent: 'text-[#CBD5E1]',
    border: 'border-white/15 hover:border-[#E2C275]/45',
    glow: 'from-white/10 to-transparent',
    badge: 'bg-white/5 text-[#FAF6EE] border-white/15',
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
    title: 'Focused LangGraph Spotlight',
    text: 'Watch every node execute in real time over SSE with blurred focus, animated connectors, and human checkpoints.',
  },
  {
    icon: Layers,
    title: 'Posting-Level Provenance',
    text: 'Every insight links back to the exact live job postings analysed—inspectable in the Evidence Explorer.',
  },
]

const QUICK_SAMPLES = [
  { label: 'Data Analyst, Bangalore', tag: 'Asks Role Level' },
  { label: 'Senior Data Analyst, Bangalore', tag: 'Clear + INR Lakhs' },
  { label: 'Engineer, Texas', tag: 'Full HITL Clarify' },
]

export function LandingPage({ onLaunch }: LandingPageProps) {
  return (
    <div className="relative min-h-[calc(100vh-64px)] overflow-hidden bg-grid-pattern">
      {/* Ambient Obsidian & Champagne Glows */}
      <div className="pointer-events-none absolute -top-32 left-1/2 h-[440px] w-[760px] -translate-x-1/2 rounded-full bg-[#E2C275]/10 blur-[130px]" />
      <div className="pointer-events-none absolute top-48 -left-24 h-72 w-72 rounded-full bg-[#D48C70]/8 blur-[110px] animate-float-slow" />
      <div
        className="pointer-events-none absolute bottom-16 -right-24 h-80 w-80 rounded-full bg-[#8FB996]/8 blur-[120px] animate-float-slow"
        style={{ animationDelay: '2s' }}
      />

      <div className="relative mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:py-16">
        {/* Hero Section */}
        <div className="mx-auto max-w-4xl text-center animate-fade-up">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#E2C275]/35 bg-[#E2C275]/10 px-4 py-1.5 text-xs font-medium text-[#F3DFA2] shadow-[0_0_24px_rgba(226,194,117,0.14)]">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#E2C275] opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[#E2C275]" />
            </span>
            LangGraph Autonomous Pipeline · Joveo Market Intelligence
          </div>

          <h1 className="mt-6 text-4xl font-bold tracking-tight text-[#FAF6EE] sm:text-5xl lg:text-6xl leading-[1.08]">
            Turn Hiring Requests Into{' '}
            <span className="bg-gradient-to-r from-[#F3DFA2] via-[#E2C275] to-[#D48C70] bg-clip-text text-transparent">
              Evidence-Backed
            </span>{' '}
            Market Briefs
          </h1>

          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-[#C8C1B4] sm:text-lg">
            Talent Market Scout autonomously clarifies role level and location, fetches live
            postings, extracts canonical skills in parallel, and computes exact compensation
            bands in Python—so recruiting teams launch campaigns with verified data.
          </p>

          {/* Primary CTA */}
          <div className="mt-8 flex flex-col items-center justify-center gap-4 sm:flex-row">
            <button
              onClick={() => onLaunch()}
              className="group relative inline-flex items-center gap-2.5 overflow-hidden rounded-xl bg-gradient-to-r from-[#E2C275] via-[#F3DFA2] to-[#C5A059] px-7 py-3.5 text-sm font-bold text-[#09090B] shadow-[0_0_32px_rgba(226,194,117,0.28)] transition-all duration-200 hover:scale-[1.02] hover:shadow-[0_0_44px_rgba(226,194,117,0.48)] active:scale-[0.99] cursor-pointer"
            >
              <Compass className="h-4 w-4 transition-transform duration-300 group-hover:rotate-45" />
              <span>Launch Scout Workspace</span>
              <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
            </button>

            <a
              href="#how-it-works"
              className="inline-flex items-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-6 py-3.5 text-sm font-medium text-[#FAF6EE] transition-colors hover:border-[#E2C275]/40 hover:bg-white/[0.08]"
            >
              <Zap className="h-4 w-4 text-[#E2C275]" />
              See How It Works
            </a>
          </div>

          {/* Quick-try Sample Prompts */}
          <div className="mt-7 flex flex-wrap items-center justify-center gap-2">
            <span className="text-xs font-medium text-[#8E887E] mr-1">Quick try:</span>
            {QUICK_SAMPLES.map((sample) => (
              <button
                key={sample.label}
                onClick={() => onLaunch(sample.label)}
                className="group inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#141419] px-3 py-1.5 text-xs text-[#D6CFC2] transition-all hover:border-[#E2C275]/45 hover:bg-[#E2C275]/10 hover:text-[#FAF6EE] cursor-pointer"
              >
                <Sparkles className="h-3 w-3 text-[#E2C275] transition-transform group-hover:scale-110" />
                <span className="font-medium">{sample.label}</span>
                <span className="rounded bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-[#8E887E]">
                  {sample.tag}
                </span>
              </button>
            ))}
          </div>

          {/* Live Intelligence Preview Card */}
          <div className="mx-auto mt-12 max-w-4xl text-left">
            <div className="glass-card overflow-hidden rounded-2xl border border-[#E2C275]/20 shadow-[0_24px_80px_-20px_rgba(0,0,0,0.85)]">
              <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.02] px-5 py-3">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#D48C70]/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#E2C275]/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#8FB996]/80" />
                  <span className="ml-2 font-mono text-[11px] text-[#8E887E]">
                    sample-brief · Senior Data Analyst — Bangalore
                  </span>
                </div>
                <span className="rounded-full border border-[#E2C275]/35 bg-[#E2C275]/12 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#F3DFA2]">
                  Competitive · 48 Postings
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 p-5 md:grid-cols-3">
                <div className="rounded-xl border border-white/8 bg-[#0B0B0E]/80 p-4">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[#8E887E]">
                    Compensation Band (INR)
                  </div>
                  <div className="mt-1.5 text-xl font-bold text-[#F3DFA2] tabular-nums">
                    ₹16.50 Lakhs
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#A8A196]">
                    Median annual · P25 ₹12.8L – P75 ₹21.4L
                  </div>
                  <div className="mt-3 relative h-2 w-full rounded-full bg-white/10">
                    <div className="absolute left-[22%] w-[52%] top-0 h-2 rounded-full bg-[#E2C275]/40" />
                    <div className="absolute left-[48%] top-0 h-2 w-1.5 -translate-x-1/2 rounded-full bg-[#F3DFA2]" />
                  </div>
                </div>

                <div className="rounded-xl border border-white/8 bg-[#0B0B0E]/80 p-4 space-y-2">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[#8E887E]">
                    Top Skills Demand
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

                <div className="rounded-xl border border-white/8 bg-[#0B0B0E]/80 p-4 flex flex-col justify-between">
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-[#8E887E]">
                      Joveo Ad Posture
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#D6CFC2]">
                      Only 29% of local listings disclose pay. Highlighting an explicit band
                      increases qualified click-through on programmatic boards.
                    </p>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-white/8 pt-2.5 font-mono text-[10px] text-[#8FB996]">
                    <span>0% LLM Math</span>
                    <span>100% Evidence IDs</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 4-Step Flow Explainer */}
        <section id="how-it-works" className="mt-20">
          <div className="mb-8 flex flex-col items-center text-center">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.22em] text-[#E2C275]">
              Agent Execution Flow
            </span>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#FAF6EE] sm:text-3xl">
              Four Stages from Prompt to Strategy
            </h2>
            <p className="mt-2 max-w-xl text-sm text-[#9E978B]">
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
                  className={`group relative overflow-hidden rounded-2xl border bg-[#121216]/90 p-5 backdrop-blur-md transition-all duration-300 hover:-translate-y-1 animate-fade-up ${item.border}`}
                >
                  <div
                    className={`pointer-events-none absolute inset-0 bg-gradient-to-b opacity-0 transition-opacity duration-300 group-hover:opacity-100 ${item.glow}`}
                  />
                  <div className="relative flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04]">
                      <Icon className={`h-5 w-5 ${item.accent}`} />
                    </div>
                    <span className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${item.badge}`}>
                      STEP {item.step}
                    </span>
                  </div>

                  <div className="relative mt-4">
                    <div className="font-mono text-[11px] uppercase tracking-wider text-[#8E887E]">
                      {item.subtitle}
                    </div>
                    <h3 className="mt-1 text-base font-bold text-[#FAF6EE]">{item.title}</h3>
                    <p className="mt-2 text-xs leading-relaxed text-[#A8A196]">
                      {item.description}
                    </p>
                  </div>

                  {idx < FLOW_STEPS.length - 1 && (
                    <div className="mt-4 hidden items-center gap-1.5 font-mono text-[10px] text-[#8E887E] lg:flex">
                      <span>Next stage</span>
                      <ArrowRight className="h-3 w-3 text-[#E2C275]/80 transition-transform group-hover:translate-x-1" />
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
                className="glass-card rounded-2xl p-5 transition-colors hover:border-[#E2C275]/25"
              >
                <div className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 text-[#E2C275] shrink-0" />
                  <h3 className="text-sm font-semibold text-[#FAF6EE]">{h.title}</h3>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[#A8A196]">{h.text}</p>
              </div>
            )
          })}
        </section>
      </div>
    </div>
  )
}
