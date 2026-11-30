/**
 * Monthly visit statistics for the admin panel.
 * Live numbers come from the counter service; every finished month is archived
 * into content/stats.json in the repo, so the history survives even if the
 * counter service ever loses data.
 */
import { COUNTER_API, NAMESPACE, monthKey } from '../visits.js'

export function monthsBetween(from, to) {
  const out = []
  let [y, m] = from.split('-').map(Number)
  const [ty, tm] = to.split('-').map(Number)
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`)
    if (++m > 12) (m = 1), y++
  }
  return out
}

async function get(key) {
  const r = await fetch(`${COUNTER_API}/get/${NAMESPACE}/${key}`, { cache: 'no-store', credentials: 'omit' })
  if (r.status === 404) return 0
  if (!r.ok) throw new Error('Сервис счётчика сейчас недоступен — попробуй позже')
  return Number((await r.json()).value) || 0
}

/** small concurrency to stay well inside the service's rate limit */
async function pool(tasks, size = 4) {
  const out = new Array(tasks.length)
  let i = 0
  await Promise.all(
    Array.from({ length: Math.min(size, tasks.length) }, async () => {
      while (i < tasks.length) {
        const n = i++
        out[n] = await tasks[n]()
      }
    }),
  )
  return out
}

/**
 * @returns {{ rows: {month, visits, unique, live}[], archive: object, toArchive: string[] }}
 */
export async function loadStats(archive) {
  const current = monthKey()
  const since = archive.since && archive.since <= current ? archive.since : current
  const months = monthsBetween(since, current)
  const need = months.filter((m) => m === current || !archive.months?.[m])
  const values = await pool(need.flatMap((m) => [() => get(`v-${m}`), () => get(`u-${m}`)]))
  const live = {}
  need.forEach((m, i) => (live[m] = { visits: values[i * 2], unique: values[i * 2 + 1] }))
  const rows = months.map((m) => ({ month: m, ...(live[m] || archive.months[m]), live: !!live[m] }))
  const toArchive = need.filter((m) => m !== current)
  return { rows, current, toArchive, live }
}

const fmtMonth = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' })
const SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
const date = (m) => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1)
export const monthLong = (m) => fmtMonth.format(date(m)).replace(' г.', '')
const monthShort = (m) => SHORT[Number(m.slice(5, 7)) - 1]
const num = (n) => new Intl.NumberFormat('ru-RU').format(n || 0)

/** Renders tiles + a single-series column chart (last 12 months) + a table. */
export function renderStats(el, { rows, current }) {
  const cur = rows.find((r) => r.month === current) || { visits: 0, unique: 0 }
  const total = rows.reduce((s, r) => s + (r.visits || 0), 0)
  const recent = rows.slice(-12)
  const max = Math.max(1, ...recent.map((r) => r.visits || 0))
  const step = niceStep(max)
  const top = Math.ceil(max / step) * step

  el.innerHTML = `
    <div class="adm-stats__tiles">
      <div class="adm-stat"><span class="adm-stat__v">${num(cur.visits)}</span><span class="adm-stat__k">визитов в этом месяце</span></div>
      <div class="adm-stat"><span class="adm-stat__v">${num(cur.unique)}</span><span class="adm-stat__k">уникальных за месяц</span></div>
      <div class="adm-stat"><span class="adm-stat__v">${num(total)}</span><span class="adm-stat__k">визитов всего с запуска</span></div>
    </div>

    <figure class="adm-chart" aria-label="Визиты по месяцам">
      <figcaption class="adm-chart__title">Визиты по месяцам</figcaption>
      <div class="adm-chart__plot">
        <div class="adm-chart__grid" aria-hidden="true">
          <span style="bottom:100%"><i>${num(top)}</i></span>
          <span style="bottom:50%"><i>${num(top / 2)}</i></span>
          <span style="bottom:0"><i>0</i></span>
        </div>
        <div class="adm-chart__cols">
          ${recent
            .map((r) => {
              const h = ((r.visits || 0) / top) * 100
              const isCur = r.month === current
              return `<button type="button" class="adm-col${isCur ? ' is-current' : ''}" data-month="${r.month}"
                  aria-label="${monthLong(r.month)}: ${num(r.visits)} визитов, ${num(r.unique)} уникальных">
                  <span class="adm-col__track">
                    ${isCur ? `<span class="adm-col__label" style="bottom:calc(${h}% + 6px)">${num(r.visits)}</span>` : ''}
                    <span class="adm-col__bar" style="height:${h}%"></span>
                  </span>
                  <span class="adm-col__x">${monthShort(r.month)}</span>
                </button>`
            })
            .join('')}
        </div>
        <div class="adm-tip" data-tip hidden></div>
      </div>
    </figure>

    <table class="adm-table">
      <thead><tr><th>Месяц</th><th>Визиты</th><th>Уникальные</th></tr></thead>
      <tbody>
        ${rows
          .slice()
          .reverse()
          .map((r) => `<tr><td>${monthLong(r.month)}${r.month === current ? ' <small>идёт</small>' : ''}</td><td>${num(r.visits)}</td><td>${num(r.unique)}</td></tr>`)
          .join('')}
      </tbody>
    </table>`

  // hover / focus tooltip
  const tip = el.querySelector('[data-tip]')
  const plot = el.querySelector('.adm-chart__plot')
  const show = (col) => {
    const r = rows.find((x) => x.month === col.dataset.month)
    tip.innerHTML = `<b>${monthLong(r.month)}</b><span>${num(r.visits)} визитов</span><span>${num(r.unique)} уникальных</span>`
    tip.hidden = false
    const pr = plot.getBoundingClientRect()
    const cr = col.getBoundingClientRect()
    const x = Math.min(Math.max(cr.left + cr.width / 2 - pr.left, 70), pr.width - 70)
    tip.style.left = `${x}px`
  }
  el.querySelectorAll('.adm-col').forEach((c) => {
    c.addEventListener('mouseenter', () => show(c))
    c.addEventListener('focus', () => show(c))
    c.addEventListener('mouseleave', () => (tip.hidden = true))
    c.addEventListener('blur', () => (tip.hidden = true))
  })
}

function niceStep(max) {
  const raw = max / 2
  const mag = 10 ** Math.floor(Math.log10(raw || 1))
  const n = raw / mag
  return Math.max(1, (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag)
}
