// =========================================================
// CORE-BOOK-UI.JS — THỐNG KÊ NGÂN HÀNG, SÁCH 3D, CHỦ ĐỀ & CHỌN ĐỀ
// =========================================================
    // =========================================================
    // 7. PHẦN ÔN KIẾN THỨC & CHỌN MỨC ĐỘ + CHỦ ĐỀ + NGUỒN ĐỀ
    // =========================================================
    // --- THỐNG KÊ NGÂN HÀNG ĐỀ THEO CHỦ ĐỀ (V14) ---
    function openBankStatsModal() {
      const searchEl = document.getElementById("bank-stats-search");
      const filterEl = document.getElementById("bank-stats-type-filter");
      if (searchEl) searchEl.value = "";
      if (filterEl) filterEl.value = "all";
      renderBankStatsModal();
      const modal = document.getElementById("bank-stats-modal");
      if (modal) modal.classList.remove("hidden");
    }

    function closeBankStatsModal() {
      const modal = document.getElementById("bank-stats-modal");
      if (modal) modal.classList.add("hidden");
    }

    function handleBankStatsBackdropClick(event) {
      if (event.target && event.target.id === "bank-stats-modal") {
        closeBankStatsModal();
      }
    }

    function renderBankStatsModal() {
      const totalAll = QUESTION_BANK.length;
      const defaultCount = DEFAULT_QUESTION_BANK.length;
      const customCount = QUESTION_BANK.filter(q => q.isCustomBank).length;
      const zeroTopicsCount = TOPICS.filter(t => !QUESTION_BANK.some(q => q.topic === t.id)).length;

      const summaryEl = document.getElementById("bank-stats-summary");
      if (summaryEl) {
        summaryEl.innerHTML = `
          <div class="bank-stat-tile">
            <strong>${totalAll}</strong>
            <span>Tổng số câu</span>
          </div>
          <div class="bank-stat-tile">
            <strong>${defaultCount}</strong>
            <span>Câu mặc định</span>
          </div>
          <div class="bank-stat-tile">
            <strong>${customCount}</strong>
            <span>Câu bạn nạp thêm</span>
          </div>
          <div class="bank-stat-tile">
            <strong>${TOPICS.length - zeroTopicsCount}/${TOPICS.length}</strong>
            <span>Chủ đề đã có câu</span>
          </div>
        `;
      }

      const typeCounts = { mcq: 0, fill: 0, order: 0, rewrite: 0 };
      QUESTION_BANK.forEach(q => {
        const qt = getQuestionType(q);
        if (typeCounts[qt] !== undefined) typeCounts[qt]++;
      });

      const typeRowEl = document.getElementById("bank-stats-type-row");
      if (typeRowEl) {
        typeRowEl.innerHTML = QUESTION_TYPES.map(qt => {
          const extraNote = qt.id === "fill" && typeCounts.mcq > 0
            ? ` (+${typeCounts.mcq} chuyển từ trắc nghiệm)`
            : "";
          return `<span class="bank-type-chip">${qt.icon} ${escapeHtml(qt.name)}: <strong>${typeCounts[qt.id]}</strong>${extraNote}</span>`;
        }).join("");
      }

      renderBankStatsTable();
    }

    function renderBankStatsTable() {
      const tbody = document.getElementById("bank-stats-tbody");
      if (!tbody) return;

      const query = normalizeSearchText(document.getElementById("bank-stats-search")?.value || "");
      const typeFilter = document.getElementById("bank-stats-type-filter")?.value || "all";

      const filteredTopics = TOPICS.filter(t => {
        if (!query) return true;
        return normalizeSearchText(`${t.name} ${t.shortName || ""} ${t.id}`).includes(query);
      });

      if (filteredTopics.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:var(--muted); padding:18px;">🔍 Không tìm thấy chủ đề phù hợp.</td></tr>`;
        return;
      }

      tbody.innerHTML = filteredTopics.map(t => {
        const allForTopic = QUESTION_BANK.filter(q => q.topic === t.id);
        const scoped = typeFilter === "all"
          ? allForTopic
          : allForTopic.filter(q => getQuestionType(q) === typeFilter);

        const total = scoped.length;
        const basic = scoped.filter(q => q.level === "basic").length;
        const medium = scoped.filter(q => q.level === "medium").length;
        const hard = scoped.filter(q => q.level === "hard").length;
        const customInTopic = scoped.filter(q => q.isCustomBank).length;

        const tc = { mcq: 0, fill: 0, order: 0, rewrite: 0 };
        allForTopic.forEach(q => {
          const qt = getQuestionType(q);
          if (tc[qt] !== undefined) tc[qt]++;
        });

        const miniTypesHtml = QUESTION_TYPES
          .filter(qt => tc[qt.id] > 0)
          .map(qt => `<span title="${escapeHtml(qt.name)}">${qt.icon}${tc[qt.id]}</span>`)
          .join("") || `<span style="color:var(--muted);">—</span>`;

        const actionBtn = allForTopic.length > 0
          ? `<button type="button" class="btn btn-secondary btn-xs" onclick="practiceSingleTopicFromBank('${t.id}')">📝 Luyện</button>`
          : `<button type="button" class="btn btn-outline btn-xs" onclick="openJsonImportForTopic('${t.id}')">⚡ Nạp JSON</button>`;

        return `
          <tr>
            <td>
              <strong>${escapeHtml(t.name)}</strong>
              ${customInTopic > 0 ? `<span class="bank-custom-tag">+${customInTopic} mới</span>` : ""}
            </td>
            <td><span class="bank-count-pill ${total === 0 ? "zero" : ""}">${total}</span></td>
            <td>${basic}</td>
            <td>${medium}</td>
            <td>${hard}</td>
            <td><div class="bank-mini-types">${miniTypesHtml}</div></td>
            <td>${actionBtn}</td>
          </tr>
        `;
      }).join("");
    }

    function practiceSingleTopicFromBank(topicId) {
      if (!TOPIC_MAP[topicId]) return;
      closeBankStatsModal();
      selectedQuizSource = "bank";
      selectedQuizTopics = [topicId];
      showLevelSelect();
    }

    function openJsonImportForTopic(topicId) {
      if (!TOPIC_MAP[topicId]) return;
      closeBankStatsModal();
      selectedQuizSource = "json_paste";
      selectedJsonPromptTopics = [topicId];
      showLevelSelect();
    }

    function syncDynamicTopicCounts() {
      document.querySelectorAll(".js-topic-count").forEach(el => {
        el.textContent = String(TOPICS.length);
      });
    }

    const BOOK_ITEMS_PER_PAGE = 5;
    const BOOK_ITEMS_PER_SPREAD = 10;

    function triggerBookFlipAnimation(sheetId, direction) {
      const sheet = document.getElementById(sheetId);
      if (!sheet) return;
      sheet.classList.remove("flip-next", "flip-prev");
      void sheet.offsetWidth;
      sheet.classList.add(direction >= 0 ? "flip-next" : "flip-prev");
    }

    // --- CUỐN SÁCH TRANG CHỦ (Mở 2 trang thật, lật trang, chỉ xem mục lục) ---
    function renderHomeBookTopics() {
      const leftEl = document.getElementById("home-book-left-list");
      const rightEl = document.getElementById("home-book-right-list");
      if (!leftEl || !rightEl) return;

      const totalSpreads = Math.max(1, Math.ceil(TOPICS.length / BOOK_ITEMS_PER_SPREAD));
      if (homeBookSpreadIndex >= totalSpreads) homeBookSpreadIndex = totalSpreads - 1;
      if (homeBookSpreadIndex < 0) homeBookSpreadIndex = 0;

      const start = homeBookSpreadIndex * BOOK_ITEMS_PER_SPREAD;
      const leftItems = TOPICS.slice(start, start + BOOK_ITEMS_PER_PAGE);
      const rightItems = TOPICS.slice(start + BOOK_ITEMS_PER_PAGE, start + BOOK_ITEMS_PER_SPREAD);

      const renderReadonlyLines = (items, baseOffset) => {
        if (items.length === 0) {
          return `<div style="color:var(--muted); font-size:0.84rem; font-style:italic; padding:8px 4px;">— Hết danh sách —</div>`;
        }
        return items.map((t, i) => `
          <div class="book-toc-line readonly">
            <span class="book-toc-num">${baseOffset + i + 1}.</span>
            <span style="flex:1;">${escapeHtml(t.name)}</span>
            ${isTopicMissingTheory(t) ? `<span class="missing-theory-bang" title="Lý thuyết chưa được bổ sung">!</span>` : ""}
          </div>
        `).join("");
      };

      leftEl.innerHTML = renderReadonlyLines(leftItems, start);
      rightEl.innerHTML = renderReadonlyLines(rightItems, start + BOOK_ITEMS_PER_PAGE);

      const leftP = homeBookSpreadIndex * 2 + 1;
      const rightP = leftP + 1;
      document.getElementById("home-book-left-pnum").textContent = `Trang ${leftP}`;
      document.getElementById("home-book-right-pnum").textContent = `Trang ${rightP}`;
      document.getElementById("home-book-spread-info").textContent = `Tờ ${homeBookSpreadIndex + 1}/${totalSpreads}`;
      document.getElementById("home-book-prev").disabled = homeBookSpreadIndex <= 0;
      document.getElementById("home-book-next").disabled = homeBookSpreadIndex >= totalSpreads - 1;
    }

    function toggleHomeTopicsBook(forceState = null) {
      const book = document.getElementById("home-topics-book");
      if (!book) return;
      if (typeof forceState === "boolean") {
        book.classList.toggle("is-open", forceState);
      } else {
        book.classList.toggle("is-open");
      }
      if (book.classList.contains("is-open")) {
        renderHomeBookTopics();
      }
    }

    function handleHomeBookClick(event) {
      const book = document.getElementById("home-topics-book");
      if (!book || book.classList.contains("is-open")) return;
      toggleHomeTopicsBook(true);
    }

    function flipHomeBookPage(delta) {
      const totalSpreads = Math.max(1, Math.ceil(TOPICS.length / BOOK_ITEMS_PER_SPREAD));
      const next = homeBookSpreadIndex + delta;
      if (next < 0 || next >= totalSpreads) return;
      triggerBookFlipAnimation("home-book-flip-sheet", delta);
      homeBookSpreadIndex = next;
      setTimeout(() => renderHomeBookTopics(), 190);
    }

    function renderHomeTopicChips() {
      renderHomeBookTopics();
    }

    function normalizeSearchText(str) {
      return String(str || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/g, "d")
        .replace(/Đ/g, "d")
        .toLowerCase()
        .trim();
    }

    function renderLevelBalanceNote() {
      const box = document.getElementById("level-balance-note");
      if (!box) return;
      const n = TOPICS.length;
      const minPer50 = Math.floor(50 / Math.max(1, n));
      const maxPer50 = Math.ceil(50 / Math.max(1, n));
      const exampleText = minPer50 === maxPer50 ? `${minPer50} câu/chủ đề` : `${minPer50}–${maxPer50} câu/chủ đề`;
      box.innerHTML = `💡 <strong>Cân bằng đề thi:</strong> Hiện có <strong>${n} chủ đề</strong>. Đề sẽ chia đều cho các chủ đề bạn chọn, chênh nhau tối đa 1 câu (ví dụ đề 50 câu chọn đủ ${n} chủ đề: ${exampleText}). Ở mức <em>Cả 3 mức</em>, đề chia đều Cơ bản → Trung bình → Nâng cao (ví dụ 50 câu: <strong>17 → 17 → 16</strong>) và xếp theo thứ tự tăng dần độ khó.`;
    }

    // --- CUỐN SÁCH XEM KIẾN THỨC (Mở sẵn: Mục lục -> Bấm chủ đề xem 2 trang nội dung) ---
    function getFilteredReviewTopics() {
      const query = normalizeSearchText(document.getElementById("review-search-input")?.value || "");
      return TOPICS.filter(t => {
        if (!query) return true;
        const haystack = normalizeSearchText(`${t.name} ${t.shortName || ""} ${t.id} ${t.aiNotes || ""}`);
        return haystack.includes(query);
      });
    }

    function updateReviewActionButtons() {
      const hasSelected = Boolean(viewingReviewTopicId && TOPIC_MAP[viewingReviewTopicId]);
      const editBtn = document.getElementById("btn-review-edit-edge");
      const delBtn = document.getElementById("btn-review-delete-topic");
      const backTocBtn = document.getElementById("btn-review-back-toc");

      if (editBtn) {
        editBtn.disabled = !hasSelected;
        editBtn.classList.toggle("edit-lit", hasSelected);
      }
      if (delBtn) {
        delBtn.disabled = !hasSelected;
      }
      if (backTocBtn) {
        backTocBtn.classList.toggle("hidden", !hasSelected);
      }
    }

    function handleReviewSearchInput() {
      viewingReviewTopicId = null;
      reviewBookSpreadIndex = 0;
      renderReviewBook();
    }

    function renderReviewBook() {
      const leftTitle = document.getElementById("review-book-left-title");
      const leftBadge = document.getElementById("review-book-left-badge");
      const leftBody = document.getElementById("review-book-left-body");
      const rightTitle = document.getElementById("review-book-right-title");
      const rightBadge = document.getElementById("review-book-right-badge");
      const rightBody = document.getElementById("review-book-right-body");
      const pageInfo = document.getElementById("review-book-page-info");
      const rightHint = document.getElementById("review-book-right-hint");
      const prevBtn = document.getElementById("review-book-prev");
      const nextBtn = document.getElementById("review-book-next");
      const countEl = document.getElementById("review-search-count");

      if (!leftBody || !rightBody) return;

      const filtered = getFilteredReviewTopics();
      const query = normalizeSearchText(document.getElementById("review-search-input")?.value || "");
      if (countEl) {
        countEl.textContent = query
          ? `Tìm thấy ${filtered.length}/${TOPICS.length} chủ đề`
          : (viewingReviewTopicId && TOPIC_MAP[viewingReviewTopicId]
              ? `Đang xem: ${getTopicShortName(TOPIC_MAP[viewingReviewTopicId])}`
              : `Bấm vào 1 chủ đề trên sách để xem nội dung`);
      }

      // CHẾ ĐỘ 2: ĐANG XEM NỘI DUNG 1 CHỦ ĐỀ
      if (viewingReviewTopicId && TOPIC_MAP[viewingReviewTopicId]) {
        const t = TOPIC_MAP[viewingReviewTopicId];
        const idx = TOPICS.findIndex(item => item.id === t.id);
        const bankCount = QUESTION_BANK.filter(q => q.topic === t.id).length;

        const missingTh = isTopicMissingTheory(t);
        leftTitle.textContent = `${idx + 1}. ${t.name}${missingTh ? " (!)" : ""}`;
        leftBadge.textContent = `${bankCount} câu NH`;
        leftBody.innerHTML = missingTh
          ? `<div class="missing-theory-notice">⚠️ <strong>Chủ đề này chưa được bổ sung lý thuyết.</strong><br/>Quản lý / Admin hãy bấm nút <strong>✏️ Sửa lý thuyết</strong> ở góc trên bên phải sách để cập nhật công thức và ví dụ.</div>`
          : `
          <div>
            <strong style="display:block; margin-bottom:5px; font-size:0.84rem; color:var(--primary);">📐 Công thức trọng tâm:</strong>
            <div class="formula-box">${escapeHtml(t.formula)}</div>
          </div>
          ${t.aiNotes ? `<div class="review-ainotes-box"><strong>🎯 Phạm vi kiến thức:</strong> ${escapeHtml(t.aiNotes)}</div>` : ""}
        `;

        rightTitle.textContent = "📌 Ví dụ & Mẹo nhớ";
        rightBadge.textContent = `Chủ đề ${idx + 1}/${TOPICS.length}`;
        rightBody.innerHTML = missingTh
          ? `<div style="color:var(--muted); font-size:0.86rem; font-style:italic; padding:8px 4px;">Chưa có ví dụ và mẹo nhớ cho chủ đề này.</div>`
          : `
          <ul class="example-list">
            ${(t.examples || []).map(ex => `
              <li>
                <strong>${escapeHtml(ex.en)}</strong>
                <span class="example-vi">→ ${escapeHtml(ex.vi)}</span>
              </li>
            `).join("")}
          </ul>
          <div class="tip-box">💡 <strong>Mẹo nhớ:</strong> ${escapeHtml(t.tip)}</div>
          ${t.focusAdvice && t.focusAdvice !== t.tip ? `<div style="font-size:0.82rem; color:var(--muted);"><strong>🧭 Lưu ý:</strong> ${escapeHtml(t.focusAdvice)}</div>` : ""}
        `;

        pageInfo.textContent = `Chủ đề ${idx + 1}/${TOPICS.length}`;
        rightHint.textContent = "Lật để đổi chủ đề";
        prevBtn.textContent = "◀ Bài trước";
        nextBtn.textContent = "Bài sau ▶";
        prevBtn.disabled = idx <= 0;
        nextBtn.disabled = idx >= TOPICS.length - 1;
        updateReviewActionButtons();
        return;
      }

      // CHẾ ĐỘ 1: MỤC LỤC CHỦ ĐỀ TRÊN 2 TRANG SÁCH
      viewingReviewTopicId = null;
      const totalSpreads = Math.max(1, Math.ceil(filtered.length / BOOK_ITEMS_PER_SPREAD));
      if (reviewBookSpreadIndex >= totalSpreads) reviewBookSpreadIndex = totalSpreads - 1;
      if (reviewBookSpreadIndex < 0) reviewBookSpreadIndex = 0;

      const start = reviewBookSpreadIndex * BOOK_ITEMS_PER_SPREAD;
      const leftItems = filtered.slice(start, start + BOOK_ITEMS_PER_PAGE);
      const rightItems = filtered.slice(start + BOOK_ITEMS_PER_PAGE, start + BOOK_ITEMS_PER_SPREAD);

      const renderClickableLines = (items) => {
        if (filtered.length === 0) {
          return `<div style="color:var(--muted); font-size:0.86rem; padding:12px 4px;">🔍 Không tìm thấy chủ đề phù hợp.</div>`;
        }
        if (items.length === 0) {
          return `<div style="color:var(--muted); font-size:0.84rem; font-style:italic; padding:8px 4px;">— Hết danh sách —</div>`;
        }
        return items.map(t => {
          const origIdx = TOPICS.findIndex(x => x.id === t.id);
          return `
            <button type="button" class="book-toc-line clickable" onclick="openReviewTopicDetail('${t.id}')">
              <span class="book-toc-num">${origIdx + 1}.</span>
              <span style="flex:1;">${escapeHtml(t.name)}</span>
              ${isTopicMissingTheory(t) ? `<span class="missing-theory-bang" title="Lý thuyết chưa được bổ sung">!</span>` : ""}
              <span style="opacity:0.55;">→</span>
            </button>
          `;
        }).join("");
      };

      const leftP = reviewBookSpreadIndex * 2 + 1;
      const rightP = leftP + 1;

      leftTitle.textContent = "📖 Topics";
      leftBadge.textContent = `Trang ${leftP}`;
      leftBody.innerHTML = `<div class="book-toc-lines">${renderClickableLines(leftItems)}</div>`;

      rightTitle.textContent = "Mục lục";
      rightBadge.textContent = `Trang ${rightP}`;
      rightBody.innerHTML = `<div class="book-toc-lines">${filtered.length === 0 ? "" : renderClickableLines(rightItems)}</div>`;

      pageInfo.textContent = `Tờ ${reviewBookSpreadIndex + 1}/${totalSpreads}`;
      rightHint.textContent = "Bấm chủ đề để xem";
      prevBtn.textContent = "◀ Trước";
      nextBtn.textContent = "Sau ▶";
      prevBtn.disabled = reviewBookSpreadIndex <= 0;
      nextBtn.disabled = reviewBookSpreadIndex >= totalSpreads - 1;
      updateReviewActionButtons();
    }

    function openReviewTopicDetail(topicId) {
      if (!TOPIC_MAP[topicId]) return;
      triggerBookFlipAnimation("review-book-flip-sheet", 1);
      viewingReviewTopicId = topicId;
      setTimeout(() => renderReviewBook(), 190);
    }

    function returnToReviewBookToc() {
      triggerBookFlipAnimation("review-book-flip-sheet", -1);
      viewingReviewTopicId = null;
      setTimeout(() => renderReviewBook(), 190);
    }

    function flipReviewBook(delta) {
      if (viewingReviewTopicId && TOPIC_MAP[viewingReviewTopicId]) {
        const idx = TOPICS.findIndex(t => t.id === viewingReviewTopicId);
        const nextIdx = idx + delta;
        if (nextIdx < 0 || nextIdx >= TOPICS.length) return;
        triggerBookFlipAnimation("review-book-flip-sheet", delta);
        viewingReviewTopicId = TOPICS[nextIdx].id;
        setTimeout(() => renderReviewBook(), 190);
      } else {
        const filtered = getFilteredReviewTopics();
        const totalSpreads = Math.max(1, Math.ceil(filtered.length / BOOK_ITEMS_PER_SPREAD));
        const next = reviewBookSpreadIndex + delta;
        if (next < 0 || next >= totalSpreads) return;
        triggerBookFlipAnimation("review-book-flip-sheet", delta);
        reviewBookSpreadIndex = next;
        setTimeout(() => renderReviewBook(), 190);
      }
    }

    function editSelectedReviewTopic() {
      if (!viewingReviewTopicId || !TOPIC_MAP[viewingReviewTopicId]) return;
      openTopicEditor(viewingReviewTopicId);
    }

    function deleteSelectedReviewTopic() {
      if (!viewingReviewTopicId || !TOPIC_MAP[viewingReviewTopicId]) return;
      deleteTopic(viewingReviewTopicId);
    }

    function practiceFromReview() {
      if (viewingReviewTopicId && TOPIC_MAP[viewingReviewTopicId]) {
        selectedQuizTopics = [viewingReviewTopicId];
      }
      showLevelSelect();
    }

    function renderReviewCards(highlightTopicId = null) {
      if (highlightTopicId && TOPIC_MAP[highlightTopicId]) {
        viewingReviewTopicId = highlightTopicId;
      }
      renderReviewBook();
    }

    // --- Quản lý Thêm / Sửa / Xóa chủ đề & Prompt tạo lý thuyết ---
    let editingTopicId = null;

    function slugifyTopicId(str) {
      return String(str || "")
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/đ/g, "d")
        .replace(/Đ/g, "d")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 40);
    }

    function setTopicEditorStatus(type, msg) {
      const el = document.getElementById("topic-editor-status");
      if (!el) return;
      if (!msg) {
        el.classList.add("hidden");
        return;
      }
      el.className = "status-banner " + type;
      el.textContent = msg;
      el.classList.remove("hidden");
    }

    function openTopicEditor(topicId = null) {
      if (window.PlatformAuth && window.PlatformAuth.isOnlineMode() && !window.PlatformAuth.canManageContent()) {
        showToast("🔒 Chỉ Quản lý (Giáo viên) hoặc Quản trị (Admin) mới có quyền thêm/sửa chủ đề hệ thống.", "warn");
        return;
      }
      editingTopicId = topicId;
      const isEdit = Boolean(topicId && TOPIC_MAP[topicId]);
      const t = isEdit ? TOPIC_MAP[topicId] : null;

      document.getElementById("topic-editor-title").textContent = isEdit
        ? `✏️ Chỉnh sửa chủ đề: ${t.name}`
        : "➕ Thêm chủ đề mới";

      const idInput = document.getElementById("te-id");
      const idHelp = document.getElementById("te-id-help");
      document.getElementById("te-name").value = t ? t.name : "";
      idInput.value = t ? t.id : "";
      idInput.disabled = isEdit;
      idInput.dataset.manualEdit = isEdit ? "1" : "";
      idHelp.textContent = isEdit
        ? "Mã chủ đề (ID) được khóa khi chỉnh sửa để không mất liên kết với đề đã lưu."
        : "Chỉ dùng chữ thường, số và dấu gạch dưới (_). Tự tạo từ tên.";

      document.getElementById("te-short").value = t ? (t.shortName || "") : "";
      document.getElementById("te-ainotes").value = t ? (t.aiNotes || "") : "";
      document.getElementById("te-formula").value = t ? (t.formula || "") : "";
      document.getElementById("te-examples").value = t && Array.isArray(t.examples)
        ? t.examples.map(ex => `${ex.en} | ${ex.vi}`).join("\n")
        : "";
      document.getElementById("te-tip").value = t ? (t.tip || "") : "";
      document.getElementById("te-advice").value = t ? (t.focusAdvice || "") : "";
      document.getElementById("topic-json-autofill").value = "";
      setTopicEditorStatus("", "");

      document.getElementById("topic-editor-modal").classList.remove("hidden");
    }

    function closeTopicEditor() {
      document.getElementById("topic-editor-modal").classList.add("hidden");
      editingTopicId = null;
    }

    function handleTopicModalBackdropClick(event) {
      if (event.target && event.target.id === "topic-editor-modal") {
        closeTopicEditor();
      }
    }

    function autoFillTopicIdFromName() {
      if (editingTopicId) return;
      const nameVal = document.getElementById("te-name").value;
      const idInput = document.getElementById("te-id");
      if (!idInput.dataset.manualEdit) {
        idInput.value = slugifyTopicId(nameVal);
      }
    }

    function buildTheoryPromptForTopic(topicNameInput) {
      const topicLabel = topicNameInput || "[NHẬP TÊN CHỦ ĐỀ NGỮ PHÁP BẠN MUỐN HỌC, VD: Should / Shouldn't]";
      return `Bạn là giáo viên tiếng Anh dạy người Việt mới học lại ngữ pháp cơ bản.
Hãy soạn bộ lý thuyết ngắn gọn, siêu dễ hiểu (đến mức trẻ con đọc cũng hiểu) cho chủ đề: "${topicLabel}".

CHỈ trả về một đối tượng JSON hợp lệ duy nhất (đặt trong khối \`\`\`json ... \`\`\`, không thêm lời dẫn bên ngoài) theo đúng cấu trúc:
{
  "id": "ma_chu_de_khong_dau_gach_duoi",
  "name": "Tên đầy đủ tiếng Việt kèm tiếng Anh",
  "shortName": "Tên ngắn gọn tối đa 3-4 từ",
  "aiNotes": "Mô tả phạm vi kiến thức cụ thể của chủ đề này để AI khác dựa vào đó tạo đề không bị lạc đề (1-2 câu)",
  "formula": "(+) Công thức khẳng định\\n(-) Công thức phủ định\\n(?) Công thức nghi vấn",
  "examples": [
    {"en": "Câu ví dụ 1 ngắn gọn", "vi": "Dịch nghĩa tiếng Việt 1"},
    {"en": "Câu ví dụ 2 ngắn gọn", "vi": "Dịch nghĩa tiếng Việt 2"},
    {"en": "Câu ví dụ 3 ngắn gọn", "vi": "Dịch nghĩa tiếng Việt 3"}
  ],
  "tip": "Mẹo nhớ nhanh 1-2 câu ngắn, chỉ rõ dấu hiệu nhận biết",
  "focusAdvice": "Lời khuyên 1 câu ngắn để nhắc học viên khi làm sai chủ đề này"
}`;
    }

    async function copyTheoryPromptForTopic() {
      const nameVal = document.getElementById("te-name").value.trim();
      const promptText = buildTheoryPromptForTopic(nameVal);
      let copied = false;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        try {
          await navigator.clipboard.writeText(promptText);
          copied = true;
        } catch (_) {}
      }
      if (!copied) {
        const temp = document.createElement("textarea");
        temp.value = promptText;
        temp.style.position = "fixed";
        temp.style.opacity = "0";
        document.body.appendChild(temp);
        temp.select();
        try { copied = document.execCommand("copy"); } catch (_) {}
        document.body.removeChild(temp);
      }
      if (copied) {
        setTopicEditorStatus("ok", "✅ Đã chép prompt tạo lý thuyết! Dán sang AI chat rồi copy JSON trả về vào ô trên.");
      } else {
        setTopicEditorStatus("err", "⚠️ Không thể tự động chép. Hãy kiểm tra quyền clipboard của trình duyệt.");
      }
    }

    function autoFillTopicFromJson() {
      const raw = document.getElementById("topic-json-autofill").value.trim();
      if (!raw) {
        setTopicEditorStatus("err", "⚠️ Vui lòng dán khối JSON lý thuyết AI trả về vào ô trước.");
        return;
      }
      let obj = null;
      try {
        const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
        obj = JSON.parse(cleaned);
      } catch (_) {
        const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
        if (fence && fence[1]) {
          try { obj = JSON.parse(fence[1].trim()); } catch (_) {}
        }
        if (!obj) {
          const first = raw.indexOf("{");
          const last = raw.lastIndexOf("}");
          if (first !== -1 && last > first) {
            try { obj = JSON.parse(raw.slice(first, last + 1)); } catch (_) {}
          }
        }
      }

      if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
        setTopicEditorStatus("err", "❌ Không đọc được đối tượng JSON hợp lệ. Hãy kiểm tra lại đoạn bạn dán.");
        return;
      }

      if (typeof obj.name === "string" && obj.name.trim()) {
        document.getElementById("te-name").value = obj.name.trim();
      }
      if (!editingTopicId) {
        const candidateId = typeof obj.id === "string" && obj.id.trim()
          ? slugifyTopicId(obj.id)
          : slugifyTopicId(document.getElementById("te-name").value);
        if (candidateId) document.getElementById("te-id").value = candidateId;
      }
      if (typeof obj.shortName === "string") document.getElementById("te-short").value = obj.shortName.trim();
      if (typeof obj.aiNotes === "string") document.getElementById("te-ainotes").value = obj.aiNotes.trim();
      if (typeof obj.formula === "string") document.getElementById("te-formula").value = obj.formula.trim();
      if (Array.isArray(obj.examples)) {
        const lines = obj.examples
          .filter(ex => ex && typeof ex.en === "string")
          .map(ex => `${ex.en.trim()} | ${(ex.vi || "").trim()}`);
        document.getElementById("te-examples").value = lines.join("\n");
      }
      if (typeof obj.tip === "string") document.getElementById("te-tip").value = obj.tip.trim();
      if (typeof obj.focusAdvice === "string") document.getElementById("te-advice").value = obj.focusAdvice.trim();

      setTopicEditorStatus("ok", "✅ Đã tự điền lý thuyết từ JSON! Bạn xem lại các ô bên dưới rồi bấm Lưu chủ đề.");
    }

    function refreshAllTopicDependentViews() {
      syncDynamicTopicCounts();
      renderHomeTopicChips();
      renderLevelBalanceNote();
      selectedQuizTopics = selectedQuizTopics.filter(id => Boolean(TOPIC_MAP[id]));
      if (selectedQuizTopics.length === 0) selectedQuizTopics = TOPICS.map(t => t.id);
      selectedJsonPromptTopics = selectedJsonPromptTopics.filter(id => Boolean(TOPIC_MAP[id]));
      if (selectedJsonPromptTopics.length === 0) selectedJsonPromptTopics = TOPICS.map(t => t.id);
      renderReviewCards();
    }

    async function saveTopicFromEditor() {
      const name = document.getElementById("te-name").value.trim();
      const rawId = document.getElementById("te-id").value.trim();
      const id = editingTopicId ? editingTopicId : slugifyTopicId(rawId || name);
      const shortName = document.getElementById("te-short").value.trim();
      const aiNotes = document.getElementById("te-ainotes").value.trim();
      const formula = document.getElementById("te-formula").value.trim();
      const examplesRaw = document.getElementById("te-examples").value.trim();
      const tip = document.getElementById("te-tip").value.trim();
      const focusAdvice = document.getElementById("te-advice").value.trim() || tip;

      if (!name) {
        alert("Vui lòng nhập Tên chủ đề.");
        return;
      }
      if (!id || !/^[a-z0-9_]+$/.test(id)) {
        alert("Mã chủ đề (ID) chỉ được gồm chữ thường không dấu, số và dấu gạch dưới (_).");
        return;
      }
      if (!editingTopicId && TOPIC_MAP[id]) {
        alert(`Mã chủ đề "${id}" đã tồn tại. Vui lòng đổi mã khác.`);
        return;
      }
      if (!formula) {
        alert("Vui lòng nhập Công thức trọng tâm.");
        return;
      }
      if (!tip) {
        alert("Vui lòng nhập Mẹo nhớ nhanh.");
        return;
      }

      const wasEditing = Boolean(editingTopicId);
      const ok = await openConfirmModal({
        title: wasEditing ? "💾 Xác nhận lưu chỉnh sửa chủ đề?" : "➕ Xác nhận thêm chủ đề mới?",
        message: wasEditing
          ? `Lưu thay đổi nội dung lý thuyết cho chủ đề "${name}"?`
          : `Thêm chủ đề "${name}" (ID: ${id}) vào danh sách ôn tập và tạo đề?`,
        confirmText: wasEditing ? "Lưu thay đổi" : "Thêm chủ đề"
      });
      if (!ok) return;

      const examples = examplesRaw
        ? examplesRaw.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
            const parts = line.split("|");
            return {
              en: (parts[0] || "").trim(),
              vi: (parts.slice(1).join("|") || "").trim()
            };
          }).filter(ex => ex.en)
        : [];

      const topicObj = {
        id,
        name,
        shortName: shortName || name.split(" (")[0],
        aiNotes,
        formula,
        examples,
        tip,
        focusAdvice,
        missingTheory: false
      };

      if (wasEditing) {
        const idx = TOPICS.findIndex(t => t.id === editingTopicId);
        if (idx !== -1) TOPICS[idx] = topicObj;
      } else {
        TOPICS.push(topicObj);
        selectedQuizTopics.push(id);
        selectedJsonPromptTopics.push(id);
      }

      saveTopicsToStorage();
      refreshAllTopicDependentViews();
      closeTopicEditor();
      if (wasEditing && viewingReviewTopicId === id) {
        openReviewTopicDetail(id);
      }
      showToast(wasEditing ? "✅ Đã cập nhật nội dung chủ đề!" : `✅ Đã thêm chủ đề mới "${topicObj.shortName}"!`, "info");
    }

    async function deleteTopic(topicId) {
      if (window.PlatformAuth && window.PlatformAuth.isOnlineMode() && !window.PlatformAuth.canManageContent()) {
        showToast("🔒 Chỉ Quản lý (Giáo viên) hoặc Quản trị (Admin) mới có quyền xóa chủ đề hệ thống.", "warn");
        return;
      }
      if (TOPICS.length <= 1) {
        alert("Cần giữ lại ít nhất 1 chủ đề để ứng dụng hoạt động.");
        return;
      }
      const target = TOPIC_MAP[topicId];
      if (!target) return;
      const ok = await openConfirmModal({
        title: "🗑️ Xác nhận xóa chủ đề?",
        message: `Bạn có chắc muốn xóa chủ đề "${target.name}" không?\nCác đề đã lưu trước đây vẫn được giữ nguyên trong mục Đề đã lưu.`,
        confirmText: "Xóa chủ đề",
        danger: true
      });
      if (!ok) return;

      TOPICS = TOPICS.filter(t => t.id !== topicId);
      if (viewingReviewTopicId === topicId) viewingReviewTopicId = null;
      saveTopicsToStorage();
      refreshAllTopicDependentViews();
      showToast(`🗑️ Đã xóa chủ đề "${getTopicShortName(target)}".`, "warn");
    }

    async function resetDefaultTopics() {
      const ok = await openConfirmModal({
        title: "↺ Khôi phục chủ đề mặc định?",
        message: "Mọi chủ đề bạn tự thêm hoặc chỉnh sửa sẽ được thay thế bằng 7 chủ đề gốc ban đầu.",
        confirmText: "Khôi phục",
        danger: true
      });
      if (!ok) return;
      SafeStorage.remove(STORAGE_KEYS.CUSTOM_TOPICS);
      loadTopicsFromStorage();
      viewingReviewTopicId = null;
      selectedQuizTopics = TOPICS.map(t => t.id);
      selectedJsonPromptTopics = TOPICS.map(t => t.id);
      refreshAllTopicDependentViews();
      showToast("↺ Đã khôi phục 7 chủ đề mặc định.", "info");
    }

    function showReview(highlightTopicId = null) {
      const searchEl = document.getElementById("review-search-input");
      if (searchEl && !highlightTopicId) searchEl.value = "";
      viewingReviewTopicId = (highlightTopicId && TOPIC_MAP[highlightTopicId]) ? highlightTopicId : null;
      reviewBookSpreadIndex = 0;
      renderReviewBook();
      switchView("review");
    }

    function selectQuizSource(src) {
      const hasKey = getGeminiKeys().length > 0;
      if ((src === "ai" || src === "ai_search" || src === "paste") && !hasKey) {
        selectedQuizSource = "bank";
      } else {
        selectedQuizSource = src;
      }
      renderSourceSelector();
      renderLevelCards();
      const activeSrcBtn = document.querySelector("#source-options-row .source-btn.active");
      if (activeSrcBtn) triggerBubbleWobble(activeSrcBtn);
    }

    function renderPartialDraftBanner() {
      const banner = document.getElementById("partial-draft-banner");
      const info = document.getElementById("partial-draft-info");
      if (!partialAIDraft) {
        banner.classList.add("hidden");
        return;
      }

      const loadedCount = partialAIDraft.collectedAll.length;
      const bannerTarget = partialAIDraft.targetTotal || currentQuestionCount;
      const missingCount = bannerTarget - loadedCount;
      if (missingCount <= 0) {
        partialAIDraft = null;
        banner.classList.add("hidden");
        return;
      }

      const lvName = LEVEL_LABELS[partialAIDraft.level]?.text || partialAIDraft.level;
      info.textContent = `Mức ${lvName}: đã giữ ${loadedCount}/${bannerTarget} câu, còn thiếu ${missingCount} câu.`;
      banner.classList.remove("hidden");
    }

    async function discardPartialDraft() {
      const ok = await openConfirmModal({
        title: "✕ Bỏ đề AI đang tải dở?",
        message: "Các câu hỏi AI đã tải được trong bản nháp này sẽ bị xóa bỏ.",
        confirmText: "Bỏ bản nháp",
        danger: true
      });
      if (!ok) return;
      partialAIDraft = null;
      renderPartialDraftBanner();
      showToast("Đã bỏ đề AI tải dở.", "info");
    }

    function renderSourceSelector() {
      const keys = getGeminiKeys();
      const hasKey = keys.length > 0;
      const availableCount = keys.filter(k => !isKeyOnCooldown(k)).length;
      const model = getGeminiModel();
      if (!hasKey && (selectedQuizSource === "ai" || selectedQuizSource === "ai_search" || selectedQuizSource === "paste")) {
        selectedQuizSource = "bank";
      }

      const btnAI = document.getElementById("src-btn-ai");
      const btnAISearch = document.getElementById("src-btn-ai-search");
      const btnPaste = document.getElementById("src-btn-paste");
      const btnJson = document.getElementById("src-btn-json");
      const btnBank = document.getElementById("src-btn-bank");
      const note = document.getElementById("source-note");

      btnAI.disabled = !hasKey;
      btnAISearch.disabled = !hasKey;
      btnPaste.disabled = !hasKey;

      btnAI.classList.toggle("active", selectedQuizSource === "ai");
      btnAISearch.classList.toggle("active", selectedQuizSource === "ai_search");
      btnPaste.classList.toggle("active", selectedQuizSource === "paste");
      btnJson.classList.toggle("active", selectedQuizSource === "json_paste");
      btnBank.classList.toggle("active", selectedQuizSource === "bank");

      // Ẩn/hiện khu vực Dán bài tập, Dán JSON vs Lưới chọn mức độ
      const pastePanel = document.getElementById("paste-panel");
      const jsonPanel = document.getElementById("json-paste-panel");
      const levelGridWrap = document.getElementById("level-grid-wrap");
      const isCustomInputSource = selectedQuizSource === "paste" || selectedQuizSource === "json_paste";
      pastePanel.classList.toggle("hidden", selectedQuizSource !== "paste");
      jsonPanel.classList.toggle("hidden", selectedQuizSource !== "json_paste");
      levelGridWrap.classList.toggle("hidden", isCustomInputSource);
      const setupFooter = document.getElementById("quiz-setup-footer");
      if (setupFooter) setupFooter.classList.toggle("hidden", isCustomInputSource);

      if (selectedQuizSource === "json_paste") {
        note.innerHTML = `⚡ <strong>Chế độ 0 tốn API:</strong> Dùng mục <em>Gợi ý prompt tạo đề</em> bên dưới để gửi cho AI chat bất kỳ (Gemini, ChatGPT, Claude...), rồi dán JSON vào để làm bài ngay mà không cần API key.`;
        renderJsonTopicPicker();
        renderJsonTypePicker();
        refreshJsonPromptPreview();
      } else if (!hasKey) {
        note.innerHTML = `Chưa có key, đang dùng ngân hàng có sẵn (hoặc chọn <strong>⚡ Dán JSON</strong> không cần key). <a onclick="showSettings()">Nhập Gemini API key tại Cài đặt</a> để bật các chế độ gọi API trực tiếp.`;
      } else if (selectedQuizSource === "ai") {
        note.innerHTML = `✨ Đang dùng <strong>Gemini AI (${escapeHtml(model)})</strong> — có <strong>${availableCount}/${keys.length}</strong> key sẵn sàng (tự xoay vòng khi hết quota).`;
      } else if (selectedQuizSource === "ai_search") {
        note.innerHTML = `🌐 Đang dùng <strong>Gemini + Google Search (${escapeHtml(model)})</strong> để tham khảo dạng bài thực tế trên mạng rồi soạn lại thành đề mới (tự quay về AI tạo đề mới nếu gặp lỗi).`;
      } else if (selectedQuizSource === "paste") {
        note.innerHTML = `📋 Dán bài tập của bạn vào ô bên dưới — <strong>Gemini (${escapeHtml(model)})</strong> sẽ chuyển thành câu trắc nghiệm A–D, tự phân loại ${TOPICS.length} chủ đề và hỗ trợ bổ sung cho đủ số câu bạn chọn (tối đa 50).`;
      } else {
        note.innerHTML = `📚 Đang dùng <strong>Ngân hàng có sẵn (${QUESTION_BANK.length} câu)</strong> — chạy ngay không cần mạng.`;
      }
    }

    function getSavedQuestionCount() {
      const v = Number(SafeStorage.get(STORAGE_KEYS.QUESTION_COUNT, DEFAULT_QUESTION_COUNT));
      return QUESTION_COUNT_OPTIONS.includes(v) ? v : DEFAULT_QUESTION_COUNT;
    }

    function getSourceDisplayName(src) {
      if (src === "ai") return `🤖 AI tạo đề mới (${getGeminiModel()})`;
      if (src === "ai_search") return `🌐 AI tìm trên mạng (${getGeminiModel()})`;
      if (src === "paste") return "📋 Dán bài tập của tôi";
      if (src === "json_paste") return "⚡ Dán JSON (0 tốn API)";
      return "📚 Ngân hàng có sẵn";
    }

    function getFilteredSetupTopics() {
      const query = normalizeSearchText(document.getElementById("setup-topic-search-input")?.value || "");
      return TOPICS.filter(t => {
        if (!query) return true;
        const haystack = normalizeSearchText(`${t.name} ${t.shortName || ""} ${t.id} ${t.aiNotes || ""}`);
        return haystack.includes(query);
      });
    }

    function handleSetupTopicSearch() {
      setupBookSpreadIndex = 0;
      renderSetupTopicsBook();
    }

    function flipSetupBookPage(delta) {
      const filtered = getFilteredSetupTopics();
      const totalSpreads = Math.max(1, Math.ceil(filtered.length / BOOK_ITEMS_PER_SPREAD));
      const next = setupBookSpreadIndex + delta;
      if (next < 0 || next >= totalSpreads) return;
      triggerBookFlipAnimation("setup-book-flip-sheet", delta);
      setupBookSpreadIndex = next;
      setTimeout(() => renderSetupTopicsBook(), 190);
    }

    function renderSetupTopicsBook() {
      const leftEl = document.getElementById("setup-book-left-list");
      const rightEl = document.getElementById("setup-book-right-list");
      if (!leftEl || !rightEl) return;

      const isBankMode = selectedQuizSource === "bank";
      const validSelected = selectedQuizTopics.filter(id => Boolean(TOPIC_MAP[id]));
      selectedQuizTopics = validSelected;

      const countLabel = document.getElementById("quiz-topic-selected-count");
      if (countLabel) countLabel.textContent = String(validSelected.length);

      const filtered = getFilteredSetupTopics();
      const totalSpreads = Math.max(1, Math.ceil(filtered.length / BOOK_ITEMS_PER_SPREAD));
      if (setupBookSpreadIndex >= totalSpreads) setupBookSpreadIndex = totalSpreads - 1;
      if (setupBookSpreadIndex < 0) setupBookSpreadIndex = 0;

      const start = setupBookSpreadIndex * BOOK_ITEMS_PER_SPREAD;
      const leftItems = filtered.slice(start, start + BOOK_ITEMS_PER_PAGE);
      const rightItems = filtered.slice(start + BOOK_ITEMS_PER_PAGE, start + BOOK_ITEMS_PER_SPREAD);

      const renderCheckRows = (items) => {
        if (filtered.length === 0) {
          return `<div style="color:var(--muted); font-size:0.86rem; padding:10px 4px;">🔍 Không tìm thấy chủ đề phù hợp.</div>`;
        }
        if (items.length === 0) {
          return `<div style="color:var(--muted); font-size:0.84rem; font-style:italic; padding:8px 4px;">— Hết danh sách —</div>`;
        }
        return items.map(t => {
          const origIdx = TOPICS.findIndex(x => x.id === t.id);
          const checked = validSelected.includes(t.id);
          const bankCount = isBankMode ? QUESTION_BANK.filter(q => q.topic === t.id).length : null;
          const bankPillHtml = isBankMode
            ? `<span class="book-toc-bank-pill ${bankCount === 0 ? "zero" : ""}" title="Số câu hiện có trong Ngân hàng đề">${bankCount} câu</span>`
            : "";
          return `
            <label class="book-toc-line check-row ${checked ? "checked" : ""}" data-topic-id="${t.id}">
              <span style="display:flex; align-items:flex-start; gap:6px; flex:1; min-width:0;">
                <span class="book-toc-num">${origIdx + 1}.</span>
                <span>${escapeHtml(t.name)}</span>
                ${isTopicMissingTheory(t) ? `<span class="missing-theory-bang" title="Lý thuyết chưa được bổ sung">!</span>` : ""}
              </span>
              <span style="display:inline-flex; align-items:center; flex-shrink:0;">
                ${bankPillHtml}
                <input type="checkbox" ${checked ? "checked" : ""} onchange="toggleQuizTopic('${t.id}', this.closest('.check-row'))" />
              </span>
            </label>
          `;
        }).join("");
      };

      leftEl.innerHTML = renderCheckRows(leftItems);
      rightEl.innerHTML = filtered.length === 0 ? "" : renderCheckRows(rightItems);

      const leftP = setupBookSpreadIndex * 2 + 1;
      const rightP = leftP + 1;
      document.getElementById("setup-book-left-pnum").textContent = `Trang ${leftP}`;
      document.getElementById("setup-book-right-pnum").textContent = `Trang ${rightP}`;
      document.getElementById("setup-book-spread-info").textContent = `Tờ ${setupBookSpreadIndex + 1}/${totalSpreads}`;
      document.getElementById("setup-book-prev").disabled = setupBookSpreadIndex <= 0;
      document.getElementById("setup-book-next").disabled = setupBookSpreadIndex >= totalSpreads - 1;

      const query = normalizeSearchText(document.getElementById("setup-topic-search-input")?.value || "");
      const matchEl = document.getElementById("setup-book-match-info");
      if (matchEl) {
        matchEl.textContent = query ? `Khớp ${filtered.length}/${TOPICS.length} chủ đề` : "Bấm vào dòng để tick";
      }

      updateSetupSelectedSummary();
    }

    function updateSetupSelectedSummary() {
      const summaryEl = document.getElementById("setup-selected-topics-summary");
      if (!summaryEl) return;
      const validSelected = selectedQuizTopics.filter(id => Boolean(TOPIC_MAP[id]));
      if (validSelected.length === 0) {
        summaryEl.innerHTML = `<strong>📌 Đã chọn 0 chủ đề</strong> — hãy tick ít nhất 1 chủ đề trong cuốn sách phía trên.`;
      } else if (validSelected.length === TOPICS.length) {
        summaryEl.innerHTML = `<strong>✅ Đã chọn tất cả ${TOPICS.length} chủ đề</strong>.`;
      } else {
        const names = validSelected.map(id => escapeHtml(getTopicShortName(TOPIC_MAP[id]))).join(", ");
        summaryEl.innerHTML = `<strong>✅ Đã chọn ${validSelected.length} chủ đề:</strong> ${names}`;
      }
    }

    function toggleQuizTopic(topicId, rowEl = null) {
      const isNowSelected = !selectedQuizTopics.includes(topicId);
      if (isNowSelected) {
        selectedQuizTopics = [...selectedQuizTopics, topicId];
      } else {
        selectedQuizTopics = selectedQuizTopics.filter(id => id !== topicId);
      }

      // Cập nhật nhanh đúng dòng vừa tick + thanh tóm tắt, tránh vẽ lại cả trang gây khựng
      if (rowEl) {
        rowEl.classList.toggle("checked", isNowSelected);
        triggerBubbleWobble(rowEl);
      }
      const countLabel = document.getElementById("quiz-topic-selected-count");
      if (countLabel) countLabel.textContent = String(selectedQuizTopics.length);
      updateSetupSelectedSummary();
      updateQuizSetupReadinessAndLevels();
    }

    function setAllQuizTopics(selectAll) {
      selectedQuizTopics = selectAll ? TOPICS.map(t => t.id) : [];
      renderSetupTopicsBook();
      updateQuizSetupReadinessAndLevels();
    }

    function toggleQuizType(typeId, el = null) {
      if (selectedQuizTypes.includes(typeId)) {
        selectedQuizTypes = selectedQuizTypes.filter(id => id !== typeId);
      } else {
        selectedQuizTypes = [...selectedQuizTypes, typeId];
      }
      renderLevelCards();
      if (el) triggerBubbleWobble(document.querySelector(`#quiz-type-picker input[onchange*="'${typeId}'"]`)?.closest(".topic-check-item"));
    }

    function setAllQuizTypes(selectAll) {
      selectedQuizTypes = selectAll ? QUESTION_TYPES.map(t => t.id) : [];
      renderLevelCards();
    }

    function selectQuestionCount(n) {
      if (!QUESTION_COUNT_OPTIONS.includes(n)) return;
      pickedQuestionCount = n;
      currentQuestionCount = n;
      SafeStorage.set(STORAGE_KEYS.QUESTION_COUNT, n);
      renderLevelCards();
      const selBtn = document.querySelector("#count-options .count-btn.selected");
      if (selBtn) triggerBubbleWobble(selBtn);
    }

    function selectLevel(levelId) {
      selectedQuizLevel = levelId;
      renderLevelCards();
      const selCard = document.querySelector("#level-grid .level-card.selected");
      if (selCard) triggerBubbleWobble(selCard);
    }

    function updateQuizSetupReadinessAndLevels() {
      const hasKey = getGeminiKeys().length > 0;
      const isBankMode = selectedQuizSource === "bank";
      const validSelected = selectedQuizTopics.filter(id => Boolean(TOPIC_MAP[id]));
      const validTypes = selectedQuizTypes.filter(id => Boolean(QUESTION_TYPE_MAP[id]));

      const emptyWarn = document.getElementById("quiz-topic-empty-warn");
      if (emptyWarn) emptyWarn.classList.toggle("hidden", validSelected.length > 0);

      const typeEmptyWarn = document.getElementById("quiz-type-empty-warn");
      if (typeEmptyWarn) typeEmptyWarn.classList.toggle("hidden", validTypes.length > 0);

      const bankPoolForSelection = isBankMode
        ? QUESTION_BANK.filter(q => {
            if (!validSelected.includes(q.topic)) return false;
            const qt = getQuestionType(q);
            if (validTypes.includes(qt)) return true;
            if (qt === "mcq" && validTypes.includes("fill")) return true;
            return false;
          })
        : [];
      const availBankCount = isBankMode ? bankPoolForSelection.length : MAX_QUESTIONS;

      const bankNote = document.getElementById("bank-avail-note");
      if (bankNote) {
        if (isBankMode && validSelected.length > 0 && validTypes.length > 0) {
          if (availBankCount === 0) {
            bankNote.textContent = "⚠️ Chủ đề & kiểu bài bạn chọn hiện có 0 câu trong Ngân hàng có sẵn. Hãy chuyển sang '🤖 AI tạo đề mới' hoặc '⚡ Dán JSON (0 tốn API)'!";
            bankNote.classList.remove("hidden");
          } else if (pickedQuestionCount && availBankCount < pickedQuestionCount) {
            bankNote.textContent = `ℹ️ Tổ hợp bạn chọn hiện có ${availBankCount} câu gốc trong ngân hàng. Với đề ${pickedQuestionCount} câu, phần dư sẽ tự lặp lại câu cũ (gắn nhãn 🔁 Câu ôn lại).`;
            bankNote.classList.remove("hidden");
          } else {
            bankNote.classList.add("hidden");
          }
        } else {
          bankNote.classList.add("hidden");
        }
      }

      // Cập nhật lưới mức độ
      const grid = document.getElementById("level-grid");
      if (grid) {
        grid.innerHTML = LEVEL_INFO.map(lv => {
          let uniqueText = "";
          if (selectedQuizSource === "ai" && hasKey) {
            uniqueText = "AI soạn mới đa dạng theo chủ đề & kiểu bài";
          } else if (selectedQuizSource === "ai_search" && hasKey) {
            uniqueText = "AI tìm dạng bài trên mạng & soạn mới";
          } else {
            const uniqueCount = lv.id === "all"
              ? availBankCount
              : bankPoolForSelection.filter(q => q.level === lv.id).length;

            uniqueText = lv.id === "all"
              ? `Có ${uniqueCount} câu gốc phù hợp`
              : `Có ${uniqueCount} câu đúng mức (thiếu mượn mức kề)`;
          }

          const isSelected = selectedQuizLevel === lv.id;
          return `
            <div class="level-card ${isSelected ? "selected" : ""}" onclick="selectLevel('${lv.id}')">
              <span class="level-tag ${lv.tagCls}">${lv.tag}</span>
              <h3>${lv.title}</h3>
              <p>${lv.desc}</p>
              <div class="level-unique-note">${uniqueText}</div>
              <strong>${isSelected ? "✔ Đã chọn mức này" : "Bấm để chọn"}</strong>
            </div>
          `;
        }).join("");
      }

      // Nút Tạo đề chỉ sáng lên khi chọn đủ Chủ đề + Kiểu bài + Số câu + Mức độ
      const createBtn = document.getElementById("btn-confirm-create-quiz");
      const readyHint = document.getElementById("setup-ready-hint");
      const missingSteps = [];
      if (validSelected.length === 0) missingSteps.push("Chủ đề");
      if (validTypes.length === 0) missingSteps.push("Kiểu bài");
      if (!pickedQuestionCount) missingSteps.push("Số câu");
      if (!selectedQuizLevel) missingSteps.push("Mức độ");
      const bankBlocked = isBankMode && validSelected.length > 0 && validTypes.length > 0 && availBankCount === 0;
      const canCreate = missingSteps.length === 0 && !bankBlocked;

      if (createBtn) {
        createBtn.disabled = !canCreate;
        createBtn.classList.toggle("is-ready", canCreate);
      }
      if (readyHint) {
        if (bankBlocked) {
          readyHint.textContent = "⚠️ Tổ hợp chủ đề & kiểu bài chưa có câu trong Ngân hàng.";
        } else if (canCreate) {
          const lvName = LEVEL_LABELS[selectedQuizLevel]?.text || selectedQuizLevel;
          readyHint.textContent = `✅ Sẵn sàng: ${validSelected.length} chủ đề • ${validTypes.length} kiểu bài • ${pickedQuestionCount} câu • ${lvName}`;
        } else {
          readyHint.textContent = `Còn thiếu: ${missingSteps.join(" + ")} để sáng nút Tạo đề.`;
        }
      }
    }

    // Render toàn bộ luồng: Bước 2 (Sách chọn chủ đề) -> Bước 3 (Kiểu bài) -> Bước 4 (Số câu) -> Bước 5 (Mức độ)
    function renderLevelCards() {
      // --- Bước 2: Cuốn sách chọn chủ đề ---
      renderSetupTopicsBook();

      // --- Bước 3: Kiểu bài ---
      const validTypes = selectedQuizTypes.filter(id => Boolean(QUESTION_TYPE_MAP[id]));
      selectedQuizTypes = validTypes;
      const typeCountEl = document.getElementById("quiz-type-selected-count");
      if (typeCountEl) typeCountEl.textContent = String(validTypes.length);

      const typePickerEl = document.getElementById("quiz-type-picker");
      if (typePickerEl) {
        typePickerEl.innerHTML = QUESTION_TYPES.map(qt => {
          const checked = validTypes.includes(qt.id);
          return `
            <label class="topic-check-item ${checked ? "checked" : ""}">
              <input type="checkbox" ${checked ? "checked" : ""} onchange="toggleQuizType('${qt.id}', this)" />
              <span>${qt.icon} ${escapeHtml(qt.name)}</span>
              <small>${escapeHtml(qt.desc)}</small>
            </label>
          `;
        }).join("");
      }

      // --- Bước 4: Số câu ---
      const countOptsEl = document.getElementById("count-options");
      if (countOptsEl) {
        countOptsEl.innerHTML = QUESTION_COUNT_OPTIONS.map(n => {
          const minutes = Math.round(n * 0.5);
          const isSelected = n === pickedQuestionCount;
          return `
            <button type="button" class="count-btn ${isSelected ? "selected" : ""}" onclick="selectQuestionCount(${n})">
              ${n} câu
              <small>≈ ${minutes} phút</small>
              ${isSelected ? '<span class="last-tag">✔ đã chọn</span>' : ""}
            </button>
          `;
        }).join("");
      }

      // --- Bước 5 & Nút Tạo đề ---
      updateQuizSetupReadinessAndLevels();
    }

    async function confirmAndStartQuiz() {
      return withActionLock("create_quiz", async () => {
        const chosenTopics = selectedQuizTopics.filter(id => Boolean(TOPIC_MAP[id]));
        const chosenTypes = selectedQuizTypes.filter(id => Boolean(QUESTION_TYPE_MAP[id]));
        if (chosenTopics.length === 0 || chosenTypes.length === 0 || !pickedQuestionCount || !selectedQuizLevel) {
          return;
        }
        currentQuestionCount = pickedQuestionCount;
        if (selectedQuizSource === "bank") {
          const availCount = QUESTION_BANK.filter(q => {
            if (!chosenTopics.includes(q.topic)) return false;
            const qt = getQuestionType(q);
            return chosenTypes.includes(qt) || (qt === "mcq" && chosenTypes.includes("fill"));
          }).length;
          if (availCount === 0) {
            alert("Tổ hợp chủ đề & kiểu bài bạn chọn hiện có 0 câu trong Ngân hàng có sẵn.");
            return;
          }
        }

        const lvLabel = LEVEL_LABELS[selectedQuizLevel]?.text || selectedQuizLevel;
        const topicSummary = chosenTopics.length === TOPICS.length
          ? `Tất cả ${TOPICS.length} chủ đề`
          : chosenTopics.map(id => getTopicShortName(TOPIC_MAP[id])).join(", ");
        const typeSummary = chosenTypes.map(id => QUESTION_TYPE_MAP[id].name).join(", ");

        const ok = await openConfirmModal({
          title: "🚀 Xác nhận tạo bài kiểm tra?",
          message: `• Nguồn đề: ${getSourceDisplayName(selectedQuizSource)}\n• Chủ đề (${chosenTopics.length}): ${topicSummary}\n• Kiểu bài (${chosenTypes.length}): ${typeSummary}\n• Số câu: ${currentQuestionCount} câu\n• Mức độ: ${lvLabel}`,
          confirmText: "Bắt đầu tạo đề"
        });
        if (!ok) return;

        SafeStorage.set(STORAGE_KEYS.QUESTION_COUNT, currentQuestionCount);
        currentSessionTopics = [...chosenTopics];
        currentSessionTypes = [...chosenTypes];
        startQuiz(selectedQuizLevel, currentSessionTopics, currentSessionTypes);
      });
    }

    function showLevelSelect() {
      if (getGeminiKeys().length === 0 && selectedQuizSource !== "json_paste") {
        selectedQuizSource = "bank";
      } else if (getGeminiKeys().length > 0 && selectedQuizSource === "bank") {
        selectedQuizSource = "ai";
      }
      if (selectedQuizTopics.length === 0) {
        selectedQuizTopics = TOPICS.map(t => t.id);
      }
      pickedQuestionCount = null;
      selectedQuizLevel = null;
      setupBookSpreadIndex = 0;
      const setupSearch = document.getElementById("setup-topic-search-input");
      if (setupSearch) setupSearch.value = "";
      currentQuestionCount = getSavedQuestionCount();
      renderPartialDraftBanner();
      renderLevelBalanceNote();
      renderSourceSelector();
      renderLevelCards();
      switchView("level");
    }

