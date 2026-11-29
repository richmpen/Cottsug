/**
 * Storage backends for the admin panel.
 *  - dev  (npm run dev): the Vite dev server writes straight to the project folder
 *  - prod (GitHub Pages): one commit per publish through the GitHub Git Data API;
 *         GitHub Actions then rebuilds and redeploys the site.
 */
import settings from '../../../content/admin.json'

const TOKEN_KEY = 'cottsug-admin-token'

export const isDev = import.meta.env.DEV
export const repo = settings.repo
export const branch = settings.branch

export const getToken = () => {
  try { return localStorage.getItem(TOKEN_KEY) || '' } catch { return '' }
}
export const setToken = (t) => {
  try { t ? localStorage.setItem(TOKEN_KEY, t.trim()) : localStorage.removeItem(TOKEN_KEY) } catch { /* private mode */ }
}

// ---------- encoding helpers ----------
export const textToB64 = (str) => {
  const bytes = new TextEncoder().encode(str)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}
const b64ToText = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0)))
export const blobToB64 = (blob) =>
  new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => resolve(String(fr.result).split(',')[1])
    fr.onerror = reject
    fr.readAsDataURL(blob)
  })

// ---------- GitHub ----------
async function gh(path, { method = 'GET', body } = {}) {
  const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${getToken()}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) {
    const msg = (await res.json().catch(() => ({}))).message || res.statusText
    const err = new Error(`GitHub ${res.status}: ${msg}`)
    err.status = res.status
    throw err
  }
  return res.status === 204 ? null : res.json()
}

export async function checkToken() {
  const r = await gh('')
  if (!r.permissions?.push) throw new Error('У токена нет права записи (Contents: Read and write)')
  return r
}

/** Reads a text file of the repo (content/*.json). */
export async function readFile(path) {
  if (isDev) {
    const r = await fetch(`/__admin/file?path=${encodeURIComponent(path)}`, { cache: 'no-store' })
    if (!r.ok) throw new Error(`Не удалось прочитать ${path}`)
    return r.text()
  }
  if (getToken()) {
    const r = await gh(`/contents/${path}?ref=${branch}`)
    return b64ToText(r.content)
  }
  // public repo fallback (may be cached for a few minutes)
  const r = await fetch(`https://raw.githubusercontent.com/${repo}/${branch}/${path}?t=${Date.now()}`)
  if (!r.ok) throw new Error(`Не удалось прочитать ${path}`)
  return r.text()
}

/**
 * Writes several files (base64) and deletes others in one go.
 * @param {{message:string, files:{path:string, content:string}[], deletes:string[]}} change
 */
export async function commit({ message, files, deletes = [] }) {
  if (isDev) {
    const r = await fetch('/__admin/commit', { method: 'POST', body: JSON.stringify({ files, deletes }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.ok) throw new Error(j.error || 'Не удалось сохранить')
    return
  }
  if (!getToken()) throw new Error('Добавь GitHub-токен во вкладке «Доступ»')
  const ref = await gh(`/git/ref/heads/${branch}`)
  const head = ref.object.sha
  const base = await gh(`/git/commits/${head}`)
  const tree = []
  for (const f of files) {
    const blob = await gh('/git/blobs', { method: 'POST', body: { content: f.content, encoding: 'base64' } })
    tree.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha })
  }
  for (const d of deletes) tree.push({ path: d, mode: '100644', type: 'blob', sha: null })
  let t
  try {
    t = await gh('/git/trees', { method: 'POST', body: { base_tree: base.tree.sha, tree } })
  } catch (e) {
    // a file to delete is already gone — retry without deletions
    if (e.status !== 422 || !deletes.length) throw e
    t = await gh('/git/trees', { method: 'POST', body: { base_tree: base.tree.sha, tree: tree.filter((x) => x.sha) } })
  }
  const c = await gh('/git/commits', { method: 'POST', body: { message, tree: t.sha, parents: [head] } })
  await gh(`/git/refs/heads/${branch}`, { method: 'PATCH', body: { sha: c.sha } })
}

// ---------- password ----------
const hexToBytes = (hex) => new Uint8Array(hex.match(/../g).map((h) => parseInt(h, 16)))
const bytesToHex = (b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('')

export async function hashPassword(password, saltHex = settings.salt, iterations = settings.iterations) {
  if (!crypto?.subtle) throw new Error('Открой сайт по https (или localhost), чтобы войти')
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: hexToBytes(saltHex), iterations }, key, 256)
  return bytesToHex(new Uint8Array(bits))
}
export const checkPassword = async (pw) => (await hashPassword(pw)) === settings.passwordHash

export async function newPasswordSettings(password) {
  const salt = bytesToHex(crypto.getRandomValues(new Uint8Array(16)))
  const iterations = settings.iterations
  return { ...settings, salt, iterations, passwordHash: await hashPassword(password, salt, iterations) }
}
