# -*- coding: utf-8 -*-
"""Builds data/grammar/book.json: a simple grammar guide that follows the
grammar sections of the course book (Grammar I, II, III, ...), written in
our own words with examples from the course readings.

Run:  python3 tools/build_book_grammar.py
"""
import json, re, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# ---------- small helpers ----------

def fm(s):
    """'dhamm|o / dhamm|ena' -> dhamm<b>o</b> / dhamm<b>ena</b>"""
    return re.sub(r"\|([^\s/,()]+)", r"<b>\1</b>", s)

CASES = {
    "nom": "Nominative", "acc": "Accusative", "ins": "Instrumental", "dat": "Dative",
    "abl": "Ablative", "gen": "Genitive", "loc": "Locative", "voc": "Vocative",
}
ORDER = ["nom", "acc", "ins", "dat", "abl", "gen", "loc", "voc"]


def table(head, rows, first="Case"):
    """head: column titles after the first; rows: [(label, [cells])]"""
    h = f'<tr><td class="c-yel"><p><b>{first}</b></p></td>' + "".join(
        f'<td class="c-blu"><p class="ctr"><b>{x}</b></p></td>' for x in head) + "</tr>"
    body = ""
    for label, cells in rows:
        lab = CASES.get(label, label)
        body += f'<tr><td class="c-yel"><p>{lab}</p></td>' + "".join(
            f'<td><p class="ctr">{fm(c)}</p></td>' for c in cells) + "</tr>"
    return f'<div class="tbl"><table lang="pi">{h}{body}</table></div>'


def paradigm(d, head=("Singular", "Plural")):
    return table(list(head), [(k, d[k]) for k in ORDER if k in d])


def glue(t):
    """join the last two words with a no-break space, so no word is left alone on a line"""
    parts = re.split(r"(<[^>]+>)", t)
    seen = False  # has real text been seen after this point?
    for i in range(len(parts) - 1, -1, -1):
        x = parts[i]
        if x.startswith("<"):
            continue
        for k in range(len(x) - 1, -1, -1):
            if x[k] == "\u00a0" and (seen or x[k + 1:].strip()):
                return t  # already glued
            if x[k] == " " and (seen or x[k + 1:].strip()):
                plain = re.sub(r"<[^>]+>", "", "".join(parts)).rstrip()
                if len(" ".join(plain.split()[-2:])) > 30:
                    return t  # two long words: gluing them would leave a lone word before them
                if k == 0 and not "".join(p for p in parts[:i] if not p.startswith("<")).strip():
                    return t
                parts[i] = x[:k] + "\u00a0" + x[k + 1:]
                return "".join(parts)
            if not x[k].isspace():
                seen = True
    return t


def tidy(html):
    """no lone last word in paragraphs, list items and example lines (tables are left alone)"""
    def fix(m):
        inner = "<br>".join(glue(x) for x in m.group(3).split("<br>"))
        return m.group(1) + inner + m.group(4)
    # endings like -tuṃ, -:mi, -nt- must not break after their hyphen
    html = re.sub(r"<b>(-[^<\s]{1,12})</b>", r'<b class="nw">\1</b>', html)
    parts = re.split(r"(<[^>]+>)", html)
    html = "".join(x if x.startswith("<") else re.sub(r"(^|[\s(“])(-[^\s<>),.:;”]{1,12})", r'\1<span class="nw">\2</span>', x) for x in parts)
    for tag in ("div", "p", "li"):
        html = re.sub(r"(<(%s)( [^>]*)?>)((?:(?!<table|<div|</?\2[ >]).)*?)(</\2>)" % tag,
                      lambda m: m.group(1) + "<br>".join(glue(x) for x in m.group(4).split("<br>")) + m.group(5), html)
    return html


def nobreak(t):
    """keep hyphenated Pāḷi compounds on one line"""
    parts = re.split(r"(<[^>]+>)", t)
    return "".join(x if x.startswith("<") else re.sub(r"([^\s<>…]+-[^\s<>…]+)", r'<span class="nw">\1</span>', x) for x in parts)


def _texts():
    """English title of each course text -> its id in the library, for links to the text"""
    try:
        lib = json.load(open(os.path.join(ROOT, "data", "library", "index.json"), encoding="utf-8"))
    except Exception:
        return {}
    m = {}
    for x in lib:
        if x.get("titleEn"):
            m[x["titleEn"].lower()] = x["id"]
            m[x["titleEn"].split(",")[0].lower()] = x["id"]  # "Not Transmigrating, yet Reborn" -> "Not Transmigrating"
    return m

TEXTS = _texts()


def src(s):
    """the source after an example; a link to the text when it is in the library"""
    tid = TEXTS.get(s.lower())
    lab = glue(s)
    if tid:
        return f'&nbsp;<a class="src" href="#/oc3/read/{tid}">({lab})</a>'
    return f'&nbsp;<span class="src">({lab})</span>'


def ex(*items):
    """items: (pali, english, source)"""
    out = "".join(f'<li><span lang="pi">{nobreak(glue(p))}</span><br>{e}{src(s) if s else ""}</li>'
                  for p, e, s in items)
    return f'<ol class="bg-ex">{out}</ol>'


def tip(t):
    return f'<p class="bg-tip">{t}</p>'


def h(t):
    return f'<p class="bg-h"><b><u>{t}</u></b></p>'

# ---------- GRAMMAR I ----------

G1 = []

G1.append(("nouns", "Nouns: stem, gender, number and case", f"""
<p>A Pāḷi noun is made of two parts: a <b>stem</b> (the basic form) and an <b>ending</b>.
The ending tells us how the word works in the sentence. For example, the stem <span lang="pi">dhamma-</span> becomes <span lang="pi">dhamm<b>o</b></span>, <span lang="pi">dhamm<b>aṃ</b></span>, <span lang="pi">dhamm<b>assa</b></span> and so on.</p>
<p>Every noun has three features:</p>
<ul>
<li><b>Gender</b> – masculine, feminine or neuter. This is a grammar label, not always the natural gender: <span lang="pi">dhamma</span> is masculine, <span lang="pi">ratti</span> (night) is feminine, <span lang="pi">citta</span> (mind) is neuter. It is best to learn the gender together with each new word.</li>
<li><b>Number</b> – singular (one) or plural (more than one).</li>
<li><b>Case</b> – the job of the word in the sentence. Pāḷi has eight cases.</li>
</ul>
{h("The eight cases at a glance")}
{table(["Main job", "English helper words", "Example from our readings"], [
 ("nom", ["the subject, the one who does the action", "–", "<span lang='pi'><b>pamādo</b> … saṃvattati</span><br><b>heedlessness</b> leads … (Heedlessness)"]),
 ("acc", ["the object of the action; also the place one goes to", "–", "<span lang='pi'><b>cittaṃ</b> paggaṇhāti</span><br>he applies his <b>mind</b> (Finger Snap)"]),
 ("ins", ["the means, the tool, the company", "by, with, through", "<span lang='pi'>pañcahi <b>dhammehi</b> samannāgato</span><br>endowed <b>with</b> five <b>qualities</b> (Falling Away)"]),
 ("dat", ["the purpose, the one who benefits", "to, for", "<span lang='pi'>mahato <b>atthāya</b> saṃvattati</span><br>leads <b>to</b> great <b>good</b> (Untamed)"]),
 ("abl", ["the starting point, the cause", "from, because of", "<span lang='pi'>imamhā <b>kāyā</b></span><br><b>from</b> this <b>body</b> (Not Transmigrating)"]),
 ("gen", ["belonging, ‘of’", "of, ’s", "<span lang='pi'><b>purisassa</b> cittaṃ</span><br>the mind <b>of a man</b> (Obsession of the Mind)"]),
 ("loc", ["the place or time where something happens", "in, on, at, among", "<span lang='pi'><b>manussesu</b> paccājāyanti</span><br>are reborn <b>among human beings</b> (Few and Many)"]),
 ("voc", ["calling or addressing someone", "O …!", "<span lang='pi'><b>bhikkhave</b></span><br><b>monks!</b>"]),
], first="Case")}
{tip("The English helper words are only a first guide. Each case has more uses, and we will meet them step by step.")}
{h("Masculine nouns in -a: dhamma (Dhamma, quality, thing)")}
<p>This is the most common type of noun. In a glossary it usually appears with the ending <b>-o</b> (<span lang="pi">dhammo</span>).</p>
{paradigm({
 "nom": ["dhamm|o", "dhamm|ā"], "acc": ["dhamm|aṃ", "dhamm|e"], "ins": ["dhamm|ena", "dhamm|ehi (dhamm|ebhi)"],
 "dat": ["dhamm|āya / dhamm|assa", "dhamm|ānaṃ"], "abl": ["dhamm|ā / dhamm|asmā / dhamm|amhā", "dhamm|ehi (dhamm|ebhi)"],
 "gen": ["dhamm|assa", "dhamm|ānaṃ"], "loc": ["dhamm|e / dhamm|asmiṃ / dhamm|amhi", "dhamm|esu"], "voc": ["dhamm|a", "dhamm|ā"]})}
<p>Forms joined by “/” are alternatives with the same meaning. Forms in brackets are less common.</p>
{ex(("uppannā ca kusalā <b>dhammā</b> parihāyanti", "and arisen wholesome <b>qualities</b> decline (nominative plural)", "One Thing"),
    ("anuppannānaṃ kusalānaṃ <b>dhammānaṃ</b> uppādāya", "for the arising of unarisen wholesome <b>qualities</b> (genitive plural)", "Finger Snap"))}
{h("Neuter nouns in -a: rūpa (form)")}
<p>Neuter nouns in -a are almost the same as the masculine ones. Only the nominative, accusative and vocative are different. In a glossary they appear with <b>-aṃ</b> (<span lang="pi">rūpaṃ</span>).</p>
{paradigm({
 "nom": ["rūp|aṃ", "rūp|āni"], "acc": ["rūp|aṃ", "rūp|āni"], "ins": ["rūp|ena", "rūp|ehi (rūp|ebhi)"],
 "dat": ["rūp|āya / rūp|assa", "rūp|ānaṃ"], "abl": ["rūp|ā / rūp|asmā / rūp|amhā", "rūp|ehi (rūp|ebhi)"],
 "gen": ["rūp|assa", "rūp|ānaṃ"], "loc": ["rūp|e / rūp|asmiṃ / rūp|amhi", "rūp|esu"], "voc": ["rūp|a", "rūp|āni"]})}
{tip("In all neuter nouns, the nominative and the accusative look exactly the same. Only the sentence tells us which one it is.")}
{ex(("<b>cittaṃ</b>, bhikkhave, adantaṃ mahato anatthāya saṃvattati", "an untamed <b>mind</b> leads to great harm (nominative singular)", "Untamed"),
    ("yathayidaṃ, bhikkhave, itthi-<b>rūpaṃ</b>", "as the <b>form</b> of a woman (nominative singular)", "Obsession of the Mind"))}
{h("Feminine nouns in -i and -ī: ratti (night), nadī (river)")}
<p>These are two groups, but they are almost identical. The only real difference is the nominative singular: <span lang="pi">ratt<b>i</b></span> but <span lang="pi">nad<b>ī</b></span>.</p>
{paradigm({
 "nom": ["ratt|i", "ratt|iyo / ratt|ī"], "acc": ["ratt|iṃ", "ratt|iyo / ratt|ī"], "ins": ["ratt|iyā", "ratt|īhi (ratt|ībhi)"],
 "dat": ["ratt|iyā", "ratt|īnaṃ"], "abl": ["ratt|iyā", "ratt|īhi (ratt|ībhi)"], "gen": ["ratt|iyā", "ratt|īnaṃ"],
 "loc": ["ratt|iyā / ratt|iyaṃ", "ratt|īsu"], "voc": ["ratt|i", "ratt|iyo / ratt|ī"]}, head=("Singular (-i)", "Plural (-i)"))}
{paradigm({
 "nom": ["nad|ī", "nad|iyo / nad|ī"], "acc": ["nad|iṃ", "nad|iyo / nad|ī"], "ins": ["nad|iyā", "nad|īhi (nad|ībhi)"],
 "dat": ["nad|iyā", "nad|īnaṃ"], "abl": ["nad|iyā", "nad|īhi (nad|ībhi)"], "gen": ["nad|iyā", "nad|īnaṃ"],
 "loc": ["nad|iyā / nad|iyaṃ", "nad|īsu"], "voc": ["nad|ī / nad|i", "nad|iyo / nad|ī"]}, head=("Singular (-ī)", "Plural (-ī)"))}
{tip("The one ending <b>-iyā</b> can be instrumental, dative, ablative, genitive or locative. Context tells us which one is meant.")}
{ex(("yathayidaṃ, bhikkhave, micchā-<b>diṭṭhi</b>", "as wrong <b>view</b> (nominative singular of diṭṭhi)", "One Thing"),
    ("<b>itthiyā</b> cittaṃ pariyādāya tiṭṭhati", "obsesses the mind <b>of a woman</b> (genitive singular of itthī)", "Obsession of the Mind"))}
"""))

