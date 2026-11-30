import './admin.css'
import { lockScroll, unlockScroll } from '../scroll.js'
import {
  blobToB64, checkPassword, checkToken, commit, getToken, isDev, loadVault, newPasswordSettings, openVault, readFile, repo,
  sealToken, setToken, textToB64,
} from './backend.js'
import { prepareImage, slug } from './images.js'
import { loadStats, renderStats } from './stats.js'
import { NO_COUNT_KEY } from '../visits.js'

const DEFAULT_ALT = 'Illustration by Cottsug'
const LINKS = [
  ['order', 'Order (кнопки «Order» и баннер Commission art)'],
  ['instagram', 'Instagram'],
  ['x', 'X'],
  ['tiktok', 'TikTok'],
]

let root = null
let open = false

// the password stays in memory only (until the page is reloaded): it is needed
// to encrypt the shared token
let password = null

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
const jsonFile = (path, data) => ({ path, content: textToB64(JSON.stringify(data, null, 2) + '\n') })

export function openAdmin() {
  if (open) return
  open = true
  lockScroll()
  if (!root) build()
  root.classList.add('is-open')
  if (password) showPanel()
  else showLogin()
}

function close() {
  if (state.dirty() && !confirm('Есть неопубликованные изменения. Закрыть без сохранения?')) return
  root.classList.remove('is-open')
  open = false
  unlockScroll()
}

// --------------------------------------------------------------- state
const state = {
  works: [],          // current list (with new items carrying ._new)
  original: [],       // as loaded
  site: null,
  siteOriginal: '',
  adminSettings: null, // set when the password is changed
  vault: null,         // re-encrypted shared token (with a password change)
  newPassword: null,
  loaded: false,
  dirty() {
    return (
      this.loaded &&
      (JSON.stringify(clean(this.works)) !== JSON.stringify(this.original) ||
        this.works.some((w) => w._new) ||
        JSON.stringify(this.site) !== this.siteOriginal ||
        !!this.adminSettings)
    )
  },
}
const clean = (list) => list.map(({ src, thumb, width, height, alt }) => ({ src, thumb, width, height, alt }))

