// Cut Widget for Scriptable
const VERSION = 6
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
    large: ["eaten", "active", "normal", "protein", "weight", "steps", "heart"]
  },
  theme: "Glass", tip: true, push: true, open: "Dashboard", avoid: "",
  goals: Object.assign({ kcal: 0, protein: 0, weight: 0, steps: 8000, bmr: 0, bmrAt: 0, min: 0 }, MINE.goals),
  usual: MINE.usual || { heart: 60, spread: 4 } // starting point until 10 days of your own readings are saved
}
const TILES = {
  eaten: "Calories eaten", left: "Calories left", active: "Active calories", normal: "Normal day",
  hold: "To hold weight", protein: "Protein", carbs: "Carbs", fat: "Fat", weight: "Weight",
  steps: "Steps", heart: "Resting heart rate", sleep: "Sleep", none: "Empty"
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
    data: s.data || {}, manual: s.manual || null, last: s.last || null, hist: s.hist || {}, feel: s.feel || null, told: s.told || {}
  }
  if (a && !a.joined) store(out)
  return out
}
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
const dayKey = d => d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate()

const dnum = id => { const p = id.split("-"); return Math.round(Date.UTC(+p[0], p[1] - 1, +p[2]) / 864e5) }
// Reads "603 kcal", "1,234.5" or "1234,5". Blank gives null, so a missing reading never shows as 0.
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
  for (const k of ["heart", "sleep", "weight", "eaten", "protein", "oxygen"]) if (out[k] !== undefined) keep[k] = out[k]
  s.hist[id] = keep
  const ids = Object.keys(s.hist); if (ids.length > 60) ids.sort((a, b) => dnum(a) - dnum(b)).slice(0, -60).forEach(k => delete s.hist[k])
  // a new reading from the scales replaces a weight typed by hand
  if (s.manual && out.weight !== undefined && out.weight !== s.manual.seen) s.manual = null
  store(s)
  return Object.keys(out).length
}

// ---------- work out what to show ----------
function readings(s) {
  const v = (s.data && s.data.values) || {}, g = s.cfg.goals, now = new Date()
  const at = s.data && s.data.at ? new Date(s.data.at) : null
  const fresh = !!at && dayKey(at) === dayKey(now)
  const t = k => fresh && v[k] !== undefined ? v[k] : null
  const weight = s.manual ? s.manual.kg : v.weight !== undefined ? v.weight : null
  const normal = g.bmr ? Math.round((g.bmr + (weight && g.bmrAt ? 10 * (weight - g.bmrAt) : 0)) * 1.2 / 10) * 10 : null
  const active = t("active")
  const hold = normal === null ? null : Math.round((normal + (active || 0)) / 10) * 10
  return {
    at, fresh, hour: now.getHours(), weight, normal, active, hold, eaten: t("eaten"), protein: t("protein"),
    carbs: t("carbs"), fat: t("fat"), steps: t("steps"), sleep: t("sleep"),
    heart: v.heart !== undefined ? v.heart : null, target: g.kcal || hold, g
  }
}
const int = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",")
function tile(k, r) {
  const n = (x, f) => x === null ? "–" : f ? f(x) : int(x)
  const share = (a, b) => a !== null && b ? a / b : null
  const left = r.target && r.eaten !== null ? r.target - r.eaten : null
  switch (k) {
    case "eaten": return { t: "Eaten", v: n(r.eaten), s: r.target ? "of " + int(r.target) : "kcal", f: share(r.eaten, r.target), c: COL.blue }
    case "left": return { t: left !== null && left < 0 ? "Over" : "Left", v: left === null ? "–" : int(Math.abs(left)), s: r.g.kcal ? "to target" : "to hold", f: null, c: COL.yellow }
    case "active": return { t: "Active", v: n(r.active), s: "kcal", f: null, c: COL.orange }
    case "normal": return { t: "Normal day", v: n(r.normal), s: "no exercise", f: null, c: COL.yellow }
    case "hold": return { t: "To hold", v: n(r.hold), s: "kcal today", f: null, c: COL.yellow }
    case "protein": return { t: "Protein", v: n(r.protein, x => int(x) + "g"), s: r.g.protein ? "of " + int(r.g.protein) + "g" : "today", f: share(r.protein, r.g.protein), c: COL.mint }
    case "carbs": return { t: "Carbs", v: n(r.carbs, x => int(x) + "g"), s: "today", f: null, c: COL.yellow }
    case "fat": return { t: "Fat", v: n(r.fat, x => int(x) + "g"), s: "today", f: null, c: COL.orange }
    case "weight": return { t: "Weight", v: n(r.weight, x => x.toFixed(1)), s: r.g.weight ? "kg, goal " + r.g.weight : "kg", f: null, c: COL.white }
    case "steps": return { t: "Steps", v: n(r.steps), s: r.g.steps ? "of " + int(r.g.steps) : "today", f: share(r.steps, r.g.steps), c: COL.sky }
    case "heart": return { t: "Resting HR", v: n(r.heart), s: "bpm", f: null, c: COL.red }
    case "sleep": return { t: "Sleep", v: n(r.sleep, x => x.toFixed(1) + "h"), s: "last night", f: share(r.sleep, 8), c: COL.violet }
  }
  return null
}

