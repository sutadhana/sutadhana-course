"""Corrections to the built library texts (data/library/<id>.json), from the full review of
December 2026: case and gender choices, labels, contexts, notes, punctuation, spelling.

Run it on its own (python3 tools/corrections.py) to correct the JSON files in place, or let
build_library.py call apply(d) on every text it builds, so a rebuild keeps the corrections.
Every step is safe to run twice."""
import glob, json, os, re, sys

sys.path.insert(0, os.path.dirname(__file__))
import sense_fixes, spelling, boxes, review_fixes  # noqa: E402
from corrections_lib import (para_text, set_para, replace_text, add_word, edit_word,  # noqa: E402
                             edit_part)

LIB = os.path.join(os.path.dirname(__file__), "..", "data", "library")

# ---------------------------------------------------------------- small helpers

def W(d, key):
    return d["words"].get(key)


GENDERS = ("masculine", "feminine", "neuter")


def case(d, key, part):
    """Keep the word class (before ' · '), replace what follows; keep the gender if the new
    part names none (adjectives, pronouns and participles carry it after the dot)."""
    w = d["words"][key]
    head, _, old = w["label"].partition(" · ")
    if not any(g in part for g in GENDERS):
        g = next((g for g in GENDERS if old.startswith(g)), None)
        if g:
            part = g + " " + part
    w["label"] = head + " · " + part


def pos(d, key, prefix, g=None):
    w = d["words"][key]
    rest = w["label"].split(" · ", 1)
    w["label"] = prefix + (" · " + rest[1] if len(rest) > 1 else "")
    if g:
        w["pos"] = g


TI = {"form": "ti", "lemma": "ti", "dpdId": "30431", "pos": "ind", "construction": "iti > ti", "label": "indeclinable",
      "q": "ti", "ctx": "(closes the quotation)", "note": "Short form of iti.", "parse": False}


def import_word(d, src_id, key):
    if key in d["words"]:
        return
    with open(os.path.join(LIB, src_id + ".json"), encoding="utf-8") as f:
        d["words"][key] = json.load(f)["words"][key]


def nyca(d, form_m, ca="ca"):
    """Xṃ ca -> Xñ ca (house style, as rāgañ ca dosañ ca), with its own word entry."""
    form_n = form_m[:-1] + "ñ"
    hit = False
    for pi, p in enumerate(d["paras"]):
        s = para_text(p)
        pat = re.compile(r"(?<![^\W\d_])" + re.escape(form_m) + r"(?= " + ca + r"\b)", re.I)
        if pat.search(s):
            s2 = pat.sub(lambda m: m.group(0)[:-1] + "ñ", s)
            if form_n not in d["words"]:
                base = form_m.lower()
                w = add_word(d, form_n, base)
                old = w.get("note")
                bare_m, bare_n = form_m.replace("-", ""), form_n.replace("-", "")
                w["note"] = f"{form_m} is written {form_n} before {ca}." + (" " + old if old else "")
            set_para(d, pi, s2)
            hit = True
    return hit


def split_ti(d, pi, key):
    """…X’ti at the close of a quotation -> …X’”ti (house style: the closing quote mark stands
    between the word and ti). The word X’ is built from the first part of the sandhi entry."""
    w = d["words"][key]
    disp = key[:-2]                          # "hotī’ti" -> "hotī’"
    p0 = w["parts"][0]
    if disp not in d["words"]:
        nw = {"form": disp, "lemma": p0.get("lemma", p0["form"]), "label": p0["label"],
              "q": p0.get("lemma", p0["form"]), "ctx": w.get("ctx", p0.get("meaning", "")),
              "note": "The final vowel is lengthened and the apostrophe joins it to ti (iti), "
                      "which closes the quotation.", "parse": True}
        for k in ("dpdId", "dpd", "para", "role"):
            if k in p0:
                nw[k] = p0[k]
        if "role" in w:
            nw["role"] = w["role"]
        g = {"verb": "pr", "adjective": "adj", "masculine": "masc", "neuter": "nt", "feminine": "fem"}
        nw["pos"] = next((v for k, v in g.items() if p0["label"].startswith(k)), "ind")
        if "lemma" not in p0:
            nw.pop("q")
        d["words"][disp] = nw
    d["words"].setdefault("ti", dict(TI))
    s = para_text(d["paras"][pi])
    i = s.lower().rfind(key)
    j = i + len(key)
    s = s[:i] + s[i:j - 2] + "”" + s[j - 2:j] + s[j:]
    s = s.replace("’ti”", "’”ti").replace("”ti.”", "”ti.")
    set_para(d, pi, s)


def en(d, pi, old, new):
    p = d["paras"][pi]
    if old not in p["en"]:
        if new in p["en"]:
            return
        raise SystemExit(f"{d['id']} P{pi}: English not found: {old!r}")
    p["en"] = p["en"].replace(old, new)


def txt(d, old, new, para=None):
    """Like replace_text, but safe to run twice."""
    for pi, p in enumerate(d["paras"]):
        if (para is None or pi == para) and old in para_text(p):
            return replace_text(d, old, new, para)
    if not any(new in para_text(p) for p in d["paras"]):
        raise SystemExit(f"{d['id']}: text not found: {old!r}")


NOM_ACC = "Object of {o}; subject of {s}. The form is the same."

# ---------------------------------------------------------------- per text

