/**
 * Regenerates the Panduan screenshots in public/tutorial/.
 *
 * Drives a headless Chrome over the DevTools protocol, so it needs no npm
 * dependency. It signs in through the demo session (fixture data only, never
 * real seeker data) as Admin Utama, so every page and control is visible.
 *
 * Usage (from the repo root):
 *   1. NUXT_PUBLIC_DEMO_MODE=1 npm run dev:admin        # serves :3001
 *   2. node --experimental-websocket web/admin/scripts/capture-tutorial-screenshots.mjs
 *
 * Env: ADMIN_URL (default http://localhost:3001), CHROME_PATH (auto-detected).
 * `--experimental-websocket` is only needed on Node < 22.
 */

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = (process.env.ADMIN_URL || 'http://localhost:3001').replace(/\/$/, '')
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'tutorial')
const PORT = 9333
const WIDTH = 1280
const HEIGHT = 800

/** Sample answer typed into the editor so the rule panel shows its passing state. */
const SAMPLE_ANSWER =
  'Terima kasih atas pertanyaan Anda. Kitab Suci menyebut Isa Al-Masih sebagai Firman Allah. ' +
  'Yohanes 1:1 menuliskan bahwa Firman itu telah ada sejak semula dan bersama-sama dengan Allah, ' +
  'dan Yohanes 1:14 menyatakan bahwa Firman itu menjadi manusia dan diam di antara kita, penuh ' +
  'kasih karunia dan kebenaran. Artikel di bawah ini menjelaskannya lebih lanjut.'

/**
 * File name → route, plus an optional script run before the capture to put
 * the page in a state worth showing. Names must match the `images` paths in
 * content/tutorial.ts.
 */
const SHOTS = [
  ['beranda', '/'],
  ['pertanyaan', '/pertanyaan'],
  ['pertanyaan-detail', '/pertanyaan/q_1041'],
  ['topik', '/topik'],
  [
    'editor',
    '/editor/identitas-isa',
    `(() => {
      const box = document.querySelector('#answer')
      box.value = ${JSON.stringify(SAMPLE_ANSWER)}
      box.dispatchEvent(new Event('input', { bubbles: true }))
      document.querySelector('#citation-search').closest('div').parentElement
        .querySelector('li button')?.click()
    })()`,
  ],
  ['serupa', '/serupa', `document.querySelector('main .space-y-2 button')?.click()`],
  ['kekosongan', '/kekosongan'],
  ['tinjauan', '/tinjauan'],
  ['pengaturan', '/pengaturan'],
]

const DEMO_SESSION = {
  ti_admin_access_token: 'demo-admin-token',
  ti_admin_refresh_token: 'demo-admin-refresh',
  ti_admin_email: 'admin@tanyaiman.id',
  ti_admin_role: 'super_admin',
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].filter(Boolean)
  const found = candidates.find((p) => existsSync(p))
  if (!found) throw new Error('Chrome not found; set CHROME_PATH.')
  return found
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function waitForPageTarget() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
      const page = list.find((t) => t.type === 'page')
      if (page) return page.webSocketDebuggerUrl
    } catch {
      // Chrome not listening yet.
    }
    await sleep(200)
  }
  throw new Error('Chrome DevTools endpoint did not come up.')
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url)
    let nextId = 0
    const pending = new Map()
    const waiters = []
    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data)
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id)
        pending.delete(msg.id)
        msg.error ? rej(new Error(msg.error.message)) : res(msg.result)
      } else if (msg.method) {
        for (const w of waiters.filter((w) => w.method === msg.method)) {
          waiters.splice(waiters.indexOf(w), 1)
          w.res(msg.params)
        }
      }
    }
    ws.onerror = reject
    ws.onopen = () =>
      resolve({
        send(method, params = {}) {
          const id = ++nextId
          ws.send(JSON.stringify({ id, method, params }))
          return new Promise((res, rej) => pending.set(id, { res, rej }))
        },
        once(method) {
          return new Promise((res) => waiters.push({ method, res }))
        },
        close: () => ws.close(),
      })
  })
}

async function main() {
  if (typeof WebSocket === 'undefined') {
    throw new Error('No global WebSocket: run with `node --experimental-websocket` (Node < 22).')
  }
  mkdirSync(OUT, { recursive: true })
  const profile = mkdtempSync(join(tmpdir(), 'ti-shots-'))
  const chrome = spawn(
    findChrome(),
    [
      '--headless=new',
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${profile}`,
      `--window-size=${WIDTH},${HEIGHT}`,
      '--hide-scrollbars',
      '--no-first-run',
      'about:blank',
    ],
    { stdio: 'ignore' },
  )

  try {
    const cdp = await connect(await waitForPageTarget())
    await cdp.send('Page.enable')
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: WIDTH,
      height: HEIGHT,
      deviceScaleFactor: 1,
      mobile: false,
    })

    const go = async (path) => {
      const loaded = cdp.once('Page.loadEventFired')
      await cdp.send('Page.navigate', { url: BASE + path })
      await loaded
      await sleep(1500) // let the SPA fetch its (demo) data and settle
    }

    await go('/masuk')
    await cdp.send('Runtime.evaluate', {
      expression: `Object.entries(${JSON.stringify(DEMO_SESSION)}).forEach(([k, v]) => localStorage.setItem(k, v))`,
    })

    for (const [name, path, prepare] of SHOTS) {
      await go(path)
      if (prepare) {
        await cdp.send('Runtime.evaluate', { expression: prepare })
        await sleep(400)
      }
      // The Nuxt dev-tools launcher is not part of the product.
      await cdp.send('Runtime.evaluate', {
        expression: `document.querySelectorAll('#nuxt-devtools-container, nuxt-devtools-frame').forEach((el) => el.remove())`,
      })
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' })
      writeFileSync(join(OUT, `${name}.png`), Buffer.from(data, 'base64'))
      console.log(`saved ${name}.png  ← ${path}`)
    }
    cdp.close()
  } finally {
    chrome.kill()
    await sleep(500)
    rmSync(profile, { recursive: true, force: true })
  }
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
