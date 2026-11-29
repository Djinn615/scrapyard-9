// Plain fetch client for the Supabase PostgREST leaderboard. No SDK, no build step.
// New-style sb_publishable_ keys are sent as the `apikey` header only (not as a Bearer JWT).
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js?v=15';

export const SCORE_CAP = 100000;
export const FETCH_TIMEOUT_MS = 2500;

const CARS = new Set(['reaper', 'widow', 'hush', 'mercy', 'marrow']);
const DIFFS = new Set(['easy', 'normal', 'hard', 'twisted']);

export function getConfig() {
  const url = String((typeof window !== 'undefined' && window.__SY9_SB_URL) || SUPABASE_URL || '').replace(/\/$/, '');
  const key = String((typeof window !== 'undefined' && window.__SY9_SB_KEY) || SUPABASE_ANON_KEY || '');
  return { url, key };
}

export function isConfigured() {
  const { url, key } = getConfig();
  if (!url || !key) return false;
  if (url.includes('YOUR-PROJECT') || key.includes('YOUR_ANON')) return false;
  return true;
}

async function sbFetch(path, { method = 'GET', body, timeout = FETCH_TIMEOUT_MS } = {}) {
  const { url, key } = getConfig();
  if (!url || !key) {
    const err = new Error('not configured');
    err.code = 'offline';
    throw err;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const headers = {
      apikey: key,
      Accept: 'application/json',
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (method === 'POST') headers.Prefer = 'return=representation';
    const res = await fetch(url + path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    if (!res.ok) {
      let detail = '';
      try { detail = await res.text(); } catch {}
      const err = new Error('http ' + res.status + (detail ? ' ' + detail.slice(0, 180) : ''));
      err.status = res.status;
      err.body = detail;
      throw err;
    }
    if (res.status === 204) return null;
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  } catch (e) {
    if (e && e.name === 'AbortError') {
      const err = new Error('timeout');
      err.code = 'timeout';
      throw err;
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchTop10() {
  const rows = await sbFetch('/rest/v1/top_scores?select=id,tag,score,car,difficulty,created_at');
  return Array.isArray(rows) ? rows : [];
}

export async function postScore({ tag, score, car, difficulty }) {
  const cleanTag = String(tag || '').toUpperCase();
  if (!/^[A-Z]{3}$/.test(cleanTag)) throw new Error('bad tag');
  const n = Math.round(+score);
  if (!(n >= 1 && n <= SCORE_CAP)) throw new Error('bad score');
  const carId = String(car || '').toLowerCase();
  const diffId = String(difficulty || '').toLowerCase();
  if (!CARS.has(carId)) throw new Error('bad car');
  if (!DIFFS.has(diffId)) throw new Error('bad difficulty');
  return sbFetch('/rest/v1/scores', {
    method: 'POST',
    body: { tag: cleanTag, score: n, car: carId, difficulty: diffId },
  });
}
