// 로그인과 저장(파이어베이스). 설정값이 없으면 이 기기에만 저장합니다.
import { firebaseConfig } from './firebase-config.js';

const V = '10.12.2';
const EMAIL_KEY = 'prayer-email-for-signin';

export function cloudConfigured() {
  return !!(firebaseConfig && firebaseConfig.apiKey && firebaseConfig.projectId);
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

  // 메일로 받은 로그인 링크로 들어온 경우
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
    save(uid, data) { return F.setDoc(F.doc(db, 'prayer_users', uid), data); }
  };
}