// ---------- coach ----------
const mean = a => a.reduce((x, y) => x + y, 0) / a.length
// readings outside your normal, worst first. k is used so you are only notified once a day for each
function concerns(s) {
  const out = [], t = dnum(dayKey(new Date())), H = Object.keys(s.hist).map(id => Object.assign({ n: dnum(id) }, s.hist[id])).sort((a, b) => a.n - b.n)
  const last = k => H.filter(d => d.n > t - 2 && d[k] !== undefined).pop()
  const o = last("oxygen")
  if (o && o.oxygen < 85) out.push({ k: "oxygen", t: "Blood oxygen dipped to " + Math.round(o.oxygen) + "%", why: "A single dip on a wrist sensor is often a loose strap or lying on your arm. Wear the watch snugly tonight and compare. If it keeps happening, or you snore heavily or wake up tired, mention it to your GP." })
  const past = H.filter(d => d.n < t - 1 && d.heart).map(d => d.heart)
  let usual = s.cfg.usual.heart, sd = s.cfg.usual.spread
  if (past.length >= 10) { usual = mean(past); sd = Math.max(2.5, Math.sqrt(mean(past.map(v => (v - usual) ** 2)))) }
  const h = last("heart")
  if (h && h.heart >= usual + 2 * sd) out.push({ k: "heart", t: "Resting heart rate " + Math.round(h.heart) + ", usually " + Math.round(usual), why: "Poor sleep, alcohol, stress, a hard session or an illness starting can all raise it. Take training easy today, drink plenty and get an early night. If it stays high for several days or you feel unwell, speak to your GP or 111." })
  const sl = H.filter(d => d.n === t && d.sleep !== undefined).pop()
  if (sl && sl.sleep < 6) out.push({ k: "sleep", t: "Only " + sl.sleep.toFixed(1) + "h sleep last night", why: "One short night is normal and you will be hungrier than usual. Stick to planned meals, drop a set or two if you train, and stop caffeine after lunch." })
  const wk = (a, b) => H.filter(d => d.n > a && d.n <= b && d.weight).map(d => d.weight), w1 = wk(t - 7, t), w0 = wk(t - 14, t - 7)
  if (w1.length > 2 && w0.length > 2 && (mean(w0) - mean(w1)) / mean(w0) > 0.01) out.push({ k: "weight", t: "Losing weight too fast", why: "You are down " + (mean(w0) - mean(w1)).toFixed(1) + " kg on last week, over 1% of your bodyweight. Unless it is the first week of your cut, eat about 200 to 300 kcal more a day to protect your strength." })
  const min = s.cfg.goals.min, low = min ? H.filter(d => d.n < t && d.n >= t - 3 && d.eaten && d.eaten < min) : []
  if (low.length > 1) out.push({ k: "low", t: "Under your minimum " + low.length + " days", why: low.length + " of the last 3 days were under " + int(min) + " kcal. Either food is missing from Cronometer or you need to eat more." })
  return out
}
// each food has the words used to skip it if you list it under foods to avoid
const FOOD = {
  protein: ["Chicken breast and rice", "Skyr with berries", "Tuna on toast", "Eggs on toast", "Whey shake and a banana", "Prawn stir fry", "Tofu noodles"],
  lean: ["Chicken and a big salad", "White fish and veg", "0% yoghurt and berries", "Prawns and stir fry veg", "Egg white omelette", "Tofu and greens"],
  meal: ["Chicken, rice and veg", "Lean mince chilli and rice", "Salmon and potatoes", "Turkey pasta", "Bean chilli and rice"],
  easy: ["Porridge and a banana", "Eggs on toast", "Jacket potato and tuna", "Chicken soup and bread", "Beans on toast"],
  morning: ["Porridge with whey", "Eggs on toast", "Skyr, oats and berries", "Overnight oats"]
}
const ALSO = { fish: "tuna|salmon|prawn|fish", seafood: "tuna|salmon|prawn|fish", meat: "chicken|turkey|mince|salmon|tuna|fish|prawn", dairy: "skyr|yoghurt|whey", milk: "skyr|yoghurt|whey|porridge|oats", gluten: "toast|bread|pasta|noodles|porridge|oats", egg: "egg", eggs: "egg", soy: "tofu|stir fry", shellfish: "prawn" }
function food(kind, s) {
  const bad = String(s.cfg.avoid || "").toLowerCase().split(/[^a-z]+/).filter(x => x.length > 2).map(x => ALSO[x] || x.replace(/s$/, ""))
  const ok = FOOD[kind].filter(f => !bad.some(b => new RegExp(b).test(f.toLowerCase())))
  const d = new Date(); return ok.length ? ok[(d.getDate() + Math.floor(d.getHours() / 5)) % ok.length] : "Your usual choice"
}
const FEEL = { good: "Good", stressed: "Stressed", tired: "Tired", hungry: "Hungry", sore: "Sore", ill: "Ill" }
function coach(s, r) {
  const m = (k, t, d, why) => ({ k, t, d, why: why || d }), h = r.hour, c = concerns(s).map(x => x.k)
  const feel = s.feel && s.feel.day === dayKey(new Date()) ? s.feel.k : null
  const left = r.g.kcal && r.eaten !== null ? r.g.kcal - r.eaten : null, p = r.g.protein && r.protein !== null ? r.g.protein - r.protein : null
  if (feel === "ill") return m("ill", "Rest today, no training", "Fluids, then " + food("easy", s).toLowerCase(), "Skip training until you feel better and do not cut calories while ill. Eat what you can manage. If you get worse or are worried, contact 111 or your GP. For chest pain, fainting or severe breathlessness, call 999.")
  if (left !== null && left < 0) return m("over", "Over by " + int(-left) + " kcal", "Leave it there. Normal eating tomorrow", "One day over will not undo your progress. Do not skip meals tomorrow to make up for it.")
  if (r.eaten && r.g.min && r.eaten < r.g.min && h >= 20) return m("min", "Eat " + int(r.g.min - r.eaten) + " kcal more tonight", food("meal", s), "You are under your calorie minimum. Under-eating is the quickest way to lose strength on a cut.")
  if (feel === "stressed") return m("stressed", "Stressed: eat a proper meal", food("easy", s) + ", then a 20 min walk", "Food will not fix stress, but skipping meals and extra caffeine make it worse. Have a normal meal with carbs and protein, take a 20 minute walk, and keep training to your main lift if you still want to go.")
  if (feel === "tired" || c.includes("sleep") || c.includes("heart")) return m("tired", "Take it easier today", food("protein", s) + ". No caffeine after lunch", "Your body looks under-recovered or you said you are tired. Train if you feel fine, but drop a set or two. Eat your normal calories and aim for bed an hour earlier.")
  if (feel === "hungry") return m("hungry", "Hungry: go for volume", food("lean", s), "Lean protein and a lot of veg fills you up for few calories. If you are hungry every day, your calories are probably too low.")
  if (feel === "sore") return m("sore", "Sore: move, don't max out", food("protein", s) + " and a walk", "Normal muscle soreness is fine to train around, so work a different muscle group. Sharp or joint pain is different: stop and get it checked.")
  if (!r.at) return m("setup", "Waiting for your data", "Run the Cut data shortcut")
  if (!r.fresh) return m("stale", "Not updated today", "Open and close Cronometer to update")
  if (!r.eaten) return h < 11 ? m("breakfast", "Start with protein", food("morning", s)) : m("nolog", "No food logged yet", "Add what you've had to Cronometer")
  if (left !== null && left > 700 && h >= 18) return m("eat", int(left) + " kcal still to eat", food("meal", s), "Have a proper meal, not a snack. Under-eating will cost you strength.")
  if (left !== null && left < 350 && h < 21) return m("tight", int(left) + " kcal left", food("lean", s), "Keep it lean and pile on the veg so you stay full.")
  if (r.fat !== null && r.eaten > 1000 && r.fat * 9 / r.eaten > 0.4) return m("fat", "Fat is high today", "Go lean: " + food("lean", s).toLowerCase(), "Over 40% of today's calories are from fat. Go easy on oil, cheese and nuts for the rest of the day.")
  if (p !== null && p >= 30 && h >= 13) return m("protein", int(p) + "g protein to go", food("protein", s), "A cooked chicken breast has about 45g, a tin of tuna 25g, 250g of skyr 27g and a scoop of whey 20 to 25g.")
  if (r.active !== null && r.active > 500 && h < 21) return m("trained", "Big day. Refuel", food("meal", s), "You have burned a lot moving today. Get carbs and protein in your next meal.")
  if (h >= 21) return m("night", "Kitchen closed, wind down", "Aim for 8 hours tonight")
  return m("ok", "On track", "Next: " + food("protein", s).toLowerCase())
}
// at most one coach message every 3 hours, and each concern once a day
async function notify(s) {
  if (!s.cfg.push) return
  const now = new Date(), day = dayKey(now), h = now.getHours()
  const send = async (title, body) => { const n = new Notification(); n.title = title; n.body = body; n.openURL = link("why"); await n.schedule() }
  for (const c of concerns(s)) if (s.told[c.k] !== day) { s.told[c.k] = day; await send(c.t, c.why) }
  const m = coach(s, readings(s))
  if (h >= 8 && h < 22 && !["ok", "setup", "stale"].includes(m.k) && s.told.coach !== m.k + day && now - (s.told.at || 0) > 3 * 36e5) { s.told.coach = m.k + day; s.told.at = +now; await send(m.t, m.d) }
  store(s)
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
    const k = Math.min(1, h / 74), u = 10
    text(t.t, a + u, b + h * 0.12, w - u * 2, 12 * k, "ffffff")
    text(t.v, a + u, b + h * 0.31, w - u * 2, 25 * k, t.c, "l", true)
    text(t.s, a + u, b + h * 0.7, w - u * 2, 11.5 * k, SOFT)
  }
  const list = keys.map(k => tile(k, r)), bad = concerns(s), msg = coach(s, r)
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
    list.slice(4, 7).forEach((t, i) => cell(t, M + i * (w3 + G), top + hh + G, w3, h3))
    if (cfg.tip) {
      const y = H - M - 46
      if (bad.length) {
        box(M, y - 36, W - M * 2, 29, 14)
        text(bad[0].t + (bad.length > 1 ? " +" + (bad.length - 1) : ""), M + 13, y - 30, W - M * 2 - 92, 12.5, COL.red)
        text("See why", W - M - 73, y - 30, 60, 12.5, "ffffff", "r")
      }
      box(M, y, W - M * 2, 46, 17)
      text(msg.t, M + 13, y + 6, W - M * 2 - 26, 14, "ffffff", "l", true)
      text(msg.d, M + 13, y + 24, W - M * 2 - 26, 12.5, SOFT)
    }
  }
  return x.getImage()
}
const footer = s => !s.cfg.tip ? 0 : concerns(s).length ? 90 : 54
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
  const F = [["kcal", "Calories a day", "Leave blank to use what you burn"], ["protein", "Protein (g)", ""], ["weight", "Goal weight (kg)", ""], ["steps", "Steps a day", ""], ["min", "Calorie minimum", "The coach warns you if you go under"], ["bmr", "Resting calories", "The BMR figure in your eufy app"]]
  for (;;) {
    const g = s.cfg.goals, i = await pick("Targets", F.map(([k, n]) => n + ": " + (g[k] || "not set")))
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
  a.message = c.map(x => x.t + "\n" + x.why).concat((c.length ? m.t + "\n" : "") + m.d + (m.why !== m.d ? "\n" + m.why : "")).join("\n\n") + "\n\nThis is general advice from your watch and food log, not a diagnosis."
  a.addAction("How do I feel?"); a.addAction("Open dashboard"); a.addCancelAction("Close")
  const i = await a.presentAlert()
  if (i === 0) await feeling(s)
  if (i === 1 && DASH) Safari.open(DASH)
}
async function feeling(s) {
  const k = Object.keys(FEEL), i = await pick("How do you feel today?", k.map(x => FEEL[x]).concat("Clear"))
  if (i < 0) return
  s.feel = k[i] ? { k: k[i], day: dayKey(new Date()) } : null; store(s)
  if (k[i] && k[i] !== "good") { const m = coach(s, readings(s)), a = new Alert(); a.title = m.t; a.message = m.d + "\n\n" + m.why; a.addAction("OK"); await a.presentAlert() }
}
async function menu(s) {
  for (;;) {
    await sync(s)
    const c = s.cfg, r = readings(s)
    const i = await pick("Cut widget", ["Preview", "How do I feel?", "What should I do now?", "Choose tiles", "Look: " + c.theme, "Targets", "Type in my weight", "Type in overnight oxygen", "Foods to avoid: " + (c.avoid || "none"), "Coach on widget: " + (c.tip ? "on" : "off"), "Notifications: " + (c.push ? "on" : "off"), "Tapping opens: " + c.open, "Check my data", "Reset settings"], "Version " + VERSION)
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
      if (kg !== null && kg >= 30 && kg <= 300) { s.manual = { kg, seen: s.data.values ? s.data.values.weight : undefined }; store(s) }
    }
    if (i === 7) {
      const v = await ask("Lowest oxygen last night", "In Garmin Connect, look under Pulse Ox. A percentage.", ""), n = v === undefined ? null : toNum(v), id = dayKey(new Date())
      if (n !== null && n >= 50 && n <= 100) { s.hist[id] = Object.assign(s.hist[id] || {}, { oxygen: n }); store(s) }
    }
    if (i === 8) {
      const a = new Alert(); a.title = "Foods to avoid"; a.message = "Allergies or dislikes, for example fish, dairy, eggs"; a.addTextField("Foods", c.avoid); a.addAction("Save"); a.addCancelAction("Cancel")
      if (await a.presentAlert() !== -1) { c.avoid = a.textFieldValue(0).trim(); store(s) }
    }
    if (i === 9) { c.tip = !c.tip; store(s) }
    if (i === 10) { c.push = !c.push; store(s) }
    if (i === 11) { c.open = c.open === "Dashboard" ? "Scriptable" : "Dashboard"; store(s) }
    if (i === 12) {
      const a = new Alert(), l = s.last, when = l ? new Date(l.at).toLocaleTimeString() : ""
      a.title = r.at ? "Last sent " + r.at.toLocaleString() : l ? "Shortcut ran at " + when : "Nothing sent yet"
      a.message = l && !l.n ? (l.text ? "It sent this, but I could not find any numbers:\n" + l.text : "It ran, but no text was attached to Run Script.") : r.at ? s.data.raw : "The shortcut has not reached this script yet."
      a.addAction("OK"); await a.presentAlert()
    }
    if (i === 13 && await pick("Reset tiles, look and targets?", ["Reset"]) === 0) { s.cfg = JSON.parse(JSON.stringify(DEFAULTS)); store(s) }
  }
}

// ---------- start ----------
const state = load()
if (config.runsInWidget) await sync(state)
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
