// Cấu hình giới hạn — sửa trong trang admin (chatbot/config/limits), có giá trị mặc định an toàn.
const { db } = require('./firebase');

const DEFAULTS = {
  visitorPerMin: 6,      // mỗi người dùng (theo IP) / phút
  visitorPerDay: 80,     // mỗi người dùng / ngày
  minGapMs: 1200,        // khoảng cách tối thiểu giữa 2 tin của cùng một người
  globalPerMin: 100,     // tổng toàn hệ thống / phút (chặn bão request)
  perKeyRpm: 10,         // mỗi API key tối đa / phút (đặt thấp hơn hạn mức thật của Google)
  maxAttempts: 3,        // số key tối đa thử cho 1 câu hỏi
  requestTimeoutMs: 8000,
};
const LIMITS = { visitorPerMin: [1, 60], visitorPerDay: [5, 2000], minGapMs: [0, 10000], globalPerMin: [5, 5000], perKeyRpm: [1, 1000], maxAttempts: [1, 6], requestTimeoutMs: [2000, 20000] };

let cache = null, at = 0;
async function getConfig() {
  if (cache && Date.now() - at < 30000) return cache;
  let v = {};
  try { v = (await db().ref('chatbot/config/limits').once('value')).val() || {}; } catch (e) {}
  const out = { ...DEFAULTS };
  for (const k of Object.keys(DEFAULTS)) { const n = Number(v[k]); if (Number.isFinite(n)) out[k] = Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], n)); }
  cache = out; at = Date.now(); return out;
}
function clean(input) {
  const out = {};
  for (const k of Object.keys(DEFAULTS)) { const n = Number(input && input[k]); if (Number.isFinite(n)) out[k] = Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], Math.round(n))); }
  cache = null; return out;
}
module.exports = { getConfig, clean, DEFAULTS };
