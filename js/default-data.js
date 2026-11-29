// =========================================================
// DỮ LIỆU MẶC ĐỊNH (7 CHỦ ĐỀ + 126 CÂU HỎI ĐỦ 4 KIỂU BÀI)
// =========================================================

const DEFAULT_TOPICS = [
      {
        id: "to_be",
        name: "To be (is / am / are)",
        shortName: "To be (is/am/are)",
        aiNotes: "Chia am/is/are ở hiện tại (khẳng định, phủ định, nghi vấn), chủ ngữ số ít/số nhiều, danh từ không đếm được (news, mathematics) và đại từ bất định (everyone, someone).",
        formula: "(+) S + am / is / are + N/Adj\n(-) S + am / is / are + not + N/Adj\n(?) Am / Is / Are + S + N/Adj?",
        examples: [
          { en: "I am a student.", vi: "Tôi là một học sinh." },
          { en: "She is not (isn't) tired.", vi: "Cô ấy không mệt." },
          { en: "Are they from Vietnam?", vi: "Họ đến từ Việt Nam phải không?" }
        ],
        tip: "I đi với am; He/She/It/số ít đi với is; You/We/They/số nhiều đi với are.",
        focusAdvice: "Nhớ kỹ chủ ngữ: I đi với am; He/She/It và danh từ số ít/không đếm được dùng is; You/We/They và số nhiều dùng are."
      },
      {
        id: "present_simple",
        name: "Hiện tại đơn (Present Simple)",
        shortName: "Hiện tại đơn",
        aiNotes: "Thói quen, sự thật hiển nhiên, lịch trình (always, usually, often, every day); chia V(s/es) với He/She/It; phủ định/nghi vấn dùng do/does + V-nguyên mẫu.",
        formula: "(+) S + V(s/es)\n(-) S + do/does + not + V-nguyên mẫu\n(?) Do/Does + S + V-nguyên mẫu?",
        examples: [
          { en: "He plays football every Sunday.", vi: "Anh ấy chơi bóng đá mỗi Chủ nhật." },
          { en: "We don't like coffee.", vi: "Chúng tôi không thích cà phê." },
          { en: "Does she live here?", vi: "Cô ấy sống ở đây phải không?" }
        ],
        tip: "Dùng cho thói quen, sự thật hiển nhiên (always, usually, often, every day). Đã có do/does thì động từ chính trả về nguyên mẫu!",
        focusAdvice: "Chủ ngữ He/She/It phải thêm s/es vào động từ ở câu khẳng định; còn khi đã mượn do/does ở phủ định và câu hỏi thì động từ luôn để nguyên mẫu."
      },
      {
        id: "present_continuous",
        name: "Hiện tại tiếp diễn (Present Continuous)",
        shortName: "Hiện tại tiếp diễn",
        aiNotes: "Hành động đang diễn ra lúc nói (now, right now, at the moment, Look!, Listen!) hoặc tạm thời; chia đủ am/is/are + V-ing và quy tắc chính tả thêm -ing (swimming, running, writing).",
        formula: "(+) S + am/is/are + V-ing\n(-) S + am/is/are + not + V-ing\n(?) Am/Is/Are + S + V-ing?",
        examples: [
          { en: "I am studying English now.", vi: "Bây giờ tôi đang học tiếng Anh." },
          { en: "Look! It is raining.", vi: "Nhìn kìa! Trời đang mưa." },
          { en: "Are you listening to me?", vi: "Bạn có đang nghe tôi nói không?" }
        ],
        tip: "Dấu hiệu là now, at the moment, right now, Look!, Listen!. Luôn phải có đủ cả 'to be' và 'V-ing'.",
        focusAdvice: "Khi thấy now, right now, Look!, Listen! hãy chia đủ am/is/are + V-ing, và chú ý quy tắc chính tả khi thêm -ing (swimming, running, writing)."
      },
      {
        id: "past_simple",
        name: "Quá khứ đơn (Past Simple)",
        shortName: "Quá khứ đơn",
        aiNotes: "Hành động đã xảy ra trong quá khứ (yesterday, last..., ...ago, in + năm quá khứ); động từ V-ed/bất quy tắc V2, was/were, phủ định và câu hỏi dùng did/didn't + V-nguyên mẫu.",
        formula: "(+) S + V2/V-ed (hoặc was/were)\n(-) S + did not (didn't) + V-nguyên mẫu\n(?) Did + S + V-nguyên mẫu?",
        examples: [
          { en: "She visited Hue yesterday.", vi: "Cô ấy đã thăm Huế hôm qua." },
          { en: "They went to the beach last week.", vi: "Họ đã đi biển tuần trước." },
          { en: "Did you watch that movie?", vi: "Bạn đã xem bộ phim đó chưa?" }
        ],
        tip: "Dấu hiệu là yesterday, last (week/month/year), ... ago, in 2020. Đã mượn 'did' thì động từ KHÔNG chia quá khứ nữa.",
        focusAdvice: "Học thuộc các động từ bất quy tắc hay gặp (go → went, buy → bought, see → saw) và nhớ: đã có did/didn't thì động từ trả về nguyên mẫu."
      },
      {
        id: "there_is_are",
        name: "There is / There are",
        shortName: "There is / There are",
        aiNotes: "Dùng There is với danh từ số ít hoặc không đếm được (water, milk, information, traffic) và There are với danh từ số nhiều (kể cả people, children); câu phủ định và câu hỏi Is there / Are there.",
        formula: "There is + danh từ số ít / không đếm được\nThere are + danh từ số nhiều\n(?) Is there...? / Are there...?",
        examples: [
          { en: "There is a book on the desk.", vi: "Có một quyển sách trên bàn." },
          { en: "There is some water in the glass.", vi: "Có một ít nước trong ly." },
          { en: "There are two cats in the garden.", vi: "Có hai con mèo trong vườn." }
        ],
        tip: "Chỉ cần nhìn danh từ đứng ngay sau 'there is/are'. Nếu là số ít hoặc không đếm được -> is; số nhiều -> are.",
        focusAdvice: "Kiểm tra danh từ phía sau: số ít hoặc không đếm được (water, milk, traffic, information) dùng There is; số nhiều (kể cả people, children) dùng There are."
      },
      {
        id: "quantifiers",
        name: "a / an / some / any",
        shortName: "a / an / some / any",
        aiNotes: "a/an cho danh từ đếm được số ít xét theo âm đọc (an hour, a university); some cho câu khẳng định và lời mời/yêu cầu lịch sự (Would you like some...?); any cho câu phủ định và câu hỏi thông thường.",
        formula: "a + phụ âm (số ít) | an + nguyên âm u,e,o,a,i (số ít)\nsome: câu khẳng định (+), lời mời\nany: câu phủ định (-), câu hỏi (?)",
        examples: [
          { en: "I have a pen and an apple.", vi: "Tôi có một cây bút và một quả táo." },
          { en: "She bought some milk.", vi: "Cô ấy đã mua một ít sữa." },
          { en: "We don't have any sugar.", vi: "Chúng tôi không còn chút đường nào." }
        ],
        tip: "'a/an' chỉ dùng với danh từ đếm được số ít (xét theo âm đọc). 'some' dùng trong câu (+), nhưng câu mời lịch sự (Would you like some...?) vẫn dùng some!",
        focusAdvice: "Phân biệt rõ: a/an chỉ đi với danh từ đếm được số ít (xét theo âm đọc như an hour, a university); some dùng cho câu khẳng định và lời mời lịch sự, any cho phủ định và câu hỏi."
      },
      {
        id: "how_much_many",
        name: "How much / How many",
        shortName: "How much / How many",
        aiNotes: "How many + danh từ đếm được số nhiều (kể cả đơn vị đo như cups of coffee, people); How much + danh từ không đếm được (water, money, time, homework, sugar) và hỏi giá tiền.",
        formula: "How many + danh từ đếm được số nhiều + ...?\nHow much + danh từ không đếm được + ...?\nHow much + is/are + ...? (Hỏi giá tiền)",
        examples: [
          { en: "How many books do you have?", vi: "Bạn có bao nhiêu quyển sách?" },
          { en: "How much water do you drink?", vi: "Bạn uống bao nhiêu nước?" },
          { en: "How much is this shirt?", vi: "Chiếc áo sơ mi này giá bao nhiêu?" }
        ],
        tip: "Đếm được từng cái (1, 2, 3...) dùng How many. Chất lỏng, tiền bạc, thời gian, thức ăn chung chung (rice, sugar, money) dùng How much.",
        focusAdvice: "Đếm được thì dùng How many, không đếm được (money, time, homework, water, sugar) và hỏi giá tiền thì dùng How much."
      }
    ];

