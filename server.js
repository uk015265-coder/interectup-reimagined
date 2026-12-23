import express from "express";
import Database from "better-sqlite3";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const PROD = process.env.NODE_ENV === "production";
const PORT = +process.env.PORT || 3000;
const PASS = process.env.ADMIN_PASSWORD || "";
if (!PASS || (PROD && PASS.length < 12)) {
  console.error("Set ADMIN_PASSWORD (12+ characters in production).");
  process.exit(1);
}
const SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
if (!process.env.SESSION_SECRET) console.warn("SESSION_SECRET not set: admin sessions reset on restart.");
const DB_PATH = process.env.DB_PATH || path.join(here, "data", "interactup.db");
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.exec(`
CREATE TABLE IF NOT EXISTS leads(
  id INTEGER PRIMARY KEY,
  type TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  org TEXT,
  message TEXT,
  data TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS events(
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  city TEXT NOT NULL,
  kind TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  capacity INTEGER,
  published INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS rsvps(
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(event_id, email)
);
CREATE TABLE IF NOT EXISTS announcements(
  id INTEGER PRIMARY KEY,
  tag TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  link TEXT,
  published INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS gallery(
  id INTEGER PRIMARY KEY,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  speaker TEXT NOT NULL,
  summary TEXT NOT NULL,
  url TEXT,
  published INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS committee(
  id INTEGER PRIMARY KEY,
  tenure TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  bio TEXT NOT NULL,
  published INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS appreciations(
  id INTEGER PRIMARY KEY,
  member_name TEXT NOT NULL,
  badge TEXT NOT NULL,
  citation TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 50,
  published INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  pw_hash TEXT NOT NULL,
  pw_ver INTEGER NOT NULL DEFAULT 1,
  college TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_login TEXT
);
CREATE TABLE IF NOT EXISTS settings(
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS leads_type_status ON leads(type, status, id);
CREATE INDEX IF NOT EXISTS events_start ON events(starts_at);`);