def ncrp(d):
    i = d["id"]
    if i == "ncrp-1-1-1":
        txt(d, "Buddhaṃ saraṇaṃ", "buddhaṃ saraṇaṃ", 0)
    if i == "ncrp-6-1-3":
        txt(d, "‘Buddho’ti", "‘buddho’ti", 3)
    if i == "ncrp-1-1-2":
        if "saṃvattati" not in d["words"]:
            p0 = d["words"]["saṃvattatī’ti"]["parts"][0]
            d["words"]["saṃvattati"] = {"form": "saṃvattati", "lemma": "saṃvattati", "dpdId": p0["dpdId"],
                                        "pos": "pr", "label": p0["label"], "q": "saṃvattati",
                                        "ctx": "leads (to)", "role": "verb", "dpd": p0["dpd"], "parse": True}
        txt(d, "asaṃvutaṃ, mahato anatthāya saṃvattatī’ti, yathayidaṃ",
            "asaṃvutaṃ mahato anatthāya saṃvattati, yathayidaṃ", 8)
        txt(d, "arakkhitaṃ asaṃvutaṃ mahato", "arakkhitaṃ, asaṃvutaṃ mahato", 8)
        edit_word(d, "yaṃ", note="The relative pronoun is the subject of saṃvattati in its own clause. "
                  "It is neuter although dhamma is masculine: it stands for a general “thing”, and the "
                  "thing turns out to be cittaṃ (neuter).")
    if i == "ncrp-1-2-2":
        edit_word(d, "yaṃ", note="The relative pronoun is the subject of tiṭṭhati in its own clause. "
                  "It stays neuter even where it refers to a masculine word (eka-saddaṃ, eka-gandhaṃ, "
                  "eka-rasaṃ): the neuter yaṃ stands for a general “which (thing)”.")
    if i == "ncrp-2-1-2":
        for k, x in (("imehi", "with these"), ("katamehi", "with which?")):
            case(d, k, "masculine or neuter instrumental plural")
            edit_word(d, k, note="Neuter with aṅgehi, masculine with dhammehi: both genders have this form.")
        edit_word(d, "tīhi", label="cardinal number · instrumental plural")
    if i == "ncrp-3-1-2":
        edit_word(d, "luddho", label="past participle · masculine nominative singular", pos="pp")
        edit_word(d, "taṃ", label="pronoun · neuter accusative singular")
    if i == "ncrp-3-2-1":
        edit_word(d, "aluddho", label="past participle · masculine nominative singular", pos="pp")
    if i == "ncrp-3-1-3":
        nyca(d, "akusalaṃ")
        nyca(d, "kusalaṃ")
        for k in ("kusalaṃ", "kusalañ"):
            if k in d["words"]:
                edit_word(d, k, label="neuter noun · nominative or accusative singular", pos="nt")
        edit_word(d, "ca", note="With conditions, ca can mean “if”: akusalañ ca h’idaṃ … saṃvatteyya, "
                  "“if this unwholesome … were to lead …”.")
    if i == "ncrp-3-2-2":
        for pi, p in enumerate(d["paras"]):
            for k in ("hotī’ti", "saṃvattatī’ti"):
                if para_text(p).endswith(k + ".”"):
                    split_ti(d, pi, k)
    if i == "ncrp-3-2-4":
        edit_word(d, "vijānana-lakkhaṇaṃ", label="adjective · neuter nominative singular", pos="adj")
    if i == "ncrp-4-1-1":
        nyca(d, "jāta-rūpaṃ")
    if i == "ncrp-4-1-2":
        for k in ("dibbassa", "mānusassa"):
            case(d, k, "neuter or masculine genitive singular")
            edit_word(d, k, note="It describes neuter words (āyussa, sukhassa) and masculine ones "
                      "(vaṇṇassa, yasassa): the genitive singular is the same in both genders.")
    if i == "ncrp-4-2-1":
        edit_word(d, "katamā", label="pronoun · feminine nominative singular or plural",
                  note="katamā dve? “which two?”: here plural, with parisā understood.")
        edit_word(d, "dvinnaṃ", label="cardinal number · genitive plural")
        edit_word(d, "dve", label="cardinal number · nominative plural")
    if i == "ncrp-4-2-2":
        edit_word(d, "selo", label="masculine noun · nominative singular", pos="masc")
        edit_part(d, "jāla-mutto’va", 0, label="adjective · masculine nominative singular")
    if i == "ncrp-4-2-3":
        for k in ("gihi-sukhaṃ", "pabbajita-sukhaṃ", "kāma-sukhaṃ", "nekkhamma-sukhaṃ", "upadhi-sukhaṃ",
                  "nirupadhi-sukhaṃ", "sāsava-sukhaṃ", "anāsava-sukhaṃ", "sāmisaṃ", "nirāmisaṃ",
                  "ariya-sukhaṃ", "anariya-sukhaṃ", "kāyikaṃ", "cetasikaṃ"):
            nyca(d, k)
    if i == "ncrp-5-1-2":
        edit_word(d, "koci", ctx="anyone")
        for pi in (8, 9):
            s = para_text(d["paras"][pi])
            if not s.endswith("."):
                set_para(d, pi, s + ".")
        txt(d, "taṃ ahaṃ brūmi", "tamahaṃ brūmi", 9)
    if i == "ncrp-5-1-3":
        edit_word(d, "maghavā", label="masculine noun · nominative singular", pos="masc")
        edit_word(d, "vaṇṇavantaṃ", ctx="colorful", note="A -vant adjective, “having color” (Grammar V).")
    if i == "ncrp-5-1-4":
        nyca(d, "bāhusaccaṃ")
        nyca(d, "ñātakānaṃ")
    if i in ("ncrp-5-2-2", "ncrp-5-2-4"):
        edit_word(d, "taṃ", label="pronoun · neuter accusative singular",
                  note="Taṃ kiṃ maññasi/maññatha: “What do you think of that?”")
    if i == "ncrp-6-1-2":
        nyca(d, "ninnaṃ")
    if i == "ncrp-6-1-4":
        for pi in (1, 2, 3):
            s = para_text(d["paras"][pi])
            if s.endswith("’ti.") and not s.endswith("’”ti."):
                key = [t[1] for t in d["paras"][pi]["t"] if len(t) > 1][-1]
                split_ti(d, pi, key)
        en(d, 0, "“Monks,", "“Bhikkhus,")
        en(d, 0, "These, monks,", "These, bhikkhus,")
        edit_word(d, "bahu-jana-hitāya", label="neuter noun · dative singular", pos="nt")
    if i == "ncrp-6-1-5":
        s = para_text(d["paras"][2])
        if not s.endswith("."):
            set_para(d, 2, s + ".")
    if i == "ncrp-6-2-1":
        edit_word(d, "accāraddha-vīriyaṃ", label="neuter noun · nominative singular", pos="nt")
        nyca(d, "indriyānaṃ")
    if i == "ncrp-6-2-2":
        edit_word(d, "citta-ppakopano", label="adjective · masculine nominative singular", pos="adj",
                  ctx="disturbing the mind")
        edit_word(d, "vāco", label="masculine noun · nominative singular", pos="masc")
        edit_word(d, "dīpaṃ", label="neuter noun · nominative singular", pos="nt",
                  note="dīpa is masculine, but here it is neuter, agreeing with kiñcanaṃ.")
        edit_word(d, "gāravo", ctx="respect")
    if i == "ncrp-6-2-5":
        edit_part(d, "abhivaḍḍhaṃ’va", 0, label="adjective · neuter nominative singular",
                  meaning="grown; flourishing (describes bīraṇaṃ)")
    if i == "ncrp-7-1-1":
        for pi in (2, 4, 6):
            s = para_text(d["paras"][pi])
            if "’”ti.\n“evaṃ" in s:
                set_para(d, pi, s.replace("’”ti.\n“evaṃ", "’”ti?\n“evaṃ", 1))
    if i == "ncrp-7-1-2":
        nyca(d, "yaṃ")
    if i == "ncrp-7-1-3":
        nyca(d, "musā-vādaṃ")
        nyca(d, "para-dāraṃ")
        nyca(d, "surā-meraya-pānaṃ")
        s = para_text(d["paras"][4])
        if s.endswith("gacchati."):
            set_para(d, 4, s[:-1] + ",")
    if i == "ncrp-7-2-2":
        # the closing sentence "evaṃ kho … obhāsana-lakkhaṇā paññā" had no translation (Mor, December 2026)
        en(d, 2, "non-self.”\n“You are clever",
           "non-self. In this way, great king, wisdom has illuminating as its characteristic mark.”\n“You are clever")
        # as in the canon (Chaṭṭha Saṅgāyana edition): "mahārāja" once in the closing passage, and
        # "obhāsana-lakkhaṇā paññā" without "pi" (Mor: the Pāḷi follows the Burmese edition; 31 December 2026)
        txt(d, "kho, mahārāja, paññā, mahārāja, uppajjamānā", "kho, mahārāja, paññā uppajjamānā")
        txt(d, "obhāsana-lakkhaṇā pi paññā", "obhāsana-lakkhaṇā paññā")
    if i == "ncrp-7-1-4":
        edit_word(d, "sādhu-vihāri-dhīraṃ", label="adjective · masculine accusative singular", pos="adj")


