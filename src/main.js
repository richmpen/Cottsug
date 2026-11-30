import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SplitText } from 'gsap/SplitText'

import { createScroll, reduceMotion } from './js/scroll.js'
import { initHeader, initRolls } from './js/header.js'
import { initHero } from './js/hero.js'
import { initReveals } from './js/reveals.js'
import { initSlider } from './js/slider.js'
import { initGallery } from './js/gallery.js'
import { initEnvelope } from './js/envelope.js'
import { countVisit } from './js/visits.js'

gsap.registerPlugin(ScrollTrigger, SplitText)
// mobile address bar show/hide must not re-layout scroll animations
ScrollTrigger.config({ ignoreMobileResize: true })
if (import.meta.env.DEV) window.gsap = gsap // handy for visual QA (slow-motion)

if ('scrollRestoration' in history) history.scrollRestoration = 'manual'

const lenis = createScroll()

initRolls()
initHeader(lenis)
initHero(reduceMotion)

// portfolio data comes straight from the static markup (generated from site.config.js)
const works = [...document.querySelectorAll('[data-works] img')].map((img) => ({
  src: img.getAttribute('src'),
  thumb: img.dataset.thumb,
  width: Number(img.getAttribute('width')),
  height: Number(img.getAttribute('height')),
  alt: img.alt,
}))

let gallery
const slider = initSlider({ onOpen: (i) => gallery?.open(i) })
gallery = initGallery({ works, slider })

initEnvelope()

const start = () => {
  initReveals(reduceMotion)
  ScrollTrigger.refresh()
}
document.fonts?.ready ? document.fonts.ready.then(start) : start()

countVisit()

// jump to a hash on first load (after layout settles)
if (location.hash) {
  const target = document.querySelector(location.hash)
  if (target) setTimeout(() => lenis.scrollTo(target.querySelector('.title') || target, { immediate: true, offset: -90 }), 100)
}

// ── hidden settings ──────────────────────────────────────────────
// Ctrl + Alt + Shift + C (physical key, works in any keyboard layout),
// or 5 quick taps on the star capsule under the portfolio (phones).
// The panel code is loaded only when it is requested.
const openAdmin = () => import('./js/admin/admin.js').then((m) => m.openAdmin())
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.altKey && e.shiftKey && e.code === 'KeyC') {
    e.preventDefault()
    openAdmin()
  }
})
const secretTap = document.querySelector('.portfolio__capsule')
let taps = []
secretTap?.addEventListener('pointerdown', () => {
  const now = performance.now()
  taps = taps.filter((t) => now - t < 2500).concat(now)
  if (taps.length >= 5) {
    taps = []
    openAdmin()
  }
})
