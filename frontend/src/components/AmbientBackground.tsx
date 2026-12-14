import { useEffect, useRef } from 'react'

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  color: string
  alpha: number
}

interface SignalPulse {
  fromIdx: number
  toIdx: number
  progress: number
  speed: number
}

const COLORS = ['226, 194, 117', '243, 223, 162', '143, 185, 150', '212, 140, 112']

export function AmbientBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let width = (canvas.width = window.innerWidth)
    let height = (canvas.height = window.innerHeight)

    const count = Math.min(54, Math.max(26, Math.floor((width * height) / 28000)))
    const particles: Particle[] = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.32,
      vy: (Math.random() - 0.5) * 0.32,
      r: 1.2 + Math.random() * 1.6,
      color: COLORS[i % COLORS.length],
      alpha: 0.25 + Math.random() * 0.35,
    }))

    const mouse = { x: -9999, y: -9999 }
    const onMove = (e: MouseEvent) => {
      mouse.x = e.clientX
      mouse.y = e.clientY
    }
    const onResize = () => {
      width = canvas.width = window.innerWidth
      height = canvas.height = window.innerHeight
    }

    window.addEventListener('mousemove', onMove, { passive: true })
    window.addEventListener('resize', onResize, { passive: true })

    const pulses: SignalPulse[] = []
    let rafId = 0
    const draw = () => {
      ctx.clearRect(0, 0, width, height)

      // Update and draw nodes
      for (const p of particles) {
        if (!reducedMotion) {
          p.x += p.vx
          p.y += p.vy

          // Gentle cursor repulsion/interaction
          const dx = p.x - mouse.x
          const dy = p.y - mouse.y
          const dist = Math.hypot(dx, dy)
          if (dist > 0 && dist < 130) {
            const force = (130 - dist) / 130
            p.x += (dx / dist) * force * 0.55
            p.y += (dy / dist) * force * 0.55
          }

          if (p.x < 0) p.x = width
          else if (p.x > width) p.x = 0
          if (p.y < 0) p.y = height
          else if (p.y > height) p.y = 0
        }

        ctx.beginPath()
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(${p.color}, ${p.alpha})`
        ctx.fill()
      }

      // Draw subtle constellation edges
      const maxDist = 145
      for (let i = 0; i < particles.length; i++) {
        for (let j = i + 1; j < particles.length; j++) {
          const a = particles[i]
          const b = particles[j]
          const d = Math.hypot(a.x - b.x, a.y - b.y)
          if (d < maxDist) {
            const opacity = (1 - d / maxDist) * 0.16
            ctx.beginPath()
            ctx.moveTo(a.x, a.y)
            ctx.lineTo(b.x, b.y)
            ctx.strokeStyle = `rgba(226, 194, 117, ${opacity})`
            ctx.lineWidth = 0.75
            ctx.stroke()

            if (!reducedMotion && pulses.length < 5 && Math.random() < 0.002) {
              pulses.push({ fromIdx: i, toIdx: j, progress: 0, speed: 0.014 + Math.random() * 0.015 })
            }
          }
        }

        // Connect nearby nodes softly to cursor
        const dm = Math.hypot(particles[i].x - mouse.x, particles[i].y - mouse.y)
        if (dm < 170) {
          ctx.beginPath()
          ctx.moveTo(particles[i].x, particles[i].y)
          ctx.lineTo(mouse.x, mouse.y)
          ctx.strokeStyle = `rgba(243, 223, 162, ${(1 - dm / 170) * 0.22})`
          ctx.lineWidth = 0.8
          ctx.stroke()
        }
      }

      // Animate traveling golden signal pulses along active edges
      if (!reducedMotion) {
        for (let k = pulses.length - 1; k >= 0; k--) {
          const pulse = pulses[k]
          pulse.progress += pulse.speed
          if (pulse.progress >= 1) {
            pulses.splice(k, 1)
            continue
          }
          const a = particles[pulse.fromIdx]
          const b = particles[pulse.toIdx]
          const px = a.x + (b.x - a.x) * pulse.progress
          const py = a.y + (b.y - a.y) * pulse.progress
          ctx.beginPath()
          ctx.arc(px, py, 2.2, 0, Math.PI * 2)
          ctx.fillStyle = `rgba(243, 223, 162, ${Math.sin(pulse.progress * Math.PI) * 0.85})`
          ctx.fill()
        }
        rafId = window.requestAnimationFrame(draw)
      }
    }

    draw()
    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 opacity-85"
    />
  )
}
