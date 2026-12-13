import type { CompletePayload, InterruptPayload, NodeEvent } from './types'

export interface SSEHandlers {
  onStarted?: (threadId: string) => void
  onNodeUpdate?: (ev: NodeEvent) => void
  onInterrupt?: (threadId: string, payload: InterruptPayload) => void
  onComplete?: (data: CompletePayload) => void
  onError?: (message: string) => void
}

export async function streamScoutSSE(
  url: string,
  body: Record<string, unknown>,
  handlers: SSEHandlers,
  signal?: AbortSignal,
): Promise<void> {
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  if (!resp.ok || !resp.body) {
    throw new Error(`HTTP ${resp.status}: ${await resp.text()}`)
  }

  const reader = resp.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })

    const chunks = buffer.split('\n\n')
    buffer = chunks.pop() || ''

    for (const chunk of chunks) {
      let eventName = 'message'
      let dataStr = ''
      for (const line of chunk.split('\n')) {
        if (line.startsWith('event: ')) eventName = line.slice(7).trim()
        else if (line.startsWith('data: ')) dataStr += line.slice(6)
      }
      if (!dataStr) continue
      const parsed = JSON.parse(dataStr)

      if (eventName === 'run_started') handlers.onStarted?.(parsed.thread_id)
      else if (eventName === 'node_update') handlers.onNodeUpdate?.(parsed)
      else if (eventName === 'interrupt') handlers.onInterrupt?.(parsed.thread_id, parsed.payload)
      else if (eventName === 'complete') handlers.onComplete?.(parsed)
      else if (eventName === 'error') handlers.onError?.(parsed.message || 'Unknown error')
    }
  }
}
