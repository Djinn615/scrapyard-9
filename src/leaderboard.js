// Classic 3-letter arcade initials leaderboard + live rank-overtake notifications for SCRAPYARD 9.
// Users only: no seeded / bot rows. Empty Top 10 starts blank; any score > 0 qualifies while a slot is open.
const KEY = 'sy9_lb_v2';
const OLD_KEY = 'sy9_lb_v1';
const TAG_KEY = 'sy9_tag';
const MAX_ROWS = 10;
const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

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
      driver: String(r.driver || 'REAPER'),
      color: String(r.color || '#ff3a5a'),
      diff: String(r.diff || 'NORMAL'),
      kills: Math.max(0, Math.round(+r.kills || 0)),
      badge: String(r.badge || 'W1'),
      seed: false,
      id: r.id || null,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_ROWS);
}

export function sanitizeTag(raw) {
  const s = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return (s + 'AAA').slice(0, 3);
}

export class Leaderboard {
  constructor() {
    this.rows = this._load();
    this.lastTag = sanitizeTag(localStorage.getItem(TAG_KEY) || 'ACE');
    this.editing = false;
    this.open = false;
    this._matchRank = MAX_ROWS + 1;
    this._pending = null;
    this._slots = this.lastTag.split('');
    this._cursor = 0;
    this._lastSavedId = null;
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

  _save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.rows)); } catch {}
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

  submit(tag, { score, driver, color, diff, kills, badge, official = true }) {
    if (official === false) return null;
    if (!(score > 0) || this.rankFor(score) == null) return null;
    const clean = sanitizeTag(tag);
    this.lastTag = clean;
    try { localStorage.setItem(TAG_KEY, clean); } catch {}
    const id = 'r_' + Date.now() + '_' + Math.floor(score);
    const entry = { tag: clean, score: Math.round(score), driver, color, diff, kills, badge, seed: false, id };
    this.rows.push(entry);
    this.rows.sort((a, b) => b.score - a.score);
    this.rows = this.rows.slice(0, MAX_ROWS);
    this._save();
    const rank = this.rows.findIndex(x => x.id === id) + 1;
    this._lastSavedId = id;
    return { rank, tag: clean, entry };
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
      return `<div class="${cls}">
        <span class="lbPos">#${n}</span>
        <span class="lbTag">${r.tag}</span>
        <span class="lbDrv" style="--dc:${r.color}">${r.driver}</span>
        <span class="lbMeta">${r.diff} · ${r.badge}</span>
        <span class="lbScore">${r.score.toLocaleString()}</span>
      </div>`;
    }).join('');
    container.innerHTML = html;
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
    const res = this.submit(tag, runData);
    if (!res) return null;
    const note = res.rank === 1
      ? `★ [${res.tag}] CLAIMED #1 ON THE LEADERBOARD! ★`
      : `[${res.tag}] PLACED #${res.rank} ON THE LEADERBOARD!`;
    entryEl.innerHTML = `<div class="lbPlaced${res.rank === 1 ? ' rec' : ''}">${note}</div>`;
    this.renderTable(tableEl, res.entry.id);
    if (onSaved) onSaved(res, note);
    return res;
  }
}
