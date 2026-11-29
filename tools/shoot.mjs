// Visual QA: node tools/shoot.mjs <outDir> [widths] [--full] [--action=open-envelope|gallery|lightbox|menu] [--y=<px>] [--h=<px>]
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const out = args[0] || 'shots'
const widths = (args.find((a) => /^[\d,]+$/.test(a)) || '1440').split(',').map(Number)
const full = args.includes('--full')
const action = (args.find((a) => a.startsWith('--action=')) || '').split('=')[1]
const y = Number((args.find((a) => a.startsWith('--y=')) || '').split('=')[1] || 0)
const hArg = Number((args.find((a) => a.startsWith('--h=')) || '').split('=')[1] || 0)
const wait = Number((args.find((a) => a.startsWith('--wait=')) || '').split('=')[1] || 0)
const url = process.env.URL || 'http://localhost:5173/'
fs.mkdirSync(out, { recursive: true })

const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const browser = await puppeteer.launch({ executablePath: chrome, headless: 'new', args: ['--hide-scrollbars', '--force-device-scale-factor=1'] })
const errors = []
for (const w of widths) {
  const page = await browser.newPage()
  page.on('console', (m) => m.type() === 'error' && errors.push(`[${w}] console: ${m.text()}`))
  page.on('pageerror', (e) => errors.push(`[${w}] pageerror: ${e.message}`))
  page.on('requestfailed', (r) => errors.push(`[${w}] failed: ${r.url()}`))
  const h = hArg || (w < 768 ? 844 : w < 1100 ? 1024 : 900)
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: w < 768, hasTouch: w < 768 })
  await page.goto(url, { waitUntil: 'networkidle0' })
  await page.evaluate(() => document.fonts.ready)
  await new Promise((r) => setTimeout(r, 3800))

  if (full) {
    // scroll through to trigger reveals, then back to top
    const H = await page.evaluate(() => document.documentElement.scrollHeight)
    for (let s = 0; s < H; s += 400) {
      await page.evaluate((s) => window.scrollTo(0, s), s)
      await new Promise((r) => setTimeout(r, 120))
    }
    await new Promise((r) => setTimeout(r, 2200))
    await page.evaluate(() => window.scrollTo(0, 0))
    await new Promise((r) => setTimeout(r, 1200))
    await page.screenshot({ path: path.join(out, `full-${w}.png`), fullPage: true })
  }

  if (action === 'open-envelope') {
    await page.evaluate(() => document.querySelector('#terms').scrollIntoView())
    await new Promise((r) => setTimeout(r, 2500))
    const slow = Number(process.env.SLOW || 1)
    if (slow !== 1) await page.evaluate((s) => window.gsap.globalTimeline.timeScale(s), 1 / slow)
    await page.click('[data-env-open]')
    let last = 0
    const times = (process.env.TIMES || '450,850,1250,1700,2300,3000,4400').split(',').map(Number)
    for (const t of times) {
      await new Promise((r) => setTimeout(r, t - last))
      last = t
      await page.screenshot({ path: path.join(out, `env-${w}-${t}.png`) })
    }
  } else if (action === 'gallery') {
    await page.evaluate(() => document.querySelector('#portfolio').scrollIntoView())
    await new Promise((r) => setTimeout(r, 2500))
    await page.click('[data-open-gallery]')
    await new Promise((r) => setTimeout(r, 1800))
    await page.screenshot({ path: path.join(out, `gallery-${w}.png`) })
    await page.click('[data-i="1"]')
    await new Promise((r) => setTimeout(r, 450))
    await page.screenshot({ path: path.join(out, `gallery-lb-mid-${w}.png`) })
    await new Promise((r) => setTimeout(r, 1500))
    await page.screenshot({ path: path.join(out, `gallery-lb-${w}.png`) })
  } else if (action === 'lightbox') {
    await page.evaluate(() => document.querySelector('#portfolio').scrollIntoView())
    await new Promise((r) => setTimeout(r, 2500))
    await page.screenshot({ path: path.join(out, `slider-${w}.png`) })
    await page.click('.works__item.is-center')
    await new Promise((r) => setTimeout(r, 450))
    await page.screenshot({ path: path.join(out, `lb-mid-${w}.png`) })
    await new Promise((r) => setTimeout(r, 1500))
    await page.screenshot({ path: path.join(out, `lb-${w}.png`) })
  } else if (action === 'menu') {
    await page.click('[data-burger]')
    await new Promise((r) => setTimeout(r, 1400))
    await page.screenshot({ path: path.join(out, `menu-${w}.png`) })
  } else if (!full) {
    if (y) {
      await page.evaluate((y) => window.scrollTo(0, y), y)
      await new Promise((r) => setTimeout(r, 2600 + wait))
    }
    await page.screenshot({ path: path.join(out, `view-${w}-${y}.png`) })
  }
  await page.close()
}
await browser.close()
console.log(errors.length ? errors.join('\n') : 'no errors')
