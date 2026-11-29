// =========================================================
// CORE-STORAGE.JS — LƯU TRỮ, CHỦ ĐỀ, NGÂN HÀNG, TRẠNG THÁI & CÀI ĐẶT
// =========================================================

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
      ACCENT_THEME: "egb_accent_theme_v1",
      SMART_REVIEW: "egb_smart_review_v1"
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
      wrong_only: { text: "Ôn câu sai", cls: "tag-hard" },
      smart_review: { text: "Ôn câu hay sai", cls: "tag-hard" }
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
    window.shuffle = shuffle;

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




    // --- NGÂN HÀNG LỖI SAI CÁ NHÂN (SMART REVIEW — ĐÚNG 2 LẦN LIÊN TIẾP MỚI GỠ) ---
    function getSmartReviewKey(q) {
      if (!q) return "";
      return `${getQuestionType(q)}|${normalizeQuestion(q.q)}|${normalizeQuestion(q.prompt || q.answer || "")}`;
    }

    function getSmartReviewBank() {
      const list = SafeStorage.get(STORAGE_KEYS.SMART_REVIEW, []);
      return Array.isArray(list) ? list : [];
    }

    function setSmartReviewBank(list) {
      SafeStorage.set(STORAGE_KEYS.SMART_REVIEW, list);
      updateHomeWidgets();
    }

    function getSmartReviewEntry(q) {
      const key = getSmartReviewKey(q);
      if (!key) return null;
      return getSmartReviewBank().find(item => item.key === key) || null;
    }

    function serializeQuestionForSmartReview(q) {
      const qt = getQuestionType(q);
      const base = {
        type: qt,
        customTypeMeta: q.customTypeMeta || null,
        topic: q.topic,
        level: q.level || "medium",
        q: q.q || "",
        translation: q.translation || "",
        hint: q.hint || "",
        exp: q.exp || ""
      };
      const effMode = getEffectiveRenderMode(q);
      if (effMode === "mcq" || effMode === "choice") {
        const wArr = Array.isArray(q.wrongExp) ? [...q.wrongExp] : (Array.isArray(q.wrongReasons) ? [...q.wrongReasons] : null);
        base.options = Array.isArray(q.options) ? [...q.options] : [];
        base.ans = q.ans;
        base.wrongExp = wArr;
      } else if (effMode === "fill" || effMode === "input") {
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
    }

    function recordSmartReviewResult(q, isCorrect) {
      const key = getSmartReviewKey(q);
      if (!key) return { action: "none", streak: 0 };
      const bank = getSmartReviewBank();
      const idx = bank.findIndex(item => item.key === key);
      const nowIso = new Date().toISOString();

      if (!isCorrect) {
        const cleanQ = serializeQuestionForSmartReview(q);
        if (idx !== -1) {
          bank[idx].question = cleanQ;
          bank[idx].wrongCount = (bank[idx].wrongCount || 1) + 1;
          bank[idx].correctStreak = 0;
          bank[idx].lastWrongAt = nowIso;
        } else {
          bank.unshift({
            key,
            question: cleanQ,
            wrongCount: 1,
            correctStreak: 0,
            lastWrongAt: nowIso
          });
          if (bank.length > 200) bank.length = 200;
        }
        setSmartReviewBank(bank);
        return { action: "added_or_reset", streak: 0 };
      } else {
        if (idx === -1) return { action: "none", streak: 0 };
        const nextStreak = (bank[idx].correctStreak || 0) + 1;
        if (nextStreak >= 2) {
          bank.splice(idx, 1);
          setSmartReviewBank(bank);
          return { action: "mastered", streak: 2 };
        } else {
          bank[idx].correctStreak = nextStreak;
          bank[idx].lastCorrectAt = nowIso;
          setSmartReviewBank(bank);
          return { action: "progress", streak: nextStreak };
        }
      }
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

      const srBank = getSmartReviewBank();
      const srCountEl = document.getElementById("home-smart-review-count");
      const srBtn = document.getElementById("btn-home-smart-review");
      const srSub = document.getElementById("home-smart-review-sub");
      if (srCountEl) srCountEl.textContent = String(srBank.length);
      if (srBtn) srBtn.classList.toggle("has-mistakes", srBank.length > 0);
      if (srSub) {
        srSub.textContent = srBank.length > 0
          ? `Có ${srBank.length} câu cần ôn • Làm đúng 2 lần liên tiếp sẽ tự gỡ`
          : "Tự động lưu câu bạn làm sai để ôn lại đúng điểm yếu";
      }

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