for (const sql of ["ALTER TABLE rsvps ADD COLUMN user_id INTEGER", "ALTER TABLE leads ADD COLUMN user_id INTEGER"]) { try { db.exec(sql); } catch { /* already there */ } }
/* Upgrade older databases: competition detail columns on events */
for (const [c, t] of [["description","TEXT"],["eligibility","TEXT"],["venue","TEXT"],["mode","TEXT"],["fee","TEXT"],["prize","TEXT"],["deadline","TEXT"],["reg_link","TEXT"],["contact","TEXT"]]) {
  try { db.exec(`ALTER TABLE events ADD COLUMN ${c} ${t}`); } catch { /* column already exists */ }
}
/* Demo content is OFF by default so a live site never shows invented people or numbers. Start with SEED_DEMO=1 to preview the layout. */
const SEED = process.env.SEED_DEMO === "1";
db.transaction(() => {
  if (SEED && db.prepare("SELECT COUNT(*) n FROM events").get().n === 0) {
    const day = 864e5;
    const iso = days => { const d = new Date(Date.now() + days * day); d.setHours(17, 30, 0, 0); return d.toISOString(); };
    const ins = db.prepare("INSERT INTO events(title,city,kind,starts_at,capacity,published) VALUES(?,?,?,?,?,1)");
    ins.run("JAM 2.0 & Turncoat Speaking Clash", "Delhi NCR", "Debate", iso(4), 60);
    ins.run("Connect Circle Wellness & Networking Mixer", "Bengaluru", "Meetup", iso(9), 40);
    ins.run("Startup Lab: 50k Sprint Pitch Arena", "Hyderabad", "Pitch", iso(15), 80);
    ins.run("National Youth Leadership & Global Delegates Conclave", "Mumbai", "Summit", iso(22), 150);
  }
  if (SEED && db.prepare("SELECT COUNT(*) n FROM announcements").get().n === 0) {
    const ins = db.prepare("INSERT INTO announcements(tag,title,body,link,published) VALUES(?,?,?,?,1)");
    ins.run("Fluency", "Mon & Wed Live Fluency Batches Open", "Join Mrs. Shweta Shukla’s certified speaking circles—100% free for students and young professionals.", "#tools");
    ins.run("Meetup", "Bengaluru & Delhi NCR Chapter Mixers", "Offline Connect Circle & Startup Lab roundtables are open for RSVPs in the Event Hub.", "#for-you");
    ins.run("Milestone", "6,000+ Builders Across 45+ Campuses", "Apply for the 2026–27 National Core Committee or join a Live Audit squad.", "#leadership");
  }
  if (SEED && db.prepare("SELECT COUNT(*) n FROM gallery").get().n === 0) {
    const ins = db.prepare("INSERT INTO gallery(category,title,speaker,summary,url,published) VALUES(?,?,?,?,?,1)");
    ins.run("Leader Talks", "InspireTalk: Scaling Product & Career Leverage", "VP Bain & Company · VP Paytm · HR Lead Volvo India", "Candid operator breakdowns on executive communication, hiring signals and real execution.", "https://www.linkedin.com/company/interactup/");
    ins.run("Debates & Battles", "Mock Press & Turncoat Championship", "SIGNAL National Speaking Circuit", "Fast-switch arguments and press-room grilling where members flip stances under 30s pressure.", "#tools");
    ins.run("Reels & Clips", "JAM 2.0: 60-Second Stage Presence Highlights", "Mrs. Shweta Shukla & Campus Champions", "Before-and-after stage confidence breakthroughs from our weekend speaking cohorts.", "https://www.instagram.com/interactup/");
    ins.run("Workshops & Meetups", "Bengaluru Connect Circle & Startup Lab Mixer", "Agam Agarwal · Rajeev Tiwari · Darpan Vashishtha", "Peer mentoring, founder problem stress-testing and cross-campus networking.", "https://chat.whatsapp.com/HrgxdxPQEn9DAlp4PFH6d0");
  }
  if (SEED && db.prepare("SELECT COUNT(*) n FROM committee").get().n === 0) {
    const ins = db.prepare("INSERT INTO committee(tenure,name,role,bio,published) VALUES(?,?,?,?,?)");
    ins.run("2026–27", "Megha", "National President", "Leads national chapter governance, institutional MoUs and flagship leadership conclaves.", 1);
    ins.run("2026–27", "Nayna", "General Secretary", "Steers cross-city operations, Core Committee sprints and pan-India member onboarding.", 1);
    ins.run("2026–27", "Skill Development Lead", "National Core Committee", "Runs weekly Fluency Chapters, SIGNAL battles, JAM 2.0 & Weirdo Theatre Collective.", 1);
    ins.run("2026–27", "Corporate & Startup Leads", "National Core Committee", "Coordinates 6 Live Audit tracks, 50k Sprint challenges and brand collaborations.", 1);
  }
  if (SEED && db.prepare("SELECT COUNT(*) n FROM appreciations").get().n === 0) {
    const ins = db.prepare("INSERT INTO appreciations(member_name,badge,citation,points,published) VALUES(?,?,?,?,1)");
    ins.run("Aarav Sharma", "Gold 1 · SIGNAL", "Led 4 consecutive Turncoat wins & mentored 18 freshmen in Fluency Batch.", 340);
    ins.run("Ananya Verma", "Audit Lead · Mumbai", "Completed 28 retail mystery audits with 100% synthesis accuracy.", 295);
    ins.run("Rohan Kulkarni", "Founder · Startup Lab", "Shipped Blueprint Syndicate MVP & pitched at 50k Sprint Arena.", 260);
    ins.run("Ishita Sen", "Chapter Convener · Kolkata", "Onboarded 140 new campus members & hosted inter-college Civic Forum.", 240);
  }
  if (db.prepare("SELECT COUNT(*) n FROM settings").get().n === 0) {
    const ins = db.prepare("INSERT INTO settings(key,value) VALUES(?,?)");
    ins.run("hero_eyebrow", "National Youth Leadership NGO · 45+ Campuses");
    ins.run("notice_banner", "");
    ins.run("whatsapp_url", "https://chat.whatsapp.com/HrgxdxPQEn9DAlp4PFH6d0");
  }
})();

const TYPES = ["student", "college", "brand", "community", "volunteer", "general"];
const STATUS = ["new", "contacted", "closed"];
const KINDS = ["Debate", "Pitch", "Summit", "Meetup", "Competition", "Workshop"];
const MODES = ["In person", "Online", "Hybrid"];
const GCATS = ["Leader Talks", "Debates & Battles", "Reels & Clips", "Workshops & Meetups"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const clean = (v, n) => String(v ?? "").trim().slice(0, n);
const safeUrl = u => {
  const s = clean(u, 400);
  if (!s) return "";
  if (s.startsWith("#") || s.startsWith("/") || /^https?:\/\//i.test(s)) return s;
  return "";
};

const app = express();
if (process.env.TRUST_PROXY) app.set("trust proxy", +process.env.TRUST_PROXY || 1);
app.disable("x-powered-by");
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "https://cdnjs.cloudflare.com"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:", "blob:", "https://interactup.in"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      upgradeInsecureRequests: PROD ? [] : null
    }
  }
}));
app.use(express.json({ limit: "25kb" }));

