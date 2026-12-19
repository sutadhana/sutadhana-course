/* Sutadhana: an email to Mor for every new student question.
   Runs in Mor's own Google account as a web app ("Execute as: me", "Who has access: Anyone").
   The site sends only the new question's id. The script reads that question itself from the
   database, so nobody can put words of their own into the email, and it emails each question once,
   only while it is less than an hour old. The address is fixed here, never taken from the request. */
const TO = "moris91@gmail.com";
const PROJECT = "suta-dhana";
const SITE = "https://learn.sutadhana.com/";
const GROUPS = { oc3: "Group 4", dec3: "Group 5" };
const KINDS = { word: "a word", passage: "a passage", card: "a review card" };

function doGet() { return out("ok"); }

function doPost(e) {
  let id = "";
  try { id = String(JSON.parse(e.postData.contents).id || ""); } catch (err) { return out("bad"); }
  if (!/^[A-Za-z0-9]{10,40}$/.test(id)) return out("bad");
  const props = PropertiesService.getScriptProperties();
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    if (props.getProperty("q_" + id)) return out("sent before");
    const q = readQuestion(id);
    if (!q) return out("no such question");
    if (Date.now() - Number(q.created || 0) > 60 * 60 * 1000) return out("too old");
    send(id, q);
    props.setProperty("q_" + id, String(Date.now()));
    prune(props);
  } finally { lock.releaseLock(); }
  return out("sent");
}

function readQuestion(id) {
  const url = "https://firestore.googleapis.com/v1/projects/" + PROJECT + "/databases/(default)/documents/questions/" + id;
  const r = UrlFetchApp.fetch(url, {
    headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken(), "x-goog-user-project": PROJECT },
    muteHttpExceptions: true
  });
  if (r.getResponseCode() !== 200) { console.log(r.getResponseCode() + " " + r.getContentText().slice(0, 300)); return null; }
  const f = JSON.parse(r.getContentText()).fields || {};
  const q = {};
  for (const k in f) {
    const v = f[k];
    q[k] = "stringValue" in v ? v.stringValue : "integerValue" in v ? Number(v.integerValue)
      : "doubleValue" in v ? v.doubleValue : "booleanValue" in v ? v.booleanValue : "";
  }
  return q;
}

function send(id, q) {
  const group = GROUPS[q.group] || q.group || "a group";
  const who = q.name || q.email || "A student";
  const lines = [
    who + " asked about " + (KINDS[q.kind] || "something") + " in " + group + ".",
    "",
    q.about || "",
    q.where || "",
    q.line && q.kind !== "passage" ? "“" + q.line + "”" : "",
    q.mine ? "Their translation: " + q.mine : "",
    "",
    "Question:",
    q.q || "",
    "",
    "Answer it on your page: " + SITE + "#/" + q.group + "/teacher"
  ].filter((l, i, a) => l !== "" || (a[i - 1] !== "" && i > 0));
  MailApp.sendEmail({
    to: TO,
    subject: "New question · " + group + " · " + (q.about || who),
    body: lines.join("\n"),
    name: "Sutadhana questions"
  });
}

function prune(props) {
  const all = props.getProperties(), cut = Date.now() - 3 * 24 * 60 * 60 * 1000;
  for (const k in all) if (k.indexOf("q_") === 0 && Number(all[k]) < cut) props.deleteProperty(k);
}

function out(s) { return ContentService.createTextOutput(s); }

/* Run once by hand from the editor to grant the permissions (and to see that reading works). */
function setup() {
  console.log(UrlFetchApp.fetch("https://firestore.googleapis.com/v1/projects/" + PROJECT + "/databases/(default)/documents/questions?pageSize=1", {
    headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken(), "x-goog-user-project": PROJECT }, muteHttpExceptions: true
  }).getResponseCode());
  console.log("Emails left today: " + MailApp.getRemainingDailyQuota());
}
