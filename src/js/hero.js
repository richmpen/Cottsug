import gsap from 'gsap'
import { isTouch } from './scroll.js'

/** Arch outline (drawn as two halves from the top), intro sequence, parallax. */
export function initHero(reduce) {
  const hero = document.querySelector('[data-hero]')
  const arch = document.querySelector('[data-arch]')
  const svg = arch.querySelector('svg')
  const left = arch.querySelector('[data-arch-path]')
  const right = left.cloneNode()
  svg.appendChild(right)

  const draw = () => {
    const w = arch.clientWidth
    const h = arch.clientHeight + 2
    const r = w / 2
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`)
    left.setAttribute('d', `M ${r} 0 A ${r} ${r} 0 0 0 0 ${r} L 0 ${h}`)
    right.setAttribute('d', `M ${r} 0 A ${r} ${r} 0 0 1 ${w} ${r} L ${w} ${h}`)
    return left.getTotalLength()
  }
  let len = draw()
  new ResizeObserver(() => {
    len = draw()
    if (!introRunning) gsap.set([left, right], { strokeDasharray: len + 1, strokeDashoffset: 0 })
  }).observe(arch)

  const bg = hero.querySelector('[data-hero-bg] img')
  const title = hero.querySelector('[data-hero-title]')
  const lead = hero.querySelector('[data-hero-lead]')
  const capsule = document.querySelector('.hero__capsule')
  const star = capsule.querySelector('.capsule__star')
  const pearls = document.querySelector('.pearls--hero')
  const navItems = document.querySelectorAll('.nav__link, .header__order, .burger')

  gsap.set(star, { x: 0, y: 0, xPercent: -50, yPercent: -50 })

  let introRunning = !reduce
  if (!reduce) {
    gsap.set([left, right], { strokeDasharray: len + 1, strokeDashoffset: len + 1 })
    const tl = gsap.timeline({ defaults: { ease: 'power3.out' }, onComplete: () => (introRunning = false) })
    tl.fromTo(bg, { scale: 1.14, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 2.6, ease: 'power2.out' }, 0)
      .to([left, right], { strokeDashoffset: 0, duration: 2.3, ease: 'power2.inOut' }, 0.35)
      .fromTo(title, { clipPath: 'inset(-40% 100% -40% -20%)' }, { clipPath: 'inset(-40% -20% -40% -20%)', duration: 2.1, ease: 'power2.inOut' }, 0.75)
      .fromTo(title, { backgroundPosition: '0% 0%' }, { backgroundPosition: '100% 0%', duration: 3, ease: 'power2.inOut' }, 1.1)
      .from(lead, { y: 18, autoAlpha: 0, duration: 1.3 }, 1.75)
      .from(navItems, { y: -16, autoAlpha: 0, duration: 1.1, stagger: 0.07 }, 1.0)
      .fromTo(capsule, { autoAlpha: 0, scaleY: 0.3 }, { autoAlpha: 1, scaleY: 1, duration: 1.5, ease: 'expo.out' }, 1.6)
      .from(star, { autoAlpha: 0, scale: 0.2, rotation: -120, duration: 1.8, ease: 'expo.out' }, 1.8)
      .from(pearls, { autoAlpha: 0, y: -40, duration: 2, ease: 'power2.out' }, 1.7)
  } else {
    gsap.set([left, right], { strokeDasharray: len + 1, strokeDashoffset: 0 })
  }

  if (!reduce && !isTouch) {
    // slow parallax while leaving the hero (desktop only — see isTouch)
    gsap.to(hero.querySelector('[data-hero-bg]'), {
      yPercent: 14,
      ease: 'none',
      scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true },
    })
    gsap.to(hero.querySelector('.hero__content'), {
      yPercent: -18,
      autoAlpha: 0.35,
      ease: 'none',
      scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true },
    })
  }
}