const sign = p => crypto.createHmac("sha256", SECRET).update(p).digest("base64url");
const mint = () => { const p = Buffer.from(JSON.stringify({ exp: Date.now() + 12 * 36e5 })).toString("base64url"); return p + "." + sign(p); };
const valid = t => {
  if (!t) return false;
  const [p, s] = t.split(".");
  if (!p || !s) return false;
  const a = Buffer.from(s), b = Buffer.from(sign(p));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try { return JSON.parse(Buffer.from(p, "base64url")).exp > Date.now(); } catch { return false; }
};
const cookies = req => Object.fromEntries(
  (req.headers.cookie || "").split(";").map(c => c.trim().split("=")).filter(c => c[0]).map(([k, ...v]) => [k, v.join("=")])
);
const same = (a, b) => crypto.timingSafeEqual(
  crypto.createHash("sha256").update(a).digest(),
  crypto.createHash("sha256").update(b).digest()
);
const auth = (req, res, next) => {
  if (!valid(cookies(req).iu_admin)) return res.status(401).json({ error: "Not signed in" });
  if (req.method !== "GET" && req.get("x-requested-with") !== "fetch") return res.status(403).json({ error: "Bad request" });
  next();
};

const pub = rateLimit({ windowMs: 3600e3, limit: 35, standardHeaders: true, legacyHeaders: false, message: { error: "Too many requests. Please try again later." } });
const loginLimit = rateLimit({ windowMs: 15 * 60e3, limit: 12, standardHeaders: true, legacyHeaders: false, message: { error: "Too many attempts. Try again in 15 minutes." } });

const notify = payload => {
  const u = process.env.LEAD_WEBHOOK_URL;
  if (!u) return;
  fetch(u, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: `New ${payload.type} enquiry from ${payload.name} (${payload.email})${payload.org ? " · " + payload.org : ""}`,
      ...payload
    })
  }).catch(() => { });
};

/* ---- member accounts: scrypt password hashes, signed HttpOnly session cookie, session ends when the password changes ---- */
const scrypt = (pw, salt) => new Promise((ok, no) => crypto.scrypt(pw, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => e ? no(e) : ok(k)));
const hashPw = async pw => { const salt = crypto.randomBytes(16); return `scrypt$${salt.toString("hex")}$${(await scrypt(pw, salt)).toString("hex")}`; };
const checkPw = async (pw, stored) => { const [, sl, h] = String(stored).split("$"); if (!sl || !h) return false; const a = Buffer.from(h, "hex"), b = await scrypt(pw, Buffer.from(sl, "hex")); return a.length === b.length && crypto.timingSafeEqual(a, b); };
const DUMMY_HASH = await hashPw("not-a-real-password");
const mintUser = u => { const p = Buffer.from(JSON.stringify({ u: u.id, v: u.pw_ver, exp: Date.now() + 7 * 864e5 })).toString("base64url"); return p + "." + sign("u:" + p); };
const setUserCookie = (res, token) => res.setHeader("Set-Cookie", `iu_user=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${token ? 604800 : 0}${PROD ? "; Secure" : ""}`);
const memberOf = req => {
  const t = cookies(req).iu_user; if (!t) return null; const [p, sg] = t.split("."); if (!p || !sg) return null;
  const a = Buffer.from(sg), b = Buffer.from(sign("u:" + p)); if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { const d = JSON.parse(Buffer.from(p, "base64url")); if (d.exp < Date.now()) return null;
    const u = db.prepare("SELECT id,name,email,college,pw_ver,created_at FROM users WHERE id=?").get(d.u); return u && u.pw_ver === d.v ? u : null; } catch { return null; }
};
const needMember = (req, res, next) => {
  const u = memberOf(req); if (!u) return res.status(401).json({ error: "Please sign in." });
  if (req.method !== "GET" && req.get("x-requested-with") !== "fetch") return res.status(403).json({ error: "Bad request" });
  req.user = u; next(); };
const pubUser = u => ({ id: u.id, name: u.name, email: u.email, college: u.college || "", joined: u.created_at });
const authLimit = rateLimit({ windowMs: 15 * 60e3, limit: 15, standardHeaders: true, legacyHeaders: false, message: { error: "Too many attempts. Try again in 15 minutes." } });
const signupLimit = rateLimit({ windowMs: 3600e3, limit: 10, standardHeaders: true, legacyHeaders: false, message: { error: "Too many sign-ups from this network. Try again later." } });
const goodPw = p => typeof p === "string" && p.length >= 8 && p.length <= 128;

