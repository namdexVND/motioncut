// Quản lý key (từ khoá -> câu trả lời). CHỈ admin.
//  GET    -> { keys:[...], unanswered:[...], me }
//  POST   { id?, keywords, question, answer, enabled } -> tạo / sửa
//  POST   { type:'apikey', id?, label, key?, enabled } -> thêm/sửa Gemini API key (key không bao giờ trả về đầy đủ)
//  POST   { type:'model', model }   |   { type:'editmodel', model }  (model riêng cho AI Edit, để trống = dùng model chung)
//  DELETE ?id=... | ?unanswered=... | ?apikey=...
const { requireAdmin } = require('./_server/auth');
const { db } = require('./_server/firebase');
const cfgMod = require('./_server/config');
const pool = require('./_server/keypool');

function stateOf(s) {
  s = s || {}; const now = Date.now();
  return { cooldownUntil: (s.cooldownUntil || 0) > now ? s.cooldownUntil : 0, fails: s.fails || 0, lastError: s.lastError || null, lastUsed: s.lastUsed || null, total: s.total || 0 };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const me = await requireAdmin(req, res);
  if (!me) return;
  try {
    const d = db();
    if (req.method === 'GET') {
      const [k, u, ak, mo, ks] = await Promise.all([d.ref('chatbot/keys').once('value'), d.ref('chatbot/unanswered').once('value'), d.ref('chatbot/apiKeys').once('value'), d.ref('chatbot/config').once('value'), d.ref('chatbot/keyState').once('value')]);
      const apiKeys = Object.entries(ak.val() || {}).map(([id, e]) => ({ id, label: e.label || '', masked: '••••' + String(e.key || '').slice(-4), enabled: e.enabled !== false, ...stateOf((ks.val() || {})[id]) }));
      const keys = Object.entries(k.val() || {}).map(([id, e]) => ({ id, ...e }));
      const unanswered = Object.entries(u.val() || {}).map(([id, e]) => ({ id, ...e })).sort((a, b) => (b.count || 0) - (a.count || 0));
      return res.status(200).json({ keys, unanswered, apiKeys, model: (mo.val() || {}).model || '', editModel: (mo.val() || {}).editModel || '', limits: await cfgMod.getConfig(), me: { uid: me.uid, email: me.email } });
    }
    if (req.method === 'POST') {
      const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      if (b.type === 'limits') { await d.ref('chatbot/config/limits').set(cfgMod.clean(b.limits)); return res.status(200).json({ ok: true }); }
      if (b.type === 'resetkey' && /^[\w-]{1,60}$/.test(b.id || '')) { await pool.reset(b.id); return res.status(200).json({ ok: true }); }
      if (b.type === 'editmodel') { await d.ref('chatbot/config/editModel').set(String(b.model || '').trim().slice(0, 60) || null); return res.status(200).json({ ok: true }); }
      if (b.type === 'model') { await d.ref('chatbot/config/model').set(String(b.model || '').trim().slice(0, 60) || null); return res.status(200).json({ ok: true }); }
      if (b.type === 'apikey') {
        const data = { label: String(b.label || '').trim().slice(0, 60), enabled: b.enabled !== false, updatedAt: Date.now() };
        const kk = String(b.key || '').trim();
        if (kk) { if (!/^[\w.-]{20,200}$/.test(kk)) return res.status(400).json({ error: 'API key không hợp lệ.' }); data.key = kk; data.lastError = null; }
        let id = b.id && /^[\w-]{1,60}$/.test(b.id) ? b.id : null;
        if (id) await d.ref('chatbot/apiKeys/' + id).update(data);
        else { if (!kk) return res.status(400).json({ error: 'Cần nhập API key.' }); const r = d.ref('chatbot/apiKeys').push(); id = r.key; await r.set(data); }
        return res.status(200).json({ ok: true, id });
      }
      const keywords = (Array.isArray(b.keywords) ? b.keywords : String(b.keywords || '').split(','))
        .map(s => String(s).trim()).filter(Boolean).slice(0, 30);
      const answer = String(b.answer || '').trim().slice(0, 2000);
      if (!keywords.length || !answer) return res.status(400).json({ error: 'Cần có từ khoá và câu trả lời.' });
      const data = { keywords, question: String(b.question || '').trim().slice(0, 300), answer, enabled: b.enabled !== false, updatedAt: Date.now(), updatedBy: me.uid };
      let id = b.id && /^[\w-]{1,60}$/.test(b.id) ? b.id : null;
      if (id) await d.ref('chatbot/keys/' + id).update(data);
      else { const r = d.ref('chatbot/keys').push(); id = r.key; await r.set(data); }
      return res.status(200).json({ ok: true, id });
    }
    if (req.method === 'DELETE') {
      const q = req.query || {};
      if (q.apikey && /^[\w-]{1,60}$/.test(q.apikey)) { await d.ref('chatbot/apiKeys/' + q.apikey).remove(); await d.ref('chatbot/keyState/' + q.apikey).remove(); }
      else if (q.id && /^[\w-]{1,60}$/.test(q.id)) await d.ref('chatbot/keys/' + q.id).remove();
      else if (q.unanswered && /^[\w-]{1,100}$/.test(q.unanswered)) await d.ref('chatbot/unanswered/' + q.unanswered).remove();
      else return res.status(400).json({ error: 'Thiếu id.' });
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    console.error('admin keys error', e.message);
    return res.status(500).json({ error: 'Lỗi máy chủ.' });
  }
};
