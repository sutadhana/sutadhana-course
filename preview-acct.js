// TEMPORARY preview with sample questions (no account, no database). Removed after the screenshots.
(function () {
  const now = Date.now(), H = 3600000;
  const qs = [
    { id: "s1", uid: "a", name: "Dana Levi", email: "dana@example.com", group: "oc3", kind: "word", about: "Mahānāmo",
      line: "atha kho Mahānāmo Sakko yena bhagavā ten’upasaṅkami;", where: "Mahānāma sutta · Box 1",
      link: "#/oc3/read/ws1-sn55-37?at=0", mine: "", q: "Is Mahānāma his real name or a title?", created: now - 2 * H, status: "open",
      text: "ws1-sn55-37", p: 0, k: "mahānāmo" },
    { id: "s2", uid: "b", name: "James Carter", email: "james@example.com", group: "oc3", kind: "passage", about: "Box 2",
      line: "", where: "Mahānāma sutta · Lesson 22", link: "#/oc3/read/ws1-sn55-37?lesson=22&at=1",
      mine: "Having approached and greeted the Blessed One, he sat down to one side. Sitting there, Mahānāma the Sakyan said this to the Blessed One:",
      q: "Why are there three -tvā forms in a row here? Do they all happen before nisīdi?", created: now - 5 * H, status: "open",
      text: "ws1-sn55-37", p: 1, k: "" },
    { id: "s3", uid: "c", name: "Noa Ben-David", email: "noa@example.com", group: "oc3", kind: "card", about: "dhammaṃ",
      line: "buddhaṃ saraṇaṃ gacchāmi, dhammaṃ saraṇaṃ gacchāmi, saṅghaṃ saraṇaṃ gacchāmi.", where: "Review card · form · Khp 1",
      link: "#/oc3/read/ncrp-1-1-1?at=0", mine: "", q: "How do I know it’s accusative and not nominative neuter?", created: now - 26 * H, status: "open",
      text: "ncrp-1-1-1", p: 0, k: "dhammaṃ" },
  ];
  const q = { loaded: () => true, age: () => 0, all: () => qs, mine: () => [], failed: () => null, tried: () => true,
    refresh: async () => {}, isMor: () => true, err: () => "", answer: async () => {}, setStatus: async () => {}, del: async () => {}, ask: async () => {} };
  window.sdAcct = { ready: Promise.resolve(), user: () => ({ uid: "teacher", email: "" }), signIn() {}, readAll: async () => [], q };
})();
