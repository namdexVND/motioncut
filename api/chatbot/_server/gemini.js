// Gọi Gemini qua bể key: thử tối đa N key khác nhau, nghỉ ngẫu nhiên giữa các lần, key lỗi tự "hồi".
// Hỗ trợ: ảnh/PDF (inlineData), trả JSON (responseMimeType), token & timeout riêng cho AI Edit, model riêng cho AI Edit.
const { db } = require('./firebase');
const { getConfig } = require('./config');
const pool = require('./keypool');

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const sleep = ms => new Promise(r => setTimeout(r, ms));

// kind: 'chat' | 'edit' — edit ưu tiên chatbot/config/editModel (hoặc GEMINI_EDIT_MODEL) rồi mới tới model chung.
async function loadModel(kind) {
  try {
    const c = (await db().ref('chatbot/config').once('value')).val() || {};
    if (kind === 'edit' && c.editModel) return String(c.editModel);
    if (c.model) return String(c.model);
  } catch (e) {}
  if (kind === 'edit' && process.env.GEMINI_EDIT_MODEL) return process.env.GEMINI_EDIT_MODEL;
  return process.env.GEMINI_MODEL || DEFAULT_MODEL;
}

// contents: [{role:'user'|'model', parts:[{text}|{inlineData:{mimeType,data}}]}]
// opts: { system, contents, json, maxOutputTokens, timeoutMs, maxAttempts, kind, temperature, budgetMs }
// Trả { text, finishReason }. Lỗi: code 'no-key' | 'busy' (kèm retryAfter) | 'failed'
async function generate(opts) {
  const { system, contents, json = false, kind = 'chat', temperature = 0.4 } = opts;
  const cfg = await getConfig(), model = await loadModel(kind);
  const maxOutputTokens = opts.maxOutputTokens || 800;
  const perTry = opts.timeoutMs || cfg.requestTimeoutMs;
  const maxAttempts = opts.maxAttempts || cfg.maxAttempts;
  const deadline = Date.now() + (opts.budgetMs || 55000);        // Vercel maxDuration 60s
  const tried = new Set(); let attempts = 0, lastErr;
  while (attempts < maxAttempts) {
    const left = deadline - Date.now();
    if (attempts && left < 6000) break;                          // không đủ thời gian cho lần thử nữa
    const got = await pool.acquire(tried);
    if (!got.key) {
      if (!attempts && !got.total) { const e = new Error('no-key'); e.code = 'no-key'; throw e; }
      if (attempts) break;                                       // đã thử rồi mà hết key khả dụng
      const e = new Error('busy'); e.code = 'busy'; e.retryAfter = got.retryAfter || 30; throw e;
    }
    const k = got.key; tried.add(k.id); attempts++;
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), Math.max(3000, Math.min(perTry, deadline - Date.now() - 500)));
    try {
      const generationConfig = { temperature, maxOutputTokens };
      if (json) generationConfig.responseMimeType = 'application/json';
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
        method: 'POST', signal: ac.signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': k.key },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents, generationConfig }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        const msg = (j.error && j.error.message) || ('HTTP ' + r.status);
        await pool.report(k.id, { status: r.status, message: msg, retryAfter: pool.parseRetry(j, r.headers) });
        lastErr = new Error(msg);
        if (r.status === 400 && /model|not found|unsupported/i.test(msg) && !/API key/i.test(msg)) { const e = new Error(msg); e.code = 'failed'; throw e; }  // lỗi model: đổi key cũng vô ích
      } else {
        const cand = (j.candidates || [])[0] || {};
        const parts = (cand.content || {}).parts;
        const t = parts && parts.filter(p => !p.thought).map(p => p.text || '').join('').trim();
        await pool.report(k.id, { ok: true });
        if (t) return { text: t, finishReason: cand.finishReason || '' };
        lastErr = new Error(cand.finishReason ? 'empty:' + cand.finishReason : 'empty');
      }
    } catch (e) {
      if (e.code === 'failed') throw e;
      lastErr = e; await pool.report(k.id, { status: 0, message: e.name === 'AbortError' ? 'timeout' : e.message });
    } finally { clearTimeout(timer); }
    if (attempts < maxAttempts) await sleep(250 * attempts + Math.random() * 350);   // backoff + jitter
  }
  const e = new Error((lastErr && lastErr.message) || 'gemini-failed'); e.code = 'failed'; throw e;
}

module.exports = { generate, DEFAULT_MODEL };