const DEFAULT_QUESTION_BANK = [
      // --- 1. TO BE (12 câu) ---
      {
        topic: "to_be", level: "basic",
        q: "I _____ a university student.",
        options: ["am", "is", "are", "be"], ans: 0,
        hint: "Chủ ngữ là 'I' thì đi với động từ to be nào?",
        exp: "Chủ ngữ 'I' luôn đi với 'am'. Các đáp án is/are dùng cho chủ ngữ khác."
      },
      {
        topic: "to_be", level: "basic",
        q: "She _____ very happy today.",
        options: ["am", "is", "are", "were"], ans: 1,
        hint: "Chủ ngữ 'She' là ngôi thứ 3 số ít và có 'today' (hiện tại).",
        exp: "Với chủ ngữ số ít 'She' ở thì hiện tại, ta dùng 'is'."
      },
      {
        topic: "to_be", level: "basic",
        q: "They _____ my best friends.",
        options: ["am", "is", "are", "be"], ans: 2,
        hint: "Chủ ngữ 'They' là số nhiều.",
        exp: "Chủ ngữ số nhiều 'They' đi với động từ to be 'are'."
      },
      {
        topic: "to_be", level: "basic",
        q: "The cat _____ on the sofa.",
        options: ["is", "are", "am", "be"], ans: 0,
        hint: "'The cat' là 1 con mèo (số ít).",
        exp: "'The cat' tương đương với 'It' (số ít), nên ta dùng 'is'."
      },
      {
        topic: "to_be", level: "medium",
        q: "_____ you ready for the test?",
        options: ["Is", "Am", "Are", "Do"], ans: 2,
        hint: "'ready' là tính từ, không phải động từ thường, nên cần động từ to be.",
        exp: "Vì 'ready' là tính từ và chủ ngữ là 'you', câu hỏi dùng 'Are you ready...?'"
      },
      {
        topic: "to_be", level: "medium",
        q: "My parents _____ at home right now.",
        options: ["isn't", "aren't", "am not", "don't"], ans: 1,
        hint: "'My parents' là bố mẹ (số nhiều).",
        exp: "'My parents' là danh từ số nhiều nên dùng dạng phủ định 'aren't'."
      },
      {
        topic: "to_be", level: "medium",
        q: "Where _____ your brother?",
        options: ["are", "am", "is", "do"], ans: 2,
        hint: "'your brother' là danh từ số ít (anh/em trai của bạn).",
        exp: "Chủ ngữ 'your brother' là số ít nên đi với 'is': Where is your brother?"
      },
      {
        topic: "to_be", level: "medium",
        q: "This exercise _____ not difficult.",
        options: ["are", "is", "am", "does"], ans: 1,
        hint: "'This exercise' là bài tập này (số ít).",
        exp: "Chủ ngữ số ít 'This exercise' đi với 'is', phủ định là 'is not'."
      },
      {
        topic: "to_be", level: "hard",
        q: "Tom and I _____ in the same class.",
        options: ["am", "is", "are", "be"], ans: 2,
        hint: "'Tom and I' là hai người (= We), đừng bị đánh lừa bởi chữ 'I' đứng sau!",
        exp: "'Tom and I' tương đương với chủ ngữ số nhiều 'We', nên phải dùng 'are', không dùng 'am'."
      },
      {
        topic: "to_be", level: "hard",
        q: "The news _____ very surprising.",
        options: ["are", "is", "am", "were"], ans: 1,
        hint: "'News' (tin tức) dù có chữ 's' nhưng là danh từ không đếm được.",
        exp: "'News' là danh từ không đếm được (luôn chia số ít), nên ta dùng 'is'."
      },
      {
        topic: "to_be", level: "hard",
        q: "Everyone in the room _____ quiet.",
        options: ["are", "is", "am", "be"], ans: 1,
        hint: "Đại từ bất định như 'Everyone', 'Somebody' luôn chia số ít hay số nhiều?",
        exp: "'Everyone' (mọi người) luôn đi với động từ chia ở số ít -> dùng 'is'."
      },
      {
        topic: "to_be", level: "hard",
        q: "My favorite subject _____ Mathematics.",
        options: ["are", "am", "is", "be"], ans: 2,
        hint: "Chủ ngữ chính là 'My favorite subject' (số ít).",
        exp: "'My favorite subject' là danh từ số ít (và 'Mathematics' là tên môn học cũng chia số ít), nên dùng 'is'."
      },

      // --- 2. HIỆN TẠI ĐƠN (12 câu) ---
      {
        topic: "present_simple", level: "basic",
        q: "I _____ to school every day.",
        options: ["go", "goes", "going", "went"], ans: 0,
        hint: "Chủ ngữ 'I' ở thì hiện tại đơn dùng động từ nguyên mẫu.",
        exp: "Với chủ ngữ 'I' và dấu hiệu 'every day', động từ giữ nguyên mẫu là 'go'."
      },
      {
        topic: "present_simple", level: "basic",
        q: "She _____ coffee every morning.",
        options: ["drink", "drinks", "drinking", "drank"], ans: 1,
        hint: "Chủ ngữ 'She' là ngôi thứ 3 số ít, động từ cần thêm s/es.",
        exp: "Thì hiện tại đơn với chủ ngữ 'She' -> động từ thêm 's' thành 'drinks'."
      },
      {
        topic: "present_simple", level: "basic",
        q: "They _____ football on weekends.",
        options: ["plays", "play", "playing", "played"], ans: 1,
        hint: "'They' là chủ ngữ số nhiều.",
        exp: "Với chủ ngữ số nhiều 'They' ở hiện tại đơn, động từ giữ nguyên mẫu 'play'."
      },
      {
        topic: "present_simple", level: "basic",
        q: "He _____ TV after dinner.",
        options: ["watch", "watchs", "watches", "watching"], ans: 2,
        hint: "Động từ kết thúc bằng '-ch' khi chia với 'He' thêm '-es'.",
        exp: "Động từ tận cùng bằng o, s, x, z, ch, sh khi đi với He/She/It phải thêm 'es' -> 'watches'."
      },
      {
        topic: "present_simple", level: "medium",
        q: "My sister _____ like spicy food.",
        options: ["don't", "doesn't", "isn't", "aren't"], ans: 1,
        hint: "'like' là động từ thường, chủ ngữ 'My sister' là số ít.",
        exp: "Phủ định của động từ thường với chủ ngữ số ít 'My sister' dùng trợ động từ 'doesn't'."
      },
      {
        topic: "present_simple", level: "medium",
        q: "_____ you speak English?",
        options: ["Are", "Does", "Do", "Is"], ans: 2,
        hint: "'speak' là động từ thường, chủ ngữ là 'you'.",
        exp: "Câu hỏi với động từ thường và chủ ngữ 'you' ở hiện tại đơn dùng trợ động từ 'Do'."
      },
      {
        topic: "present_simple", level: "medium",
        q: "Does he _____ in Da Nang?",
        options: ["lives", "live", "living", "lived"], ans: 1,
        hint: "Trong câu đã có trợ động từ 'Does' thì động từ chính chia thế nào?",
        exp: "Khi đã mượn trợ động từ 'Does', động từ chính phải trả về nguyên mẫu 'live'."
      },
      {
        topic: "present_simple", level: "medium",
        q: "The sun _____ in the east.",
        options: ["rise", "rises", "rising", "is rising"], ans: 1,
        hint: "Đây là một sự thật hiển nhiên.",
        exp: "Sự thật hiển nhiên dùng thì hiện tại đơn. 'The sun' là số ít nên chia 'rises'."
      },
      {
        topic: "present_simple", level: "hard",
        q: "She always _____ her homework before bed.",
        options: ["do", "does", "doing", "did"], ans: 1,
        hint: "Động từ 'do' đi với 'She' ở hiện tại đơn biến đổi thế nào?",
        exp: "'always' là dấu hiệu hiện tại đơn. 'do' tận cùng bằng 'o', đi với 'She' thêm 'es' thành 'does'."
      },
      {
        topic: "present_simple", level: "hard",
        q: "My father _____ to work by bus; he drives his car.",
        options: ["doesn't goes", "don't go", "doesn't go", "isn't go"], ans: 2,
        hint: "Chủ ngữ số ít phủ định dùng 'doesn't' + động từ nguyên mẫu.",
        exp: "Cấu trúc đúng là 'doesn't + V-nguyên mẫu' -> 'doesn't go'. Không dùng 'doesn't goes' hay 'isn't go'."
      },
      {
        topic: "present_simple", level: "hard",
        q: "Water _____ at 100 degrees Celsius.",
        options: ["boil", "boils", "is boiling", "boiled"], ans: 1,
        hint: "Quy luật khoa học luôn dùng thì hiện tại đơn. 'Water' là danh từ không đếm được.",
        exp: "Quy luật tự nhiên dùng hiện tại đơn. 'Water' chia như ngôi thứ 3 số ít -> 'boils'."
      },
      {
        topic: "present_simple", level: "hard",
        q: "What time _____ the train leave?",
        options: ["do", "is", "does", "are"], ans: 2,
        hint: "'leave' là động từ thường, 'the train' là danh từ số ít.",
        exp: "Lịch trình tàu xe dùng hiện tại đơn. 'the train' là số ít và có động từ thường 'leave' nên mượn trợ động từ 'does'."
      },

      // --- 3. HIỆN TẠI TIẾP DIỄN (12 câu) ---
      {
        topic: "present_continuous", level: "basic",
        q: "I _____ a book right now.",
        options: ["read", "am reading", "is reading", "reading"], ans: 1,
        hint: "'right now' là dấu hiệu của thì hiện tại tiếp diễn (am/is/are + V-ing).",
        exp: "Chủ ngữ 'I' kết hợp với thì hiện tại tiếp diễn phải có đủ 'am + V-ing' -> 'am reading'."
      },
      {
        topic: "present_continuous", level: "basic",
        q: "Look! It _____ outside.",
        options: ["rains", "rain", "is raining", "are raining"], ans: 2,
        hint: "Từ cảm thán 'Look!' báo hiệu hành động đang xảy ra ngay lúc nói.",
        exp: "Sau 'Look!' dùng hiện tại tiếp diễn. Chủ ngữ 'It' đi với 'is raining'."
      },
      {
        topic: "present_continuous", level: "basic",
        q: "They _____ dinner at the moment.",
        options: ["are having", "have", "is having", "having"], ans: 0,
        hint: "'at the moment' = ngay lúc này; chủ ngữ là 'They'.",
        exp: "Với 'They' và 'at the moment', ta chia hiện tại tiếp diễn là 'are having'."
      },
      {
        topic: "present_continuous", level: "basic",
        q: "She _____ to music now.",
        options: ["listens", "is listening", "are listening", "listen"], ans: 1,
        hint: "'now' là dấu hiệu thì hiện tại tiếp diễn.",
        exp: "Chủ ngữ 'She' đi với 'is' + V-ing -> 'is listening'."
      },
      {
        topic: "present_continuous", level: "medium",
        q: "Be quiet! The baby _____.",
        options: ["sleeps", "sleep", "is sleeping", "are sleeping"], ans: 2,
        hint: "'Be quiet!' (Giữ im lặng!) cho biết em bé đang ngủ ngay lúc này.",
        exp: "Hành động đang diễn ra lúc nói dùng hiện tại tiếp diễn -> 'is sleeping'."
      },
      {
        topic: "present_continuous", level: "medium",
        q: "_____ you watching TV right now?",
        options: ["Do", "Are", "Is", "Am"], ans: 1,
        hint: "Động từ trong câu là 'watching' (V-ing) và chủ ngữ là 'you'.",
        exp: "Câu hỏi thì hiện tại tiếp diễn đảo 'Are' lên trước 'you': Are you watching...?"
      },
      {
        topic: "present_continuous", level: "medium",
        q: "He _____ working today because he is sick.",
        options: ["doesn't", "isn't", "aren't", "not"], ans: 1,
        hint: "Phía sau có 'working' (V-ing), nên cần 'to be' phủ định.",
        exp: "Phủ định của hiện tại tiếp diễn với 'He' là 'isn't working'."
      },
      {
        topic: "present_continuous", level: "medium",
        q: "Listen! Someone _____ at the door.",
        options: ["knocks", "knock", "is knocking", "are knocking"], ans: 2,
        hint: "'Listen!' là dấu hiệu hiện tại tiếp diễn. 'Someone' chia số ít.",
        exp: "Sau 'Listen!' dùng hiện tại tiếp diễn, và 'Someone' luôn chia số ít -> 'is knocking'."
      },
      {
        topic: "present_continuous", level: "hard",
        q: "My brother is _____ in the pool right now.",
        options: ["swiming", "swimming", "swims", "swim"], ans: 1,
        hint: "Chú ý quy tắc gấp đôi phụ âm cuối khi thêm '-ing' vào động từ 'swim'.",
        exp: "'swim' có 1 âm tiết, kết thúc bằng nguyên âm + phụ âm (i + m), nên gấp đôi chữ 'm' -> 'swimming'."
      },
      {
        topic: "present_continuous", level: "hard",
        q: "Why are you _____ so fast?",
        options: ["runing", "run", "running", "runs"], ans: 2,
        hint: "Sau 'are you' cần V-ing; chú ý chính tả của 'run'.",
        exp: "Động từ 'run' khi thêm '-ing' phải gấp đôi phụ âm 'n' -> 'running'."
      },
      {
        topic: "present_continuous", level: "hard",
        q: "She usually wears jeans, but today she _____ a dress.",
        options: ["wears", "is wearing", "wearing", "wore"], ans: 1,
        hint: "Vế đầu là thói quen (usually), vế sau là sự việc tạm thời xảy ra hôm nay (today).",
        exp: "Hành động mang tính tạm thời khác với thói quen dùng thì hiện tại tiếp diễn -> 'is wearing'."
      },
      {
        topic: "present_continuous", level: "hard",
        q: "They are _____ a letter to their teacher.",
        options: ["writeing", "writting", "writing", "writes"], ans: 2,
        hint: "Động từ tận cùng bằng 'e' câm (write) khi thêm '-ing' thì bỏ 'e'.",
        exp: "'write' kết thúc bằng 'e' nên bỏ 'e' rồi thêm 'ing' -> 'writing' (không gấp đôi chữ t)."
      },

      // --- 4. QUÁ KHỨ ĐƠN (12 câu) ---
      {
        topic: "past_simple", level: "basic",
        q: "I _____ my grandparents yesterday.",
        options: ["visit", "visits", "visited", "visiting"], ans: 2,
        hint: "'yesterday' (hôm qua) là dấu hiệu của thì quá khứ đơn.",
        exp: "'visit' là động từ có quy tắc, chia quá khứ đơn thêm '-ed' thành 'visited'."
      },
      {
        topic: "past_simple", level: "basic",
        q: "She _____ to Hanoi last week.",
        options: ["go", "goes", "went", "going"], ans: 2,
        hint: "'last week' là quá khứ; 'go' là động từ bất quy tắc.",
        exp: "Quá khứ của động từ bất quy tắc 'go' là 'went'."
      },
      {
        topic: "past_simple", level: "basic",
        q: "We _____ a great movie last night.",
        options: ["watch", "watched", "watching", "watches"], ans: 1,
        hint: "'last night' (tối qua) dùng quá khứ đơn.",
        exp: "'watch' là động từ có quy tắc -> quá khứ đơn là 'watched'."
      },
      {
        topic: "past_simple", level: "basic",
        q: "He _____ very tired yesterday.",
        options: ["is", "are", "was", "were"], ans: 2,
        hint: "Quá khứ của động từ 'to be' với chủ ngữ số ít 'He'.",
        exp: "Trong quá khứ đơn, 'He/She/It/I' đi với 'was'."
      },
      {
        topic: "past_simple", level: "medium",
        q: "They _____ play football yesterday because of the rain.",
        options: ["don't", "doesn't", "didn't", "weren't"], ans: 2,
        hint: "'play' là động từ thường ở quá khứ đơn.",
        exp: "Phủ định của động từ thường ở quá khứ đơn dùng 'didn't + V-nguyên mẫu'."
      },
      {
        topic: "past_simple", level: "medium",
        q: "Did you _____ breakfast this morning?",
        options: ["eat", "ate", "eaten", "eating"], ans: 0,
        hint: "Trong câu đã có trợ động từ 'Did'.",
        exp: "Khi đã có 'Did' ở câu hỏi quá khứ đơn, động từ chính luôn ở dạng nguyên mẫu -> 'eat'."
      },
      {
        topic: "past_simple", level: "medium",
        q: "Where _____ you last Sunday?",
        options: ["was", "were", "did", "are"], ans: 1,
        hint: "Câu này không có động từ thường mà hỏi về địa điểm, chủ ngữ là 'you'.",
        exp: "Quá khứ của to be với chủ ngữ 'you' là 'were': Where were you last Sunday?"
      },
      {
        topic: "past_simple", level: "medium",
        q: "She _____ a new laptop two days ago.",
        options: ["buy", "buys", "buyed", "bought"], ans: 3,
        hint: "'two days ago' là quá khứ đơn; 'buy' là động từ bất quy tắc.",
        exp: "Quá khứ của 'buy' là 'bought' (không có từ 'buyed')."
      },
      {
        topic: "past_simple", level: "hard",
        q: "He didn't _____ to the party last night.",
        options: ["came", "come", "coming", "comes"], ans: 1,
        hint: "Sau 'didn't' động từ luôn trở về nguyên mẫu.",
        exp: "Cấu trúc phủ định quá khứ đơn: S + didn't + V-nguyên mẫu -> 'didn't come' (không dùng 'didn't came')."
      },
      {
        topic: "past_simple", level: "hard",
        q: "My sister _____ English in 2022.",
        options: ["studyed", "studied", "studys", "study"], ans: 1,
        hint: "Động từ kết thúc bằng phụ âm + 'y' khi thêm '-ed' biến đổi thế nào?",
        exp: "'study' tận cùng bằng phụ âm 'd' + 'y', nên đổi 'y' thành 'i' rồi thêm 'ed' -> 'studied'."
      },
      {
        topic: "past_simple", level: "hard",
        q: "I _____ him at the supermarket an hour ago.",
        options: ["see", "seed", "saw", "seen"], ans: 2,
        hint: "'an hour ago' dùng quá khứ đơn; 'see' là động từ bất quy tắc.",
        exp: "Quá khứ đơn (V2) của 'see' là 'saw' ('seen' là V3 dùng cho thì hoàn thành)."
      },
      {
        topic: "past_simple", level: "hard",
        q: "The car _____ suddenly in front of the school.",
        options: ["stoped", "stopped", "stops", "stopping"], ans: 1,
        hint: "Chú ý quy tắc gấp đôi phụ âm cuối với động từ 'stop'.",
        exp: "'stop' có 1 âm tiết kết thúc bằng nguyên âm + phụ âm (o + p) nên gấp đôi chữ 'p' -> 'stopped'."
      },

      // --- 5. THERE IS / THERE ARE (12 câu) ---
      {
        topic: "there_is_are", level: "basic",
        q: "_____ a book on the table.",
        options: ["There is", "There are", "There am", "They are"], ans: 0,
        hint: "'a book' là danh từ số ít.",
        exp: "Danh từ số ít 'a book' đi với 'There is'."
      },
      {
        topic: "there_is_are", level: "basic",
        q: "_____ three apples in the basket.",
        options: ["There is", "There are", "It is", "There be"], ans: 1,
        hint: "'three apples' là danh từ số nhiều.",
        exp: "Danh từ số nhiều 'three apples' đi với 'There are'."
      },
      {
        topic: "there_is_are", level: "basic",
        q: "_____ a big dog in the yard.",
        options: ["There are", "There is", "Are there", "There were"], ans: 1,
        hint: "Câu khẳng định với danh từ số ít 'a big dog'.",
        exp: "'a big dog' là số ít nên ta dùng 'There is'."
      },
      {
        topic: "there_is_are", level: "basic",
        q: "_____ many students in my class.",
        options: ["There is", "There are", "Is there", "It is"], ans: 1,
        hint: "'many students' là danh từ số nhiều.",
        exp: "Danh từ đếm được số nhiều 'many students' dùng với 'There are'."
      },
      {
        topic: "there_is_are", level: "medium",
        q: "_____ any milk in the fridge?",
        options: ["Are there", "Is there", "There is", "There are"], ans: 1,
        hint: "Đây là câu hỏi và 'milk' là danh từ không đếm được.",
        exp: "Danh từ không đếm được 'milk' chia số ít, câu hỏi đảo lên thành 'Is there...?'."
      },
      {
        topic: "there_is_are", level: "medium",
        q: "There _____ any chairs in this room.",
        options: ["isn't", "aren't", "is", "are"], ans: 1,
        hint: "Có từ 'any' (thường dùng trong câu phủ định) và 'chairs' là số nhiều.",
        exp: "Với danh từ số nhiều 'chairs' ở câu phủ định (có 'any'), ta dùng 'aren't'."
      },
      {
        topic: "there_is_are", level: "medium",
        q: "_____ any parks near your house?",
        options: ["Is there", "Are there", "There are", "Do there"], ans: 1,
        hint: "Câu hỏi với danh từ số nhiều 'parks'.",
        exp: "Câu hỏi với danh từ số nhiều 'parks' dùng 'Are there...?'."
      },
      {
        topic: "there_is_are", level: "medium",
        q: "There _____ some water in the bottle.",
        options: ["are", "is", "aren't", "be"], ans: 1,
        hint: "'water' (nước) là danh từ không đếm được.",
        exp: "Danh từ không đếm được 'water' luôn đi với động từ số ít -> 'There is'."
      },
      {
        topic: "there_is_are", level: "hard",
        q: "There _____ some important information in this email.",
        options: ["are", "is", "aren't", "be"], ans: 1,
        hint: "'information' (thông tin) trong tiếng Anh là danh từ không đếm được.",
        exp: "'information' là danh từ không đếm được (không có dạng số nhiều) nên luôn đi với động từ số ít -> 'There is'."
      },
      {
        topic: "there_is_are", level: "hard",
        q: "There _____ many children playing in the park right now.",
        options: ["is", "are", "isn't", "am"], ans: 1,
        hint: "'children' là dạng số nhiều bất quy tắc của 'child', và 'right now' là hiện tại.",
        exp: "'children' là danh từ số nhiều nên đi với 'There are'."
      },
      {
        topic: "there_is_are", level: "hard",
        q: "There _____ a lot of traffic on the street today.",
        options: ["are", "is", "aren't", "were"], ans: 1,
        hint: "'traffic' (giao thông) là danh từ không đếm được.",
        exp: "Dù có 'a lot of', 'traffic' là danh từ không đếm được nên luôn chia số ít -> 'There is'."
      },
      {
        topic: "there_is_are", level: "hard",
        q: "There _____ many people waiting at the bus stop.",
        options: ["is", "are", "isn't", "was"], ans: 1,
        hint: "'people' là danh từ số nhiều (số ít là 'person').",
        exp: "'people' là danh từ số nhiều bất quy tắc, nên đi với 'There are'."
      },

      // --- 6. A / AN / SOME / ANY (12 câu) ---
      {
        topic: "quantifiers", level: "basic",
        q: "I want to eat _____ apple.",
        options: ["a", "an", "some", "any"], ans: 1,
        hint: "'apple' là danh từ số ít bắt đầu bằng nguyên âm 'a'.",
        exp: "Trước danh từ đếm được số ít bắt đầu bằng âm nguyên âm (u, e, o, a, i) ta dùng 'an'."
      },
      {
        topic: "quantifiers", level: "basic",
        q: "She has _____ new bike.",
        options: ["a", "an", "some", "any"], ans: 0,
        hint: "'new' bắt đầu bằng phụ âm 'n', 'bike' là số ít.",
        exp: "'new bike' là danh từ đếm được số ít và bắt đầu bằng phụ âm -> dùng 'a'."
      },
      {
        topic: "quantifiers", level: "basic",
        q: "There are _____ flowers in the vase.",
        options: ["a", "an", "some", "any"], ans: 2,
        hint: "Đây là câu khẳng định và 'flowers' là danh từ số nhiều.",
        exp: "Trong câu khẳng định với danh từ số nhiều, ta dùng 'some' (không dùng a/an cho số nhiều)."
      },
      {
        topic: "quantifiers", level: "basic",
        q: "I don't have _____ money.",
        options: ["a", "an", "some", "any"], ans: 3,
        hint: "Đây là câu phủ định ('don't have').",
        exp: "Trong câu phủ định, ta dùng 'any' trước danh từ không đếm được ('money') hoặc số nhiều."
      },
      {
        topic: "quantifiers", level: "medium",
        q: "Do you have _____ brothers or sisters?",
        options: ["a", "an", "some", "any"], ans: 3,
        hint: "Đây là câu hỏi thông thường với danh từ số nhiều.",
        exp: "Trong câu hỏi thông thường, ta dùng 'any'."
      },
      {
        topic: "quantifiers", level: "medium",
        q: "He bought _____ bread at the bakery.",
        options: ["a", "an", "some", "any"], ans: 2,
        hint: "'bread' (bánh mì) là danh từ không đếm được trong tiếng Anh, và đây là câu khẳng định.",
        exp: "'bread' không đếm được nên không dùng a/an; câu khẳng định nên dùng 'some'."
      },
      {
        topic: "quantifiers", level: "medium",
        q: "There isn't _____ sugar in my tea.",
        options: ["a", "an", "some", "any"], ans: 3,
        hint: "Câu phủ định ('isn't') với danh từ không đếm được 'sugar'.",
        exp: "Câu phủ định đi với 'any': There isn't any sugar."
      },
      {
        topic: "quantifiers", level: "medium",
        q: "She is _____ engineer.",
        options: ["a", "an", "some", "any"], ans: 1,
        hint: "Trước nghề nghiệp số ít dùng a/an; 'engineer' bắt đầu bằng nguyên âm 'e'.",
        exp: "'engineer' bắt đầu bằng âm nguyên âm /e/ nên dùng 'an'."
      },
      {
        topic: "quantifiers", level: "hard",
        q: "It took me _____ hour to finish the work.",
        options: ["a", "an", "some", "any"], ans: 1,
        hint: "Chữ 'h' trong 'hour' là âm câm (đọc là /ˈaʊər/).",
        exp: "Dùng 'a' hay 'an' dựa vào ÂM ĐỌC chứ không chỉ chữ viết. 'hour' có 'h' câm, đọc bắt đầu bằng nguyên âm -> dùng 'an'."
      },
      {
        topic: "quantifiers", level: "hard",
        q: "He is studying at _____ university in Vietnam.",
        options: ["a", "an", "some", "any"], ans: 0,
        hint: "'university' phát âm bắt đầu bằng âm /juː/ (phụ âm 'y'), không phải nguyên âm.",
        exp: "'university' đọc là /ˌjuːnɪˈvɜːrsəti/ (bắt đầu bằng bán nguyên âm/phụ âm /j/), nên dùng 'a', không dùng 'an'."
      },
      {
        topic: "quantifiers", level: "hard",
        q: "Would you like _____ tea?",
        options: ["a", "an", "some", "any"], ans: 2,
        hint: "Dù là câu hỏi nhưng đây là một lời mời lịch sự!",
        exp: "Trong câu hỏi mang tính lời mời hoặc đề nghị lịch sự (Would you like...?), ta dùng 'some' thay vì 'any'."
      },
      {
        topic: "quantifiers", level: "hard",
        q: "Can I have _____ water, please?",
        options: ["a", "an", "some", "any"], ans: 2,
        hint: "Đây là câu yêu cầu lịch sự và 'water' không đếm được.",
        exp: "Khi yêu cầu/xin lịch sự (Can I have...?) với mong đợi câu trả lời là 'có', ta dùng 'some'."
      },

      // --- 7. HOW MUCH / HOW MANY (12 câu) ---
      {
        topic: "how_much_many", level: "basic",
        q: "_____ books do you have?",
        options: ["How much", "How many", "How long", "How often"], ans: 1,
        hint: "'books' là danh từ đếm được số nhiều.",
        exp: "Danh từ đếm được số nhiều ('books') đi với 'How many'."
      },
      {
        topic: "how_much_many", level: "basic",
        q: "_____ water do you drink every day?",
        options: ["How many", "How much", "How old", "How far"], ans: 1,
        hint: "'water' (nước) là chất lỏng -> không đếm được.",
        exp: "Danh từ không đếm được ('water') đi với 'How much'."
      },
      {
        topic: "how_much_many", level: "basic",
        q: "_____ is this T-shirt?",
        options: ["How many", "How much", "How tall", "How long"], ans: 1,
        hint: "Câu này dùng để hỏi giá tiền.",
        exp: "Cấu trúc hỏi giá tiền luôn là 'How much is/are...?'."
      },
      {
        topic: "how_much_many", level: "basic",
        q: "_____ students are there in your class?",
        options: ["How much", "How many", "How old", "How"], ans: 1,
        hint: "'students' (học sinh) đếm được từng người.",
        exp: "'students' là danh từ đếm được số nhiều -> dùng 'How many'."
      },
      {
        topic: "how_much_many", level: "medium",
        q: "_____ sugar do you want in your coffee?",
        options: ["How many", "How much", "How long", "How often"], ans: 1,
        hint: "'sugar' (đường) là danh từ không đếm được.",
        exp: "Danh từ không đếm được 'sugar' luôn dùng với 'How much'."
      },
      {
        topic: "how_much_many", level: "medium",
        q: "_____ days are there in a week?",
        options: ["How much", "How many", "How long", "How far"], ans: 1,
        hint: "'days' là danh từ đếm được số nhiều (1 ngày, 2 ngày...).",
        exp: "'days' đếm được số nhiều nên dùng 'How many'."
      },
      {
        topic: "how_much_many", level: "medium",
        q: "_____ money do you need?",
        options: ["How many", "How much", "How old", "How often"], ans: 1,
        hint: "Trong tiếng Anh, từ 'money' là danh từ không đếm được!",
        exp: "Mặc dù ta đếm được tờ tiền (dollars, dong), bản thân từ 'money' là không đếm được -> dùng 'How much'."
      },
      {
        topic: "how_much_many", level: "medium",
        q: "_____ languages can you speak?",
        options: ["How much", "How many", "How long", "How far"], ans: 1,
        hint: "'languages' có 's' ở cuối -> danh từ đếm được số nhiều.",
        exp: "'languages' là danh từ đếm được số nhiều nên dùng 'How many'."
      },
      {
        topic: "how_much_many", level: "hard",
        q: "_____ cups of coffee do you drink a day?",
        options: ["How much", "How many", "How long", "How often"], ans: 1,
        hint: "'coffee' không đếm được, NHƯNG danh từ đứng ngay sau là 'cups' (tách/ly) có đếm được không?",
        exp: "'cups' (những tách cà phê) là đơn vị đếm được số nhiều, nên phải dùng 'How many cups of coffee'."
      },
      {
        topic: "how_much_many", level: "hard",
        q: "_____ time do we have before the exam?",
        options: ["How many", "How much", "How old", "How far"], ans: 1,
        hint: "'time' mang nghĩa 'thời gian' là không đếm được (khác với 'times' = số lần).",
        exp: "'time' (thời gian nói chung) là danh từ không đếm được nên dùng 'How much time'."
      },
      {
        topic: "how_much_many", level: "hard",
        q: "_____ homework do you have tonight?",
        options: ["How many", "How much", "How long", "How often"], ans: 1,
        hint: "'homework' (bài tập về nhà) trong tiếng Anh là danh từ không đếm được.",
        exp: "'homework' không có dạng số nhiều và không đếm được -> dùng 'How much homework'."
      },
      {
        topic: "how_much_many", level: "hard",
        q: "_____ people were at the concert?",
        options: ["How much", "How many", "How long", "How old"], ans: 1,
        hint: "'people' là dạng số nhiều của 'person'.",
        exp: "'people' là danh từ đếm được số nhiều (dù không có chữ 's') -> dùng 'How many'."
      },
      // --- 8. CÂU MẪU SẮP XẾP CÂU (ORDER) & VIẾT LẠI CÂU (REWRITE) ---
      {"type": "order", "topic": "to_be", "level": "basic", "q": "Sắp xếp các từ sau thành câu hoàn chỉnh:", "words": ["My", "brother", "is", "a", "doctor."], "answer": "My brother is a doctor.", "translation": "Anh trai tôi là một bác sĩ.", "hint": "Chủ ngữ số ít 'My brother' đi với 'is'.", "exp": "Cấu trúc khẳng định với to be: S + is + a/an + nghề nghiệp."},
      {"type": "order", "topic": "to_be", "level": "medium", "q": "Sắp xếp các từ sau thành câu hỏi hoàn chỉnh:", "words": ["Are", "your", "friends", "from", "Da Nang?"], "answer": "Are your friends from Da Nang?", "translation": "Bạn bè của bạn đến từ Đà Nẵng phải không?", "hint": "Câu hỏi đảo động từ to be 'Are' lên đầu câu.", "exp": "Với chủ ngữ số nhiều 'your friends', câu hỏi dùng 'Are + S + ...?'."},
      {"type": "order", "topic": "to_be", "level": "hard", "q": "Sắp xếp các từ sau thành câu hoàn chỉnh:", "words": ["Everyone", "in", "this", "office", "is", "busy."], "answer": "Everyone in this office is busy.", "translation": "Mọi người trong văn phòng này đều bận rộn.", "hint": "'Everyone' luôn chia động từ số ít 'is'.", "exp": "Đại từ bất định 'Everyone' đi với động từ to be số ít 'is'."},
      {"type": "order", "topic": "present_simple", "level": "basic", "q": "Sắp xếp các từ sau thành câu hoàn chỉnh:", "words": ["She", "drinks", "green", "tea", "every", "morning."], "answer": "She drinks green tea every morning.", "translation": "Cô ấy uống trà xanh mỗi sáng.", "hint": "Thói quen hiện tại đơn: S + V(s/es) + O + thời gian.", "exp": "Chủ ngữ 'She' chia động từ thêm 's' -> 'drinks'."},
      {"type": "order", "topic": "present_simple", "level": "medium", "q": "Sắp xếp các từ sau thành câu hỏi hoàn chỉnh:", "words": ["Does", "your", "sister", "work", "near", "here?"], "answer": "Does your sister work near here?", "translation": "Chị gái bạn có làm việc gần đây không?", "hint": "Câu hỏi hiện tại đơn: Does + S (số ít) + V-nguyên mẫu?", "exp": "Đã mượn trợ động từ 'Does' nên động từ 'work' giữ nguyên mẫu."},
      {"type": "order", "topic": "present_simple", "level": "hard", "q": "Sắp xếp các từ sau thành câu hoàn chỉnh:", "words": ["The", "morning", "train", "leaves", "at", "seven", "o'clock."], "answer": "The morning train leaves at seven o'clock.", "translation": "Chuyến tàu sáng khởi hành lúc bảy giờ.", "hint": "Lịch trình tàu xe dùng hiện tại đơn với 'leaves'.", "exp": "Chủ ngữ số ít 'The morning train' chia hiện tại đơn là 'leaves'."},
      {"type": "order", "topic": "present_continuous", "level": "basic", "q": "Sắp xếp các từ sau thành câu hoàn chỉnh:", "words": ["They", "are", "cooking", "dinner", "right", "now."], "answer": "They are cooking dinner right now.", "translation": "Họ đang nấu bữa tối ngay lúc này.", "hint": "Hiện tại tiếp diễn: S + are + V-ing + O + right now.", "exp": "'right now' dùng thì hiện tại tiếp diễn 'are cooking'."},
      {"type": "order", "topic": "present_continuous", "level": "medium", "q": "Sắp xếp các từ sau thành câu hỏi hoàn chỉnh:", "words": ["Are", "you", "waiting", "for", "the", "bus?"], "answer": "Are you waiting for the bus?", "translation": "Bạn đang đợi xe buýt phải không?", "hint": "Đảo 'Are' lên trước chủ ngữ 'you'.", "exp": "Câu hỏi hiện tại tiếp diễn: Are + you + waiting...?"},
      {"type": "order", "topic": "present_continuous", "level": "hard", "q": "Sắp xếp các từ sau thành câu hoàn chỉnh:", "words": ["Look!", "The", "kids", "are", "swimming", "in", "the", "pool."], "answer": "Look! The kids are swimming in the pool.", "translation": "Nhìn kìa! Bọn trẻ đang bơi trong hồ bơi.", "hint": "Đặt 'Look!' ở đầu câu rồi đến chủ ngữ số nhiều 'The kids'.", "exp": "Sau 'Look!' dùng hiện tại tiếp diễn: 'are swimming'."},
      {"type": "order", "topic": "past_simple", "level": "basic", "q": "Sắp xếp các từ sau thành câu hoàn chỉnh:", "words": ["We", "visited", "our", "uncle", "last", "weekend."], "answer": "We visited our uncle last weekend.", "translation": "Cuối tuần trước chúng tôi đã thăm chú của mình.", "hint": "Quá khứ đơn: S + V-ed + O + last weekend.", "exp": "'last weekend' là dấu hiệu quá khứ đơn -> 'visited'."},
      {"type": "order", "topic": "past_simple", "level": "medium", "q": "Sắp xếp các từ sau thành câu phủ định hoàn chỉnh:", "words": ["He", "didn't", "buy", "that", "jacket", "yesterday."], "answer": "He didn't buy that jacket yesterday.", "translation": "Hôm qua anh ấy đã không mua chiếc áo khoác đó.", "hint": "Phủ định quá khứ đơn: S + didn't + V-nguyên mẫu.", "exp": "Sau 'didn't', động từ 'buy' giữ nguyên mẫu."},
      {"type": "order", "topic": "past_simple", "level": "hard", "q": "Sắp xếp các từ sau thành câu hỏi hoàn chỉnh:", "words": ["Where", "did", "they", "go", "on", "their", "vacation?"], "answer": "Where did they go on their vacation?", "translation": "Họ đã đi đâu vào kỳ nghỉ của mình?", "hint": "Từ để hỏi 'Where' + did + S + V-nguyên mẫu?", "exp": "Câu hỏi có từ để hỏi ở quá khứ đơn: Where + did + they + go...?"},
      {"type": "order", "topic": "there_is_are", "level": "basic", "q": "Sắp xếp các từ sau thành câu hoàn chỉnh:", "words": ["There", "is", "a", "lamp", "on", "the", "desk."], "answer": "There is a lamp on the desk.", "translation": "Có một chiếc đèn trên bàn làm việc.", "hint": "Danh từ số ít 'a lamp' đi với 'There is'.", "exp": "Cấu trúc: There is + a/an + danh từ số ít + vị trí."},
      {"type": "order", "topic": "there_is_are", "level": "medium", "q": "Sắp xếp các từ sau thành câu hỏi hoàn chỉnh:", "words": ["Are", "there", "any", "pharmacies", "near", "this", "hotel?"], "answer": "Are there any pharmacies near this hotel?", "translation": "Gần khách sạn này có hiệu thuốc nào không?", "hint": "Câu hỏi với danh từ số nhiều 'pharmacies' dùng 'Are there'.", "exp": "Cấu trúc câu hỏi số nhiều: Are there + any + N-số nhiều?"},
      {"type": "order", "topic": "there_is_are", "level": "hard", "q": "Sắp xếp các từ sau thành câu hoàn chỉnh:", "words": ["There", "is", "a", "lot", "of", "traffic", "today."], "answer": "There is a lot of traffic today.", "translation": "Hôm nay có rất nhiều xe cộ giao thông.", "hint": "'traffic' là danh từ không đếm được nên đi với 'There is'.", "exp": "Danh từ không đếm được 'traffic' luôn chia số ít với 'There is'."},
      {"type": "order", "topic": "quantifiers", "level": "basic", "q": "Sắp xếp các từ sau thành câu hoàn chỉnh:", "words": ["She", "bought", "some", "fresh", "oranges", "today."], "answer": "She bought some fresh oranges today.", "translation": "Hôm nay cô ấy đã mua một ít cam tươi.", "hint": "Câu khẳng định dùng 'some' trước danh từ số nhiều 'fresh oranges'.", "exp": "'some' dùng trong câu khẳng định với danh từ đếm được số nhiều."},
      {"type": "order", "topic": "quantifiers", "level": "medium", "q": "Sắp xếp các từ sau thành câu phủ định hoàn chỉnh:", "words": ["We", "don't", "have", "any", "coffee", "left."], "answer": "We don't have any coffee left.", "translation": "Chúng tôi không còn chút cà phê nào nữa.", "hint": "Câu phủ định dùng 'any' trước danh từ không đếm được 'coffee'.", "exp": "Trong câu phủ định ('don't have'), ta dùng 'any'."},
      {"type": "order", "topic": "quantifiers", "level": "hard", "q": "Sắp xếp các từ sau thành câu mời lịch sự:", "words": ["Would", "you", "like", "some", "orange", "juice?"], "answer": "Would you like some orange juice?", "translation": "Bạn có muốn uống chút nước cam không?", "hint": "Lời mời lịch sự 'Would you like...?' luôn dùng 'some'.", "exp": "Trong câu mời lịch sự, dùng 'some' thay vì 'any'."},
      {"type": "order", "topic": "how_much_many", "level": "basic", "q": "Sắp xếp các từ sau thành câu hỏi hoàn chỉnh:", "words": ["How", "many", "apples", "are", "in", "the", "fridge?"], "answer": "How many apples are in the fridge?", "translation": "Có bao nhiêu quả táo trong tủ lạnh?", "hint": "'apples' đếm được số nhiều -> dùng 'How many'.", "exp": "Cấu trúc: How many + N-số nhiều + are...?"},
      {"type": "order", "topic": "how_much_many", "level": "medium", "q": "Sắp xếp các từ sau thành câu hỏi giá tiền:", "words": ["How", "much", "is", "this", "blue", "backpack?"], "answer": "How much is this blue backpack?", "translation": "Chiếc ba lô màu xanh này giá bao nhiêu?", "hint": "Hỏi giá tiền của 1 vật số ít dùng 'How much is...?'", "exp": "Cấu trúc hỏi giá: How much + is + danh từ số ít?"},
      {"type": "order", "topic": "how_much_many", "level": "hard", "q": "Sắp xếp các từ sau thành câu hỏi hoàn chỉnh:", "words": ["How", "many", "cups", "of", "tea", "do", "you", "drink?"], "answer": "How many cups of tea do you drink?", "translation": "Bạn uống bao nhiêu tách trà?", "hint": "'cups' là đơn vị đếm được số nhiều nên dùng 'How many'.", "exp": "Dù 'tea' không đếm được, 'cups' đếm được nên dùng 'How many cups of tea'."},
      {"type": "rewrite", "topic": "to_be", "level": "basic", "q": "Viết lại câu sau sang dạng phủ định:", "prompt": "She is a nurse.", "instruction": "Đổi sang câu phủ định (-)", "answers": ["She is not a nurse.", "She isn't a nurse."], "translation": "Cô ấy không phải là y tá.", "hint": "Thêm 'not' ngay sau 'is' (hoặc viết tắt 'isn't').", "exp": "Phủ định của 'is' là 'is not' hoặc 'isn't'."},
      {"type": "rewrite", "topic": "to_be", "level": "medium", "q": "Viết lại câu sau sang dạng câu hỏi:", "prompt": "They are ready for the trip.", "instruction": "Đổi sang câu nghi vấn (?)", "answers": ["Are they ready for the trip?"], "translation": "Họ đã sẵn sàng cho chuyến đi chưa?", "hint": "Đảo 'Are' lên đầu câu trước 'they'.", "exp": "Câu nghi vấn với to be đảo 'Are' lên trước chủ ngữ."},
      {"type": "rewrite", "topic": "to_be", "level": "hard", "q": "Viết lại câu sau thay chủ ngữ 'I' bằng 'Tom and I':", "prompt": "I am in the meeting room.", "instruction": "Đổi chủ ngữ thành 'Tom and I'", "answers": ["Tom and I are in the meeting room."], "translation": "Tom và tôi đang ở trong phòng họp.", "hint": "'Tom and I' là 2 người (= We) nên phải đổi 'am' thành 'are'.", "exp": "Chủ ngữ số nhiều 'Tom and I' đi với động từ to be 'are'."},
      {"type": "rewrite", "topic": "present_simple", "level": "basic", "q": "Viết lại câu sau sang dạng phủ định:", "prompt": "He plays tennis on Sundays.", "instruction": "Đổi sang câu phủ định (-)", "answers": ["He doesn't play tennis on Sundays.", "He does not play tennis on Sundays."], "translation": "Anh ấy không chơi quần vợt vào các ngày Chủ nhật.", "hint": "Dùng 'doesn't' và đưa 'plays' về nguyên mẫu 'play'.", "exp": "Phủ định hiện tại đơn ngôi thứ 3 số ít: S + doesn't + V-nguyên mẫu."},
      {"type": "rewrite", "topic": "present_simple", "level": "medium", "q": "Viết lại câu sau sang dạng câu hỏi:", "prompt": "You live near the beach.", "instruction": "Đổi sang câu nghi vấn (?)", "answers": ["Do you live near the beach?"], "translation": "Bạn sống gần bãi biển phải không?", "hint": "Mượn trợ động từ 'Do' đặt đầu câu.", "exp": "Câu hỏi hiện tại đơn với chủ ngữ 'you': Do + you + V-nguyên mẫu?"},
      {"type": "rewrite", "topic": "present_simple", "level": "hard", "q": "Viết lại câu sau thay chủ ngữ 'They' bằng 'She':", "prompt": "They watch the news after dinner.", "instruction": "Đổi chủ ngữ thành 'She'", "answers": ["She watches the news after dinner."], "translation": "Cô ấy xem tin tức sau bữa tối.", "hint": "Động từ kết thúc bằng '-ch' đi với 'She' phải thêm '-es'.", "exp": "Với chủ ngữ 'She', động từ 'watch' chia thành 'watches'."},
      {"type": "rewrite", "topic": "present_continuous", "level": "basic", "q": "Viết lại câu sau sang dạng phủ định:", "prompt": "It is raining outside.", "instruction": "Đổi sang câu phủ định (-)", "answers": ["It is not raining outside.", "It isn't raining outside."], "translation": "Bên ngoài trời không đang mưa.", "hint": "Thêm 'not' sau 'is' (hoặc dùng 'isn't').", "exp": "Phủ định hiện tại tiếp diễn: S + isn't + V-ing."},
      {"type": "rewrite", "topic": "present_continuous", "level": "medium", "q": "Viết lại câu sau sang dạng câu hỏi:", "prompt": "She is reading a novel now.", "instruction": "Đổi sang câu nghi vấn (?)", "answers": ["Is she reading a novel now?"], "translation": "Bây giờ cô ấy có đang đọc tiểu thuyết không?", "hint": "Đảo 'Is' lên trước chủ ngữ 'she'.", "exp": "Câu hỏi hiện tại tiếp diễn đảo 'Am/Is/Are' lên đầu câu."},
      {"type": "rewrite", "topic": "present_continuous", "level": "hard", "q": "Viết lại câu sau dùng thì Hiện tại tiếp diễn với 'right now':", "prompt": "He runs in the park every morning.", "instruction": "Đổi sang hiện tại tiếp diễn với 'right now'", "answers": ["He is running in the park right now."], "translation": "Ngay lúc này anh ấy đang chạy bộ trong công viên.", "hint": "Dùng 'is running' (nhớ gấp đôi chữ 'n') và đổi 'every morning' thành 'right now'.", "exp": "'run' thêm '-ing' gấp đôi phụ âm cuối thành 'running'."},
      {"type": "rewrite", "topic": "past_simple", "level": "basic", "q": "Viết lại câu sau sang thì Quá khứ đơn với 'yesterday':", "prompt": "I visit my aunt every Sunday.", "instruction": "Đổi sang quá khứ đơn với 'yesterday'", "answers": ["I visited my aunt yesterday."], "translation": "Hôm qua tôi đã đến thăm dì của mình.", "hint": "Chia 'visit' thành 'visited' và thay 'every Sunday' bằng 'yesterday'.", "exp": "Động từ có quy tắc 'visit' chia quá khứ đơn là 'visited'."},
      {"type": "rewrite", "topic": "past_simple", "level": "medium", "q": "Viết lại câu sau sang dạng phủ định:", "prompt": "She went to the market yesterday.", "instruction": "Đổi sang câu phủ định (-)", "answers": ["She didn't go to the market yesterday.", "She did not go to the market yesterday."], "translation": "Hôm qua cô ấy đã không đi chợ.", "hint": "Dùng 'didn't' và đưa 'went' về nguyên mẫu 'go'.", "exp": "Sau 'didn't', động từ luôn trở về dạng nguyên mẫu 'go'."},
      {"type": "rewrite", "topic": "past_simple", "level": "hard", "q": "Viết lại câu sau sang dạng câu hỏi:", "prompt": "They bought a new camera last week.", "instruction": "Đổi sang câu nghi vấn (?)", "answers": ["Did they buy a new camera last week?"], "translation": "Tuần trước họ đã mua một chiếc máy ảnh mới phải không?", "hint": "Mượn 'Did' đặt đầu câu và đưa 'bought' về nguyên mẫu 'buy'.", "exp": "Câu hỏi quá khứ đơn: Did + S + V-nguyên mẫu ('buy')?"},
      {"type": "rewrite", "topic": "there_is_are", "level": "basic", "q": "Viết lại câu sau sang dạng phủ định:", "prompt": "There is a cafe on this street.", "instruction": "Đổi sang câu phủ định (-)", "answers": ["There isn't a cafe on this street.", "There is not a cafe on this street."], "translation": "Không có quán cà phê nào trên con phố này.", "hint": "Đổi 'There is' thành 'There isn't' hoặc 'There is not'.", "exp": "Phủ định của 'There is' là 'There isn't / There is not'."},
      {"type": "rewrite", "topic": "there_is_are", "level": "medium", "q": "Viết lại câu sau sang dạng câu hỏi:", "prompt": "There are some parks in this city.", "instruction": "Đổi sang câu nghi vấn (?) (nhớ đổi 'some' thành 'any')", "answers": ["Are there any parks in this city?"], "translation": "Trong thành phố này có công viên nào không?", "hint": "Đảo 'Are' lên trước 'there' và đổi 'some' thành 'any'.", "exp": "Câu hỏi với danh từ số nhiều: Are there + any + N-số nhiều?"},
      {"type": "rewrite", "topic": "there_is_are", "level": "hard", "q": "Viết lại câu sau dùng cấu trúc 'There are':", "prompt": "This building has twenty rooms.", "instruction": "Viết lại bắt đầu bằng 'There are'", "answers": ["There are twenty rooms in this building."], "translation": "Có hai mươi căn phòng trong tòa nhà này.", "hint": "Dùng 'There are twenty rooms in this building.'", "exp": "Chuyển từ 'have/has' sang cấu trúc chỉ sự tồn tại 'There are + N-số nhiều + địa điểm'."},
      {"type": "rewrite", "topic": "quantifiers", "level": "basic", "q": "Viết lại câu sau sang dạng phủ định:", "prompt": "I have some eggs in the kitchen.", "instruction": "Đổi sang câu phủ định (-) (nhớ đổi 'some' thành 'any')", "answers": ["I don't have any eggs in the kitchen.", "I do not have any eggs in the kitchen."], "translation": "Tôi không còn quả trứng nào trong bếp.", "hint": "Dùng 'don't have' và đổi 'some' sang 'any'.", "exp": "Trong câu phủ định, 'some' chuyển thành 'any'."},
      {"type": "rewrite", "topic": "quantifiers", "level": "medium", "q": "Viết lại câu sau sang dạng câu hỏi thông thường:", "prompt": "She has some time today.", "instruction": "Đổi sang câu nghi vấn (?) (nhớ đổi 'some' thành 'any')", "answers": ["Does she have any time today?"], "translation": "Hôm nay cô ấy có chút thời gian nào không?", "hint": "Mượn 'Does', đưa 'has' về 'have', đổi 'some' thành 'any'.", "exp": "Câu hỏi hiện tại đơn: Does she have any time today?"},
      {"type": "rewrite", "topic": "quantifiers", "level": "hard", "q": "Viết lại câu sau thành lời mời lịch sự dùng 'Would you like':", "prompt": "Do you want some hot tea?", "instruction": "Viết lại bắt đầu bằng 'Would you like'", "answers": ["Would you like some hot tea?"], "translation": "Bạn có muốn uống chút trà nóng không?", "hint": "Giữ nguyên 'some' trong lời mời lịch sự 'Would you like...?'.", "exp": "Lời mời lịch sự luôn dùng 'Would you like some...?'."},
      {"type": "rewrite", "topic": "how_much_many", "level": "basic", "q": "Đặt câu hỏi cho phần số lượng với 'How many':", "prompt": "There are five chairs in the room.", "instruction": "Hỏi số lượng ghế bắt đầu bằng 'How many'", "answers": ["How many chairs are there in the room?"], "translation": "Có bao nhiêu chiếc ghế trong phòng?", "hint": "Cấu trúc: How many + chairs + are there + in the room?", "exp": "Hỏi số lượng danh từ đếm được số nhiều dùng 'How many + N-số nhiều + are there...?'."},
      {"type": "rewrite", "topic": "how_much_many", "level": "medium", "q": "Viết lại câu hỏi giá tiền bắt đầu bằng 'How much':", "prompt": "What is the price of this jacket?", "instruction": "Viết lại bắt đầu bằng 'How much'", "answers": ["How much is this jacket?"], "translation": "Chiếc áo khoác này giá bao nhiêu?", "hint": "Cấu trúc hỏi giá gọn nhất: How much is + vật số ít?", "exp": "'What is the price of X?' tương đương với 'How much is X?'."},
      {"type": "rewrite", "topic": "how_much_many", "level": "hard", "q": "Đặt câu hỏi cho phần lượng nước với 'How much':", "prompt": "He drinks two liters of water every day.", "instruction": "Hỏi lượng nước bắt đầu bằng 'How much water'", "answers": ["How much water does he drink every day?"], "translation": "Mỗi ngày anh ấy uống bao nhiêu nước?", "hint": "How much water + does + he + drink + every day?", "exp": "'water' không đếm được nên dùng 'How much water' + trợ động từ 'does' + V-nguyên mẫu."}
    ];

    // Dịch nghĩa tiếng Việt cho câu hỏi trong ngân hàng (khóa = nội dung câu hỏi tiếng Anh)
    const BANK_TRANSLATIONS = {
      "I _____ a university student.": "Tôi là sinh viên đại học.",
      "She _____ very happy today.": "Hôm nay cô ấy rất vui.",
      "They _____ my best friends.": "Họ là những người bạn thân nhất của tôi.",
      "The cat _____ on the sofa.": "Con mèo đang ở trên ghế sofa.",
      "_____ you ready for the test?": "Bạn đã sẵn sàng cho bài kiểm tra chưa?",
      "My parents _____ at home right now.": "Bố mẹ tôi hiện không có ở nhà.",
      "Where _____ your brother?": "Anh/em trai của bạn đang ở đâu?",
      "This exercise _____ not difficult.": "Bài tập này không khó.",
      "Tom and I _____ in the same class.": "Tom và tôi học cùng một lớp.",
      "The news _____ very surprising.": "Tin này rất đáng ngạc nhiên.",
      "Everyone in the room _____ quiet.": "Mọi người trong phòng đều im lặng.",
      "My favorite subject _____ Mathematics.": "Môn học yêu thích của tôi là Toán.",
      "I _____ to school every day.": "Tôi đi học mỗi ngày.",
      "She _____ coffee every morning.": "Cô ấy uống cà phê mỗi sáng.",
      "They _____ football on weekends.": "Họ chơi bóng đá vào cuối tuần.",
      "He _____ TV after dinner.": "Anh ấy xem TV sau bữa tối.",
      "My sister _____ like spicy food.": "Chị/em gái tôi không thích đồ ăn cay.",
      "_____ you speak English?": "Bạn có nói được tiếng Anh không?",
      "Does he _____ in Da Nang?": "Anh ấy có sống ở Đà Nẵng không?",
      "The sun _____ in the east.": "Mặt trời mọc ở hướng đông.",
      "She always _____ her homework before bed.": "Cô ấy luôn làm bài tập về nhà trước khi đi ngủ.",
      "My father _____ to work by bus; he drives his car.": "Bố tôi không đi làm bằng xe buýt; ông ấy tự lái xe hơi.",
      "Water _____ at 100 degrees Celsius.": "Nước sôi ở 100 độ C.",
      "What time _____ the train leave?": "Tàu rời đi lúc mấy giờ?",
      "I _____ a book right now.": "Bây giờ tôi đang đọc sách.",
      "Look! It _____ outside.": "Nhìn kìa! Bên ngoài trời đang mưa.",
      "They _____ dinner at the moment.": "Lúc này họ đang ăn tối.",
      "She _____ to music now.": "Bây giờ cô ấy đang nghe nhạc.",
      "Be quiet! The baby _____.": "Im lặng nào! Em bé đang ngủ.",
      "_____ you watching TV right now?": "Bây giờ bạn có đang xem TV không?",
      "He _____ working today because he is sick.": "Hôm nay anh ấy không đi làm vì bị ốm.",
      "Listen! Someone _____ at the door.": "Nghe kìa! Có ai đó đang gõ cửa.",
      "My brother is _____ in the pool right now.": "Anh/em trai tôi đang bơi trong hồ bơi.",
      "Why are you _____ so fast?": "Sao bạn chạy nhanh vậy?",
      "She usually wears jeans, but today she _____ a dress.": "Cô ấy thường mặc quần jeans, nhưng hôm nay cô ấy đang mặc váy.",
      "They are _____ a letter to their teacher.": "Họ đang viết thư cho giáo viên của mình.",
      "I _____ my grandparents yesterday.": "Hôm qua tôi đã đến thăm ông bà.",
      "She _____ to Hanoi last week.": "Tuần trước cô ấy đã đi Hà Nội.",
      "We _____ a great movie last night.": "Tối qua chúng tôi đã xem một bộ phim hay.",
      "He _____ very tired yesterday.": "Hôm qua anh ấy rất mệt.",
      "They _____ play football yesterday because of the rain.": "Hôm qua họ không chơi bóng đá vì trời mưa.",
      "Did you _____ breakfast this morning?": "Sáng nay bạn đã ăn sáng chưa?",
      "Where _____ you last Sunday?": "Chủ nhật tuần trước bạn đã ở đâu?",
      "She _____ a new laptop two days ago.": "Hai ngày trước cô ấy đã mua một chiếc laptop mới.",
      "He didn't _____ to the party last night.": "Tối qua anh ấy đã không đến bữa tiệc.",
      "My sister _____ English in 2022.": "Chị/em gái tôi đã học tiếng Anh vào năm 2022.",
      "I _____ him at the supermarket an hour ago.": "Một giờ trước tôi đã thấy anh ấy ở siêu thị.",
      "The car _____ suddenly in front of the school.": "Chiếc xe bất ngờ dừng lại trước cổng trường.",
      "_____ a book on the table.": "Có một quyển sách trên bàn.",
      "_____ three apples in the basket.": "Có ba quả táo trong giỏ.",
      "_____ a big dog in the yard.": "Có một con chó lớn trong sân.",
      "_____ many students in my class.": "Có nhiều học sinh trong lớp tôi.",
      "_____ any milk in the fridge?": "Trong tủ lạnh có sữa không?",
      "There _____ any chairs in this room.": "Trong phòng này không có cái ghế nào.",
      "_____ any parks near your house?": "Gần nhà bạn có công viên nào không?",
      "There _____ some water in the bottle.": "Có một ít nước trong chai.",
      "There _____ some important information in this email.": "Có một số thông tin quan trọng trong email này.",
      "There _____ many children playing in the park right now.": "Bây giờ có nhiều trẻ em đang chơi trong công viên.",
      "There _____ a lot of traffic on the street today.": "Hôm nay có rất nhiều xe cộ trên đường.",
      "There _____ many people waiting at the bus stop.": "Có nhiều người đang đợi ở trạm xe buýt.",
      "I want to eat _____ apple.": "Tôi muốn ăn một quả táo.",
      "She has _____ new bike.": "Cô ấy có một chiếc xe đạp mới.",
      "There are _____ flowers in the vase.": "Có một vài bông hoa trong bình.",
      "I don't have _____ money.": "Tôi không có tiền.",
      "Do you have _____ brothers or sisters?": "Bạn có anh chị em nào không?",
      "He bought _____ bread at the bakery.": "Anh ấy đã mua một ít bánh mì ở tiệm bánh.",
      "There isn't _____ sugar in my tea.": "Trong trà của tôi không có đường.",
      "She is _____ engineer.": "Cô ấy là một kỹ sư.",
      "It took me _____ hour to finish the work.": "Tôi mất một giờ để hoàn thành công việc.",
      "He is studying at _____ university in Vietnam.": "Anh ấy đang học tại một trường đại học ở Việt Nam.",
      "Would you like _____ tea?": "Bạn có muốn uống chút trà không?",
      "Can I have _____ water, please?": "Làm ơn cho tôi xin chút nước.",
      "_____ books do you have?": "Bạn có bao nhiêu quyển sách?",
      "_____ water do you drink every day?": "Mỗi ngày bạn uống bao nhiêu nước?",
      "_____ is this T-shirt?": "Chiếc áo thun này giá bao nhiêu?",
      "_____ students are there in your class?": "Lớp bạn có bao nhiêu học sinh?",
      "_____ sugar do you want in your coffee?": "Bạn muốn bao nhiêu đường trong cà phê?",
      "_____ days are there in a week?": "Một tuần có bao nhiêu ngày?",
      "_____ money do you need?": "Bạn cần bao nhiêu tiền?",
      "_____ languages can you speak?": "Bạn nói được bao nhiêu ngôn ngữ?",
      "_____ cups of coffee do you drink a day?": "Mỗi ngày bạn uống bao nhiêu tách cà phê?",
      "_____ time do we have before the exam?": "Chúng ta còn bao nhiêu thời gian trước kỳ thi?",
      "_____ homework do you have tonight?": "Tối nay bạn có bao nhiêu bài tập về nhà?",
      "_____ people were at the concert?": "Có bao nhiêu người ở buổi hòa nhạc?"
};
    DEFAULT_QUESTION_BANK.forEach(item => {
      if (!item.translation && BANK_TRANSLATIONS[item.q]) {
        item.translation = BANK_TRANSLATIONS[item.q];
      }
    });
