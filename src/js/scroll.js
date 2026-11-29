import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'

export const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
// phones / tablets: native (threaded) scrolling — scroll-linked JS effects would lag a frame behind and jitter
export const isTouch = window.matchMedia('(hover: none) and (pointer: coarse)').matches

let lenis
let locks = 0

export function createScroll() {
  lenis = new Lenis({
    duration: 1.15,
    easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    smoothWheel: !reduceMotion,
  })
  lenis.on('scroll', ScrollTrigger.update)
  gsap.ticker.add((time) => lenis.raf(time * 1000))
  gsap.ticker.lagSmoothing(0)
  return lenis
}

export const getLenis = () => lenis

/** Nested-safe scroll lock for overlays (menu, gallery, lightbox). */
export function lockScroll() {
  if (locks++ === 0) {
    lenis?.stop()
    document.documentElement.classList.add('is-locked')
  }
}
export function unlockScroll() {
  locks = Math.max(0, locks - 1)
  if (locks === 0) {
    lenis?.start()
    document.documentElement.classList.remove('is-locked')
  }
}

export const easeInOutQuart = (t) => (t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2)

export function headerOffset() {
  const h = document.querySelector('[data-header]')
  const compact = parseFloat(getComputedStyle(h).getPropertyValue('--header-h-compact')) || 0
  // --header-h-compact is a calc(); resolve through a probe for accuracy
  const probe = document.createElement('div')
  probe.style.cssText = 'position:absolute;visibility:hidden;height:var(--header-h-compact)'
  document.body.appendChild(probe)
  const px = probe.offsetHeight || compact
  probe.remove()
  return px
}

export function scrollToEl(el, { offset = 0, duration = 1.6, immediate = false, onComplete } = {}) {
  if (!lenis) return
  lenis.scrollTo(el, {
    offset,
    duration: reduceMotion ? 0 : duration,
    immediate: immediate || reduceMotion,
    easing: easeInOutQuart,
    force: true,
    onComplete,
  })
}
