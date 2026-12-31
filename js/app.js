{
const $ = id => document.getElementById(id);
const CATS = ['공부', '건강', '관계', '취미', '돈', '마음', '기타'];
const ITEMS = { months: '열두 달 날씨와 한 줄', word: '2026년의 한 단어', ...QUESTIONS, next_word: '2027년의 한 단어', goals: '2027년 목표' };
const blank = () => ({ nickname: '', word: '', months: {}, answers: {}, next_word: '', letter: '', shared: false, share_items: ['months', 'word'], share_id: '', goals: [] });

const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter(k => k != null));
  return n;
};
// 고정된 아이콘 마크업에만 쓴다. 사용자가 쓴 글은 항상 텍스트로 넣는다.
const icon = w => { const s = el('span', { className: 'ico' }); s.innerHTML = weatherSvg(w); return s; };

let state = blank(), saver, month = 1, editing = null, cat = '기타', ready = false;

// ---------- 알림 ----------
let toastTimer;
function toast(msg, undo) {
  const t = $('toast'), b = t.querySelector('button');
  t.firstElementChild.textContent = msg;
  b.hidden = !undo;
  b.onclick = () => { undo(); t.hidden = true; };
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, undo ? 7000 : 3000);
}
let statusTimer;
function status(msg, sticky) {
  clearTimeout(statusTimer);
  $('status').textContent = msg;
  $('status').hidden = !msg;
  if (msg && !sticky) statusTimer = setTimeout(() => { $('status').hidden = true; }, 1800);
}
function onSave(s, shareId) {
  if (s === 'saving') return;
  if (s === 'error') return status('아직 저장하지 못했어요. 이 브라우저에 보관해 두고 다시 시도할게요.', true);
  status('저장했어요');
  if (shareId && shareId !== state.share_id) { state.share_id = shareId; renderLink(); }
}
async function copy(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch { window.prompt('아래 링크를 복사하세요.', text); }
}

// ---------- 상태 ----------
function applyPatch(p) {
  const { goals, ...rest } = p;
  state = { ...mergePatch(state, rest), goals: state.goals };
  if (goals) {
    const map = new Map(state.goals.map(g => [g.id, g]));
    for (const [id, g] of Object.entries(goals)) g ? map.set(id, { ...g, id }) : map.delete(id);
    state.goals = [...map.values()].sort((a, b) => a.sort - b.sort);
  }
}
function change(p) { applyPatch(p); saver.add(p); }

// ---------- 2026 ----------
function renderMonths() {
  $('months').replaceChildren(...Array.from({ length: 12 }, (_, i) => {
    const n = i + 1, m = state.months[n], ok = hasWeather(m);
    const b = el('button', { type: 'button', onclick: () => pickMonth(n) },
      el('b', { textContent: `${n}월` }), ok ? icon(m.w) : null, el('small', { textContent: m?.t || '' }));
    b.setAttribute('aria-pressed', n === month);
    b.setAttribute('aria-label', `${n}월${ok ? ', ' + WEATHER[m.w].name : ''}${m?.t ? ', ' + m.t : ''}`);
    if (ok) b.style.background = WEATHER[m.w].color, b.classList.add('on');
    return b;
  }));
}
function pickMonth(n) {
  month = n;
  $('m-title').textContent = `${n}월`;
  $('m-text').value = state.months[n]?.t || '';
  $('m-prev').disabled = n === 1;
  $('m-next').disabled = n === 12;
  renderMonths(); renderWeather();
  if (document.activeElement === document.body) $('months').children[n - 1].focus({ preventScroll: true });
}
function renderWeather() {
  const cur = state.months[month]?.w;
  $('weather').replaceChildren(...Object.entries(WEATHER).map(([k, w]) => {
    const b = el('button', { type: 'button', onclick: () => {
      setMonth({ w: cur === k ? '' : k }); renderWeather();
      [...$('weather').children][Object.keys(WEATHER).indexOf(k)].focus();
    } }, icon(k), w.name);
    b.style.setProperty('--w', w.color);
    b.setAttribute('aria-pressed', cur === k);
    return b;
  }));
}
function setMonth(p) {
  change({ months: { [month]: { w: '', t: '', ...state.months[month], ...p } } });
  renderMonths();
}
$('m-text').oninput = e => setMonth({ t: e.target.value });
$('m-prev').onclick = () => pickMonth(month - 1);
$('m-next').onclick = () => pickMonth(month + 1);

