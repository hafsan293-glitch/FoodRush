// server.js — FoodRush admin backend
// Built entirely on Node's built-in `http` module — no Express, no npm install required.
// Run with: node server.js   (defaults to http://localhost:4000)

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const db = require('./lib/db');
const auth = require('./lib/auth');

const PORT = process.env.PORT || 4000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const MAX_JSON_BODY = 8 * 1024 * 1024; // 8MB — enough for a base64-encoded food photo

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.ico': 'image/x-icon'
};

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Access-Control-Allow-Origin': '*'
  });
  res.end(body);
}

function sendFile(res, filePath) {
  fs.readFile(filePath, function (err, content) {
    if (err) {
      sendJson(res, 404, { error: 'Not found' });
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(content);
  });
}

function readJsonBody(req) {
  return new Promise(function (resolve, reject) {
    let size = 0;
    const chunks = [];
    req.on('data', function (chunk) {
      size += chunk.length;
      if (size > MAX_JSON_BODY) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', function () {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (e) {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function setSessionCookie(res, token) {
  const maxAge = 60 * 60 * 24 * 7; // 7 days, matches auth.js TTL
  res.setHeader('Set-Cookie', 'al_mizan_session=' + token + '; HttpOnly; Path=/; Max-Age=' + maxAge + '; SameSite=Lax');
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'al_mizan_session=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax');
}

function getAuthedAdmin(req) {
  const cookies = auth.parseCookies(req);
  const token = cookies['al_mizan_session'];
  const session = auth.getSession(token);
  if (!session) return null;
  return { adminId: session.admin_id, token: token };
}

function saveBase64Upload(dataUri) {
  const match = /^data:(image\/\w+);base64,(.+)$/.exec(dataUri || '');
  if (!match) return null;
  const extRaw = match[1].split('/')[1];
  const ext = extRaw === 'jpeg' ? 'jpg' : extRaw;
  const buffer = Buffer.from(match[2], 'base64');
  const filename = crypto.randomBytes(8).toString('hex') + '.' + ext;
  fs.writeFileSync(path.join(UPLOADS_DIR, filename), buffer);
  return '/uploads/' + filename;
}

function rowToItem(row) {
  return {
    id: row.id,
    category: row.category,
    name: row.name,
    price: row.price,
    description: row.description,
    tag: row.tag,
    imagePath: row.image_path,
    isNew: !!row.is_new,
    isSpecial: !!row.is_special,
    isSoldOut: !!row.is_sold_out,
    sortOrder: row.sort_order
  };
}

// ---------------------------------------------------------------------------
// Route handlers
// ---------------------------------------------------------------------------
const routes = [];
function route(method, pattern, handler) {
  routes.push({ method, pattern, handler });
}

// ---- Auth ----
route('POST', '/api/auth/login', async function (req, res) {
  const body = await readJsonBody(req);
  const username = (body.username || '').trim();
  const password = body.password || '';
  const user = db.prepare('SELECT * FROM admin_users WHERE username = ?').get(username);
  if (!user || !auth.verifyPassword(password, user.salt, user.password_hash)) {
    return sendJson(res, 401, { error: 'Invalid username or password' });
  }
  const session = auth.createSession(user.id);
  setSessionCookie(res, session.token);
  sendJson(res, 200, { ok: true, username: user.username });
});

route('POST', '/api/auth/logout', function (req, res) {
  const cookies = auth.parseCookies(req);
  if (cookies['al_mizan_session']) auth.destroySession(cookies['al_mizan_session']);
  clearSessionCookie(res);
  sendJson(res, 200, { ok: true });
});

route('GET', '/api/auth/me', function (req, res) {
  const admin = getAuthedAdmin(req);
  if (!admin) return sendJson(res, 401, { error: 'Not logged in' });
  sendJson(res, 200, { ok: true });
});

// ---- Public menu (read-only, for future frontend integration) ----
route('GET', '/api/menu', function (req, res) {
  const rows = db.prepare('SELECT * FROM menu_items ORDER BY sort_order ASC, id ASC').all();
  sendJson(res, 200, rows.map(rowToItem));
});

// ---- Admin menu management (protected) ----
route('GET', '/api/admin/menu', function (req, res) {
  const admin = getAuthedAdmin(req);
  if (!admin) return sendJson(res, 401, { error: 'Not logged in' });
  const rows = db.prepare('SELECT * FROM menu_items ORDER BY sort_order ASC, id ASC').all();
  sendJson(res, 200, rows.map(rowToItem));
});

route('POST', '/api/admin/menu', async function (req, res) {
  const admin = getAuthedAdmin(req);
  if (!admin) return sendJson(res, 401, { error: 'Not logged in' });
  const body = await readJsonBody(req);
  if (!body.name || !body.category) return sendJson(res, 400, { error: 'name and category are required' });

  let imagePath = null;
  if (body.imageData) imagePath = saveBase64Upload(body.imageData);

  const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM menu_items').get().m;

  const result = db.prepare(`
    INSERT INTO menu_items (category, name, price, description, tag, image_path, is_new, is_special, is_sold_out, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    body.category, body.name, body.price || 0, body.description || null, body.tag || null,
    imagePath, body.isNew ? 1 : 0, body.isSpecial ? 1 : 0, body.isSoldOut ? 1 : 0, maxOrder + 1
  );

  const row = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(result.lastInsertRowid);
  sendJson(res, 201, rowToItem(row));
});

route('PUT', '/api/admin/menu/:id', async function (req, res, params) {
  const admin = getAuthedAdmin(req);
  if (!admin) return sendJson(res, 401, { error: 'Not logged in' });
  const id = Number(params.id);
  const existing = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(id);
  if (!existing) return sendJson(res, 404, { error: 'Item not found' });

  const body = await readJsonBody(req);
  let imagePath = existing.image_path;
  if (body.imageData) imagePath = saveBase64Upload(body.imageData);

  db.prepare(`
    UPDATE menu_items SET
      category = ?, name = ?, price = ?, description = ?, tag = ?, image_path = ?,
      is_new = ?, is_special = ?, is_sold_out = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    body.category ?? existing.category,
    body.name ?? existing.name,
    body.price ?? existing.price,
    body.description ?? existing.description,
    body.tag ?? existing.tag,
    imagePath,
    body.isNew !== undefined ? (body.isNew ? 1 : 0) : existing.is_new,
    body.isSpecial !== undefined ? (body.isSpecial ? 1 : 0) : existing.is_special,
    body.isSoldOut !== undefined ? (body.isSoldOut ? 1 : 0) : existing.is_sold_out,
    id
  );

  const row = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(id);
  sendJson(res, 200, rowToItem(row));
});

route('DELETE', '/api/admin/menu/:id', function (req, res, params) {
  const admin = getAuthedAdmin(req);
  if (!admin) return sendJson(res, 401, { error: 'Not logged in' });
  const id = Number(params.id);
  db.prepare('DELETE FROM menu_items WHERE id = ?').run(id);
  sendJson(res, 200, { ok: true });
});

// ---- Contact messages (public write, admin read) ----
route('POST', '/api/contact', async function (req, res) {
  const body = await readJsonBody(req);
  db.prepare('INSERT INTO contact_messages (name, phone, message) VALUES (?, ?, ?)').run(
    body.name || null, body.phone || null, body.message || null
  );
  sendJson(res, 201, { ok: true });
});

route('GET', '/api/admin/messages', function (req, res) {
  const admin = getAuthedAdmin(req);
  if (!admin) return sendJson(res, 401, { error: 'Not logged in' });
  const rows = db.prepare('SELECT * FROM contact_messages ORDER BY id DESC').all();
  sendJson(res, 200, rows);
});

// ---- Orders (public create, admin manage) ----
function rowToOrder(row) {
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(row.id);
  return {
    id: row.id,
    customerName: row.customer_name,
    phone: row.phone,
    deliveryType: row.delivery_type,
    address: row.address,
    notes: row.notes,
    total: row.total,
    status: row.status,
    paymentMethod: row.payment_method,
    createdAt: row.created_at,
    items: items.map(function (i) {
      return { name: i.name, price: i.price, quantity: i.quantity };
    })
  };
}

route('POST', '/api/orders', async function (req, res) {
  const body = await readJsonBody(req);
  const items = Array.isArray(body.items) ? body.items : [];
  if (!body.customerName || !body.phone) return sendJson(res, 400, { error: 'Name and phone are required' });
  if (items.length === 0) return sendJson(res, 400, { error: 'Cart is empty' });
  if (body.deliveryType === 'delivery' && !body.address) return sendJson(res, 400, { error: 'Address is required for delivery' });

  // Online payment isn't live yet (pending JazzCash/EasyPaisa merchant approval) — always settle as cash for now.
  const paymentMethod = 'cash';

  const total = items.reduce(function (sum, i) { return sum + (Number(i.price) || 0) * (Number(i.quantity) || 1); }, 0);

  const result = db.prepare(`
    INSERT INTO orders (customer_name, phone, delivery_type, address, notes, total, status, payment_method)
    VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)
  `).run(
    body.customerName, body.phone, body.deliveryType || 'pickup', body.address || null, body.notes || null, total, paymentMethod
  );
  const orderId = result.lastInsertRowid;

  const insertItem = db.prepare('INSERT INTO order_items (order_id, menu_item_id, name, price, quantity) VALUES (?, ?, ?, ?, ?)');
  items.forEach(function (i) {
    insertItem.run(orderId, i.id || null, i.name, Number(i.price) || 0, Number(i.quantity) || 1);
  });

  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  sendJson(res, 201, rowToOrder(row));
});

route('GET', '/api/admin/orders', function (req, res) {
  const admin = getAuthedAdmin(req);
  if (!admin) return sendJson(res, 401, { error: 'Not logged in' });
  const rows = db.prepare('SELECT * FROM orders ORDER BY id DESC').all();
  sendJson(res, 200, rows.map(rowToOrder));
});

route('PUT', '/api/admin/orders/:id', async function (req, res, params) {
  const admin = getAuthedAdmin(req);
  if (!admin) return sendJson(res, 401, { error: 'Not logged in' });
  const id = Number(params.id);
  const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!existing) return sendJson(res, 404, { error: 'Order not found' });

  const body = await readJsonBody(req);
  const validStatuses = ['pending', 'confirmed', 'preparing', 'ready', 'completed', 'cancelled'];
  if (!validStatuses.includes(body.status)) return sendJson(res, 400, { error: 'Invalid status' });

  db.prepare("UPDATE orders SET status = ?, updated_at = datetime('now') WHERE id = ?").run(body.status, id);
  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  sendJson(res, 200, rowToOrder(row));
});

// ---- Reservations (public create, admin manage) ----
function rowToReservation(row) {
  return {
    id: row.id,
    customerName: row.customer_name,
    phone: row.phone,
    partySize: row.party_size,
    date: row.reservation_date,
    time: row.reservation_time,
    notes: row.notes,
    status: row.status,
    createdAt: row.created_at
  };
}

route('POST', '/api/reservations', async function (req, res) {
  const body = await readJsonBody(req);
  if (!body.customerName || !body.phone) return sendJson(res, 400, { error: 'Name and phone are required' });
  if (!body.date || !body.time) return sendJson(res, 400, { error: 'Date and time are required' });
  const partySize = Math.max(1, Number(body.partySize) || 1);

  const result = db.prepare(`
    INSERT INTO reservations (customer_name, phone, party_size, reservation_date, reservation_time, notes, status)
    VALUES (?, ?, ?, ?, ?, ?, 'pending')
  `).run(body.customerName, body.phone, partySize, body.date, body.time, body.notes || null);

  const row = db.prepare('SELECT * FROM reservations WHERE id = ?').get(result.lastInsertRowid);
  sendJson(res, 201, rowToReservation(row));
});

route('GET', '/api/admin/reservations', function (req, res) {
  const admin = getAuthedAdmin(req);
  if (!admin) return sendJson(res, 401, { error: 'Not logged in' });
  const rows = db.prepare('SELECT * FROM reservations ORDER BY reservation_date ASC, reservation_time ASC').all();
  sendJson(res, 200, rows.map(rowToReservation));
});

route('PUT', '/api/admin/reservations/:id', async function (req, res, params) {
  const admin = getAuthedAdmin(req);
  if (!admin) return sendJson(res, 401, { error: 'Not logged in' });
  const id = Number(params.id);
  const existing = db.prepare('SELECT * FROM reservations WHERE id = ?').get(id);
  if (!existing) return sendJson(res, 404, { error: 'Reservation not found' });

  const body = await readJsonBody(req);
  const validStatuses = ['pending', 'confirmed', 'cancelled'];
  if (!validStatuses.includes(body.status)) return sendJson(res, 400, { error: 'Invalid status' });

  db.prepare("UPDATE reservations SET status = ?, updated_at = datetime('now') WHERE id = ?").run(body.status, id);
  const row = db.prepare('SELECT * FROM reservations WHERE id = ?').get(id);
  sendJson(res, 200, rowToReservation(row));
});

// ---------------------------------------------------------------------------
// Simple router matching (supports :id style params)
// ---------------------------------------------------------------------------
function matchRoute(method, pathname) {
  for (const r of routes) {
    if (r.method !== method) continue;
    const patternParts = r.pattern.split('/').filter(Boolean);
    const pathParts = pathname.split('/').filter(Boolean);
    if (patternParts.length !== pathParts.length) continue;
    const params = {};
    let matched = true;
    for (let i = 0; i < patternParts.length; i++) {
      if (patternParts[i].startsWith(':')) {
        params[patternParts[i].slice(1)] = decodeURIComponent(pathParts[i]);
      } else if (patternParts[i] !== pathParts[i]) {
        matched = false;
        break;
      }
    }
    if (matched) return { handler: r.handler, params };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Static file serving (admin UI + uploaded images)
// ---------------------------------------------------------------------------
function serveStatic(req, res, pathname) {
  let filePath;
  if (pathname.startsWith('/uploads/')) {
    filePath = path.join(UPLOADS_DIR, pathname.replace('/uploads/', ''));
  } else if (pathname === '/' || pathname === '/admin' || pathname === '/admin/') {
    filePath = path.join(PUBLIC_DIR, 'admin', 'login.html');
  } else if (pathname === '/admin/dashboard') {
    filePath = path.join(PUBLIC_DIR, 'admin', 'dashboard.html');
  } else {
    filePath = path.join(PUBLIC_DIR, pathname);
  }

  // Prevent path traversal outside PUBLIC_DIR / UPLOADS_DIR
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(path.resolve(PUBLIC_DIR)) && !resolved.startsWith(path.resolve(UPLOADS_DIR))) {
    return sendJson(res, 403, { error: 'Forbidden' });
  }
  sendFile(res, resolved);
}

// ---------------------------------------------------------------------------
// Server
// ---------------------------------------------------------------------------
const server = http.createServer(async function (req, res) {
  try {
    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname;

    if (pathname.startsWith('/api/')) {
      const match = matchRoute(req.method, pathname);
      if (!match) return sendJson(res, 404, { error: 'Unknown API route' });
      await match.handler(req, res, match.params);
      return;
    }

    serveStatic(req, res, pathname);
  } catch (err) {
    console.error(err);
    sendJson(res, 500, { error: 'Server error: ' + err.message });
  }
});

server.listen(PORT, function () {
  console.log('FoodRush admin backend running at http://localhost:' + PORT);
  console.log('Admin login page: http://localhost:' + PORT + '/admin');
});
