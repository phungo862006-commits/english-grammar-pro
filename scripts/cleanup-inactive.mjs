// Script dọn tài khoản 'user' ngưng hoạt động quá N ngày (mặc định 3 ngày)
// Xóa sạch cả Firestore (users + deviceLocks) lẫn Firebase Auth để trả lại suất miễn phí.
import admin from "firebase-admin";

const rawCred = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!rawCred) {
  console.error("Thiếu biến môi trường FIREBASE_SERVICE_ACCOUNT (JSON Service Account).");
  process.exit(1);
}

admin.initializeApp({
  credential: admin.credential.cert(JSON.parse(rawCred))
});

const db = admin.firestore();
const auth = admin.auth();

async function main() {
  const cfgRef = db.collection("system").doc("config");
  const cfgSnap = await cfgRef.get();
  const inactiveDays = Number(cfgSnap.exists ? (cfgSnap.data().inactiveDays ?? 3) : 3);
  const cutoffMs = Date.now() - inactiveDays * 24 * 60 * 60 * 1000;

  const usersSnap = await db.collection("users").get();
  let deleted = 0;

  for (const docSnap of usersSnap.docs) {
    const u = docSnap.data();
    if (u.role !== "user") continue; // Miễn trừ admin & manager
    if (!u.lastActiveMs || Number(u.lastActiveMs) >= cutoffMs) continue;

    if (u.deviceId) {
      await db.collection("deviceLocks").doc(u.deviceId).delete().catch(() => {});
    }
    await docSnap.ref.delete().catch(() => {});
    await auth.deleteUser(u.uid).catch(() => {});
    deleted++;
    console.log(`Đã xóa tài khoản quá hạn: ${u.accountId || u.uid} (${u.email || ""})`);
  }

  const remaining = Math.max(0, usersSnap.size - deleted);
  await cfgRef.set({ currentUsers: remaining }, { merge: true });
  console.log(`Hoàn tất! Đã dọn ${deleted} tài khoản quá ${inactiveDays} ngày. Còn lại ${remaining} tài khoản.`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
