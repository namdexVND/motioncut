# Chatbot MotionCut

Luồng: người dùng gõ câu hỏi → `api/chatbot/_client/widget.js` → `POST /api/chatbot` → `api/chatbot/_server/engine.js`
đọc `chatbot/keys` trong Firebase Realtime Database (Firebase Admin SDK) → trả câu trả lời về bong bóng chat.

## Cấu hình Vercel
1. Settings → Environment Variables → thêm `FIREBASE_ADMINSDK` (hoặc đặt tên `firebase-adminsdk`)
   = nội dung file service-account JSON (dán nguyên JSON, hoặc base64 của nó).
2. (tuỳ chọn) `FIREBASE_DATABASE_URL` nếu khác mặc định `motioncut-ebacf-default-rtdb...`.
3. Firebase Console → Realtime Database → Rules: dán `database.rules.json` (khoá hết client; Admin SDK vẫn truy cập được).

## Admin
- Trang quản lý key: `/admin/keys` — server chỉ trả dữ liệu khi token có role admin
  (custom claim `role: "admin"` hoặc `users/<uid>/role = "admin"` trong Realtime Database).
- Cấp admin: `FIREBASE_ADMINSDK='<json>' node api/chatbot/_server/set-admin.js email@domain.com`, rồi đăng nhập lại.

## Cấu trúc
- `api/chatbot/index.js` (/api/chatbot), `api/chatbot/keys.js` (/api/chatbot/keys, admin) — Vercel functions
- `api/chatbot/_server/*` — firebase, auth, engine, text, defaults
- `api/chatbot/_client/*` (phục vụ qua `api/chatbot/asset.js`, đường dẫn /chatbot/widget.js, /chatbot/keys.js, /admin/keys) — widget bong bóng chat, trang admin

## Gemini
Key Gemini lưu trong Firebase (`chatbot/apiKeys`), thêm/sửa/xoá tại `/admin/keys` (chỉ admin; key không bao giờ trả về trình duyệt, chỉ hiện 4 ký tự cuối).
Có nhiều key thì server thử lần lượt (xoay vòng khi key hết hạn mức). Dự phòng: biến môi trường `GEMINI_API_KEY`. Model đổi tại trang admin hoặc `GEMINI_MODEL`.
Gemini dùng các key/câu trả lời trong `chatbot/keys` làm kiến thức; nếu Gemini lỗi hoặc chưa có key thì chatbot quay về khớp từ khoá.

## Chống spam & bảo vệ key (model mặc định: gemini-3.5-flash-lite)
- Mỗi người dùng (IP băm SHA-256): tối đa 6 câu/phút, 80 câu/ngày, cách nhau ≥1,2s; toàn hệ thống 100 câu/phút. Vượt → HTTP 429 + `Retry-After`; widget tự khoá nút Gửi đếm ngược.
- Ô ẩn honeypot, giới hạn 300 ký tự, chặn gửi trùng, cache câu giống hệt 10 phút, câu khớp gần tuyệt đối với câu mẫu trả luôn không tốn Gemini.
- Bể key: chọn key ít dùng nhất, mỗi key ≤10 lượt/phút; lỗi 429 → key nghỉ 60s→2p→4p…≤1h (theo `retryDelay` của Google nếu có; hết hạn mức ngày → 6h); key sai/bị khoá → nghỉ 1–24h; lỗi 5xx liên tiếp → nghỉ ngắn. Tự hồi khi hết giờ, hoặc bấm "Cho hồi ngay" ở trang admin.
- Mỗi câu thử tối đa 3 key khác nhau (backoff + jitter, timeout 8s). Hết key khoẻ → báo "đang đông khách" hoặc trả lời theo từ khoá, không gọi Gemini nữa.
- Mọi số trên chỉnh được ở `/admin/keys` mục "Chống spam & hạn mức". Biến `CHATBOT_SALT` (tuỳ chọn) để băm IP.