def ws(d):
    i = d["id"]
    # evam evaṃ -> evamevaṃ, joined like evameva elsewhere in the booklet (Mahāsaṅgīti: evamevaṃ)
    for pi, p in enumerate(d["paras"]):
        if "evam evaṃ" in para_text(p):
            d["words"].setdefault("evamevaṃ", {"form": "evamevaṃ", "lemma": "evamevaṃ", "label": "two words joined (sandhi)",
                                              "ctx": "just so; in the same way", "q": "evamevaṃ",
                                              "construction": "evaṃ + evaṃ", "parse": False, "pos": "sandhi"})
            set_para(d, pi, para_text(p).replace("evam evaṃ", "evamevaṃ"))
    def C(k, part, **kw):
        if k in d["words"]:
            case(d, k, part)
            if kw:
                edit_word(d, k, **kw)
    def X(k, ctx, **kw):
        if k in d["words"]:
            edit_word(d, k, ctx=ctx, **kw)

    if i in ("ws10-mn31", "ws9-dhp-9"):
        C("ārogya-paramā", "masculine nominative plural", ctx="having health as the highest (describes lābhā)")
        C("lābhā", "nominative plural", ctx="gains",
          note="Plural: health is the highest of gains (lābhā).")
    if i == "ws10-mn31":
        edit_word(d, "lābhā", note="lābhā vata me: “it is a gain for me, truly”: the plural lābhā is used "
                  "in this idiom.")
    if i == "ws9-dhp-9":
        s = para_text(d["paras"][7])
        if s.startswith("khantī paramaṃ tapo titikkhā.\n"):
            set_para(d, 7, s.replace("titikkhā.\n", "titikkhā,\n", 1))
        edit_word(d, "n’ābhinandeyya", ctx="should not delight (in)", lemma="abhinandati",
                  note="na + abhinandeyya: the two a’s merge into ā; the apostrophe marks the join.")
        X("anubrūhaye", "should foster")
        X("pabujjhanti", "wake up")
        X("vadanti", "say")
        edit_word(d, "ratto", label="indeclinable", pos="ind")
        edit_word(d, "vissāsa", label="masculine noun · accusative singular", ctx="trust",
                  note="vissāsa’ mā’pādi: vissāsaṃ + mā + āpādi, “do not fall into trust”. The ṃ is "
                  "dropped for the meter.")
    if i == "ws8-dhp-8":
        C("gaha-kāraka", "vocative singular", ctx="house builder!")
        C("sabbā", "feminine nominative plural", ctx="all (describes phāsukā)")
        C("uttamaṃ", "masculine accusative singular", ctx="highest (describes dhammam)")
        C("gehaṃ", "accusative singular")
        for k in ("gaha-kūṭaṃ", "visaṅkhataṃ", "visaṅkhāra-gataṃ"):
            C(k, "neuter nominative singular" if "·" in d["words"].get(k, {}).get("label", "")
              and not d["words"][k]["label"].startswith("neuter noun") else "nominative singular")
        X("dhammam", "the Dhamma")
    if i == "ws3-an1-28":
        edit_word(d, "aggam", label="adjective · neuter nominative singular")
        edit_word(d, "aññaṃ", label="pronoun · masculine accusative singular", ctx="other (describes eka-dhammaṃ)")
        C("bahulī-kataṃ", "neuter nominative singular", ctx="practiced often")
        C("sukh’ādhivahaṃ", "neuter nominative singular")
    if i == "ws1-an2-19":
        for k, o, s in (("akusalaṃ", "pajahatha", "saṃvattati"), ("kusalaṃ", "bhāvetha", "saṃvattati")):
            C(k, "nominative or accusative singular",
              note=f"Object of {o}; with {'pahīnaṃ' if k == 'akusalaṃ' else 'bhāvitaṃ'} it is the subject "
                   f"of {s}. The form is the same.")
    if i == "ws1-an4-28":
        edit_word(d, "cattāro", label="cardinal number · masculine nominative plural", ctx="four")
        C("appatirūpaṃ", "feminine accusative singular", ctx="unsuitable (describes anesanaṃ)")
        C("cīvaraṃ", "accusative singular")
        edit_word(d, "imehi", lemma="ima", q="ima")
        edit_word(d, "dhīro’va", ctx="the steadfast one indeed", lemma="dhīro + eva")
        edit_part(d, "dhīro’va", 1, form="va (= eva)", meaning="indeed; just")
        X("pasaṃsanti", "praise")
        X("nivāraye", "could stop")
        if "n’ev’attān’ukkaṃseti" in d["words"]:
            edit_word(d, "n’ev’attān’ukkaṃseti", label="four words joined (sandhi)", pos="sandhi",
                      lemma="na + eva + attānaṃ + ukkaṃseti", parse=False,
                      note="na + eva + attānaṃ + ukkaṃseti: the apostrophes mark the sounds lost where "
                      "the words meet.",
                      parts=[{"form": "na", "meaning": "not", "lemma": "na", "label": "indeclinable"},
                             {"form": "eva", "meaning": "indeed; (neither)", "lemma": "eva", "label": "indeclinable"},
                             {"form": "attānaṃ", "meaning": "oneself", "lemma": "atta", "label": "masculine noun · accusative singular"},
                             {"form": "ukkaṃseti", "meaning": "praises; exalts", "lemma": "ukkaṃseti",
                              "label": "verb · present, 3rd person singular"}])
        for old, new in (("bhāvana-rato", "bhāvanā-rato"), ("bhāvana-ratiyā", "bhāvanā-ratiyā")):
            if old in d["words"] and new not in d["words"]:
                w = add_word(d, new, old)
                w["construction"] = w["construction"].replace("bhāvana +", "bhāvanā +")
                for pi, p in enumerate(d["paras"]):
                    if old in para_text(p):
                        set_para(d, pi, para_text(p).replace(old, new))
    if i == "ws1-an6-10":
        edit_word(d, "viharati", ctx="dwells", note=None)
    if i == "ws1-kn5-16":
        edit_word(d, "patirūpa-desa-vāso", label="masculine noun · nominative singular", pos="masc")
        edit_word(d, "atta-sammā-paṇidhī", note="paṇidhi is written with a long final ī here, for the meter.")
        edit_word(d, "dhamma-ssavanaṃ", lemma="dhammassavana", construction="dhamma + savana", note=None)
    if i == "ws1-dhp-1":
        edit_word(d, "gato", note=None)
    if i == "ws2-dhp-2":
        edit_word(d, "vācāya", label="feminine noun · instrumental singular", ctx="by speech")
    if i == "ws3-mn19":
        edit_word(d, "me", label="pronoun, 1st person · instrumental or genitive singular",
                  ctx="by me; to me; my",
                  note="me is both instrumental and genitive: uppanno kho me … “arisen in me”; "
                  "me … etad ahosi “this occurred to me”.")
    if i == "ws3-an6-20":
        X("nātike", "at Nātika")
        for k in ("bhattaṃ", "bhuttaṃ", "pittaṃ", "semhaṃ", "paṭisañcikkhitabbaṃ"):
            if k in d["words"]:
                l = d["words"][k]["label"]
                case(d, k, ("neuter nominative singular" if not l.startswith("neuter noun") else "nominative singular"))
        X("ḍaṃseyya", "might bite")
        C("adhimattaṃ", "masculine accusative singular", ctx="extreme (describes chandaṃ)")
        edit_word(d, "appaṭivāniñ", label="feminine noun · accusative singular", pos="fem")
        edit_word(d, "āditta-sīso", label="adjective · masculine nominative singular", pos="adj")
        X("nibbāpanāya", "for extinguishing")
    if i == "ws4-dhp-4":
        for k in ("pabbatāni", "vanāni", "ārāma-rukkha-cetyāni"):
            C(k, "accusative plural")
        X("pabbatāni", "mountains")
        X("vanāni", "forests")
        X("dukkha-samuppādaṃ", "the arising of dukkha")
        # Dhp 191 keeps ariyaṃ c’aṭṭh’aṅgikaṃ, as in the Pāḷi text (Mor, 2 Dec 2026)
        for pi, p in enumerate(d["paras"]):
            if "ariyañ c’" in para_text(p):
                if "ariyaṃ" not in d["words"]:
                    w = add_word(d, "ariyaṃ", "ariyañ")
                    note = (w.get("note") or "").replace("ariyaṃ is written ariyañ before ca.", "").strip()
                    w["note"] = note or None
                    if not note: w.pop("note")
                set_para(d, pi, para_text(p).replace("ariyañ c’", "ariyaṃ c’"))
    if i in ("ws4-sn56-29", "ws7-sn56-11", "ws8-sn56-11", "ws9-sn56-11"):
        for k, x in (("dukkha-samudayaṃ", "origin"), ("dukkha-nirodhaṃ", "cessation")):
            if k in d["words"]:
                edit_word(d, k, label="adjective · neuter nominative singular", pos="adj",
                          note=f"It describes ariya-saccaṃ (neuter): “the noble truth that is the {x} "
                          "of dukkha”.")
    if i == "ws5-dhp-5":
        C("khandha-samā", "masculine nominative plural", ctx="like the aggregates (describes dukkhā)")
        C("pīti-pāmojjaṃ", "accusative singular")
    if i == "ws5-sn22-59":
        X("kāci", "whatever")
        if "atīt’ānāgata-paccuppannā" in d["words"]:
            case(d, "atīt’ānāgata-paccuppannā", "feminine nominative singular or masculine nominative plural")
            edit_word(d, "atīt’ānāgata-paccuppannā", note="It describes vedanā and saññā (feminine "
                      "singular) and saṅkhārā (masculine plural): the form is the same.")
    if i == "ws5-sn5-10":
        for pi, p in enumerate(d["paras"]):
            s = para_text(p)
            if "satto’ti‘" in s:
                set_para(d, pi, s.replace("nu satto’ti‘ paccesi", "nu ‘satto’ti paccesi")
                         .replace("hoti satto’ti‘ sammuti", "hoti ‘satto’ti sammuti"))
        X("khandhesu", "aggregates")
        for k, n in (("uppādetu’kāmo", "uppādetuṃ"), ("cāvetu’kāmo", "cāvetuṃ")):
            if k in d["words"]:
                edit_word(d, k, note=f"{n} + kāmo: the ṃ of the infinitive drops before kāma, “wishing to …”; "
                          "the apostrophe marks it.")
    if i == "ws5-sn22-33":
        # "na tumhākaṃ" = not yours (genitive); only "api nu tumhākaṃ evam assa" is dative (Mor, December 2026)
        sense_fixes.split_sense(d, "tumhākaṃ", "tumhākaṃ~2", lambda before, after: after.startswith(" evam assa"),
                                {}, ctx="to you (would it occur to you)")
        edit_word(d, "tumhākaṃ", label="pronoun, 2nd person · genitive plural", ctx="yours")
        C("pahīnā", "feminine nominative singular or masculine nominative plural",
          note="With sā (vedanā, saññā) feminine singular; with te (saṅkhārā) masculine plural.")
        C("tiṇa-kaṭṭha-sākhā-palāsaṃ", "accusative singular")
        if "bhavissanti" not in d["words"]:
            add_word(d, "bhavissanti", "bhavissati", label="verb · future, 3rd person plural", ctx="will be")
        for pi in (4, 12):
            s = para_text(d["paras"][pi])
            if "te vo pahīnā, hitāya sukhāya bhavissati." in s:
                set_para(d, pi, s.replace("bhavissati.", "bhavissanti."))
    if i == "ws6-dhp-6":
        C("jālaṃ", "nominative singular")
    if i == "ws6-sn35-247":
        C("sara-vanaṃ", "accusative singular")
        C("udakaṃ", "accusative singular")
        for k, c in (("paviseyya", "would enter"), ("vijjheyyuṃ", "would pierce"), ("bandheyya", "would tie"),
                     ("ossajjeyya", "would let go"), ("āviñcheyyuṃ", "would pull (towards)"),
                     ("āviñcheyya", "would pull (towards)"), ("anuvatteyyuṃ", "would follow"),
                     ("anuvidhāyeyyuṃ", "would obey"), ("gaccheyyuṃ", "would go"),
                     ("upanibandheyya", "would tie (onto)"), ("upatiṭṭheyyuṃ", "would stand next to"),
                     ("upanisīdeyyuṃ", "would sit next to"), ("upanipajjeyyuṃ", "would lie down next to")):
            X(k, c)
    if i == "ws6-sn35-240":
        X("soṇḍi-pañcamānaṃ", "with the neck as the fifth (limb)")
    if i == "ws6-sn35-23":
        X("āpajjeyya", "would meet with")
        # vācā + avatthukaṃ (baseless talk), as the Mahāsaṅgīti and DPD read it (Mor, 2 Dec 2026)
        if "vācā’vatthurev’assa" in d["words"]:
            old = d["words"]["vācā’vatthurev’assa"]
            d["words"]["vācā’vatthukam"] = {
                "form": "vācā’vatthukam", "lemma": "vācāvatthuka", "dpdId": "66708", "pos": "nt",
                "label": "neuter noun · nominative singular", "ctx": "baseless talk",
                "q": "vācāvatthuka", "dpd": "baseless words; unfounded speech; groundless statement",
                "construction": "vācā + avatthuka",
                "note": "vācā + avatthukaṃ (“without a basis”): the a of avatthuka drops after vācā (’), "
                        "and -ṃ becomes -m before the vowel of ev’assa.",
                "heads": [{"lemma": "vācāvatthuka", "meaning": "baseless words; unfounded speech; groundless statement"}],
                "parse": False}
            d["words"]["ev’assa"] = {
                "form": "ev’assa", "lemma": "eva + assa", "label": "two words joined (sandhi)",
                "ctx": "would (just) be", "q": "eva", "parts": [x for x in old.get("parts", [])[1:]],
                "heads": [], "parse": False}
            replace_text(d, "vācā’vatthurev’assa", "vācā’vatthukam ev’assa")
    if i == "ws6-kn3-10":
        for k in ("suta-mattaṃ", "muta-mattaṃ", "viññāta-mattaṃ"):
            C(k, "nominative singular")
    if i == "ws7-dhp-7":
        X("cajanti", "give up")
        X("dassayanti", "show")
    if i == "ws7-an3-62":
        X("vediyamānassa", "for one who feels")
        X("paññapemi", "I make known")
    if i in ("ws7-sn36-1", "ws7-sn36-2", "ws7-sn36-3", "ws7-sn36-12"):
        if "vedanā" in d["words"]:
            plural = any(re.search(r"\b(tisso|imā|vedanā (parijānāti|pajānāti))\b", para_text(p)) for p in d["paras"])
            if plural:
                edit_word(d, "vedanā", label="feminine noun · nominative singular or plural (also accusative plural)",
                          note="vedanā is the same in the nominative singular and the nominative and accusative "
                          "plural: tisso imā vedanā “these three vedanā”.")
        X("vedayamānassa", "for one who feels")
        X("vedanānaṃ", "of vedanā")
        X("buddhassa", "of the Buddha")
        if "desitaṃ" in d["words"]:
            edit_word(d, "desitaṃ", label="past participle · feminine accusative singular")
    if i == "ws7-sn36-24":
        C("somanassaṃ", "nominative singular")
        C("chanda-rāga-ppahānaṃ", "nominative singular")
    if i == "ws7-sn36-6":
        for k in ("kāyikañ", "cetasikañ", "kāyikaṃ", "cetasikaṃ", "adukkham-asukhañ"):
            C(k, "feminine accusative singular")
        for k in ("paṭighavantaṃ", "appaṭighavantaṃ"):
            C(k, "masculine accusative singular")
        for k in ("kāma-sukhaṃ", "kāma-sukhañ", "nissaraṇaṃ", "nissaraṇañ"):
            C(k, "accusative singular")
        X("tāsaṃ", "of those")
        X("sallena", "with an arrow")
        X("vijjheyya", "would pierce")
        X("dutiyena", "with a second")
        X("anuseti", "underlies")
        X("n’ānuseti", "does not underlie")
    if i == "ws7-sn36-12":
        for k in ("puratthimā", "pacchimā", "uttarā", "dakkhiṇā", "sarajā", "arajā", "sītā", "uṇhā", "parittā", "adhimattā"):
            C(k, "masculine nominative plural")
        for k in ("puratthimā’pi", "pacchimā’pi", "uttarā’pi", "dakkhiṇā’pi", "sarajā’pi", "arajā’pi", "sītā’pi",
                  "uṇhā’pi", "parittā’pi", "adhimattā’pi"):
            if k in d["words"]:
                p0 = d["words"][k]["parts"][0]
                p0["label"] = re.sub(r"feminine nominative (singular|plural)", "masculine nominative plural", p0["label"])
        if "pacchimā’pi" in d["words"]:
            edit_word(d, "pacchimā’pi", ctx="western also")
            d["words"]["pacchimā’pi"]["parts"][0]["meaning"] = "western"
        for k in ("sukhā’pi", "dukkhā’pi", "adukkham-asukhā’pi"):
            if k in d["words"]:
                p0 = d["words"][k]["parts"][0]
                p0["label"] = p0["label"].replace("feminine nominative plural", "feminine nominative singular")
        X("vāyanti", "blow")
        X("uppajjanti", "arise")
        X("samuppajjanti", "arise")
        C("puthū", "masculine nominative plural", ctx="various")
        if "vividhā" in d["words"]:
            edit_word(d, "vividhā", label="adjective · masculine or feminine nominative plural",
                      note="With vātā (masculine) and with vedanā (feminine): the nominative plural is the same.")
    if i == "ws7-sn22-95":
        C("udaka-bubbuḷaṃ", "nominative singular")
        edit_word(d, "thulla-phusitake", label="adjective · masculine locative singular", pos="adj",
                  ctx="with big drops (describes deve)")
        for k, c in (("passeyya", "would see"), ("nijjhāyeyya", "would look closely"),
                     ("upaparikkheyya", "would examine"), ("khāyeyya", "would appear")):
            X(k, c)
        X("paṇītā", "refined")
    if i == "ws7-mn37":
        edit_word(d, "devānam-inda", label="masculine noun · vocative singular", ctx="lord of the gods!")
        X("vedanāsu", "in vedanā")
        X("abhijānāti", "directly knows")
        X("parinibbāyati", "is completely quenched")
    if i == "ws8-dhp-8":
        pass
    if i == "ws8-kimvadi-sattha":
        X("bhāsassu", "speak!")
        C("byañjanaṃ", "accusative singular")
        X("sāriputtassa", "to Sāriputta")
        X("paribbājakassa", "wanderer")
        C("hetu-ppabhavā", "masculine nominative plural", ctx="arising from a cause (describes dhammā)")
    if i == "ws8-sn12-1":
        C("saḷ-āyatanaṃ", "nominative singular")
        C("jarā-maraṇaṃ", "nominative singular")
        X("sambhavanti", "come to be")
    if i == "ws8-ugghosanagatha":
        X("bodhi-maṇḍe", "Buddha’s seat under the bodhi tree")
    if i == "ws8-sn12-23":
        C("vacanīyaṃ", "neuter nominative singular")
        for k in ("saupanisaṃ", "anupanisaṃ"):
            C(k, "neuter accusative singular")
        for k in ("saupanise", "anupanise"):
            C(k, "masculine accusative plural")
        for k in ("nibbidāya", "passaddhiyā", "pītiyā"):
            C(k, "genitive singular")
        if "avijj’ūpanisā" in d["words"]:
            C("avijj’ūpanisā", "masculine nominative plural", ctx="with ignorance as precondition (describes saṅkhārā)")
        for k, w in d["words"].items():
            if "’ūpanis" in k and w.get("label", "").endswith("neuter nominative or accusative singular"):
                case(d, k, "neuter nominative singular")
        C("pavattamānaṃ", "neuter nominative singular")
        for k in ("kusobbhe", "mahā-sobbhe"):
            C(k, "accusative plural")
        X("kusobbhe", "small pools")
        X("mahā-sobbhe", "large pools")
        X("paripūrenti", "fill up")
    if i == "ws8-an10-61":
        for k in ("s’āhāraṃ", "anāhāraṃ"):
            if k in d["words"]:
                edit_word(d, k, label="adjective · accusative singular",
                          note="The ending agrees with the word it describes: feminine (avijjaṃ), masculine or neuter.")
        X("nīvaraṇānaṃ", "of the hindrances")
        if "nīvaraṇānaṃ" in d["words"]:
            edit_word(d, "nīvaraṇānaṃ", label="neuter noun · genitive plural", pos="nt")
        X("paripūrenti", "fill up")
        C("sucaritāni", "nominative or accusative plural")
        for k in ("assaddhiyaṃ", "asaddhamma-ssavanaṃ", "asat’āsampajaññaṃ", "saddhamma-ssavanaṃ", "sati-sampajaññaṃ"):
            C(k, "nominative or accusative singular",
              note="Subject where it is said to be the nutriment (“… is the nutriment for …”), object "
                   "where it is said to have one; the form is the same.")
    if i == "ws9-sn38-1":
        X("jambukhādako", "Jambukhādaka")
        X("paribbājako", "wanderer")
        for k in ("sammodanīyaṃ", "sāraṇīyaṃ"):
            C(k, "feminine accusative singular")
        X("sammodanīyaṃ", "friendly (describes kathaṃ)")
        X("vītisāretvā", "having exchanged")
        C("katamaṃ", "neuter nominative singular")
    if i == "ws9-kn3-73":
        edit_word(d, "te’dha", note="te + idha: the i of idha is lost, marked by the apostrophe.")
        X("suṇanti", "listen to")
        for k in ("ajātaṃ", "abhūtaṃ", "akataṃ", "asaṅkhataṃ"):
            C(k, "neuter nominative singular")
    if i in ("ws9-sn45-8", "ws9-sn43-12"):   # "bhāvanāya pāripūriyā" = "fulfillment by development" (Mor); not Dhp 301's locative
        w = d["words"]["bhāvanāya"]
        w["label"], w["ctx"] = "feminine noun · instrumental singular", "by development"
    if i == "ws9-sn45-8":
        for k in ("vīriyaṃ", "sa-vitakkaṃ", "viveka-jaṃ", "pīti-sukhaṃ", "jhānaṃ", "sampasādanaṃ",
                  "avitakkaṃ", "tatiyaṃ", "catutthaṃ"):
            if k in d["words"]:
                l = d["words"][k]["label"]
                case(d, k, "accusative singular" if l.startswith(("neuter noun", "masculine noun")) else "neuter accusative singular")
        X("ācikkhanti", "describe")
    if i in ("ws9-sn43-1", "ws9-sn43-12"):
        C("asaṅkhatañ", "neuter accusative singular" if not d["words"].get("asaṅkhatañ", {}).get("label", "").startswith("neuter noun") else "accusative singular")
        C("asaṅkhata-gāmiñ", "masculine accusative singular", ctx="leading to the unconditioned (describes maggaṃ)")
        if "pamād’attha" in d["words"] and "pamādattha" not in d["words"]:
            add_word(d, "pamādattha", "pamād’attha", lemma="pamajjati", q="pamajjati", pos="aor",
                     label="verb · aorist, 2nd person plural", ctx="be negligent", construction=None,
                     note="mā pamādattha: mā with the aorist forbids: “do not be negligent”. "
                     "pamādattha is the aorist of pamajjati, one word.", parts=None, dpdId=None, parse=True)
            for pi, p in enumerate(d["paras"]):
                if "pamād’attha" in para_text(p):
                    set_para(d, pi, para_text(p).replace("pamād’attha", "pamādattha"))
    if i == "ws9-sn47-43":
        X("uruvelāyaṃ", "at Uruvelā")
        X("nerañjarāya", "of the Nerañjarā (river)")
        X("viharāmi", "I was dwelling",
          note="Pāḷi often tells past events in the present tense, so viharāmi is translated “I was dwelling”.")
    if i == "ws9-sn47-35":
        X("vihareyya", "should dwell")
        X("upaṭṭhahanti", "remain present")
        X("uppajjanti", "arise")
        if "viditā" in d["words"]:
            case(d, "viditā", "feminine or masculine nominative plural")
            edit_word(d, "viditā", note="It describes vedanā (feminine) and vitakkā (masculine): the "
                      "nominative plural is the same.")
    if i == "ws9-mn10":
        if "sato’va" in d["words"]:
            edit_word(d, "sato’va", ctx="just mindful")
            for p in d["words"]["sato’va"].get("parts", []):
                if p["form"].startswith("va"):
                    p["form"], p["meaning"] = "va (= eva)", "just; indeed"
    if i == "ws9-sn54-11":
        X("puccheyyuṃ", "might ask")
        X("paribbājakānaṃ", "wanderers")
    if i == "ws9-mn10-vedananupassi":
        X("vedayamāno", "feeling")
    if i == "ws9-mn10-dhammanupassi":
        X("anuppannassa", "unarisen")
    if i == "ws9-mn118":
        if "tathā-sato" in d["words"]:
            edit_word(d, "tathā-sato", label="adjective · masculine nominative singular",
                      ctx="being aware in this way")
        X("pavicayato", "for one investigating")
        X("āpajjato", "for one undertaking")
    if i == "ws9-mn70":
        C("dhamma-nijjhāna-kkhantiyā", "locative singular",
          note="Locative with sati (“when there is …”).")
        X("odahati", "lends (an ear)")
    if i == "ws9-an6-55":
        if "adhiṭṭhahaṃ" in d["words"] and "adhiṭṭhaha" not in d["words"]:
            add_word(d, "adhiṭṭhaha", "adhiṭṭhahaṃ")
            for pi, p in enumerate(d["paras"]):
                if "adhiṭṭhahaṃ" in para_text(p):
                    set_para(d, pi, para_text(p).replace("adhiṭṭhahaṃ", "adhiṭṭhaha"))
        X("maññasi", "do you think")
        X("agāriya-bhūto", "as a householder")
        X("vīṇā", "lute")
    if i == "ws9-mn139":
        for k, w in d["words"].items():
            if (k.endswith("-sukhaṃ") or k in ("āsevitabbaṃ", "bahulī-kātabbaṃ", "bhāyitabbaṃ")) \
                    and "nominative or accusative" in w.get("label", ""):
                w["label"] = w["label"].replace("nominative or accusative", "nominative")
    if i == "ws9-an8-53":
        X("mahāpajāpatī", "Mahāpajāpatī")
    if i == "ws10-dhp-10":
        X("adhigacche", "would attain")
    if i == "ws10-an11-15":
        C("mettāya", "locative singular", note="Locative, with ceto-vimuttiyā: “when the liberation of "
          "mind by mettā is …”.")
        C("ekādasa", "nominative plural")
        C("visaṃ", "nominative singular")
    if i == "ws10-an4-67":
        X("phareyya", "were to pervade")
        X("kālaṅ-kareyya", "would die")
        X("anujānāmi", "I allow")
        X("passantu", "may (they) see")
        X("paṭikkamantu", "may (they) go away")
        for k in ("virūpakkhaṃ", "erāpathaṃ", "chabyāputtaṃ", "kaṇhāgotamakaṃ"):
            X(k, "the " + {"virūpakkhaṃ": "Virūpakkha", "erāpathaṃ": "Erāpatha", "chabyāputtaṃ": "Chabyāputta",
                           "kaṇhāgotamakaṃ": "Kaṇhāgotamaka"}[k] + " (royal snake family)")
        C("ahi-rāja-kulaṃ", "accusative singular")
        C("bhadrāni", "accusative plural")
        X("hiṃsi", "(do not) harm")
        X("āgamā", "(may not) come")
    if i == "ws10-kn5-13":
        C("samāgatāni", "neuter nominative plural")
    if i == "ws10-mettabhavana":
        C("itthiyo", "nominative plural", ctx="women")
        for k in ("homi", "pariharāmi"):
            if k in d["words"]:
                edit_word(d, k, label="verb · imperative, 1st person singular",
                          note="1st person imperative: “may I …” (Grammar: the imperative).")
    if i == "ws10-kn5-8":
        if "sukhino’va" in d["words"]:
            for p in d["words"]["sukhino’va"].get("parts", []):
                if p["form"].startswith("va"):
                    p["form"], p["meaning"] = "va (= eva)", "indeed (adds emphasis)"   # Mor, 2 January 2027
        X("vasanti", "live")
    if i == "ws10-saccakiriya":
        C("jaya-maṅgalaṃ", "nominative or accusative singular",
          note="Object of jayassu; with bhavatu it is the subject. The form is the same.")
    if i == "ws3-mn19":
        for k in ("kāma-vitakkaṃ", "byāpāda-vitakkaṃ", "vihiṃsā-vitakkaṃ"):
            if k in d["words"]:
                nyca(d, k, ca="ce")
    if i == "ws6-sn35-240":
        pass


