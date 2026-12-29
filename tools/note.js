// Encrypts the morning message for the widget. The key is never stored here: it comes from the CUT_KEY environment variable.
// write: CUT_KEY=... node tools/note.js write message.json     check: CUT_KEY=... node tools/note.js read
// message.json: {"day":"YYYY-MM-DD","level":"ok|watch|alert","rest":false,"title":"up to 32 characters","why":"up to 700 characters"}
const fs = require("fs"), path = require("path"), nacl = require("./nacl.min.js")
const OUT = path.join(__dirname, "..", "note.txt"), key = new Uint8Array(Buffer.from(process.env.CUT_KEY || "", "base64"))
const stop = m => { console.error("Not saved: " + m); process.exit(1) }
if (key.length !== 32) stop("CUT_KEY is missing or wrong")
if (process.argv[2] === "read") {
  const b = new Uint8Array(Buffer.from(fs.readFileSync(OUT, "utf8"), "base64")), m = nacl.secretbox.open(b.slice(24), b.slice(0, 24), key)
  if (!m) stop("this key does not open note.txt")
  console.log(JSON.stringify(JSON.parse(Buffer.from(m).toString()), null, 2)); process.exit()
}
const n = JSON.parse(fs.readFileSync(process.argv[3], "utf8"))
if (!/^\d{4}-\d\d-\d\d$/.test(n.day)) stop("day must be YYYY-MM-DD")
if (!["ok", "watch", "alert"].includes(n.level)) stop("level must be ok, watch or alert")
if (!n.title || n.title.length > 32) stop("title must be 1 to 32 characters, it is " + (n.title || "").length)
if (!n.why || n.why.length > 700) stop("why must be 1 to 700 characters, it is " + (n.why || "").length)
const text = JSON.stringify({ v: 1, at: Date.now(), day: n.day, level: n.level, rest: !!n.rest, title: n.title, why: n.why }).replace(/[^\x20-\x7e]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"))
if (text.length > 2000) stop("message is too long")
// always the same size, so the length gives nothing away
const nonce = new Uint8Array(require("crypto").randomBytes(24)), box = nacl.secretbox(new Uint8Array(Buffer.from(text.padEnd(2000))), nonce, key)
fs.writeFileSync(OUT, Buffer.concat([Buffer.from(nonce), Buffer.from(box)]).toString("base64") + "\n")
console.log("Saved, encrypted")
