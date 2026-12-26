const { db } = require('./firebase');
const { normalize, tokens } = require('./text');
const DEFAULTS = require('./defaults');
const gemini = require('./gemini');
const SYSTEM_PROMPT = require('./prompt');          // sinh từ Huong_Dan_AI_Edit_MotionCut.txt (node api/chatbot/_server/build-prompt.js)
const editjson = require('./editjson');

const FALLBACK = 'Mình chưa có câu trả lời cho câu này. Bạn thử hỏi cách khác hoặc liên hệ hỗ trợ nhé!';
const MIN_SCORE = 0.34;
const DIRECT_SCORE = 0.9;                       // khớp gần như tuyệt đối với câu hỏi mẫu -> trả luôn, khỏi tốn lượt Gemini
const MAX_Q = 2000;
const cache = new Map(), CACHE_TTL = 10 * 60e3; // cache câu hỏi giống hệt (chỉ chat, không kèm project/file/lịch sử)
const INLINE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']);
const MAX_ATT = 5, MAX_INLINE_B64 = 1.7e6, MAX_TOTAL_B64 = 3.3e6, MAX_PROJECT_CHARS = 14000;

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

// Câu ra lệnh sửa (khác câu hỏi cách làm) -> không được trả bằng câu mẫu FAQ.
const CMD = /^(hay |vui long |lam on |giup |bong |nho |cho )*(them|doi|sua|chinh|xoa|bo|tao|lam|dat|bat|tat|di chuyen|keo|cat|chen|edit|ap dung|thay|dung|ghep|dan|nhan doi|tang|giam|phong|thu nho|xoay|lat|chuyen|dua|can|sap xep)\b/;
const looksLikeCommand = qNorm => CMD.test(qNorm);

function cleanHistory(h) {
  if (!Array.isArray(h)) return [];
  return h.slice(-6).filter(m => m && (m.role === 'user' || m.role === 'model') && typeof m.text === 'string' && m.text.trim())
    .map(m => ({ role: m.role, parts: [{ text: m.text.slice(0, 700) }] }));
}

// ---- file đính kèm ----
function cleanAttachments(list) {
  if (!Array.isArray(list)) return [];
  const out = []; let total = 0;
  for (const a of list.slice(0, MAX_ATT)) {
    if (!a || typeof a !== 'object') continue;
    const id = /^att\d{1,2}$/.test(String(a.id)) ? String(a.id) : 'att' + (out.length + 1);
    const kind = ['image', 'video', 'audio', 'text', 'pdf', 'project', 'other'].includes(a.kind) ? a.kind : 'other';
    const e = { id, kind, name: String(a.name || '').slice(0, 80), mime: String(a.mime || '').slice(0, 60) };
    for (const k of ['w', 'h', 'duration', 'bpm']) { const n = Number(a[k]); if (isFinite(n) && n > 0) e[k] = Math.round(n * 100) / 100; }
    if (Array.isArray(a.beats)) e.beats = a.beats.slice(0, 400).map(b => [Math.round((+b[0] || 0) * 100) / 100, Math.round((+b[1] || 0) * 10) / 10]);
    if (a.alpha === true) e.alpha = true;
    if (typeof a.text === 'string') e.text = a.text.slice(0, 8000);
    if (typeof a.data === 'string' && INLINE_MIME.has(e.mime) && a.data.length <= MAX_INLINE_B64 && total + a.data.length <= MAX_TOTAL_B64 && /^[A-Za-z0-9+/=]+$/.test(a.data.slice(0, 200))) { e.data = a.data; total += a.data.length; }
    out.push(e);
  }
  return out;
}

function fmtBeats(b) { return JSON.stringify(b); }