// --------------------------------------------------------------- DOM
function build() {
  root = document.createElement('div')
  root.className = 'adm'
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'Настройки сайта')
  root.innerHTML = `
    <div class="adm__backdrop" data-close></div>

    <form class="adm__login" data-login autocomplete="off">
      <img class="adm__seal" src="img/seal-rose.webp" alt="" width="150" height="200">
      <p class="adm__login-title">Только для своих</p>
      <input class="adm__input" type="password" name="password" placeholder="Пароль" autocomplete="current-password" required>
      <button class="adm__btn adm__btn--solid" type="submit">Войти</button>
      <p class="adm__err" data-login-err></p>
    </form>

    <section class="adm__panel" data-panel hidden>
      <header class="adm__head">
        <p class="adm__title">Настройки <span>${isDev ? 'локально' : 'GitHub · ' + esc(repo)}</span></p>
        <nav class="adm__tabs" role="tablist">
          <button type="button" role="tab" class="is-active" data-tab="works">Портфолио</button>
          <button type="button" role="tab" data-tab="links">Ссылки</button>
          <button type="button" role="tab" data-tab="access">Доступ</button>
          <button type="button" role="tab" data-tab="stats">Статистика</button>
        </nav>
        <button class="adm__x" type="button" aria-label="Закрыть" data-close><span></span><span></span></button>
      </header>

      <div class="adm__body" data-lenis-prevent>
        <div class="adm__pane is-active" data-pane="works">
          <label class="adm__drop" data-drop>
            <input type="file" accept="image/*" multiple data-file hidden>
            <span class="adm__drop-plus">+</span>
            <span>Перетащи картинки сюда или нажми, чтобы выбрать</span>
            <small>JPG, PNG, WebP — сожмём до 2400 px и сделаем превью автоматически</small>
          </label>
          <ul class="adm__works" data-works></ul>
        </div>

        <div class="adm__pane" data-pane="links">
          <div class="adm__fields" data-links></div>
        </div>

        <div class="adm__pane" data-pane="stats">
          <div class="adm-stats" data-stats><p class="adm__hint">Загружаю статистику…</p></div>
          <div class="adm-stats__foot">
            <label class="adm__check"><input type="checkbox" data-nocount> Не считать мои визиты с этого устройства</label>
            <p class="adm__hint">Визит — одна сессия браузера (перезагрузки не считаются), уникальные — разные браузеры за месяц. IP и личные данные не собираются. Устройства, где подключён токен админки, не учитываются. Прошедшие месяцы сохраняются в репозиторий (<code>content/stats.json</code>).</p>
          </div>
        </div>

        <div class="adm__pane" data-pane="access">
          ${isDev ? `<p class="adm__note">Сейчас открыт локальный сервер: изменения сохраняются прямо в папку проекта (<code>content/</code>, <code>public/works/</code>). На GitHub Pages панель публикует изменения коммитом в репозиторий.</p>` : ''}
          <div class="adm__fields">
            <label class="adm__field">
              <span>GitHub-токен <small>сохраняется зашифрованным вашим паролем — на других устройствах подставится сам после входа</small></span>
              <input class="adm__input" type="password" data-token placeholder="github_pat_…" autocomplete="off" spellcheck="false">
            </label>
            <div class="adm__row">
              <button class="adm__btn" type="button" data-token-save>Сохранить для всех устройств</button>
              <button class="adm__btn adm__btn--ghost" type="button" data-token-clear>Удалить везде</button>
              <span class="adm__hint" data-token-state></span>
            </div>
            <details class="adm__help">
              <summary>Как получить токен (нужно один раз)</summary>
              <ol>
                <li>Открой <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">github.com → Settings → Fine-grained tokens → Generate</a>.</li>
                <li>Repository access: <b>Only select repositories</b> → <b>${esc(repo.split('/')[1])}</b>.</li>
                <li>Permissions → Repository → <b>Contents: Read and write</b>.</li>
                <li>Скопируй токен и вставь сюда.</li>
              </ol>
            </details>
          </div>

          <div class="adm__fields">
            <p class="adm__sub">Сменить пароль</p>
            <label class="adm__field"><span>Новый пароль</span><input class="adm__input" type="password" data-pw1 autocomplete="new-password"></label>
            <label class="adm__field"><span>Ещё раз</span><input class="adm__input" type="password" data-pw2 autocomplete="new-password"></label>
            <div class="adm__row"><button class="adm__btn" type="button" data-pw-set>Применить</button><span class="adm__hint" data-pw-state></span></div>
          </div>
        </div>
      </div>

      <footer class="adm__foot">
        <p class="adm__status" data-status></p>
        <button class="adm__btn adm__btn--solid" type="button" data-publish disabled>Опубликовать</button>
      </footer>
    </section>`
  document.body.appendChild(root)

  root.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close))
  root.addEventListener('keydown', (e) => e.key === 'Escape' && (e.stopPropagation(), close()))

  // login
  const form = root.querySelector('[data-login]')
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    const err = root.querySelector('[data-login-err]')
    err.textContent = ''
    try {
      const pw = form.password.value
      if (await checkPassword(pw)) {
        password = pw
        form.reset()
        // pick up the shared token on a new device
        if (!getToken()) {
          const token = await openVault(await loadVault(), pw)
          if (token) setToken(token)
        }
        showPanel()
      } else {
        err.textContent = 'Неверный пароль'
        form.classList.remove('is-shake')
        void form.offsetWidth
        form.classList.add('is-shake')
      }
    } catch (ex) {
      err.textContent = ex.message
    }
  })

  // tabs
  root.querySelectorAll('[data-tab]').forEach((t) =>
    t.addEventListener('click', () => {
      root.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('is-active', x === t))
      root.querySelectorAll('[data-pane]').forEach((p) => p.classList.toggle('is-active', p.dataset.pane === t.dataset.tab))
      if (t.dataset.tab === 'stats') showStats()
    }),
  )

  // "don't count me" on this device
  const noCount = root.querySelector('[data-nocount]')
  try { noCount.checked = !!localStorage.getItem(NO_COUNT_KEY) } catch { /* ignore */ }
  noCount.addEventListener('change', () => {
    try { noCount.checked ? localStorage.setItem(NO_COUNT_KEY, '1') : localStorage.removeItem(NO_COUNT_KEY) } catch { /* ignore */ }
  })

  // files
  const drop = root.querySelector('[data-drop]')
  const input = root.querySelector('[data-file]')
  input.addEventListener('change', () => addFiles(input.files).finally(() => (input.value = '')))
  ;['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('is-over') }))
  ;['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, () => drop.classList.remove('is-over')))
  drop.addEventListener('drop', (e) => { e.preventDefault(); addFiles(e.dataTransfer.files) })

  // works list actions
  const list = root.querySelector('[data-works]')
  list.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]')
    if (!b) return
    const i = Number(b.closest('[data-i]').dataset.i)
    const w = state.works
    if (b.dataset.act === 'left' && i > 0) [w[i - 1], w[i]] = [w[i], w[i - 1]]
    if (b.dataset.act === 'right' && i < w.length - 1) [w[i + 1], w[i]] = [w[i], w[i + 1]]
    if (b.dataset.act === 'del') {
      if (w.length === 1) return status('В портфолио должна остаться хотя бы одна работа', 'err')
      w.splice(i, 1)
    }
    renderWorks()
  })
  list.addEventListener('input', (e) => {
    const t = e.target.closest('[data-alt]')
    if (!t) return
    state.works[Number(t.closest('[data-i]').dataset.i)].alt = t.value
    refresh()
  })
  // drag to reorder
  let dragFrom = null
  list.addEventListener('dragstart', (e) => {
    const li = e.target.closest('[data-i]')
    if (!li) return
    dragFrom = Number(li.dataset.i)
    e.dataTransfer.effectAllowed = 'move'
  })
  list.addEventListener('dragover', (e) => { if (dragFrom !== null) e.preventDefault() })
  list.addEventListener('drop', (e) => {
    const li = e.target.closest('[data-i]')
    if (dragFrom === null || !li) return
    e.preventDefault()
    const to = Number(li.dataset.i)
    const [m] = state.works.splice(dragFrom, 1)
    state.works.splice(to, 0, m)
    dragFrom = null
    renderWorks()
  })
  list.addEventListener('dragend', () => (dragFrom = null))

  // links
  root.querySelector('[data-links]').addEventListener('input', (e) => {
    const k = e.target.dataset.link
    if (k) { state.site.links[k] = e.target.value.trim(); refresh() }
  })

  // token
  const tokenInput = root.querySelector('[data-token]')
  const tokenState = root.querySelector('[data-token-state]')
  root.querySelector('[data-token-save]').addEventListener('click', async () => {
    const value = tokenInput.value.trim()
    if (!value) return (tokenState.textContent = 'Вставь токен')
    const previous = getToken()
    setToken(value)
    tokenState.textContent = 'Проверяю…'
    try {
      if (!isDev) await checkToken()
      tokenState.textContent = 'Шифрую и сохраняю…'
      await commit({ message: 'Admin: store encrypted access token', files: [jsonFile('content/vault.json', await sealToken(value, password))] })
      tokenInput.value = ''
      tokenState.textContent = '✓ сохранён — на других устройствах подставится сам после входа по паролю'
      await load()
    } catch (e) {
      setToken(previous)
      tokenState.textContent = e.message
    }
    refresh()
  })
  root.querySelector('[data-token-clear]').addEventListener('click', async () => {
    if (!confirm('Удалить токен с этого и всех остальных устройств?')) return
    try {
      if (getToken() || isDev) {
        tokenState.textContent = 'Удаляю…'
        await commit({ message: 'Admin: remove access token', files: [jsonFile('content/vault.json', {})] })
      }
      setToken('')
      tokenState.textContent = 'Токен удалён везде'
    } catch (e) {
      tokenState.textContent = e.message
    }
    refresh()
  })

  // password
  root.querySelector('[data-pw-set]').addEventListener('click', async () => {
    const a = root.querySelector('[data-pw1]').value
    const b = root.querySelector('[data-pw2]').value
    const out = root.querySelector('[data-pw-state]')
    if (a.length < 6) return (out.textContent = 'Минимум 6 символов')
    if (a !== b) return (out.textContent = 'Пароли не совпадают')
    state.adminSettings = await newPasswordSettings(a)
    // the shared token is re-encrypted with the new password in the same commit
    state.vault = getToken() ? await sealToken(getToken(), a) : {}
    state.newPassword = a
    out.textContent = 'Готово — нажми «Опубликовать»'
    root.querySelector('[data-pw1]').value = root.querySelector('[data-pw2]').value = ''
    refresh()
  })

  root.querySelector('[data-publish]').addEventListener('click', publish)
}

