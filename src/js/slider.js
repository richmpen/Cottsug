import gsap from 'gsap'

/**
 * Infinite 3-up carousel. The centre work is a pill (clip-path inset with a
 * radius of half its width); side works are plain rectangles. Items are cloned
 * so there are always hidden cards waiting off-stage on both sides.
 */
export function initSlider({ onOpen } = {}) {
  const root = document.querySelector('[data-slider]')
  if (!root) return null
  const list = root.querySelector('[data-works]')
  const originals = [...list.children]
  const N = originals.length
  if (!N) return null

  const reps = Math.max(1, Math.ceil(7 / N))
  for (let r = 1; r < reps; r++) originals.forEach((li) => list.appendChild(li.cloneNode(true)))
  const items = [...list.children]
  const M = items.length
  items.forEach((li, i) => {
    li.dataset.real = String(i % N)
    li.querySelector('img').loading = 'eager'
  })

  const probe = document.createElement('div')
  probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;width:var(--slot);height:var(--card-side-h)'
  root.appendChild(probe)

  let current = N > 1 ? 1 : 0 // the design shows the 2nd work in the centre
  let dims = {}
  const measure = () => {
    dims = { w: items[0].offsetWidth, h: items[0].offsetHeight, sideH: probe.offsetHeight, slot: probe.offsetWidth }
  }

  const offset = (i) => {
    let d = (((i - current) % M) + M) % M
    if (d > M / 2) d -= M
    return d
  }
  // Every card keeps the same spacing (x = d · slot) all the way off-stage, so
  // cards never slide over each other. The pill/rectangle shape is driven by two
  // numeric CSS variables (vertical inset + corner radius) — no clip-path string
  // parsing, which browsers serialise in shortened forms.
  const stateFor = (d) => ({
    x: d * dims.slot,
    '--ci': `${d === 0 ? 0 : (dims.h - dims.sideH) / 2}px`,
    '--cr': `${d === 0 ? dims.w / 2 : 0}px`,
  })

  let prev = items.map(() => 0)
  let prevVisible = items.map(() => false)
  const layout = (instant = false) => {
    items.forEach((el, i) => {
      const d = offset(i)
      const s = stateFor(d)
      const visible = Math.abs(d) <= 1
      const wrapped = Math.abs(d - prev[i]) > 1.5
      el.classList.toggle('is-center', d === 0)
      el.style.zIndex = String(10 - Math.abs(d))
      el.setAttribute('aria-hidden', String(Math.abs(d) > 1))
      el.tabIndex = d === 0 ? 0 : -1
      if (d === 0) {
        el.setAttribute('role', 'button')
        el.setAttribute('aria-label', `Open artwork ${Number(el.dataset.real) + 1} of ${N} full screen`)
      } else {
        el.removeAttribute('role')
        el.removeAttribute('aria-label')
      }
      // the image inside glides slightly against the motion and settles to 1:1 in the centre
      const img = el.firstElementChild
      const inner = { xPercent: Math.max(-1, Math.min(1, d)) * -7, scale: d === 0 ? 1 : 1.1 }
      if (instant || wrapped) {
        gsap.set(el, { ...s, autoAlpha: visible ? 1 : 0 })
        gsap.set(img, inner)
      } else {
        const dur = dims.slot < 300 ? 0.95 : 1.15
        const t = { duration: dur, ease: 'power3.inOut', overwrite: 'auto' }
        gsap.to(el, { ...s, ...t })
        gsap.to(img, { ...inner, ...t })
        if (visible !== prevVisible[i]) {
          // leaving cards fade out early, arriving cards fade in as they slide in
          gsap.to(el, visible
            ? { autoAlpha: 1, duration: dur * 0.75, delay: dur * 0.1, ease: 'power2.out', overwrite: 'auto' }
            : { autoAlpha: 0, duration: dur * 0.5, ease: 'power2.out', overwrite: 'auto' })
        }
      }
      prev[i] = d
      prevVisible[i] = visible
    })
  }

  const go = (dir) => {
    current = (current + dir + M) % M
    layout()
  }

  const goTo = (real, instant = false) => {
    let best = current
    let bestD = Infinity
    items.forEach((el, i) => {
      if (Number(el.dataset.real) !== real) return
      const d = Math.abs(offset(i))
      if (d < bestD) (bestD = d), (best = i)
    })
    current = best
    layout(instant)
  }

  root.querySelector('[data-prev]').addEventListener('click', () => go(-1))
  root.querySelector('[data-next]').addEventListener('click', () => go(1))
  root.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') go(-1)
    if (e.key === 'ArrowRight') go(1)
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList?.contains('is-center')) {
      e.preventDefault()
      onOpen?.(Number(e.target.dataset.real))
    }
  })

  // drag / swipe
  const viewport = root.querySelector('[data-viewport]')
  let startX = 0
  let startY = 0
  let dx = 0
  let dragging = false
  let moved = false
  viewport.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    dragging = true
    moved = false
    startX = e.clientX
    startY = e.clientY
    dx = 0
  })
  window.addEventListener('pointermove', (e) => {
    if (!dragging) return
    dx = e.clientX - startX
    if (!moved && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(e.clientY - startY)) moved = true
    if (moved) {
      items.forEach((el, i) => {
        const d = offset(i)
        if (Math.abs(d) <= 2) gsap.set(el, { x: stateFor(d).x + dx * 0.55 })
      })
    }
  })
  const end = () => {
    if (!dragging) return
    dragging = false
    if (!moved) return
    const threshold = Math.min(90, dims.slot * 0.18)
    if (dx < -threshold) go(1)
    else if (dx > threshold) go(-1)
    else layout()
  }
  window.addEventListener('pointerup', end)
  window.addEventListener('pointercancel', end)

  list.addEventListener('click', (e) => {
    const li = e.target.closest('.works__item')
    if (!li || moved) return
    const i = items.indexOf(li)
    const d = offset(i)
    if (d === 0) onOpen?.(Number(li.dataset.real))
    else go(d)
  })

  measure()
  layout(true)
  root.classList.add('is-ready')

  let raf
  window.addEventListener('resize', () => {
    cancelAnimationFrame(raf)
    raf = requestAnimationFrame(() => {
      measure()
      layout(true)
    })
  })

  return {
    goTo,
    getCenter: () => items[current],
    count: N,
    setHidden(hidden) {
      items[current].style.visibility = hidden ? 'hidden' : ''
    },
  }
}
