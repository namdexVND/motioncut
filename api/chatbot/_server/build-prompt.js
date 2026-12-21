// Tạo prompt.js từ Huong_Dan_AI_Edit_MotionCut.txt (phần giữa === BẮT ĐẦU PROMPT === và === HẾT PROMPT ===).
// Chạy:  node api/chatbot/_server/build-prompt.js
const fs = require('fs'), path = require('path');
const src = path.join(__dirname, '..', '..', '..', 'Huong_Dan_AI_Edit_MotionCut.txt');
const txt = fs.readFileSync(src, 'utf8');
const ma = /^=== BẮT ĐẦU PROMPT ===\s*$/m.exec(txt), mb = /^=== HẾT PROMPT ===\s*$/m.exec(txt);
const a = ma ? ma.index : -1, b = mb ? mb.index : -1;
if (a < 0 || b < 0 || b < a) { console.error('Không thấy hai dòng đánh dấu BẮT ĐẦU / HẾT PROMPT trong file hướng dẫn.'); process.exit(1); }
const body = txt.slice(a + ma[0].length, b).trim();
fs.writeFileSync(path.join(__dirname, 'prompt.js'),
  '// TỰ SINH từ Huong_Dan_AI_Edit_MotionCut.txt bằng build-prompt.js — đừng sửa tay.\nmodule.exports = ' + JSON.stringify(body) + ';\n');
console.log('Đã ghi prompt.js (' + body.length + ' ký tự).');
