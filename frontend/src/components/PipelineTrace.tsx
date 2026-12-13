import { useEffect, useRef } from 'react'
import {
  Activity,
  BarChart3,
  Bot,
  CheckCircle2,
  Clock,
  Cpu,
  FileText,
  GitBranch,
  Globe,
  Loader2,
  Maximize2,
  Minimize2,
  PauseCircle,
  RefreshCw,
  Search,
  Sparkles,
  UserCheck,
} from 'lucide-react'
import type { InterruptPayload, NodeEvent } from '../types'

interface NodeMeta {
  id: string
  label: string
  subtitle: string
  icon: typeof Bot
  row: 0 | 1
  col: number // 0..4
}

const PIPELINE_NODES: NodeMeta[] = [
  { id: 'intake_and_load_prefs', label: 'Intake & Prefs', subtitle: 'Parse Request', icon: Bot, row: 0, col: 0 },
  { id: 'clarify_user', label: 'HITL Clarify', subtitle: 'Ambiguity Guard', icon: UserCheck, row: 0, col: 1 },
  { id: 'plan_search', label: 'Search Plan', subtitle: 'Title Variants', icon: Search, row: 0, col: 2 },
  { id: 'review_plan', label: 'HITL Review', subtitle: 'Plan Approval', icon: GitBranch, row: 0, col: 3 },
  { id: 'fetch_postings', label: 'Fetch Jobs', subtitle: 'Live Market APIs', icon: Globe, row: 0, col: 4 },
  { id: 'broaden_search', label: 'Broaden', subtitle: 'Fallback Retry', icon: RefreshCw, row: 1, col: 4 },
  { id: 'extract_batch', label: 'Extract Batches', subtitle: 'Parallel Send', icon: Cpu, row: 1, col: 3 },
  { id: 'aggregate_and_compute', label: 'Analytics', subtitle: 'Python Math', icon: BarChart3, row: 1, col: 2 },
  { id: 'write_brief', label: 'Write Brief', subtitle: 'Joveo Strategy', icon: FileText, row: 1, col: 1 },
]

const EDGES: [string, string][] = [
  ['intake_and_load_prefs', 'clarify_user'],
  ['clarify_user', 'plan_search'],
  ['plan_search', 'review_plan'],
  ['review_plan', 'fetch_postings'],
  ['fetch_postings', 'broaden_search'],
  ['fetch_postings', 'extract_batch'],
  ['broaden_search', 'extract_batch'],
  ['extract_batch', 'aggregate_and_compute'],
  ['aggregate_and_compute', 'write_brief'],
]

function inferActiveNode(events: NodeEvent[], isRunning: boolean, isPaused: boolean): string | null {
  if (!isRunning && !isPaused) return null
  const last = events.length ? events[events.length - 1].node : null

  if (isPaused) {
    if (last === 'intake_and_load_prefs') return 'clarify_user'
    if (last === 'plan_search') return 'review_plan'
    return last || 'clarify_user'
  }

  if (!last) return 'intake_and_load_prefs'
  switch (last) {
    case 'intake_and_load_prefs':
      return 'plan_search'
    case 'clarify_user':
      return 'plan_search'
    case 'plan_search':
      return 'review_plan'
    case 'review_plan':
      return 'fetch_postings'
    case 'fetch_postings':
      return 'extract_batch'
    case 'broaden_search':
      return 'fetch_postings'
    case 'extract_batch':
      return 'aggregate_and_compute'
    case 'aggregate_and_compute':
      return 'write_brief'
    default:
      return null
  }
}

interface Props {
  events: NodeEvent[]
  isRunning: boolean
  isPaused: boolean
  totalMs?: number | null
  isFocused: boolean
  onToggleFocus: (open: boolean) => void
  interrupt?: InterruptPayload | null
  clarifyAnswers?: Record<string, string>
  onClarifyChange?: (q: string, val: string) => void
  onResumeClarify?: () => void
  planTitles?: string
  onPlanTitlesChange?: (val: string) => void
  planLocation?: string
  onPlanLocationChange?: (val: string) => void
  onResumePlan?: () => void
  hasResult?: boolean
}

