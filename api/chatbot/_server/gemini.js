// Gọi Gemini (mặc định gemini-3.5-flash-lite) qua bể key: thử tối đa N key khác nhau, nghỉ ngẫu nhiên giữa các lần, key lỗi tự "hồi".
const { db } = require('./firebase');
const { getConfig } = require('./config');
const pool = require('./keypool');

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function loadModel() {
  try { const m = (await db().ref('chatbot/config/model').once('value')).val(); if (m) return String(m); } catch (e) {}
  return process.env.GEMINI_MODEL || DEFAULT_MODEL;
}

// contents: [{role:'user'|'model', parts:[{text}]}]. Lỗi: code 'no-key' | 'busy' (kèm retryAfter) | 'failed'
async function generate({ system, contents }) {
  const cfg = await getConfig(), model = await loadModel();
  const tried = new Set(); let attempts = 0, lastErr;
  while (attempts < cfg.maxAttempts) {
    const got = await pool.acquire(tried);
    if (!got.key) {
      if (!attempts && !got.total) { const e = new Error('no-key'); e.code = 'no-key'; throw e; }
      if (attempts) break;                                               // đã thử rồi mà hết key khả dụng
      const e = new Error('busy'); e.code = 'busy'; e.retryAfter = got.retryAfter || 30; throw e;
    }
    const k = got.key; tried.add(k.id); attempts++;
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), cfg.requestTimeoutMs);
    try {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
        method: 'POST', signal: ac.signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': k.key },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents, generationConfig: { temperature: 0.4, maxOutputTokens: 800 } }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        const msg = (j.error && j.error.message) || ('HTTP ' + r.status);
        await pool.report(k.id, { status: r.status, message: msg, retryAfter: pool.parseRetry(j, r.headers) });
        lastErr = new Error(msg);
        if (r.status === 400 && /model|not found|unsupported/i.test(msg) && !/API key/i.test(msg)) { const e = new Error(msg); e.code = 'failed'; throw e; }  // lỗi model: đổi key cũng vô ích
      } else {
        const parts = (((j.candidates || [])[0] || {}).content || {}).parts;
        const t = parts && parts.map(p => p.text || '').join('').trim();
        if (t) { await pool.report(k.id, { ok: true }); return t; }
        lastErr = new Error('empty'); await pool.report(k.id, { ok: true });
      }
    } catch (e) {
      if (e.code === 'failed') throw e;
      lastErr = e; await pool.report(k.id, { status: 0, message: e.name === 'AbortError' ? 'timeout' : e.message });
    } finally { clearTimeout(timer); }
    if (attempts < cfg.maxAttempts) await sleep(250 * attempts + Math.random() * 350);   // backoff + jitter
  }
  const e = new Error((lastErr && lastErr.message) || 'gemini-failed'); e.code = 'failed'; throw e;
}

module.exports = { generate, DEFAULT_MODEL };
