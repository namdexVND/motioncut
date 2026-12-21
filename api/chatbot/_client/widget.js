// Bong bóng chatbot MotionCut. Gửi câu hỏi tới /api/chatbot và hiển thị câu trả lời.
(function () {
  if (window.__mcChatbot) return; window.__mcChatbot = true;
  var host = document.createElement('div');
  host.id = 'mcChatHost';
  document.documentElement.appendChild(host);
  var root = host.attachShadow({ mode: 'open' });
  root.innerHTML = '<style>' +
    ':host{all:initial}*{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}' +
    '.fab{position:fixed;right:16px;bottom:16px;width:54px;height:54px;border-radius:50%;border:0;background:#10b981;color:#fff;cursor:pointer;box-shadow:0 8px 22px rgba(16,185,129,.4);display:grid;place-items:center;z-index:99990}' +
    '.fab svg{width:26px;height:26px}' +
    '@media(max-width:820px){.fab{bottom:84px}.win{bottom:148px!important}}' +
    '.win{position:fixed;right:16px;bottom:80px;width:340px;max-width:calc(100vw - 24px);height:460px;max-height:calc(100dvh - 160px);background:#fff;color:#14171c;border-radius:18px;box-shadow:0 18px 50px rgba(0,0,0,.28);display:none;flex-direction:column;overflow:hidden;z-index:99991}' +
    '.win.on{display:flex}' +
    '.hd{background:#10b981;color:#fff;padding:12px 14px;font-weight:800;font-size:15px;display:flex;justify-content:space-between;align-items:center}' +
    '.hd button{border:0;background:transparent;color:#fff;font-size:22px;line-height:1;cursor:pointer}' +
    '.log{flex:1;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:8px;background:#f6f8fa}' +
    '.m{max-width:85%;padding:9px 12px;border-radius:14px;font-size:14px;line-height:1.45;white-space:pre-wrap;word-break:break-word}' +
    '.m.bot{background:#fff;border:1px solid #e5e8ec;align-self:flex-start;border-bottom-left-radius:4px}' +
    '.m.me{background:#10b981;color:#fff;align-self:flex-end;border-bottom-right-radius:4px}' +
    '.m.wait{opacity:.6}' +
    'form{display:flex;gap:8px;padding:10px;border-top:1px solid #e5e8ec;background:#fff}' +
    'input{flex:1;height:40px;border:1.5px solid #dfe3e8;border-radius:12px;padding:0 12px;font-size:14px;outline:none;color:#14171c;background:#fff}' +
    'input:focus{border-color:#10b981}' +
    'form button{height:40px;padding:0 14px;border:0;border-radius:12px;background:#10b981;color:#fff;font-weight:700;cursor:pointer}' +
    'form button:disabled{opacity:.6}.hp{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}' +
    '</style>' +
    '<button class="fab" aria-label="Trò chuyện với trợ lý"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/></svg></button>' +
    '<div class="win" role="dialog" aria-label="Trợ lý MotionCut"><div class="hd"><span>Trợ lý MotionCut</span><button type="button" class="x" aria-label="Đóng">×</button></div>' +
    '<div class="log"></div><form><input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true"><input class="q" type="text" maxlength="300" placeholder="Nhập câu hỏi..." autocomplete="off"><button type="submit">Gửi</button></form></div>';

  var wait = 0, hist = [], lastQ = '', lastAt = 0;
  function cool(sec) { send.disabled = true; var t = setInterval(function () { sec--; send.textContent = sec > 0 ? sec + 's' : 'Gửi'; if (sec <= 0) { clearInterval(t); send.disabled = false; } }, 1000); send.textContent = sec + 's'; }
  var fab = root.querySelector('.fab'), win = root.querySelector('.win'), log = root.querySelector('.log'),
      form = root.querySelector('form'), input = root.querySelector('input.q'), hp = root.querySelector('input.hp'), send = root.querySelector('form button');
  function add(text, cls) { var d = document.createElement('div'); d.className = 'm ' + cls; d.textContent = text; log.appendChild(d); log.scrollTop = log.scrollHeight; return d; }
  function toggle(on) { win.classList.toggle('on', on); if (on) { if (!log.children.length) add('Xin chào! Bạn cần hỗ trợ gì về MotionCut?', 'bot'); setTimeout(function () { input.focus(); }, 50); } }
  fab.onclick = function () { toggle(!win.classList.contains('on')); };
  root.querySelector('.x').onclick = function () { toggle(false); };
  // không để phím tắt của trình chỉnh sửa bắt phím khi đang gõ chat
  ['keydown', 'keyup', 'keypress'].forEach(function (t) { host.addEventListener(t, function (e) { e.stopPropagation(); }); });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var q = input.value.trim(); if (!q || send.disabled) return;
    if (q === lastQ && Date.now() - lastAt < 10000) return;       // chặn gửi trùng liên tục
    lastQ = q; lastAt = Date.now(); input.value = ''; add(q, 'me'); send.disabled = true;
    var w = add('Đang trả lời...', 'bot wait');
    fetch('/api/chatbot', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: q, history: hist.slice(-6), website: hp.value }) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) { w.className = 'm bot'; if (x.j && x.j.retryAfter) wait = Math.min(120, x.j.retryAfter); w.textContent = x.ok ? x.j.answer : (x.j.error || 'Có lỗi xảy ra.'); if (x.ok && !x.j.retryAfter) { hist.push({ role: 'user', text: q }, { role: 'model', text: x.j.answer }); } })
      .catch(function () { w.className = 'm bot'; w.textContent = 'Không kết nối được máy chủ. Hãy thử lại.'; })
      .then(function () { var s = wait || 2; wait = 0; cool(s); log.scrollTop = log.scrollHeight; input.focus(); });
  });
})();