G1.append(("verbs", "Verbs: root, present stem and the present tense", f"""
<p>Every verb has a <b>root</b> – the core of its meaning, from which all its forms are built. Roots are marked with √.
For the present tense we use the <b>present stem</b>. Sometimes the stem looks very much like the root, and sometimes quite different:</p>
{table(["Present stem", "Present tense (he/she)"], [
 ("√pat (fall)", ["pata-", "patati"]), ("√jīv (live)", ["jīva-", "jīvati"]),
 ("√gam (go)", ["gaccha-", "gacchati"]), ("√ṭhā (stand)", ["tiṭṭha-", "tiṭṭhati"]), ("√nī (lead)", ["naya-", "nayati / neti"])], first="Root")}
{h("The present tense")}
<p>The present tense is made by adding these endings to the present stem. Before <b>-mi</b> and <b>-ma</b>, a short <b>a</b> of the stem becomes long <b>ā</b>.</p>
{table(["Ending (sing.)", "labhati (gets)", "Ending (pl.)", "labhati (gets)"], [
 ("1st person (I / we)", ["-:mi", "labh|āmi", "-:ma", "labh|āma"]),
 ("2nd person (you)", ["-si", "labha|si", "-tha", "labha|tha"]),
 ("3rd person (he, she, it / they)", ["-ti", "labha|ti", "-nti", "labha|nti"])], first="Person")}
<p>The colon in <b>-:mi</b> means “lengthen the vowel before it”: <span lang="pi">labha + mi → labh<b>āmi</b></span>.</p>
{tip("Dictionaries and glossaries list verbs in the 3rd person singular: <span lang='pi'>labhati, gacchati, saṃvattati</span>.")}
{ex(("buddhaṃ saraṇaṃ <b>gacchāmi</b>", "<b>I go</b> to the Buddha for refuge (1st person singular)", "Going for Refuge"),
    ("n’āhaṃ, bhikkhave, aññaṃ eka-dhammam’pi <b>samanupassāmi</b>", "monks, <b>I do</b> not <b>see</b> even one other thing (1st person singular)", "One Thing"),
    ("anuppannā c’eva akusalā dhammā <b>uppajjanti</b>", "unarisen unwholesome qualities <b>arise</b> (3rd person plural)", "One Thing"))}
"""))

G1.append(("clitics", "Little words that follow: pi, (i)ti, eva, ca, vā", f"""
<p>Pāḷi has small words that never stand first. They lean on the word before them, and are often joined to it. They are called <b>clitics</b>. Five of them appear in Lesson 1:</p>
{table(["Meaning"], [("pi", ["also, too, even"]), ("(i)ti", ["marks the end of something said or thought, like closing quotation marks"]),
 ("eva", ["just, only, indeed"]), ("ca", ["and"]), ("vā", ["or"])], first="Word")}
{h("ca and vā")}
<p><b>ca</b> (and) and <b>vā</b> (or) usually come <b>after</b> each of the things they join, and after the first word of each group:</p>
{ex(("na <b>ca</b> saṅkamati, paṭisandahati <b>ca</b>", "it does not transmigrate, <b>and</b> (yet) it is reborn", "Not Transmigrating"),
    ("anuppannā <b>vā</b> kusalā dhammā n’uppajjanti, uppannā <b>vā</b> kusalā dhammā parihāyanti", "<b>either</b> unarisen wholesome qualities do not arise, <b>or</b> arisen wholesome qualities decline", "One Thing"))}
{h("pi and eva")}
{ex(("jāti <b>pi</b> dukkhā, jarā <b>pi</b> dukkhā", "birth <b>too</b> is suffering, ageing <b>too</b> is suffering", "The Noble Truth of Suffering"),
    ("aññaṃ eka-dhammam’<b>pi</b>", "<b>even</b> one other thing (ṃ + pi is written m’pi)", "One Thing"),
    ("anuppannā c’<b>eva</b> akusalā dhammā uppajjanti", "unarisen unwholesome qualities <b>indeed</b> arise (ca + eva → c’eva)", "One Thing"))}
{h("The quotation marker (i)ti")}
<p><b>iti</b> comes right after words that someone says or thinks. After a vowel it becomes <b>ti</b>, and the vowel before it becomes long:</p>
{ex(("saṃvattati + iti → saṃvatta<b>tī’ti</b>", "… leads.”", "Untamed"))}
"""))

G1.append(("relative", "The relative pronoun ya (who, which, that)", f"""
<p>The relative pronoun has the stem <b>ya-</b>. It works like English <i>who, which, that</i>, and it introduces a clause that describes a noun.</p>
{table(["Masculine", "Neuter"], [("nom", ["y|o", "y|aṃ"]), ("ins", ["y|ena", "y|ena"])])}
<p>The pronoun takes the case of <b>its own job</b> inside its clause, not the case of the noun it describes:</p>
{ex(("aññaṃ eka-dhammam’pi … <b>yo</b> evaṃ saddhammassa sammosāya … saṃvattati", "one other thing <b>that</b> so leads to the decline of the good Dhamma (yo is the subject of saṃvattati → nominative)", "Heedlessness"),
    ("aññaṃ eka-dhammam’pi … <b>yena</b> anuppannā vā kusalā dhammā n’uppajjanti", "one other thing <b>on account of which</b> unarisen wholesome qualities do not arise (yena → instrumental)", "One Thing"),
    ("aññaṃ eka-rūpam’pi … <b>yaṃ</b> evaṃ purisassa cittaṃ pariyādāya tiṭṭhati", "one other form <b>that</b> so obsesses the mind of a man (yaṃ → neuter, because rūpa is neuter)", "Obsession of the Mind"))}
{tip("More often, Pāḷi uses a pair of words – a <b>ya-</b> word and a <b>ta-</b> word – to build such sentences. This is explained in Grammar II.")}
"""))

G1.append(("sandhi", "Sandhi: when sounds meet", f"""
<p><b>Sandhi</b> means “joining”. When two words (or two parts of a word) come together, the sounds at the meeting point may change. In Pāḷi this happens mostly with short, common words that are closely linked. Three changes appear in Lesson 1:</p>
<ul class="rules">
<li class="rule"><b>1. The first vowel drops.</b> We mark the missing vowel with ’.
<div class="ex">c<b>a</b> + <b>e</b>va → c<b>’e</b>va (and indeed)</div><div class="ex">n<b>a</b> + <b>a</b>tthi → n<b>’a</b>tthi (there is not)</div></li>
<li class="rule"><b>2. Two vowels become one long vowel.</b>
<div class="ex">n<b>a</b> + <b>a</b>haṃ → n<b>’ā</b>haṃ (not I)</div><div class="ex">saṃvattat<b>i</b> + <b>i</b>ti → saṃvattat<b>ī’</b>ti</div></li>
<li class="rule"><b>3. ṃ takes the sound of the next consonant.</b> Before c it becomes ñ.
<div class="ex">sacca<b>ṃ</b> + <b>c</b>a → sacca<b>ñc</b>a (and truth)</div></li>
</ul>
{tip("The book marks a vowel lengthened by sandhi with a circumflex (â). In our texts we write it with the apostrophe instead: n’āhaṃ.")}
"""))

G1.append(("negatives", "Saying “not”: na and a- / an-", f"""
{h("na – not")}
<p><b>na</b> makes a whole sentence negative. Before a vowel, its a usually drops (or merges into a long ā):</p>
{ex(("na + uppajjanti → <b>n’uppajjanti</b>", "they do <b>not</b> arise", "One Thing"),
    ("<b>n’āhaṃ</b>, bhikkhave, aññaṃ eka-dhammam’pi samanupassāmi", "monks, I do <b>not</b> see even one other thing", "Heedlessness"))}
<p>Notice that <b>na</b> does not have to stand next to the verb. In the last example it stands first, and the verb comes at the end.</p>
{h("a- / an- – un-, non-")}
<p>The prefix <b>a-</b> makes a single word negative, like English <i>un-</i> or <i>non-</i>. Before a vowel it becomes <b>an-</b>:</p>
{table(["Negative"], [("danta (tamed)", ["<b>a</b>danta (untamed)"]), ("kusala (wholesome)", ["<b>a</b>kusala (unwholesome)"]),
 ("uppanna (arisen)", ["<b>an</b>uppanna (unarisen)"]), ("attha (good, benefit)", ["<b>an</b>attha (harm)"])], first="Word")}
{tip("If you meet a word in a- or an- and cannot find it in the glossary, look up the word without it: for <span lang='pi'>asukha</span>, look up <span lang='pi'>sukha</span>.")}
"""))

G1.append(("agreement", "Adjectives agree with their nouns", f"""
<p>An adjective takes the <b>same gender, number and case</b> as the noun it describes:</p>
{ex(("<b>kusalā</b> dhammā", "wholesome qualities (masculine, nominative, plural)", "One Thing"),
    ("<b>akusalānaṃ</b> dhammānaṃ", "of unwholesome qualities (masculine, genitive, plural)", "Finger Snap"),
    ("cittaṃ … <b>adantaṃ</b>", "the mind … untamed (neuter, nominative, singular)", "Untamed"))}
<p>Adjectives in -a take the same endings as the nouns: like <span lang="pi">dhammo</span> with a masculine noun, like <span lang="pi">rūpaṃ</span> with a neuter noun.</p>
<p>The adjective usually comes before the noun, but it may also come after it: <span lang="pi">cittaṃ adantaṃ</span>.</p>
"""))



G1.append(("compounds", "Compounds", f"""
<p>As in English (<i>bookshop, sunlight</i>), two nouns can join to make one word. In our texts the parts are linked with a hyphen.</p>
{table(["+", "Compound"], [("itthi (woman)", ["sadda (sound)", "itthi-saddo – the sound of a woman"]),
 ("purisa (man)", ["rūpa (form)", "purisa-rūpaṃ – the form of a man"])], first="First word")}
<p>The <b>first word has no ending</b> – it stays in its stem form. Only the last word takes the ending. For nouns in -a, the stem looks like the vocative singular (<span lang="pi">purisa-</span>, <span lang="pi">dhamma-</span>).</p>
{tip("Compounds are very common in Pāḷi. When a long word is not in the glossary, try to split it and look up each part.")}
"""))

# ---------- GRAMMAR II ----------

G2 = []

G2.append(("nouns", "More nouns: -ā, and -u", f"""
{h("Feminine nouns in -ā: sālā (hall)")}
<p>The stem and the nominative singular are the same: <span lang="pi">sālā</span>.</p>
{paradigm({
 "nom": ["sāl|ā", "sāl|āyo / sāl|ā"], "acc": ["sāl|aṃ", "sāl|āyo / sāl|ā"], "ins": ["sāl|āya", "sāl|āhi (sāl|ābhi)"],
 "dat": ["sāl|āya", "sāl|ānaṃ"], "abl": ["sāl|āya", "sāl|āhi (sāl|ābhi)"], "gen": ["sāl|āya", "sāl|ānaṃ"],
 "loc": ["sāl|āya / sāl|āyaṃ", "sāl|āsu"], "voc": ["sāl|e", "sāl|āyo / sāl|ā"]})}
<ul><li>These endings look much like the feminine -i / -ī nouns, but with <b>-āya</b> instead of <b>-iyā</b>.</li>
<li>The accusative singular has a short a: <span lang="pi">sāl<b>aṃ</b></span>.</li>
<li>The vocative singular ends in <b>-e</b>: <span lang="pi">sāl<b>e</b></span>!</li></ul>
{ex(("kusalassa <b>upasampadā</b>", "the <b>undertaking</b> of the wholesome (nominative singular)", "Three Verses"),
    ("ṭhitiyā asammosāya … <b>bhāvanāya</b> pāripūriyā", "for maintenance, non-decline … for fulfilment <b>by development</b> (instrumental singular)", "Finger Snap"))}
{h("Masculine nouns in -u: bhikkhu (monk)")}
{paradigm({
 "nom": ["bhikkh|u", "bhikkh|ū / bhikkh|avo"], "acc": ["bhikkh|uṃ", "bhikkh|ū / bhikkh|avo"], "ins": ["bhikkh|unā", "bhikkh|ūhi (bhikkh|ūbhi)"],
 "dat": ["bhikkh|uno / bhikkh|ussa", "bhikkh|ūnaṃ"], "abl": ["bhikkh|unā / bhikkh|usmā / bhikkh|umhā", "bhikkh|ūhi (bhikkh|ūbhi)"],
 "gen": ["bhikkh|uno / bhikkh|ussa", "bhikkh|ūnaṃ"], "loc": ["bhikkh|umhi / bhikkh|usmiṃ", "bhikkh|ūsu"],
 "voc": ["bhikkh|u", "bhikkh|ave / bhikkh|avo / bhikkh|ū"]})}
{tip("The vocative plural <span lang='pi'>bhikkh<b>ave</b></span> (“monks!”) is special to this word, and very frequent in the suttas. Other nouns of this type usually have -ū.")}
{ex(("assaddho, bhikkhave, <b>bhikkhu</b> cavati", "a <b>bhikkhu</b> without faith falls away (nominative singular)", "Falling Away"))}
{h("Neuter nouns in -u: cakkhu (eye)")}
<p>These are the same as <span lang="pi">bhikkhu</span>, except in the nominative, accusative and vocative:</p>
{table(["Singular", "Plural"], [("nom", ["cakkh|u / cakkh|uṃ", "cakkh|ū / cakkh|ūni"]), ("acc", ["cakkh|u / cakkh|uṃ", "cakkh|ū / cakkh|ūni"]),
 ("Other cases", ["like bhikkhu: cakkh|unā, cakkh|uno …", "like bhikkhu: cakkh|ūhi, cakkh|ūnaṃ …"]), ("voc", ["cakkh|u", "cakkh|ū / cakkh|ūni"])])}
{ex(("ariyena paññā-<b>cakkhunā</b> samannāgatā", "endowed <b>with</b> the noble <b>eye</b> of wisdom (instrumental singular)", "Few and Many"))}
"""))

