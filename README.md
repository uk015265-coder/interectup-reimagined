<div align="center">

# InteractUp — Reimagined

**A 3D, multi-audience website for India's youth leadership community, with a built-in admin CMS.**

`Node.js` · `Express` · `SQLite` · `Three.js` · `GSAP` · `Vanilla JS`

</div>

---

## What this is

A complete redesign of [interactup.in](https://www.interactup.in) built for four audiences at once (students, colleges, brands, and communities), plus a password-protected admin panel so the team can publish events, competitions, announcements and more **without touching code**.

| Public site | Admin panel |
|---|---|
| Interactive 3D India map, globe, scroll story, command palette (Ctrl or ⌘ + K), microphone Speak Booth, four audience spaces, 13-initiative explorer, FAQ | Enquiries inbox, event and competition publisher, announcements, gallery, leadership, site settings, CSV exports |

## Quick start

```bash
npm install
ADMIN_PASSWORD=choose-a-long-password npm start
```

- Site: <http://localhost:3000>
- Admin: <http://localhost:3000/admin>

Windows PowerShell: `$env:ADMIN_PASSWORD="choose-a-long-password"; npm start`

**Want to see the layout filled with demo content?** Start with `SEED_DEMO=1`. Never do this in production: the demo content contains placeholder people and numbers.

## Project structure

```
.
├── server.js            Express API, SQLite schema, auth, security
├── public/
│   ├── index.html       The website (single file, no build step)
│   └── admin.html       The admin panel
├── Dockerfile           Container build
├── render.yaml          One-click Render blueprint (with persistent disk)
├── .env.example         All settings explained
└── README.md
```

## Using the admin panel (`/admin`)

Sign in with `ADMIN_PASSWORD`. Everything you save appears on the site immediately, with no redeploy.

| Admin tab | What you do | Where it shows on the website |
|---|---|---|
| **Overview** | See enquiry totals, 14-day trend, counts per audience, upcoming events | Admin only |
| **Enquiries** | Search, filter, set status (new / contacted / closed), add private notes, export CSV | Admin only. Submitted from the "Request…" and "Contact the team" forms |
| **Events** | Publish events **and competitions** with full details (below) | **"Next up"** strip near the top (next 3 events) and the **Event hub** (*Built for every side of the table → Communities*) |
| **Announcements** | Short news cards with a tag and optional link | **"What's active this week."** section |
| **Gallery** | Talks, debates, reels and workshops with speaker and link | **"Live Experience Gallery."** section |
| **Leadership** | Committee members and member appreciations (points and badges) | **"Leadership, volunteer charter & citations."** section |
| **Members** | See who has an account, reset a forgotten password (you give them a temporary one), delete or export members as CSV | Admin only. Members sign in from the **Sign in** button at the top of the site |
| **Site Controls** | Hero line above the headline, top notice banner, WhatsApp community link | Hero, the banner at the very top, and all "Join" buttons |

### Publishing an event or competition

Open **Events** and fill the form. Only the first five fields are required.

| Field | Required | What visitors see |
|---|---|---|
| Title, City | Yes | Event name and location |
| Type | Yes | Debate, Pitch, Summit, Meetup, **Competition**, Workshop. Competitions get a highlighted tag and their own filter chip |
| Starts | Yes | Date and time, and the "Add to calendar" file |
| Capacity | No | Seat limit. When full, the button changes to "Event full" and RSVPs stop |
| Visibility | Yes | **Published** shows it live. **Hidden** keeps it as a draft |
| Mode | No | In person, Online or Hybrid |
| Venue or meeting link | No | Where it happens |
| Entry fee | No | For example "Free" or "₹199" |
| Registration deadline | No | After this time the RSVP button shows "Registration closed" and the server rejects new RSVPs |
| Official registration link | No | Adds an **"Official registration ↗"** button (only http and https links are accepted) |
| Contact for queries | No | Email or phone |
| Prizes and rewards | No | For example "₹10,000 cash, certificates, internship" |
| Who can participate (eligibility) | No | Age, year, stream, team size |
| About this event | No | Rounds, rules and format |

Visitors open **"Details and eligibility"** on any event to read everything. Events disappear from the site about 6 hours after they start. Use **Edit** to change an event, **RSVPs** to see who signed up, and **CSV** to export them.

**Example, a competition:**
Title *National Debate Cup* · City *Delhi NCR* · Type *Competition* · Mode *Hybrid* · Venue *Hall 3, Delhi University* · Fee *Free* · Deadline *two days before* · Eligibility *College students, teams of 2* · Prizes *₹10,000 + internship*.

## Member accounts

Visitors can create a free account from the **Sign in** button in the top bar.

| Feature | How it works |
|---|---|
| Sign up and sign in | Name, email and password (8 to 128 characters) with a consent checkbox. Sessions last 7 days |
| One-click RSVP | Signed-in members register for an event or competition without retyping their details |
| **My space** (click "Hi, Name") | Edit profile (name, college), see and cancel your RSVPs, see the status of enquiries you sent (Received, We've been in touch, Closed), change password, sign out, delete account |
| Forgotten password | There is no email service, so the member messages the team and an admin uses **Members → Reset password**, then shares the temporary password. Changing a password signs out every other device |
| Anonymous use | Everything still works without an account: forms and RSVPs only need a name and email |

Deleting an account removes the member and their RSVPs. Enquiries they sent stay with the team but are no longer linked to them.

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `ADMIN_PASSWORD` | **Yes** | Admin login (12+ characters in production) |
| `SESSION_SECRET` | Recommended | Signs admin sessions. Without it you are logged out on every restart |
| `NODE_ENV` | Production | Set to `production` for secure cookies and HTTPS upgrade |
| `DB_PATH` | Production | SQLite file location, for example `/data/interactup.db` on a persistent disk |
| `TRUST_PROXY` | Behind a proxy | Set to `1` on Render, Railway and similar so rate limits see real visitor IPs |
| `PORT` | No | Defaults to 3000 |
| `LEAD_WEBHOOK_URL` | No | Receives a JSON message for every new enquiry (Slack, Zapier, Make) |
| `SEED_DEMO` | No | `1` loads demo content. Leave unset in production |

## Deploy

You need a host that runs Node **and keeps a disk**. Static-only hosts (Netlify, GitHub Pages, Vercel static) cannot run the backend.

**Render (recommended).** New → Blueprint → connect this repository. `render.yaml` creates the service and a 1 GB disk. Enter `ADMIN_PASSWORD` when asked. Disks need a paid plan, because free tiers erase the database on every redeploy.

**Docker**

```bash
docker build -t interactup .
docker run -p 3000:3000 -v iu-data:/data \
  -e ADMIN_PASSWORD=... -e SESSION_SECRET=... interactup
```

**Static fallback.** If you upload only `public/` to a static host, the site still works, but forms open a pre-filled WhatsApp message to the team, events show sample data, and the admin panel is unavailable.

Always serve over **HTTPS**. Check `/healthz` returns `{"ok":true}` after deploying.

## API reference

**Public**

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/events` | Published upcoming events with all details and RSVP counts |
| GET | `/api/site-data` | Announcements, gallery, committee, appreciations and settings |
| POST | `/api/leads` | Submit an enquiry (rate limited, honeypot, consent required) |
| POST | `/api/rsvp` | RSVP to an event (respects capacity and deadline) |
| POST | `/api/auth/signup`, `/api/auth/login`, `/api/auth/logout` | Member accounts (rate limited) |
| GET / PATCH / DELETE | `/api/auth/me` | Read, update or delete my account (with my RSVPs and enquiry statuses) |
| POST | `/api/auth/password` | Change my password |
| DELETE | `/api/auth/rsvps/:event_id` | Cancel my RSVP |
| GET | `/healthz` | Health check |

**Admin** (cookie session; all changes need the `X-Requested-With: fetch` header)

`/api/admin/login` · `logout` · `stats` · `leads` (+ `.csv`) · `events` (+ `/:id/rsvps`, `rsvps.csv`) · `users` (+ `.csv`, `/:id/reset`) · `announcements` · `gallery` · `committee` · `appreciations` · `settings`

## Security

- HMAC-signed, HttpOnly, SameSite=Strict admin cookie (Secure in production), login rate limit, constant-time password check
- Member passwords are hashed with scrypt (per-user salt) and never returned by any API; login errors are identical for wrong email and wrong password, and login timing does not reveal which emails exist
- Member and admin sessions are separate signed HttpOnly cookies; a member cookie can never act as admin, and changing a password invalidates old sessions
- Helmet security headers with a Content Security Policy
- Parameterised SQL everywhere; all public text is escaped before display
- Links saved by admins must be `http(s)://`, `#` or `/`. Anything else (such as `javascript:`) is discarded
- CSV exports neutralise spreadsheet formula injection
- Public forms: rate limiting, hidden honeypot field, input length limits and a consent checkbox

## Data and backups

All data lives in one SQLite file (`DB_PATH`). Back it up by copying that file regularly. Older databases upgrade automatically on start (new event columns are added without losing data).

## Before you go live

- [ ] Set a strong `ADMIN_PASSWORD` and a random `SESSION_SECRET`
- [ ] Leave `SEED_DEMO` unset, then add your real events, announcements and committee in `/admin`
- [ ] Review the sample figures on the page: the ten-city map, Delhi immersion estimator prices and the globe corridors
- [ ] Add a privacy policy link beside the consent checkbox and decide how long you keep enquiries
- [ ] Know the limits of accounts: emails are not verified and there is no automatic password-reset email (resets go through an admin). Mention this in your documentation
- [ ] Test on a mid-range phone and in Chrome, Safari and Firefox

## Roadmap

Email verification and self-service password reset · per-admin accounts and roles · email confirmations for RSVPs and enquiries · image uploads for the gallery · multilingual content.

## Credits

Built for the InteractUp National Hackathon (Round 1). Code was developed with AI assistance (Claude by Anthropic) and reviewed and extended by the team. Uses Three.js, GSAP, Express, better-sqlite3, Helmet and express-rate-limit. Logo and public statistics come from interactup.in.
