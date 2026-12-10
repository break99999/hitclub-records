/* Shared helpers: responses, text clean-up, passwords and tokens, spam checks. */

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/* ---------------- responses ---------------- */

// Thrown anywhere in a handler; the router turns it into a JSON error.
export class HttpError extends Error {
  constructor(status, message, code, headers) {
    super(message);
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

export function fail(status, message, code, headers) {
  throw new HttpError(status, message, code, headers);
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  });
}

export async function readJson(request) {
  if (!(request.headers.get('Content-Type') || '').includes('application/json')) {
    fail(415, 'Something was wrong with that request.');
  }
  const raw = await request.text();
  if (raw.length > 60_000) fail(413, 'That’s too long.');
  let data = null;
  try { data = JSON.parse(raw); } catch { /* falls through */ }
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail(400, 'Something was wrong with that request.');
  return data;
}

/* ---------------- text ---------------- */

// Tidy what people type: no invisible tricks, sane whitespace.
export function clean(text) {
  if (typeof text !== 'string') return '';
  return text
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, '  ')
    // control characters, zero-width spaces, text-direction overrides
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F​-‏‪-‮⁦-⁩﻿]/g, '')
    // "zalgo" text: at most 3 stacked accents per letter
    .replace(/(\p{M}{3})\p{M}+/gu, '$1')
    .replace(/[  ]+$/gm, '')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
}

// One line: titles, names, reasons.
export function oneLine(text) {
  return clean(text).replace(/\s+/g, ' ');
}

// A web address people can safely be sent to (or a picture loaded from).
export function safeUrl(value, { httpsOnly = false, max = 500 } = {}) {
  if (typeof value !== 'string' || !value || value.length > max) return null;
  let url;
  try { url = new URL(value.trim()); } catch { return null; }
  if (url.protocol !== 'https:' && (httpsOnly || url.protocol !== 'http:')) return null;
  if (url.username || url.password) return null;
  return url.href;
}

export function int(value, fallback) {
  const n = Number(value);
  return Number.isSafeInteger(n) ? n : fallback;
}

/* ---------------- passwords and tokens ---------------- */

const enc = new TextEncoder();

function b64(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function unb64(text) {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function randomToken(bytes = 32) {
  return b64(crypto.getRandomValues(new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function sha256hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// PBKDF2 is the slow password hash Workers have built in. Cloudflare caps it
// at 100,000 rounds. The round count is stored in each hash, so it can be
// changed later (PBKDF2_ITERATIONS): old hashes are redone at the next log-in.
export function iterations(env) {
  const n = int(env.PBKDF2_ITERATIONS, 100_000);
  return Math.min(100_000, Math.max(10_000, n));
}

async function pbkdf2(password, salt, rounds) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, key, 256);
  return new Uint8Array(bits);
}

export async function hashPassword(password, rounds) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, rounds);
  return `pbkdf2-sha256$${rounds}$${b64(salt)}$${b64(hash)}`;
}

// { ok, rounds }: rounds tells the caller whether the hash is out of date.
export async function checkPassword(password, stored) {
  const [scheme, roundsText, salt, hash] = String(stored).split('$');
  const rounds = int(roundsText, 0);
  if (scheme !== 'pbkdf2-sha256' || rounds < 1 || rounds > 100_000 || !salt || !hash) return { ok: false, rounds };
  const want = unb64(hash);
  const got = await pbkdf2(password, unb64(salt), rounds);
  return { ok: got.length === want.length && crypto.subtle.timingSafeEqual(got, want), rounds };
}

// Easy to read out to someone: no 0/O, 1/l/I.
export function tempPassword(length = 12) {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return [...bytes].map((b) => chars[b % chars.length]).join('');
}

/* ---------------- spam checks ---------------- */

// Scrambled IP address, for the sign-up and log-in limits. Never shown, erased after a day.
export async function ipHash(env, request) {
  const ip = request.headers.get('CF-Connecting-IP') || '0.0.0.0';
  const salt = await env.DB.prepare("SELECT value FROM meta WHERE key = 'ip_salt'").first('value');
  return (await sha256hex(salt + '|' + ipKey(ip))).slice(0, 32);
}

// One IPv6 connection usually owns a whole /64 block, so limit per block.
function ipKey(ip) {
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.toLowerCase().split('::');
  const h = head ? head.split(':') : [];
  const t = tail ? tail.split(':') : [];
  const full = tail === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t];
  return full.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}

export function turnstileOn(env) {
  return Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET);
}

export async function passesTurnstile(env, token, request) {
  if (typeof token !== 'string' || !token) return false;
  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET);
  form.append('response', token);
  form.append('remoteip', request.headers.get('CF-Connecting-IP') || '');
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
  const out = await res.json().catch(() => ({}));
  return out.success === true;
}

/* ---------------- browser access ---------------- */

export function allowedOrigins(env) {
  return (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
}

export function originAllowed(env, origin) {
  return Boolean(origin) && allowedOrigins(env).includes(origin);
}

export function corsHeaders(env, origin) {
  const h = { Vary: 'Origin' };
  if (originAllowed(env, origin)) {
    h['Access-Control-Allow-Origin'] = origin;
    h['Access-Control-Allow-Methods'] = 'GET, POST, PATCH, DELETE, OPTIONS';
    h['Access-Control-Allow-Headers'] = 'Content-Type, Authorization';
    h['Access-Control-Max-Age'] = '7200';
  }
  return h;
}
