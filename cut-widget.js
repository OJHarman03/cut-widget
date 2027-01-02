// Cut Widget for Scriptable
const VERSION = 23
// Personal settings come from the small loader script on the phone, never from this file.
const MINE = typeof MY === "object" && MY ? MY : {}
// Tap play to open the settings menu. You never need to edit this code.
// A Shortcut called "Cut data" sends it your Apple Health numbers as text, one per line, like: eaten=1500

const FM = FileManager.local()
const FILE = FM.joinPath(FM.documentsDirectory(), "cut-widget.json")
const DASH = MINE.dashboard || ""

const DEFAULTS = {
  tiles: {
    small: ["eaten"],
    medium: ["eaten", "active", "protein", "weight", "steps"],
    large: ["eaten", "active", "normal", "left", "weight", "steps", "macros"]
  },
  theme: "Glass", tip: true, push: true, open: "Dashboard", avoid: "",
  goals: Object.assign({ kcal: 0, deficit: 0, protein: 0, weight: 0, steps: 8000, bmr: 0, bmrAt: 0, min: 0 }, MINE.goals),
  usual: MINE.usual || { heart: 60, spread: 4 } // starting point until 10 days of your own readings are saved
}
const TILES = {
  eaten: "Calories eaten", left: "Calories left", active: "Active calories", normal: "Normal day",
  hold: "To hold weight", macros: "Protein, carbs and fat", protein: "Protein", carbs: "Carbs", fat: "Fat", weight: "Weight",
  steps: "Steps", heart: "Resting heart rate", sleep: "Sleep score and time", none: "Empty"
}
const THEMES = {
  Glass: { base: "071019", blobs: [["1593b8", 0.1, 0, 0.75], ["b8543a", 1, 0.3, 0.7], ["1c4fae", 0, 0.85, 0.8], ["0f8a78", 1, 1, 0.6]] },
  Ocean: { base: "04121c", blobs: [["0f8fb5", 0.1, 0, 0.8], ["0d5f9e", 1, 0.5, 0.8], ["0f8a78", 0.2, 1, 0.7]] },
  Copper: { base: "140b08", blobs: [["b8543a", 0.1, 0.1, 0.8], ["8c3b2a", 1, 0.6, 0.7], ["c98a3a", 0.3, 1, 0.6]] },
  Black: { base: "000000", blobs: [] }
}
const COL = { blue: "35c3ff", orange: "ffa565", yellow: "ffd666", mint: "9ff0cf", sky: "8fc7ff", violet: "a995ff", red: "ff93a1", white: "ffffff" }

// ---------- saved settings and numbers ----------
// Shortcuts and the app can each have their own files, so the shared copy lives in Scriptable's keychain.
// A file is kept as a spare, and iCloud carries new numbers across if the keychain is not shared.
const KEY = "cut-widget-state"
const local = () => { try { return FM.fileExists(FILE) ? JSON.parse(FM.readString(FILE)) : null } catch (e) { return null } }
const shared = () => { try { return Keychain.contains(KEY) ? JSON.parse(Keychain.get(KEY)) : null } catch (e) { return null } }
function load() {
  const a = local(), b = shared()
  let s = b || a || {}
  if (a && b && !a.joined) {
    // first run after this change: bring the two copies together. Settings come from the one used in the app
    const mine = config.runsInApp !== false ? a : b, other = mine === a ? b : a
    const day = x => (x.data && x.data.at) || 0, newer = day(a) > day(b) ? a : b
    s = Object.assign({}, other, mine, { data: newer.data, last: newer.last || a.last || b.last, manual: a.manual || b.manual, feel: a.feel || b.feel, hist: Object.assign({}, a.hist, b.hist) })
  }
  const c = s.cfg || {}
  const out = {
    cfg: Object.assign({}, DEFAULTS, c, {
      tiles: Object.assign({}, DEFAULTS.tiles, c.tiles),
      goals: Object.assign({}, DEFAULTS.goals, c.goals)
    }),
    data: s.data || {}, manual: s.manual || null, last: s.last || null, hist: s.hist || {}, feel: s.feel || null, told: s.told || {}, key: null, note: null, noteAt: 0
  }
  // the key and message have their own place, so an older copy of this script still running somewhere cannot wipe them
  const own = safe()
  out.key = own.key || s.key || null; out.note = [own.note, s.note].filter(x => x && x.day).sort((x, y) => y.at - x.at)[0] || null; out.noteAt = own.noteAt || 0
  if (!own.key && out.key) keepSafe(out)
  // version 8 layout: calories left in the protein row, and one tile for protein, carbs and fat. Done once
  if (!out.cfg.v8) {
    out.cfg.v8 = true
    const l = out.cfg.tiles.large.slice(0, 7), top = l.indexOf("protein"); while (l.length < 7) l.push("none")
    if (top > 0 && !l.includes("macros")) {
      let spot = l.findIndex((k, n) => n > 3 && ["sleep", "left", "heart", "none"].includes(k)); if (spot < 0) spot = 6
      l[spot] = "macros"; if (top !== spot) l[top] = l.includes("left") ? "none" : "left"
      out.cfg.tiles.large = l
    }
    store(out)
  } else if (a && !a.joined) store(out)
  return out
}
const SAFE = "cut-widget-message"
function safe() { try { return Keychain.contains(SAFE) ? JSON.parse(Keychain.get(SAFE)) || {} : {} } catch (e) { return {} } }
function keepSafe(s) { try { Keychain.set(SAFE, JSON.stringify({ key: s.key, note: s.note, noteAt: s.noteAt })) } catch (e) {} }
function store(s) {
  const t = JSON.stringify(Object.assign({}, s, { joined: true }))
  FM.writeString(FILE, t)
  try { Keychain.set(KEY, t) } catch (e) {}
}
const cloud = () => { const f = FileManager.iCloud(); return [f, f.joinPath(f.documentsDirectory(), "cut-widget-inbox.json")] }
function post(text) { try { const [f, p] = cloud(); f.writeString(p, JSON.stringify({ at: Date.now(), text })) } catch (e) {} }
// pick up anything newer that another part of the phone saved
async function sync(s) {
  Object.assign(s, load())
  try {
    const [f, p] = cloud()
    if (!f.fileExists(p)) return
    if (!f.isFileDownloaded(p)) await f.downloadFileFromiCloud(p)
    const m = JSON.parse(f.readString(p))
    if (m.at > (s.data.at || 0) + 1000) { const n = receive(m.text, s, m.at); s.last = { at: m.at, text: String(m.text).slice(0, 300), n }; store(s) }
  } catch (e) {}
}
// ---------- the morning message from Claude ----------
// note.txt is public but encrypted. Only the key saved on this phone opens it
const NOTE = "https://raw.githubusercontent.com/OJHarman03/cut-widget/main/note.txt"
function bytes(b64) {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", out = []
  let v = 0, n = 0
  for (const ch of String(b64)) { const i = A.indexOf(ch); if (i < 0) continue; v = (v << 6 | i) & 0xffffff; n += 6; if (n >= 8) { n -= 8; out.push(v >> n & 255) } }
  return new Uint8Array(out)
}
function unlock(text, key) {
  const b = bytes(text); if (b.length < 41) return null
  const m = nacl().secretbox.open(b.slice(24), b.slice(0, 24), bytes(key)); if (!m) return null
  let t = ""; for (const c of m) t += String.fromCharCode(c)
  const n = JSON.parse(t)
  return n && n.day && n.title && n.why ? n : null
}
// returns "ok", or why not
async function getNote(s, force) {
  if (!s.key) return "nokey"
  if (!force && s.note && Date.now() - (s.noteAt || 0) < 20 * 60000) return "ok"
  // phones and networks can hand the same file over differently, so read it several ways and use the first that opens
  const API = "https://api.github.com/repos/OJHarman03/cut-widget/contents/note.txt", ask = (url, accept) => {
    const q = new Request(url + "?t=" + Date.now()); q.timeoutInterval = 8
    if (accept) q.headers = { Accept: accept }
    return q
  }
  const ascii = b => { let t = ""; for (const c of b) t += String.fromCharCode(c); return t }
  const ways = [
    async () => ask(NOTE).loadString(),
    async () => ascii((await ask(NOTE).load()).getBytes()),
    async () => { const j = JSON.parse(await ask(API, "application/vnd.github+json").loadString()); return ascii(bytes(j.content)) },
    async () => ask(API, "application/vnd.github.raw").loadString()
  ]
  let res = "no signal"
  for (const [i, way] of ways.entries()) {
    try {
      const t = String(await way()), code = (t.replace(/\s/g, "").match(/[A-Za-z0-9+\/]{200,}={0,2}/) || [""])[0]
      if (!code) { res = "way " + (i + 1) + " got " + t.length + " " + t.slice(0, 14).replace(/\s+/g, " "); continue }
      const n = unlock(code, s.key)
      if (!n) { res = "wrong key"; continue }
      if (!s.note || n.at >= s.note.at) s.note = n
      s.noteAt = Date.now(); keepSafe(s); store(s)
      res = "ok"; break
    } catch (e) { res = "way " + (i + 1) + " " + String((e && e.message) || e || "failed").slice(0, 60) }
  }
  s.noteErr = res === "ok" ? null : res
  return res
}
// today's message, or yesterday's until the new one arrives
function noteNow(s) {
  if (!s.note) return null
  const p = s.note.day.split("-"), age = dnum(dayKey(new Date())) - dnum(+p[0] + "-" + +p[1] + "-" + +p[2])
  return age >= 0 && age < 2 ? Object.assign({ age }, s.note) : null
}
const dayKey = d => d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate()

const dnum = id => { const p = id.split("-"); return Math.round(Date.UTC(+p[0], p[1] - 1, +p[2]) / 864e5) }
// Reads "603 kcal", "1,234.5" or "1234,5". Blank gives null, so a missing reading never shows as 0.
// ---------- the plan from Claude: arrives inside the encrypted message, so no personal numbers are in this file ----------
const dayNo = t => { const p = String(t).split("-"); return dnum(+p[0] + "-" + +p[1] + "-" + +p[2]) }
function planNow(s) {
  let p = s.note && s.note.plan
  if (!p || !p.start) return null
  // the plan can move on by itself on set dates
  for (const x of p.steps || []) if (x.from && dnum(dayKey(new Date())) >= dayNo(x.from)) p = Object.assign({}, p, x, { since: x.from })
  const now = new Date(), tom = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  // the week can change on a date, for example when he is back at work
  const on = d => ((p.later && dnum(dayKey(d)) >= dayNo(p.later.from) ? p.later.week : p.week) || {})[d.getDay()] || null
  return Object.assign({}, p, { on: dnum(dayKey(now)) >= dayNo(p.start), day: on(now), next: on(tom), close: p.later && p.later.close && dnum(dayKey(now)) >= dayNo(p.later.from) - 1 && now.getDay() < 5 ? p.later.close : 22 }) // close: when the kitchen shuts, earlier before a work day
  // day and next: [name, from hour, to hour, reminder hour, carbs that count as fuelled, usual start]
}
// your own numbers in Targets win over the plan
function goalsNow(s) {
  const g = Object.assign({}, s.cfg.goals), p = planNow(s)
  if (p && p.on) for (const k of ["deficit", "min", "protein"]) if (!g[k] && p[k]) g[k] = p[k]
  return g
}
function toNum(t) {
  const m = String(t).replace(/[\s\u00a0\u202f]/g, "").match(/-?\d[\d.,]*/)
  if (!m) return null
  let v = m[0].replace(/[.,]$/, "")
  const c = v.lastIndexOf(","), p = v.lastIndexOf(".")
  if (c >= 0 && p >= 0) v = c > p ? v.replace(/\./g, "").replace(",", ".") : v.replace(/,/g, "")
  else if (c >= 0) v = /^-?\d{1,3}(,\d{3})+$/.test(v) ? v.replace(/,/g, "") : v.replace(",", ".")
  const n = parseFloat(v)
  return isFinite(n) ? n : null
}
function receive(text, s, at) {
  at = at || Date.now()
  const out = {}
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/^\s*([a-z]+)\s*[=:]\s*(.*)$/i)
    if (!m) continue
    const k = m[1].toLowerCase()
    let v = toNum(m[2])
    if (v === null) continue
    if (/kj/i.test(m[2])) v = v / 4.184
    if (k === "weight" && /lb/i.test(m[2])) v = v * 0.45359237
    if (k === "weight" && (v < 30 || v > 300)) continue
    out[k] = v
  }
  const had = s.data && s.data.values ? s.data.values : {}
  // these last beyond one day, so keep the old reading when none is sent
  // sleep can arrive as 8:57, hours, minutes or seconds
  const sl = String(text).match(/^\s*sleep\s*[=:]\s*(\d+):(\d\d)/im)
  if (sl) out.sleep = +sl[1] + sl[2] / 60
  else if (out.sleep > 1440) out.sleep /= 3600
  else if (out.sleep > 24) out.sleep /= 60
  if (out.sleep !== undefined && (out.sleep <= 0 || out.sleep > 24)) delete out.sleep
  for (const k of ["weight", "heart"]) if (out[k] === undefined && had[k] !== undefined) out[k] = had[k]
  s.data = { values: out, at, raw: String(text).slice(0, 600) }
  const id = dayKey(new Date(at)), keep = s.hist[id] || {}
  // remember when calories went up, so the coach knows which meals you have had
  if (out.eaten > (keep.eaten || 0)) { const d = new Date(at); (keep.ate = keep.ate || []).push([d.getHours() + d.getMinutes() / 60, Math.round(out.eaten - (keep.eaten || 0))]) }
  for (const k of ["heart", "sleep", "score", "weight", "eaten", "protein", "oxygen"]) if (out[k] !== undefined) keep[k] = out[k]
  s.hist[id] = keep
  const ids = Object.keys(s.hist); if (ids.length > 60) ids.sort((a, b) => dnum(a) - dnum(b)).slice(0, -60).forEach(k => delete s.hist[k])
  // a new reading from the scales replaces a weight typed by hand
  if (s.manual && out.weight !== undefined && out.weight !== s.manual.seen) s.manual = null
  store(s)
  return Object.keys(out).length
}