# ---------------------------------------------------------------- all texts

TERMS = [("potential participle", "future passive participle")]
GENDERLESS = {"dvi", "pañca", "cha", "satta", "aṭṭha", "nava", "dasa", "ekādasa", "dvādasa", "pañcadasa",
              "vīsati", "tiṃsa"}
GENDERLESS_FORMS = {"dve", "dvīhi", "dvinnaṃ", "dvīsu", "pañca", "pañcahi", "pañcannaṃ", "pañcasu", "cha", "chahi",
                    "channaṃ", "chasu", "satta", "sattahi", "sattannaṃ", "aṭṭha", "aṭṭhahi", "aṭṭhannaṃ", "nava",
                    "navahi", "navannaṃ", "dasa", "dasahi", "dasannaṃ", "ekādasa", "nav", "aṭṭh", "pañc", "dv"}
NEUTER_AS = {"mana", "manas", "ceta", "cetas", "tapa", "tapas"}
BRIT = [(r"\bodour", "odor"), (r"\bOdour", "Odor"), (r"colour", "color"), (r"Colour", "Color"),
        (r"\bhonour", "honor"), (r"\bHonour", "Honor"), (r"dishonour", "dishonor"), (r"behaviour", "behavior"),
        (r"fulfilment", "fulfillment"), (r"\bpractis(e|ed|es|ing)\b", lambda m: "practic" + m.group(1)),
        (r"\bPractis(e|ed|es|ing)\b", lambda m: "Practic" + m.group(1)), (r"\boffence", "offense"),
        (r"\bsavour", "savor"), (r"recognis", "recogniz"), (r"\bfavour", "favor")]