app.post("/api/auth/signup", signupLimit, async (req, res) => {
  const b = req.body || {}, name = clean(b.name, 120), email = clean(b.email, 200).toLowerCase();
  if (!name || !EMAIL.test(email)) return res.status(400).json({ error: "Please enter your name and a valid email." });
  if (!goodPw(b.password)) return res.status(400).json({ error: "Use a password of 8 to 128 characters." });
  if (!b.consent) return res.status(400).json({ error: "Please tick the consent box." });
  if (db.prepare("SELECT 1 FROM users WHERE email=?").get(email)) return res.status(409).json({ error: "An account with this email already exists. Please sign in." });
  const id = db.prepare("INSERT INTO users(name,email,pw_hash) VALUES(?,?,?)").run(name, email, await hashPw(b.password)).lastInsertRowid;
  setUserCookie(res, mintUser({ id, pw_ver: 1 })); res.status(201).json({ ok: true });
});
app.post("/api/auth/login", authLimit, async (req, res) => {
  const b = req.body || {}, u = db.prepare("SELECT * FROM users WHERE email=?").get(clean(b.email, 200).toLowerCase());
  const ok = await checkPw(String(b.password || ""), u ? u.pw_hash : DUMMY_HASH);
  if (!u || !ok) return res.status(401).json({ error: "Wrong email or password." });
  db.prepare("UPDATE users SET last_login=datetime('now') WHERE id=?").run(u.id); setUserCookie(res, mintUser(u)); res.json({ ok: true });
});
app.post("/api/auth/logout", (q, res) => { setUserCookie(res, ""); res.json({ ok: true }); });
app.get("/api/auth/me", (req, res) => {
  const u = memberOf(req); if (!u) return res.json({ user: null });
  res.json({ user: pubUser(u),
    rsvps: db.prepare("SELECT r.event_id,e.title,e.city,e.kind,e.starts_at,e.venue,e.mode FROM rsvps r JOIN events e ON e.id=r.event_id WHERE r.user_id=? ORDER BY e.starts_at").all(u.id),
    leads: db.prepare("SELECT id,type,status,created_at FROM leads WHERE user_id=? ORDER BY id DESC LIMIT 20").all(u.id) });
});
app.patch("/api/auth/me", needMember, (req, res) => {
  const b = req.body || {}, name = clean(b.name, 120); if (!name) return res.status(400).json({ error: "Name can’t be empty." });
  db.prepare("UPDATE users SET name=?, college=? WHERE id=?").run(name, clean(b.college, 160), req.user.id); res.json({ ok: true });
});
app.post("/api/auth/password", needMember, authLimit, async (req, res) => {
  const b = req.body || {}, u = db.prepare("SELECT * FROM users WHERE id=?").get(req.user.id);
  if (!(await checkPw(String(b.current || ""), u.pw_hash))) return res.status(401).json({ error: "Current password is wrong." });
  if (!goodPw(b.next)) return res.status(400).json({ error: "Use a new password of 8 to 128 characters." });
  db.prepare("UPDATE users SET pw_hash=?, pw_ver=pw_ver+1 WHERE id=?").run(await hashPw(b.next), u.id);
  setUserCookie(res, mintUser({ id: u.id, pw_ver: u.pw_ver + 1 })); res.json({ ok: true });
});
app.delete("/api/auth/me", needMember, authLimit, async (req, res) => {
  const u = db.prepare("SELECT * FROM users WHERE id=?").get(req.user.id);
  if (!(await checkPw(String((req.body || {}).password || ""), u.pw_hash))) return res.status(401).json({ error: "Password is wrong." });
  db.transaction(() => { db.prepare("DELETE FROM rsvps WHERE user_id=?").run(u.id); db.prepare("UPDATE leads SET user_id=NULL WHERE user_id=?").run(u.id); db.prepare("DELETE FROM users WHERE id=?").run(u.id); })();
  setUserCookie(res, ""); res.json({ ok: true });
});
app.delete("/api/auth/rsvps/:event_id", needMember, (req, res) => { db.prepare("DELETE FROM rsvps WHERE user_id=? AND event_id=?").run(req.user.id, +req.params.event_id); res.json({ ok: true }); });

app.get("/healthz", (q, s) => s.json({ ok: true }));
app.get("/api/events", (q, s) => s.json(
  db.prepare(`SELECT e.id,e.title,e.city,e.kind,e.starts_at,e.capacity,e.description,e.eligibility,e.venue,e.mode,e.fee,e.prize,e.deadline,e.reg_link,e.contact,(SELECT COUNT(*) FROM rsvps r WHERE r.event_id=e.id) going FROM events e WHERE e.published=1 AND e.starts_at>=? ORDER BY e.starts_at LIMIT 50`)
    .all(new Date(Date.now() - 6 * 36e5).toISOString())
));

