/**
 * Tiny privacy-friendly visit counter.
 * No cookies, no IPs, no personal data on our side — just two numbers per month
 * on a public counting service (Abacus):
 *   v-YYYY-MM  visits   (one per browser session)
 *   u-YYYY-MM  unique visitors that month (first visit of the month in this browser)
 * The owner's devices (admin token present, or "don't count me") are skipped.
 */
export const COUNTER_API = 'https://abacus.jasoncameron.dev'
export const NAMESPACE = 'cottsug-pricelist'
export const NO_COUNT_KEY = 'cottsug-no-count'

export const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`

export function countVisit() {
  if (import.meta.env.DEV || navigator.webdriver) return
  try {
    if (localStorage.getItem('cottsug-admin-token') || localStorage.getItem(NO_COUNT_KEY)) return
    if (sessionStorage.getItem('cottsug-visit')) return
    sessionStorage.setItem('cottsug-visit', '1')
    const m = monthKey()
    const keys = [`v-${m}`]
    if (localStorage.getItem('cottsug-visitor') !== m) {
      localStorage.setItem('cottsug-visitor', m)
      keys.push(`u-${m}`)
    }
    const send = () =>
      keys.forEach((k) => fetch(`${COUNTER_API}/hit/${NAMESPACE}/${k}`, { mode: 'cors', credentials: 'omit', keepalive: true }).catch(() => {}))
    'requestIdleCallback' in window ? requestIdleCallback(send, { timeout: 4000 }) : setTimeout(send, 1500)
  } catch {
    /* storage disabled — skip silently */
  }
}