// ---------- work out what to show ----------
function readings(s) {
  const v = (s.data && s.data.values) || {}, g = goalsNow(s), p = planNow(s), now = new Date()
  const at = s.data && s.data.at ? new Date(s.data.at) : null
  const fresh = !!at && dayKey(at) === dayKey(now)
  const t = k => fresh && v[k] !== undefined ? v[k] : null
  const today = s.hist[dayKey(now)] || {}, own = k => today[k] !== undefined ? today[k] : null
  const weight = s.manual ? s.manual.kg : v.weight !== undefined ? v.weight : null
  const normal = g.bmr ? Math.round((g.bmr + (weight && g.bmrAt ? 10 * (weight - g.bmrAt) : 0)) * 1.2 / 10) * 10 : null
  const active = t("active")
  const hold = normal === null ? null : Math.round((normal + (active || 0)) / 10) * 10
  // cutting: what you burn today minus your deficit, but never under your resting calories or your own minimum
  let target = g.kcal || hold, cut = null
  if (g.deficit > 0 && hold !== null) {
    const rest = g.bmr + (weight && g.bmrAt ? 10 * (weight - g.bmrAt) : 0)
    target = Math.min(hold, Math.max(hold - g.deficit, Math.ceil(Math.max(rest, g.min || 0) / 10) * 10)); cut = hold - target
  }
  return {
    at, fresh, hour: now.getHours() + now.getMinutes() / 60, ate: today.ate || [], score: own("score"), weight, normal, active, hold, eaten: t("eaten"), protein: t("protein"),
    carbs: t("carbs"), fat: t("fat"), steps: t("steps"), sleep: own("sleep"),
    heart: v.heart !== undefined ? v.heart : null, plan: p, want: g.deficit, train: !!(p && p.day) || (active || 0) > 450, target, cut, g: cut === null ? g : Object.assign({}, g, { kcal: target })
  }
}
// protein is your target. Fat is 30% of the day's calories and carbs are what is left
function macroGoals(r) {
  const T = r.target, P = r.g.protein, fat = T ? T * 0.3 / 9 : 0
  // on the plan: set carbs for training and rest days. Extra calories go mostly to carbs, and a short day trims fat first
  if (r.cut !== null && r.plan && r.plan.on && r.plan.carbs) {
    let c = r.plan.carbs[r.train ? 0 : 1], f = r.plan.fat || 75
    const extra = T - (P || 0) * 4 - c * 4 - f * 9
    if (extra >= 0) { c += extra * 0.8 / 4; f += extra * 0.2 / 9 } else { const cutFat = Math.min(-extra, (f - 60) * 9); f -= cutFat / 9; c -= (-extra - cutFat) / 4 }
    return { protein: P || 0, fat: f, carbs: Math.max(0, c) }
  }
  return { protein: P || 0, fat, carbs: T ? Math.max(0, (T - (P || T * 0.06) * 4 - fat * 9) / 4) : 0 }
}
const hm = x => { const m = Math.round(x * 60); return Math.floor(m / 60) + "h " + String(m % 60).padStart(2, "0") + "m" }
const int = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",")
function tile(k, r) {
  const n = (x, f) => x === null ? "–" : f ? f(x) : int(x)
  const share = (a, b) => a !== null && b ? a / b : null
  const left = r.target && r.eaten !== null ? r.target - r.eaten : null
  switch (k) {
    case "eaten": return { t: "Eaten", v: n(r.eaten), s: r.target ? "of " + int(r.target) : "kcal", f: share(r.eaten, r.target), c: COL.blue }
    case "left": return { t: left !== null && left < 0 ? "Over" : "Left", v: left === null ? "–" : int(Math.abs(left)), s: r.cut !== null ? int(r.cut) + " deficit" : r.g.kcal ? "to target" : "to hold", f: null, c: COL.yellow }
    case "active": return { t: "Active", v: n(r.active), s: "kcal", f: null, c: COL.orange }
    case "normal": return { t: "Normal day", v: n(r.normal), s: "no exercise", f: null, c: COL.yellow }
    case "hold": return { t: "To hold", v: n(r.hold), s: "kcal today", f: null, c: COL.yellow }
    case "protein": return { t: "Protein", v: n(r.protein, x => int(x) + "g"), s: r.g.protein ? "of " + int(r.g.protein) + "g" : "today", f: share(r.protein, r.g.protein), c: COL.mint }
    case "macros": { const g = x => x === null ? "–" : int(x), G = macroGoals(r); return { t: "P / C / F", v: [r.protein, r.carbs, r.fat].map(g).join("/"), s: "grams", f: null, c: COL.mint, rows: [["Protein", r.protein, COL.mint, G.protein], ["Carbs", r.carbs, COL.yellow, G.carbs], ["Fat", r.fat, COL.orange, G.fat]] } }
    case "carbs": return { t: "Carbs", v: n(r.carbs, x => int(x) + "g"), s: "today", f: null, c: COL.yellow }
    case "fat": return { t: "Fat", v: n(r.fat, x => int(x) + "g"), s: "today", f: null, c: COL.orange }
    case "weight": return { t: "Weight", v: n(r.weight, x => x.toFixed(1)), s: r.g.weight ? "kg, goal " + r.g.weight : "kg", f: null, c: COL.white }
    case "steps": return { t: "Steps", v: n(r.steps), s: r.g.steps ? "of " + int(r.g.steps) : "today", f: share(r.steps, r.g.steps), c: COL.sky }
    case "heart": return { t: "Resting HR", v: n(r.heart), s: "bpm", f: null, c: COL.red }
    case "sleep": return r.score !== null ? { t: "Sleep", v: int(r.score), s: r.sleep !== null ? hm(r.sleep) : "score", f: r.score / 100, c: COL.violet } : { t: "Sleep", v: n(r.sleep, hm), s: r.sleep !== null ? "last night" : "not added", f: share(r.sleep, 8), c: COL.violet }
  }
  return null
}

