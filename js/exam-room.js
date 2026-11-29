// =========================================================
// EXAM-ROOM.JS — PHÒNG THI 40–60 NGƯỜI THỜI GIAN THỰC (SPARK FREE-TIER)
// - Manager / Admin: Tạo phòng ở trạng thái CHỜ (waiting), chọn nguồn Ngân hàng hoặc Đề thi,
//                    bấm "Bắt đầu thi" (open) để cả phòng vào làm cùng lúc, giám sát live & xuất CSV
// - User: Chỉ hiện khung "Nhập mã phòng", vào phòng chờ, CHẶN vào muộn khi phòng đã bắt đầu
// =========================================================

window.ExamRoom = (() => {
  let monitorRoomUnsub = null;
  let monitorParticipantsUnsub = null;
  let studentRoomUnsub = null;
  let waitRoomUnsub = null;
  let studentPartUnsub = null;

  let currentMonitorCode = null;
  let currentMonitorParticipants = [];
  let cachedExamSetsForRoom = [];

  // Trạng thái thí sinh đang chờ hoặc đang làm bài thi
  let waitingExamCode = null;
  let takingExam = false;
  let examCode = null;
  let examRoomData = null;
  let examCustomTypesMap = {};
  let examQuestions = [];
  let examAnswers = [];
  let examIdx = 0;
  let examOrderPicked = [];
  let examTimerInterval = null;
  let examSecondsLeft = 0;
  let examSubmitted = false;

  function generateRoomCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "";
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }

  function showExamHub() {
    if (!window.PlatformAuth || !window.PlatformAuth.isOnlineMode()) {
      window.showToast("🔒 Tính năng Phòng thi yêu cầu đăng nhập tài khoản Online (Firebase).", "warn");
      return;
    }
    stopWaitListener();
    const canManage = window.PlatformAuth.canManageContent();
    document.getElementById("exam-teacher-section")?.classList.toggle("hidden", !canManage);
    const hubTitle = document.getElementById("exam-hub-title");
    if (hubTitle) {
      hubTitle.textContent = canManage ? "🏫 Quản lý Phòng thi (40–60 người)" : "🔑 Nhập mã phòng thi";
    }
    document.getElementById("exam-join-status")?.classList.add("hidden");
    if (canManage) {
      loadTeacherRoomsList();
      loadExamSetsDropdown();
    }
    window.switchView("exam-hub");
  }

  function onRoomSourceChange() {
    const src = document.getElementById("room-source-select")?.value || "bank";
    const isSet = src === "exam_set";
    document.getElementById("room-examset-wrap")?.classList.toggle("hidden", !isSet);
    document.getElementById("room-count-wrap")?.classList.toggle("hidden", isSet);
    document.getElementById("room-level-wrap")?.classList.toggle("hidden", isSet);
  }

  function onAntiCheatToggle() {
    const enabled = Boolean(document.getElementById("room-anticheat-toggle")?.checked);
    const violSel = document.getElementById("room-max-violations-select");
    if (violSel) violSel.disabled = !enabled;
  }

  async function loadExamSetsDropdown() {
    const sel = document.getElementById("room-examset-select");
    if (!sel || !window.FB?.db) return;
    try {
      const { db, collection, getDocs } = window.FB;
      const snap = await getDocs(collection(db, "examSets"));
      cachedExamSetsForRoom = snap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.createdMs || 0) - (a.createdMs || 0));

      if (cachedExamSetsForRoom.length === 0) {
        sel.innerHTML = `<option value="">-- Chưa có đề thi nào trong mục Đề thi --</option>`;
        return;
      }
      sel.innerHTML = cachedExamSetsForRoom.map(s =>
        `<option value="${window.escapeHtml(s.id)}">${window.escapeHtml(s.title)} (${(s.questions || []).length} câu)</option>`
      ).join("");
    } catch (_) {
      sel.innerHTML = `<option value="">-- Không tải được danh sách đề thi --</option>`;
    }
  }

  // --- PHẦN GIÁO VIÊN / QUẢN LÝ TẠO & GIÁM SÁT PHÒNG THI ---
  async function createExamRoom() {
    if (!window.PlatformAuth.canManageContent()) return;
    const source = document.getElementById("room-source-select")?.value || "bank";
    let title = window.sanitizeText(document.getElementById("room-title-input")?.value || "", 80);
    const count = Number(document.getElementById("room-count-select")?.value || 20);
    const level = document.getElementById("room-level-select")?.value || "all";
    const durationMin = Math.max(5, Math.min(120, Number(document.getElementById("room-duration-input")?.value || 20)));
    const maxStudents = Math.max(5, Math.min(60, Number(document.getElementById("room-max-students-input")?.value || 60)));
    const antiCheatEnabled = document.getElementById("room-anticheat-toggle")
      ? Boolean(document.getElementById("room-anticheat-toggle").checked)
      : true;
    const maxViolations = antiCheatEnabled
      ? Number(document.getElementById("room-max-violations-select")?.value ?? 3)
      : 0;

    let builtQs = [];
    let customTypes = [];

    if (source === "exam_set") {
      const setId = document.getElementById("room-examset-select")?.value || "";
      const chosenSet = cachedExamSetsForRoom.find(s => s.id === setId);
      if (!chosenSet || !Array.isArray(chosenSet.questions) || chosenSet.questions.length === 0) {
        window.showToast("⚠️ Vui lòng chọn một Đề thi hợp lệ trong mục Đề thi.", "warn");
        return;
      }
      builtQs = chosenSet.questions;
      customTypes = Array.isArray(chosenSet.customTypes) ? chosenSet.customTypes : [];
      if (!title) title = chosenSet.title || "Bài kiểm tra trực tuyến";
    } else {
      if (!title) title = "Bài kiểm tra trực tuyến";
      const prevCount = window.getCurrentQuestionCount ? window.getCurrentQuestionCount() : 20;
      if (window.setCurrentQuestionCount) window.setCurrentQuestionCount(count);
      const topicIds = (window.TOPICS || []).map(t => t.id);
      const typeIds = (window.QUESTION_TYPES || []).map(t => t.id);
      builtQs = window.buildQuizQuestionsFromBank(level, topicIds, typeIds);
      if (window.setCurrentQuestionCount) window.setCurrentQuestionCount(prevCount);
    }

    if (!builtQs || builtQs.length === 0) {
      window.showToast("⚠️ Không đủ câu hỏi để tạo phòng thi.", "warn");
      return;
    }

    const btn = document.getElementById("btn-create-exam-room");
    if (btn) btn.disabled = true;

    try {
      const code = generateRoomCode();
      const profile = window.PlatformAuth.getCurrentProfile();
      const { db, doc, setDoc, serverTimestamp } = window.FB;

      await setDoc(doc(db, "examRooms", code), {
        code,
        title,
        level: source === "exam_set" ? "exam_set" : level,
        questionCount: builtQs.length,
        durationMin,
        maxStudents,
        antiCheatEnabled,
        maxViolations,
        status: "waiting", // waiting -> open -> closed
        hostUid: profile.uid,
        hostAccountId: profile.accountId,
        hostName: profile.displayName,
        questions: builtQs,
        customTypes,
        createdAt: serverTimestamp(),
        createdMs: Date.now()
      });

      window.showToast(`✅ Đã tạo phòng chờ mã ${code}! Gửi mã cho thí sinh vào rồi bấm "Bắt đầu thi".`, "info");
      openTeacherMonitor(code);
    } catch (err) {
      if (!window.FB.handleFirebaseQuotaError(err)) {
        window.showToast("❌ Lỗi tạo phòng thi: " + (err.message || err), "warn");
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function loadTeacherRoomsList() {
    const listEl = document.getElementById("teacher-rooms-list");
    if (!listEl || !window.FB?.db) return;
    listEl.innerHTML = `<div style="color:var(--muted); font-size:0.9rem;">⏳ Đang tải danh sách phòng thi của bạn...</div>`;
    try {
      const { db, collection, query, where, getDocs } = window.FB;
      const uid = window.PlatformAuth.getCurrentUser().uid;
      const q = window.PlatformAuth.isAdmin()
        ? query(collection(db, "examRooms"))
        : query(collection(db, "examRooms"), where("hostUid", "==", uid));
      const snap = await getDocs(q);
      const rooms = snap.docs.map(d => d.data()).sort((a, b) => (b.createdMs || 0) - (a.createdMs || 0));

      if (rooms.length === 0) {
        listEl.innerHTML = `<div style="color:var(--muted); font-size:0.9rem;">Chưa có phòng thi nào. Hãy tạo phòng thi mới ở khung trên.</div>`;
        return;
      }

      listEl.innerHTML = rooms.slice(0, 15).map(r => {
        const stCls = r.status === "waiting"
          ? "exam-status-waiting"
          : (r.status === "open" ? "exam-status-open" : "exam-status-closed");
        const stLabel = r.status === "waiting"
          ? "🟡 Phòng chờ"
          : (r.status === "open" ? "🟢 Đang thi" : "🔴 Đã kết thúc");
        return `
          <div class="saved-item">
            <div class="saved-item-header">
              <div>
                <div class="saved-title">${window.escapeHtml(r.title)} <span class="account-id-badge" style="margin-left:6px;">Mã: ${window.escapeHtml(r.code)}</span></div>
                <div class="saved-meta" style="margin-top:5px;">
                  <span class="exam-status-badge ${stCls}">${stLabel}</span>
                  <span>📝 ${r.questionCount} câu</span>
                  <span>⏱️ ${r.durationMin} phút</span>
                  <span>👥 Tối đa ${r.maxStudents} người</span>
                  <span>${r.antiCheatEnabled === false ? "🟢 Tắt chống gian lận" : (r.maxViolations > 0 ? "🛡️ Thu bài sau " + r.maxViolations + " lỗi" : "🛡️ Chỉ ghi nhận lỗi")}</span>
                </div>
              </div>
              <div class="saved-actions">
                <button class="btn btn-primary btn-xs" onclick="ExamRoom.openTeacherMonitor('${r.code}')">📡 Giám sát</button>
                <button class="btn btn-soft-orange btn-xs" onclick="ExamRoom.deleteRoom('${r.code}')">🗑️ Xóa</button>
              </div>
            </div>
          </div>
        `;
      }).join("");
    } catch (err) {
      if (!window.FB.handleFirebaseQuotaError(err)) {
        listEl.innerHTML = `<div style="color:var(--wrong);">Không tải được danh sách phòng thi.</div>`;
      }
    }
  }

  function stopTeacherMonitorListeners() {
    if (monitorRoomUnsub) { monitorRoomUnsub(); monitorRoomUnsub = null; }
    if (monitorParticipantsUnsub) { monitorParticipantsUnsub(); monitorParticipantsUnsub = null; }
  }

  function openTeacherMonitor(code) {
    stopTeacherMonitorListeners();
    currentMonitorCode = code;
    currentMonitorParticipants = [];

    const { db, doc, collection, onSnapshot } = window.FB;
    window.switchView("exam-monitor");

    document.getElementById("monitor-room-code").textContent = code;

    monitorRoomUnsub = onSnapshot(doc(db, "examRooms", code), snap => {
      if (!snap.exists()) {
        window.showToast("Phòng thi không còn tồn tại.", "warn");
        showExamHub();
        return;
      }
      const r = snap.data();
      document.getElementById("monitor-room-title").textContent = r.title;
      const stEl = document.getElementById("monitor-room-status");
      const startBtn = document.getElementById("btn-start-exam-room");
      const toggleBtn = document.getElementById("btn-toggle-room-status");

      if (r.status === "waiting") {
        stEl.className = "exam-status-badge exam-status-waiting";
        stEl.textContent = "🟡 Phòng chờ — thí sinh đang vào (bấm Bắt đầu thi để khởi chạy)";
        startBtn?.classList.remove("hidden");
        if (toggleBtn) {
          toggleBtn.textContent = "🔒 Hủy / Đóng phòng";
          toggleBtn.dataset.nextStatus = "closed";
          toggleBtn.classList.remove("hidden");
        }
      } else if (r.status === "open") {
        stEl.className = "exam-status-badge exam-status-open";
        stEl.textContent = "🟢 Đang thi (đã chặn thí sinh vào muộn)";
        startBtn?.classList.add("hidden");
        if (toggleBtn) {
          toggleBtn.textContent = "🔒 Kết thúc & thu bài";
          toggleBtn.dataset.nextStatus = "closed";
          toggleBtn.classList.remove("hidden");
        }
      } else {
        stEl.className = "exam-status-badge exam-status-closed";
        stEl.textContent = "🔴 Đã kết thúc phòng thi";
        startBtn?.classList.add("hidden");
        if (toggleBtn) {
          toggleBtn.textContent = "🟡 Mở lại phòng chờ";
          toggleBtn.dataset.nextStatus = "waiting";
          toggleBtn.classList.remove("hidden");
        }
      }

      const acText = r.antiCheatEnabled === false
        ? "Đang TẮT"
        : (r.maxViolations > 0 ? "BẬT (tự thu bài sau " + r.maxViolations + " lỗi)" : "BẬT (chỉ ghi nhận)");
      document.getElementById("monitor-room-meta").textContent =
        `${r.questionCount} câu • ${r.durationMin} phút • Tối đa ${r.maxStudents} thí sinh • Chống gian lận: ${acText}`;
    });

    monitorParticipantsUnsub = onSnapshot(collection(db, "examRooms", code, "participants"), snap => {
      const list = snap.docs.map(d => d.data()).sort((a, b) => {
        if ((b.violationsCount || 0) !== (a.violationsCount || 0)) return (b.violationsCount || 0) - (a.violationsCount || 0);
        return (b.score || 0) - (a.score || 0);
      });
      currentMonitorParticipants = list;
      renderMonitorTable(list);
    });
  }

  function renderMonitorTable(list) {
    const tbody = document.getElementById("monitor-participants-tbody");
    const countEl = document.getElementById("monitor-participant-count");
    if (countEl) countEl.textContent = String(list.length);
    if (!tbody) return;

    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:var(--muted); padding:16px;">Chưa có thí sinh nào vào phòng chờ. Hãy gửi mã 6 ký tự cho học viên!</td></tr>`;
      return;
    }

    tbody.innerHTML = list.map(p => {
      let stLabel = "✍️ Đang làm bài";
      if (p.status === "waiting") stLabel = "⏳ Trong phòng chờ";
      else if (p.status === "kicked") stLabel = "🚫 Đã bị đuổi";
      else if (p.status === "submitted") stLabel = p.autoSubmitted ? "⚠️ Thu bài tự động" : "✅ Đã nộp bài";

      const vCount = Number(p.violationsCount || 0);
      const lastV = Array.isArray(p.violations) && p.violations.length > 0
        ? p.violations[p.violations.length - 1].detail
        : "";
      const safeName = String(p.displayName || "Thí sinh").replace(/'/g, "");
      const kickBtn = p.status !== "kicked"
        ? `<button type="button" class="btn btn-soft-orange btn-xs" onclick="ExamRoom.kickParticipant('${p.uid}', '${window.escapeHtml(safeName)}')">🚫 Đuổi</button>`
        : `<span style="font-size:0.78rem; color:var(--muted);">Đã chặn</span>`;
      return `
        <tr>
          <td>
            <strong>${window.escapeHtml(p.displayName || "Thí sinh")}</strong>
            <div class="uid-mono">${window.escapeHtml(p.accountId || p.uid)}</div>
          </td>
          <td>${stLabel}</td>
          <td><strong>${p.status === "submitted" ? `${p.score}/${p.total} (${p.percent}%)` : "—"}</strong></td>
          <td style="color:${vCount > 0 ? "var(--wrong)" : "var(--success)"}; font-weight:700;">${vCount} lỗi</td>
          <td style="font-size:0.82rem; color:var(--muted);">${window.escapeHtml(lastV || "Không có")}</td>
          <td style="font-size:0.82rem;">${p.submittedAt ? window.formatDateTime(p.submittedAt) : "—"}</td>
          <td>${kickBtn}</td>
        </tr>
      `;
    }).join("");
  }

  async function startExamRoom() {
    if (!currentMonitorCode) return;
    const count = currentMonitorParticipants.length;
    const ok = await window.openConfirmModal({
      title: "▶️ Bắt đầu thi ngay bây giờ?",
      message: `Hiện có ${count} thí sinh trong phòng chờ. Sau khi bấm Bắt đầu, cả phòng sẽ vào làm bài đồng thời và hệ thống sẽ CHẶN thí sinh vào muộn.`,
      confirmText: "Bắt đầu thi"
    });
    if (!ok) return;
    try {
      await window.FB.updateDoc(window.FB.doc(window.FB.db, "examRooms", currentMonitorCode), {
        status: "open",
        startedAt: window.FB.serverTimestamp(),
        startedMs: Date.now()
      });
      window.showToast("▶️ Đã bắt đầu thi! Thí sinh vào muộn đã bị chặn.", "info");
    } catch (err) {
      window.FB.handleFirebaseQuotaError(err);
    }
  }

  async function toggleRoomStatus() {
    if (!currentMonitorCode) return;
    const btn = document.getElementById("btn-toggle-room-status");
    const nextStatus = btn?.dataset.nextStatus || "closed";
    try {
      await window.FB.updateDoc(window.FB.doc(window.FB.db, "examRooms", currentMonitorCode), {
        status: nextStatus
      });
      const msg = nextStatus === "closed"
        ? "🔒 Đã đóng phòng thi (thí sinh đang thi sẽ tự động nộp bài)."
        : "🟡 Đã mở lại phòng chờ.";
      window.showToast(msg, "info");
    } catch (err) {
      window.FB.handleFirebaseQuotaError(err);
    }
  }

  async function kickParticipant(uid, displayName) {
    if (!currentMonitorCode || !uid) return;
    if (!window.PlatformAuth.canManageContent()) return;
    const ok = await window.openConfirmModal({
      title: "🚫 Đuổi thí sinh khỏi phòng thi?",
      message: `Đuổi "${displayName}" khỏi phòng ${currentMonitorCode}? Thí sinh này sẽ bị thoát ngay lập tức và CHẶN không thể dùng mã vào lại phòng này nữa.`,
      confirmText: "Đuổi & Chặn",
      danger: true
    });
    if (!ok) return;
    try {
      await window.FB.updateDoc(window.FB.doc(window.FB.db, "examRooms", currentMonitorCode, "participants", uid), {
        status: "kicked",
        kickedAt: new Date().toISOString(),
        kickedBy: window.PlatformAuth.getCurrentUser()?.uid || ""
      });
      window.showToast(`🚫 Đã đuổi và chặn "${displayName}" khỏi phòng ${currentMonitorCode}.`, "info");
    } catch (err) {
      if (!window.FB.handleFirebaseQuotaError(err)) {
        window.showToast("❌ Không thể đuổi thí sinh: " + (err.message || err), "warn");
      }
    }
  }

  async function deleteRoom(code) {
    const ok = await window.openConfirmModal({
      title: "🗑️ Xóa phòng thi?",
      message: `Xóa phòng thi mã ${code}? Thao tác này không thể hoàn tác.`,
      confirmText: "Xóa phòng",
      danger: true
    });
    if (!ok) return;
    try {
      await window.FB.deleteDoc(window.FB.doc(window.FB.db, "examRooms", code));
      window.showToast(`🗑️ Đã xóa phòng thi ${code}.`, "info");
      loadTeacherRoomsList();
    } catch (err) {
      window.FB.handleFirebaseQuotaError(err);
    }
  }

  function exportMonitorCSV() {
    if (!currentMonitorParticipants.length) {
      window.showToast("Chưa có dữ liệu thí sinh để xuất CSV.", "warn");
      return;
    }
    const headers = ["AccountID", "HoTen", "TrangThai", "Diem", "TongCau", "TiLe%", "SoLanViPham", "ThoiGianNop"];
    const rows = currentMonitorParticipants.map(p => [
      p.accountId || p.uid,
      `"${String(p.displayName || "").replace(/"/g, '""')}"`,
      p.status === "submitted" ? (p.autoSubmitted ? "Thu bai tu dong" : "Da nop") : (p.status === "waiting" ? "Phong cho" : "Dang lam"),
      p.score ?? 0,
      p.total ?? 0,
      p.percent ?? 0,
      p.violationsCount ?? 0,
      p.submittedAt || ""
    ].join(","));
    const csv = "\uFEFF" + [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ket-qua-phong-thi-${currentMonitorCode}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function copyRoomCode() {
    if (!currentMonitorCode) return;
    navigator.clipboard?.writeText(currentMonitorCode).then(() => {
      window.showToast(`📋 Đã chép mã phòng ${currentMonitorCode}!`, "info");
    }).catch(() => {});
  }

  // --- PHẦN THÍ SINH VÀO PHÒNG CHỜ & LÀM BÀI THI CÓ CHỐNG GIAN LẬN ---
  function stopStudentPartListener() {
    if (studentPartUnsub) { studentPartUnsub(); studentPartUnsub = null; }
  }

  function stopWaitListener() {
    if (waitRoomUnsub) { waitRoomUnsub(); waitRoomUnsub = null; }
    stopStudentPartListener();
    waitingExamCode = null;
  }

  function startKickWatcher(code) {
    stopStudentPartListener();
    const uid = window.PlatformAuth.getCurrentUser()?.uid;
    if (!uid || !window.FB?.db) return;
    studentPartUnsub = window.FB.onSnapshot(
      window.FB.doc(window.FB.db, "examRooms", code, "participants", uid),
      snap => {
        if (!snap.exists()) return;
        if (snap.data().status === "kicked") {
          forceAbortExam();
          window.showToast("🚫 Bạn đã bị Giáo viên / Admin mời ra khỏi phòng thi này!", "warn", 6500);
          showExamHub();
        }
      }
    );
  }

  function leaveWaitingRoom() {
    stopWaitListener();
    showExamHub();
  }

  async function joinRoomByCode() {
    const input = document.getElementById("join-room-code-input");
    const statusEl = document.getElementById("exam-join-status");
    const code = String(input?.value || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");

    const setStatus = (type, msg) => {
      if (!statusEl) return;
      statusEl.className = "status-banner " + type;
      statusEl.textContent = msg;
      statusEl.classList.remove("hidden");
    };

    if (code.length !== 6) {
      setStatus("err", "⚠️ Mã phòng thi phải gồm đúng 6 ký tự.");
      return;
    }

    setStatus("info", "⏳ Đang kiểm tra phòng thi...");
    try {
      const { db, doc, getDoc, setDoc, serverTimestamp } = window.FB;
      const roomRef = doc(db, "examRooms", code);
      const roomSnap = await getDoc(roomRef);

      if (!roomSnap.exists()) {
        setStatus("err", "❌ Không tìm thấy phòng thi với mã này.");
        return;
      }

      const room = roomSnap.data();
      const profile = window.PlatformAuth.getCurrentProfile();
      const myPartRef = doc(db, "examRooms", code, "participants", profile.uid);
      const myPartSnap = await getDoc(myPartRef);

      if (myPartSnap.exists() && myPartSnap.data().status === "kicked") {
        setStatus("err", "🚫 Bạn đã bị Giáo viên / Admin đuổi khỏi phòng thi này và không thể tham gia lại.");
        return;
      }

      if (myPartSnap.exists() && myPartSnap.data().status === "submitted") {
        const prev = myPartSnap.data();
        setStatus("info", `✅ Bạn đã nộp bài phòng này rồi! Kết quả: ${prev.score}/${prev.total} (${prev.percent}%).`);
        return;
      }

      if (room.status === "closed") {
        setStatus("err", "🔒 Phòng thi này đã kết thúc.");
        return;
      }

      // CHẶN THÍ SINH VÀO MUỘN nếu phòng đã bấm Bắt đầu thi (open)
      if (room.status === "open") {
        const wasAlreadyIn = myPartSnap.exists() && ["waiting", "in_progress"].includes(myPartSnap.data().status);
        if (!wasAlreadyIn) {
          setStatus("err", "🚫 Phòng thi đã bắt đầu — hệ thống chặn thí sinh vào muộn!");
          return;
        }
        await setDoc(myPartRef, { status: "in_progress" }, { merge: true });
        startStudentExamSession(code, room);
        return;
      }

      // Trạng thái phòng chờ (waiting)
      const acRuleNote = room.antiCheatEnabled === false
        ? "• Chống gian lận: Đang TẮT (phòng luyện tập)."
        : "• Quy chế chống gian lận: Toàn màn hình; không chuyển tab, không mở thanh bên/chia đôi màn hình, không copy/paste, không bật dịch tự động.";
      const ok = await window.openConfirmModal({
        title: `⏳ Vào phòng chờ: ${room.title}`,
        message: `• Mã phòng: ${code}\n• Số câu: ${room.questionCount} câu • Thời gian: ${room.durationMin} phút\n• Bạn sẽ đợi trong Phòng chờ cho đến khi Giáo viên bấm "Bắt đầu thi".\n${acRuleNote}`,
        confirmText: "Vào phòng chờ"
      });
      if (!ok) return;

      await setDoc(myPartRef, {
        uid: profile.uid,
        accountId: profile.accountId,
        displayName: profile.displayName,
        status: "waiting",
        score: 0,
        total: (room.questions || []).length,
        percent: 0,
        violationsCount: 0,
        violations: [],
        joinedAt: serverTimestamp()
      }, { merge: true });

      enterStudentWaitingRoom(code, room);
    } catch (err) {
      if (!window.FB.handleFirebaseQuotaError(err)) {
        setStatus("err", "❌ Không thể vào phòng thi: " + (err.message || err));
      }
    }
  }

  function enterStudentWaitingRoom(code, room) {
    stopWaitListener();
    waitingExamCode = code;

    document.getElementById("wait-room-title").textContent = room.title || "Phòng chờ thi";
    document.getElementById("wait-room-code").textContent = code;
    const waitAcLabel = room.antiCheatEnabled === false
      ? "🟢 Chống gian lận: Tắt"
      : (room.maxViolations > 0 ? "🛡️ Tự thu bài sau " + room.maxViolations + " lỗi" : "🛡️ Giám sát vi phạm");
    document.getElementById("wait-room-meta").textContent =
      `📝 ${room.questionCount} câu • ⏱️ ${room.durationMin} phút • ${waitAcLabel}`;

    window.switchView("exam-wait");
    startKickWatcher(code);

    const { db, doc, onSnapshot, updateDoc } = window.FB;
    waitRoomUnsub = onSnapshot(doc(db, "examRooms", code), async snap => {
      if (waitingExamCode !== code) return;
      if (!snap.exists()) {
        stopWaitListener();
        window.showToast("⚠️ Phòng thi đã bị xóa bởi Giáo viên.", "warn");
        showExamHub();
        return;
      }
      const latestRoom = snap.data();
      if (latestRoom.status === "closed") {
        stopWaitListener();
        window.showToast("🔒 Giáo viên đã đóng phòng thi.", "warn");
        showExamHub();
        return;
      }
      if (latestRoom.status === "open") {
        stopWaitListener();
        const uid = window.PlatformAuth.getCurrentUser()?.uid;
        if (uid) {
          await updateDoc(doc(db, "examRooms", code, "participants", uid), { status: "in_progress" }).catch(() => {});
        }
        window.showToast("🚀 Giáo viên đã bắt đầu thi! Chúc bạn làm bài tốt!", "info");
        startStudentExamSession(code, latestRoom);
      }
    });
  }

  function startStudentExamSession(code, room) {
    takingExam = true;
    examSubmitted = false;
    examCode = code;
    examRoomData = room;
    examCustomTypesMap = {};
    if (Array.isArray(room.customTypes)) {
      room.customTypes.forEach(ct => {
        if (ct && ct.id) examCustomTypesMap[String(ct.id).toLowerCase()] = ct;
      });
    }
    // Xáo trộn ngẫu nhiên thứ tự câu hỏi và đáp án cho từng thí sinh
    const shuffledRaw = typeof window.shuffle === "function"
      ? window.shuffle(room.questions || [])
      : [...(room.questions || [])];
    examQuestions = shuffledRaw.map(q => window.cloneWithShuffledOptions(q, false, false));
    examAnswers = new Array(examQuestions.length).fill(null);
    examIdx = 0;
    examSecondsLeft = Number(room.durationMin || 20) * 60;

    const acEnabled = room.antiCheatEnabled !== false;
    document.getElementById("exam-take-title").textContent = `${room.title} (${code})`;
    if (acEnabled) {
      updateViolationPill(0, room.maxViolations);
    } else {
      const pillEl = document.getElementById("exam-violation-pill");
      if (pillEl) pillEl.textContent = "🟢 Chống gian lận: Tắt";
    }

    window.switchView("exam-take");
    renderExamQuestion();
    startExamTimer();
    startKickWatcher(code);

    if (studentRoomUnsub) studentRoomUnsub();
    studentRoomUnsub = window.FB.onSnapshot(window.FB.doc(window.FB.db, "examRooms", code), snap => {
      if (!takingExam || examSubmitted) return;
      if (!snap.exists() || snap.data().status === "closed") {
        submitStudentExam(true, "Giáo viên đã kết thúc phòng thi.");
      }
    });

    if (acEnabled) {
      window.AntiCheat.start({
        limit: Number(room.maxViolations ?? 3),
        onViolation: (entry, count, limit) => {
          updateViolationPill(count, limit);
          pushViolationToFirestore(count, window.AntiCheat.getViolations());
        },
        onAutoSubmit: (allV, reason) => {
          submitStudentExam(true, reason);
        }
      });
    } else {
      window.AntiCheat.stop();
    }
  }

  function updateViolationPill(count, limit) {
    const el = document.getElementById("exam-violation-pill");
    if (!el) return;
    el.textContent = limit > 0 ? `🛡️ Vi phạm: ${count}/${limit}` : `🛡️ Vi phạm: ${count}`;
  }

  async function pushViolationToFirestore(count, list) {
    if (!examCode || !window.PlatformAuth.getCurrentUser()) return;
    try {
      const uid = window.PlatformAuth.getCurrentUser().uid;
      await window.FB.updateDoc(window.FB.doc(window.FB.db, "examRooms", examCode, "participants", uid), {
        violationsCount: count,
        violations: list.slice(-10)
      });
    } catch (_) {}
  }

  function startExamTimer() {
    clearInterval(examTimerInterval);
    const renderTimer = () => {
      const m = Math.floor(examSecondsLeft / 60);
      const s = examSecondsLeft % 60;
      const el = document.getElementById("exam-timer-display");
      if (el) el.textContent = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    };
    renderTimer();
    examTimerInterval = setInterval(() => {
      if (!takingExam || examSubmitted) {
        clearInterval(examTimerInterval);
        return;
      }
      examSecondsLeft--;
      renderTimer();
      if (examSecondsLeft <= 0) {
        clearInterval(examTimerInterval);
        submitStudentExam(true, "Hết thời gian làm bài.");
      }
    }, 1000);
  }

  function renderExamNavDots() {
    const navEl = document.getElementById("exam-q-nav");
    if (!navEl) return;
    navEl.innerHTML = examQuestions.map((_, i) => {
      const isCur = i === examIdx;
      const isAns = examAnswers[i] !== null && examAnswers[i] !== "";
      return `<button type="button" class="exam-q-dot ${isCur ? "current" : ""} ${isAns ? "answered" : ""}" onclick="ExamRoom.jumpToExamQ(${i})">${i + 1}</button>`;
    }).join("");
  }

  function jumpToExamQ(idx) {
    saveCurrentInputBeforeMove();
    if (idx >= 0 && idx < examQuestions.length) {
      examIdx = idx;
      renderExamQuestion();
    }
  }

  function saveCurrentInputBeforeMove() {
    const q = examQuestions[examIdx];
    if (!q) return;
    const mode = window.getEffectiveRenderMode(q, examCustomTypesMap);
    if (mode === "fill" || mode === "rewrite" || mode === "input") {
      const val = window.sanitizeText(document.getElementById("exam-text-input")?.value || "", 300);
      examAnswers[examIdx] = val || null;
    }
  }

  function renderExamQuestion() {
    const q = examQuestions[examIdx];
    if (!q) return;
    const mode = window.getEffectiveRenderMode(q, examCustomTypesMap);
    const typeMeta = window.getQuestionTypeMeta(q, examCustomTypesMap);
    const letters = ["A", "B", "C", "D", "E", "F"];

    document.getElementById("exam-q-counter").textContent = `Câu ${examIdx + 1} / ${examQuestions.length}`;
    document.getElementById("exam-q-type").textContent = `${typeMeta.icon || "📝"} ${typeMeta.name || "Câu hỏi"}`;
    document.getElementById("exam-q-text").textContent = q.q;

    const area = document.getElementById("exam-answer-container");
    const savedAns = examAnswers[examIdx];

    if (mode === "mcq" || mode === "choice") {
      area.innerHTML = `<div class="options-list">${(q.options || []).map((opt, idx) => `
        <button type="button" class="option-btn ${savedAns === idx ? "correct" : ""}" onclick="ExamRoom.pickMcq(${idx})">
          <span class="option-letter">${letters[idx] || idx + 1}</span>
          <span>${window.escapeHtml(opt)}</span>
        </button>
      `).join("")}</div>`;
    } else if (mode === "fill" || mode === "input") {
      area.innerHTML = `
        <input type="text" id="exam-text-input" class="form-input" value="${window.escapeHtml(savedAns || "")}" placeholder="Nhập đáp án của bạn..." autocomplete="off" oninput="ExamRoom.onExamTextInput(this.value)" />
      `;
    } else if (mode === "rewrite") {
      area.innerHTML = `
        <div class="rewrite-prompt-box">
          <div><strong>Câu gốc:</strong> ${window.escapeHtml(q.prompt || "")}</div>
          ${q.instruction ? `<div class="rewrite-instruction-tag">🎯 ${window.escapeHtml(q.instruction)}</div>` : ""}
        </div>
        <input type="text" id="exam-text-input" class="form-input" value="${window.escapeHtml(savedAns || "")}" placeholder="Nhập câu viết lại hoàn chỉnh..." autocomplete="off" oninput="ExamRoom.onExamTextInput(this.value)" />
      `;
    } else if (mode === "order") {
      examOrderPicked = Array.isArray(savedAns) ? [...savedAns] : [];
      area.innerHTML = `
        <div class="order-zone-label">📝 Câu bạn ghép (bấm từ để gỡ):</div>
        <div id="exam-order-zone" class="order-answer-zone"></div>
        <div class="order-zone-label">🧩 Chọn thẻ từ:</div>
        <div id="exam-order-bank" class="order-bank-zone"></div>
        <button type="button" class="btn btn-outline btn-xs" onclick="ExamRoom.resetExamOrder()">↺ Xếp lại</button>
      `;
      renderExamOrderZones();
    }

    document.getElementById("btn-exam-prev").disabled = examIdx <= 0;
    document.getElementById("btn-exam-next").textContent = examIdx === examQuestions.length - 1 ? "Hoàn tất →" : "Câu sau →";
    renderExamNavDots();
  }

  function pickMcq(idx) {
    examAnswers[examIdx] = idx;
    renderExamQuestion();
  }

  function onExamTextInput(val) {
    examAnswers[examIdx] = window.sanitizeText(val, 300) || null;
    renderExamNavDots();
  }

  function renderExamOrderZones() {
    const q = examQuestions[examIdx];
    const words = q.words || [];
    const zone = document.getElementById("exam-order-zone");
    const bank = document.getElementById("exam-order-bank");
    if (!zone || !bank) return;

    zone.innerHTML = examOrderPicked.length === 0
      ? `<span style="color:var(--muted); font-size:0.86rem;">Bấm thẻ từ bên dưới để ghép...</span>`
      : examOrderPicked.map((wi, pos) => `<button type="button" class="word-chip placed" onclick="ExamRoom.removeExamOrderWord(${pos})">${window.escapeHtml(words[wi])}</button>`).join("");

    bank.innerHTML = words.map((w, idx) => examOrderPicked.includes(idx)
      ? ""
      : `<button type="button" class="word-chip" onclick="ExamRoom.pickExamOrderWord(${idx})">${window.escapeHtml(w)}</button>`
    ).join("");
  }

  function pickExamOrderWord(wi) {
    if (!examOrderPicked.includes(wi)) {
      examOrderPicked.push(wi);
      examAnswers[examIdx] = [...examOrderPicked];
      renderExamOrderZones();
      renderExamNavDots();
    }
  }

  function removeExamOrderWord(pos) {
    examOrderPicked.splice(pos, 1);
    examAnswers[examIdx] = examOrderPicked.length > 0 ? [...examOrderPicked] : null;
    renderExamOrderZones();
    renderExamNavDots();
  }

  function resetExamOrder() {
    examOrderPicked = [];
    examAnswers[examIdx] = null;
    renderExamOrderZones();
    renderExamNavDots();
  }

  function prevExamQ() {
    jumpToExamQ(examIdx - 1);
  }

  function nextExamQ() {
    saveCurrentInputBeforeMove();
    if (examIdx < examQuestions.length - 1) {
      examIdx++;
      renderExamQuestion();
    } else {
      confirmSubmitExam();
    }
  }

  async function confirmSubmitExam() {
    saveCurrentInputBeforeMove();
    const unanswered = examAnswers.filter(a => a === null || a === "" || (Array.isArray(a) && a.length === 0)).length;
    const ok = await window.openConfirmModal({
      title: "📩 Xác nhận nộp bài thi?",
      message: unanswered > 0
        ? `Bạn còn ${unanswered} câu chưa trả lời. Bạn có chắc chắn muốn nộp bài ngay bây giờ không?`
        : "Bạn đã hoàn thành tất cả các câu hỏi. Xác nhận nộp bài thi?",
      confirmText: "Nộp bài ngay"
    });
    if (ok) submitStudentExam(false, "");
  }

  async function submitStudentExam(autoSubmitted = false, reason = "") {
    if (examSubmitted) return;
    examSubmitted = true;
    takingExam = false;
    saveCurrentInputBeforeMove();
    clearInterval(examTimerInterval);
    if (studentRoomUnsub) { studentRoomUnsub(); studentRoomUnsub = null; }
    stopStudentPartListener();

    const violations = window.AntiCheat.getViolations();
    window.AntiCheat.stop();

    let correctCount = 0;
    examQuestions.forEach((q, i) => {
      const mode = window.getEffectiveRenderMode(q, examCustomTypesMap);
      const ans = examAnswers[i];
      let ok = false;
      if (mode === "mcq" || mode === "choice") {
        q.userAnswer = ans;
        ok = ans === q.ans;
      } else if (mode === "order") {
        const str = Array.isArray(ans) ? ans.map(idx => (q.words || [])[idx]).join(" ").trim() : "";
        q.userAnswer = str;
        ok = window.checkTextAnswerMatch(str, q.answers || [q.answer]);
      } else {
        q.userAnswer = ans || "";
        ok = window.checkTextAnswerMatch(q.userAnswer, q.answers || []);
      }
      q.isUserCorrect = ok;
      if (ok) correctCount++;
    });

    const total = examQuestions.length;
    const percent = total > 0 ? Math.round((correctCount / total) * 100) : 0;

    try {
      const uid = window.PlatformAuth.getCurrentUser().uid;
      await window.FB.updateDoc(window.FB.doc(window.FB.db, "examRooms", examCode, "participants", uid), {
        status: "submitted",
        autoSubmitted: Boolean(autoSubmitted),
        autoSubmitReason: reason || "",
        score: correctCount,
        total,
        percent,
        violationsCount: violations.length,
        violations: violations.slice(-10),
        submittedAt: new Date().toISOString()
      });
    } catch (err) {
      window.FB.handleFirebaseQuotaError(err);
    }

    document.getElementById("exam-done-score").textContent = `${correctCount}/${total} (${percent}%)`;
    document.getElementById("exam-done-note").textContent = autoSubmitted
      ? `⚠️ Bài thi đã tự động nộp: ${reason} • Số lỗi vi phạm: ${violations.length}`
      : `✅ Đã nộp bài thành công cho phòng ${examCode}! Số lỗi vi phạm: ${violations.length}`;
    window.switchView("exam-done");
  }

  function forceAbortExam() {
    takingExam = false;
    examSubmitted = true;
    stopWaitListener();
    clearInterval(examTimerInterval);
    if (studentRoomUnsub) { studentRoomUnsub(); studentRoomUnsub = null; }
    window.AntiCheat.stop();
  }

  return {
    showExamHub,
    onRoomSourceChange,
    onAntiCheatToggle,
    loadExamSetsDropdown,
    createExamRoom,
    loadTeacherRoomsList,
    openTeacherMonitor,
    stopTeacherMonitorListeners,
    startExamRoom,
    toggleRoomStatus,
    kickParticipant,
    deleteRoom,
    exportMonitorCSV,
    copyRoomCode,
    joinRoomByCode,
    leaveWaitingRoom,
    jumpToExamQ,
    pickMcq,
    onExamTextInput,
    pickExamOrderWord,
    removeExamOrderWord,
    resetExamOrder,
    prevExamQ,
    nextExamQ,
    confirmSubmitExam,
    forceAbortExam,
    isTakingExam: () => takingExam
  };
})();
