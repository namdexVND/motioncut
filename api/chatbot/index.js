// POST /api/chatbot  { question, history?, attachments?, project?, website? } -> { answer, matched, edit? }
//   attachments: [{id,kind,name,mime,w,h,duration,bpm,beats,text,data(base64)}]   project: ảnh chụp tình trạng project (xem widget trong index.html)
//   edit: { editType, ops:[...], suggestions:[...] } — chỉ có khi AI quyết định sửa project (mode "edit")
const { answer } = require('./_server/engine');
const { checkVisitor, checkGlobal } = require('./_server/limiter');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const body = typeof req.body === 'string' ? safeJson(req.body) : (req.body || {});
  if (body.website) return res.status(200).json({ answer: '', matched: false });             // honeypot: bot điền ô ẩn
  const question = typeof body.question === 'string' ? body.question.trim() : '';
  const hasFiles = Array.isArray(body.attachments) && body.attachments.length > 0;
  if (!question && !hasFiles) return res.status(400).json({ error: 'Thiếu câu hỏi.' });
  if (question.length > 2000) return res.status(400).json({ error: 'Câu hỏi quá dài (tối đa 2000 ký tự).' });

  const v = await checkVisitor(req);
  if (!v.ok) {
    res.setHeader('Retry-After', String(v.retryAfter));
    const msg = v.reason === 'day' ? 'Hôm nay bạn đã hỏi quá nhiều, vui lòng quay lại sau nhé.' : 'Bạn gửi hơi nhanh, hãy chờ ' + v.retryAfter + ' giây nhé.';
    return res.status(429).json({ error: msg, retryAfter: v.retryAfter });
  }
  try {
    const r = await answer(question, undefined, body.history, {
      attachments: body.attachments, project: body.project,
      beforeGemini: async () => { const g = await checkGlobal(); return g.ok ? null : g; },   // chỉ tính hạn mức toàn hệ thống khi thật sự gọi Gemini
    });
    if (r.busy) res.setHeader('Retry-After', String(Math.min(r.retryAfter, 120)));
    return res.status(200).json({ answer: r.answer, matched: r.matched, edit: r.edit, retryAfter: r.busy ? Math.min(r.retryAfter, 120) : undefined });
  } catch (e) {
    console.error('chatbot error', e.message);
    return res.status(500).json({ error: 'Chatbot tạm thời gặp lỗi, vui lòng thử lại.' });
  }
};
function safeJson(s) { try { return JSON.parse(s); } catch (e) { return {}; } }
