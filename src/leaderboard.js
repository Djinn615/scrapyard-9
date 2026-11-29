// Classic 3-letter arcade initials leaderboard + live rank-overtake notifications for SCRAPYARD 9.
// Users only: no seeded / bot rows. Empty Top 10 starts blank; any score > 0 qualifies while a slot is open.
// When configured, qualification and the displayed Top 10 use the shared online board; localStorage is the offline fallback.
import { driverById } from './drivers.js?v=15';
import { isConfigured, fetchTop10, postScore } from './netboard.js?v=15';

const KEY = 'sy9_lb_v2';
const OLD_KEY = 'sy9_lb_v1';
const TAG_KEY = 'sy9_tag';
const MAX_ROWS = 10;
const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const DIFF_LABEL = { easy: 'EASY', normal: 'NORMAL', hard: 'HARD', twisted: 'TWISTED' };

function isSeedRow(r) {
  if (!r || typeof r !== 'object') return true;
  if (r.seed) return true;
  return false;
}

function normalizeRows(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(r => r && !isSeedRow(r) && Math.round(+r.score || 0) > 0)
    .map(r => ({
      tag: sanitizeTag(r.tag),
      score: Math.max(0, Math.round(+r.score || 0)),
      driver: String(r.driver || displayCar(r.car).name),
      color: String(r.color || displayCar(r.car).color),
      diff: String(r.diff || DIFF_LABEL[(r.difficulty || '').toLowerCase()] || 'NORMAL'),
      kills: Math.max(0, Math.round(+r.kills || 0)),
      badge: String(r.badge || ''),
      seed: false,
      id: r.id || null,
      car: r.car || null,
      difficulty: r.difficulty || null,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_ROWS);
}

function displayCar(carId) {
  const d = driverById(carId);
  return d ? { name: d.name, color: d.color } : { name: 'REAPER', color: '#ff3a5a' };
}

function rowFromRemote(r) {
  const d = displayCar(r.car);
  return {
    tag: sanitizeTag(r.tag),
    score: Math.max(0, Math.round(+r.score || 0)),
    driver: d.name,
    color: d.color,
    diff: DIFF_LABEL[(r.difficulty || '').toLowerCase()] || String(r.difficulty || 'NORMAL').toUpperCase(),
    kills: 0,
    badge: '',
    seed: false,
    id: r.id != null ? 'g_' + r.id : null,
    car: r.car,
    difficulty: r.difficulty,
    remote: true,
  };
}

export function sanitizeTag(raw) {
  const s = String(raw || '').toUpperCase().replace(/[^A-Z]/g, '');
  return (s + 'AAA').slice(0, 3);
}

export class Leaderboard {
  constructor() {
    this.localRows = this._load();
    this.rows = this.localRows.slice();
    this.online = false;
    this.status = isConfigured() ? '' : 'OFFLINE — local scores';
    this.lastTag = sanitizeTag(localStorage.getItem(TAG_KEY) || 'ACE');
    this.editing = false;
    this.open = false;
    this._matchRank = MAX_ROWS + 1;
    this._pending = null;
    this._slots = this.lastTag.split('');
    this._cursor = 0;
    this._lastSavedId = null;
    this._refreshing = null;
  }

  _load() {
    try {
      const cur = localStorage.getItem(KEY);
      if (cur) return normalizeRows(JSON.parse(cur));
    } catch {}
    try {
      const legacy = localStorage.getItem(OLD_KEY);
      if (legacy) {
        const kept = normalizeRows(JSON.parse(legacy));
        try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch {}
        return kept;
      }
    } catch {}
    return [];
  }

  _saveLocal() {
    try { localStorage.setItem(KEY, JSON.stringify(this.localRows)); } catch {}
  }

  _setStatus(text, online) {
    this.status = text;
    this.online = !!online;
    this.paintStatus();
  }

  paintStatus() {
    const on = this.online;
    const text = this.status || (on ? '' : 'OFFLINE — local scores');
    for (const id of ['lbStatus', 'lbModalStatus', 'overStatus']) {
      const el = document.getElementById(id);
      if (!el) continue;
      if (text) {
        el.textContent = text;
        el.classList.remove('hidden');
        el.classList.toggle('off', !on);
        el.classList.toggle('live', on);
      } else {
        el.textContent = '';
        el.classList.add('hidden');
        el.classList.remove('off', 'live');
      }
    }
  }

  // Fetch the global Top 10. Resolves quickly (short timeout in netboard) so the game is never blocked.
  refreshRemote() {
    if (this._refreshing) return this._refreshing;
    this._refreshing = this._refreshRemote().finally(() => { this._refreshing = null; });
    return this._refreshing;
  }

  async _refreshRemote() {
    if (!isConfigured()) {
      this.rows = this.localRows.slice();
      this._setStatus('OFFLINE — local scores', false);
      return false;
    }
    try {
      const raw = await fetchTop10();
      this.rows = normalizeRows((raw || []).map(rowFromRemote));
      this._setStatus('', true);
      return true;
    } catch {
      this.rows = this.localRows.slice();
      this._setStatus('OFFLINE — local scores', false);
      return false;
    }
  }

  resetMatchTracking() {
    this._matchRank = MAX_ROWS + 1;
    this._lastSavedId = null;
  }

  // Returns 1-based rank this score would place at, or null if outside Top 10 (or score <= 0)
  rankFor(score) {
    if (score <= 0) return null;
    for (let i = 0; i < this.rows.length; i++) {
      if (score > this.rows[i].score) return i + 1;
    }
    return this.rows.length < MAX_ROWS ? this.rows.length + 1 : null;
  }

  // Live in-match rank-overtake check: returns notification payload when player beats a rival's 3-letter tag
  checkLivePass(score) {
    const r = this.rankFor(score);
    if (!r || r >= this._matchRank) return null;
    const passedRow = this.rows[r - 1];
    this._matchRank = r;
    const rivalTag = passedRow ? passedRow.tag : '---';
    if (r === 1) {
      return { rank: 1, tag: rivalTag, text: passedRow ? `★ NEW #1 RECORD! PASSED [${rivalTag}] ★` : '★ NEW #1 RECORD! ★', color: '#ffd84d', record: true };
    }
    if (!passedRow) {
      return { rank: r, tag: rivalTag, text: `▲ ON THE BOARD — NOW #${r}!`, color: r <= 3 ? '#ffd84d' : '#5ee0ff', record: false };
    }
    return { rank: r, tag: rivalTag, text: `▲ PASSED [${rivalTag}] — NOW #${r}!`, color: r <= 3 ? '#ffd84d' : '#5ee0ff', record: false };
  }

  _insertLocal(entry) {
    this.localRows = normalizeRows(this.localRows.concat([entry]));
    this._saveLocal();
  }

  submit(tag, data, { official = true } = {}) {
    const { score, driver, color, diff, kills, badge } = data;
    if (official === false || data.official === false) return null;
    if (!(score > 0) || this.rankFor(score) == null) return null;
    const clean = sanitizeTag(tag);
    this.lastTag = clean;
    try { localStorage.setItem(TAG_KEY, clean); } catch {}
    const id = 'r_' + Date.now() + '_' + Math.floor(score);
    const entry = {
      tag: clean,
      score: Math.round(score),
      driver: driver || displayCar(data.car).name,
      color: color || displayCar(data.car).color,
      diff: diff || DIFF_LABEL[(data.difficulty || '').toLowerCase()] || 'NORMAL',
      kills: Math.max(0, Math.round(+kills || 0)),
      badge: String(badge || ''),
      seed: false,
      id,
      car: data.car || null,
      difficulty: data.difficulty || null,
    };
    this._insertLocal(entry);
    this.rows = normalizeRows(this.rows.concat([entry]));
    this._lastSavedId = id;
    const rank = this.rows.findIndex(x => x.id === id) + 1;
    return { rank, tag: clean, entry };
  }

  async submitAndSync(tag, data, { official = true } = {}) {
    const res = this.submit(tag, data, { official });
    if (!res) return null;
    if (!official || data.official === false) return res;
    if (!isConfigured() || !this.online) {
      this._setStatus('OFFLINE — local scores', false);
      return res;
    }
    try {
      await postScore({
        tag: res.tag,
        score: res.entry.score,
        car: data.car,
        difficulty: data.difficulty,
      });
      await this.refreshRemote();
      // Keep the just-saved row highlighted even if the refresh assigned a server id.
      const mine = this.rows.find(r => r.tag === res.tag && r.score === res.entry.score);
      if (mine) this._lastSavedId = mine.id;
      const rank = mine ? this.rows.findIndex(r => r.id === mine.id) + 1 : res.rank;
      return { ...res, rank: rank || res.rank, entry: mine || res.entry };
    } catch {
      this._setStatus('OFFLINE — local scores', false);
      return res;
    }
  }

  renderTable(container, highlightId = this._lastSavedId) {
    if (!container) return;
    const html = Array.from({ length: MAX_ROWS }, (_, i) => {
      const r = this.rows[i];
      const n = i + 1;
      if (!r) {
        return `<div class="lbRow empty">
        <span class="lbPos">#${n}</span>
        <span class="lbTag">---</span>
        <span class="lbDrv">---</span>
        <span class="lbMeta"></span>
        <span class="lbScore">---</span>
      </div>`;
      }
      const cls = [
        'lbRow',
        n === 1 ? 'gold' : n === 2 ? 'silver' : n === 3 ? 'bronze' : '',
        highlightId && r.id === highlightId ? 'mine' : '',
      ].filter(Boolean).join(' ');
      const meta = [r.diff, r.badge].filter(Boolean).join(' · ');
      return `<div class="${cls}">
        <span class="lbPos">#${n}</span>
        <span class="lbTag">${r.tag}</span>
        <span class="lbDrv" style="--dc:${r.color}">${r.driver}</span>
        <span class="lbMeta">${meta}</span>
        <span class="lbScore">${r.score.toLocaleString()}</span>
      </div>`;
    }).join('');
    container.innerHTML = html;
    this.paintStatus();
  }

  // Interactive 3-letter arcade initial picker mounted inside #overEntry
  beginEntry(entryEl, tableEl, runData, onSaved) {
    this._pending = null;
    this.editing = false;
    if (!entryEl) { this.renderTable(tableEl, null); return; }
    const projRank = this.rankFor(runData.score);
    const hint = document.getElementById('overHint');
    if (!projRank) {
      const need = this.rows.length ? this.rows[this.rows.length - 1].score + 1 : 1;
      const miss = Math.max(0, need - Math.round(runData.score || 0));
      entryEl.classList.remove('hidden');
      entryEl.innerHTML = runData.score > 0
        ? `<div class="lbEntryHead">NOT QUITE — NEED ${miss} MORE TO QUALIFY FOR THE TOP 10</div>`
        : `<div class="lbEntryHead">GET A KILL TO QUALIFY FOR THE TOP 10</div>`;
      if (hint) hint.textContent = 'Play again to climb the board';
      this.renderTable(tableEl, null);
      return;
    }
    if (hint) hint.textContent = 'Tap ▲ ▼ or type 3 letters, then LOCK IN';
    this.editing = true;
    this._pending = { runData, entryEl, tableEl, onSaved, projRank };
    this._slots = this.lastTag.split('');
    this._cursor = 0;
    entryEl.classList.remove('hidden');
    this._paintEntry();
    this.renderTable(tableEl, null);
  }

  cancelEntry() {
    this.editing = false;
    this._pending = null;
  }

  _paintEntry() {
    if (!this._pending) return;
    const { entryEl, projRank } = this._pending;
    const head = projRank === 1
      ? '★ NEW #1 HIGH SCORE — ENTER 3-LETTER TAG ★'
      : `QUALIFIED #${projRank} — ENTER 3-LETTER TAG`;
    entryEl.innerHTML = `
      <div class="lbEntryHead${projRank === 1 ? ' rec' : ''}">${head}</div>
      <div class="lbPicker">
        ${[0, 1, 2].map(i => `
          <div class="lbSlot${i === this._cursor ? ' on' : ''}" data-i="${i}">
            <button type="button" class="lbStep" data-i="${i}" data-d="1" aria-label="Next letter">▲</button>
            <div class="lbChar" data-i="${i}">${this._slots[i]}</div>
            <button type="button" class="lbStep" data-i="${i}" data-d="-1" aria-label="Prev letter">▼</button>
          </div>`).join('')}
        <button type="button" id="lbSaveBtn" class="btn small lbSave">LOCK IN</button>
      </div>
      <div class="lbHint">Type 3 letters or tap ▲ ▼ · Enter to save</div>`;
    entryEl.querySelectorAll('.lbStep').forEach(b => {
      b.addEventListener('pointerup', e => {
        e.stopPropagation();
        const i = +b.dataset.i, d = +b.dataset.d;
        this._cursor = i;
        this._stepSlot(i, d);
      });
    });
    entryEl.querySelectorAll('.lbChar').forEach(c => {
      c.addEventListener('pointerup', e => {
        e.stopPropagation();
        this._cursor = +c.dataset.i;
        this._paintEntry();
      });
    });
    const sb = entryEl.querySelector('#lbSaveBtn');
    if (sb) sb.addEventListener('pointerup', e => { e.stopPropagation(); this.confirmEntry(); });
  }

  _stepSlot(i, dir) {
    const idx = CHARS.indexOf(this._slots[i]);
    const next = (idx + dir + CHARS.length) % CHARS.length;
    this._slots[i] = CHARS[next];
    this._paintEntry();
  }

  handleKey(e) {
    if (!this.editing || !this._pending) return false;
    const k = e.key;
    if (k === 'Enter') { e.preventDefault(); this.confirmEntry(); return true; }
    if (k === 'ArrowLeft') { e.preventDefault(); this._cursor = (this._cursor + 2) % 3; this._paintEntry(); return true; }
    if (k === 'ArrowRight' || k === 'Tab') { e.preventDefault(); this._cursor = (this._cursor + 1) % 3; this._paintEntry(); return true; }
    if (k === 'ArrowUp') { e.preventDefault(); this._stepSlot(this._cursor, 1); return true; }
    if (k === 'ArrowDown') { e.preventDefault(); this._stepSlot(this._cursor, -1); return true; }
    if (k === 'Backspace') {
      e.preventDefault();
      this._cursor = Math.max(0, this._cursor - 1);
      this._slots[this._cursor] = 'A';
      this._paintEntry();
      return true;
    }
    if (k && k.length === 1) {
      const up = k.toUpperCase();
      if (CHARS.includes(up)) {
        e.preventDefault();
        this._slots[this._cursor] = up;
        this._cursor = Math.min(2, this._cursor + 1);
        this._paintEntry();
        return true;
      }
    }
    // Block game shortcuts like R/M/P while typing initials
    if (e.code === 'KeyR' || e.code === 'KeyM' || e.code === 'KeyP' || e.code === 'Space') {
      e.preventDefault();
      return true;
    }
    return false;
  }

  confirmEntry() {
    if (!this.editing || !this._pending) return null;
    const { runData, entryEl, tableEl, onSaved } = this._pending;
    const tag = this._slots.join('');
    this.editing = false;
    this._pending = null;
    const official = runData.official !== false;
    // Optimistic local write first so the UI never waits on the network.
    const res = this.submit(tag, runData, { official });
    if (!res) return null;
    const note = res.rank === 1
      ? `★ [${res.tag}] CLAIMED #1 ON THE LEADERBOARD! ★`
      : `[${res.tag}] PLACED #${res.rank} ON THE LEADERBOARD!`;
    entryEl.innerHTML = `<div class="lbPlaced${res.rank === 1 ? ' rec' : ''}">${note}</div>`;
    this.renderTable(tableEl, res.entry.id);
    if (onSaved) onSaved(res, note);
    if (official && isConfigured() && this.online) {
      postScore({
        tag: res.tag,
        score: res.entry.score,
        car: runData.car,
        difficulty: runData.difficulty,
      }).then(() => this.refreshRemote()).then(() => {
        const mine = this.rows.find(r => r.tag === res.tag && r.score === res.entry.score);
        if (mine) this._lastSavedId = mine.id;
        this.renderTable(tableEl, this._lastSavedId);
      }).catch(() => {
        this._setStatus('OFFLINE — local scores', false);
      });
    } else if (official && isConfigured() && !this.online) {
      this._setStatus('OFFLINE — local scores', false);
    }
    return res;
  }
}
