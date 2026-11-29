// =========================================================
// CORE-AI-ENGINE.JS — TẠO ĐỀ NGÂN HÀNG, GEMINI AI, DÁN BÀI TẬP & JSON
// =========================================================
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
        return shuffle([
          ...uniqueByLevel.basic, ...reviewByLevel.basic,
          ...uniqueByLevel.medium, ...reviewByLevel.medium,
          ...uniqueByLevel.hard, ...reviewByLevel.hard
        ]);
      }

      return shuffle([...uniqueByLevel[level], ...reviewByLevel[level]]);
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
      const finalQuestions = shuffle(draft.collectedAll);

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
      const picked = shuffle(parsedPastedQuestions).slice(0, Math.min(parsedPastedQuestions.length, MAX_QUESTIONS));
      const qs = picked.map(q => cloneWithShuffledOptions(q, false, false));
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
      const qs = shuffle(parsedJsonQuestions).map(q => cloneWithShuffledOptions(q, false, false));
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

    function startSmartReviewQuiz() {
      const bank = getSmartReviewBank();
      if (bank.length === 0) {
        showToast("🎉 Tuyệt vời! Hiện chưa có câu sai nào trong Ngân hàng lỗi sai cá nhân.", "info");
        return;
      }
      // Ưu tiên câu có chuỗi đúng = 0 và sai nhiều lần nhất
      const prioritized = [...bank].sort((a, b) => {
        if ((a.correctStreak || 0) !== (b.correctStreak || 0)) return (a.correctStreak || 0) - (b.correctStreak || 0);
        return (b.wrongCount || 1) - (a.wrongCount || 1);
      });
      const picked = shuffle(prioritized.slice(0, 30));
      const qs = picked.map(entry => cloneWithShuffledOptions(entry.question, true, false));
      currentLevel = "smart_review";
      initQuizSession(qs, false, "Ngân hàng lỗi sai (Smart Review)", false);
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

