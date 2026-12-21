/* Optional accounts: sign in with Google or an emailed link, and keep review progress,
   own translations and settings in the student's account so they follow them to any device.
   Without signing in everything keeps working on the one device, as before. */
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult,
  sendSignInLinkToEmail, isSignInWithEmailLink, signInWithEmailLink, signOut,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, collection, getDocs, addDoc, updateDoc, deleteDoc, query, where } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const app = initializeApp({
  apiKey: "AIzaSyBAu6MDsABBSFzXErsd2cjEMkRO-jyYW5o",
  authDomain: "suta-dhana.firebaseapp.com",
  projectId: "suta-dhana",
  storageBucket: "suta-dhana.firebasestorage.app",
  messagingSenderId: "835596158374",
  appId: "1:835596158374:web:64c8cec32920eb1e9bbb67",
});
const auth = getAuth(app);
const db = getFirestore(app);

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const EMAIL_KEY = "sdacct:email", TIMES_KEY = "sdacct:times";
// what travels with the account: everything the app keeps under "sd:", except the install hint
const synced = (k) => k && k.startsWith("sd:") && k !== "sd:a2hs";

let user = null, applying = false, pushTimer = null, dirty = {};
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { rawSet.call(localStorage, k, v); } catch (e) {} },
  keys() { try { return Object.keys(localStorage); } catch (e) { return []; } },
};
const times = () => { try { return JSON.parse(ls.get(TIMES_KEY) || "{}"); } catch (e) { return {}; } };

/* note every change the app makes, so it can be sent to the account */
const rawSet = Storage.prototype.setItem;
Storage.prototype.setItem = function (k, v) {
  rawSet.call(this, k, v);
  if (this !== window.localStorage || applying || !synced(k)) return;
  const t = times(); t[k] = Date.now(); ls.set(TIMES_KEY, JSON.stringify(t));
  if (user) { dirty[k] = { v: String(v), t: t[k] }; schedulePush(); }
};

function schedulePush() { clearTimeout(pushTimer); pushTimer = setTimeout(push, 1500); }
async function push() {
  if (!user || !Object.keys(dirty).length) return;
  const batch = dirty; dirty = {};
  try { await setDoc(doc(db, "users", user.uid), { data: batch, updated: Date.now() }, { merge: true }); }
  catch (e) { Object.assign(dirty, batch, dirty); setStatus("Couldn’t save to your account just now; it will try again."); }
}
addEventListener("pagehide", push);
addEventListener("online", push);

/* review cards: keep, card by card, the one reviewed most recently */
function mergeCards(a, b) {
  let x = {}, y = {};
  try { x = JSON.parse(a || "{}"); } catch (e) {}
  try { y = JSON.parse(b || "{}"); } catch (e) {}
  const out = { ...x };
  for (const [id, c] of Object.entries(y)) if (!out[id] || (c && (c.last || 0) > (out[id].last || 0))) out[id] = c;
  return JSON.stringify(out);
}

/* first sign-in on a device: combine what is here with what the account already holds */
async function sync() {
  setStatus("Syncing…");
  const snap = await getDoc(doc(db, "users", user.uid));
  const cloud = (snap.exists() && snap.data().data) || {};
  const t = times(), up = {};
  const keys = new Set([...ls.keys().filter(synced), ...Object.keys(cloud)]);
  applying = true;
  for (const k of keys) {
    const local = ls.get(k), c = cloud[k];
    const lt = t[k] || 0;
    let v;
    if (c == null) v = local;
    else if (local == null) v = c.v;
    else if (k.endsWith(":cards")) v = mergeCards(local, c.v);
    else v = (c.t || 0) >= lt ? c.v : local;
    if (v == null) continue;
    if (v !== local) ls.set(k, v);
    const nt = Math.max(lt, (c && c.t) || 0) || Date.now();
    t[k] = nt;
    if (!c || c.v !== v) up[k] = { v, t: nt };
  }
  applying = false;
  ls.set(TIMES_KEY, JSON.stringify(t));
  if (Object.keys(up).length) await setDoc(doc(db, "users", user.uid), { data: up, updated: Date.now() }, { merge: true });
  setStatus("");
  dispatchEvent(new HashChangeEvent("hashchange"));   // redraw with the combined progress
}