// ---------- coach ----------
const mean = a => a.reduce((x, y) => x + y, 0) / a.length
// readings outside your normal, worst first. k is used so you are only notified once a day for each
// hazards first: last night's health readings, then eating too little, then older or milder things, then food habits
const RANK = { oxygen: 0, heart: 0, note: 0, sleep: 1, hrv: 1, stress: 1, score: 1, weight: 1, low: 1, lowp: 4, review: 5 }
const serious = (a, b) => (RANK[a.k] + (a.old && a.k !== "review" ? 2 : 0)) - (RANK[b.k] + (b.old && b.k !== "review" ? 2 : 0))
function concerns(s) {
  const out = [], t = dnum(dayKey(new Date())), H = Object.keys(s.hist).map(id => Object.assign({ n: dnum(id) }, s.hist[id])).sort((a, b) => a.n - b.n)
  const last = k => H.filter(d => d.n > t - 2 && d[k] !== undefined).pop()
  // oxygen: any dip in the last week stays up, with the night it happened
  const O = H.filter(d => d.n > t - 30 && d.oxygen !== undefined), dips = O.filter(d => d.oxygen < 85), o = dips.filter(d => d.n > t - 7).pop()
  if (o) {
    const night = o.n === t ? "last night" : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date((o.n - 1) * 864e5).getUTCDay()] + " night", since = O.filter(d => d.n > o.n).map(d => Math.round(d.oxygen) + "%")
    out.push({ k: "oxygen", old: o.n !== t, t: "Oxygen " + Math.round(o.oxygen) + "% " + night,
      why: "That was the lowest single reading of the night, not the average." + (since.length ? " Lowest since then: " + since.join(", ") + "." : "") + (dips.length > 2 ? " It has gone under 85% on " + dips.length + " of the last " + O.length + " nights recorded, so it is not a one-off. Wrist sensors often read low from a loose strap or lying on your arm, so wear it snugly for a week. If it keeps happening, show your GP, sooner if you snore heavily, wake gasping or feel tired in the day." : " A single dip is often a loose strap or lying on your arm. Wear the watch snugly and see if it repeats. If it does, or you snore heavily or wake up tired, mention it to your GP.") + " If you ever have chest pain or are struggling to breathe, call 999." })
  }
  const past = H.filter(d => d.n < t - 1 && d.heart).map(d => d.heart)
  let usual = s.cfg.usual.heart, sd = s.cfg.usual.spread
  if (past.length >= 10) { usual = mean(past); sd = Math.max(2.5, Math.sqrt(mean(past.map(v => (v - usual) ** 2)))) }
  const h = last("heart")
  if (h && h.heart >= usual + 2 * sd) out.push({ k: "heart", t: "Heart rate " + Math.round(h.heart) + ", usually " + Math.round(usual), why: "This is your resting heart rate. Poor sleep, alcohol, stress, a hard session or an illness starting can all raise it. Take training easy today, drink plenty and get an early night. If it stays high for several days or you feel unwell, speak to your GP or 111." })
  const sl = H.filter(d => d.n === t && d.sleep !== undefined).pop()
  if (sl && sl.sleep < 6) out.push({ k: "sleep", t: "Only " + sl.sleep.toFixed(1) + "h sleep last night", why: "One short night is normal and you will be hungrier than usual. Stick to planned meals, drop a set or two if you train, and stop caffeine after lunch." })
  const sc = H.filter(d => d.n === t && d.score !== undefined).pop()
  if (sc && sc.score < 60 && !(sl && sl.sleep < 6)) out.push({ k: "score", t: "Sleep score " + Math.round(sc.score) + ", poor night", why: "Garmin counts anything under 60 as poor. One bad night is normal. Eat as planned, drop a set or two if you train and get to bed earlier tonight." })
  // readings well away from your own last month
  const odd = (k, dir) => { const x = H.filter(d => d.n === t && d[k] !== undefined).pop(), a = H.filter(d => d.n < t && d.n > t - 30 && d[k] !== undefined).map(d => d[k]); if (!x || a.length < 7) return null; const u = mean(a), e = Math.sqrt(mean(a.map(v => (v - u) ** 2))) || 1; return (x[k] - u) * dir > 2 * e ? [Math.round(x[k]), Math.round(u)] : null }
  const st = odd("stress", 1), hv = odd("hrv", -1)
  if (st) out.push({ k: "stress", t: "Stress " + st[0] + ", usually " + st[1], why: "Your watch reads stress from your heartbeat, so hard training, alcohol, illness and a bad night raise it as well as worry. Do not skip meals, keep caffeine down and take a 20 minute walk." })
  if (hv) out.push({ k: "hrv", t: "HRV " + hv[0] + ", usually " + hv[1], why: "HRV is the tiny variation between heartbeats. Well below your usual often means you have not recovered yet. Train lighter today and get to bed early." })
  const pg = goalsNow(s).protein, fed = pg ? H.filter(d => d.n < t && d.n >= t - 4 && d.eaten > 1200 && d.protein !== undefined) : [], lowP = fed.filter(d => d.protein < pg * 0.7)
  if (lowP.length > 2) out.push({ k: "lowp", t: "Protein low " + lowP.length + " of " + fed.length + " days", why: "Those days were under " + int(pg * 0.7) + "g against your goal of " + int(pg) + "g. One day does not matter, but a run of them makes it harder to keep strength. Put a proper protein source in every meal." })
  const wk = (a, b) => H.filter(d => d.n > a && d.n <= b && d.weight).map(d => d.weight), w1 = wk(t - 7, t), w0 = wk(t - 14, t - 7)
  if (w1.length > 2 && w0.length > 2 && (mean(w0) - mean(w1)) / mean(w0) > 0.01) out.push({ k: "weight", t: "Losing weight too fast", why: "You are down " + (mean(w0) - mean(w1)).toFixed(1) + " kg on last week, over 1% of your bodyweight. Unless it is the first week of your cut, eat about 200 to 300 kcal more a day to protect your strength." })
  // once the cut has run a fortnight, say when your weight means the plan should be looked at again
  const pl = planNow(s)
  if (pl && pl.on) {
    const from = dayNo(pl.since || pl.start), W = H.filter(d => d.weight), a = W.filter(d => d.n <= from + 3 && d.n > from - 15).pop(), b = W[W.length - 1]
    if (a && b && b.n - a.n >= 13) {
      const lost = a.weight - b.weight, rate = lost / ((b.n - a.n) / 7), plan = (goalsNow(s).deficit || 500) * 7 / 7700, tell = " Tell Claude your latest weight and it will update your plan."
      if (rate > Math.max(0.5, plan * 1.7)) out.push({ k: "review", t: "Losing " + rate.toFixed(1) + "kg a week: too fast", why: "That is quicker than we want and could cost you strength. You need to eat a bit more." + tell })
      else if (lost >= 1) out.push({ k: "review", old: true, t: "Down " + lost.toFixed(1) + "kg: time to review", why: "It is working, at about " + rate.toFixed(1) + "kg a week. As you get lighter you burn a little less, so the numbers need a check." + tell })
      else if (b.n - a.n >= 27 && rate < plan * 0.4) out.push({ k: "review", old: true, t: "Weight steady: time to review", why: "Four weeks with little change. First check everything is logged, including oils, sauces and drinks. If it is, the deficit needs a small change." + tell })
    }
  }
  const min = goalsNow(s).min, low = min ? H.filter(d => d.n < t && d.n >= t - 3 && d.eaten && d.eaten < min) : []
  if (low.length > 1) out.push({ k: "low", t: "Under your minimum " + low.length + " days", why: low.length + " of the last 3 days were under " + int(min) + " kcal. Either food is missing from Cronometer or you need to eat more." })
  // Claude's message covers the overnight readings, so it replaces the phone's own guesses at them
  const note = noteNow(s)
  if (note) {
    const rest = out.filter(x => !["oxygen", "heart", "sleep", "score", "stress", "hrv"].includes(x.k))
    if (note.level !== "ok") rest.unshift({ k: "note", old: note.level === "watch" || note.age > 0, t: note.title, d: note.line, why: note.why + (note.age ? "\n(From yesterday morning.)" : "") })
    return rest.sort(serious)
  }
  return out.sort(serious)
}
// the line that is always on the large widget. It only claims what it could check today
const DO = {
  oxygen: "Wear your watch snugly tonight", heart: "Go easier today and get an early night", sleep: "Eat as planned, no caffeine after lunch", score: "Drop a set or two, bed earlier tonight",
  stress: "20 minute walk, and don't skip meals", hrv: "Train lighter and get to bed early", weight: "Eat 200 to 300 kcal more a day", low: "Eat more, or log what's missing", lowp: "Fix it at breakfast, not at tea", review: "Tell Claude and it updates your plan"
}
function health(s) {
  const c = concerns(s)
  // always the most serious one. The rest are counted beside it and listed under See why
  const x = c[0]
  if (x) return { bad: true, old: x.old, t: x.t + (c.length > 1 ? " +" + (c.length - 1) : ""), d: x.d || DO[x.k] || "" }
  const note = noteNow(s)
  if (note) return { bad: false, t: note.title, d: note.line || "Train and eat as normal" }
  if (!s.key) return { bad: false, t: "Health message needs its key" }
  const d = s.hist[dayKey(new Date())] || {}, ok = []
  if (d.sleep !== undefined || d.score !== undefined) ok.push("sleep")
  if (d.heart !== undefined) ok.push("heart rate")
  if (d.oxygen !== undefined) ok.push("oxygen")
  return { bad: false, t: ok.length ? "Nothing unusual: " + ok.join(", ") : s.noteErr ? "Health message: " + s.noteErr : "Waiting for the health message" }
}
// examples only, cut down by your foods to avoid
const SOURCES = {
  protein: ["chicken", "fish", "lean beef", "eggs", "tofu", "beans"],
  light: ["skyr", "cottage cheese", "a whey shake", "eggs", "tofu"],
  carbs: ["rice", "potatoes", "pasta", "oats", "bread"]
}
const MEAT = "chicken|turkey|beef|steak|mince|sirloin", FISH = "tuna|salmon|prawn|cod|fish", DAIRY = "skyr|yoghurt|whey|milk|cheese|butter"
const ALSO = {
  fish: FISH, seafood: FISH, shellfish: "prawn", meat: MEAT, dairy: DAIRY, lactose: DAIRY, milk: DAIRY,
  gluten: "toast|bread|pasta|noodle|oats|porridge|wrap|soup|soy sauce", wheat: "toast|bread|pasta|noodle|wrap|soup|soy sauce", egg: "egg|omelette|mayo|noodle", eggs: "egg|omelette|mayo|noodle",
  soy: "tofu|soy|edamame", soya: "tofu|soy|edamame", nuts: "peanut", nut: "peanut", vegetarian: MEAT + "|" + FISH, veggie: MEAT + "|" + FISH, vegan: MEAT + "|" + FISH + "|" + DAIRY + "|egg|omelette|mayo", redmeat: "beef|steak|mince|sirloin", beef: "beef|steak|sirloin"
}
function some(group, s) {
  const bad = String(s.cfg.avoid || "").toLowerCase().split(/[^a-z]+/).filter(x => x.length > 2).map(x => ALSO[x] || x.replace(/(oe)?s$/, m => m === "oes" ? "o" : ""))
  const ok = SOURCES[group].filter(f => !bad.some(b => new RegExp(b).test(f))).slice(0, 4)
  return ok.length > 1 ? ok.slice(0, -1).join(", ") + " or " + ok[ok.length - 1] : ok[0] || "whatever suits you"
}
// which meal comes next, from the clock and from when your calories last went up
function nextMeal(r) {
  const had = (from, min) => r.ate.some(([h, k]) => h >= from && k >= min), h = r.hour
  if (h < 4 || h >= (r.plan ? r.plan.close : 22)) return null
  if (h < 10.5 && !had(4, 150)) return "Breakfast"
  if (h < 14.5 && !had(11.5, 250)) return "Lunch"
  // a late lunch can land after 16:30, so with a lot still to eat it is still tea next
  if (h < 21.5 && (!had(16.5, 300) || (r.target && r.target - (r.eaten || 0) > 800))) return "Tea"
  return "Supper"
}
// compares protein, carbs and fat with how far through the day's calories you are, and picks out what is furthest off
function mealPlan(s, r) {
  const slot = nextMeal(r)
  if (!slot) return null
  const T = r.target, P = r.g.protein, left = T ? T - (r.eaten || 0) : null, pLeft = P ? Math.max(0, P - (r.protein || 0)) : 0
  const share = { Breakfast: 0.25, Lunch: 0.35, Tea: 0.7, Supper: 1 }[slot]
  const p5 = Math.min(slot === "Supper" ? 40 : 60, Math.max(slot === "Supper" ? 15 : 25, Math.round(pLeft * share / 5) * 5)), kcal = left === null ? null : Math.max(0, Math.round(left * share / 50) * 50)
  const done = T && r.eaten ? r.eaten / T : null, fatT = macroGoals(r).fat, carbT = macroGoals(r).carbs
  const off = (v, goal) => done === null || v === null || !(goal > 0) ? 0 : v / goal - done
  return { slot, left, pLeft, p5, kcal, p: off(r.protein, P), c: off(r.carbs, carbT), f: off(r.fat, fatT), carbT, fatT }
}
const FEEL = { good: "Good", stressed: "Stressed", tired: "Tired", hungry: "Hungry", sore: "Sore", ill: "Ill" }
function coach(s, r) {
  const m = (k, t, d, why) => ({ k, t, d, why: why || d }), h = r.hour, c = concerns(s).map(x => x.k), plan = mealPlan(s, r)
  const nextUp = !plan ? "A light meal if you are hungry" : plan.p5 >= 25 ? plan.slot + ": about " + plan.p5 + "g protein" : plan.slot + ": keep it light"
  const feel = s.feel && s.feel.day === dayKey(new Date()) ? s.feel.k : null
  const left = r.g.kcal && r.eaten !== null ? r.g.kcal - r.eaten : null, p = r.g.protein && r.protein !== null ? r.g.protein - r.protein : null
  if (feel === "ill") return m("ill", "Rest today, no training", "Fluids, then plain food if you can", "Skip training until you feel better and do not cut calories while ill. Eat what you can manage. If you get worse or are worried, contact 111 or your GP. For chest pain, fainting or severe breathlessness, call 999.")
  if (left !== null && left < 0 && r.active === null) return m("sync", "Has your workout synced?", "Open Garmin Connect for a moment", "You are " + int(-left) + " kcal over, but there are no active calories for today yet. If you have trained or walked much, your target will go up once Garmin syncs.")
  if (left !== null && left < 0) return m("over", "Over by " + int(-left) + " kcal", "Leave it there. Normal eating tomorrow", "One day over will not undo your progress. Do not skip meals tomorrow to make up for it.")
  if (r.eaten && r.g.min && r.eaten < r.g.min && h >= 20) return m("min", "Eat " + int(r.g.min - r.eaten) + " kcal more tonight", nextUp, "You are under your calorie minimum. Under-eating is the quickest way to lose strength on a cut.")
  if (feel === "stressed") return m("stressed", "Stressed: eat a proper meal", nextUp + ", then a walk", "Food will not fix stress, but skipping meals and extra caffeine make it worse. Have a normal meal with carbs and protein, take a 20 minute walk, and keep training to your main lift if you still want to go.")
  if (feel === "tired") return m("tired", "Take it easier today", nextUp, "You said you are tired. Train if you feel fine, but drop a set or two. No caffeine after lunch, eat your normal calories and aim for bed an hour earlier.")
  if (feel === "sore") return m("sore", "Sore: move, don't max out", nextUp, "Normal muscle soreness is fine to train around, so work a different muscle group. Sharp or joint pain is different: stop and get it checked.")
  if (!r.at) return m("setup", "Waiting for your data", "Run the Cut data shortcut")
  // before a planned session that has not happened yet
  const poorly = (n => n && !n.age && n.level === "alert" && n.rest)(noteNow(s)) // no gym nudges on a day the health message says to back off
  const gym = r.plan && r.plan.day, sent = r.fresh && (r.active || 0) > 250 && (!gym || h >= (gym[5] || gym[1]) + 0.5) // walking about at work is not a session
  if (gym && !poorly && !sent && !["tired", "stressed", "sore"].includes(feel) && h >= gym[1] && h < gym[2] && (r.carbs || 0) < (gym[4] || 60)) return m("gym", "Fuel up for " + gym[0], r.carbs >= 80 ? "Snack now: 40 to 60g of carbs" : r.carbs ? "Only " + int(r.carbs) + "g carbs so far. Add 40 to 60g" : "No carbs logged. 40 to 60g beforehand", "You usually train " + gym[0] + " today, and you have logged " + (r.carbs ? int(r.carbs) + "g of carbs" : "no carbs") + " so far. Good carbs: " + some("carbs", s) + ", or a bagel or banana. If you are resting today or have already trained, ignore this.")
  // Claude's own coaching for today, written from yesterday's food, training and sleep
  const note = noteNow(s), tip = w => note && !note.age && (note.tips || []).find(x => x.when === w), say2 = x => m("tip-" + x.when, x.title, x.line, x.why)
  if (h >= 5 && h < 11.5 && !sent && tip("morning")) return say2(tip("morning"))
  // tonight's instruction, written after the day's session, stress and food are in. It leads until you have eaten tea
  if (h >= 16.5 && tip("home") && plan && plan.slot === "Tea") return say2(tip("home"))
  if (sent && h < 19 && plan && plan.slot !== "Supper" && tip("aftergym")) return say2(tip("aftergym"))
  const tomorrow = r.plan && r.plan.next
  if (!plan) return m("night", "Kitchen closed, wind down", tomorrow ? tomorrow[0][0].toUpperCase() + tomorrow[0].slice(1) + " tomorrow, so aim for 8 hours" : r.plan ? "Rest day tomorrow, so recover well" : "Aim for 8 hours tonight")
  const { slot, left: now, pLeft, p5, kcal } = plan, low = slot === "Supper" || slot === "Breakfast" ? "light" : "protein", S = slot + ": "
  if (slot === "Supper" && !r.eaten) return m("nolog", "No food logged today", "Add what you've had to Cronometer")
  if (slot === "Supper" && now !== null && now < 130 && pLeft < 20) return tip("evening") ? say2(tip("evening")) : m("ok", "That's you done for today", "Calories and protein are covered")
  const proteins = ""
  if (!r.eaten) return m("meal" + slot, h < 12 ? "Front-load your protein" : "Nothing logged yet today", h < 12 ? "40g by lunch makes tonight easy" : "Log it and I can plan the rest", "With no food logged I can only go by the time of day." + proteins + " It gets more exact once today's food is in Cronometer.")
  const g = (x, goal) => int(x) + "g of about " + int(goal) + "g"
  const facts = "So far: " + int(r.eaten) + " of " + int(r.target || 0) + " kcal" + (r.cut !== null ? " (a " + int(r.cut) + " kcal deficit" + (r.cut < r.want ? ", kept smaller so you stay above your minimum" : "") + ")" : "") + (r.protein !== null && r.g.protein ? ", protein " + int(r.protein) + "g of " + int(r.g.protein) + "g" : "") + (r.carbs !== null ? ", carbs " + g(r.carbs, plan.carbT) : "") + (r.fat !== null ? ", fat " + g(r.fat, plan.fatT) : "") + "."
  const size = kcal > 150 ? " Around " + int(kcal) + " kcal would suit this meal." + (slot === "Tea" ? " That leaves room for supper." : "") : ""
  const rest = c.some(k => ["sleep", "score", "heart", "hrv", "stress"].includes(k)) || (noteNow(s) || {}).rest ? " Your readings say you are under-recovered, so skip caffeine now and get an early night." : ""
  const veg = feel === "hungry" ? " Fill half the plate with veg, it keeps you full for few calories." : ""
  const say = (_, title, d, why) => m("meal" + slot, title, d, why + " " + facts + size + rest + veg)
  // say what the numbers mean, not what protein is
  const part = slot.toLowerCase(), pct = (v, goal) => Math.round(v / goal * 100) + "%", left2 = (v, goal) => int(Math.max(0, goal - v)), over = plan.f > 0.12 ? "fat" : plan.c > 0.12 && r.protein !== null && plan.p < 0 ? "carbs" : null
  const nm = tomorrow ? tomorrow[0] : null
  if (now !== null && now < 250) return say("", int(Math.max(0, now)) + " kcal left today", pLeft > 20 ? "Spend it on protein, " + int(pLeft) + "g to go" : "Protein's covered, so stop when full", "You are nearly at your calories" + (r.g.kcal ? "" : " for holding your weight") + ". If you are properly hungry, eat something lean rather than going to bed empty.")
  if (slot === "Supper" && tip("evening") && pLeft < 45) return say2(tip("evening"))
  if (slot === "Tea" && h >= 19 && now > 900) return say("", int(now) + " kcal still to eat", "This is where you lose strength", "A gap this big late in the day usually ends in under-eating. Have a full tea now and a proper supper. If you have eaten and not logged it, log it.")
  if (r.protein !== null && pLeft > 20 && plan.p < -0.08) return say("", "Protein " + int(Math.max(1, r.g.protein * r.eaten / r.target - r.protein)) + "g behind pace", over === "fat" ? p5 + "g at " + part + ", only " + left2(r.fat, plan.fatT) + "g fat left" : slot === "Tea" || slot === "Lunch" ? p5 + "g at " + part + ", " + int(Math.max(0, pLeft - p5)) + "g after that" : p5 + "g now closes most of it", "You have eaten " + pct(r.eaten, r.target) + " of your calories but only " + pct(r.protein, r.g.protein) + " of your protein, so what is left has to be leaner than what you have had." + (over === "fat" ? " Fat is the reason: it is at " + pct(r.fat, plan.fatT) + ". Swap the fattier cut, cheese or pastry for something lean." : ""))
  if (over === "fat") return say("", "Fat's at " + pct(r.fat, plan.fatT) + " already", "Carbs and lean protein from here", "Fat has run ahead of everything else. It does not hurt one day, but it crowds out the carbs that fuel your sessions.")
  if (r.carbs !== null && plan.c < -0.1) return say("", (r.active > 350 ? "Refuel: " : "") + left2(r.carbs, plan.carbT) + "g carbs to go", nm ? "Have most now, it's " + nm + " tomorrow" : "Have most of them at this meal", "Carbs are the thing furthest behind" + (r.active > 350 ? " and you have burned " + int(r.active) + " active kcal" : "") + "." + (nm ? " What you eat tonight is what you train " + nm + " on tomorrow." : ""))
  if (over === "carbs") return say("", "Carbs at " + pct(r.carbs, plan.carbT) + ", protein " + pct(r.protein, r.g.protein), "Flip it: protein first at " + part, "Nothing wrong with the carbs, you have just had them early. Build the next meal around protein.")
  return say("", "On track: " + int(kcal || now || 0) + " kcal for " + part, p5 + "g protein keeps you there", "Protein, carbs and fat are all moving in step with your calories. Nothing to fix.")
}
// at most one coach message every 3 hours, and each concern once a day
async function notify(s) {
  if (!s.cfg.push) return
  const now = new Date(), day = dayKey(now), h = now.getHours()
  const send = async (title, body) => { const n = new Notification(); n.title = title; n.body = body; n.openURL = link("why"); await n.schedule() }
  for (const c of concerns(s)) if (!c.old && s.told[c.k] !== day) { s.told[c.k] = day; await send(c.t, c.why) }
  const m = coach(s, readings(s))
  // wait until the meal is near before sending it
  const soon = { mealBreakfast: 7, mealLunch: 11.5, mealTea: 16, mealSupper: 19.5 }[m.k] || 0
  if (h >= 8 && h < 22 && readings(s).hour >= soon && !["ok", "setup", "nofood", "gym", "tip-home"].includes(m.k) && s.told.coach !== m.k + day && now - (s.told.at || 0) > 3 * 36e5) { s.told.coach = m.k + day; s.told.at = +now; await send(m.t, m.d) }
  await book(s, send)
  store(s)
}
// book the next pre-gym reminder with iOS, and cancel today's once you have eaten or trained
async function book(s) {
  try {
    const p = planNow(s); if (!p) return
    const now = new Date(), r = readings(s), ids = ["cut-gym-0", "cut-gym-1"]
    Notification.removePending(ids)
    for (const [i, g] of [[0, p.day], [1, p.next]]) {
      if (!g || !g[3] || (!i && (n => n && !n.age && n.level === "alert" && n.rest)(noteNow(s)))) continue
      const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, Math.floor(g[3]), Math.round(g[3] % 1 * 60))
      if (at <= now || (!i && r.fresh && ((r.carbs || 0) >= (g[4] || 60) || ((r.active || 0) > 250 && r.hour >= (g[5] || g[1]) + 0.5)))) continue
      const n = new Notification(); n.identifier = ids[i]; n.title = g[0][0].toUpperCase() + g[0].slice(1) + " today"; n.body = "If you haven't had carbs yet, get 40 to 60g in now. Too close to the session and it just sits there."
      n.openURL = link("why"); n.setTriggerDate(at); await n.schedule()
    }
  } catch (e) {}
}
function link(show) { const u = URLScheme.forRunningScript(); return u + (u.includes("?") ? "&" : "?") + "show=" + show }

