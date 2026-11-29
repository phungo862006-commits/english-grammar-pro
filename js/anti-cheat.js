// =========================================================
// ANTI-CHEAT.JS — GIÁM SÁT PHÒNG THI PHÍA TRÌNH DUYỆT
// Bắt chuyển tab, mất tiêu điểm (cửa sổ nổi/thanh trạng thái), thoát toàn màn hình,
// chia đôi màn hình, copy/paste và dịch tự động; tự động thu bài sau N vi phạm (mặc định 3)
// =========================================================

window.AntiCheat = (() => {
  let active = false;
  let maxViolations = 3;
  let violations = [];
  let lastViolationTs = 0;
  let initialWidth = 0;
  let initialHeight = 0;
  let onViolationCb = null;
  let onAutoSubmitCb = null;
  let translateObserver = null;
  let sidebarCheckInterval = null;

  function recordViolation(type, detail) {
    if (!active) return;
    const now = Date.now();
    // Chống ghi trùng nhiều sự kiện liên tiếp trong 1.8 giây (vd blur + visibilitychange cùng lúc)
    if (now - lastViolationTs < 1800) return;
    lastViolationTs = now;

    const entry = {
      type,
      detail,
      at: new Date().toISOString()
    };
    violations.push(entry);

    if (typeof onViolationCb === "function") {
      onViolationCb(entry, violations.length, maxViolations);
    }

    if (maxViolations > 0 && violations.length >= maxViolations) {
      stop();
      if (typeof onAutoSubmitCb === "function") {
        onAutoSubmitCb(violations, `Vi phạm quy chế thi ${violations.length}/${maxViolations} lần (${detail})`);
      }
      return;
    }

    showWarningOverlay(detail, violations.length, maxViolations);
  }

  function showWarningOverlay(detail, count, limit) {
    const overlay = document.getElementById("anticheat-warning-overlay");
    const msgEl = document.getElementById("anticheat-warning-msg");
    const countEl = document.getElementById("anticheat-warning-count");
    if (!overlay || !msgEl || !countEl) return;

    msgEl.textContent = detail;
    countEl.textContent = limit > 0
      ? `Cảnh cáo lần ${count} / ${limit} (đạt ${limit} lần hệ thống sẽ tự động thu bài!)`
      : `Đã ghi nhận vi phạm lần ${count} và gửi về màn hình Giáo viên.`;
    overlay.classList.remove("hidden");
  }

  async function dismissWarningAndResume() {
    const overlay = document.getElementById("anticheat-warning-overlay");
    if (overlay) overlay.classList.add("hidden");
    await requestFullscreenSafe();
  }

  async function requestFullscreenSafe() {
    try {
      const el = document.documentElement;
      if (!document.fullscreenElement && el.requestFullscreen) {
        await el.requestFullscreen();
      }
    } catch (_) {}
  }

  function exitFullscreenSafe() {
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    } catch (_) {}
  }

  function handleVisibilityChange() {
    if (document.hidden) {
      recordViolation("tab_switch", "Bạn vừa chuyển sang tab hoặc ứng dụng khác.");
    }
  }

  function handleWindowBlur() {
    recordViolation("window_blur", "Cửa sổ thi mất tiêu điểm (có thể do mở cửa sổ nổi, kéo thanh trạng thái hoặc chuyển ứng dụng).");
  }

  function handleFullscreenChange() {
    if (active && !document.fullscreenElement) {
      recordViolation("fullscreen_exit", "Bạn vừa thoát khỏi chế độ toàn màn hình.");
    }
  }

  function checkSidebarOrSplitScreen() {
    if (!active) return;
    const dw = Math.abs(window.innerWidth - initialWidth);
    const dh = Math.abs(window.innerHeight - initialHeight);
    const sidebarGap = (window.outerWidth && window.innerWidth) ? (window.outerWidth - window.innerWidth) : 0;
    if (sidebarGap > 150) {
      recordViolation("sidebar_detected", "Phát hiện mở thanh bên (Sidebar / Copilot) hoặc thu hẹp cửa sổ trình duyệt.");
      return;
    }
    if (initialWidth > 0 && (dw > 120 || dh > 120)) {
      recordViolation("screen_resize", "Phát hiện thay đổi kích thước màn hình (chia đôi màn hình / cửa sổ nổi / thanh bên).");
    }
  }

  function handleResize() {
    checkSidebarOrSplitScreen();
  }

  function handleCopyPaste(e) {
    if (!active) return;
    e.preventDefault();
    recordViolation("copy_paste", "Không được phép sao chép / dán nội dung trong khi thi.");
  }

  function handleContextMenu(e) {
    if (!active) return;
    e.preventDefault();
  }

  function handleKeyDown(e) {
    if (!active) return;
    const key = (e.key || "").toLowerCase();
    const blockedDevTools =
      e.key === "F12" ||
      (e.ctrlKey && e.shiftKey && ["i", "j", "c"].includes(key)) ||
      (e.ctrlKey && ["u", "c", "v", "x"].includes(key));
    if (blockedDevTools) {
      e.preventDefault();
      recordViolation("shortcut_blocked", "Phát hiện tổ hợp phím bị cấm trong phòng thi.");
    }
  }

  function startTranslateObserver() {
    stopTranslateObserver();
    const htmlEl = document.documentElement;
    htmlEl.setAttribute("translate", "no");
    document.body.classList.add("notranslate");

    translateObserver = new MutationObserver(mutations => {
      if (!active) return;
      for (const m of mutations) {
        if (m.type === "attributes" && m.attributeName === "class") {
          const cls = htmlEl.className || "";
          if (cls.includes("translated-ltr") || cls.includes("translated-rtl")) {
            recordViolation("auto_translate", "Phát hiện trình duyệt bật dịch trang tự động.");
            break;
          }
        }
        if (m.type === "childList") {
          for (const node of m.addedNodes) {
            if (node.nodeName === "FONT" || (node.className && String(node.className).includes("goog-te"))) {
              recordViolation("auto_translate", "Phát hiện công cụ dịch tự động can thiệp vào đề thi.");
              return;
            }
          }
        }
      }
    });

    translateObserver.observe(htmlEl, { attributes: true, attributeFilter: ["class", "lang"] });
    const examArea = document.getElementById("view-exam-take");
    if (examArea) {
      translateObserver.observe(examArea, { childList: true, subtree: true });
    }
  }

  function stopTranslateObserver() {
    if (translateObserver) {
      translateObserver.disconnect();
      translateObserver = null;
    }
    document.body.classList.remove("notranslate");
  }

  async function start({ limit = 3, onViolation = null, onAutoSubmit = null } = {}) {
    stop();
    active = true;
    maxViolations = Number(limit) || 0;
    violations = [];
    lastViolationTs = Date.now(); // miễn 1.8s đầu lúc bật fullscreen
    onViolationCb = onViolation;
    onAutoSubmitCb = onAutoSubmit;

    await requestFullscreenSafe();
    initialWidth = window.innerWidth;
    initialHeight = window.innerHeight;

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleWindowBlur);
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    window.addEventListener("resize", handleResize);
    document.addEventListener("copy", handleCopyPaste);
    document.addEventListener("cut", handleCopyPaste);
    document.addEventListener("paste", handleCopyPaste);
    document.addEventListener("contextmenu", handleContextMenu);
    document.addEventListener("keydown", handleKeyDown);
    startTranslateObserver();
    clearInterval(sidebarCheckInterval);
    sidebarCheckInterval = setInterval(checkSidebarOrSplitScreen, 2500);
  }

  function stop() {
    active = false;
    clearInterval(sidebarCheckInterval);
    sidebarCheckInterval = null;
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    window.removeEventListener("blur", handleWindowBlur);
    document.removeEventListener("fullscreenchange", handleFullscreenChange);
    window.removeEventListener("resize", handleResize);
    document.removeEventListener("copy", handleCopyPaste);
    document.removeEventListener("cut", handleCopyPaste);
    document.removeEventListener("paste", handleCopyPaste);
    document.removeEventListener("contextmenu", handleContextMenu);
    document.removeEventListener("keydown", handleKeyDown);
    stopTranslateObserver();
    document.getElementById("anticheat-warning-overlay")?.classList.add("hidden");
    exitFullscreenSafe();
  }

  return {
    start,
    stop,
    dismissWarningAndResume,
    requestFullscreenSafe,
    getViolations: () => [...violations],
    isActive: () => active
  };
})();
