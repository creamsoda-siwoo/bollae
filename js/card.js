const WEATHER = {
  sun:     { name: '맑음', color: '#ffd23f', svg: '<circle cx="20" cy="20" r="8"/><path d="M20 3v5M20 32v5M3 20h5M32 20h5M8 8l3.5 3.5M28.5 28.5L32 32M8 32l3.5-3.5M28.5 11.5L32 8"/>' },
  rainbow: { name: '무지개', color: '#ffb3c7', svg: '<path d="M4 30a16 16 0 0 1 32 0M10 30a10 10 0 0 1 20 0M16 30a4 4 0 0 1 8 0"/>' },
  cloud:   { name: '흐림', color: '#d5dae3', svg: '<path d="M11 30h19a7 7 0 0 0 1-14 10 10 0 0 0-19-1 7.6 7.6 0 0 0-1 15z"/>' },
  rain:    { name: '비', color: '#8fc4ff', svg: '<path d="M11 24h19a6 6 0 0 0 1-12 10 9 0 0 0-19-1 6.600 6.600 0 0 0-1 13zM13 29l-2 6M21 29l-2 6M29 29l-2 6"/>' },
  storm:   { name: '폭풍', color: '#b7a5e8', svg: '<path d="M11 22h19a6 6 0 0 0 1-12 10 9 0 0 0-19-1 6.600 6.600 0 0 0-1 13zM22 22l-6 8h7l-5 8"/>' },
};
const QUESTIONS = {
  best: '가장 빛났던 순간',
  thanks: '고마웠던 사람',
  learned: '새로 알게 된 것',
  endured: '힘들었지만 지나온 일',
  loved: '가장 많이 좋아한 것',
  leave: '2026년에 두고 갈 것',
  tome: '올해의 나에게 한마디',
};
const weatherSvg = w => `<svg viewBox="0 0 40 40" aria-hidden="true">${WEATHER[w].svg}</svg>`;
const hasWeather = m => !!m && Object.hasOwn(WEATHER, m.w);

function wrapText(c, text, width, max) {
  const lines = [];
  let line = '', cut = false;
  for (const ch of text.replace(/\s+/g, ' ').trim()) {
    if (line && c.measureText(line + ch).width > width) {
      if (lines.length === max - 1) { cut = true; break; }
      const sp = line.lastIndexOf(' ');
      if (ch !== ' ' && sp > line.length * 0.5) {
        lines.push(line.slice(0, sp));
        line = line.slice(sp + 1) + ch;
      } else { lines.push(line); line = ch === ' ' ? '' : ch; }
    } else line += ch;
  }
  if (cut) {
    while (line && c.measureText(line + '…').width > width) line = line.slice(0, -1);
    line += '…';
  }
  if (line) lines.push(line);
  return lines;
}

// 고른 항목(share_items)만 1080x1350 카드에 그린다.
let cardRun = 0;
async function drawCard(canvas, d) {
  const run = ++cardRun;
  const on = k => d.share_items.includes(k);
  const goals = on('goals') ? d.goals : [];
  const quoteKey = Object.keys(QUESTIONS).find(k => on(k) && (d.answers[k] || '').trim());
  const quote = quoteKey ? d.answers[quoteKey] : '';
  const word = on('word') ? d.word.trim() : '';
  const next = on('next_word') ? d.next_word.trim() : '';
  const title = d.nickname.trim() ? `${d.nickname.trim()}의 2026` : '나의 2026';
  const all = title + word + next + quote + goals.map(g => g.title).join('') + '0123456789월목표년그리고외개… ' + Object.values(QUESTIONS).join('') + location.host;
  await Promise.all(['100px "Black Han Sans"', '500 40px "IBM Plex Sans KR"'].map(f => document.fonts.load(f, all))).catch(() => {});
  if (run !== cardRun) return;

  const c = canvas.getContext('2d');
  const head = '"Black Han Sans", sans-serif', body = '500 38px "IBM Plex Sans KR", sans-serif';
  const fit = (text, size, width) => {
    c.font = `${size}px ${head}`;
    const w = c.measureText(text).width;
    if (w > width) c.font = `${size * width / w}px ${head}`;
  };
  const bottom = next || goals.length;
  const split = bottom ? 960 : 1350;
  c.textBaseline = 'alphabetic';
  c.fillStyle = '#1b45d8'; c.fillRect(0, 0, 1080, 1350);
  c.fillStyle = '#fff';
  fit(title, 76, 940); c.fillText(title, 70, 135);

  let y = 190;
  if (on('months')) {
    for (let i = 0; i < 12; i++) {
      const m = d.months[i + 1], x = 70 + (i % 6) * 159, ty = y + Math.floor(i / 6) * 169, ok = hasWeather(m);
      c.fillStyle = ok ? WEATHER[m.w].color : '#3a60e4';
      c.fillRect(x, ty, 145, 155);
      c.fillStyle = ok ? '#14172b' : '#fff';
      c.font = `30px ${head}`; c.fillText(`${i + 1}월`, x + 14, ty + 40);
      if (ok) {
        c.save(); c.translate(x + 36, ty + 54); c.scale(2, 2);
        c.strokeStyle = '#14172b'; c.lineWidth = 2.4; c.lineCap = c.lineJoin = 'round';
        const g = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${WEATHER[m.w].svg}</svg>`, 'image/svg+xml');
        for (const el of g.documentElement.children) {
          const p = el.tagName === 'circle' ? new Path2D() : new Path2D(el.getAttribute('d'));
          if (el.tagName === 'circle') p.arc(20, 20, 8, 0, 7);
          c.stroke(p);
        }
        c.restore();
      }
    }
    y += 350;
  }
  // 남은 공간의 가운데에 단어와 답변을 놓는다.
  c.font = body;
  const lines = quote ? wrapText(c, quote, 940, on('months') ? 2 : 5) : [];
  const h = (word ? 190 : 0) + (quote ? 60 + lines.length * 54 : 0);
  let ty = y + Math.max(0, (split - (bottom ? 0 : 90) - y - h) / 2);
  c.fillStyle = '#fff';
  if (word) { fit(word, 170, 940); c.fillText(word, 70, ty + 150); ty += 190; }
  if (quote) {
    c.font = `34px ${head}`; c.fillStyle = '#ffd23f'; c.fillText(QUESTIONS[quoteKey], 70, ty + 36);
    c.font = body; c.fillStyle = '#fff';
    lines.forEach((l, i) => c.fillText(l, 70, ty + 92 + i * 54));
  }
  if (bottom) {
    c.fillStyle = '#e5281f'; c.fillRect(0, split, 1080, 1350 - split);
    c.fillStyle = '#fff';
    const label = next ? `2027년, ${next}` : '2027년 목표';
    fit(label, 68, 940); c.fillText(label, 70, split + 98);
    c.font = body;
    const more = goals.length > 3;
    goals.slice(0, more ? 2 : 3).forEach((g, i) => {
      c.strokeStyle = '#fff'; c.lineWidth = 4; c.strokeRect(72, split + 134 + i * 60, 30, 30);
      if (g.done) c.fillRect(79, split + 141 + i * 60, 16, 16);
      c.fillText(wrapText(c, g.title, 860, 1)[0] || '', 124, split + 163 + i * 60);
    });
    if (more) c.fillText(`그리고 ${goals.length - 2}개 더`, 124, split + 283);
  }
  c.font = '500 28px "IBM Plex Sans KR", sans-serif'; c.fillStyle = '#fff';
  c.fillText(location.host, 70, 1310);
}
