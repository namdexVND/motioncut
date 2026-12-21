# Chatbot MotionCut + AI Edit (Bông)

## AI Edit — Bông sửa trực tiếp project
- Nhắn lệnh như "làm ảnh giật theo beat", "thêm chữ NIGHT DRIVE ở giữa", "đổi chữ sang màu đỏ" → Bông trả kịch bản (ops) và **áp dụng thẳng vào project đang mở**. Nút **↩ Hoàn tác** (hoặc Ctrl+Z) quay về như cũ bằng 1 bước.
- Nút 📎 (hoặc kéo thả / dán) đính kèm tối đa 5 file/tin: **ảnh** (AI nhìn được), **video** (lấy khung hình), **nhạc** (tự tìm beat/BPM/cao trào), **.lrc/.srt/.vtt** (tự dựng lyric), **.txt/.json**, **PDF ≤1.2MB**. Khi AI edit, file gốc được đưa vào timeline.
- **File project**: đính kèm `.mc` (hoặc `.zip` chứa project) → Bông tự lưu project đang mở rồi mở file đó để edit. `.zip` ảnh/nhạc/lời → tự giải nén thành các file đính kèm (tối đa 5).
- **Vẽ**: nhờ "vẽ con mèo / ngôi nhà / logo…" → AI vẽ bằng vector (SVG path → layer vector Bezier của MotionCut, mỗi bộ phận 1 layer, có hiệu ứng hiện dần), sau đó animate được từng bộ phận.
- **Mascot**: đổi động tác không còn bị chớp/biến mất (video mới chỉ thay khi đã vẽ xong khung đầu; nạp sẵn hiệu ứng kế tiếp).
- Muốn đổi cách AI edit: sửa `Huong_Dan_AI_Edit_MotionCut.txt` (giữa 2 dòng BẮT ĐẦU/HẾT PROMPT) → `node api/chatbot/_server/build-prompt.js` → deploy.
- Trang `/admin/keys` có thêm ô "Model cho AI Edit" (nên dùng model mạnh hơn model chat). AI Edit gọi tối đa 60s (`vercel.json` → maxDuration).
- Code phía trình duyệt nằm trong `index.html`: script `mcBongApi` (bộ thực thi ops, beat, lyric) và `mcChatScript` (khung chat + đính kèm).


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