let statsLoading = false
async function showStats() {
  if (statsLoading) return
  statsLoading = true
  const el = root.querySelector('[data-stats]')
  try {
    const archive = JSON.parse(await readFile('content/stats.json').catch(() => '{"months":{}}'))
    archive.months ||= {}
    const data = await loadStats(archive)
    renderStats(el, data)
    // keep finished months in the repo, so the history never depends on the counter service
    if (data.toArchive.length && (isDev || getToken())) {
      for (const m of data.toArchive) archive.months[m] = data.live[m]
      archive.months = Object.fromEntries(Object.entries(archive.months).sort(([a], [b]) => a.localeCompare(b)))
      commit({ message: `Admin: archive visit stats (${data.toArchive.join(', ')})`, files: [jsonFile('content/stats.json', archive)] }).catch(() => {})
    }
  } catch (e) {
    el.innerHTML = `<p class="adm__status is-err">${esc(e.message)}</p>`
  } finally {
    statsLoading = false
  }
}

function showLogin() {
  root.querySelector('[data-login]').hidden = false
  root.querySelector('[data-panel]').hidden = true
  setTimeout(() => root.querySelector('[data-login] input').focus(), 60)
}

async function showPanel() {
  root.querySelector('[data-login]').hidden = true
  root.querySelector('[data-panel]').hidden = false
  root.querySelector('[data-token-state]').textContent = getToken() ? '✓ токен подключён' : isDev ? '' : 'токен ещё не добавлен — вставь его один раз'
  if (!state.loaded) await load()
  refresh()
}

