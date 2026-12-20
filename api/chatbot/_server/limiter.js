// Chống spam nhiều lớp (dùng chung giữa mọi instance Vercel qua Firebase transaction):
//  1) chặn bão request trong bộ nhớ  2) giới hạn theo người dùng (phút / ngày / khoảng cách tối thiểu)  3) giới hạn toàn hệ thống
// IP được băm (SHA-256 + muối) trước khi lưu. Lỗi Firebase -> không chặn người dùng thật (chỉ còn lớp 1).
const crypto = require('crypto');
const { db } = require('./firebase');
const { getConfig } = require('./config');

const mem = new Map();
const pad = n => String(n).padStart(2, '0');
function dayStamp(t) { const d = new Date(t + 7 * 3600e3); return d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()); } // theo giờ VN

function ipOf(req) {
  return String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || String(req.headers['x-real-ip'] || '') || (req.socket && req.socket.remoteAddress) || 'unknown';
}
function visitorId(req) { return crypto.createHash('sha256').update(ipOf(req) + (process.env.CHATBOT_SALT || 'mc-salt')).digest('hex').slice(0, 20); }

function flood(h) {
  const now = Date.now(), w = (mem.get(h) || []).filter(t => now - t < 60000); w.push(now); mem.set(h, w);
  if (mem.size > 5000) for (const [k, v] of mem) if (now - v[v.length - 1] > 60000) mem.delete(k);
  return w.length > 30;
}

async function checkVisitor(req) {
  const h = visitorId(req);
  if (flood(h)) return { ok: false, reason: 'flood', retryAfter: 30 };
  const cfg = await getConfig(), now = Date.now(), minute = Math.floor(now / 60000), day = dayStamp(now);
  try {
    let reason = null, retry = 0;
    const r = await db().ref('chatbot/limits/v/' + day + '/' + h).transaction(cur => {
      reason = null; cur = cur || {};
      if (cur.last && now - cur.last < cfg.minGapMs) { reason = 'gap'; retry = 2; return; }
      const mc = cur.min === minute ? (cur.mc || 0) : 0;
      if (mc >= cfg.visitorPerMin) { reason = 'minute'; retry = 60 - Math.floor((now % 60000) / 1000); return; }
      if ((cur.dc || 0) >= cfg.visitorPerDay) { reason = 'day'; retry = 3600; return; }
      return { min: minute, mc: mc + 1, dc: (cur.dc || 0) + 1, last: now };
    });
    if (!r.committed && reason) return { ok: false, reason, retryAfter: Math.max(1, retry) };
    if (Math.random() < 0.02) db().ref('chatbot/limits/v/' + dayStamp(now - 86400e3)).remove().catch(() => {}); // dọn dữ liệu hôm qua
  } catch (e) { /* fail-open */ }
  return { ok: true };
}

async function checkGlobal() {
  const cfg = await getConfig(), minute = Math.floor(Date.now() / 60000);
  try {
    const r = await db().ref('chatbot/limits/g/' + minute).transaction(c => (c || 0) >= cfg.globalPerMin ? undefined : (c || 0) + 1);
    if (!r.committed) return { ok: false, reason: 'global', retryAfter: 60 - Math.floor((Date.now() % 60000) / 1000) };
    if (Math.random() < 0.1) db().ref('chatbot/limits/g/' + (minute - 3)).remove().catch(() => {});
  } catch (e) { /* fail-open */ }
  return { ok: true };
}

module.exports = { checkVisitor, checkGlobal, dayStamp };
