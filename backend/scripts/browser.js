// Run against a throwaway instance. No external network or account needed.
import { chromium } from 'playwright-core'
import { mkdtemp, rm, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { createApp } from '../src/index.js'

const dir = await mkdtemp(join(tmpdir(), 'img-ui-'))
const password = crypto.randomUUID()
const { app, DB } = createApp({
  DB_PATH: join(dir, 'qa.db'),
  UPLOAD_DIR: join(dir, 'uploads'),
  ADMIN_PASSWORD: password,
})
const server = app.listen(0, '127.0.0.1')
await new Promise((ok) => server.once('listening', ok))
const base = 'http://127.0.0.1:' + server.address().port
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({
  locale: 'zh-CN',
  viewport: { width: 1440, height: 950 },
  colorScheme: 'light',
})
page.setDefaultTimeout(6500)
const errors = []
page.on('pageerror', (e) => {
  errors.push(e)
  console.error(e)
})
page.on('console', (e) => {
  if (['error', 'warning'].includes(e.type())) console.warn(e.text().slice(0, 300))
})
const shot = async (name) => {
  if (!process.env.SHOTS) return
  await mkdir(process.env.SHOTS, { recursive: true })
  await page.mouse.move(1, 1)
  await page.waitForTimeout(350)
  await page.screenshot({ path: join(process.env.SHOTS, name + '.png') })
}
const go = (path) => page.goto(base + '/#' + path)
const width = async () =>
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page.url())
const click = (s) => page.locator(s).first().click()
const see = (s) => page.locator(s).first().waitFor()
async function sample(i) {
  const palettes = [
    ['#79bafd', '#ffe0c1', '#f1685a', '#83426c', '#303562'],
    ['#4895a2', '#faefbf', '#f9ba46', '#287987', '#0f4352'],
    ['#c099c9', '#f8cbc4', '#ffffec', '#a16aa2', '#49255f'],
    ['#4b7ccc', '#c8e7ed', '#fffac7', '#5572aa', '#162f63'],
    ['#eca880', '#ffedce', '#fd6944', '#d56856', '#803734'],
    ['#205b7d', '#bde8da', '#ffe496', '#098794', '#104057'],
  ]
  const [top, bottom, sun, hill, front] = palettes[i % palettes.length]
  const hills = Array.from({ length: 5 }, (_, n) => {
    const points = Array.from({ length: 21 }, (_, x) =>
      [
        x * 50,
        Math.round(
          290 +
            70 * n +
            60 * Math.sin(x * 0.58 + n * 1.7 + i * 2) +
            45 * Math.cos(x * 0.37 + i - n) +
            17 * Math.sin(x * 3 + i * n),
        ),
      ].join(','),
    ).join(' ')
    return `<polygon points="0,700 ${points} 1000,700" fill="${n > 2 ? front : hill}" opacity="${0.4 + n * 0.15}"/>`
  }).join('')
  const svg = `<svg width="1000" height="700" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="${top}"/><stop offset=".6" stop-color="${bottom}"/></linearGradient></defs><path fill="url(#s)" d="M0 0H1000V700H0Z"/><circle cx="${250 + ((i * 337) % 500)}" cy="${183 + ((i * 47) % 80)}" r="${65 + i * 6}" fill="${sun}"/>${hills}</svg>`
  const name =
    ['暮色', '林海', '晨雾', '远山', '落日', '岛屿', '山谷', '青岚', '霞光', '云端', '沙丘', '波澜'][i] +
    '.png'
  return { name, mimeType: 'image/png', buffer: await sharp(Buffer.from(svg)).png().toBuffer() }
}
try {
  await go('/')
  await see('.empty img')
  await shot('empty')
  await click('.profile')
  await page.fill('[autocomplete=username]', 'admin')
  await page.fill('[autocomplete=current-password]', password)
  await click('.login button')
  await see('.metrics')
  await go('/admin/folders')
  for (const name of ['风景插画', '旅行相册', '设计素材', '手机壁纸']) {
    await click('main .primary')
    await page.locator('dialog input').first().fill(name)
    await click('dialog .primary')
    await page.getByText(name, { exact: true }).first().waitFor()
  }
  await go('/upload')
  await see('.drop')
  await page.selectOption('.options select', { index: 1 })
  await page
    .locator('[type=file]')
    .setInputFiles(await Promise.all(Array.from({ length: 12 }, (_, i) => sample(i))))
  await click('.uploader .panel .primary')
  await page.locator('.queue-item .success').nth(11).waitFor({ timeout: 20000 })
  await shot('upload')
  await go('/')
  await see('.file img')
  await width()
  await shot('gallery')
  await click('.file .open-file')
  await see('.viewer')
  await page.keyboard.press('ArrowRight')
  await page.getByText('2 / 12').waitFor()
  await shot('preview')
  await page.keyboard.press('Escape')
  await click('.switch button:last-child')
  await see('.list')
  await click('.switch button:first-child')
  await page.fill('.search input', '山谷')
  await page.keyboard.press('Enter')
  await page.getByText('山谷.png', { exact: true }).waitFor()
  await page.waitForFunction(() => document.querySelectorAll('.file').length === 1)
  const first = DB.prepare('SELECT id FROM files ORDER BY id LIMIT 1').first()
  await go('/file/' + first.id)
  await see('.viewer img')
  await go('/file/999999')
  await page.getByText('文件不存在', { exact: true }).waitFor()
  assert.equal(await page.locator('.viewer').count(), 0)
  await go('/file/' + first.id)
  await see('.viewer img')
  await go('/admin/dashboard')
  await see('.metrics')
  await shot('dashboard')
  await go('/admin/files')
  await see('tbody tr')
  await shot('files')
  await click('tbody input')
  await click('.table-top button:nth-of-type(2)')
  await click('dialog .primary')
  await see('.tag.amber')
  await see('tbody .media img')
  await click('.table-file')
  await see('.viewer img')
  await page.keyboard.press('Escape')
  await click('tbody .danger')
  await click('dialog .destructive')
  await page.waitForFunction(() => document.querySelectorAll('tbody tr').length === 11)
  await go('/admin/settings')
  await see('.settings')
  await click('.settings .primary')
  await see('.toast')
  await go('/admin/users')
  await see('tbody tr')
  await go('/admin/logs')
  await see('tbody tr')
  await page.setViewportSize({ width: 390, height: 844 })
  for (const path of [
    '/',
    '/admin/dashboard',
    '/admin/files',
    '/admin/folders',
    '/admin/users',
    '/admin/logs',
    '/admin/settings',
    '/upload',
  ]) {
    await go(path)
    await page.waitForTimeout(300)
    await width()
    if (path === '/') await shot('mobile')
  }
  await go('/')
  await click('.top button[title="切换语言"]')
  await click('.top button[title="Switch theme"]')
  await see('html[data-theme=dark]')
  await shot('dark')
  await go('/upload')
  await see('.drop')
  // Fail one request without writing files, then retry only that item.
  await page.route(
    '**/api/files/upload',
    (route) => route.fulfill({ status: 503, json: { error: 'storage offline' } }),
    { times: 1 },
  )
  await page.locator('[type=file]').setInputFiles(await sample(0))
  await click('.uploader .panel .primary')
  await see('.queue-item .danger')
  await click('.queue-item button[title=Retry]')
  await see('.queue-item .success')
  await click('.uploader .panel .outline')
  await page.route(
    '**/api/files/upload',
    async (route) => {
      await new Promise((ok) => setTimeout(ok, 400))
      await route.abort()
    },
    { times: 1 },
  )
  await page.locator('[type=file]').setInputFiles(await sample(0))
  await click('.uploader .panel .primary')
  await click('.queue-item button[title=Cancel]')
  await page.getByText(/Cancelled/).waitFor()
  await page.waitForTimeout(450)
  assert.deepEqual(errors, [])
  console.log('Browser smoke passed')
} catch (e) {
  console.log(
    page.url(),
    await page
      .locator('body')
      .innerText()
      .then((x) => x.slice(0, 650)),
  )
  await shot('failed')
  throw e
} finally {
  await browser.close()
  await new Promise((ok) => server.close(ok))
  DB.close()
  await rm(dir, { recursive: true, force: true })
}
