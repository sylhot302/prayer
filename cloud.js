// 로그인·저장·푸시 알림(파이어베이스). 설정값이 없으면 이 기기에만 저장합니다.
import { firebaseConfig, vapidKey } from './firebase-config.js';

const V = '10.12.2';
const EMAIL_KEY = 'prayer-email-for-signin';
const DEVICE_KEY = 'prayer-device-id';

export function cloudConfigured() {
  return !!(firebaseConfig && firebaseConfig.apiKey && firebaseConfig.projectId);
}

function deviceId() {
  let id = null;
  try { id = localStorage.getItem(DEVICE_KEY); } catch (e) {}
  if (!id) {
    id = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    try { localStorage.setItem(DEVICE_KEY, id); } catch (e) {}
  }
  return id;
}

function deviceLabel() {
  const ua = navigator.userAgent;
  const os = /iPhone|iPad/.test(ua) ? '아이폰' : /Android/.test(ua) ? '안드로이드' : /Mac/.test(ua) ? '맥' : /Windows/.test(ua) ? '윈도우' : '기기';
  const br = /Edg\//.test(ua) ? '엣지' : /Chrome\//.test(ua) ? '크롬' : /Safari\//.test(ua) ? '사파리' : '브라우저';
  return os + ' · ' + br;
}

export async function initCloud(onUser, onError) {
  if (!cloudConfigured()) return null;
  const [{ initializeApp }, A, F] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`)
  ]);
  const app = initializeApp(firebaseConfig);
  const auth = A.getAuth(app);
  auth.languageCode = 'ko';
  const db = F.getFirestore(app);
  let M = null, messaging = null;
  async function loadMessaging() {
    if (messaging) return messaging;
    M = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-messaging.js`);
    if (!(await M.isSupported())) throw new Error('unsupported');
    messaging = M.getMessaging(app);
    return messaging;
  }

  if (A.isSignInWithEmailLink(auth, window.location.href)) {
    let email = null;
    try { email = localStorage.getItem(EMAIL_KEY); } catch (e) {}
    if (!email) email = window.prompt('로그인 링크를 받은 이메일 주소를 다시 입력해 주세요');
    if (email) {
      try {
        await A.signInWithEmailLink(auth, email.trim(), window.location.href);
        try { localStorage.removeItem(EMAIL_KEY); } catch (e) {}
      } catch (e) { onError && onError(e); }
    }
    window.history.replaceState(null, '', window.location.pathname);
  }

  A.onAuthStateChanged(auth, u => onUser(u));

  return {
    async google() {
      const p = new A.GoogleAuthProvider();
      try { await A.signInWithPopup(auth, p); }
      catch (e) {
        if (e && (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment')) {
          await A.signInWithRedirect(auth, p);
        } else throw e;
      }
    },
    async email(address) {
      await A.sendSignInLinkToEmail(auth, address, {
        url: window.location.origin + window.location.pathname,
        handleCodeInApp: true
      });
      try { localStorage.setItem(EMAIL_KEY, address); } catch (e) {}
    },
    logout() { return A.signOut(auth); },
    async load(uid) {
      const s = await F.getDoc(F.doc(db, 'prayer_users', uid));
      return s.exists() ? s.data() : null;
    },
    save(uid, data) { return F.setDoc(F.doc(db, 'prayer_users', uid), data); },
    watch(uid, cb) {
      return F.onSnapshot(F.doc(db, 'prayer_users', uid), s => { if (!s.metadata.hasPendingWrites) cb(s.exists() ? s.data() : null); }, () => {});
    },

    // 사용자 수 집계: 이름·기도 내용 없이 숫자만
    async ping(info) {
      const id = deviceId();
      let firstDay = null;
      try { firstDay = localStorage.getItem('prayer-stat-first'); } catch (e) {}
      if (!firstDay) { firstDay = info.today; try { localStorage.setItem('prayer-stat-first', firstDay); } catch (e) {} }
      await F.setDoc(F.doc(db, 'prayer_stats_devices', id), {
        firstDay, lastDay: info.today, last: F.serverTimestamp(),
        loggedIn: !!info.uid, push: !!info.push, prayers: info.prayers | 0, platform: deviceLabel().slice(0, 19)
      });
      if (info.uid) await F.setDoc(F.doc(db, 'prayer_stats_users', info.uid), { prayers: info.prayers | 0, last: F.serverTimestamp() });
    },
    async adminStats(today) {
      const dev = F.collection(db, 'prayer_stats_devices'), us = F.collection(db, 'prayer_stats_users');
      const week = F.Timestamp.fromMillis(Date.now() - 7 * 864e5);
      const lim = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('시간 초과')), ms))]);
      const c = q => lim(F.getCountFromServer(q).then(s => s.data().count), 15000);
      const s = q => lim(F.getAggregateFromServer(q, { s: F.sum('prayers') }).then(r => r.data().s || 0), 15000);
      const jobs = {
        devices: c(dev), todayN: c(F.query(dev, F.where('lastDay', '==', today))),
        weekN: c(F.query(dev, F.where('last', '>=', week))), pushN: c(F.query(dev, F.where('push', '==', true))),
        accounts: c(us), pu: s(us), pd: s(F.query(dev, F.where('loggedIn', '==', false)))
      };
      const out = {}, errs = [];
      await Promise.all(Object.entries(jobs).map(([k, p]) => p.then(v => { out[k] = v; }, e => { out[k] = null; errs.push(k + ': ' + ((e && (e.code || e.message)) || e)); })));
      out.prayers = (out.pu == null && out.pd == null) ? null : (out.pu || 0) + (out.pd || 0);
      out.errors = errs;
      return out;
    },

    // 기도 카드 링크 (로그인 없이도 가능)
    async createCardLink(id, secret, imgs, from) {
      await F.setDoc(F.doc(db, 'prayer_card_keys', id), { secret });
      await F.setDoc(F.doc(db, 'prayer_cards', id), { imgs, from: (from || '').slice(0, 20), created: F.serverTimestamp(), off: false });
    },
    async closeCardLink(id, secret) {
      await F.setDoc(F.doc(db, 'prayer_cards', id), { imgs: [], from: '', created: F.serverTimestamp(), off: true, k: secret });
    },

    async pushSupported() {
      if (!vapidKey) return false;
      try { await loadMessaging(); return true; } catch (e) { return false; }
    },
    async enablePush(uid, swRegistration) {
      const m = await loadMessaging();
      const token = await M.getToken(m, { vapidKey, serviceWorkerRegistration: swRegistration });
      if (!token) throw new Error('no-token');
      await F.setDoc(F.doc(db, 'prayer_users', uid, 'devices', deviceId()), {
        token, enabled: true, label: deviceLabel(), updatedAt: Date.now()
      });
      return token;
    },
    async disablePush(uid, removeDevice) {
      const ref = F.doc(db, 'prayer_users', uid, 'devices', deviceId());
      if (removeDevice) { await F.deleteDoc(ref); return; }
      await F.setDoc(ref, { enabled: false, updatedAt: Date.now() }, { merge: true });
    }
  };
}
