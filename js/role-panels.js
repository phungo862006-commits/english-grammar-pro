// =========================================================
// ROLE-PANELS.JS — PHÂN QUYỀN 3 CẤP THEO ID (ADMIN / MANAGER / USER)
// - Đề thi & Tài liệu ngoài (examSets): GV/Admin tải JSON trực tiếp, tick Share mới mở cho User;
//   tự thêm chủ đề mới (thiếu lý thuyết gắn !); tự nhận dạng kiểu bài mới (customTypes) & nhắc Admin.
// - User: Gửi đề chờ duyệt & làm các đề thi đã được Share.
// - Admin: Thông báo dạng bài mới / chủ đề thiếu lý thuyết, phân quyền theo ID, cấu hình Free-Tier gọn.
// =========================================================

window.RolePanels = (() => {
  let cachedUsersList = [];
  let cachedExamSets = [];
  let cachedAdminAlerts = [];

  const STANDARD_TYPES = ["mcq", "fill", "order", "rewrite"];

  // --- 0. PROMPT CHUYỂN FILE TÀI LIỆU TIẾNG ANH THÀNH JSON CHO GIÁO VIÊN ---
  function buildExternalDocConvertPrompt() {
    const topicsList = (window.TOPICS || [])
      .map(t => `- "${t.id}": ${t.name}`)
      .join("\n");

    return `Bạn là trợ lý chuyển đổi đề thi tiếng Anh sang định dạng JSON cho hệ thống English Grammar Basic.
Hãy đọc toàn bộ file / nội dung bài tập tiếng Anh đính kèm và chuyển thành ĐÚNG 1 đối tượng JSON hợp lệ (đặt trong khối \`\`\`json ... \`\`\`, không thêm lời dẫn bên ngoài).

DANH SÁCH CHỦ ĐỀ HIỆN CÓ TRÊN WEB (ưu tiên dùng đúng mã id nếu khớp):
${topicsList}
→ Nếu gặp câu hỏi thuộc chủ đề MỚI chưa có trong danh sách trên, hãy tự đặt mã "topic" (chữ thường không dấu, nối bằng dấu gạch dưới, vd: "conditional_type_1") và thêm trường "topicName" (tên tiếng Việt + tiếng Anh rõ ràng).

4 KIỂU BÀI CHUẨN CỦA HỆ THỐNG:
1. "mcq": Trắc nghiệm 4 đáp án -> cần "q", "options" (4 chuỗi), "ans" (0..3), "hint", "exp".
2. "fill": Điền từ vào chỗ trống _____ -> cần "q" (có _____), "answers" (mảng đáp án đúng), "hint", "exp".
3. "order": Sắp xếp từ thành câu -> cần "q", "words" (mảng từ), "answer" (câu đúng), "hint", "exp".
4. "rewrite": Viết lại câu -> cần "q", "prompt" (câu gốc), "instruction" (yêu cầu), "answers" (mảng câu đúng), "hint", "exp".

NẾU FILE ĐỀ CÓ KIỂU BÀI MỚI NGOÀI 4 KIỂU TRÊN (vd: Tìm lỗi sai, Đúng/Sai, Chia dạng từ, Phát âm, Đọc hiểu...):
- Khai báo kiểu mới đó vào mảng "customTypes" với:
  {"id": "ma_kieu_moi", "name": "Tên tiếng Việt", "icon": "🔎", "renderMode": "choice" hoặc "input"}
  + Dùng "renderMode": "choice" nếu là dạng chọn đáp án (2–6 lựa chọn trong "options" và chỉ số đúng "ans").
  + Dùng "renderMode": "input" nếu là dạng tự gõ đáp án (mảng đáp án đúng trong "answers").

CẤU TRÚC JSON TRẢ VỀ:
{
  "title": "Tên đề thi lấy theo file",
  "customTypes": [],
  "questions": [
    {
      "type": "mcq",
      "topic": "to_be",
      "topicName": "Tên chủ đề (chỉ cần nếu là chủ đề mới)",
      "level": "basic",
      "q": "Nội dung câu hỏi...",
      "options": ["A", "B", "C", "D"],
      "ans": 0,
      "translation": "Dịch nghĩa tiếng Việt",
      "hint": "Gợi ý ngắn",
      "exp": "Giải thích tiếng Việt dễ hiểu"
    }
  ]
}`;
  }

  async function copyExternalDocPrompt() {
    const text = buildExternalDocConvertPrompt();
    const previewEl = document.getElementById("examset-prompt-preview");
    if (previewEl) previewEl.value = text;
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch (_) {
      const tmp = document.createElement("textarea");
      tmp.value = text;
      tmp.style.position = "fixed";
      tmp.style.opacity = "0";
      document.body.appendChild(tmp);
      tmp.select();
      try { copied = document.execCommand("copy"); } catch (_) {}
      document.body.removeChild(tmp);
    }
    if (copied) {
      window.showToast("📋 Đã chép Prompt! Gửi kèm file đề tiếng Anh cho AI để nhận file .json.", "info");
    } else {
      window.showToast("⚠️ Hãy bôi đen và copy trực tiếp trong khung Prompt bên dưới.", "warn");
    }
  }

  function toggleExternalPromptPreview() {
    const box = document.getElementById("examset-prompt-preview");
    const btn = document.getElementById("btn-toggle-examset-prompt");
    if (!box) return;
    if (!box.value) box.value = buildExternalDocConvertPrompt();
    const hidden = box.classList.toggle("hidden");
    if (btn) btn.textContent = hidden ? "👁️ Xem prompt mẫu" : "🙈 Ẩn prompt mẫu";
  }

  // --- 1. MỤC ĐỀ THI & TÀI LIỆU NGOÀI (EXAM SETS) ---
  function showExamSetsView() {
    if (!window.PlatformAuth || !window.PlatformAuth.isOnlineMode()) {
      window.showToast("🔒 Mục Đề thi yêu cầu đăng nhập tài khoản Online (Firebase).", "warn");
      return;
    }
    const canManage = window.PlatformAuth.canManageContent();
    document.getElementById("examset-teacher-upload-card")?.classList.toggle("hidden", !canManage);
    const titleEl = document.getElementById("examsets-view-title");
    if (titleEl) {
      titleEl.textContent = canManage ? "📂 Đề thi & Tài liệu ngoài (GV / Admin)" : "📂 Đề thi được chia sẻ";
    }
    const promptEl = document.getElementById("examset-prompt-preview");
    if (promptEl) promptEl.value = buildExternalDocConvertPrompt();
    document.getElementById("examset-upload-status")?.classList.add("hidden");

    window.switchView("exam-sets");
    loadExamSetsList();
  }

  function triggerExamSetFileUpload() {
    const input = document.getElementById("examset-file-input");
    if (!input) return;
    input.value = "";
    input.click();
  }

  function handleExamSetFileUpload(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      window.showToast("⚠️ File quá lớn (tối đa 2MB).", "warn");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const area = document.getElementById("examset-json-input");
      if (area) area.value = String(reader.result || "");
      const titleInput = document.getElementById("examset-title-input");
      if (titleInput && !titleInput.value.trim()) {
        titleInput.value = file.name.replace(/\.[^.]+$/, "").slice(0, 80);
      }
      window.showToast(`📄 Đã đọc file "${file.name}". Bấm "Kiểm tra & Lưu vào Đề thi".`, "info");
    };
    reader.readAsText(file, "UTF-8");
  }

  function parseRawExamSetPayload(rawText) {
    const text = String(rawText || "").trim();
    const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
    const tryParse = s => {
      try { return JSON.parse(s); } catch (_) { return null; }
    };
    let parsed = tryParse(cleaned);
    if (!parsed) {
      const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
      if (fence && fence[1]) parsed = tryParse(fence[1].trim());
    }
    if (!parsed) {
      const fo = text.indexOf("{"), lo = text.lastIndexOf("}");
      const fa = text.indexOf("["), la = text.lastIndexOf("]");
      if (fo !== -1 && lo > fo && (fa === -1 || fo < fa)) parsed = tryParse(text.slice(fo, lo + 1));
      else if (fa !== -1 && la > fa) parsed = tryParse(text.slice(fa, la + 1));
    }
    return parsed;
  }

  function validateSingleExamSetQuestion(item, customTypesMap, newTopicsCollector, detectedCustomTypesMap) {
    if (!item || typeof item !== "object") return null;

    // 1. Xử lý chủ đề (nếu chưa có trên web -> tự lọc ra & thêm chủ đề thiếu lý thuyết gắn !)
    const rawTopicId = window.slugifyTopicId(item.topic || item.topicName || "");
    const topicId = rawTopicId || "general_grammar";
    if (!window.TOPIC_MAP[topicId]) {
      const created = window.ensureTopicExists(topicId, item.topicName || item.topic || topicId);
      if (created) newTopicsCollector.set(created.id, created.name);
    }

    let level = window.sanitizeText(item.level || "medium", 20).toLowerCase();
    if (!["basic", "medium", "hard"].includes(level)) level = "medium";

    const rawType = window.sanitizeText(item.type || "mcq", 40).toLowerCase().replace(/[^a-z0-9_]/g, "_") || "mcq";

    // Nếu thuộc 4 kiểu chuẩn -> dùng hàm chuẩn hóa sẵn
    if (STANDARD_TYPES.includes(rawType)) {
      const res = window.validateAndNormalizeQuestion(
        { ...item, topic: topicId, level, type: rawType },
        { allowMissingTranslation: true }
      );
      return res.ok ? res.question : null;
    }

    // Nếu là kiểu bài MỚI chưa có trong 4 kiểu chuẩn -> xử lý theo customTypes (choice hoặc input)
    let meta = customTypesMap[rawType];
    if (!meta) {
      const guessChoice = Array.isArray(item.options) && item.options.length >= 2;
      meta = {
        id: rawType,
        name: window.sanitizeText(item.typeName || rawType.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase()), 50),
        icon: guessChoice ? "🔎" : "✏️",
        renderMode: guessChoice ? "choice" : "input"
      };
      customTypesMap[rawType] = meta;
    }

    const qText = window.sanitizeText(item.q || "", 450);
    const exp = window.sanitizeText(item.exp || "Xem lại đáp án chuẩn.", 600);
    const hint = window.sanitizeText(item.hint || "Đọc kỹ yêu cầu câu hỏi.", 260);
    const translation = window.sanitizeText(item.translation || "", 400);
    if (!qText) return null;

    if (meta.renderMode === "choice") {
      if (!Array.isArray(item.options) || item.options.length < 2 || item.options.length > 6) return null;
      const cleanOpts = item.options.map(o => window.sanitizeText(o, 220)).filter(Boolean);
      if (cleanOpts.length < 2) return null;
      const ans = Number(item.ans);
      if (!Number.isInteger(ans) || ans < 0 || ans >= cleanOpts.length) return null;
      detectedCustomTypesMap.set(rawType, {
        ...meta,
        count: (detectedCustomTypesMap.get(rawType)?.count || 0) + 1
      });
      return {
        type: rawType,
        customTypeMeta: { id: meta.id, name: meta.name, icon: meta.icon, renderMode: "choice" },
        topic: topicId,
        level,
        q: qText,
        options: cleanOpts,
        ans,
        translation,
        hint,
        exp
      };
    } else {
      const rawAns = Array.isArray(item.answers) ? item.answers : (item.answer ? [item.answer] : []);
      const answers = [...new Set(rawAns.map(a => window.sanitizeText(a, 240)).filter(Boolean))];
      if (answers.length === 0) return null;
      detectedCustomTypesMap.set(rawType, {
        ...meta,
        count: (detectedCustomTypesMap.get(rawType)?.count || 0) + 1
      });
      return {
        type: rawType,
        customTypeMeta: { id: meta.id, name: meta.name, icon: meta.icon, renderMode: "input" },
        topic: topicId,
        level,
        q: qText,
        answers,
        translation,
        hint,
        exp
      };
    }
  }

  async function importTeacherExamSet() {
    if (!window.PlatformAuth.canManageContent()) {
      window.showToast("🔒 Chỉ Quản lý (Giáo viên) hoặc Admin mới được tải Đề thi.", "warn");
      return;
    }
    const titleInput = document.getElementById("examset-title-input");
    const jsonInput = document.getElementById("examset-json-input");
    const statusEl = document.getElementById("examset-upload-status");

    const setSt = (type, msg) => {
      if (!statusEl) return;
      statusEl.className = "status-banner " + type;
      statusEl.textContent = msg;
      statusEl.classList.remove("hidden");
    };

    const rawText = (jsonInput?.value || "").trim();
    if (!rawText) {
      setSt("err", "⚠️ Vui lòng dán nội dung JSON hoặc tải file .json từ AI trước.");
      return;
    }

    const parsed = parseRawExamSetPayload(rawText);
    if (!parsed) {
      setSt("err", "❌ Không đọc được định dạng JSON hợp lệ. Hãy kiểm tra lại nội dung AI trả về.");
      return;
    }

    let rawQuestions = [];
    let declaredCustomTypes = [];
    let detectedTitle = window.sanitizeText(titleInput?.value || "", 80);

    if (Array.isArray(parsed)) {
      rawQuestions = parsed;
    } else if (parsed && Array.isArray(parsed.questions)) {
      rawQuestions = parsed.questions;
      if (!detectedTitle && parsed.title) detectedTitle = window.sanitizeText(parsed.title, 80);
      if (Array.isArray(parsed.customTypes)) declaredCustomTypes = parsed.customTypes;
    } else {
      setSt("err", "❌ JSON cần là một mảng câu hỏi [...] hoặc đối tượng { title, customTypes, questions: [...] }.");
      return;
    }

    if (!detectedTitle) detectedTitle = "Đề thi tải lên " + window.formatDateTime(new Date().toISOString());

    const customTypesMap = {};
    declaredCustomTypes.forEach(ct => {
      if (!ct || !ct.id) return;
      const cid = window.sanitizeText(ct.id, 40).toLowerCase().replace(/[^a-z0-9_]/g, "_");
      if (!cid || STANDARD_TYPES.includes(cid)) return;
      customTypesMap[cid] = {
        id: cid,
        name: window.sanitizeText(ct.name || cid, 50),
        icon: window.sanitizeText(ct.icon || "🔎", 4),
        renderMode: ct.renderMode === "input" ? "input" : "choice"
      };
    });

    const newTopicsCollector = new Map();
    const detectedCustomTypesMap = new Map();
    const validQuestions = [];

    for (const item of rawQuestions) {
      const vq = validateSingleExamSetQuestion(item, customTypesMap, newTopicsCollector, detectedCustomTypesMap);
      if (vq) validQuestions.push(vq);
    }

    if (validQuestions.length === 0) {
      setSt("err", "❌ Không có câu hỏi nào hợp lệ trong file JSON.");
      return;
    }

    const btn = document.getElementById("btn-save-examset");
    if (btn) btn.disabled = true;
    setSt("info", "⏳ Hệ thống đã kiểm tra hợp lệ — đang lưu vào mục Đề thi...");

    try {
      const profile = window.PlatformAuth.getCurrentProfile();
      const { db, collection, addDoc, serverTimestamp } = window.FB;
      const customTypesArr = [...detectedCustomTypesMap.values()];
      const newTopicsArr = [...newTopicsCollector.entries()].map(([id, name]) => ({ id, name }));

      await addDoc(collection(db, "examSets"), {
        title: detectedTitle,
        questions: validQuestions,
        count: validQuestions.length,
        customTypes: customTypesArr,
        newTopicsAdded: newTopicsArr,
        shared: false, // Mặc định riêng tư — chỉ GV/Admin thấy; tick Share mới mở cho User
        authorUid: profile.uid,
        authorAccountId: profile.accountId,
        authorName: profile.displayName,
        createdAt: serverTimestamp(),
        createdMs: Date.now()
      });

      // Nếu có chủ đề mới được tự động thêm (chưa có lý thuyết, gắn !) -> đồng bộ lên cloud
      if (newTopicsArr.length > 0) {
        if (typeof window.refreshAllTopicDependentViews === "function") window.refreshAllTopicDependentViews();
        await window.FB.syncCloudContentUp();
      }

      // Nếu có kiểu bài mới ngoài 4 dạng chuẩn -> tự động gửi thông báo nhắc Admin
      if (customTypesArr.length > 0) {
        await addDoc(collection(db, "adminAlerts"), {
          type: "new_question_type",
          examSetTitle: detectedTitle,
          customTypes: customTypesArr,
          createdBy: `${profile.displayName} (${profile.accountId})`,
          resolved: false,
          createdAt: serverTimestamp(),
          createdMs: Date.now()
        }).catch(() => {});
      }

      const notes = [`✅ Đã duyệt thẳng & lưu "${detectedTitle}" (${validQuestions.length} câu, đang ở chế độ Riêng tư).`];
      if (newTopicsArr.length > 0) {
        notes.push(`Tự thêm ${newTopicsArr.length} chủ đề mới (gắn dấu ! chưa có lý thuyết).`);
      }
      if (customTypesArr.length > 0) {
        notes.push(`Đã cập nhật riêng ${customTypesArr.length} kiểu bài mới cho đề này & gửi thông báo nhắc Admin.`);
      }
      setSt("ok", notes.join(" "));
      if (titleInput) titleInput.value = "";
      if (jsonInput) jsonInput.value = "";
      loadExamSetsList();
    } catch (err) {
      if (!window.FB.handleFirebaseQuotaError(err)) {
        setSt("err", "❌ Lỗi lưu đề thi: " + (err.message || err));
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function loadExamSetsList() {
    const listEl = document.getElementById("examsets-list");
    if (!listEl || !window.FB?.db) return;
    listEl.innerHTML = `<div style="color:var(--muted); font-size:0.9rem;">⏳ Đang tải danh sách đề thi...</div>`;
    try {
      const { db, collection, query, where, getDocs } = window.FB;
      const canManage = window.PlatformAuth.canManageContent();
      const q = canManage
        ? query(collection(db, "examSets"))
        : query(collection(db, "examSets"), where("shared", "==", true));

      const snap = await getDocs(q);
      cachedExamSets = snap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.createdMs || 0) - (a.createdMs || 0));

      if (cachedExamSets.length === 0) {
        listEl.innerHTML = `<div class="empty-state">${canManage ? "📭 Chưa có đề thi nào. Hãy tải file .json lên ở khung trên." : "📭 Hiện chưa có đề thi nào được Giáo viên chia sẻ."}</div>`;
        return;
      }

      listEl.innerHTML = cachedExamSets.map(s => {
        const customPills = Array.isArray(s.customTypes) && s.customTypes.length > 0
          ? s.customTypes.map(ct => `<span class="q-type-pill" style="margin-left:0;">${window.escapeHtml(ct.icon || "🔎")} ${window.escapeHtml(ct.name)} (riêng đề này)</span>`).join(" ")
          : "";
        return `
          <div class="saved-item">
            <div class="saved-item-header">
              <div>
                <div class="saved-title">
                  ${window.escapeHtml(s.title)}
                  ${canManage ? `<span class="exam-status-badge ${s.shared ? "exam-status-open" : "exam-status-waiting"}" style="margin-left:6px;">${s.shared ? "🌐 Đã Share cho User" : "🔒 Riêng tư (GV/Admin)"}</span>` : ""}
                </div>
                <div class="saved-meta" style="margin-top:5px;">
                  <span>📝 ${s.count || (s.questions || []).length} câu</span>
                  <span>👤 ${window.escapeHtml(s.authorName || "Giáo viên")}</span>
                  ${s.createdMs ? `<span>📅 ${window.formatDateTime(new Date(s.createdMs).toISOString())}</span>` : ""}
                </div>
                ${customPills ? `<div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:6px;">${customPills}</div>` : ""}
              </div>
              <div class="saved-actions" style="align-items:center;">
                ${canManage ? `
                  <label class="share-toggle-label" title="Tick để chia sẻ cho người dùng xem và làm">
                    <input type="checkbox" ${s.shared ? "checked" : ""} onchange="RolePanels.toggleExamSetShare('${s.id}', this.checked)" />
                    <span>Share</span>
                  </label>
                ` : ""}
                <button class="btn btn-primary btn-xs" onclick="RolePanels.startExamSetPractice('${s.id}')">📝 ${canManage ? "Làm thử" : "Làm đề này"}</button>
                ${canManage ? `<button class="btn btn-soft-orange btn-xs" onclick="RolePanels.deleteExamSet('${s.id}')">🗑️</button>` : ""}
              </div>
            </div>
          </div>
        `;
      }).join("");
    } catch (err) {
      if (!window.FB.handleFirebaseQuotaError(err)) {
        listEl.innerHTML = `<div style="color:var(--wrong);">Không tải được danh sách đề thi: ${window.escapeHtml(err.message || err)}</div>`;
      }
    }
  }

  async function toggleExamSetShare(setId, isShared) {
    try {
      await window.FB.updateDoc(window.FB.doc(window.FB.db, "examSets", setId), { shared: Boolean(isShared) });
      const target = cachedExamSets.find(x => x.id === setId);
      if (target) target.shared = Boolean(isShared);
      window.showToast(isShared ? "🌐 Đã bật Share — người dùng có thể xem và làm đề này!" : "🔒 Đã tắt Share — chỉ GV/Admin thấy đề này.", "info");
      loadExamSetsList();
    } catch (err) {
      window.FB.handleFirebaseQuotaError(err);
    }
  }

  async function deleteExamSet(setId) {
    const ok = await window.openConfirmModal({
      title: "🗑️ Xóa đề thi này?",
      message: "Đề thi sẽ bị xóa khỏi mục Đề thi. Bạn có chắc chắn không?",
      confirmText: "Xóa đề",
      danger: true
    });
    if (!ok) return;
    try {
      await window.FB.deleteDoc(window.FB.doc(window.FB.db, "examSets", setId));
      window.showToast("🗑️ Đã xóa đề thi.", "info");
      loadExamSetsList();
    } catch (err) {
      window.FB.handleFirebaseQuotaError(err);
    }
  }

  function startExamSetPractice(setId) {
    const s = cachedExamSets.find(x => x.id === setId);
    if (!s || !Array.isArray(s.questions) || s.questions.length === 0) return;
    const customTypes = Array.isArray(s.customTypes) ? s.customTypes : [];
    const shuffled = typeof window.shuffle === "function" ? window.shuffle(s.questions) : [...s.questions];
    const qs = shuffled.map(q => window.cloneWithShuffledOptions(q, false, false));
    window.initQuizSession(qs, false, `Đề thi: ${s.title}`, false, customTypes);
  }

  // --- 2. NGƯỜI DÙNG: GỬI ĐỀ CHỜ DUYỆT ---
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
        status: "pending",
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

  // --- 3. QUẢN LÝ (MANAGER/GIÁO VIÊN): DUYỆT ĐỀ ---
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

  // --- 4. QUẢN TRỊ (ADMIN): THÔNG BÁO DẠNG BÀI MỚI, PHÂN QUYỀN THEO ID & GIỚI HẠN FREE ---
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
      const [cfgSnap, dailySnap, usersSnap, alertsSnap] = await Promise.all([
        getDoc(doc(db, "system", "config")),
        getDoc(doc(db, "system", "daily_" + window.PlatformAuth.getTodayKey())),
        getDocs(collection(db, "users")),
        getDocs(collection(db, "adminAlerts")).catch(() => ({ docs: [] }))
      ]);

      const cfg = cfgSnap.exists() ? cfgSnap.data() : { ...defaults, currentUsers: usersSnap.size };
      const dailyCount = dailySnap.exists() ? (dailySnap.data().count || 0) : 0;

      cachedUsersList = usersSnap.docs.map(d => d.data()).sort((a, b) => (b.lastActiveMs || 0) - (a.lastActiveMs || 0));
      cachedAdminAlerts = (alertsSnap.docs || [])
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(a => !a.resolved)
        .sort((a, b) => (b.createdMs || 0) - (a.createdMs || 0));

      const inactiveDays = Number(cfg.inactiveDays ?? defaults.inactiveDays);
      const cutoffMs = Date.now() - inactiveDays * 24 * 60 * 60 * 1000;
      const expiredCount = cachedUsersList.filter(u => u.role === "user" && u.lastActiveMs && u.lastActiveMs < cutoffMs).length;

      document.getElementById("admin-stat-users").textContent = `${cachedUsersList.length}/${cfg.maxUsers ?? defaults.maxUsers}`;
      document.getElementById("admin-stat-daily").textContent = `${dailyCount}/${cfg.maxDailyUsers ?? defaults.maxDailyUsers}`;
      document.getElementById("admin-stat-expired").textContent = String(expiredCount);
      document.getElementById("admin-stat-bank").textContent = String(window.QUESTION_BANK?.length || 0);

      document.getElementById("cfg-max-users").value = cfg.maxUsers ?? defaults.maxUsers;
      document.getElementById("cfg-max-daily").value = cfg.maxDailyUsers ?? defaults.maxDailyUsers;
      document.getElementById("cfg-inactive-days").value = inactiveDays;
      document.getElementById("cfg-allow-reg").checked = cfg.allowRegistrations !== false;

      if (Number(cfg.currentUsers || 0) !== cachedUsersList.length) {
        await window.FB.setDoc(doc(db, "system", "config"), { currentUsers: cachedUsersList.length }, { merge: true }).catch(() => {});
      }

      renderAdminAlerts();
      renderAdminUsersTable();
    } catch (err) {
      if (!window.FB.handleFirebaseQuotaError(err)) {
        window.showToast("❌ Không tải được dữ liệu Quản trị: " + (err.message || err), "warn");
      }
    }
  }

  function renderAdminAlerts() {
    const card = document.getElementById("admin-alerts-card");
    const listEl = document.getElementById("admin-alerts-list");
    if (!card || !listEl) return;

    const missingTopics = (window.TOPICS || []).filter(t => window.isTopicMissingTheory && window.isTopicMissingTheory(t));
    if (cachedAdminAlerts.length === 0 && missingTopics.length === 0) {
      card.classList.add("hidden");
      return;
    }

    card.classList.remove("hidden");
    const itemsHtml = [];

    cachedAdminAlerts.forEach(a => {
      const typesText = (a.customTypes || [])
        .map(ct => `<strong>${window.escapeHtml(ct.name)}</strong> (<code>${window.escapeHtml(ct.id)}</code> • ${ct.renderMode === "choice" ? "chọn đáp án" : "nhập chữ"} • ${ct.count || 1} câu)`)
        .join(", ");
      itemsHtml.push(`
        <div class="admin-alert-row">
          <div>
            <span class="missing-theory-bang">!</span>
            <strong>Dạng bài mới trong đề "${window.escapeHtml(a.examSetTitle || "")}":</strong> ${typesText}
            <div style="font-size:0.76rem; color:var(--muted);">Tải lên bởi ${window.escapeHtml(a.createdBy || "GV")}</div>
          </div>
          <button type="button" class="btn btn-outline btn-xs" onclick="RolePanels.resolveAdminAlert('${a.id}')">✓ Đã xem</button>
        </div>
      `);
    });

    missingTopics.forEach(t => {
      itemsHtml.push(`
        <div class="admin-alert-row">
          <div>
            <span class="missing-theory-bang">!</span>
            <strong>Chủ đề chưa bổ sung lý thuyết:</strong> ${window.escapeHtml(t.name)} (<code>${window.escapeHtml(t.id)}</code>)
          </div>
          <button type="button" class="btn btn-secondary btn-xs" onclick="openTopicEditor('${t.id}')">✏️ Bổ sung lý thuyết</button>
        </div>
      `);
    });

    listEl.innerHTML = itemsHtml.join("");
  }

  async function resolveAdminAlert(alertId) {
    try {
      await window.FB.updateDoc(window.FB.doc(window.FB.db, "adminAlerts", alertId), { resolved: true });
      cachedAdminAlerts = cachedAdminAlerts.filter(a => a.id !== alertId);
      renderAdminAlerts();
      window.showToast("✓ Đã đánh dấu đã xem thông báo.", "info");
    } catch (err) {
      window.FB.handleFirebaseQuotaError(err);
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
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:var(--muted); padding:14px;">Không tìm thấy tài khoản nào khớp.</td></tr>`;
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
            <div style="font-size:0.78rem; color:var(--muted);">${window.escapeHtml(u.email || "")}</div>
          </td>
          <td><span class="role-pill ${roleCls}">${window.escapeHtml(window.PlatformAuth.getRoleLabel(u.role))}</span></td>
          <td style="font-size:0.78rem;">${lastDate}</td>
          <td style="font-size:0.78rem;">${u.deviceId ? "🔒 Khóa" : "—"}</td>
          <td>
            <div style="display:flex; gap:4px; flex-wrap:wrap;">
              ${!isSelf ? `
                <select class="filter-select" style="padding:3px 6px; font-size:0.78rem;" onchange="RolePanels.setRoleByUid('${u.uid}', this.value)">
                  <option value="user" ${u.role === "user" ? "selected" : ""}>User</option>
                  <option value="manager" ${u.role === "manager" ? "selected" : ""}>Manager</option>
                  <option value="admin" ${u.role === "admin" ? "selected" : ""}>Admin</option>
                </select>
              ` : `<span style="font-size:0.76rem; color:var(--muted);">(Bạn)</span>`}
              ${u.deviceId ? `<button class="btn btn-outline btn-xs" onclick="RolePanels.unlockUserDevice('${u.uid}', '${u.deviceId}')">🔓</button>` : ""}
              ${!isSelf ? `<button class="btn btn-soft-orange btn-xs" onclick="RolePanels.deleteUserProfile('${u.uid}', '${u.deviceId || ""}')">🗑️</button>` : ""}
            </div>
          </td>
        </tr>
      `;
    }).join("");
  }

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
    copyExternalDocPrompt,
    toggleExternalPromptPreview,
    showExamSetsView,
    triggerExamSetFileUpload,
    handleExamSetFileUpload,
    importTeacherExamSet,
    loadExamSetsList,
    toggleExamSetShare,
    deleteExamSet,
    startExamSetPractice,
    showSubmitForApprovalModal,
    closeSubmitForApprovalModal,
    submitQuestionsForApproval,
    showManagerPanel,
    loadPendingSubmissions,
    approveSubmission,
    rejectSubmission,
    showAdminPanel,
    loadAdminDashboard,
    resolveAdminAlert,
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
