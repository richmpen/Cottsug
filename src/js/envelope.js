import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { headerOffset, reduceMotion, scrollToEl } from './scroll.js'

/**
 * Envelope → letter.
 *
 * Layers inside .env__box (bottom → top):
 *   inside wall · flap (once open) · letter · pocket · flap (closed) · hit area
 *
 * Opening:
 *   1. seal press,
 *   2. the envelope sinks to make room while the flap (with the seal) swings
 *      open around its hinge — 3D rotateX 0 → 180°, shading moves from the
 *      outer face to the inner face, z-order swaps at 90°,
 *   3. the letter slides out of the pocket while the envelope keeps sinking
 *      underneath it, so the letter ends up standing in the open envelope.
 */
export function initEnvelope() {
  const stage = document.querySelector('[data-env-stage]')
  if (!stage) return
  const env = stage.querySelector('[data-env]')
  const box = env.querySelector('[data-env-box]')
  const flap = box.querySelector('[data-flap]')
  const flapWrap = box.querySelector('[data-flap-wrap]')
  const shadow = box.querySelector('[data-flap-shadow]')
  const letter = box.querySelector('[data-letter]')
  const btnOpen = box.querySelector('[data-env-open]')
  const btnClose = letter.querySelector('[data-env-close]')
  const hint = stage.querySelector('[data-env-hint]')

  gsap.set(flap, { '--flap': '0deg', '--shade-front': 0, '--shade-back': 0.7 })

  let tl = null
  let open = false
  let busy = false

  function build() {
    const envH = box.offsetHeight
    const letterH = letter.offsetHeight
    const letterTop0 = letter.offsetTop
    const finalTop = 0                                   // letter top = stage top
    const tuck = 0.28 * envH                             // only the letter's bottom corners stay in the pocket
    const envYFinal = Math.max(finalTop + letterH - tuck, envH * 0.9)
    const envYRoom = Math.min(envYFinal, envH * 0.92)   // room for the flap to swing up
    const letterYFinal = finalTop - envYFinal - letterTop0
    const closedH = envH * 1.2                           // matches .env-stage height in CSS

    // Only transforms, opacity and the flap's own variables are animated (no
    // inherited custom properties on big subtrees → no per-frame style recalcs).
    const t = gsap.timeline({ paused: true })
    t.to(hint, { autoAlpha: 0, duration: 0.3 }, 0)

    // 2. make room + flap swing
    const A = 0.28
    t.to(env, { y: envYRoom, duration: 1.2, ease: 'power3.inOut' }, A)
      .fromTo(stage, { height: closedH }, { height: closedH + envYRoom, duration: 1.2, ease: 'power3.inOut' }, A)
      .to(flap, { '--flap': '180deg', duration: 1.3, ease: 'power2.inOut' }, A + 0.05)
      .to(flap, { '--shade-front': 0.62, duration: 0.65, ease: 'power1.in' }, A + 0.05)
      .set(flapWrap, { zIndex: 2 }, A + 0.05 + 0.65)
      .fromTo(flap, { '--shade-back': 0.72 }, { '--shade-back': 0.1, duration: 0.65, ease: 'power1.out', immediateRender: false }, A + 0.7)
      .fromTo(shadow, { opacity: 0, y: 0 }, { opacity: 0.5, y: envH * 0.06, duration: 0.42, ease: 'power1.out', immediateRender: false }, A + 0.05)
      .to(shadow, { opacity: 0, duration: 0.3, ease: 'power1.in' }, A + 0.47)

    // 3. letter out, envelope sinks below it
    const B = A + 1.15
    t.to(letter, { y: letterYFinal, duration: 1.6, ease: 'power3.inOut' }, B)
      .to(env, { y: envYFinal, duration: 1.6, ease: 'power3.inOut' }, B)
      .to(stage, { height: closedH + envYFinal, duration: 1.6, ease: 'power3.inOut' }, B)
    return t
  }

  function refresh() {
    requestAnimationFrame(() => ScrollTrigger.refresh())
  }

  function openEnvelope() {
    if (open || busy) return
    busy = true
    open = true
    env.classList.add('is-open')
    btnOpen.setAttribute('aria-expanded', 'true')
    tl?.kill()
    tl = build()
    if (reduceMotion) {
      tl.progress(1)
      busy = false
      refresh()
      return
    }
    tl.eventCallback('onComplete', () => {
      busy = false
      refresh()
    })
    tl.timeScale(1).play(0)
    // keep the rising letter in view
    gsap.delayedCall(1.3, () => {
      const top = stage.getBoundingClientRect().top
      if (top < headerOffset() || top > window.innerHeight * 0.45) {
        scrollToEl(stage, { offset: -(headerOffset() + 24), duration: 1.6 })
      }
    })
  }

  function closeEnvelope() {
    if (!open || busy || !tl) return
    busy = true
    const done = () => {
      gsap.set(stage, { clearProps: 'height' })
      open = false
      busy = false
      env.classList.remove('is-open')
      btnOpen.setAttribute('aria-expanded', 'false')
      btnOpen.focus({ preventScroll: true })
      refresh()
    }
    if (reduceMotion) {
      tl.progress(0)
      done()
      return
    }
    const rev = () => {
      tl.eventCallback('onReverseComplete', done)
      tl.timeScale(1.35).reverse()
    }
    const top = stage.getBoundingClientRect().top
    if (Math.abs(top - (headerOffset() + 24)) > 40) {
      scrollToEl(stage, { offset: -(headerOffset() + 24), duration: 1.2, onComplete: rev })
    } else rev()
  }

  btnOpen.addEventListener('click', openEnvelope)
  btnClose.addEventListener('click', closeEnvelope)

  // keep the open state correct when the layout changes (rotation, resize, fonts)
  let lastW = window.innerWidth
  const relayout = () => {
    if (!open || busy) return
    tl?.kill()
    tl = build()
    tl.progress(1)
    refresh()
  }
  window.addEventListener('resize', () => {
    if (window.innerWidth === lastW) return
    lastW = window.innerWidth
    clearTimeout(relayout.t)
    relayout.t = setTimeout(relayout, 150)
  })
  document.fonts?.ready.then(relayout)
}