def american(s):
    for a, b in BRIT:
        s = re.sub(a, b, s)
    return s


def na_vowel(r):
    return ("a" + r[1:]) if r.startswith("ā") else ("u" + r[1:]) if r.startswith("o") else r


SANDHI_NOTE = re.compile(r"the apostrophe marks the sound lost where they meet \((.+?) \+ (.+?)\)")
SPECIAL_SANDHI = {
    "ida’ppaccayā": "idaṃ + paccayā: the ṃ drops and the p is doubled; the apostrophe marks the join.",
}


def fix_sandhi_note(k, w):
    m = SANDHI_NOTE.search(w.get("note", ""))
    if not m:
        return
    if k in SPECIAL_SANDHI:
        w["note"] = SPECIAL_SANDHI[k]
        return
    if k.count("’") != 1:
        return
    ld, rd = k.split("’")
    cons = [x.strip() for x in (w.get("construction") or "").split(" + ")]
    left = cons[0] if len(cons) >= 2 and cons[0] else m.group(1)
    if left == "na" or ld == "n":
        left, right = "na", na_vowel(rd)
    else:
        cr = cons[1] if len(cons) == 2 else ""
        right = rd
        if cr and cr[0] in "aāiīuūeo":
            if rd[0] in "aāiīuūeo":
                right = cr[0] + rd[1:]
            else:
                right = cr[0] + rd
    if (left, right) != (m.group(1), m.group(2)):
        w["note"] = w["note"][:m.start(1)] + left + " + " + right + w["note"][m.end(2):]


