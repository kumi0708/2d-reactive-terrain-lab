// 足音と風。録音は使わず、雑音と短い正弦波から作る
let ac, out, buf, wind, brook, on = true
export function start() {
  if (ac) return ac.resume()
  try {
    ac = new AudioContext(); out = ac.createGain(); out.gain.value = on ? 0.5 : 0; out.connect(ac.destination)
    buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    const loop = (type, f, q) => { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = buf; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b).connect(g).connect(out); s.start(); return { b, g } }
    wind = loop('bandpass', 420, 0.6); brook = loop('bandpass', 1500, 0.5)
  } catch { ac = null }
}
export function toggle(v = !on) { on = v; if (ac) out.gain.setTargetAtTime(on ? 0.5 : 0, ac.currentTime, 0.05); return on }
function hiss(type, f, q, vol, len, at = 0, f2 = f) {
  const t = ac.currentTime + at, s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = buf; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(f2, t + len)
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0005, t + len); s.connect(b).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + len + 0.02)
}
function tone(f, f2, vol, len, at = 0, type = 'sine') { const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0005, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.02) }
export function step(ground, k = 1, water = false) {
  if (!ac || !on) return
  const r = 0.9 + Math.random() * 0.2
  if (water) { hiss('bandpass', 900 * r, 1.2, 0.30 * k, 0.22, 0, 2600); tone(300 * r, 720, 0.05 * k, 0.09, 0.05); return }
  ;[() => { hiss('bandpass', 1900 * r, 2.2, 0.24 * k, 0.09); hiss('bandpass', 2900 * r, 3, 0.16 * k, 0.10, 0.06, 1700) },
    () => { for (let i = 0; i < 4; i++) hiss('highpass', 3200 * r, 0.8, 0.13 * k, 0.035, i * 0.022) },
    () => hiss('lowpass', 520 * r, 0.7, 0.30 * k, 0.13),
    () => { hiss('lowpass', 700 * r, 3, 0.34 * k, 0.14, 0, 240); tone(150 * r, 320, 0.09 * k, 0.10, 0.09) },
    () => hiss('bandpass', 1300, 1, 0.2 * k, 0.12),
    () => { tone(210 * r, 90, 0.16 * k, 0.06); hiss('bandpass', 2400 * r, 1.5, 0.12 * k, 0.03) },
    () => hiss('bandpass', 3400 * r, 0.7, 0.13 * k, 0.17, 0, 2000)][ground]()
}
export function yelp() { if (!ac || !on) return; tone(760, 1180, 0.14, 0.09, 0, 'triangle'); tone(1050, 620, 0.12, 0.13, 0.10, 'triangle') }
export function chime() { if (!ac || !on) return; [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.10, 0.9, i * 0.13, 'triangle')) }
export function ambience(s, t) { if (!ac) return; const near = (a) => Math.max(0, 1 - Math.abs(s - a)); wind.g.gain.setTargetAtTime(0.05 * near(0) + 0.02 + 0.10 * near(6) * (0.6 + 0.4 * Math.sin(t * 0.62)), ac.currentTime, 0.3); wind.b.frequency.setTargetAtTime(420 + 160 * Math.sin(t * 0.4) + near(6) * 260, ac.currentTime, 0.3); brook.g.gain.setTargetAtTime(0.10 * near(4) + 0.055 * near(3), ac.currentTime, 0.3) }
