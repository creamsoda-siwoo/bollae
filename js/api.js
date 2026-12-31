// Supabase(freedom) 연결. 공개용 키이며, 테이블 대신 yr_* 함수만 호출할 수 있다.
const SUPABASE_URL = 'https://ekdisahabshzffvfytft.supabase.co';
const SUPABASE_KEY = 'sb_publishable_sDVBKQvkD_-eJqMtEV1cWw_uai1eNXo';

async function rpc(name, body, keepalive = false) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    keepalive,
  });
  if (!res.ok) {
    const err = new Error(`${name} ${res.status}`);
    err.status = res.status;
    throw err;
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* 저장소를 못 쓰는 브라우저 */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* 위와 같음 */ } },
};

const newKey = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');

function mergePatch(a, b) {
  const out = { ...a, ...b };
  for (const k of ['months', 'answers', 'goals']) {
    if (a[k] || b[k]) out[k] = { ...a[k], ...b[k] };
  }
  return out;
}

// 바뀐 항목만 모아 순서대로 저장한다. 실패한 변경은 브라우저에 남겨 두고 다시 보낸다.
class Saver {
  constructor(key, onState) {
    this.key = key;
    this.onState = onState;
    this.inflight = null;
    try { this.pending = JSON.parse(store.get('yr_pending')) || {}; } catch { this.pending = {}; }
  }
  get unsaved() { return mergePatch(this.inflight || {}, this.pending); }
  persist() {
    const all = this.unsaved;
    if (Object.keys(all).length) store.set('yr_pending', JSON.stringify(all));
    else store.del('yr_pending');
  }
  add(patch) {
    this.pending = mergePatch(this.pending, patch);
    this.persist();
    this.schedule(600);
  }
  schedule(ms) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), ms);
  }
  // 저장할 것이 모두 저장되면 true
  async flush(keepalive = false) {
    clearTimeout(this.timer);
    if (this.inflight) { await this.running; return this.flush(keepalive); }
    if (!Object.keys(this.pending).length) return true;
    this.inflight = this.pending;
    this.pending = {};
    this.onState('saving');
    this.running = this.send(keepalive);
    return this.running;
  }
  async send(keepalive) {
    try {
      const shareId = await rpc('yr_save', { p_key: this.key, p_patch: this.inflight }, keepalive);
      this.inflight = null;
      this.persist();
      this.onState('saved', shareId);
      return true;
    } catch (e) {
      this.pending = this.unsaved;
      this.inflight = null;
      this.persist();
      this.onState('error');
      if (!(e.status >= 400 && e.status < 500)) this.schedule(8000);
      return false;
    }
  }
  clear() {
    clearTimeout(this.timer);
    this.pending = {};
    this.persist();
  }
}
