import { useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { BookOpen, Check, CheckCircle2, Copy, Download, ExternalLink, FileJson, Info, Search, Sparkles } from 'lucide-react'
import type { CompletePayload } from '../types'

const CONFIDENCE_COLOR: Record<string, string> = {
  High: '#E2C275',
  Medium: '#8FB996',
  Low: '#D48C70',
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function BriefDashboard({ data }: { data: CompletePayload }) {
  const [tab, setTab] = useState<'overview' | 'evidence' | 'methodology' | 'raw'>('overview')
  const [copiedMd, setCopiedMd] = useState(false)
  const [copiedJson, setCopiedJson] = useState(false)
  const [evidenceFilter, setEvidenceFilter] = useState<'All' | 'High' | 'Medium' | 'Low'>('All')
  const [evidenceSearch, setEvidenceSearch] = useState('')
  const { brief_json: brief, analytics_summary: stats, brief_markdown: md } = data

  const copyText = (text: string, setter: (v: boolean) => void) => {
    navigator.clipboard.writeText(text).then(() => {
      setter(true)
      window.setTimeout(() => setter(false), 1800)
    }).catch(() => {})
  }
  const comp = stats.compensation
  const lookup = stats.posting_lookup || {}

  const skillsChartData = stats.top_skills.slice(0, 10).map((s) => ({
    name: s.skill,
    count: s.count,
    pct: s.pct,
    confidence: s.confidence,
  }))

  const seniorityData = Object.entries(stats.seniority_breakdown || {}).map(([name, value]) => ({
    name,
    value,
  }))
  const workModeData = Object.entries(stats.work_mode_breakdown || {}).map(([name, value]) => ({
    name,
    value,
  }))

  const outlookStyle =
    brief.hiring_outlook.rating === 'Favourable'
      ? 'bg-[#8FB996]/15 text-[#B4D8BA] border-[#8FB996]/35'
      : brief.hiring_outlook.rating === 'Competitive'
        ? 'bg-[#E2C275]/15 text-[#F3DFA2] border-[#E2C275]/35'
        : 'bg-[#D48C70]/15 text-[#EAB099] border-[#D48C70]/35'

  const medianDisplay =
    comp.median_formatted ||
    (comp.median !== null ? `${comp.currency} ${Math.round(comp.median).toLocaleString()}` : 'Not disclosed')

  return (
    <div className="space-y-5 animate-fade-up">
      {data.errors && data.errors.length > 0 && (
        <div className="rounded-2xl border border-[#E2C275]/40 bg-[#E2C275]/10 px-4 py-3 text-xs text-[#F3DFA2]">
          <strong>Warnings during fetch:</strong> {data.errors.join(' | ')}
        </div>
      )}
      {/* Header + Export */}
      <div className="glass-card flex flex-wrap items-start justify-between gap-4 rounded-2xl p-6">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-bold tracking-tight text-[#FAF6EE] sm:text-2xl">
              {data.role} — {data.location}
            </h1>
            <span className={`rounded-full border px-3 py-0.5 text-xs font-semibold ${outlookStyle}`}>
              {brief.hiring_outlook.rating}
            </span>
          </div>
          <p className="mt-1.5 text-sm text-[#A8A196]">{brief.hiring_outlook.reason}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => copyText(md, setCopiedMd)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-[#FAF6EE] transition-colors hover:border-[#E2C275]/40 hover:bg-white/10 cursor-pointer"
          >
            {copiedMd ? <Check className="h-3.5 w-3.5 text-[#8FB996]" /> : <Copy className="h-3.5 w-3.5 text-[#A8A196]" />}
            {copiedMd ? 'Copied' : 'Copy MD'}
          </button>
          <button
            type="button"
            onClick={() => downloadFile('market_brief.md', md, 'text/markdown')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-[#FAF6EE] transition-colors hover:border-[#E2C275]/40 hover:bg-white/10 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-[#E2C275]" />
            Markdown
          </button>
          <button
            type="button"
            onClick={() => downloadFile('market_brief.json', JSON.stringify(brief, null, 2), 'application/json')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-[#FAF6EE] transition-colors hover:border-[#E2C275]/40 hover:bg-white/10 cursor-pointer"
          >
            <FileJson className="h-3.5 w-3.5 text-[#D48C70]" />
            JSON
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <div className="glass-card rounded-2xl p-4 transition-transform hover:-translate-y-0.5">
          <div className="text-xs font-medium text-[#8E887E]">Postings Analysed</div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-[#FAF6EE]">
            {stats.total_postings}
          </div>
          <div className="mt-1 text-xs text-[#8FB996]">{stats.recent_7d_count} posted in last 7d</div>
        </div>

        <div className="glass-card rounded-2xl p-4 transition-transform hover:-translate-y-0.5">
          <div className="text-xs font-medium text-[#8E887E]">Median Annual Pay</div>
          <div className="mt-1.5 text-lg font-bold tabular-nums text-[#FAF6EE]">{medianDisplay}</div>
          <div className="mt-1 text-xs text-[#8E887E]">
            {comp.disclosed_count} disclosed ({comp.disclosure_rate_pct}%)
          </div>
        </div>

        <div className="glass-card rounded-2xl p-4 transition-transform hover:-translate-y-0.5">
          <div className="text-xs font-medium text-[#8E887E]">Suggested Title</div>
          <div className="mt-1.5 text-base font-semibold text-[#FAF6EE]">
            {brief.recommendations.suggested_title}
          </div>
          <div className="mt-1 text-xs text-[#8E887E]">
            Top volume: {stats.top_titles[0]?.title || 'N/A'}
          </div>
        </div>

        <div className="glass-card rounded-2xl p-4 transition-transform hover:-translate-y-0.5">
          <div className="text-xs font-medium text-[#8E887E]">Recommended Band</div>
          <div className="mt-1.5 text-base font-semibold text-[#F3DFA2]">
            {brief.recommendations.salary_band}
          </div>
          <div className="mt-1 text-xs text-[#8E887E]">Currency: {comp.currency}</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 overflow-x-auto border-b border-white/10">
        {(
          [
            ['overview', 'Market Brief & Charts'],
            ['evidence', 'Evidence Explorer'],
            ['methodology', 'How It Is Calculated'],
            ['raw', 'Raw JSON'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`border-b-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors cursor-pointer ${tab === id
              ? 'border-[#E2C275] text-[#F3DFA2]'
              : 'border-transparent text-[#8E887E] hover:text-[#FAF6EE]'
              }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-5">
          {/* Executive Summary */}
          <div className="glass-card rounded-2xl p-5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#E2C275]">
              <Sparkles className="h-3.5 w-3.5" />
              Executive Summary
            </div>
            <p className="mt-2.5 text-sm leading-relaxed text-[#D6CFC2]">{brief.summary}</p>
          </div>

          {/* Charts Grid */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Top Skills Bar Chart */}
            <div className="glass-card rounded-2xl p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#FAF6EE]">Top Skills Demand</h3>
                <span className="text-[11px] text-[#8E887E]">Color = Confidence</span>
              </div>
              {skillsChartData.length > 0 ? (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={skillsChartData} layout="vertical" margin={{ left: 16, right: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(250,246,238,0.08)" horizontal={false} />
                      <XAxis type="number" tick={{ fontSize: 11, fill: '#A8A196' }} allowDecimals={false} />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={105}
                        tick={{ fontSize: 11, fill: '#FAF6EE' }}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#F3DFA2',
                          border: '2px solid rgba(20, 20, 19, 0.25)',
                          borderRadius: '10px',
                          color: '#161004ff',
                          fontSize: '12px',
                        }}
                        formatter={(val: unknown, _name: unknown, props: { payload?: { pct?: number; confidence?: string } }) => [
                          `${val} postings (${props?.payload?.pct ?? 0}% | ${props?.payload?.confidence ?? ''} confidence)`,
                          'Demand',
                        ]}
                      />
                      <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                        {skillsChartData.map((entry, idx) => (
                          <Cell key={idx} fill={CONFIDENCE_COLOR[entry.confidence] || '#E2C275'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="text-sm text-[#8E887E]">No canonical skills detected in postings.</p>
              )}
            </div>

            {/* Seniority & Work Mode + Salary Band */}
            <div className="space-y-4">
              {/* Salary Range Card */}
              <div className="glass-card rounded-2xl p-5">
                <h3 className="text-sm font-semibold text-[#FAF6EE]">Compensation Spread (P25 — Median — P75)</h3>
                {comp.median !== null ? (
                  <div className="mt-4 space-y-2.5">
                    <div className="flex justify-between font-mono text-xs text-[#A8A196]">
                      <span>P25: {comp.p25_formatted || comp.p25}</span>
                      <span className="font-semibold text-[#F3DFA2]">
                        Median: {comp.median_formatted || comp.median}
                      </span>
                      <span>P75: {comp.p75_formatted || comp.p75}</span>
                    </div>
                    {(() => {
                      const lo = comp.min ?? comp.p25 ?? 0
                      const hi = comp.max ?? comp.p75 ?? (lo || 1)
                      const span = hi > lo ? hi - lo : 1
                      const p25Pct = Math.max(0, Math.min(100, (((comp.p25 ?? lo) - lo) / span) * 100))
                      const p75Pct = Math.max(p25Pct, Math.min(100, (((comp.p75 ?? hi) - lo) / span) * 100))
                      const medPct = Math.max(0, Math.min(100, (((comp.median ?? lo) - lo) / span) * 100))
                      return (
                        <div className="relative h-3 w-full rounded-full bg-white/10">
                          <div
                            className="absolute top-0 h-3 rounded-full bg-[#E2C275]/35"
                            style={{ left: `${p25Pct}%`, width: `${Math.max(4, p75Pct - p25Pct)}%` }}
                          />
                          <div
                            className="absolute top-0 h-3 w-1.5 -translate-x-1/2 rounded-full bg-[#F3DFA2] shadow-[0_0_12px_rgba(243,223,162,0.9)]"
                            style={{ left: `${medPct}%` }}
                          />
                        </div>
                      )
                    })()}
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-[#8E887E]">
                    No explicit salary figures disclosed in the analysed postings.
                  </p>
                )}
              </div>

              {/* Seniority & Work Mode */}
              <div className="grid grid-cols-2 gap-4">
                <div className="glass-card rounded-2xl p-4">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#8E887E]">
                    Seniority Mix
                  </h4>
                  <div className="mt-3 space-y-2.5">
                    {seniorityData.length > 0 ? (
                      (() => {
                        const maxVal = Math.max(...seniorityData.map((d) => d.value), 1)
                        return seniorityData.map((s) => (
                          <div key={s.name} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-[#D6CFC2]">{s.name}</span>
                              <span className="font-mono font-semibold text-[#FAF6EE]">{s.value}</span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-white/10">
                              <div
                                className="h-1.5 rounded-full bg-[#E2C275]/80"
                                style={{ width: `${Math.round((s.value / maxVal) * 100)}%` }}
                              />
                            </div>
                          </div>
                        ))
                      })()
                    ) : (
                      <span className="text-xs text-[#6F6A61]">Not specified</span>
                    )}
                  </div>
                </div>

                <div className="glass-card rounded-2xl p-4">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#8E887E]">
                    Work Mode
                  </h4>
                  <div className="mt-3 space-y-2.5">
                    {workModeData.length > 0 ? (
                      (() => {
                        const maxVal = Math.max(...workModeData.map((d) => d.value), 1)
                        return workModeData.map((w) => (
                          <div key={w.name} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-[#D6CFC2]">{w.name}</span>
                              <span className="font-mono font-semibold text-[#FAF6EE]">{w.value}</span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-white/10">
                              <div
                                className="h-1.5 rounded-full bg-[#8FB996]/80"
                                style={{ width: `${Math.round((w.value / maxVal) * 100)}%` }}
                              />
                            </div>
                          </div>
                        ))
                      })()
                    ) : (
                      <span className="text-xs text-[#6F6A61]">Not specified</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Joveo Campaign Strategy & Draft JD Gap */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="glass-card rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[#FAF6EE]">Joveo Campaign Strategy</h3>
              <div className="text-xs leading-relaxed text-[#D6CFC2]">
                <span className="font-semibold text-[#F3DFA2]">Pay Transparency: </span>
                {brief.campaign_strategy.pay_transparency_note}
              </div>
              <div className="text-xs leading-relaxed text-[#D6CFC2]">
                <span className="font-semibold text-[#B4D8BA]">Title Optimization: </span>
                {brief.campaign_strategy.title_optimization}
              </div>
              <div className="text-xs leading-relaxed text-[#D6CFC2]">
                <span className="font-semibold text-[#EAB099]">Ad Bidding Posture: </span>
                {brief.campaign_strategy.ad_posture}
              </div>
            </div>

            <div className="glass-card rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[#FAF6EE]">Draft JD Gap &amp; Top Employers</h3>
              {stats.jd_gap ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {stats.jd_gap.matched_skills.map((s) => (
                      <span
                        key={s}
                        className="inline-flex items-center gap-1 rounded-full border border-[#8FB996]/35 bg-[#8FB996]/15 px-2.5 py-0.5 text-xs font-medium text-[#B4D8BA]"
                      >
                        <CheckCircle2 className="h-3 w-3" /> {s}
                      </span>
                    ))}
                    {stats.jd_gap.missing_top_skills.map((s) => (
                      <span
                        key={s}
                        className="rounded-full border border-[#D48C70]/35 bg-[#D48C70]/15 px-2.5 py-0.5 text-xs font-medium text-[#EAB099]"
                      >
                        Missing: {s}
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[#8E887E]">
                  Paste a Draft JD in the search panel to see matched vs. missing top market skills.
                </p>
              )}
              <div className="pt-2 border-t border-white/10">
                <div className="text-xs font-medium text-[#8E887E] mb-1.5">Top Hiring Employers</div>
                <div className="flex flex-wrap gap-1.5">
                  {stats.top_employers.map((emp) => (
                    <span
                      key={emp.company}
                      className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-xs text-[#D6CFC2]"
                    >
                      {emp.company} <span className="font-mono text-[#8E887E]">({emp.count})</span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'evidence' && (
        <div className="space-y-3">
          <div className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['All', 'High', 'Medium', 'Low'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setEvidenceFilter(lvl)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    evidenceFilter === lvl
                      ? 'border-[#E2C275]/50 bg-[#E2C275]/15 text-[#F3DFA2]'
                      : 'border-white/10 bg-white/[0.03] text-[#A8A196] hover:text-[#FAF6EE]'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
            <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6F6A61]" />
              <input
                value={evidenceSearch}
                onChange={(e) => setEvidenceSearch(e.target.value)}
                placeholder="Filter insights or companies..."
                className="w-full rounded-lg border border-white/10 bg-[#09090B] pl-8 pr-3 py-1.5 text-xs text-[#FAF6EE] placeholder-[#6F6A61] focus:border-[#E2C275] focus:outline-none"
              />
            </div>
          </div>

          {brief.insights
            .filter((ins) => evidenceFilter === 'All' || ins.confidence === evidenceFilter)
            .filter((ins) => {
              const q = evidenceSearch.trim().toLowerCase()
              if (!q) return true
              if (ins.finding.toLowerCase().includes(q)) return true
              return ins.evidence_ids.some((pid) => {
                const meta = lookup[String(pid)] || {}
                return (
                  (meta.title || '').toLowerCase().includes(q) ||
                  (meta.company || '').toLowerCase().includes(q)
                )
              })
            })
            .map((ins, i) => (
            <div key={i} className="glass-card rounded-2xl p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-[#09090B]"
                  style={{ backgroundColor: CONFIDENCE_COLOR[ins.confidence] || '#E2C275' }}
                >
                  {ins.confidence} Confidence
                </span>
                <span className="font-mono text-xs text-[#8E887E]">{ins.posting_count} postings</span>
              </div>
              <p className="mt-2 text-sm font-medium text-[#FAF6EE]">{ins.finding}</p>
              {ins.evidence_ids.length > 0 && (
                <ul className="mt-3 space-y-1.5 border-t border-white/10 pt-2.5 text-xs text-[#A8A196]">
                  {ins.evidence_ids.map((pid) => {
                    const meta = lookup[String(pid)] || {}
                    return (
                      <li key={pid} className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] text-[#6F6A61]">{pid}</span>
                        <span className="font-medium text-[#FAF6EE]">{meta.title || 'Posting'}</span>
                        <span>at {meta.company || 'Unknown'}</span>
                        {meta.url && (
                          <a
                            href={meta.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-0.5 text-[#E2C275] hover:underline"
                          >
                            View <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'methodology' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="glass-card rounded-2xl p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#FAF6EE]">
              <BookOpen className="h-4 w-4 text-[#E2C275]" />
              Deterministic Analytics (Zero LLM Math)
            </div>
            <p className="text-xs leading-relaxed text-[#A8A196]">
              All numbers in this brief are computed deterministically in Python (<code className="text-[#F3DFA2]">analytics.py</code>) before
              the LLM writes the narrative:
            </p>
            <ul className="list-disc pl-4 text-xs space-y-1.5 text-[#A8A196]">
              <li>
                <strong className="text-[#FAF6EE]">Salary Normalization:</strong> Converts hourly (×2080), daily (×260), weekly (×52), monthly
                (×12), and LPA (×1,00,000) to annual figures. Excludes Adzuna predicted-only estimates and mismatched
                currencies.
              </li>
              <li>
                <strong className="text-[#FAF6EE]">P25 / Median / P75:</strong> Computed over disclosed midpoints <code className="text-[#F3DFA2]">(min + max) / 2</code>{' '}
                using linear interpolation.
              </li>
              <li>
                <strong className="text-[#FAF6EE]">INR Formatting:</strong> Displayed in Lakhs and Indian numbering system (e.g.,{' '}
                <code className="text-[#F3DFA2]">₹14.75 Lakhs (₹14,75,000)</code>).
              </li>
            </ul>
          </div>

          <div className="glass-card rounded-2xl p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#FAF6EE]">
              <Info className="h-4 w-4 text-[#D48C70]" />
              Confidence &amp; Extraction Rules
            </div>
            <ul className="list-disc pl-4 text-xs space-y-1.5 text-[#A8A196]">
              <li>
                <strong className="text-[#FAF6EE]">Confidence Thresholds:</strong> High (≥25 postings), Medium (10–24 postings), Low (&lt;10
                postings).
              </li>
              <li>
                <strong className="text-[#FAF6EE]">Skill Deduplication:</strong> Synonyms (e.g., <code className="text-[#EAB099]">Postgres</code> → <code className="text-[#EAB099]">PostgreSQL</code>,{' '}
                <code className="text-[#EAB099]">k8s</code> → <code className="text-[#EAB099]">Kubernetes</code>) are canonicalized and counted at most once per posting.
              </li>
              <li>
                <strong className="text-[#FAF6EE]">Run Notes &amp; Assumptions:</strong>{' '}
                {brief.run_notes.assumptions.length > 0
                  ? brief.run_notes.assumptions.join(' ')
                  : 'No additional caveats.'}
              </li>
            </ul>
          </div>
        </div>
      )}

      {tab === 'raw' && (
        <div className="space-y-2">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => copyText(JSON.stringify(brief, null, 2), setCopiedJson)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-[#FAF6EE] transition-colors hover:border-[#E2C275]/40 cursor-pointer"
            >
              {copiedJson ? <Check className="h-3.5 w-3.5 text-[#8FB996]" /> : <Copy className="h-3.5 w-3.5 text-[#A8A196]" />}
              {copiedJson ? 'Copied JSON' : 'Copy JSON'}
            </button>
          </div>
          <pre className="max-h-[32rem] overflow-auto rounded-2xl border border-white/10 bg-[#09090B] p-4 font-mono text-xs text-[#F3DFA2]">
            {JSON.stringify(brief, null, 2)}
          </pre>
        </div>
      )}
    </div>
  )
}
