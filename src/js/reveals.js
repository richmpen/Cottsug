import gsap from 'gsap'
import { SplitText } from 'gsap/SplitText'
import { isTouch } from './scroll.js'

/** Minimal, consistent scroll-in animations. */
export function initReveals(reduce) {
  if (reduce) return

  const st = (trigger, start = 'top 85%') => ({ trigger, start, once: true })

  // section titles: letters rise out of a soft blur
  document.querySelectorAll('[data-split]').forEach((el) => {
    const split = SplitText.create(el, { type: 'chars', charsClass: 'char' })
    gsap.from(split.chars, {
      yPercent: 70,
      autoAlpha: 0,
      filter: 'blur(6px)',
      duration: 1.2,
      ease: 'power3.out',
      stagger: 0.035,
      scrollTrigger: st(el, 'top 90%'),
    })
  })

  gsap.utils.toArray('.divider').forEach((d) =>
    gsap.from(d, { scaleX: 0, autoAlpha: 0, duration: 1.8, ease: 'expo.out', scrollTrigger: st(d, 'top 92%') }),
  )

  // wax seals & lace hearts drop in like they are being placed on the table
  document.querySelectorAll('[data-badges]').forEach((group) =>
    gsap.from(group.children, {
      y: 60,
      autoAlpha: 0,
      rotation: (i) => (i % 2 ? 10 : -10),
      scale: 0.92,
      duration: 1.4,
      ease: 'expo.out',
      stagger: 0.09,
      scrollTrigger: st(group),
    }),
  )

  // price cards appear as one piece — no layering between the cards / rows
  const cards = document.querySelector('[data-cards]')
  if (cards) gsap.from(cards, { y: 50, autoAlpha: 0, duration: 1.6, ease: 'power3.out', scrollTrigger: st(cards, 'top 85%') })

  const slider = document.querySelector('[data-slider]')
  if (slider) {
    gsap.from(slider, { y: 70, autoAlpha: 0, duration: 1.6, ease: 'expo.out', scrollTrigger: st(slider) })
    gsap.from('.portfolio__capsule, .btn-ghost', { y: 30, autoAlpha: 0, duration: 1.3, ease: 'expo.out', stagger: 0.12, scrollTrigger: st('.portfolio__capsule', 'top 92%') })
  }

  const stage = document.querySelector('[data-env-stage]')
  if (stage) {
    const tl = gsap.timeline({ scrollTrigger: st(stage, 'top 85%') })
    tl.from(stage.querySelector('.env__box'), { y: 80, autoAlpha: 0, duration: 1.6, ease: 'expo.out' }, 0)
      .from(stage.querySelector('.env__back'), { rotation: -7, y: 60, autoAlpha: 0, duration: 1.9, ease: 'expo.out', clearProps: 'transform' }, 0.1)
      .from(stage.querySelector('.env__pearls'), { autoAlpha: 0, duration: 2.2, ease: 'power2.out' }, 0.3)
  }

  const band = document.querySelector('[data-commission]')
  if (band) {
    gsap.from(band.querySelector('.commission__label'), { y: 26, autoAlpha: 0, duration: 1.4, ease: 'expo.out', scrollTrigger: st(band, 'top 88%') })
    gsap.from(band.querySelector('.commission__star'), { autoAlpha: 0, duration: 1.6, ease: 'power2.out', scrollTrigger: st(band, 'top 88%') })
    if (!isTouch) gsap.fromTo(
      band.querySelector('.commission__bg img'),
      { yPercent: -9 },
      { yPercent: 9, ease: 'none', scrollTrigger: { trigger: band, start: 'top bottom', end: 'bottom top', scrub: true } },
    )
  }

  const line = document.querySelector('.footer__line')
  if (line) {
    gsap.from(line, { scaleX: 0, duration: 2, ease: 'expo.out', scrollTrigger: st(line, 'top 98%') })
    gsap.from('.socials li', { y: 20, autoAlpha: 0, duration: 1.2, ease: 'expo.out', stagger: 0.1, scrollTrigger: st(line, 'top 98%') })
  }

  if (!isTouch) document.querySelectorAll('[data-parallax]').forEach((el) => {
    gsap.to(el, {
      yPercent: parseFloat(el.dataset.parallax) || -8,
      ease: 'none',
      scrollTrigger: { trigger: el, start: 'top bottom', end: 'bottom top', scrub: true },
    })
  })
}
