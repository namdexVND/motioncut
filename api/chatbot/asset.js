// Phục vụ file giao diện nằm trong api/chatbot/_client/ (widget, trang admin). Chỉ các tên trong danh sách trắng.
// Đường dẫn công khai (xem vercel.json): /chatbot/widget.js, /chatbot/keys.js, /admin/keys
const fs = require('fs');
const path = require('path');

const FILES = {
  'widget.js': 'application/javascript; charset=utf-8',
  'keys.js': 'application/javascript; charset=utf-8',
  'keys.html': 'text/html; charset=utf-8',
};
const cache = {};

module.exports = (req, res) => {
  const f = String((req.query && req.query.f) || '');
  if (!Object.prototype.hasOwnProperty.call(FILES, f)) return res.status(404).send('Not found');
  try {
    if (!cache[f]) cache[f] = fs.readFileSync(path.join(__dirname, '_client', f));
    res.setHeader('Content-Type', FILES[f]);
    res.setHeader('Cache-Control', f === 'keys.html' ? 'no-store' : 'public, max-age=300, s-maxage=300');
    if (f === 'keys.html') res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    return res.status(200).send(cache[f]);
  } catch (e) { return res.status(500).send('Error'); }
};