/* ---------------- header button and sign-in window ---------------- */
const ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>`;
const G_ICON = `<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>`;

function renderButton() {
  const row = $("#top .brandrow");
  if (!row || $("#acctBtn", row)) return;
  const b = document.createElement("button");
  b.id = "acctBtn"; b.type = "button"; b.className = "tourbtn acctbtn";
  b.innerHTML = user ? `${ICON}<span>Account</span>${qDot() ? `<i class="mq-dot" aria-hidden="true"></i>` : ""}` : `${ICON}<span>Sign in</span>`;
  b.setAttribute("aria-label", user ? (qDot() ? "Your account (something new)" : "Your account") : "Sign in to save your progress");
  b.onclick = openWin;
  let wrap = $(".topbtns", row);
  if (!wrap) {
    wrap = document.createElement("div"); wrap.className = "topbtns";
    const tour = $("#tourBtn", row);
    if (tour) { tour.replaceWith(wrap); wrap.append(tour); } else row.append(wrap);
  }
  wrap.prepend(b);
}
new MutationObserver(renderButton).observe($("#top"), { childList: true, subtree: true });
const refreshButton = () => { $("#acctBtn")?.remove(); renderButton(); };

let win;
function openWin(mode) {
  if (!win) {
    win = document.createElement("div");
    win.className = "gmodal acct"; win.hidden = true;
    win.innerHTML = `<div class="gmodal-box" role="dialog" aria-modal="true" aria-labelledby="acTitle"><button class="icon gm-x" aria-label="Close">×</button><div class="ac-body"></div></div>`;
    document.body.append(win);
    win.addEventListener("click", (e) => { if (e.target === win || e.target.closest(".gm-x")) closeWin(); });
    addEventListener("keydown", (e) => { if (e.key === "Escape" && !win.hidden) closeWin(); });
  }
  const body = $(".ac-body", win);
  if (mode === "confirm") {
    body.innerHTML = `<h2 id="acTitle">Finish signing in</h2>
      <p>You opened the sign-in link on a different device or browser. Please type your email address once more.</p>
      <form class="ac-form" id="acConfirm"><label class="sr" for="acEm2">Email</label>
        <input id="acEm2" type="email" required autocomplete="email" placeholder="you@example.com">
        <button class="btn primary" type="submit">Sign in</button></form>
      <p class="ac-st" id="acSt" role="status"></p>`;
    $("#acConfirm").onsubmit = (e) => { e.preventDefault(); finishEmail($("#acEm2").value.trim()); };
  } else if (user) {
    const acc = `<p class="ac-st" id="acSt" role="status"></p>
      <button class="btn" id="acOut" type="button">Sign out</button>
      <p class="ac-small">Signing out keeps a copy of your progress on this device.</p>`;
    const mine = !isMor() && myQs && myQs.length;
    body.innerHTML = isMor() ? `<h2 id="acTitle">Your account</h2>
      <p>Signed in as <b>${esc(user.email || user.displayName || "")}</b>.</p>
      <div id="acQs">${morQsHtml()}</div>
      <hr class="mq-hr">${acc}`
      : mine ? `<h2 id="acTitle">Your questions</h2>
      <div id="acQs">${myQsHtml()}</div>
      <hr class="mq-hr"><p class="mq-acc">Signed in as <b>${esc(user.email || user.displayName || "")}</b>. Your review progress, your own translations and your settings are saved to your account.</p>${acc}`
      : `<h2 id="acTitle">Your account</h2>
      <p>Signed in as <b>${esc(user.email || user.displayName || "")}</b>.</p>
      <p>Your review progress, your own translations and your settings are saved to your account, so they follow you to any phone or computer where you sign in.</p>
      ${acc}`;
    $("#acOut").onclick = async () => { await push(); await signOut(auth); closeWin(); };
    wireQs(body);
    if (!isMor()) setTimeout(markSeen, 1500);
    // look for news when the window opens, and show it if nothing is half-done in the window
    if (Date.now() - qTried > 20000) loadQs().then(() => { if (win && !win.hidden && user && !$(".mq-confirm", win) && !win.contains(document.activeElement && document.activeElement.matches("input,textarea") ? document.activeElement : null)) openWin(); });
  } else {
    body.innerHTML = `<h2 id="acTitle">Save your progress</h2>
      <p>Sign in to keep your review progress, your own translations and your settings in your account, and use them on any phone or computer. It’s optional: without signing in, everything is kept on this device only.</p>
      <button class="btn ac-google" id="acG" type="button">${G_ICON}<span>Continue with Google</span></button>
      <div class="ac-or"><span>or</span></div>
      <form class="ac-form" id="acMail"><label for="acEm">Email me a sign-in link (no password)</label>
        <input id="acEm" type="email" required autocomplete="email" placeholder="you@example.com">
        <button class="btn primary" type="submit">Send link</button></form>
      <p class="ac-st" id="acSt" role="status"></p>
      <button class="btn ac-later" type="button" id="acLater">Not now</button>
      <p class="ac-small">Privacy: we keep only your email address and your progress in this course, stored with Google Firebase. They are used for nothing else and never shared. To have your account deleted, write to Mor.</p>`;
    $("#acLater").onclick = closeWin;
    $("#acG").onclick = google;
    $("#acMail").onsubmit = (e) => { e.preventDefault(); sendLink($("#acEm").value.trim()); };
  }
  win.hidden = false;
  requestAnimationFrame(() => win.classList.add("show"));
  const h2 = $(".mq-list", body) && $("h2", body);   // a list of questions: start at the top, not at Sign out
  if (h2) { h2.tabIndex = -1; h2.focus({ preventScroll: true }); $(".gmodal-box", win).scrollTop = 0; }
  else ($("input", body) || $("button.btn", body))?.focus();
}
function closeWin() { if (win) { win.classList.remove("show"); win.hidden = true; } $("#acctBtn")?.focus(); }
function setStatus(msg) { const s = $("#acSt"); if (s) s.textContent = msg; }

async function google() {
  const p = new GoogleAuthProvider();
  p.setCustomParameters({ prompt: "select_account" });
  try { await signInWithPopup(auth, p); closeWin(); }
  catch (e) {
    if (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment") { await signInWithRedirect(auth, p); return; }
    if (e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request") return;
    setStatus(msgFor(e));
  }
}
async function sendLink(email) {
  setStatus("Sending…");
  try {
    await sendSignInLinkToEmail(auth, email, { url: location.origin + location.pathname + location.hash, handleCodeInApp: true });
    ls.set(EMAIL_KEY, email);
    setStatus(`Sent. Open the email we sent to ${email} and tap the link. (It may take a minute; check your spam folder too.)`);
  } catch (e) { setStatus(msgFor(e)); }
}
async function finishEmail(email) {
  setStatus("Signing in…");
  try {
    await signInWithEmailLink(auth, email, location.href);
    try { localStorage.removeItem(EMAIL_KEY); } catch (e) {}
    history.replaceState(null, "", location.origin + location.pathname + location.hash);
    closeWin();
  } catch (e) { setStatus(msgFor(e)); }
}
function msgFor(e) {
  const c = (e && e.code) || "";
  if (c.includes("invalid-email")) return "That email address doesn’t look right.";
  if (c.includes("expired") || c.includes("invalid-action-code")) return "This sign-in link has expired or was already used. Please ask for a new one.";
  if (c.includes("network")) return "No connection. Please try again when you’re online.";
  if (c.includes("unauthorized-domain")) return "Sign-in isn’t switched on for this address yet.";
  return "Something went wrong. Please try again.";
}


/* ---------------- students' questions to Mor ----------------
   Firestore collection "questions": a student writes and reads only their own; Mor reads and answers all.
   status: open (waiting) · class (Mor will talk about it in class) · classdone (talked about in class) · answered */
const MOR = "moris91@gmail.com";
const isMor = () => !!user && (user.email || "").toLowerCase() === MOR;
/* An email to Mor for each new question: his own Google script (tools/question-mail) gets only the id
   and reads the question itself, so nothing typed here goes into the email unchecked. */
const MAIL_HOOK = "https://script.google.com/macros/s/AKfycbxWIh3wwSUQhnRo0UVI7jzwIEln9shVTX77YpMYff4zTl5wBGpgLndm4dAZXcPis3YYjQ/exec";
function tellMor(id) {
  try { fetch(MAIL_HOOK, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ id }), keepalive: true }).catch(() => {}); } catch (e) {}
}
const QKEYS = ["uid", "name", "email", "group", "kind", "about", "line", "where", "link", "mine", "q", "created", "status", "seen", "text", "p", "k"];
let myQs = null, allQs = null, qLoaded = 0, qTried = 0, qFail = null, groupNames = {};
fetch("data/groups/index.json").then((r) => r.json()).then((d) => { (d.groups || []).forEach((g) => { groupNames[g.id] = g.name; }); }).catch(() => {});
let notePages = {};   // groups with only a notes page (not on the platform), for the teacher's list
fetch("data/notes.json", { cache: "no-cache" }).then((r) => r.json()).then((d) => { notePages = d.pages || {}; }).catch(() => {});
const qEvent = () => { refreshButton(); dispatchEvent(new Event("sdq")); };
const qDot = () => isMor() ? !!(allQs && allQs.some((q) => q.status === "open"))
  : !!(myQs && myQs.some((q) => q.seen === false && q.status !== "open"));
const qDate = (ms) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const qErr = (e) => (e && e.code === "permission-denied") ? "Questions aren’t switched on yet. Please try again later."
  : (e && /unavailable|network/.test(e.code || "")) ? "No connection. Please try again when you’re online." : "Something went wrong. Please try again.";

async function loadQs() {
  if (!user) { myQs = allQs = null; return; }
  qTried = Date.now();
  try {
    if (isMor()) allQs = (await getDocs(collection(db, "questions"))).docs.map((d) => ({ id: d.id, ...d.data() }));
    else myQs = (await getDocs(query(collection(db, "questions"), where("uid", "==", user.uid)))).docs.map((d) => ({ id: d.id, ...d.data() }));
    (allQs || myQs || []).sort((a, b) => (b.created || 0) - (a.created || 0));
    qLoaded = Date.now(); qFail = null;
  } catch (e) { qFail = e; /* not switched on yet, or offline: the rest of the app goes on as usual */ }
  qEvent();
}
// look again when the student comes back to the page (at most once a minute)
document.addEventListener("visibilitychange", () => { if (!document.hidden && user && Date.now() - qTried > 60000) loadQs(); });

function myQsHtml() {
  const st = (q) => q.status === "answered" ? `<span class="mq-st ok">Mor answered · ${qDate(q.answered || q.created)}</span>`
    : q.status === "class" ? `<span class="mq-st cl">Mor will talk about this in class</span>`
    : q.status === "classdone" ? `<span class="mq-st ok">Mor talked about this in class</span>`
    : `<span class="mq-st">Waiting for Mor</span>`;
  return `<ul class="mq-list">${myQs.map((q) => `<li class="mq-item${q.seen === false && q.status !== "open" ? " new" : ""}" data-qid="${esc(q.id)}">${st(q)}
      <div class="mq-about-s"><span lang="pi">${esc(q.about)}</span> <small>${esc(q.where || "")}</small></div>
      <p class="mq-q">${esc(q.q)}</p>${q.answer ? `<div class="mq-ans"><div class="lbl">Mor’s answer</div><p>${esc(q.answer)}</p></div>` : ""}
      <div class="mq-foot">${q.link ? `<a href="${esc(q.link)}" data-go="1">Go to it</a>` : "<span></span>"}<button class="linkbtn mq-del" type="button" data-del="${esc(q.id)}">Delete</button></div></li>`).join("")}</ul>
    <p class="ac-small">Only Mor sees your questions.<br>Deleting one also removes it for Mor.</p>
    <p class="ac-st" id="acQst" role="status"></p>`;
}
function morQsHtml() {
  const gs = [...new Set([...Object.keys(groupNames), ...(allQs || []).map((q) => q.group).filter(Boolean)])];
  const rows = gs.map((g) => {
    const n = (allQs || []).filter((q) => q.group === g && q.status === "open").length;
    return `<li><a href="#/${esc(g)}/teacher" data-go="1">${esc(groupNames[g] || g)}</a>${n ? ` <span class="mq-n">${n} new</span>` : ""}</li>`;
  }).join("");
  const extra = Object.entries(notePages).filter(([id]) => !gs.includes(id)).map(([id, name]) => `<li><a href="#/notes/${esc(id)}" data-go="1">${esc(name)}</a></li>`).join("");
  return `<p class="mq-acc">Your students’ questions and your notes are on each group’s page:</p><ul class="mq-groups">${rows}${extra}</ul>`;
}
function wireQs(body) {
  body.querySelectorAll("[data-go]").forEach((a) => a.addEventListener("click", () => closeWin()));
  body.querySelectorAll("[data-del]").forEach((b) => b.onclick = () => {
    const li = b.closest(".mq-item"), foot = $(".mq-foot", li);
    foot.hidden = true;
    const c = document.createElement("div"); c.className = "mq-confirm";
    c.innerHTML = `Delete this question? <button class="btn small" type="button">Delete</button> <button class="btn small" type="button">Keep</button>`;
    li.append(c);
    const [yes, no] = c.querySelectorAll("button");
    no.onclick = () => { c.remove(); foot.hidden = false; b.focus(); };
    yes.onclick = async () => {
      yes.disabled = true;
      try { await sdq.del(b.dataset.del); openWin(); }
      catch (e) { yes.disabled = false; const s = $("#acQst"); if (s) s.textContent = qErr(e); }
    };
    no.focus();
  });
}
async function markSeen() {
  if (!user || isMor() || !myQs || !win || win.hidden) return;
  const fresh = myQs.filter((q) => q.seen === false && q.status !== "open");
  if (!fresh.length) return;
  await Promise.all(fresh.map((q) => updateDoc(doc(db, "questions", q.id), { seen: true }).then(() => { q.seen = true; }).catch(() => {})));
  refreshButton();
}

const sdq = {
  loaded: () => qLoaded > 0,
  age: () => qLoaded ? Date.now() - qLoaded : Infinity,
  tried: () => qTried > 0,
  failed: () => qFail,
  mine: () => myQs || [],
  all: () => allQs || [],
  isMor,
  refresh: loadQs,
  err: qErr,
  async ask(data) {
    if (!user) throw { code: "unauthenticated" };
    const d = { uid: user.uid, name: user.displayName || (user.email || "").split("@")[0], email: user.email || "",
      created: Date.now(), status: "open", seen: true };
    for (const k of QKEYS) if (!(k in d)) d[k] = data[k] == null ? "" : data[k];
    const ref = await addDoc(collection(db, "questions"), d);
    tellMor(ref.id);
    if (myQs) myQs.unshift({ id: ref.id, ...d }); else myQs = [{ id: ref.id, ...d }];
    if (allQs) allQs.unshift({ id: ref.id, ...d });   // Mor trying it out sees it on his page too
    qEvent();
    return ref.id;
  },
  async del(id) {
    await deleteDoc(doc(db, "questions", id));
    if (myQs) myQs = myQs.filter((q) => q.id !== id);
    if (allQs) allQs = allQs.filter((q) => q.id !== id);
    qEvent();
  },
  async answer(id, text) {
    const ch = { answer: text, answered: Date.now(), status: "answered", seen: false };
    await updateDoc(doc(db, "questions", id), ch);
    Object.assign((allQs || []).find((q) => q.id === id) || {}, ch);
    qEvent();
  },
  async setStatus(id, status) {
    const ch = status === "class" ? { status, seen: false } : { status };
    await updateDoc(doc(db, "questions", id), ch);
    Object.assign((allQs || []).find((q) => q.id === id) || {}, ch);
    qEvent();
  },
};

/* ---------------- for the app: who is signed in, and Mor's page (#/<group>/teacher) ----------------
   readAll() lists every student's saved progress; the Firestore rules allow it to Mor's account only. */
let authReady; const ready = new Promise((r) => { authReady = r; });
window.sdAcct = {
  ready,
  user: () => (user ? { uid: user.uid, email: user.email || "" } : null),
  signIn: () => openWin(),
  readAll: async () => (await getDocs(collection(db, "users"))).docs.map((d) => ({ id: d.id, data: d.data().data || {} })),
  q: sdq,
};

/* ---------------- start ---------------- */
if (isSignInWithEmailLink(auth, location.href)) {
  const email = ls.get(EMAIL_KEY);
  if (email) finishEmail(email); else openWin("confirm");
}
getRedirectResult(auth).catch(() => {});
onAuthStateChanged(auth, async (u) => {
  const was = user && user.uid;
  user = u;
  document.documentElement.classList.toggle("signed-in", !!u);   // e.g. "progress is saved to your account"
  refreshButton();
  if (u && u.uid !== was) { try { await sync(); } catch (e) { setStatus("Couldn’t reach your account just now."); } }
  if ((u && u.uid) !== was) { myQs = allQs = null; qLoaded = 0; if (u) loadQs(); }
  if (win && !win.hidden) openWin();
  authReady();
  if ((u && u.uid) !== was) dispatchEvent(new Event("sdauth"));
});