function projectBlock(project) {
  if (!project || typeof project !== 'object') return { text: 'PROJECT: (chưa mở project nào — KHÔNG dùng mode edit; chỉ chat/hướng dẫn, nếu người dùng muốn dựng thì bảo họ mở/tạo project rồi nhờ lại)', beats: null };
  const p = { ...project }; const beats = p.beats; delete p.beats;
  let txt = JSON.stringify(p);
  if (txt.length > MAX_PROJECT_CHARS) { p.layers = (p.layers || []).slice(0, 40); txt = JSON.stringify(p).slice(0, MAX_PROJECT_CHARS); }
  return { text: 'PROJECT (đang mở, dùng id layer trong đây): ' + txt, beats };
}

function buildUserParts(question, project, atts) {
  const pb = projectBlock(project);
  const lines = [pb.text];
  if (pb.beats && Array.isArray(pb.beats.list) && pb.beats.list.length) {
    const l = pb.beats.list.slice(0, 400).map(b => [Math.round((+b[0] || 0) * 100) / 100, Math.round((+b[1] || 0) * 10) / 10]);
    lines.push('BEATS của project (nguồn: ' + String(pb.beats.src || 'audio').slice(0, 60) + (pb.beats.bpm ? ', BPM≈' + Math.round(pb.beats.bpm) : '') + '; [giây, độ mạnh 0..1]): ' + fmtBeats(l));
    if (Array.isArray(pb.beats.drops) && pb.beats.drops.length) lines.push('DROP/đoạn cao trào (giây): ' + JSON.stringify(pb.beats.drops.slice(0, 40)));
  }
  if (atts.length) {
    lines.push('FILE ĐÍNH KÈM (dùng id này trong "media"):');
    for (const a of atts) {
      let d = '- ' + a.id + ': ' + a.kind + ' "' + a.name + '"';
      if (a.w && a.h) d += ' ' + a.w + 'x' + a.h;
      if (a.duration) d += ' dài ' + a.duration + 's';
      if (a.bpm) d += ' BPM≈' + Math.round(a.bpm);
      if (a.kind === 'project') d += ' (file project .mc — ĐÃ được mở thành project hiện tại, xem PROJECT bên trên)';
      if (a.kind === 'image') d += (a.alpha ? ' PNG nền trong suốt (có thể là chủ thể đã tách nền)' : '') + (a.data ? ' (ảnh xem bên dưới)' : ' (không có bản xem)');
      if (a.kind === 'video') d += a.data ? ' (khung hình đại diện bên dưới)' : '';
      lines.push(d);
      if (a.beats && a.beats.length) lines.push('  BEATS ' + a.id + ' (tính từ đầu file, [giây, mạnh]): ' + fmtBeats(a.beats));
      if (a.text) lines.push('  NỘI DUNG ' + a.id + ':\n' + a.text);
    }
  }
  lines.push('YÊU CẦU CỦA NGƯỜI DÙNG: ' + (question || '(chỉ gửi file, chưa nói gì)'));
  const parts = [{ text: lines.join('\n') }];
  for (const a of atts) if (a.data) { parts.push({ text: '[' + a.id + ' — ' + a.name + ']' }); parts.push({ inlineData: { mimeType: a.mime, data: a.data } }); }
  return parts;
}

