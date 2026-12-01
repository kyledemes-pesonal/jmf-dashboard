"""Read every JMF sentence in the GROBID full text and decide how each work is connected to JMF.

Rules adapted from the 11 Nov 2026 analysis (~/MacDemes/research/jmf-potential-matches,
hand-checked 37/40 on a held-out sample). Output: data-raw/evidence.json, one row per work.
Categories (for works without an OpenAlex funder link):
  a funding acknowledgment   b JMF centre affiliation only   c cites/uses JMF resources
  d other or can't tell      e author disclosure only         x no full text available
"""
import json, os, re
from lxml import etree
from oa import RAW

NAMES = ['funded', 'fulltext', 'affiliation', 'title_abstract', 'jmf_institution']
sets = {n: {w['id'].split('/')[-1]: w for w in json.load(open(f'{RAW}/set_{n}.json'))} for n in NAMES}
allw = {}
for n in NAMES:
    allw.update(sets[n])

# ---------- sentence extraction (from extract2.py)
JMX = re.compile(r'jeffrey\s*modell|modell\s+(foundation|center|centre|diagnos|cent)|\bJMF\b|\bJMCN\b|jmfworld|info4pi|jeffrey.?s insights', re.I)


def ln(e): return etree.QName(e).localname
def txt(e): return ' '.join(''.join(e.itertext()).split())
def sents(t): return [s for s in re.split(r'(?<=[.;])\s+(?=[A-Z•])', t) if JMX.search(s)]


def extract(path):
    root = etree.parse(path, etree.XMLParser(recover=True, huge_tree=True)).getroot()
    r = {'ack': [], 'funder_el': [], 'aff': [], 'body': [], 'abstract': [], 'ref': [], 'back': []}
    if root is None:
        return r
    for e in root.iter():
        if not isinstance(e.tag, str):
            continue
        t = ln(e)
        if t == 'div' and e.get('type') in ('acknowledgement', 'funding'):
            r['ack'] += sents(txt(e))
        elif t == 'funder':
            s = txt(e)
            if JMX.search(s): r['funder_el'].append(s)
        elif t == 'affiliation':
            s = txt(e)
            if JMX.search(s): r['aff'].append(s)
        elif t == 'biblStruct':
            s = txt(e)
            if JMX.search(s): r['ref'].append(s[:300])
        elif t in ('body', 'abstract', 'back'):
            for d in e.iter():
                if isinstance(d.tag, str) and ln(d) in ('p', 'note', 'head', 'figDesc', 'cell'):
                    a, skip = d, False
                    while a is not None and a is not e:
                        if ln(a) == 'div' and a.get('type') in ('acknowledgement', 'funding', 'references'): skip = True
                        if ln(a) == 'listBibl': skip = True
                        a = a.getparent()
                    if not skip:
                        r['body' if t == 'body' else t] += sents(txt(d))
    return {k: list(dict.fromkeys(v)) for k, v in r.items()}


# ---------- classification (from classify5.py)
JM = re.compile(r'jeffrey\s*modell|\bJMF\b|jmfworld|Fundac\s*¸?ão Jeffrey', re.I)
SPLIT = re.compile(r'(?<=[.;:])\s*(?=(?:[A-Z][a-z]{2,}|[A-Z]{2,}\b|•))')
COI = re.compile(r'conflicts? of interest|competing interest|disclos|declares?\b|declaration of interest|advisory boards? (for|of)|honorari|consult|speaker|royalt|unrelated to|outside (of )?(the )?(submitted|current|context)|has (received|served)|have received|reports? (receiving|grants|receipt)|grants? or contracts|is a (member|president)|paid to (his|her|their)|erhält|reisekosten|pending', re.I)
THISWORK = re.compile(r'during the conduct of the study|(this|the present|the current) (work|study|research|project) (was|is|were)', re.I)
FUND = re.compile(r'support|fund|grant|fellow|award|sponsor|financ|salary|scholar|stipend|gift|donat|endow|thank|grateful|acknowledg|indebted|program|initiative|bolsa|bolsista|C\.?H\.?I\.?L\.?D\.?R\.?E\.?N|sequencing at no cost|providing|financ', re.I)
AFFL = re.compile(r'jeffrey\s*modell\s+(diagnos|research|center|centre|laborator|clinic|immunodeficiency|primary|unit)[^.;]{0,90}?(center|centre|laborator|unit|clinic|cent)', re.I)
CITE = re.compile(r'warning sign|\bsigns?\b|signos|segni|zeichen|signes|sinais|uyarı|belirti|criteria|survey|registry|network|JMCN|global report|report|physician|education|campaign|awareness|info4pi|according to|proposed by|established by|defined by|developed by|recommend|algorithm|questionnaire|patients (followed|registered)|estimat', re.I)