async function load() {
  status('Загружаю…')
  try {
    const [works, site] = await Promise.all([readFile('content/works.json'), readFile('content/site.json')])
    state.original = JSON.parse(works)
    state.works = JSON.parse(works)
    state.site = JSON.parse(site)
    state.siteOriginal = JSON.stringify(state.site)
    state.loaded = true
    renderWorks()
    renderLinks()
    status(!isDev && !getToken() ? 'Чтобы публиковать, добавь GitHub-токен во вкладке «Доступ».' : '')
  } catch (e) {
    status(e.message, 'err')
  }
}

function renderWorks() {
  const list = root.querySelector('[data-works]')
  list.innerHTML = state.works
    .map(
      (w, i) => `
      <li class="adm__work${w._new ? ' is-new' : ''}" data-i="${i}" draggable="true">
        <div class="adm__thumb"><img src="${esc(w._new ? w._new.preview : w.thumb || w.src)}" alt="" loading="lazy"></div>
        <div class="adm__work-meta">
          <span class="adm__num">${i + 1}${w._new ? ' · новая' : ''}</span>
          <textarea class="adm__input adm__alt" rows="2" data-alt placeholder="Описание (для поиска и незрячих)">${esc(w.alt)}</textarea>
          <div class="adm__work-actions">
            <button type="button" data-act="left" aria-label="Левее" ${i === 0 ? 'disabled' : ''}>←</button>
            <button type="button" data-act="right" aria-label="Правее" ${i === state.works.length - 1 ? 'disabled' : ''}>→</button>
            <button type="button" data-act="del" class="is-danger" aria-label="Удалить">Удалить</button>
          </div>
        </div>
      </li>`,
    )
    .join('')
  refresh()
}