$('questions').append(...Object.entries(QUESTIONS).map(([k, q]) => {
  const t = el('textarea', { id: `q-${k}`, maxLength: 500, rows: 3 });
  t.oninput = () => change({ answers: { [k]: t.value } });
  const l = el('label', { textContent: q, htmlFor: t.id });
  return el('div', {}, l, t);
}));

for (const i of document.querySelectorAll('[data-f]')) {
  i.oninput = () => { change({ [i.dataset.f]: i.value }); if (i.id === 'nickname') renderCard(); };
}

// ---------- 2027 ----------
function renderCats() {
  $('g-cats').replaceChildren(...CATS.map(c => {
    const r = el('input', { type: 'radio', name: 'cat', value: c, checked: c === cat, onchange: () => { cat = c; } });
    return el('label', {}, r, el('span', { textContent: c }));
  }));
}
function goalBody(g) {
  return el('div', { className: 'g-body' },
    el('strong', { textContent: g.title }),
    g.first_step ? el('span', { textContent: `첫걸음: ${g.first_step}` }) : null,
    g.category ? el('small', { textContent: g.category }) : null);
}
const saveGoal = ({ id, ...g }) => { change({ goals: { [id]: g } }); renderGoals(); };
function renderGoals() {
  const done = state.goals.filter(g => g.done).length, n = state.goals.length;
  $('g-count').textContent = n ? `${n}개 중 ${done}개 이룸` : '';
  $('g-bar').style.width = n ? `${done / n * 100}%` : 0;
  $('g-empty').hidden = n > 0;
  $('goals').replaceChildren(...state.goals.map(g => {
    const box = el('input', { type: 'checkbox', checked: g.done, onchange: () => saveGoal({ ...g, done: box.checked }) });
    box.setAttribute('aria-label', `${g.title} 이룸`);
    const edit = el('button', { type: 'button', className: 'btn small', textContent: '수정', onclick: () => editGoal(g) });
    const del = el('button', { type: 'button', className: 'btn small', textContent: '삭제', onclick: () => {
      if (editing?.id === g.id) editGoal(null);
      change({ goals: { [g.id]: null } }); renderGoals();
      toast('목표를 지웠어요', () => saveGoal(g));
    } });
    return el('li', { className: g.done ? 'done' : '' }, box, goalBody(g), el('div', { className: 'row' }, edit, del));
  }));
}
function editGoal(g) {
  editing = g;
  $('g-title').value = g?.title || '';
  $('g-step').value = g?.first_step || '';
  cat = g?.category || cat;
  $('gf-title').textContent = g ? '목표 고치기' : '목표 적기';
  $('g-submit').textContent = g ? '수정 저장' : '목표 추가';
  $('g-cancel').hidden = !g;
  renderCats();
  if (g) $('g-title').focus();
}
$('g-cancel').onclick = () => editGoal(null);
$('goal-form').onsubmit = e => {
  e.preventDefault();
  const title = $('g-title').value.trim();
  if (!title) return $('g-title').focus();
  if (!editing && state.goals.length >= 30) return toast('목표는 30개까지 적을 수 있어요');
  const now = editing && state.goals.find(g => g.id === editing.id);
  saveGoal({ ...(now || { id: crypto.randomUUID(), done: false, sort: Date.now() }), title, category: cat, first_step: $('g-step').value.trim() });
  editGoal(null);
  $('g-title').focus();
};

// ---------- 공유 ----------
const shareUrl = () => `${location.origin}${location.pathname}?s=${state.share_id}`;
const filled = k => k === 'months' ? Object.values(state.months).some(m => m.w || m.t)
  : k === 'goals' ? state.goals.length > 0
  : k in QUESTIONS ? !!(state.answers[k] || '').trim() : !!state[k].trim();