G2.append(("pronouns", "Pronouns: so / sā / taṃ, eso, ya, ayaṃ", f"""
{h("so / sā / taṃ – he, she, it; that")}
{table(["Masculine", "Neuter", "Feminine"], [
 ("nom", ["so", "taṃ", "sā"]), ("acc", ["taṃ", "taṃ", "taṃ"]), ("ins", ["tena", "tena", "tāya"]),
 ("dat", ["tassa", "tassa", "tassā / tissā"]), ("abl", ["tamhā / tasmā", "tamhā / tasmā", "tāya"]),
 ("gen", ["tassa", "tassa", "tassā / tissā"]), ("loc", ["tamhi / tasmiṃ", "tamhi / tasmiṃ", "tassaṃ / tissaṃ / tāyaṃ"])], first="Singular")}
{table(["Masculine", "Neuter", "Feminine"], [
 ("nom", ["te", "tāni", "tā / tāyo"]), ("acc", ["te", "tāni", "tā / tāyo"]), ("ins", ["tehi", "tehi", "tāhi"]),
 ("dat", ["tesaṃ / tesānaṃ", "tesaṃ / tesānaṃ", "tāsaṃ / tāsānaṃ"]), ("abl", ["tehi", "tehi", "tāhi"]),
 ("gen", ["tesaṃ / tesānaṃ", "tesaṃ / tesānaṃ", "tāsaṃ / tāsānaṃ"]), ("loc", ["tesu", "tesu", "tāsu"])], first="Plural")}
{ex(("appakā <b>te</b> sattā", "few are <b>those</b> beings", "Few and Many"),
    ("<b>taṃ</b> kammaṃ akusalaṃ", "<b>that</b> kamma is unwholesome", "Causes"))}
{h("eso / esā / etaṃ – this, that (more pointed)")}
<p>The meaning is close to <span lang="pi">so / sā / taṃ</span>, but more definite: “<b>this</b> very one”. The forms are the same with <b>e-</b> in front:
<span lang="pi">eso, esā, etaṃ, etassa, etena, ete, etāni, etesaṃ</span> …</p>
{ex(("<b>etaṃ</b> buddhāna(ṃ) sāsanaṃ", "<b>this</b> is the teaching of the Buddhas", "Three Verses"),
    ("atha kho <b>ete</b>’va sattā bahutarā", "but <b>those very</b> beings are more numerous (’va = eva)", "Few and Many"))}
{h("yo / yā / yaṃ – who, which (the relative pronoun)")}
<p>It has the same endings as <span lang="pi">so / sā / taṃ</span>, with <b>y-</b> in place of t- (and <span lang="pi">yo</span> in place of <span lang="pi">so</span>):
<span lang="pi">yo, yā, yaṃ, yassa, yena, yasmā, ye, yāni, yesaṃ</span> …</p>
{ex(("appakā te sattā <b>ye</b> manussesu paccājāyanti", "few are those beings <b>who</b> are reborn among human beings", "Few and Many"))}
{h("ayaṃ / idaṃ – this (nominative and accusative)")}
{table(["Masculine", "Neuter", "Feminine"], [("nom", ["ayaṃ", "idaṃ / imaṃ", "ayaṃ"]), ("acc", ["imaṃ", "idaṃ / imaṃ", "imaṃ"])], first="Singular")}
{table(["Masculine", "Neuter", "Feminine"], [("nom", ["ime", "imāni", "imā / imāyo"]), ("acc", ["ime", "imāni", "imā / imāyo"])], first="Plural")}
<p>The other forms follow in Grammar IV. They are easy to recognise: <span lang="pi">imehi, imassa, imesaṃ</span> …</p>
{ex(("<b>imāni</b> kho, bhikkhave, tīṇi nidānāni", "<b>these</b>, monks, are the three causes", "Causes"),
    ("<b>idaṃ</b> kho pana, bhikkhave, dukkhaṃ ariya-saccaṃ", "now <b>this</b>, monks, is the noble truth of suffering", "The Noble Truth of Suffering"))}
{h("Alone or with a noun")}
<p>All these pronouns can stand <b>alone</b> (“he”, “that one”) or <b>before a noun</b> (“that lamp”):</p>
{ex(("kinnu kho <b>so</b> … padīpo …", "is <b>that</b> lamp …? (so describes padīpo)", "Not Transmigrating"))}
"""))

G2.append(("katama", "katama – which? what?", f"""
<p><b>katama</b> asks “which one (of several)?”. It takes the same endings as the pronouns above:</p>
{table(["Masculine", "Neuter", "Feminine"], [
 ("nom", ["katamo", "katamaṃ", "katamā"]), ("acc", ["katamaṃ", "katamaṃ", "katamaṃ"]), ("ins", ["katamena", "katamena", "katamāya"]),
 ("dat", ["katamassa", "katamassa", "katamassā"]), ("abl", ["katamamhā / katamasmā", "katamamhā / katamasmā", "katamāya"]),
 ("gen", ["katamassa", "katamassa", "katamassā"]), ("loc", ["katamamhi / katamasmiṃ", "katamamhi / katamasmiṃ", "katamāyaṃ / katamassaṃ"])], first="Singular")}
<p>The plural, too, is like <span lang="pi">te / tāni / tā</span>: <span lang="pi">katame, katamāni, katamā, katamehi, katamesaṃ</span> …</p>
{ex(("<b>katamehi</b> tīhi?", "<b>with which</b> three? (instrumental plural)", "The Shopkeeper"),
    ("<b>katamāni</b> tīṇi?", "<b>which</b> three? (neuter nominative plural)", "Causes"))}
"""))

G2.append(("infinitive", "The infinitive in -tuṃ (“to do”)", f"""
<p>The infinitive is the “to …” form of the verb: <i>to go, to see, to get</i>. It has <b>no endings</b> for person or number.</p>
{h("How it is made")}
<p><b>1.</b> Verbs with a stem in <b>-a</b>: the a becomes <b>i</b>, then add <b>-tuṃ</b>:</p>
{table(["Stem", "Infinitive"], [("labhati (gets)", ["labha-", "labh|ituṃ"]), ("bhavati (becomes)", ["bhava-", "bhav|ituṃ"]), ("passati (sees)", ["passa-", "pass|ituṃ"])], first="Verb")}
<p><b>2.</b> Verbs with a stem in <b>-ā, -e</b> or <b>-o</b>: just add <b>-tuṃ</b>:</p>
{table(["Infinitive"], [("deseti (teaches)", ["dese|tuṃ"]), ("neti (leads)", ["ne|tuṃ"]), ("hoti (is)", ["ho|tuṃ"]), ("yāti (goes)", ["yā|tuṃ"])], first="Verb")}
<p><b>3.</b> Some common verbs are irregular. These are worth learning by heart:</p>
{table(["Infinitive"], [("karoti (does)", ["kātuṃ"]), ("gacchati (goes)", ["gantuṃ"]), ("adhigacchati (attains)", ["adhigantuṃ"]),
 ("jānāti (knows)", ["ñātuṃ"]), ("ājānāti (understands)", ["aññātuṃ"]), ("tiṭṭhati (stands)", ["ṭhātuṃ"]), ("deti / dadāti (gives)", ["dātuṃ"]),
 ("passati (sees)", ["daṭṭhuṃ (also passituṃ)"]), ("pivati (drinks)", ["pātuṃ"]), ("labhati (gets)", ["laddhuṃ (also labhituṃ)"]),
 ("suṇāti (hears)", ["sotuṃ (also suṇituṃ)"]), ("marati (dies)", ["marituṃ"])], first="Verb")}
{h("How it is used")}
<p><b>1. Purpose</b> – after another verb, “in order to”: <span lang="pi">dhammaṃ <b>sotuṃ</b> gacchāmi</span> – I go <b>to hear</b> the Dhamma.</p>
<p><b>2. After words like bhabba (able) and abhabba (unable):</b></p>
{ex(("pāpaṇiko abhabbo anadhigataṃ vā bhogaṃ <b>adhigantuṃ</b>, adhigataṃ vā bhogaṃ phātiṃ <b>kātuṃ</b>", "a shopkeeper is unable <b>to acquire</b> wealth not yet acquired, or <b>to increase</b> wealth already acquired", "The Shopkeeper"))}
{tip("The infinitive keeps its object in the usual case (<span lang='pi'>bhogaṃ</span> is accusative). It never has a subject of its own: the one who does it is the one already named in the sentence. Above, it is the shopkeeper who is unable, and the shopkeeper who would acquire the wealth.")}
"""))

G2.append(("equational", "“X is Y” without “is”", f"""
<p>In English we say “life <b>is</b> hard”. Pāḷi often leaves out the word “is”. The two parts simply stand side by side.</p>
{h("With an adjective")}
<p>The adjective agrees with its noun in gender, number and case:</p>
{ex(("<b>kicchaṃ</b> maccānaṃ jīvitaṃ", "<b>hard</b> (is) the life of mortals (kicchaṃ and jīvitaṃ are both neuter)", "Three Verses"),
    ("<b>kiccho</b> manussa-paṭilābho", "<b>hard</b> (is) gaining a human birth (both masculine)", "Three Verses"),
    ("<b>appakā</b> te sattā", "<b>few</b> (are) those beings (both masculine plural)", "Few and Many"))}
<p>As these examples show, the describing word often comes <b>first</b>, for emphasis.</p>
{h("With a noun")}
{ex(("etaṃ buddhāna(ṃ) <b>sāsanaṃ</b>", "this (is) the <b>teaching</b> of the Buddhas", "Three Verses"))}
"""))

G2.append(("correlative", "The ya … ta construction", f"""
<p>Pāḷi likes to build “who / which” sentences in <b>two parts</b>:
a part with a <b>ya-</b> word, then a part with a matching <b>ta-</b> word. It is as if English said:
“<i>Which</i> book I read, <i>that</i> book is good” instead of “The book that I read is good”.</p>
{table(["…", "Together"], [("yo … (who)", ["so … (he)", "the one who …, he …"]), ("yaṃ … (what)", ["taṃ … (that)", "what …, that …"]), ("ye … (those who)", ["te … (they)", "those who …, they …"])], first="ya- part")}
{ex(("<b>yaṃ</b>, bhikkhave, lobha-pakataṃ kammaṃ …, <b>taṃ</b> kammaṃ akusalaṃ", "<b>whatever</b> kamma, monks, is fashioned by greed …, <b>that</b> kamma is unwholesome", "Causes"))}
<p>Usually the ya- part comes first, but it can also come second:</p>
{ex(("appakā <b>te</b> sattā <b>ye</b> manussesu paccājāyanti", "few are <b>those</b> beings <b>who</b> are reborn among human beings", "Few and Many"))}
"""))




G2.append(("acc-time", "Time words in the accusative", f"""
<p>A noun for a time, put in the <b>accusative</b>, works as an <b>adverb</b>: it tells us <b>when</b> or <b>for how long</b> something happens. (The traditional Pāḷi grammars list this as one of the uses of the accusative.)</p>
{ex(("pāpaṇiko <b>pubbaṇha-samayaṃ</b> sakkaccaṃ kammantaṃ adhiṭṭhāti", "a shopkeeper diligently applies himself to his work <b>in the morning</b>", "The Shopkeeper"),
    ("yaṃ’sa hoti <b>dīgha-rattaṃ</b> ahitāya dukkhāya", "which will be for his harm and suffering <b>for a long time</b>", "Sāḷha (1)"))}
"""))

G2.append(("compounds", "“And” compounds (dvanda)", f"""
<p>Two or more things can be joined in one compound to mean “X <b>and</b> Y”. Such a compound often takes the <b>neuter singular</b> ending:</p>
{ex(("ye labhanti tathāgata-ppaveditaṃ <b>dhamma-vinayaṃ</b> savanāya", "who get to hear the <b>Dhamma and Discipline</b> made known by the Tathāgata", "Few and Many"))}
<p>In the same text: <span lang="pi"><b>subhāsita-dubbhāsitassa</b></span> – of what is <b>well spoken and</b> what is <b>badly spoken</b>.</p>
"""))

G2.append(("sandhi", "Sandhi: doubled consonants", f"""
<p>Some words <b>double their first consonant</b> when something ending in a vowel is put before them (a prefix, or the first part of a compound):</p>
<ul class="rules">
<li class="rule"><div class="ex">a + <b>p</b>amāda → a<b>pp</b>amāda (heedfulness)</div>
<div class="ex">tathāgata + <b>p</b>avedita → tathāgata-<b>pp</b>avedita (made known by the Tathāgata)</div>
<div class="ex">na + <b>p</b>atiṭṭhāti → na<b>pp</b>atiṭṭhāti (is not established)</div></li></ul>
<p>Only certain words do this. For example, <span lang="pi">putta</span> (son) does not: <span lang="pi">sa + putta → saputta</span> (with his son).
These are mostly words that once began with two consonants (compare Sanskrit <i>pramāda</i>), so it is best to learn them as you meet them.</p>
{ex(("pañcahi, bhikkhave, dhammehi samannāgato bhikkhu cavati, <b>nappatiṭṭhāti</b> saddhamme", "possessing five qualities, monks, a bhikkhu falls away and <b>is not established</b> in the good Dhamma", "Falling Away"))}
"""))

# ---------- GRAMMAR III ----------

G3 = []

G3.append(("ka", "ko / kā / kiṃ – who? what?", f"""
<p>The question word has the stem <b>ka-</b>. It has the same endings as <span lang="pi">yo / yā / yaṃ</span>, but the neuter is <b>kiṃ</b>, and a few forms may begin with ki-.</p>
{table(["Masculine", "Neuter", "Feminine"], [
 ("nom", ["ko", "kiṃ", "kā"]), ("acc", ["kaṃ", "kiṃ", "kaṃ"]), ("ins", ["kena", "kena", "kāya"]),
 ("dat", ["kassa (kissa)", "kassa (kissa)", "kassā"]), ("abl", ["kamhā / kasmā", "kamhā / kasmā", "kāya"]),
 ("gen", ["kassa (kissa)", "kassa (kissa)", "kassā"]), ("loc", ["kamhi / kasmiṃ (kimhi / kismiṃ)", "kamhi / kasmiṃ (kimhi / kismiṃ)", "kassaṃ / kāyaṃ"])], first="Singular")}
{table(["Masculine", "Neuter", "Feminine"], [
 ("nom", ["ke", "kāni", "kā / kāyo"]), ("acc", ["ke", "kāni", "kā / kāyo"]), ("ins", ["kehi", "kehi", "kāhi"]),
 ("dat", ["kesaṃ / kesānaṃ", "kesaṃ / kesānaṃ", "kāsaṃ / kāsānaṃ"]), ("abl", ["kehi", "kehi", "kāhi"]),
 ("gen", ["kesaṃ / kesānaṃ", "kesaṃ / kesānaṃ", "kāsaṃ / kāsānaṃ"]), ("loc", ["kesu", "kesu", "kāsu"])], first="Plural")}
{ex(("taṃ <b>kiṃ</b> maññatha, Sāḷhā?", "<b>what</b> do you think, Sāḷha?", "Sāḷha (1)"),
    ("<b>kiṃ</b>-lakkhaṇaṃ viññāṇaṃ?", "<b>what</b> is the characteristic mark of consciousness?", "The Mark of Consciousness"))}
"""))