function renderLinks() {
  root.querySelector('[data-links]').innerHTML = LINKS.map(
    ([k, label]) => `<label class="adm__field"><span>${label}</span><input class="adm__input" type="url" data-link="${k}" value="${esc(state.site.links[k])}" spellcheck="false"></label>`,
  ).join('')
}

async function addFiles(files) {
  const arr = [...files].filter((f) => f.type.startsWith('image/'))
  if (!arr.length) return
  for (let n = 0; n < arr.length; n++) {
    status(`Готовлю картинку ${n + 1} из ${arr.length}…`)
    try {
      const { full, thumb } = await prepareImage(arr[n])
      state.works.unshift({
        src: '', thumb: '', width: full.width, height: full.height, alt: DEFAULT_ALT,
        _new: { full, thumb, preview: URL.createObjectURL(thumb.blob), name: slug() },
      })
    } catch (e) {
      status(e.message, 'err')
    }
  }
  renderWorks()
  status('Новые работы добавлены в начало списка. Порядок можно поменять, затем — «Опубликовать».')
}

function refresh() {
  const btn = root.querySelector('[data-publish]')
  btn.disabled = !state.dirty() || (!isDev && !getToken())
}

function status(text, kind = '') {
  const el = root.querySelector('[data-status]')
  el.innerHTML = text
  el.className = `adm__status${kind ? ' is-' + kind : ''}`
}

async function publish() {
  const btn = root.querySelector('[data-publish]')
  btn.disabled = true
  status('Публикую…')
  try {
    const files = []
    for (const w of state.works) {
      if (!w._new) continue
      const { full, thumb, name } = w._new
      files.push({ path: `public/works/${name}.${full.ext}`, content: await blobToB64(full.blob) })
      files.push({ path: `public/works/${name}-thumb.${thumb.ext}`, content: await blobToB64(thumb.blob) })
      w.src = `works/${name}.${full.ext}`
      w.thumb = `works/${name}-thumb.${thumb.ext}`
    }
    const next = clean(state.works)
    const keep = new Set(next.flatMap((w) => [w.src, w.thumb]))
    const deletes = state.original
      .flatMap((w) => [w.src, w.thumb])
      .filter((p) => p && p.startsWith('works/') && !keep.has(p))
      .map((p) => `public/${p}`)

    files.push({ path: 'content/works.json', content: textToB64(JSON.stringify(next, null, 2) + '\n') })
    if (JSON.stringify(state.site) !== state.siteOriginal) {
      files.push({ path: 'content/site.json', content: textToB64(JSON.stringify(state.site, null, 2) + '\n') })
    }
    if (state.adminSettings) {
      files.push(jsonFile('content/admin.json', state.adminSettings))
      files.push(jsonFile('content/vault.json', state.vault || {}))
    }

    const added = state.works.filter((w) => w._new).length
    const parts = [added && `+${added} работ`, deletes.length && `−${deletes.length / 2} работ`, state.adminSettings && 'пароль'].filter(Boolean)
    await commit({ message: `Admin: update portfolio${parts.length ? ' (' + parts.join(', ') + ')' : ''}`, files, deletes })

    state.works.forEach((w) => delete w._new)
    state.original = next
    state.siteOriginal = JSON.stringify(state.site)
    if (state.adminSettings) password = state.newPassword
    state.adminSettings = null
    state.vault = null
    state.newPassword = null
    renderWorks()
    status(
      isDev
        ? 'Сохранено в проект ✓ Страница сейчас перезагрузится.'
        : `Опубликовано ✓ Сайт обновится через 1–2 минуты. <a href="https://github.com/${esc(repo)}/actions" target="_blank" rel="noopener">Статус сборки</a>`,
      'ok',
    )
  } catch (e) {
    status(e.message, 'err')
  } finally {
    refresh()
  }
}

