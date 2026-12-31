// README 用の画像を撮る開発用ツール。1/60 秒刻みで進めるので、端末の速さに左右されない。
//   準備: npm i --no-save playwright-core && pip install pillow
//   実行: node tools/capture.mjs <出力フォルダ> [名前 ...]  →  python3 tools/encode.py <出力フォルダ>
import { mkdir, writeFile } from 'node:fs/promises'
import { serve } from './serve.mjs'
const { chromium } = await import(process.env.PW || 'playwright-core')
const [out, ...only] = process.argv.slice(2)
const IDS = ['snow', 'leaves', 'moss', 'mud', 'shallow', 'stone', 'sand'], SPOT = [8, 19, 29, 40.6, 49, 58.2, 66.5]

const s = await serve(0), base = `http://127.0.0.1:${s.address().port}/`
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
await mkdir(out, { recursive: true })
const open = async (q, w, h) => {
  const p = await browser.newPage({ viewport: { width: w, height: h } })
  p.on('pageerror', e => { console.error('ERR', e.message.slice(0, 600)); process.exitCode = 1 })
  await p.goto(base + q); await p.waitForFunction('window.ready'); await p.waitForTimeout(800); return p
}
const png = (name, url) => writeFile(`${out}/${name}`, Buffer.from(url.split(',')[1], 'base64'))
// 描いた直後のキャンバスを読み取る
const grab = p => p.evaluate(() => { fumiato.draw(0); return document.querySelector('#view').toDataURL('image/png') })
const run = (p, n, dt = 1 / 60) => p.evaluate(([n, dt]) => { for (let i = 0; i < n; i++) fumiato.step(dt) }, [n, dt])
// 寄りの舞台: 旅人が左から右へ通り抜け、キツネの足跡が並ぶ
const stage = (p, i, zoom, props = false) => p.evaluate(([i, x, zoom, props]) => {
  const f = fumiato, y = 11; if (!props) f.props().length = 0; f.cam.zoom = zoom; f.you.place(x - 3.2, y, 0); f.you.wet = f.fox.wet = i === 5 ? 1 : 0; f.fox.place(x + 60 > 74 ? 6 : 70, 3, 0)
  for (let q = 0; q < 30; q++) f.stamp({ shape: 1, x: x - 2.9 + q * 0.2, y: y - 0.95 + (q % 2 ? 0.07 : -0.07), dir: [1, 0], half: [0.062, 0.074], weight: 0.74, wet: 1 })
  // カメラは動かさず、旅人だけが横切る
  f.R.field.speed = 1; f.pin = [x, y]
}, [i, SPOT[i], zoom, props])
const pinned = '?still&clean&pin&ground='

