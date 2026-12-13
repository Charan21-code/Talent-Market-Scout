import { CheckCircle2, Circle, Loader2, PauseCircle } from 'lucide-react'
import type { NodeEvent } from '../types'

const PIPELINE_NODES = [
  { id: 'intake_and_load_prefs', label: 'Intake & Prefs' },
  { id: 'clarify_user', label: 'HITL Clarify' },
  { id: 'plan_search', label: 'Search Plan' },
  { id: 'review_plan', label: 'HITL Review' },
  { id: 'fetch_postings', label: 'Fetch Jobs' },
  { id: 'broaden_search', label: 'Broaden' },
  { id: 'extract_batch', label: 'Extract Batches' },
  { id: 'aggregate_and_compute', label: 'Analytics' },
  { id: 'write_brief', label: 'Write Brief' },
]

interface Props {
  events: NodeEvent[]
  isRunning: boolean
  isPaused: boolean
  totalMs?: number | null
}

export function PipelineTrace({ events, isRunning, isPaused, totalMs }: Props) {
  const completedMap = new Map<string, { ms: number; count: number }>()
  for (const ev of events) {
    const prev = completedMap.get(ev.node)
    completedMap.set(ev.node, {
      ms: (prev?.ms || 0) + ev.elapsed_ms,
      count: (prev?.count || 0) + 1,
    })
  }

  const lastNode = events.length ? events[events.length - 1].node : null
  const allTraces = events.flatMap((e) => e.trace)

  return (
    <section className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full bg-emerald-600" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-stone-600">
            LangGraph Execution Trace
          </h2>
        </div>
        <div className="font-mono text-xs text-stone-500">
          {isPaused ? (
            <span className="rounded bg-amber-50 px-2 py-0.5 text-amber-700 border border-amber-200">
              Paused for Human Input
            </span>
          ) : isRunning ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-700">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Streaming nodes...
            </span>
          ) : totalMs ? (
            <span>Completed in {(totalMs / 1000).toFixed(2)}s</span>
          ) : (
            <span>Ready</span>
          )}
        </div>
      </div>

      {/* Node Topology Strip */}
      <div className="flex flex-wrap items-center gap-1.5">
        {PIPELINE_NODES.map((node, idx) => {
          const info = completedMap.get(node.id)
          const isDone = Boolean(info)
          const isPauseNode =
            isPaused &&
            ((node.id === 'clarify_user' && lastNode === 'intake_and_load_prefs') ||
              (node.id === 'review_plan' && lastNode === 'plan_search'))
          const isActive =
            isRunning && !isPaused && !isDone && idx > 0 && completedMap.has(PIPELINE_NODES[idx - 1].id)

          return (
            <div key={node.id} className="flex items-center gap-1.5">
              <div
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  isPauseNode
                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                    : isDone
                      ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                      : isActive
                        ? 'border-stone-400 bg-stone-100 text-stone-900'
                        : 'border-stone-200 bg-stone-50 text-stone-400'
                }`}
              >
                {isPauseNode ? (
                  <PauseCircle className="h-3.5 w-3.5 text-amber-600" />
                ) : isDone ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                ) : isActive ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-stone-600" />
                ) : (
                  <Circle className="h-3.5 w-3.5 text-stone-300" />
                )}
                <span>{node.label}</span>
                {info && (
                  <span className="font-mono text-[10px] text-emerald-700/80">
                    {info.count > 1 ? `×${info.count} ` : ''}
                    {(info.ms / 1000).toFixed(1)}s
                  </span>
                )}
              </div>
              {idx < PIPELINE_NODES.length - 1 && (
                <span className="text-stone-300 text-xs">→</span>
              )}
            </div>
          )
        })}
      </div>

      {/* Live Trace Log */}
      {allTraces.length > 0 && (
        <div className="mt-3 max-h-36 overflow-y-auto rounded-lg border border-stone-200 bg-[#FAF9F6] p-2.5 font-mono text-[11px] leading-relaxed text-stone-700">
          {allTraces.map((line, i) => (
            <div key={i} className="flex gap-2">
              <span className="select-none text-stone-400">{String(i + 1).padStart(2, '0')}</span>
              <span>{line}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
