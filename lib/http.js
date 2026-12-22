'use strict';
// Small HTTP helpers: security headers, body parsing, origin checks and rate limiting.

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'microphone=(self), camera=(), geolocation=(), payment=()',
  'Content-Security-Policy': [
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
    "media-src 'self' blob:", "connect-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
  ].join('; '),
};

class HttpError extends Error {
  constructor(status, code, message) { super(message || code); this.status = status; this.code = code; }
}

function send(res, status, body, type = 'application/json; charset=utf-8', headers = {}) {
  if (res.headersSent || res.destroyed) return;
  const data = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': type, 'Cache-Control': 'no-store', ...headers });
  res.end(data);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      // Keep draining (without storing) so the client can still read the 413 response.
      if (size > limit) reject(new HttpError(413, 'too_large', 'The request is too large.'));
      else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function readJson(req, limit = 400_000) {
  const raw = await readBody(req, limit);
  let body;
  try { body = JSON.parse(raw || '{}'); } catch { throw new HttpError(400, 'bad_json', 'The request body is not valid JSON.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'bad_request', 'Expected a JSON object.');
  return body;
}

const hostName = (host) => String(host || '').toLowerCase().replace(/:\d+$/, '');
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

// Stops other websites from using this server (and the AI behind it) through the visitor's browser.
function checkOrigin(req, { host, allowedHosts }) {
  const name = hostName(req.headers.host);
  const loopbackOnly = LOOPBACK.has(String(host).toLowerCase());
  if (loopbackOnly || allowedHosts.length) {
    // Blocks DNS rebinding: a hostile domain that resolves to this machine still sends its own Host header.
    if (!LOOPBACK.has(name) && !allowedHosts.includes(name)) throw new HttpError(403, 'bad_host', 'This host name is not allowed.');
  }
  if (req.headers['sec-fetch-site'] === 'cross-site') throw new HttpError(403, 'cross_site', 'Cross-site requests are not allowed.');
  const origin = req.headers.origin;
  if (origin) {
    let originHost = null;
    try { originHost = new URL(origin).host.toLowerCase(); } catch { /* "null" or malformed */ }
    if (originHost !== String(req.headers.host || '').toLowerCase()) throw new HttpError(403, 'cross_site', 'Cross-site requests are not allowed.');
  }
}

// Sliding one-minute window per client.
function createRateLimiter(perMinute, now = Date.now) {
  const hits = new Map();
  return function check(key) {
    const t = now();
    if (hits.size > 5000) for (const [k, v] of hits) if (t - v[v.length - 1] > 60_000) hits.delete(k);
    const recent = (hits.get(key) || []).filter((x) => t - x < 60_000);
    if (recent.length >= perMinute) {
      hits.set(key, recent);
      return { ok: false, retryAfter: Math.max(1, Math.ceil((60_000 - (t - recent[0])) / 1000)) };
    }
    recent.push(t);
    hits.set(key, recent);
    return { ok: true, retryAfter: 0 };
  };
}

function clientKey(req, trustProxy) {
  if (trustProxy) {
    const fwd = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim();
    if (fwd) return fwd;
  }
  return req.socket.remoteAddress || 'unknown';
}

module.exports = { SECURITY_HEADERS, HttpError, send, readJson, checkOrigin, createRateLimiter, clientKey };
