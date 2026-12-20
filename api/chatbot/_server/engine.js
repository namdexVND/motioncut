const { db } = require('./firebase');
const { normalize, tokens } = require('./text');
const DEFAULTS = require('./defaults');
const gemini = require('./gemini');

const FALLBACK = 'Mình chưa có câu trả lời cho câu này. Bạn thử hỏi cách khác hoặc liên hệ hỗ trợ nhé!';
const MIN_SCORE = 0.34;
const DIRECT_SCORE = 0.9;                       // khớp gần như tuyệt đối với câu hỏi mẫu -> trả luôn, khỏi tốn lượt Gemini
const cache = new Map(), CACHE_TTL = 10 * 60e3; // cache câu hỏi giống hệt (chỉ khi không có lịch sử hội thoại)

// Đọc kho câu trả lời từ Firebase Realtime Database: chatbot/keys/{id}
async function loadEntries(database) {
  const d = database || db();
  const snap = await d.ref('chatbot/keys').once('value');
  const val = snap.val();
  const list = val ? Object.entries(val).map(([id, e]) => ({ id, ...e })) : [];
  const active = list.filter(e => e && e.enabled !== false && e.answer);
  return active.length ? active : DEFAULTS;
}

function score(qNorm, qTokens, entry) {
  let best = 0;
  const kws = Array.isArray(entry.keywords) ? entry.keywords : String(entry.keywords || '').split(',');
  for (const k of kws) {
    const kn = normalize(k);
    if (!kn) continue;
    if ((' ' + qNorm + ' ').includes(' ' + kn + ' ')) best = Math.max(best, 0.6 + Math.min(0.4, kn.length / 40));
  }
  const eq = tokens(entry.question || '');
  if (eq.length && qTokens.length) {
    const set = new Set(eq); let hit = 0;
    for (const t of qTokens) if (set.has(t)) hit++;
    best = Math.max(best, hit / new Set([...eq, ...qTokens]).size);
  }
  return best;
}

const SYSTEM = 'Bạn là trợ lý hỗ trợ của MotionCut (trình chỉnh sửa video & motion graphics trên web). Trả lời bằng tiếng Việt, ngắn gọn, thân thiện. ' +
  'Ưu tiên dùng "Kiến thức" bên dưới; nếu không có thông tin chắc chắn thì nói thẳng là chưa biết và gợi ý liên hệ hỗ trợ, không bịa tính năng. Từ chối các yêu cầu không liên quan tới MotionCut một cách lịch sự.';

function cleanHistory(h) {
  if (!Array.isArray(h)) return [];
  return h.slice(-6).filter(m => m && (m.role === 'user' || m.role === 'model') && typeof m.text === 'string' && m.text.trim())
    .map(m => ({ role: m.role, parts: [{ text: m.text.slice(0, 500) }] }));
}

async function answer(question, database, history, opts) {
  const q = String(question || '').slice(0, 300);
  const qNorm = normalize(q);
  if (!qNorm) return { answer: 'Bạn hãy nhập câu hỏi nhé.', matched: false };
  const entries = await loadEntries(database);
  const qTokens = tokens(q);
  const ranked = entries.map(e => ({ e, s: score(qNorm, qTokens, e) })).sort((a, b) => b.s - a.s);
  const top = ranked[0];

  if (top && top.s >= DIRECT_SCORE) return { answer: top.e.answer, matched: true, id: top.e.id, via: 'direct' };
  const noHist = !Array.isArray(history) || !history.length, ck = qNorm;
  if (noHist) { const c = cache.get(ck); if (c && c.exp > Date.now()) return { answer: c.answer, matched: true, via: 'cache' }; }

  // 1) Gemini (key lấy từ Firebase), kèm kiến thức liên quan làm ngữ cảnh
  let busy = 0;
  try {
    if (opts && opts.beforeGemini) { const g = await opts.beforeGemini(); if (g) { busy = g.retryAfter || 30; throw Object.assign(new Error('global'), { code: 'busy', retryAfter: busy }); } }
    const knowledge = ranked.slice(0, 12).map(x => '- ' + (x.e.question ? x.e.question + ' → ' : '') + x.e.answer).join('\n');
    const contents = cleanHistory(history).concat([{ role: 'user', parts: [{ text: q }] }]);
    const text = await gemini.generate({ system: SYSTEM + '\n\nKiến thức:\n' + knowledge, contents });
    if (noHist) { if (cache.size > 500) cache.clear(); cache.set(ck, { answer: text, exp: Date.now() + CACHE_TTL }); }
    return { answer: text, matched: true, via: 'gemini' };
  } catch (e) {
    if (e.code === 'busy') busy = e.retryAfter || 30;
    else if (e.code !== 'no-key') console.error('gemini error:', e.message);
  }

  // 2) Dự phòng: khớp từ khoá trong Firebase
  if (top && top.s >= MIN_SCORE) return { answer: top.e.answer, matched: true, id: top.e.id, score: +top.s.toFixed(2), via: 'keywords' };
  if (busy) return { answer: 'Trợ lý đang đông khách, bạn thử lại sau khoảng ' + Math.min(busy, 120) + ' giây nhé.', matched: false, busy: true, retryAfter: busy };
  try {
    const d = database || db();
    const key = qNorm.slice(0, 80).replace(/ /g, '_') || 'empty';
    await d.ref('chatbot/unanswered/' + key).transaction(cur => ({ question: q, count: ((cur && cur.count) || 0) + 1, last: Date.now() }));
  } catch (e) { /* không chặn câu trả lời */ }
  return { answer: FALLBACK, matched: false };
}

module.exports = { answer, loadEntries, FALLBACK };
