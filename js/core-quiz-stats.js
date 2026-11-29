// =========================================================
// CORE-QUIZ-STATS.JS — LÀM BÀI, PHÁT ÂM, KẾT QUẢ, ĐỀ ĐÃ LƯU & LỊCH SỬ
// =========================================================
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
      const srEntry = getSmartReviewEntry(item);
      if (srEntry) {
        revBadge.textContent = `🎯 Câu hay sai (${srEntry.correctStreak || 0}/2)`;
        revBadge.classList.remove("hidden");
      } else {
        revBadge.textContent = "🔁 Câu ôn lại";
        revBadge.classList.toggle("hidden", !item.isReview);
      }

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

      const srRes = recordSmartReviewResult(item, isCorrect);
      let srNoteHtml = "";
      if (srRes.action === "mastered") {
        srNoteHtml = `<div class="sr-feedback-pill mastered">🏆 Đã làm đúng 2 lần liên tiếp — tự động gỡ khỏi Ngân hàng lỗi sai!</div>`;
        showToast("🏆 Đã gỡ 1 câu khỏi Ngân hàng lỗi sai (đúng 2 lần liên tiếp)!", "info", 3200);
      } else if (srRes.action === "progress") {
        srNoteHtml = `<div class="sr-feedback-pill progress">🎯 Smart Review: Đúng 1/2 lần liên tiếp — đúng thêm 1 lần nữa sẽ gỡ khỏi danh sách!</div>`;
      } else if (srRes.action === "added_or_reset") {
        srNoteHtml = `<div class="sr-feedback-pill saved">📌 Đã lưu vào Ngân hàng lỗi sai cá nhân (cần đúng 2 lần liên tiếp để gỡ).</div>`;
      }

      const removeBankHtml = isQuestionInCustomBank(item.q)
        ? `<div style="margin-top:4px;"><button class="btn btn-outline btn-xs" onclick="removeQuestionFromCustomBank(quizQuestions[currentIndex].q, this)">🗑️ Xóa câu này khỏi Ngân hàng</button></div>`
        : "";

      if (isCorrect) {
        const praise = pickRandom(PRAISE_MESSAGES);
        expBox.classList.add("is-correct");
        expBox.innerHTML = `
          <div class="exp-title">✅ ${praise}</div>
          ${srNoteHtml}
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
          ${srNoteHtml}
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
      const cloned = shuffle(test.questions).map(q => cloneWithShuffledOptions(q, Boolean(q.isReview), false));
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

      const savedTheme = SafeStorage.get(STORAGE_KEYS.THEME, "dark");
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
  