def segs(s):
    p = SPLIT.split(s)
    out = []
    for i, x in enumerate(p):
        for mm in JM.finditer(x):
            a = max(0, mm.start() - 300)
            seg = x[a:mm.end() + 250]
            prev = (p[i - 1][-250:] if i and a == 0 else '')
            out.append((seg, prev + ' ' + seg))
            break
    return out


def judge(seg, ctx, where):
    if THISWORK.search(ctx) and FUND.search(seg) and not COI.search(seg.split('during')[0] if 'during the conduct' in seg else ''): return 'a'
    if COI.search(seg) or re.search(r'Foundation \(I\)|Travel, Accommodations', seg): return 'e'
    aff_like = AFFL.search(seg) and (where != 'body' or re.search(r'\d|Department|Division|Hospital|Universit|Institut', seg)) and not re.search(r'network|form a', seg, re.I) and not re.search(r'support|fund|grant|financ|fellow', seg, re.I)
    if aff_like: return 'b'
    if CITE.search(seg) and not re.search(r'support|fund|grant|fellow|financ|award|bolsa', seg, re.I): return 'c'
    if where in ('body', 'ref'):
        mm = JM.search(seg)
        pre = seg[max(0, mm.start() - 220):mm.end() + 60]
        if re.search(r'(supported|funded|financed|sponsored)( in part| partly| partially)? by[^.]*$|grants? (from|of)[^.]*$', seg[max(0, mm.start() - 220):mm.start()], re.I) or re.search(r'fellowship|bolsista|research program|translational research|C\.?H\.?I\.?L\.?D\.?R\.?E\.?N|financial support', pre, re.I): return 'a'
        return 'c' if CITE.search(seg) else None
    if where == 'ack' and re.search(r'thank|grateful', seg, re.I) and not re.search(r'support|fund|grant|financ|fellow|sequenc|provid|award|donat|gift', seg, re.I): return 'a?'
    if FUND.search(seg) or (where == 'ack' and re.search(r'support|fund|grant|financ', ctx, re.I)): return 'a'
    if where == 'ack' and re.fullmatch(r'\W*(the )?jeffrey modell foundation\W*', seg.strip(), re.I): return 'a?'
    return None


RANK = {'a': 0, 'e': 1, 'b': 2, 'c': 3, 'a?': 4}


def classify(k, v):
    cands = []
    for where, lst in [('ack', v.get('ack', []) + v.get('back', [])), ('body', v.get('body', []) + v.get('abstract', [])),
                       ('aff', v.get('aff', [])),
                       ('ref', [x for x in v.get('ref', []) if re.search(r'royalt|consult|honorari|disclos|supported by|grants? from|funded by', x, re.I)])]:
        for s in lst:
            for seg, ctx in segs(s):
                c = 'b' if where == 'aff' else judge(seg, ctx, where)
                if c: cands.append((RANK[c], c, ctx.strip(), where))
    if not cands and v.get('funder_el'):
        cands.append((4, 'a?', '(GROBID funder field: ' + v['funder_el'][0] + ')', 'funder'))
    if not cands:
        if k in sets['affiliation']: return 'b', '', 'aff-api'
        if v.get('ref'): return 'c', v['ref'][0], 'ref'
        return 'd', '', 'none'
    cands.sort(key=lambda x: x[0])
    _, c, s, w = cands[0]
    return ('d' if c == 'a?' else c), s, w


def support_kind(s):
    if re.search(r'sequenc|no cost|insights|provid|software|SPIRIT', s, re.I): return 'In-kind (sequencing, tools)'
    if re.search(r'fellow|scholar|bolsista|salary|chair', s, re.I): return 'Fellowship or salary'
    if re.search(r'cent(er|re)|laborator', s, re.I): return 'Support to a Jeffrey Modell Center'
    return 'Grant or general funding'


