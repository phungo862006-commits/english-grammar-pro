# 📘 English Grammar Basic — Hướng dẫn cài đặt Firebase & HTTPS miễn phí (0đ)

Dự án đã được cấu hình sẵn để chạy hoàn toàn trên gói **Firebase Spark (Miễn phí — không cần thẻ thanh toán)**:
- **Phân quyền 3 cấp theo ID tài khoản** (`Account ID` / `Firebase UID`): `admin`, `manager`, `user`.
- **Giới hạn an toàn miễn phí:** Tối đa **900 tài khoản** (hết chỗ chặn đăng ký), tối đa **250 tài khoản khác nhau/ngày** (1 tài khoản = 1 lượt/ngày, miễn trừ Admin & Manager).
- **Tự động xóa tài khoản quá 3 ngày không hoạt động** (chỉ áp dụng cho `user`, Admin có thể đổi số ngày ngay trên web).
- **Single-Session + Device Lock** (1 máy = 1 tài khoản, có nút mở khóa cho Admin).
- **Phòng thi 40–60 người** kèm chống gian lận toàn màn hình, tự thu bài sau 3 lỗi.

---

## Bước 1: Tạo Project Firebase miễn phí (3 phút)
1. Vào [https://console.firebase.google.com](https://console.firebase.google.com) → **Create a project** (giữ nguyên gói **Spark - Free**).
2. Vào **Authentication → Sign-in method** và bật 2 phương thức:
   - **Google** (đăng nhập Gmail)
   - **Email/Password** (đăng ký trực tiếp trên web)
3. Vào **Firestore Database → Create database** → chọn vùng gần Việt Nam (`asia-southeast1` Singapore) → chọn **Start in production mode**.
4. Mở tab **Rules** trong Firestore Database → copy toàn bộ nội dung file `firestore.rules` trong thư mục dự án dán vào → bấm **Publish**.

## Bước 2: Gắn cấu hình Firebase & Cấp quyền Admin gốc theo ID
1. Vào **Project Settings** (biểu tượng bánh răng) → mục **Your apps** → chọn biểu tượng Web `</>` → đặt tên app → copy đoạn `firebaseConfig`.
2. Mở file `js/config.js`:
   - Dán thông số `firebaseConfig` thay cho các dòng `YOUR_...`.
   - Thêm email của bạn vào mảng `BOOTSTRAP_ADMIN_EMAILS` để nhận quyền Admin ở lần đăng nhập đầu tiên.
3. Sau khi đăng nhập lần đầu, bấm vào nhãn **ID: EGB-XXXXXX** ở góc trên bên phải để chép **Firebase UID** của bạn → dán vào mảng `ADMIN_UIDS` trong `js/config.js` (và có thể xóa email ở `BOOTSTRAP_ADMIN_EMAILS`).
4. Từ lúc này, bạn vào mục **🛡️ Quản trị (Admin)** để cấp quyền `manager` hoặc `admin` cho người khác trực tiếp bằng **Account ID (`EGB-XXXXXX`)** hoặc **UID**.

## Bước 3: Đưa lên mạng chạy `https://` miễn phí
### Cách 1 (Khuyên dùng — Băng thông không giới hạn): Cloudflare Pages
1. Tạo 1 repository trên GitHub và đẩy toàn bộ thư mục `english-grammar-pro` lên.
2. Vào [https://dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages → Create → Pages → Connect to Git** → chọn repo vừa tạo → bấm **Deploy** (không cần lệnh build).
3. Lấy tên miền `https://ten-web.pages.dev` vừa cấp → quay lại **Firebase Console → Authentication → Settings → Authorized domains → Add domain** và dán tên miền đó vào (để đăng nhập Google hoạt động).

### Cách 2: Firebase Hosting
Chạy 3 lệnh trong thư mục dự án:
```bash
npm install -g firebase-tools
firebase login
firebase init hosting   # chọn project vừa tạo, public directory là "."
firebase deploy --only hosting,firestore:rules
```

## Bước 4 (Tùy chọn): Bật dọn tài khoản quá 3 ngày tự động lúc 0h mỗi đêm (0đ)
- Trên web, tài khoản `user` quá 3 ngày không hoạt động đã tự bị xóa khi đăng nhập lại hoặc khi Admin bấm **🧹 Dọn TK quá hạn**.
- Nếu muốn xóa ngầm tự động cả trong **Firebase Auth** lúc 0h mỗi đêm:
  1. Vào **Firebase Console → Project Settings → Service accounts → Generate new private key** (tải file JSON).
  2. Trên GitHub repo → **Settings → Secrets and variables → Actions → New repository secret** → đặt tên `FIREBASE_SERVICE_ACCOUNT` và dán nội dung file JSON vào.
  3. File `.github/workflows/cleanup-inactive.yml` đã có sẵn và sẽ tự chạy miễn phí mỗi đêm!
