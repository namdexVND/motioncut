// Đọc & làm sạch JSON do Gemini trả về (kể cả khi bị cắt giữa chừng do hết token).
const OPS = new Set(['add', 'set', 'anim', 'effect', 'beat', 'flip', 'flash', 'particles', 'lyrics', 'draw', 'remove', 'project', 'seek']);
const EDIT_TYPES = new Set(['photo_3d', 'beat_montage', 'kinetic_text', 'lyrics', 'chill_aesthetic', 'character_anim', 'drawing', 'fix', 'custom']);
const MAX_OPS = 120;

function stripFence(s) {
  s = String(s || '').trim();
  const m = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(s);
  return m ? m[1].trim() : s;
}

// Quét chuỗi JSON, trả về mảng các đối tượng {...} hoàn chỉnh nằm trong mảng bắt đầu tại vị trí "[" (start).
function scanObjects(s, start) {
  const out = []; let depth = 0, inStr = false, esc = false, from = -1;
  for (let i = start + 1; i < s.length; i++) {
    const c = s[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') { inStr = true; continue; }
    if (c === '{') { if (depth === 0) from = i; depth++; }
    else if (c === '}') { depth--; if (depth === 0 && from >= 0) { try { out.push(JSON.parse(s.slice(from, i + 1))); } catch (e) {} from = -1; } if (depth < 0) break; }
    else if (c === ']' && depth === 0) break;
  }
  return out;
}

function grab(s, key) { const m = new RegExp('"' + key + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"').exec(s); if (!m) return ''; try { return JSON.parse('"' + m[1] + '"'); } catch (e) { return m[1]; } }

// Trả { obj, truncated } hoặc null nếu không đọc nổi.
function parseModelJson(text) {
  const s = stripFence(text);
  try { const o = JSON.parse(s); if (o && typeof o === 'object') return { obj: o, truncated: false }; } catch (e) {}
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a >= 0 && b > a) { try { const o = JSON.parse(s.slice(a, b + 1)); if (o && typeof o === 'object') return { obj: o, truncated: false }; } catch (e) {} }
  // bị cắt: cứu các op hoàn chỉnh
  const k = s.search(/"ops"\s*:\s*\[/);
  if (k >= 0) {
    const ops = scanObjects(s, s.indexOf('[', k));
    if (ops.length) return { obj: { mode: 'edit', editType: grab(s, 'editType') || 'custom', replyText: grab(s, 'replyText'), ops }, truncated: true };
  }
  const rt = grab(s, 'replyText');
  if (rt) return { obj: { mode: 'chat', replyText: rt }, truncated: true };
  return null;
}

function clean(v, depth, key) {
  if (depth > 8) return undefined;
  if (v === null || typeof v === 'number' || typeof v === 'boolean') return typeof v === 'number' && !isFinite(v) ? undefined : v;
  if (typeof v === 'string') return v.slice(0, key === 'd' ? 6000 : 600);
  if (Array.isArray(v)) return v.slice(0, 800).map(x => clean(x, depth + 1, key)).filter(x => x !== undefined);
  if (typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v).slice(0, 80)) { if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue; const c = clean(v[k], depth + 1, k); if (c !== undefined) o[k] = c; }
    return o;
  }
  return undefined;
}

// Trả { mode, replyText, editType?, ops?, suggestions?, truncated? }
function sanitize(parsed) {
  const o = parsed.obj || {};
  const replyText = String(o.replyText || o.reply || o.answer || '').trim().slice(0, 1800);
  const rawOps = Array.isArray(o.ops) ? o.ops : [];
  if (o.mode === 'edit' || rawOps.length) {
    const ops = [];
    for (const r of rawOps) {
      if (ops.length >= MAX_OPS) break;
      if (!r || typeof r !== 'object' || !OPS.has(String(r.op))) continue;
      const c = clean(r, 0); if (c) ops.push(c);
    }
    if (ops.length) {
      const sug = (Array.isArray(o.suggestions) ? o.suggestions : []).map(x => String(x).trim().slice(0, 70)).filter(Boolean).slice(0, 4);
      return { mode: 'edit', replyText: replyText || 'Đã áp dụng chỉnh sửa.', editType: EDIT_TYPES.has(o.editType) ? o.editType : 'custom', ops, suggestions: sug, truncated: !!parsed.truncated };
    }
  }
  return { mode: 'chat', replyText: replyText || 'Mình chưa hiểu rõ yêu cầu, bạn nói cụ thể hơn giúp mình nhé!' };
}

module.exports = { parseModelJson, sanitize, stripFence, MAX_OPS };