G3.append(("be", "“To be”: atthi, hoti, bhavati, natthi", f"""
{h("atthi – there is, exists")}
{table(["Singular", "Plural"], [("1st person", ["asmi / amhi", "asma / amha"]), ("2nd person", ["asi", "attha"]), ("3rd person", ["atthi", "santi"])], first="Person")}
<p>As a main verb, <b>atthi</b> says that something <b>exists</b>: “there is”.</p>
{ex(("<b>atthi</b> koci satto …?", "<b>is there</b> any being …?", "Not Transmigrating"),
    ("taṃ kiṃ maññatha, Sāḷhā, <b>atthi</b> lobho?", "what do you think, Sāḷha, <b>is there</b> greed?", "Sāḷha (1)"))}
{h("hoti – is, becomes")}
{table(["Singular", "Plural"], [("1st person", ["homi", "homa"]), ("2nd person", ["hosi", "hotha"]), ("3rd person", ["hoti", "honti"])], first="Person")}
<p><b>hoti</b> can also say that something exists, but it can also mean “<b>becomes</b>”, and it is the usual verb when “X <b>is</b> Y” is said with a verb:</p>
{ex(("cittaṃ, bhikkhave, abhāvitaṃ akammaniyaṃ <b>hoti</b>", "an undeveloped mind <b>is</b> unwieldy", "Unwieldy"))}
{h("bhavati – becomes, is")}
<p><b>bhavati</b> has the regular endings (<span lang="pi">bhavāmi, bhavasi, bhavati</span> …). In the present tense it usually means “becomes”.
In other tenses and moods it is often used where we would expect hoti: the future <span lang="pi">bhavissati</span> (will be), the optative <span lang="pi">bhaveyya</span> (would be).</p>
{h("natthi – there is not")}
<p><b>natthi</b> (also written <span lang="pi">n’atthi</span>) is <span lang="pi">na + atthi</span>: “there is not, does not exist”.</p>
{ex(("yadi … imamhā kāyā aññaṃ kāyaṃ saṅkamanto <b>natthi</b> …", "if … <b>there is no</b> one who transmigrates from this body to another …", "Not Transmigrating"))}
"""))


G3.append(("optative", "The optative (“would, should, might”)", f"""
{h("How it is made")}
<p>The optative endings are added to the present stem, and the last vowel of the stem drops: <span lang="pi">labha + eyya → labh<b>eyya</b></span>.</p>
{table(["Singular", "Plural"], [
 ("1st person (I / we)", ["labh|eyyāmi / labh|eyyaṃ", "labh|eyyāma"]),
 ("2nd person (you)", ["labh|eyyāsi (labh|eyya)", "labh|eyyātha"]),
 ("3rd person (he, she / they)", ["labh|eyya (labh|eyyāti)", "labh|eyyuṃ"])], first="Person")}
<p>The optative of <b>hoti</b> is made from <span lang="pi">bhava-</span>: <span lang="pi">bhaveyyāmi, bhaveyyāsi, bhaveyya, bhaveyyāma, bhaveyyātha, bhaveyyuṃ</span>.
More endings come in Grammar IV.</p>
{h("How it is used")}
<p>The optative speaks about something <b>not real yet</b>: what might happen, would happen, or should happen. In English we use <i>would, could, might, may, should</i>.</p>
<p><b>1. Something imagined</b>, or “if” (even without a word for “if”):</p>
{ex(("kusalaṃ ca h’idaṃ, bhikkhave, bhāvitaṃ ahitāya dukkhāya <b>saṃvatteyya</b>, n’āhaṃ evaṃ <b>vadeyyaṃ</b>", "if this developing of the wholesome <b>led</b> to harm and suffering, I <b>would</b> not <b>say</b> so", "Abandon the Unwholesome"),
    ("kocideva puriso padīpato padīpaṃ <b>padīpeyya</b>", "(suppose) a man <b>were to light</b> a lamp from a lamp", "Not Transmigrating"))}
<p>In the first example the first optative is the “if” part, and the second one says what would follow.</p>
<p><b>2. A gentle instruction</b> (“you should …”):</p>
{ex(("atha tumhe, Sāḷhā, upasampajja <b>vihareyyātha</b>", "then, Sāḷha, you <b>should</b> enter and <b>dwell</b> in them", "Sāḷha (2)"))}
"""))

G3.append(("imperative", "The imperative (commands)", f"""
<p>To tell someone to do something, add these endings to the present stem:</p>
{table(["Singular (you)", "Plural (you all)"], [("Ending", ["-:hi (or the bare stem)", "-tha"]),
 ("labhati (gets)", ["labh|āhi / labha", "labha|tha"]), ("gacchati (goes)", ["gacch|āhi / gaccha", "gaccha|tha"]),
 ("jānāti (knows)", ["jān|āhi", "jānā|tha"]), ("pajahati (gives up)", ["pajah|āhi / pajaha", "pajaha|tha"]),
 ("bhāveti (develops)", ["bhāve|hi", "bhāve|tha"]), ("karoti (does)", ["karo|hi", "karo|tha"])], first="Verb")}
<ul><li>In the singular, a short a becomes long before <b>-hi</b>: <span lang="pi">labh<b>ā</b>hi</span>. A stem in -a may also be used alone as a command: <span lang="pi">labha!</span></li>
<li>The plural looks <b>the same</b> as the present tense “you (all) …”. Only the context shows whether it is a statement or a command.</li></ul>
{ex(("akusalaṃ, bhikkhave, <b>pajahatha</b>", "<b>abandon</b> the unwholesome, monks!", "Abandon the Unwholesome"),
    ("kusalaṃ, bhikkhave, <b>bhāvetha</b>", "<b>develop</b> the wholesome, monks!", "Abandon the Unwholesome"),
    ("opammaṃ <b>karohī</b>’ti", "<b>give</b> an illustration!", "Not Transmigrating"))}
"""))

G3.append(("participle", "The present participle in -nt (“…ing”)", f"""
{h("How it is made")}
<p>Add <b>-nt-</b> to the present stem: <span lang="pi">gaccha- → gaccha<b>nt</b>-</span> (going), <span lang="pi">labha- → labha<b>nt</b>-</span> (getting).
Then add endings like those of a masculine noun in -a:</p>
{table(["Singular", "Plural"], [("nom", ["gacch|anto / gacch|aṃ", "gacch|antā"]), ("acc", ["gacch|antaṃ", "gacch|ante"])])}
{h("How it is used")}
<p><b>1. As a noun</b> – “one who is doing”:</p>
{ex(("imamhā kāyā aññaṃ kāyaṃ <b>saṅkamanto</b> natthi", "there is no <b>one who transmigrates</b> from this body to another", "Not Transmigrating"))}
<p><b>2. As an adjective</b> – describing a noun, like English “a man <i>coming</i>”. It agrees with the noun:</p>
{ex(("passeyya puratthima-disato purisaṃ <b>āgacchantaṃ</b>", "he would see a man <b>coming</b> from the eastern direction (accusative, like purisaṃ)", "The Mark of Consciousness"),
    ("kinnu kho so … padīpo padīpamhā <b>saṅkamanto</b>?", "is that lamp <b>passing over</b> from the (other) lamp?", "Not Transmigrating"))}
{tip("A participle can have its own object, like a verb: <span lang='pi'>aññaṃ kāyaṃ saṅkamanto</span> – passing over <b>to another body</b>.")}
"""))

G3.append(("e-o-verbs", "Verbs with stems in -e and -o", f"""
<p>Many verbs have a present stem ending in <b>-e</b>, and a few in <b>-o</b>. They take the same endings as -a verbs, but their vowel <b>never changes</b> (e and o have no short/long pair).</p>
{table(["bhāveti (develops)", "karoti (does)"], [
 ("1st person sing.", ["bhāve|mi", "karo|mi"]), ("2nd person sing.", ["bhāve|si", "karo|si"]), ("3rd person sing.", ["bhāve|ti", "karo|ti"]),
 ("1st person pl.", ["bhāve|ma", "karo|ma"]), ("2nd person pl.", ["bhāve|tha", "karo|tha"]), ("3rd person pl.", ["bhāve|nti", "karo|nti"])], first="Person")}
<p>The present participle is made in the same way: <span lang="pi">karo<b>nt</b>-</span> (also <span lang="pi">kara<b>nt</b>-</span>), <span lang="pi">dese<b>nt</b>-</span>.</p>
{h("Making something happen")}
<p>Verbs in -e often mean <b>to make something happen</b>. They are often paired with a simpler verb:</p>
{table(["-e verb"], [("bhavati – becomes", ["bhāveti – develops (makes become)"]), ("jāyati – is born", ["janeti – generates (makes be born)"])], first="Simple verb")}
{ex(("chandaṃ <b>janeti</b>", "he <b>generates</b> desire", "Finger Snap"),
    ("sakkā, bhikkhave, kusalaṃ <b>bhāvetuṃ</b>", "it is possible, monks, <b>to develop</b> the wholesome", "Abandon the Unwholesome"))}
"""))


G3.append(("yadi", "yadi – if", f"""
<p><b>yadi</b> means “if”.</p>
<p><b>With the optative</b>, the “if” is only imagined – “if it were so (but it isn’t)”:</p>
{ex(("<b>yadi</b> na <b>paṭisandaheyya</b>, mutto bhavissati pāpakehi kammehi", "<b>if</b> one <b>were</b> not <b>reborn</b>, one would be freed from evil deeds", "Not Transmigrating"))}
<p><b>Without the optative</b>, the speaker accepts the “if” at least for the sake of the argument:</p>
{ex(("<b>yadi</b> … imamhā kāyā aññaṃ kāyaṃ saṅkamanto <b>natthi</b> …", "<b>if</b> there <b>is</b> no one who transmigrates from this body to another …", "Not Transmigrating"))}
"""))

G3.append(("particles", "More little words: ci, kho, hi, eva, nu", f"""
{h("ci – any, some")}
<p>Added to the question words, <b>ci</b> makes them mean “any-” or “some-”:</p>
{table(["Meaning"], [("ko + ci → koci", ["anyone, someone"]), ("kiṃ + ci → kiñci", ["anything, something"]), ("kassa + ci → kassaci", ["of / to anyone"])], first="Form")}
{ex(("atthi <b>koci</b> satto …?", "is there <b>any</b> being …?", "Not Transmigrating"),
    ("<b>kocideva</b> puriso", "<b>some</b> man (ci + eva)", "Not Transmigrating"))}
{h("Words of emphasis")}
<p>These words add emphasis. They are hard to translate exactly, and are often left out in English.</p>
<ul>
<li><b>kho</b> – indeed, now, as for:
<span lang="pi">evameva <b>kho</b>, mahārāja, na ca saṅkamati</span> – just so, great king, it does not transmigrate (Not Transmigrating)</li>
<li><b>hi</b> – indeed, surely; sometimes “for, because”:
<span lang="pi">na <b>hi</b>, mahārāja</span> – no <b>indeed</b>, great king (Not Transmigrating)</li>
<li><b>eva</b> – just, only, indeed: <span lang="pi">evaṃ + eva → evameva</span> – just so</li>
<li><b>nu</b> – makes a question stronger (“then?”), or turns a statement into a question:
<span lang="pi">kiṃ + nu → <b>kinnu</b></span> – is it then …?;
<span lang="pi">na + nu → <b>nanu</b></span> – isn’t it so that …? (expecting “yes”)</li>
</ul>
{ex(("<b>nanu</b> mutto bhavissati pāpakehi kammehi?", "<b>would</b> one <b>not</b> be freed from evil deeds?", "Not Transmigrating"))}
"""))

G3.append(("sakka", "sakkā – it is possible", f"""
<p><b>sakkā</b> means “it is possible, one can”. It is used with an infinitive:</p>
{ex(("<b>sakkā</b>, bhikkhave, akusalaṃ <b>pajahituṃ</b>", "<b>it is possible</b>, monks, <b>to abandon</b> the unwholesome", "Abandon the Unwholesome"))}
"""))

G3.append(("yasma", "yasmā … tasmā – since … therefore", f"""
<p><b>yasmā</b> and <b>tasmā</b> are the ablatives of ya and ta (“from which”, “from that”). Used together they mean “<b>since</b> …, <b>therefore</b> …”:</p>
{ex(("<b>yasmā</b> ca kho, bhikkhave, sakkā akusalaṃ pajahituṃ, <b>tasm’</b>āhaṃ evaṃ vadāmi", "<b>because</b> it is possible to abandon the unwholesome, <b>therefore</b> I say so", "Abandon the Unwholesome"),
    ("<b>yasmā</b> ca kho, mahārāja, paṭisandahati, <b>tasmā</b> na parimutto pāpakehi kammehi", "<b>but since</b> one is reborn, <b>therefore</b> one is not freed from evil deeds", "Not Transmigrating"))}
"""))


