/* Sutadhana course app: group pages, lessons, reader, word review, grammar guide.
   All content lives in data/: groups/<id>.json (one per course group),
   library/<text>.json (shared texts, analysed word by word), grammar/index.json. */
(function () {
  "use strict";

  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const VERSION = "1";
  const PREVIEW = /[?&]preview\b/.test(location.search);
  const DAY = 86400000;
  const LEARNED_DAYS = 21, STRONGER_DAYS = 7;
  // well learned: remembered for 3 weeks or more, or last answered Easy (until a later Hard or Again)
  const isLearned = (c) => !!c && (c.s >= LEARNED_DAYS || c.e === 1);
  const isStronger = (c) => !!c && !isLearned(c) && c.s >= STRONGER_DAYS;
  const NEW_PER_DAY = 20;
  /* Review settings, chosen by each student in the Review tab (kept with their progress, so they
     follow a signed-in student to every device): new cards a day in the main review, and which kinds
     of cards to practice. */
  const RV_PER_DAY = [5, 10, 20, 30, 50];
  const rvSet = () => { let s = {}; try { s = JSON.parse(localStorage.getItem("sd:rvset") || "{}") || {}; } catch (e) {}
    return { perDay: RV_PER_DAY.includes(s.perDay) ? s.perDay : NEW_PER_DAY, kinds: s.kinds === "meaning" ? "meaning" : "both" }; };
  const rvKinds = (deck) => rvSet().kinds === "meaning" ? deck.filter((k) => k.kind === "meaning") : deck;

  /* ---------------- storage (per device; wrapped because it can be blocked) ---------------- */
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
  };

  /* ---------------- data loading ---------------- */
  const cache = {};
  async function load(path) {
    if (!cache[path]) {
      cache[path] = fetch(`data/${path}?v=${VERSION}-${state.dataVersion || ""}`, { cache: "no-cache" })
        .then((r) => { if (!r.ok) throw new Error(path); return r.json(); });
    }
    return cache[path];
  }
  // Ask for several texts at once.  The code that then reads them one after another (the review
  // deck, the words met in class) finds each one already on its way, instead of waiting for one
  // file before asking for the next: about 30 requests side by side when a class page opens.
  const loadTexts = (ids) => { [...new Set(ids)].forEach((id) => load(`library/${id}.json`).catch(() => {})); };
  const state = { dataVersion: "", group: null, gid: null, deck: null, lastReader: null, audio: null };
  const HP_ICON = `<svg class="hp" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1v-6h3zM3 19a2 2 0 0 0 2 2h1v-6H3z"/></svg>`;

  /* The open page (learn.sutadhana.com with nothing after it): for anyone, in a course group or not.
     Library, reader, review and grammar, but no lessons and no recordings.  Its pages have no group
     in the address (#/library, #/review …); inside the app it is the group "open". */
  const OPEN = "open";
  const OPEN_VIEWS = new Set(["read", "review", "grammar", "bookgrammar", "library", "more"]);
  const gbase = (id) => id === OPEN ? "#/" : "#/" + id;
  const gsub = (id) => id === OPEN ? "#/" : "#/" + id + "/";
  async function openGroup() {
    if (state.group && state.gid === OPEN) return state.group;
    // the review follows the book: each book lesson's readings form one "lesson" of words
    const lib = await load("library/index.json");
    const lessons = [];
    lib.filter((x) => x.id.startsWith("ncrp-") && x.bookLesson).forEach((x) => {
      const n = +x.bookLesson;
      let l = lessons.find((y) => y.n === n);
      if (!l) lessons.push(l = { n, title: `Readings of book lesson ${n}`, items: [], published: true });
      l.items.push({ text: x.id });
    });
    lessons.sort((a, b) => a.n - b.n);
    const g = { id: OPEN, open: true, lessons, next: null, notes: {}, settings: { markNewWords: false } };
    state.group = g; state.gid = OPEN; state.deck = null;
    return g;
  }
  async function getGroup(gid) {
    if (state.group && state.gid === gid) return state.group;
    const g = await load(`groups/${gid}.json`);
    state.group = g; state.gid = gid; state.deck = null;
    return g;
  }
  const visibleLessons = (g) => g.lessons.filter((l) => l.published || PREVIEW).sort((a, b) => a.n - b.n);
  const publishedLessons = (g) => g.lessons.filter((l) => l.published).sort((a, b) => a.n - b.n);
  const SAVED = `<span class="only-dev">Progress is saved on this device.</span><span class="only-acct">Progress is saved to your account.</span>`;
  const lessonTexts = (l) => l.items.filter((i) => i.text).map((i) => i.text);
  /* Words the class has already met.  Nouns, adjectives, pronouns and indeclinables count
     as met in any form; a verb only in the same tense or mood (all present forms are one;
     infinitive, absolutive, aorist … each separate).  A word built from parts (compounds,
     sandhi) is met when all its parts are. */
  function formKind(label) {
    const m = /^verb · (\w+)/.exec(label || "");
    if (m) return m[1];
    if (/^infinitive/.test(label)) return "infinitive";
    if (/^absolutive/.test(label)) return "absolutive";
    return "";
  }
  // the whole word, and its parts (by dictionary form, or by the part as written when it has none)
  const wholeKey = (w) => (w.lemma || w.form || "").toLowerCase() + "|" + formKind(w.label);
  const partKeys = (w) => (w.parts || []).filter((p) => p.lemma || /\p{L}/u.test(p.form || ""))
    .map((p) => (p.lemma || p.form).toLowerCase() + "|" + formKind(p.label));
  const wordKeys = (w) => [wholeKey(w), ...partKeys(w)];
  // met before: the same word met as a whole, or every one of its parts met
  function metBefore(w, seen) {
    if (seen.has(wholeKey(w))) return true;
    const pk = partKeys(w);
    return pk.length > 0 && pk.every((k) => seen.has(k));
  }
  const seenCache = {};
  async function seenInClass(g, beforeN) {
    const key = g.id + ":" + beforeN + ":" + state.dataVersion;
    if (seenCache[key]) return seenCache[key];
    const out = new Set();
    loadTexts(visibleLessons(g).filter((x) => x.n < beforeN).flatMap((l) => l.items.filter((i) => i.text).map((i) => i.text)));
    for (const l of visibleLessons(g).filter((x) => x.n < beforeN)) {
      for (const it of l.items.filter((i) => i.text)) {
        const t = await load(`library/${it.text}.json`);
        t.paras.forEach((p, pi) => inRange(it, pi) && p.t.forEach((tok) => {
          if (tok.length > 1) wordKeys(t.words[tok[1]]).forEach((k) => out.add(k));
        }));
      }
      for (const r of l.review || []) out.add(r.lemma.toLowerCase() + "|" + formKind(r.label));
    }
    return (seenCache[key] = out);
  }
  // which passages of a text belong to a lesson item (1-based, inclusive)
  const inRange = (it, pi) => !((it.from && pi + 1 < it.from) || (it.to && pi + 1 > it.to));
  const BOOK_GRAMMAR = {
    I: { pages: "20–27", lesson: 1, sections: [["Nouns", "nouns"], ["Verbs", "present"], ["Postposed particles (clitics)", null],
      ["Relative pronoun", "relative-pronouns"], ["Sandhi", "sandhi"], ["Negatives", null], ["Agreement of adjectives", "adjectives"],
      ["Accusative of destination", null], ["Conjoining in series", null], ["Compounds", "compounds"]] },
    II: { pages: "33–41", lesson: 2, sections: [["Noun forms", "nouns"], ["Pronouns", "pronouns"], ["The interrogative katama", "interrogative-pronouns"],
      ["The infinitive in -tuṃ", "infinitive"], ["Equational sentences", null], ["The correlative construction", "relative-pronouns"],
      ["Prepositions and postpositions", null], ["The discourse substitute pe", null], ["The reflexive prefix sa-", null],
      ["The accusative of time", null], ["Compounds", "compounds"], ["Sandhi", "sandhi"]] },
    III: { pages: "48–56", lesson: 3, sections: [["The interrogative pronoun ka", "interrogative-pronouns"], ["The verbs ‘to be’ and ‘become’", null], ["natthi", null],
      ["The optative", "optative"], ["The imperative", "imperative"], ["The present participle", "present-participle"], ["Verbs with stems in -e- and -o-", null],
      ["The accusative of manner", null], ["yadi ‘if’", null], ["Particles", null], ["sakkā", null], ["yasmā", null], ["etamatthaṃ (vadāmi)", null],
      ["Compounds", "compounds"], ["The ablative in -to", null], ["The future tense", "future"], ["Sandhi", "sandhi"]] },
    IV: { pages: "65–72", lesson: 4, sections: [["Forms of ima", "demonstrative-pronouns"], ["The noun go", null], ["The gerund (absolutive)", "absolutive"],
      ["The present participle in -māna", "present-participle"], ["Feminine present participles", null], ["More optatives", "optative"], ["Numerals", null],
      ["sabba and para", null], ["The genitive of fear", null], ["iva ‘like, as’", null], ["ce ‘if’", null]] },
    V: { pages: "83–89", lesson: 5, sections: [["First and second person pronouns", "personal-pronouns"], ["Nouns and adjectives in -vant and -mant", "adjectives"],
      ["Present participle case and number endings", "present-participle"], ["arahant", null], ["The past participle", "past-participle"],
      ["yo hi koci", null], ["ṭhānaṃ and aṭṭhānaṃ", null], ["The prefix sa- ‘with’", null], ["‘This, not that’", null], ["‘Live by’", null]] },
    VI: { pages: "99–106", lesson: 6, sections: [["Masculine -an stems", "nouns"], ["-in stem nouns", "nouns"], ["mahant and santo", "adjectives"],
      ["The address form bhavant", null], ["-as stem nouns: manas", "nouns"], ["Feminine -u stems", "nouns"], ["The past tense (aorist)", "aorist"],
      ["The past of vac- ‘say’", "aorist"], ["Past participle sentences with instrumental subjects", "past-participle"], ["yena … tena", null],
      ["āha, āhu", null], ["‘Hundreds’", null], ["para and añña", "pronouns"], ["saddhiṃ and parivuta", null],
      ["-ṭhānaṃ and -dhamma compounds", "compounds"], ["Locative ‘among’ or ‘in’", "cases"], ["Sandhi", "sandhi"]] },
    VII: { pages: "116–120", lesson: 7, sections: [["The optative", "optative"], ["The future passive participle", "future-passive-participle"],
      ["attan as a reflexive", null], ["Negatives no and mā", null], ["eti ‘comes’", null], ["sace and -ce ‘if’", null],
      ["The locative case with deti", "cases"], ["The root hā", null]] },
  };
  const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12 };
  // a small heading for each group of items: "Lesson 1 · Initial readings", "Lesson 1 · Further readings", "Lesson 1 · Grammar"
  function itemGroup(it, meta) {
    if (it.bookGrammar) { const b = BOOK_GRAMMAR[it.bookGrammar]; return b ? `Lesson ${b.lesson} · Grammar` : "Grammar"; }
    if (it.guide) return `Lesson ${it.guide} · Grammar`;
    if (it.grammar) return "Grammar";
    if (!it.text) return "";
    const m = meta(it.text);
    if (!m.bookLesson) return /^ws\d/.test(it.text) ? "Pāḷi Workshop Texts" : "Other texts";
    return `Lesson ${m.bookLesson} · ${m.section === "initial" ? "Initial readings" : m.section === "further" ? "Further readings" : "Extra readings"}`;
  }
  const partLabel = (it, unit = "passage") => it.from && it.to ? (it.from === it.to ? `${unit} ${it.from}` : `${unit}s ${it.from}–${it.to}`) : it.from ? `from ${unit} ${it.from}` : it.to ? (it.to === 1 ? `${unit} 1` : `${unit}s 1–${it.to}`) : "";
  const unitOf = (title) => /verse/i.test(title || "") ? "verse" : "passage";

  /* ---------------- review deck ---------------- */
  // sc: undefined = the main review of all lessons; a lesson number = that lesson's own review
  const scopeKey = (sc) => `sd:${state.gid}${sc ? ":L" + sc : ""}`;
  // grammar labels renamed in the December 2026 review: carry a student's progress on a parsing card
  // over to the card's new name (the label is part of the card id)
  const CARD_RENAMES = [[/potential participle/g, "future passive participle"], [/\|(numeral|number)(?= ·|$)/, "|cardinal number"],
    [/\|(past|present) participle of [^ ·]+ ·/, "|$1 participle ·"],
    [/^(p:(dve|dvinnaṃ|dvīhi|pañca|pañcahi|pañcannaṃ|pañcasu|cha|chahi|channaṃ|satta|sattannaṃ|aṭṭha|nava|dasa|ekādasa)\|cardinal number · )(masculine|feminine|neuter) /, "$1"]];
  function renameCards(c) {
    let moved = false;
    for (const id of Object.keys(c)) {
      // January 2027: one spelling for each word (tools/spelling.py), on both kinds of cards
      let n = id.replace(/viriy/g, "vīriy").replace(/saṃkhitt/g, "saṅkhitt").replace(/^(p:[^|]*)’\|/, "$1|");
      if (id.startsWith("p:")) for (const [re, to] of CARD_RENAMES) n = n.replace(re, to);
      if (n !== id) { if (!c[n] || (c[id].last || 0) > (c[n].last || 0)) c[n] = c[id]; delete c[id]; moved = true; }
    }
    return moved;
  }
  const loadCards = (sc) => {
    const c = store.get(scopeKey(sc) + ":cards", {});
    if (renameCards(c)) store.set(scopeKey(sc) + ":cards", c);
    return c;
  };
  const saveCards = (c, sc) => store.set(scopeKey(sc) + ":cards", c);

  function sentenceOf(para, form) {
    const text = para.t.map((t) => t[0]).join("");
    const parts = text.split(/(?<=[.;:?!])\s+/);
    const hit = parts.find((s) => s.toLowerCase().includes(form.toLowerCase())) || text;
    return hit.trim();
  }

  // the sentence around word ti of a paragraph, as tokens [text, word key or null, index], so a review
  // card can show it with tappable words (same rule as sentenceOf, but it keeps the exact word)
  function sentenceToks(para, ti) {
    const toks = para.t, END = /[.;:?!]["”’')\]]*\s/;
    const isEnd = (i) => toks[i] && toks[i].length < 2 && END.test(toks[i][0]);
    let a = ti, b = ti;
    while (a > 0 && !isEnd(a - 1)) a--;
    while (b < toks.length - 1 && !isEnd(b + 1)) b++;
    const out = [];
    if (a > 0) { const lead = toks[a - 1][0].replace(/^[\s\S]*[.;:?!]["”’')\]]*\s+/, ""); if (lead) out.push([lead, null, a - 1]); }
    for (let i = a; i <= b; i++) out.push([toks[i][0], toks[i].length > 1 ? toks[i][1] : null, i]);
    if (b < toks.length - 1) { const m = toks[b + 1][0].match(/^[\s\S]*?[.;:?!]["”’')\]]*/); if (m) out.push([m[0], null, b + 1]); }
    // line breaks inside verses become spaces; no space at either end
    const res = out.map(([x, k, i]) => [k ? x : x.replace(/\s+/g, " "), k, i]);
    while (res.length && !res[0][1] && !res[0][0].trim()) res.shift();
    if (res.length && !res[0][1]) res[0][0] = res[0][0].trimStart();
    const last = res[res.length - 1]; if (last && !last[1]) last[0] = last[0].trimEnd();
    return res;
  }

  /* All cards for the lessons given, in lesson order. */
  async function buildDeck(lessons) {
    const cards = new Map();
    loadTexts(lessons.flatMap((l) => l.items.filter((i) => i.text).map((i) => i.text)));
    for (const l of lessons) {
      for (const it of l.items.filter((i) => i.text)) {
        const t = await load(`library/${it.text}.json`);
        t.paras.forEach((p, pi) => inRange(it, pi) && p.t.forEach((tok, ti) => {
          if (tok.length < 2) return;
          const w = t.words[tok[1]];
          let st;
          const toks = () => st || (st = sentenceToks(p, ti));
          const line = () => toks().map((x) => x[0]).join("");
          for (const h of w.heads || []) {
            const id = "m:" + h.lemma;
            if (!cards.has(id)) cards.set(id, { id, kind: "meaning", lesson: l.n, lemma: h.lemma, meaning: h.meaning, form: tok[0], ctx: w.ctx, line: line(), toks: toks(), pi, ti, ref: t.ref, text: t.id });
          }
          if (w.parse) {
            const id = "p:" + w.form + "|" + w.label;
            if (!cards.has(id)) cards.set(id, { id, kind: "parse", wk: tok[1], lesson: l.n, lemma: w.lemma, form: tok[0], label: w.label, ctx: w.ctx, meaning: w.dpd, line: line(), toks: toks(), pi, ti, ref: t.ref, text: t.id });
          }
        }));
      }
      // words from the grammar guide (practice sentences, conjugation tables) given with the lesson:
      // review: [{ lemma, meaning, form, label, line, ctx, ref, parse }] (same card ids as the texts use)
      for (const r of l.review || []) {
        const base = { lesson: l.n, lemma: r.lemma, form: r.form || r.lemma, ctx: r.ctx || "", line: r.line || r.form || r.lemma, ref: r.ref || "Grammar guide" };
        const mid = "m:" + r.lemma;
        if (r.meaning && !cards.has(mid)) cards.set(mid, { id: mid, kind: "meaning", meaning: r.meaning, ...base });
        const pid = "p:" + (r.form || "").toLowerCase() + "|" + r.label;
        if (r.parse && r.label && !cards.has(pid)) cards.set(pid, { id: pid, kind: "parse", label: r.label, meaning: r.meaning, ...base });
      }
    }
    return [...cards.values()];
  }
  async function getDeck() {
    if (!state.deck) state.deck = await orderDeck(await buildDeck(PREVIEW ? visibleLessons(state.group) : publishedLessons(state.group)), true);
    return state.deck;
  }
  /* Most useful words first.  data/library/freq.json scores each headword by how common it is
     in the Pāḷi texts and in the course's own texts (tools/build_freq.py).  A word's meaning
     comes before its grammatical forms; the main review keeps the lessons in order. */
  async function orderDeck(deck, byLesson) {
    let fr = {};
    try { fr = await load("library/freq.json"); } catch (e) { /* no scores: keep text order */ }
    const sc = (k) => fr[k.lemma] || 0;
    return deck.map((k, i) => [k, i]).sort(([a, i], [b, j]) => (byLesson ? a.lesson - b.lesson : 0)
      || (a.kind === b.kind ? 0 : a.kind === "meaning" ? -1 : 1) || sc(b) - sc(a) || i - j).map(([k]) => k);
  }
  /* The next lesson's review: only the words the class hasn't met yet, most useful first.
     Its first KEY_WORDS meanings are the "key words" to learn before class. */
  const KEY_WORDS = 20;
  const nextDeckCache = {};
  async function nextDeck(g, nx) {
    const key = [g.id, nx.n, JSON.stringify(nx.items), JSON.stringify(nx.review || []), state.dataVersion, PREVIEW].join("|");
    if (nextDeckCache[key]) return nextDeckCache[key];
    const before = new Set((await buildDeck(visibleLessons(g).filter((l) => l.n < nx.n))).map((c) => c.id));
    const deck = (await buildDeck([{ n: nx.n, items: nx.items, review: nx.review }])).filter((c) => !before.has(c.id));
    return (nextDeckCache[key] = await orderDeck(deck, false));
  }
  const keyDeck = (deck) => deck.filter((k) => k.kind === "meaning").slice(0, KEY_WORDS);
  // a key-words deck is worth offering only when the lesson has clearly more new words than that
  const hasKeyDeck = (deck) => deck.length > KEY_WORDS + 10;
  function learnedSet() {
    const c = loadCards(), out = new Set();
    for (const id in c) if (id.startsWith("m:") && isLearned(c[id])) out.add(id.slice(2));
    return out;
  }
  function dueInfo(deck, sc) {
    deck = rvKinds(deck);
    const c = loadCards(sc), now = Date.now();
    const due = deck.filter((k) => c[k.id] && c[k.id].due <= now);
    const fresh = deck.filter((k) => !c[k.id]);
    const today = new Date().toDateString();
    const nd = store.get(scopeKey(sc) + ":newday", { day: "", n: 0 });
    // the daily limit on new cards is for the main review only; a lesson's own review (last or next lesson)
    // shows all its words at once, so a student can prepare a whole lesson in one sitting
    const newLeft = sc ? Infinity : Math.max(0, rvSet().perDay - (nd.day === today ? nd.n : 0));
    return { due, fresh, newToday: fresh.slice(0, newLeft), total: due.length + Math.min(fresh.length, newLeft) };
  }

  /* ---------------- grammar links ---------------- */
  // term in a grammar label -> [section of Mor's grammar guide, text to point at inside it]
  const CASES = ["nominative", "accusative", "instrumental", "dative", "ablative", "genitive", "locative", "vocative"];
  const GRAMMAR_TERMS = [
    ...CASES.map((c) => [c, "cases", c[0].toUpperCase() + c.slice(1)]),
    ["future passive participle", "future-passive-participle"], ["present participle", "present-participle"],
    ["past participle", "past-participle"], ["present", "present"], ["imperative", "imperative"],
    ["optative", "optative"], ["future", "future"], ["aorist", "aorist"], ["absolutive", "absolutive"],
    ["infinitive", "infinitive"], ["sandhi", "sandhi"], ["compound", "compounds"], ["adjective", "adjectives"],
    ["pronoun", "pronouns"], ["verb", "verbs"],
  ].sort((x, y) => y[0].length - x[0].length);
  const GRAMMAR_RE = new RegExp("\\b(" + GRAMMAR_TERMS.map((t) => t[0]).join("|") + ")\\b", "g");
  // which kind of pronoun a word is, from its dictionary headword
  function pronounTopic(label, lemma) {
    const l = (lemma || "").toLowerCase();
    if (/\b(1st|2nd) person\b/.test(label)) return ["personal-pronouns"];
    if (/^(ima|ayaṃ|idaṃ)$/.test(l)) return ["demonstrative-pronouns"];
    if (/^(ya|yo|yaṃ)$/.test(l)) return ["relative-pronouns"];
    if (/^(ka|ko|kiṃ|katama|koci|kiñci)$/.test(l)) return ["interrogative-pronouns"];
    if (/^(ta|so|taṃ|eta|esa|eso)$/.test(l)) return ["personal-pronouns", "third-person pronoun"];
    return ["pronouns"];
  }
  let GRAMMAR_IDS = null; const GRAMMAR_TITLES = {};
  // src: where the word is ({lemma, t: text id, k: word key, pi: part index}), so a case
  // opens the declension table of that very word's type
  function linkGrammar(label, src) {
    const html = esc(label);
    const lemma = typeof src === "string" ? src : src?.lemma;
    if (GRAMMAR_IDS && !GRAMMAR_IDS.size) return html;
    return html.replace(GRAMMAR_RE, (m) => {
      if (CASES.includes(m) && src && src.t) {
        return `<a class="glink" href="${gsub(state.gid)}grammar/cases" data-case="${m}" data-t="${esc(src.t)}" data-k="${esc(src.k)}" data-pi="${src.pi ?? ""}">${m}</a>`;
      }
      let [, id, focus] = GRAMMAR_TERMS.find((t) => t[0] === m);
      if (id === "pronouns") [id, focus] = pronounTopic(label, lemma);
      if (GRAMMAR_IDS && !GRAMMAR_IDS.has(id)) return m;
      return `<a class="glink" href="${gsub(state.gid)}grammar/${id}" data-gram="${id}"${focus ? ` data-focus="${esc(focus)}"` : ""}>${m}</a>`;
    });
  }

  /* ---------------- for Mor only: switch between the groups (signed in with his account) ---------------- */
  const MOR = "moris91@gmail.com";
  async function paintSwitch() {
    const u = window.sdAcct && window.sdAcct.user();
    const old = $("#gswitch"); if (old) old.remove();
    if (!u || u.email !== MOR || !state.group) return;
    let idx; try { idx = await load("groups/index.json"); } catch (e) { return; }
    const row = $("#top .top-in"); if (!row || $("#gswitch")) return;
    const d = document.createElement("div"); d.id = "gswitch"; d.className = "gswitch";
    d.innerHTML = `${idx.groups.map((x) => `<a href="#/${esc(x.id)}"${x.id === state.gid ? ' aria-current="page"' : ""}>${esc(x.name)}</a>`).join("")}`;
    row.appendChild(d);
  }
  addEventListener("sdauth", paintSwitch);

  /* ---------------- header & footer ---------------- */
  const EXT_ICON = `<svg class="sl-ic" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>`;
  function header(active, dueCount) {
    const g = state.group;
    const tab = (id, label, href, extra = "") => `<a href="${href}"${active === id ? ' aria-current="page"' : ""}>${label}${extra}</a>`;
    $("#top").innerHTML = `<div class="top-in">
      <div class="brandrow"><a class="brand" href="${gbase(g.id)}"><b>Sutadhana</b><span>Pāḷi course</span></a>
        <button class="tourbtn" id="tourBtn" type="button"><svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="7 4 20 12 7 20 7 4"/></svg><span class="t-long">Take a tour</span><span class="t-short">Tour</span></button></div>
      <nav class="tabs" aria-label="Sections">
        ${tab("lessons", g.open ? "Home" : "Lessons", `${gbase(g.id)}`)}
        ${tab("review", "Review", `${gsub(g.id)}review`, dueCount ? `<span class="due" aria-label="${dueCount} cards due">${dueCount}</span>` : "")}
        ${tab("grammar", "Grammar", `${gsub(g.id)}grammar`)}
        ${tab("library", "Library", `${gsub(g.id)}library`)}
        ${tab("more", "More", `${gsub(g.id)}more`)}
      </nav>
      <a class="sitelink" href="https://sutadhana.com/" target="_blank" rel="noopener" title="Sutadhana website (opens in a new tab)" aria-label="Sutadhana website, opens in a new tab"><span class="sl-long">sutadhana.com</span><span class="sl-short">Website</span>${EXT_ICON}</a></div>`;
    paintSwitch();
  }
  async function headerWithDue(active) {
    header(active, 0);
    if (state.group && state.group.open && !state.deck) {
      // the open page's deck reads every text of the book: don't hold the page for it, add the number when ready
      const h = location.hash;
      getDeck().then((dk) => { const n = dueInfo(dk).total; if (n && location.hash === h) header(active, n); }).catch(() => {});
      return;
    }
    try { const d = dueInfo(await getDeck()); header(active, d.total); } catch (e) { /* ignore */ }
  }
  function footer() {
    $("#credit").innerHTML = `Word meanings from the <a href="https://www.dpdict.net" target="_blank" rel="noopener">Digital Pāḷi Dictionary</a> by Bodhirasa Bhikkhu, used under <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noopener">CC BY-NC-SA 4.0</a>; grammar labels simplified and some meanings chosen to fit the passage. Translations are credited under each text.${state.group && state.group.open ? "" : " For participants of the course: please don’t share this site outside the group."}`;
  }
  const fmtDate = (iso) => iso ? new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "long", year: "numeric" }) : "";
  const fmtShort = (iso) => iso ? new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : "";

  /* lesson time: shown in UTC, with the viewer's local time on hover or tap */
  function utcLabel(hhmm) {
    const [h, m] = hhmm.split(":").map(Number);
    return `${h % 12 || 12}${m ? ":" + String(m).padStart(2, "0") : ""} ${h < 12 ? "am" : "pm"} UTC`;
  }
  function localTimeText(g) {
    try {
      const [h, m] = g.schedule.utc.split(":").map(Number);
      const wd = g.schedule.weekdays || [];          // 0 = Sunday … 6 = Saturday, in UTC
      const st = g.start ? new Date(g.start + "T00:00:00Z") : null;
      const now = st && st > new Date() ? st : new Date();
      let next = null;
      for (let i = 0; i < 8 && !next; i++) {
        const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + i, h, m));
        if (wd.includes(d.getUTCDay()) && d > now) next = d;
      }
      if (!next) return "";
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
      const time = next.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      const sameDays = wd.every((x) => {
        const d = new Date(Date.UTC(2026, 0, 4 + x, h, m)); // 4 Jan 2026 is a Sunday
        return d.getDay() === x;
      });
      const day = next.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
      return `${time} in your time zone${tz ? " (" + tz.replace(/_/g, " ") + ")" : ""}.` +
        (sameDays ? "" : " For you this falls on a different day of the week.") +
        ` Next class: ${day}.`;
    } catch (e) { return ""; }
  }

  /* "add to calendar": Google Calendar link, and an .ics file for Apple, Outlook and\u00a0other\u00a0calendars.
     The classes repeat weekly at the same UTC time, so they stay at that time when clocks change. */
  function calendarLinks(g) {
    const sc = g.schedule || {};
    if (!g.calendar || !g.start || !sc.utc || !sc.weekdays) return "";
    const [h, m] = sc.utc.split(":").map(Number);
    const st = new Date(g.start + "T00:00:00Z");
    const a = new Date(Date.UTC(st.getUTCFullYear(), st.getUTCMonth(), st.getUTCDate(), h, m));
    const b = new Date(a.getTime() + (sc.minutes || 60) * 60000);
    const f = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const days = sc.weekdays.map((x) => ["SU", "MO", "TU", "WE", "TH", "FR", "SA"][x]).join(",");
    const rule = `RRULE:FREQ=WEEKLY;BYDAY=${days}` + (sc.until ? `;UNTIL=${sc.until.replace(/-/g, "")}T235959Z` : "");
    const page = `https://learn.sutadhana.com/${gbase(g.id)}`;
    const google = "https://calendar.google.com/calendar/render?action=TEMPLATE" +
      "&text=" + encodeURIComponent("Pāḷi class (Sutadhana)") +
      "&dates=" + f(a) + "/" + f(b) +
      "&details=" + encodeURIComponent("Sutadhana online Pāḷi course. Lessons, texts and recordings: " + page) +
      "&recur=" + encodeURIComponent(rule);
    return `<div class="cal-add"><div class="cal-h">Add the classes to your calendar</div>
      <a class="btn block" href="${esc(google)}" target="_blank" rel="noopener">Google Calendar</a>
      <a class="btn block" href="${esc(g.calendar)}" download="Pali classes.ics">Apple, Outlook and\u00a0other\u00a0calendars</a>
      <p class="muted" style="font-size:.85rem;margin:8px 0 0">All the classes are added at once, and your calendar reminds you before each one.</p></div>`;
  }

  /* dāna card: three looks to choose from (settings.danaStyle a / b / c) */
  function danaCard(g, style) {
    if (!g.dana) return "";
    const text = `You may express your support and appreciation for the lessons by giving dāna, <span lang="pi" class="nowrap">yathā-pasādanaṃ</span>: according to your inspiration and ability. No act of generosity is too small, and it is always appreciated.`;
    const btn = (cls) => `<a class="btn ${cls}" href="${esc(g.dana)}" target="_blank" rel="noopener">Give dāna</a>`;
    if (style === "d") return `<div class="card dana dana-d"><div class="dana-top"><svg class="dana-ic" viewBox="0 0 48 48" aria-hidden="true"><path d="M24 8c4 5 6 10 6 15s-2 9-6 12c-4-3-6-7-6-12s2-10 6-15z"/><path d="M24 35c-6 0-12-3-16-9 5-1 10 0 14 3M24 35c6 0 12-3 16-9-5-1-10 0-14 3"/></svg><div class="dana-h">Dāna</div></div><p>You may express your support and appreciation for the lessons by giving dāna, <span lang="pi" class="nowrap">yathā-pasādanaṃ</span>: according to your inspiration and ability.</p>${btn("dana-btn-copper")}</div>`;
    if (style === "b") return `<div class="card dana dana-b"><div class="dana-h">Supporting the lessons</div><p>${text}</p>${btn("dana-btn-light")}</div>`;
    if (style === "c") return `<div class="card dana dana-c"><div class="dana-top"><svg class="dana-ic" viewBox="0 0 48 48" aria-hidden="true"><path d="M24 8c4 5 6 10 6 15s-2 9-6 12c-4-3-6-7-6-12s2-10 6-15z"/><path d="M24 35c-6 0-12-3-16-9 5-1 10 0 14 3M24 35c6 0 12-3 16-9-5-1-10 0-14 3"/></svg><div class="dana-h">Dāna</div></div><p>${text}</p>${btn("primary block")}</div>`;
    return `<div class="card dana dana-a"><div class="dana-h">Dāna</div><p>${text}</p>${btn("dana-btn-copper")}</div>`;
  }
  async function viewDanaOptions() {
    const g = state.group;
    await headerWithDue("lessons");
    const classes = `<div class="card"><div class="eyebrow">Classes</div><p style="margin:6px 0 0">${esc(g.schedule.days)}, ${esc(utcLabel(g.schedule.utc))}</p></div>`;
    $("#main").innerHTML = `<div class="head"><div class="eyebrow">For Mor only</div><h1>Dāna box versions</h1>
      <p class="sub">Each is shown as it would sit in the right-hand column, above the class times.</p></div>
      <div class="dana-opts">${["d", "a", "b", "c"].map((k, i) => `<div><h2>${i ? "Version " + i : "Combined version"}</h2><div class="side" style="display:flex;flex-direction:column;gap:14px">${danaCard(g, k)}${classes}</div></div>`).join("")}</div>`;
  }

  const DEMO_REC = "The recording of this lesson will be linked here after class.";

  /* ---- daily review reminder: a five-minute event every day in the student's own calendar ----
     Google Calendar gets a link; other calendars a ready-made .ics file (cal/review/, one per
     group and half hour, built by tools/build_review_cal.py) in floating time, so it stays at
     the chosen clock time wherever the student is. */
  const REMIND_BTN = `<button class="remind-open" type="button"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg><span>Remind me to review every day</span></button>`;
  function remindLinks(hm) {
    const g = state.group;
    const [h, m] = hm.split(":").map(Number);
    const d = new Date(), ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
    const t = (mm) => `${String(h).padStart(2, "0")}${String(mm).padStart(2, "0")}00`;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    const page = `https://learn.sutadhana.com/${gsub(g.id)}review`;
    const google = "https://calendar.google.com/calendar/render?action=TEMPLATE" +
      "&text=" + encodeURIComponent("Pāḷi word review (5 minutes)") +
      "&dates=" + ymd + "T" + t(m) + "/" + ymd + "T" + t(m + 5) + (tz ? "&ctz=" + encodeURIComponent(tz) : "") +
      "&details=" + encodeURIComponent("A few minutes of word review keeps the new words fresh: " + page) +
      "&recur=" + encodeURIComponent("RRULE:FREQ=DAILY");
    return { google, ics: `cal/review/${g.id}-${String(h).padStart(2, "0")}${String(m).padStart(2, "0")}.ics` };
  }
  /* Review settings window (Review tab) */
  function openRvSettings() {
    const cur = rvSet();
    // about how long a day takes once the reviews have built up: roughly 8 reviews per new card a day, ~7 s each
    const mins = (n) => Math.max(5, Math.round(n * 8 * 7 / 60 / 5) * 5);
    const LABEL = { 5: "Light", 10: "Relaxed", 20: "Steady", 30: "Keen", 50: "Intensive" };
    $("#gmBody").innerHTML = `<div class="eyebrow">Review</div><h2 id="gmTitle">Settings</h2>
      <fieldset class="rvs-f"><legend>New cards a day</legend>
        <div class="rvs-opts">${RV_PER_DAY.map((n) => `<label class="rvs-opt"><input type="radio" name="rvPer" value="${n}"${n === cur.perDay ? " checked" : ""}>
          <span><b>${n}</b><small>${LABEL[n]}${n === NEW_PER_DAY ? " · recommended" : ""}</small><small class="rvs-min">about ${mins(n)} min a&nbsp;day</small></span></label>`).join("")}</div>
        <p class="muted rvs-note">The time is a rough guide for once the reviews have built up, after a few weeks. Fewer new cards a day means fewer reviews later too. If the reviews start piling up, choose a lower number for a&nbsp;while.</p>
      </fieldset>
      <fieldset class="rvs-f"><legend>Cards to practice</legend>
        <label class="rvs-row"><input type="radio" name="rvKinds" value="both"${cur.kinds === "both" ? " checked" : ""}><span><b>Meanings and grammatical forms</b><small>What a word means, and the form of words as they appear in the&nbsp;texts</small></span></label>
        <label class="rvs-row"><input type="radio" name="rvKinds" value="meaning"${cur.kinds === "meaning" ? " checked" : ""}><span><b>Meanings only</b><small>Only what each word means. You can turn the grammar cards back on any&nbsp;time, and your progress on them is&nbsp;kept.</small></span></label>
      </fieldset>
      <p class="muted rvs-note">The number of new cards a day is for the main review. The reviews of the last lesson and the next lesson always show all their words, so you can prepare a whole lesson in one sitting, and the key words before class are always the ${KEY_WORDS} most useful&nbsp;ones.</p>
      <button class="btn primary block" id="rvsSave" type="button">Save</button>`;
    $("#rvsSave").onclick = () => {
      const per = +($('input[name="rvPer"]:checked') || {}).value || NEW_PER_DAY;
      const kinds = ($('input[name="rvKinds"]:checked') || {}).value || "both";
      store.set("sd:rvset", { perDay: per, kinds });
      session = null;
      closeGrammar();
      route();
    };
    const md = $("#gmodal");
    md.hidden = false; document.body.classList.add("modal-open");
    requestAnimationFrame(() => md.classList.add("show"));
  }
  document.addEventListener("click", (e) => { if (e.target.closest("#rvSetBtn")) openRvSettings(); });
  function openReminder() {
    const saved = store.get("sd:remtime", "08:00");
    const opts = [];
    for (let h = 5; h < 24; h++) for (const m of [0, 30]) {
      const v = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
      const label = new Date(2026, 0, 1, h, m).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      opts.push(`<option value="${v}"${v === saved ? " selected" : ""}>${esc(label)}</option>`);
    }
    $("#gmBody").innerHTML = `<div class="eyebrow">Review</div><h2 id="gmTitle">A daily reminder</h2>
      <p style="margin:0 0 14px">A few minutes every day is what makes the words stay. Choose a time, and your calendar will remind you each day.</p>
      <label class="rem-time"><span>Remind me at</span><select id="remTime">${opts.join("")}</select></label>
      <div class="rem-btns"><a class="btn primary block" id="remG" target="_blank" rel="noopener">Google Calendar</a>
        <a class="btn block" id="remI" download="Pali review reminder.ics">Apple, Outlook and other calendars</a></div>
      <p class="muted" style="font-size:.88rem;margin:12px 0 0">It’s a five-minute event at the same time every day. You can change it or delete it in your calendar whenever you like.</p>`;
    const sel = $("#remTime");
    const set = () => { const l = remindLinks(sel.value); $("#remG").href = l.google; $("#remI").href = l.ics; store.set("sd:remtime", sel.value); };
    sel.onchange = set; set();
    const md = $("#gmodal");
    md.hidden = false; document.body.classList.add("modal-open");
    requestAnimationFrame(() => md.classList.add("show"));
  }

  /* ---------------- views ---------------- */
  // the next class day after a given day (from the Saturday / Tuesday schedule)
  function nextClassDate(g, after) {
    const wd = g.schedule?.weekdays || [];
    let base = after ? new Date(after + "T12:00:00Z") : new Date();
    if (!after && g.start) { const s = new Date(g.start + "T12:00:00Z"); s.setUTCDate(s.getUTCDate() - 1); if (s > base) base = s; }
    const today = new Date(); today.setUTCHours(0, 0, 0, 0);
    for (let i = 1; i < 15; i++) {
      const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + i, 12));
      if (wd.includes(d.getUTCDay()) && d >= today) return d.toISOString().slice(0, 10);
    }
    return "";
  }
  async function nextLesson(g) {
    if (g.next === null) return null;
    const done = visibleLessons(g);
    const last = done[done.length - 1];
    const n = g.next?.n || (last ? last.n + 1 : 1);
    if (g.next?.items?.length) return { n, date: g.next.date || nextClassDate(g, last?.date), items: g.next.items, set: true };
    const lib = (await load("library/index.json")).filter((x) => x.id.startsWith("ncrp-"));
    const read = new Set(done.flatMap((l) => l.items.filter((it) => it.text && !it.to).map((it) => it.text)));
    const lastItem = last ? last.items.filter((it) => it.text).slice(-1)[0] : null;
    const lastText = lastItem?.text;
    let i = lastText ? lib.findIndex((x) => x.id === lastText) + 1 : 0;
    const items = [];
    if (lastItem?.to) items.push({ text: lastText, from: lastItem.to + 1 });
    for (; i < lib.length && items.length < 3; i++) if (!read.has(lib[i].id)) items.push({ text: lib[i].id });
    return items.length ? { n, date: nextClassDate(g, last?.date), items, set: false } : null;
  }

  // the rows of a lesson's items, with a small heading wherever the group changes
  function itemRows(items, meta, href, cls) {
    let k = 0, last = null;
    return items.map((it) => {
      const grp = itemGroup(it, meta);
      const head = grp && grp !== last ? `<div class="grp-h">${esc(grp)}</div>` : "";
      last = grp || last;
      k++;
      if (it.bookGrammar) {
        const b = BOOK_GRAMMAR[it.bookGrammar] || {};
        return `${head}<button type="button" class="${cls} bookg" data-bookg="${esc(it.bookGrammar)}"><span class="dot">${k}</span>
          <span class="t"><b>Grammar ${esc(it.bookGrammar)}</b><small>In the book, pages ${esc(b.pages || "")} · with links to Mor’s grammar guide</small></span><span class="arr" aria-hidden="true">›</span></button>`;
      }
      if (it.guide) {
        const roman = Object.keys(ROMAN).find((r) => ROMAN[r] === +it.guide) || it.guide;
        return `${head}<a class="${cls}" href="${gsub(state.group.id)}bookgrammar/${esc(it.guide)}"><span class="dot">${k}</span>
          <span class="t"><b>Grammar Guide for the book · Grammar ${esc(roman)}</b><small>The grammar of Lesson ${esc(it.guide)}, in simple words</small></span><span class="arr" aria-hidden="true">›</span></a>`;
      }
      if (it.grammar) {
        return `${head}<a class="${cls}" href="${gsub(state.group.id)}grammar/${esc(it.grammar)}"><span class="dot">${k}</span>
          <span class="t"><b>${esc(it.label || GRAMMAR_TITLES[it.grammar] || it.grammar)}</b><small>Mor’s grammar guide</small></span><span class="arr" aria-hidden="true">›</span></a>`;
      }
      if (!it.text && it.url) return `${head}<a class="${cls}" href="${esc(it.url)}" target="_blank" rel="noopener"><span class="dot">${k}</span><span class="t"><b>${esc(it.label || "")}</b>${it.detail ? `<small>${esc(it.detail)}</small>` : ""}</span><span class="arr" aria-hidden="true">↗</span></a>`;
      if (!it.text) return `${head}<div class="${cls}"><span class="dot">${k}</span><span class="t"><b>${esc(it.label || "")}</b>${it.detail ? `<small>${esc(it.detail)}</small>` : ""}</span></div>`;
      const m = meta(it.text), part = partLabel(it, unitOf(m.titleEn));
      return `${head}<a class="${cls}" href="${href(m)}"><span class="dot">${k}</span><span class="t"><b lang="pi">${esc(m.title)}${part ? ` <span class="part">${part}</span>` : ""}</b>
        <small>${[m.titleEn && esc(m.titleEn), m.ref && `<span class="nobr">${esc(m.ref)}</span>`].filter(Boolean).join(" · ")}${m.audio ? ` · <span class="has-audio">${HP_ICON}Audio</span>` : ""}</small></span><span class="arr" aria-hidden="true">›</span></a>`;
    }).join("");
  }
  function openBookGrammar(id) {
    const b = BOOK_GRAMMAR[id]; if (!b) return;
    const g = state.group;
    $("#gmBody").innerHTML = `<div class="eyebrow">A New Course in Reading Pāḷi</div><h2 id="gmTitle">Grammar ${esc(id)}</h2>
      <p style="margin:0 0 12px">In the book, <b>pages ${esc(b.pages)}</b>. Its sections, with the matching topic in Mor’s grammar guide:</p>
      <ol class="bookg-list">${b.sections.map(([t, gid]) => `<li><span>${esc(t)}</span>${gid ? `<a href="#" data-gram="${gid}">Grammar guide ›</a>` : ""}</li>`).join("")}</ol>
      <p class="bookg-btns"><a class="btn primary" href="${gsub(g.id)}bookgrammar/${ROMAN[id]}">Grammar Guide for the book</a>${g.book ? `<a class="btn" href="${esc(g.book)}" target="_blank" rel="noopener">Open the book · pages ${esc(b.pages)}</a>` : ""}${g.materials ? `<a class="btn" href="${esc(g.materials)}" target="_blank" rel="noopener">Course materials folder</a>` : ""}</p>`;
    const m = $("#gmodal");
    m.hidden = false; document.body.classList.add("modal-open");
    requestAnimationFrame(() => m.classList.add("show"));
  }

  async function viewGroup() {
    const g = state.group;
    const lessons = visibleLessons(g).slice().reverse();
    await headerWithDue("lessons");
    let deck = [], d = { total: 0 };
    try { deck = await getDeck(); d = dueInfo(deck); } catch (e) { /* ignore */ }
    const lib = await load("library/index.json");
    const meta = (id) => lib.find((x) => x.id === id) || { id, title: id, titleEn: id };
    const titleOf = (id) => meta(id).titleEn || id;
    const play = `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z"/></svg>`;
    const card = (l) => `
      <div class="lcard${l.published ? "" : " draft"}">
        <a class="lmain" href="${gsub(g.id)}lesson/${l.n}">
          <div class="num"><small>LESSON</small><b>${l.n}</b></div>
          <div class="t"><b>${esc(l.title || "Lesson " + l.n)}</b><span class="dt-m">${fmtShort(l.date)}</span><span>${l.items.map((i) => i.text ? titleOf(i.text) + (partLabel(i) ? ` (${partLabel(i, unitOf(titleOf(i.text)))})` : "") : i.label || (i.grammar && GRAMMAR_TITLES[i.grammar]) || "").filter(Boolean).map((x, i, a) => `<i class="lt">${esc(x)}${i < a.length - 1 ? "\u00a0·" : ""}</i>`).join(" ")}</span></div>
          <div class="meta">${fmtShort(l.date)}${l.published ? "" : "<br>Draft (preview)"}</div>
          <div class="arr" aria-hidden="true">›</div></a>
        ${l.recording === "demo" ? `<button class="recbtn demo" data-note="${DEMO_REC}" data-label="Recording" aria-label="Recording of lesson ${l.n} (example)">${play}<span>Recording</span></button>`
          : l.recording ? `<a class="recbtn" href="${esc(l.recording)}" target="_blank" rel="noopener" aria-label="Recording of lesson ${l.n}">${play}<span>Recording</span></a>` : ""}
      </div>`;
    // prepare for the next lesson
    const nx = await nextLesson(g);
    let prep = "";
    if (nx) {
      const nDeck = await nextDeck(g, nx);
      const nDue = dueInfo(nDeck, String(nx.n)).total;
      const withKey = hasKeyDeck(nDeck), kDue = withKey ? dueInfo(keyDeck(nDeck), String(nx.n)).total : 0;
      const when = nx.date ? new Date(nx.date + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }) : "";
      prep = `<section class="prep" aria-labelledby="prepH">
        <div class="prep-h"><div><h2 id="prepH" class="prep-title">Prepare for next\u00a0lesson</h2>
          <div class="prep-sub">Lesson\u00a0${nx.n}${when ? " · " + esc(when).replace(/ (\d+) (\S+)$/, " $1\u00a0$2") : ""}</div></div>
          <span class="prep-tag">Coming up</span></div>
        <div class="prep-list">${itemRows(nx.items, meta, (m) => `${gsub(g.id)}read/${m.id}?lesson=${nx.n}`, "prep-row")}</div>
        ${nDeck.length ? `<a class="rvbtn" href="${gsub(g.id)}review?lesson=${nx.n}${withKey ? "&key=1" : ""}"><span class="rv-ic" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3" y="6" width="13" height="15" rx="2"/><path d="M8 3h11a2 2 0 0 1 2 2v12"/></svg></span>
          <span class="rv-t"><b>${withKey ? "Key words to\u00a0learn" : "New words to\u00a0learn"}</b><small>${withKey ? `the ${KEY_WORDS} most useful, before class` : "before the class"}</small></span>${(withKey ? kDue : nDue) ? `<span class="rv-n" title="${withKey ? kDue : nDue} cards ready">${withKey ? kDue : nDue}</span>` : ""}
          <span class="rv-go" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></span></a>
        ${withKey ? `<a class="rvmore" href="${gsub(g.id)}review?lesson=${nx.n}"><span>All the new words of this lesson</span><span class="rvmore-n">${nDue}<span aria-hidden="true"> ›</span></span></a>` : ""}
        <p class="muted" style="font-size:.88rem;margin:2px 0 0">Read the texts, listen to them and try your own translation before class.</p>` : ""}
      </section>`;
    }
    const latest = lessons[0];
    const band = latest || prep ? `<div class="band">
        ${latest ? `<h2 class="band-h">Latest lesson</h2>${card(latest)}` : ""}
        ${prep ? `<div style="height:${latest ? 18 : 0}px"></div>${prep}` : ""}</div>` : "";
    const older = lessons.slice(1);
    const welcome = g.start ? `<div class="notice">Welcome!<br>The course starts on ${esc(new Date(g.start + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })).replace(/ (\d+) (\S+)$/, " $1\u00a0$2")}.<br>Each lesson will appear here after class.</div>` : "";
    const earlier = (g.earlier || []).length ? `
      <details class="earlier"><summary><span>Lessons ${g.earlier[0].n}–${g.earlier[g.earlier.length - 1].n}: recordings</span></summary>
      <ul class="rec-list">${g.earlier.map((e) => `<li><a href="${esc(e.recording)}" target="_blank" rel="noopener"><span>${play} Lesson ${e.n}</span><span class="muted">${fmtShort(e.date)}</span></a></li>`).join("")}</ul></details>` : "";
    const below = older.length || earlier ? `<h2 class="divider"><span>Earlier lessons</span></h2>${older.map(card).join("")}${earlier}` : "";
    $("#main").innerHTML = `
      <div class="site-title"><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 8c4 5 6 10 6 15s-2 9-6 12c-4-3-6-7-6-12s2-10 6-15z"/><path d="M24 35c-6 0-12-3-16-9 5-1 10 0 14 3M24 35c6 0 12-3 16-9-5-1-10 0-14 3"/></svg><span>Sutadhana Learning Platform</span></div>
      <div class="head"><h1>Lessons</h1>
        <p class="sub">Each lesson holds the texts we read together, the recording and the new words.</p></div>
      <div class="cols">
        <div class="main">${band && !latest && g.start ? welcome : ""}${band || (g.start && !visibleLessons(g).length ? `<div class="notice">Welcome!<br>The course starts on ${esc(new Date(g.start + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })).replace(/ (\d+) (\S+)$/, " $1\u00a0$2")}.<br>Each lesson will appear here after class.</div>` : `<div class="notice">The first lesson in the app will appear here after class.</div>`)}${below}</div>
        <aside class="side">
          <div class="card"><div class="eyebrow">Word review</div>
            <div class="big">${d.total}</div><div class="muted">${d.total === 1 ? "card" : "cards"} to review today</div>
            <a class="btn primary block" style="margin-top:14px" href="${gsub(g.id)}review?all=1">${d.total ? "Start review" : "Open review"}</a>
            <p class="muted" style="font-size:.85rem;margin:10px 0 0">Words from all the lessons we’ve covered so far. ${SAVED}</p>
            ${REMIND_BTN}</div>
          ${danaCard(g, g.settings?.danaStyle || "d")}
          ${g.ended ? (g.materials ? `<div class="card"><div class="eyebrow">Course materials</div>
            <p style="margin:6px 0 0"><a href="${esc(g.materials)}" target="_blank" rel="noopener">Course materials folder</a></p></div>` : "") : `<div class="card"><div class="eyebrow">Classes</div>
            <p style="margin:6px 0 0">${esc(g.schedule.days)}, <button class="timebtn" id="lessonTime" aria-describedby="pop">${esc(utcLabel(g.schedule.utc))}</button></p>
            ${calendarLinks(g)}
            ${g.materials ? `<p style="margin:10px 0 0"><a href="${esc(g.materials)}" target="_blank" rel="noopener">Course materials folder</a></p>` : ""}</div>`}
        </aside>
      </div>`;
    const tb = $("#lessonTime"), txt = localTimeText(g);
    if (tb && txt) {
      tb.dataset.note = txt; tb.dataset.label = "Your local time";
      tb.onmouseenter = () => showPop(tb); tb.onmouseleave = () => { if (!tb.dataset.pinned) hidePop(); };
      tb.onclick = (e) => { e.stopPropagation(); togglePop(tb); };
    } else if (tb) tb.classList.add("plain");
  }

  async function viewLesson(n) {
    const g = state.group;
    const l = g.lessons.find((x) => String(x.n) === String(n));
    await headerWithDue("lessons");
    if (!l || (!l.published && !PREVIEW)) { $("#main").innerHTML = `<a class="back" href="${gbase(g.id)}"><span aria-hidden="true" style="color:var(--accent)">←</span> All lessons</a><div class="notice">This lesson isn’t available yet.</div>`; return; }
    const lib = await load("library/index.json");
    const meta = (id) => lib.find((x) => x.id === id) || { id, titleEn: id };
    const items0 = itemRows(l.items, meta, (m) => `${gsub(g.id)}read/${m.id}?lesson=${l.n}`, "row lrow");
    let k = 0;
    const items = l.items.map((i) => {
      k++;
      if (i.text) {
        const m = meta(i.text);
        return `<a class="row" href="${gsub(g.id)}read/${m.id}?lesson=${l.n}"><div class="dot">${k}</div>
          <div class="t"><b>${esc(m.title)}${m.titleEn ? ` <span class="muted" style="display:inline;font-size:1rem">· ${esc(m.titleEn)}</span>` : ""}</b><span>${[m.source, m.ref].filter(Boolean).map(esc).join(" · ")}${m.audio ? ` · <span class="has-audio">${HP_ICON}Audio</span>` : ""}</span></div><div class="arr" aria-hidden="true">›</div></a>`;
      }
      if (i.grammar) return `<a class="row" href="${gsub(g.id)}grammar/${esc(i.grammar)}"><div class="dot">${k}</div><div class="t"><b>${esc(i.label || GRAMMAR_TITLES[i.grammar] || i.grammar)}</b><span>Mor’s grammar guide</span></div><div class="arr" aria-hidden="true">›</div></a>`;
      return `<div class="row"><div class="dot">${k}</div><div class="t"><b>${esc(i.label)}</b>${i.detail ? `<span>${esc(i.detail)}</span>` : ""}</div></div>`;
    }).join("");

    // word list: headwords first met in this lesson vs. met in an earlier lesson
    const before = new Set();
    for (const pl of visibleLessons(g)) {
      if (pl.n >= l.n) break;
      for (const c of await buildDeck([pl])) if (c.kind === "meaning") before.add(c.lemma);
    }
    const lessonDeck = await buildDeck([l]);
    const lessonDue = dueInfo(lessonDeck, String(l.n)).total;
    const here = lessonDeck.filter((c) => c.kind === "meaning");
    const fresh = here.filter((c) => !before.has(c.lemma)), seen = here.filter((c) => before.has(c.lemma));
    const listHtml = (arr) => arr.length ? `<div class="wl">${arr.map((c) => `<div class="p">${esc(c.lemma)}</div><div class="m">${esc(c.meaning)}</div>`).join("")}</div>` : `<p class="muted">None.</p>`;

    $("#main").innerHTML = `
      <a class="back" href="${gbase(g.id)}"><span aria-hidden="true" style="color:var(--accent)">←</span> All lessons</a>
      <div class="head"><div class="eyebrow">Lesson ${l.n}${l.date ? " · " + fmtDate(l.date) : ""}${l.published ? "" : " · draft"}</div>
        <h1>${esc(l.title || "Lesson " + l.n)}</h1></div>
      <div class="cols">
        <div class="main">
          ${l.recording === "demo" ? `<button class="btn recbtn-l demo" data-note="${DEMO_REC}" data-label="Recording" style="align-self:flex-start"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>Watch the recording</button>` : ""}
          ${l.recording && l.recording !== "demo" ? `<a class="btn" href="${esc(l.recording)}" target="_blank" rel="noopener" style="align-self:flex-start"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>Watch the recording</a>` : ""}
          <div class="eyebrow" style="margin-top:4px">What we read, in order</div>
          ${items0}
          ${l.next ? `<div class="notice"><b style="font-weight:700">For next time:</b> ${esc(l.next)}</div>` : ""}
        </div>
        <aside class="side"><div class="card">
          ${l.published || PREVIEW ? `<a class="rvbtn" href="${gsub(g.id)}review?lesson=${l.n}">
            <span class="rv-ic" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3" y="6" width="13" height="15" rx="2"/><path d="M8 3h11a2 2 0 0 1 2 2v12"/></svg></span>
            <span class="rv-t"><b>Review vocabulary</b><small>from this lesson</small></span>
            ${lessonDue ? `<span class="rv-n" title="${lessonDue} cards ready">${lessonDue}</span>` : ""}
            <span class="rv-go" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></span></a>
          <p class="muted" style="font-size:.85rem;margin:8px 0 18px">Practice only this lesson’s words, with their own schedule.</p>` : ""}
          <div class="eyebrow">Words in this lesson</div>
          <div class="seg" role="group" aria-label="Word list">
            <button aria-pressed="true" data-wl="new">New · ${fresh.length}</button>
            <button aria-pressed="false" data-wl="seen">Seen before · ${seen.length}</button></div>
          <div id="wlNew">${listHtml(fresh)}</div><div id="wlSeen" hidden>${listHtml(seen)}</div>
          <p class="muted" style="font-size:.85rem;margin:10px 0 0">${l.published ? "These words are in your review." : "Words join the review when the lesson is published."}</p>
          <div class="two-btns"><a class="btn" href="${gsub(g.id)}glossary/${l.n}?print=1">Save glossary as PDF</a>
            <button class="btn" id="anki">Export to Anki</button></div>
        </div></aside>
      </div>`;
    $("#main").querySelectorAll("[data-wl]").forEach((b) => b.onclick = () => {
      $("#main").querySelectorAll("[data-wl]").forEach((x) => x.setAttribute("aria-pressed", x === b));
      $("#wlNew").hidden = b.dataset.wl !== "new"; $("#wlSeen").hidden = b.dataset.wl !== "seen";
    });
    $("#anki").onclick = () => exportAnki(here, `${g.id}-lesson-${l.n}`);
  }

  async function viewGlossary(n, autoPrint) {
    const g = state.group;
    const l = g.lessons.find((x) => String(x.n) === String(n));
    await headerWithDue("lessons");
    if (!l || (!l.published && !PREVIEW)) { $("#main").innerHTML = `<div class="notice">This lesson isn’t available yet.</div>`; return; }
    const sections = [];
    for (const it of l.items.filter((i) => i.text)) {
      const t = await load(`library/${it.text}.json`);
      const seen = new Set(), rows = [];
      t.paras.forEach((p, pi) => inRange(it, pi) && p.t.forEach((tok) => {
        if (tok.length < 2 || seen.has(tok[1])) return;
        seen.add(tok[1]);
        const w = t.words[tok[1]];
        const meaning = w.ctx + (w.dpd && w.dpd !== w.ctx ? ` (DPD: ${w.dpd})` : "");
        const gram = w.label + (w.lemma && w.lemma.toLowerCase() !== tok[0].toLowerCase() ? `, from ${w.lemma}` : "");
        rows.push(`<tr><td lang="pi">${esc(tok[0].toLowerCase())}</td><td>${esc(gram)}</td><td>${esc(meaning)}</td></tr>`);
      }));
      sections.push(`<section class="gl-sec"><h2><span lang="pi">${esc(t.title)}</span> · ${esc(t.titleEn || "")}</h2>
        <p class="muted">${[t.source, t.ref && t.ref.replace(/ /g, "\u00a0")].filter(Boolean).map(esc).join(" · ")}</p>
        <table class="gl"><thead><tr><th>Pāḷi</th><th>Grammar</th><th>Meaning</th></tr></thead><tbody>${rows.join("")}</tbody></table></section>`);
    }
    $("#main").innerHTML = `<div class="noprint"><a class="back" href="${gsub(g.id)}lesson/${l.n}"><span aria-hidden="true" style="color:var(--accent)">←</span> Back to Lesson ${l.n}</a>
        <p><button class="btn primary" id="doPrint">Save as PDF / print</button> <span class="muted" style="font-size:.9rem">In the print window, choose “Save as PDF”.</span></p></div>
      <div class="glossary"><div class="eyebrow">Sutadhana · Pāḷi course</div><h1>Lesson ${l.n} glossary</h1>
      <p class="sub">${esc(l.title || "")}${l.date ? " · " + fmtDate(l.date) : ""}</p>${sections.join("")}
      <p class="textcredit">Word meanings from the Digital Pāḷi Dictionary by Bodhirasa Bhikkhu (CC BY-NC-SA 4.0); grammar labels simplified.</p></div>`;
    $("#doPrint").onclick = () => window.print();
    if (autoPrint) setTimeout(() => window.print(), 400);
  }

  function exportAnki(cards, name) {
    const rows = cards.map((c) => [c.lemma, c.meaning, c.line ? c.line.replace(c.form, `<b>${c.form}</b>`) : "", c.ref || ""]
      .map((v) => String(v).replace(/\t|\n/g, " ")).join("\t"));
    const blob = new Blob(["#separator:tab\n#html:true\n#columns:Pāḷi\tMeaning\tExample\tSource\n" + rows.join("\n") + "\n"], { type: "text/tab-separated-values" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name + ".txt";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  /* ---------------- reader ---------------- */
  // "My translation" is kept per box.  A text whose long passages were split into boxes (t.boxOf: the
  // passage each box came from) keeps them under new keys; what was written for the old, longer passage
  // shows in the first of its boxes until the student edits it.
  const myTrKey = (t, pi) => t.boxOf ? `sd:mytr:${t.id}:b${pi}` : `sd:mytr:${t.id}:${pi}`;
  const myTr = (t, pi) => {
    const v = store.get(myTrKey(t, pi), "");
    if (v || !t.boxOf || t.boxOf.indexOf(t.boxOf[pi]) !== pi) return v || "";
    return store.get(`sd:mytr:${t.id}:${t.boxOf[pi]}`, "") || "";
  };
  const textScale = () => Number(store.get("sd:textscale", 1)) || 1;
  const hints = () => store.get("sd:hints", { subj: false, verb: false });
  // ---- Listening: Mor's reading of the text ----
  const PLAY_SVG = `<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="7 4 20 12 7 20 7 4"/></svg>`;
  const PAUSE_SVG = `<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>`;
  const SPEEDS = [1, 0.85, 0.7];
  const mmss = (x) => { x = Math.max(0, Math.round(x || 0)); return Math.floor(x / 60) + ":" + String(x % 60).padStart(2, "0"); };
  function getSpeed() { try { const v = parseFloat(localStorage.getItem("sd:speed")); return SPEEDS.includes(v) ? v : 1; } catch (e) { return 1; } }
  function stopAudio() { if (state.audio) { state.audio.pause(); if (state.audio._drop) state.audio._drop(); state.audio = null; } }
  // turning circle on a Listen or play button while Mor's reading is still on its way
  const spinSvg = (n) => `<svg class="spin" width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.2-8.56"/></svg>`;
  const SEG_PLAY =`<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="7 4 20 12 7 20 7 4"/></svg>`;
  const SEG_PAUSE = `<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>`;
  function listenBar(t, lines) {
    return `<div class="listen${lines ? " has-lines" : ""}" id="listen">
      <div class="lrow">
      <button class="lplay" id="lplay" aria-label="Play Mor’s reading">${PLAY_SVG}</button>
      <div class="lbody">
        <div class="ltop"><span class="ltitle">${HP_ICON}<span class="lt-long">Listen to Mor read this text</span><span class="lt-short">Mor’s reading</span></span><span class="ltime" id="ltime">0:00 / ${mmss(t.audioDur)}</span></div>
        <input type="range" class="lbar" id="lbar" min="0" max="${t.audioDur || 100}" step="0.5" value="0" aria-label="Position in the recording">
      </div>
      <button class="chip lspeed" id="lspeed" aria-label="Playback speed">${getSpeed()}×</button>
      </div>
    </div>`;
  }
  /* Mor's reading.  With read-along data (segs: [passage, first token, last token, start s, end s]
     for each line or sentence) the line being read is highlighted, and in "line by line" mode
     each line has its own play button; "repeat the line" plays it again and again. */
  function wireListen(t, segs) {
    stopAudio();
    const a = new Audio(); a.preload = "none"; state.audio = a;
    // want: what was pressed before the recording had arrived ("all" or a box's range); it plays once it's in
    let loaded = false, loadP = null, pct = 0, want = null, unlocked = false, dlDone = false, streaming = false, noStream = false;
    let ctrl = new AbortController(), bgT = 0;
    a._drop = () => { if (!dlDone) ctrl.abort(); if (a.src.startsWith("blob:")) URL.revokeObjectURL(a.src); };
    const btn = $("#lplay"), bar = $("#lbar"), time = $("#ltime"), sp = $("#lspeed");
    const total = () => a.duration && isFinite(a.duration) ? a.duration : t.audioDur || 0;
    const paint = () => {
      bar.max = total(); if (!bar.matches(":active")) bar.value = a.currentTime;
      bar.style.setProperty("--fill", (total() ? a.currentTime / total() * 100 : 0) + "%");
      time.textContent = mmss(a.currentTime) + " / " + mmss(total());
    };
    // a line or a whole box playing on its own: which one (only = {a, b, box}), and where it stops
    let only = null, stopAt = null, waitT = 0, raf = 0, cur = -1, userScroll = 0;
    const segEls = segs ? [...document.querySelectorAll("#text .rline")] : [];
    const segEl = (k) => segEls.find((el) => +el.dataset.s === k);
    const boxRange = (pi) => { const ks = segs.map((x, k) => (x[0] === pi ? k : -1)).filter((k) => k >= 0); return ks.length ? { a: ks[0], b: ks[ks.length - 1], box: pi } : null; };
    const paintSegBtns = () => {
      const playing = only && !a.paused;
      document.querySelectorAll("#text .boxplay").forEach((b) => {
        const p = +b.dataset.p, wait = !!want && want !== "all" && want.box === p, on = !wait && playing && only.box === p;
        b.innerHTML = wait ? spinSvg(12) + "<span>Loading</span>" : (on ? SEG_PAUSE : SEG_PLAY) + `<span>${on ? "Pause" : "Listen"}</span>`;
        b.classList.toggle("on", on); b.classList.toggle("wait", wait);
      });
    };
    const setBtn = () => {
      if (want) { btn.innerHTML = spinSvg(24); btn.setAttribute("aria-label", "Loading Mor’s reading"); btn.classList.add("busy"); paintSegBtns(); return; }
      const on = !a.paused; btn.innerHTML = on ? PAUSE_SVG : PLAY_SVG; btn.classList.remove("busy");
      btn.setAttribute("aria-label", on ? "Pause" : "Play Mor’s reading"); $("#listen").classList.toggle("on", on); paintSegBtns(); };
    const showLoading = () => { time.textContent = pct > 0 ? `Loading… ${pct}%` : "Loading…"; };
    // The whole file is fetched once (so it also works offline afterwards).  It starts loading as soon as
    // the text opens, so Listen usually plays at once; pressed before it has arrived, the button turns
    // and the time shows how much has come, and it plays as soon as the recording is in.
    function ensure() {
      if (loaded) return Promise.resolve(true);
      if (loadP) return loadP;
      loadP = (async () => {
        try {
          const res = await fetch(t.audio + "?v=" + state.dataVersion, { signal: ctrl.signal });
          if (!res.ok) throw new Error(res.status);
          const size = +res.headers.get("content-length") || 0, type = res.headers.get("content-type") || "audio/mp4";
          let blob;
          if (size && res.body && res.body.getReader) {
            const rd = res.body.getReader(), parts = []; let got = 0;
            for (;;) {
              const { done, value } = await rd.read(); if (done) break;
              parts.push(value); got += value.length;
              const p = Math.min(99, Math.floor(got / size * 100));
              if (p !== pct) { pct = p; if (want && state.audio === a) showLoading(); }
            }
            blob = new Blob(parts, { type });
          } else blob = await res.blob();
          dlDone = true;   // the whole file is in (and saved for offline use by the service worker)
          if (state.audio !== a) return false;
          if (streaming) return true;   // already playing straight from the server: leave the player alone
          a.preload = "auto"; a.src = URL.createObjectURL(blob);
          await new Promise((r) => { if (a.readyState >= 1) r(); else { a.addEventListener("loadedmetadata", r, { once: true }); setTimeout(r, 4000); } });
          loaded = true;
        } catch (e) { loadP = null; }
        return loaded;
      })();
      return loadP;
    }
    // iPhones only let a sound play later if its player was touched during the press itself
    const unlock = () => { if (unlocked || a.src) return; unlocked = true; try { a.load(); } catch (e) {} };
    async function request(w) {   // w: "all" (the big play button) or a box's range
      if (loaded) { if (w === "all") playAll(); else playRange(w); return; }
      if (want && (want === w || (w !== "all" && want !== "all" && want.box === w.box))) { want = null; setBtn(); paint(); return; }   // pressed again while loading: never mind
      // Pressed before the whole file is in: play straight from the server instead of waiting for all of it
      // (it starts within a second; the full download goes on quietly for offline use).
      if (!noStream && navigator.onLine !== false) { stream(w); return; }
      unlock(); want = w; setBtn(); showLoading();
      const ok = await ensure();
      if (state.audio !== a || want !== w) return;
      want = null; setBtn(); paint();
      if (!ok) { time.textContent = "Can’t load the recording right now"; return; }
      if (w === "all") playAll(); else playRange(w);
    }
    function stream(w) {
      // Stop the full download for now: on a slow line it would share the connection with the player, and the
      // browser makes a player that asks for the same address wait until that download is complete (20 s and
      // more in Thailand).  The player gets its own address, so it fetches only the part it needs, straight
      // from where the box begins; the copy for offline use is fetched again once playing stops.
      if (!dlDone) { ctrl.abort(); loadP = null; }
      streaming = true; loaded = true; want = w; setBtn(); time.textContent = "Loading…";
      a.preload = "auto"; a.src = t.audio + "?v=" + state.dataVersion + "&play=1";
      const fail = () => {   // no connection after all: fall back to the saved copy
        if (state.audio !== a || !streaming || a.currentTime > 0) return;
        streaming = false; loaded = false; noStream = true; a.removeAttribute("src"); a.load();
        const w2 = want; want = null; if (w2) request(w2);
      };
      a.addEventListener("error", fail, { once: true });
      a.addEventListener("playing", () => { if (want === w) { want = null; setBtn(); } }, { once: true });
      if (w === "all") { playAll(); return; }   // play() inside the press, as iPhones want
      a.load();
      a.addEventListener("loadedmetadata", () => { if (state.audio === a && want === w) playRange(w); }, { once: true });
    }
    // which line is being read: the last one that has started (it stays lit through the pause after it)
    const segAt = (x) => { let k = -1; if (!segs) return k; for (let i = 0; i < segs.length && segs[i][3] <= x + 0.05; i++) k = i; return k; };
    function light(k) {
      if (k === cur) return;
      if (cur >= 0) { const o = segEl(cur); if (o) o.classList.remove("on"); }
      cur = k;
      const el = k >= 0 ? segEl(k) : null;
      if (!el) return;
      el.classList.add("on");
      // keep the line in view while listening, unless the reader is scrolling around
      if (Date.now() - userScroll > 2500) {
        const r = el.getBoundingClientRect();
        if (r.top < 70 || r.bottom > innerHeight - 50) el.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    }
    function tick() {
      if (state.audio !== a) return;
      if (stopAt != null && a.currentTime >= stopAt) {
        stopAt = null; a.pause();
      }
      paint(); light(segAt(a.currentTime));
      if (!a.paused) raf = requestAnimationFrame(tick);
    }
    function playRange(r) {   // r = {a: first line, b: last line, box: passage or undefined}
      if (!loaded || state.audio !== a) return;
      clearTimeout(waitT);
      // play on to just before the next passage begins (the timings' end of a line can come too early
      // and cut off the last word); the last passage plays to the end of the recording
      const nx = segs[r.b + 1];
      only = r; stopAt = nx ? Math.max(segs[r.b][4] + 0.12, nx[3] - 0.25) : null;
      a.currentTime = Math.max(0, segs[r.a][3] - 0.08);
      a.playbackRate = getSpeed(); a.play().catch(() => {});
    }
    function playAll() {   // the big button always plays on from here
      if (!loaded || state.audio !== a) return;
      clearTimeout(waitT); only = null; stopAt = null;
      a.playbackRate = getSpeed(); a.play().catch(() => {});
    }
    a.playbackRate = getSpeed();
    btn.onclick = () => {
      if (!a.paused) { a.pause(); return; }
      request("all");
    };
    a.addEventListener("play", () => { setBtn(); cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); });
    a.addEventListener("pause", setBtn);
    // after listening, quietly fetch the whole file again so the text also works offline
    const saveLater = () => {
      clearTimeout(bgT);
      bgT = setTimeout(() => {
        if (state.audio !== a || !streaming || dlDone || !a.paused) return;
        ctrl = new AbortController();
        fetch(t.audio + "?v=" + state.dataVersion, { signal: ctrl.signal }).then((r) => r.ok && r.blob())
          .then((b) => { if (b) dlDone = true; }).catch(() => {});
      }, 1500);
    };
    a.addEventListener("pause", saveLater); a.addEventListener("ended", saveLater);
    a.addEventListener("play", () => { clearTimeout(bgT); if (streaming && !dlDone) ctrl.abort(); });
    a.addEventListener("ended", () => { a.currentTime = 0; only = null; stopAt = null; setBtn(); paint(); light(-1); });
    a.addEventListener("timeupdate", () => { if (a.paused) paint(); });
    a.addEventListener("loadedmetadata", paint);
    bar.oninput = async () => {
      const v = parseFloat(bar.value);
      bar.style.setProperty("--fill", (total() ? v / total() * 100 : 0) + "%");
      if (await ensure()) { only = null; stopAt = null; a.currentTime = v; paint(); light(segAt(v)); }
    };
    sp.onclick = () => {
      const next = SPEEDS[(SPEEDS.indexOf(getSpeed()) + 1) % SPEEDS.length];
      try { localStorage.setItem("sd:speed", next); } catch (e) {}
      a.playbackRate = next; sp.textContent = next + "×";
    };
    // start fetching the recording right away (not when the phone asks to save data)
    if (!(navigator.connection && navigator.connection.saveData)) setTimeout(() => { if (state.audio === a) ensure(); }, 300);
    if (!segs) return;
    const text = $("#text");
    ["wheel", "touchmove", "keydown"].forEach((ev) => addEventListener(ev, () => { userScroll = Date.now(); }, { passive: true }));
    text.addEventListener("click", (e) => {
      const b = e.target.closest(".boxplay"); if (!b) return;
      e.stopPropagation();
      const r = boxRange(+b.dataset.p);
      if (!r) return;
      // the same line or box again while it plays: pause
      if (only && !a.paused && only.a === r.a && only.b === r.b && only.box === r.box) { a.pause(); clearTimeout(waitT); return; }
      request(r);
    });
  }

  // where a new sentence should start on its own line: after . ? ! — but not around
  // very short sentences (two words or fewer)
  function sentenceBreaks(toks) {
    const ends = [], counts = [0];
    toks.forEach((tok, i) => {
      if (tok.length > 1) counts[counts.length - 1]++;
      else if (/[.?!][”’"')\]]*\s/.test(tok[0]) && i < toks.length - 1) { ends.push(i); counts.push(0); }
      else if (/^ +$/.test(tok[0]) && i > 0 && toks[i - 1].length < 2 && /[.?!][”’"')\]]*$/.test(toks[i - 1][0]) && i < toks.length - 1) { ends.push(i); counts.push(0); }
    });
    const out = new Set();
    ends.forEach((i, k) => { if (counts[k] > 2 && counts[k + 1] > 2) out.add(i); });
    return out;
  }
  async function viewReader(tid, lessonN, gfrom, at) {
    const g = state.group;
    const t = await load(`library/${tid}.json`);
    await headerWithDue(gfrom ? "grammar" : lessonN ? "lessons" : "library");
    state.lastReader = location.hash;
    const notes = (g.notes || {})[tid] || [];
    const learned = learnedSet();
    let lesson = lessonN ? g.lessons.find((x) => String(x.n) === String(lessonN) && (x.published || PREVIEW)) : null;
    let upcoming = false;
    if (lessonN && !lesson) { const nx = await nextLesson(g); if (nx && String(nx.n) === String(lessonN)) { lesson = nx; upcoming = true; } }
    const item = lesson ? lesson.items.find((it) => it.text === tid) : null;
    const showHints = g.settings?.colourHints !== false;
    const markNew = g.settings?.markNewWords !== false;
    const h = hints();
    // a word is new unless the class met it in an earlier lesson (see seenInClass)
    let before = lesson ? lesson.n : null;
    if (before == null) { const home = visibleLessons(g).find((l) => lessonTexts(l).includes(tid)); before = home ? home.n : Infinity; }
    const seen = markNew ? await seenInClass(g, before) : null;   // the open page shows no new-word marks
    const isNew = (w) => !!seen && !metBefore(w, seen);

    // read-along: when each line (or sentence) starts and ends in Mor's reading (data/sync/<text>.json)
    let sync = null;
    if (t.audio) { try { sync = (await load(`sync/${tid}.json`)).segs; } catch (e) { sync = null; } }
    const segStart = {}, segEnd = {};
    (sync || []).forEach(([pi, a, b], k) => { segStart[pi + ":" + a] = k; segEnd[pi + ":" + b] = k; });
    const workshop = t.collection === "workshop";
    // booklet line breaks: verses and chants keep them; in prose a break inside a sentence becomes a space,
    // so lines follow the screen width and new sentences start on a new line
    const CHANT = /tiratana-vandana|morning-chanting|panca-sila/.test(tid);
    const flow = (p) => {
      if (!p.lines) return p.t;
      const lines = p.t.map((x) => x[0]).join("").split("\n");
      if (CHANT || Math.max(...lines.map((l) => l.length)) <= 35) return p.t;
      return p.t.map((tok, ti) => {
        if (tok.length > 1 || !tok[0].includes("\n")) return tok;
        const nextQuote = (p.t[ti + 1] && /^[“‘]/.test(p.t[ti + 1][0])) || /\n\s*[“‘—]/.test(tok[0]);
        const out = tok[0].replace(/([.?!;:—–…”’]*)\s*\n\s*/g, (m, punc) => /[.?!;:—–…]/.test(punc) || nextQuote ? m : punc + " ");
        return [out];
      });
    };
    const boxes = t.paras.map((p0, pi) => {
      const p = { ...p0, t: flow(p0) };
      const pnote = notes.find((n) => n.p === pi && !n.w);
      const brk = sentenceBreaks(p.t);
      // keep the last two words of each sentence or line together, so no word is left alone on a line
      const nb = new Set();
      { let lastSp = -1, pend = -1, words = 0;
        const close = () => { if (lastSp >= 0 && words >= 3) nb.add(lastSp); lastSp = pend = -1; words = 0; };
        p.t.forEach((tok, ti) => {
          if (tok.length > 1) { words++; if (pend >= 0) lastSp = pend; pend = -1; return; }
          if (brk.has(ti) || tok[0].includes("\n")) { close(); return; }
          if (/ /.test(tok[0]) && words) pend = ti;
        });
        close(); }
      let lead = "";   // an opening quote just before a read-along line goes inside it, after its play button
      // each read-along line ends on its last word (timings sometimes name the comma after it),
      // so every line closes and only the line being read lights up
      const lineEnd = {};
      (sync || []).forEach(([sp, a, b], k) => {
        if (sp !== pi) return;
        let e = Math.min(b, p.t.length - 1);
        while (e > a && !(p.t[e] && p.t[e].length > 1)) e--;
        lineEnd[e] = k;
      });
      let open = false;
      const toks = p.t.map((tok, ti) => {
        if (tok.length < 2) {
          let s = tok[0];
          if (segStart[pi + ":" + (ti + 1)] != null) { const q = s.match(/[“‘"(\[]+$/); if (q) { lead = q[0]; s = s.slice(0, -q[0].length); } }
          if (nb.has(ti)) s = s.replace(/ (?=[^ ]*$)/, "\u00a0");
          if (ti > 0 && /^[ \u00a0]+[?!.;:,]/.test(s)) s = s.replace(/^[ \u00a0]+/, "");   // no punctuation alone at a line start
          if (ti > 0) s = s.replace(/^ +(?=[—–…]|\.\.\.)/, "\u00a0");   // a dash or ellipsis stays with the word before it
          if (brk.has(ti) && /^ +$/.test(s)) return "<br>";
          if (brk.has(ti)) { const m = s.match(/^(.*?[.?!…][”’"')\]]*)\s+(.*)$/s); if (m) return `<span class="punct">${esc(m[1])}</span><br><span class="punct">${esc(m[2])}</span>`; }
          return `<span class="punct">${esc(s)}</span>`;
        }
        const w = t.words[tok[1]];
        const cls = ["w", w.role || "", isNew(w) ? "new" : ""].join(" ").trim();
        const wn = notes.find((n) => n.p === pi && n.w && n.w.toLowerCase() === tok[1].split("~")[0]);
        let html = `<span class="${cls}" role="button" tabindex="0" data-k="${esc(tok[1])}" data-p="${pi}" data-t="${ti}" lang="pi">${esc(tok[0])}</span>${wn ? `<button class="nmark" data-note="${esc(wn.text)}" aria-label="Teacher’s note">i</button>` : ""}`;
        // a line of the reading: its play button stays with its first word
        const sa = segStart[pi + ":" + ti], sb = lineEnd[ti];
        if (sa != null) { html = `${open ? "</span>" : ""}<span class="rline" data-s="${sa}">${lead ? `<span class="punct">${esc(lead)}</span>` : ""}${html}`; lead = ""; open = true; }
        if (sb != null && open) { html += `</span>`; open = false; }
        return html;
      }).join("") + (open ? "</span>" : "");
      const out = item && !inRange(item, pi);
      const mark = item && item.to && pi === item.to ? `<div class="stopmark"><span>We stopped here in Lesson ${lesson.n}</span></div>`
        : item && item.from && pi === item.from - 1 ? `<div class="stopmark start" id="pickup"><span>${upcoming ? "We pick up here next lesson" : "Picking up here in Lesson " + lesson.n}</span></div>` : "";
      return `${mark}<section class="box${out ? " out" : ""}${pnote ? " hasnote" : ""}" id="box${pi}">
        ${out ? `<div class="out-tag">${item.to ? "Not yet read in class" : "Read in an earlier lesson"}</div>` : ""}
        ${pnote ? `<button class="nmark box-note" data-note="${esc(pnote.text)}" aria-label="Teacher’s note">i</button>` : ""}
        <div class="box-top"><div class="box-no">${t.paras.length > 1 ? (workshop ? "Box " : "Passage ") + (pi + 1) : "Text"}${p.ref ? " · " + esc(p.ref) : ""}</div>${sync && sync.some((x) => x[0] === pi) ? `<button class="boxplay" type="button" data-p="${pi}" aria-label="Listen to ${t.paras.length > 1 ? (workshop ? "box " : "passage ") + (pi + 1) : "the text"}">${SEG_PLAY}<span>Listen</span></button>` : ""}${askable() ? `<button class="mq-boxask" type="button" data-ask="${pi}" aria-label="Ask Mor about ${t.paras.length > 1 ? (workshop ? "box " : "passage ") + (pi + 1) : "this text"}">${Q_IC}<span>Ask</span></button>` : ""}</div>
        <div class="pali">${toks}</div>
        <div class="tgls">
          <button class="tgl" data-tr="${pi}" aria-expanded="false">Show translation</button>
          <button class="tgl" data-my="${pi}" aria-expanded="false">${myTr(t, pi) ? "My translation ✓" : "My translation"}</button>
        </div>
        <div class="mytr" id="my${pi}" hidden>
          <label for="myta${pi}" class="sr">My translation of passage ${pi + 1}</label>
          <textarea id="myta${pi}" data-myta="${pi}" rows="3" placeholder="Write your own translation here…">${esc(myTr(t, pi))}</textarea>
          <div class="mytr-st" id="myst${pi}">Saved <span class="only-dev">on this device</span><span class="only-acct">to your account</span> as you type.</div>
        </div>
        <div class="eng" id="tr${pi}" hidden>${esc(p.en)}</div></section>`;
    }).join("");

    // previous / next text within the lesson, or within the library collection
    let prevNext = "";
    const libBack = `${gsub(g.id)}library${workshop ? "?tab=workshop" : tid.startsWith("ncrp-") ? "" : "?tab=more"}`;
    if (!lesson) {
      const lib = await load("library/index.json");
      const shelf = (x) => x.id.startsWith("ncrp-") ? "book" : x.collection === "workshop" ? "workshop" : "more";
      const ids = lib.filter((x) => shelf(x) === shelf({ id: tid, collection: t.collection })).map((x) => x.id), i = ids.indexOf(tid);
      const nm = (id) => (lib.find((x) => x.id === id) || {}).title || id;
      prevNext = `<div class="nav-next">
        ${i > 0 ? `<a class="btn" href="${gsub(g.id)}read/${ids[i - 1]}">← <span lang="pi">${esc(nm(ids[i - 1]))}</span></a>` : "<span></span>"}
        ${i >= 0 && i < ids.length - 1 ? `<a class="btn primary" href="${gsub(g.id)}read/${ids[i + 1]}">Next: <span lang="pi">${esc(nm(ids[i + 1]))}</span> →</a>` : `<a class="btn" href="${libBack}">Back to the library</a>`}
      </div>`;
    }
    if (lesson) {
      const ids = lessonTexts(lesson), i = ids.indexOf(tid);
      const lib = await load("library/index.json");
      const nm = (id) => (lib.find((x) => x.id === id) || {}).title || id;
      prevNext = `<div class="nav-next">
        ${i > 0 ? `<a class="btn" href="${gsub(g.id)}read/${ids[i - 1]}?lesson=${lesson.n}">← <span lang="pi">${esc(nm(ids[i - 1]))}</span></a>` : "<span></span>"}
        ${i >= 0 && i < ids.length - 1 ? `<a class="btn primary" href="${gsub(g.id)}read/${ids[i + 1]}?lesson=${lesson.n}">Next: <span lang="pi">${esc(nm(ids[i + 1]))}</span> →</a>` : upcoming ? `<a class="btn" href="${gbase(g.id)}">Back to all lessons</a>` : `<a class="btn" href="${gsub(g.id)}lesson/${lesson.n}">Back to lesson ${lesson.n}</a>`}
      </div>`;
    }

    $("#main").innerHTML = `
      ${gfrom ? `<a class="back" href="${gsub(g.id)}bookgrammar/${esc(gfrom)}"><span aria-hidden="true" style="color:var(--accent)">←</span> Back to the Grammar Guide</a>` : `<a class="back" href="${upcoming ? `${gbase(g.id)}` : lesson ? `${gsub(g.id)}lesson/${lesson.n}` : libBack}"><span aria-hidden="true" style="color:var(--accent)">←</span> ${upcoming ? "Back to all lessons" : lesson ? "Back to Lesson " + lesson.n : "Back to the library"}</a>`}
      ${upcoming ? `<div class="upnote">Preparing for <b>Lesson ${lesson.n}</b></div>` : ""}
      <div class="head"><div class="eyebrow">${[t.source, t.ref && t.ref.replace(/ /g, "\u00a0")].filter(Boolean).map(esc).join(" · ")}</div>
        <h1 lang="pi">${esc(t.title)}</h1><p class="sub">${esc(t.titleEn || "")}</p></div>
      ${t.audio ? listenBar(t, !!sync) : ""}
      <div class="toolbar">
        ${showHints ? `<span class="muted">Color hints:</span>
        <button class="chip subj" data-hint="subj" aria-pressed="${h.subj}">Subject</button>
        <button class="chip verb" data-hint="verb" aria-pressed="${h.verb}">Verbs</button>` : ""}
        <span class="sizer" role="group" aria-label="Text size"><span class="muted">Text size:</span>
          <button class="chip" data-size="-1" aria-label="Smaller text">A−</button>
          <button class="chip" data-size="1" aria-label="Larger text">A+</button></span>
        ${markNew ? `<span class="legend"><span class="nw">New words</span><span class="seen">Words we’ve met</span></span>` : ""}
      </div>
      ${t.intro ? `<p class="intro">${esc(t.intro)}</p>` : ""}
      <div id="text" style="--ps:${textScale()}" class="boxes${markNew ? " marknew" : ""}${h.subj ? " hint-subj" : ""}${h.verb ? " hint-verb" : ""}">${boxes}</div>
      <p class="muted" style="font-size:.9rem;margin:12px 0 0">Tap any word for its meaning and grammar.</p>
      ${prevNext}
      <p class="textcredit">${esc(t.credit || "").replace(/ (\S+)$/, "\u00a0$1")}</p>`;

    if (t.audio) wireListen(t, sync);
    const pk = $("#pickup"); if (pk) setTimeout(() => pk.scrollIntoView({ block: "center", behavior: "smooth" }), 250);
    const box = $("#text");
    // words never break across lines, unless a single word is wider than the line
    const fitWords = () => box.querySelectorAll(".pali").forEach((pl) => {
      const max = Math.min(pl.clientWidth, document.documentElement.clientWidth - 2 * pl.getBoundingClientRect().left);   // the card may already be widened by the long word
      pl.querySelectorAll(".w").forEach((w) => { w.classList.remove("long"); if (w.getBoundingClientRect().width > max - 4) w.classList.add("long"); });
    });
    // a long one-word title is made a little smaller on a phone, so it fits the line
    const fitTitle = () => { const h = document.querySelector("#main .head h1"); if (!h) return; h.style.fontSize = "";
      for (let i = 0; i < 12 && h.scrollWidth > h.clientWidth + 1; i++) h.style.fontSize = (parseFloat(getComputedStyle(h).fontSize) * 0.95) + "px"; };
    fitWords(); fitTitle(); if (document.fonts) document.fonts.ready.then(() => { fitWords(); fitTitle(); });
    if (state.fitWords) removeEventListener("resize", state.fitWords);
    state.fitWords = fitWords; addEventListener("resize", fitWords);
    box.addEventListener("click", (e) => {
      const b = e.target.closest(".w");
      if (b) { if (!teacherClicks()) openWord(t, b, notes); return; }
      const n = e.target.closest(".nmark");
      if (n) { togglePop(n); }
    });
    wireWordClicks(box, (b) => openWord(t, b, notes));
    box.addEventListener("keydown", (e) => {   // words are inline spans (so lines wrap naturally): Enter / Space open them
      const b = e.target.closest(".w");
      if (b && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openWord(t, b, notes); }
    });
    box.addEventListener("mouseover", (e) => { const n = e.target.closest(".nmark"); if (n) showPop(n); });
    box.addEventListener("mouseout", (e) => { const n = e.target.closest(".nmark"); if (n && !n.dataset.pinned) hidePop(); });
    $("#main").querySelectorAll("[data-tr]").forEach((b) => b.onclick = () => {
      const el = $("#tr" + b.dataset.tr), open = el.hidden;
      el.hidden = !open; b.textContent = open ? "Hide translation" : "Show translation"; b.setAttribute("aria-expanded", open);
    });
    $("#main").querySelectorAll("[data-my]").forEach((b) => b.onclick = () => {
      const el = $("#my" + b.dataset.my), open = el.hidden;
      el.hidden = !open; b.setAttribute("aria-expanded", open);
      if (open) $("#myta" + b.dataset.my).focus();
    });
    $("#main").querySelectorAll("[data-ask]").forEach((b) => b.onclick = () => {
      const pi = +b.dataset.ask, many = t.paras.length > 1;
      document.querySelectorAll(".mq-boxask.on").forEach((x) => x.classList.remove("on")); b.classList.add("on");
      { const r = b.closest(".box").getBoundingClientRect();   // keep the passage in view above the panel
        if (r.top < 70 || r.bottom > innerHeight * 0.45) scrollBy({ top: r.top - 80, behavior: "smooth" }); }
      openAsk({ kind: "passage", about: many ? (workshop ? "Box " : "Passage ") + (pi + 1) : t.title,
        line: paraText(t, pi), where: [t.title, lesson ? "Lesson " + lesson.n : ""].filter(Boolean).join(" · "),
        link: `${gsub(g.id)}read/${t.id}?${lesson ? `lesson=${lesson.n}&` : ""}at=${pi}`, mine: myTr(t, pi), text: t.id, p: pi, k: "" });
    });
    $("#main").querySelectorAll("[data-myta]").forEach((ta) => {
      let tm;
      ta.oninput = () => {
        clearTimeout(tm);
        tm = setTimeout(() => {
          const pi = ta.dataset.myta, v = ta.value;
          store.set(myTrKey(t, +pi), v);
          $("#myst" + pi).innerHTML = `Saved <span class="only-dev">on this device</span><span class="only-acct">to your account</span>.`;
          const btn = $(`[data-my="${pi}"]`); if (btn) btn.textContent = v.trim() ? "My translation ✓" : "My translation";
        }, 400);
      };
    });
    $("#main").querySelectorAll("[data-size]").forEach((b) => b.onclick = () => {
      const steps = [0.8, 0.9, 1, 1.1, 1.2, 1.35, 1.5];
      let i = steps.indexOf(textScale()); if (i < 0) i = 2;
      i = Math.max(0, Math.min(steps.length - 1, i + Number(b.dataset.size)));
      store.set("sd:textscale", steps[i]);
      box.style.setProperty("--ps", steps[i]);
      fitWords();
    });
    $("#main").querySelectorAll("[data-hint]").forEach((b) => b.onclick = () => {
      const cur = hints(); cur[b.dataset.hint] = !cur[b.dataset.hint]; store.set("sd:hints", cur);
      b.setAttribute("aria-pressed", cur[b.dataset.hint]);
      box.classList.toggle("hint-" + b.dataset.hint, cur[b.dataset.hint]);
    });
  }

  /* teacher-note popover */
  const pop = () => $("#pop");
  function showPop(btn) {
    const p = pop();
    const isGw = btn.classList.contains("gw");
    // practice-sentence words: the Pāḷi word large and bold, its English in brackets below
    p.innerHTML = isGw ? `<span class="gw-pl" lang="pi">${esc(btn.dataset.label)}</span><span class="gw-en">(${esc(btn.dataset.note)})</span>` : `<span class="lbl">${esc(btn.dataset.label || "Mor’s note")}</span>${esc(btn.dataset.note)}`;
    p.classList.toggle("gwpop", isGw);
    p.hidden = false;
    const r = btn.getBoundingClientRect(), pw = Math.min(isGw ? 420 : 320, innerWidth - 24);
    p.style.maxWidth = pw + "px";
    let left = Math.min(Math.max(12, r.left - 20), innerWidth - pw - 12);
    p.style.left = left + "px";
    const ph = p.offsetHeight;
    if (isGw) {
      // practice-sentence words: a fixed distance below the mouse pointer (where the word was clicked),
      // and always clear of the clicked word; a tap or key with no pointer: just under the word
      const ptr = gwPtr && gwPtr.real ? gwPtr : { x: r.left + 20, y: r.bottom - 10 };
      p.style.left = Math.min(Math.max(12, ptr.x - 24), innerWidth - p.offsetWidth - 12) + "px";
      const top = Math.max(ptr.y + GW_GAP, r.bottom + 14);
      gwLine = btn; gwDy = top - r.top;
      // no room below: scroll the page up a little to make room
      const need = top + ph + 12 - innerHeight;
      if (need > 0) {
        let sc = btn.parentElement;
        while (sc && sc !== document.body && !(sc.scrollHeight > sc.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
        if (!sc || sc === document.body) sc = document.scrollingElement;
        sc.scrollBy({ top: need, behavior: "instant" });
      }
      p.style.top = (btn.getBoundingClientRect().top + gwDy) + "px";
      return;
    }
    const below = r.bottom + 8;
    p.style.top = (below + ph < innerHeight ? below : Math.max(8, r.top - ph - 8)) + "px";
  }
  // the practice-word pop-up stays under its sentence while the page scrolls (it is fixed on the screen)
  let gwLine = null, gwDy = 0, gwPtr = null;
  const GW_GAP = 46;   // how far below the pointer the meaning opens (px)
  function followGw() {
    const p = pop();
    if (!gwLine || p.hidden || !p.classList.contains("gwpop")) return;
    const lr = gwLine.getBoundingClientRect();
    if (lr.bottom < 0 || lr.top > innerHeight) { hidePop(); return; }
    p.style.top = (lr.top + gwDy) + "px";
  }
  addEventListener("scroll", followGw, { capture: true, passive: true });
  addEventListener("resize", followGw, { passive: true });
  function hidePop() { gwLine = null; const p = pop(); p.hidden = true; document.querySelectorAll("[data-pinned]").forEach((b) => delete b.dataset.pinned); }
  function togglePop(btn) {
    if (btn.dataset.pinned) { hidePop(); return; }
    hidePop(); showPop(btn); btn.dataset.pinned = "1";
  }

  /* word sheet */
  // Mor marks part of a word with the mouse while explaining on a shared screen: for him (on a
  // computer) one click leaves the word alone and a double click opens the panel. Students keep one click.
  const teacherClicks = () => { const a = window.sdAcct; return !!(a && a.q && a.q.isMor && a.q.isMor())
    && matchMedia("(hover: hover) and (pointer: fine)").matches; };
  function wireWordClicks(el, open) {
    el.addEventListener("dblclick", (e) => {
      const b = e.target.closest(".w"); if (!b || !teacherClicks()) return;
      const sel = getSelection(); if (sel) sel.removeAllRanges();
      open(b);
    });
    el.addEventListener("mousedown", (e) => {
      const b = e.target.closest(".w"); if (!b || !teacherClicks()) return;
      // no whole-word selection on the double click itself, so the word is shown as opened, not as selected
      if (e.detail > 1) { e.preventDefault(); return; }
      // a word that can take focus can't be marked with the mouse: let go of that while the button is down
      b.removeAttribute("tabindex");
      addEventListener("mouseup", () => setTimeout(() => b.setAttribute("tabindex", "0")), { once: true });
    });
  }
  function openWord(t, btn, notes) {
    document.querySelectorAll(".w.on").forEach((x) => x.classList.remove("on"));
    btn.classList.add("on");
    const w = t.words[btn.dataset.k];
    const wn = notes.find((n) => n.p === +btn.dataset.p && n.w && n.w.toLowerCase() === btn.dataset.k.split("~")[0]);
    const cards = loadCards();
    const learned = (w.heads || []).map((h) => cards["m:" + h.lemma]);
    const deckLine = !w.heads?.length ? "" : learned.every((c) => isLearned(c)) ? "Well learned" :
      learned.some((c) => c) ? `In your review${learned[0]?.due ? " · next review " + relDay(learned[0].due) : ""}` : "Not reviewed yet";
    const parts = w.parts ? `<ul class="parts">${w.parts.map((p, pi) => `<li><b lang="pi">${esc(p.form)}</b><span class="sep" aria-hidden="true">–</span><span class="gram">${linkGrammar(p.label, { lemma: p.lemma, t: t.id, k: btn.dataset.k, pi: pi })}</span><small>${esc(p.meaning)}${p.dpd && p.dpd !== p.meaning ? " · DPD: " + esc(p.dpd) : ""}</small></li>`).join("")}</ul>` : "";
    $("#sheetIn").innerHTML = `
      <div class="grab" aria-hidden="true"></div>
      <div class="s-head"><div style="flex:1;min-width:0">
          <div class="s-word" lang="pi">${esc(btn.textContent)}</div>
          ${w.lemma && w.lemma.toLowerCase() !== btn.textContent.toLowerCase() ? `<div class="s-lemma">from <b lang="pi">${esc(w.lemma)}</b></div>` : ""}
          <div class="s-dpd" id="sDpd"></div></div>
        <span class="s-size" role="group" aria-label="Panel text size"><button class="icon" data-ssize="-1" aria-label="Smaller text">A−</button><button class="icon" data-ssize="1" aria-label="Larger text">A+</button></span>
        <button class="icon" id="sheetClose" aria-label="Close">×</button></div>
      <div class="rows">
        <div class="lbl">Grammar</div><div class="gram">${linkGrammar(w.label, { lemma: w.lemma, t: t.id, k: btn.dataset.k })}${/\p{L}-\p{L}/u.test(btn.textContent) && !/compound/.test(w.label) ? ` · ${linkGrammar("compound")}` : ""}</div>
        <div class="lbl">Here</div><div class="ctx">${esc(w.ctx)}</div>
        ${w.dpd ? `<div class="lbl">DPD</div><div>${esc(w.dpd)}${w.lit ? `<div class="lit">literally: ${esc(w.lit)}</div>` : ""}</div>` : ""}
        ${w.construction ? `<div class="lbl">Built from</div><div lang="pi">${esc(w.construction)}${w.root ? ` <span class="muted">(${esc(w.root)})</span>` : ""}</div>` : ""}
      </div>
      ${parts}
      ${w.note ? `<p class="note">${esc(w.note)}</p>` : ""}
      ${wn ? `<p class="tnote"><span class="lbl">Mor’s note</span>${esc(wn.text)}</p>` : ""}
      ${wordQa(t, btn)}
      <div class="ext"><span id="dpdWeb"></span>
        ${askable() ? `<button class="linkbtn mq-link" id="askWord" type="button">${Q_IC}<span>Ask about this word</span></button>` : ""}
      </div>
      <div id="alsoIn"></div>
      ${deckLine ? `<div class="deckline">${deckLine}</div>` : ""}`;
    alsoFoundIn(t, w);
    dpdLink(dpdKey(w, btn.textContent));
    const sh = $("#sheet");
    sh.classList.remove("asking");
    sh.hidden = false; document.body.classList.add("sheet-open");
    const aw = $("#askWord");
    if (aw) aw.onclick = () => {
      const pi = +btn.dataset.p, ti = tokIndex(t, btn), inReview = !!btn.closest(".qcard");
      openAsk({ kind: "word", about: btn.textContent, line: sentenceOf(t, pi, ti),
        where: [t.title, inReview ? "Review card" : t.paras.length > 1 ? (t.collection === "workshop" ? "Box " : "Passage ") + (pi + 1) : ""].filter(Boolean).join(" · "),
        link: `${gsub(state.gid)}read/${t.id}?at=${pi}`, mine: "", text: t.id, p: pi, k: btn.dataset.k });
    };
    sh.scrollTop = 0;
    $("#sheetClose").onclick = closeSheet;
    sh.style.setProperty("--ss", sheetScale());
    sh.querySelectorAll("[data-ssize]").forEach((b) => b.onclick = () => {
      const steps = [0.85, 1, 1.15, 1.3, 1.5], i = steps.indexOf(sheetScale());
      const v = steps[Math.max(0, Math.min(steps.length - 1, i + +b.dataset.ssize))];
      try { localStorage.setItem("sd:sheetscale", v); } catch (e) {}
      sh.style.setProperty("--ss", v);
    });
    // keep the tapped word visible above the sheet on small screens
    {
      const r = btn.getBoundingClientRect(), limit = innerHeight * 0.5;
      if (r.bottom > limit) scrollBy({ top: r.bottom - limit + 20, behavior: "smooth" });
    }
  }
  async function alsoFoundIn(t, w) {
    const SKIP = new Set(["iti", "ti", "ca", "na", "vā", "pi", "kho", "hi", "eva", "api", "evaṃ"]);
    const heads = (w.heads || []).map((h) => h.lemma).filter((h) => !SKIP.has(h));
    if (!heads.length) return;
    let conc, lib;
    try { [conc, lib] = await Promise.all([load("library/concordance.json"), load("library/index.json")]); } catch (e) { return; }
    const box = $("#alsoIn"); if (!box) return;
    const g = state.group;
    const meta = (id) => lib.find((x) => x.id === id) || { id, title: id, titleEn: "" };
    const rows = heads.map((h) => {
      const ids = (conc[h] || []).filter((id) => id !== t.id);
      if (!ids.length) return "";
      const links = ids.map((id) => { const m = meta(id); return `<li><a href="${gsub(g.id)}read/${id}"><span lang="pi">${esc(m.title)}</span> · ${esc(m.titleEn)}</a> <span class="muted">${esc(m.ref || "")}</span></li>`; }).join("");
      const head = `<b lang="pi">${esc(h)}</b> is also found in ${ids.length} other ${ids.length === 1 ? "text" : "texts"}`;
      return ids.length <= 4 ? `<div class="also"><div>${head}:</div><ul>${links}</ul></div>`
        : `<details class="also"><summary>${head}</summary><ul>${links}</ul></details>`;
    }).join("");
    box.innerHTML = rows;
  }

  /* ---------------- the Digital Pāḷi Dictionary, inside the platform ----------------
     data/dpd/ (made by tools/build_dpd.py for every word in the texts): index.json maps the word the
     panel looks up to its DPD headword ids; h/<id>.json is one entry, rendered with DPD's own website
     templates; t/<hash>.html is a big table shared by many entries (word families, sets …), loaded when
     its panel is opened.  The entries sit in a shadow root with DPD's own styles (css/dpd.css), so they
     look as they do on dpdict.net and touch nothing else on the page. */
  let DPD_IDX = null;
  const dpdIndex = () => DPD_IDX ? Promise.resolve(DPD_IDX) : load("dpd/index.json").then((x) => (DPD_IDX = x)).catch(() => ({}));
  // the word the panel looks up (the same word the website link used)
  const dpdKey = (w, form) => (w.lemma && !w.lemma.includes("+") ? (w.q || w.lemma) : form.toLowerCase().replace(/[’'-]/g, "")).normalize("NFC");
  const dpdWeb = (key) => `https://www.dpdict.net/?q=${encodeURIComponent(key)}`;
  const textCache = {};
  const loadText = (p) => textCache[p] || (textCache[p] = fetch(`data/${p}?v=${VERSION}-${state.dataVersion || ""}`, { cache: "no-cache" })
    .then((r) => { if (!r.ok) throw new Error(p); return r.text(); }).catch((e) => { delete textCache[p]; throw e; }));
  async function dpdLink(key) {
    const idx = await dpdIndex();
    const box = $("#sDpd"), web = $("#dpdWeb");
    if (!box || !web) return;
    if (idx[key]) {
      box.innerHTML = `<button class="linkbtn s-dpdbtn" type="button">Full dictionary entry</button>`;
      box.firstChild.onclick = () => openDpd(key);
    } else if (!Object.keys(idx).length) {
      // the list of entries didn't load: the website instead
      web.innerHTML = `<a href="${dpdWeb(key)}" target="_blank" rel="noopener">Full dictionary entry ↗</a>`;
    }   // otherwise the dictionary has no entry for this word: no link, rather than one to an empty search
  }
  async function openDpd(key) {
    const ids = (await dpdIndex())[key];
    if (!ids) { window.open(dpdWeb(key), "_blank", "noopener"); return; }
    $("#gmBody").innerHTML = `<div class="eyebrow">Digital Pāḷi Dictionary</div><h2 id="gmTitle" lang="pi">${esc(key)}</h2>
      <div class="dpd-host"></div>
      <p class="gm-src dpd-credit">From the <a href="https://www.dpdict.net" target="_blank" rel="noopener">Digital Pāḷi Dictionary</a> by Bodhirasa Bhikkhu, <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noopener">CC BY-NC-SA 4.0</a>. <a href="${dpdWeb(key)}" target="_blank" rel="noopener">Open on dpdict.net ↗</a></p>`;
    const sr = $("#gmBody .dpd-host").attachShadow({ mode: "open" });
    sr.innerHTML = `<link rel="stylesheet" href="css/dpd.css?v=1"><div class="dpd-page"><p>Loading…</p></div>`;
    const page = sr.querySelector(".dpd-page");
    page.addEventListener("click", (e) => dpdClick(e, sr));
    const m = $("#gmodal"), box = $("#gmodal .gmodal-box");
    m.hidden = false; document.body.classList.add("modal-open");
    box.scrollTop = 0;
    requestAnimationFrame(() => m.classList.add("show"));
    $("#gmClose").focus({ preventScroll: true });
    let entries;
    try { entries = await Promise.all(ids.map((id) => load(`dpd/h/${id}.json`))); }
    catch (e) { page.innerHTML = `<p>The entry didn’t load. Please check the connection, or <a href="${dpdWeb(key)}" target="_blank" rel="noopener">open it on dpdict.net</a>.</p>`; return; }
    // as on the website: the summary of every headword, then each entry with its buttons
    page.innerHTML = `<div class="summary-results"><h3 class="sum">Summary</h3>${entries.map((x) => x.s).join("")}<hr></div>`
      + entries.map((x, i) => `<div class="dpd-entry" data-id="${ids[i]}">${x.h}</div>`).join("");
    page.querySelectorAll("a[href]").forEach((a) => { if (!a.getAttribute("href").startsWith("#")) { a.target = "_blank"; a.rel = "noopener"; } });
    page.querySelectorAll(".dpd-lazy").forEach((d) => { if (!d.closest(".hidden")) dpdFill(d.parentElement); });
  }
  function dpdClick(e, sr) {
    const a = e.target.closest("a"); if (!a) return;
    const tgt = a.getAttribute("data-target");
    if (a.classList.contains("dpd-button") && tgt) {
      e.preventDefault();
      const el = sr.getElementById(tgt); if (!el) return;
      const open = !el.classList.toggle("hidden");
      const b = a.classList.contains("close") ? sr.querySelector(`a.dpd-button[data-target="${CSS.escape(tgt)}"]`) : a;
      if (b) b.classList.toggle("active", open);
      if (open) { dpdFill(el); el.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
      return;
    }
    const href = a.getAttribute("href") || "";
    if (href.startsWith("#")) {   // the summary's links and the "jump to" links of the word sets
      e.preventDefault();
      let id = href.slice(1); try { id = decodeURIComponent(id); } catch (x) { /* as written */ }
      const el = sr.getElementById(id);
      if (el) el.scrollIntoView({ block: "start", behavior: "smooth" });
    }
  }
  // fill an opened panel: its shared tables, and the feedback links (one copy for all entries)
  function dpdFill(el) {
    el.querySelectorAll(".dpd-lazy[data-t]").forEach(async (d) => {
      if (d.dataset.busy) return; d.dataset.busy = "1";
      try { d.outerHTML = await loadText(`dpd/t/${d.dataset.t}.html`); }
      catch (e) { delete d.dataset.busy; d.classList.add("failed"); d.textContent = "This table didn’t load. Close and open the button to try again."; }
    });
    el.querySelectorAll(".dpd-fb").forEach(async (fb) => {
      const entry = fb.closest(".dpd-entry"), h = entry && entry.querySelector("h3.dpd");
      if (!entry || fb.dataset.busy) return; fb.dataset.busy = "1";
      try {
        const t = await loadText("dpd/feedback.html");
        fb.outerHTML = t.replaceAll("__ID__", entry.dataset.id).replaceAll("__LEMMA__", encodeURIComponent(h ? h.textContent.trim() : ""));
      } catch (e) { delete fb.dataset.busy; }
    });
  }

  function sheetScale() { try { const v = parseFloat(localStorage.getItem("sd:sheetscale")); return [0.85, 1, 1.15, 1.3, 1.5].includes(v) ? v : 1; } catch (e) { return 1; } }
  function closeSheet() {
    $("#sheet").hidden = true; document.body.classList.remove("sheet-open");
    document.querySelectorAll(".mq-boxask.on").forEach((x) => x.classList.remove("on"));
    document.querySelectorAll(".w.on").forEach((x) => x.classList.remove("on"));
  }
  /* ---------- asking Mor a question (a word, a passage or a review card); the answers come back in Account ---------- */
  const Q_IC = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1.1-4.6A8 8 0 1 1 21 12z"/></svg>`;
  const askable = () => !!state.group && !state.group.open;
  const paraText = (t, pi) => (t.paras[pi] ? t.paras[pi].t.map((x) => x[0]).join("") : "").replace(/\s*\n\s*/g, " ").replace(/\s+/g, " ").trim().slice(0, 800);
  function tokIndex(t, btn) {
    if (btn.dataset.t != null) return +btn.dataset.t;
    const toks = (t.paras[+btn.dataset.p] || { t: [] }).t;
    const i = toks.findIndex((x) => x[1] === btn.dataset.k);
    return i < 0 ? 0 : i;
  }
  // the sentence (or verse line) the word stands in
  function sentenceOf(t, pi, ti) {
    const toks = (t.paras[pi] || { t: [] }).t, END = /[.?!;]|\n/;
    let a = ti, b = ti;
    while (a > 0 && !(toks[a - 1].length < 2 && END.test(toks[a - 1][0]))) a--;
    while (b < toks.length - 1 && !(toks[b].length < 2 && END.test(toks[b][0]))) b++;
    let out = toks.slice(a, b).map((x) => x[0]).join("");
    const last = toks[b] && toks[b].length < 2 ? (toks[b][0].match(/^[^\n]*?[.?!;][”’"')\]]*/) || [""])[0] : toks[b] ? toks[b][0] : "";
    out = (out + last).replace(/\s*\n\s*/g, " ").replace(/\s+/g, " ").trim();
    return out.length > 300 ? paraText(t, pi).slice(0, 300) : out;
  }
  const qDate = (ms) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  // a question the student asked about this very word, and Mor's answer
  function wordQa(t, btn) {
    const acct = window.sdAcct; if (!acct || !acct.q || !acct.user()) return "";
    const q = acct.q.mine().find((x) => x.text === t.id && String(x.p) === btn.dataset.p && x.k === btn.dataset.k);
    if (!q) return "";
    const st = q.answer ? `<div class="lbl">Mor’s answer</div><p>${esc(q.answer)}</p>`
      : q.status === "class" ? `<p class="mq-wait">Mor will talk about this in class.</p>`
      : q.status === "classdone" ? `<p class="mq-wait">Mor talked about this in class.</p>`
      : `<p class="mq-wait">Waiting for Mor’s answer.</p>`;
    return `<div class="mq-qa"><div class="lbl">You asked Mor · ${qDate(q.created)}</div><p class="mq-q">${esc(q.q)}</p>${st}</div>`;
  }
  const PENDING = "sdq:pending";   // a question written before signing in, sent as soon as the student signs in
  function openAsk(ctx) {
    const sh = $("#sheet");
    $("#sheetIn").innerHTML = `
      <div class="grab" aria-hidden="true"></div>
      <div class="s-head"><div style="flex:1;min-width:0">
          <div class="mq-eyebrow">Ask Mor about</div>
          <div class="mq-about" lang="pi">${esc(ctx.about)}</div>
          <div class="s-lemma">${esc(ctx.where)}${ctx.mine ? `<br><span class="mq-att">Your translation goes with it</span>` : ""}</div></div>
        <button class="icon" id="sheetClose" aria-label="Close">×</button></div>
      ${ctx.line && ctx.kind !== "passage" ? `<p class="mq-ctx" lang="pi">${boldIn(ctx.line, ctx.about)}</p>` : ""}
      <div id="askBody">
        <label class="mq-lab" for="askQ">Your question</label>
        <textarea id="askQ" rows="3" maxlength="2000"></textarea>
        <button class="btn primary block" id="askSend" type="button">Send to Mor</button>
        <p class="mq-small" id="askSt" role="status">Only Mor sees your question and your name.</p>
      </div>`;
    sh.classList.add("asking");
    sh.hidden = false; document.body.classList.add("sheet-open");
    sh.scrollTop = 0;
    $("#sheetClose").onclick = closeSheet;
    const ta = $("#askQ");
    ta.focus({ preventScroll: true });
    $("#askSend").onclick = async () => {
      const q = ta.value.trim();
      if (!q) { ta.focus(); return; }
      const acct = await acctReady();
      if (!acct || !acct.q) { $("#askSt").textContent = "Something didn’t load. Please reload the page and try again."; return; }
      const data = { ...ctx, q, group: state.gid };
      if (!acct.user()) {
        try { localStorage.setItem(PENDING, JSON.stringify(data)); } catch (e) {}
        $("#askBody").innerHTML = `<p class="mq-sent">Please sign in to send your question, so Mor’s answer can reach you.<br>It’s kept here and goes to Mor as soon as you sign in.</p>
          <button class="btn primary block" id="askSign" type="button">Sign in</button>`;
        $("#askSign").onclick = () => acct.signIn();
        return;
      }
      await sendAsk(acct, data);
    };
  }
  const boldIn = (line, word) => { const e = esc(line), w = esc(word); const i = w ? e.toLowerCase().indexOf(w.toLowerCase()) : -1;
    return i < 0 ? e : e.slice(0, i) + "<b>" + e.slice(i, i + w.length) + "</b>" + e.slice(i + w.length); };
  async function sendAsk(acct, data) {
    const btn = $("#askSend"); if (btn) { btn.disabled = true; btn.textContent = "Sending…"; }
    try {
      await acct.q.ask(data);
      try { localStorage.removeItem(PENDING); } catch (e) {}
      const done = `<p class="mq-sent"><b>Sent.</b> You’ll find Mor’s answer under Account, in Your\u00a0questions.</p>`;
      const body = $("#askBody");
      if (body && !$("#sheet").hidden) body.innerHTML = done;
      else { $("#sheetIn").innerHTML = `<div class="s-head"><div style="flex:1"><div class="mq-eyebrow">Your question to Mor</div></div><button class="icon" id="sheetClose" aria-label="Close">×</button></div>${done}`;
        const sh = $("#sheet"); sh.classList.add("asking"); sh.hidden = false; document.body.classList.add("sheet-open"); $("#sheetClose").onclick = closeSheet; }
    } catch (e) {
      if (btn) { btn.disabled = false; btn.textContent = "Send to Mor"; }
      const st = $("#askSt"); if (st) st.textContent = acct.q.err(e);
    }
  }
  // signed in after writing a question: send it now
  addEventListener("sdauth", async () => {
    let data; try { data = JSON.parse(localStorage.getItem(PENDING) || "null"); } catch (e) {}
    const acct = window.sdAcct;
    if (!data || !acct || !acct.user()) return;
    try { localStorage.removeItem(PENDING); } catch (e) {}   // taken by this tab, so another open tab doesn't send it too
    await sendAsk(acct, data);
    if (!acct.q.mine().some((x) => x.q === data.q)) try { localStorage.setItem(PENDING, JSON.stringify(data)); } catch (e) {}
  });
  function relDay(ms) {
    const d = Math.round((ms - Date.now()) / DAY);
    return d <= 0 ? "today" : d === 1 ? "tomorrow" : `in ${d} days`;
  }

  /* grammar pop-up (opened from the word panel and review cards, so the reader stays open) */
  async function openGrammar(id, focus) {
    const gr = await load("grammar/index.json");
    const sec = gr.sections.find((x) => x.id === id);
    if (!sec) return;
    const chap = sec.chapter && sec.chapter !== sec.title ? sec.chapter : "Grammar guide";
    $("#gmBody").innerHTML = `<div class="eyebrow">${esc(chap)}</div><h2 id="gmTitle">${sec.titleHtml || esc(sec.title)}</h2>
      <div class="gram-body">${sec.html}</div>
      <div class="gm-foot"><a href="${gsub(state.gid)}grammar/${sec.id}" data-full="1">Open in the grammar guide →</a></div>`;
    glueGw($("#gmBody"));
    const m = $("#gmodal"), box = $("#gmodal .gmodal-box");
    m.hidden = false; document.body.classList.add("modal-open");
    box.scrollTop = 0;
    requestAnimationFrame(() => m.classList.add("show"));
    $("#gmClose").focus({ preventScroll: true });
    if (focus) {
      const want = focus.toLowerCase();
      const cells = [...box.querySelectorAll(".gram-body td")];
      let el = cells.find((c) => c.textContent.trim().toLowerCase() === want);
      el = el ? el.closest("tr") : [...box.querySelectorAll(".gram-body p, .gram-body li")].find((x) => x.textContent.toLowerCase().includes(want));
      if (el) {
        el.classList.add("gfocus");
        setTimeout(() => {
          const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
          box.scrollTo({ top: Math.max(0, top - box.clientHeight / 3), behavior: "smooth" });
        }, 120);
      }
    }
  }
  // a clickable word and the punctuation right after it stay on one line (no lone full stop on the next line)
  function glueGw(root) {
    root.querySelectorAll(".gram-body button.gw").forEach((b) => {
      const t = b.nextSibling;
      if (!t || t.nodeType !== 3) return;
      const m = t.data.match(/^[.,;:!?’”)\]…]+/);
      if (!m) return;
      const s = document.createElement("span");
      s.className = "nw";
      b.before(s); s.append(b, document.createTextNode(m[0]));
      t.data = t.data.slice(m[0].length);
    });
  }
  // the simplified case chart (buddha) as a pop-up, with the rows of the cases being practiced marked
  // also the present tense of gacchati (the first table of the verb conjugation section), the same way
  async function openCaseTable(names, secId = "cases", title = "The case table") {
    const gr = await load("grammar/index.json");
    const sec = gr.sections.find((x) => x.id === secId);
    if (!sec) return;
    const end = sec.html.indexOf("</table></div>");
    const html = end > 0 ? sec.html.slice(0, end + 14) : sec.html;
    $("#gmBody").innerHTML = `<div class="eyebrow">Grammar guide</div><h2 id="gmTitle">${title}</h2>
      <div class="gram-body">${html}</div>
      <div class="gm-foot"><a href="${gsub(state.gid)}grammar/${secId}" data-full="1">Open in the grammar guide →</a></div>`;
    const m = $("#gmodal"), box = $("#gmodal .gmodal-box");
    box.querySelectorAll(".gram-body tr").forEach((tr) => {
      const c = tr.cells[1] && tr.cells[1].textContent.trim().toLowerCase();
      if (c && names.includes(c)) tr.classList.add("gfocus");
    });
    m.hidden = false; document.body.classList.add("modal-open");
    box.scrollTop = 0;
    requestAnimationFrame(() => m.classList.add("show"));
    $("#gmClose").focus({ preventScroll: true });
  }
  // which cell of a declension table holds this case / number / gender / person
  function tableGrid(table) {
    const grid = [];
    [...table.rows].forEach((tr, r) => {
      grid[r] = grid[r] || [];
      let c = 0;
      [...tr.cells].forEach((td) => {
        while (grid[r][c]) c++;
        for (let i = 0; i < td.rowSpan; i++) for (let j = 0; j < td.colSpan; j++) {
          (grid[r + i] = grid[r + i] || [])[c + j] = td;
        }
        c += td.colSpan;
      });
    });
    return grid;
  }
  function findCell(table, caseName, number, gender, person) {
    const grid = tableGrid(table);
    const txt = (td) => (td ? td.textContent.trim().toLowerCase() : "");
    const r = grid.findIndex((row) => row.slice(0, 2).some((td) => txt(td) === caseName));
    if (r < 0) return null;
    const ncol = Math.max(...grid.map((row) => row.length));
    const heads = [];
    for (let c = 0; c < ncol; c++) heads[c] = grid.slice(0, r).map((row) => txt(row[c])).join(" ");
    const has = (c, w) => new RegExp("\\b" + w).test(heads[c]);
    const anyGender = heads.some((h) => /\b(masculine|neuter|feminine)/.test(h));
    const anyPerson = heads.some((h) => /\b(first|second) person/.test(h));
    let best = null;
    for (let c = 0; c < ncol; c++) {
      if (!has(c, number)) continue;
      if (gender && anyGender && !has(c, gender)) continue;
      if (person && anyPerson && !has(c, person)) continue;
      best = grid[r][c]; break;
    }
    return { row: grid[r][0].parentElement, cell: best };
  }
  // the chart's columns that hold for every noun: #, case, definition, example
  function chartRows(gr) {
    const d = document.createElement("div"); d.innerHTML = gr.paradigms.buddha.html;
    return [...d.querySelectorAll("tr")];
  }
  function caseLine(gr, caseName) {
    const rows = chartRows(gr), row = rows.find((tr) => tr.cells[1] && tr.cells[1].textContent.trim().toLowerCase() === caseName);
    if (!row) return "";
    const pick = (tr) => [0, 1, 4, 5].map((i) => tr.cells[i].outerHTML).join("");
    return `<div class="gram-body caseline"><div class="tbl"><table class="t-caseline"><tr>${pick(rows[0])}</tr><tr>${pick(row)}</tr></table></div></div>`;
  }
  function buddhaTable(gr) {
    const rows = chartRows(gr);
    const cell = (td) => `<td><p class="ctr">${(td.querySelector("p") ? td.querySelector("p").innerHTML : td.innerHTML).replace(/<\/?u>/g, "")}</p></td>`;
    return `<div class="tbl"><table>${rows.map((tr) => `<tr>${[1, 2, 3].map((i) => cell(tr.cells[i])).join("")}</tr>`).join("")}</table></div>`;
  }
  async function openCase(ds) {
    const caseName = ds.case;
    const [gr, t] = await Promise.all([load("grammar/index.json"), load(`library/${ds.t}.json`)]);
    const w = t.words[ds.k];
    const x = ds.pi !== "" && ds.pi !== undefined && w.parts ? w.parts[+ds.pi] : w;
    if (!x) return openGrammar("cases", caseName[0].toUpperCase() + caseName.slice(1));
    const lab = x.label || "";
    const number = /\bplural\b/.test(lab) ? "plural" : "singular";
    const gender = (lab.match(/\b(masculine|neuter|feminine)\b/) || [])[1] || "";
    const person = /1st person/.test(lab) ? "first" : /2nd person/.test(lab) ? "second" : "";
    const Case = caseName[0].toUpperCase() + caseName.slice(1);
    let title, table, note = "", section = "cases";
    let P = x.para && gr.paradigms ? gr.paradigms[x.para] : null;
    if (P) {
      title = esc(P.title); table = x.para === "buddha" ? buddhaTable(gr) : P.html; section = x.para === "buddha" ? "nouns" : P.section;
    } else if (x.decl) {
      title = `Declension of <span lang="pi">${esc(x.lemma)}</span>`; table = x.decl;
      note = `<p class="gm-src">Table from the Digital Pāḷi Dictionary.</p>`;
    } else return openGrammar("cases", Case);
    const def = (gr.caseDefs || {})[caseName];
    $("#gmBody").innerHTML = `<div class="eyebrow">${esc(Case)} ${esc(number)}${gender ? " · " + esc(gender) : ""}</div>
      <h2 id="gmTitle">${title}</h2>
      <p class="gm-like"><b lang="pi">${esc(x.form || w.form)}</b> is from <b lang="pi">${esc(x.lemma)}</b>${P ? ", which follows this pattern" : ""}.</p>
      ${caseLine(gr, caseName) || (def ? `<div class="gm-def"><b>${esc(Case)}:</b> ${def}</div>` : "")}
      <div class="gram-body" id="gmTable">${table}</div>${note}
      <div class="gm-foot">${section !== "cases" ? `<a href="#" data-gram="cases" data-focus="${esc(Case)}">The case system</a> · ` : ""}<a href="${gsub(state.gid)}grammar/${section}" data-full="1">Open in the grammar guide →</a></div>`;
    // the guide's ptp table has only nom. and acc.: "the rest is like anicca / gata"
    let tb = $("#gmTable table"), hit = tb && findCell(tb, caseName, number, gender, person);
    if (!hit && P && P.rest && gr.paradigms[P.rest]) {
      const R = gr.paradigms[P.rest];
      $("#gmTable").insertAdjacentHTML("beforeend", `<p class="gm-src">The rest of the declension is like that of ${esc(R.title.split(/\s+[–-]\s+/)[0])}:</p>${R.html}`);
      tb = $("#gmTable").querySelectorAll("table")[1];
      hit = findCell(tb, caseName, number, gender, person);
    }
    if (hit) { hit.row.classList.add("gfocus"); if (hit.cell) hit.cell.classList.add("gcell"); }
    const m = $("#gmodal"), box = $("#gmodal .gmodal-box");
    m.hidden = false; document.body.classList.add("modal-open");
    box.scrollTop = 0;
    requestAnimationFrame(() => m.classList.add("show"));
    $("#gmClose").focus({ preventScroll: true });
    if (hit) setTimeout(() => {
      const el = hit.row, top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
      const cl = box.querySelector(".caseline"), cap = cl ? cl.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 12 : Infinity;
      if (top > box.clientHeight * 0.7) box.scrollTo({ top: Math.min(top - box.clientHeight / 3, cap), behavior: "smooth" });
    }, 120);
  }
  function openTour() {
    closeSheet(); stopAudio();
    $("#gmBody").innerHTML = `<div class="eyebrow">Take a tour</div><h2 id="gmTitle">How the course learning platform works</h2>
      <video class="tourvid" controls autoplay playsinline preload="metadata" poster="assets/tour-poster.jpg?v=4" src="assets/tour.mp4?v=15"></video>
      <p class="gm-src">About 5 minutes.</p>`;
    const m = $("#gmodal");
    m.hidden = false; document.body.classList.add("modal-open");
    requestAnimationFrame(() => m.classList.add("show"));
  }
  function openReviewVideo() {
    closeSheet(); stopAudio();
    $("#gmBody").innerHTML = `<div class="eyebrow">Review</div><h2 id="gmTitle">How the review works</h2>
      <video class="tourvid" controls autoplay playsinline preload="metadata" poster="assets/review-poster.jpg?v=1" src="assets/review.mp4?v=8"></video>
      <p class="gm-src">About 3 minutes.</p>`;
    const m = $("#gmodal");
    m.hidden = false; document.body.classList.add("modal-open");
    requestAnimationFrame(() => m.classList.add("show"));
  }
  function closeGrammar() {
    const m = $("#gmodal");
    if (m.hidden) return false;
    m.querySelectorAll("video").forEach((v) => v.pause());
    m.classList.remove("show");
    document.body.classList.remove("modal-open");
    setTimeout(() => { if (!m.classList.contains("show")) m.hidden = true; }, 180);
    return true;
  }

  /* ---------------- review ---------------- */
  let session = null;
  async function viewReviewHome() {
    const g = state.group;
    const done = visibleLessons(g), last = done[done.length - 1];
    if (g.open && !state.deck) { header("review", 0); $("#main").innerHTML = `<p class="loading">Getting the words of all the readings ready…</p>`; }
    const allDeck = await getDeck(), all = dueInfo(allDeck);
    header("review", all.total);
    const nx = await nextLesson(g);
    const lastDeck = last ? await buildDeck([last]) : [], lastD = last ? dueInfo(lastDeck, String(last.n)) : null;
    const nxDeck = nx ? await nextDeck(g, nx) : [], nxD = nx ? dueInfo(nxDeck, String(nx.n)) : null;
    const withKey = hasKeyDeck(nxDeck), kD = withKey ? dueInfo(keyDeck(nxDeck), String(nx.n)) : null;
    const choice = (href, title, sub, n, cls = "") => `<a class="rchoice ${cls}" href="${href}">
        <span class="rc-t"><b>${title}</b><small>${sub}</small></span>
        <span class="rc-n${n ? "" : " zero"}">${n}<small>${n === 1 ? "card" : "cards"}</small></span></a>`;
    // the open page: the words of the book's readings, all together or one book lesson at a time
    const openChoices = g.open ? choice(`${gsub(g.id)}review?all=1`, "All the readings", "Words from the readings of A New Course in Reading Pāḷi, lesson by lesson", all.total, "main") +
      (await Promise.all(done.map(async (l) => choice(`${gsub(g.id)}review?lesson=${l.n}`, `Book lesson ${l.n}`, `The words of its readings`, dueInfo(await buildDeck([l]), String(l.n)).total)))).join("") : "";
    $("#main").innerHTML = `<div class="rv">
      <div class="head rv-head"><div><h1>Review</h1><p class="sub">A few minutes a day. Choose what to practice.</p></div>
        <button class="rvset-btn" id="rvSetBtn" type="button" aria-label="Review settings"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg><span>Settings</span></button></div>
      <p class="rvset-sum muted">${rvSet().perDay} new cards a day${rvSet().kinds === "meaning" ? " · meanings only" : ""}</p>
      <button class="rvvid" id="rvVidBtn" type="button"><span class="rvvid-ic" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="currentColor"/></svg></span><span><b>How the review works</b><small>A short video: why it works, and what the buttons do · 3 min</small></span></button>
      <div class="rchoices">${openChoices}${g.open ? "</div><div hidden>" : ""}
        ${last ? choice(`${gsub(g.id)}review?lesson=${last.n}`, "Last lesson", `Lesson ${last.n} · ${esc(last.title || "")}`, lastD.total) : ""}
        ${nx && withKey ? choice(`${gsub(g.id)}review?lesson=${nx.n}&key=1`, "Next lesson · key\u00a0words", `Lesson ${nx.n} · the ${KEY_WORDS} most useful new\u00a0words`, kD.total, "next") : ""}
        ${nx && nxDeck.length ? choice(`${gsub(g.id)}review?lesson=${nx.n}`, withKey ? "Next lesson · all new\u00a0words" : "Next lesson", `Lesson ${nx.n} · ${withKey ? "every new word, most useful\u00a0first" : "new words to\u00a0prepare"}`, nxD.total, "next") : ""}
        ${choice(`${gsub(g.id)}review?all=1`, "All lessons so far", "Words from every lesson we’ve covered", all.total, "main")}
      </div>
      <p class="muted" style="font-size:.9rem;margin:10px 2px 0">Each choice keeps its own schedule. ${SAVED}</p>
      ${REMIND_BTN}
      <section class="stats-sec"><h2>Your progress</h2>${progressHtml(g, done, allDeck)}</section></div>`;
  }
  // friendly progress overview (all lessons so far)
  function progressHtml(g, done, deck) {
    deck = rvKinds(deck);
    const c = loadCards(), now = Date.now(), DAYMS = 864e5;
    const started = deck.filter((k) => c[k.id]), learned = started.filter((k) => isLearned(c[k.id])), stronger = started.filter((k) => isStronger(c[k.id]));
    const fresh = deck.length - started.length;
    const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
    const today0 = startOfDay(now);
    const days = [...Array(7)].map((_, i) => {
      const a = today0 + i * DAYMS, b = a + DAYMS;
      return started.filter((k) => (i === 0 ? c[k.id].due < b : c[k.id].due >= a && c[k.id].due < b)).length;
    });
    const maxD = Math.max(1, ...days);
    const log = store.get(`sd:${g.id}:log`, []);
    const todayN = log.filter((x) => x[0] >= today0).length;
    const weekN = log.filter((x) => x[0] >= today0 - 6 * DAYMS).length;
    const month = log.filter((x) => x[0] >= now - 30 * DAYMS && !x[2]);
    const remembered = month.length ? Math.round(100 * month.filter((x) => x[1] > 1).length / month.length) : null;
    const activeDays = new Set(log.filter((x) => x[0] >= today0 - 6 * DAYMS).map((x) => startOfDay(x[0]))).size;
    const wd = (i) => i === 0 ? "Today" : i === 1 ? "Tmrw" : new Date(today0 + i * DAYMS).toLocaleDateString("en-GB", { weekday: "short" });
    const perLesson = done.map((l) => {
      const ids = new Set(); deck.filter((k) => k.lesson === l.n && k.kind === "meaning").forEach((k) => ids.add(k.id));
      const tot = ids.size, ok = [...ids].filter((id) => isLearned(c[id])).length, gs = [...ids].filter((id) => isStronger(c[id])).length, st = [...ids].filter((id) => c[id]).length;
      return tot ? `<div class="pl"><span class="pl-n">Lesson ${l.n}</span><span class="pl-bar"><i class="pl-st" style="width:${100 * st / tot}%"></i><i class="pl-gs" style="width:${100 * (ok + gs) / tot}%"></i><i class="pl-ok" style="width:${100 * ok / tot}%"></i></span><span class="pl-v">${ok} of ${tot} words learned</span></div>` : "";
    }).join("");
    return `<div class="stats">
        <div><b>${learned.length}</b><span>well learned</span></div>
        <div><b>${stronger.length}</b><span>getting stronger</span></div>
        <div><b>${started.length - learned.length - stronger.length}</b><span>still learning</span></div>
        <div><b>${fresh}</b><span>not started yet</span></div>
        <div><b>${remembered == null ? "–" : remembered + "%"}</b><span>remembered<br><small>last 30 days</small></span></div>
      </div>
      <div class="pcard"><div class="pc-h">Coming up</div>
        <div class="fc">${days.map((n, i) => `<div class="fc-d"><span class="fc-b" style="height:${Math.round(70 * n / maxD) + 4}px" title="${n}"></span><b>${n}</b><small>${wd(i)}</small></div>`).join("")}</div>
        <p class="muted" style="margin:6px 0 0;font-size:.9rem">Cards due each day this week, for the cards you’ve started.</p></div>
      <div class="pcard"><div class="pc-h">Your practice</div>
        <p style="margin:4px 0">${todayN} card${todayN === 1 ? "" : "s"} reviewed today · ${weekN} this week · on ${activeDays} of the last 7 days</p></div>
      ${perLesson ? `<div class="pcard"><div class="pc-h">Words by lesson</div>${perLesson}
        <p class="muted" style="margin:8px 0 0;font-size:.85rem"><span class="lg st"></span> still learning <span class="lg gs"></span> getting stronger (remembered for a week or more) <span class="lg ok"></span> well learned (three weeks or more)</p></div>` : ""}`;
  }
  async function viewReview(sc, key) {
    const g = state.group;
    sc = sc ? String(sc) : "";
    key = !!(sc && key);
    let deck;
    if (sc) {
      let l = g.lessons.find((x) => String(x.n) === sc && (x.published || PREVIEW));
      if (!l) { const nx = await nextLesson(g); if (nx && String(nx.n) === sc) l = { n: nx.n, items: nx.items, upcoming: true }; }
      if (!l) { location.replace(`${gsub(g.id)}review`); return; }
      state.reviewUpcoming = !!l.upcoming;
      // the next lesson: only the words new to the class; its key words are the most useful of them
      deck = l.upcoming ? await nextDeck(g, l) : await orderDeck(await buildDeck([l]), false);
      if (key) { if (l.upcoming && hasKeyDeck(deck)) deck = keyDeck(deck); else key = false; }
      await headerWithDue("review");
    } else {
      deck = await getDeck();
    }
    const d = dueInfo(deck, sc);
    if (!sc) header("review", d.total);
    if (!session || session.gid !== g.id || session.sc !== sc || session.key !== key) {
      const c = loadCards(sc);
      const queue = [...d.due.sort((a, b) => c[a.id].due - c[b.id].due), ...d.newToday];
      session = { gid: g.id, sc, key, queue, done: 0, start: queue.length, shown: false };
    }
    renderReview(deck);
  }
  function renderReview(deck) {
    const g = state.group;
    const s = session, sc = s.sc;
    const c = loadCards(sc);
    const up = sc && state.reviewUpcoming;
    const backHref = `${gsub(g.id)}review`, backTxt = "Review";
    const title = up && s.key ? `Lesson ${sc} · key words before class` : up ? `Lesson ${sc} · new words before class` : sc ? `Lesson ${sc} · words review` : "Word review";
    if (!s.queue.length) {
      const all = deck.length, seen = deck.filter((k) => c[k.id]).length;
      const learned = deck.filter((k) => isLearned(c[k.id])).length;
      const nextDue = deck.map((k) => c[k.id]?.due).filter((x) => x > Date.now()).sort((a, b) => a - b)[0];
      $("#main").innerHTML = `<div class="rv">
        ${sc ? `<a class="back" href="${backHref}"><span aria-hidden="true" style="color:var(--accent)">←</span> Back to ${backTxt}</a>` : ""}
        <div class="head"><div class="eyebrow">${title}</div><h1>${s.start ? "Done for now" : "Nothing to review"}</h1>
          <p class="sub">${deck.length ? (nextDue ? "Next cards are due " + relDay(nextDue) + "." : "") : "Words appear here after each lesson is published."}</p></div>
        <div class="stats"><div><b>${s.done}</b><span>reviewed now</span></div><div><b>${seen}</b><span>cards started</span></div>
          <div><b>${learned}</b><span>well learned</span></div><div><b>${all}</b><span>cards in all</span></div></div>
        ${up && s.key ? `<a class="btn primary" href="${gsub(g.id)}review?lesson=${sc}" style="align-self:flex-start;margin:6px 0 10px">Go on with all the new\u00a0words</a>` : ""}
        ${deck.length && !sc ? `<p><button class="linkbtn" id="ankiAll">Export all words to Anki</button></p>` : ""}
        <p class="muted" style="font-size:.9rem">${up && s.key ? `These are the ${KEY_WORDS} most useful new words of Lesson ${sc}: the words you will meet most often, in this lesson and in the Pāḷi texts. They share their schedule with all the new words of the lesson.` : up ? `Only the words new to the class, the most useful first. This review has its own schedule; the Review tab at the top mixes the words of all lessons.` : sc ? `This review has only the words of Lesson ${sc}, with its own schedule. The Review tab at the top mixes the words of all lessons.` : "Words from all the lessons we’ve covered so far: the meaning of each word, and the grammatical form of words as they appear in the texts."} ${SAVED}</p></div>`;
      const ab = $("#ankiAll"); if (ab) ab.onclick = () => exportAnki(deck.filter((k) => k.kind === "meaning"), `${g.id}-all-words`);
      return;
    }
    const k = s.queue[0];
    const prev = FSRS.preview(c[k.id] || {});
    // after "Show answer" the words of the sentence can be tapped, opening the same word panel as the reader
    const line = !k.toks ? esc(k.line).replace(new RegExp(esc(k.form).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), (m) => `<b>${m}</b>`)
      : k.toks.map(([x, wk, i]) => !wk ? esc(x)
        : s.shown ? `<span class="w${i === k.ti ? " tgt" : ""}" role="button" tabindex="0" data-k="${esc(wk)}" data-p="${k.pi}" lang="pi">${esc(x)}</span>`
        : i === k.ti ? `<b>${esc(x)}</b>` : esc(x)).join("");
    if (!$("#sheet").hidden) closeSheet();
    const front = k.kind === "meaning"
      ? `<div class="q-kind">What does this word mean?</div><div class="q-word" lang="pi">${esc(k.lemma)}</div><div class="q-line" lang="pi">${line} · ${esc(k.ref)}</div>`
      : `<div class="q-kind">What is the grammatical form of this word?</div><div class="q-word" lang="pi">${esc(k.form)}</div><div class="q-line" lang="pi">${line} · ${esc(k.ref)}</div>`;
    const back = k.kind === "meaning"
      ? `<div class="kv"><div class="lbl">Meaning</div><div style="font-size:1.2rem">${esc(k.meaning)}</div><div class="lbl">Here</div><div>${esc(k.ctx)}</div></div>`
      : `<div class="kv"><div class="lbl">From</div><div style="font-size:1.2rem" lang="pi">${esc(k.lemma)}</div><div class="lbl">Form</div><div class="gram" style="font-size:1.1rem">${linkGrammar(k.label, { lemma: k.lemma, t: k.text, k: k.wk })}</div><div class="lbl">Here</div><div>${esc(k.ctx)}</div></div>`;
    $("#main").innerHTML = `<div class="rv">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><a class="back" href="${backHref}"><span aria-hidden="true" style="color:var(--accent)">←</span> ${backTxt}</a>
        <span class="muted" style="font-size:.95rem">${sc ? `Lesson ${sc} · ` : ""}${s.done + 1} of ${s.start}${c[k.id] ? "" : " · new"}</span></div>
      <div class="progress"><i style="width:${Math.round(100 * s.done / Math.max(1, s.start))}%"></i></div>
      <div class="qcard">${front}
        <div class="q-ans" id="ans" ${s.shown ? "" : "hidden"}>${back}${k.toks ? `<p class="q-tap muted">Tap any word in the sentence for its meaning and grammar.</p>` : ""}
          <div class="grades">
            ${["Again", "Hard", "Good", "Easy"].map((n, i) => `<button data-g="${i + 1}" class="${i === 2 ? "good" : ""}">${n}<small>${prev[i]}</small></button>`).join("")}
          </div></div>
        ${s.shown ? "" : `<button class="btn primary block" id="show" style="margin-top:22px">Show answer</button>`}
      </div>
      ${s.shown && askable() ? `<div class="mq-cardrow">${s.hist?.length ? `<button class="linkbtn prevcard" id="prevCard" type="button">← Previous card</button>` : "<span></span>"}<button class="linkbtn mq-link" id="askCard" type="button">${Q_IC}<span>Ask about this card</span></button></div>`
        : s.hist?.length ? `<button class="linkbtn prevcard" id="prevCard" type="button">← Previous card</button>` : ""}</div>`;
    const pc = $("#prevCard"); if (pc) pc.onclick = () => undoGrade(deck);
    const ac = $("#askCard");
    if (ac) ac.onclick = () => openAsk({ kind: "card", about: k.kind === "meaning" ? k.lemma : k.form,
      line: k.toks ? k.toks.map((x) => x[0]).join("") : k.line,
      where: `Review card · ${k.kind === "meaning" ? "meaning" : "form"}${k.ref ? " · " + k.ref : ""}`,
      link: k.text ? `${gsub(g.id)}read/${k.text}${k.pi != null ? "?at=" + k.pi : ""}` : "", mine: "", text: k.text || "", p: k.pi == null ? "" : k.pi, k: k.wk || "" });
    const sb = $("#show"); if (sb) { sb.onclick = () => { s.shown = true; renderReview(deck); }; sb.focus(); }
    const ql = $("#main .q-line");
    if (ql && s.shown && k.toks) {
      const open = async (b) => { const t = await load(`library/${k.text}.json`); openWord(t, b, (g.notes || {})[k.text] || []); };
      ql.addEventListener("click", (e) => { const b = e.target.closest(".w"); if (b && !teacherClicks()) open(b); });
      wireWordClicks(ql, open);
      ql.addEventListener("keydown", (e) => { const b = e.target.closest(".w"); if (b && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); open(b); } });
    }
    $("#main").querySelectorAll("[data-g]").forEach((b) => b.onclick = () => grade(deck, +b.dataset.g));
  }
  // go back one card: undo its grade and show it again
  function undoGrade(deck) {
    const s = session, h = s.hist.pop(); if (!h) return;
    const log = store.get(`sd:${state.gid}:log`, []); log.pop(); store.set(`sd:${state.gid}:log`, log);
    const c = loadCards(s.sc);
    if (h.prev) c[h.k.id] = h.prev; else delete c[h.k.id];
    saveCards(c, s.sc);
    if (h.wasNew) {
      const key = scopeKey(s.sc) + ":newday", nd = store.get(key, { day: "", n: 0 });
      store.set(key, { day: nd.day, n: Math.max(0, nd.n - 1) });
    }
    if (h.gr === 1) { const i = s.queue.lastIndexOf(h.k); if (i >= 0) s.queue.splice(i, 1); } else s.done = Math.max(0, s.done - 1);
    s.queue.unshift(h.k); s.shown = true;
    renderReview(deck);
  }
  function grade(deck, gr) {
    const s = session, sc = s.sc, k = s.queue.shift(), c = loadCards(sc);
    const wasNew = !c[k.id];
    (s.hist = s.hist || []).push({ k, gr, wasNew, prev: c[k.id] ? { ...c[k.id] } : null });
    const log = store.get(`sd:${state.gid}:log`, []);
    log.push([Date.now(), gr, wasNew ? 1 : 0]);
    store.set(`sd:${state.gid}:log`, log.slice(-3000));
    c[k.id] = FSRS.review(c[k.id] || {}, gr);
    c[k.id].e = gr === 4 ? 1 : gr <= 2 ? 0 : (c[k.id].e || 0);
    saveCards(c, sc);
    if (wasNew) {
      const today = new Date().toDateString(), key = scopeKey(sc) + ":newday";
      const nd = store.get(key, { day: "", n: 0 });
      store.set(key, { day: today, n: (nd.day === today ? nd.n : 0) + 1 });
    }
    if (gr === 1) s.queue.push(k); else s.done += 1;
    s.shown = false;
    renderReview(deck);
    window.scrollTo(0, 0);
  }

  /* ---------------- grammar ---------------- */
  async function viewGrammar(sid) {
    const g = state.group;
    const gr = await load("grammar/index.json");
    await headerWithDue("grammar");
    const secs = gr.sections;
    const i = Math.max(0, secs.findIndex((x) => x.id === sid));
    const sec = secs[i];
    // topics grouped by chapter
    const groups = [];
    secs.forEach((x) => {
      const c = x.chapter || x.title;
      let grp = groups.find((y) => y.c === c);
      if (!grp) groups.push(grp = { c, items: [] });
      grp.items.push(x);
    });
    const link = (x, cls, label) => `<a class="${cls}" href="${gsub(g.id)}grammar/${x.id}"${x.id === sec.id ? ' aria-current="page"' : ""}>${esc(label || x.title)}</a>`;
    const nav = groups.map((grp) => grp.items.length === 1 && grp.items[0].title === grp.c ? link(grp.items[0], "gn-top")
      : `<div class="gn-ch">${esc(grp.c)}</div>${grp.items.map((x) => x.title === grp.c ? link(x, "gn-sub", "Introduction") : link(x, "gn-sub")).join("")}`).join("");
    const prev = secs[i - 1], next = secs[i + 1];
    const backTo = state.lastReader ? `<a class="back" href="${esc(state.lastReader)}"><span aria-hidden="true" style="color:var(--accent)">←</span> Back to the text</a>` : "";
    const chap = sec.chapter && sec.chapter !== sec.title ? sec.chapter : gr.title;
    $("#main").innerHTML = `${backTo}
      <a class="bg-link" href="${gsub(g.id)}bookgrammar/1"><span><b>Grammar Guide for the book</b><span class="muted">The grammar sections of the course book, in simple words</span></span><span class="arr" aria-hidden="true">›</span></a>
      <div class="gram-layout">
        <details class="gram-nav" id="gnav"${innerWidth > 860 || !sid ? " open" : ""}><summary>All topics</summary><nav aria-label="Grammar topics">${nav}</nav></details>
        <article class="gram-main" id="gmain" style="--gs:${gramScale()}">
          <div class="gn-bar"><button type="button" class="gn-toggle" id="gnToggle" aria-controls="gnav"></button></div>
          <div class="head"><div class="eyebrow">${esc(chap)}</div><h1>${sec.titleHtml || esc(sec.title)}</h1></div>
          <div class="toolbar"><span class="sizer" role="group" aria-label="Text size"><span class="muted">Text size:</span>
            <button class="chip" data-gsize="-1" aria-label="Smaller text">A−</button>
            <button class="chip" data-gsize="1" aria-label="Larger text">A+</button></span></div>
          <div class="gram-body">${sec.html}</div>
          <div class="nav-next">
            ${prev ? `<a class="btn" href="${gsub(g.id)}grammar/${prev.id}">← ${esc(prev.title)}</a>` : "<span></span>"}
            ${next ? `<a class="btn primary" href="${gsub(g.id)}grammar/${next.id}">${esc(next.title)} →</a>` : "<span></span>"}
          </div>
          <p class="textcredit">${esc(gr.title)} · ${esc(gr.author || "")}</p>
        </article>
      </div>`;
    closeSheet(); navToggle();
    $("#main").querySelectorAll("[data-gsize]").forEach((b) => b.onclick = () => {
      const steps = [0.9, 1, 1.1, 1.2, 1.35], cur = gramScale();
      const i2 = Math.max(0, Math.min(steps.length - 1, steps.indexOf(cur) + +b.dataset.gsize));
      try { localStorage.setItem("sd:gscale", steps[i2]); } catch (e) {}
      $("#gmain").style.setProperty("--gs", steps[i2]);
    });
    glueGw($("#main"));
    // practice sentences: a box beside each one for the student's own translation
    if (sec.id === "practicing-cases") {
      $("#main").querySelectorAll(".gram-body table.t-practice").forEach((tb, ti) => {
        [...tb.rows].forEach((tr, ri) => {
          const key = `sd:gp:${tr.dataset.k || ti + "-" + ri}`;   // data-k keeps a saved translation with its sentence when sentences move
          let v = ""; try { v = localStorage.getItem(key) || ""; } catch (e) {}
          const td = document.createElement("td");
          td.className = "gp";
          td.innerHTML = `<textarea rows="1" aria-label="Your translation" placeholder="Your translation…">${esc(v)}</textarea>`;
          const ta = td.firstChild;
          const fit = () => { ta.style.height = "auto"; ta.style.height = ta.scrollHeight + "px"; };
          ta.addEventListener("input", () => { try { localStorage.setItem(key, ta.value); } catch (e) {} fit(); });
          tr.appendChild(td); requestAnimationFrame(fit);
        });
      });
      $("#main").querySelector(".gram-body").insertAdjacentHTML("afterbegin", `<p class="gp-note">Write your translation next to each sentence. It’s saved <span class="only-dev">on this device</span><span class="only-acct">to your account</span>.</p>`);
      // Mor's reading of each sentence: a play button beside it (tables with recordings so far)
      const PRAC_AUDIO = { 0: "cases-1", 1: "cases-2", 2: "cases-3", 3: "cases-4" }, PRAC_AUDIO_V = 2;
      const pa = new Audio(); pa.preload = "none";
      let paBtn = null;
      const paint = (b, on) => { b.classList.toggle("on", on); b.innerHTML = on ? SEG_PAUSE : SEG_PLAY; b.setAttribute("aria-label", on ? "Pause" : "Listen to this sentence"); };
      pa.addEventListener("ended", () => { if (paBtn) paint(paBtn, false); paBtn = null; });
      pa.addEventListener("pause", () => { if (paBtn) paint(paBtn, false); });
      pa.addEventListener("play", () => { if (paBtn) paint(paBtn, true); });
      $("#main").querySelectorAll(".gram-body table.t-practice").forEach((tb, ti) => {
        const base = PRAC_AUDIO[ti];
        [...tb.rows].forEach((tr, ri) => {
          // small number on the left, counting from 1 in each pair of cases
          const td = tr.cells[0], row = document.createElement("div"), txt = document.createElement("div"), num = document.createElement("span");
          row.className = "gp-row"; txt.className = "gp-txt"; num.className = "gp-num"; num.textContent = ri + 1;
          txt.append(...td.childNodes); row.append(num, txt); td.append(row);
          if (!base || tr.classList.contains("gp-new")) { row.classList.add("no-play"); return; }   // not recorded yet
          const b = document.createElement("button");
          b.type = "button"; b.className = "gp-play";
          paint(b, false);
          // ?v=: bump PRAC_AUDIO_V whenever a recording is replaced, so browsers don't play a saved old copy
          const src = `audio/${tr.dataset.a || base + "-" + String(ri + 1).padStart(2, "0")}.m4a?v=${PRAC_AUDIO_V}`;   // data-a: the sentence's own recording
          b.onclick = () => {
            if (paBtn === b && !pa.paused) { pa.pause(); return; }
            if (paBtn && paBtn !== b) paint(paBtn, false);
            stopAudio();
            paBtn = b; pa.src = src; pa.currentTime = 0; pa.play().catch(() => {});
          };
          txt.before(b);
        });
      });
      window.addEventListener("hashchange", () => pa.pause(), { once: true });
      // under each case title: the case table, as a pop-up
      $("#main").querySelectorAll(".gram-body h3.gh-case").forEach((h) => {
        const names = h.textContent.toLowerCase().match(/nominative|accusative|instrumental|ablative|dative|genitive|locative|vocative/g) || [];
        h.insertAdjacentHTML("afterend", `<p class="gp-tbl"><a href="#" data-casetbl="${names.join(" ")}"><span aria-hidden="true">▦</span> See the case table</a><a href="#" data-conjtbl="1"><span aria-hidden="true">▦</span> See the verb conjugation <small class="gp-sub">(present tense)</small></a></p>`);
      });
      $("#main").querySelectorAll("a[data-casetbl]").forEach((a) => a.onclick = (e) => { e.preventDefault(); openCaseTable(a.dataset.casetbl.split(" ")); });
      $("#main").querySelectorAll("a[data-conjtbl]").forEach((a) => a.onclick = (e) => { e.preventDefault(); openCaseTable([], "present", "The present tense: gacchati"); });
    }
    if (sid) window.scrollTo(0, 0);
  }
  async function viewBookGrammar(cn, topic) {
    const g = state.group;
    const bg = await load("grammar/book.json");
    await headerWithDue("grammar");
    const chs = bg.chapters;
    const i = Math.max(0, chs.findIndex((c) => String(c.n) === String(cn)));
    const ch = chs[i];
    const base = `${gsub(g.id)}bookgrammar`;
    if (state.bgChap !== ch.n) { state.bgChap = ch.n; state.bgShut = false; }
    const nav = chs.map((c) => `<a class="gn-top bg-ch${c === ch && !state.bgShut ? " open" : ""}" href="${base}/${c.n}"${c === ch ? ' aria-current="page" data-bgtoggle="1" aria-expanded="' + !state.bgShut + '"' : ""}><span class="bg-chev" aria-hidden="true">▸</span>${esc(c.title)} <span class="muted">· Lesson ${c.lesson}</span></a>`
      + (c === ch ? `<div class="bg-subs"${state.bgShut ? " hidden" : ""}>${c.topics.map((t, k) => `<a class="gn-sub" href="${base}/${c.n}/${t.id}" data-bgt="${t.id}">${k + 1}. ${esc(t.title)}</a>`).join("")}</div>` : "")).join("");
    const prev = chs[i - 1], next = chs[i + 1];
    const backTo = state.lastReader ? `<a class="back" href="${esc(state.lastReader)}"><span aria-hidden="true" style="color:var(--accent)">←</span> Back to the text</a>` : "";
    $("#main").innerHTML = `${backTo}
      <a class="bg-link bg-back" href="${gsub(g.id)}grammar"><span><b>Mor’s Grammar Guide</b><span class="muted">Back to the main grammar guide</span></span><span class="arr" aria-hidden="true">›</span></a>
      <div class="gram-layout">
        <details class="gram-nav" id="gnav"${innerWidth > 860 ? " open" : ""}><summary>All topics</summary><nav aria-label="Book grammar topics">${nav}</nav></details>
        <article class="gram-main bookgram" id="gmain" style="--gs:${gramScale()}">
          <div class="gn-bar"><button type="button" class="gn-toggle" id="gnToggle" aria-controls="gnav"></button></div>
          <div class="head"><div class="eyebrow">${esc(bg.title)} · ${esc(bg.subtitle)}</div><h1>${esc(ch.title)}</h1>
            <p class="muted" style="margin:4px 0 0">Lesson ${ch.lesson} · book pages ${esc(ch.pages)}</p></div>
          <div class="toolbar"><span class="sizer" role="group" aria-label="Text size"><span class="muted">Text size:</span>
            <button class="chip" data-gsize="-1" aria-label="Smaller text">A−</button>
            <button class="chip" data-gsize="1" aria-label="Larger text">A+</button></span></div>
          ${i === 0 ? `<p class="bg-intro">${esc(bg.intro)}</p>` : ""}
          <ol class="bg-toc">${ch.topics.map((t) => `<li><a href="${base}/${ch.n}/${t.id}" data-bgt="${t.id}">${esc(t.title)}</a></li>`).join("")}</ol>
          <div class="gram-body">${ch.topics.map((t, k) => `<section class="bg-sec" id="bg-${t.id}"><h2><span class="bg-n">${k + 1}</span>${esc(t.title)}</h2>${t.html}</section>`).join("")}</div>
          <div class="nav-next">
            ${prev ? `<a class="btn" href="${base}/${prev.n}">← ${esc(prev.title)}</a>` : "<span></span>"}
            ${next ? `<a class="btn primary" href="${base}/${next.n}">${esc(next.title)} →</a>` : "<span></span>"}
          </div>
          <p class="textcredit">${esc(bg.credit)}</p>
        </article>
      </div>`;
    closeSheet(); navToggle();
    $("#main").querySelectorAll("[data-gsize]").forEach((b) => b.onclick = () => {
      const steps = [0.9, 1, 1.1, 1.2, 1.35], cur = gramScale();
      const i2 = Math.max(0, Math.min(steps.length - 1, steps.indexOf(cur) + +b.dataset.gsize));
      try { localStorage.setItem("sd:gscale", steps[i2]); } catch (e) {}
      $("#gmain").style.setProperty("--gs", steps[i2]);
    });
    $("#main").querySelectorAll(".bg-sec a.src").forEach((a) => {
      const sec = a.closest(".bg-sec").id.slice(3);
      a.href = a.getAttribute("href").replace("#/oc3/", `${gsub(g.id)}`) + `?g=${ch.n}/${sec}`;
    });
    const go = (id, smooth) => {
      const el = document.getElementById("bg-" + id); if (!el) return;
      const y = el.getBoundingClientRect().top + scrollY - ((getComputedStyle($("#top")).position === "sticky" ? $("#top").offsetHeight : 0) || 0) - 12;
      window.scrollTo({ top: Math.max(0, y), behavior: smooth ? "smooth" : "auto" });
    };
    const tg = $("#main").querySelector("[data-bgtoggle]");
    if (tg) tg.onclick = (e) => {
      e.preventDefault();
      state.bgShut = !state.bgShut;
      tg.classList.toggle("open", !state.bgShut); tg.setAttribute("aria-expanded", String(!state.bgShut));
      $("#main").querySelector(".bg-subs").hidden = state.bgShut;
    };
    $("#main").querySelectorAll("[data-bgt]").forEach((a) => a.onclick = (e) => {
      e.preventDefault();
      history.replaceState(null, "", `${base}/${ch.n}/${a.dataset.bgt}`);
      if (innerWidth <= 860) $("#gnav").open = false;
      go(a.dataset.bgt, true);
    });
    if (topic) requestAnimationFrame(() => go(topic, false)); else window.scrollTo(0, 0);
  }
  // the list of topics can be tucked away, to leave the whole width for the page (remembered)
  function navToggle() {
    const lay = $("#main").querySelector(".gram-layout"), b = $("#gnToggle"); if (!lay || !b) return;
    const set = (off) => {
      lay.classList.toggle("nav-off", off);
      b.setAttribute("aria-expanded", String(!off));
      b.innerHTML = off ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg><span>Show topics</span>`
        : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 6l-6 6 6 6"/></svg><span>Hide topics</span>`;
    };
    let off = false; try { off = localStorage.getItem("sd:gnavOff") === "1"; } catch (e) {}
    set(off);
    b.onclick = () => { off = !off; try { localStorage.setItem("sd:gnavOff", off ? "1" : "0"); } catch (e) {} set(off); };
  }
  function gramScale() { try { const v = parseFloat(localStorage.getItem("sd:gscale")); return [0.9, 1, 1.1, 1.2, 1.35].includes(v) ? v : 1; } catch (e) { return 1; } }

  /* ---------------- library ---------------- */
  async function viewLibrary(tab) {
    const g = state.group;
    const lib = await load("library/index.json");
    await headerWithDue("library");
    const which = tab === "workshop" || tab === "more" ? tab : "book";
    const row = (x) => `<a class="row librow" href="${gsub(g.id)}read/${x.id}"><div class="t"><b lang="pi">${esc(x.title)}${x.titleEn ? ` <span class="muted" style="display:inline;font-size:1rem">· ${esc(x.titleEn)}</span>` : ""}</b><span>${esc(x.ref || x.source || "")}${x.audio ? ` · <span class="has-audio">${HP_ICON}Audio</span>` : ""}</span></div><div class="arr" aria-hidden="true">›</div></a>`;
    const part = (title, arr) => arr.length ? `<div class="eyebrow" style="margin:14px 0 8px">${title}</div><div class="boxes" style="gap:10px">${arr.map(row).join("")}</div>` : "";
    let body = "";
    if (which === "book") {
      const books = [];
      lib.filter((x) => x.id.startsWith("ncrp-")).forEach((x) => {
        const key = `Lesson ${x.bookLesson}`;
        let b = books.find((y) => y.key === key);
        if (!b) books.push(b = { key, initial: [], further: [], extra: [] });
        b[x.section || "extra"].push(x);
      });
      body = books.map((b) => `<section style="margin-top:22px"><h2>${esc(b.key)}</h2>
        ${part("Initial readings", b.initial)}${part("Further readings", b.further)}</section>`).join("");
    } else if (which === "more") {
      body = `<div class="lib-empty"><p>More texts will appear here as we add them.</p></div>`;
    } else {
      const groups = [];
      lib.filter((x) => x.collection === "workshop").forEach((x) => {
        const key = x.group || "Other texts";
        let gr = groups.find((y) => y.key === key);
        if (!gr) groups.push(gr = { key, sub: x.groupSub || "", items: [] });
        gr.items.push(x);
      });
      body = `<p class="muted" style="margin:6px 0 0">Texts from Mor’s Pāḷi Workshop booklet.</p>` + groups.map((gr) => `<section style="margin-top:22px"><h2 lang="pi">${esc(gr.key)}</h2>${gr.sub ? `<p class="muted" style="margin:0 0 8px">${esc(gr.sub)}</p>` : ""}
        <div class="boxes" style="gap:10px">${gr.items.map(row).join("")}</div></section>`).join("");
    }
    $("#main").innerHTML = `<div class="head"><h1>Library</h1>
      <p class="sub">Every text prepared for the course, including ones we haven’t read in class yet.</p></div>
      <div class="libtabs" role="tablist">
        <a role="tab" aria-selected="${which === "book"}" href="${gsub(g.id)}library">A New Course in Reading Pāḷi</a>
        <a role="tab" aria-selected="${which === "workshop"}" href="${gsub(g.id)}library?tab=workshop">Pāḷi Workshop Texts</a>
        <a role="tab" aria-selected="${which === "more"}" href="${gsub(g.id)}library?tab=more">More Texts</a></div>
      <div class="libpanel">${body}</div>`;
    // switching tabs always starts at the top
    $("#main").querySelectorAll(".libtabs a").forEach((a) => a.addEventListener("click", () => { try { sessionStorage.removeItem("sd:libscroll"); } catch (e) {} }));
    $("#main").querySelectorAll(".librow").forEach((a) => a.addEventListener("click", () => {
      try { sessionStorage.setItem("sd:libscroll", JSON.stringify({ h: location.hash, y: scrollY })); } catch (e) {}
    }));
  }

  /* ---------------- more: charts, the book and other course files (data/more.json) ---------------- */
  async function viewMore() {
    const g = state.group;
    const m = await load("more.json");
    await headerWithDue("more");
    const ICON = { PDF: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg>`,
      Folder: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>` };
    const rows = (m.items || []).map((x) => ({ ...x, url: x.url === "@book" ? g.book : x.url === "@materials" ? g.materials : x.url })).filter((x) => x.url);
    $("#main").innerHTML = `<div class="head"><h1>More</h1><p class="sub">${esc(m.intro || "")}</p></div>
      <div class="boxes morelist">${rows.map((x) => `<a class="row morerow" href="${esc(x.url)}" target="_blank" rel="noopener">
        <span class="mico">${ICON[x.kind] || ICON.PDF}</span>
        <span class="t"><b>${esc(x.title)}</b><span>${esc(x.detail || "")}</span></span>
        <span class="meta">${esc(x.kind || "")}</span><span class="arr" aria-hidden="true">↗</span></a>`).join("")}</div>`;
  }

  /* ---------------- home page (learn.sutadhana.com): belongs to no group ---------------- */
  async function viewHome(idx, missing) {
    document.title = "Sutadhana ·Pāḷi course learning platform";
    const last = store.get("sd:lastGroup", "");
    const known = last && idx.groups.some((x) => x.id === last);
    const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    if (known && standalone && !missing) { location.replace(`#/${last}`); return; }   // the saved app opens the student's own class page
    // shown at once; the number of cards due is added when the review deck is ready (it reads every text)
    header("lessons", 0);
    const shownHash = location.hash;
    getDeck().then((dk) => {
      const n = dueInfo(dk).total;
      if (!n || location.hash !== shownHash) return;
      header("lessons", n);
      const b = $("#tileReview b"); if (b && !b.querySelector(".due")) b.insertAdjacentHTML("beforeend", ` <span class="due" aria-label="${n} cards due">${n}</span>`);
    }).catch(() => {});
    const due = 0;
    const tile = (href, ic, title, sub, extra = "") => `<a class="row open-tile" href="${href}" id="tile${title.split(" ")[0]}"><span class="mico">${ic}</span>
      <span class="t"><b>${title}${extra}</b><span>${sub}</span></span><span class="arr" aria-hidden="true">›</span></a>`;
    const IC = {
      lib: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 19V5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2zm0 0a2 2 0 0 0 2 2h13"/><path d="M8 7h7M8 11h5"/></svg>`,
      rev: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="13" height="15" rx="2"/><path d="M8 3h11a2 2 0 0 1 2 2v12"/></svg>`,
      gram: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 5h7a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H3zM21 5h-7a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h8z"/></svg>`,
      book: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z"/></svg>`,
    };
    const tiles = `<div class="boxes open-tiles">
          ${tile("#/library", IC.lib, "Library", "Every text of the course, many with Mor’s reading to&nbsp;listen&nbsp;to")}
          ${tile("#/review", IC.rev, "Review", "Learn the words of the readings, a few minutes a&nbsp;day", due ? ` <span class="due" aria-label="${due} cards due">${due}</span>` : "")}
          ${tile("#/grammar", IC.gram, "Grammar", "Mor’s grammar guide, with practice&nbsp;sentences")}
          ${tile("#/bookgrammar/1", IC.book, "Grammar Guide for the book", "The grammar of A New Course in Reading Pāḷi, in&nbsp;simple&nbsp;words")}
        </div>`;
    const classForm = known ? "" : `<details class="card home-class"><summary>In a course group? Open your class&nbsp;page</summary>
          <form class="home-open" id="homeOpen"><label for="homeLink">Paste the link from your course&nbsp;email:</label>
            <div class="home-open-row"><input id="homeLink" type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://learn.sutadhana.com/#/…"><button class="btn primary" type="submit">Open</button></div>
            <p class="home-open-err" id="homeErr" role="status"></p>
            <p class="muted" style="font-size:.88rem;margin:4px 0 0">If you signed in on another device, you can also sign in here (top of the page): your class page then opens by&nbsp;itself.</p></form></details>`;
    $("#main").innerHTML = `
      <div class="site-title"><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 8c4 5 6 10 6 15s-2 9-6 12c-4-3-6-7-6-12s2-10 6-15z"/><path d="M24 35c-6 0-12-3-16-9 5-1 10 0 14 3M24 35c6 0 12-3 16-9-5-1-10 0-14 3"/></svg><span>Sutadhana Learning Platform</span></div>
      <div class="home">
        ${missing ? `<div class="notice">This class page doesn’t exist.<br>Please check the link in your course email.</div>` : ""}
        <div class="card home-card">
          <h1>Welcome</h1>
          <p>The learning platform of the Sutadhana online Pāḷi&nbsp;course, open to&nbsp;everyone.<br>
          Read Pāḷi texts word by&nbsp;word, listen to the readings, review the&nbsp;words a&nbsp;few minutes a&nbsp;day, and study the&nbsp;grammar.</p>
          <p class="muted">Tap any word in a text for its meaning and&nbsp;grammar.</p>
          ${false ? `<form class="home-open" id="homeOpen"><label for="homeLink">Open your class page: paste the link from your course\u00a0email</label>
            <div class="home-open-row"><input id="homeLink" type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://learn.sutadhana.com/#/…"><button class="btn primary" type="submit">Open</button></div>
            <p class="home-open-err" id="homeErr" role="status"></p>
            <p class="muted" style="font-size:.88rem;margin:4px 0 0">If you signed in on another device, you can also sign in here (top of the page): your class page then opens by\u00a0itself.</p></form>` : ""}
          <div class="home-btns">
            ${known ? `<a class="btn primary" href="#/${esc(last)}">Go to your class page</a>` : ""}
            <button class="btn tour-open" type="button">Watch the tour</button>
            <a class="btn" href="https://www.sutadhana.com">About the course</a>
          </div>
        </div>
        ${classForm}
      </div>`;
    const ho = $("#homeOpen");
    if (ho) ho.onsubmit = (e) => {
      e.preventDefault();
      const v = $("#homeLink").value.trim();
      const m = v.match(/#\/?([a-z0-9-]+)/i) || v.match(/[?&]g=([a-z0-9-]+)/i);
      const gid = m && m[1].toLowerCase();
      if (gid && idx.groups.some((x) => x.id === gid)) location.hash = "#/" + gid;
      else $("#homeErr").textContent = "That doesn’t look like a class page link. Please copy the whole link from the course email.";
    };
    window.scrollTo(0, 0);
  }

  /* ---------------- for Mor: how the group is doing ----------------
     #/<group>/teacher, not linked anywhere.  Reads the progress that signed-in students keep in
     their accounts (a Firestore rule lets only Mor's account read it) and shows totals only, no
     names: who practiced this week, and the words and forms the group forgets most, as a warm-up
     list for the next class. */
  async function acctReady() {
    for (let i = 0; i < 80 && !window.sdAcct; i++) await new Promise((r) => setTimeout(r, 100));
    if (window.sdAcct) await window.sdAcct.ready;
    return window.sdAcct || null;
  }
  async function viewTeacher() {
    const g = state.group;
    header("", 0);
    document.title = `Sutadhana · ${g.name || "Pāḷi course"}`;
    const top = `<div class="head"><h1 class="vh">How the group is doing</h1>
      <p class="sub" style="margin:0">${esc(g.name || "")} · from the students who signed in.</p></div>`;
    $("#main").innerHTML = `${top}<p class="loading">Loading…</p>`;
    const acct = await acctReady();
    if (!acct) { $("#main").innerHTML = `${top}<div class="notice">The account service didn’t load. Please reload the page.</div>`; return; }
    const me = acct.user();
    if (!me) {
      $("#main").innerHTML = `${top}<div class="notice">Please sign in with your own account to see this page.</div><p><button class="btn primary" id="tSign" type="button">Sign in</button></p>`;
      $("#tSign").onclick = () => acct.signIn();
      return;
    }
    let docs;
    try { docs = await acct.readAll(); }
    catch (e) { $("#main").innerHTML = `${top}<div class="notice">This page is only for the teacher.</div>`; return; }
    const now = Date.now(), WEEK = 7 * DAY, pre = `sd:${g.id}`;
    const cardKey = new RegExp(`^sd:${g.id}(:L\\d+)?:cards$`);
    const parse = (v, d) => { try { return JSON.parse(v); } catch (e) { return d; } };
    const students = [];
    for (const d of docs) {
      if (d.id === me.uid) continue;
      const keys = Object.keys(d.data || {});
      if (!keys.some((k) => k.startsWith(pre + ":"))) continue;
      const cards = {};   // the same card in several reviews (all lessons, one lesson): add up the lapses, keep the latest state
      for (const k of keys.filter((k) => cardKey.test(k))) {
        for (const [id, c] of Object.entries(parse(d.data[k].v, {}))) {
          if (!c) continue;
          const o = cards[id];
          if (!o) cards[id] = { ...c };
          else { const lapses = (o.lapses || 0) + (c.lapses || 0); if ((c.last || 0) > (o.last || 0)) Object.assign(o, c); o.lapses = lapses; }
        }
      }
      const log = parse(d.data[pre + ":log"]?.v, []);
      students.push({ cards, log });
    }
    const QS = `<div id="tQs"></div><div id="tNotes"></div>`;
    if (!students.length) {
      $("#main").innerHTML = `${top}${QS}<div class="notice">No signed-in students in this group yet. Their progress shows here once they sign in on the platform.</div>`;
      paintQuestions(g, acct, true); paintNotes(g.id);
      return;
    }
    // this week
    const day0 = (x) => { const dd = new Date(x); dd.setHours(0, 0, 0, 0); return dd.getTime(); };
    let reviews = 0, recent = 0, ok = 0;
    const buckets = [0, 0, 0];   // practiced on 5–7 days, 1–4 days, not this week
    for (const st of students) {
      const wk = st.log.filter((x) => x[0] >= now - WEEK);
      reviews += wk.length;
      const days = new Set(wk.map((x) => day0(x[0]))).size;
      buckets[days >= 5 ? 0 : days >= 1 ? 1 : 2]++;
      const m = st.log.filter((x) => x[0] >= now - 30 * DAY && !x[2]);
      recent += m.length; ok += m.filter((x) => x[1] > 1).length;
    }
    // hard words: still being learned (remembered for less than a week), forgotten at least once, seen in the last three weeks
    const deck = await getDeck();
    const nx = await nextLesson(g);
    const info = new Map([...(nx ? await nextDeck(g, nx) : []), ...deck].map((k) => [k.id, k]));
    const hard = new Map();
    for (const st of students) {
      for (const [id, c] of Object.entries(st.cards)) {
        if (!(c.lapses >= 1) || (c.last || 0) < now - 21 * DAY || (c.s || 0) >= STRONGER_DAYS) continue;
        const h = hard.get(id) || { id, n: 0, lapses: 0 };
        h.n++; h.lapses += c.lapses; hard.set(id, h);
      }
    }
    const ranked = [...hard.values()].sort((a, b) => b.n - a.n || b.lapses - a.lapses);
    const words = ranked.filter((h) => h.id.startsWith("m:")).slice(0, 10);
    const forms = ranked.filter((h) => h.id.startsWith("p:")).slice(0, 6);
    const who = (h) => `${h.n} ${h.n === 1 ? "student" : "students"} · forgotten ${h.lapses} ${h.lapses === 1 ? "time" : "times"}`;
    const wordRow = (h) => { const k = info.get(h.id), lemma = h.id.slice(2);
      return `<div class="hw"><div class="hw-p" lang="pi">${esc(lemma)}</div><div class="hw-m">${esc(k ? k.meaning : "")}</div><div class="hw-n">${who(h)}</div></div>`; };
    const formRow = (h) => { const [form, label] = h.id.slice(2).split("|"); const k = info.get(h.id);
      return `<div class="hw"><div class="hw-p" lang="pi">${esc(form)}</div><div class="hw-m">${esc(label || "")}${k && k.lemma ? ` · from <span lang="pi">${esc(k.lemma)}</span>` : ""}</div><div class="hw-n">${who(h)}</div></div>`; };
    const pct = recent ? Math.round(100 * ok / recent) : null;
    const active = students.length - buckets[2];
    $("#main").innerHTML = `${top}${QS}
      <p class="t-lead"><b>${students.length} signed-in ${students.length === 1 ? "student" : "students"}, ${active} practiced this week.</b><br>
        ${reviews} cards reviewed in the last 7 days${pct == null ? "" : ` · ${pct}% remembered (last 30 days)`}.</p>
      <div class="stats t-stats"><div><b>${buckets[0]}</b><span>practiced on 5–7 days</span></div><div><b>${buckets[1]}</b><span>on 1–4 days</span></div><div><b>${buckets[2]}</b><span>not this week</span></div></div>
      <section class="pcard t-sec"><div class="pc-h">Warm-up for the next class</div>
        <p class="muted" style="margin:2px 0 10px;font-size:.92rem">The words the group forgets most: still being learned, and forgotten at least once in the last three weeks.</p>
        ${words.length ? `<div class="hws">${words.map(wordRow).join("")}</div><p style="margin:12px 0 0"><button class="btn" id="tCopy" type="button">Copy the list</button> <span class="muted" id="tCopied" style="font-size:.9rem"></span></p>` : `<p>No hard words right now.</p>`}</section>
      ${forms.length ? `<section class="pcard t-sec"><div class="pc-h">Forms the group finds hard</div><div class="hws">${forms.map(formRow).join("")}</div></section>` : ""}
      <p class="muted" style="font-size:.88rem">Only students who signed in on the platform are counted. Updated ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} · <button class="linkbtn" id="tRefresh" type="button" style="min-height:0;padding:0">Refresh</button></p>`;
    $("#tRefresh").onclick = () => viewTeacher();
    paintQuestions(g, acct, true); paintNotes(g.id);
    const cp = $("#tCopy");
    if (cp) cp.onclick = async () => {
      const txt = words.map((h) => `${h.id.slice(2)} – ${(info.get(h.id) || {}).meaning || ""}`).join("\n");
      try { await navigator.clipboard.writeText(txt); $("#tCopied").textContent = "Copied."; } catch (e) { $("#tCopied").textContent = "Couldn’t copy here."; }
    };
  }
  addEventListener("sdauth", () => { if (/\/teacher(\?|$)/.test(location.hash)) viewTeacher(); });

  /* Mor's notes for a group, below the questions: points from the after-class reports that he may bring to the
     next class (data/notes.json, written by Claude; plain wording, safe to show on a shared screen).
     _word_ marks Pāḷi; a blank line starts a new paragraph.  Pages for groups that are not on the platform
     (the Pariyatti group) open at #/notes/<id>. */
  const noteHtml = (t) => esc(t).split(/\n\s*\n/).map((p) => `<p>${p.trim().replace(/ (\S+)$/, "\u00a0$1").replace(/_([^_]+)_/g, '<i lang="pi">$1</i>').replace(/\n/g, "<br>")}</p>`).join("");
  async function paintNotes(id) {
    const box = $("#tNotes"); if (!box) return;
    let list = [];
    try { list = ((await load("notes.json")).notes || {})[id] || []; } catch (e) { /* no notes file yet */ }
    if (!$("#tNotes")) return;
    const fmt = (d) => { try { return new Date(d + "T12:00:00").toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" }); } catch (e) { return d; } };
    const sorted = [...list].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    box.innerHTML = `<section class="pcard t-sec mq-qsec tn-sec"><div class="mq-qh"><div class="pc-h">Notes</div></div>
      ${sorted.length ? sorted.map((n) => `<article class="tn">
        <div class="tn-meta">${n.lesson ? `Lesson ${esc(String(n.lesson))} · ` : ""}${esc(fmt(n.date || ""))}</div>
        ${n.title ? `<h3 class="tn-t">${esc(n.title)}</h3>` : ""}<div class="tn-b">${noteHtml(n.text || "")}</div></article>`).join("")
        : `<p class="muted" style="margin:4px 0 0">No notes yet.</p>`}</section>`;
  }
  async function viewNotesPage(id) {
    header("", 0);
    let names = {};
    try { names = (await load("notes.json")).pages || {}; } catch (e) {}
    const name = names[id] || id;
    document.title = `Sutadhana · ${name}`;
    const top = `<div class="head"><h1 class="vh">${esc(name)}</h1><p class="sub" style="margin:0">Notes for the next classes.</p></div>`;
    $("#main").innerHTML = `${top}<p class="loading">Loading…</p>`;
    const acct = await acctReady();
    const me = acct && acct.user();
    if (!me) {
      $("#main").innerHTML = `${top}<div class="notice">Please sign in with your own account to see this page.</div>${acct ? `<p><button class="btn primary" id="tSign" type="button">Sign in</button></p>` : ""}`;
      if (acct) $("#tSign").onclick = () => acct.signIn();
      return;
    }
    if (!(acct.q && acct.q.isMor && acct.q.isMor())) { $("#main").innerHTML = `${top}<div class="notice">This page is only for the teacher.</div>`; return; }
    $("#main").innerHTML = `${top}<div id="tNotes"></div>`;
    paintNotes(id);
  }
  addEventListener("sdauth", () => { if (/^#\/notes\//.test(location.hash)) viewNotesPage(location.hash.split("/")[2]); });

  /* the students' questions, on top of Mor's page. The small circle at the top right hides the names
     (for sharing the screen in class); it has no words on it, so nothing on the shared screen says so. */
  const QUIET = "sdq:quiet";
  let tqAt = null;   // the group and account of the teacher page on screen, for repainting when new questions come in
  const tqBusy = () => [...document.querySelectorAll("#tQs textarea")].some((x) => x.value.trim() || x === document.activeElement);
  addEventListener("sdq", () => { if (tqAt && $("#tQs") && /\/teacher(\?|$)/.test(location.hash) && !tqBusy()) paintQuestions(tqAt.g, tqAt.acct); });
  // the whole box the question is about, from the text itself (the word asked about in bold), for context in class
  async function fillBoxes(box, qs) {
    for (const q of qs) {
      if (!q.text || q.p === "" || q.p == null) continue;
      const el = box.querySelector(`[data-box="${q.id}"]`); if (!el) continue;
      let t; try { t = await load(`library/${q.text}.json`); } catch (e) { continue; }
      const para = t.paras && t.paras[+q.p]; if (!para || !el.isConnected) continue;
      const hit = (x) => q.kind !== "passage" && x.length > 1 && q.k && x[1] === q.k;
      // as in the reader: verses keep their lines; in prose a new sentence starts a new line
      const verse = para.lines && Math.max(...para.t.map((x) => x[0]).join("").split("\n").map((l) => l.length)) <= 35;
      el.innerHTML = para.t.map((x, i) => {
        if (x.length < 2 && x[0].includes("\n")) {
          const before = x[0].slice(0, x[0].indexOf("\n")).trimEnd(), after = x[0].slice(x[0].lastIndexOf("\n") + 1).trimStart();
          const end = /[.?!;:—]["”’]*$/.test(before || (para.t[i - 1] || [""])[0]);
          return esc(before) + (verse || end ? "<br>" : " ") + esc(after);
        }
        return hit(x) ? `<b>${esc(x[0])}</b>` : esc(x[0]);
      }).join("").trim().replace(/(<br>\s*)+$/, "");
    }
  }
  async function paintQuestions(g, acct, fresh) {
    const box = $("#tQs"); if (!box || !acct.q) return;
    tqAt = { g, acct };
    if (!acct.q.loaded()) { box.innerHTML = `<section class="pcard t-sec mq-qsec"><div class="pc-h">Questions</div><p class="loading">Loading…</p></section>`; await acct.q.refresh(); }
    else if (fresh && acct.q.age() > 10000) acct.q.refresh();   // look for new questions each time the page opens; the "sdq" event repaints
    if (!$("#tQs")) return;
    let quiet = false; try { quiet = localStorage.getItem(QUIET) === "1"; } catch (e) {}
    const all = acct.q.all().filter((q) => q.group === g.id);
    const open = all.filter((q) => q.status === "open"), cls = all.filter((q) => q.status === "class");
    const done = all.filter((q) => q.status === "answered" || q.status === "classdone");
    const kinds = { word: "a word", passage: "a passage", card: "a review card" };
    const card = (q) => {
      const who = quiet ? "" : `<b class="mq-name" title="${esc(q.email || "")}">${esc(q.name || q.email || "A student")}</b><span aria-hidden="true">·</span>`;
      const acts = q.status === "open" ? `<textarea class="mq-ta" rows="2" placeholder="Your answer…" aria-label="Your answer" data-ta="${esc(q.id)}"></textarea>
          <div class="mq-acts"><button class="btn primary small" type="button" data-send="${esc(q.id)}">Send answer</button><button class="btn small" type="button" data-cls="${esc(q.id)}">We’ll talk about it in class</button></div>`
        : q.status === "class" ? `<div class="mq-tag">For class</div><div class="mq-acts"><button class="btn small" type="button" data-write="${esc(q.id)}">Write an answer instead</button><button class="btn small" type="button" data-cdone="${esc(q.id)}">Answered in class</button></div>`
        : q.answer ? `<div class="mq-ans"><div class="lbl">Your answer · ${qDate(q.answered || q.created)}</div><p>${esc(q.answer)}</p></div>`
        : `<div class="mq-tag">Answered in class</div>`;
      return `<article class="mq-t" data-q="${esc(q.id)}">
        <div class="mq-meta">${who}<span>${qDate(q.created)} · ${kinds[q.kind] || "a question"}</span></div>
        <div class="mq-tabout" lang="pi">${esc(q.about)}</div>
        ${q.line || (q.text && q.p !== "" && q.p != null) ? `<div class="mq-box" lang="pi" data-box="${esc(q.id)}">${q.kind === "passage" ? esc(q.line) : boldIn(q.line, q.about)}</div>` : ""}
        <div class="mq-wrow"><span class="mq-twhere">${esc(q.where || "")}</span>${q.link ? `<a class="mq-open" href="${esc(q.link)}" target="_blank" rel="noopener">Open in the text ↗</a>` : ""}</div>
        ${q.mine ? `<div class="mq-mine"><span class="lbl">Their translation</span>${esc(q.mine)}</div>` : ""}
        <p class="mq-tq">${esc(q.q)}</p>${acts}<p class="mq-err" role="status"></p>
        <button class="mq-x" type="button" data-x="${esc(q.id)}" aria-label="Delete this question" title="Delete">×</button></article>`;
    };
    const fail = acct.q.failed();
    const n = open.length;
    box.innerHTML = `<section class="pcard t-sec mq-qsec"><div class="mq-qh"><div class="pc-h">Questions${n ? ` <span class="mq-n">${n} new</span>` : ""}</div>
        <button class="mq-quiet${quiet ? " on" : ""}" id="tQuiet" type="button" aria-label="View" aria-pressed="${quiet}"></button></div>
      ${fail ? `<p class="muted">Questions can’t be read yet. ${fail.code === "permission-denied" ? "They show here once the new database rules are published." : "Please check the connection."}</p>`
        : !open.length && !cls.length ? `<p class="muted" style="margin:4px 0 0">No open questions.</p>` : ""}
      ${[...open, ...cls].map(card).join("")}
      ${done.length ? `<details class="mq-done"><summary>Answered · ${done.length}</summary>${done.map(card).join("")}</details>` : ""}</section>`;
    $("#tQuiet").onclick = () => { try { localStorage.setItem(QUIET, quiet ? "0" : "1"); } catch (e) {} paintQuestions(g, acct); };
    fillBoxes(box, all);
    const run = async (b, fn) => {
      const art = b.closest(".mq-t"); art.querySelectorAll("button,textarea").forEach((x) => x.disabled = true);
      try { await fn(); paintQuestions(g, acct); }
      catch (e) { art.querySelectorAll("button,textarea").forEach((x) => x.disabled = false); $(".mq-err", art).textContent = acct.q.err(e); }
    };
    box.querySelectorAll("[data-send]").forEach((b) => b.onclick = () => {
      const ta = box.querySelector(`[data-ta="${b.dataset.send}"]`), v = ta.value.trim();
      if (!v) { ta.focus(); return; }
      run(b, () => acct.q.answer(b.dataset.send, v));
    });
    box.querySelectorAll("[data-x]").forEach((b) => b.onclick = () => {
      const art = b.closest(".mq-t"); if ($(".mq-confirm", art)) return;
      b.hidden = true;
      const c = document.createElement("div"); c.className = "mq-confirm mq-tconfirm";
      c.innerHTML = `Delete this question? <button class="btn small" type="button">Delete</button> <button class="btn small" type="button">Keep</button>`;
      art.append(c);
      const [yes, no] = c.querySelectorAll("button");
      no.onclick = () => { c.remove(); b.hidden = false; b.focus(); };
      yes.onclick = () => run(yes, () => acct.q.del(b.dataset.x));
      no.focus();
    });
    box.querySelectorAll("[data-cls]").forEach((b) => b.onclick = () => run(b, () => acct.q.setStatus(b.dataset.cls, "class")));
    box.querySelectorAll("[data-cdone]").forEach((b) => b.onclick = () => run(b, () => acct.q.setStatus(b.dataset.cdone, "classdone")));
    box.querySelectorAll("[data-write]").forEach((b) => b.onclick = () => {
      const art = b.closest(".mq-t"), id = b.dataset.write;
      b.closest(".mq-acts").outerHTML = `<textarea class="mq-ta" rows="2" placeholder="Your answer…" aria-label="Your answer" data-ta="${esc(id)}"></textarea>
        <div class="mq-acts"><button class="btn primary small" type="button" data-send2="${esc(id)}">Send answer</button></div>`;
      const ta = $(`[data-ta="${id}"]`, art); ta.focus();
      $(`[data-send2="${id}"]`, art).onclick = (e) => { const v = ta.value.trim(); if (!v) { ta.focus(); return; } run(e.currentTarget, () => acct.q.answer(id, v)); };
    });
  }


  /* Saving the app to the home screen: a class page links its group's own manifest, so the saved
     app opens that class page (phones use the manifest's start address, not the page you're on). */
  function setManifest(gid) {
    const link = document.querySelector('link[rel="manifest"]');
    const href = gid ? `manifest-${gid}.webmanifest` : "manifest.webmanifest";
    if (link && link.getAttribute("href") !== href) link.setAttribute("href", href);
  }

  /* ---------------- router ---------------- */
  async function route() {
    closeSheet(); hidePop(); closeGrammar(); stopAudio();
    document.body.classList.toggle("wide", /\/(book)?grammar(\/|$)/.test(location.hash));
    // the saved app starts at "./?g=<group>" (see tools/build_manifests.py): open that group's page
    const startGroup = new URLSearchParams(location.search).get("g");
    if (startGroup && /^[a-z0-9-]+$/.test(startGroup)) {
      const h = location.hash.replace(/^#\/?/, "");
      history.replaceState(null, "", location.pathname + "#/" + (h || startGroup));
    }
    const [path, query] = location.hash.replace(/^#\/?/, "").split("?");
    const parts = path.split("/").filter(Boolean);
    const q = new URLSearchParams(query || "");
    try {
      const idx = await load("groups/index.json");
      state.dataVersion = idx.version || "";
      if (!GRAMMAR_IDS) { try { const gs = (await load("grammar/index.json")).sections; GRAMMAR_IDS = new Set(gs.map((x) => x.id)); gs.forEach((x) => { GRAMMAR_TITLES[x.id] = x.title; }); } catch (e) { GRAMMAR_IDS = new Set(); } }
      // Mor's notes for a group that is not on the platform (#/notes/pariyatti)
      if (parts[0] === "notes" && /^[a-z0-9-]+$/.test(parts[1] || "")) { setManifest(null); await openGroup(); await viewNotesPage(parts[1]); footer(); return; }
      // no group in the address: the open page (#/, #/library, #/review …)
      const isGroup = parts.length && idx.groups.some((x) => x.id === parts[0]);
      if (!isGroup && parts.length && !OPEN_VIEWS.has(parts[0])) { setManifest(null); await openGroup(); await viewHome(idx, true); footer(); return; }
      if (!isGroup) parts.unshift(OPEN);
      const gid = parts[0];
      if (gid === OPEN && !parts[1]) { setManifest(null); await openGroup(); await viewHome(idx); footer(); $("#main").focus({ preventScroll: true }); return; }
      setManifest(gid === OPEN ? null : gid);
      if (gid === OPEN) await openGroup();
      else { await getGroup(gid); store.set("sd:lastGroup", gid); }
      document.title = "Sutadhana · Pāḷi course";
      const v = parts[1];
      if (gid === OPEN && !OPEN_VIEWS.has(v)) { location.replace("#/"); return; }
      if (!v) await viewGroup();
      else if (v === "lesson") await viewLesson(parts[2]);
      else if (v === "read") await viewReader(parts[2], q.get("lesson"), q.get("g"), q.get("at"));
      else if (v === "review") { if (q.get("lesson")) await viewReview(q.get("lesson"), q.get("key") === "1"); else if (q.get("all")) await viewReview(""); else await viewReviewHome(); }
      else if (v === "teacher") await viewTeacher();
      else if (v === "grammar") await viewGrammar(parts[2]);
      else if (v === "bookgrammar") await viewBookGrammar(parts[2], parts[3]);
      else if (v === "library") await viewLibrary(q.get("tab"));
      else if (v === "more") await viewMore();
      else if (v === "glossary") await viewGlossary(parts[2], q.get("print") === "1");
      else if (v === "dana-options" && PREVIEW) await viewDanaOptions();
      else await viewGroup();
      if (v !== "review") session = null;
      footer();
      if (!/read|grammar/.test(v || "")) window.scrollTo(0, 0);
      if (v === "library") {   // back from a text: return to the same place in the list
        try { const ls = JSON.parse(sessionStorage.getItem("sd:libscroll") || "null"); sessionStorage.removeItem("sd:libscroll"); if (ls && ls.h === location.hash) window.scrollTo(0, ls.y); } catch (e) {}
      }
      else if (v === "read") { window.scrollTo(0, 0); const bx = q.get("at") != null && $("#box" + q.get("at")); if (bx) setTimeout(() => { bx.scrollIntoView({ block: "center", behavior: "smooth" }); bx.classList.add("flash"); }, 250); }
      $("#main").focus({ preventScroll: true });
    } catch (e) {
      console.error(e);
      $("#main").innerHTML = `<div class="notice">Something didn’t load. Please check your connection and reload the page.</div>`;
    }
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { if (closeGrammar()) return; if (!$("#sheet").hidden) closeSheet(); hidePop(); }
  });
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-gram], a[data-case]");
    if (a && a.closest("#sheet, .qcard, #gmodal") && a.dataset.case) { e.preventDefault(); openCase(a.dataset); return; }
    if (a && a.closest("#sheet, .qcard, #gmodal")) { e.preventDefault(); openGrammar(a.dataset.gram, a.dataset.focus); return; }
    if (e.target.closest("a[data-full]")) { closeGrammar(); closeSheet(); return; }
    if (e.target.id === "gmodal" || e.target.closest("#gmClose")) closeGrammar();
  });
  document.addEventListener("click", (e) => {
    const demo = e.target.closest("button.demo");
    if (demo) { e.stopPropagation(); togglePop(demo); return; }
    const gw = e.target.closest(".gw");   // practice sentences in the grammar guide: the word's meaning
    if (gw) { e.stopPropagation(); gwPtr = { x: e.clientX, y: e.clientY, real: e.detail > 0 }; togglePop(gw); return; }
    if (!e.target.closest(".nmark") && !e.target.closest("#pop") && !e.target.closest(".timebtn")) hidePop();
  });
  document.addEventListener("click", (e) => {
    if (e.target.closest("#tourBtn, .tour-open")) openTour();
    if (e.target.closest("#rvVidBtn")) openReviewVideo();
    if (e.target.closest(".remind-open")) openReminder();
    const bg = e.target.closest("[data-bookg]"); if (bg) openBookGrammar(bg.dataset.bookg);
  });

  /* phones only: a small button to save the app to the home screen, with instructions */
  {
    const ua = navigator.userAgent;
    const isIOS = /iPhone|iPod/.test(ua) || (/iPad|Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    const isAndroid = /Android/.test(ua);
    const isPhone = (isIOS || isAndroid || /Mobi/.test(ua)) && matchMedia("(pointer:coarse)").matches;
    const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    let dismissed = false; try { dismissed = localStorage.getItem("sd:a2hs") === "no"; } catch (e) {}
    let deferred = null;
    addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; });
    if (isPhone && !installed && !dismissed) {
      const bar = document.createElement("div");
      bar.className = "a2hs";
      bar.innerHTML = `<button class="a2hs-go" type="button"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M12 7v7M8.5 10.5 12 14l3.5-3.5"/></svg>Save this app to your home screen</button><button class="a2hs-x" type="button" aria-label="Hide">×</button>`;
      document.body.appendChild(bar);
      document.body.classList.add("has-a2hs");
      bar.querySelector(".a2hs-x").onclick = () => {
        bar.remove(); document.body.classList.remove("has-a2hs");
        try { localStorage.setItem("sd:a2hs", "no"); } catch (e) {}
      };
      bar.querySelector(".a2hs-go").onclick = () => {
        const shareIc = `<svg class="ic" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-label="Share"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>`;
        const dots = `<b class="ic" aria-label="menu">⋮</b>`;
        const moreIc = `<span class="ic-more" aria-label="three dots">•••</span>`;
        const ios = `<section class="a2-sec"><h3>iPhone</h3><ol>
            <li>Open this page in <b>Safari</b>.</li>
            <li>Tap the <b>Share</b> button ${shareIc}.<div class="a2-tip">Don’t see it? Tap the ${moreIc} button next to the web address first, then tap <b>Share</b>.</div></li>
            <li>Scroll down and tap <b>Add to Home Screen</b>.</li>
            <li>Tap <b>Add</b>, at the top right.</li></ol></section>`;
        const and = `<section class="a2-sec"><h3>Android</h3>
            ${deferred ? `<button class="btn primary" id="a2Install" type="button" style="margin:2px 0 10px">Add it now</button><p class="muted" style="margin:0 0 6px">Or do it yourself:</p>` : ""}<ol>
            <li>Open this page in <b>Chrome</b>.</li>
            <li>Tap the menu ${dots} at the top right.</li>
            <li>Tap <b>Add to Home screen</b> (on some phones: <b>Install app</b>).</li>
            <li>Tap <b>Add</b> (or <b>Install</b>).</li></ol></section>`;
        $("#gmBody").innerHTML = `<div class="eyebrow">On your phone</div><h2 id="gmTitle">Save the app to your home screen</h2>
          <p style="margin:0 0 12px">Then it opens like any other app, with its own icon.</p>
          <div class="a2-grid">${isAndroid ? and + ios : ios + and}</div>`;
        const m = $("#gmodal");
        m.hidden = false; document.body.classList.add("modal-open");
        requestAnimationFrame(() => m.classList.add("show"));
        const ib = $("#a2Install");
        if (ib) ib.onclick = async () => { deferred.prompt(); try { await deferred.userChoice; } catch (e) {} deferred = null; closeGrammar(); };
      };
    }
  }
  // word panel: a tap anywhere outside it closes it (a tap on another word just switches)
  document.addEventListener("click", (e) => {
    if ($("#sheet").hidden) return;
    if (teacherClicks() && !getSelection().isCollapsed) return;   // Mor marking part of a word keeps the panel
    if (!e.target.isConnected || e.target.closest("#sheet, .w, #gmodal, .gmodal, #pop, .nmark, .mq-boxask, #askCard")) return;
    closeSheet();
  });
  // ...and on touch screens it can be dragged down
  {
    const sh = $("#sheet");
    let y0 = null, dy = 0;
    sh.addEventListener("touchstart", (e) => {
      if (sh.scrollTop > 0 && !e.target.closest(".grab, .s-head")) { y0 = null; return; }
      y0 = e.touches[0].clientY; dy = 0; sh.style.transition = "none";
    }, { passive: true });
    sh.addEventListener("touchmove", (e) => {
      if (y0 === null) return;
      dy = e.touches[0].clientY - y0;
      if (dy > 0) { sh.style.transform = `translateY(${dy}px)`; if (e.cancelable) e.preventDefault(); }
    }, { passive: false });
    sh.addEventListener("touchend", () => {
      if (y0 === null) return;
      sh.style.transition = "";
      if (dy > 70) {
        sh.style.transform = "translateY(100%)";
        setTimeout(() => { closeSheet(); sh.style.transform = ""; }, 200);
      } else sh.style.transform = "";
      y0 = null;
    });
  }
  addEventListener("hashchange", route);
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    navigator.serviceWorker.register("sw.js").then(() => navigator.serviceWorker.ready).then(async () => {
      try {   // keep every text available offline
        const lib = await load("library/index.json");
        const want = ["groups/index.json", "library/index.json", "library/concordance.json", "library/freq.json", "grammar/index.json", "grammar/book.json",
          ...lib.map((x) => `library/${x.id}.json`)];
        if (state.gid && state.gid !== OPEN) want.push(`groups/${state.gid}.json`);
        // what this page read before the offline script was ready was never saved: fetch those files once more, through it
        await Promise.all(want.map(async (p) => {
          if (await caches.match(`data/${p}`, { ignoreSearch: true })) return load(p);
          return fetch(`data/${p}?v=${VERSION}-${state.dataVersion || ""}`, { cache: "no-cache" });
        }));
      } catch (e) { /* offline or blocked: fine */ }
    }).catch(() => {});
  }
  /* ---------------- automatic updates ----------------
     An open tab or installed app never reloads by itself, so it would keep showing an old
     version.  We look at version.json (re-stamped with every change to the site) and
     index.html when the platform is opened or returned to, and every 30 minutes while it
     stays open.  When they differ from what this page started with, the page reloads at a
     quiet moment: never while someone is typing, listening, reading a word panel or in the
     middle of a review.  Scroll position is kept. */
  const updater = (function () {
    const EVERY = 30 * 60000, MIN_GAP = 60000, IDLE = 30000, AWAY = 2 * 60000, GUARD = 3 * 60000;
    let base = null, pending = false, checking = false, applying = false, lastCheck = 0, lastAct = Date.now(), hiddenAt = 0;
    const ss = {
      get(k) { try { return JSON.parse(sessionStorage.getItem(k) || "null"); } catch (e) { return null; } },
      set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
      del(k) { try { sessionStorage.removeItem(k); } catch (e) {} },
    };
    async function signature() {
      const get = (u) => fetch(u, { cache: "no-store" }).then((r) => (r.ok ? r.text() : ""));
      const [v, page] = await Promise.all([get("version.json"), get("index.html")]);
      if (!page) throw new Error("no page");
      return v.trim() + "\n" + page.trim();
    }
    async function check(force) {
      if (checking || pending || navigator.onLine === false) return;
      if (!force && Date.now() - lastCheck < MIN_GAP) return;
      checking = true; lastCheck = Date.now();
      try {
        const sig = await signature();
        if (base === null) base = sig;
        else if (sig !== base) { pending = true; tryApply(); }
      } catch (e) { /* offline or blocked: try again later */ }
      checking = false;
    }
    const midReview = () => !!(session && session.queue && session.queue.length && (session.done > 0 || session.shown));
    function busy() {
      const a = document.activeElement;
      if (a && a.matches && a.matches("input, textarea, select, [contenteditable]")) return true;
      if (document.querySelector(".sheet:not([hidden]), .gmodal:not([hidden]), dialog[open]")) return true;
      if (state.audio && !state.audio.paused) return true;
      if ([...document.querySelectorAll("audio, video")].some((m) => !m.paused && !m.ended)) return true;
      return midReview();
    }
    function tryApply(switching) {
      if (!pending || applying || navigator.onLine === false) return;
      if (Date.now() - (ss.get("sd:updAt") || 0) < GUARD) return;   // never reload twice in a row
      if (switching) return apply(false);                           // moving to another screen anyway
      if (document.hidden) { if (!midReview() || Date.now() - hiddenAt > AWAY) apply(true); return; }
      if (!busy() && Date.now() - lastAct >= IDLE) apply(true);
    }
    async function apply(keepScroll) {
      applying = true;
      ss.set("sd:updAt", Date.now());
      if (keepScroll) ss.set("sd:updScroll", { h: location.hash, y: scrollY });
      try {   // fetch the new files past the browser's own cache, so the reload really shows them
        const page = await fetch("index.html", { cache: "reload" }).then((r) => r.text());
        const files = [...page.matchAll(/(?:src|href)="((?:js|css)\/[^"]+)"/g)].map((m) => m[1]);
        await Promise.race([
          Promise.all(files.map((u) => fetch(u, { cache: "reload" }).catch(() => {}))),
          new Promise((r) => setTimeout(r, 8000)),
        ]);
      } catch (e) { /* the reload will fetch them */ }
      location.reload();
    }
    function restoreScroll() {
      const sc = ss.get("sd:updScroll"); ss.del("sd:updScroll");
      if (sc && sc.h === location.hash && sc.y > 0) window.scrollTo(0, sc.y);
    }
    const act = () => { lastAct = Date.now(); };
    ["pointerdown", "keydown", "wheel", "touchstart", "mousemove", "scroll"].forEach((ev) => addEventListener(ev, act, { passive: true, capture: true }));
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) { hiddenAt = Date.now(); tryApply(); }
      else if (pending && hiddenAt && Date.now() - hiddenAt > AWAY) {   // back after a while: a good moment, even mid-review (answers are saved)
        const a = document.activeElement, typing = a && a.matches && a.matches("input, textarea, [contenteditable]");
        if (!typing && !applying && Date.now() - (ss.get("sd:updAt") || 0) >= GUARD) apply(true);
      }
      else check();
    });
    addEventListener("focus", () => check());
    addEventListener("online", () => check(true));
    addEventListener("pageshow", (e) => { if (e.persisted) check(true); });
    addEventListener("hashchange", () => tryApply(true), true);
    setInterval(() => check(true), EVERY);
    setInterval(() => tryApply(), 10000);
    check(true);
    return { restoreScroll };
  })();
  // Pull down to refresh, for the installed app (it has no browser reload button)
  (function pullToRefresh() {
    const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone || /[?&]ptr=1/.test(location.search);
    if (!standalone || !("ontouchstart" in window)) return;
    document.documentElement.classList.add("ptr-on");
    const ind = document.createElement("div");
    ind.className = "ptr"; ind.setAttribute("aria-hidden", "true");
    ind.innerHTML = '<span class="ptr-ring"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/></svg></span><span class="ptr-txt">Pull to refresh</span>';
    document.body.appendChild(ind);
    const LIMIT = 80;
    let y0 = null, dy = 0, busy = false;
    const blocked = (el) => {
      for (; el && el !== document.body; el = el.parentElement) {
        if (el.scrollTop > 0) return true;
        if (el.matches && el.matches(".sheet, .gmodal, dialog, input, textarea, [contenteditable]")) return true;
      }
      return false;
    };
    addEventListener("touchstart", (e) => {
      if (busy || e.touches.length !== 1 || scrollY > 0 || blocked(e.target)) { y0 = null; return; }
      y0 = e.touches[0].clientY; dy = 0;
    }, { passive: true });
    addEventListener("touchmove", (e) => {
      if (y0 === null) return;
      dy = e.touches[0].clientY - y0;
      if (dy <= 0 || scrollY > 0) { ind.style.transform = ""; ind.classList.remove("show", "ready"); return; }
      const d = Math.min(dy * 0.5, LIMIT + 20);
      ind.classList.add("show");
      ind.classList.toggle("ready", dy * 0.5 >= LIMIT);
      ind.querySelector(".ptr-txt").textContent = dy * 0.5 >= LIMIT ? "Release to refresh" : "Pull to refresh";
      ind.style.transform = `translate(-50%, ${d}px)`;
      ind.querySelector("svg").style.transform = `rotate(${d * 3}deg)`;
    }, { passive: true });
    addEventListener("touchend", () => {
      if (y0 === null) return;
      y0 = null;
      if (dy * 0.5 >= LIMIT) {
        busy = true;
        ind.classList.add("busy");
        ind.querySelector(".ptr-txt").textContent = "Refreshing…";
        ind.style.transform = `translate(-50%, ${LIMIT}px)`;
        setTimeout(() => location.reload(), 150);
      } else { ind.style.transform = ""; ind.classList.remove("show", "ready"); }
    }, { passive: true });
  })();
  /* No word alone on a line of Pāḷi, on any screen or text size (Mor, Dec 2026). The last two words
     of each line are already kept together when the page is drawn; this also catches a word left
     alone in the middle of a line (e.g. "viharati" when the long words after it go down a line):
     it is joined to the word before it, and the check runs again whenever the width or the text
     size changes. */
  (function noLoneWords() {
    const restore = (el) => { (el._glued || []).forEach(([n, s]) => { n.data = s; }); el._glued = []; };
    function fix(el) {
      restore(el);
      const ws = [...el.querySelectorAll(".w")], tried = new Set(), full = el.clientWidth * 0.6;
      // the text between two words, if the line may break there (null where a line of the text starts)
      const between = (a, b) => {
        const r = document.createRange();
        r.setStartAfter(a); r.setEndBefore(b);
        if (r.cloneContents().querySelector("br") || r.toString().includes("\n")) return null;
        const nodes = [], tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = tw.nextNode(); n; n = tw.nextNode()) if (r.intersectsNode(n) && !a.contains(n) && !b.contains(n) && / /.test(n.data)) nodes.push(n);
        return nodes.length ? nodes : null;
      };
      // keep two words together, unless they would not fit on one line
      const top = (w) => { const r = w.getClientRects(); return r.length === 1 ? Math.round(r[0].top) : NaN; };
      const glue = (nodes, a, b) => {
        const over = Math.max(el.scrollWidth, el.clientWidth), was = nodes.map((n) => [n, n.data]);
        nodes.forEach((n) => { n.data = n.data.replace(/ /g, "\u00a0"); });
        if (top(a) !== top(b) || el.scrollWidth > over + 1) { was.forEach(([n, s]) => { n.data = s; }); return false; }
        el._glued.push(...was); return true;
      };
      for (let round = 0; round < 60; round++) {
        const tops = ws.map((w) => { const r = w.getClientRects(); return r.length === 1 ? Math.round(r[0].top) : null; });
        let changed = false;
        for (let i = 0; i < ws.length && !changed; i++) {
          if (tried.has(i) || tops[i] == null) continue;
          if ((i > 0 && tops[i - 1] === tops[i]) || (i + 1 < ws.length && tops[i + 1] === tops[i])) continue;   // not alone
          if (ws[i].getBoundingClientRect().width > full) continue;       // a long compound fills its line by itself
          tried.add(i);
          const back = i > 0 && between(ws[i - 1], ws[i]);
          if (back && glue(back, ws[i - 1], ws[i])) { changed = true; break; }
          const fwd = i + 1 < ws.length && between(ws[i], ws[i + 1]);
          if (fwd && glue(fwd, ws[i], ws[i + 1])) changed = true;
        }
        if (!changed) break;
      }
    }
    const ro = new ResizeObserver((entries) => entries.forEach(({ target: el }) => {
      const key = el.clientWidth + ":" + getComputedStyle(el).fontSize;
      if (el._nlw === key) return;
      el._nlw = key; fix(el);
    }));
    const watch = () => document.querySelectorAll(".pali").forEach((el) => { if (!el._nlwObs) { el._nlwObs = 1; ro.observe(el); } });
    new MutationObserver(watch).observe(document.body, { childList: true, subtree: true });
    watch();
    if (document.fonts) document.fonts.ready.then(() => document.querySelectorAll(".pali").forEach((el) => { el._nlw = ""; fix(el); }));
  })();
  route().then(updater.restoreScroll, () => {});
})();
