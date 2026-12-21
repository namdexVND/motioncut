// Câu trả lời mặc định khi Firebase chưa có dữ liệu (admin có thể tạo/ghi đè trong trang quản lý).
module.exports = [
  { id: 'dn', keywords: ['dang nhap', 'dang ky', 'tao tai khoan', 'login'], question: 'Làm sao đăng nhập / đăng ký?', answer: 'Bấm biểu tượng người dùng ở góc trên, chọn Đăng nhập hoặc Tạo tài khoản bằng email / Google.' },
  { id: 'mk', keywords: ['quen mat khau', 'doi mat khau', 'reset mat khau'], question: 'Quên mật khẩu thì sao?', answer: 'Ở màn hình đăng nhập, nhập email rồi bấm "Quên mật khẩu?" — hệ thống sẽ gửi email đặt lại (nhớ xem cả mục Spam).' },
  { id: 'xuat', keywords: ['xuat video', 'export', 'render', 'luu video'], question: 'Xuất video như thế nào?', answer: 'Trong trình chỉnh sửa, bấm nút Xuất (Export), chọn độ phân giải rồi chờ xuất xong. Giữ màn hình sáng trong lúc xuất.' },
  { id: 'phim-tat', keywords: ['phim tat', 'shortcut', 'ban phim'], question: 'Phím tắt?', answer: 'Mở mục Phím tắt trong trình chỉnh sửa để xem và đổi tổ hợp phím theo ý bạn.' },
  { id: 'cai-dat', keywords: ['cai dat', 'cai app', 'pwa', 'install'], question: 'Cài MotionCut lên máy?', answer: 'Bấm "Cài MotionCut" trên thanh thông báo (hoặc menu trình duyệt → Thêm vào màn hình chính) để dùng toàn màn hình, nhanh hơn.' },
  { id: 'chao', keywords: ['xin chao', 'chao', 'hello', 'hi'], question: 'Xin chào', answer: 'Xin chào! Mình là trợ lý MotionCut. Bạn cần hỗ trợ gì?' },
];
