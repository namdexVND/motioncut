// Trang quản lý key: đăng nhập Firebase -> gọi /api/chatbot/keys. Server kiểm tra role admin; trang không chứa dữ liệu nhạy cảm.
const V = '10.12.2', U = 'https://www.gstatic.com/firebasejs/' + V + '/';
const FB = { apiKey: 'AIzaSyDH8UyRIgDcXZyEtT28NfruuAMcpKDd6HU', authDomain: 'motioncut-ebacf.firebaseapp.com', projectId: 'motioncut-ebacf', appId: '1:556855806841:web:9fe3d7a13f9a718d8e3da8' };
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let A, auth, user, keys = [];

async function api(method, path, body) {
  const t = await user.getIdToken();
  const r = await fetch(path, { method, headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || 'Lỗi'); e.status = r.status; throw e; }
  return j;
}
function show(which) { ['login', 'denied', 'app'].forEach(k => $(k).hidden = k !== which); $('status').hidden = which !== 'loading'; }

async function load() {
  show('loading');
  try {
    const d = await api('GET', '/api/chatbot/keys');
    keys = d.keys; $('me').textContent = 'Admin: ' + (d.me.email || d.me.uid);
    render(d); show('app');
  } catch (e) {
    if (e.status === 403) show('denied'); else if (e.status === 401) show('login'); else { show('loading'); $('status').textContent = e.message; }
  }
}
const LIM = [['visitorPerMin', 'Người dùng / phút'], ['visitorPerDay', 'Người dùng / ngày'], ['minGapMs', 'Cách nhau tối thiểu (ms)'], ['globalPerMin', 'Toàn hệ thống / phút'], ['perKeyRpm', 'Mỗi key / phút'], ['maxAttempts', 'Số key thử tối đa / câu']];
function renderKeys(d) {
  $('limForm').innerHTML = LIM.map(([k, t]) => `<label style="width:150px">${t}<input data-lim="${k}" type="number" min="0" value="${esc(d.limits[k])}"></label>`).join('');
  $('model').value = d.model || ''; if ($('editModel')) $('editModel').value = d.editModel || '';
  $('akList').innerHTML = d.apiKeys.length ? d.apiKeys.map(k => `<div class="card k ${k.enabled ? '' : 'off'}"><div style="flex:1"><b>${esc(k.label || 'Key')}</b> <span class="mu">${esc(k.masked)}</span>
    <div class="mu">${k.cooldownUntil ? '⏸ Đang nghỉ đến ' + new Date(k.cooldownUntil).toLocaleTimeString('vi-VN') : '● Sẵn sàng'} · ${k.total || 0} lượt · lỗi liên tiếp: ${k.fails}</div>
    ${k.lastError ? `<div style="color:#d92d20" class="mu">Lỗi gần nhất: ${esc(k.lastError)}</div>` : ''}</div>
    <div class="row">${k.cooldownUntil || k.fails ? `<button class="g" data-akreset="${esc(k.id)}">Cho hồi ngay</button>` : ''}<button class="g" data-akedit="${esc(k.id)}">Sửa</button><button class="d" data-akdel="${esc(k.id)}">Xoá</button></div></div>`).join('') : '<div class="mu">Chưa có API key — chatbot sẽ chỉ trả lời theo từ khoá.</div>';
  window.__ak = d.apiKeys;
}
function render(d) {
  renderKeys(d);
  $('cnt').textContent = d.keys.length;
  $('list').innerHTML = d.keys.length ? d.keys.map(k => `<div class="card k ${k.enabled === false ? 'off' : ''}"><div style="flex:1;min-width:220px">
    <div>${(k.keywords || []).map(w => `<span class="tag">${esc(w)}</span>`).join('')}</div>
    ${k.question ? `<div class="mu">${esc(k.question)}</div>` : ''}<div>${esc(k.answer)}</div></div>
    <div class="row"><button class="g" data-edit="${esc(k.id)}">Sửa</button><button class="d" data-del="${esc(k.id)}">Xoá</button></div></div>`).join('')
    : '<div class="card mu">Chưa có key nào — chatbot đang dùng câu trả lời mặc định.</div>';
  $('un').innerHTML = d.unanswered.length ? d.unanswered.map(u => `<div class="card k"><div style="flex:1"><b>${esc(u.question)}</b> <span class="mu">· ${u.count || 1} lần</span></div>
    <div class="row"><button class="g" data-use="${esc(u.id)}">Tạo câu trả lời</button><button class="d" data-undel="${esc(u.id)}">Bỏ qua</button></div></div>`).join('') : '<div class="card mu">Không có.</div>';
  window.__un = d.unanswered;
}
function fill(k) {
  $('id').value = k.id || ''; $('kw').value = (k.keywords || []).join(', '); $('qs').value = k.question || ''; $('an').value = k.answer || ''; $('en').checked = k.enabled !== false;
  $('formTitle').textContent = k.id ? 'Sửa key' : 'Thêm key mới'; $('cancel').hidden = !k.id; scrollTo({ top: 0, behavior: 'smooth' });
}
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  try {
    if (b.dataset.akreset) { await api('POST', '/api/chatbot/keys', { type: 'resetkey', id: b.dataset.akreset }); load(); }
    else if (b.dataset.akedit) { const k = window.__ak.find(x => x.id === b.dataset.akedit); $('akId').value = k.id; $('akLabel').value = k.label; $('akKey').value = ''; $('akEn').checked = k.enabled; $('akCancel').hidden = false; }
    else if (b.dataset.akdel) { if (confirm('Xoá API key này?')) { await api('DELETE', '/api/chatbot/keys?apikey=' + encodeURIComponent(b.dataset.akdel)); load(); } }
    else if (b.dataset.edit) fill(keys.find(k => k.id === b.dataset.edit));
    else if (b.dataset.del) { if (confirm('Xoá key này?')) { await api('DELETE', '/api/chatbot/keys?id=' + encodeURIComponent(b.dataset.del)); load(); } }
    else if (b.dataset.undel) { await api('DELETE', '/api/chatbot/keys?unanswered=' + encodeURIComponent(b.dataset.undel)); load(); }
    else if (b.dataset.use) { const u = window.__un.find(x => x.id === b.dataset.use); fill({ question: u.question, keywords: [] }); }
  } catch (x) { alert(x.message); }
});
$('save').onclick = async () => {
  $('saveMsg').textContent = 'Đang lưu...';
  try {
    await api('POST', '/api/chatbot/keys', { id: $('id').value || undefined, keywords: $('kw').value, question: $('qs').value, answer: $('an').value, enabled: $('en').checked });
    fill({}); $('saveMsg').textContent = 'Đã lưu.'; load();
  } catch (x) { $('saveMsg').textContent = x.message; }
};
$('cancel').onclick = () => fill({});
function akReset() { $('akId').value = ''; $('akLabel').value = ''; $('akKey').value = ''; $('akEn').checked = true; $('akCancel').hidden = true; }
$('akCancel').onclick = akReset;
$('akSave').onclick = async () => {
  $('akMsg').textContent = 'Đang lưu...';
  try { await api('POST', '/api/chatbot/keys', { type: 'apikey', id: $('akId').value || undefined, label: $('akLabel').value, key: $('akKey').value, enabled: $('akEn').checked }); akReset(); $('akMsg').textContent = 'Đã lưu.'; load(); }
  catch (x) { $('akMsg').textContent = x.message; }
};
$('limSave').onclick = async () => {
  const limits = {}; document.querySelectorAll('[data-lim]').forEach(i => limits[i.dataset.lim] = Number(i.value));
  try { await api('POST', '/api/chatbot/keys', { type: 'limits', limits }); $('limMsg').textContent = 'Đã lưu (áp dụng trong ≤30 giây).'; } catch (x) { $('limMsg').textContent = x.message; }
};
$('modelSave').onclick = async () => { try { await api('POST', '/api/chatbot/keys', { type: 'model', model: $('model').value }); alert('Đã lưu model.'); } catch (x) { alert(x.message); } };

if ($('editModelSave')) $('editModelSave').onclick = async () => { try { await api('POST', '/api/chatbot/keys', { type: 'editmodel', model: $('editModel').value }); alert('Đã lưu model AI Edit.'); } catch (x) { alert(x.message); } };

(async () => {
  try {
    const [app, a] = await Promise.all([import(U + 'firebase-app.js'), import(U + 'firebase-auth.js')]);
    A = a; auth = a.getAuth(app.initializeApp(FB));
    $('goLogin').onclick = () => a.signInWithEmailAndPassword(auth, $('em').value.trim(), $('pw').value).catch(x => alert('Đăng nhập thất bại: ' + (x.code || x.message)));
    $('goGoogle').onclick = () => a.signInWithPopup(auth, new a.GoogleAuthProvider()).catch(x => alert('Đăng nhập thất bại: ' + (x.code || x.message)));
    $('out').onclick = () => a.signOut(auth);
    a.onAuthStateChanged(auth, u => { user = u; if (u) load(); else show('login'); });
  } catch (e) { $('status').textContent = 'Không tải được dịch vụ đăng nhập.'; }
})();
