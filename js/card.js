const QUESTIONS = {
  best: '가장 빛났던 순간',
  thanks: '고마웠던 사람',
  learned: '새로 알게 된 것',
  endured: '힘들었지만 지나온 일',
  loved: '가장 많이 좋아한 것',
  leave: '2026년에 두고 갈 것',
  tome: '올해의 나에게 한마디',
};
const hasMonth = m => !!(m && ((m.t || '').trim() || (m.r || '').trim()));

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
  const months = on('months') ? Object.entries(d.months).filter(([, m]) => hasMonth(m)).sort((a, b) => a[0] - b[0]).map(([n, m]) => [n, (m.t || '').trim() || m.r]) : [];
  const quoteKey = Object.keys(QUESTIONS).find(k => on(k) && (d.answers[k] || '').trim());
  const quote = quoteKey ? d.answers[quoteKey] : '';
  const word = on('word') ? d.word.trim() : '';
  const next = on('next_word') ? d.next_word.trim() : '';
  const title = d.nickname.trim() ? `${d.nickname.trim()}의 2026` : '나의 2026';
  const all = title + word + next + quote + months.map(m => m[1]).join('') + goals.map(g => g.title).join('') + '0123456789월목표년그리고외개… ' + Object.values(QUESTIONS).join('') + location.host;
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
  // 쓴 달만 보여준다. 6개까지는 한 줄씩, 더 많으면 두 단으로.
  if (months.length) {
    const cols = months.length > 6 ? 2 : 1, rows = Math.ceil(months.length / cols), width = cols === 2 ? 455 : 940;
    months.forEach(([n, text], i) => {
      const x = 70 + Math.floor(i / rows) * 485, ty = y + (i % rows) * 64;
      c.fillStyle = '#fff'; c.fillRect(x, ty, 82, 50);
      c.fillStyle = '#1b45d8'; c.font = `28px ${head}`; c.textAlign = 'center'; c.fillText(`${n}월`, x + 41, ty + 35);
      c.textAlign = 'left'; c.fillStyle = '#fff'; c.font = '500 32px "IBM Plex Sans KR", sans-serif';
      c.fillText(wrapText(c, text, width - 98, 1)[0] || '', x + 98, ty + 36);
    });
    y += rows * 64;
  }
  // 남은 공간의 가운데에 단어와 답변을 놓는다.
  c.font = body;
  const lines = quote ? wrapText(c, quote, 940, months.length ? 2 : 5) : [];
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
