
    // =========================================================
    // 1. BỘ LƯU TRỮ AN TOÀN (localStorage + DỰ PHÒNG BỘ NHỚ)
    // =========================================================
    const STORAGE_KEYS = {
      SAVED_TESTS: "egb_saved_tests_v1",
      IN_PROGRESS: "egb_in_progress_v1",
      THEME: "egb_theme_v1",
      USER_NAME: "egb_user_name_v1",
      GEMINI_KEY: "egb_gemini_key_v1",
      GEMINI_KEYS: "egb_gemini_keys_v2",
      GEMINI_KEY_COOLDOWNS: "egb_key_cd_v1",
      GEMINI_MODEL: "egb_gemini_model_v1",
      QUESTION_COUNT: "egb_question_count_v1",
      CUSTOM_TOPICS: "egb_custom_topics_v1",
      CUSTOM_QUESTIONS: "egb_custom_questions_v1",
      HIDE_DESCRIPTIONS: "egb_hide_desc_v1",
      ACCENT_THEME: "egb_accent_theme_v1"
    };

    const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";
    const KEY_COOLDOWN_MS = 60 * 60 * 1000; // Hết quota ngày / key lỗi: tạm nghỉ 1 giờ
    const RATE_LIMIT_COOLDOWN_MS = 2 * 60 * 1000; // Chỉ chạm giới hạn tốc độ (theo phút): nghỉ 2 phút
    const MAX_QUESTIONS_PER_CALL = 30; // Gộp nhiều chủ đề vào 1 lượt gọi, tối đa ~30 câu mỗi lượt
    const modelsWithoutThinkingConfig = new Set(); // Ghi nhớ model không hỗ trợ thinkingConfig trong phiên

    const SafeStorage = (() => {
      let memoryStore = {};
      let isAvailable = false;

      try {
        const testKey = "__egb_test__";
        window.localStorage.setItem(testKey, "1");
        window.localStorage.removeItem(testKey);
        isAvailable = true;
      } catch (err) {
        isAvailable = false;
      }

      return {
        isAvailable,
        get(key, defaultValue = null) {
          try {
            const raw = isAvailable ? window.localStorage.getItem(key) : memoryStore[key];
            if (raw === null || raw === undefined) return defaultValue;
            return JSON.parse(raw);
          } catch (err) {
            const memRaw = memoryStore[key];
            if (memRaw === undefined) return defaultValue;
            try { return JSON.parse(memRaw); } catch (_) { return defaultValue; }
          }
        },
        set(key, value) {
          const serialized = JSON.stringify(value);
          memoryStore[key] = serialized;
          if (isAvailable) {
            try {
              window.localStorage.setItem(key, serialized);
              return true;
            } catch (err) {
              showStorageWarning("Bộ nhớ trình duyệt bị đầy hoặc bị chặn. Dữ liệu mới đang được giữ tạm trong bộ nhớ.");
              return false;
            }
          }
          return false;
        },
        remove(key) {
          delete memoryStore[key];
          if (isAvailable) {
            try { window.localStorage.removeItem(key); } catch (_) {}
          }
        },
        clearAll() {
          Object.values(STORAGE_KEYS).forEach(k => this.remove(k));
        }
      };
    })();

    function showStorageWarning(customMsg = null) {
      const box = document.getElementById("storage-warning");
      if (!box) return;
      if (customMsg) {
        box.innerHTML = "⚠️ " + customMsg;
      }
      box.classList.remove("hidden");
    }

    // --- Hộp thoại xác nhận tùy chỉnh (Promise<boolean>) ---
    let confirmModalResolver = null;

    function openConfirmModal({
      title = "Xác nhận thao tác",
      message = "",
      confirmText = "Xác nhận",
      cancelText = "Hủy",
      danger = false
    } = {}) {
      return new Promise(resolve => {
        if (confirmModalResolver) {
          confirmModalResolver(false);
          confirmModalResolver = null;
        }
        confirmModalResolver = resolve;

        document.getElementById("confirm-modal-title").textContent = title;
        document.getElementById("confirm-modal-msg").textContent = message;
        document.getElementById("confirm-modal-cancel").textContent = cancelText;

        const okBtn = document.getElementById("confirm-modal-ok");
        okBtn.textContent = confirmText;
        okBtn.className = danger ? "btn btn-soft-orange btn-sm" : "btn btn-primary btn-sm";

        document.getElementById("app-confirm-modal").classList.remove("hidden");
      });
    }

    function resolveConfirmModal(result) {
      const modal = document.getElementById("app-confirm-modal");
      if (modal) modal.classList.add("hidden");
      if (confirmModalResolver) {
        const fn = confirmModalResolver;
        confirmModalResolver = null;
        fn(Boolean(result));
      }
    }

    function handleConfirmBackdropClick(event) {
      if (event.target && event.target.id === "app-confirm-modal") {
        resolveConfirmModal(false);
      }
    }

    document.addEventListener("keydown", e => {
      if (e.key === "Escape") {
        if (confirmModalResolver) {
          resolveConfirmModal(false);
        } else {
          const bankModal = document.getElementById("bank-stats-modal");
          if (bankModal && !bankModal.classList.contains("hidden")) {
            closeBankStatsModal();
          }
        }
      }
    });

    function showToast(message, type = "warn", durationMs = 4500) {
      const container = document.getElementById("toast-container");
      if (!container) return;
      const el = document.createElement("div");
      el.className = "toast-item" + (type === "info" ? " info" : "");
      el.textContent = message;
      container.appendChild(el);
      setTimeout(() => {
        el.style.opacity = "0";
        el.style.transition = "opacity 0.25s ease";
        setTimeout(() => el.remove(), 260);
      }, durationMs);
    }

    // =========================================================
    // 2. DỮ LIỆU CÁC CHỦ ĐỀ ÔN KIẾN THỨC (TỰ ĐỘNG THEO TOPICS.length)
    // =========================================================
    // DEFAULT_TOPICS được nạp từ js/default-data.js
    let TOPICS = [];
    let TOPIC_MAP = {};

    function cloneTopicsList(list) {
      return JSON.parse(JSON.stringify(list));
    }

    function loadTopicsFromStorage() {
      const saved = SafeStorage.get(STORAGE_KEYS.CUSTOM_TOPICS, null);
      if (Array.isArray(saved) && saved.length > 0) {
        TOPICS = cloneTopicsList(saved);
      } else {
        TOPICS = cloneTopicsList(DEFAULT_TOPICS);
      }
      TOPIC_MAP = Object.fromEntries(TOPICS.map(t => [t.id, t]));
      window.TOPICS = TOPICS;
      window.TOPIC_MAP = TOPIC_MAP;
    }

    function saveTopicsToStorage() {
      TOPIC_MAP = Object.fromEntries(TOPICS.map(t => [t.id, t]));
      window.TOPICS = TOPICS;
      window.TOPIC_MAP = TOPIC_MAP;
      SafeStorage.set(STORAGE_KEYS.CUSTOM_TOPICS, TOPICS);
      if (typeof window.syncCloudContentIfAuthorized === "function") {
        window.syncCloudContentIfAuthorized();
      }
    }

    window.STORAGE_KEYS = STORAGE_KEYS;
    window.SafeStorage = SafeStorage;

    function isTopicMissingTheory(topic) {
      if (!topic) return false;
      return Boolean(topic.missingTheory || !String(topic.formula || "").trim() || !String(topic.tip || "").trim());
    }
    window.isTopicMissingTheory = isTopicMissingTheory;

    function ensureTopicExists(topicId, topicName = "") {
      const cleanId = slugifyTopicId(topicId || topicName);
      if (!cleanId) return null;
      if (TOPIC_MAP[cleanId]) return TOPIC_MAP[cleanId];
      const displayName = sanitizeText(topicName || cleanId.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase()), 90);
      const newTopic = {
        id: cleanId,
        name: displayName,
        shortName: displayName.split(" (")[0].slice(0, 32),
        aiNotes: "",
        formula: "",
        examples: [],
        tip: "",
        focusAdvice: "Chủ đề mới chưa bổ sung lý thuyết.",
        missingTheory: true
      };
      TOPICS.push(newTopic);
      TOPIC_MAP[cleanId] = newTopic;
      window.TOPICS = TOPICS;
      window.TOPIC_MAP = TOPIC_MAP;
      if (!selectedQuizTopics.includes(cleanId)) selectedQuizTopics.push(cleanId);
      if (!selectedJsonPromptTopics.includes(cleanId)) selectedJsonPromptTopics.push(cleanId);
      SafeStorage.set(STORAGE_KEYS.CUSTOM_TOPICS, TOPICS);
      return newTopic;
    }
    window.ensureTopicExists = ensureTopicExists;

    loadTopicsFromStorage();

    function getTopicShortName(topic) {
      if (!topic) return "";
      if (typeof topic.shortName === "string" && topic.shortName.trim()) {
        return topic.shortName.trim();
      }
      return String(topic.name || topic.id || "").split(" (")[0];
    }

    const AI_CONTEXT_THEMES = [
      "công việc (work & office)",
      "du lịch (travel & vacation)",
      "ăn uống (food & dining)",
      "mua sắm (shopping & market)",
      "gia đình (family & home)",
      "sức khỏe (health & daily routine)",
      "công nghệ (technology & phones)",
      "thể thao (sports & hobbies)",
      "thời tiết (weather & seasons)",
      "trường học (school & studying)"
    ];

    const PRAISE_MESSAGES = [
      "Tuyệt vời! Bạn làm chuẩn lắm!",
      "Chính xác! Phong độ rất tốt!",
      "Xuất sắc! Giữ vững nhịp này nhé!",
      "Quá đỉnh! Bạn nắm rất chắc phần này!",
      "Chuẩn không cần chỉnh!",
      "Hay lắm! Tiếp tục phát huy nhé!",
      "Đúng rồi! Bạn phản xạ ngữ pháp rất nhanh!"
    ];

    const ENCOURAGE_MESSAGES = [
      "Không sao, sai là cách học nhanh nhất!",
      "Đừng nản nhé, nhớ lần này lần sau sẽ đúng!",
      "Mỗi lần sai là một lần khắc sâu kiến thức!",
      "Cố lên, bạn đang tiến bộ từng câu một đấy!",
      "Sai một chút không sao, đọc kỹ mẹo nhớ bên dưới nhé!",
      "Chuyện bình thường thôi, chú ý dấu hiệu ở câu sau nhé!",
      "Không vấn đề gì, mình sửa ngay tại đây để nhớ lâu hơn!"
    ];

    // =========================================================
    // 3. NGÂN HÀNG CÂU HỎI (TỰ ĐỘNG THEO QUESTION_BANK.length)
    // =========================================================
    // DEFAULT_QUESTION_BANK & BANK_TRANSLATIONS được nạp từ js/default-data.js
    let QUESTION_BANK = [];

    function getCustomBankQuestions() {
      const saved = SafeStorage.get(STORAGE_KEYS.CUSTOM_QUESTIONS, []);
      return Array.isArray(saved) ? saved : [];
    }

    function setCustomBankQuestions(list) {
      SafeStorage.set(STORAGE_KEYS.CUSTOM_QUESTIONS, list);
      syncQuestionBank();
      if (typeof window.syncCloudContentIfAuthorized === "function") {
        window.syncCloudContentIfAuthorized();
      }
    }

    function syncDynamicBankCounts() {
      document.querySelectorAll(".js-bank-count").forEach(el => {
        el.textContent = String(QUESTION_BANK.length);
      });
    }

    function syncQuestionBank() {
      const customList = getCustomBankQuestions().map(q => ({ ...q, isCustomBank: true }));
      QUESTION_BANK = [...DEFAULT_QUESTION_BANK, ...customList];
      window.QUESTION_BANK = QUESTION_BANK;
      syncDynamicBankCounts();
    }

    function addQuestionsToCustomBank(validQuestions) {
      const bankKey = q => `${getQuestionType(q)}|${normalizeQuestion(q.q)}|${normalizeQuestion(q.prompt || q.answer || "")}`;
      const existingNorm = new Set(QUESTION_BANK.map(bankKey));
      const customList = getCustomBankQuestions();
      let added = 0;
      let skippedDup = 0;

      validQuestions.forEach(q => {
        if (!TOPIC_MAP[q.topic]) return;
        const key = bankKey(q);
        if (!key || existingNorm.has(key)) {
          skippedDup++;
          return;
        }
        existingNorm.add(key);
        const qt = getQuestionType(q);
        const baseObj = {
          type: qt,
          topic: q.topic,
          level: q.level,
          q: q.q,
          translation: q.translation || "",
          hint: q.hint || "",
          exp: q.exp || "",
          isCustomBank: true,
          addedAt: new Date().toISOString()
        };
        if (qt === "mcq") {
          baseObj.options = [...q.options];
          baseObj.ans = q.ans;
          baseObj.wrongExp = Array.isArray(q.wrongExp) ? [...q.wrongExp] : null;
        } else if (qt === "fill") {
          baseObj.answers = Array.isArray(q.answers) ? [...q.answers] : [];
        } else if (qt === "order") {
          baseObj.words = Array.isArray(q.words) ? [...q.words] : [];
          baseObj.answer = q.answer || "";
          baseObj.answers = Array.isArray(q.answers) ? [...q.answers] : [baseObj.answer];
        } else if (qt === "rewrite") {
          baseObj.prompt = q.prompt || "";
          baseObj.instruction = q.instruction || "";
          baseObj.answers = Array.isArray(q.answers) ? [...q.answers] : [];
        }
        customList.push(baseObj);
        added++;
      });

      if (added > 0) {
        setCustomBankQuestions(customList);
      }
      return { added, skippedDup };
    }

    function isQuestionInCustomBank(qText) {
      const norm = normalizeQuestion(qText);
      if (!norm) return false;
      return getCustomBankQuestions().some(q => normalizeQuestion(q.q) === norm);
    }

    async function removeQuestionFromCustomBank(qText, btnEl = null) {
      const norm = normalizeQuestion(qText);
      if (!norm) return;
      const ok = await openConfirmModal({
        title: "🗑️ Xóa câu hỏi khỏi Ngân hàng?",
        message: "Câu hỏi này sẽ bị xóa khỏi danh sách câu hỏi đã nạp thêm vào Ngân hàng.",
        confirmText: "Xóa câu này",
        danger: true
      });
      if (!ok) return;
      const before = getCustomBankQuestions();
      const after = before.filter(q => normalizeQuestion(q.q) !== norm);
      if (after.length !== before.length) {
        setCustomBankQuestions(after);
        showToast("🗑️ Đã xóa câu hỏi khỏi Ngân hàng câu hỏi.", "info");
        if (btnEl) {
          btnEl.disabled = true;
          btnEl.textContent = "✔ Đã xóa khỏi ngân hàng";
        }
      }
    }

    syncQuestionBank();

    // =========================================================
    // 3B. BẢO MẬT PHÍA GIAO DIỆN, CHỐNG LỖI NHẬP LIỆU & CHẤM ĐIỂM THÔNG MINH (V11)
    // =========================================================
    const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // Giới hạn file JSON tối đa 2MB
    const actionLocks = new Set();

    async function withActionLock(lockKey, asyncFn) {
      if (actionLocks.has(lockKey)) return;
      actionLocks.add(lockKey);
      try {
        return await asyncFn();
      } finally {
        setTimeout(() => actionLocks.delete(lockKey), 350);
      }
    }

    function sanitizeText(str, maxLen = 600) {
      return String(str ?? "")
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
        .trim()
        .slice(0, maxLen);
    }

    function scrollRow(elId, deltaPx) {
      const el = document.getElementById(elId);
      if (el) el.scrollBy({ left: deltaPx, behavior: "smooth" });
    }

    const QUESTION_TYPES = [
      { id: "mcq", icon: "🔘", name: "Trắc nghiệm", desc: "Chọn 1 đáp án A–D" },
      { id: "fill", icon: "✍️", name: "Điền từ", desc: "Tự gõ từ còn thiếu" },
      { id: "order", icon: "🧩", name: "Sắp xếp câu", desc: "Ghép thẻ từ thành câu" },
      { id: "rewrite", icon: "🔁", name: "Viết lại câu", desc: "Biến đổi câu theo yêu cầu" }
    ];

    const QUESTION_TYPE_MAP = Object.fromEntries(QUESTION_TYPES.map(t => [t.id, t]));
    window.QUESTION_TYPES = QUESTION_TYPES;
    window.QUESTION_TYPE_MAP = QUESTION_TYPE_MAP;

    let currentCustomTypesMap = {};

    function getQuestionTypeMeta(q, customMap = null) {
      const t = q && typeof q.type === "string" ? q.type.trim().toLowerCase() : "mcq";
      if (QUESTION_TYPE_MAP[t]) return QUESTION_TYPE_MAP[t];
      const map = customMap || currentCustomTypesMap || {};
      if (map[t]) return map[t];
      if (q && q.customTypeMeta) return q.customTypeMeta;
      return QUESTION_TYPES[0];
    }
    window.getQuestionTypeMeta = getQuestionTypeMeta;

    function getQuestionType(q, customMap = null) {
      const t = q && typeof q.type === "string" ? q.type.trim().toLowerCase() : "mcq";
      if (QUESTION_TYPE_MAP[t]) return t;
      const map = customMap || currentCustomTypesMap || {};
      if (map[t] || (q && q.customTypeMeta)) return t;
      return "mcq";
    }

    function getEffectiveRenderMode(q, customMap = null) {
      const t = getQuestionType(q, customMap);
      if (QUESTION_TYPE_MAP[t]) return t;
      const meta = getQuestionTypeMeta(q, customMap);
      if (meta && meta.renderMode === "choice") return "choice";
      if (meta && meta.renderMode === "input") return "input";
      if (Array.isArray(q?.options) && q.options.length >= 2) return "choice";
      return "input";
    }
    window.getEffectiveRenderMode = getEffectiveRenderMode;

    function normalizeEnglishAnswer(str) {
      let s = String(str ?? "")
        .replace(/[’‘`]/g, "'")
        .replace(/[“”]/g, '"')
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim();

      // Chuẩn hóa các dạng viết tắt tiếng Anh phổ biến về dạng đầy đủ để chấm công bằng
      const contractions = [
        [/\bi'm\b/g, "i am"],
        [/\byou're\b/g, "you are"],
        [/\bwe're\b/g, "we are"],
        [/\bthey're\b/g, "they are"],
        [/\bhe's\b/g, "he is"],
        [/\bshe's\b/g, "she is"],
        [/\bit's\b/g, "it is"],
        [/\bthere's\b/g, "there is"],
        [/\bwhat's\b/g, "what is"],
        [/\bwhere's\b/g, "where is"],
        [/\bisn't\b/g, "is not"],
        [/\baren't\b/g, "are not"],
        [/\bwasn't\b/g, "was not"],
        [/\bweren't\b/g, "were not"],
        [/\bdon't\b/g, "do not"],
        [/\bdoesn't\b/g, "does not"],
        [/\bdidn't\b/g, "did not"],
        [/\bcan't\b/g, "cannot"],
        [/\bcannot\b/g, "cannot"],
        [/\bcan not\b/g, "cannot"],
        [/\bwon't\b/g, "will not"],
        [/\bshouldn't\b/g, "should not"],
        [/\bhaven't\b/g, "have not"],
        [/\bhasn't\b/g, "has not"]
      ];
      contractions.forEach(([rx, rep]) => { s = s.replace(rx, rep); });

      // Gỡ khoảng trắng trước dấu câu và dấu câu cuối câu (. ! ?)
      s = s.replace(/\s+([.,!?])/g, "$1").replace(/[.!?]+$/g, "").trim();
      return s;
    }

    function checkTextAnswerMatch(userInput, acceptedList) {
      const normUser = normalizeEnglishAnswer(userInput);
      if (!normUser) return false;
      const list = Array.isArray(acceptedList) ? acceptedList : [acceptedList];
      return list.some(ans => normalizeEnglishAnswer(ans) === normUser);
    }

    function isQuestionAnswerCorrect(q) {
      if (!q) return false;
      if (typeof q.isUserCorrect === "boolean") return q.isUserCorrect;
      const mode = getEffectiveRenderMode(q);
      if (mode === "mcq" || mode === "choice") return q.userAnswer === q.ans;
      const accepted = Array.isArray(q.answers) && q.answers.length > 0
        ? q.answers
        : (q.answer ? [q.answer] : []);
      return checkTextAnswerMatch(q.userAnswer, accepted);
    }

    function getPrimaryCorrectText(q) {
      const mode = getEffectiveRenderMode(q);
      const letters = ["A", "B", "C", "D", "E", "F"];
      if (mode === "mcq" || mode === "choice") {
        const opt = Array.isArray(q.options) ? q.options[q.ans] : "";
        return `${letters[q.ans] || ""}. ${opt || ""}`;
      }
      if (Array.isArray(q.answers) && q.answers.length > 0) return q.answers[0];
      return q.answer || "";
    }

    function getUserAnswerDisplayText(q) {
      const mode = getEffectiveRenderMode(q);
      const letters = ["A", "B", "C", "D", "E", "F"];
      if (q.userAnswer === null || q.userAnswer === undefined || q.userAnswer === "") return "Chưa trả lời";
      if (mode === "mcq" || mode === "choice") {
        if (Array.isArray(q.options) && q.options[q.userAnswer] !== undefined) {
          return `${letters[q.userAnswer]}. ${q.options[q.userAnswer]}`;
        }
        return "Chưa chọn";
      }
      return String(q.userAnswer);
    }

    // =========================================================
    // 4. TRẠNG THÁI ỨNG DỤNG & QUẢN LÝ NHIỀU API KEY
    // =========================================================
    // Các lựa chọn số câu cho một đề (4A)
    const QUESTION_COUNT_OPTIONS = [10, 20, 30, 40, 50];
    const DEFAULT_QUESTION_COUNT = 50;
    const MAX_QUESTIONS = 50;
    const DEFAULT_SOURCE = "ngân hàng có sẵn";

    const LEVEL_INFO = [
      {
        id: "basic",
        tag: "Cơ bản",
        tagCls: "tag-basic",
        title: "Mức Cơ bản",
        desc: "Câu ngắn, dấu hiệu nhận biết rõ ràng, chia động từ cơ bản."
      },
      {
        id: "medium",
        tag: "Trung bình",
        tagCls: "tag-medium",
        title: "Mức Trung bình",
        desc: "Câu phủ định, nghi vấn, danh từ đếm được & không đếm được."
      },
      {
        id: "hard",
        tag: "Nâng cao",
        tagCls: "tag-hard",
        title: "Mức Nâng cao",
        desc: "Câu dễ nhầm lẫn, động từ bất quy tắc, tình huống ngoại lệ."
      },
      {
        id: "all",
        tag: "Tổng hợp",
        tagCls: "tag-all",
        title: "Cả 3 mức",
        desc: "17 Cơ bản → 17 Trung bình → 16 Nâng cao, tăng dần độ khó."
      }
    ];

    const LEVEL_LABELS = {
      basic: { text: "Cơ bản", cls: "tag-basic" },
      medium: { text: "Trung bình", cls: "tag-medium" },
      hard: { text: "Nâng cao", cls: "tag-hard" },
      all: { text: "Cả 3 mức", cls: "tag-all" },
      custom: { text: "Bài tập đã dán", cls: "tag-all" },
      json_import: { text: "Đề dán JSON", cls: "tag-all" },
      wrong_only: { text: "Ôn câu sai", cls: "tag-hard" }
    };

    const speechSupported =
      "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";

    let currentView = "home";
    let currentLevel = "basic";
    let currentQuestionCount = DEFAULT_QUESTION_COUNT; // Số câu đang dùng khi tạo/làm bài
    window.getCurrentQuestionCount = () => currentQuestionCount;
    window.setCurrentQuestionCount = n => { currentQuestionCount = Number(n) || DEFAULT_QUESTION_COUNT; };
    let pickedQuestionCount = null; // Số câu đã bấm chọn trong ô Tạo đề (null = chưa chọn)
    let selectedQuizLevel = null; // Mức độ đã bấm chọn trong ô Tạo đề (null = chưa chọn)
    let homeBookSpreadIndex = 0; // Tờ hiện tại của cuốn sách Trang chủ (10 chủ đề/tờ)
    let reviewBookSpreadIndex = 0; // Tờ hiện tại của mục lục sách Xem kiến thức
    let setupBookSpreadIndex = 0; // Tờ hiện tại của cuốn sách chọn chủ đề trong Tạo bài kiểm tra
    let viewSwitchTimer = null;
    let questionSwitchTimer = null;
    let viewingReviewTopicId = null; // Chủ đề đang xem nội dung trong sách Xem kiến thức (null = đang ở Mục lục)
    let selectedQuizTopics = TOPICS.map(t => t.id); // Chủ đề đang chọn cho bài kiểm tra
    let selectedQuizTypes = QUESTION_TYPES.map(t => t.id); // Kiểu bài đang chọn cho bài kiểm tra
    let currentSessionTopics = TOPICS.map(t => t.id); // Lưu lại chủ đề của đề vừa làm để bấm "Làm lại"
    let currentSessionTypes = QUESTION_TYPES.map(t => t.id); // Lưu lại kiểu bài của đề vừa làm để bấm "Làm lại"
    let selectedJsonPromptTopics = TOPICS.map(t => t.id); // Chủ đề đang chọn cho Gợi ý prompt tạo đề
    let selectedJsonPromptTypes = QUESTION_TYPES.map(t => t.id); // Kiểu bài đang chọn cho Gợi ý prompt
    let currentOrderPickedIndices = []; // Danh sách chỉ số thẻ từ đang được ghép ở câu Sắp xếp câu
    let jsonPromptPreviewVisible = true;
    let selectedQuizSource = "bank"; // "ai" | "ai_search" | "paste" | "json_paste" | "bank"
    let isWrongOnlyMode = false;
    let isResumedFromInProgress = false;
    let currentQuizSource = DEFAULT_SOURCE;
    let usedAIFallback = false;
    let aiGenerationCancelFlag = false;
    let activeKeyIndex = 0;

    // Lưu trạng thái đề AI đang tải dở, danh sách câu từ "Dán bài tập" và "Dán JSON"
    let partialAIDraft = null;
    let parsedPastedQuestions = [];
    let parsedJsonQuestions = [];

    // Trạng thái kiểm tra từng key trong màn hình Cài đặt
    let keyCheckResults = {};

    let quizQuestions = [];
    let currentIndex = 0;
    let answered = false;
    let score = 0;
    let topicStats = {};
    let wrongAnswers = [];
    let speechRate = 1.0;

    let viewingSavedTestId = null;
    let detailFilterMode = "all";

    function shuffle(arr) {
      const copy = [...arr];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    }

    function pickRandom(arr) {
      return arr[Math.floor(Math.random() * arr.length)];
    }

    function sleep(ms) {
      return new Promise(resolve => setTimeout(resolve, ms));
    }

    function escapeHtml(str) {
      return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }

    function normalizeQuestion(text) {
      return String(text || "")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, " ")
        .replace(/\s+/g, " ")
        .trim();
    }

    function maskKeyPreview(key) {
      if (!key) return "";
      if (key.length <= 10) return "••••" + key.slice(-3);
      return key.slice(0, 6) + "••••" + key.slice(-4);
    }

    function formatDateTime(isoStr) {
      const d = new Date(isoStr);
      if (isNaN(d.getTime())) return "Không rõ ngày";
      const pad = n => String(n).padStart(2, "0");
      return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }

    function formatShortDate(isoStr) {
      const d = new Date(isoStr);
      if (isNaN(d.getTime())) return "";
      const pad = n => String(n).padStart(2, "0");
      return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
    }

    function getUserName() {
      const input = document.getElementById("user-name-input");
      return input ? sanitizeText(input.value, 40) : "";
    }

    function updateHomeGreeting() {
      const el = document.getElementById("home-greeting");
      if (!el) return;
      const hour = new Date().getHours();
      const greet = hour < 12 ? "Chào buổi sáng" : (hour < 18 ? "Chào buổi chiều" : "Chào buổi tối");
      const name = getUserName();
      el.textContent = name ? `✨ ${greet}, ${name}!` : `✨ ${greet}!`;
    }

    function saveUserName() {
      SafeStorage.set(STORAGE_KEYS.USER_NAME, getUserName());
      updateHomeGreeting();
    }

    // --- Quản lý danh sách nhiều Gemini API key & Cooldown 1 giờ ---
    function parseKeysFromText(rawText) {
      const lines = String(rawText || "")
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(Boolean);
      return [...new Set(lines)];
    }

    function getGeminiKeys() {
      const arr = SafeStorage.get(STORAGE_KEYS.GEMINI_KEYS, null);
      if (Array.isArray(arr) && arr.length > 0) {
        return arr.map(k => String(k || "").trim()).filter(Boolean);
      }
      const legacy = String(SafeStorage.get(STORAGE_KEYS.GEMINI_KEY, "") || "").trim();
      if (legacy) {
        SafeStorage.set(STORAGE_KEYS.GEMINI_KEYS, [legacy]);
        return [legacy];
      }
      return [];
    }

    function saveGeminiKeys(keysArr) {
      const cleaned = [...new Set(keysArr.map(k => String(k || "").trim()).filter(Boolean))];
      SafeStorage.set(STORAGE_KEYS.GEMINI_KEYS, cleaned);
      SafeStorage.remove(STORAGE_KEYS.GEMINI_KEY);
      if (activeKeyIndex >= cleaned.length) activeKeyIndex = 0;
      return cleaned;
    }

    function getGeminiModel() {
      const m = String(SafeStorage.get(STORAGE_KEYS.GEMINI_MODEL, DEFAULT_GEMINI_MODEL) || "").trim();
      return m || DEFAULT_GEMINI_MODEL;
    }

    function getKeyCooldowns() {
      const raw = SafeStorage.get(STORAGE_KEYS.GEMINI_KEY_COOLDOWNS, {});
      if (!raw || typeof raw !== "object") return {};
      const now = Date.now();
      const active = {};
      let changed = false;
      Object.entries(raw).forEach(([k, ts]) => {
        if (typeof ts === "number" && ts > now) {
          active[k] = ts;
        } else {
          changed = true;
        }
      });
      if (changed) SafeStorage.set(STORAGE_KEYS.GEMINI_KEY_COOLDOWNS, active);
      return active;
    }

    function isKeyOnCooldown(key) {
      const cds = getKeyCooldowns();
      return Boolean(cds[key] && cds[key] > Date.now());
    }

    function getKeyCooldownMinutesLeft(key) {
      const cds = getKeyCooldowns();
      if (!cds[key] || cds[key] <= Date.now()) return 0;
      return Math.max(1, Math.ceil((cds[key] - Date.now()) / 60000));
    }

    function markKeyCooldown(key, durationMs = KEY_COOLDOWN_MS) {
      const cds = getKeyCooldowns();
      const alreadyOnCooldown = Boolean(cds[key] && cds[key] > Date.now());
      cds[key] = Date.now() + durationMs;
      SafeStorage.set(STORAGE_KEYS.GEMINI_KEY_COOLDOWNS, cds);
      return !alreadyOnCooldown;
    }

    function clearKeyCooldown(key) {
      const cds = getKeyCooldowns();
      if (cds[key]) {
        delete cds[key];
        SafeStorage.set(STORAGE_KEYS.GEMINI_KEY_COOLDOWNS, cds);
      }
    }

    function findNextAvailableKeyIndex(keys, startIdx = 0) {
      if (!keys.length) return -1;
      for (let offset = 0; offset < keys.length; offset++) {
        const idx = (startIdx + offset) % keys.length;
        if (!isKeyOnCooldown(keys[idx])) {
          return idx;
        }
      }
      return -1;
    }

    function stopSpeech() {
      if (speechSupported) {
        window.speechSynthesis.cancel();
      }
    }

    // =========================================================
    // 5. CHẾ ĐỘ SÁNG / TỐI, CÀI ĐẶT & QUẢN LÝ DỮ LIỆU
    // =========================================================
    function applyTheme(theme) {
      const isDark = theme === "dark";
      document.body.classList.toggle("dark", isDark);
      const btn = document.getElementById("btn-theme");
      if (btn) {
        btn.textContent = isDark ? "☀️ Chế độ sáng" : "🌙 Chế độ tối";
      }
    }

    function toggleTheme() {
      const nextTheme = document.body.classList.contains("dark") ? "light" : "dark";
      applyTheme(nextTheme);
      SafeStorage.set(STORAGE_KEYS.THEME, nextTheme);
      if (currentView === "history") {
        renderHistoryView();
      }
    }

    function applyDescriptionsVisibility(hide) {
      const isHidden = Boolean(hide);
      document.body.classList.toggle("hide-descriptions", isHidden);
      const btn = document.getElementById("btn-toggle-desc");
      if (btn) {
        btn.textContent = isHidden ? "👁️ Hiện mô tả" : "🙈 Ẩn mô tả";
      }
    }

    function toggleDescriptions() {
      const nextHide = !document.body.classList.contains("hide-descriptions");
      applyDescriptionsVisibility(nextHide);
      SafeStorage.set(STORAGE_KEYS.HIDE_DESCRIPTIONS, nextHide);
    }



    function getSavedTests() {
      const list = SafeStorage.get(STORAGE_KEYS.SAVED_TESTS, []);
      return Array.isArray(list) ? list : [];
    }

    function setSavedTests(list) {
      SafeStorage.set(STORAGE_KEYS.SAVED_TESTS, list);
      updateHomeWidgets();
    }

    function getInProgressQuiz() {
      return SafeStorage.get(STORAGE_KEYS.IN_PROGRESS, null);
    }

    function setInProgressQuiz(data) {
      if (data === null) {
        SafeStorage.remove(STORAGE_KEYS.IN_PROGRESS);
      } else {
        SafeStorage.set(STORAGE_KEYS.IN_PROGRESS, data);
      }
      updateHomeWidgets();
    }

    function updateHomeWidgets() {
      const saved = getSavedTests();
      const countEl = document.getElementById("home-saved-count");
      if (countEl) countEl.textContent = saved.length;

      const inProg = getInProgressQuiz();
      const resumeBox = document.getElementById("resume-box");
      const resumeInfo = document.getElementById("resume-info");
      if (resumeBox && resumeInfo) {
        if (inProg && Array.isArray(inProg.questions) && inProg.questions.length > 0) {
          const lvLabel = inProg.isWrongOnly
            ? "Ôn câu sai"
            : (LEVEL_LABELS[inProg.level]?.text || inProg.level);
          resumeInfo.textContent =
            `Đang ở câu ${inProg.currentIndex + 1}/${inProg.questions.length} • Mức: ${lvLabel} • Đã đúng ${inProg.score} câu (lưu lúc ${formatDateTime(inProg.savedAt)})`;
          resumeBox.classList.remove("hidden");
        } else {
          resumeBox.classList.add("hidden");
        }
      }
    }

    async function discardInProgressQuiz() {
      const ok = await openConfirmModal({
        title: "🗑️ Xóa bài đang làm dở?",
        message: "Tiến độ bài kiểm tra đang lưu dở sẽ bị xóa khỏi trang chủ và không thể khôi phục.",
        confirmText: "Xóa bài dở",
        danger: true
      });
      if (!ok) return;
      setInProgressQuiz(null);
      showToast("🗑️ Đã xóa bài đang làm dở.", "info");
    }

    async function clearAllData() {
      const ok = await openConfirmModal({
        title: "🗑️ Xóa toàn bộ dữ liệu?",
        message: "Thao tác này sẽ xóa sạch: tất cả đề đã lưu, lịch sử làm bài, bài đang làm dở, chủ đề & câu hỏi bạn đã thêm, tên, danh sách API key và cài đặt giao diện.",
        confirmText: "Xóa toàn bộ",
        danger: true
      });
      if (!ok) return;

      SafeStorage.clearAll();
      loadTopicsFromStorage();
      syncQuestionBank();
      syncDynamicTopicCounts();
      renderLevelBalanceNote();
      selectedQuizTopics = TOPICS.map(t => t.id);
      selectedQuizTypes = QUESTION_TYPES.map(t => t.id);
      currentSessionTopics = TOPICS.map(t => t.id);
      currentSessionTypes = QUESTION_TYPES.map(t => t.id);
      selectedJsonPromptTopics = TOPICS.map(t => t.id);
      selectedJsonPromptTypes = QUESTION_TYPES.map(t => t.id);
      partialAIDraft = null;
      parsedPastedQuestions = [];
      parsedJsonQuestions = [];
      keyCheckResults = {};
      activeKeyIndex = 0;
      document.getElementById("user-name-input").value = "";
      applyTheme("light");
      applyDescriptionsVisibility(false);
      homeBookSpreadIndex = 0;
      reviewBookSpreadIndex = 0;
      setupBookSpreadIndex = 0;
      viewingReviewTopicId = null;
      toggleHomeTopicsBook(false);
      renderHomeBookTopics();
      updateHomeGreeting();
      selectedQuizSource = "bank";
      selectedQuizLevel = null;
      pickedQuestionCount = null;
      currentQuestionCount = DEFAULT_QUESTION_COUNT;
      updateHomeWidgets();

      if (currentView === "saved" || currentView === "saved-detail") {
        showSavedTests();
      } else if (currentView === "history") {
        showHistory();
      } else if (currentView === "settings") {
        showSettings();
      } else {
        goHome();
      }
      showToast("🗑️ Đã xóa toàn bộ dữ liệu thành công!", "info");
    }

    // --- Trang Cài đặt nhiều API Key Gemini ---
    function showSettings() {
      const keys = getGeminiKeys();
      const textarea = document.getElementById("gemini-keys-input");
      const modelInput = document.getElementById("gemini-model-input");
      const statusEl = document.getElementById("settings-status");

      textarea.value = keys.join("\n");
      textarea.classList.add("masked-keys");
      document.getElementById("btn-toggle-key").textContent = "👁️ Hiện key";
      modelInput.value = getGeminiModel();
      statusEl.classList.add("hidden");

      renderKeyStatusList(keys);
      switchView("settings");
    }

    function toggleApiKeyVisibility() {
      const textarea = document.getElementById("gemini-keys-input");
      const btn = document.getElementById("btn-toggle-key");
      const isMasked = textarea.classList.toggle("masked-keys");
      btn.textContent = isMasked ? "👁️ Hiện key" : "🙈 Ẩn key";
    }

    function setSettingsStatus(type, msg) {
      const statusEl = document.getElementById("settings-status");
      statusEl.className = "status-banner " + type;
      statusEl.textContent = msg;
      statusEl.classList.remove("hidden");
    }

    function renderKeyStatusList(keys) {
      const listEl = document.getElementById("key-status-list");
      if (!keys || keys.length === 0) {
        listEl.innerHTML = "";
        return;
      }

      listEl.innerHTML = keys.map((key, idx) => {
        const minsLeft = getKeyCooldownMinutesLeft(key);
        const check = keyCheckResults[key];
        let cls = "";
        let statusText = "⚪ Chưa kiểm tra";

        if (check && check.state === "testing") {
          statusText = "⏳ Đang kiểm tra...";
        } else if (minsLeft > 0) {
          cls = "cooldown";
          statusText = `⏳ Tạm hết lượt (còn ${minsLeft} phút)`;
        } else if (check) {
          cls = check.state === "ok" ? "ok" : "err";
          statusText = check.text;
        }

        return `
          <div class="key-status-item ${cls}">
            <div>
              <strong>Key ${idx + 1}</strong>
              <span class="key-mask-code">(${escapeHtml(maskKeyPreview(key))})</span>
            </div>
            <div style="font-weight:600;">${escapeHtml(statusText)}</div>
          </div>
        `;
      }).join("");
    }

    function saveSettings() {
      const rawText = document.getElementById("gemini-keys-input").value;
      const keys = saveGeminiKeys(parseKeysFromText(rawText));
      const model = document.getElementById("gemini-model-input").value.trim() || DEFAULT_GEMINI_MODEL;

      SafeStorage.set(STORAGE_KEYS.GEMINI_MODEL, model);
      document.getElementById("gemini-keys-input").value = keys.join("\n");
      document.getElementById("gemini-model-input").value = model;
      renderKeyStatusList(keys);

      if (keys.length > 0) {
        selectedQuizSource = "ai";
        setSettingsStatus("ok", `✅ Đã lưu ${keys.length} API key và model "${model}". Nguồn đề mặc định: AI tạo đề mới.`);
      } else {
        selectedQuizSource = "bank";
        setSettingsStatus("info", `ℹ️ Đã lưu model "${model}" (chưa có API key, hệ thống sẽ dùng ngân hàng có sẵn).`);
      }
    }

    async function resetAllKeyCooldowns() {
      const ok = await openConfirmModal({
        title: "🔓 Mở khóa tạm nghỉ các API key?",
        message: "Toàn bộ trạng thái tạm nghỉ của các API key sẽ được đặt lại về sẵn sàng.",
        confirmText: "Mở khóa"
      });
      if (!ok) return;
      SafeStorage.remove(STORAGE_KEYS.GEMINI_KEY_COOLDOWNS);
      keyCheckResults = {};
      const keys = parseKeysFromText(document.getElementById("gemini-keys-input").value);
      renderKeyStatusList(keys);
      setSettingsStatus("info", "🔓 Đã xóa trạng thái tạm nghỉ của tất cả các key.");
    }

    async function clearApiKeysOnly() {
      const ok = await openConfirmModal({
        title: "🧹 Xóa toàn bộ API key?",
        message: "Tất cả Gemini API key đã lưu trong trình duyệt sẽ bị xóa. Bạn sẽ cần nhập lại key nếu muốn dùng chế độ AI gọi API trực tiếp.",
        confirmText: "Xóa toàn bộ key",
        danger: true
      });
      if (!ok) return;
      SafeStorage.remove(STORAGE_KEYS.GEMINI_KEYS);
      SafeStorage.remove(STORAGE_KEYS.GEMINI_KEY);
      SafeStorage.remove(STORAGE_KEYS.GEMINI_KEY_COOLDOWNS);
      keyCheckResults = {};
      activeKeyIndex = 0;
      document.getElementById("gemini-keys-input").value = "";
      selectedQuizSource = "bank";
      renderKeyStatusList([]);
      setSettingsStatus("info", "🧹 Đã xóa toàn bộ API key khỏi trình duyệt.");
    }

    async function testSingleGeminiKey(key, model) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
      try {
        const resp = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: 'Return JSON: {"status":"ok"}' }] }],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: 0.2
            }
          })
        });

        const data = await resp.json().catch(() => ({}));
        if (resp.ok) {
          clearKeyCooldown(key);
          return { state: "ok", text: "✅ Hoạt động tốt" };
        }
        if (resp.status === 429) {
          const rawErr = JSON.stringify(data || {});
          const isDaily = /PerDay|per day|daily/i.test(rawErr);
          markKeyCooldown(key, isDaily ? KEY_COOLDOWN_MS : RATE_LIMIT_COOLDOWN_MS);
          return {
            state: "err",
            text: isDaily
              ? "⏳ Hết quota trong ngày (429) — tạm nghỉ 1 giờ"
              : "⏳ Chạm giới hạn tốc độ (429) — tạm nghỉ 2 phút"
          };
        }
        if (resp.status === 401 || resp.status === 403) {
          markKeyCooldown(key);
          return { state: "err", text: `❌ Key bị từ chối (${resp.status})` };
        }
        const msg = data?.error?.message || `HTTP ${resp.status}`;
        return { state: "err", text: `❌ Lỗi: ${msg.slice(0, 70)}` };
      } catch (err) {
        return { state: "err", text: "⚠️ Lỗi mạng / không kết nối được" };
      }
    }

    async function testAllGeminiKeys() {
      const rawText = document.getElementById("gemini-keys-input").value;
      const keys = saveGeminiKeys(parseKeysFromText(rawText));
      const model = document.getElementById("gemini-model-input").value.trim() || DEFAULT_GEMINI_MODEL;
      const btn = document.getElementById("btn-test-key");

      SafeStorage.set(STORAGE_KEYS.GEMINI_MODEL, model);
      document.getElementById("gemini-keys-input").value = keys.join("\n");
      document.getElementById("gemini-model-input").value = model;

      if (keys.length === 0) {
        setSettingsStatus("err", "⚠️ Vui lòng nhập ít nhất 1 Gemini API key trước khi kiểm tra.");
        renderKeyStatusList([]);
        return;
      }

      btn.disabled = true;
      keys.forEach(k => {
        clearKeyCooldown(k);
        keyCheckResults[k] = { state: "testing", text: "⏳ Đang kiểm tra..." };
      });
      renderKeyStatusList(keys);
      setSettingsStatus("info", `⏳ Đang kiểm tra ${keys.length} key với model "${model}"...`);

      let okCount = 0;
      for (const key of keys) {
        const res = await testSingleGeminiKey(key, model);
        keyCheckResults[key] = res;
        if (res.state === "ok") okCount++;
        renderKeyStatusList(keys);
      }

      btn.disabled = false;
      if (okCount === keys.length) {
        selectedQuizSource = "ai";
        setSettingsStatus("ok", `✅ Tất cả ${okCount}/${keys.length} key đều hoạt động tốt với "${model}"!`);
      } else if (okCount > 0) {
        selectedQuizSource = "ai";
        setSettingsStatus("ok", `✅ Có ${okCount}/${keys.length} key hoạt động tốt. Các key lỗi đã được đánh dấu.`);
      } else {
        setSettingsStatus("err", `❌ Không có key nào hoạt động (0/${keys.length}). Vui lòng kiểm tra lại key hoặc model.`);
      }
    }

    function triggerBubbleWobble(el) {
      if (!el) return;
      el.classList.remove("bubble-wobble");
      void el.offsetWidth;
      el.classList.add("bubble-wobble");
    }

    function applyViewDOMChange(viewId) {
      stopSpeech();
      document.querySelectorAll(".view").forEach(v => {
        v.classList.add("hidden");
        v.classList.remove("view-enter", "view-exit-bubbles");
      });

      const targetView = document.getElementById("view-" + viewId);
      targetView.classList.remove("hidden");
      void targetView.offsetWidth;
      targetView.classList.add("view-enter");
      currentView = viewId;
      window.currentView = viewId;

      const btnHomeTop = document.getElementById("btnHomeTop");
      if (viewId === "home") {
        btnHomeTop.classList.add("hidden");
        updateHomeWidgets();
        updateHomeGreeting();
        renderHomeBookTopics();
      } else {
        btnHomeTop.classList.remove("hidden");
      }
      window.scrollTo({ top: 0, behavior: "auto" });
    }

    function switchView(viewId) {
      if (viewSwitchTimer) {
        clearTimeout(viewSwitchTimer);
        viewSwitchTimer = null;
      }
      if (!currentView || currentView === viewId) {
        applyViewDOMChange(viewId);
        return;
      }
      const prevEl = document.getElementById("view-" + currentView);
      if (prevEl && !prevEl.classList.contains("hidden")) {
        prevEl.classList.remove("view-enter");
        prevEl.classList.add("view-exit-bubbles");
        viewSwitchTimer = setTimeout(() => {
          viewSwitchTimer = null;
          applyViewDOMChange(viewId);
        }, 280);
      } else {
        applyViewDOMChange(viewId);
      }
    }

    function goHome() {
      switchView("home");
    }

    async function confirmGoHome() {
      if (currentView === "exam-take" && window.ExamRoom && window.ExamRoom.isTakingExam()) {
        showToast("⚠️ Bạn đang trong phòng thi! Hãy hoàn thành và nộp bài trước khi thoát.", "warn");
        return;
      }
      if (currentView === "loading") {
        const ok = await openConfirmModal({
          title: "Hủy tạo đề & về trang chủ?",
          message: "Quá trình AI đang tạo đề sẽ bị dừng lại.",
          confirmText: "Hủy & thoát",
          danger: true
        });
        if (!ok) return;
        cancelAIGeneration();
        goHome();
        return;
      }
      if (currentView === "quiz") {
        const ok = await openConfirmModal({
          title: "Thoát bài kiểm tra?",
          message: "Tiến độ hiện tại chưa được lưu. Nếu muốn làm tiếp sau, hãy bấm Hủy rồi chọn '💾 Lưu tiến độ & thoát'.",
          confirmText: "Thoát không lưu",
          danger: true
        });
        if (!ok) return;
      }
      goHome();
    }

    // =========================================================
    // 6. HIỆU ỨNG CONFETTI NHỎ BẰNG CANVAS (KHÔNG THƯ VIỆN NGOÀI)
    // =========================================================
    let confettiAnimId = null;
    function triggerConfetti() {
      const canvas = document.getElementById("confetti-canvas");
      const ctx = canvas.getContext("2d");
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;

      if (confettiAnimId) cancelAnimationFrame(confettiAnimId);

      const colors = ["#4f46e5", "#16a34a", "#f59e0b", "#0ea5e9", "#ec4899", "#8b5cf6"];
      const particles = [];
      const count = 42;

      for (let i = 0; i < count; i++) {
        particles.push({
          x: canvas.width * (0.25 + Math.random() * 0.5),
          y: canvas.height * 0.28 + (Math.random() * 40 - 20),
          vx: (Math.random() - 0.5) * 9,
          vy: -Math.random() * 7 - 3,
          size: Math.random() * 6 + 4,
          color: colors[Math.floor(Math.random() * colors.length)],
          rotation: Math.random() * 360,
          vRot: (Math.random() - 0.5) * 12,
          alpha: 1
        });
      }

      const startTime = performance.now();
      const duration = 1050;

      function animate(now) {
        const elapsed = now - startTime;
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        particles.forEach(p => {
          p.x += p.vx;
          p.y += p.vy;
          p.vy += 0.28;
          p.rotation += p.vRot;
          p.alpha = Math.max(0, 1 - elapsed / duration);

          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.translate(p.x, p.y);
          ctx.rotate((p.rotation * Math.PI) / 180);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
          ctx.restore();
        });

        if (elapsed < duration) {
          confettiAnimId = requestAnimationFrame(animate);
        } else {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          confettiAnimId = null;
        }
      }

      confettiAnimId = requestAnimationFrame(animate);
    }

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

    // =========================================================
    // 8. TẠO BÀI KIỂM TRA (NGÂN HÀNG + GEMINI AI + GOOGLE SEARCH + DÁN BÀI TẬP)
    // =========================================================
    function convertMcqToFill(raw) {
      const correctWord = Array.isArray(raw.options) ? String(raw.options[raw.ans] || "").trim() : "";
      let qText = String(raw.q || "").trim();
      if (!qText.includes("_____")) {
        qText = qText + " _____";
      }
      return {
        type: "fill",
        topic: raw.topic,
        level: raw.level,
        q: qText,
        translation: raw.translation || "",
        answers: [correctWord],
        hint: raw.hint || "",
        exp: raw.exp || ""
      };
    }

    function cloneWithShuffledOptions(raw, isReview = false, preserveOrder = false) {
      const qType = getQuestionType(raw);
      const effMode = getEffectiveRenderMode(raw);

      if (effMode === "fill" || effMode === "input") {
        const answers = Array.isArray(raw.answers) && raw.answers.length > 0
          ? raw.answers.map(a => sanitizeText(a, 120)).filter(Boolean)
          : (raw.answer ? [sanitizeText(raw.answer, 120)] : []);
        return {
          type: qType,
          customTypeMeta: raw.customTypeMeta || null,
          topic: raw.topic,
          level: raw.level,
          q: sanitizeText(raw.q, 400),
          translation: sanitizeText(raw.translation || "", 400),
          answers,
          hint: sanitizeText(raw.hint || "", 260),
          exp: sanitizeText(raw.exp || "", 600),
          isReview: Boolean(isReview),
          userAnswer: null,
          isUserCorrect: null
        };
      }

      if (qType === "order") {
        const rawWords = Array.isArray(raw.words) && raw.words.length > 1
          ? raw.words.map(w => sanitizeText(w, 60)).filter(Boolean)
          : String(raw.answer || (raw.answers && raw.answers[0]) || "").split(/\s+/).filter(Boolean);
        const answerStr = sanitizeText(raw.answer || (raw.answers && raw.answers[0]) || rawWords.join(" "), 300);
        const answers = Array.isArray(raw.answers) && raw.answers.length > 0
          ? raw.answers.map(a => sanitizeText(a, 300)).filter(Boolean)
          : [answerStr];
        let displayWords = preserveOrder ? [...rawWords] : shuffle(rawWords);
        if (!preserveOrder && displayWords.length > 1 && displayWords.join(" ") === answerStr) {
          displayWords = shuffle(rawWords);
          if (displayWords.join(" ") === answerStr) {
            [displayWords[0], displayWords[displayWords.length - 1]] = [displayWords[displayWords.length - 1], displayWords[0]];
          }
        }
        return {
          type: "order",
          topic: raw.topic,
          level: raw.level,
          q: sanitizeText(raw.q || "Sắp xếp các từ sau thành câu hoàn chỉnh:", 260),
          words: displayWords,
          answer: answerStr,
          answers,
          translation: sanitizeText(raw.translation || "", 400),
          hint: sanitizeText(raw.hint || "", 260),
          exp: sanitizeText(raw.exp || "", 600),
          isReview: Boolean(isReview),
          userAnswer: null,
          isUserCorrect: null
        };
      }

      if (qType === "rewrite") {
        const answers = Array.isArray(raw.answers) && raw.answers.length > 0
          ? raw.answers.map(a => sanitizeText(a, 300)).filter(Boolean)
          : (raw.answer ? [sanitizeText(raw.answer, 300)] : []);
        return {
          type: "rewrite",
          topic: raw.topic,
          level: raw.level,
          q: sanitizeText(raw.q || "Viết lại câu sau theo yêu cầu:", 260),
          prompt: sanitizeText(raw.prompt || "", 320),
          instruction: sanitizeText(raw.instruction || "", 200),
          answers,
          translation: sanitizeText(raw.translation || "", 400),
          hint: sanitizeText(raw.hint || "", 260),
          exp: sanitizeText(raw.exp || "", 600),
          isReview: Boolean(isReview),
          userAnswer: null,
          isUserCorrect: null
        };
      }

      // Default: mcq
      const rawWrongArr = Array.isArray(raw.wrongExp)
        ? raw.wrongExp
        : (Array.isArray(raw.wrongReasons) ? raw.wrongReasons : null);

      const indexedOptions = raw.options.map((text, idx) => ({
        text: sanitizeText(text, 200),
        isCorrect: idx === raw.ans,
        wrongReason: rawWrongArr && typeof rawWrongArr[idx] === "string" && rawWrongArr[idx].trim()
          ? sanitizeText(rawWrongArr[idx], 260)
          : ""
      }));

      const finalOptions = preserveOrder ? indexedOptions : shuffle(indexedOptions);
      const newAnsIndex = finalOptions.findIndex(o => o.isCorrect);
      const mappedWrong = finalOptions.map((o, idx) => (idx === newAnsIndex ? "" : (o.wrongReason || "")));
      const hasAnyWrongExp = mappedWrong.some(s => s.length > 0);

      return {
        type: qType,
        customTypeMeta: raw.customTypeMeta || null,
        topic: raw.topic,
        level: raw.level,
        q: sanitizeText(raw.q, 400),
        translation: sanitizeText(raw.translation || "", 400),
        options: finalOptions.map(o => o.text),
        wrongReasons: hasAnyWrongExp ? mappedWrong : null,
        wrongExp: hasAnyWrongExp ? mappedWrong : null,
        ans: newAnsIndex,
        hint: sanitizeText(raw.hint || "", 260),
        exp: sanitizeText(raw.exp || "", 600),
        isReview: Boolean(isReview),
        userAnswer: null,
        isUserCorrect: null
      };
    }

    // Chia hạn mức câu theo chủ đề / mức độ, dùng chung cho ngân hàng và AI.
    function buildQuotaPlan(level, count, customTopicIds = null) {
      const validIds = Array.isArray(customTopicIds)
        ? customTopicIds.filter(id => Boolean(TOPIC_MAP[id]))
        : [];
      const sourceIds = validIds.length > 0 ? validIds : TOPICS.map(t => t.id);
      const topicIds = shuffle(sourceIds);
      const n = topicIds.length;
      const plan = topicIds.map(tid => ({
        topicId: tid,
        levels: { basic: 0, medium: 0, hard: 0 },
        total: 0
      }));

      if (level === "all") {
        const base = Math.floor(count / 3);
        const rem = count % 3;
        const perLevel = {
          basic: base + (rem >= 1 ? 1 : 0),
          medium: base + (rem >= 2 ? 1 : 0),
          hard: base
        };
        let ptr = 0;
        ["basic", "medium", "hard"].forEach(lv => {
          for (let k = 0; k < perLevel[lv]; k++) {
            const entry = plan[ptr % n];
            entry.levels[lv]++;
            entry.total++;
            ptr++;
          }
        });
      } else {
        const base = Math.floor(count / n);
        const extra = count % n;
        plan.forEach((entry, i) => {
          const c = base + (i < extra ? 1 : 0);
          entry.levels[level] = c;
          entry.total = c;
        });
      }

      return plan;
    }

    function buildQuizQuestionsFromBank(level, customTopicIds = null, customTypes = null) {
      const plan = buildQuotaPlan(level, currentQuestionCount, customTopicIds);
      const chosenTypes = Array.isArray(customTypes) && customTypes.length > 0
        ? customTypes.filter(id => Boolean(QUESTION_TYPE_MAP[id]))
        : QUESTION_TYPES.map(t => t.id);

      const uniqueByLevel = { basic: [], medium: [], hard: [] };
      const reviewByLevel = { basic: [], medium: [], hard: [] };

      const borrowOrder = {
        basic: ["medium", "hard"],
        medium: ["basic", "hard"],
        hard: ["medium", "basic"]
      };

      const recentNorm = getRecentNormalizedQuestions();
      const orderPool = arr => {
        const sh = shuffle(arr);
        return [
          ...sh.filter(q => !recentNorm.has(normalizeQuestion(q.q + " " + (q.prompt || "") + " " + (q.answer || "")))),
          ...sh.filter(q => recentNorm.has(normalizeQuestion(q.q + " " + (q.prompt || "") + " " + (q.answer || ""))))
        ];
      };

      const usedKeys = new Set();
      const qKey = q => `${getQuestionType(q)}|${normalizeQuestion(q.q)}|${normalizeQuestion(q.prompt || q.answer || "")}`;
      let typeCursor = Math.floor(Math.random() * chosenTypes.length);

      function getBankCandidatesFor(topicId, targetType, lv) {
        const topicPool = QUESTION_BANK.filter(q => q.topic === topicId);
        let typedPool = [];
        if (targetType === "fill") {
          const directFill = topicPool.filter(q => getQuestionType(q) === "fill");
          const convertedFill = topicPool.filter(q => getQuestionType(q) === "mcq" && String(q.q).includes("_____")).map(convertMcqToFill);
          typedPool = [...directFill, ...convertedFill];
        } else {
          typedPool = topicPool.filter(q => getQuestionType(q) === targetType);
        }
        return [
          ...orderPool(typedPool.filter(q => q.level === lv)),
          ...borrowOrder[lv].flatMap(other => orderPool(typedPool.filter(q => q.level === other)))
        ];
      }

      plan.forEach(entry => {
        ["basic", "medium", "hard"].forEach(lv => {
          const need = entry.levels[lv];
          if (!need) return;

          for (let k = 0; k < need; k++) {
            const desiredType = chosenTypes[typeCursor % chosenTypes.length];
            typeCursor++;

            // Thử đúng kiểu ưu tiên trước, nếu hết câu chưa dùng thì thử các kiểu khác trong chosenTypes
            const tryOrder = [desiredType, ...chosenTypes.filter(t => t !== desiredType)];
            let picked = null;
            let isRev = false;

            for (const tType of tryOrder) {
              const cands = getBankCandidatesFor(entry.topicId, tType, lv);
              const fresh = cands.find(q => !usedKeys.has(qKey(q)));
              if (fresh) {
                picked = fresh;
                isRev = false;
                break;
              }
            }

            if (!picked) {
              for (const tType of tryOrder) {
                const cands = getBankCandidatesFor(entry.topicId, tType, lv);
                if (cands.length > 0) {
                  picked = cands[Math.floor(Math.random() * cands.length)];
                  isRev = true;
                  break;
                }
              }
            }

            if (picked) {
              usedKeys.add(qKey(picked));
              const cloned = cloneWithShuffledOptions(picked, isRev);
              if (isRev) reviewByLevel[lv].push(cloned);
              else uniqueByLevel[lv].push(cloned);
            }
          }
        });
      });

      if (level === "all") {
        return [
          ...shuffle([...uniqueByLevel.basic, ...reviewByLevel.basic]),
          ...shuffle([...uniqueByLevel.medium, ...reviewByLevel.medium]),
          ...shuffle([...uniqueByLevel.hard, ...reviewByLevel.hard])
        ];
      }

      const firstPart = shuffle(uniqueByLevel[level]);
      const secondPart = shuffle(reviewByLevel[level]);
      return [...firstPart, ...secondPart];
    }

    // --- TÍCH HỢP GEMINI API (NHIỀU KEY, RETRY 1-2s, XOAY VÒNG & COOLDOWN 1 GIỜ) ---

    function getRecentNormalizedQuestions() {
      const recentSet = new Set();
      const recentTests = getSavedTests().slice(0, 5);
      recentTests.forEach(t => {
        if (Array.isArray(t.questions)) {
          t.questions.forEach(q => {
            if (q && q.q) recentSet.add(normalizeQuestion(q.q));
          });
        }
      });
      return recentSet;
    }

    function buildTypeSchemaInstructions(allowedTypes) {
      const types = Array.isArray(allowedTypes) && allowedTypes.length > 0 ? allowedTypes : ["mcq"];
      const blocks = [];

      if (types.includes("mcq")) {
        blocks.push(`• Kiểu "mcq" (Trắc nghiệm 4 chọn 1):
{"type":"mcq","topic":"id","level":"basic|medium|hard","q":"câu tiếng Anh có _____ (5 gạch dưới) hoặc câu hỏi?","translation":"dịch tiếng Việt câu hoàn chỉnh","options":["A","B","C","D"],"ans":0,"hint":"gợi ý ngắn <=12 từ, không lộ đáp án","exp":"giải thích tiếng Việt dễ hiểu vì sao đúng","wrongExp":["lý do đáp án 0 sai (để \"\" nếu là đáp án đúng)","...","...","..."]}`);
      }
      if (types.includes("fill")) {
        blocks.push(`• Kiểu "fill" (Điền từ vào chỗ trống):
{"type":"fill","topic":"id","level":"basic|medium|hard","q":"câu tiếng Anh có ĐÚNG 1 chỗ trống _____ (5 gạch dưới)","translation":"dịch tiếng Việt câu hoàn chỉnh","answers":["đáp án chuẩn 1","đáp án viết tắt/đầy đủ tương đương nếu có"],"hint":"gợi ý ngắn <=12 từ, không lộ đáp án","exp":"giải thích tiếng Việt dễ hiểu vì sao điền từ đó"}`);
      }
      if (types.includes("order")) {
        blocks.push(`• Kiểu "order" (Sắp xếp từ thành câu):
{"type":"order","topic":"id","level":"basic|medium|hard","q":"Sắp xếp các từ sau thành câu hoàn chỉnh:","words":["từ1","từ2","từ3","..."],"answer":"câu hoàn chỉnh đúng thứ tự","translation":"dịch tiếng Việt câu hoàn chỉnh","hint":"gợi ý cấu trúc câu, không lộ nguyên câu","exp":"giải thích thứ tự ngữ pháp trong câu"}`);
      }
      if (types.includes("rewrite")) {
        blocks.push(`• Kiểu "rewrite" (Viết lại câu theo yêu cầu):
{"type":"rewrite","topic":"id","level":"basic|medium|hard","q":"Viết lại câu sau theo yêu cầu:","prompt":"câu tiếng Anh gốc","instruction":"yêu cầu ngắn gọn bằng tiếng Việt (vd: Đổi sang phủ định / nghi vấn / quá khứ đơn...)","answers":["câu viết lại đúng 1","câu viết lại tương đương nếu có"],"translation":"dịch tiếng Việt câu sau khi viết lại","hint":"gợi ý cách biến đổi, không lộ nguyên câu","exp":"giải thích quy tắc biến đổi câu"}`);
      }
      return blocks.join("\n");
    }

    // Prompt gộp nhiều chủ đề & nhiều kiểu bài vào 1 lượt gọi
    function buildAIPromptForBatch(group, useGoogleSearch = false, allowedTypes = null) {
      const types = Array.isArray(allowedTypes) && allowedTypes.length > 0 ? allowedTypes : ["mcq"];
      const randomContext = pickRandom(AI_CONTEXT_THEMES);
      const randomContext2 = pickRandom(AI_CONTEXT_THEMES.filter(x => x !== randomContext));
      const randomSeed = Math.floor(100000 + Math.random() * 900000);

      let total = 0;
      const topicLines = group.map(task => {
        const topicObj = TOPIC_MAP[task.topicId];
        const parts = Object.entries(task.remaining)
          .filter(([, c]) => c > 0)
          .map(([lv, c]) => `${lv} ${c}`);
        const n = Object.values(task.remaining).reduce((s, x) => s + x, 0);
        total += n;
        const notes = topicObj && topicObj.aiNotes ? ` | Phạm vi: ${topicObj.aiNotes}` : "";
        return `- "${task.topicId}" (${topicObj.name}): ${n} câu = ${parts.join(", ")}${notes}`;
      }).join("\n");

      const typeNames = types.map(id => `"${id}" (${QUESTION_TYPE_MAP[id]?.name || id})`).join(", ");
      const typeDistributionNote = types.length > 1
        ? `Phân bổ đều ${total} câu qua các kiểu bài: ${typeNames}.`
        : `Tất cả ${total} câu đều thuộc kiểu bài: ${typeNames}.`;

      const searchInstruction = useGoogleSearch
        ? `Hãy tham khảo (Google Search) các dạng bài ngữ pháp tiếng Anh phổ biến cho các chủ đề dưới đây, rồi SOẠN LẠI hoàn toàn thành câu mới (KHÔNG chép nguyên văn). Dù tìm được hay không, bạn VẪN PHẢI trả về mảng JSON đúng định dạng, không từ chối, không giải thích.\n\n`
        : "";

      return `${searchInstruction}Bạn là giáo viên tiếng Anh dạy người Việt học lại ngữ pháp cơ bản. Đây là bài tập ngữ pháp thuần giáo dục.
Tạo ĐÚNG ${total} câu bài tập theo bảng chủ đề (topic id = giá trị trong ngoặc kép):
${topicLines}

${typeDistributionNote}
Ngữ cảnh ưu tiên (pha trộn tự nhiên): ${randomContext} & ${randomContext2} (mã ngẫu nhiên #${randomSeed}).

CHỈ trả về một mảng JSON hợp lệ, không thêm lời dẫn. Cấu trúc JSON theo từng kiểu bài:
${buildTypeSchemaInstructions(types)}

QUY TẮC BẮT BUỘC & ĐA DẠNG ĐỀ:
- Đa dạng chủ ngữ, tên riêng, nghề nghiệp, địa điểm và tình huống đời thực; TRÁNH lặp lại các câu khuôn mẫu quá quen thuộc như "She goes to school every day" hay "I am a student".
- Không trùng lặp ý hoặc cấu trúc giống hệt nhau giữa các câu trong cùng đề.
- Với "mcq": CHỈ 1 đáp án đúng, 4 lựa chọn khác nhau hoàn toàn, "ans" từ 0-3, "wrongExp" đúng 4 chuỗi (vị trí "ans" để "").
- Với "fill": chỗ trống _____ chỉ cần điền 1-3 từ ngắn gọn, rõ ràng không gây mơ hồ.
- Với "order": mảng "words" gồm 5-10 từ/cụm ngắn có thể ghép lại thành đúng chuỗi "answer" (giữ dấu câu ở từ cuối).
- Với "rewrite": "prompt" là câu gốc đầy đủ, "instruction" nêu rõ yêu cầu biến đổi, "answers" liệt kê cả dạng viết tắt lẫn viết đầy đủ nếu có.
- Độ khó: basic = câu 4–7 từ, 1 điểm ngữ pháp; medium = 7–12 từ, có dấu hiệu thì/phủ định/nghi vấn; hard = câu dài hơn, bất quy tắc, không đếm được hoặc tình huống dễ nhầm.`;
    }

    // Tự tách mảng JSON từ văn bản trả về
    function extractJsonArrayFromGeminiResponse(apiData) {
      const parts = apiData?.candidates?.[0]?.content?.parts || [];
      const rawText = parts.map(p => p.text || "").join("\n").trim();
      if (!rawText) throw new Error("EMPTY_RESPONSE");

      const cleaned = rawText
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();

      try {
        const parsed = JSON.parse(cleaned);
        if (Array.isArray(parsed)) return parsed;
        if (parsed && Array.isArray(parsed.questions)) return parsed.questions;
      } catch (_) {}

      const fenceMatch = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
      if (fenceMatch && fenceMatch[1]) {
        try {
          const parsedFence = JSON.parse(fenceMatch[1].trim());
          if (Array.isArray(parsedFence)) return parsedFence;
          if (parsedFence && Array.isArray(parsedFence.questions)) return parsedFence.questions;
        } catch (_) {}
      }

      const firstBracket = rawText.indexOf("[");
      const lastBracket = rawText.lastIndexOf("]");
      if (firstBracket !== -1 && lastBracket > firstBracket) {
        const sliced = rawText.slice(firstBracket, lastBracket + 1);
        const parsedSlice = JSON.parse(sliced);
        if (Array.isArray(parsedSlice)) return parsedSlice;
      }

      throw new Error("INVALID_JSON_ARRAY");
    }

    // Kiểm tra và chuẩn hóa chặt chẽ cho cả 4 kiểu câu hỏi (mcq, fill, order, rewrite)
    function validateAndNormalizeQuestion(item, { expectedTopic = null, allowedLevels = ["basic", "medium", "hard"], allowedTypes = ["mcq", "fill", "order", "rewrite"], allowMissingTranslation = false } = {}) {
      if (!item || typeof item !== "object") return { ok: false, reason: "format" };

      const topic = sanitizeText(item.topic || "", 60);
      if (expectedTopic) {
        if (topic !== expectedTopic) return { ok: false, reason: "topic" };
      } else if (!topic || !TOPIC_MAP[topic]) {
        return { ok: false, reason: "unknown_topic", unknownTopic: topic };
      }

      let level = sanitizeText(item.level || "medium", 20).toLowerCase();
      if (!["basic", "medium", "hard"].includes(level)) level = "medium";
      if (!allowedLevels.includes(level)) return { ok: false, reason: "level" };

      const qType = getQuestionType(item);
      if (!allowedTypes.includes(qType)) return { ok: false, reason: "type" };

      const translation = sanitizeText(item.translation || "", 400);
      if (!allowMissingTranslation && !translation) return { ok: false, reason: "format" };

      const hint = sanitizeText(item.hint || "", 260) || (TOPIC_MAP[topic]?.tip || "Xem lại dấu hiệu ngữ pháp trong câu.");
      const exp = sanitizeText(item.exp || "", 600);
      if (!exp) return { ok: false, reason: "format" };

      if (qType === "mcq") {
        let qText = sanitizeText(item.q || "", 400).replace(/_{2,}/g, "_____");
        if (!qText || (!qText.includes("_____") && !qText.endsWith("?"))) return { ok: false, reason: "format" };
        if (!Array.isArray(item.options) || item.options.length !== 4) return { ok: false, reason: "format" };
        const cleanOpts = item.options.map(o => sanitizeText(o, 200));
        if (cleanOpts.some(o => !o) || new Set(cleanOpts.map(o => o.toLowerCase())).size !== 4) return { ok: false, reason: "format" };
        const ans = Number(item.ans);
        if (!Number.isInteger(ans) || ans < 0 || ans > 3) return { ok: false, reason: "format" };
        const rawWrong = Array.isArray(item.wrongExp) ? item.wrongExp : (Array.isArray(item.wrongReasons) ? item.wrongReasons : null);
        const normalizedWrongExp = rawWrong && rawWrong.length === 4
          ? rawWrong.map((w, idx) => (idx === ans ? "" : sanitizeText(w, 260)))
          : null;
        return {
          ok: true,
          question: { type: "mcq", topic, level, q: qText, translation, options: cleanOpts, ans, hint, exp, wrongExp: normalizedWrongExp }
        };
      }

      if (qType === "fill") {
        let qText = sanitizeText(item.q || "", 400).replace(/_{2,}/g, "_____");
        if (!qText || !qText.includes("_____")) return { ok: false, reason: "format" };
        const rawAns = Array.isArray(item.answers) ? item.answers : (item.answer ? [item.answer] : []);
        const answers = [...new Set(rawAns.map(a => sanitizeText(a, 120)).filter(Boolean))];
        if (answers.length === 0) return { ok: false, reason: "format" };
        return {
          ok: true,
          question: { type: "fill", topic, level, q: qText, translation, answers, hint, exp }
        };
      }

      if (qType === "order") {
        const qText = sanitizeText(item.q || "Sắp xếp các từ sau thành câu hoàn chỉnh:", 260);
        const rawWords = Array.isArray(item.words) ? item.words.map(w => sanitizeText(w, 60)).filter(Boolean) : [];
        const answerStr = sanitizeText(item.answer || (Array.isArray(item.answers) && item.answers[0]) || "", 300);
        const words = rawWords.length >= 3 ? rawWords : (answerStr ? answerStr.split(/\s+/).filter(Boolean) : []);
        if (words.length < 3 || !answerStr) return { ok: false, reason: "format" };
        const rawAnswers = Array.isArray(item.answers) && item.answers.length > 0 ? item.answers : [answerStr];
        const answers = [...new Set(rawAnswers.map(a => sanitizeText(a, 300)).filter(Boolean))];
        return {
          ok: true,
          question: { type: "order", topic, level, q: qText, words, answer: answerStr, answers, translation, hint, exp }
        };
      }

      if (qType === "rewrite") {
        const qText = sanitizeText(item.q || "Viết lại câu sau theo yêu cầu:", 260);
        const prompt = sanitizeText(item.prompt || "", 320);
        const instruction = sanitizeText(item.instruction || "", 200);
        const rawAns = Array.isArray(item.answers) ? item.answers : (item.answer ? [item.answer] : []);
        const answers = [...new Set(rawAns.map(a => sanitizeText(a, 300)).filter(Boolean))];
        if (!prompt || answers.length === 0) return { ok: false, reason: "format" };
        return {
          ok: true,
          question: { type: "rewrite", topic, level, q: qText, prompt, instruction, answers, translation, hint, exp }
        };
      }

      return { ok: false, reason: "format" };
    }

    function isValidAIQuestion(item, expectedTopic, allowedLevels, allowedTypes = ["mcq", "fill", "order", "rewrite"]) {
      return validateAndNormalizeQuestion(item, { expectedTopic, allowedLevels, allowedTypes }).ok;
    }

    // Gọi Gemini với 1 key (hỗ trợ tùy chọn bật google_search — khi bật thì KHÔNG dùng responseMimeType JSON)
    async function callGeminiOnceWithKey(prompt, apiKey, model, options = {}) {
      const useGoogleSearch = Boolean(options.useGoogleSearch);
      const temperature = typeof options.temperature === "number" ? options.temperature : 1.0;

      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const generationConfig = useGoogleSearch
        ? { temperature }
        : { responseMimeType: "application/json", temperature };

      // Tắt "thinking" để tiết kiệm token đầu ra; nếu model không hỗ trợ (HTTP 400) sẽ tự tắt và ghi nhớ trong phiên
      const modelKey = model.toLowerCase();
      const canDisableThinking = !options.noThinkingConfig && !modelsWithoutThinkingConfig.has(modelKey);
      if (canDisableThinking) {
        generationConfig.thinkingConfig = { thinkingBudget: 0 };
      }

      const bodyPayload = {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig
      };

      if (useGoogleSearch) {
        bodyPayload.tools = [{ google_search: {} }];
      }

      let resp;
      try {
        resp = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(bodyPayload)
        });
      } catch (networkErr) {
        const err = new Error("NETWORK_ERROR");
        err.isRotatable = true;
        err.reasonLabel = "lỗi mạng";
        throw err;
      }

      if (!resp.ok) {
        // Model không hỗ trợ thinkingConfig -> ghi nhớ cho cả phiên và thử lại 1 lần không kèm thinkingConfig
        if (resp.status === 400 && canDisableThinking) {
          modelsWithoutThinkingConfig.add(modelKey);
          return callGeminiOnceWithKey(prompt, apiKey, model, { ...options, noThinkingConfig: true });
        }

        const err = new Error(`HTTP_${resp.status}`);
        err.status = resp.status;

        if (resp.status === 429) {
          let bodyText = "";
          try { bodyText = await resp.text(); } catch (_) {}
          // Phân biệt hết quota theo NGÀY (nghỉ lâu) và chạm giới hạn theo PHÚT (chờ vài giây là được)
          err.isDailyQuota = /PerDay|per day|daily/i.test(bodyText);
          err.isRateLimit = !err.isDailyQuota;
          err.isRotatable = true;
          err.reasonLabel = err.isDailyQuota ? "hết quota trong ngày" : "chạm giới hạn tốc độ";
        } else if (resp.status === 403 || resp.status === 401) {
          err.isRotatable = true;
          err.reasonLabel = `lỗi ${resp.status}`;
        }
        throw err;
      }

      const data = await resp.json();
      return extractJsonArrayFromGeminiResponse(data);
    }

    // Gọi API tổng quát: chờ khi chạm giới hạn tốc độ, xoay vòng key khi hết quota
    async function fetchPromptWithKeyRotation(prompt, model, options = {}) {
      const keys = getGeminiKeys();
      if (keys.length === 0) {
        throw new Error("NO_KEYS");
      }

      const triedKeyIndices = new Set();

      while (triedKeyIndices.size < keys.length) {
        if (options.checkCancel && aiGenerationCancelFlag) throw new Error("CANCELLED");

        const keyIdx = findNextAvailableKeyIndex(keys, activeKeyIndex);
        if (keyIdx === -1 || triedKeyIndices.has(keyIdx)) {
          throw new Error("ALL_KEYS_EXHAUSTED");
        }
        triedKeyIndices.add(keyIdx);
        const currentKey = keys[keyIdx];

        let rateRetries = 0;
        let otherRetried = false;
        let plainRetried = false;

        while (true) {
          if (options.checkCancel && aiGenerationCancelFlag) throw new Error("CANCELLED");
          try {
            return await callGeminiOnceWithKey(prompt, currentKey, model, options);
          } catch (err) {
            if (err.isRotatable) {
              // Chạm giới hạn tốc độ theo phút: chờ 12-15 giây rồi thử lại CHÍNH key này (tối đa 2 lần)
              if (err.isRateLimit && rateRetries < 2) {
                rateRetries++;
                setLoadingKeyLog("⏳ Đang chạm giới hạn tốc độ của Gemini, chờ 12–15 giây rồi thử lại...");
                await sleep(12000 + Math.floor(Math.random() * 3000));
                continue;
              }
              // Lỗi mạng / 401 / 403: thử lại 1 lần sau 1-2 giây
              if (!err.isRateLimit && !err.isDailyQuota && !otherRetried) {
                otherRetried = true;
                await sleep(1200 + Math.floor(Math.random() * 600));
                continue;
              }

              // Hết quota ngày / key lỗi: nghỉ 1 giờ; chỉ chạm giới hạn tốc độ: nghỉ 2 phút
              const cooldownMs = err.isRateLimit ? RATE_LIMIT_COOLDOWN_MS : KEY_COOLDOWN_MS;
              const newlyMarked = markKeyCooldown(currentKey, cooldownMs);
              const nextIdx = findNextAvailableKeyIndex(keys, (keyIdx + 1) % keys.length);

              if (nextIdx !== -1 && nextIdx !== keyIdx) {
                activeKeyIndex = nextIdx;
                if (newlyMarked) {
                  const msg = `Key ${keyIdx + 1} ${err.reasonLabel || "hết quota"}, đã chuyển sang Key ${nextIdx + 1}`;
                  showToast("🔁 " + msg, "warn");
                  setLoadingKeyLog("🔁 " + msg);
                }
              } else if (newlyMarked) {
                showToast("⚠️ Hết quota", "warn");
                setLoadingKeyLog("⚠️ Hết quota");
              }
              break;
            } else {
              if (!plainRetried) {
                plainRetried = true;
                await sleep(1000);
                continue;
              }
              throw err;
            }
          }
        }
      }

      throw new Error("ALL_KEYS_EXHAUSTED");
    }

    function setLoadingKeyLog(msg) {
      const el = document.getElementById("loading-key-log");
      if (!el) return;
      if (!msg) {
        el.classList.add("hidden");
        el.textContent = "";
      } else {
        el.textContent = msg;
        el.classList.remove("hidden");
      }
    }

    function acceptValidQuestionsForTopic(rawList, topicId, remainingQuotas, seenGlobalNorm, recentNorm, allowedTypes = ["mcq", "fill", "order", "rewrite"]) {
      const accepted = [];
      const allowedLevels = Object.keys(remainingQuotas).filter(lv => remainingQuotas[lv] > 0);

      for (const item of rawList) {
        const res = validateAndNormalizeQuestion(item, { expectedTopic: topicId, allowedLevels, allowedTypes });
        if (!res.ok) continue;
        const validQ = res.question;
        if (remainingQuotas[validQ.level] <= 0) continue;

        const normKey = normalizeQuestion(`${validQ.q} ${validQ.prompt || ""} ${validQ.answer || ""}`);
        if (!normKey || seenGlobalNorm.has(normKey) || recentNorm.has(normKey)) continue;

        seenGlobalNorm.add(normKey);
        remainingQuotas[validQ.level]--;
        accepted.push(cloneWithShuffledOptions(validQ, false, false));
      }

      return accepted;
    }

    function fillMissingFromBank(topicId, remainingQuotas, seenGlobalNorm, allowedTypes = ["mcq", "fill", "order", "rewrite"]) {
      const filled = [];
      const types = Array.isArray(allowedTypes) && allowedTypes.length > 0 ? allowedTypes : ["mcq"];

      Object.entries(remainingQuotas).forEach(([lv, count]) => {
        if (count <= 0) return;

        const topicPool = QUESTION_BANK.filter(q => q.topic === topicId);
        let candidatePool = [];
        types.forEach(t => {
          if (t === "fill") {
            candidatePool.push(...topicPool.filter(q => getQuestionType(q) === "fill"));
            candidatePool.push(...topicPool.filter(q => getQuestionType(q) === "mcq" && String(q.q).includes("_____")).map(convertMcqToFill));
          } else {
            candidatePool.push(...topicPool.filter(q => getQuestionType(q) === t));
          }
        });
        if (candidatePool.length === 0) candidatePool = topicPool;

        const exactLv = shuffle(candidatePool.filter(q => q.level === lv));
        const otherLv = shuffle(candidatePool.filter(q => q.level !== lv));
        const pool = [...exactLv, ...otherLv];

        const qNorm = q => normalizeQuestion(`${q.q} ${q.prompt || ""} ${q.answer || ""}`);
        const unused = pool.filter(q => !seenGlobalNorm.has(qNorm(q)));
        const used = pool.filter(q => seenGlobalNorm.has(qNorm(q)));

        let needed = count;
        for (const q of unused) {
          if (needed <= 0) break;
          seenGlobalNorm.add(qNorm(q));
          filled.push(cloneWithShuffledOptions(q, false, false));
          needed--;
        }

        let repeatBag = shuffle(used.length > 0 ? used : pool);
        while (needed > 0 && repeatBag.length > 0) {
          const raw = repeatBag.shift();
          filled.push(cloneWithShuffledOptions(raw, true, false));
          needed--;
          if (repeatBag.length === 0 && needed > 0) {
            repeatBag = shuffle(pool);
          }
        }
      });

      return filled;
    }

    function updateLoadingProgressUI(draft, isPausedPartial = false, isQuotaExhausted = false) {
      // Chỉ tính các chủ đề thực sự có câu trong đề này
      const activeTasks = draft.tasks.filter(t => t.total > 0);
      const completedTopics = activeTasks.filter(t => {
        const rem = Object.values(t.remaining).reduce((s, n) => s + n, 0);
        return rem === 0;
      }).length;
      const loadedQs = draft.collectedAll.length;
      const targetTotal = draft.targetTotal || currentQuestionCount;

      document.getElementById("loading-spinner").classList.toggle("hidden", isPausedPartial);

      if (isQuotaExhausted) {
        document.getElementById("loading-title").textContent = "Hết quota";
        document.getElementById("loading-subtitle").textContent = "";
        setLoadingKeyLog("");
      } else {
        document.getElementById("loading-title").textContent = isPausedPartial
          ? `Đã tải được ${loadedQs}/${targetTotal} câu`
          : `Đang soạn đề... Đã tải ${loadedQs}/${targetTotal} câu`;

        document.getElementById("loading-subtitle").textContent = draft.useGoogleSearch
          ? "Gemini AI đang tìm dạng bài trên mạng qua Google Search và soạn lại thành câu mới..."
          : "Gemini AI đang tạo câu hỏi mới, kiểm tra định dạng và chống trùng lặp...";
      }

      const percentLoaded = targetTotal > 0
        ? Math.min(100, Math.round((loadedQs / targetTotal) * 100))
        : 0;
      document.getElementById("loading-progress-bar").style.width = `${percentLoaded}%`;

      const container = document.getElementById("loading-topics");
      container.innerHTML = TOPICS
        .filter(t => activeTasks.some(x => x.topicId === t.id))
        .map(t => {
          const task = activeTasks.find(x => x.topicId === t.id);
          const rem = Object.values(task.remaining).reduce((s, n) => s + n, 0);
          const got = task.total - rem;
          let cls = "";
          let statusStr = `${got}/${task.total} ⏳`;

          if (rem === 0) {
            cls = "done";
            statusStr = `${got}/${task.total} ✅`;
          } else if (isPausedPartial) {
            cls = "partial";
            statusStr = `${got}/${task.total} ⚠️`;
          }

          return `
            <div class="loading-topic-pill ${cls}">
              <span>${getTopicShortName(t)}</span>
              <span>${statusStr}</span>
            </div>
          `;
        }).join("");

      const partialBox = document.getElementById("partial-actions-box");
      if (isPausedPartial) {
        if (isQuotaExhausted) {
          document.getElementById("partial-actions-title").textContent = "⚠️ Hết quota";
          document.getElementById("partial-actions-desc").textContent = "";
        } else {
          const missingQs = targetTotal - loadedQs;
          const missingTopicsCount = activeTasks.length - completedTopics;
          document.getElementById("partial-actions-title").textContent =
            `⚠️ Đề mới tải được ${loadedQs}/${targetTotal} câu`;
          document.getElementById("partial-actions-desc").textContent =
            `Các câu đã tải đã được giữ nguyên. Còn thiếu ${missingQs} câu ở ${missingTopicsCount} chủ đề (do hết lượt key hoặc lỗi mạng). Bạn có thể thử tải tiếp phần còn thiếu hoặc bù bằng ngân hàng có sẵn để làm ngay.`;
        }
        partialBox.classList.remove("hidden");
      } else {
        partialBox.classList.add("hidden");
      }
    }

    function createFreshAIDraft(level, useGoogleSearch = false, customTopicIds = null, customTypes = null) {
      const plan = buildQuotaPlan(level, currentQuestionCount, customTopicIds);
      const allowedTypes = Array.isArray(customTypes) && customTypes.length > 0
        ? customTypes.filter(id => Boolean(QUESTION_TYPE_MAP[id]))
        : QUESTION_TYPES.map(t => t.id);
      const tasks = plan
        .filter(entry => entry.total > 0)
        .map(entry => ({
          topicId: entry.topicId,
          remaining: level === "all" ? { ...entry.levels } : { [level]: entry.total },
          total: entry.total
        }));

      return {
        level,
        model: getGeminiModel(),
        useGoogleSearch,
        allowedTypes,
        searchSucceededCount: 0,
        customSourceLabel: null,
        targetTotal: currentQuestionCount,
        tasks,
        collectedAll: [],
        seenGlobalNorm: new Set(),
        recentNorm: getRecentNormalizedQuestions()
      };
    }

    function finalizeAndLaunchAIDraft(draft, usedFallback) {
      let finalQuestions = [];
      if (draft.level === "all") {
        const b = shuffle(draft.collectedAll.filter(q => q.level === "basic"));
        const m = shuffle(draft.collectedAll.filter(q => q.level === "medium"));
        const h = shuffle(draft.collectedAll.filter(q => q.level === "hard"));
        finalQuestions = [...b, ...m, ...h];
      } else {
        finalQuestions = shuffle(draft.collectedAll);
      }

      let sourceLabel = draft.customSourceLabel;
      if (!sourceLabel) {
        if (draft.useGoogleSearch && draft.searchSucceededCount > 0) {
          sourceLabel = `AI tìm trên mạng (${draft.model})`;
        } else {
          sourceLabel = `AI (${draft.model})`;
        }
      }

      partialAIDraft = null;
      initQuizSession(finalQuestions, false, sourceLabel, usedFallback);
    }

    async function finishPartialWithBank(skipConfirm = false) {
      if (!partialAIDraft) return;
      if (!skipConfirm) {
        const missing = partialAIDraft.tasks.reduce((sum, t) => sum + Object.values(t.remaining).reduce((s, n) => s + n, 0), 0);
        if (missing > 0) {
          const ok = await openConfirmModal({
            title: "📚 Bù phần thiếu bằng Ngân hàng & làm bài?",
            message: `Hệ thống sẽ giữ ${partialAIDraft.collectedAll.length} câu AI đã tạo và bù ${missing} câu còn thiếu từ Ngân hàng có sẵn.`,
            confirmText: "Xác nhận & làm bài"
          });
          if (!ok) return;
        }
      }
      const draft = partialAIDraft;
      let usedFallback = false;

      draft.tasks.forEach(task => {
        const missing = Object.values(task.remaining).reduce((s, n) => s + n, 0);
        if (missing > 0) {
          usedFallback = true;
          const filled = fillMissingFromBank(task.topicId, task.remaining, draft.seenGlobalNorm, draft.allowedTypes);
          draft.collectedAll.push(...filled);
          Object.keys(task.remaining).forEach(k => { task.remaining[k] = 0; });
        }
      });

      finalizeAndLaunchAIDraft(draft, usedFallback);
    }

    // Chạy tải AI cho các phần còn thiếu của draft (tối đa 3 request song song)
    // Nếu đang ở chế độ google_search mà lỗi -> tự quay về "AI tạo đề mới" cho chủ đề đó
    // Nhận câu hỏi từ một lượt gọi gộp nhiều chủ đề: tách theo topic rồi kiểm tra từng chủ đề
    function acceptBatchForGroup(rawList, group, draft) {
      let added = 0;
      group.forEach(task => {
        const items = (Array.isArray(rawList) ? rawList : []).filter(i => i && i.topic === task.topicId);
        const valid = acceptValidQuestionsForTopic(
          items,
          task.topicId,
          task.remaining,
          draft.seenGlobalNorm,
          draft.recentNorm,
          draft.allowedTypes || ["mcq", "fill", "order", "rewrite"]
        );
        draft.collectedAll.push(...valid);
        added += valid.length;
      });
      return added;
    }

    async function runAIDraftGeneration(draft) {
      aiGenerationCancelFlag = false;
      draft.model = getGeminiModel();
      partialAIDraft = draft;

      setLoadingKeyLog("");
      switchView("loading");
      updateLoadingProgressUI(draft, false);

      const sumRemaining = t => Object.values(t.remaining).reduce((s, n) => s + n, 0);
      const pendingTasks = draft.tasks.filter(t => sumRemaining(t) > 0);
      const totalNeed = pendingTasks.reduce((s, t) => s + sumRemaining(t), 0);

      // Gộp nhiều chủ đề vào cùng một lượt gọi: 10–30 câu = 1 lượt, 31–50 câu = 2 lượt
      const groupCount = Math.max(1, Math.ceil(totalNeed / MAX_QUESTIONS_PER_CALL));
      const groupSize = Math.max(1, Math.ceil(pendingTasks.length / groupCount));
      const groups = [];
      for (let i = 0; i < pendingTasks.length; i += groupSize) {
        groups.push(pendingTasks.slice(i, i + groupSize));
      }

      const isFatal = err =>
        err && (err.message === "ALL_KEYS_EXHAUSTED" || err.message === "NO_KEYS" || err.message === "CANCELLED");

      let notifiedSearchFallback = false;
      let fatal = false;
      let quotaExhausted = false;

      for (let gi = 0; gi < groups.length && !fatal; gi++) {
        const group = groups[gi];
        if (aiGenerationCancelFlag) return;
        if (gi > 0) await sleep(3000); // nghỉ 3 giây giữa các lượt để 1 key free tránh chạm giới hạn tốc độ

        // Bật google_search: thử tìm trên mạng trước, lỗi thì tự quay về "AI tạo đề mới"
        if (draft.useGoogleSearch) {
          try {
            const searchPrompt = buildAIPromptForBatch(group.filter(t => sumRemaining(t) > 0), true, draft.allowedTypes);
            const rawList = await fetchPromptWithKeyRotation(searchPrompt, draft.model, {
              useGoogleSearch: true,
              temperature: 1.0,
              checkCancel: true
            });
            const added = acceptBatchForGroup(rawList, group, draft);
            if (added > 0) draft.searchSucceededCount++;
          } catch (err) {
            if (isFatal(err)) {
              if (err.message === "ALL_KEYS_EXHAUSTED") quotaExhausted = true;
              fatal = true;
            } else if (!notifiedSearchFallback) {
              notifiedSearchFallback = true;
              const msg = "Tìm trên mạng gặp lỗi, đã tự chuyển sang AI tạo đề mới.";
              showToast("ℹ️ " + msg, "info");
              setLoadingKeyLog("ℹ️ " + msg);
            }
          }
        }

        // Chế độ "AI tạo đề mới" (hoặc bù khi google_search lỗi / chưa đủ câu)
        for (let round = 0; round < 2 && !fatal; round++) {
          if (aiGenerationCancelFlag) return;
          const active = group.filter(t => sumRemaining(t) > 0);
          if (active.length === 0) break;

          try {
            const prompt = buildAIPromptForBatch(active, false, draft.allowedTypes);
            const rawList = await fetchPromptWithKeyRotation(prompt, draft.model, {
              useGoogleSearch: false,
              temperature: 1.0,
              checkCancel: true
            });
            acceptBatchForGroup(rawList, active, draft);
          } catch (err) {
            if (isFatal(err)) {
              if (err.message === "ALL_KEYS_EXHAUSTED") quotaExhausted = true;
              fatal = true;
            }
          }
        }

        if (!aiGenerationCancelFlag) {
          updateLoadingProgressUI(draft, false, false);
        }
      }

      if (aiGenerationCancelFlag) return;

      const totalMissing = draft.tasks.reduce((sum, t) => sum + sumRemaining(t), 0);

      if (totalMissing === 0) {
        finalizeAndLaunchAIDraft(draft, false);
      } else if (quotaExhausted) {
        updateLoadingProgressUI(draft, true, true);
      } else if (draft.collectedAll.length === 0) {
        finishPartialWithBank(true);
      } else {
        updateLoadingProgressUI(draft, true, false);
      }
    }

    function startAIQuiz(level, useGoogleSearch = false, customTopicIds = null, customTypes = null) {
      if (getGeminiKeys().length === 0) {
        const bankQs = buildQuizQuestionsFromBank(level, customTopicIds, customTypes);
        initQuizSession(bankQs, false, DEFAULT_SOURCE, false);
        return;
      }
      const draft = createFreshAIDraft(level, useGoogleSearch, customTopicIds, customTypes);
      runAIDraftGeneration(draft);
    }

    function retryPartialAIQuiz() {
      if (!partialAIDraft) {
        showLevelSelect();
        return;
      }
      if (getGeminiKeys().length === 0) {
        alert("Chưa có API key nào. Bạn có thể bấm 'Bù bằng ngân hàng & làm ngay' hoặc thêm key ở Cài đặt.");
        return;
      }
      runAIDraftGeneration(partialAIDraft);
    }

    function cancelAIGeneration() {
      aiGenerationCancelFlag = true;
      if (partialAIDraft && partialAIDraft.collectedAll.length === 0) {
        partialAIDraft = null;
      }
      showLevelSelect();
    }

    // =========================================================
    // 8B. NGUỒN ĐỀ "📋 DÁN BÀI TẬP CỦA TÔI"
    // =========================================================
    function setPasteStatus(type, msg) {
      const el = document.getElementById("paste-status");
      if (!msg) {
        el.classList.add("hidden");
        return;
      }
      el.className = "status-banner " + type;
      el.textContent = msg;
      el.classList.remove("hidden");
    }

    function clearPastedPanel() {
      document.getElementById("paste-exercise-input").value = "";
      parsedPastedQuestions = [];
      setPasteStatus("", "");
      document.getElementById("paste-result-box").classList.add("hidden");
    }

    function buildConvertPastedPrompt(pastedText) {
      const topicBulletList = TOPICS.map(t => {
        const notes = t.aiNotes ? ` — ${t.aiNotes}` : "";
        return `- "${t.id}" (${t.name})${notes}`;
      }).join("\n");
      const allowedTopicIdsStr = TOPICS.map(t => t.id).join(" | ");

      return `Bạn là giáo viên tiếng Anh chuyên dạy người Việt mới học lại ngữ pháp cơ bản.
Người dùng vừa dán một đoạn bài tập tiếng Anh dưới đây (có thể là điền từ, chia động từ, trắc nghiệm hoặc câu luyện tập).
Hãy chuyển TẤT CẢ các câu bài tập hợp lệ trong đoạn văn thành câu trắc nghiệm A–D đúng định dạng JSON, đồng thời tự phân loại mỗi câu vào đúng 1 trong ${TOPICS.length} chủ đề sau:
${topicBulletList}
(Nếu một câu hơi giao thoa, hãy chọn chủ đề gần nhất trong ${TOPICS.length} id trên.)

CHỈ trả về một mảng JSON hợp lệ (không kèm markdown hay lời dẫn). Mỗi phần tử có cấu trúc:
{
  "topic": "${allowedTopicIdsStr}",
  "level": "basic | medium | hard",
  "q": "câu tiếng Anh có chỗ trống _____ (đúng 5 dấu gạch dưới) hoặc câu hỏi trực tiếp",
  "translation": "dịch nghĩa tiếng Việt của câu hoàn chỉnh",
  "options": ["4 đáp án khác nhau"],
  "ans": 0,
  "hint": "gợi ý tiếng Việt ngắn gọn, không lộ đáp án",
  "exp": "giải thích tiếng Việt vì sao đúng, ngắn gọn, dễ hiểu",
  "wrongExp": ["lý do đáp án 0 sai (để chuỗi rỗng \"\" nếu là đáp án đúng)", "...", "...", "..."]
}

QUY TẮC:
- Giữ nguyên ý nghĩa và nội dung câu gốc người dùng dán; nếu câu gốc chưa có 4 đáp án A–D thì tự tạo thêm 3 đáp án nhiễu chắc chắn sai.
- Mỗi câu CHỈ CÓ MỘT đáp án đúng duy nhất; 4 đáp án phải khác nhau hoàn toàn.
- Trường "ans" là số nguyên từ 0 đến 3; "wrongExp" có đúng 4 chuỗi (vị trí "ans" để "").

NỘI DUNG BÀI TẬP NGƯỜI DÙNG DÁN:
"""
${pastedText}
"""`;
    }

    async function convertPastedExercises() {
      const rawText = document.getElementById("paste-exercise-input").value.trim();
      const btn = document.getElementById("btn-convert-paste");
      const resultBox = document.getElementById("paste-result-box");

      if (!rawText) {
        setPasteStatus("err", "⚠️ Vui lòng dán nội dung bài tập vào ô văn bản trước.");
        return;
      }
      if (getGeminiKeys().length === 0) {
        setPasteStatus("err", "⚠️ Bạn cần nhập ít nhất 1 Gemini API key trong mục Cài đặt để chuyển đổi bài tập.");
        return;
      }

      const ok = await openConfirmModal({
        title: "🤖 Xác nhận chuyển đổi bài tập?",
        message: `Gửi đoạn bài tập bạn vừa dán lên Gemini (${getGeminiModel()}) để chuyển thành câu trắc nghiệm A–D?`,
        confirmText: "Chuyển đổi ngay"
      });
      if (!ok) return;

      btn.disabled = true;
      resultBox.classList.add("hidden");
      parsedPastedQuestions = [];
      setPasteStatus("info", "⏳ Gemini AI đang phân tích bài tập và chuyển sang trắc nghiệm A–D...");

      try {
        const model = getGeminiModel();
        const prompt = buildConvertPastedPrompt(rawText.slice(0, 14000));
        const rawList = await fetchPromptWithKeyRotation(prompt, model, {
          useGoogleSearch: false,
          temperature: 0.4,
          checkCancel: false
        });

        const seenNorm = new Set();
        const validConverted = [];

        for (const item of rawList) {
          if (!isValidAIQuestion(item, null, ["basic", "medium", "hard"])) continue;
          const norm = normalizeQuestion(item.q);
          if (!norm || seenNorm.has(norm)) continue;
          seenNorm.add(norm);

          const normalizedWrongExp = Array.isArray(item.wrongExp) && item.wrongExp.length === 4
            ? item.wrongExp.map((w, idx) => (idx === item.ans ? "" : (typeof w === "string" ? w.trim() : "")))
            : null;

          validConverted.push(cloneWithShuffledOptions({
            topic: item.topic,
            level: item.level,
            q: item.q.trim(),
            translation: item.translation.trim(),
            options: item.options.map(o => o.trim()),
            ans: item.ans,
            hint: item.hint.trim(),
            exp: item.exp.trim(),
            wrongExp: normalizedWrongExp
          }, false, false));
        }

        if (validConverted.length === 0) {
          setPasteStatus("err", "❌ Không trích xuất được câu hỏi hợp lệ nào từ nội dung bạn dán. Hãy thử dán rõ ràng từng câu hơn nhé.");
          return;
        }

        parsedPastedQuestions = validConverted;
        setPasteStatus("", "");

        // Hiển thị tóm tắt số câu đã chuyển đổi theo từng chủ đề
        const countsByTopic = {};
        TOPICS.forEach(t => { countsByTopic[t.id] = 0; });
        validConverted.forEach(q => {
          if (countsByTopic[q.topic] !== undefined) countsByTopic[q.topic]++;
        });

        document.getElementById("paste-result-title").textContent =
          `✅ Đã chuyển đổi thành công ${validConverted.length} câu trắc nghiệm!`;

        document.getElementById("paste-topic-pills").innerHTML = TOPICS
          .filter(t => countsByTopic[t.id] > 0)
          .map(t => `<span class="paste-topic-pill">${getTopicShortName(t)}: ${countsByTopic[t.id]} câu</span>`)
          .join("");

        const doNowCount = Math.min(validConverted.length, MAX_QUESTIONS);
        document.getElementById("btn-start-pasted-now").textContent =
          validConverted.length > MAX_QUESTIONS
            ? `📝 Làm ngay ${doNowCount} câu (lấy ngẫu nhiên từ ${validConverted.length} câu)`
            : `📝 Làm ngay ${validConverted.length} câu này`;

        // Ô chọn mục tiêu: chỉ gồm các mốc 10/20/30/40/50 lớn hơn số câu đã dán
        const topUpWrap = document.getElementById("paste-topup-wrap");
        const targetSelect = document.getElementById("paste-target-select");
        const targetOptions = QUESTION_COUNT_OPTIONS.filter(n => n > validConverted.length);
        if (targetOptions.length > 0) {
          targetSelect.innerHTML = targetOptions.map(n => `<option value="${n}">${n} câu</option>`).join("");
          targetSelect.value = String(targetOptions.includes(DEFAULT_QUESTION_COUNT) ? DEFAULT_QUESTION_COUNT : targetOptions[targetOptions.length - 1]);
          updatePasteTopUpLabel();
          topUpWrap.classList.remove("hidden");
        } else {
          topUpWrap.classList.add("hidden");
        }

        resultBox.classList.remove("hidden");
      } catch (err) {
        if (err.message === "ALL_KEYS_EXHAUSTED") {
          setPasteStatus("err", "⚠️ Hết quota");
        } else {
          setPasteStatus("err", "❌ Có lỗi khi gọi Gemini chuyển đổi bài tập. Vui lòng thử lại sau giây lát.");
        }
      } finally {
        btn.disabled = false;
      }
    }

    function updatePasteTopUpLabel() {
      const targetSelect = document.getElementById("paste-target-select");
      const btnTopUp = document.getElementById("btn-topup-pasted");
      const target = Number(targetSelect.value) || DEFAULT_QUESTION_COUNT;
      const need = Math.max(0, target - parsedPastedQuestions.length);
      btnTopUp.textContent = `✨ AI bổ sung thêm ${need} câu cho đủ ${target} câu`;
    }

    async function startPastedQuizNow() {
      if (parsedPastedQuestions.length === 0) return;
      const doCount = Math.min(parsedPastedQuestions.length, MAX_QUESTIONS);
      const ok = await openConfirmModal({
        title: "📝 Bắt đầu làm bài tập đã dán?",
        message: `Tạo đề gồm ${doCount} câu trắc nghiệm từ bài tập bạn đã dán và bắt đầu làm ngay?`,
        confirmText: "Bắt đầu làm"
      });
      if (!ok) return;
      currentLevel = "custom";
      const model = getGeminiModel();
      // Nếu dán nhiều hơn 50 câu thì lấy ngẫu nhiên đúng 50 câu
      const picked = parsedPastedQuestions.length > MAX_QUESTIONS
        ? shuffle(parsedPastedQuestions).slice(0, MAX_QUESTIONS)
        : parsedPastedQuestions;
      const qs = picked.map(q => cloneWithShuffledOptions(q, false, true));
      initQuizSession(qs, false, `Bài tập đã dán (${model})`, false);
    }

    async function topUpPastedQuiz() {
      if (parsedPastedQuestions.length === 0) return;

      const targetSelect = document.getElementById("paste-target-select");
      const target = Number(targetSelect.value) || DEFAULT_QUESTION_COUNT;

      if (parsedPastedQuestions.length >= target) {
        startPastedQuizNow();
        return;
      }

      const needMoreCheck = target - parsedPastedQuestions.length;
      const ok = await openConfirmModal({
        title: "✨ Xác nhận AI bổ sung câu hỏi?",
        message: `Giữ ${parsedPastedQuestions.length} câu đã dán và gọi Gemini AI tạo thêm ${needMoreCheck} câu cho đủ ${target} câu?`,
        confirmText: "Xác nhận tạo"
      });
      if (!ok) return;

      const existing = parsedPastedQuestions.map(q => cloneWithShuffledOptions(q, false, true));
      const needMore = target - existing.length;

      // Đếm số câu hiện có của từng chủ đề để ưu tiên bổ sung cho các chủ đề ít câu hơn
      const counts = {};
      TOPICS.forEach(t => { counts[t.id] = 0; });
      existing.forEach(q => {
        if (counts[q.topic] !== undefined) counts[q.topic]++;
      });

      const addByTopic = {};
      TOPICS.forEach(t => { addByTopic[t.id] = 0; });
      for (let i = 0; i < needMore; i++) {
        // Chọn chủ đề đang có tổng (hiện có + sẽ thêm) ít nhất
        const sortedIds = shuffle(TOPICS.map(t => t.id)).sort(
          (a, b) => (counts[a] + addByTopic[a]) - (counts[b] + addByTopic[b])
        );
        addByTopic[sortedIds[0]]++;
      }

      const seenNorm = new Set(existing.map(q => normalizeQuestion(q.q)));
      const levelsCycle = ["basic", "medium", "hard"];
      let lvPtr = 0;

      const tasks = TOPICS.map(t => {
        const addCount = addByTopic[t.id];
        const remaining = { basic: 0, medium: 0, hard: 0 };
        for (let k = 0; k < addCount; k++) {
          const lv = levelsCycle[lvPtr % 3];
          lvPtr++;
          remaining[lv]++;
        }
        return {
          topicId: t.id,
          remaining,
          total: counts[t.id] + addCount
        };
      });

      const model = getGeminiModel();
      currentLevel = "custom";
      currentQuestionCount = target;
      const draft = {
        level: "custom",
        model,
        useGoogleSearch: false,
        searchSucceededCount: 0,
        customSourceLabel: `Bài tập đã dán + AI (${model})`,
        targetTotal: target,
        tasks,
        collectedAll: existing,
        seenGlobalNorm: seenNorm,
        recentNorm: getRecentNormalizedQuestions()
      };

      runAIDraftGeneration(draft);
    }

    // =========================================================
    // 8C. NGUỒN ĐỀ "⚡ DÁN JSON (0 TỐN API)"
    // =========================================================
    function setJsonPasteStatus(type, msg) {
      const el = document.getElementById("json-paste-status");
      if (!msg) {
        el.classList.add("hidden");
        return;
      }
      el.className = "status-banner " + type;
      el.textContent = msg;
      el.classList.remove("hidden");
    }

    function clearJsonPastePanel() {
      const area = document.getElementById("json-paste-input");
      area.value = "";
      area.classList.add("blurred-paste");
      const btn = document.getElementById("btn-toggle-json-blur");
      if (btn) btn.textContent = "👁️ Hiện nội dung";
      parsedJsonQuestions = [];
      setJsonPasteStatus("", "");
      document.getElementById("json-paste-result-box").classList.add("hidden");
    }

    function toggleJsonPromptTopic(topicId) {
      if (selectedJsonPromptTopics.includes(topicId)) {
        selectedJsonPromptTopics = selectedJsonPromptTopics.filter(id => id !== topicId);
      } else {
        selectedJsonPromptTopics = [...selectedJsonPromptTopics, topicId];
      }
      renderJsonTopicPicker();
      refreshJsonPromptPreview();
    }

    function setAllJsonTopics(selectAll) {
      selectedJsonPromptTopics = selectAll ? TOPICS.map(t => t.id) : [];
      renderJsonTopicPicker();
      refreshJsonPromptPreview();
    }

    function renderJsonTopicPicker() {
      const pickerEl = document.getElementById("json-topic-picker");
      if (!pickerEl) return;
      selectedJsonPromptTopics = selectedJsonPromptTopics.filter(id => Boolean(TOPIC_MAP[id]));
      const countEl = document.getElementById("json-topic-selected-count");
      if (countEl) countEl.textContent = String(selectedJsonPromptTopics.length);

      pickerEl.innerHTML = TOPICS.map(t => {
        const checked = selectedJsonPromptTopics.includes(t.id);
        return `
          <label class="topic-check-item ${checked ? "checked" : ""}">
            <input type="checkbox" ${checked ? "checked" : ""} onchange="toggleJsonPromptTopic('${t.id}')" />
            <span>${escapeHtml(getTopicShortName(t))}</span>
          </label>
        `;
      }).join("");
    }

    function toggleJsonPromptType(typeId) {
      if (selectedJsonPromptTypes.includes(typeId)) {
        selectedJsonPromptTypes = selectedJsonPromptTypes.filter(id => id !== typeId);
      } else {
        selectedJsonPromptTypes = [...selectedJsonPromptTypes, typeId];
      }
      renderJsonTypePicker();
      refreshJsonPromptPreview();
    }

    function setAllJsonTypes(selectAll) {
      selectedJsonPromptTypes = selectAll ? QUESTION_TYPES.map(t => t.id) : [];
      renderJsonTypePicker();
      refreshJsonPromptPreview();
    }

    function renderJsonTypePicker() {
      const pickerEl = document.getElementById("json-type-picker");
      if (!pickerEl) return;
      selectedJsonPromptTypes = selectedJsonPromptTypes.filter(id => Boolean(QUESTION_TYPE_MAP[id]));
      const countEl = document.getElementById("json-type-selected-count");
      if (countEl) countEl.textContent = String(selectedJsonPromptTypes.length);

      pickerEl.innerHTML = QUESTION_TYPES.map(qt => {
        const checked = selectedJsonPromptTypes.includes(qt.id);
        return `
          <label class="topic-check-item ${checked ? "checked" : ""}">
            <input type="checkbox" ${checked ? "checked" : ""} onchange="toggleJsonPromptType('${qt.id}')" />
            <span>${qt.icon} ${escapeHtml(qt.name)}</span>
          </label>
        `;
      }).join("");
    }

    function toggleJsonPromptPreview() {
      jsonPromptPreviewVisible = !jsonPromptPreviewVisible;
      const area = document.getElementById("json-prompt-preview");
      const btn = document.getElementById("btn-toggle-prompt-preview");
      if (area) area.classList.toggle("hidden", !jsonPromptPreviewVisible);
      if (btn) btn.textContent = jsonPromptPreviewVisible ? "🙈 Ẩn prompt" : "👁️ Hiện prompt";
    }

    function buildDirectJsonCopyPrompt(level, count, customTopicIds = null, customTypes = null) {
      const chosenIds = Array.isArray(customTopicIds)
        ? customTopicIds.filter(id => Boolean(TOPIC_MAP[id]))
        : [];
      const chosenTypes = Array.isArray(customTypes)
        ? customTypes.filter(id => Boolean(QUESTION_TYPE_MAP[id]))
        : [];
      if (chosenIds.length === 0) {
        return "⚠️ Vui lòng chọn ít nhất 1 chủ đề ở trên để tạo gợi ý prompt.";
      }
      if (chosenTypes.length === 0) {
        return "⚠️ Vui lòng chọn ít nhất 1 kiểu bài ở trên để tạo gợi ý prompt.";
      }

      const plan = buildQuotaPlan(level, count, chosenIds);
      const randomContext = pickRandom(AI_CONTEXT_THEMES);
      const randomContext2 = pickRandom(AI_CONTEXT_THEMES.filter(x => x !== randomContext));
      const randomSeed = Math.floor(100000 + Math.random() * 900000);

      const activeEntries = plan.filter(entry => entry.total > 0);
      const topicLines = activeEntries.map(entry => {
        const topicObj = TOPIC_MAP[entry.topicId];
        const parts = Object.entries(entry.levels)
          .filter(([, c]) => c > 0)
          .map(([lv, c]) => `${lv}: ${c}`);
        const notes = topicObj && topicObj.aiNotes ? `\n  → Phạm vi kiến thức: ${topicObj.aiNotes}` : "";
        return `- "${entry.topicId}" (${topicObj.name}): ${entry.total} câu (${parts.join(", ")})${notes}`;
      }).join("\n");

      const allowedTopicIdsStr = activeEntries.map(e => e.topicId).join(" | ");
      const typeNames = chosenTypes.map(id => `"${id}" (${QUESTION_TYPE_MAP[id].name})`).join(", ");

      return `Bạn là giáo viên tiếng Anh dạy người Việt học lại ngữ pháp cơ bản.
Hãy tạo ĐÚNG ${count} câu bài tập tiếng Anh theo danh sách ${activeEntries.length} chủ đề và phạm vi kiến thức sau (dùng chính xác topic id trong ngoặc kép):
${topicLines}

Kiểu bài cần tạo (${chosenTypes.length} kiểu, phân bổ đều giữa các kiểu): ${typeNames}.
Ngữ cảnh ưu tiên (kết hợp tự nhiên): ${randomContext} & ${randomContext2} (mã ngẫu nhiên #${randomSeed}).

QUAN TRỌNG VỀ ĐỊNH DẠNG (CHỐNG LỘ ĐÁP ÁN):
- CHỈ trả về một mảng JSON HỢP LỆ ĐƯỢC NÉN TRÊN DUY NHẤT 1 DÒNG (minified JSON, KHÔNG xuống dòng, KHÔNG thụt lề), đặt trong khối \`\`\`json ... \`\`\` để người học chỉ cần bấm nút Copy mà không lỡ mắt nhìn thấy đáp án. Không thêm lời dẫn bên ngoài.

CẤU TRÚC JSON THEO TỪNG KIỂU BÀI:
${buildTypeSchemaInstructions(chosenTypes)}

QUY TẮC BẮT BUỘC & ĐA DẠNG ĐỀ:
- CHỈ tạo câu thuộc đúng các chủ đề (${allowedTopicIdsStr}) và phạm vi kiến thức nêu trên.
- Đa dạng hóa chủ ngữ, tên người, nghề nghiệp và tình huống thực tế; TRÁNH lặp lại các mẫu khuôn sáo ("She goes to school every day", "I am a student"...).
- Giải thích ("exp") thật gần gũi, dễ hiểu, chỉ rõ từ khóa dấu hiệu trong câu.
- Với "mcq": CHỈ 1 đáp án đúng, 4 lựa chọn khác nhau hoàn toàn, "ans" từ 0-3, "wrongExp" đúng 4 chuỗi (vị trí "ans" để "").
- Với "fill": chỗ trống _____ rõ ràng, chỉ cần điền 1-3 từ, liệt kê cả dạng viết tắt và đầy đủ trong "answers" nếu có.
- Với "order": "words" gồm 5-10 từ/cụm ngắn ghép thành đúng chuỗi "answer" (giữ dấu câu ở từ cuối).
- Với "rewrite": "prompt" là câu gốc, "instruction" nêu rõ yêu cầu biến đổi, "answers" liệt kê các cách viết đúng tương đương.
- Độ khó: basic = câu ngắn 4–7 từ, 1 điểm ngữ pháp; medium = 7–12 từ, có dấu hiệu thì/phủ định/nghi vấn; hard = câu dài hơn, động từ bất quy tắc, danh từ không đếm được hoặc tình huống dễ nhầm.`;
    }

    function refreshJsonPromptPreview(showToastMsg = false) {
      const previewEl = document.getElementById("json-prompt-preview");
      if (!previewEl) return;
      const level = document.getElementById("json-prompt-level")?.value || "all";
      const count = Number(document.getElementById("json-prompt-count")?.value) || 30;
      previewEl.value = buildDirectJsonCopyPrompt(level, count, selectedJsonPromptTopics, selectedJsonPromptTypes);
      if (showToastMsg && selectedJsonPromptTopics.length > 0 && selectedJsonPromptTypes.length > 0) {
        showToast("🔄 Đã đổi ngữ cảnh ngẫu nhiên cho prompt!", "info", 2500);
      }
    }

    async function copyJsonPromptTemplate() {
      if (selectedJsonPromptTopics.length === 0) {
        setJsonPasteStatus("err", "⚠️ Vui lòng chọn ít nhất 1 chủ đề trước khi chép prompt.");
        return;
      }
      if (selectedJsonPromptTypes.length === 0) {
        setJsonPasteStatus("err", "⚠️ Vui lòng chọn ít nhất 1 kiểu bài trước khi chép prompt.");
        return;
      }
      const level = document.getElementById("json-prompt-level").value || "all";
      const count = Number(document.getElementById("json-prompt-count").value) || 30;
      const previewEl = document.getElementById("json-prompt-preview");
      const promptText = (previewEl && previewEl.value.trim() && !previewEl.value.startsWith("⚠️"))
        ? previewEl.value
        : buildDirectJsonCopyPrompt(level, count, selectedJsonPromptTopics, selectedJsonPromptTypes);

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
        try {
          copied = document.execCommand("copy");
        } catch (_) {
          copied = false;
        }
        document.body.removeChild(temp);
      }

      if (copied) {
        const lvText = LEVEL_LABELS[level]?.text || level;
        showToast(`📋 Đã chép prompt (${lvText} • ${selectedJsonPromptTopics.length} chủ đề • ${selectedJsonPromptTypes.length} kiểu bài • ${count} câu)!`, "info");
        setJsonPasteStatus("ok", `✅ Đã chép prompt (${lvText} • ${selectedJsonPromptTopics.length} chủ đề • ${selectedJsonPromptTypes.length} kiểu bài • ${count} câu). Dán sang AI chat rồi copy JSON trả về vào ô dưới.`);
      } else {
        setJsonPasteStatus("err", "⚠️ Trình duyệt chặn tự động chép. Bạn có thể bôi đen trực tiếp trong ô Gợi ý prompt phía trên để copy.");
      }
    }

    function extractJsonArrayFromRawText(rawText) {
      const text = String(rawText || "").trim();
      if (!text) throw new Error("EMPTY_TEXT");

      const cleaned = text
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();

      try {
        const parsed = JSON.parse(cleaned);
        if (Array.isArray(parsed)) return parsed;
        if (parsed && Array.isArray(parsed.questions)) return parsed.questions;
      } catch (_) {}

      const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
      if (fenceMatch && fenceMatch[1]) {
        try {
          const parsedFence = JSON.parse(fenceMatch[1].trim());
          if (Array.isArray(parsedFence)) return parsedFence;
          if (parsedFence && Array.isArray(parsedFence.questions)) return parsedFence.questions;
        } catch (_) {}
      }

      const firstBracket = text.indexOf("[");
      const lastBracket = text.lastIndexOf("]");
      if (firstBracket !== -1 && lastBracket > firstBracket) {
        const sliced = text.slice(firstBracket, lastBracket + 1);
        const parsedSlice = JSON.parse(sliced);
        if (Array.isArray(parsedSlice)) return parsedSlice;
      }

      throw new Error("INVALID_JSON");
    }

    function toggleJsonPasteBlur() {
      const area = document.getElementById("json-paste-input");
      const btn = document.getElementById("btn-toggle-json-blur");
      if (!area || !btn) return;
      const isBlurred = area.classList.toggle("blurred-paste");
      btn.textContent = isBlurred ? "👁️ Hiện nội dung" : "🙈 Che nội dung";
    }

    function triggerJsonFileUpload() {
      const input = document.getElementById("json-file-upload-input");
      if (!input) return;
      input.value = "";
      input.click();
    }

    function tryDecodeBase64Utf8(str) {
      const compact = String(str || "").replace(/\s+/g, "");
      if (!compact || compact.length < 16 || !/^[A-Za-z0-9+/=]+$/.test(compact)) return null;
      try {
        const binary = atob(compact);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch (_) {
        return null;
      }
    }

    function handleJsonFileUpload(event) {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      if (file.size > MAX_UPLOAD_BYTES) {
        setJsonPasteStatus("err", "⚠️ File quá lớn (tối đa 2MB). Vui lòng chọn file JSON nhỏ hơn.");
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const area = document.getElementById("json-paste-input");
        area.value = String(reader.result || "");
        area.classList.add("blurred-paste");
        const btn = document.getElementById("btn-toggle-json-blur");
        if (btn) btn.textContent = "👁️ Hiện nội dung";
        parseDirectJsonExercises();
      };
      reader.readAsText(file, "UTF-8");
    }

    function parseDirectJsonExercises() {
      const rawText = document.getElementById("json-paste-input").value.trim();
      const resultBox = document.getElementById("json-paste-result-box");
      resultBox.classList.add("hidden");
      parsedJsonQuestions = [];

      if (!rawText) {
        setJsonPasteStatus("err", "⚠️ Vui lòng dán đoạn JSON (hoặc tải file đề) trước khi duyệt.");
        return;
      }

      let rawList = null;
      try {
        rawList = extractJsonArrayFromRawText(rawText);
      } catch (_) {
        // Thử giải mã Base64 UTF-8 (hỗ trợ file .egb mã hóa)
        const decoded = tryDecodeBase64Utf8(rawText);
        if (decoded) {
          try {
            rawList = extractJsonArrayFromRawText(decoded);
          } catch (_) {}
        }
      }

      if (!Array.isArray(rawList)) {
        setJsonPasteStatus("err", "❌ Không duyệt được đề: không tìm thấy mảng JSON hợp lệ. Hãy kiểm tra xem bạn đã copy đủ từ dấu [ đến dấu ] chưa.");
        return;
      }

      const seenNorm = new Set();
      const validList = [];
      let invalidFormatCount = 0;
      let dupInBatchCount = 0;
      let unknownTopicCount = 0;
      const unknownTopicIds = new Set();

      for (const raw of rawList) {
        const res = validateAndNormalizeQuestion(raw, {
          allowedLevels: ["basic", "medium", "hard"],
          allowedTypes: ["mcq", "fill", "order", "rewrite"],
          allowMissingTranslation: true
        });
        if (!res.ok) {
          if (res.reason === "unknown_topic") {
            unknownTopicCount++;
            if (res.unknownTopic) unknownTopicIds.add(res.unknownTopic);
          } else {
            invalidFormatCount++;
          }
          continue;
        }
        const qObj = res.question;
        const norm = normalizeQuestion(`${qObj.type}|${qObj.q}|${qObj.prompt || qObj.answer || ""}`);
        if (!norm || seenNorm.has(norm)) { dupInBatchCount++; continue; }
        seenNorm.add(norm);
        validList.push(cloneWithShuffledOptions(qObj, false, false));
      }

      if (validList.length === 0) {
        const extraMsg = unknownTopicIds.size > 0
          ? ` (Các mã chủ đề chưa có trên web: ${[...unknownTopicIds].join(", ")} — hãy thêm chủ đề đó trong mục Ôn kiến thức trước.)`
          : "";
        setJsonPasteStatus("err", `❌ Đề không đạt duyệt (0/${rawList.length} câu hợp lệ).${extraMsg}`);
        return;
      }

      parsedJsonQuestions = validList;
      setJsonPasteStatus("", "");

      // Lưu câu mới hợp lệ vào Ngân hàng câu hỏi nếu ô tick đang bật
      const shouldSaveBank = Boolean(document.getElementById("chk-save-to-bank")?.checked);
      let bankResult = null;
      if (shouldSaveBank) {
        bankResult = addQuestionsToCustomBank(validList);
      }

      const countsByTopic = {};
      TOPICS.forEach(t => { countsByTopic[t.id] = 0; });
      validList.forEach(q => {
        if (countsByTopic[q.topic] !== undefined) countsByTopic[q.topic]++;
      });

      document.getElementById("json-paste-result-title").textContent =
        `✅ Đã duyệt đề: ${validList.length}/${rawList.length} câu hợp lệ, sẵn sàng làm bài!`;

      const auditItems = [
        `<li>✔️ <strong>${validList.length} câu</strong> đạt chuẩn định dạng và sẵn sàng làm bài.</li>`
      ];
      if (invalidFormatCount > 0) {
        auditItems.push(`<li>⚠️ Loại <strong>${invalidFormatCount} câu</strong> do sai định dạng (thiếu chỗ trống/đáp án/chỉ mục).</li>`);
      }
      if (dupInBatchCount > 0) {
        auditItems.push(`<li>🔁 Bỏ qua <strong>${dupInBatchCount} câu</strong> bị trùng lặp ngay trong đề.</li>`);
      }
      if (unknownTopicCount > 0) {
        auditItems.push(`<li>🚫 Loại <strong>${unknownTopicCount} câu</strong> vì mã chủ đề chưa tồn tại trên web (${escapeHtml([...unknownTopicIds].join(", "))}).</li>`);
      }
      if (bankResult) {
        auditItems.push(`<li>💾 Ngân hàng đề: đã lưu thêm <strong>${bankResult.added} câu mới</strong>${bankResult.skippedDup > 0 ? `, bỏ qua <strong>${bankResult.skippedDup} câu trùng</strong>` : ""} (tổng ngân hàng hiện có <strong>${QUESTION_BANK.length} câu</strong>).</li>`);
      }
      document.getElementById("json-audit-list").innerHTML = auditItems.join("");

      document.getElementById("json-paste-topic-pills").innerHTML = TOPICS
        .filter(t => countsByTopic[t.id] > 0)
        .map(t => `<span class="paste-topic-pill">${getTopicShortName(t)}: ${countsByTopic[t.id]} câu</span>`)
        .join("");

      document.getElementById("btn-start-json-now").textContent =
        `📝 Bắt đầu làm ${validList.length} câu này (0 tốn API)`;

      resultBox.classList.remove("hidden");
    }

    async function startDirectJsonQuizNow() {
      if (parsedJsonQuestions.length === 0) return;
      const ok = await openConfirmModal({
        title: "📝 Xác nhận bắt đầu làm bài?",
        message: `Tạo bài kiểm tra gồm ${parsedJsonQuestions.length} câu đã duyệt từ JSON (0 tốn API) và bắt đầu làm ngay?`,
        confirmText: "Bắt đầu làm"
      });
      if (!ok) return;
      currentLevel = "json_import";
      const hasMultipleLevels = new Set(parsedJsonQuestions.map(q => q.level)).size > 1;
      let ordered;
      if (hasMultipleLevels) {
        const b = shuffle(parsedJsonQuestions.filter(q => q.level === "basic"));
        const m = shuffle(parsedJsonQuestions.filter(q => q.level === "medium"));
        const h = shuffle(parsedJsonQuestions.filter(q => q.level === "hard"));
        ordered = [...b, ...m, ...h];
      } else {
        ordered = shuffle(parsedJsonQuestions);
      }
      const qs = ordered.map(q => cloneWithShuffledOptions(q, false, false));
      initQuizSession(qs, false, "Dán JSON (0 tốn API)", false);
    }

    function initQuizSession(questions, wrongOnly = false, source = DEFAULT_SOURCE, fallbackUsed = false, customTypes = null) {
      isWrongOnlyMode = wrongOnly;
      isResumedFromInProgress = false;
      currentQuizSource = source;
      usedAIFallback = fallbackUsed;
      currentCustomTypesMap = {};
      if (Array.isArray(customTypes)) {
        customTypes.forEach(ct => {
          if (ct && ct.id) currentCustomTypesMap[String(ct.id).toLowerCase()] = ct;
        });
      } else if (customTypes && typeof customTypes === "object") {
        currentCustomTypesMap = { ...customTypes };
      }
      quizQuestions = questions;
      currentIndex = 0;
      score = 0;
      answered = false;
      wrongAnswers = [];

      topicStats = {};
      TOPICS.forEach(t => {
        topicStats[t.id] = { total: 0, correct: 0, wrong: 0 };
      });

      document.getElementById("ai-fallback-banner").classList.toggle("hidden", !usedAIFallback);

      updateLiveStats();
      switchView("quiz");
      renderQuestion();
    }

    function startQuiz(level, customTopicIds = null, customTypes = null) {
      currentLevel = level;
      const topicsToUse = Array.isArray(customTopicIds) && customTopicIds.length > 0
        ? customTopicIds
        : selectedQuizTopics;
      const typesToUse = Array.isArray(customTypes) && customTypes.length > 0
        ? customTypes
        : selectedQuizTypes;
      currentSessionTopics = [...topicsToUse];
      currentSessionTypes = [...typesToUse];

      if (selectedQuizSource === "ai" && getGeminiKeys().length > 0) {
        startAIQuiz(level, false, topicsToUse, typesToUse);
      } else if (selectedQuizSource === "ai_search" && getGeminiKeys().length > 0) {
        startAIQuiz(level, true, topicsToUse, typesToUse);
      } else {
        const built = buildQuizQuestionsFromBank(level, topicsToUse, typesToUse);
        initQuizSession(built, false, DEFAULT_SOURCE, false);
      }
    }

    function retryQuiz() {
      if (currentLevel === "custom" || currentLevel === "json_import") {
        const cloned = quizQuestions.map(q => cloneWithShuffledOptions(q, false, false));
        initQuizSession(cloned, false, currentQuizSource, false);
        return;
      }
      if (!isWrongOnlyMode && QUESTION_COUNT_OPTIONS.includes(quizQuestions.length)) {
        currentQuestionCount = quizQuestions.length;
      }
      startQuiz(currentLevel, currentSessionTopics, currentSessionTypes);
    }

    function startWrongOnlyQuiz() {
      if (wrongAnswers.length === 0) return;
      const retryList = shuffle(wrongAnswers).map(w =>
        cloneWithShuffledOptions(w.item, true, false)
      );
      initQuizSession(retryList, true, currentQuizSource, false);
    }

    // Lưu tiến độ đang làm dở & thoát về trang chủ
    function saveProgressAndExit() {
      if (currentView !== "quiz" || quizQuestions.length === 0) return;

      let nextIndex = currentIndex;
      if (answered && currentIndex < quizQuestions.length - 1) {
        nextIndex = currentIndex + 1;
      }

      const payload = {
        level: currentLevel,
        isWrongOnly: isWrongOnlyMode,
        source: currentQuizSource,
        usedAIFallback: usedAIFallback,
        questions: quizQuestions,
        currentIndex: nextIndex,
        answeredAtSave: answered && currentIndex === quizQuestions.length - 1,
        score,
        topicStats,
        wrongAnswers,
        savedAt: new Date().toISOString()
      };

      setInProgressQuiz(payload);
      isResumedFromInProgress = false;
      alert("Đã lưu tiến độ! Bạn có thể bấm '▶️ Làm tiếp bài đang dở' ở trang chủ bất cứ lúc nào.");
      goHome();
    }

    function resumeInProgressQuiz() {
      const saved = getInProgressQuiz();
      if (!saved || !Array.isArray(saved.questions) || saved.questions.length === 0) {
        alert("Không tìm thấy bài đang làm dở.");
        updateHomeWidgets();
        return;
      }

      currentLevel = saved.level || "basic";
      isWrongOnlyMode = Boolean(saved.isWrongOnly);
      isResumedFromInProgress = true;
      currentQuizSource = saved.source || DEFAULT_SOURCE;
      usedAIFallback = Boolean(saved.usedAIFallback);
      quizQuestions = saved.questions;
      currentIndex = Math.min(saved.currentIndex || 0, quizQuestions.length - 1);
      score = saved.score || 0;
      topicStats = saved.topicStats || {};
      TOPICS.forEach(t => {
        if (!topicStats[t.id]) topicStats[t.id] = { total: 0, correct: 0, wrong: 0 };
      });
      wrongAnswers = Array.isArray(saved.wrongAnswers) ? saved.wrongAnswers : [];
      answered = false;

      document.getElementById("ai-fallback-banner").classList.toggle("hidden", !usedAIFallback);

      updateLiveStats();
      switchView("quiz");
      renderQuestion();

      if (saved.answeredAtSave) {
        showResults();
      }
    }

    // =========================================================
    // 9. PHÁT ÂM TIẾNG ANH (WEB SPEECH API)
    // =========================================================
    function speakText(text) {
      if (!speechSupported) return;
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = "en-US";
      utter.rate = speechRate;
      window.speechSynthesis.speak(utter);
    }

    function speakQuestion() {
      const item = quizQuestions[currentIndex];
      if (!item) return;
      const qt = getQuestionType(item);
      if (qt === "rewrite") {
        speakText(item.prompt || item.q);
      } else if (qt === "order") {
        speakText((item.words || []).join(", "));
      } else {
        const textToRead = String(item.q || "").replace(/_{2,}/g, "blank");
        speakText(textToRead);
      }
    }

    function speakFullSentence() {
      const item = quizQuestions[currentIndex];
      if (!item) return;
      const qt = getQuestionType(item);
      if (qt === "mcq") {
        const correctWord = item.options[item.ans];
        const fullSentence = item.q.includes("_")
          ? item.q.replace(/_{2,}/g, correctWord)
          : `${item.q} ${correctWord}`;
        speakText(fullSentence);
      } else if (qt === "fill") {
        const ansWord = (item.answers && item.answers[0]) || "";
        const fullSentence = item.q.includes("_")
          ? item.q.replace(/_{2,}/g, ansWord)
          : `${item.q} ${ansWord}`;
        speakText(fullSentence);
      } else if (qt === "order") {
        speakText(item.answer || (item.answers && item.answers[0]) || "");
      } else if (qt === "rewrite") {
        speakText((item.answers && item.answers[0]) || "");
      }
    }

    function toggleSpeechRate() {
      speechRate = speechRate === 1.0 ? 0.7 : 1.0;
      document.getElementById("btn-speed").textContent = `Tốc độ: ${speechRate === 1.0 ? "1x" : "0.7x"}`;
    }

    // =========================================================
    // 10. HIỂN THỊ CÂU HỎI & CHẤM ĐÁP ÁN
    // =========================================================
    function triggerStatBump(elId) {
      const el = document.getElementById(elId);
      if (!el) return;
      el.classList.remove("bump");
      void el.offsetWidth;
      el.classList.add("bump");
    }

    function updateLiveStats(animateBump = false) {
      // Sao theo tỉ lệ đúng: tối đa 5 sao, đề ngắn cũng có đủ thang sao
      const totalQs = quizQuestions.length || 0;
      const stars = totalQs > 0 ? Math.floor((score * 5) / totalQs) : 0;
      const correctEl = document.getElementById("live-correct");
      const starsEl = document.getElementById("live-stars");
      const prevStarsText = starsEl.textContent;
      correctEl.textContent = `✅ ${score} đúng`;
      starsEl.textContent = `⭐ ${stars} sao`;
      if (animateBump) {
        triggerStatBump("live-correct");
        if (starsEl.textContent !== prevStarsText) {
          triggerStatBump("live-stars");
        }
      }
    }

    function renderQuestion() {
      stopSpeech();
      answered = false;
      currentOrderPickedIndices = [];
      const item = quizQuestions[currentIndex];
      const total = quizQuestions.length;
      const letters = ["A", "B", "C", "D", "E", "F"];
      const qType = getQuestionType(item);
      const effMode = getEffectiveRenderMode(item);
      const typeMeta = getQuestionTypeMeta(item);

      document.getElementById("quiz-progress-text").textContent =
        `Câu ${currentIndex + 1} / ${total}`;

      const lv = LEVEL_LABELS[item.level] || LEVEL_LABELS.basic;
      const lvBadge = document.getElementById("quiz-level-badge");
      lvBadge.textContent = lv.text;
      lvBadge.className = "level-tag " + lv.cls;

      const typeBadge = document.getElementById("quiz-type-badge");
      if (typeBadge) {
        typeBadge.textContent = `${typeMeta.icon} ${typeMeta.name}`;
      }

      const revBadge = document.getElementById("quiz-review-badge");
      revBadge.classList.toggle("hidden", !item.isReview);

      const topicLbl = document.getElementById("quiz-topic-label");
      if (topicLbl) topicLbl.textContent = "";

      const percent = (currentIndex / total) * 100;
      document.getElementById("quiz-progress-bar").style.width = percent + "%";

      document.getElementById("question-text").textContent = item.q;

      const audioControls = document.getElementById("audio-controls");
      audioControls.classList.toggle("hidden", !speechSupported || qType === "order");

      const qStage = document.getElementById("quiz-question-stage");
      if (qStage) {
        qStage.classList.remove("q-enter");
        void qStage.offsetWidth;
        qStage.classList.add("q-enter");
      }

      const optionsEl = document.getElementById("options-list");
      const interactiveEl = document.getElementById("interactive-answer-area");

      if (effMode === "mcq" || effMode === "choice") {
        optionsEl.classList.remove("hidden");
        interactiveEl.classList.add("hidden");
        interactiveEl.innerHTML = "";
        optionsEl.innerHTML = item.options.map((opt, idx) => `
          <button class="option-btn" onclick="selectOption(${idx})">
            <span class="option-letter">${letters[idx]}</span>
            <span>${escapeHtml(opt)}</span>
          </button>
        `).join("");
      } else if (effMode === "fill" || effMode === "input") {
        optionsEl.classList.add("hidden");
        optionsEl.innerHTML = "";
        interactiveEl.classList.remove("hidden");
        interactiveEl.innerHTML = `
          <div class="fill-input-row">
            <input
              type="text"
              id="fill-answer-input"
              class="form-input"
              placeholder="Nhập từ cần điền vào chỗ trống..."
              maxlength="120"
              autocomplete="off"
              onkeydown="if(event.key==='Enter'){ event.preventDefault(); submitFillAnswer(); }"
            />
            <button id="btn-submit-fill" type="button" class="btn btn-primary" onclick="submitFillAnswer()">✅ Kiểm tra</button>
          </div>
        `;
        setTimeout(() => document.getElementById("fill-answer-input")?.focus(), 60);
      } else if (qType === "order") {
        optionsEl.classList.add("hidden");
        optionsEl.innerHTML = "";
        interactiveEl.classList.remove("hidden");
        interactiveEl.innerHTML = `
          <div class="order-zone-label">📝 Câu bạn đang ghép (bấm vào từ để gỡ ra):</div>
          <div id="order-answer-zone" class="order-answer-zone"></div>
          <div class="order-zone-label">🧩 Chọn từng thẻ từ bên dưới:</div>
          <div id="order-bank-zone" class="order-bank-zone"></div>
          <div class="order-actions">
            <button id="btn-submit-order" type="button" class="btn btn-primary btn-sm" onclick="submitOrderAnswer()" disabled>✅ Kiểm tra câu</button>
            <button id="btn-reset-order" type="button" class="btn btn-outline btn-sm" onclick="resetOrderSelection()">↺ Xếp lại</button>
          </div>
        `;
        renderOrderZones();
      } else if (qType === "rewrite") {
        optionsEl.classList.add("hidden");
        optionsEl.innerHTML = "";
        interactiveEl.classList.remove("hidden");
        interactiveEl.innerHTML = `
          <div class="rewrite-prompt-box">
            <div><strong>Câu gốc:</strong> ${escapeHtml(item.prompt || "")}</div>
            ${item.instruction ? `<div class="rewrite-instruction-tag">🎯 ${escapeHtml(item.instruction)}</div>` : ""}
          </div>
          <div class="fill-input-row">
            <input
              type="text"
              id="rewrite-answer-input"
              class="form-input"
              placeholder="Nhập câu viết lại hoàn chỉnh..."
              maxlength="300"
              autocomplete="off"
              onkeydown="if(event.key==='Enter'){ event.preventDefault(); submitRewriteAnswer(); }"
            />
            <button id="btn-submit-rewrite" type="button" class="btn btn-primary" onclick="submitRewriteAnswer()">✅ Kiểm tra</button>
          </div>
        `;
        setTimeout(() => document.getElementById("rewrite-answer-input")?.focus(), 60);
      }

      const hintBox = document.getElementById("hint-box");
      hintBox.classList.add("hidden");
      hintBox.textContent = "💡 Gợi ý: " + item.hint;

      const expBox = document.getElementById("explanation-box");
      expBox.classList.add("hidden");
      expBox.className = "explanation-box hidden";
      expBox.innerHTML = "";

      const btnHint = document.getElementById("btn-hint");
      btnHint.disabled = false;
      btnHint.classList.remove("hidden");

      document.getElementById("btn-speak-full").classList.add("hidden");

      const btnNext = document.getElementById("btn-next");
      btnNext.classList.add("hidden");
      btnNext.textContent = (currentIndex === total - 1)
        ? "Xem kết quả →"
        : "Câu tiếp theo →";
    }

    function renderOrderZones() {
      const item = quizQuestions[currentIndex];
      if (!item || getQuestionType(item) !== "order") return;
      const words = item.words || [];
      const ansZone = document.getElementById("order-answer-zone");
      const bankZone = document.getElementById("order-bank-zone");
      const submitBtn = document.getElementById("btn-submit-order");
      if (!ansZone || !bankZone) return;

      if (currentOrderPickedIndices.length === 0) {
        ansZone.innerHTML = `<span style="color:var(--muted); font-size:0.88rem;">Bấm vào các thẻ từ bên dưới để ghép câu...</span>`;
      } else {
        ansZone.innerHTML = currentOrderPickedIndices.map((wIdx, pos) => `
          <button type="button" class="word-chip placed" onclick="removeOrderWord(${pos})" ${answered ? "disabled" : ""}>
            ${escapeHtml(words[wIdx])}
          </button>
        `).join("");
      }

      bankZone.innerHTML = words.map((w, idx) => {
        if (currentOrderPickedIndices.includes(idx)) return "";
        return `
          <button type="button" class="word-chip" onclick="pickOrderWord(${idx})" ${answered ? "disabled" : ""}>
            ${escapeHtml(w)}
          </button>
        `;
      }).join("");

      if (submitBtn) {
        submitBtn.disabled = answered || currentOrderPickedIndices.length === 0;
      }
    }

    function pickOrderWord(wordIdx) {
      if (answered) return;
      if (!currentOrderPickedIndices.includes(wordIdx)) {
        currentOrderPickedIndices.push(wordIdx);
        renderOrderZones();
      }
    }

    function removeOrderWord(pos) {
      if (answered) return;
      currentOrderPickedIndices.splice(pos, 1);
      renderOrderZones();
    }

    function resetOrderSelection() {
      if (answered) return;
      currentOrderPickedIndices = [];
      renderOrderZones();
    }

    function toggleHint() {
      document.getElementById("hint-box").classList.remove("hidden");
    }

    function getWrongReasonForIndex(item, idx) {
      const arr = Array.isArray(item.wrongExp)
        ? item.wrongExp
        : (Array.isArray(item.wrongReasons) ? item.wrongReasons : null);
      if (!arr || typeof arr[idx] !== "string") return "";
      return arr[idx].trim();
    }

    function finishQuestionEvaluation({ isCorrect, userDisplayText, correctDisplayText, wrongReason = "", chosenIdx = null }) {
      const item = quizQuestions[currentIndex];
      item.isUserCorrect = isCorrect;

      if (!topicStats[item.topic]) {
        topicStats[item.topic] = { total: 0, correct: 0, wrong: 0 };
      }
      topicStats[item.topic].total++;

      if (isCorrect) {
        score++;
        topicStats[item.topic].correct++;
        triggerConfetti();
      } else {
        topicStats[item.topic].wrong++;
        wrongAnswers.push({
          item: item,
          chosenIdx: chosenIdx,
          chosenText: userDisplayText,
          correctText: correctDisplayText,
          wrongReason: wrongReason
        });
      }

      updateLiveStats(isCorrect);

      const expBox = document.getElementById("explanation-box");
      expBox.classList.remove("hidden");

      const translationHtml = item.translation
        ? `<div><strong>🇻🇳 Nghĩa:</strong> ${escapeHtml(item.translation)}</div>`
        : "";

      const removeBankHtml = isQuestionInCustomBank(item.q)
        ? `<div style="margin-top:4px;"><button class="btn btn-outline btn-xs" onclick="removeQuestionFromCustomBank(quizQuestions[currentIndex].q, this)">🗑️ Xóa câu này khỏi Ngân hàng</button></div>`
        : "";

      if (isCorrect) {
        const praise = pickRandom(PRAISE_MESSAGES);
        expBox.classList.add("is-correct");
        expBox.innerHTML = `
          <div class="exp-title">✅ ${praise}</div>
          ${translationHtml}
          <div><strong>Vì sao đúng?</strong> ${escapeHtml(item.exp)}</div>
          ${removeBankHtml}
        `;
      } else {
        const encourage = pickRandom(ENCOURAGE_MESSAGES);
        const topicTip = TOPIC_MAP[item.topic]?.tip || "";

        expBox.classList.add("is-wrong");
        expBox.innerHTML = `
          <div class="exp-title">🧡 ${encourage}</div>
          <div><strong>Bạn đã trả lời:</strong> ${escapeHtml(userDisplayText)}</div>
          ${wrongReason ? `<div><strong>Lý do chưa đúng:</strong> ${escapeHtml(wrongReason)}</div>` : ""}
          <div><strong>Đáp án đúng:</strong> ${escapeHtml(correctDisplayText)}</div>
          ${translationHtml}
          <div><strong>Giải thích:</strong> ${escapeHtml(item.exp)}</div>
          <div class="exp-tip"><strong>💡 Mẹo nhớ:</strong> ${escapeHtml(topicTip)}</div>
          ${removeBankHtml}
        `;
      }

      document.getElementById("btn-hint").disabled = true;
      if (speechSupported) {
        document.getElementById("btn-speak-full").classList.remove("hidden");
      }
      document.getElementById("btn-next").classList.remove("hidden");
    }

    function selectOption(chosenIdx) {
      if (answered) return;
      answered = true;

      const item = quizQuestions[currentIndex];
      item.userAnswer = chosenIdx;

      const isCorrect = chosenIdx === item.ans;
      const letters = ["A", "B", "C", "D", "E", "F"];
      const buttons = document.querySelectorAll(".option-btn");

      buttons.forEach((btn, idx) => {
        btn.disabled = true;
        if (idx === item.ans) {
          btn.classList.add("correct");
          if (isCorrect) btn.classList.add("anim-correct");
        } else if (idx === chosenIdx && !isCorrect) {
          btn.classList.add("wrong", "anim-wrong");
        }
      });

      const chosenWrongReason = getWrongReasonForIndex(item, chosenIdx);
      finishQuestionEvaluation({
        isCorrect,
        userDisplayText: `${letters[chosenIdx]}. ${item.options[chosenIdx]}`,
        correctDisplayText: `${letters[item.ans]}. ${item.options[item.ans]}`,
        wrongReason: chosenWrongReason,
        chosenIdx
      });
    }

    function submitFillAnswer() {
      if (answered) return;
      const inputEl = document.getElementById("fill-answer-input");
      const btnEl = document.getElementById("btn-submit-fill");
      if (!inputEl) return;
      const userText = sanitizeText(inputEl.value, 120);
      if (!userText) {
        showToast("⚠️ Vui lòng nhập câu trả lời trước khi kiểm tra.", "warn", 2500);
        inputEl.focus();
        return;
      }

      answered = true;
      const item = quizQuestions[currentIndex];
      item.userAnswer = userText;
      const accepted = Array.isArray(item.answers) ? item.answers : [];
      const isCorrect = checkTextAnswerMatch(userText, accepted);

      inputEl.disabled = true;
      if (btnEl) btnEl.disabled = true;
      inputEl.classList.add(isCorrect ? "is-correct" : "is-wrong");

      finishQuestionEvaluation({
        isCorrect,
        userDisplayText: userText,
        correctDisplayText: accepted.join(" / ")
      });
    }

    function submitOrderAnswer() {
      if (answered) return;
      const item = quizQuestions[currentIndex];
      if (!item || currentOrderPickedIndices.length === 0) return;

      const words = item.words || [];
      if (currentOrderPickedIndices.length < words.length) {
        showToast("⚠️ Bạn chưa ghép hết tất cả các thẻ từ!", "warn", 2500);
        return;
      }

      answered = true;
      const userSentence = currentOrderPickedIndices.map(i => words[i]).join(" ").trim();
      item.userAnswer = userSentence;
      const accepted = Array.isArray(item.answers) && item.answers.length > 0 ? item.answers : [item.answer];
      const isCorrect = checkTextAnswerMatch(userSentence, accepted);

      const ansZone = document.getElementById("order-answer-zone");
      if (ansZone) ansZone.classList.add(isCorrect ? "is-correct" : "is-wrong");
      const resetBtn = document.getElementById("btn-reset-order");
      if (resetBtn) resetBtn.disabled = true;
      renderOrderZones();

      finishQuestionEvaluation({
        isCorrect,
        userDisplayText: userSentence,
        correctDisplayText: accepted[0] || item.answer
      });
    }

    function submitRewriteAnswer() {
      if (answered) return;
      const inputEl = document.getElementById("rewrite-answer-input");
      const btnEl = document.getElementById("btn-submit-rewrite");
      if (!inputEl) return;
      const userText = sanitizeText(inputEl.value, 300);
      if (!userText) {
        showToast("⚠️ Vui lòng nhập câu viết lại trước khi kiểm tra.", "warn", 2500);
        inputEl.focus();
        return;
      }

      answered = true;
      const item = quizQuestions[currentIndex];
      item.userAnswer = userText;
      const accepted = Array.isArray(item.answers) ? item.answers : [];
      const isCorrect = checkTextAnswerMatch(userText, accepted);

      inputEl.disabled = true;
      if (btnEl) btnEl.disabled = true;
      inputEl.classList.add(isCorrect ? "is-correct" : "is-wrong");

      finishQuestionEvaluation({
        isCorrect,
        userDisplayText: userText,
        correctDisplayText: accepted.join(" / ")
      });
    }

    function nextQuestion() {
      if (questionSwitchTimer) return;
      if (currentIndex < quizQuestions.length - 1) {
        const qStage = document.getElementById("quiz-question-stage");
        if (qStage) {
          qStage.classList.remove("q-enter");
          qStage.classList.add("q-exit-bubble");
          questionSwitchTimer = setTimeout(() => {
            questionSwitchTimer = null;
            qStage.classList.remove("q-exit-bubble");
            currentIndex++;
            renderQuestion();
          }, 250);
        } else {
          currentIndex++;
          renderQuestion();
        }
      } else {
        showResults();
      }
    }

    // =========================================================
    // 11. TỰ ĐỘNG LƯU BÀI ĐÃ LÀM & MÀN HÌNH KẾT QUẢ
    // =========================================================
    function autoSaveCompletedTest() {
      const savedList = getSavedTests();
      const total = quizQuestions.length;
      const percent = total > 0 ? Math.round((score / total) * 100) : 0;
      const effectiveLevel = isWrongOnlyMode ? "wrong_only" : currentLevel;
      const levelName = LEVEL_LABELS[effectiveLevel]?.text || effectiveLevel;

      const record = {
        id: "test_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
        name: `Đề ${levelName} (${total} câu) #${savedList.length + 1}`,
        level: effectiveLevel,
        originalLevel: currentLevel,
        isWrongOnly: isWrongOnlyMode,
        source: currentQuizSource || DEFAULT_SOURCE,
        date: new Date().toISOString(),
        score,
        total,
        percent,
        topicStats: JSON.parse(JSON.stringify(topicStats)),
        questions: quizQuestions.map(q => {
          const qt = getQuestionType(q);
          const base = {
            type: qt,
            topic: q.topic,
            level: q.level,
            q: q.q,
            translation: q.translation || "",
            hint: q.hint || "",
            exp: q.exp || "",
            isReview: Boolean(q.isReview),
            userAnswer: q.userAnswer,
            isUserCorrect: typeof q.isUserCorrect === "boolean" ? q.isUserCorrect : isQuestionAnswerCorrect(q)
          };
          if (qt === "mcq") {
            const wArr = Array.isArray(q.wrongExp) ? [...q.wrongExp] : (Array.isArray(q.wrongReasons) ? [...q.wrongReasons] : null);
            base.options = Array.isArray(q.options) ? [...q.options] : [];
            base.wrongExp = wArr;
            base.wrongReasons = wArr;
            base.ans = q.ans;
          } else if (qt === "fill") {
            base.answers = Array.isArray(q.answers) ? [...q.answers] : [];
          } else if (qt === "order") {
            base.words = Array.isArray(q.words) ? [...q.words] : [];
            base.answer = q.answer || "";
            base.answers = Array.isArray(q.answers) ? [...q.answers] : [base.answer];
          } else if (qt === "rewrite") {
            base.prompt = q.prompt || "";
            base.instruction = q.instruction || "";
            base.answers = Array.isArray(q.answers) ? [...q.answers] : [];
          }
          return base;
        })
      };

      savedList.unshift(record);
      setSavedTests(savedList);

      // CHỈ xóa bài đang làm dở nếu bài vừa hoàn thành chính là bài đã được "làm tiếp" từ đó
      if (isResumedFromInProgress) {
        setInProgressQuiz(null);
        isResumedFromInProgress = false;
      }

      if (window.PlatformAuth && typeof window.PlatformAuth.saveAttemptToCloud === "function") {
        window.PlatformAuth.saveAttemptToCloud(record);
      }
      return record;
    }

    function getStarAndRank(percent) {
      if (percent >= 90) return { stars: 5, rank: "Xuất sắc" };
      if (percent >= 75) return { stars: 4, rank: "Giỏi" };
      if (percent >= 60) return { stars: 3, rank: "Khá" };
      if (percent >= 40) return { stars: 2, rank: "Trung bình" };
      return { stars: 1, rank: "Cần cố gắng" };
    }

    function showResults() {
      stopSpeech();
      const savedRecord = autoSaveCompletedTest();

      const total = quizQuestions.length;
      const percent = total > 0 ? Math.round((score / total) * 100) : 0;
      const userName = getUserName();
      const nameCall = userName ? `, ${userName}` : "";
      const { stars, rank } = getStarAndRank(percent);

      document.getElementById("res-score").textContent = `${score}/${total}`;
      document.getElementById("res-percent").textContent = `${percent}%`;
      document.getElementById("res-stars").textContent = "⭐".repeat(stars) + "☆".repeat(5 - stars);
      document.getElementById("res-rank").textContent = `Xếp loại: ${rank} (${stars}/5 sao)`;

      let remark = "";
      if (percent >= 90) {
        remark = `Xuất sắc${nameCall}! Bạn nắm cực kỳ vững các chủ điểm ngữ pháp này.`;
      } else if (percent >= 75) {
        remark = `Làm tốt lắm${nameCall}! Chỉ cần ôn nhẹ vài câu còn nhầm là đạt điểm tuyệt đối.`;
      } else if (percent >= 60) {
        remark = `Khá ổn rồi${nameCall}! Hãy tập trung thêm vào các chủ đề gợi ý bên dưới nhé.`;
      } else if (percent >= 40) {
        remark = `Cố lên${nameCall}! Bạn đã có nền tảng ban đầu, hãy xem lại mẹo nhớ ở các phần còn yếu.`;
      } else {
        remark = `Đừng lo lắng${nameCall}! Hãy vào mục Ôn kiến thức xem lại công thức rồi làm lại từng bước nhé.`;
      }

      const modeLabel = isWrongOnlyMode
        ? "Chế độ: Làm lại các câu sai"
        : `Mức độ: ${LEVEL_LABELS[currentLevel]?.text || currentLevel}`;
      document.getElementById("res-title").textContent = userName
        ? `Hoàn thành bài kiểm tra, ${userName}!`
        : "Hoàn thành bài kiểm tra!";
      document.getElementById("res-subtitle").textContent = `${modeLabel} — ${remark}`;
      document.getElementById("res-short-note").classList.toggle("hidden", total >= 30);
      document.getElementById("res-autosave-note").textContent =
        `💾 Đã tự động lưu vào mục "Đề đã lưu" với tên "${savedRecord.name}" (${savedRecord.source}).`;

      const tbody = document.getElementById("res-stats-body");
      const attemptedTopics = [];

      tbody.innerHTML = TOPICS.map(t => {
        const st = topicStats[t.id] || { total: 0, correct: 0, wrong: 0 };
        const rate = st.total > 0 ? Math.round((st.correct / st.total) * 100) : null;
        if (st.total > 0) {
          attemptedTopics.push({ ...t, rate, wrong: st.wrong, total: st.total });
        }

        let barColor = "#94a3b8";
        if (rate !== null) {
          if (rate >= 85) barColor = "var(--success)";
          else if (rate >= 60) barColor = "var(--primary)";
          else barColor = "var(--wrong)";
        }

        return `
          <tr>
            <td><strong>${t.name}</strong></td>
            <td>${st.total}</td>
            <td style="color:var(--success); font-weight:600;">${st.correct}</td>
            <td style="color:var(--wrong); font-weight:600;">${st.wrong}</td>
            <td class="topic-bar-cell">
              <div style="font-weight:600;">${rate === null ? "—" : rate + "%"}</div>
              <div class="topic-bar-wrap">
                <div class="topic-bar-fill js-anim-bar" data-target="${rate === null ? 0 : rate}%" style="width:0%; background:${barColor};"></div>
              </div>
            </td>
          </tr>
        `;
      }).join("");

      const recBox = document.getElementById("res-recommend");
      const weakTopics = attemptedTopics
        .filter(t => t.rate < 85)
        .sort((a, b) => (a.rate !== b.rate ? a.rate - b.rate : b.wrong - a.wrong))
        .slice(0, 3);

      if (attemptedTopics.length > 0 && weakTopics.length === 0) {
        let nextLevelHint = "Hãy thử sức ở mức độ cao hơn để nâng trình nhé!";
        if (currentLevel === "basic") nextLevelHint = "Bạn đã sẵn sàng chuyển lên mức Trung bình!";
        else if (currentLevel === "medium") nextLevelHint = "Bạn đã sẵn sàng chinh phục mức Nâng cao!";
        else if (currentLevel === "hard") nextLevelHint = "Bạn đã làm chủ mức Nâng cao! Hãy thử mức Cả 3 mức để tổng ôn toàn diện.";
        else if (currentLevel === "all") nextLevelHint = "Bạn đã vượt qua xuất sắc bài tổng hợp Cả 3 mức!";

        recBox.className = "recommend-box all-good";
        recBox.innerHTML = `
          <strong>🎯 Gợi ý tập trung: Tuyệt vời${escapeHtml(nameCall)}!</strong>
          <p style="margin-top:6px;">Tất cả các chủ đề bạn làm đều đạt từ <strong>85% trở lên</strong>. ${nextLevelHint}</p>
        `;
      } else {
        recBox.className = "recommend-box";
        recBox.innerHTML = `
          <strong>🎯 Gợi ý tập trung (${weakTopics.length} chủ đề cần ưu tiên nhất):</strong>
          <div class="focus-list">
            ${weakTopics.map(t => `
              <div class="focus-item">
                <div class="focus-info">
                  <strong>${t.name} — đúng ${t.rate}% (sai ${t.wrong} câu)</strong>
                  <p>💡 ${t.focusAdvice}</p>
                </div>
                <button class="btn btn-secondary btn-sm" onclick="showReview('${t.id}')">
                  📖 Ôn lại phần này
                </button>
              </div>
            `).join("")}
          </div>
        `;
      }

      const wrongCountLabel = document.getElementById("wrong-count-label");
      const wrongListEl = document.getElementById("wrong-list");
      const btnRetryWrong = document.getElementById("btn-retry-wrong");

      wrongCountLabel.textContent = wrongAnswers.length;
      if (wrongAnswers.length === 0) {
        wrongListEl.innerHTML = `
          <div style="background:var(--success-bg); color:var(--success-text); padding:14px; border-radius:10px; font-weight:600;">
            🎉 Tuyệt vời! Bạn không sai câu nào trong lượt làm bài này.
          </div>
        `;
        btnRetryWrong.classList.add("hidden");
      } else {
        btnRetryWrong.classList.remove("hidden");
        wrongListEl.innerHTML = wrongAnswers.map((w, idx) => {
          const reason = w.wrongReason || getWrongReasonForIndex(w.item, w.chosenIdx);
          return `
            <div class="wrong-item">
              <span class="card-badge">${escapeHtml(TOPIC_MAP[w.item.topic]?.name || w.item.topic)}</span>
              <span class="q-type-pill">${(QUESTION_TYPE_MAP[getQuestionType(w.item)] || QUESTION_TYPES[0]).icon} ${escapeHtml((QUESTION_TYPE_MAP[getQuestionType(w.item)] || QUESTION_TYPES[0]).name)}</span>
              <div class="wrong-item-q">${idx + 1}. ${escapeHtml(w.item.q)}</div>
              ${w.item.prompt ? `<p><strong>Câu gốc:</strong> ${escapeHtml(w.item.prompt)}${w.item.instruction ? ` <em>(${escapeHtml(w.item.instruction)})</em>` : ""}</p>` : ""}
              <p><strong>Bạn đã trả lời:</strong> <span style="color:var(--wrong);">${escapeHtml(w.chosenText)}</span></p>
              ${reason ? `<p><strong>Lý do chưa đúng:</strong> ${escapeHtml(reason)}</p>` : ""}
              <p><strong>Đáp án đúng:</strong> <span style="color:var(--success); font-weight:600;">${escapeHtml(w.correctText)}</span></p>
              ${w.item.translation ? `<p><strong>🇻🇳 Nghĩa:</strong> ${escapeHtml(w.item.translation)}</p>` : ""}
              <p><strong>Giải thích:</strong> ${escapeHtml(w.item.exp)}</p>
            </div>
          `;
        }).join("");
      }

      switchView("result");
      animateStatBars("#view-result");
    }

    function animateStatBars(scopeSelector) {
      const bars = document.querySelectorAll(`${scopeSelector} .js-anim-bar`);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          bars.forEach(bar => {
            bar.style.width = bar.dataset.target || "0%";
          });
        });
      });
    }

    // =========================================================
    // 12. MÀN HÌNH "ĐỀ ĐÃ LƯU" (LỌC, LÀM LẠI, XEM LẠI, ĐỔI TÊN, XÓA, JSON)
    // =========================================================
    function showSavedTests() {
      renderSavedTestsList();
      switchView("saved");
    }

    function renderSavedTestsList() {
      const container = document.getElementById("saved-tests-list");
      const filterVal = document.getElementById("saved-level-filter").value;
      const allSaved = getSavedTests();

      const filtered = filterVal === "all_filter"
        ? allSaved
        : allSaved.filter(t => t.level === filterVal);

      if (filtered.length === 0) {
        container.innerHTML = `
          <div class="empty-state">
            <p style="font-size:1.05rem; margin-bottom:10px;">📭 Chưa có đề nào phù hợp bộ lọc này.</p>
            <p style="font-size:0.9rem;">Hoàn thành một bài kiểm tra hoặc nhập từ file JSON để xem danh sách tại đây.</p>
          </div>
        `;
        return;
      }

      container.innerHTML = filtered.map(test => {
        const lv = LEVEL_LABELS[test.level] || { text: test.level, cls: "tag-all" };
        const wrongCount = (test.questions || []).filter(
          q => q.userAnswer !== null && q.userAnswer !== undefined && !isQuestionAnswerCorrect(q)
        ).length;

        return `
          <div class="saved-item">
            <div class="saved-item-header">
              <div>
                <div class="saved-title">${escapeHtml(test.name)}</div>
                <div class="saved-meta" style="margin-top:6px;">
                  <span class="level-tag ${lv.cls}">${lv.text}</span>
                  <span>📅 ${formatDateTime(test.date)}</span>
                  <span>📝 ${test.total} câu</span>
                  <span>📦 Nguồn: ${escapeHtml(test.source || DEFAULT_SOURCE)}</span>
                </div>
              </div>
              <div class="saved-score-badge">${test.score}/${test.total} (${test.percent}%)</div>
            </div>
            <div class="saved-actions">
              <button class="btn btn-primary btn-xs" onclick="retakeSavedTest('${test.id}')">🔄 Làm lại đề này</button>
              <button class="btn btn-soft-orange btn-xs" onclick="retakeSavedWrongOnly('${test.id}')" ${wrongCount === 0 ? "disabled" : ""}>
                🔁 Làm lại chỉ câu sai (${wrongCount})
              </button>
              <button class="btn btn-secondary btn-xs" onclick="viewSavedTestDetail('${test.id}')">👁️ Xem lại bài đã làm</button>
              <button class="btn btn-outline btn-xs" onclick="renameSavedTest('${test.id}')">✏️ Đổi tên</button>
              <button class="btn btn-outline btn-xs" onclick="deleteSavedTest('${test.id}')">🗑️ Xóa</button>
            </div>
          </div>
        `;
      }).join("");
    }

    function retakeSavedTest(testId) {
      const test = getSavedTests().find(t => t.id === testId);
      if (!test || !Array.isArray(test.questions)) return;

      currentLevel = test.originalLevel || (test.level === "wrong_only" ? "basic" : test.level);
      const cloned = test.questions.map(q => cloneWithShuffledOptions(q, Boolean(q.isReview), true));
      initQuizSession(cloned, Boolean(test.isWrongOnly), test.source || DEFAULT_SOURCE, false);
    }

    function retakeSavedWrongOnly(testId) {
      const test = getSavedTests().find(t => t.id === testId);
      if (!test || !Array.isArray(test.questions)) return;

      const wrongQs = test.questions.filter(q => q.userAnswer !== null && q.userAnswer !== undefined && !isQuestionAnswerCorrect(q));
      if (wrongQs.length === 0) {
        alert("Đề này không có câu sai nào!");
        return;
      }

      currentLevel = test.originalLevel || "basic";
      const cloned = shuffle(wrongQs).map(q => cloneWithShuffledOptions(q, true, false));
      initQuizSession(cloned, true, test.source || DEFAULT_SOURCE, false);
    }

    function renameSavedTest(testId) {
      const list = getSavedTests();
      const target = list.find(t => t.id === testId);
      if (!target) return;

      const newName = prompt("Nhập tên mới cho đề đã lưu:", target.name);
      if (newName === null) return;
      const trimmed = newName.trim();
      if (!trimmed) {
        alert("Tên đề không được để trống.");
        return;
      }
      target.name = trimmed;
      setSavedTests(list);
      renderSavedTestsList();
    }

    async function deleteSavedTest(testId) {
      const ok = await openConfirmModal({
        title: "🗑️ Xóa đề đã lưu?",
        message: "Đề này sẽ bị xóa vĩnh viễn khỏi danh sách Đề đã lưu và thống kê lịch sử.",
        confirmText: "Xóa đề",
        danger: true
      });
      if (!ok) return;

      const list = getSavedTests().filter(t => t.id !== testId);
      setSavedTests(list);
      renderSavedTestsList();
    }

    function viewSavedTestDetail(testId) {
      viewingSavedTestId = testId;
      detailFilterMode = "all";
      renderSavedTestDetail();
      switchView("saved-detail");
    }

    function setDetailFilter(mode) {
      detailFilterMode = mode;
      renderSavedTestDetail();
    }

    function renderSavedTestDetail() {
      const test = getSavedTests().find(t => t.id === viewingSavedTestId);
      if (!test) {
        showSavedTests();
        return;
      }

      const lv = LEVEL_LABELS[test.level] || { text: test.level };
      const letters = ["A", "B", "C", "D"];

      document.getElementById("detail-title").textContent = test.name;
      document.getElementById("detail-meta").textContent =
        `Mức: ${lv.text} • Điểm: ${test.score}/${test.total} (${test.percent}%) • Ngày: ${formatDateTime(test.date)} • Nguồn: ${test.source || DEFAULT_SOURCE}`;

      const btnAll = document.getElementById("detail-filter-all");
      const btnWrong = document.getElementById("detail-filter-wrong");
      btnAll.className = detailFilterMode === "all" ? "btn btn-primary btn-xs" : "btn btn-outline btn-xs";
      btnWrong.className = detailFilterMode === "wrong" ? "btn btn-primary btn-xs" : "btn btn-outline btn-xs";

      const wrongCount = test.questions.filter(q => !isQuestionAnswerCorrect(q)).length;
      btnAll.textContent = `Tất cả câu (${test.questions.length})`;
      btnWrong.textContent = `Chỉ câu sai (${wrongCount})`;

      document.getElementById("detail-actions").innerHTML = `
        <button class="btn btn-primary btn-xs" onclick="retakeSavedTest('${test.id}')">🔄 Làm lại đề này</button>
        ${wrongCount > 0 ? `<button class="btn btn-soft-orange btn-xs" onclick="retakeSavedWrongOnly('${test.id}')">🔁 Làm lại câu sai</button>` : ""}
      `;

      const listEl = document.getElementById("detail-questions-list");
      const items = test.questions
        .map((q, i) => ({ q, index: i }))
        .filter(({ q }) => detailFilterMode === "all" || !isQuestionAnswerCorrect(q));

      if (items.length === 0) {
        listEl.innerHTML = `
          <div style="background:var(--success-bg); color:var(--success-text); padding:16px; border-radius:10px; font-weight:600;">
            🎉 Không có câu sai nào trong bài làm này!
          </div>
        `;
        return;
      }

      listEl.innerHTML = items.map(({ q, index }) => {
        const qt = getQuestionType(q);
        const typeMeta = QUESTION_TYPE_MAP[qt] || QUESTION_TYPES[0];
        const isCorrect = isQuestionAnswerCorrect(q);
        const chosenStr = getUserAnswerDisplayText(q);
        const correctStr = getPrimaryCorrectText(q);
        const wrongReason = (!isCorrect && qt === "mcq" && typeof q.userAnswer === "number")
          ? getWrongReasonForIndex(q, q.userAnswer)
          : "";

        return `
          <div class="wrong-item ${isCorrect ? "correct-item" : ""}">
            <span class="card-badge">${escapeHtml(TOPIC_MAP[q.topic]?.name || q.topic)}</span>
            <span class="q-type-pill">${typeMeta.icon} ${escapeHtml(typeMeta.name)}</span>
            <span style="font-size:0.84rem; font-weight:700; margin-left:6px; color:${isCorrect ? "var(--success)" : "var(--wrong)"};">
              ${isCorrect ? "✅ Đúng" : "🧡 Sai"}
            </span>
            <div class="wrong-item-q">Câu ${index + 1}. ${escapeHtml(q.q)}</div>
            ${q.prompt ? `<p><strong>Câu gốc:</strong> ${escapeHtml(q.prompt)}${q.instruction ? ` <em>(${escapeHtml(q.instruction)})</em>` : ""}</p>` : ""}
            <p><strong>Bạn đã trả lời:</strong> <span style="color:${isCorrect ? "var(--success)" : "var(--wrong)"}; font-weight:600;">${escapeHtml(chosenStr)}</span></p>
            ${wrongReason ? `<p><strong>Lý do chưa đúng:</strong> ${escapeHtml(wrongReason)}</p>` : ""}
            ${!isCorrect ? `<p><strong>Đáp án đúng:</strong> <span style="color:var(--success); font-weight:600;">${escapeHtml(correctStr)}</span></p>` : ""}
            ${q.translation ? `<p><strong>🇻🇳 Nghĩa:</strong> ${escapeHtml(q.translation)}</p>` : ""}
            <p><strong>Giải thích:</strong> ${escapeHtml(q.exp)}</p>
          </div>
        `;
      }).join("");
    }

    function exportSavedTestsJSON() {
      const saved = getSavedTests();
      const customTopics = SafeStorage.get(STORAGE_KEYS.CUSTOM_TOPICS, null);
      const customQuestions = getCustomBankQuestions();

      if (saved.length === 0 && !customTopics && customQuestions.length === 0) {
        alert("Chưa có đề đã lưu, chủ đề tùy chỉnh hoặc câu hỏi ngân hàng mới nào để xuất file JSON.");
        return;
      }

      const exportData = {
        app: "English Grammar Basic",
        exportedAt: new Date().toISOString(),
        savedTests: saved,
        customTopics: Array.isArray(customTopics) ? customTopics : null,
        customQuestions: customQuestions
      };

      const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const today = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `english-grammar-saved-${today}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }

    function triggerImportJSON() {
      const input = document.getElementById("import-json-input");
      input.value = "";
      input.click();
    }

    function handleImportJSON(event) {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      if (file.size > MAX_UPLOAD_BYTES) {
        alert("File JSON quá lớn (tối đa 2MB). Vui lòng kiểm tra lại tệp tin.");
        return;
      }

      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const parsed = JSON.parse(reader.result);
          const incomingTests = Array.isArray(parsed)
            ? parsed
            : (Array.isArray(parsed.savedTests) ? parsed.savedTests : []);
          const incomingTopics = (!Array.isArray(parsed) && Array.isArray(parsed.customTopics) && parsed.customTopics.length > 0)
            ? parsed.customTopics
            : null;
          const incomingBankQs = (!Array.isArray(parsed) && Array.isArray(parsed.customQuestions))
            ? parsed.customQuestions
            : [];

          const previewParts = [];
          if (incomingTests.length > 0) previewParts.push(`• ${incomingTests.length} đề đã lưu`);
          if (incomingTopics) previewParts.push(`• ${incomingTopics.length} chủ đề (sẽ ghi đè danh sách chủ đề hiện tại)`);
          if (incomingBankQs.length > 0) previewParts.push(`• ${incomingBankQs.length} câu hỏi ngân hàng bổ sung`);

          if (previewParts.length > 0) {
            const ok = await openConfirmModal({
              title: "⬆️ Xác nhận nhập dữ liệu từ file JSON?",
              message: `File này chứa:\n${previewParts.join("\n")}\n\nBạn có muốn tiến hành nhập vào ứng dụng không?`,
              confirmText: "Nhập dữ liệu",
              danger: Boolean(incomingTopics)
            });
            if (!ok) return;
          }

          let restoredTopicsCount = 0;
          if (incomingTopics) {
            const validTopics = incomingTopics.filter(t => t && typeof t.id === "string" && typeof t.name === "string");
            if (validTopics.length > 0) {
              TOPICS = cloneTopicsList(validTopics);
              saveTopicsToStorage();
              refreshAllTopicDependentViews();
              restoredTopicsCount = validTopics.length;
            }
          }

          let restoredBankAdded = 0;
          if (incomingBankQs.length > 0) {
            const validBankQs = incomingBankQs.map(q => validateAndNormalizeQuestion(q, { allowMissingTranslation: true })).filter(r => r.ok).map(r => r.question);
            const resBank = addQuestionsToCustomBank(validBankQs);
            restoredBankAdded = resBank.added;
          }

          const validItems = incomingTests.filter(
            item => item && Array.isArray(item.questions) && typeof item.score === "number" && typeof item.total === "number"
          );

          const current = getSavedTests();
          const existingIds = new Set(current.map(t => t.id));
          let addedCount = 0;

          validItems.forEach(item => {
            const safeId = (!item.id || existingIds.has(item.id))
              ? "test_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7)
              : item.id;
            existingIds.add(safeId);

            current.unshift({
              ...item,
              id: safeId,
              name: item.name || "Đề nhập từ JSON",
              source: item.source || DEFAULT_SOURCE,
              date: item.date || new Date().toISOString(),
              percent: typeof item.percent === "number"
                ? item.percent
                : (item.total > 0 ? Math.round((item.score / item.total) * 100) : 0)
            });
            addedCount++;
          });

          if (addedCount === 0 && restoredTopicsCount === 0 && restoredBankAdded === 0) {
            alert("Không tìm thấy dữ liệu hợp lệ nào mới trong file JSON.");
            return;
          }

          if (addedCount > 0) {
            setSavedTests(current);
          }
          renderSavedTestsList();
          const summaryParts = [];
          if (addedCount > 0) summaryParts.push(`${addedCount} đề đã lưu`);
          if (restoredTopicsCount > 0) summaryParts.push(`${restoredTopicsCount} chủ đề`);
          if (restoredBankAdded > 0) summaryParts.push(`${restoredBankAdded} câu hỏi ngân hàng mới`);
          alert(`Đã nhập thành công: ${summaryParts.join(", ")}!`);
        } catch (err) {
          alert("Không thể đọc file JSON. Vui lòng kiểm tra lại tệp tin.");
        }
      };
      reader.readAsText(file, "UTF-8");
    }

    // =========================================================
    // 13. MÀN HÌNH "LỊCH SỬ & TIẾN BỘ" (BẢNG + BIỂU ĐỒ SVG THUẦN)
    // =========================================================
    function showHistory() {
      renderHistoryView();
      switchView("history");
      animateStatBars("#view-history");
    }

    function buildScoreLineChartSVG(attemptsAsc) {
      const width = 760;
      const height = 260;
      const padL = 46;
      const padR = 26;
      const padT = 26;
      const padB = 42;
      const plotW = width - padL - padR;
      const plotH = height - padT - padB;

      const isDark = document.body.classList.contains("dark");
      const gridColor = isDark ? "#334155" : "#e2e8f0";
      const textColor = isDark ? "#94a3b8" : "#64748b";
      const computedPrimary = getComputedStyle(document.body).getPropertyValue("--primary").trim();
      const lineColor = computedPrimary || (isDark ? "#818cf8" : "#4f46e5");
      const areaFill = isDark ? "rgba(129, 140, 248, 0.14)" : "rgba(79, 70, 229, 0.10)";
      const pointFill = isDark ? "#1e293b" : "#ffffff";

      const yTicks = [0, 25, 50, 75, 100];
      const gridLines = yTicks.map(v => {
        const y = padT + plotH - (v / 100) * plotH;
        return `
          <line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" stroke="${gridColor}" stroke-dasharray="${v === 0 ? "0" : "4 4"}" />
          <text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="${textColor}">${v}%</text>
        `;
      }).join("");

      const n = attemptsAsc.length;
      const points = attemptsAsc.map((att, idx) => {
        const x = n === 1 ? padL + plotW / 2 : padL + (idx / (n - 1)) * plotW;
        const y = padT + plotH - (Math.max(0, Math.min(100, att.percent)) / 100) * plotH;
        return { x, y, att, idx };
      });

      const polylineCoords = points.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
      const areaPath = n > 1
        ? `M ${points[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${points.map(p => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" L ")} L ${points[n - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
        : "";

      const stepLabel = n > 12 ? Math.ceil(n / 10) : 1;
      const dotsAndLabels = points.map(p => {
        const showXLabel = (p.idx % stepLabel === 0) || p.idx === n - 1;
        return `
          <g>
            <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="5" fill="${pointFill}" stroke="${lineColor}" stroke-width="2.5">
              <title>Lần ${p.idx + 1} (${formatDateTime(p.att.date)}): ${p.att.score}/${p.att.total} (${p.att.percent}%)</title>
            </circle>
            ${n <= 15 ? `<text x="${p.x.toFixed(1)}" y="${(p.y - 10).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="600" fill="${lineColor}">${p.att.percent}%</text>` : ""}
            ${showXLabel ? `<text x="${p.x.toFixed(1)}" y="${height - 14}" text-anchor="middle" font-size="11" fill="${textColor}">${formatShortDate(p.att.date)} (#${p.idx + 1})</text>` : ""}
          </g>
        `;
      }).join("");

      return `
        <svg class="svg-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Biểu đồ điểm theo thời gian">
          ${gridLines}
          ${areaPath ? `<path d="${areaPath}" fill="${areaFill}" />` : ""}
          ${n > 1 ? `<polyline fill="none" stroke="${lineColor}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points="${polylineCoords}" />` : ""}
          ${dotsAndLabels}
        </svg>
      `;
    }

    function renderHistoryView() {
      const container = document.getElementById("history-content");
      const saved = getSavedTests();

      if (saved.length === 0) {
        container.innerHTML = `
          <div class="empty-state">
            <p style="font-size:1.05rem; margin-bottom:10px;">📉 Chưa có dữ liệu lịch sử làm bài.</p>
            <p style="font-size:0.9rem; margin-bottom:16px;">Hãy hoàn thành ít nhất 1 bài kiểm tra để xem biểu đồ tiến bộ và thống kê theo ${TOPICS.length} chủ đề.</p>
            <button class="btn btn-primary btn-sm" onclick="showLevelSelect()">📝 Làm bài kiểm tra ngay</button>
          </div>
        `;
        return;
      }

      const attemptsAsc = [...saved].sort((a, b) => new Date(a.date) - new Date(b.date));

      const cumulative = {};
      TOPICS.forEach(t => {
        cumulative[t.id] = { total: 0, correct: 0, wrong: 0 };
      });

      saved.forEach(test => {
        if (test.topicStats) {
          TOPICS.forEach(t => {
            const st = test.topicStats[t.id];
            if (st) {
              cumulative[t.id].total += st.total || 0;
              cumulative[t.id].correct += st.correct || 0;
              cumulative[t.id].wrong += st.wrong || 0;
            }
          });
        } else if (Array.isArray(test.questions)) {
          test.questions.forEach(q => {
            if (!cumulative[q.topic]) return;
            cumulative[q.topic].total++;
            if (isQuestionAnswerCorrect(q)) cumulative[q.topic].correct++;
            else cumulative[q.topic].wrong++;
          });
        }
      });

      const topicSummary = TOPICS.map(t => {
        const st = cumulative[t.id];
        const rate = st.total > 0 ? Math.round((st.correct / st.total) * 100) : null;
        return { ...t, ...st, rate };
      });

      const attempted = topicSummary.filter(t => t.total > 0);
      const weakest = attempted.length > 0
        ? [...attempted].sort((a, b) => (a.rate !== b.rate ? a.rate - b.rate : b.wrong - a.wrong))[0]
        : null;

      const avgPercent = Math.round(
        saved.reduce((sum, item) => sum + (item.percent || 0), 0) / saved.length
      );

      container.innerHTML = `
        <div class="panel-card">
          <h3>📈 Biểu đồ điểm (%) theo thời gian</h3>
          <p style="color:var(--muted); font-size:0.9rem; margin-top:4px;">
            Tổng số lần làm: <strong>${saved.length}</strong> • Điểm trung bình: <strong>${avgPercent}%</strong>
          </p>
          <div class="chart-box">
            ${buildScoreLineChartSVG(attemptsAsc)}
          </div>
        </div>

        <div class="panel-card">
          <h3>📊 Tỉ lệ đúng tích lũy theo ${TOPICS.length} chủ đề</h3>
          <div class="topic-progress-list">
            ${topicSummary.map(t => {
              let color = "#94a3b8";
              if (t.rate !== null) {
                if (t.rate >= 85) color = "var(--success)";
                else if (t.rate >= 60) color = "var(--primary)";
                else color = "var(--wrong)";
              }
              return `
                <div class="topic-progress-item">
                  <div class="topic-progress-head">
                    <strong>${t.name}</strong>
                    <span style="color:var(--muted);">
                      ${t.rate === null ? "Chưa có dữ liệu" : `<strong>${t.rate}%</strong> (${t.correct}/${t.total} câu đúng)`}
                    </span>
                  </div>
                  <div class="topic-progress-track">
                    <div class="topic-progress-fill js-anim-bar" data-target="${t.rate === null ? 0 : t.rate}%" style="width:0%; background:${color};"></div>
                  </div>
                </div>
              `;
            }).join("")}
          </div>

          ${weakest ? `
            <div class="recommend-box" style="margin-top:20px; margin-bottom:0;">
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
                <div style="flex:1; min-width:220px;">
                  <strong>🎯 Chủ đề yếu nhất hiện tại: ${weakest.name} (${weakest.rate}% — sai ${weakest.wrong} câu)</strong>
                  <p style="margin-top:6px; font-size:0.92rem;">💡 ${weakest.focusAdvice}</p>
                </div>
                <button class="btn btn-secondary btn-sm" onclick="showReview('${weakest.id}')">📖 Ôn lại phần này</button>
              </div>
            </div>
          ` : ""}
        </div>

        <div class="panel-card">
          <h3>🗓️ Bảng lịch sử các lần làm bài</h3>
          <div class="table-scroll">
            <table class="stats-table">
              <thead>
                <tr>
                  <th>Ngày giờ</th>
                  <th>Tên đề</th>
                  <th>Mức độ</th>
                  <th>Điểm</th>
                  <th>Tỉ lệ</th>
                </tr>
              </thead>
              <tbody>
                ${saved.map(test => {
                  const lv = LEVEL_LABELS[test.level] || { text: test.level, cls: "tag-all" };
                  return `
                    <tr>
                      <td>${formatDateTime(test.date)}</td>
                      <td><strong>${escapeHtml(test.name)}</strong></td>
                      <td><span class="level-tag ${lv.cls}">${lv.text}</span></td>
                      <td><strong>${test.score}/${test.total}</strong></td>
                      <td style="font-weight:700; color:${test.percent >= 75 ? "var(--success)" : (test.percent >= 50 ? "var(--primary)" : "var(--wrong)")};">${test.percent}%</td>
                    </tr>
                  `;
                }).join("")}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    // =========================================================
    // 14. KHỞI TẠO ỨNG DỤNG KHI MỞ TRANG
    // =========================================================
    (function initApp() {
      if (!SafeStorage.isAvailable) {
        showStorageWarning();
      }

      syncDynamicTopicCounts();
      syncDynamicBankCounts();
      renderHomeTopicChips();
      renderLevelBalanceNote();

      const savedTheme = SafeStorage.get(STORAGE_KEYS.THEME, "light");
      applyTheme(savedTheme);

      const savedHideDesc = Boolean(SafeStorage.get(STORAGE_KEYS.HIDE_DESCRIPTIONS, false));
      applyDescriptionsVisibility(savedHideDesc);

      const savedName = SafeStorage.get(STORAGE_KEYS.USER_NAME, "");
      if (savedName) {
        document.getElementById("user-name-input").value = savedName;
      }
      updateHomeGreeting();

      const teIdEl = document.getElementById("te-id");
      if (teIdEl) {
        teIdEl.addEventListener("input", () => {
          teIdEl.dataset.manualEdit = teIdEl.value.trim() ? "1" : "";
        });
      }

      selectedQuizSource = getGeminiKeys().length > 0 ? "ai" : "bank";
      currentQuestionCount = getSavedQuestionCount();
      updateHomeWidgets();
    })();

    /* =====================================================================
     * HƯỚNG DẪN CÁCH THÊM CHỦ ĐỀ MỚI (KHÔNG CẦN SỬA CODE Ở CHỖ KHÁC)
     * =====================================================================
     * Bước 1: Tìm mảng `const TOPICS = [ ... ]` ở mục 2 và thêm 1 đối tượng mới:
     *   {
     *     id: "modal_should",                    // ID duy nhất (chữ thường, gạch dưới, không dấu)
     *     name: "Should / Shouldn't (Lời khuyên)", // Tên đầy đủ hiển thị trong ôn tập & thống kê
     *     shortName: "Should / Shouldn't",       // (Tùy chọn) Tên gọn hiển thị trên chip & bộ lọc
     *     aiNotes: "Dùng should/shouldn't + V-nguyên mẫu để đưa lời khuyên...", // (Tùy chọn) Phạm vi để AI bám sát
     *     formula: "(+) S + should + V-nguyên mẫu\n(-) S + shouldn't + V-nguyên mẫu\n(?) Should + S + V-nguyên mẫu?",
     *     examples: [
     *       { en: "You should sleep early.", vi: "Bạn nên ngủ sớm." }
     *     ],
     *     tip: "Sau should / shouldn't động từ luôn để nguyên mẫu, không thêm s/es/to.",
     *     focusAdvice: "Nhớ quy tắc: should / shouldn't + V-nguyên mẫu với mọi chủ ngữ."
     *   }
     *
     * Bước 2: Tìm mảng `const QUESTION_BANK = [ ... ]` ở mục 3 và thêm câu hỏi
     *         (nên có đủ 3 mức basic, medium, hard, khoảng 12 câu để cân bằng với các chủ đề cũ):
     *   {
     *     topic: "modal_should",                 // Phải trùng khớp chính xác với `id` ở Bước 1
     *     level: "basic",                        // "basic" | "medium" | "hard"
     *     q: "You _____ drink more water.",
     *     translation: "Bạn nên uống nhiều nước hơn.", // Dịch nghĩa tiếng Việt (có thể viết thẳng ở đây)
     *     options: ["should", "should to", "shoulds", "shoulding"],
     *     ans: 0,                                // Vị trí đáp án đúng (0 = A, 1 = B, 2 = C, 3 = D)
     *     hint: "Sau should động từ để nguyên mẫu.",
     *     exp: "Cấu trúc đưa lời khuyên là S + should + V-nguyên mẫu."
     *   }
     *
     * Bước 3: Lưu file và tải lại trang. Toàn bộ số lượng chủ đề, chip trang chủ,
     *         thẻ ôn kiến thức, bộ chọn chủ đề, prompt AI, Gợi ý prompt Dán JSON,
     *         bảng kết quả và biểu đồ lịch sử sẽ tự động cập nhật!
     * ===================================================================== */
  