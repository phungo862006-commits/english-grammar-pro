// =========================================================
// EXAM-ROOM.JS — PHÒNG THI 40–60 NGƯỜI THỜI GIAN THỰC (SPARK FREE-TIER)
// Giáo viên: tạo phòng mã 6 ký tự, giám sát live vi phạm & điểm, xuất CSV
// Thí sinh: nhập mã phòng, thi đủ 4 kiểu bài + đồng hồ đếm ngược + Anti-Cheat
// =========================================================

window.ExamRoom = (() => {
  let monitorRoomUnsub = null;
  let monitorParticipantsUnsub = null;
  let studentRoomUnsub = null;

  let currentMonitorCode = null;
  let currentMonitorParticipants = [];

  // Trạng thái thí sinh đang làm bài thi
  let takingExam = false;
  let examCode = null;
  let examRoomData = null;
  let examQuestions = [];
  let examAnswers = []; // Lưu câu trả lời của thí sinh cho từng câu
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
    const canManage = window.PlatformAuth.canManageContent();
    document.getElementById("exam-teacher-section")?.classList.toggle("hidden", !canManage);
    document.getElementById("exam-join-status")?.classList.add("hidden");
    if (canManage) {
      loadTeacherRoomsList();
    }
    window.switchView("exam-hub");
  }

  // --- PHẦN GIÁO VIÊN / QUẢN LÝ TẠO & GIÁM SÁT PHÒNG THI ---
  async function createExamRoom() {
    if (!window.PlatformAuth.canManageContent()) return;
    const title = window.sanitizeText(document.getElementById("room-title-input")?.value || "", 80) || "Bài kiểm tra trực tuyến";
    const count = Number(document.getElementById("room-count-select")?.value || 20);
    const level = document.getElementById("room-level-select")?.value || "all";
    const durationMin = Math.max(5, Math.min(120, Number(document.getElementById("room-duration-input")?.value || 20)));
    const maxStudents = Math.max(5, Math.min(60, Number(document.getElementById("room-max-students-input")?.value || 60)));
    const maxViolations = Number(document.getElementById("room-max-violations-select")?.value ?? 3);

    // Tạo bộ câu hỏi từ ngân hàng hiện có (đủ 4 kiểu bài)
    const prevCount = window.currentQuestionCount;
    window.currentQuestionCount = count;
    const builtQs = window.buildQuizQuestionsFromBank(level, window.TOPICS.map(t => t.id), window.QUESTION_TYPES.map(t => t.id));
    window.currentQuestionCount = prevCount;

    if (!builtQs || builtQs.length === 0) {
      window.showToast("⚠️ Không đủ câu hỏi trong Ngân hàng để tạo phòng thi.", "warn");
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
        level,
        questionCount: builtQs.length,
        durationMin,
        maxStudents,
        maxViolations,
        status: "open", // open | closed
        hostUid: profile.uid,
        hostAccountId: profile.accountId,
        hostName: profile.displayName,
        questions: builtQs,
        createdAt: serverTimestamp(),
        createdMs: Date.now()
      });

      window.showToast(`✅ Đã tạo phòng thi mã ${code} (${builtQs.length} câu, tối đa ${maxStudents} thí sinh)!`, "info");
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
        const stCls = r.status === "open" ? "exam-status-open" : "exam-status-closed";
        const stLabel = r.status === "open" ? "🟢 Đang mở" : "🔴 Đã đóng";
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
                  <span>🛡️ Giới hạn ${r.maxViolations > 0 ? r.maxViolations + " lỗi" : "chỉ ghi nhận"}</span>
                </div>
              </div>
              <div class="saved-actions">
                <button class="btn btn-primary btn-xs" onclick="ExamRoom.openTeacherMonitor('${r.code}')">📡 Giám sát phòng</button>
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
      const isOpen = r.status === "open";
      const stEl = document.getElementById("monitor-room-status");
      stEl.className = "exam-status-badge " + (isOpen ? "exam-status-open" : "exam-status-closed");
      stEl.textContent = isOpen ? "🟢 Đang mở nhận thí sinh" : "🔴 Đã đóng phòng thi";
      const toggleBtn = document.getElementById("btn-toggle-room-status");
      if (toggleBtn) {
        toggleBtn.textContent = isOpen ? "🔒 Đóng phòng & thu bài" : "🔓 Mở lại phòng thi";
        toggleBtn.dataset.nextStatus = isOpen ? "closed" : "open";
      }
      document.getElementById("monitor-room-meta").textContent =
        `${r.questionCount} câu • ${r.durationMin} phút • Tối đa ${r.maxStudents} thí sinh • Chống gian lận: ${r.maxViolations > 0 ? "Tự thu bài sau " + r.maxViolations + " lỗi" : "Chỉ ghi nhận"}`;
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
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:var(--muted); padding:18px;">Chưa có thí sinh nào vào phòng. Hãy gửi mã phòng 6 ký tự cho học viên!</td></tr>`;
      return;
    }

    tbody.innerHTML = list.map(p => {
      const stLabel = p.status === "submitted"
        ? (p.autoSubmitted ? "⚠️ Thu bài tự động" : "✅ Đã nộp bài")
        : "✍️ Đang làm bài";
      const vCount = Number(p.violationsCount || 0);
      const lastV = Array.isArray(p.violations) && p.violations.length > 0
        ? p.violations[p.violations.length - 1].detail
        : "";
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
        </tr>
      `;
    }).join("");
  }

  async function toggleRoomStatus() {
    if (!currentMonitorCode) return;
    const btn = document.getElementById("btn-toggle-room-status");
    const nextStatus = btn?.dataset.nextStatus || "closed";
    try {
      await window.FB.updateDoc(window.FB.doc(window.FB.db, "examRooms", currentMonitorCode), {
        status: nextStatus
      });
      window.showToast(nextStatus === "closed" ? "🔒 Đã đóng phòng thi (thí sinh đang thi sẽ tự động nộp bài)." : "🔓 Đã mở lại phòng thi.", "info");
    } catch (err) {
      window.FB.handleFirebaseQuotaError(err);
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
      p.status === "submitted" ? (p.autoSubmitted ? "Thu bai tu dong" : "Da nop") : "Dang lam",
      p.score ?? 0,
      p.total ?? 0,
      p.percent ?? 0,
      p.violationsCount ?? 0,
      p.submittedAt || ""
    ].join(","));
    const csv = "﻿" + [headers.join(","), ...rows].join("
");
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

  // --- PHẦN THÍ SINH VÀO PHÒNG & LÀM BÀI THI CÓ CHỐNG GIAN LẬN ---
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
      const { db, doc, getDoc, collection, getDocs, setDoc, serverTimestamp } = window.FB;
      const roomRef = doc(db, "examRooms", code);
      const roomSnap = await getDoc(roomRef);

      if (!roomSnap.exists()) {
        setStatus("err", "❌ Không tìm thấy phòng thi với mã này.");
        return;
      }

      const room = roomSnap.data();
      if (room.status !== "open") {
        setStatus("err", "🔒 Phòng thi này đã đóng.");
        return;
      }

      const profile = window.PlatformAuth.getCurrentProfile();
      const myPartRef = doc(db, "examRooms", code, "participants", profile.uid);
      const myPartSnap = await getDoc(myPartRef);

      if (myPartSnap.exists() && myPartSnap.data().status === "submitted") {
        const prev = myPartSnap.data();
        setStatus("info", `✅ Bạn đã nộp bài phòng này rồi! Kết quả: ${prev.score}/${prev.total} (${prev.percent}%).`);
        return;
      }

      if (!myPartSnap.exists()) {
        const allSnap = await getDocs(collection(db, "examRooms", code, "participants"));
        if (allSnap.size >= Number(room.maxStudents || 60)) {
          setStatus("err", `🚫 Phòng thi đã đầy (${room.maxStudents}/${room.maxStudents} thí sinh).`);
          return;
        }
      }

      const ok = await window.openConfirmModal({
        title: `🏫 Vào phòng thi: ${room.title}`,
        message: `• Mã phòng: ${code}
• Số câu: ${room.questionCount} câu • Thời gian: ${room.durationMin} phút
• Quy chế chống gian lận: Bắt buộc Toàn màn hình; không chuyển tab, không mở cửa sổ nổi, không copy/paste, không bật dịch tự động.
• ${room.maxViolations > 0 ? `Vi phạm ${room.maxViolations} lần sẽ TỰ ĐỘNG THU BÀI.` : "Mọi vi phạm sẽ được ghi nhận gửi Giáo viên."}`,
        confirmText: "Bật toàn màn hình & Bắt đầu thi"
      });
      if (!ok) return;

      await setDoc(myPartRef, {
        uid: profile.uid,
        accountId: profile.accountId,
        displayName: profile.displayName,
        status: "in_progress",
        score: 0,
        total: room.questions.length,
        percent: 0,
        violationsCount: 0,
        violations: [],
        joinedAt: serverTimestamp()
      }, { merge: true });

      startStudentExamSession(code, room);
    } catch (err) {
      if (!window.FB.handleFirebaseQuotaError(err)) {
        setStatus("err", "❌ Không thể vào phòng thi: " + (err.message || err));
      }
    }
  }

  function startStudentExamSession(code, room) {
    takingExam = true;
    examSubmitted = false;
    examCode = code;
    examRoomData = room;
    examQuestions = room.questions.map(q => window.cloneWithShuffledOptions(q, false, false));
    examAnswers = new Array(examQuestions.length).fill(null);
    examIdx = 0;
    examSecondsLeft = Number(room.durationMin || 20) * 60;

    document.getElementById("exam-take-title").textContent = `${room.title} (${code})`;
    updateViolationPill(0, room.maxViolations);

    window.switchView("exam-take");
    renderExamQuestion();
    startExamTimer();

    // Lắng nghe trạng thái phòng: nếu Giáo viên đóng phòng -> tự nộp bài
    if (studentRoomUnsub) studentRoomUnsub();
    studentRoomUnsub = window.FB.onSnapshot(window.FB.doc(window.FB.db, "examRooms", code), snap => {
      if (!takingExam || examSubmitted) return;
      if (!snap.exists() || snap.data().status === "closed") {
        submitStudentExam(true, "Giáo viên đã kết thúc phòng thi.");
      }
    });

    // Bật hệ thống Anti-Cheat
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
    const qt = window.getQuestionType(q);
    if (qt === "fill" || qt === "rewrite") {
      const val = window.sanitizeText(document.getElementById("exam-text-input")?.value || "", 300);
      examAnswers[examIdx] = val || null;
    }
  }

  function renderExamQuestion() {
    const q = examQuestions[examIdx];
    if (!q) return;
    const qt = window.getQuestionType(q);
    const typeMeta = window.QUESTION_TYPE_MAP[qt] || window.QUESTION_TYPES[0];
    const letters = ["A", "B", "C", "D"];

    document.getElementById("exam-q-counter").textContent = `Câu ${examIdx + 1} / ${examQuestions.length}`;
    document.getElementById("exam-q-type").textContent = `${typeMeta.icon} ${typeMeta.name}`;
    document.getElementById("exam-q-text").textContent = q.q;

    const area = document.getElementById("exam-answer-container");
    const savedAns = examAnswers[examIdx];

    if (qt === "mcq") {
      area.innerHTML = `<div class="options-list">${q.options.map((opt, idx) => `
        <button type="button" class="option-btn ${savedAns === idx ? "correct" : ""}" onclick="ExamRoom.pickMcq(${idx})">
          <span class="option-letter">${letters[idx]}</span>
          <span>${window.escapeHtml(opt)}</span>
        </button>
      `).join("")}</div>`;
    } else if (qt === "fill") {
      area.innerHTML = `
        <input type="text" id="exam-text-input" class="form-input" value="${window.escapeHtml(savedAns || "")}" placeholder="Nhập đáp án cần điền..." autocomplete="off" oninput="ExamRoom.onExamTextInput(this.value)" />
      `;
    } else if (qt === "rewrite") {
      area.innerHTML = `
        <div class="rewrite-prompt-box">
          <div><strong>Câu gốc:</strong> ${window.escapeHtml(q.prompt || "")}</div>
          ${q.instruction ? `<div class="rewrite-instruction-tag">🎯 ${window.escapeHtml(q.instruction)}</div>` : ""}
        </div>
        <input type="text" id="exam-text-input" class="form-input" value="${window.escapeHtml(savedAns || "")}" placeholder="Nhập câu viết lại hoàn chỉnh..." autocomplete="off" oninput="ExamRoom.onExamTextInput(this.value)" />
      `;
    } else if (qt === "order") {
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

    const violations = window.AntiCheat.getViolations();
    window.AntiCheat.stop();

    // Chấm điểm toàn bài
    let correctCount = 0;
    examQuestions.forEach((q, i) => {
      const qt = window.getQuestionType(q);
      const ans = examAnswers[i];
      let ok = false;
      if (qt === "mcq") {
        q.userAnswer = ans;
        ok = ans === q.ans;
      } else if (qt === "order") {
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

    // Hiển thị tóm tắt kết quả phòng thi
    document.getElementById("exam-done-score").textContent = `${correctCount}/${total} (${percent}%)`;
    document.getElementById("exam-done-note").textContent = autoSubmitted
      ? `⚠️ Bài thi đã tự động nộp: ${reason} • Số lỗi vi phạm: ${violations.length}`
      : `✅ Đã nộp bài thành công cho phòng ${examCode}! Số lỗi vi phạm: ${violations.length}`;
    window.switchView("exam-done");
  }

  function forceAbortExam() {
    takingExam = false;
    examSubmitted = true;
    clearInterval(examTimerInterval);
    if (studentRoomUnsub) { studentRoomUnsub(); studentRoomUnsub = null; }
    window.AntiCheat.stop();
  }

  return {
    showExamHub,
    createExamRoom,
    loadTeacherRoomsList,
    openTeacherMonitor,
    stopTeacherMonitorListeners,
    toggleRoomStatus,
    deleteRoom,
    exportMonitorCSV,
    copyRoomCode,
    joinRoomByCode,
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
