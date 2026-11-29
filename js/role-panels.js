// =========================================================
// ROLE-PANELS.JS — PHÂN QUYỀN 3 CẤP THEO ID (ADMIN / MANAGER / USER)
// - User: Gửi đề JSON lên hàng chờ duyệt
// - Manager: Duyệt / Từ chối đề (duyệt -> nạp thẳng vào Ngân hàng chung + tăng version cache)
// - Admin: Phân quyền trực tiếp theo Account ID / UID, Mở khóa thiết bị,
//          Chỉnh giới hạn Free (900 TK / 250 người/ngày / >3 ngày tự xóa), Dọn TK quá hạn
// =========================================================

window.RolePanels = (() => {
  let cachedUsersList = [];

  // --- 1. NGƯỜI DÙNG: GỬI ĐỀ CHỜ DUYỆT ---
  function showSubmitForApprovalModal() {
    if (!window.PlatformAuth.isOnlineMode()) {
      window.showToast("🔒 Tính năng gửi đề chờ duyệt cần đăng nhập Online (Firebase).", "warn");
      return;
    }
    document.getElementById("submit-pending-title").value = "";
    document.getElementById("submit-pending-json").value = "";
    document.getElementById("submit-pending-status")?.classList.add("hidden");
    document.getElementById("submit-pending-modal")?.classList.remove("hidden");
  }

  function closeSubmitForApprovalModal() {
    document.getElementById("submit-pending-modal")?.classList.add("hidden");
  }

  async function submitQuestionsForApproval() {
    const title = window.sanitizeText(document.getElementById("submit-pending-title")?.value || "", 80);
    const rawJson = (document.getElementById("submit-pending-json")?.value || "").trim();
    const statusEl = document.getElementById("submit-pending-status");

    const setSt = (type, msg) => {
      if (!statusEl) return;
      statusEl.className = "status-banner " + type;
      statusEl.textContent = msg;
      statusEl.classList.remove("hidden");
    };

    if (!title) { setSt("err", "⚠️ Vui lòng nhập tên gói đề đóng góp."); return; }
    if (!rawJson) { setSt("err", "⚠️ Vui lòng dán mảng JSON câu hỏi vào ô bên dưới."); return; }

    let rawList = null;
    try {
      rawList = window.extractJsonArrayFromRawText(rawJson);
    } catch (_) {
      setSt("err", "❌ Không đọc được mảng JSON hợp lệ.");
      return;
    }

    const validQuestions = [];
    for (const item of rawList) {
      const res = window.validateAndNormalizeQuestion(item, { allowMissingTranslation: true });
      if (res.ok) validQuestions.push(res.question);
    }

    if (validQuestions.length === 0) {
      setSt("err", "❌ Không có câu hỏi nào đạt chuẩn định dạng (cần đúng topic id, kiểu bài và đáp án).");
      return;
    }

    if (validQuestions.length > 50) {
      setSt("err", "⚠️ Mỗi lần gửi tối đa 50 câu hỏi để giữ nhẹ cơ sở dữ liệu miễn phí.");
      return;
    }

    setSt("info", "⏳ Đang gửi đề lên hàng chờ duyệt...");
    try {
      const profile = window.PlatformAuth.getCurrentProfile();
      await window.FB.addDoc(window.FB.collection(window.FB.db, "pendingSubmissions"), {
        title,
        questions: validQuestions,
        count: validQuestions.length,
        status: "pending", // pending | approved | rejected
        authorUid: profile.uid,
        authorAccountId: profile.accountId,
        authorName: profile.displayName,
        createdAt: window.FB.serverTimestamp(),
        createdMs: Date.now()
      });
      setSt("ok", `✅ Đã gửi thành công ${validQuestions.length} câu hỏi! Quản lý/Giáo viên sẽ xem và duyệt.`);
      setTimeout(() => closeSubmitForApprovalModal(), 1500);
    } catch (err) {
      if (!window.FB.handleFirebaseQuotaError(err)) {
        setSt("err", "❌ Gửi đề thất bại: " + (err.message || err));
      }
    }
  }

  // --- 2. QUẢN LÝ (MANAGER/GIÁO VIÊN): DUYỆT ĐỀ ---
  function showManagerPanel() {
    if (!window.PlatformAuth.canManageContent() || !window.PlatformAuth.isOnlineMode()) {
      window.showToast("🔒 Chỉ Quản lý (Giáo viên) hoặc Quản trị (Admin) mới truy cập được mục này.", "warn");
      return;
    }
    window.switchView("manager");
    loadPendingSubmissions();
  }

  async function loadPendingSubmissions() {
    const listEl = document.getElementById("manager-pending-list");
    if (!listEl) return;
    listEl.innerHTML = `<div style="color:var(--muted);">⏳ Đang tải danh sách đề chờ duyệt...</div>`;
    try {
      const { db, collection, query, where, getDocs } = window.FB;
      const snap = await getDocs(query(collection(db, "pendingSubmissions"), where("status", "==", "pending")));
      const items = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdMs || 0) - (a.createdMs || 0));

      if (items.length === 0) {
        listEl.innerHTML = `<div class="empty-state">📭 Hiện không có đề nào đang chờ duyệt.</div>`;
        return;
      }

      listEl.innerHTML = items.map(item => `
        <div class="pending-card">
          <div class="pending-card-head">
            <div>
              <strong>${window.escapeHtml(item.title)}</strong>
              <span class="bank-count-pill" style="margin-left:6px;">${item.count} câu</span>
              <div style="font-size:0.82rem; color:var(--muted); margin-top:4px;">
                Người gửi: <strong>${window.escapeHtml(item.authorName)}</strong> (${window.escapeHtml(item.authorAccountId)})
              </div>
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button class="btn btn-success btn-xs" onclick="RolePanels.approveSubmission('${item.id}')">✅ Duyệt &amp; Nạp ngân hàng</button>
              <button class="btn btn-soft-orange btn-xs" onclick="RolePanels.rejectSubmission('${item.id}')">✕ Từ chối</button>
            </div>
          </div>
          <div style="font-size:0.84rem; color:var(--muted); background:var(--surface-alt); padding:8px 10px; border-radius:8px;">
            Ví dụ câu đầu: <strong>${window.escapeHtml(item.questions?.[0]?.q || "")}</strong>
          </div>
        </div>
      `).join("");
    } catch (err) {
      if (!window.FB.handleFirebaseQuotaError(err)) {
        listEl.innerHTML = `<div style="color:var(--wrong);">Không tải được danh sách chờ duyệt.</div>`;
      }
    }
  }

  async function approveSubmission(subId) {
    try {
      const { db, doc, getDoc, updateDoc, serverTimestamp } = window.FB;
      const ref = doc(db, "pendingSubmissions", subId);
      const snap = await getDoc(ref);
      if (!snap.exists()) return;
      const data = snap.data();

      const res = window.addQuestionsToCustomBank(data.questions || []);
      await updateDoc(ref, {
        status: "approved",
        reviewedBy: window.PlatformAuth.getCurrentUser().uid,
        reviewedAt: serverTimestamp()
      });
      await window.FB.syncCloudContentUp();
      window.showToast(`✅ Đã duyệt & nạp ${res.added} câu mới vào Ngân hàng chung (bỏ qua ${res.skippedDup} câu trùng)!`, "info");
      loadPendingSubmissions();
    } catch (err) {
      if (!window.FB.handleFirebaseQuotaError(err)) {
        window.showToast("❌ Lỗi khi duyệt đề: " + (err.message || err), "warn");
      }
    }
  }

  async function rejectSubmission(subId) {
    const ok = await window.openConfirmModal({
      title: "✕ Từ chối đề chờ duyệt?",
      message: "Đề này sẽ bị đánh dấu từ chối và không nạp vào Ngân hàng chung.",
      confirmText: "Từ chối",
      danger: true
    });
    if (!ok) return;
    try {
      await window.FB.updateDoc(window.FB.doc(window.FB.db, "pendingSubmissions", subId), {
        status: "rejected",
        reviewedBy: window.PlatformAuth.getCurrentUser().uid,
        reviewedAt: window.FB.serverTimestamp()
      });
      window.showToast("Đã từ chối đề.", "info");
      loadPendingSubmissions();
    } catch (err) {
      window.FB.handleFirebaseQuotaError(err);
    }
  }

  // --- 3. QUẢN TRỊ (ADMIN): PHÂN QUYỀN THEO ID, GIỚI HẠN FREE & DỌN TK > 3 NGÀY ---
  function showAdminPanel() {
    if (!window.PlatformAuth.isAdmin()) {
      window.showToast("🔒 Chỉ Quản trị viên (Admin) mới có quyền truy cập trang này.", "warn");
      return;
    }
    window.switchView("admin");
    loadAdminDashboard();
  }

  async function loadAdminDashboard() {
    const { db, doc, getDoc, collection, getDocs } = window.FB;
    const defaults = window.APP_CONFIG.FREE_TIER_DEFAULTS;
    try {
      const [cfgSnap, dailySnap, usersSnap] = await Promise.all([
        getDoc(doc(db, "system", "config")),
        getDoc(doc(db, "system", "daily_" + window.PlatformAuth.getTodayKey())),
        getDocs(collection(db, "users"))
      ]);

      const cfg = cfgSnap.exists() ? cfgSnap.data() : { ...defaults, currentUsers: usersSnap.size };
      const dailyCount = dailySnap.exists() ? (dailySnap.data().count || 0) : 0;

      cachedUsersList = usersSnap.docs.map(d => d.data()).sort((a, b) => (b.lastActiveMs || 0) - (a.lastActiveMs || 0));

      const inactiveDays = Number(cfg.inactiveDays ?? defaults.inactiveDays);
      const cutoffMs = Date.now() - inactiveDays * 24 * 60 * 60 * 1000;
      const expiredCount = cachedUsersList.filter(u => u.role === "user" && u.lastActiveMs && u.lastActiveMs < cutoffMs).length;

      document.getElementById("admin-stat-users").textContent = `${cachedUsersList.length}/${cfg.maxUsers ?? defaults.maxUsers}`;
      document.getElementById("admin-stat-daily").textContent = `${dailyCount}/${cfg.maxDailyUsers ?? defaults.maxDailyUsers}`;
      document.getElementById("admin-stat-expired").textContent = String(expiredCount);
      document.getElementById("admin-stat-bank").textContent = String(window.QUESTION_BANK?.length || 0);

      // Điền ô cấu hình
      document.getElementById("cfg-max-users").value = cfg.maxUsers ?? defaults.maxUsers;
      document.getElementById("cfg-max-daily").value = cfg.maxDailyUsers ?? defaults.maxDailyUsers;
      document.getElementById("cfg-inactive-days").value = inactiveDays;
      document.getElementById("cfg-allow-reg").checked = cfg.allowRegistrations !== false;

      // Đồng bộ lại currentUsers nếu bị lệch
      if (Number(cfg.currentUsers || 0) !== cachedUsersList.length) {
        await window.FB.setDoc(doc(db, "system", "config"), { currentUsers: cachedUsersList.length }, { merge: true }).catch(() => {});
      }

      renderAdminUsersTable();
    } catch (err) {
      if (!window.FB.handleFirebaseQuotaError(err)) {
        window.showToast("❌ Không tải được dữ liệu Quản trị: " + (err.message || err), "warn");
      }
    }
  }

  function renderAdminUsersTable() {
    const tbody = document.getElementById("admin-users-tbody");
    if (!tbody) return;
    const q = window.normalizeSearchText(document.getElementById("admin-user-search")?.value || "");
    const filtered = cachedUsersList.filter(u => {
      if (!q) return true;
      return window.normalizeSearchText(`${u.accountId} ${u.uid} ${u.displayName} ${u.email} ${u.role}`).includes(q);
    });

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:var(--muted); padding:18px;">Không tìm thấy tài khoản nào khớp.</td></tr>`;
      return;
    }

    const myUid = window.PlatformAuth.getCurrentUser()?.uid;
    tbody.innerHTML = filtered.map(u => {
      const roleCls = u.role === "admin" ? "role-admin" : (u.role === "manager" ? "role-manager" : "role-user");
      const lastDate = u.lastActiveMs ? window.formatDateTime(new Date(u.lastActiveMs).toISOString()) : "—";
      const isSelf = u.uid === myUid;
      return `
        <tr>
          <td>
            <span class="account-id-badge" onclick="navigator.clipboard?.writeText('${u.uid}'); showToast('📋 Đã chép UID của ${window.escapeHtml(u.accountId)}', 'info')">${window.escapeHtml(u.accountId || "—")}</span>
            <div class="uid-mono">${window.escapeHtml(u.uid)}</div>
          </td>
          <td>
            <strong>${window.escapeHtml(u.displayName || "")}</strong>
            <div style="font-size:0.8rem; color:var(--muted);">${window.escapeHtml(u.email || "")}</div>
          </td>
          <td><span class="role-pill ${roleCls}">${window.escapeHtml(window.PlatformAuth.getRoleLabel(u.role))}</span></td>
          <td style="font-size:0.82rem;">${lastDate}</td>
          <td style="font-size:0.8rem;">${u.deviceId ? "🔒 Đã khóa máy" : "—"}</td>
          <td>
            <div style="display:flex; gap:5px; flex-wrap:wrap;">
              ${!isSelf ? `
                <select class="filter-select" style="padding:4px 8px; font-size:0.8rem;" onchange="RolePanels.setRoleByUid('${u.uid}', this.value)">
                  <option value="user" ${u.role === "user" ? "selected" : ""}>User</option>
                  <option value="manager" ${u.role === "manager" ? "selected" : ""}>Manager</option>
                  <option value="admin" ${u.role === "admin" ? "selected" : ""}>Admin</option>
                </select>
              ` : `<span style="font-size:0.78rem; color:var(--muted);">(Bạn)</span>`}
              ${u.deviceId ? `<button class="btn btn-outline btn-xs" onclick="RolePanels.unlockUserDevice('${u.uid}', '${u.deviceId}')">🔓 Mở máy</button>` : ""}
              ${!isSelf ? `<button class="btn btn-soft-orange btn-xs" onclick="RolePanels.deleteUserProfile('${u.uid}', '${u.deviceId || ""}')">🗑️</button>` : ""}
            </div>
          </td>
        </tr>
      `;
    }).join("");
  }

  // Phân quyền trực tiếp dựa theo Account ID (EGB-XXXXXX) hoặc Firebase UID
  async function assignRoleByIdInput() {
    const rawId = (document.getElementById("admin-assign-id-input")?.value || "").trim();
    const newRole = document.getElementById("admin-assign-role-select")?.value || "user";
    if (!rawId) {
      window.showToast("⚠️ Vui lòng nhập mã Account ID (vd: EGB-7A9C2F) hoặc Firebase UID.", "warn");
      return;
    }

    const target = cachedUsersList.find(u =>
      u.uid === rawId || String(u.accountId || "").toUpperCase() === rawId.toUpperCase()
    );
    if (!target) {
      window.showToast(`❌ Không tìm thấy tài khoản nào có ID "${rawId}".`, "warn");
      return;
    }

    await setRoleByUid(target.uid, newRole);
    document.getElementById("admin-assign-id-input").value = "";
  }

  async function setRoleByUid(uid, newRole) {
    if (!["user", "manager", "admin"].includes(newRole)) return;
    try {
      await window.FB.updateDoc(window.FB.doc(window.FB.db, "users", uid), { role: newRole });
      const u = cachedUsersList.find(x => x.uid === uid);
      if (u) u.role = newRole;
      renderAdminUsersTable();
      window.showToast(`✅ Đã cấp quyền ${window.PlatformAuth.getRoleLabel(newRole)} cho ID ${u?.accountId || uid}!`, "info");
    } catch (err) {
      if (!window.FB.handleFirebaseQuotaError(err)) {
        window.showToast("❌ Lỗi cập nhật quyền: " + (err.message || err), "warn");
      }
    }
  }

  async function unlockUserDevice(uid, deviceId) {
    try {
      if (deviceId) {
        await window.FB.deleteDoc(window.FB.doc(window.FB.db, "deviceLocks", deviceId)).catch(() => {});
      }
      await window.FB.updateDoc(window.FB.doc(window.FB.db, "users", uid), { deviceId: "" });
      const u = cachedUsersList.find(x => x.uid === uid);
      if (u) u.deviceId = "";
      renderAdminUsersTable();
      window.showToast("🔓 Đã mở khóa thiết bị cho tài khoản!", "info");
    } catch (err) {
      window.FB.handleFirebaseQuotaError(err);
    }
  }

  async function deleteUserProfile(uid, deviceId) {
    const ok = await window.openConfirmModal({
      title: "🗑️ Xóa hồ sơ tài khoản?",
      message: `Xóa hồ sơ tài khoản UID: ${uid} để trả lại 1 suất trống trong giới hạn 900 tài khoản?`,
      confirmText: "Xóa tài khoản",
      danger: true
    });
    if (!ok) return;
    try {
      const { db, doc, deleteDoc, setDoc, increment } = window.FB;
      if (deviceId) await deleteDoc(doc(db, "deviceLocks", deviceId)).catch(() => {});
      await deleteDoc(doc(db, "users", uid));
      await setDoc(doc(db, "system", "config"), { currentUsers: increment(-1) }, { merge: true }).catch(() => {});
      cachedUsersList = cachedUsersList.filter(u => u.uid !== uid);
      loadAdminDashboard();
      window.showToast("🗑️ Đã xóa tài khoản & trả lại 1 suất trống!", "info");
    } catch (err) {
      window.FB.handleFirebaseQuotaError(err);
    }
  }

  async function saveSystemQuotaConfig() {
    const maxUsers = Math.max(10, Math.min(5000, Number(document.getElementById("cfg-max-users")?.value || 900)));
    const maxDailyUsers = Math.max(10, Math.min(1000, Number(document.getElementById("cfg-max-daily")?.value || 250)));
    const inactiveDays = Math.max(1, Math.min(365, Number(document.getElementById("cfg-inactive-days")?.value || 3)));
    const allowRegistrations = Boolean(document.getElementById("cfg-allow-reg")?.checked);

    try {
      await window.FB.setDoc(window.FB.doc(window.FB.db, "system", "config"), {
        maxUsers,
        maxDailyUsers,
        inactiveDays,
        allowRegistrations,
        updatedAt: window.FB.serverTimestamp()
      }, { merge: true });
      window.showToast(`💾 Đã lưu cấu hình Free-Tier (${maxUsers} TK • ${maxDailyUsers}/ngày • tự xóa > ${inactiveDays} ngày)!`, "info");
      loadAdminDashboard();
    } catch (err) {
      window.FB.handleFirebaseQuotaError(err);
    }
  }

  // Dọn toàn bộ tài khoản 'user' ngưng hoạt động quá inactiveDays (mặc định 3 ngày)
  async function cleanupInactiveUsers(silent = false) {
    if (!window.PlatformAuth.isAdmin()) return;
    try {
      const { db, doc, getDoc, collection, getDocs, deleteDoc, setDoc } = window.FB;
      const defaults = window.APP_CONFIG.FREE_TIER_DEFAULTS;
      const cfgSnap = await getDoc(doc(db, "system", "config"));
      const inactiveDays = Number((cfgSnap.exists() ? cfgSnap.data().inactiveDays : defaults.inactiveDays) ?? 3);
      const cutoffMs = Date.now() - inactiveDays * 24 * 60 * 60 * 1000;

      const usersSnap = await getDocs(collection(db, "users"));
      const allUsers = usersSnap.docs.map(d => d.data());
      const expired = allUsers.filter(u => u.role === "user" && u.lastActiveMs && Number(u.lastActiveMs) < cutoffMs);

      if (expired.length === 0) {
        if (!silent) window.showToast(`✅ Không có tài khoản nào ngưng hoạt động quá ${inactiveDays} ngày.`, "info");
        return;
      }

      if (!silent) {
        const ok = await window.openConfirmModal({
          title: `🧹 Dọn ${expired.length} tài khoản quá hạn?`,
          message: `Phát hiện ${expired.length} tài khoản Người dùng (user) ngưng hoạt động trên ${inactiveDays} ngày. Xác nhận xóa để trả lại chỗ trống?`,
          confirmText: `Xóa ${expired.length} tài khoản`,
          danger: true
        });
        if (!ok) return;
      }

      for (const u of expired) {
        if (u.deviceId) await deleteDoc(doc(db, "deviceLocks", u.deviceId)).catch(() => {});
        await deleteDoc(doc(db, "users", u.uid)).catch(() => {});
      }

      const remainingCount = Math.max(0, allUsers.length - expired.length);
      await setDoc(doc(db, "system", "config"), { currentUsers: remainingCount }, { merge: true }).catch(() => {});

      window.showToast(`🧹 Đã tự động dọn ${expired.length} tài khoản quá ${inactiveDays} ngày (còn ${remainingCount} tài khoản).`, "info");
      if (window.currentView === "admin") loadAdminDashboard();
    } catch (err) {
      if (!silent) window.FB.handleFirebaseQuotaError(err);
    }
  }

  function autoCleanupCheck() {
    setTimeout(() => cleanupInactiveUsers(true), 2500);
  }

  return {
    showSubmitForApprovalModal,
    closeSubmitForApprovalModal,
    submitQuestionsForApproval,
    showManagerPanel,
    loadPendingSubmissions,
    approveSubmission,
    rejectSubmission,
    showAdminPanel,
    loadAdminDashboard,
    renderAdminUsersTable,
    assignRoleByIdInput,
    setRoleByUid,
    unlockUserDevice,
    deleteUserProfile,
    saveSystemQuotaConfig,
    cleanupInactiveUsers,
    autoCleanupCheck
  };
})();
