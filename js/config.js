// =========================================================
// CẤU HÌNH FIREBASE & GIỚI HẠN GÓI MIỄN PHÍ (SPARK - 0Đ)
// =========================================================
// Hướng dẫn: Tạo project miễn phí tại https://console.firebase.google.com
// Vào Project Settings -> Your apps -> Web app -> Copy firebaseConfig dán vào dưới đây.

window.APP_CONFIG = {
  // 1. Cấu hình Firebase (thay các giá trị YOUR_... bằng config dự án của bạn)
  firebase: {
    apiKey: "AIzaSyBu9DcZGxRnmMPK4lQ6TJ0AbEL2XTKmG84",
    authDomain: "english-grammar-basic.firebaseapp.com",
    projectId: "english-grammar-basic",
    storageBucket: "english-grammar-basic.firebasestorage.app",
    messagingSenderId: "706008339927",
    appId: "1:706008339927:web:0d92d9025eb1ee320fa792"
  },

  // 2. Phân quyền Admin gốc dựa theo ID tài khoản (Firebase UID)
  // Sau khi đăng nhập lần đầu, bấm vào mã ID trên góc phải để copy UID và dán vào đây.
  ADMIN_UIDS: [
    // "Dán_Firebase_UID_của_Admin_vào_đây"
  ],

  // (Tùy chọn khởi tạo lần đầu) Email này sẽ tự nhận quyền Admin ở lần đăng nhập đầu tiên
  // để bạn vào lấy UID rồi khóa cứng bằng ADMIN_UIDS + firestore.rules.
  BOOTSTRAP_ADMIN_EMAILS: [
    "nphu63902@gmail.com"
  ],

  // 3. Giới hạn mặc định giữ hệ thống luôn trong gói miễn phí Firebase Spark (0đ)
  // Admin có thể thay đổi trực tiếp trên giao diện Quản trị mà không cần sửa code.
  FREE_TIER_DEFAULTS: {
    maxUsers: 900,         // Tối đa 900 tài khoản (chạm 900 -> chặn đăng ký, báo Hết chỗ)
    maxDailyUsers: 250,    // Tối đa 250 tài khoản khác nhau/ngày (1 tài khoản = 1 lượt/ngày)
    inactiveDays: 3,       // Tự động xóa tài khoản 'user' ngưng hoạt động trên 3 ngày
    maxRoomSize: 60        // Quy mô phòng thi tối đa 60 người/phòng
  }
};
