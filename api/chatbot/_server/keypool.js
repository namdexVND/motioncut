// Bể API key Gemini: chia tải, giới hạn RPM theo từng key, "hồi" (cooldown) khi gặp lỗi để key không bị khoá/ban.
// Trạng thái từng key nằm ở chatbot/keyState/{id} (tách khỏi chatbot/apiKeys để không ghi đè khoá bí mật).
const { db } = require('./firebase');
const { getConfig } = require('./config');

const envState = { cooldownUntil: 0, fails: 0 };   // key dự phòng từ biến môi trường: trạng thái trong bộ nhớ
const stateRef = id => db().ref('chatbot/keyState/' + id);

async function listKeys() {
  const out = [];
  try {
    const [k, s] = await Promise.all([db().ref('chatbot/apiKeys').once('value'), db().ref('chatbot/keyState').once('value')]);
    const keys = k.val() || {}, st = s.val() || {};
    for (const [id, e] of Object.entries(keys)) if (e && e.key && e.enabled !== false) out.push({ id, key: e.key, state: st[id] || {} });
  } catch (e) { /* dùng key env */ }
  if (process.env.GEMINI_API_KEY) out.push({ id: 'env', key: process.env.GEMINI_API_KEY, state: envState });
  return out;
}

// Giành 1 "suất" từ một key còn khoẻ (không cooldown, chưa chạm RPM). Dùng transaction nên an toàn khi nhiều instance cùng chạy.
async function acquire(exclude) {
  const cfg = await getConfig();
  const keys = await listKeys();
  const now = Date.now(), minute = Math.floor(now / 60000);
  const ok = keys.filter(k => !exclude.has(k.id) && !((k.state.cooldownUntil || 0) > now));
  if (!ok.length) {
    const soon = keys.map(k => k.state.cooldownUntil || 0).filter(t => t > now);
    return { key: null, total: keys.length, retryAfter: soon.length ? Math.ceil((Math.min(...soon) - now) / 1000) : 0 };
  }
  ok.sort((a, b) => (a.state.lastUsed || 0) - (b.state.lastUsed || 0) || Math.random() - 0.5);   // ít dùng gần đây nhất trước
  for (const k of ok) {
    if (k.id === 'env') {
      const mc = envState.minute === minute ? envState.mc || 0 : 0;
      if (mc >= cfg.perKeyRpm) continue;
      envState.minute = minute; envState.mc = mc + 1; envState.lastUsed = now; return { key: k };
    }
    const r = await stateRef(k.id).transaction(cur => {
      cur = cur || {};
      if ((cur.cooldownUntil || 0) > now) return;
      const mc = cur.minute === minute ? cur.mc || 0 : 0;
      if (mc >= cfg.perKeyRpm) return;
      return { ...cur, minute, mc: mc + 1, lastUsed: now, total: (cur.total || 0) + 1 };
    });
    if (r.committed) return { key: k };
  }
  return { key: null, total: keys.length, retryAfter: 60 - Math.floor((now % 60000) / 1000) };   // mọi key đang kịch RPM
}

function parseRetry(j, headers) {
  const h = headers && headers.get && headers.get('retry-after'); if (h && +h > 0) return Math.ceil(+h);
  try { const d = ((j.error || {}).details || []).find(x => x.retryDelay); if (d) { const s = parseFloat(d.retryDelay); if (s > 0) return Math.ceil(s); } } catch (e) {}
  return 0;
}

// outcome: {ok:true} | {status, message, retryAfter}
async function report(id, outcome) {
  const now = Date.now();
  const apply = cur => {
    cur = cur || {};
    if (outcome.ok) return { ...cur, fails: 0, cooldownUntil: 0, lastError: null, okAt: now };
    const fails = (cur.fails || 0) + 1, st = outcome.status;
    let cool;
    if (st === 429) {
      const daily = /per ?day|daily|PerDay/i.test(outcome.message || '');
      cool = daily ? 6 * 3600 : (outcome.retryAfter || Math.min(3600, 60 * Math.pow(2, fails - 1)));   // 60s, 2p, 4p, ... tối đa 1h
    } else if (st === 400 || st === 401 || st === 403) cool = Math.min(24 * 3600, 3600 * fails);        // key sai / bị khoá: nghỉ dài
    else cool = fails >= 3 ? Math.min(300, 15 * fails) : 0;                                             // 5xx / timeout: nghỉ ngắn khi lỗi liên tiếp
    return { ...cur, fails, cooldownUntil: cool ? now + cool * 1000 : 0, lastError: ((st || 'ERR') + ': ' + String(outcome.message || '').slice(0, 120)), errAt: now };
  };
  try {
    if (id === 'env') { const n = apply(envState); Object.assign(envState, n); return; }
    await stateRef(id).transaction(apply);
  } catch (e) {}
}

async function reset(id) { try { await stateRef(id).update({ cooldownUntil: 0, fails: 0, lastError: null }); } catch (e) {} }

module.exports = { acquire, report, reset, parseRetry };
