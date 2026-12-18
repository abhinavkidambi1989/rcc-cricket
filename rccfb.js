// Firebase sign-in + database adapter for the RCC app.
// Exposes window.RCC = { ready: Promise<{db,user,admin}>, signOut(), user, admin }
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, sendSignInLinkToEmail,
  isSignInWithEmailLink, signInWithEmailLink, signOut, setPersistence, browserLocalPersistence } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { initializeFirestore, persistentLocalCache, collection, doc, onSnapshot, setDoc, deleteDoc, getDoc }
  from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const app = initializeApp(window.FIREBASE_CONFIG);
const auth = getAuth(app);
let fs;
try { fs = initializeFirestore(app, { localCache: persistentLocalCache() }); }
catch (e) { fs = initializeFirestore(app, {}); }

// Firestore can't hold arrays inside arrays (scorecards use them), so each document is stored as JSON text.
const dec = d => (d && typeof d.j === 'string') ? JSON.parse(d.j) : d;
const enc = o => ({ j: JSON.stringify(o) });
const ref = p => doc(fs, ...p.split('/'));
const db = {
  collection: c => ({ onSnapshot: (cb, err) => onSnapshot(collection(fs, c),
    s => cb({ docs: s.docs.map(d => ({ id: d.id, data: () => dec(d.data()) })) }), err) }),
  doc: p => ({ set: o => setDoc(ref(p), enc(o)), delete: () => deleteDoc(ref(p)) })
};

const OWNER = (window.RCC_OWNER || '').toLowerCase();
const gate = () => document.getElementById('gate');
const msg = t => { const e = document.getElementById('gmsg'); if (e) e.textContent = t || ''; };
let resolveReady; const ready = new Promise(r => resolveReady = r);
window.RCC = { ready, user: null, admin: false, signOut: () => signOut(auth).then(() => location.reload()) };

async function isAdmin(u) {
  const e = (u.email || '').toLowerCase();
  if (!e || !u.emailVerified) return false;
  if (e === OWNER) return true;
  try { return (await getDoc(doc(fs, 'admins', e))).exists(); } catch (x) { return false; }
}

setPersistence(auth, browserLocalPersistence).catch(() => {});

// Finish an email-link sign-in when the member opens the link from their inbox
if (isSignInWithEmailLink(auth, location.href)) {
  let email = ''; try { email = localStorage.getItem('rcc-email') || ''; } catch (e) {}
  const finish = em => signInWithEmailLink(auth, em, location.href)
    .then(() => { try { localStorage.removeItem('rcc-email'); } catch (e) {} history.replaceState(null, '', location.pathname + location.hash); })
    .catch(e => msg('That sign-in link has expired or was already used. Ask for a new one.'));
  if (email) finish(email);
  else window.__finishLink = finish; // gate asks for the address (link opened on another device)
}

let started = false;
onAuthStateChanged(auth, async u => {
  if (!u) { document.body.classList.remove('signed', 'admin'); gate().hidden = false;
    if (window.__finishLink) { msg('Confirm your email address to finish signing in.'); document.getElementById('gconfirm').hidden = false; }
    return; }
  gate().hidden = true;
  window.RCC.user = u;
  window.RCC.admin = await isAdmin(u);
  document.body.classList.add('signed');
  document.body.classList.toggle('admin', window.RCC.admin);
  if (!started) { started = true; resolveReady({ db, user: u, admin: window.RCC.admin }); }
});

// Gate buttons
document.getElementById('ggoogle').onclick = () => {
  msg('');
  signInWithPopup(auth, new GoogleAuthProvider()).catch(e => {
    if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request')
      msg('Google sign-in did not finish (' + (e.code || 'error') + '). Try the email link instead.');
  });
};
document.getElementById('gform').onsubmit = ev => {
  ev.preventDefault();
  const em = document.getElementById('gemail').value.trim();
  if (!/^\S+@\S+\.\S+$/.test(em)) return msg('Enter your email address.');
  if (window.__finishLink) return window.__finishLink(em);
  msg('Sending…');
  sendSignInLinkToEmail(auth, em, { url: location.origin + location.pathname, handleCodeInApp: true })
    .then(() => { try { localStorage.setItem('rcc-email', em); } catch (e) {} msg('Check your inbox for a sign-in link from RCC Cricket (look in spam too). Open it on this phone.'); })
    .catch(e => msg(e.code === 'auth/quota-exceeded' ? 'Email sign-in is busy today — please use Google sign-in, or try again tomorrow.' : 'Could not send the email (' + (e.code || 'error') + ').'));
};