const shots = {
  async hero() {
    const p = await open('?still&clean', 1600, 760); await run(p, 100); await png('hero.png', await grab(p)); await p.setViewportSize({ width: 1200, height: 630 }); await p.waitForTimeout(100); await run(p, 4); await png('og.png', await grab(p)); await p.close()
  },
  async screens() {
    for (const l of ['ja', 'en']) {
      const p = await open(`?still&ground=mud&lang=${l}`, 1440, 810)
      await p.evaluate(() => { const f = fumiato; f.setAuto(() => [f.you.x < 40.6 ? 0.9 : 0, 0.1]); for (let k = 0; k < 190; k++) f.step(1 / 60); const y = f.you.y; for (let q = 0; q < 40; q++) f.stamp({ shape: 3, x: f.you.x - 2.2 + q * 0.05, y: y + 0.8, from: [f.you.x - 2.25 + q * 0.05, y + 0.8], dir: [1, 0], half: [0.12, 0.12], weight: 1.05, travel: q * 0.05 }); for (let k = 0; k < 170; k++) f.step(1 / 60); const s = f.memory().steps.filter(s => s.who === 'you'); const q = s[s.length - 3]; f.lab.cursor = [q.x + 0.2, q.y]; f.section() })
      await p.screenshot({ path: `${out}/lab-${l}.png` })
      for (const [name, x, w] of [['mud', 40.6, 0], ['snow', 8, 0], ['sand', 66.5, 0]]) for (const [k, sec] of [[0, 0.02], [1, name === 'mud' ? 3 : 22]]) {
        await p.evaluate(([x, k, sec]) => { const f = fumiato; f.setAuto(() => [0, 0]); if (!k) { f.R.field.clear(); f.you.place(x + 3, 6, 0); f.stamp({ shape: 0, x: x - 0.45, y: 11, dir: [1, 0], half: [0.08, 0.172], weight: 1 }); f.stamp({ shape: 4, x: x + 0.45, y: 11, dir: [1, 0], half: [0.17, 0.17], weight: 1.05 }) } for (let t = 0; t < sec; t += 1 / 20) f.step(1 / 20); f.lab.cursor = [x, 11]; f.section() }, [x, k, sec])
        await png(`section-${name}-${k}-${l}.png`, await p.evaluate(() => document.querySelector('#section canvas').toDataURL()))
      }
      await p.close()
    }
  },
  async play() {
    const p = await open('?still', 1440, 810)
    await p.evaluate(() => { const f = fumiato; f.begin(); let i = 0; f.setAuto(() => { const R = f.route(); while (i < R.length - 1 && Math.hypot(R[i][0] - f.you.x, R[i][1] - f.you.y) < 0.5) i++; const dx = R[i][0] - f.you.x, dy = R[i][1] - f.you.y, l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l] }) })
    const go = async (x, name) => { await p.evaluate(async x => { const f = fumiato; let n = 0; while (f.you.x < x && f.state() === 'play' && n++ < 3000) f.step(1 / 40); if (f.state() === 'play') f.strip() }, x); await p.waitForTimeout(500); await p.screenshot({ path: `${out}/${name}.png` }) }
    await go(17.5, 'play-leaves'); await go(56.6, 'play-stone'); await go(99, 'end'); await p.waitForTimeout(900); await p.screenshot({ path: `${out}/end.png` })
    await png('map.png', await p.evaluate(() => document.querySelector('#map canvas').toDataURL())); await p.close()
  },
  async figures() {
    // 1 フレームの途中経過
    let p = await open('?still&clean&ground=mud', 1600, 1000)
    await p.evaluate(() => { const f = fumiato; f.setAuto(() => [f.you.x < 42.4 ? 0.95 : 0, 0.12]); for (let k = 0; k < 330; k++) f.step(1 / 60) })
    for (let m = 0; m < 7; m++) { await p.evaluate(m => { fumiato.R.mode = m }, m); await png(`view-${m}.png`, await grab(p)) }
    await p.evaluate(() => { fumiato.R.mode = 0; fumiato.R.bare = true }); await png('pipe-ground.png', await grab(p)); await p.evaluate(() => { fumiato.R.bare = false })
    // 作業用の画像を読み出す
    const dump = which => p.evaluate(which => { const f = fumiato, gl = f.R.gl, t = f.R[which], px = new Float32Array(t.w * t.h * 4); f.draw(0); gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); let d = px; if (which === 'shade') { d = new Uint8Array(px.length); gl.readPixels(0, 0, t.w, t.h, gl.RGBA, gl.UNSIGNED_BYTE, d) } else gl.readPixels(0, 0, t.w, t.h, gl.RGBA, gl.FLOAT, d); const c = document.createElement('canvas'); c.width = t.w; c.height = t.h; const g = c.getContext('2d'), im = g.createImageData(t.w, t.h); for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) { const a = ((which === 'comp' ? y : t.h - 1 - y) * t.w + x) * 4, b = (y * t.w + x) * 4; for (let k = 0; k < 3; k++) im.data[b + k] = which === 'shade' ? 255 - d[a] * 0.85 : which === 'comp' ? 128 + d[a] * 1500 : 255 * Math.pow(Math.min(1, d[a + k] * 0.8 + (1 - Math.min(1, d[a + 3])) * 0.035), 1 / 2.2); im.data[b + 3] = 255 } g.putImageData(im, 0, 0); return c.toDataURL() }, which)
    for (const w of ['comp', 'shade', 'refl']) await png(`pipe-${w}.png`, await dump(w)); await p.close()
    // 質感のタイルと、立ち絵の色・法線
    p = await open('?still', 800, 600)
    await png('tiles.png', await p.evaluate(() => { const R = fumiato.R, gl = R.gl, n = R.tiles.size, S = 360, c = document.createElement('canvas'); c.width = S * 7; c.height = S * 2; const g = c.getContext('2d'), fb = gl.createFramebuffer(), one = document.createElement('canvas'); one.width = one.height = n; const q = one.getContext('2d'); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); for (let k = 0; k < 7; k++) for (let r = 0; r < 2; r++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, r ? R.tiles.info : R.tiles.color, 0, k); const im = q.createImageData(n, n); if (r) { const d = new Float32Array(n * n * 4); gl.readPixels(0, 0, n, n, gl.RGBA, gl.FLOAT, d); let a = 9, b = -9; for (let i = 0; i < d.length; i += 4) { a = Math.min(a, d[i]); b = Math.max(b, d[i]) } for (let i = 0; i < d.length; i += 4) { im.data[i] = im.data[i + 1] = im.data[i + 2] = (d[i] - a) / (b - a) * 255; im.data[i + 3] = 255 } } else { const d = new Uint8Array(n * n * 4); gl.readPixels(0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, d); im.data.set(d) } q.putImageData(im, 0, 0); g.drawImage(one, 0, 0, n / 2, n / 2, k * S, r * S, S - 4, S - 4) } return c.toDataURL() }))
    await png('art.png', await p.evaluate(() => { const A = fumiato.R.art, kinds = ['pine', 'maple', 'ginkgo', 'cedar', 'blackpine', 'mossrock', 'lantern', 'jizo', 'torii'], c = document.createElement('canvas'); c.width = 2000; c.height = 800; const g = c.getContext('2d'); [A.a, A.n].forEach((src, r) => { g.fillStyle = r ? '#7f7fff' : '#c9d3e4'; g.fillRect(0, r * 400, 2000, 400); let x = 14; for (const k of kinds) { const [sx, sy, sw, sh] = A.frames[k][0].px, m = src.width / 4096, z = 0.47; g.drawImage(src, sx * m, sy * m, sw * m, sh * m, x, r * 400 + 392 - sh * z, sw * z, sh * z); x += sw * z - 6 } }); return c.toDataURL() }))
    await png('actors.png', await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 8 * 220; c.height = 560; const g = c.getContext('2d'); g.fillStyle = '#dbe4f2'; g.fillRect(0, 0, c.width, c.height); for (let i = 0; i < 8; i++) for (const [a, r] of [[fumiato.you, 0], [fumiato.fox, 1]]) { const h = i / 8 * Math.PI * 2 + Math.PI / 2; a.place(10, 10, h); a.sit = 0; a.look = null; for (let k = 0; k < 46; k++) { a.move(Math.cos(h) * 2, Math.sin(h) * 2, 1 / 60, () => {}); a.draw(1 / 60) } g.drawImage(a.canvas, 116, 60, 280, 390, i * 220 - 0, r * 270 - 5, 216, 301) } return c.toDataURL() }))
    await p.close()
  },
  async scenes() {
    // 判子の形
    let p = await open('?still&clean&ground=snow', 1500, 340)
    await p.evaluate(() => { const f = fumiato; f.props().length = 0; f.R.field.clear(); f.you.place(30, 3, 0); f.fox.place(32, 3, 0); f.pin = [6.75, 13]; f.cam.zoom = 3.2; f.R.field.speed = 0; const y = 13; f.stamp({ shape: 0, x: 4.55, y: y - 0.12, dir: [0.2, -1], half: [0.12, 0.258], weight: 1, side: -1 }); f.stamp({ shape: 0, x: 4.9, y: y + 0.1, dir: [0.1, -1], half: [0.12, 0.258], weight: 1 }); f.stamp({ shape: 1, x: 5.6, y, dir: [0, -1], half: [0.2, 0.24], weight: 1 }); for (const [a, b, l] of [[-0.05, 0.25, 0.05], [0.04, 0.1, 0.05], [-0.13, -0.2, 0.12], [0.13, -0.22, 0.12]]) f.stamp({ shape: 2, x: 6.35 + a, y: y + b, dir: [0, -1], half: [l * 0.45, l * 1.2], weight: 0.9 }); for (let q = 0; q < 30; q++) f.stamp({ shape: 3, x: 6.85 + q * 0.026, y: y + 0.3 - q * 0.02, from: [6.824 + q * 0.026, y + 0.32 - q * 0.02], dir: [0.83, -0.55], half: [0.13, 0.13], weight: 1.05, travel: q * 0.036 }); f.stamp({ shape: 4, x: 8.15, y, half: [0.26, 0.26], weight: 1.1 }); let u = [8.62, y - 0.15]; for (let q = 1; q < 40; q++) { const v = [8.62 + q * 0.012, y - 0.15 + 0.16 * (1 - Math.cos(q * 0.32)) ]; f.stamp({ shape: 5, x: v[0], y: v[1], from: u, half: [0.045, 0.045], weight: 0.7 }); u = v } })
    await run(p, 60); await png('stamps.png', await grab(p)); await p.close()
    // 光の向きだけを変える
    p = await open('?still&clean&ground=stone', 640, 560)
    for (const [i, L] of [[0, [-0.85, -0.3, 0.4]], [1, [0, -0.75, 0.6]], [2, [0.85, -0.3, 0.4]], [3, [0.1, 0.6, 0.75]]]) { await p.evaluate(L => { const f = fumiato, q = f.props(); if (!f.solo) { f.solo = true; const t = q.find(a => a.kind === 'maple'), s = q.find(a => a.kind === 'mossrock' && a.x > 40); q.length = 0; q.push(Object.assign(t, { x: 58.4, y: 12.2, scale: 1 }), Object.assign(s, { x: 57.0, y: 12.6 })); f.you.place(59.6, 12.7, 1.2); f.fox.place(30, 3, 0); f.pin = [58.4, 10.9]; f.cam.zoom = 1.35; for (let k = 0; k < 40; k++) f.step(1 / 60) } const l = Math.hypot(...L); f.sun = { sun: L.map(v => v / l), c: [2.9, 2.5, 1.9], sky: [0.22, 0.27, 0.38], lo: [0.12, 0.13, 0.18], dapple: 0, shaft: 0 } }, L); await png(`light-${i}.png`, await grab(p)) }
    await p.close()
  }
}
IDS.forEach((id, i) => {
  shots['clip-' + id] = async () => { // 歩く → 忘れる(時間を早送り)
    const p = await open(pinned + id, 720, 450); await stage(p, i, 1.75); await mkdir(`${out}/clip-${id}`, { recursive: true })
    await p.evaluate(() => fumiato.setAuto(() => [1, 0])); await run(p, i === 5 ? 14 : 26)
    for (let k = 0; k < 60; k++) { if (k === 30) await p.evaluate(() => { fumiato.R.field.speed = 16; fumiato.setAuto(() => [1, 0]) }); await run(p, 5); await writeFile(`${out}/clip-${id}/${String(k).padStart(3, '0')}.jpg`, Buffer.from((await p.evaluate(() => { fumiato.draw(0); return document.querySelector('#view').toDataURL('image/jpeg', 0.94) })).split(',')[1], 'base64')) }
    await p.close()
  }
  shots['time-' + id] = async () => { // 0・10・30・60 秒後
    const p = await open(pinned + id, 480, 300); await stage(p, i, 2.5); await p.evaluate(() => fumiato.setAuto(() => [1, 0])); await run(p, i === 5 ? 160 : 175); let t = 0
    for (const at of [0, 10, 30, 60]) { const n = Math.round((at - t) * 15); await p.evaluate(n => { fumiato.setAuto(() => [0, 0]); for (let k = 0; k < n; k++) fumiato.step(1 / 15) }, n); t = at; await png(`time-${id}-${at}.png`, await grab(p)) }
    await p.close()
  }
})
const jobs = Object.keys(shots).filter(k => !only.length || only.some(o => k.startsWith(o)))
await Promise.all([0, 1, 2].map(async () => { while (jobs.length) { const k = jobs.shift(), t = Date.now(); await shots[k](); console.log(k, ((Date.now() - t) / 1000).toFixed(1) + 's') } }))
await browser.close(); s.close()