G3.append(("compounds", "Compounds with hidden case meanings", f"""
<p>The first part of a compound has no ending, but it still has a relation to the second part, <b>as if</b> it were in a case. To translate, ask which case fits:</p>
{table(["Hidden case", "Meaning"], [("lobha-pakata", ["instrumental – by", "made <b>by</b> greed"]), ("lobha-ja", ["ablative – from", "born <b>of</b> greed"]),
 ("viññu-garahita", ["instrumental – by", "censured <b>by</b> the wise"]), ("saddhamma-savana", ["genitive – of", "hearing <b>of</b> the good Dhamma"]),
 ("kamma-nirodha", ["genitive – of", "the cessation <b>of</b> kamma"])], first="Compound")}
{ex(("<b>viññu-garahitā</b>, bhante", "<b>censured by the wise</b>, venerable sir", "Sāḷha (1)"))}
"""))

G3.append(("abl-to", "The ablative in -to (“from”)", f"""
<p>The ending <b>-to</b> added to a noun stem is another very common way to say “<b>from</b>”:</p>
{ex(("<b>padīpato</b> padīpaṃ padīpeyya", "would light a lamp <b>from a lamp</b>", "Not Transmigrating"),
    ("<b>puratthima-disato</b> purisaṃ āgacchantaṃ", "a man coming <b>from the eastern direction</b>", "The Mark of Consciousness"))}
"""))


G3.append(("sandhi", "Sandhi: ṃ before consonants and vowels", f"""
<ul class="rules">
<li class="rule"><b>1. Before a consonant, ṃ takes the nasal of that consonant’s group</b> (ṅ before k, g; ñ before c, j; n before t, d; m before p, b).
<div class="ex">ya<b>ṃ</b> + <b>c</b>a → ya<b>ñc</b>a</div><div class="ex">viññāṇa<b>ṃ</b> + <b>t</b>i → viññāṇa<b>n’t</b>i</div><div class="ex">eka-dhamma<b>ṃ</b> + <b>p</b>i → eka-dhamma<b>mp</b>i</div></li>
<li class="rule"><b>2. ṃ never stands between two vowels.</b> Before a vowel it becomes <b>m</b>.
<div class="ex">eta<b>ṃ</b> + <b>a</b>tthaṃ → eta<b>ma</b>tthaṃ</div><div class="ex">eva<b>ṃ</b> + <b>e</b>va → eva<b>me</b>va</div></li>
</ul>
"""))

# ---------- GRAMMAR IV ----------

G4 = []

G4.append(("ima", "ayaṃ / idaṃ – this: all the forms", f"""
<p>Grammar II gave the nominative and accusative. Here are all the forms. Many have a short alternative beginning with a- or e-.</p>
{table(["Masculine", "Neuter", "Feminine"], [
 ("nom", ["ayaṃ", "idaṃ / imaṃ", "ayaṃ"]), ("acc", ["imaṃ", "idaṃ / imaṃ", "imaṃ"]), ("ins", ["iminā / anena", "iminā / anena", "imāya"]),
 ("dat", ["imassa / assa", "imassa / assa", "imissā / imāya / assā"]), ("abl", ["imamhā / imasmā / asmā", "imamhā / imasmā / asmā", "imāya"]),
 ("gen", ["imassa / assa", "imassa / assa", "imissā / imāya / assā"]), ("loc", ["imasmiṃ / imamhi / asmiṃ", "imasmiṃ / imamhi / asmiṃ", "imissaṃ / imāyaṃ / assaṃ"])], first="Singular")}
{table(["Masculine", "Neuter", "Feminine"], [
 ("nom", ["ime", "imāni", "imā / imāyo"]), ("acc", ["ime", "imāni", "imā / imāyo"]), ("ins", ["imehi / ehi", "imehi / ehi", "imāhi"]),
 ("dat", ["imesaṃ / esaṃ", "imesaṃ / esaṃ", "imāsaṃ"]), ("abl", ["imehi / ehi", "imehi / ehi", "imāhi"]),
 ("gen", ["imesaṃ / esaṃ", "imesaṃ / esaṃ", "imāsaṃ"]), ("loc", ["imesu / esu", "imesu / esu", "imāsu"])], first="Plural")}
{ex(("<b>imamhā</b> kāyā aññaṃ kāyaṃ", "from <b>this</b> body to another (ablative)", "Not Transmigrating"),
    ("<b>imehi</b> kho, bhikkhave, pañcahi dhammehi samannāgato", "possessing <b>these</b> five qualities, monks (instrumental)", "Falling Away"),
    ("cattāro’<b>me</b> = cattāro + <b>ime</b>", "<b>these</b> four", "Defilements"))}
"""))


G4.append(("absolutive", "The absolutive in -tvā and -ya (“having done”)", f"""
<p>This form means “<b>having done</b>” something. It has <b>no endings</b> – it never changes. The book calls it the “gerund”; it is also called the absolutive.</p>
{h("-tvā (or -tvāna)")}
<p><b>1.</b> Verbs with a stem in <b>-a</b>: the a becomes i, as in the infinitive: <span lang="pi">labhati → labh<b>itvā</b></span>, <span lang="pi">bhavati → bhav<b>itvā</b></span>, <span lang="pi">garahati → garah<b>itvā</b></span>.</p>
<p><b>2.</b> Verbs with a stem in <b>-e</b>: add -tvā directly: <span lang="pi">neti → ne<b>tvā</b></span>, <span lang="pi">deseti → dese<b>tvā</b></span>.</p>
<p><b>3.</b> Other verbs: -tvā is added to the root, which often changes:</p>
{table(["Absolutive"], [("karoti (does)", ["katvā"]), ("gacchati (goes)", ["gantvā"]), ("suṇāti (hears)", ["sutvā"]), ("pivati (drinks)", ["pitvā"]),
 ("passati (sees)", ["disvā"]), ("deti (gives)", ["datvā"]), ("jānāti (knows)", ["ñatvā / jānitvā"]), ("labhati (gets)", ["laddhā (also labhitvā)"])], first="Verb")}
{h("-ya")}
<p>Verbs with a prefix often use <b>-ya</b> instead:</p>
{table(["Absolutive"], [("pariyādiyati (takes over)", ["pariyādāya – having overpowered"]), ("pajahati (abandons)", ["pahāya – having abandoned"])], first="Verb")}
{h("How it is used")}
<p>It shows an action that happens <b>before</b> the main verb, done by the same person. Translate “having done X, he …” or “he does X and …”:</p>
{ex(("āyuṃ kho pana <b>datvā</b> āyussa bhāginī hoti", "<b>having given</b> long life, she has a share in long life", "Suppavāsā"),
    ("attānaṃ upamaṃ <b>katvā</b>, na haneyya na ghātaye", "<b>having made</b> oneself the example, one should not kill nor cause to kill", "Friends, Fear and Sorrow"),
    ("purisassa cittaṃ <b>pariyādāya</b> tiṭṭhati", "<b>having overpowered</b> the mind of a man, it remains (= it obsesses his mind)", "Obsession of the Mind"))}
{tip("Like a verb, the absolutive can have its own object: <span lang='pi'>attānaṃ upamaṃ katvā</span>.")}
"""))

G4.append(("mana", "The present participle in -māna and -āna", f"""
<p>Besides <span lang="pi">-nt-</span> (Grammar III), there is a second present participle in <b>-māna</b>, added to the present stem:</p>
{table(["-māna participle"], [("gacchati (goes)", ["gaccha|māna – going"]), ("uppajjati (arises)", ["uppajja|māna – arising"]), ("bhāsati (speaks)", ["bhāsa|māna – speaking, reciting"]),
 ("deseti (teaches)", ["desaya|māna – teaching (-e becomes -aya)"])], first="Verb")}
<p>It is often called the “middle” participle, but in practice it means the same as the -nt form: <span lang="pi">gacchanto</span> or <span lang="pi">gacchamāno</span> – going.</p>
<p>A few verbs have <b>-āna</b> instead: <span lang="pi">anupādiyāno</span> – not clinging; <span lang="pi">sampajāno</span> – fully aware.</p>
<p>These participles take the endings of adjectives in -a, and can be used as nouns (“one who …”) or as adjectives:</p>
{ex(("bahum’pi ce sahitaṃ <b>bhāsamāno</b>", "even if <b>reciting</b> many of the texts", "Friends, Fear and Sorrow"),
    ("sammappajāno suvimutta-citto,<br><b>anupādiyāno</b> idha vā huraṃ vā", "fully understanding, with mind well freed, <b>not clinging</b> here or hereafter", "Friends, Fear and Sorrow"))}
"""))

G4.append(("fem-participle", "Feminine participles in -ī and -ā", f"""
<p>When a participle describes a woman, or means “<b>she who</b> …”:</p>
<ul><li>the <b>-nt</b> participle takes <b>-ī</b>, like <span lang="pi">nadī</span>: <span lang="pi">de<b>ntī</b></span> – she who gives; <span lang="pi">karo<b>ntī</b></span> – she who does;</li>
<li>the <b>-māna</b> participle takes <b>-ā</b>, like <span lang="pi">sālā</span>: <span lang="pi">gaccha<b>mānā</b></span> – she who goes.</li></ul>
{ex(("bhojanaṃ, Suppavāse, <b>dentī</b> ariya-sāvikā", "Suppavāsā, a noble woman disciple <b>who gives</b> a meal", "Suppavāsā"))}
"""))

G4.append(("optative", "More optative endings", f"""
<p>Besides the endings in Grammar III, the optative has two short endings for “he, she, one should …”, which you will meet often, especially in verse:</p>
<p><b>-e</b>: <span lang="pi">bhaj<b>e</b>, ghātay<b>e</b></span><br><b>-etha</b>: <span lang="pi">bhaj<b>etha</b>, labh<b>etha</b></span></p>
<p>Both mean the same as <span lang="pi">-eyya</span>: <span lang="pi" class="nw">bhaje = bhajetha = bhajeyya</span>.</p>
{ex(("na <b>bhaje</b> pāpake mitte", "one <b>should</b> not <b>associate</b> with bad friends (-e)", "Friends, Fear and Sorrow"),
    ("<b>bhajetha</b> mitte kalyāṇe", "one <b>should associate</b> with good friends (-etha)", "Friends, Fear and Sorrow"),
    ("na haneyya na <b>ghātaye</b>", "one should not kill nor <b>cause to kill</b> (-e)", "Friends, Fear and Sorrow"))}
"""))

G4.append(("numerals", "Numbers 1 to 5", f"""
<p>The stems are: <b>eka</b> (1), <b>dvi</b> (2), <b>ti</b> (3), <b>catu</b> (4), <b>pañca</b> (5).</p>
{h("eka – one")}
<p><b>eka</b> takes the endings of <span lang="pi">so / sā / taṃ</span>. In the singular it means “one”; in the plural (<span lang="pi">eke</span>) it means “<b>some</b>”.</p>
{table(["Masculine", "Neuter", "Feminine"], [
 ("nom", ["eko", "ekaṃ", "ekā"]), ("acc", ["ekaṃ", "ekaṃ", "ekaṃ"]), ("ins", ["ekena", "ekena", "ekāya"]),
 ("dat", ["ekassa", "ekassa", "ekissā (ekāya)"]), ("abl", ["ekamhā / ekasmā", "ekamhā / ekasmā", "ekāya"]),
 ("gen", ["ekassa", "ekassa", "ekissā (ekāya)"]), ("loc", ["ekamhi / ekasmiṃ", "ekamhi / ekasmiṃ", "ekissaṃ (ekāyaṃ)"])], first="Singular")}
{table(["Masculine", "Neuter", "Feminine"], [
 ("nom", ["eke", "ekāni", "ekā / ekāyo"]), ("acc", ["eke", "ekāni", "ekā / ekāyo"]), ("ins", ["ekehi", "ekehi", "ekāhi"]),
 ("dat", ["ekesaṃ", "ekesaṃ", "ekāsaṃ"]), ("abl", ["ekehi", "ekehi", "ekāhi"]),
 ("gen", ["ekesaṃ", "ekesaṃ", "ekāsaṃ"]), ("loc", ["ekesu", "ekesu", "ekāsu"])], first="Plural")}
{h("dvi, ti, catu, pañca")}
<p><b>ti</b> and <b>catu</b> have different forms for each gender. <b>dvi</b>, <b>pañca</b> and the higher numbers have one set of forms for all genders.</p>
{table(["dvi (2)", "ti (3) m. / n. / f.", "catu (4) m. / n. / f.", "pañca (5)"], [
 ("nom", ["dve / duve", "tayo / tīṇi / tisso", "cattāro, caturo / cattāri / catasso", "pañca"]),
 ("acc", ["dve / duve", "tayo / tīṇi / tisso", "cattāro, caturo / cattāri / catasso", "pañca"]),
 ("ins", ["dvīhi", "tīhi", "catūhi", "pañcahi"]),
 ("dat", ["dvinnaṃ / duvinnaṃ", "tiṇṇaṃ, tiṇṇannaṃ / f. tissannaṃ", "catunnaṃ / f. catassannaṃ", "pañcannaṃ"]),
 ("abl", ["dvīhi", "tīhi", "catūhi", "pañcahi"]),
 ("gen", ["dvinnaṃ / duvinnaṃ", "tiṇṇaṃ, tiṇṇannaṃ / f. tissannaṃ", "catunnaṃ / f. catassannaṃ", "pañcannaṃ"]),
 ("loc", ["dvīsu", "tīsu", "catūsu", "pañcasu"])], first="Case")}
{ex(("<b>tīhi</b>, bhikkhave, aṅgehi samannāgato", "possessing <b>three</b> factors, monks (instrumental)", "The Shopkeeper"),
    ("<b>tīṇi</b>’māni, bhikkhave, nidānāni", "there are these <b>three</b> causes, monks (neuter nominative)", "Causes"),
    ("<b>cattāri</b> ṭhānāni deti", "she gives <b>four</b> things (neuter accusative)", "Suppavāsā"),
    ("<b>eke</b> samaṇa-brāhmaṇā", "<b>some</b> ascetics and brahmins (masculine plural)", "Defilements"))}
"""))