export function PipelineTrace({
  events,
  isRunning,
  isPaused,
  totalMs,
  isFocused,
  onToggleFocus,
  interrupt,
  clarifyAnswers = {},
  onClarifyChange,
  onResumeClarify,
  planTitles = '',
  onPlanTitlesChange,
  planLocation = '',
  onPlanLocationChange,
  onResumePlan,
  hasResult = false,
}: Props) {
  const logRef = useRef<HTMLDivElement>(null)

  const completedMap = new Map<string, { ms: number; count: number; lastTrace: string; postings?: number | null }>()
  for (const ev of events) {
    const prev = completedMap.get(ev.node)
    const lastLine = ev.trace.length ? ev.trace[ev.trace.length - 1] : prev?.lastTrace || ''
    completedMap.set(ev.node, {
      ms: (prev?.ms || 0) + ev.elapsed_ms,
      count: (prev?.count || 0) + 1,
      lastTrace: lastLine,
      postings: ev.postings_count ?? prev?.postings,
    })
  }

  const activeNodeId = inferActiveNode(events, isRunning, isPaused)
  const allTraces = events.flatMap((e) => e.trace.map((line) => ({ node: e.node, line })))

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight
    }
  }, [allTraces.length, isFocused])

  // Compact inline bar (always rendered in workspace when run has started)
  const compactBar = (
    <section className="glass-card rounded-2xl p-4 transition-all duration-300">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            className={`inline-block h-2.5 w-2.5 rounded-full ${
              isPaused
                ? 'bg-amber-400 animate-pulse'
                : isRunning
                  ? 'bg-emerald-400 animate-ping'
                  : 'bg-emerald-500'
            }`}
          />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
            LangGraph Execution Trace
          </h2>
          <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-zinc-400">
            {completedMap.size} / {PIPELINE_NODES.length} nodes
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="font-mono text-xs text-zinc-400">
            {isPaused ? (
              <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-amber-300">
                Paused for Human Input
              </span>
            ) : isRunning ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Focusing: {PIPELINE_NODES.find((n) => n.id === activeNodeId)?.label || 'Executing...'}
              </span>
            ) : totalMs ? (
              <span className="text-emerald-400">Completed in {(totalMs / 1000).toFixed(2)}s</span>
            ) : (
              <span>Ready</span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onToggleFocus(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition-all hover:bg-emerald-500/20 cursor-pointer"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Focus Timeline
          </button>
        </div>
      </div>

      {/* Mini Node Strip */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {PIPELINE_NODES.map((node, idx) => {
          const info = completedMap.get(node.id)
          const isDone = Boolean(info)
          const isCurrent = activeNodeId === node.id
          const isPauseNode = isPaused && isCurrent

          return (
            <div key={node.id} className="flex items-center gap-1.5">
              <div
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-all ${
                  isPauseNode
                    ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                    : isCurrent
                      ? 'border-emerald-400/70 bg-emerald-500/15 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.25)]'
                      : isDone
                        ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
                        : 'border-white/5 bg-white/[0.02] text-zinc-500'
                }`}
              >
                {isPauseNode ? (
                  <PauseCircle className="h-3 w-3 text-amber-400" />
                ) : isCurrent ? (
                  <Loader2 className="h-3 w-3 animate-spin text-emerald-400" />
                ) : isDone ? (
                  <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                ) : (
                  <Clock className="h-3 w-3 text-zinc-600" />
                )}
                <span>{node.label}</span>
                {info && (
                  <span className="font-mono text-[10px] text-emerald-400/80">
                    {info.count > 1 ? `×${info.count} ` : ''}
                    {(info.ms / 1000).toFixed(1)}s
                  </span>
                )}
              </div>
              {idx < PIPELINE_NODES.length - 1 && <span className="text-zinc-700 text-xs">→</span>}
            </div>
          )
        })}
      </div>
    </section>
  )

  if (!isFocused) {
    return compactBar
  }

  // Coordinate helpers for the 5x2 SVG connector layer (percentage-based viewBox 1000 x 340)
  const getNodeCenter = (n: NodeMeta) => ({
    x: 100 + n.col * 200, // 100, 300, 500, 700, 900
    y: n.row === 0 ? 78 : 252,
  })

  const activeNodeMeta = PIPELINE_NODES.find((n) => n.id === activeNodeId)

  return (
    <>
      {compactBar}

      {/* Blurred Background + Focused Agent Timeline Overlay */}
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#06080D]/75 p-4 backdrop-blur-xl animate-fade-up"
        role="dialog"
        aria-modal="true"
        aria-label="LangGraph Agent Execution Timeline"
      >
        <div className="relative flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#0D111A]/95 shadow-[0_32px_90px_rgba(0,0,0,0.85)]">
          {/* Top Modal Header */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 bg-white/[0.02] px-6 py-4">
            <div className="flex items-center gap-3">
              <div
                className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
                  isPaused
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                    : isRunning
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                }`}
              >
                <Activity className={`h-4 w-4 ${isRunning && !isPaused ? 'animate-pulse' : ''}`} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold tracking-tight text-white">
                    Agent Execution Spotlight
                  </h2>
                  {isPaused ? (
                    <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                      HITL Checkpoint
                    </span>
                  ) : isRunning ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-ping" />
                      Live Streaming
                    </span>
                  ) : (
                    <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                      Run Complete {totalMs ? `• ${(totalMs / 1000).toFixed(2)}s` : ''}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-zinc-400">
                  {activeNodeMeta
                    ? `Currently focused on "${activeNodeMeta.label}" — ${activeNodeMeta.subtitle}`
                    : hasResult
                      ? 'All pipeline nodes finished. Your evidence-backed Market Brief is ready.'
                      : 'Streaming LangGraph state transitions in real time.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              {hasResult && !isRunning && !isPaused && (
                <button
                  type="button"
                  onClick={() => onToggleFocus(false)}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-4 py-2 text-xs font-bold text-zinc-950 shadow-[0_0_24px_rgba(16,185,129,0.4)] transition-transform hover:scale-[1.02] cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  View Market Brief
                </button>
              )}
              <button
                type="button"
                onClick={() => onToggleFocus(false)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <Minimize2 className="h-3.5 w-3.5" />
                Minimize
              </button>
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            {/* Dynamic Node Graph Canvas */}
            <div className="relative rounded-2xl border border-white/10 bg-[#090C13] bg-grid-pattern p-5 overflow-x-auto">
              <div className="relative mx-auto min-w-[760px] max-w-[980px]" style={{ height: 340 }}>
                {/* SVG Connector Layer */}
                <svg
                  viewBox="0 0 1000 340"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  preserveAspectRatio="none"
                >
                  <defs>
                    <marker
                      id="arrow-active"
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="5"
                      markerHeight="5"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1 L 10 5 L 0 9 z" fill="#10B981" />
                    </marker>
                    <marker
                      id="arrow-muted"
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="5"
                      markerHeight="5"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1 L 10 5 L 0 9 z" fill="rgba(255,255,255,0.2)" />
                    </marker>
                  </defs>

                  {EDGES.map(([fromId, toId]) => {
                    const fromNode = PIPELINE_NODES.find((n) => n.id === fromId)!
                    const toNode = PIPELINE_NODES.find((n) => n.id === toId)!
                    const p1 = getNodeCenter(fromNode)
                    const p2 = getNodeCenter(toNode)
                    const fromDone = completedMap.has(fromId)
                    const toActiveOrDone = completedMap.has(toId) || activeNodeId === toId
                    const isEdgeLit = fromDone && toActiveOrDone
                    const isEdgeFlowing = fromDone && activeNodeId === toId

                    const mx = (p1.x + p2.x) / 2
                    const d =
                      fromNode.row === toNode.row
                        ? `M ${p1.x} ${p1.y} L ${p2.x} ${p2.y}`
                        : `M ${p1.x} ${p1.y} C ${p1.x} ${mx > 0 ? (p1.y + p2.y) / 2 : p1.y}, ${p2.x} ${(p1.y + p2.y) / 2}, ${p2.x} ${p2.y}`

                    return (
                      <path
                        key={`${fromId}-${toId}`}
                        d={d}
                        fill="none"
                        stroke={
                          isEdgeFlowing
                            ? '#34D399'
                            : isEdgeLit
                              ? 'rgba(16, 185, 129, 0.55)'
                              : 'rgba(255, 255, 255, 0.12)'
                        }
                        strokeWidth={isEdgeFlowing ? 2.5 : isEdgeLit ? 2 : 1.5}
                        strokeDasharray={isEdgeFlowing ? '7 5' : isEdgeLit ? 'none' : '4 4'}
                        className={isEdgeFlowing ? 'animate-dash-flow' : ''}
                        markerEnd={isEdgeLit ? 'url(#arrow-active)' : 'url(#arrow-muted)'}
                      />
                    )
                  })}
                </svg>

                {/* Node Cards */}
                {PIPELINE_NODES.map((node) => {
                  const info = completedMap.get(node.id)
                  const isDone = Boolean(info)
                  const isCurrent = activeNodeId === node.id
                  const isPauseNode = isPaused && isCurrent
                  const isDimmed = Boolean(activeNodeId) && !isCurrent && !isDone
                  const Icon = node.icon
                  const center = getNodeCenter(node)

                  return (
                    <div
                      key={node.id}
                      style={{
                        left: `${(center.x / 1000) * 100}%`,
                        top: `${(center.y / 340) * 100}%`,
                        transform: `translate(-50%, -50%) ${isCurrent ? 'scale(1.07)' : 'scale(1)'}`,
                      }}
                      className={`absolute w-[172px] rounded-2xl border p-3 transition-all duration-300 ${
                        isPauseNode
                          ? 'z-20 border-amber-400 bg-[#1B1710] animate-amber-breathe'
                          : isCurrent
                            ? 'z-20 border-emerald-400 bg-[#111E1B] animate-glow-breathe'
                            : isDone
                              ? 'z-10 border-emerald-500/35 bg-[#121923]'
                              : isDimmed
                                ? 'z-0 border-white/5 bg-[#0D1018]/80 opacity-45 blur-[0.4px]'
                                : 'z-0 border-white/10 bg-[#111622]'
                      }`}
                    >
                      {isCurrent && (
                        <div
                          className={`pointer-events-none absolute -inset-1.5 rounded-[20px] border animate-pulse-ring ${
                            isPauseNode ? 'border-amber-400' : 'border-emerald-400'
                          }`}
                        />
                      )}

                      <div className="flex items-center justify-between">
                        <div
                          className={`flex h-7 w-7 items-center justify-center rounded-lg border ${
                            isPauseNode
                              ? 'border-amber-400/40 bg-amber-500/15 text-amber-300'
                              : isCurrent || isDone
                                ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                                : 'border-white/10 bg-white/5 text-zinc-400'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </div>

                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider ${
                            isPauseNode
                              ? 'bg-amber-500/20 text-amber-300'
                              : isCurrent
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : isDone
                                  ? 'bg-emerald-500/10 text-emerald-400'
                                  : 'bg-white/5 text-zinc-500'
                          }`}
                        >
                          {isPauseNode
                            ? 'HITL'
                            : isCurrent
                              ? 'ACTIVE'
                              : isDone
                                ? `${(info!.ms / 1000).toFixed(1)}s`
                                : 'IDLE'}
                        </span>
                      </div>

                      <div className="mt-2">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                          <span className="truncate">{node.label}</span>
                          {isCurrent && !isPauseNode && (
                            <Loader2 className="h-3 w-3 shrink-0 animate-spin text-emerald-400" />
                          )}
                          {isDone && !isCurrent && (
                            <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
                          )}
                        </div>
                        <div className="text-[10px] text-zinc-400">{node.subtitle}</div>
                      </div>

                      {/* Thought / Status Snippet */}
                      <div className="mt-2 min-h-[26px] rounded-lg bg-black/35 px-2 py-1 font-mono text-[10px] leading-snug text-zinc-300">
                        {isPauseNode ? (
                          <span className="text-amber-300">
                            Awaiting human input<span className="animate-cursor">▋</span>
                          </span>
                        ) : isCurrent ? (
                          <span className="text-emerald-300">
                            Executing node<span className="animate-cursor">▋</span>
                          </span>
                        ) : info?.lastTrace ? (
                          <span className="line-clamp-2 text-zinc-400">
                            {info.postings ? `[${info.postings} jobs] ` : ''}
                            {info.lastTrace}
                          </span>
                        ) : (
                          <span className="text-zinc-600">Queued</span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Inline HITL Checkpoint inside Spotlight */}
            {interrupt && (
              <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 space-y-4 animate-fade-up">
                {interrupt.type === 'clarification' ? (
                  <>
                    <div>
                      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                        <PauseCircle className="h-4 w-4" />
                        Human-in-the-Loop Pause: Clarification Needed
                      </div>
                      <p className="mt-1 text-xs text-amber-100/80">
                        The agent detected missing or ambiguous details. Answer below to resume execution.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {(interrupt.questions || []).map((q, i) => (
                        <div key={q}>
                          <label className="block text-xs font-medium text-amber-100">
                            {i + 1}. {q}
                          </label>
                          <input
                            value={clarifyAnswers[q] || ''}
                            onChange={(e) => onClarifyChange?.(q, e.target.value)}
                            placeholder="Type your answer..."
                            className="mt-1.5 w-full rounded-xl border border-amber-400/30 bg-[#0B0E16] px-3 py-2 text-sm text-white placeholder-zinc-500 focus:border-amber-400 focus:outline-none"
                          />
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={onResumeClarify}
                      className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-bold text-zinc-950 transition-transform hover:scale-[1.02] cursor-pointer"
                    >
                      Resume Agent Execution
                    </button>
                  </>
                ) : (
                  <>
                    <div>
                      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                        <PauseCircle className="h-4 w-4" />
                        Human-in-the-Loop Pause: Review Search Plan
                      </div>
                      <p className="mt-1 text-xs text-amber-100/80">
                        Adjust title variants or location before fetching live postings.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-amber-100">
                          Title Variants (comma-separated)
                        </label>
                        <input
                          value={planTitles}
                          onChange={(e) => onPlanTitlesChange?.(e.target.value)}
                          className="mt-1.5 w-full rounded-xl border border-amber-400/30 bg-[#0B0E16] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-amber-100">Location</label>
                        <input
                          value={planLocation}
                          onChange={(e) => onPlanLocationChange?.(e.target.value)}
                          className="mt-1.5 w-full rounded-xl border border-amber-400/30 bg-[#0B0E16] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onResumePlan}
                      className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-bold text-zinc-950 transition-transform hover:scale-[1.02] cursor-pointer"
                    >
                      Approve & Fetch Postings
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Live Telemetry Feed */}
            <div className="rounded-2xl border border-white/10 bg-[#090C13] p-4">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
                  Live Execution Telemetry
                </span>
                <span className="font-mono text-[10px] text-zinc-500">
                  {allTraces.length} event{allTraces.length === 1 ? '' : 's'}
                </span>
              </div>
              <div
                ref={logRef}
                className="max-h-40 overflow-y-auto space-y-1.5 font-mono text-[11px] leading-relaxed"
              >
                {allTraces.length === 0 ? (
                  <div className="text-zinc-500">
                    Initializing LangGraph state and connecting to SSE stream
                    <span className="animate-cursor">▋</span>
                  </div>
                ) : (
                  allTraces.map((item, i) => (
                    <div key={i} className="flex items-start gap-2.5">
                      <span className="select-none text-zinc-600">{String(i + 1).padStart(2, '0')}</span>
                      <span className="shrink-0 text-emerald-400">[{item.node}]</span>
                      <span className="text-zinc-300">{item.line}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
