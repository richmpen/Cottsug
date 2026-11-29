import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { headerOffset, lockScroll, scrollToEl, unlockScroll } from './scroll.js'

/** Splits .roll labels into letters for the staggered roll-on-hover effect. */
export function initRolls() {
  document.querySelectorAll('.roll').forEach((el) => {
    const text = el.textContent
    const sr = document.createElement('span')
    sr.className = 'sr-only'
    sr.textContent = text
    const vis = [...text]
      .map((c, i) => `<span class="roll__c" style="--i:${i}">${c === ' ' ? '&nbsp;' : c}</span>`)
      .join('')
    el.innerHTML = `<span aria-hidden="true">${vis}</span>`
    el.after(sr)
  })
}

export function initHeader(lenis) {
  const header = document.querySelector('[data-header]')
  const burger = document.querySelector('[data-burger]')
  const menu = document.querySelector('[data-menu]')

  // darken + blur once the page moves
  const onScroll = (y) => header.classList.toggle('is-scrolled', y > 24)
  lenis.on('scroll', ({ scroll }) => onScroll(scroll))
  onScroll(window.scrollY)

  // active section underline
  document.querySelectorAll('.nav__link[href^="#"]').forEach((link) => {
    const section = document.querySelector(link.getAttribute('href'))
    if (!section) return
    ScrollTrigger.create({
      trigger: section,
      start: 'top 45%',
      end: 'bottom 45%',
      onToggle: (self) => link.classList.toggle('is-active', self.isActive),
    })
  })

  // mobile menu
  let menuOpen = false
  const setMenu = (open) => {
    if (open === menuOpen) return
    menuOpen = open
    burger.setAttribute('aria-expanded', String(open))
    burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu')
    menu.classList.toggle('is-open', open)
    menu.setAttribute('aria-hidden', String(!open))
    header.classList.toggle('is-hidden-by-overlay', open)
    open ? lockScroll() : unlockScroll()
  }
  burger.addEventListener('click', () => setMenu(!menuOpen))
  document.addEventListener('keydown', (e) => e.key === 'Escape' && setMenu(false))
  window.matchMedia('(min-width: 768px)').addEventListener('change', (e) => e.matches && setMenu(false))

  // smooth anchors (header-aware)
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]')
    if (!a) return
    const id = a.getAttribute('href')
    const target = id.length > 1 && document.querySelector(id)
    if (!target) return
    e.preventDefault()
    const wasOpen = menuOpen
    setMenu(false)
    const go = () => {
      const anchor = target.querySelector('.title') || target
      const isFooter = target.tagName === 'FOOTER'
      scrollToEl(isFooter ? document.documentElement.scrollHeight : anchor, {
        offset: isFooter ? 0 : -(headerOffset() + 28),
        duration: 1.8,
      })
    }
    // let the menu curtain start closing before scrolling
    wasOpen ? setTimeout(go, 250) : go()
    history.replaceState(null, '', id)
  })
}