# Programmes and resources named next to JMF (tagged on every JMF sentence in the paper)
PROGRAMS = [
    ('10 Warning Signs', r'warning sign|signos de (alerta|alarma)|sinais de alerta|segni (di allarme|d.allarme)|warnzeichen|signes d.alerte|uyar[ıi] (bulgu|i[sş]aret)|\b10 signs|ten signs|10 (clinical )?criteria'),
    ('Centers Network and global reports', r'centers? network|centres? network|JMCN|global (report|survey|study|overview)|network of (jeffrey modell|JMF)|jeffrey modell cent(er|re)s|physician survey'),
    ("Jeffrey's Insights (genetic sequencing)", r"jeffrey.?s insights|no.cost (genetic )?sequencing|sequencing at no cost|free (of charge )?(genetic )?sequencing|sequencing[^.]{0,60}(provided|offered|sponsored|performed|funded|supported)[^.]{0,40}(jeffrey modell|JMF)|(jeffrey modell|JMF)[^.]{0,80}(provid|offer|sponsor)[^.]{0,40}sequencing"),
    ('Newborn screening', r'newborn screening|neonatal screening|\bTRECs?\b|\bNBS\b'),
    ('Specific Defect Research Program', r'specific defect'),
    ('Translational Research Program', r'translational research'),
    ('Fellowships', r'fellow'),
    ('C.H.I.L.D.R.E.N. initiative', r'(?-i:C\.\s?H\.\s?I\.\s?L\.\s?D\.\s?R\.\s?E\.\s?N|\bCHILDREN\b)'),
    ('Awareness and physician education', r'awareness|campaign|physician education|world PI week|PI week|education program'),
    ('SPIRIT software', r'\bSPIRIT\b'),
    ('Diagnostic and Research Centers', r'diagnos\w* (and|&) research cent|research cent(er|re)|diagnos\w* cent(er|re)|excellence cent'),
]
PRX = [(n, re.compile(p, re.I)) for n, p in PROGRAMS]

out = {}
tei = f'{RAW}/tei'
for k, w in allw.items():
    p = f'{tei}/{k}.xml'
    v = extract(p) if os.path.exists(p) else None
    row = {'has_tei': v is not None}
    if v is not None:
        allsent = [s for key in ('ack', 'back', 'body', 'abstract', 'funder_el', 'ref') for s in v.get(key, [])]
        wins = [s[max(0, m.start() - 200):m.end() + 200] for s in allsent for m in JMX.finditer(s)]
        row['programs'] = sorted({n for n, rx in PRX for s in wins if rx.search(s)})
        row['n_jmf_sentences'] = len(allsent)
        c, s, src = classify(k, v)
    else:
        row['programs'] = []
        if k in sets['affiliation']:
            c, s, src = 'b', '', 'aff-api'
        else:
            c, s, src = 'x', '', 'no-fulltext'
    row.update(cat=c, sentence=re.sub(r'\s+', ' ', s)[:700], src=src)
    if c == 'a':
        row['support'] = support_kind(s)
    out[k] = row
json.dump(out, open(f'{RAW}/evidence.json', 'w'))
from collections import Counter
fund = sets['funded']
print('non-funded', Counter(r['cat'] for k, r in out.items() if k not in fund))
print('funded', Counter(r['cat'] for k, r in out.items() if k in fund))
print('programs', Counter(p for r in out.values() for p in r['programs']).most_common())

if os.environ.get('SAMPLES'):
    import random
    random.seed(7)
    for n, rx in PRX:
        hits = []
        for k, r in out.items():
            if n in r['programs']:
                p = f'{tei}/{k}.xml'
                v = extract(p)
                for key in ('ack', 'back', 'body', 'abstract', 'funder_el', 'ref'):
                    for s0 in v.get(key, []):
                        for m in JMX.finditer(s0):
                            s = s0[max(0, m.start() - 200):m.end() + 200]
                            if rx.search(s): hits.append((k, key, s))
        print('\n###', n, len({h[0] for h in hits}))
        for k, key, s in random.sample(hits, min(3, len(hits))):
            m = rx.search(s); a = max(0, m.start() - 150)
            print(' -', k, key, '|', s[a:m.end() + 120])
