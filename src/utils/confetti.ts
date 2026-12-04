export function celebrate() {
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9999'
  document.body.appendChild(canvas)
  const ctx = canvas.getContext('2d')!
  canvas.width = innerWidth
  canvas.height = innerHeight
  const colors = ['#1891ff', '#12b23a', '#f59e0b', '#8b5cf6', '#ec4899', '#0e9e9b']
  const parts = Array.from({ length: 90 }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 200,
    y: innerHeight * 0.35,
    vx: (Math.random() - 0.5) * 14,
    vy: -Math.random() * 14 - 4,
    s: Math.random() * 8 + 4,
    c: colors[Math.floor(Math.random() * colors.length)] ?? '#fff',
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.3,
  }))
  const t0 = performance.now()
  const tick = (t: number) => {
    const dt = (t - t0) / 1000
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    let alive = false
    for (const p of parts) {
      p.vy += 0.35
      p.x += p.vx
      p.y += p.vy
      p.r += p.vr
      if (p.y < innerHeight + 20) alive = true
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.r)
      ctx.fillStyle = p.c
      ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2)
      ctx.restore()
    }
    if (alive && dt < 2.5) requestAnimationFrame(tick)
    else canvas.remove()
  }
  requestAnimationFrame(tick)
}
