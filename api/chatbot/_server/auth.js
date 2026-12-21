const { auth, db } = require('./firebase');

function bearer(req) {
  const h = req.headers.authorization || req.headers.Authorization || '';
  const m = /^Bearer (.+)$/i.exec(h);
  return m ? m[1] : null;
}

// Trả về { uid, email, isAdmin }. isAdmin = custom claim role==='admin' HOẶC users/{uid}/role==='admin'.
async function getUser(req) {
  const token = bearer(req);
  if (!token) return null;
  let dec;
  try { dec = await auth().verifyIdToken(token); } catch (e) { return null; }
  let isAdmin = dec.role === 'admin' || dec.admin === true;
  if (!isAdmin) {
    try { isAdmin = (await db().ref('users/' + dec.uid + '/role').once('value')).val() === 'admin'; } catch (e) {}
  }
  return { uid: dec.uid, email: dec.email || '', isAdmin };
}

async function requireAdmin(req, res) {
  const u = await getUser(req);
  if (!u) { res.status(401).json({ error: 'Cần đăng nhập.' }); return null; }
  if (!u.isAdmin) { res.status(403).json({ error: 'Chỉ admin mới được truy cập.' }); return null; }
  return u;
}

module.exports = { getUser, requireAdmin };
