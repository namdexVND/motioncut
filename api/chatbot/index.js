// POST /api/chatbot  { question, history?, website? } -> { answer, matched }
const { answer } = require('./_server/engine');
const { checkVisitor, checkGlobal } = require('./_server/limiter');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const body = typeof req.body === 'string' ? safeJson(req.body) : (req.body || {});
  if (body.website) return res.status(200).json({ answer: '', matched: false });             // honeypot: bot điền ô ẩn
  const question = typeof body.question === 'string' ? body.question.trim() : '';
  if (!question) return res.status(400).json({ error: 'Thiếu câu hỏi.' });
  if (question.length > 300) return res.status(400).json({ error: 'Câu hỏi quá dài (tối đa 300 ký tự).' });

  const v = await checkVisitor(req);
  if (!v.ok) {
    res.setHeader('Retry-After', String(v.retryAfter));
    const msg = v.reason === 'day' ? 'Hôm nay bạn đã hỏi quá nhiều, vui lòng quay lại sau nhé.' : 'Bạn gửi hơi nhanh, hãy chờ ' + v.retryAfter + ' giây nhé.';
    return res.status(429).json({ error: msg, retryAfter: v.retryAfter });
  }
  try {
    const r = await answer(question, undefined, body.history, {
      beforeGemini: async () => { const g = await checkGlobal(); return g.ok ? null : g; },   // chỉ tính hạn mức toàn hệ thống khi thật sự gọi Gemini
    });
    if (r.busy) res.setHeader('Retry-After', String(Math.min(r.retryAfter, 120)));
    return res.status(200).json({ answer: r.answer, matched: r.matched, retryAfter: r.busy ? Math.min(r.retryAfter, 120) : undefined });
  } catch (e) {
    console.error('chatbot error', e.message);
    return res.status(500).json({ error: 'Chatbot tạm thời gặp lỗi, vui lòng thử lại.' });
  }
};
function safeJson(s) { try { return JSON.parse(s); } catch (e) { return {}; } }
