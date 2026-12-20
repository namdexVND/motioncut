// Khởi tạo Firebase Admin SDK từ biến môi trường Vercel.
// Chấp nhận tên biến: FIREBASE_ADMINSDK, firebase-adminsdk, FIREBASE_SERVICE_ACCOUNT, FIREBASE_ADMIN_SDK
// Giá trị: nội dung file service-account JSON (dạng text) hoặc đã mã hoá base64.
const admin = require('firebase-admin');

const ENV_NAMES = ['FIREBASE_ADMINSDK', 'firebase-adminsdk', 'FIREBASE_SERVICE_ACCOUNT', 'FIREBASE_ADMIN_SDK'];
const DEFAULT_DB_URL = 'https://motioncut-ebacf-default-rtdb.asia-southeast1.firebasedatabase.app';

function readServiceAccount() {
  let raw = '';
  for (const n of ENV_NAMES) { if (process.env[n]) { raw = process.env[n]; break; } }
  if (!raw) throw new Error('Thiếu biến môi trường firebase-adminsdk (FIREBASE_ADMINSDK).');
  raw = raw.trim();
  if (raw[0] !== '{') raw = Buffer.from(raw, 'base64').toString('utf8');
  const sa = JSON.parse(raw);
  if (sa.private_key) sa.private_key = sa.private_key.replace(/\\n/g, '\n');
  return sa;
}

function getApp() {
  if (admin.apps.length) return admin.app();
  return admin.initializeApp({
    credential: admin.credential.cert(readServiceAccount()),
    databaseURL: process.env.FIREBASE_DATABASE_URL || DEFAULT_DB_URL,
  });
}

module.exports = {
  admin,
  db: () => getApp() && admin.database(),
  auth: () => getApp() && admin.auth(),
};