app.get("/api/site-data", (q, s) => {
  const settings = Object.fromEntries(db.prepare("SELECT key, value FROM settings").all().map(r => [r.key, r.value]));
  s.json({
    announcements: db.prepare("SELECT id,tag,title,body,link FROM announcements WHERE published=1 ORDER BY id DESC LIMIT 12").all(),
    gallery: db.prepare("SELECT id,category,title,speaker,summary,url FROM gallery WHERE published=1 ORDER BY id DESC LIMIT 30").all(),
    committee: db.prepare("SELECT id,tenure,name,role,bio FROM committee WHERE published=1 ORDER BY id ASC LIMIT 40").all(),
    appreciations: db.prepare("SELECT id,member_name,badge,citation,points FROM appreciations WHERE published=1 ORDER BY points DESC, id DESC LIMIT 20").all(),
    settings
  });
});

app.post("/api/leads", pub, (req, res) => {
  const b = req.body || {};
  if (b.website) return res.json({ ok: true });
  const type = TYPES.includes(b.type) ? b.type : "general";
  const name = clean(b.name, 120), email = clean(b.email, 200).toLowerCase();
  if (!name || !EMAIL.test(email)) return res.status(400).json({ error: "Please enter your name and a valid email." });
  if (!b.consent) return res.status(400).json({ error: "Please tick the consent box." });
  let data = "{}";
  try { const j = JSON.stringify(b.data && typeof b.data === "object" ? b.data : {}); if (j.length <= 4000) data = j; } catch { }
  const org = clean(b.org, 160);
  const r = db.prepare("INSERT INTO leads(type,name,email,phone,org,message,data,user_id) VALUES(?,?,?,?,?,?,?,?)")
    .run(type, name, email, clean(b.phone, 40), org, clean(b.message, 2000), data, (memberOf(req) || {}).id ?? null);
  notify({ id: r.lastInsertRowid, type, name, email, org, message: clean(b.message, 500) });
  res.status(201).json({ ok: true });
});

app.post("/api/rsvp", pub, (req, res) => {
  const me = memberOf(req), b = req.body || {}, id = +b.event_id, name = me ? me.name : clean(b.name, 120), email = me ? me.email : clean(b.email, 200).toLowerCase();
  if (!name || !EMAIL.test(email)) return res.status(400).json({ error: "Please enter your name and a valid email." });
  const ev = db.prepare("SELECT * FROM events WHERE id=? AND published=1").get(id);
  if (!ev) return res.status(404).json({ error: "Event not found." });
  if (ev.deadline && new Date(ev.deadline) < new Date()) return res.status(409).json({ error: "Registration for this event has closed." });
  if (ev.capacity && db.prepare("SELECT COUNT(*) n FROM rsvps WHERE event_id=?").get(id).n >= ev.capacity) {
    return res.status(409).json({ error: "Sorry, this event is full." });
  }
  const r = db.prepare("INSERT OR IGNORE INTO rsvps(event_id,name,email,user_id) VALUES(?,?,?,?)").run(id, name, email, me ? me.id : null);
  res.status(r.changes ? 201 : 200).json({ ok: true, already: !r.changes });
});

app.get("/admin", (q, s, n) => { s.set("X-Robots-Tag", "noindex"); n(); });
app.post("/api/admin/login", loginLimit, (req, res) => {
  if (!same(String(req.body?.password || ""), PASS)) return res.status(401).json({ error: "Wrong password" });
  res.setHeader("Set-Cookie", `iu_admin=${mint()}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${PROD ? "; Secure" : ""}`);
  res.json({ ok: true });
});
app.post("/api/admin/logout", (q, res) => {
  res.setHeader("Set-Cookie", "iu_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0");
  res.json({ ok: true });
});

const one = (sql, ...a) => db.prepare(sql).get(...a);
app.get("/api/admin/stats", auth, (q, s) => s.json({
  total: one("SELECT COUNT(*) n FROM leads").n,
  fresh: one("SELECT COUNT(*) n FROM leads WHERE status='new'").n,
  byType: db.prepare("SELECT type, COUNT(*) n FROM leads GROUP BY type").all(),
  byStatus: db.prepare("SELECT status, COUNT(*) n FROM leads GROUP BY status").all(),
  last14: db.prepare("SELECT date(created_at) d, COUNT(*) n FROM leads WHERE created_at>=datetime('now','-13 days') GROUP BY d").all(),
  upcoming: one("SELECT COUNT(*) n FROM events WHERE starts_at>=? AND published=1", new Date().toISOString()).n,
  rsvps: one("SELECT COUNT(*) n FROM rsvps").n,
  announcements: one("SELECT COUNT(*) n FROM announcements WHERE published=1").n,
  gallery: one("SELECT COUNT(*) n FROM gallery WHERE published=1").n
}));