function renderCard() { if (!$('v-share').hidden) drawCard($('card'), state); }
function renderLink() {
  $('shared').checked = state.shared;
  $('link-box').hidden = !(state.shared && state.share_id);
  $('link').value = shareUrl();
  $('native').hidden = !navigator.share;
}
function renderShare() {
  $('items').replaceChildren(...Object.entries(ITEMS).map(([k, name]) => {
    const i = el('input', { type: 'checkbox', checked: state.share_items.includes(k), onchange: () => {
      change({ share_items: Object.keys(ITEMS).filter(x => x === k ? i.checked : state.share_items.includes(x)) });
      renderCard();
    } });
    return el('label', {}, i, el('span', { textContent: name }), filled(k) ? null : el('small', { textContent: '아직 비어 있어요' }));
  }));
  renderLink(); renderCard();
}
$('shared').onchange = async e => {
  const want = e.target.checked;
  change({ shared: want });
  renderLink();
  const ok = await saver.flush();
  if (!ok) toast(want ? '아직 링크를 켜지 못했어요. 연결을 확인해 주세요.' : '아직 링크를 끄지 못했어요. 연결을 확인해 주세요.');
  else if (state.shared === want) toast(want ? '공유 링크를 켰어요' : '공유 링크를 껐어요');
};
$('copy').onclick = async () => {
  if (!await saver.flush()) return toast('저장이 끝나지 않았어요. 잠시 뒤 다시 눌러 주세요.');
  copy(shareUrl(), '링크를 복사했어요');
};
$('native').onclick = () => navigator.share({ title: '돌아볼래', text: '나의 2026년을 돌아봤어요', url: shareUrl() }).catch(() => {});
$('save-img').onclick = async () => {
  await drawCard($('card'), state);
  $('card').toBlob(b => {
    const url = URL.createObjectURL(b);
    el('a', { href: url, download: '2026-돌아보기.png' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  });
};
$('copy-key').onclick = async () => {
  if (!await saver.flush()) return toast('저장이 끝나지 않았어요. 잠시 뒤 다시 눌러 주세요.');
  copy(`${location.origin}${location.pathname}#key=${saver.key}`, '전용 링크를 복사했어요. 혼자만 간직하세요.');
};
$('wipe').onclick = async () => {
  if (!confirm('2026 돌아보기와 2027 목표를 모두 삭제할까요? 되돌릴 수 없고, 공유 링크도 열리지 않게 돼요.')) return;
  clearTimeout(saver.timer);
  if (saver.inflight) await saver.running;
  clearTimeout(saver.timer);
  try { await rpc('yr_delete', { p_key: saver.key }); }
  catch { return toast('삭제하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'); }
  saver.clear();
  store.del('yr_key');
  location.href = location.pathname;
};

// ---------- 공유받은 화면 ----------
async function readShared(id) {
  const v = $('v-read');
  const home = () => el('a', { className: 'btn paper', href: location.pathname, textContent: '나도 2026 돌아보기' });
  const message = (t, p) => v.replaceChildren(el('div', { className: 'band blue' }, el('h1', { textContent: t }), el('p', { textContent: p }), home()));
  document.body.dataset.view = 'read';
  document.querySelector('.logo').href = location.pathname;
  v.hidden = false;
  v.replaceChildren(el('div', { className: 'band blue' }, el('p', { textContent: '불러오는 중이에요.' })));
  let d;
  try { d = await rpc('yr_shared', { p_share_id: id }); }
  catch { return message('불러오지 못했어요', '연결을 확인하고 새로고침해 주세요.'); }
  if (!d) return message('볼 수 없는 링크예요', '주인이 공유를 껐거나 주소가 잘못됐어요.');

  const who = d.nickname.trim();
  const title = who ? `${who}의 2026년` : '누군가의 2026년';
  document.title = `${title} | 돌아볼래`;
  const written = Object.entries(d.months).filter(([, m]) => hasWeather(m) || m.t).sort((a, b) => a[0] - b[0]);
  const top = el('div', { className: 'band blue' }, el('h1', { textContent: title }));
  if (d.word.trim()) top.append(el('p', { className: 'read-word', textContent: d.word }));
  if (written.length) top.append(el('ul', { className: 'read-months' }, ...written.map(([n, m]) => {
    const li = el('li', {}, el('b', { textContent: `${n}월` }), hasWeather(m) ? icon(m.w) : null,
      el('span', { textContent: m.t || WEATHER[m.w].name }));
    li.style.background = hasWeather(m) ? WEATHER[m.w].color : '#fff';
    return li;
  })));
  v.replaceChildren(top);
  const answers = Object.keys(QUESTIONS).filter(k => (d.answers[k] || '').trim());
  if (answers.length) v.append(el('div', { className: 'band' }, el('dl', { className: 'read-answers' },
    ...answers.map(k => el('div', {}, el('dt', { textContent: QUESTIONS[k] }), el('dd', { textContent: d.answers[k] }))))));
  if (d.next_word.trim() || d.goals.length) {
    const b = el('div', { className: 'band red' }, el('h2', { className: 'big', textContent: '그리고 2027년' }));
    if (d.next_word.trim()) b.append(el('p', { className: 'read-word', textContent: d.next_word }));
    if (d.goals.length) b.append(el('ul', { className: 'read-goals' }, ...d.goals.map(g =>
      el('li', {}, goalBody(g), g.done ? el('em', { textContent: '이뤘어요' }) : null))));
    v.append(b);
  }
  v.append(el('div', { className: 'band pale' }, el('h2', { className: 'big', textContent: '당신의 2026년은 어땠나요?' }),
    Object.assign(home(), { className: 'btn solid' })));
}

// ---------- 화면 전환 ----------
function route() {
  const v = ['2026', '2027', 'share'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home';
  if (v !== 'home' && !ready) return;
  for (const s of ['home', '2026', '2027', 'share']) $(`v-${s}`).hidden = s !== v;
  document.body.dataset.view = v;
  for (const a of document.querySelectorAll('nav a')) {
    if (a.hash === `#${v}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  for (const i of document.querySelectorAll('[data-f]')) i.value = state[i.dataset.f];
  if (v === '2026') {
    for (const k in QUESTIONS) $(`q-${k}`).value = state.answers[k] || '';
    pickMonth(month);
  }
  if (v === '2027') {
    $('carry').textContent = state.word.trim() ? `2026년의 단어는 '${state.word.trim()}'였어요. 다음 해에는 어떤 단어를 고르고 싶나요?` : '한 해 동안 곁에 두고 싶은 단어를 골라 보세요.';
    renderCats(); renderGoals();
  }
  if (v === 'share') renderShare();
  window.scrollTo(0, 0);
}
$('tear').onclick = e => { e.currentTarget.classList.add('torn'); e.currentTarget.disabled = true; };

async function load() {
  status('불러오는 중이에요', true);
  try { state = { ...blank(), ...await rpc('yr_load', { p_key: saver.key }) }; }
  catch {
    status('기록을 불러오지 못했어요. 연결을 확인해 주세요. 잠시 뒤 다시 시도할게요.', true);
    setTimeout(load, 5000);
    return;
  }
  status('');
  applyPatch(saver.unsaved);
  ready = true;
  route();
  saver.flush();
}

function openKeyLink() {
  const m = location.hash.match(/^#key=([0-9a-f]{32})$/);
  if (!m) return false;
  history.replaceState(null, '', location.pathname + '#2026');
  const old = store.get('yr_key');
  if (old === m[1]) return false;
  if (old && !confirm('이 브라우저에는 이미 다른 기록이 있어요. 전용 링크의 기록으로 바꿀까요? 지금 기록의 전용 링크를 복사해 두지 않았다면 다시 열 수 없어요.')) return false;
  store.del('yr_pending');
  store.set('yr_key', m[1]);
  return true;
}

const shareId = new URLSearchParams(location.search).get('s');
if (shareId) readShared(shareId);
else {
  openKeyLink();
  let key = store.get('yr_key');
  // 키는 실제로 무언가 쓸 때 저장한다.
  if (!/^[0-9a-f]{32}$/.test(key || '')) key = newKey();
  saver = new Saver(key, onSave);
  const add = saver.add.bind(saver);
  saver.add = p => { store.set('yr_key', key); add(p); };
  addEventListener('hashchange', () => { if (openKeyLink()) location.reload(); else route(); });
  addEventListener('online', () => saver.flush());
  addEventListener('pagehide', () => { if (!saver.inflight) saver.flush(true); });
  route();
  load();
}
}
