// =========================================================
// AUTH-GUARD.JS — ĐĂNG NHẬP (GMAIL / WEB), MÃ ID RIÊNG PHÂN QUYỀN,
// SINGLE-SESSION, DEVICE LOCK, GIỚI HẠN 900 TK / 250 NGƯỜI/NGÀY & TỰ XÓA > 3 NGÀY
// =========================================================

window.PlatformAuth = (() => {
  const DEVICE_ID_KEY = "egb_device_id_v1";
  const SESSION_ID_KEY = "egb_session_id_v1";

  let currentUser = null;        // Firebase Auth User
  let currentProfile = null;     // Firestore users/{uid} document
  let offlineDemoMode = false;
  let sessionUnsub = null;
  let authInitialized = false;

  function getTodayKey() {
    const d = new Date();
    const pad = n => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  // Sinh mã Account ID dễ đọc & duy nhất từ Firebase UID (vd: EGB-7A9C2F)
  function generateAccountIdFromUid(uid) {
    let hash = 2166136261;
    const s = String(uid || "");
    for (let i = 0; i < s.length; i++) {
      hash ^= s.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const hex = (hash >>> 0).toString(16).toUpperCase().padStart(8, "0").slice(0, 6);
    return `EGB-${hex}`;
  }

  function getOrCreateDeviceId() {
    let id = window.SafeStorage?.get(DEVICE_ID_KEY, "");
    if (!id) {
      const rand = (window.crypto && crypto.randomUUID)
        ? crypto.randomUUID()
        : ("dev_" + Date.now() + "_" + Math.random().toString(36).slice(2, 10));
      id = "dev_" + rand.replace(/[^a-zA-Z0-9]/g, "").slice(0, 24);
      window.SafeStorage?.set(DEVICE_ID_KEY, id);
    }
    return id;
  }

  function createSessionId() {
    const sid = "ses_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 10);
    window.SafeStorage?.set(SESSION_ID_KEY, sid);
    return sid;
  }

  function isBootstrapAdmin(uid, email) {
    const adminUids = window.APP_CONFIG?.ADMIN_UIDS || [];
    const adminEmails = (window.APP_CONFIG?.BOOTSTRAP_ADMIN_EMAILS || []).map(e => String(e).toLowerCase().trim());
    if (adminUids.includes(uid)) return true;
    if (email && adminEmails.includes(String(email).toLowerCase().trim())) return true;
    return false;
  }

  function setAuthMessage(type, msg) {
    const el = document.getElementById("auth-status-banner");
    if (!el) return;
    if (!msg) {
      el.classList.add("hidden");
      return;
    }
    el.className = "status-banner " + type;
    el.textContent = msg;
    el.classList.remove("hidden");
  }

  function switchAuthTab(tab) {
    const isLogin = tab === "login";
    document.getElementById("auth-tab-login")?.classList.toggle("active", isLogin);
    document.getElementById("auth-tab-register")?.classList.toggle("active", !isLogin);
    document.getElementById("auth-register-name-wrap")?.classList.toggle("hidden", isLogin);
    const submitBtn = document.getElementById("auth-submit-btn");
    if (submitBtn) {
      submitBtn.textContent = isLogin ? "🔐 Đăng nhập" : "✨ Đăng ký tài khoản mới";
      submitBtn.dataset.mode = tab;
    }
    setAuthMessage("", "");
  }

  async function refreshPublicQuotaStrip() {
    const strip = document.getElementById("auth-quota-strip");
    if (!strip || !window.FB?.isConfigured) return;
    try {
      const defaults = window.APP_CONFIG.FREE_TIER_DEFAULTS;
      const cfgSnap = await window.FB.getDoc(window.FB.doc(window.FB.db, "system", "config"));
      const cfg = cfgSnap.exists() ? cfgSnap.data() : defaults;
      const maxU = cfg.maxUsers ?? defaults.maxUsers;
      const curU = cfg.currentUsers ?? 0;
      const maxD = cfg.maxDailyUsers ?? defaults.maxDailyUsers;
      const inact = cfg.inactiveDays ?? defaults.inactiveDays;

      const todaySnap = await window.FB.getDoc(window.FB.doc(window.FB.db, "system", "daily_" + getTodayKey()));
      const curD = todaySnap.exists() ? (todaySnap.data().count || 0) : 0;

      strip.innerHTML = `
        <span>👥 Tài khoản: <strong>${curU}/${maxU}</strong></span>
        <span>📅 Hôm nay: <strong>${curD}/${maxD}</strong></span>
        <span>⏳ Tự xóa nếu nghỉ &gt; <strong>${inact} ngày</strong></span>
      `;
      strip.classList.remove("hidden");
    } catch (_) {
      // Nếu rules chưa cho đọc public trước khi đăng nhập, ẩn thanh gọn gàng
      strip.classList.add("hidden");
    }
  }

  function showAuthGate() {
    document.getElementById("app-shell")?.classList.add("hidden");
    document.getElementById("auth-gate")?.classList.remove("hidden");
    const cfgWarn = document.getElementById("firebase-unconfigured-note");
    if (cfgWarn) cfgWarn.classList.toggle("hidden", Boolean(window.FB?.isConfigured));
    refreshPublicQuotaStrip();
  }

  function showAppShell() {
    document.getElementById("auth-gate")?.classList.add("hidden");
    document.getElementById("app-shell")?.classList.remove("hidden");
    applyRoleUI();
    if (typeof window.goHome === "function") window.goHome();
  }

  function enterOfflineDemoMode() {
    offlineDemoMode = true;
    currentUser = null;
    currentProfile = {
      uid: "offline_demo",
      accountId: "OFFLINE",
      displayName: window.getUserName ? (window.getUserName() || "Chế độ Offline") : "Chế độ Offline",
      email: "",
      role: "user"
    };
    showAppShell();
    if (typeof window.showToast === "function") {
      window.showToast("🧪 Đang chạy chế độ Offline (chưa kết nối Firebase).", "info");
    }
  }

  function stopSessionListener() {
    if (sessionUnsub) {
      sessionUnsub();
      sessionUnsub = null;
    }
  }

  // Lắng nghe Single-Session theo thời gian thực: nếu có thiết bị khác đăng nhập cùng tài khoản -> tự đăng xuất máy cũ
  function startSingleSessionWatcher(uid, mySessionId) {
    stopSessionListener();
    if (!window.FB?.db) return;
    sessionUnsub = window.FB.onSnapshot(window.FB.doc(window.FB.db, "users", uid), snap => {
      if (!snap.exists()) {
        forceSignOut("Tài khoản của bạn đã bị xóa bởi Quản trị viên hoặc hết hạn không hoạt động.");
        return;
      }
      const data = snap.data();
      if (data.disabled) {
        forceSignOut("Tài khoản của bạn đã bị tạm khóa bởi Quản trị viên.");
        return;
      }
      if (data.sessionId && data.sessionId !== mySessionId) {
        forceSignOut("⚠️ Tài khoản vừa đăng nhập trên thiết bị khác. Phiên trên máy này đã tự đăng xuất!");
        return;
      }
      // Cập nhật quyền trực tiếp nếu Admin vừa thay đổi role theo ID
      if (currentProfile && data.role && data.role !== currentProfile.role) {
        currentProfile.role = data.role;
        applyRoleUI();
        if (typeof window.showToast === "function") {
          window.showToast(`🔄 Quyền tài khoản của bạn đã được cập nhật thành: ${getRoleLabel(data.role)}`, "info");
        }
      }
    });
  }

  async function forceSignOut(reasonMsg) {
    stopSessionListener();
    if (window.ExamRoom && window.ExamRoom.isTakingExam()) {
      window.ExamRoom.forceAbortExam();
    }
    currentUser = null;
    currentProfile = null;
    offlineDemoMode = false;
    if (window.FB?.auth) {
      try { await window.FB.signOut(window.FB.auth); } catch (_) {}
    }
    showAuthGate();
    if (reasonMsg) setAuthMessage("err", reasonMsg);
  }

  // Xác thực toàn bộ quy tắc khi user đăng nhập:
  // 1) Kiểm tra hết hạn > 3 ngày (tự xóa)
  // 2) Kiểm tra Device Lock (1 máy = 1 tài khoản)
  // 3) Kiểm tra Giới hạn 900 tài khoản (nếu đăng ký mới)
  // 4) Kiểm tra Giới hạn 250 người/ngày (1 tài khoản = 1 lượt/ngày, trừ Admin/Manager)
  // 5) Cấp Single-Session ID mới
  async function verifyAndBindAccount(fbUser, pendingDisplayName = "") {
    const { db, doc, getDoc, setDoc, deleteDoc, runTransaction, serverTimestamp, increment, deleteUser, signOut, auth } = window.FB;
    const defaults = window.APP_CONFIG.FREE_TIER_DEFAULTS;
    const uid = fbUser.uid;
    const email = fbUser.email || "";
    const accountId = generateAccountIdFromUid(uid);
    const deviceId = getOrCreateDeviceId();
    const todayKey = getTodayKey();
    const nowMs = Date.now();
    const newSessionId = createSessionId();

    // Đọc cấu hình hệ thống (tự tạo mặc định nếu chưa có)
    const cfgRef = doc(db, "system", "config");
    let cfgSnap = await getDoc(cfgRef);
    let sysCfg = cfgSnap.exists() ? cfgSnap.data() : { ...defaults, currentUsers: 0 };
    const maxUsers = Number(sysCfg.maxUsers ?? defaults.maxUsers);
    const maxDailyUsers = Number(sysCfg.maxDailyUsers ?? defaults.maxDailyUsers);
    const inactiveDays = Number(sysCfg.inactiveDays ?? defaults.inactiveDays);

    const userRef = doc(db, "users", uid);
    const userSnap = await getDoc(userRef);
    const isNewUser = !userSnap.exists();
    const existingData = isNewUser ? null : userSnap.data();

    const isRootAdmin = isBootstrapAdmin(uid, email);
    let effectiveRole = isRootAdmin ? "admin" : (existingData?.role || "user");

    // Nếu tài khoản bị Admin khóa
    if (existingData && existingData.disabled && !isRootAdmin) {
      await signOut(auth);
      throw new Error("Tài khoản này đang bị tạm khóa. Vui lòng liên hệ Quản trị viên.");
    }

    // 1. Kiểm tra tự động xóa nếu tài khoản 'user' ngưng hoạt động > inactiveDays (mặc định 3 ngày)
    if (!isNewUser && effectiveRole === "user" && existingData.lastActiveMs) {
      const inactiveMs = nowMs - Number(existingData.lastActiveMs);
      if (inactiveMs > inactiveDays * 24 * 60 * 60 * 1000) {
        try {
          if (existingData.deviceId) {
            await deleteDoc(doc(db, "deviceLocks", existingData.deviceId)).catch(() => {});
          }
          await deleteDoc(userRef);
          await setDoc(cfgRef, { currentUsers: increment(-1) }, { merge: true }).catch(() => {});
          await deleteUser(fbUser).catch(() => {});
        } catch (_) {}
        await signOut(auth).catch(() => {});
        throw new Error(`⏳ Tài khoản ${existingData.accountId || accountId} đã tự động bị xóa do ngưng hoạt động trên ${inactiveDays} ngày. Bạn có thể đăng ký mới nếu hệ thống còn chỗ.`);
      }
    }

    // 2. Kiểm tra Device Lock: mỗi thiết bị chỉ được đăng nhập đúng 1 tài khoản (trừ Admin gốc)
    const lockRef = doc(db, "deviceLocks", deviceId);
    const lockSnap = await getDoc(lockRef);
    if (lockSnap.exists()) {
      const lockData = lockSnap.data();
      if (lockData.uid && lockData.uid !== uid && !isRootAdmin) {
        await signOut(auth);
        throw new Error(`🔒 Thiết bị này đã được gắn cố định với tài khoản ${lockData.accountId || lockData.uid}. Mỗi máy chỉ được đăng nhập đúng 1 tài khoản (liên hệ Admin để mở khóa thiết bị).`);
      }
    }

    // 3. Nếu là tài khoản mới -> Kiểm tra giới hạn 900 tài khoản bằng Transaction
    if (isNewUser) {
      if (!isRootAdmin) {
        if (sysCfg.allowRegistrations === false) {
          await deleteUser(fbUser).catch(() => {});
          await signOut(auth).catch(() => {});
          throw new Error("🚫 Hệ thống hiện đang tạm đóng đăng ký tài khoản mới.");
        }
        try {
          await runTransaction(db, async tx => {
            const snap = await tx.get(cfgRef);
            const data = snap.exists() ? snap.data() : { ...defaults, currentUsers: 0 };
            const cur = Number(data.currentUsers || 0);
            const cap = Number(data.maxUsers ?? defaults.maxUsers);
            if (cur >= cap) {
              throw new Error("SLOT_FULL");
            }
            tx.set(cfgRef, {
              maxUsers: cap,
              maxDailyUsers: Number(data.maxDailyUsers ?? defaults.maxDailyUsers),
              inactiveDays: Number(data.inactiveDays ?? defaults.inactiveDays),
              allowRegistrations: data.allowRegistrations !== false,
              currentUsers: cur + 1
            }, { merge: true });
          });
        } catch (txErr) {
          await deleteUser(fbUser).catch(() => {});
          await signOut(auth).catch(() => {});
          if (txErr.message === "SLOT_FULL") {
            throw new Error(`🚫 Hệ thống đã hết chỗ đăng ký mới (${maxUsers}/${maxUsers} tài khoản miễn phí). Vui lòng quay lại sau!`);
          }
          throw txErr;
        }
      } else {
        // Admin gốc khởi tạo system/config nếu chưa có
        await setDoc(cfgRef, {
          maxUsers,
          maxDailyUsers,
          inactiveDays,
          allowRegistrations: true,
          currentUsers: increment(1)
        }, { merge: true });
      }
    }

    // 4. Kiểm tra giới hạn 250 tài khoản khác nhau / ngày (1 tài khoản = 1 lượt/ngày, miễn trừ Admin & Manager)
    const isExemptFromDailyCap = (effectiveRole === "admin" || effectiveRole === "manager");
    const alreadyCountedToday = Boolean(existingData && existingData.lastActiveDate === todayKey);

    if (!isExemptFromDailyCap && !alreadyCountedToday) {
      const dailyRef = doc(db, "system", "daily_" + todayKey);
      try {
        await runTransaction(db, async tx => {
          const dSnap = await tx.get(dailyRef);
          const curCount = dSnap.exists() ? Number(dSnap.data().count || 0) : 0;
          if (curCount >= maxDailyUsers) {
            throw new Error("DAILY_FULL");
          }
          tx.set(dailyRef, { date: todayKey, count: curCount + 1, updatedAt: serverTimestamp() }, { merge: true });
        });
      } catch (dErr) {
        await signOut(auth).catch(() => {});
        if (dErr.message === "DAILY_FULL") {
          throw new Error(`🚫 Hôm nay hệ thống đã hết chỗ miễn phí (${maxDailyUsers}/${maxDailyUsers} người dùng). Vui lòng quay lại vào ngày mai!`);
        }
        throw dErr;
      }
    }

    // 5. Lưu / Cập nhật hồ sơ người dùng (khóa theo UID) & Device Lock
    const displayName = window.sanitizeText
      ? window.sanitizeText(pendingDisplayName || existingData?.displayName || fbUser.displayName || email.split("@")[0] || "Học viên", 40)
      : (pendingDisplayName || existingData?.displayName || fbUser.displayName || "Học viên");

    const profilePayload = {
      uid,
      accountId: existingData?.accountId || accountId,
      email,
      displayName,
      role: effectiveRole,
      deviceId,
      sessionId: newSessionId,
      lastActiveDate: todayKey,
      lastActiveMs: nowMs,
      lastActiveAt: serverTimestamp(),
      disabled: false
    };
    if (isNewUser) {
      profilePayload.createdAt = serverTimestamp();
      profilePayload.createdMs = nowMs;
    }

    await setDoc(userRef, profilePayload, { merge: true });

    // Gắn Device Lock cho thiết bị hiện tại (trừ khi Admin đăng nhập máy tạm mà thiết bị đã thuộc người khác)
    if (!lockSnap.exists() || lockSnap.data().uid === uid) {
      await setDoc(lockRef, {
        deviceId,
        uid,
        accountId: profilePayload.accountId,
        email,
        boundAt: serverTimestamp()
      }, { merge: true });
    }

    currentUser = fbUser;
    currentProfile = profilePayload;
    offlineDemoMode = false;

    // Đồng bộ tên hiển thị vào ô Trang chủ
    const nameInput = document.getElementById("user-name-input");
    if (nameInput) {
      nameInput.value = displayName;
      if (typeof window.saveUserName === "function") window.saveUserName();
    }

    startSingleSessionWatcher(uid, newSessionId);
    await window.FB.syncCloudContentDown();
    showAppShell();

    // Nếu là Admin, tự động kiểm tra dọn dẹp nhẹ các tài khoản user quá hạn (> inactiveDays)
    if (effectiveRole === "admin" && window.RolePanels && typeof window.RolePanels.autoCleanupCheck === "function") {
      window.RolePanels.autoCleanupCheck();
    }
  }

  async function loginWithGoogle() {
    if (!window.FB?.isConfigured) {
      setAuthMessage("err", "⚠️ Bạn chưa dán firebaseConfig vào file js/config.js.");
      return;
    }
    const btn = document.getElementById("btn-google-login");
    if (btn) btn.disabled = true;
    setAuthMessage("info", "⏳ Đang kết nối đăng nhập Google...");
    try {
      const cred = await window.FB.signInWithPopup(window.FB.auth, window.FB.googleProvider);
      await verifyAndBindAccount(cred.user);
      setAuthMessage("", "");
    } catch (err) {
      if (!window.FB.handleFirebaseQuotaError(err)) {
        const msg = err?.code === "auth/popup-closed-by-user"
          ? "Bạn đã đóng cửa sổ đăng nhập Google."
          : (err?.message || "Đăng nhập Google thất bại.");
        setAuthMessage("err", "❌ " + msg);
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function submitEmailAuth(event) {
    if (event) event.preventDefault();
    if (!window.FB?.isConfigured) {
      setAuthMessage("err", "⚠️ Bạn chưa dán firebaseConfig vào file js/config.js.");
      return;
    }
    const mode = document.getElementById("auth-submit-btn")?.dataset.mode || "login";
    const email = (document.getElementById("auth-email-input")?.value || "").trim();
    const pass = (document.getElementById("auth-password-input")?.value || "");
    const displayName = (document.getElementById("auth-name-input")?.value || "").trim();

    if (mode === "register" && !displayName) {
      setAuthMessage("err", "⚠️ Vui lòng nhập Tên tài khoản để đăng ký.");
      return;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setAuthMessage("err", "⚠️ Vui lòng nhập địa chỉ Gmail / Email hợp lệ.");
      return;
    }
    if (pass.length < 6) {
      setAuthMessage("err", "⚠️ Mật khẩu cần có ít nhất 6 ký tự.");
      return;
    }

    const btn = document.getElementById("auth-submit-btn");
    if (btn) btn.disabled = true;
    setAuthMessage("info", mode === "register" ? "⏳ Đang tạo tài khoản và kiểm tra chỗ trống..." : "⏳ Đang đăng nhập...");

    try {
      let cred;
      if (mode === "register") {
        cred = await window.FB.createUserWithEmailAndPassword(window.FB.auth, email, pass);
        if (displayName) {
          await window.FB.updateProfile(cred.user, { displayName }).catch(() => {});
        }
      } else {
        cred = await window.FB.signInWithEmailAndPassword(window.FB.auth, email, pass);
      }
      await verifyAndBindAccount(cred.user, displayName);
      setAuthMessage("", "");
    } catch (err) {
      if (!window.FB.handleFirebaseQuotaError(err)) {
        let msg = err?.message || "Thao tác thất bại.";
        if (err?.code === "auth/email-already-in-use") msg = "Email này đã được đăng ký. Hãy chuyển sang tab Đăng nhập.";
        else if (err?.code === "auth/invalid-credential" || err?.code === "auth/wrong-password" || err?.code === "auth/user-not-found") msg = "Email hoặc mật khẩu không chính xác.";
        else if (err?.code === "auth/too-many-requests") msg = "Thử sai quá nhiều lần. Vui lòng đợi ít phút rồi thử lại.";
        setAuthMessage("err", "❌ " + msg);
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function logout() {
    if (offlineDemoMode) {
      offlineDemoMode = false;
      currentProfile = null;
      showAuthGate();
      return;
    }
    await forceSignOut("");
    setAuthMessage("info", "👋 Bạn đã đăng xuất an toàn.");
  }

  function getRoleLabel(role) {
    if (role === "admin") return "Quản trị (Admin)";
    if (role === "manager") return "Quản lý (GV)";
    return "Người dùng";
  }

  function applyRoleUI() {
    const role = currentProfile?.role || "user";
    const isOnline = isOnlineMode();
    const canManage = !isOnline || role === "manager" || role === "admin";
    const isAdmin = isOnline && role === "admin";

    // Cập nhật thanh tài khoản trên topbar
    const accBar = document.getElementById("topbar-account-bar");
    if (accBar && currentProfile) {
      const roleCls = role === "admin" ? "role-admin" : (role === "manager" ? "role-manager" : "role-user");
      accBar.innerHTML = `
        <span class="role-pill ${roleCls}">${escapeHtml(getRoleLabel(role))}</span>
        <span>${escapeHtml(currentProfile.displayName || "")}</span>
        <span class="account-id-badge" title="Bấm để sao chép ID & UID của bạn" onclick="PlatformAuth.copyMyAccountId()">ID: ${escapeHtml(currentProfile.accountId || "")}</span>
        <button type="button" class="btn btn-outline btn-xs" onclick="PlatformAuth.logout()">Đăng xuất</button>
      `;
      accBar.classList.remove("hidden");
    }

    // Ẩn/hiện nút Thêm/Sửa/Xóa chủ đề với user thường ở chế độ Online
    document.querySelectorAll(".js-manager-only").forEach(el => {
      el.classList.toggle("hidden", !canManage);
    });
    document.querySelectorAll(".js-admin-only").forEach(el => {
      el.classList.toggle("hidden", !isAdmin);
    });
    document.querySelectorAll(".js-online-only").forEach(el => {
      el.classList.toggle("hidden", !isOnline);
    });

    // Đổi nhãn nút Phòng thi & Đề thi theo quyền (User vs Manager/Admin)
    const examBtnIco = document.getElementById("home-exam-btn-ico");
    const examBtnLbl = document.getElementById("home-exam-btn-label");
    if (examBtnIco && examBtnLbl) {
      examBtnIco.textContent = canManage ? "🏫" : "🔑";
      examBtnLbl.textContent = canManage ? "Phòng thi (GV)" : "Nhập mã phòng";
    }
    const setsBtnLbl = document.getElementById("home-examsets-btn-label");
    if (setsBtnLbl) {
      setsBtnLbl.textContent = canManage ? "Đề thi & Tài liệu" : "Đề thi chia sẻ";
    }
  }

  async function copyMyAccountId() {
    if (!currentProfile) return;
    const text = `Account ID: ${currentProfile.accountId} | UID: ${currentProfile.uid}`;
    try {
      await navigator.clipboard.writeText(currentProfile.uid);
      if (typeof window.showToast === "function") {
        window.showToast(`📋 Đã chép UID (${currentProfile.accountId})! Gửi mã này cho Admin để cấp quyền.`, "info");
      }
    } catch (_) {
      alert(text);
    }
  }

  async function saveAttemptToCloud(record) {
    if (!isOnlineMode() || !currentUser || !window.FB?.db) return;
    try {
      await window.FB.addDoc(window.FB.collection(window.FB.db, "users", currentUser.uid, "attempts"), {
        name: record.name,
        level: record.level,
        score: record.score,
        total: record.total,
        percent: record.percent,
        source: record.source,
        date: record.date,
        createdAt: window.FB.serverTimestamp()
      });
    } catch (err) {
      window.FB.handleFirebaseQuotaError(err);
    }
  }

  function isOnlineMode() {
    return Boolean(window.FB?.isConfigured && currentUser && !offlineDemoMode);
  }

  function canManageContent() {
    if (!isOnlineMode()) return true;
    return currentProfile?.role === "manager" || currentProfile?.role === "admin";
  }

  function isAdmin() {
    return isOnlineMode() && currentProfile?.role === "admin";
  }

  function init() {
    if (authInitialized) return;
    authInitialized = true;

    if (!window.FB || !window.FB.isConfigured) {
      showAuthGate();
      return;
    }

    // Kiểm tra trạng thái đăng nhập sẵn có khi tải trang
    window.FB.onAuthStateChanged(window.FB.auth, async fbUser => {
      if (fbUser && !currentUser) {
        try {
          setAuthMessage("info", "⏳ Đang khôi phục phiên đăng nhập...");
          await verifyAndBindAccount(fbUser);
          setAuthMessage("", "");
        } catch (err) {
          showAuthGate();
          setAuthMessage("err", "❌ " + (err?.message || "Không thể khôi phục phiên."));
        }
      } else if (!fbUser && !offlineDemoMode) {
        showAuthGate();
      }
    });
  }

  window.addEventListener("fb-ready", init);
  if (window.FB) init();

  return {
    switchAuthTab,
    loginWithGoogle,
    submitEmailAuth,
    enterOfflineDemoMode,
    logout,
    copyMyAccountId,
    saveAttemptToCloud,
    isOnlineMode,
    canManageContent,
    isAdmin,
    getCurrentUser: () => currentUser,
    getCurrentProfile: () => currentProfile,
    getRoleLabel,
    generateAccountIdFromUid,
    getTodayKey
  };
})();