def fix_label(w):
    l = w.get("label", "")
    for a, b in TERMS:
        l = l.replace(a, b)
    l = re.sub(r"^(numeral|number)(?= ·|$)", "cardinal number", l)
    l = re.sub(r" of \S+(?= ·)", "", l) if l.startswith(("past participle of", "present participle of")) else l
    if l.startswith("cardinal number · ") and (w.get("lemma") in GENDERLESS or w.get("form", "").split("’")[0]
                                                 in GENDERLESS_FORMS):
        l = re.sub(r" · (masculine|feminine|neuter) ", " · ", l)
    if w.get("lemma") in NEUTER_AS and l.startswith("masculine noun"):
        l = "neuter noun" + l[len("masculine noun"):]
        w["pos"] = "nt"
    w["label"] = l


def everything(d):
    for p in d["paras"]:
        if p.get("en"):
            p["en"] = american(p["en"])
    for k, w in d["words"].items():
        fix_label(w)
        for f in ("ctx", "note"):
            if w.get(f):
                w[f] = american(w[f]).replace("'", "’")
        if w.get("ctx"):
            w["ctx"] = re.sub(r" \((\d+|\d+(st|nd|rd|th))\)$", "", w["ctx"])
            w["ctx"] = re.sub(r"^\((of a thing|of food|of conversation|of mental defilement|of attention|of fire)\) ", "", w["ctx"])
        for p in w.get("parts", []):
            for f in ("meaning", "note"):
                if p.get(f):
                    p[f] = american(p[f]).replace("'", "’")
            if p.get("label"):
                fix_label(p)
        fix_sandhi_note(k, w)