G4.append(("sabba-para", "sabba (all) and para (other)", f"""
<p><b>sabba</b> (all) and <b>para</b> (other) take the endings of the pronouns (<span lang="pi">te, tesaṃ</span> …), not of the nouns:
<span lang="pi">sabbe</span> (all, masculine plural), <span lang="pi">sabbāni</span> (neuter), <span lang="pi">sabbā</span> (feminine), <span lang="pi">sabbesaṃ</span> (of all), <span lang="pi">paresaṃ</span> (of others).</p>
{ex(("<b>sabbe</b> tasanti daṇḍassa", "<b>all</b> tremble at the rod", "Friends, Fear and Sorrow"),
    ("<b>sabbesaṃ</b> jīvitaṃ piyaṃ", "life is dear <b>to all</b>", "Friends, Fear and Sorrow"),
    ("gopo’va gāvo gaṇayaṃ <b>paresaṃ</b>", "like a cowherd counting the cattle <b>of others</b>", "Friends, Fear and Sorrow"))}
"""))


G4.append(("iva", "iva / ’va – like, as", f"""
<p><b>iva</b> means “<b>like, as</b>”. It is used in comparisons, and it comes <b>after</b> the word it compares. It usually appears in its short form <b>’va</b>:</p>
{ex(("gopo’<b>va</b> gāvo gaṇayaṃ paresaṃ", "<b>like</b> a cowherd counting the cattle of others (gopo + iva)", "Friends, Fear and Sorrow"))}
{tip("’va can also be a short form of <b>eva</b> (just, indeed): <span lang='pi'>ete’va sattā</span> = <span lang='pi'>ete eva sattā</span> (Few and Many). Context tells us which one it is.")}
"""))

G4.append(("ce", "ce – if", f"""
<p><b>ce</b> is another word for “<b>if</b>”. It is a clitic, so it never stands first: it comes after the first word of its clause.</p>
{ex(("bahum’pi <b>ce</b> sahitaṃ bhāsamāno … na bhāgavā sāmaññassa hoti", "<b>even if</b> he recites many of the texts …, he has no share in the recluse’s life", "Friends, Fear and Sorrow"),
    ("appam’pi <b>ce</b> sahitaṃ bhāsamāno … sa bhāgavā sāmaññassa hoti", "<b>even if</b> he recites few of the texts …, he has a share in the recluse’s life", "Friends, Fear and Sorrow"))}
<p>With the optative, <b>ce</b> describes something imagined. The optative of <b>atthi</b> is useful here: <span lang="pi"><b>assaṃ</b></span> – I would be; <span lang="pi"><b>assa</b></span> (or <span lang="pi">siyā</span>) – he / she would be; <span lang="pi"><b>assu</b></span> – they would be.</p>
"""))

# ---------- GRAMMAR V ----------

G5 = []

G5.append(("personal", "ahaṃ and tvaṃ – I, we, you", f"""
<p>The pronouns for “I” and “you” have the same forms for all genders. Forms in brackets are less common.</p>
{table(["ahaṃ – I", "mayaṃ – we"], [
 ("nom", ["ahaṃ", "mayaṃ (amhe)"]), ("acc", ["maṃ (mamaṃ)", "amhe (amhākaṃ, asme)"]), ("ins", ["mayā", "amhehi (amhebhi)"]),
 ("dat", ["mama / mayhaṃ (mamaṃ, amhaṃ)", "amhākaṃ (asmākaṃ, amhaṃ)"]), ("abl", ["mayā", "amhehi (amhebhi)"]),
 ("gen", ["mama / mayhaṃ (mamaṃ, amhaṃ)", "amhākaṃ (asmākaṃ, amhaṃ)"]), ("loc", ["mayi", "amhesu"])], first="Case")}
{table(["tvaṃ – you (one)", "tumhe – you (many)"], [
 ("nom", ["tvaṃ (tuvaṃ)", "tumhe"]), ("acc", ["taṃ / tvaṃ (tavaṃ, tuvaṃ)", "tumhe (tumhākaṃ)"]), ("ins", ["tayā (tvayā)", "tumhehi (tumhebhi)"]),
 ("dat", ["tava / tuyhaṃ (tumhaṃ)", "tumhākaṃ (tumhaṃ)"]), ("abl", ["tayā (tvayā)", "tumhehi (tumhebhi)"]),
 ("gen", ["tava / tuyhaṃ (tumhaṃ)", "tumhākaṃ (tumhaṃ)"]), ("loc", ["tayi (tvayi)", "tumhesu"])], first="Case")}
{ex(("yaṃ kho <b>tvaṃ</b>, Sīvaka, … pajānāsi", "since <b>you</b>, Sīvaka, know … (nominative)", "Directly Visible"),
    ("upāsakaṃ <b>maṃ</b>, bhante, bhagavā dhāretu", "let the Blessed One consider <b>me</b> a lay follower (accusative)", "Directly Visible"),
    ("etaṃ <b>mama</b>", "this is <b>mine</b> (genitive)", "The Characteristic of Nonself"),
    ("yo <b>amhākaṃ</b> rāja-putto … taṃ <b>mayaṃ</b> diguṇaṃ daṇḍemā’ti", "whatever prince <b>of ours</b> …, <b>we</b> punish him doubly (the king speaks of himself as “we”)", "Knowingly or Unknowingly"))}
"""))

G5.append(("enclitic", "The short forms me, te, no, vo", f"""
<p>Besides the full forms, “I” and “you” have short forms. Like other clitics, they <b>never stand first</b> in a sentence. Each one can stand for several cases, so the sentence tells us which one is meant:</p>
{table(["Short form", "Cases"], [
 ("I", ["me", "instrumental, dative, genitive"]), ("we", ["no", "accusative, instrumental, dative, genitive"]),
 ("you (one)", ["te", "instrumental, dative, genitive"]), ("you (many)", ["vo", "accusative, instrumental, dative, genitive"])], first="Meaning")}
{ex(("atthi <b>me</b> ajjhattaṃ lobho", "there is greed <b>in me</b> (genitive)", "Directly Visible"),
    ("eso <b>me</b> attā", "this is <b>my</b> self (genitive)", "The Characteristic of Nonself"),
    ("yathā <b>te</b> khameyya", "as it may seem good <b>to you</b> (dative)", "Directly Visible"))}
{tip("Don’t confuse <span lang='pi'>te</span> “to you” with <span lang='pi'>te</span> “they, those” (Grammar II), or <span lang='pi'>no</span> “us” with <span lang='pi'>no</span> “not”.")}
"""))

G5.append(("vant", "Words in -vant and -mant (“having …”)", f"""
<p>The ending <b>-vant</b> (or <b>-mant</b>) means “<b>having</b>, possessing”: <span lang="pi">sīla<b>vant</b></span> – having virtue, virtuous; <span lang="pi">vaṇṇa<b>vant</b></span> – having colour, colourful. Such words are used as adjectives and as nouns. -mant words have the same endings, with m instead of v.</p>
{h("Masculine: sīlavant (virtuous)")}
{table(["Singular", "Plural"], [
 ("nom", ["sīlav|ā (sīlav|anto)", "sīlav|anto / sīlav|antā"]), ("acc", ["sīlav|antaṃ", "sīlav|ante / sīlav|anto"]),
 ("ins", ["sīlav|atā / sīlav|antena", "sīlav|antehi"]), ("dat", ["sīlav|ato / sīlav|antassa", "sīlav|ataṃ / sīlav|antānaṃ"]),
 ("abl", ["sīlav|atā / sīlav|antā", "sīlav|antehi"]), ("gen", ["sīlav|ato / sīlav|antassa", "sīlav|ataṃ / sīlav|antānaṃ"]),
 ("loc", ["sīlav|ati / sīlav|ante", "sīlav|antesu"]), ("voc", ["sīlav|a / sīlav|ā", "sīlav|anto / sīlav|antā"])], first="Case")}
<p>Three stems are used: <b>-vā</b> in the nominative singular, <b>-vat-</b> in some short forms (<span lang="pi">sīlavatā, sīlavato</span>), and <b>-vant-</b> everywhere else. The forms with -vant- + the endings of <span lang="pi">dhamma</span> are always possible.</p>
<p><b>Neuter:</b> like the masculine, except nominative and accusative: <span lang="pi">sīlavaṃ / sīlavantaṃ</span>, plural <span lang="pi">sīlavantāni</span>.
<b>Feminine:</b> add -ī, and take the endings of <span lang="pi">nadī</span>: <span lang="pi">sīlavatī</span> or <span lang="pi">sīlavantī</span>.</p>
{ex(("appamādena <b>Maghavā</b> devānaṃ seṭṭhataṃ gato", "by heedfulness <b>Maghavā</b> (Indra) reached the highest place among the gods (maghavant, nominative)", "Heedfulness, Flowers and Fools"),
    ("upāsakaṃ maṃ, bhante, <b>bhagavā</b> dhāretu", "let <b>the Blessed One</b> consider me a lay follower (bhagavant, nominative)", "Directly Visible"),
    ("yathāpi ruciraṃ pupphaṃ <b>vaṇṇavantaṃ</b>", "like a beautiful flower, <b>full of colour</b> (neuter nominative)", "Heedfulness, Flowers and Fools"),
    ("na <b>bhāgavā</b> sāmaññassa hoti", "he has <b>no share</b> in the recluse’s life (bhāgavant, nominative)", "Friends, Fear and Sorrow"))}
{tip("<span lang='pi'>arahant</span> (arahant, worthy one) is declined the same way, but its nominative singular is <span lang='pi'><b>arahaṃ</b></span> (or <span lang='pi'>arahā</span>): <span lang='pi'>tathāgato <b>arahaṃ</b> sammā-sambuddho</span> (Turning the Wheel).")}
"""))

G5.append(("participle", "The present participle: all the forms", f"""
<p>Grammar III gave the nominative and accusative of the -nt participle. The other forms are like those of <span lang="pi">sīlavant</span>, with <b>-at-</b> in the short forms:</p>
{table(["Singular", "Plural"], [
 ("nom", ["gacch|anto / gacch|aṃ", "gacch|anto / gacch|antā"]), ("acc", ["gacch|antaṃ", "gacch|ante / gacch|anto"]),
 ("ins", ["gacch|atā", "gacch|antehi"]), ("dat", ["gacch|ato", "gacch|ataṃ / gacch|antānaṃ"]),
 ("abl", ["gacch|atā", "gacch|antehi"]), ("gen", ["gacch|ato", "gacch|ataṃ / gacch|antānaṃ"]),
 ("loc", ["gacch|ati / gacch|ante", "gacch|antesu"]), ("voc", ["gacch|aṃ / gacch|anta", "gacch|anto / gacch|antā"])], first="Case")}
<p><b>Neuter:</b> nominative and accusative <span lang="pi">gacchantaṃ</span>, plural <span lang="pi">gacchantāni</span>. <b>Feminine</b> (Grammar IV): <span lang="pi">gacchantī</span>, like <span lang="pi">nadī</span>.</p>
{ex(("dīghā <b>jāgarato</b> ratti", "long is the night <b>for one who is awake</b> (dative singular)", "Heedfulness, Flowers and Fools"),
    ("dīgho bālānaṃ saṃsāro, saddhammaṃ <b>avijānataṃ</b>", "long is saṃsāra for fools <b>who do not know</b> the good Dhamma (dative plural)", "Heedfulness, Flowers and Fools"),
    ("evaṃ subhāsitā vācā, aphalā hoti <b>akubbato</b>", "so well-spoken words are fruitless <b>for one who does not practise</b> them (dative singular)", "Heedfulness, Flowers and Fools"),
    ("gopo’va gāvo <b>gaṇayaṃ</b> paresaṃ", "like a cowherd <b>counting</b> the cattle of others (short nominative in -aṃ)", "Friends, Fear and Sorrow"))}
{tip("The locative singular <span lang='pi'>gacchati</span> looks just like the verb <span lang='pi'>gacchati</span> (he goes). The sentence shows which one it is.")}
"""))

G5.append(("past-participle", "The past participle in -ta and -na", f"""
<p>The past participle means “<b>done</b>, having been done” (with most verbs) or “<b>having gone, having become</b>” (with verbs of motion and change). It is made by adding <b>-ta</b> (sometimes <b>-ita</b>) or <b>-na</b> to the root. The root often changes, so it is best to learn each form as it comes:</p>
{table(["Root", "Past participle"], [
 ("suṇāti (hears)", ["√su", "suta – heard"]), ("bhavati (becomes)", ["√bhū", "bhūta – become"]), ("gacchati (goes)", ["√gam", "gata – gone"]),
 ("labhati (gets)", ["√labh", "laddha – got"]), ("passati (sees)", ["√dis", "diṭṭha – seen"]), ("garahati (blames)", ["√garah", "garahita – blamed"]),
 ("deti (gives)", ["√dā", "dinna – given"]), ("uppajjati (arises)", ["√pad", "uppanna – arisen"]), ("chindati (cuts)", ["√chid", "chinna – cut"])], first="Verb")}
<p>It takes the endings of <span lang="pi">dhamma</span> (masculine), <span lang="pi">rūpa</span> (neuter) and <span lang="pi">sālā</span> (feminine), and agrees with its noun.</p>
{h("How it is used")}
<p><b>1. As an adjective</b>, before or after its noun, or after “is”:</p>
{ex(("appamādaṃ pasaṃsanti, pamādo <b>garahito</b> sadā", "they praise heedfulness; heedlessness is always <b>blamed</b>", "Heedfulness, Flowers and Fools"),
    ("yehi upakkilesehi <b>upakkiliṭṭhā</b> eke samaṇa-brāhmaṇā", "some ascetics and brahmins, <b>defiled</b> by these defilements (the instrumental shows “by what”)", "Defilements"))}
<p><b>2. As a noun</b>: with a verb like <span lang="pi">gacchati</span> it names the one who did it; with a verb like <span lang="pi">deti</span>, the thing it was done to:</p>
{ex(("<b>tathāgato</b> arahaṃ sammā-sambuddho", "<b>the Tathāgata</b> (tathā + gata, “the one thus gone”)", "Turning the Wheel"),
    ("yo hi koci manussesu <b>adinnaṃ</b> upajīvati", "whoever among men lives by <b>what is not given</b> (a + dinna)", "Vāseṭṭha"))}
<p><b>3. In place of a past verb:</b> <span lang="pi">devānaṃ seṭṭhataṃ <b>gato</b></span> – he <b>went</b> to the highest place among the gods (Heedfulness, Flowers and Fools).</p>
"""))