const leadWhere = q => {
  const w = [], a = [];
  if (TYPES.includes(q.type)) { w.push("type=?"); a.push(q.type); }
  if (STATUS.includes(q.status)) { w.push("status=?"); a.push(q.status); }
  if (q.q) { w.push("(name LIKE ? OR email LIKE ? OR org LIKE ? OR message LIKE ?)"); const l = `%${clean(q.q, 80)}%`; a.push(l, l, l, l); }
  return [w.length ? "WHERE " + w.join(" AND ") : "", a];
};
const cell = v => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
const csv = (res, name, rows, cols) => {
  res.set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"` });
  res.send("\ufeff" + [cols.join(","), ...rows.map(r => cols.map(c => cell(r[c])).join(","))].join("\r\n"));
};
const LCOLS = ["id", "created_at", "type", "status", "name", "email", "phone", "org", "message", "data", "notes"];

app.get("/api/admin/leads", auth, (req, res) => { const [w, a] = leadWhere(req.query); res.json(db.prepare(`SELECT * FROM leads ${w} ORDER BY id DESC LIMIT 500`).all(...a)); });
app.get("/api/admin/leads.csv", auth, (req, res) => { const [w, a] = leadWhere(req.query); csv(res, "interactup-leads.csv", db.prepare(`SELECT * FROM leads ${w} ORDER BY id DESC`).all(...a), LCOLS); });
app.patch("/api/admin/leads/:id", auth, (req, res) => {
  const b = req.body || {}, id = +req.params.id;
  if (b.status !== undefined) { if (!STATUS.includes(b.status)) return res.status(400).json({ error: "Bad status" }); db.prepare("UPDATE leads SET status=? WHERE id=?").run(b.status, id); }
  if (b.notes !== undefined) db.prepare("UPDATE leads SET notes=? WHERE id=?").run(clean(b.notes, 2000), id);
  res.json({ ok: true });
});
app.delete("/api/admin/leads/:id", auth, (req, res) => { db.prepare("DELETE FROM leads WHERE id=?").run(+req.params.id); res.json({ ok: true }); });