# proper names in the workshop texts get a capital, as in the NCRP readings (Mor, December 2026)
NAMES = set("""aggivessana anuruddhaṃ anuruddhā anāthapiṇḍikassa assaji bhāradvāja bāhiya bāhiyassa bārāṇasiyaṃ
chabyāputtaṃ chabyāputtehi ānanda ānando dārucīriyassa erāpathaṃ erāpathehi gayā gayāyaṃ giñjak gotama gotamaṃ
gotami gotamo gotamī icchānaṅgala icchānaṅgale isipatane jambukhādako jeta kapilavatthusmiṃ kaṇhāgotamakaṃ
kaṇhāgotamakehi kimbilo magadhesu mahākoṭṭhika mahānāma mahānāmo mahāpajāpatī māra mārassa māro nandiyo
nerañjarāya nigrodh nālaka nātike sakkesu soṇa sāriputta sāriputtassa sāriputtaṃ sāriputtena sāriputto sāvatthi
sāvatthiyaṃ uruvelāyaṃ vajiraṃ vajirā vajirāya vesāliyaṃ virūpakkhaṃ virūpakkhehi""".split())
NAMES_IN = {"ws9-mn36": {"sakkassa"}, "ws1-sn55-37": {"sakko"}, "ws7-mn37": {"sakko"}}


