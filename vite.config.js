import { defineConfig } from 'vite'
import fs from 'node:fs'
import path from 'node:path'

const root = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
const readJSON = (f) => JSON.parse(fs.readFileSync(path.join(root, 'content', f), 'utf8'))
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

// Injects links and the portfolio list (content/*.json) into index.html, so the
// page is fully static (SEO / no-JS friendly). The hidden admin panel edits
// these JSON files — locally through the dev server, online through GitHub.
function siteContent() {
  return {
    name: 'site-content',
    transformIndexHtml(html) {
      const site = readJSON('site.json')
      const works = readJSON('works.json')
      const items = works
        .map(
          (w, i) =>
            `<li class="works__item"><img src="${esc(w.src)}" data-thumb="${esc(w.thumb || w.src)}" width="${w.width}" height="${w.height}" alt="${esc(w.alt)}" loading="lazy" decoding="async" data-index="${i}"></li>`,
        )
        .join('\n          ')
      return html
        .replace(/%LINK_(\w+)%/g, (_, k) => esc(site.links[k.toLowerCase()] ?? '#'))
        .replace(/%SITE_URL%/g, esc(site.siteUrl || ''))
        .replace('<!--WORKS-->', items)
    },
    configureServer(server) {
      // reload the page when the portfolio or links change (they are baked into index.html)
      server.watcher.add(path.join(root, 'content'))
      server.watcher.on('change', (f) => {
        if (/\/content\/(works|site)\.json$/.test(f.replace(/\\/g, '/'))) server.ws.send({ type: 'full-reload' })
      })

      // local backend for the admin panel (dev only): read / write content + images
      const allowed = (p) => {
        const norm = path.posix.normalize(p).replace(/^\/+/, '')
        return !norm.includes('..') && (norm.startsWith('content/') || norm.startsWith('public/works/')) ? norm : null
      }
      server.middlewares.use('/__admin/file', (req, res) => {
        const p = allowed(new URL(req.url, 'http://x').searchParams.get('path') || '')
        if (!p || !fs.existsSync(path.join(root, p))) return (res.statusCode = 404), res.end()
        res.setHeader('Content-Type', 'text/plain; charset=utf-8')
        res.end(fs.readFileSync(path.join(root, p)))
      })
      server.middlewares.use('/__admin/commit', (req, res) => {
        if (req.method !== 'POST') return (res.statusCode = 405), res.end()
        let body = ''
        req.on('data', (c) => (body += c))
        req.on('end', () => {
          try {
            const { files = [], deletes = [] } = JSON.parse(body)
            for (const f of files) {
              const p = allowed(f.path)
              if (!p) throw new Error(`forbidden path ${f.path}`)
              fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true })
              fs.writeFileSync(path.join(root, p), Buffer.from(f.content, 'base64'))
            }
            for (const d of deletes) {
              const p = allowed(d)
              if (p && fs.existsSync(path.join(root, p))) fs.unlinkSync(path.join(root, p))
            }
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ ok: true }))
          } catch (e) {
            res.statusCode = 400
            res.end(JSON.stringify({ ok: false, error: e.message }))
          }
        })
      })
    },
  }
}

export default defineConfig({
  // relative base: works on GitHub Pages (https://<user>.github.io/<repo>/) and any other host
  base: './',
  plugins: [siteContent()],
  server: { host: true, port: 5173 },
  build: { target: 'es2020', assetsInlineLimit: 0 },
})