// ---------- drawing ----------
function size(family) {
  const h = Math.max(Device.screenSize().width, Device.screenSize().height)
  const T = [[956, 170, 364, 382], [932, 170, 364, 382], [926, 170, 364, 382], [912, 162, 342, 358], [896, 169, 360, 379], [874, 162, 342, 358], [852, 158, 338, 354], [844, 158, 338, 354], [812, 155, 329, 345], [736, 157, 348, 351], [667, 148, 321, 324], [0, 141, 292, 311]]
  const m = T.find(x => h >= x[0])
  return family === "small" ? new Size(m[1], m[1]) : family === "medium" ? new Size(m[2], m[1]) : new Size(m[2], m[3])
}
function paint(family, keys, s) {
  const r = readings(s), z = size(family), W = z.width, H = z.height, cfg = s.cfg
  const x = new DrawContext()
  x.size = z; x.respectScreenScale = true; x.opaque = true
  const th = THEMES[cfg.theme] || THEMES.Glass
  x.setFillColor(new Color(th.base)); x.fillRect(new Rect(0, 0, W, H))
  const big = Math.max(W, H)
  for (const [c, px, py, q] of th.blobs) for (let i = 0; i < 46; i++) {
    const rad = big * q * (1 - i / 46)
    x.setFillColor(new Color(c, 0.026)); x.fillEllipse(new Rect(px * W - rad, py * H - rad, rad * 2, rad * 2))
  }
  const text = (t, a, b, w, sz, col, how, heavy) => {
    t = String(t)
    const f = Math.min(sz, w / Math.max(1, t.length * (heavy ? 0.68 : 0.62)))
    x.setFont(heavy ? Font.blackRoundedSystemFont(f) : Font.semiboldRoundedSystemFont(f))
    x.setTextColor(new Color(col))
    how === "c" ? x.setTextAlignedCenter() : how === "r" ? x.setTextAlignedRight() : x.setTextAlignedLeft()
    x.drawTextInRect(t, new Rect(a, b + (sz - f) * 0.6, w, f * 1.4))
  }
  const box = (a, b, w, h, rad) => {
    const p = new Path(); p.addRoundedRect(new Rect(a, b, w, h), rad, rad)
    x.addPath(p); x.setFillColor(new Color("ffffff", cfg.theme === "Black" ? 0.11 : 0.13)); x.fillPath()
    const e = new Path(); e.addRoundedRect(new Rect(a + 0.5, b + 0.5, w - 1, h - 1), rad, rad)
    x.addPath(e); x.setStrokeColor(new Color("ffffff", 0.24)); x.setLineWidth(1); x.strokePath()
  }
  const ring = (cx, cy, rad, wd, f, col) => {
    x.setLineWidth(wd); x.setStrokeColor(new Color("ffffff", 0.16))
    x.strokeEllipse(new Rect(cx - rad, cy - rad, rad * 2, rad * 2))
    if (!(f > 0)) return
    f = Math.min(1, f)
    const at = q => new Point(cx + rad * Math.sin(q * 2 * Math.PI), cy - rad * Math.cos(q * 2 * Math.PI))
    const p = new Path(), n = Math.max(2, Math.ceil(f * 72)); p.move(at(0))
    for (let i = 1; i <= n; i++) p.addLine(at(f * i / n))
    x.addPath(p); x.setStrokeColor(new Color(col)); x.strokePath()
    x.setFillColor(new Color(col))
    for (const q of [0, f]) { const o = at(q); x.fillEllipse(new Rect(o.x - wd / 2, o.y - wd / 2, wd, wd)) }
  }
  const SOFT = "d3dde6"
  // the first tile is the big ring
  const hero = (t, cx, cy, rad) => {
    const wd = rad * 0.17
    ring(cx, cy, rad - wd / 2, wd, t.f, t.c)
    const w = (rad - wd) * 1.75
    text(t.t, cx - w / 2, cy - rad * 0.5, w, rad * 0.22, "ffffff", "c")
    text(t.v, cx - w / 2, cy - rad * 0.27, w, rad * 0.46, "ffffff", "c", true)
    text(t.s, cx - w / 2, cy + rad * 0.29, w, rad * 0.2, SOFT, "c")
  }
  const cell = (t, a, b, w, h) => {
    if (!t) return
    const round = t.f !== null && w > 60 && h >= 58 && Math.abs(w - h) < 44
    if (round) {
      const rad = Math.min(w, h) / 2, cx = a + w / 2, cy = b + h / 2
      ring(cx, cy, rad - 3, 6, t.f, t.c)
      const q = rad * 1.5
      text(t.t, cx - q / 2, cy - rad * 0.55, q, rad * 0.27, "ffffff", "c")
      text(t.v, cx - q / 2, cy - rad * 0.29, q, rad * 0.48, "ffffff", "c", true)
      text(t.s, cx - q / 2, cy + rad * 0.27, q, rad * 0.24, SOFT, "c")
      return
    }
    box(a, b, w, h, Math.min(18, h * 0.28))
    if (t.rows) {
      const lh = (h - 12) / 3, z = Math.min(12.5, lh * 0.66)
      const tight = w < 110, goals = t.rows.some(q => q[3] > 0), gw = goals ? w * 0.27 : 0, pad = tight ? 8 : 10
      t.rows.forEach(([n, v, c, goal], i) => {
        const y = b + 6 + i * lh + (lh - z * 1.3) / 2, x0 = a + w - pad - gw
        text(goals && tight ? n.slice(0, 4) : n, a + pad, y, w * (goals ? 0.4 : 0.56) - pad, z, "ffffff")
        text(v === null ? "–" : int(v) + (goals ? "" : "g"), a + w * (goals ? 0.4 : 0.54), y, x0 - a - w * (goals ? 0.4 : 0.54), z * 1.12, c, "r", true)
        if (goal > 0) text("/" + int(goal), x0, y, gw, z, SOFT)
      })
      return
    }
    const k = Math.min(1, h / 74), u = 10
    text(t.t, a + u, b + h * 0.12, w - u * 2, 12 * k, "ffffff")
    text(t.v, a + u, b + h * 0.31, w - u * 2, 25 * k, t.c, "l", true)
    text(t.s, a + u, b + h * 0.7, w - u * 2, 11.5 * k, SOFT)
  }
  const list = keys.map(k => tile(k, r)), bad = concerns(s).filter(c => !c.old), msg = coach(s, r)
  const stamp = r.at ? (r.fresh ? "Updated " : "Old, ") + String(r.at.getHours()).padStart(2, "0") + ":" + String(r.at.getMinutes()).padStart(2, "0") : "No data yet"
  const M = 14, G = 8
  if (family === "small") {
    if (list[0]) hero(list[0], W / 2, H / 2 - 7, H / 2 - M - 5)
    text(stamp, M, H - 21, W - M * 2, 10, SOFT, "c")
  } else if (family === "medium") {
    const d = H - M * 2 - 12
    if (list[0]) hero(list[0], M + d / 2, M + d / 2, d / 2)
    text(stamp, M, H - 22, d, 10, SOFT, "c")
    const a = M + d + 12, w = (W - a - M - G) / 2, foot = cfg.tip ? 17 : 0, h = (H - M * 2 - G - foot) / 2
    list.slice(1, 5).forEach((t, i) => cell(t, a + (i % 2) * (w + G), M + Math.floor(i / 2) * (h + G), w, h))
    if (cfg.tip) text(bad.length ? bad[0].t : msg.t + ". " + msg.d, a, H - 26, W - a - M, 11.5, bad.length ? COL.red : "ffffff")
  } else {
    const day = r.at || new Date(), now = new Date()
    text(["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][now.getDay()], M + 2, M - 2, W * 0.5, 18, "ffffff", "l", true)
    text(stamp, W * 0.55, M + 3, W * 0.45 - M - 2, 11, SOFT, "r")
    const top = M + 26, foot = footer(s), w3 = (W - M * 2 - G * 2) / 3
    const h3 = Math.min(w3, (H - top - M - foot) * 0.335), hh = H - top - M - foot - h3 - G, d = hh - 4
    if (list[0]) hero(list[0], M + d / 2 + 2, top + hh / 2, d / 2)
    const a = M + d + 14, w = W - M - a, h = (hh - G * 2) / 3
    // three rows beside the ring, then three along the bottom
    list.slice(1, 4).forEach((t, i) => {
      if (!t) return
      const b = top + i * (h + G)
      box(a, b, w, h, Math.min(16, h * 0.35))
      text(t.t, a + 11, b + h / 2 - 14, w * 0.56 - 11, 12, "ffffff")
      text(t.s, a + 11, b + h / 2 + 1, w * 0.5 - 11, 10.5, SOFT)
      text(t.v, a + w * 0.55, b + h / 2 - 14, w * 0.45 - 11, 23, t.c, "r", true)
    })
    // the protein, carbs and fat tile needs more room than the others
    const low = list.slice(4, 7), wide = low.map(t => t && t.rows ? 1.5 : 1), unit = (W - M * 2 - G * 2) / (wide.reduce((p, q) => p + q, 0) + 3 - low.length)
    let at = M
    low.forEach((t, i) => { cell(t, at, top + hh + G, unit * wide[i], h3); at += unit * wide[i] + G })
    if (cfg.tip) {
      const y = H - M - 46
      const hl = health(s)
      const tall = hl.d ? 48 : 29, ty = y - 7 - tall, tone = hl.bad ? hl.old ? COL.orange : COL.red : COL.mint
      box(M, ty, W - M * 2, tall, hl.d ? 17 : 14)
      text(hl.t, M + 13, ty + (hl.d ? 6 : 6), W - M * 2 - (hl.bad ? 88 : 26), hl.d ? 15 : 12.5, tone, "l", !!hl.d)
      if (hl.d) text(hl.d, M + 13, ty + 26, W - M * 2 - 26, 12.5, "ffffff")
      if (hl.bad) text("See why", W - M - 73, ty + 8, 60, 11.5, SOFT, "r")
      box(M, y, W - M * 2, 46, 17)
      text(msg.t, M + 13, y + 6, W - M * 2 - 26, 14, "ffffff", "l", true)
      text(msg.d, M + 13, y + 24, W - M * 2 - 26, 12.5, SOFT)
    }
  }
  return x.getImage()
}
const footer = s => s.cfg.tip ? 90 + (health(s).d ? 19 : 0) : 0
function build(family, keys, s) {
  const w = new ListWidget()
  w.backgroundColor = new Color((THEMES[s.cfg.theme] || THEMES.Glass).base)
  w.backgroundImage = paint(family, keys, s)
  if (s.cfg.open === "Dashboard" && DASH) w.url = DASH
  // tapping the bottom strip opens the explanation, the rest opens your choice
  if (family !== "small" && s.cfg.tip) {
    const z = size(family); w.setPadding(0, 0, 0, 0); w.addSpacer()
    const st = w.addStack(); st.size = new Size(z.width, family === "large" ? footer(s) + 10 : 32); st.url = link("why"); st.addSpacer()
  }
  w.refreshAfterDate = new Date(Date.now() + 15 * 60000)
  return w
}
const fam = f => f === "small" || f === "medium" ? f : "large"
// a widget can have its own tiles: put for example  protein, weight, steps  in its Parameter box
function keysFor(f, s, param) {
  const p = String(param || "").toLowerCase().split(/[\s,]+/).filter(k => TILES[k])
  return p.length ? p : s.cfg.tiles[f]
}

// ---------- settings menu ----------
async function pick(title, options, message) {
  const a = new Alert(); a.title = title; if (message) a.message = message
  options.forEach(o => a.addAction(o)); a.addCancelAction("Back")
  return await a.presentSheet()
}
async function ask(title, message, value) {
  const a = new Alert(); a.title = title; a.message = message
  a.addTextField("Number", value ? String(value) : "").setDecimalPadKeyboard()
  a.addAction("Save"); a.addCancelAction("Cancel")
  return await a.presentAlert() === -1 ? undefined : a.textFieldValue(0).trim()
}
async function show(f, s) {
  const w = build(f, keysFor(f, s), s)
  f === "small" ? await w.presentSmall() : f === "medium" ? await w.presentMedium() : await w.presentLarge()
}
async function menuTiles(s) {
  const sizes = ["small", "medium", "large"], i = await pick("Which size?", ["Small", "Medium", "Large"])
  if (i < 0) return
  const f = sizes[i], room = { small: 1, medium: 5, large: 7 }[f], all = Object.keys(TILES)
  for (;;) {
    const cur = s.cfg.tiles[f].slice(0, room); while (cur.length < room) cur.push("none")
    const at = await pick("Tap a tile to change it", cur.map((k, n) => (n ? n + 1 + ". " : "Big ring: ") + TILES[k]).concat("See how it looks"))
    if (at < 0) return
    if (at === room) { await show(f, s); continue }
    const to = await pick("Show what here?", all.map(k => TILES[k]))
    if (to < 0) continue
    // swap when that tile is already on the widget
    const old = cur.indexOf(all[to]); if (old >= 0 && all[to] !== "none") cur[old] = cur[at]
    cur[at] = all[to]; s.cfg.tiles[f] = cur; store(s)
  }
}
async function menuGoals(s) {
  const F = [["deficit", "Daily deficit", "For your cut, like 600. Your target becomes what you burn that day minus this. Leave blank when not cutting"], ["kcal", "Calories a day", "A fixed number. Leave blank to use what you burn. A daily deficit replaces it"], ["protein", "Protein (g)", ""], ["weight", "Goal weight (kg)", ""], ["steps", "Steps a day", ""], ["min", "Calorie minimum", "The coach warns you if you go under"], ["bmr", "Resting calories", "The BMR figure in your eufy app"]]
  for (;;) {
    const g = s.cfg.goals, p = planNow(s), i = await pick("Targets", F.map(([k, n]) => n + ": " + (g[k] || "not set")), p ? "Claude's plan " + (p.on ? "is on" : "starts " + p.start.split("-").reverse().join("/")) + ": " + int(p.deficit) + " deficit, never under " + int(p.min) + " kcal. " + (x => x ? "From " + x.from.split("-").reverse().join("/") + ": " + int(x.deficit) + " deficit, never under " + int(x.min) + ". " : "")((p.steps || []).find(x => dnum(dayKey(new Date())) < dayNo(x.from))) + "A number you type here wins over the plan." : undefined)
    if (i < 0) return
    const k = F[i][0], v = await ask(F[i][1], F[i][2], g[k])
    if (v === undefined) continue
    g[k] = toNum(v) || 0
    if (k === "bmr") g.bmrAt = readings(s).weight || 0
    store(s)
  }
}
async function why(s) {
  const c = concerns(s), m = coach(s, readings(s)), a = new Alert()
  a.title = c.length ? c.length === 1 ? "Outside your normal" : c.length + " things outside your normal" : m.t
  const fine = noteNow(s)
  a.message = (fine && fine.level === "ok" ? fine.title + "\n" + fine.why + "\n\n" : "") + c.map(x => x.t + "\n" + x.why).concat((c.length ? m.t + "\n" : "") + m.d + (m.why !== m.d ? "\n" + m.why : "")).join("\n\n") + "\n\nThis is general advice from your watch and food log, not a diagnosis."
  a.addAction("How do I feel?"); a.addAction("Open dashboard"); a.addCancelAction("Close")
  const i = await a.presentAlert()
  if (i === 0) await feeling(s)
  if (i === 1 && DASH) Safari.open(DASH)
}
// one line per day, like: 2026-01-31 oxygen=92 score=80 sleep=7:45 heart=55 hrv=70 stress=25
async function pasteIn(s) {
  const t = String(Pasteboard.paste() || ""), a = new Alert(), F = { oxygen: [50, 100], score: [1, 100], sleep: [0.5, 16], heart: [30, 120], hrv: [5, 250], stress: [1, 100] }, today = dnum(dayKey(new Date()))
  let n = 0
  const key = t.match(/cutkey:([A-Za-z0-9+\/]{43}=)/)
  if (key) {
    s.key = key[1]; s.noteAt = 0; keepSafe(s); store(s)
    const got = await getNote(s, true)
    a.title = got === "wrong key" ? "That key doesn't fit" : "Key saved"
    a.message = got === "ok" ? "Today's message: " + s.note.title : got === "wrong key" ? "Copy the whole key from Claude and try again." : "But I could not get the message: " + got + ". It will keep trying."
    a.addAction("OK"); await a.presentAlert(); return
  }
  for (const line of t.split(/\r?\n/)) {
    const d = line.match(/(\d{4})-(\d{1,2})-(\d{1,2})/)
    if (!d) continue
    const id = +d[1] + "-" + +d[2] + "-" + +d[3], add = {}
    if (dnum(id) > today || dnum(id) < today - 59) continue
    for (const [, k, v, mm] of line.matchAll(/([a-z]+)=(\d+(?:\.\d+)?)(?::(\d\d))?/gi)) { const f = F[k.toLowerCase()], x = +v + (mm ? mm / 60 : 0); if (f && x >= f[0] && x <= f[1]) add[k.toLowerCase()] = x }
    if (Object.keys(add).length) { s.hist[id] = Object.assign({}, s.hist[id], add); n++ }
  }
  if (n) store(s)
  a.title = n ? n + (n === 1 ? " day" : " days") + " saved" : "Nothing to paste"
  a.message = n ? health(s).t : "Copy the key or readings from Claude first, then tap this again."
  a.addAction("OK"); await a.presentAlert()
}
async function feeling(s) {
  const k = Object.keys(FEEL), i = await pick("How do you feel today?", k.map(x => FEEL[x]).concat("Clear"))
  if (i < 0) return
  s.feel = k[i] ? { k: k[i], day: dayKey(new Date()) } : null; store(s)
  if (k[i] && k[i] !== "good") { const m = coach(s, readings(s)), a = new Alert(); a.title = m.t; a.message = m.d + "\n\n" + m.why; a.addAction("OK"); await a.presentAlert() }
}
async function menu(s) {
  await getNote(s, true)
  if (s.cfg.push) await book(s)
  for (;;) {
    await sync(s)
    const c = s.cfg, r = readings(s)
    const i = await pick("Cut widget", ["Preview", "How do I feel?", "What should I do now?", "Choose tiles", "Look: " + c.theme, "Targets", "Type in my weight", "Last night's sleep", "Paste from Claude", "Foods to avoid: " + (c.avoid || "none"), "Coach on widget: " + (c.tip ? "on" : "off"), "Notifications: " + (c.push ? "on" : "off"), "Tapping opens: " + c.open, "Check my data", "Reset settings", "What Claude has learned", "This week's teas"], "Version " + VERSION)
    if (i < 0) return
    if (i === 0) { const f = await pick("Which size?", ["Small", "Medium", "Large"]); if (f >= 0) await show(["small", "medium", "large"][f], s) }
    if (i === 1) await feeling(s)
    if (i === 2) await why(s)
    if (i === 3) await menuTiles(s)
    if (i === 4) { const n = Object.keys(THEMES), t = await pick("Look", n); if (t >= 0) { c.theme = n[t]; store(s); await show("large", s) } }
    if (i === 5) await menuGoals(s)
    if (i === 6) {
      const v = await ask("Today's weight", "In kg. Your scales replace this once they sync.", r.weight ? r.weight.toFixed(1) : "")
      const kg = v === undefined ? null : toNum(v)
      if (kg !== null && kg >= 30 && kg <= 300) { s.manual = { kg, seen: s.data.values ? s.data.values.weight : undefined }; const id = dayKey(new Date()); s.hist[id] = Object.assign({}, s.hist[id], { weight: kg }); store(s) }
    }
    if (i === 7) {
      const id = dayKey(new Date()), was = s.hist[id] || {}, a = new Alert()
      a.title = "Last night's sleep"; a.message = "From Garmin Connect. Leave blank anything you don't have."
      a.addTextField("Sleep score, like 80", was.score ? String(was.score) : ""); a.addTextField("Time asleep, like 7:45", was.sleep ? hm(was.sleep).replace("h ", ":").replace("m", "") : ""); a.addTextField("Lowest oxygen %, like 92", was.oxygen ? String(was.oxygen) : "")
      a.addAction("Save"); a.addCancelAction("Cancel")
      if (await a.presentAlert() !== -1) {
        const f = [0, 1, 2].map(n => String(a.textFieldValue(n) || "").trim()), sc = toNum(f[0]), o = toNum(f[2]), add = {}, t = f[1].match(/^(\d{1,2})\s*[:.h ]\s*(\d{1,2})\s*m?$/i)
        const sl = t ? +t[1] + t[2] / 60 : toNum(f[1])
        if (sc > 0 && sc <= 100) add.score = Math.round(sc)
        if (sl > 0 && sl <= 16) add.sleep = sl
        if (o >= 50 && o <= 100) add.oxygen = o
        s.hist[id] = Object.assign({}, was, add); store(s)
      }
    }
    if (i === 8) await pasteIn(s)
    if (i === 9) {
      const a = new Alert(); a.title = "Foods to avoid"; a.message = "Allergies or dislikes, for example fish, dairy, eggs"; a.addTextField("Foods", c.avoid); a.addAction("Save"); a.addCancelAction("Cancel")
      if (await a.presentAlert() !== -1) { c.avoid = a.textFieldValue(0).trim(); store(s) }
    }
    if (i === 10) { c.tip = !c.tip; store(s) }
    if (i === 11) { c.push = !c.push; store(s) }
    if (i === 12) { c.open = c.open === "Dashboard" ? "Scriptable" : "Dashboard"; store(s) }
    if (i === 13) {
      const a = new Alert(), l = s.last, when = l ? new Date(l.at).toLocaleTimeString() : ""
      a.title = r.at ? "Last sent " + r.at.toLocaleString() : l ? "Shortcut ran at " + when : "Nothing sent yet"
      a.message = l && !l.n ? (l.text ? "It sent this, but I could not find any numbers:\n" + l.text : "It ran, but no text was attached to Run Script.") : r.at ? s.data.raw : "The shortcut has not reached this script yet."
      a.message += "\n\nHealth message: " + (!s.key ? "no key saved" : s.note ? s.note.title + " (" + s.note.day + ")" : "key saved, but no message: " + (s.noteErr || "not tried yet"))
      a.addAction("OK"); await a.presentAlert()
    }
    if (i === 16) {
      const a = new Alert(); a.title = "This week's teas"; a.message = s.note && s.note.kitchen ? s.note.kitchen : "Nothing planned yet. Claude sends a plan on Saturday."
      a.addAction("OK"); await a.presentAlert()
    }
    if (i === 15) {
      const a = new Alert(); a.title = "What Claude has learned"; a.message = s.note && s.note.learned ? s.note.learned + "\n\nIf any of this is wrong, tell Claude and it will be corrected." : "Nothing yet. It fills in after the next morning check."
      a.addAction("OK"); await a.presentAlert()
    }
    if (i === 14 && await pick("Reset tiles, look and targets?", ["Reset"]) === 0) { s.cfg = JSON.parse(JSON.stringify(DEFAULTS)); store(s) }
  }
}

// ---------- unscrambling ----------
// TweetNaCl 1.0.3, a public domain encryption library (https://tweetnacl.js.org)
let NACL = null
function nacl() {
  if (NACL) return NACL
  const module = { exports: {} }, self = {}, require = undefined
!function(i){"use strict";var m=function(r,n){this.hi=0|r,this.lo=0|n},v=function(r){var n,e=new Float64Array(16);if(r)for(n=0;n<r.length;n++)e[n]=r[n];return e},a=function(){throw new Error("no PRNG")},o=new Uint8Array(16),e=new Uint8Array(32);e[0]=9;var c=v(),w=v([1]),g=v([56129,1]),y=v([30883,4953,19914,30187,55467,16705,2637,112,59544,30585,16505,36039,65139,11119,27886,20995]),l=v([61785,9906,39828,60374,45398,33411,5274,224,53552,61171,33010,6542,64743,22239,55772,9222]),t=v([54554,36645,11616,51542,42930,38181,51040,26924,56412,64982,57905,49316,21502,52590,14035,8553]),f=v([26200,26214,26214,26214,26214,26214,26214,26214,26214,26214,26214,26214,26214,26214,26214,26214]),s=v([41136,18958,6951,50414,58488,44335,6150,12099,55207,15867,153,11085,57099,20417,9344,11139]);function h(r,n){return r<<n|r>>>32-n}function b(r,n){var e=255&r[n+3];return(e=(e=e<<8|255&r[n+2])<<8|255&r[n+1])<<8|255&r[n+0]}function B(r,n){var e=r[n]<<24|r[n+1]<<16|r[n+2]<<8|r[n+3],t=r[n+4]<<24|r[n+5]<<16|r[n+6]<<8|r[n+7];return new m(e,t)}function p(r,n,e){var t;for(t=0;t<4;t++)r[n+t]=255&e,e>>>=8}function S(r,n,e){r[n]=e.hi>>24&255,r[n+1]=e.hi>>16&255,r[n+2]=e.hi>>8&255,r[n+3]=255&e.hi,r[n+4]=e.lo>>24&255,r[n+5]=e.lo>>16&255,r[n+6]=e.lo>>8&255,r[n+7]=255&e.lo}function u(r,n,e,t,o){var i,a=0;for(i=0;i<o;i++)a|=r[n+i]^e[t+i];return(1&a-1>>>8)-1}function A(r,n,e,t){return u(r,n,e,t,16)}function _(r,n,e,t){return u(r,n,e,t,32)}function U(r,n,e,t,o){var i,a,f,u=new Uint32Array(16),c=new Uint32Array(16),w=new Uint32Array(16),y=new Uint32Array(4);for(i=0;i<4;i++)c[5*i]=b(t,4*i),c[1+i]=b(e,4*i),c[6+i]=b(n,4*i),c[11+i]=b(e,16+4*i);for(i=0;i<16;i++)w[i]=c[i];for(i=0;i<20;i++){for(a=0;a<4;a++){for(f=0;f<4;f++)y[f]=c[(5*a+4*f)%16];for(y[1]^=h(y[0]+y[3]|0,7),y[2]^=h(y[1]+y[0]|0,9),y[3]^=h(y[2]+y[1]|0,13),y[0]^=h(y[3]+y[2]|0,18),f=0;f<4;f++)u[4*a+(a+f)%4]=y[f]}for(f=0;f<16;f++)c[f]=u[f]}if(o){for(i=0;i<16;i++)c[i]=c[i]+w[i]|0;for(i=0;i<4;i++)c[5*i]=c[5*i]-b(t,4*i)|0,c[6+i]=c[6+i]-b(n,4*i)|0;for(i=0;i<4;i++)p(r,4*i,c[5*i]),p(r,16+4*i,c[6+i])}else for(i=0;i<16;i++)p(r,4*i,c[i]+w[i]|0)}function E(r,n,e,t){U(r,n,e,t,!1)}function x(r,n,e,t){return U(r,n,e,t,!0),0}var d=new Uint8Array([101,120,112,97,110,100,32,51,50,45,98,121,116,101,32,107]);function K(r,n,e,t,o,i,a){var f,u,c=new Uint8Array(16),w=new Uint8Array(64);if(!o)return 0;for(u=0;u<16;u++)c[u]=0;for(u=0;u<8;u++)c[u]=i[u];for(;64<=o;){for(E(w,c,a,d),u=0;u<64;u++)r[n+u]=(e?e[t+u]:0)^w[u];for(f=1,u=8;u<16;u++)f=f+(255&c[u])|0,c[u]=255&f,f>>>=8;o-=64,n+=64,e&&(t+=64)}if(0<o)for(E(w,c,a,d),u=0;u<o;u++)r[n+u]=(e?e[t+u]:0)^w[u];return 0}function Y(r,n,e,t,o){return K(r,n,null,0,e,t,o)}function L(r,n,e,t,o){var i=new Uint8Array(32);return x(i,t,o,d),Y(r,n,e,t.subarray(16),i)}function T(r,n,e,t,o,i,a){var f=new Uint8Array(32);return x(f,i,a,d),K(r,n,e,t,o,i.subarray(16),f)}function k(r,n){var e,t=0;for(e=0;e<17;e++)t=t+(r[e]+n[e]|0)|0,r[e]=255&t,t>>>=8}var z=new Uint32Array([5,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,252]);function R(r,n,e,t,o,i){var a,f,u,c,w=new Uint32Array(17),y=new Uint32Array(17),l=new Uint32Array(17),s=new Uint32Array(17),h=new Uint32Array(17);for(u=0;u<17;u++)y[u]=l[u]=0;for(u=0;u<16;u++)y[u]=i[u];for(y[3]&=15,y[4]&=252,y[7]&=15,y[8]&=252,y[11]&=15,y[12]&=252,y[15]&=15;0<o;){for(u=0;u<17;u++)s[u]=0;for(u=0;u<16&&u<o;++u)s[u]=e[t+u];for(s[u]=1,t+=u,o-=u,k(l,s),f=0;f<17;f++)for(u=w[f]=0;u<17;u++)w[f]=w[f]+l[u]*(u<=f?y[f-u]:320*y[f+17-u]|0)|0;for(f=0;f<17;f++)l[f]=w[f];for(u=c=0;u<16;u++)c=c+l[u]|0,l[u]=255&c,c>>>=8;for(c=c+l[16]|0,l[16]=3&c,c=5*(c>>>2)|0,u=0;u<16;u++)c=c+l[u]|0,l[u]=255&c,c>>>=8;c=c+l[16]|0,l[16]=c}for(u=0;u<17;u++)h[u]=l[u];for(k(l,z),a=0|-(l[16]>>>7),u=0;u<17;u++)l[u]^=a&(h[u]^l[u]);for(u=0;u<16;u++)s[u]=i[u+16];for(s[16]=0,k(l,s),u=0;u<16;u++)r[n+u]=l[u];return 0}function P(r,n,e,t,o,i){var a=new Uint8Array(16);return R(a,0,e,t,o,i),A(r,n,a,0)}function M(r,n,e,t,o){var i;if(e<32)return-1;for(T(r,0,n,0,e,t,o),R(r,16,r,32,e-32,r),i=0;i<16;i++)r[i]=0;return 0}function N(r,n,e,t,o){var i,a=new Uint8Array(32);if(e<32)return-1;if(L(a,0,32,t,o),0!==P(n,16,n,32,e-32,a))return-1;for(T(r,0,n,0,e,t,o),i=0;i<32;i++)r[i]=0;return 0}function O(r,n){var e;for(e=0;e<16;e++)r[e]=0|n[e]}function C(r){var n,e;for(e=0;e<16;e++)r[e]+=65536,n=Math.floor(r[e]/65536),r[(e+1)*(e<15?1:0)]+=n-1+37*(n-1)*(15===e?1:0),r[e]-=65536*n}function F(r,n,e){for(var t,o=~(e-1),i=0;i<16;i++)t=o&(r[i]^n[i]),r[i]^=t,n[i]^=t}function Z(r,n){var e,t,o,i=v(),a=v();for(e=0;e<16;e++)a[e]=n[e];for(C(a),C(a),C(a),t=0;t<2;t++){for(i[0]=a[0]-65517,e=1;e<15;e++)i[e]=a[e]-65535-(i[e-1]>>16&1),i[e-1]&=65535;i[15]=a[15]-32767-(i[14]>>16&1),o=i[15]>>16&1,i[14]&=65535,F(a,i,1-o)}for(e=0;e<16;e++)r[2*e]=255&a[e],r[2*e+1]=a[e]>>8}function G(r,n){var e=new Uint8Array(32),t=new Uint8Array(32);return Z(e,r),Z(t,n),_(e,0,t,0)}function q(r){var n=new Uint8Array(32);return Z(n,r),1&n[0]}function D(r,n){var e;for(e=0;e<16;e++)r[e]=n[2*e]+(n[2*e+1]<<8);r[15]&=32767}function I(r,n,e){var t;for(t=0;t<16;t++)r[t]=n[t]+e[t]|0}function V(r,n,e){var t;for(t=0;t<16;t++)r[t]=n[t]-e[t]|0}function X(r,n,e){var t,o,i=new Float64Array(31);for(t=0;t<31;t++)i[t]=0;for(t=0;t<16;t++)for(o=0;o<16;o++)i[t+o]+=n[t]*e[o];for(t=0;t<15;t++)i[t]+=38*i[t+16];for(t=0;t<16;t++)r[t]=i[t];C(r),C(r)}function j(r,n){X(r,n,n)}function H(r,n){var e,t=v();for(e=0;e<16;e++)t[e]=n[e];for(e=253;0<=e;e--)j(t,t),2!==e&&4!==e&&X(t,t,n);for(e=0;e<16;e++)r[e]=t[e]}function J(r,n){var e,t=v();for(e=0;e<16;e++)t[e]=n[e];for(e=250;0<=e;e--)j(t,t),1!==e&&X(t,t,n);for(e=0;e<16;e++)r[e]=t[e]}function Q(r,n,e){var t,o,i=new Uint8Array(32),a=new Float64Array(80),f=v(),u=v(),c=v(),w=v(),y=v(),l=v();for(o=0;o<31;o++)i[o]=n[o];for(i[31]=127&n[31]|64,i[0]&=248,D(a,e),o=0;o<16;o++)u[o]=a[o],w[o]=f[o]=c[o]=0;for(f[0]=w[0]=1,o=254;0<=o;--o)F(f,u,t=i[o>>>3]>>>(7&o)&1),F(c,w,t),I(y,f,c),V(f,f,c),I(c,u,w),V(u,u,w),j(w,y),j(l,f),X(f,c,f),X(c,u,y),I(y,f,c),V(f,f,c),j(u,f),V(c,w,l),X(f,c,g),I(f,f,w),X(c,c,f),X(f,w,l),X(w,u,a),j(u,y),F(f,u,t),F(c,w,t);for(o=0;o<16;o++)a[o+16]=f[o],a[o+32]=c[o],a[o+48]=u[o],a[o+64]=w[o];var s=a.subarray(32),h=a.subarray(16);return H(s,s),X(h,h,s),Z(r,h),0}function W(r,n){return Q(r,n,e)}function $(r,n){return a(n,32),W(r,n)}function rr(r,n,e){var t=new Uint8Array(32);return Q(t,e,n),x(r,o,t,d)}var nr=M,er=N;function tr(){var r,n,e,t=0,o=0,i=0,a=0,f=65535;for(e=0;e<arguments.length;e++)t+=(r=arguments[e].lo)&f,o+=r>>>16,i+=(n=arguments[e].hi)&f,a+=n>>>16;return new m((i+=(o+=t>>>16)>>>16)&f|(a+=i>>>16)<<16,t&f|o<<16)}function or(r,n){return new m(r.hi>>>n,r.lo>>>n|r.hi<<32-n)}function ir(){var r,n=0,e=0;for(r=0;r<arguments.length;r++)n^=arguments[r].lo,e^=arguments[r].hi;return new m(e,n)}function ar(r,n){var e,t,o=32-n;return n<32?(e=r.hi>>>n|r.lo<<o,t=r.lo>>>n|r.hi<<o):n<64&&(e=r.lo>>>n|r.hi<<o,t=r.hi>>>n|r.lo<<o),new m(e,t)}var fr=[new m(1116352408,3609767458),new m(1899447441,602891725),new m(3049323471,3964484399),new m(3921009573,2173295548),new m(961987163,4081628472),new m(1508970993,3053834265),new m(2453635748,2937671579),new m(2870763221,3664609560),new m(3624381080,2734883394),new m(310598401,1164996542),new m(607225278,1323610764),new m(1426881987,3590304994),new m(1925078388,4068182383),new m(2162078206,991336113),new m(2614888103,633803317),new m(3248222580,3479774868),new m(3835390401,2666613458),new m(4022224774,944711139),new m(264347078,2341262773),new m(604807628,2007800933),new m(770255983,1495990901),new m(1249150122,1856431235),new m(1555081692,3175218132),new m(1996064986,2198950837),new m(2554220882,3999719339),new m(2821834349,766784016),new m(2952996808,2566594879),new m(3210313671,3203337956),new m(3336571891,1034457026),new m(3584528711,2466948901),new m(113926993,3758326383),new m(338241895,168717936),new m(666307205,1188179964),new m(773529912,1546045734),new m(1294757372,1522805485),new m(1396182291,2643833823),new m(1695183700,2343527390),new m(1986661051,1014477480),new m(2177026350,1206759142),new m(2456956037,344077627),new m(2730485921,1290863460),new m(2820302411,3158454273),new m(3259730800,3505952657),new m(3345764771,106217008),new m(3516065817,3606008344),new m(3600352804,1432725776),new m(4094571909,1467031594),new m(275423344,851169720),new m(430227734,3100823752),new m(506948616,1363258195),new m(659060556,3750685593),new m(883997877,3785050280),new m(958139571,3318307427),new m(1322822218,3812723403),new m(1537002063,2003034995),new m(1747873779,3602036899),new m(1955562222,1575990012),new m(2024104815,1125592928),new m(2227730452,2716904306),new m(2361852424,442776044),new m(2428436474,593698344),new m(2756734187,3733110249),new m(3204031479,2999351573),new m(3329325298,3815920427),new m(3391569614,3928383900),new m(3515267271,566280711),new m(3940187606,3454069534),new m(4118630271,4000239992),new m(116418474,1914138554),new m(174292421,2731055270),new m(289380356,3203993006),new m(460393269,320620315),new m(685471733,587496836),new m(852142971,1086792851),new m(1017036298,365543100),new m(1126000580,2618297676),new m(1288033470,3409855158),new m(1501505948,4234509866),new m(1607167915,987167468),new m(1816402316,1246189591)];function ur(r,n,e){var t,o,i,a=[],f=[],u=[],c=[];for(o=0;o<8;o++)a[o]=u[o]=B(r,8*o);for(var w,y,l,s,h,v,g,b,p,A,_,U,E,x,d=0;128<=e;){for(o=0;o<16;o++)c[o]=B(n,8*o+d);for(o=0;o<80;o++){for(i=0;i<8;i++)f[i]=u[i];for(t=tr(u[7],ir(ar(x=u[4],14),ar(x,18),ar(x,41)),(p=u[4],A=u[5],_=u[6],0,U=p.hi&A.hi^~p.hi&_.hi,E=p.lo&A.lo^~p.lo&_.lo,new m(U,E)),fr[o],c[o%16]),f[7]=tr(t,ir(ar(b=u[0],28),ar(b,34),ar(b,39)),(l=u[0],s=u[1],h=u[2],0,v=l.hi&s.hi^l.hi&h.hi^s.hi&h.hi,g=l.lo&s.lo^l.lo&h.lo^s.lo&h.lo,new m(v,g))),f[3]=tr(f[3],t),i=0;i<8;i++)u[(i+1)%8]=f[i];if(o%16==15)for(i=0;i<16;i++)c[i]=tr(c[i],c[(i+9)%16],ir(ar(y=c[(i+1)%16],1),ar(y,8),or(y,7)),ir(ar(w=c[(i+14)%16],19),ar(w,61),or(w,6)))}for(o=0;o<8;o++)u[o]=tr(u[o],a[o]),a[o]=u[o];d+=128,e-=128}for(o=0;o<8;o++)S(r,8*o,a[o]);return e}var cr=new Uint8Array([106,9,230,103,243,188,201,8,187,103,174,133,132,202,167,59,60,110,243,114,254,148,248,43,165,79,245,58,95,29,54,241,81,14,82,127,173,230,130,209,155,5,104,140,43,62,108,31,31,131,217,171,251,65,189,107,91,224,205,25,19,126,33,121]);function wr(r,n,e){var t,o=new Uint8Array(64),i=new Uint8Array(256),a=e;for(t=0;t<64;t++)o[t]=cr[t];for(ur(o,n,e),e%=128,t=0;t<256;t++)i[t]=0;for(t=0;t<e;t++)i[t]=n[a-e+t];for(i[e]=128,i[(e=256-128*(e<112?1:0))-9]=0,S(i,e-8,new m(a/536870912|0,a<<3)),ur(o,i,e),t=0;t<64;t++)r[t]=o[t];return 0}function yr(r,n){var e=v(),t=v(),o=v(),i=v(),a=v(),f=v(),u=v(),c=v(),w=v();V(e,r[1],r[0]),V(w,n[1],n[0]),X(e,e,w),I(t,r[0],r[1]),I(w,n[0],n[1]),X(t,t,w),X(o,r[3],n[3]),X(o,o,l),X(i,r[2],n[2]),I(i,i,i),V(a,t,e),V(f,i,o),I(u,i,o),I(c,t,e),X(r[0],a,f),X(r[1],c,u),X(r[2],u,f),X(r[3],a,c)}function lr(r,n,e){var t;for(t=0;t<4;t++)F(r[t],n[t],e)}function sr(r,n){var e=v(),t=v(),o=v();H(o,n[2]),X(e,n[0],o),X(t,n[1],o),Z(r,t),r[31]^=q(e)<<7}function hr(r,n,e){var t,o;for(O(r[0],c),O(r[1],w),O(r[2],w),O(r[3],c),o=255;0<=o;--o)lr(r,n,t=e[o/8|0]>>(7&o)&1),yr(n,r),yr(r,r),lr(r,n,t)}function vr(r,n){var e=[v(),v(),v(),v()];O(e[0],t),O(e[1],f),O(e[2],w),X(e[3],t,f),hr(r,e,n)}function gr(r,n,e){var t,o=new Uint8Array(64),i=[v(),v(),v(),v()];for(e||a(n,32),wr(o,n,32),o[0]&=248,o[31]&=127,o[31]|=64,vr(i,o),sr(r,i),t=0;t<32;t++)n[t+32]=r[t];return 0}var br=new Float64Array([237,211,245,92,26,99,18,88,214,156,247,162,222,249,222,20,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,16]);function pr(r,n){var e,t,o,i;for(t=63;32<=t;--t){for(e=0,o=t-32,i=t-12;o<i;++o)n[o]+=e-16*n[t]*br[o-(t-32)],e=Math.floor((n[o]+128)/256),n[o]-=256*e;n[o]+=e,n[t]=0}for(o=e=0;o<32;o++)n[o]+=e-(n[31]>>4)*br[o],e=n[o]>>8,n[o]&=255;for(o=0;o<32;o++)n[o]-=e*br[o];for(t=0;t<32;t++)n[t+1]+=n[t]>>8,r[t]=255&n[t]}function Ar(r){var n,e=new Float64Array(64);for(n=0;n<64;n++)e[n]=r[n];for(n=0;n<64;n++)r[n]=0;pr(r,e)}function _r(r,n,e,t){var o,i,a=new Uint8Array(64),f=new Uint8Array(64),u=new Uint8Array(64),c=new Float64Array(64),w=[v(),v(),v(),v()];wr(a,t,32),a[0]&=248,a[31]&=127,a[31]|=64;var y=e+64;for(o=0;o<e;o++)r[64+o]=n[o];for(o=0;o<32;o++)r[32+o]=a[32+o];for(wr(u,r.subarray(32),e+32),Ar(u),vr(w,u),sr(r,w),o=32;o<64;o++)r[o]=t[o];for(wr(f,r,e+64),Ar(f),o=0;o<64;o++)c[o]=0;for(o=0;o<32;o++)c[o]=u[o];for(o=0;o<32;o++)for(i=0;i<32;i++)c[o+i]+=f[o]*a[i];return pr(r.subarray(32),c),y}function Ur(r,n,e,t){var o,i=new Uint8Array(32),a=new Uint8Array(64),f=[v(),v(),v(),v()],u=[v(),v(),v(),v()];if(e<64)return-1;if(function(r,n){var e=v(),t=v(),o=v(),i=v(),a=v(),f=v(),u=v();if(O(r[2],w),D(r[1],n),j(o,r[1]),X(i,o,y),V(o,o,r[2]),I(i,r[2],i),j(a,i),j(f,a),X(u,f,a),X(e,u,o),X(e,e,i),J(e,e),X(e,e,o),X(e,e,i),X(e,e,i),X(r[0],e,i),j(t,r[0]),X(t,t,i),G(t,o)&&X(r[0],r[0],s),j(t,r[0]),X(t,t,i),G(t,o))return 1;q(r[0])===n[31]>>7&&V(r[0],c,r[0]),X(r[3],r[0],r[1])}(u,t))return-1;for(o=0;o<e;o++)r[o]=n[o];for(o=0;o<32;o++)r[o+32]=t[o];if(wr(a,r,e),Ar(a),hr(f,u,a),vr(u,n.subarray(32)),yr(f,u),sr(i,f),e-=64,_(n,0,i,0)){for(o=0;o<e;o++)r[o]=0;return-1}for(o=0;o<e;o++)r[o]=n[o+64];return e}function Er(r,n){if(32!==r.length)throw new Error("bad key size");if(24!==n.length)throw new Error("bad nonce size")}function xr(){for(var r=0;r<arguments.length;r++)if(!(arguments[r]instanceof Uint8Array))throw new TypeError("unexpected type, use Uint8Array")}function dr(r){for(var n=0;n<r.length;n++)r[n]=0}i.lowlevel={crypto_core_hsalsa20:x,crypto_stream_xor:T,crypto_stream:L,crypto_stream_salsa20_xor:K,crypto_stream_salsa20:Y,crypto_onetimeauth:R,crypto_onetimeauth_verify:P,crypto_verify_16:A,crypto_verify_32:_,crypto_secretbox:M,crypto_secretbox_open:N,crypto_scalarmult:Q,crypto_scalarmult_base:W,crypto_box_beforenm:rr,crypto_box_afternm:nr,crypto_box:function(r,n,e,t,o,i){var a=new Uint8Array(32);return rr(a,o,i),nr(r,n,e,t,a)},crypto_box_open:function(r,n,e,t,o,i){var a=new Uint8Array(32);return rr(a,o,i),er(r,n,e,t,a)},crypto_box_keypair:$,crypto_hash:wr,crypto_sign:_r,crypto_sign_keypair:gr,crypto_sign_open:Ur,crypto_secretbox_KEYBYTES:32,crypto_secretbox_NONCEBYTES:24,crypto_secretbox_ZEROBYTES:32,crypto_secretbox_BOXZEROBYTES:16,crypto_scalarmult_BYTES:32,crypto_scalarmult_SCALARBYTES:32,crypto_box_PUBLICKEYBYTES:32,crypto_box_SECRETKEYBYTES:32,crypto_box_BEFORENMBYTES:32,crypto_box_NONCEBYTES:24,crypto_box_ZEROBYTES:32,crypto_box_BOXZEROBYTES:16,crypto_sign_BYTES:64,crypto_sign_PUBLICKEYBYTES:32,crypto_sign_SECRETKEYBYTES:64,crypto_sign_SEEDBYTES:32,crypto_hash_BYTES:64,gf:v,D:y,L:br,pack25519:Z,unpack25519:D,M:X,A:I,S:j,Z:V,pow2523:J,add:yr,set25519:O,modL:pr,scalarmult:hr,scalarbase:vr},i.randomBytes=function(r){var n=new Uint8Array(r);return a(n,r),n},i.secretbox=function(r,n,e){xr(r,n,e),Er(e,n);for(var t=new Uint8Array(32+r.length),o=new Uint8Array(t.length),i=0;i<r.length;i++)t[i+32]=r[i];return M(o,t,t.length,n,e),o.subarray(16)},i.secretbox.open=function(r,n,e){xr(r,n,e),Er(e,n);for(var t=new Uint8Array(16+r.length),o=new Uint8Array(t.length),i=0;i<r.length;i++)t[i+16]=r[i];return t.length<32||0!==N(o,t,t.length,n,e)?null:o.subarray(32)},i.secretbox.keyLength=32,i.secretbox.nonceLength=24,i.secretbox.overheadLength=16,i.scalarMult=function(r,n){if(xr(r,n),32!==r.length)throw new Error("bad n size");if(32!==n.length)throw new Error("bad p size");var e=new Uint8Array(32);return Q(e,r,n),e},i.scalarMult.base=function(r){if(xr(r),32!==r.length)throw new Error("bad n size");var n=new Uint8Array(32);return W(n,r),n},i.scalarMult.scalarLength=32,i.scalarMult.groupElementLength=32,i.box=function(r,n,e,t){var o=i.box.before(e,t);return i.secretbox(r,n,o)},i.box.before=function(r,n){xr(r,n),function(r,n){if(32!==r.length)throw new Error("bad public key size");if(32!==n.length)throw new Error("bad secret key size")}(r,n);var e=new Uint8Array(32);return rr(e,r,n),e},i.box.after=i.secretbox,i.box.open=function(r,n,e,t){var o=i.box.before(e,t);return i.secretbox.open(r,n,o)},i.box.open.after=i.secretbox.open,i.box.keyPair=function(){var r=new Uint8Array(32),n=new Uint8Array(32);return $(r,n),{publicKey:r,secretKey:n}},i.box.keyPair.fromSecretKey=function(r){if(xr(r),32!==r.length)throw new Error("bad secret key size");var n=new Uint8Array(32);return W(n,r),{publicKey:n,secretKey:new Uint8Array(r)}},i.box.publicKeyLength=32,i.box.secretKeyLength=32,i.box.sharedKeyLength=32,i.box.nonceLength=24,i.box.overheadLength=i.secretbox.overheadLength,i.sign=function(r,n){if(xr(r,n),64!==n.length)throw new Error("bad secret key size");var e=new Uint8Array(64+r.length);return _r(e,r,r.length,n),e},i.sign.open=function(r,n){if(xr(r,n),32!==n.length)throw new Error("bad public key size");var e=new Uint8Array(r.length),t=Ur(e,r,r.length,n);if(t<0)return null;for(var o=new Uint8Array(t),i=0;i<o.length;i++)o[i]=e[i];return o},i.sign.detached=function(r,n){for(var e=i.sign(r,n),t=new Uint8Array(64),o=0;o<t.length;o++)t[o]=e[o];return t},i.sign.detached.verify=function(r,n,e){if(xr(r,n,e),64!==n.length)throw new Error("bad signature size");if(32!==e.length)throw new Error("bad public key size");var t,o=new Uint8Array(64+r.length),i=new Uint8Array(64+r.length);for(t=0;t<64;t++)o[t]=n[t];for(t=0;t<r.length;t++)o[t+64]=r[t];return 0<=Ur(i,o,o.length,e)},i.sign.keyPair=function(){var r=new Uint8Array(32),n=new Uint8Array(64);return gr(r,n),{publicKey:r,secretKey:n}},i.sign.keyPair.fromSecretKey=function(r){if(xr(r),64!==r.length)throw new Error("bad secret key size");for(var n=new Uint8Array(32),e=0;e<n.length;e++)n[e]=r[32+e];return{publicKey:n,secretKey:new Uint8Array(r)}},i.sign.keyPair.fromSeed=function(r){if(xr(r),32!==r.length)throw new Error("bad seed size");for(var n=new Uint8Array(32),e=new Uint8Array(64),t=0;t<32;t++)e[t]=r[t];return gr(n,e,!0),{publicKey:n,secretKey:e}},i.sign.publicKeyLength=32,i.sign.secretKeyLength=64,i.sign.seedLength=32,i.sign.signatureLength=64,i.hash=function(r){xr(r);var n=new Uint8Array(64);return wr(n,r,r.length),n},i.hash.hashLength=64,i.verify=function(r,n){return xr(r,n),0!==r.length&&0!==n.length&&(r.length===n.length&&0===u(r,0,n,0,r.length))},i.setPRNG=function(r){a=r},function(){var o="undefined"!=typeof self?self.crypto||self.msCrypto:null;if(o&&o.getRandomValues){i.setPRNG(function(r,n){var e,t=new Uint8Array(n);for(e=0;e<n;e+=65536)o.getRandomValues(t.subarray(e,e+Math.min(n-e,65536)));for(e=0;e<n;e++)r[e]=t[e];dr(t)})}else"undefined"!=typeof require&&(o=require("crypto"))&&o.randomBytes&&i.setPRNG(function(r,n){var e,t=o.randomBytes(n);for(e=0;e<n;e++)r[e]=t[e];dr(t)})}()}("undefined"!=typeof module&&module.exports?module.exports:self.nacl=self.nacl||{});
  return NACL = module.exports
}

// ---------- start ----------
const state = load()
if (config.runsInWidget) { await sync(state); await getNote(state) }
// a Shortcut can hand the numbers over as text, a list, a dictionary or a text file
function asText(v) {
  if (v === null || v === undefined || v === "") return null
  if (Array.isArray(v)) return v.map(asText).filter(x => x).join("\n") || null
  if (typeof v === "object") return Object.keys(v).map(k => typeof v[k] === "object" ? asText(v[k]) : /^[a-z]+$/i.test(k) && !/=/.test(v[k]) ? k + "=" + v[k] : String(v[k])).join("\n") || null
  const t = String(v)
  if (/^\/.*\.(txt|json)$/i.test(t.trim())) try { return FM.readString(t.trim()) } catch (e) {}
  return t
}
let sent = asText(args.shortcutParameter) || asText(args.plainTexts)
if (!sent && args.fileURLs && args.fileURLs.length) try { sent = FM.readString(args.fileURLs[0]) } catch (e) {}
const inApp = config.runsInApp !== false && !config.runsWithSiri
if (config.runsInWidget) {
  const f = fam(config.widgetFamily)
  Script.setWidget(build(f, keysFor(f, state, args.widgetParameter), state))
} else if (sent) {
  const n = receive(sent, state)
  post(sent)
  state.last = { at: Date.now(), text: sent.slice(0, 300), n }; store(state)
  await getNote(state)
  await notify(state)
  Script.setShortcutOutput(n + (n === 1 ? " reading saved" : " readings saved"))
} else if (args.queryParameters && args.queryParameters.show === "why") await why(state)
else if (inApp) await menu(state)
else {
  state.last = { at: Date.now(), text: "", n: 0 }; store(state)
  Script.setShortcutOutput("Cut Widget ran but no text was sent to it")
}
Script.complete()
// end of Cut Widget
