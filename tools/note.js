// Encrypts the morning message for the widget. The key is never stored here: it comes from the CUT_KEY environment variable.
// write: CUT_KEY=... node tools/note.js write message.json     check: CUT_KEY=... node tools/note.js read
// plan:  CUT_KEY=... node tools/note.js plan plan.json   (changes the plan, keeps the message. "write" always carries the plan over)
// home:  adds tonight's advice to today's message.   learned: replaces the notebook with a plain text file. kitchen: the same, for this week's teas and what is in the house. They all keep everything else
// message.json: {"day":"YYYY-MM-DD","level":"ok|watch|alert","rest":false,"title":"up to 32 characters","line":"what to do about it, up to 40","why":"up to 700 characters","tips":[{"when":"morning|aftergym|evening","title":"up to 32","line":"up to 40","why":"up to 450"}]}
const fs = require("fs"), path = require("path"), nacl = require("./nacl.min.js")
const OUT = path.join(__dirname, "..", "note.txt"), key = new Uint8Array(Buffer.from(process.env.CUT_KEY || "", "base64"))
const stop = m => { console.error("Not saved: " + m); process.exit(1) }
if (key.length !== 32) stop("CUT_KEY is missing or wrong")
const cmd = process.argv[2]
const open = () => { try { const b = new Uint8Array(Buffer.from(fs.readFileSync(OUT, "utf8"), "base64")), m = nacl.secretbox.open(b.slice(24), b.slice(0, 24), key); return m && JSON.parse(Buffer.from(m).toString()) } catch (e) { return null } }
const was = open()
if (!was && fs.existsSync(OUT)) stop("this key does not open note.txt")
if (cmd === "read") { console.log(JSON.stringify(was, null, 2)); process.exit() }
if (!["write", "plan", "home", "learned", "kitchen"].includes(cmd)) stop("use write, plan, home, learned, kitchen or read")
const file = fs.readFileSync(process.argv[3], "utf8"), given = cmd === "learned" || cmd === "kitchen" ? null : JSON.parse(file)
// home: {"day","tips":[...]} adds or replaces those tips in today's message. learned: a plain text file, replaces the notebook
if (cmd === "home" && (!was || was.day !== given.day)) stop("today's message is missing, so use write with a full message instead")
const n = cmd === "write" ? given : cmd === "home" ? Object.assign({}, was, { tips: (was.tips || []).filter(x => !given.tips.some(y => y.when === x.when)).concat(given.tips) }) : was
const plan = cmd === "plan" ? given : was && was.plan, learned = cmd === "learned" ? file.trim() : was && was.learned, kitchen = cmd === "kitchen" ? file.trim() : was && was.kitchen
if (kitchen && kitchen.length > 1800) stop("the kitchen list must be 1800 characters or fewer, it is " + kitchen.length)
if (learned && learned.length > 3000) stop("the notebook must be 3000 characters or fewer, it is " + learned.length + ". Merge or drop old lines")
if (!/^\d{4}-\d\d-\d\d$/.test(n.day)) stop("day must be YYYY-MM-DD")
if (!["ok", "watch", "alert"].includes(n.level)) stop("level must be ok, watch or alert")
if (!n.title || n.title.length > 32) stop("title must be 1 to 32 characters, it is " + (n.title || "").length)
if (!n.why || n.why.length > 700) stop("why must be 1 to 700 characters, it is " + (n.why || "").length)
if (plan && (!/^\d{4}-\d\d-\d\d$/.test(plan.start) || !(plan.deficit >= 0 && plan.deficit <= 750) || !(plan.min >= 1600))) stop("plan needs a start date, a deficit of 0 to 750 and a minimum of 1600 or more")
for (const x of plan && plan.steps || []) if (!/^\d{4}-\d\d-\d\d$/.test(x.from) || !(x.deficit >= 0 && x.deficit <= 750) || !(x.min >= 1600)) stop("each step needs a from date, a deficit of 0 to 750 and a minimum of 1600 or more")
for (const x of n.tips || []) {
  if (!["morning", "aftergym", "home", "evening"].includes(x.when)) stop("tip when must be morning, aftergym, home or evening")
  if (!x.title || x.title.length > 32) stop(x.when + " tip title must be 1 to 32 characters, it is " + (x.title || "").length)
  if (!x.line || x.line.length > 40) stop(x.when + " tip line must be 1 to 40 characters, it is " + (x.line || "").length)
  if (!x.why || x.why.length > 450) stop(x.when + " tip why must be 1 to 450 characters, it is " + (x.why || "").length)
}
if (n.line && n.line.length > 40) stop("line must be 40 characters or fewer, it is " + n.line.length)
const text = JSON.stringify({ v: 1, at: Date.now(), day: n.day, level: n.level, rest: !!n.rest, title: n.title, line: n.line || undefined, why: n.why, plan: plan || undefined, tips: n.tips && n.tips.length ? n.tips : undefined, learned: learned || undefined, kitchen: kitchen || undefined }).replace(/[^\x20-\x7e]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"))
if (text.length > 11000) stop("message is too long")
// always the same size, so the length gives nothing away
const nonce = new Uint8Array(require("crypto").randomBytes(24)), box = nacl.secretbox(new Uint8Array(Buffer.from(text.padEnd(11000))), nonce, key)
fs.writeFileSync(OUT, Buffer.concat([Buffer.from(nonce), Buffer.from(box)]).toString("base64") + "\n")
console.log("Saved, encrypted")
