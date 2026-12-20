// Chuẩn hoá tiếng Việt: bỏ dấu, hạ chữ thường, tách từ.
function normalize(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
const STOP = new Set(['la', 'va', 'cua', 'cho', 'toi', 'minh', 'ban', 'the', 'nao', 'sao', 'co', 'khong', 'duoc', 'nhu', 'a', 'oi', 'vay', 'thi', 'de', 'o', 'tren', 'trong', 'mot', 'cac', 'nhung', 'hay', 'giup', 'muon', 'can', 'lam', 'gi']);
function tokens(s) { return normalize(s).split(' ').filter(t => t && !STOP.has(t)); }
module.exports = { normalize, tokens };