def capitalize_names(d):
    names = NAMES | NAMES_IN.get(d["id"], set())
    for p in d["paras"]:
        for t in p["t"]:
            if len(t) > 1:
                segs = re.split(r"([-’])", t[0])
                segs = [x[:1].upper() + x[1:] if x in names else x for x in segs]
                t[0] = "".join(segs)


TITLES = {"mahānāma sutta": "Mahānāma sutta", "bāhiya sutta": "Bāhiya sutta",
          "icchānaṅgala sutta": "Icchānaṅgala sutta", "jentātherīgāthā": "Jentātherīgāthā"}


def m_pi(d):
    """…mpi -> …m’pi (Mor’s spelling, as in the workshop texts)."""
    for k in [k for k in d["words"] if k.endswith("mpi") and d["words"][k].get("pos") == "sandhi"]:
        nk = k[:-3] + "m’pi"
        w = d["words"].pop(k)
        w["form"] = nk
        if w.get("q") == k:
            w["q"] = nk
        if (w.get("note") or "").startswith("The ṃ becomes m before pi"):
            w["note"] = "The ṃ becomes m before pi (api), and an apostrophe joins the two words."
        d["words"][nk] = w
        for p in d["paras"]:
            for t in p["t"]:
                if len(t) > 1 and t[1] == k:
                    t[0], t[1] = t[0][:-3] + "m’pi", nk


def used(d):
    return {t[1] for p in d["paras"] for t in p["t"] if len(t) > 1}


def apply(d):
    boxes.unsplit(d)                    # corrections below name passages by their number in the book
    before = used(d)
    spelling.apply(d)                   # one spelling for each word, as in the canon (spelling.py)
    if d["id"].startswith("ncrp-"):
        ncrp(d)
        m_pi(d)
    elif d["id"].startswith("ws"):
        ws(d)
        capitalize_names(d)
        d["title"] = TITLES.get(d.get("title"), d.get("title"))
    everything(d)
    for k in before - used(d):          # words this run replaced (Xṃ -> Xñ and the like)
        d["words"].pop(k, None)
    sense_fixes.apply(d)                # the dictionary sense that fits the text (sense_fixes.py)
    review_fixes.apply(d)               # the word-by-word review of the workshop texts (review_fixes.py)
    spelling.quotes(d)                  # …”ti at the end of a quotation
    boxes.apply(d)                      # long passages in smaller boxes (boxes.py)
    return d


def main():
    n = 0
    for f in sorted(glob.glob(os.path.join(LIB, "*.json"))):
        if f.endswith(("index.json", "concordance.json", "freq.json")):
            continue
        with open(f, encoding="utf-8") as fh:
            raw = fh.read()
        d = apply(json.loads(raw))
        out = json.dumps(d, ensure_ascii=False, separators=(",", ":"))
        if out != raw.strip():
            with open(f, "w", encoding="utf-8") as fh:
                fh.write(out)
            n += 1
    print(f"corrected {n} texts")


if __name__ == "__main__":
    main()
