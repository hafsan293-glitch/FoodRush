// seed.js — one-time setup: creates the default admin user and imports the current
// menu (and real photos) from the existing frontend's data.js into the database.
//
// Run this once: node seed.js
// Safe to re-run — it won't duplicate the admin user or menu items if they already exist.

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const db = require('./lib/db');
const { hashPassword } = require('./lib/auth');

const FRONTEND_DATA_JS = path.join(__dirname, '..', 'site', 'data.js');
const SEED_UPLOADS_DIR = path.join(__dirname, 'uploads', 'seed');

// ---------- 1. Create default admin user (only if none exists) ----------
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'foodrush2026';

const existingAdmin = db.prepare('SELECT id FROM admin_users WHERE username = ?').get(ADMIN_USERNAME);
if (!existingAdmin) {
  const { hash, salt } = hashPassword(ADMIN_PASSWORD);
  db.prepare('INSERT INTO admin_users (username, password_hash, salt) VALUES (?, ?, ?)').run(ADMIN_USERNAME, hash, salt);
  console.log('Created admin user "' + ADMIN_USERNAME + '" with password "' + ADMIN_PASSWORD + '"');
  console.log('IMPORTANT: log in and note this down — change it later via the database if needed.');
} else {
  console.log('Admin user "' + ADMIN_USERNAME + '" already exists, skipping.');
}

// ---------- 2. Import menu items from the frontend's data.js (only if table is empty) ----------
const itemCount = db.prepare('SELECT COUNT(*) AS c FROM menu_items').get().c;
if (itemCount > 0) {
  console.log('menu_items table already has ' + itemCount + ' rows, skipping import.');
  process.exit(0);
}

if (!fs.existsSync(FRONTEND_DATA_JS)) {
  console.log('Could not find frontend data.js at ' + FRONTEND_DATA_JS + ' — skipping menu import.');
  console.log('You can add items manually from the admin dashboard instead.');
  process.exit(0);
}

console.log('Reading frontend menu data from ' + FRONTEND_DATA_JS + ' ...');
const src = fs.readFileSync(FRONTEND_DATA_JS, 'utf8');

// data.js is a plain browser script (var REAL = {...}; var menuData = [...]; etc).
// Run it in an isolated sandbox to pull out the values without touching this process.
const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(src, sandbox);

const REAL = sandbox.REAL || {};
const menuData = sandbox.menuData || [];

if (!fs.existsSync(SEED_UPLOADS_DIR)) fs.mkdirSync(SEED_UPLOADS_DIR, { recursive: true });

function saveBase64Image(key) {
  const dataUri = REAL[key];
  if (!dataUri) return null;
  const match = /^data:(image\/\w+);base64,(.+)$/.exec(dataUri);
  if (!match) return null;
  const ext = match[1].split('/')[1] === 'jpeg' ? 'jpg' : match[1].split('/')[1];
  const buffer = Buffer.from(match[2], 'base64');
  const filename = key.replace(/[^a-z0-9_-]/gi, '_') + '.' + ext;
  const filePath = path.join(SEED_UPLOADS_DIR, filename);
  fs.writeFileSync(filePath, buffer);
  return '/uploads/seed/' + filename;
}

const insert = db.prepare(`
  INSERT INTO menu_items (category, name, price, description, tag, image_path, is_new, is_special, is_sold_out, sort_order)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

let imported = 0;
menuData.forEach(function (item, idx) {
  let imagePath = null;
  if (item.real && item.img) {
    imagePath = saveBase64Image(item.img);
  }
  insert.run(
    item.cat || 'sides',
    item.name || 'Unnamed item',
    item.price || 0,
    item.desc || null,
    item.tag || null,
    imagePath,
    item.isNew ? 1 : 0,
    item.special ? 1 : 0,
    item.soldOut ? 1 : 0,
    idx
  );
  imported++;
});

console.log('Imported ' + imported + ' menu items (with ' + Object.keys(REAL).length + ' image keys available).');
console.log('Done. Start the server with: node server.js');
