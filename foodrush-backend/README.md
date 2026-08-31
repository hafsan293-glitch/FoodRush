# FoodRush Admin Backend

A tiny backend that gives you a **login-protected admin panel** to manage the restaurant's
menu items, plus an API the main website can eventually read from.

Built with **zero npm packages** — just Node.js's built-in `http`, `crypto`, and `node:sqlite`
modules. Nothing to install, nothing to configure before first run.

## Requirements

- Node.js **v22.5 or newer** (needed for the built-in `node:sqlite` module).
  Check your version: `node --version`

## First-time setup

```bash
cd backend
node seed.js
```

This creates the database file (`data/foodrush.sqlite`), a default admin login, and imports
your current menu (37 items) from the frontend's `data.js`, including the real food photos.

**Default login:**
- Username: `admin`
- Password: `foodrush2026`

Change this password later — see "Changing the admin password" below.

## Running the server

```bash
node server.js
```

Then open:
- **Admin panel:** http://localhost:4000/admin
- **API (read-only menu):** http://localhost:4000/api/menu

To use a different port: `PORT=5000 node server.js`

## What you can do in the admin panel

- Log in / log out (session cookie, 7-day expiry)
- View all menu items in a table
- Add a new item (name, price, category, tag, description, photo upload, New/Popular/Sold Out badges)
- Edit or delete any item
- View messages submitted through the website's contact form (once connected — see below)

## Changing the admin password

There's no "forgot password" flow yet (small project, one admin). To set a new password:

```bash
node -e "
const {hashPassword} = require('./lib/auth');
const db = require('./lib/db');
const {hash, salt} = hashPassword('YOUR_NEW_PASSWORD');
db.prepare('UPDATE admin_users SET password_hash=?, salt=? WHERE username=?').run(hash, salt, 'admin');
console.log('Password updated.');
"
```

## Connecting the live website to this backend

Right now the public website (`/site` folder) still reads menu data from its own `data.js` —
completely independent of this backend. That's intentional: this step focused on getting the
admin panel itself working first.

**Next step, whenever you're ready:** point `menu.html` (and the home/specials pages) at
`GET /api/menu` instead of the hardcoded `data.js` array, so changes made in the admin panel
show up on the live site immediately. Happy to build that next.

## Folder structure

```
backend/
  server.js          → the whole HTTP server (routing, static files, everything)
  seed.js             → one-time setup script (run once, safe to re-run)
  lib/
    db.js              → SQLite tables
    auth.js            → password hashing + sessions (uses Node's crypto, no bcrypt needed)
  public/admin/
    login.html
    dashboard.html
    admin.js           → dashboard behaviour (fetch calls, modal, table rendering)
    admin.css
  data/foodrush.sqlite  → the database file (created on first run)
  uploads/              → uploaded/seeded food photos
```

## Moving to MySQL later (production)

The blueprint calls for MySQL in production. The SQL used here (`lib/db.js`) is close to
standard SQL — the main things to change when migrating:
- Swap `node:sqlite`'s `DatabaseSync` for a MySQL client (e.g. `mysql2`).
- `AUTOINCREMENT` → `AUTO_INCREMENT`.
- `datetime('now')` → `NOW()`.

Everything else (routes, auth logic, admin panel) stays the same.

## Deploying

This needs a **Node.js host** that can run a persistent server (unlike the static frontend,
which works on any file host). Options: a small VPS, Railway, Render, or Hostinger's Node.js
hosting. The blueprint's own hosting section lists Hostinger/VPS for the full-stack version.