const evBody = b => {
  const d = new Date(b.starts_at), title = clean(b.title, 140), city = clean(b.city, 80);
  if (!title || !city || !KINDS.includes(b.kind) || isNaN(d)) return null;
  const cap = parseInt(b.capacity, 10), dl = b.deadline ? new Date(b.deadline) : null;
  if (dl && isNaN(dl)) return null;
  return [title, city, b.kind, d.toISOString(), cap > 0 ? cap : null, b.published ? 1 : 0,
    clean(b.description, 1500), clean(b.eligibility, 600), clean(b.venue, 200), MODES.includes(b.mode) ? b.mode : "In person",
    clean(b.fee, 80), clean(b.prize, 300), dl ? dl.toISOString() : null, safeUrl(b.reg_link), clean(b.contact, 160)];
};
app.get("/api/admin/events", auth, (q, s) => s.json(db.prepare("SELECT e.*,(SELECT COUNT(*) FROM rsvps r WHERE r.event_id=e.id) going FROM events e ORDER BY starts_at DESC").all()));
app.get("/api/admin/events/:id/rsvps", auth, (req, res) => res.json(db.prepare("SELECT id,name,email,created_at FROM rsvps WHERE event_id=? ORDER BY id DESC").all(+req.params.id)));
app.post("/api/admin/events", auth, (req, res) => {
  const v = evBody(req.body || {}); if (!v) return res.status(400).json({ error: "Check title, city, type, date and deadline." });
  res.status(201).json({ id: db.prepare("INSERT INTO events(title,city,kind,starts_at,capacity,published,description,eligibility,venue,mode,fee,prize,deadline,reg_link,contact) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run(...v).lastInsertRowid });
});
app.put("/api/admin/events/:id", auth, (req, res) => {
  const v = evBody(req.body || {}); if (!v) return res.status(400).json({ error: "Check title, city, type, date and deadline." });
  db.prepare("UPDATE events SET title=?,city=?,kind=?,starts_at=?,capacity=?,published=?,description=?,eligibility=?,venue=?,mode=?,fee=?,prize=?,deadline=?,reg_link=?,contact=? WHERE id=?").run(...v, +req.params.id);
  res.json({ ok: true });
});
app.delete("/api/admin/events/:id", auth, (req, res) => { db.prepare("DELETE FROM events WHERE id=?").run(+req.params.id); res.json({ ok: true }); });
app.get("/api/admin/rsvps.csv", auth, (req, res) => {
  const id = +req.query.event_id;
  csv(res, "interactup-rsvps.csv", db.prepare(`SELECT r.created_at,e.title event,e.starts_at,r.name,r.email FROM rsvps r JOIN events e ON e.id=r.event_id ${id ? "WHERE e.id=?" : ""} ORDER BY r.id DESC`).all(...(id ? [id] : [])), ["created_at", "event", "starts_at", "name", "email"]);
});

app.get("/api/admin/announcements", auth, (q, s) => s.json(db.prepare("SELECT * FROM announcements ORDER BY id DESC").all()));
app.post("/api/admin/announcements", auth, (req, res) => {
  const b = req.body || {}, tag = clean(b.tag, 30), title = clean(b.title, 120), body = clean(b.body, 400), link = safeUrl(b.link);
  if (!tag || !title || !body) return res.status(400).json({ error: "Tag, title and body are required." });
  res.status(201).json({ id: db.prepare("INSERT INTO announcements(tag,title,body,link,published) VALUES(?,?,?,?,?)").run(tag, title, body, link, b.published ? 1 : 0).lastInsertRowid });
});
app.put("/api/admin/announcements/:id", auth, (req, res) => {
  const b = req.body || {}, tag = clean(b.tag, 30), title = clean(b.title, 120), body = clean(b.body, 400), link = safeUrl(b.link);
  if (!tag || !title || !body) return res.status(400).json({ error: "Tag, title and body are required." });
  db.prepare("UPDATE announcements SET tag=?,title=?,body=?,link=?,published=? WHERE id=?").run(tag, title, body, link, b.published ? 1 : 0, +req.params.id);
  res.json({ ok: true });
});
app.delete("/api/admin/announcements/:id", auth, (req, res) => { db.prepare("DELETE FROM announcements WHERE id=?").run(+req.params.id); res.json({ ok: true }); });

app.get("/api/admin/gallery", auth, (q, s) => s.json(db.prepare("SELECT * FROM gallery ORDER BY id DESC").all()));
app.post("/api/admin/gallery", auth, (req, res) => {
  const b = req.body || {}, category = GCATS.includes(b.category) ? b.category : "Leader Talks", title = clean(b.title, 140), speaker = clean(b.speaker, 120), summary = clean(b.summary, 400), url = safeUrl(b.url);
  if (!title || !speaker || !summary) return res.status(400).json({ error: "Title, speaker and summary are required." });
  res.status(201).json({ id: db.prepare("INSERT INTO gallery(category,title,speaker,summary,url,published) VALUES(?,?,?,?,?,?)").run(category, title, speaker, summary, url, b.published ? 1 : 0).lastInsertRowid });
});
app.put("/api/admin/gallery/:id", auth, (req, res) => {
  const b = req.body || {}, category = GCATS.includes(b.category) ? b.category : "Leader Talks", title = clean(b.title, 140), speaker = clean(b.speaker, 120), summary = clean(b.summary, 400), url = safeUrl(b.url);
  if (!title || !speaker || !summary) return res.status(400).json({ error: "Title, speaker and summary are required." });
  db.prepare("UPDATE gallery SET category=?,title=?,speaker=?,summary=?,url=?,published=? WHERE id=?").run(category, title, speaker, summary, url, b.published ? 1 : 0, +req.params.id);
  res.json({ ok: true });
});
app.delete("/api/admin/gallery/:id", auth, (req, res) => { db.prepare("DELETE FROM gallery WHERE id=?").run(+req.params.id); res.json({ ok: true }); });

app.get("/api/admin/committee", auth, (q, s) => s.json(db.prepare("SELECT * FROM committee ORDER BY id ASC").all()));
app.post("/api/admin/committee", auth, (req, res) => {
  const b = req.body || {}, tenure = clean(b.tenure, 30) || "2026–27", name = clean(b.name, 100), role = clean(b.role, 100), bio = clean(b.bio, 400);
  if (!name || !role || !bio) return res.status(400).json({ error: "Name, role and bio are required." });
  res.status(201).json({ id: db.prepare("INSERT INTO committee(tenure,name,role,bio,published) VALUES(?,?,?,?,?)").run(tenure, name, role, bio, b.published ? 1 : 0).lastInsertRowid });
});
app.put("/api/admin/committee/:id", auth, (req, res) => {
  const b = req.body || {}, tenure = clean(b.tenure, 30) || "2026–27", name = clean(b.name, 100), role = clean(b.role, 100), bio = clean(b.bio, 400);
  if (!name || !role || !bio) return res.status(400).json({ error: "Name, role and bio are required." });
  db.prepare("UPDATE committee SET tenure=?,name=?,role=?,bio=?,published=? WHERE id=?").run(tenure, name, role, bio, b.published ? 1 : 0, +req.params.id);
  res.json({ ok: true });
});
app.delete("/api/admin/committee/:id", auth, (req, res) => { db.prepare("DELETE FROM committee WHERE id=?").run(+req.params.id); res.json({ ok: true }); });

app.get("/api/admin/appreciations", auth, (q, s) => s.json(db.prepare("SELECT * FROM appreciations ORDER BY points DESC, id DESC").all()));
app.post("/api/admin/appreciations", auth, (req, res) => {
  const b = req.body || {}, name = clean(b.member_name, 100), badge = clean(b.badge, 80), citation = clean(b.citation, 400), pts = Math.max(0, Math.min(10000, +b.points || 0));
  if (!name || !badge || !citation) return res.status(400).json({ error: "Member name, badge and citation are required." });
  res.status(201).json({ id: db.prepare("INSERT INTO appreciations(member_name,badge,citation,points,published) VALUES(?,?,?,?,?)").run(name, badge, citation, pts, b.published ? 1 : 0).lastInsertRowid });
});
app.put("/api/admin/appreciations/:id", auth, (req, res) => {
  const b = req.body || {}, name = clean(b.member_name, 100), badge = clean(b.badge, 80), citation = clean(b.citation, 400), pts = Math.max(0, Math.min(10000, +b.points || 0));
  if (!name || !badge || !citation) return res.status(400).json({ error: "Member name, badge and citation are required." });
  db.prepare("UPDATE appreciations SET member_name=?,badge=?,citation=?,points=?,published=? WHERE id=?").run(name, badge, citation, pts, b.published ? 1 : 0, +req.params.id);
  res.json({ ok: true });
});
app.delete("/api/admin/appreciations/:id", auth, (req, res) => { db.prepare("DELETE FROM appreciations WHERE id=?").run(+req.params.id); res.json({ ok: true }); });

app.get("/api/admin/settings", auth, (q, s) => s.json(Object.fromEntries(db.prepare("SELECT key,value FROM settings").all().map(r => [r.key, r.value]))));
app.put("/api/admin/settings", auth, (req, res) => {
  const b = req.body || {};
  const up = db.prepare("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value");
  db.transaction(() => {
    if (b.hero_eyebrow !== undefined) up.run("hero_eyebrow", clean(b.hero_eyebrow, 100));
    if (b.notice_banner !== undefined) up.run("notice_banner", clean(b.notice_banner, 200));
    if (b.whatsapp_url !== undefined) up.run("whatsapp_url", safeUrl(b.whatsapp_url) || "https://chat.whatsapp.com/HrgxdxPQEn9DAlp4PFH6d0");
  })();
  res.json({ ok: true });
});

app.get("/api/admin/users", auth, (q, s) => s.json(db.prepare("SELECT u.id,u.name,u.email,u.college,u.created_at,u.last_login,(SELECT COUNT(*) FROM rsvps r WHERE r.user_id=u.id) rsvps FROM users u ORDER BY u.id DESC LIMIT 1000").all()));
app.get("/api/admin/users.csv", auth, (q, res) => csv(res, "interactup-members.csv", db.prepare("SELECT id,name,email,college,created_at,last_login FROM users ORDER BY id DESC").all(), ["id", "name", "email", "college", "created_at", "last_login"]));
app.post("/api/admin/users/:id/reset", auth, (req, res) => { /* Admin-assisted reset: no email service, so the admin shares the temporary password */
  const id = +req.params.id; if (!db.prepare("SELECT 1 FROM users WHERE id=?").get(id)) return res.status(404).json({ error: "Member not found." });
  const temp = crypto.randomBytes(9).toString("base64url");
  scrypt(temp, crypto.randomBytes(16)).then(() => hashPw(temp)).then(h => { db.prepare("UPDATE users SET pw_hash=?, pw_ver=pw_ver+1 WHERE id=?").run(h, id); res.json({ temp }); });
});
app.delete("/api/admin/users/:id", auth, (req, res) => { const id = +req.params.id;
  db.transaction(() => { db.prepare("DELETE FROM rsvps WHERE user_id=?").run(id); db.prepare("UPDATE leads SET user_id=NULL WHERE user_id=?").run(id); db.prepare("DELETE FROM users WHERE id=?").run(id); })(); res.json({ ok: true }); });
app.use(express.static(path.join(here, "public"), { extensions: ["html"], maxAge: PROD ? "1h" : 0 }));
app.use((err, q, res, n) => res.status(err.status && err.status < 500 ? err.status : 500).json({ error: err.status && err.status < 500 ? "Bad request" : "Server error" }));
app.listen(PORT, () => console.log(`InteractUp running on :${PORT}`));