G5.append(("vasettha", "yo hi koci, “living by”, X na Y", f"""
<p><b>1. yo hi koci – whoever.</b> <span lang="pi">yo</span> (who) + <span lang="pi">hi</span> (indeed) + <span lang="pi">koci</span> (anyone). A locative plural after it means “<b>among</b>”:</p>
{ex(("<b>yo hi koci</b> manussesu", "<b>whoever</b> among men", "Vāseṭṭha"))}
<p><b>2. Living by something</b> is said in two ways: <span lang="pi"><b>upajīvati</b></span> with the <b>accusative</b>, or <span lang="pi"><b>jīvati</b></span> with the <b>instrumental</b>:</p>
{ex(("go-rakkhaṃ <b>upajīvati</b>", "he <b>lives by</b> cattle-keeping (accusative)", "Vāseṭṭha"),
    ("puthu-sippena <b>jīvati</b>", "he <b>lives by</b> various crafts (instrumental)", "Vāseṭṭha"))}
<p><b>3. X, na Y – X, not Y:</b></p>
{ex(("“rājā” eso, <b>na</b> brāhmaṇo", "he is a “king”, <b>not</b> a brahmin", "Vāseṭṭha"))}
"""))

G5.append(("thana", "ṭhānaṃ and aṭṭhānaṃ – possible and impossible", f"""
<p><b>ṭhānaṃ</b> means “place”. <span lang="pi">ṭhānaṃ … vijjati yaṃ …</span>, literally “a place is found that …”, means “<b>it is possible</b> that …”.
Its opposite <b>aṭṭhānaṃ</b> (a + ṭhānaṃ, “no place”) means “<b>it is impossible</b>”. <b>anavakāso</b> (“no opportunity”) says the same:</p>
{ex(("<b>ṭhānaṃ</b> kho etaṃ, brāhmaṇa, <b>vijjati</b> yaṃ sappuriso sappurisaṃ jāneyya", "<b>it is possible</b>, brahmin, that a good person could know a good person", "Vassakāra"),
    ("<b>aṭṭhānaṃ</b> kho etaṃ, brāhmaṇa, <b>anavakāso</b> yaṃ asappuriso asappurisaṃ jāneyya", "<b>it is impossible</b>, brahmin, <b>there is no chance</b> that a bad person could know a bad person", "Vassakāra"))}
{tip("The verb after <span lang='pi'>yaṃ</span> is in the optative: <span lang='pi'>jāneyya</span> – could know.")}
"""))

G5.append(("sa", "The prefix sa- “with”", f"""
<p><b>sa-</b> before a noun means “<b>with, having</b>”. Its opposite is <b>a-</b> (or <b>an-</b>, <b>nir-</b>) – “without”. Many pairs in our readings are built this way:</p>
{table(["with …", "without …"], [
 ("kiñcana (attachment)", ["sakiñcana – having attachments", "akiñcana – without attachments"]),
 ("āsava (taint)", ["sāsava – with taints", "anāsava – without taints"]),
 ("āmisa (material things)", ["sāmisa – material, worldly", "nirāmisa – spiritual"]),
 ("phala (fruit)", ["saphala – fruitful", "aphala – fruitless"]),
 ("gandha (fragrance)", ["sagandhaka – fragrant", "agandhaka – without fragrance"])], first="Noun")}
{ex(("“bhovādi” nāma so hoti, sace hoti <b>sakiñcano</b>", "he is just a “sir-sayer”, if he is one <b>with attachments</b>", "Vāseṭṭha"),
    ("evaṃ subhāsitā vācā, <b>saphalā</b> hoti sakubbato", "so well-spoken words are <b>fruitful</b> for one who practises them", "Heedfulness, Flowers and Fools"))}
"""))

G6 = []

G6.append(("an-stems", "Nouns in -an: attā and rājā", f"""
<p>Some masculine nouns have a stem in <b>-an</b>. Their nominative singular ends in <b>-ā</b>, so they look like feminine nouns, but they are masculine. Glossaries list them with -an (<span lang="pi">attan, rājan, brahman</span>) to tell them apart.</p>
{h("attan – self")}
{table(["Singular", "Plural"], [
 ("nom", ["att|ā", "att|āno"]), ("acc", ["att|ānaṃ / att|aṃ", "att|āno"]), ("ins", ["att|anā / att|ena", "att|anehi"]),
 ("dat", ["att|ano", "att|ānaṃ"]), ("abl", ["att|anā", "att|anehi"]), ("gen", ["att|ano", "att|ānaṃ"]),
 ("loc", ["att|ani", "att|anesu"]), ("voc", ["att|a / att|ā", "att|āno"])], first="Case")}
{h("rājan – king")}
{table(["Singular", "Plural"], [
 ("nom", ["rāj|ā", "rāj|āno"]), ("acc", ["rāj|ānaṃ / rāj|aṃ", "rāj|āno"]), ("ins", ["raññ|ā / rāj|inā", "rāj|ūhi / rāj|ehi"]),
 ("dat", ["raññ|o / rāj|ino", "raññ|aṃ / rāj|ūnaṃ"]), ("abl", ["raññ|ā", "rāj|ūhi / rāj|ehi"]), ("gen", ["raññ|o / rāj|ino", "raññ|aṃ / rāj|ūnaṃ"]),
 ("loc", ["rāj|ini / raññ|e", "rāj|ūsu"]), ("voc", ["rāj|a / rāj|ā", "rāj|āno"])], first="Case")}
{ex(("<b>rājā</b> vā Māgadho Seniyo Bimbisāro nimantito", "or has <b>King</b> Seniya Bimbisāra of Magadha been invited? (nominative)", "Sela"),
    ("Tathāgatassa ca arahato sammā-sambuddhassa, <b>rañño</b> ca cakka-vattissa", "of the Tathāgata …, and of <b>the king</b> who is a wheel-turner (genitive)", "Two People"),
    ("yāy’<b>attānaṃ</b> na tāpaye", "(speech) by which one does not torment <b>oneself</b> (accusative)", "Well Spoken"))}
"""))

G6.append(("in-stems", "Nouns in -in: maccharī", f"""
<p>Nouns and adjectives with a stem in <b>-in</b> have a nominative singular in <b>-ī</b>. Glossaries list them with -in (<span lang="pi">maccharin, cakkavattin, bhovādin</span>), to tell them apart from feminine nouns in -ī.</p>
{h("maccharin – miser")}
{table(["Singular", "Plural"], [
 ("nom", ["macchar|ī", "macchar|ino / macchar|ī"]), ("acc", ["macchar|inaṃ / macchar|iṃ", "macchar|ino / macchar|ī"]),
 ("ins", ["macchar|inā", "macchar|īhi"]), ("dat", ["macchar|ino / macchar|issa", "macchar|īnaṃ"]),
 ("abl", ["macchar|inā / macchar|imhā", "macchar|īhi"]), ("gen", ["macchar|ino / macchar|issa", "macchar|īnaṃ"]),
 ("loc", ["macchar|ini / macchar|imhi", "macchar|īsu"]), ("voc", ["macchar|i", "macchar|ino / macchar|ī"])], first="Case")}
{ex(("sabbe <b>maccharino</b> loke cāgena atirocati", "by generosity he outshines all <b>the misers</b> in the world (accusative plural)", "Sumanā"),
    ("<b>macchariṃ</b> adhigaṇhāti", "he surpasses <b>the miser</b> (accusative singular)", "Sumanā"),
    ("rājā ca <b>cakka-vattī</b> … rañño ca <b>cakka-vattissa</b>", "the <b>wheel-turning</b> king … of the <b>wheel-turning</b> king (nominative, genitive)", "Two People"),
    ("manujassa <b>pamatta-cārino</b>", "of a human <b>living heedlessly</b> (genitive singular)", "Craving"))}
"""))

G6.append(("mahant", "mahant, santo and bhavant", f"""
<p><b>1. mahant – great</b> is declined like <span lang="pi">sīlavant</span> (Grammar V), but its nominative is <span lang="pi"><b>mahā</b></span>, singular and plural: <span lang="pi"><b>mahatā</b> bhikkhu-saṅghena</span> – with a <b>large</b> Saṅgha of bhikkhus (Sela). In compounds it is <span lang="pi">mahā-</span>: <span lang="pi">mahā-yañño</span> – a great sacrifice.</p>
<p><b>2. santo – the good.</b> <span lang="pi">sant</span> is the present participle of <span lang="pi">atthi</span>. It means “<b>existing</b>”, and also, as a noun, “<b>a good person</b>”. The nominative is <span lang="pi">santo</span> in the singular and in the plural. The context shows which meaning is meant:</p>
{ex(("āhu <b>santo</b>", "<b>the good</b> say (nominative plural)", "Well Spoken"),
    ("<b>santaṃ</b> vā ajjhattaṃ rāgaṃ", "when there <b>is</b> lust within (“existing”, accusative)", "Directly Visible (2)"))}
<p><b>3. bhavant – master, sir</b> is a polite form of address, from the participle of <span lang="pi">bhavati</span>. <span lang="pi">bhante</span> and <span lang="pi">bho</span> are forms of the same word. The forms we meet:</p>
{table(["Singular", "Plural"], [
 ("nom", ["bhavaṃ", "bhavanto / bhonto"]), ("acc", ["bhavantaṃ", "bhavante"]), ("ins", ["bhotā", "bhavantehi"]),
 ("dat", ["bhoto", "bhavataṃ / bhavantānaṃ"]), ("gen", ["bhoto", "bhavataṃ / bhavantānaṃ"]), ("voc", ["bhavaṃ / bho", "bhonto"])], first="Case")}
{ex(("kiṃ nu kho <b>bhoto</b> Keṇiyassa āvāho vā bhavissati", "is <b>Master</b> Keṇiya having a marriage? (genitive: “of Master Keṇiya”)", "Sela"),
    ("upāsakaṃ maṃ <b>bhavaṃ</b> Gotamo dhāretu", "let <b>Master</b> Gotama consider me a lay follower (nominative)", "Directly Visible (2)"))}
"""))

G6.append(("manas-dhatu", "mano (mind) and dhātu (element)", f"""
<p><b>1. Nouns in -as</b>, such as <span lang="pi">manas</span> (mind, masculine) and <span lang="pi">cetas</span> (mind, thought, neuter), have some forms of their own in the singular. Their other forms, and the whole plural, are like <span lang="pi">rūpa</span>.</p>
{table(["Singular"], [
 ("nom", ["man|o / man|aṃ"]), ("acc", ["man|o / man|aṃ"]), ("ins", ["man|asā / man|ena"]), ("dat", ["man|aso / man|assa"]),
 ("abl", ["man|asā / man|amhā"]), ("gen", ["man|aso / man|assa"]), ("loc", ["man|asi / man|e"])], first="Case")}
{ex(("evaṃ <b>cetaso</b> parivitakko udapādi", "this course of thought arose in <b>(your) mind</b> (genitive)", "Soṇa"))}
<p><b>2. Feminine nouns in -u</b>, such as <span lang="pi">dhātu</span> (element), are rare. Most of their singular forms end in <b>-uyā</b>:</p>
{table(["Singular", "Plural"], [
 ("nom", ["dhāt|u", "dhāt|u / dhāt|uyo"]), ("acc", ["dhāt|uṃ", "dhāt|u / dhāt|uyo"]), ("ins", ["dhāt|uyā", "dhāt|ūhi"]),
 ("dat", ["dhāt|uyā", "dhāt|ūnaṃ"]), ("abl", ["dhāt|uyā", "dhāt|ūhi"]), ("gen", ["dhāt|uyā", "dhāt|ūnaṃ"]),
 ("loc", ["dhāt|uyā / dhāt|uyaṃ", "dhāt|ūsu"])], first="Case")}
{ex(("gacchaṃ <b>ākāsa-dhātuyā</b>", "moving <b>through the space element</b> (locative)", "Sumanā"))}
"""))

