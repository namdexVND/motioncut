// Cấp quyền admin: FIREBASE_ADMINSDK='...json...' node api/chatbot/_server/set-admin.js email@example.com
const { auth, db } = require('./firebase');
(async () => {
  const email = process.argv[2];
  if (!email) { console.error('Dùng: node api/chatbot/_server/set-admin.js <email>'); process.exit(1); }
  const u = await auth().getUserByEmail(email);
  await auth().setCustomUserClaims(u.uid, { ...(u.customClaims || {}), role: 'admin' });
  await db().ref('users/' + u.uid).update({ role: 'admin', email });
  console.log('Đã cấp admin cho', email, '(uid ' + u.uid + '). Đăng nhập lại để có hiệu lực.');
  process.exit(0);
})().catch(e => { console.error(e.message); process.exit(1); });
