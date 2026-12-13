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
import { BookOpen, CheckCircle2, Download, ExternalLink, FileJson, Info } from 'lucide-react'
import type { CompletePayload } from '../types'

const CONFIDENCE_COLOR: Record<string, string> = {
  High: '#059669',
  Medium: '#0D9488',
  Low: '#D97706',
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
  const { brief_json: brief, analytics_summary: stats, brief_markdown: md } = data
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
      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
      : brief.hiring_outlook.rating === 'Competitive'
        ? 'bg-amber-50 text-amber-800 border-amber-200'
        : 'bg-rose-50 text-rose-800 border-rose-200'

  const medianDisplay =
    comp.median_formatted ||
    (comp.median !== null ? `${comp.currency} ${Math.round(comp.median).toLocaleString()}` : 'Not disclosed')

  return (
    <div className="space-y-5">
      {/* Header + Export */}
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-stone-200 bg-white p-5 shadow-xs">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold tracking-tight text-zinc-900">
              {data.role} — {data.location}
            </h1>
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${outlookStyle}`}>
              {brief.hiring_outlook.rating}
            </span>
          </div>
          <p className="mt-1 text-sm text-stone-600">{brief.hiring_outlook.reason}</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => downloadFile('market_brief.md', md, 'text/markdown')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
          >
            <Download className="h-3.5 w-3.5" />
            Markdown
          </button>
          <button
            onClick={() => downloadFile('market_brief.json', JSON.stringify(brief, null, 2), 'application/json')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
          >
            <FileJson className="h-3.5 w-3.5" />
            JSON
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <div className="text-xs font-medium text-stone-500">Postings Analysed</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-zinc-900">
            {stats.total_postings}
          </div>
          <div className="mt-1 text-xs text-stone-500">{stats.recent_7d_count} posted in last 7d</div>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <div className="text-xs font-medium text-stone-500">Median Annual Pay</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-zinc-900">{medianDisplay}</div>
          <div className="mt-1 text-xs text-stone-500">
            {comp.disclosed_count} disclosed ({comp.disclosure_rate_pct}%)
          </div>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <div className="text-xs font-medium text-stone-500">Suggested Title</div>
          <div className="mt-1 text-base font-semibold text-zinc-900">
            {brief.recommendations.suggested_title}
          </div>
          <div className="mt-1 text-xs text-stone-500">
            Top volume: {stats.top_titles[0]?.title || 'N/A'}
          </div>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <div className="text-xs font-medium text-stone-500">Recommended Band</div>
          <div className="mt-1 text-base font-semibold text-emerald-800">
            {brief.recommendations.salary_band}
          </div>
          <div className="mt-1 text-xs text-stone-500">Currency: {comp.currency}</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-stone-200">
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
            className={`border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
              tab === id
                ? 'border-emerald-600 text-emerald-800'
                : 'border-transparent text-stone-500 hover:text-stone-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-5">
          {/* Executive Summary */}
          <div className="rounded-xl border border-stone-200 bg-white p-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Executive Summary
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-stone-800">{brief.summary}</p>
          </div>

          {/* Charts Grid */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Top Skills Bar Chart */}
            <div className="rounded-xl border border-stone-200 bg-white p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-zinc-900">Top Skills Demand</h3>
                <span className="text-[11px] text-stone-500">Color = Confidence</span>
              </div>
              {skillsChartData.length > 0 ? (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={skillsChartData} layout="vertical" margin={{ left: 16, right: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E4" horizontal={false} />
                      <XAxis type="number" tick={{ fontSize: 11, fill: '#78716C' }} allowDecimals={false} />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={105}
                        tick={{ fontSize: 11, fill: '#27272A' }}
                      />
                      <Tooltip
                        formatter={(val: unknown, _name: unknown, props: { payload?: { pct?: number; confidence?: string } }) => [
                          `${val} postings (${props?.payload?.pct ?? 0}% | ${props?.payload?.confidence ?? ''} confidence)`,
                          'Demand',
                        ]}
                      />
                      <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                        {skillsChartData.map((entry, idx) => (
                          <Cell key={idx} fill={CONFIDENCE_COLOR[entry.confidence] || '#059669'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="text-sm text-stone-500">No canonical skills detected in postings.</p>
              )}
            </div>

            {/* Seniority & Work Mode + Salary Band */}
            <div className="space-y-4">
              {/* Salary Range Card */}
              <div className="rounded-xl border border-stone-200 bg-white p-5">
                <h3 className="text-sm font-semibold text-zinc-900">Compensation Spread (P25 — Median — P75)</h3>
                {comp.median !== null ? (
                  <div className="mt-4 space-y-2">
                    <div className="flex justify-between font-mono text-xs text-stone-600">
                      <span>P25: {comp.p25_formatted || comp.p25}</span>
                      <span className="font-semibold text-emerald-700">
                        Median: {comp.median_formatted || comp.median}
                      </span>
                      <span>P75: {comp.p75_formatted || comp.p75}</span>
                    </div>
                    <div className="relative h-3 w-full rounded-full bg-stone-100">
                      <div className="absolute left-[20%] right-[20%] top-0 h-3 rounded-full bg-emerald-200" />
                      <div className="absolute left-1/2 top-0 h-3 w-1.5 -translate-x-1/2 rounded-full bg-emerald-700" />
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-stone-500">
                    No explicit salary figures disclosed in the analysed postings.
                  </p>
                )}
              </div>

              {/* Seniority & Work Mode */}
              <div className="grid grid-cols-2 gap-4">
                <div className="rounded-xl border border-stone-200 bg-white p-4">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                    Seniority Mix
                  </h4>
                  <div className="mt-3 space-y-2">
                    {seniorityData.length > 0 ? (
                      seniorityData.map((s) => (
                        <div key={s.name} className="flex items-center justify-between text-xs">
                          <span className="text-stone-700">{s.name}</span>
                          <span className="font-mono font-semibold text-zinc-900">{s.value}</span>
                        </div>
                      ))
                    ) : (
                      <span className="text-xs text-stone-400">Not specified</span>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-stone-200 bg-white p-4">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                    Work Mode
                  </h4>
                  <div className="mt-3 space-y-2">
                    {workModeData.length > 0 ? (
                      workModeData.map((w) => (
                        <div key={w.name} className="flex items-center justify-between text-xs">
                          <span className="text-stone-700">{w.name}</span>
                          <span className="font-mono font-semibold text-zinc-900">{w.value}</span>
                        </div>
                      ))
                    ) : (
                      <span className="text-xs text-stone-400">Not specified</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Joveo Campaign Strategy & Draft JD Gap */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-stone-200 bg-white p-5 space-y-3">
              <h3 className="text-sm font-semibold text-zinc-900">Joveo Campaign Strategy</h3>
              <div className="text-xs leading-relaxed text-stone-700">
                <span className="font-semibold text-zinc-900">Pay Transparency: </span>
                {brief.campaign_strategy.pay_transparency_note}
              </div>
              <div className="text-xs leading-relaxed text-stone-700">
                <span className="font-semibold text-zinc-900">Title Optimization: </span>
                {brief.campaign_strategy.title_optimization}
              </div>
              <div className="text-xs leading-relaxed text-stone-700">
                <span className="font-semibold text-zinc-900">Ad Bidding Posture: </span>
                {brief.campaign_strategy.ad_posture}
              </div>
            </div>

            <div className="rounded-xl border border-stone-200 bg-white p-5 space-y-3">
              <h3 className="text-sm font-semibold text-zinc-900">Draft JD Gap & Top Employers</h3>
              {stats.jd_gap ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {stats.jd_gap.matched_skills.map((s) => (
                      <span
                        key={s}
                        className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800 border border-emerald-200"
                      >
                        <CheckCircle2 className="h-3 w-3" /> {s}
                      </span>
                    ))}
                    {stats.jd_gap.missing_top_skills.map((s) => (
                      <span
                        key={s}
                        className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 border border-amber-200"
                      >
                        Missing: {s}
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-stone-500">
                  Paste a Draft JD in the search panel to see matched vs. missing top market skills.
                </p>
              )}
              <div className="pt-2 border-t border-stone-100">
                <div className="text-xs font-medium text-stone-500 mb-1.5">Top Hiring Employers</div>
                <div className="flex flex-wrap gap-1.5">
                  {stats.top_employers.map((emp) => (
                    <span
                      key={emp.company}
                      className="rounded-md border border-stone-200 bg-stone-50 px-2 py-0.5 text-xs text-stone-700"
                    >
                      {emp.company} <span className="font-mono text-stone-500">({emp.count})</span>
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
          {brief.insights.map((ins, i) => (
            <div key={i} className="rounded-xl border border-stone-200 bg-white p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="rounded-full px-2 py-0.5 text-[11px] font-semibold text-white"
                  style={{ backgroundColor: CONFIDENCE_COLOR[ins.confidence] || '#059669' }}
                >
                  {ins.confidence} Confidence
                </span>
                <span className="font-mono text-xs text-stone-500">{ins.posting_count} postings</span>
              </div>
              <p className="mt-1.5 text-sm font-medium text-zinc-900">{ins.finding}</p>
              {ins.evidence_ids.length > 0 && (
                <ul className="mt-2.5 space-y-1 border-t border-stone-100 pt-2 text-xs text-stone-600">
                  {ins.evidence_ids.map((pid) => {
                    const meta = lookup[String(pid)] || {}
                    return (
                      <li key={pid} className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-stone-400">{pid}</span>
                        <span className="font-medium text-stone-800">{meta.title || 'Posting'}</span>
                        <span>at {meta.company || 'Unknown'}</span>
                        {meta.url && (
                          <a
                            href={meta.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-0.5 text-emerald-700 hover:underline"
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
          <div className="rounded-xl border border-stone-200 bg-white p-5 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
              <BookOpen className="h-4 w-4 text-emerald-600" />
              Deterministic Analytics (Zero LLM Math)
            </div>
            <p className="text-xs leading-relaxed text-stone-600">
              All numbers in this brief are computed deterministically in Python (<code>analytics.py</code>) before
              the LLM writes the narrative:
            </p>
            <ul className="list-disc pl-4 text-xs space-y-1 text-stone-600">
              <li>
                <strong>Salary Normalization:</strong> Converts hourly (×2080), daily (×260), weekly (×52), monthly
                (×12), and LPA (×1,00,000) to annual figures. Excludes Adzuna predicted-only estimates and mismatched
                currencies.
              </li>
              <li>
                <strong>P25 / Median / P75:</strong> Computed over disclosed midpoints <code>(min + max) / 2</code>{' '}
                using linear interpolation.
              </li>
              <li>
                <strong>INR Formatting:</strong> Displayed in Lakhs and Indian numbering system (e.g.,{' '}
                <code>₹14.75 Lakhs (₹14,75,000)</code>).
              </li>
            </ul>
          </div>

          <div className="rounded-xl border border-stone-200 bg-white p-5 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
              <Info className="h-4 w-4 text-emerald-600" />
              Confidence & Extraction Rules
            </div>
            <ul className="list-disc pl-4 text-xs space-y-1 text-stone-600">
              <li>
                <strong>Confidence Thresholds:</strong> High (≥25 postings), Medium (10–24 postings), Low (&lt;10
                postings).
              </li>
              <li>
                <strong>Skill Deduplication:</strong> Synonyms (e.g., <code>Postgres</code> → <code>PostgreSQL</code>,{' '}
                <code>k8s</code> → <code>Kubernetes</code>) are canonicalized and counted at most once per posting.
              </li>
              <li>
                <strong>Run Notes & Assumptions:</strong>{' '}
                {brief.run_notes.assumptions.length > 0
                  ? brief.run_notes.assumptions.join(' ')
                  : 'No additional caveats.'}
              </li>
            </ul>
          </div>
        </div>
      )}

      {tab === 'raw' && (
        <pre className="max-h-[32rem] overflow-auto rounded-xl border border-stone-200 bg-zinc-950 p-4 font-mono text-xs text-stone-100">
          {JSON.stringify(brief, null, 2)}
        </pre>
      )}
    </div>
  )
}