G6.append(("aorist", "The past tense (aorist)", f"""
<p>The past tense (“aorist”) has two main types. Many verbs also add <b>a-</b> before the root (the “augment”).</p>
{h("1. The addasā type")}
{table(["Singular", "Plural"], [
 ("1st", ["addas|aṃ", "addas|āma"]), ("2nd", ["addas|ā", "addas|atha"]), ("3rd", ["addas|ā", "addas|uṃ"])], first="Person")}
<p>From <span lang="pi">passati</span> (√dis, sees). <span lang="pi">gacchati</span> has <span lang="pi">agamā</span> (he went) in the same way.</p>
{h("2. The upasaṅkami type (the most common)")}
{table(["Singular", "Plural"], [
 ("1st", ["upasaṅkam|iṃ", "upasaṅkam|imha"]), ("2nd", ["upasaṅkam|i", "upasaṅkam|ittha"]), ("3rd", ["upasaṅkam|i", "upasaṅkam|iṃsu"])], first="Person")}
<p>With a prefix, the augment comes between the prefix and the root: <span lang="pi">pa + a + visi → pāvisi</span> (he entered). <span lang="pi">atthi</span> (is) has <span lang="pi">āsi</span> (he was), and <span lang="pi">hoti</span> has <span lang="pi">ahosi</span>. The root vac (say) has <span lang="pi">avoca</span> (he said).</p>
{ex(("<b>addasā</b> kho Selo brāhmaṇo …", "the brahmin Sela <b>saw</b> …", "Sela"),
    ("evaṃ cetaso parivitakko <b>udapādi</b>", "this course of thought <b>arose</b> in your mind", "Soṇa"),
    ("bhagavatā saddhiṃ <b>sammodi</b> … ekamantaṃ <b>nisīdi</b>", "he <b>exchanged greetings</b> with the Blessed One … and <b>sat down</b> to one side", "Directly Visible (2)"),
    ("Keṇiyaṃ jaṭilaṃ etad-<b>avoca</b> … Selassa brāhmaṇassa etad-<b>ahosi</b>", "he <b>said</b> this to Keṇiya … this <b>occurred</b> to the brahmin Sela", "Sela"))}
"""))

G6.append(("pp-instr", "“Done by me”: the past participle with the instrumental", f"""
<p>A very common sentence: the past participle (Grammar V) agrees with the <b>thing done</b> (in the nominative), and the <b>doer</b> is in the instrumental (or the short form <span lang="pi">me</span>). It is like English “X has been done by Y”, and usually means “Y has done X”:</p>
{ex(("so <b>me nimantito</b> svātanāya", "he <b>has been invited by me</b> for tomorrow, I have invited him", "Sela"),
    ("api ca kho <b>me</b> mahā-yañño <b>paccupaṭṭhito</b> atthi", "but <b>I have prepared</b> a great sacrifice", "Sela"))}
<p>If nothing is named as the thing done, the participle is neuter singular: <span lang="pi">evaṃ <b>me sutaṃ</b></span> – thus <b>have I heard</b>.</p>
"""))

G6.append(("yena-tena", "yena … tena, saddhiṃ and parivuta", f"""
<p><b>1. yena X tena …</b> with a verb of motion means “<b>went to X</b>”. X is in the nominative:</p>
{ex(("<b>yena</b> Keṇiyassa jaṭilassa assamo <b>ten’</b>upasaṅkami", "he <b>went to</b> the matted-hair ascetic Keṇiya’s hermitage", "Sela"),
    ("<b>yena</b> bhagavā <b>ten’</b>upasaṅkami", "he <b>approached</b> the Blessed One", "Directly Visible (2)"))}
<p><b>2. saddhiṃ</b> and <b>parivuta</b> both mean “<b>with</b>” and take the <b>instrumental</b>. <span lang="pi">parivuta</span> is a past participle (“accompanied”), so it agrees with the one accompanied:</p>
{ex(("<b>saddhiṃ</b> bhikkhu-saṅghena", "<b>with</b> the Saṅgha of bhikkhus", "Sela"),
    ("Selo brāhmaṇo tīhi māṇavaka-satehi <b>parivuto</b>", "the brahmin Sela, <b>attended by</b> three hundred brahmin students", "Sela"))}
"""))

G6.append(("small", "āha and āhu, hundreds, “among”", f"""
<p><b>1. āha</b> – he said, and <b>āhu</b> – they say (or he said). These are old forms with no other forms beside them. <span lang="pi">āhu</span> often has no subject: “it is said”.</p>
{ex(("<b>āhu</b> santo patiṭṭhitā", "the good <b>say</b> (they) are established", "Well Spoken"))}
<p><b>2. Hundreds:</b> the thing counted is compounded with <span lang="pi">sata</span> (hundred), and a number before it says how many hundreds. The compound is neuter: <span lang="pi"><b>tīhi māṇavaka-satehi</b></span> – (with) three hundred brahmin students (Sela).</p>
<p><b>3. The locative plural</b> of a people means “<b>among</b>” or “in the land of”: <span lang="pi"><b>Aṅguttarāpesu</b> cārikaṃ caramāno</span> – wandering on tour <b>among the Aṅguttarāpans</b> (Sela).</p>
<p><b>4. -ṭṭhāna</b> at the end of a compound means “state, basis”. Its ṭ is doubled after a vowel: <span lang="pi">pamāda + ṭhāna → pamāda-ṭṭhāna</span> (Five Training Rules).</p>
{tip("Sandhi: <span lang='pi'>api + ekacce → app’ekacce</span> (some): the i drops and the p is doubled (Sela).")}
"""))

G7 = []

G7.append(("optative", "dajjā and siyā: more optatives", f"""
<p><b>1.</b> A few verbs have an optative in <b>-yā</b>: <span lang="pi">deti</span> (gives) → <span lang="pi"><b>dajjā</b></span>, <span lang="pi">jānāti</span> → <span lang="pi">jaññā</span>, <span lang="pi">karoti</span> → <span lang="pi">kayirā</span>, beside the usual <span lang="pi">dadeyya, jāneyya, kareyya</span>.</p>
<p><b>2. The optative of atthi</b> (is):</p>
<p><span lang="pi"><b>siyā</b></span> or <span lang="pi"><b>assa</b></span> – he, she, it would be; <span lang="pi"><b>siyuṃ</b></span> or <span lang="pi"><b>assu</b></span> – they would be; <span lang="pi"><b>assaṃ</b></span> – I would be.</p>
<p><span lang="pi"><b>siyā</b></span> also means “suppose that …”.</p>
{ex(("kāyena saṃvuto <b>siyā</b>", "one <b>should be</b> restrained by body", "Anger and Impurity"),
    ("<b>dajjā</b>’ppasmim’pi yācito", "when asked, one <b>should give</b>, even (from) a little", "Anger and Impurity"))}
{tip("With <span lang='pi'>deti</span> (gives), the locative means “from, out of”: <span lang='pi'>appasmiṃ</span> – from the little (one has).")}
"""))

G7.append(("fpp", "The future passive participle (“should be done”)", f"""
<p>This participle means “<b>should be done</b>, worthy to be done”. It is made with <b>-(i)tabba</b> or <b>-anīya</b> (sometimes <b>-eyya</b> or <b>-ya</b>), and it takes the endings of <span lang="pi">dhamma</span>, <span lang="pi">rūpa</span> and <span lang="pi">sālā</span>, agreeing with its noun.</p>
{table(["Future passive participle"], [
 ("gacchati (goes)", ["gantabba"]), ("karoti (does)", ["kattabba / karaṇīya / kicca"]), ("bhavati (is)", ["bhavitabba / bhabba"]),
 ("jānāti (knows)", ["jānitabba / ñeyya"]), ("passati (sees)", ["daṭṭhabba / dassanīya"]), ("deti (gives)", ["dātabba / deyya"]),
 ("pajahati (abandons)", ["pahātabba"]), ("bhāsati (speaks)", ["bhāsitabba"])], first="Verb")}
<p>The one who should do it is in the <b>instrumental</b>:</p>
{ex(("tayo’me, brāhmaṇa, aggī <b>pahātabbā parivajjetabbā</b>, na <b>sevitabbā</b>", "there are these three fires that <b>should be abandoned and avoided</b>, and <b>should not be cultivated</b>", "Three Fires"),
    ("paccattaṃ <b>veditabbo</b> viññūhi", "(the Dhamma) <b>is to be understood</b> personally by the wise", "Directly Visible (2)"),
    ("sabbaṃ diṭṭhaṃ <b>bhāsitabban</b>’ti", "everything seen <b>should be spoken about</b>", "Heard"))}
"""))

G7.append(("attan", "attā as “oneself”", f"""
<p><span lang="pi">attan</span> (Grammar VI) is also used as a <b>reflexive pronoun</b>: “oneself, yourself, himself”. It usually stays singular, even when it refers to many:</p>
{ex(("yadā tumhe, Kālāmā, <b>attanā</b>’va jāneyyātha", "when you, Kālāmas, know <b>for yourselves</b> (instrumental)", "The Kālāmas"),
    ("mūlaṃ khaṇati <b>attano</b>", "he digs up <b>his own</b> root (genitive)", "Anger and Impurity"),
    ("duggā uddharath’<b>attānaṃ</b>", "draw <b>yourselves</b> out of the swamp (accusative)", "The Elephant"))}
"""))

G7.append(("ma-no", "mā (“don’t”) and no", f"""
<p><b>1. mā</b> forbids: “<b>do not</b>”. It goes with the imperative, the optative or the past tense: <span lang="pi"><b>mā</b> gaccha</span> – don’t go. With an instrumental it means “don’t go by …”:</p>
{ex(("<b>mā</b> anussavena, <b>mā</b> paramparāya", "<b>do not</b> go by oral tradition, <b>nor</b> by lineage", "The Kālāmas"))}
<p><b>2. no</b> is an emphatic “not”. <span lang="pi"><b>no vā</b></span> means “<b>or not?</b>”:</p>
{ex(("samattā samādinnā ahitāya dukkhāya saṃvattanti, <b>no vā</b>?", "accepted and undertaken, do they lead to harm and suffering, <b>or not</b>?", "The Kālāmas"))}
{tip("Don’t confuse it with <span lang='pi'>no</span> “our, us” (Grammar V): <span lang='pi'>samaṇo <b>no</b> garū’ti</span> – “the ascetic is <b>our</b> teacher” (The Kālāmas).")}
"""))

G7.append(("eti-sace", "etha (come!), sace and ce (if)", f"""
<p><b>1. eti</b> (comes) adds the endings straight to <b>e-</b>: <span lang="pi">emi</span> – I come. Imperative <span lang="pi"><b>ehi</b></span> – come! (to one), <span lang="pi"><b>etha</b></span> – come! (to many): <span lang="pi"><b>etha</b> tumhe, Kālāmā</span> – <b>come</b>, Kālāmas (The Kālāmas).</p>
<p><b>2. sace</b> and <b>ce</b> both mean “<b>if</b>”. <span lang="pi">sace</span> stands first, like English “if”. <span lang="pi">ce</span> is a clitic, so it follows the first word (Grammar IV). The verb is often in the optative:</p>
{ex(("<b>sace</b> labhetha nipakaṃ sahāyaṃ", "<b>if</b> you can find a prudent friend", "The Wise Companion"),
    ("no <b>ce</b> labhetha nipakaṃ sahāyaṃ", "<b>if</b> you cannot find a prudent friend", "The Wise Companion"))}
"""))

G7.append(("ha", "The root hā: pajahati, pahāya, hitvā", f"""
<p>Several important verbs come from the root <b>hā</b> (“leave, decrease”). Their forms change a lot, so it helps to see them together:</p>
{table(["pajahati – abandons", "jahāti – leaves"], [
 ("Present", ["pajahati", "jahāti"]), ("Past", ["pajahi", "jahi"]), ("Past participle", ["pahīna", "jahita"]),
 ("Absolutive", ["pahāya / pajahitvā", "hitvā / jahitvā"]), ("Future passive participle", ["pahātabba", "jahitabba"])], first="Form")}
<p><span lang="pi">hāyati</span> (decreases), <span lang="pi">parihāyati</span> (declines) and <span lang="pi">hīna</span> (low, inferior) come from the same root.</p>
{ex(("atha tumhe, Kālāmā, <b>pajaheyyātha</b>", "then, Kālāmas, you <b>should abandon</b> them", "The Kālāmas"),
    ("kāya-duccaritaṃ <b>hitvā</b>", "<b>having abandoned</b> bodily misconduct", "Anger and Impurity"),
    ("rājā’va raṭṭhaṃ vijitaṃ <b>pahāya</b>", "like a king who <b>has abandoned</b> a conquered kingdom", "The Wise Companion"),
    ("kusalā dhammā <b>parihāyanti</b>", "wholesome qualities <b>decline</b>", "Heard"))}
"""))

CHAPTERS = [
    {"n": 1, "title": "Grammar I", "lesson": 1, "pages": "20–27", "topics": G1},
    {"n": 2, "title": "Grammar II", "lesson": 2, "pages": "33–41", "topics": G2},
    {"n": 3, "title": "Grammar III", "lesson": 3, "pages": "48–56", "topics": G3},
    {"n": 4, "title": "Grammar IV", "lesson": 4, "pages": "65–72", "topics": G4},
    {"n": 5, "title": "Grammar V", "lesson": 5, "pages": "83–89", "topics": G5},
    {"n": 6, "title": "Grammar VI", "lesson": 6, "pages": "99–106", "topics": G6},
    {"n": 7, "title": "Grammar VII", "lesson": 7, "pages": "116–120", "topics": G7},
]

def main():
    out = {
        "title": "Grammar Guide for the Book",
        "subtitle": "A New Course in Reading Pāḷi",
        "intro": "This guide follows the grammar sections of the course book, one by one. Each point is explained in simple words, with examples from the texts we read in class.",
        "credit": "Written for this course. Forms checked against Ṭhānuttamo Bhikkhu, Māgadhabhāsā (Pāḷi): A Compendious Grammar (Pariyatti, 2024).",
        "chapters": [],
    }
    for ch in CHAPTERS:
        out["chapters"].append({
            "n": ch["n"], "title": ch["title"], "lesson": ch["lesson"], "pages": ch["pages"],
            "topics": [{"id": i, "title": glue(t), "html": tidy(re.sub(r"\s*\n\s*", " ", html).strip())} for i, t, html in ch["topics"]],
        })
    p = os.path.join(ROOT, "data", "grammar", "book.json")
    with open(p, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print("wrote", p, sum(len(c["topics"]) for c in out["chapters"]), "topics")

if __name__ == "__main__":
    main()
