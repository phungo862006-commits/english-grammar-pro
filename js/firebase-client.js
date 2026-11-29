// =========================================================
// FIREBASE CLIENT (v10 Modular SDK qua CDN) + VERSIONED CACHE
// =========================================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
  signOut,
  deleteUser,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  getDocs,
  addDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  increment
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";

const cfg = window.APP_CONFIG?.firebase || {};
const isConfigured = Boolean(
  cfg.apiKey &&
  cfg.projectId &&
  !String(cfg.apiKey).startsWith("YOUR_") &&
  !String(cfg.projectId).startsWith("YOUR_")
);

let app = null;
let auth = null;
let db = null;
let googleProvider = null;

if (isConfigured) {
  app = initializeApp(cfg);
  auth = getAuth(app);
  db = getFirestore(app);
  googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({ prompt: "select_account" });
}

function isQuotaExceededError(err) {
  if (!err) return false;
  const code = String(err.code || "").toLowerCase();
  const msg = String(err.message || "").toLowerCase();
  return code.includes("resource-exhausted") || msg.includes("quota exceeded") || msg.includes("resource_exhausted");
}

function handleFirebaseQuotaError(err) {
  if (isQuotaExceededError(err)) {
    if (typeof window.showToast === "function") {
      window.showToast("⚠️ Hệ thống tạm thời hết chỗ miễn phí hôm nay, vui lòng quay lại vào ngày mai.", "warn", 7000);
    }
    return true;
  }
  return false;
}

// --- CACHE NGÂN HÀNG ĐỀ & CHỦ ĐỀ THEO PHIÊN BẢN (TIẾT KIỆM >90% LƯỢT ĐỌC SPARK) ---
const CONTENT_CACHE_VER_KEY = "egb_cloud_content_ver_v1";

async function syncCloudContentDown() {
  if (!db) return;
  try {
    const metaRef = doc(db, "system", "contentMeta");
    const metaSnap = await getDoc(metaRef);
    if (!metaSnap.exists()) return;

    const meta = metaSnap.data();
    const remoteVer = Number(meta.version || 0);
    const localVer = Number(window.SafeStorage?.get(CONTENT_CACHE_VER_KEY, 0) || 0);

    // Nếu phiên bản không đổi -> dùng luôn dữ liệu cache ở localStorage (chỉ tốn đúng 1 lượt đọc!)
    if (remoteVer > 0 && remoteVer === localVer) return;

    const bundleRef = doc(db, "system", "contentBundle");
    const bundleSnap = await getDoc(bundleRef);
    if (!bundleSnap.exists()) return;

    const bundle = bundleSnap.data();
    let changed = false;

    if (Array.isArray(bundle.topics) && bundle.topics.length > 0) {
      window.SafeStorage.set(window.STORAGE_KEYS.CUSTOM_TOPICS, bundle.topics);
      if (typeof window.loadTopicsFromStorage === "function") window.loadTopicsFromStorage();
      changed = true;
    }

    if (Array.isArray(bundle.customQuestions)) {
      window.SafeStorage.set(window.STORAGE_KEYS.CUSTOM_QUESTIONS, bundle.customQuestions);
      if (typeof window.syncQuestionBank === "function") window.syncQuestionBank();
      changed = true;
    }

    window.SafeStorage.set(CONTENT_CACHE_VER_KEY, remoteVer);

    if (changed && typeof window.refreshAllTopicDependentViews === "function") {
      window.refreshAllTopicDependentViews();
      if (typeof window.syncDynamicBankCounts === "function") window.syncDynamicBankCounts();
    }
  } catch (err) {
    handleFirebaseQuotaError(err);
  }
}

async function syncCloudContentUp() {
  if (!db) return;
  if (!window.PlatformAuth || !window.PlatformAuth.canManageContent()) return;

  try {
    const newVersion = Date.now();
    const topicsToSave = Array.isArray(window.TOPICS) ? window.TOPICS : [];
    const customQsToSave = typeof window.getCustomBankQuestions === "function"
      ? window.getCustomBankQuestions()
      : [];

    await setDoc(doc(db, "system", "contentBundle"), {
      topics: topicsToSave,
      customQuestions: customQsToSave,
      updatedAt: serverTimestamp(),
      updatedBy: window.PlatformAuth.getCurrentUser()?.uid || ""
    });

    await setDoc(doc(db, "system", "contentMeta"), {
      version: newVersion,
      topicsCount: topicsToSave.length,
      customQuestionsCount: customQsToSave.length,
      updatedAt: serverTimestamp()
    }, { merge: true });

    window.SafeStorage.set(CONTENT_CACHE_VER_KEY, newVersion);
  } catch (err) {
    if (!handleFirebaseQuotaError(err)) {
      console.error("Cloud content sync error:", err);
    }
  }
}

window.syncCloudContentIfAuthorized = () => {
  if (isConfigured && window.PlatformAuth && window.PlatformAuth.isOnlineMode() && window.PlatformAuth.canManageContent()) {
    syncCloudContentUp();
  }
};

window.FB = {
  isConfigured,
  app,
  auth,
  db,
  googleProvider,
  // Auth helpers
  signInWithPopup,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
  signOut,
  deleteUser,
  onAuthStateChanged,
  // Firestore helpers
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  getDocs,
  addDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  increment,
  // App helpers
  isQuotaExceededError,
  handleFirebaseQuotaError,
  syncCloudContentDown,
  syncCloudContentUp
};

window.dispatchEvent(new CustomEvent("fb-ready"));