// opts: { beforeGemini, attachments, project }
async function answer(question, database, history, opts) {
  opts = opts || {};
  const q = String(question || '').slice(0, MAX_Q);
  const qNorm = normalize(q);
  const atts = cleanAttachments(opts.attachments);
  const hasProject = !!(opts.project && typeof opts.project === 'object');
  if (!qNorm && !atts.length) return { answer: 'Bạn hãy nhập câu hỏi nhé.', matched: false };
  const entries = await loadEntries(database);
  const qTokens = tokens(q);
  const ranked = entries.map(e => ({ e, s: score(qNorm, qTokens, e) })).sort((a, b) => b.s - a.s);
  const top = ranked[0];
  const command = looksLikeCommand(qNorm);

  if (!atts.length && !command && top && top.s >= DIRECT_SCORE) return { answer: top.e.answer, matched: true, id: top.e.id, via: 'direct' };
  const plain = (!Array.isArray(history) || !history.length) && !atts.length && !hasProject, ck = qNorm;
  if (plain) { const c = cache.get(ck); if (c && c.exp > Date.now()) return { answer: c.answer, matched: true, via: 'cache' }; }

  // 1) Gemini: kiến thức FAQ + (project, beat, file đính kèm) làm ngữ cảnh -> JSON {mode:'chat'|'edit'}
  let busy = 0;
  try {
    if (opts.beforeGemini) { const g = await opts.beforeGemini(); if (g) { busy = g.retryAfter || 30; throw Object.assign(new Error('global'), { code: 'busy', retryAfter: busy }); } }
    const knowledge = ranked.slice(0, 12).map(x => '- ' + (x.e.question ? x.e.question + ' → ' : '') + x.e.answer).join('\n');
    const heavy = hasProject || atts.length > 0 || command;
    const contents = cleanHistory(history).concat([{ role: 'user', parts: buildUserParts(q, opts.project, atts) }]);
    const r = await gemini.generate({
      system: SYSTEM_PROMPT + '\n\nKiến thức hỗ trợ MotionCut (dùng cho mode chat):\n' + knowledge,
      contents, json: true, kind: heavy ? 'edit' : 'chat', temperature: heavy ? 0.5 : 0.3,
      maxOutputTokens: heavy ? 8192 : 1500, timeoutMs: heavy ? 45000 : undefined, maxAttempts: heavy ? 2 : undefined,
    });
    const parsed = editjson.parseModelJson(r.text);
    if (!parsed) {
      const raw = String(r.text || '').replace(/[{}"]/g, '').trim().slice(0, 600);
      return { answer: raw || 'Bông trả lời chưa đúng định dạng, bạn thử nói lại nhé!', matched: true, via: 'gemini' };
    }
    const res = editjson.sanitize(parsed);
    if (res.mode === 'edit' && !hasProject) return { answer: 'Bạn hãy mở (hoặc tạo) một project trước, rồi nhờ mình dựng nhé!', matched: true, via: 'gemini' };
    if (res.mode === 'edit') {
      let text = res.replyText;
      if (res.truncated) text += '\n(Yêu cầu khá dài nên mình chỉ làm được phần đầu — bạn nhắn "làm tiếp" để mình làm phần còn lại.)';
      return { answer: text, matched: true, via: 'gemini', edit: { editType: res.editType, ops: res.ops, suggestions: res.suggestions } };
    }
    if (plain) { if (cache.size > 500) cache.clear(); cache.set(ck, { answer: res.replyText, exp: Date.now() + CACHE_TTL }); }
    return { answer: res.replyText, matched: true, via: 'gemini' };
  } catch (e) {
    if (e.code === 'busy') busy = e.retryAfter || 30;
    else if (e.code !== 'no-key') console.error('gemini error:', e.message);
  }

  // 2) Dự phòng: khớp từ khoá trong Firebase (không dùng cho lệnh sửa / file đính kèm)
  if (!atts.length && !command && top && top.s >= MIN_SCORE) return { answer: top.e.answer, matched: true, id: top.e.id, score: +top.s.toFixed(2), via: 'keywords' };
  if (busy) return { answer: 'Trợ lý đang đông khách, bạn thử lại sau khoảng ' + Math.min(busy, 120) + ' giây nhé.', matched: false, busy: true, retryAfter: busy };
  if (atts.length || command) return { answer: 'Bông đang chưa kết nối được AI để dựng giúp bạn. Bạn thử lại sau ít phút nhé!', matched: false };
  try {
    const d = database || db();
    const key = qNorm.slice(0, 80).replace(/ /g, '_') || 'empty';
    await d.ref('chatbot/unanswered/' + key).transaction(cur => ({ question: q, count: ((cur && cur.count) || 0) + 1, last: Date.now() }));
  } catch (e) { /* không chặn câu trả lời */ }
  return { answer: FALLBACK, matched: false };
}

module.exports = { answer, loadEntries, FALLBACK, looksLikeCommand, cleanAttachments, buildUserParts };
