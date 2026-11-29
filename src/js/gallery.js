import gsap from 'gsap'
import { lockScroll, reduceMotion, unlockScroll } from './scroll.js'

/**
 * "All works" grid + full-screen viewer. The viewer morphs a frame from the
 * clicked element's rectangle (pill in the slider / thumbnail in the grid)
 * to a contain-fit rectangle with square corners, and back on close.
 */
export function initGallery({ works, slider }) {
  const lb = document.querySelector('[data-lightbox]')
  const backdrop = lb.querySelector('[data-lb-backdrop]')
  const btnClose = lb.querySelector('[data-lb-close]')
  const btnPrev = lb.querySelector('[data-lb-prev]')
  const btnNext = lb.querySelector('[data-lb-next]')
  const counter = lb.querySelector('[data-lb-counter]')
  const ui = [btnClose, btnPrev, btnNext, counter]

  const gallery = document.querySelector('[data-gallery]')
  const grid = gallery.querySelector('[data-gallery-grid]')
  const galleryScroll = gallery.querySelector('[data-gallery-scroll]')
  galleryScroll.setAttribute('data-lenis-prevent', '')
  const btnGalleryClose = gallery.querySelector('[data-gallery-close]')
  const btnGalleryOpen = document.querySelector('[data-open-gallery]')

  const count = document.querySelector('[data-works-count]')
  if (count) count.textContent = `(${works.length})`
  lb.classList.toggle('is-single', works.length < 2)

  const dur = (s) => (reduceMotion ? 0.01 : s)

  // ------------------------------------------------------------- lightbox
  let frame = null
  let index = 0
  let origin = 'slider'
  let isOpen = false
  let busy = false
  let lastFocus = null

  const contain = (w, h) => {
    const vw = window.innerWidth
    const vh = window.innerHeight
    const mobile = vw < 768
    const padX = mobile ? 0 : Math.max(150, vw * 0.11)
    const padY = mobile ? 76 : Math.max(40, vh * 0.06)
    const s = Math.min((vw - padX * 2) / w, (vh - padY * 2) / h)
    return { left: (vw - w * s) / 2, top: (vh - h * s) / 2, width: w * s, height: h * s }
  }

  const originOf = (i) => {
    if (origin === 'gallery') {
      const el = grid.querySelector(`[data-i="${i}"]`)
      const r = el.getBoundingClientRect()
      return { el, rect: r, radius: 0 }
    }
    const el = slider.getCenter()
    const r = el.getBoundingClientRect()
    return { el, rect: r, radius: r.width / 2 }
  }

  const rectProps = (r) => ({ left: r.left, top: r.top, width: r.width, height: r.height })
  const setCounter = () => (counter.textContent = `${index + 1} / ${works.length}`)

  function open(i, from) {
    if (isOpen || busy) return
    isOpen = true
    busy = true
    origin = from
    index = i
    lastFocus = document.activeElement
    if (origin === 'slider') slider.goTo(i, true)
    lockScroll()
    lb.classList.add('is-open')
    lb.setAttribute('aria-hidden', 'false')
    setCounter()

    const o = originOf(i)
    frame = document.createElement('div')
    frame.className = 'lightbox__frame'
    const img = new Image()
    img.src = works[i].src
    img.alt = works[i].alt
    frame.appendChild(img)
    lb.appendChild(frame)
    gsap.set(frame, { ...rectProps(o.rect), borderRadius: o.radius })
    o.el.style.visibility = 'hidden'

    const t = contain(works[i].width, works[i].height)
    gsap.timeline({ onComplete: () => { busy = false; btnClose.focus({ preventScroll: true }) } })
      .to(backdrop, { opacity: 1, duration: dur(0.7), ease: 'power2.out' }, 0)
      .to(frame, { ...t, borderRadius: 0, duration: dur(1.05), ease: 'expo.inOut' }, 0)
      .to(ui, { opacity: 1, duration: dur(0.5), stagger: 0.05 }, dur(0.65))
  }

  function show(next, dir) {
    if (!isOpen || busy || works.length < 2) return
    busy = true
    const prevEl = originOf(index).el
    index = (next + works.length) % works.length
    if (origin === 'slider') slider.goTo(index, true)
    prevEl.style.visibility = ''
    originOf(index).el.style.visibility = 'hidden'
    setCounter()

    const old = frame.querySelector('img')
    const img = new Image()
    img.src = works[index].src
    img.alt = works[index].alt
    img.style.opacity = '0'
    frame.appendChild(img)
    const t = contain(works[index].width, works[index].height)
    const go = () =>
      gsap.timeline({ onComplete: () => { old.remove(); busy = false } })
        .to(old, { opacity: 0, x: -dir * 50, duration: dur(0.5), ease: 'power2.in' }, 0)
        .to(frame, { ...t, duration: dur(0.9), ease: 'expo.inOut' }, 0.1)
        .fromTo(img, { opacity: 0, x: dir * 50 }, { opacity: 1, x: 0, duration: dur(0.8), ease: 'expo.out' }, 0.4)
    img.decode ? img.decode().then(go, go) : go()
  }

  function close() {
    if (!isOpen || busy) return
    busy = true
    const o = originOf(index)
    gsap.timeline({
      onComplete: () => {
        o.el.style.visibility = ''
        frame.remove()
        frame = null
        lb.classList.remove('is-open')
        lb.setAttribute('aria-hidden', 'true')
        isOpen = false
        busy = false
        unlockScroll()
        lastFocus?.focus?.({ preventScroll: true })
      },
    })
      .to(ui, { opacity: 0, duration: dur(0.25) }, 0)
      .to(frame.querySelector('img'), { x: 0, duration: dur(0.3) }, 0)
      .to(frame, { ...rectProps(o.rect), borderRadius: o.radius, duration: dur(0.95), ease: 'expo.inOut' }, 0.05)
      .to(backdrop, { opacity: 0, duration: dur(0.7), ease: 'power2.inOut' }, 0.3)
  }

  btnClose.addEventListener('click', close)
  backdrop.addEventListener('click', close)
  btnPrev.addEventListener('click', () => show(index - 1, -1))
  btnNext.addEventListener('click', () => show(index + 1, 1))
  let swiped = false
  lb.addEventListener('click', (e) => {
    if (swiped) return (swiped = false)
    if (e.target.closest('.lightbox__frame')) close()
  })

  // swipe: horizontal = navigate, down = close
  let sx = 0
  let sy = 0
  let tracking = false
  lb.addEventListener('pointerdown', (e) => {
    tracking = true
    sx = e.clientX
    sy = e.clientY
  })
  lb.addEventListener('pointerup', (e) => {
    if (!tracking) return
    tracking = false
    const dx = e.clientX - sx
    const dy = e.clientY - sy
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
      swiped = true
      setTimeout(() => (swiped = false), 400)
      show(index + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1)
    } else if (dy > 90) {
      swiped = true
      setTimeout(() => (swiped = false), 400)
      close()
    }
  })

  window.addEventListener('resize', () => {
    if (isOpen && frame && !busy) gsap.set(frame, contain(works[index].width, works[index].height))
  })

  // -------------------------------------------------------------- gallery
  let built = false
  let galleryOpen = false
  const build = () => {
    grid.innerHTML = works
      .map(
        (w, i) =>
          `<li class="gallery__item"><button class="gallery__btn" type="button" data-i="${i}" aria-label="Open artwork ${i + 1} of ${works.length}"><img src="${w.thumb || w.src}" width="${w.width}" height="${w.height}" alt="${w.alt.replace(/"/g, '&quot;')}" loading="lazy" decoding="async"></button></li>`,
      )
      .join('')
    built = true
  }

  function openGallery() {
    if (galleryOpen) return
    if (!built) build()
    galleryOpen = true
    lockScroll()
    gallery.classList.add('is-open')
    gallery.setAttribute('aria-hidden', 'false')
    galleryScroll.scrollTop = 0
    gsap.to(gallery, { opacity: 1, duration: dur(0.6), ease: 'power2.out' })
    gsap.fromTo(grid.children, { y: 60, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: dur(1.2), ease: 'expo.out', stagger: 0.06, delay: dur(0.15) })
    setTimeout(() => btnGalleryClose.focus({ preventScroll: true }), 50)
  }
  function closeGallery() {
    if (!galleryOpen || isOpen) return
    galleryOpen = false
    gsap.to(gallery, {
      opacity: 0,
      duration: dur(0.45),
      ease: 'power2.inOut',
      onComplete: () => {
        gallery.classList.remove('is-open')
        gallery.setAttribute('aria-hidden', 'true')
        unlockScroll()
        btnGalleryOpen?.focus({ preventScroll: true })
      },
    })
  }

  btnGalleryOpen?.addEventListener('click', openGallery)
  btnGalleryClose.addEventListener('click', closeGallery)
  grid.addEventListener('click', (e) => {
    const b = e.target.closest('[data-i]')
    if (b) open(Number(b.dataset.i), 'gallery')
  })

  document.addEventListener('keydown', (e) => {
    if (isOpen) {
      if (e.key === 'Escape') close()
      if (e.key === 'ArrowRight') show(index + 1, 1)
      if (e.key === 'ArrowLeft') show(index - 1, -1)
    } else if (galleryOpen && e.key === 'Escape') closeGallery()
  })

  return { open: (i) => open(i, 'slider'), openGallery }
}
