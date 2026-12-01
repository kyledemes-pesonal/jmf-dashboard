"""Assemble data/jmf.js (window.JMF) from the raw pulls, the full-text evidence and the landscape."""
import json, re, datetime, collections
from oa import get, cached, RAW, ROOT

NAMES = ['funded', 'fulltext', 'affiliation', 'title_abstract', 'jmf_institution']
sets = {n: {w['id'].split('/')[-1]: w for w in json.load(open(f'{RAW}/set_{n}.json'))} for n in NAMES}
allw = {}
for n in NAMES:
    allw.update(sets[n])
ev = json.load(open(f'{RAW}/evidence.json'))
L = json.load(open(f'{RAW}/landscape.json'))
JMF_INST = 'I4210151911'
BAD_HOSTS = {'I2802640032'}  # 'Foundation Center' (NY philanthropy data org): the matcher gives it "Jeffrey Modell Foundation Center" strings
sid = lambda u: u.split('/')[-1] if u else None

MOD = re.compile(r'jeffrey\s*modell|jeffreymodell', re.I)
STAFF_NOT = re.compile(r'cent(er|re)|network|department|dept|pediatric|paediatric|unit\b|service|hospital|universit|laborator|division|clinic|institut|immunology|excellence|diagnos', re.I)


def is_staff(s):
    return bool(re.search(r'jeffrey\s*modell\s+foundation|jeffreymodell foundation', s, re.I)) and not STAFF_NOT.search(s)


class Index:
    def __init__(self): self.ix, self.items = {}, []
    def __call__(self, key, item=None):
        if key not in self.ix:
            self.ix[key] = len(self.items)
            self.items.append(item if item is not None else key)
        return self.ix[key]


TOP, KW, INST, AU, FUN, VEN = Index(), Index(), Index(), Index(), Index(), Index()
PROGS = ['10 Warning Signs', 'Centers Network and global reports', 'Diagnostic and Research Centers',
         "Jeffrey's Insights (genetic sequencing)", 'Newborn screening', 'Fellowships',
         'Translational Research Program', 'Specific Defect Research Program', 'C.H.I.L.D.R.E.N. initiative',
         'Awareness and physician education', 'SPIRIT software']

# Candidate milestone themes, by title (a first cut for JMF's experts to react to)
THEMES = [
    ('Gene and defect discoveries', r'\b(inherited|autosomal|x-linked|germline|human)\b[^.]{0,60}\b(deficien|mutation|variant)|\b[A-Z][A-Z0-9]{1,9}\b[- ](deficien|haploinsuff|mutation|variant)|(mutations?|variants?|defects?) in [A-Z][A-Z0-9]{1,9}\b|novel (primary )?immunodeficien|\bcaus(e|es|ed|ing)\b[^.]{0,40}(immunodeficien|deficien)|underl(ie|ies|ying)|loss.of.function|gain.of.function|inborn errors? of'),
    ('Treatments and therapies', r'gene therapy|transplant|HSCT|stem.cell|gene editing|CRISPR|genome targeting|enzyme replacement|immunoglobulin replacement|\bIVIG\b|\bSCIG\b|subcutaneous immunoglobulin|inhibitor|leniolisib|abatacept|ruxolitinib|emapalumab|treatment|therap(y|ies|eutic)'),
    ('Classification and guidelines', r'classification|\bIUIS\b|guideline|consensus|recommendation|nomenclature|update'),
    ('Screening and diagnosis', r'newborn screening|neonatal screening|\bTRECs?\b|diagnos|warning signs|screening'),
]
TRX = [(n, re.compile(p, re.I if n != 'Gene and defect discoveries' else 0)) for n, p in THEMES]
TRX[0] = (TRX[0][0], re.compile(THEMES[0][1]))  # keep gene symbols case-sensitive


def trim_quote(s, n=320):
    s = re.sub(r'\s+', ' ', s or '').strip()
    if not s: return ''
    m = re.search(r'jeffrey\s*modell|\bJMF\b|Fundac|jeffrey.?s insights', s, re.I)
    j = m.start() if m else 0
    a = max(0, j - 140)
    q = s[a:a + n]
    return ('…' if a > 0 else '') + q + ('…' if a + n < len(s) else '')


works, center_rows = [], []
for k, w in allw.items():
    e = ev.get(k, {'cat': 'x', 'programs': [], 'sentence': ''})
    conn = set()
    if k in sets['funded']: conn.add('F')
    if k not in sets['funded'] and e['cat'] == 'a': conn.add('A')
    staff = False
    for a in w.get('authorships') or []:
        for af in a.get('affiliations') or []:
            s = af.get('raw_affiliation_string') or ''
            if not MOD.search(s): continue
            if is_staff(s):
                staff = True
                continue
            conn.add('C')
            hosts = [sid(i) for i in af.get('institution_ids') or [] if sid(i) != JMF_INST and sid(i) not in BAD_HOSTS]
            if not hosts:
                hosts = [sid(i['id']) for i in a.get('institutions') or [] if sid(i['id']) != JMF_INST and sid(i['id']) not in BAD_HOSTS]
            seg = next((x.strip() for x in re.split(r'[,;]', s) if MOD.search(x)), s)
            center_rows.append(dict(w=k, y=w['publication_year'], t=w['title'], au=(a.get('author') or {}).get('display_name'),
                                    aid=sid((a.get('author') or {}).get('id')), s=s[:300], seg=seg[:160], hosts=hosts,
                                    cc=a.get('countries') or []))
    if staff: conn.add('S')
    textual = k in sets['fulltext'] or k in sets['title_abstract']
    if textual and not conn & {'F', 'A'} and e['cat'] in ('c', 'd', 'e', 'x', 'b'):
        if not (e['cat'] == 'b' and 'C' in conn):
            conn.add('M')
    if k in sets['jmf_institution'] and not conn:
        conn.add('C')  # matched to the JMF institution with no Modell string left (rare)
    if not conn:
        conn.add('M')
    pk = next(c for c in 'FASCM' if c in conn)
    mk = None
    if pk == 'M':
        if e['cat'] == 'e': mk = 'disclosure'
        elif '10 Warning Signs' in e['programs']: mk = 'warning'
        elif 'Centers Network and global reports' in e['programs'] or e['cat'] == 'c': mk = 'network'
        elif e['cat'] == 'x': mk = 'unread'
        else: mk = 'other'
    pt = w.get('primary_topic') or {}
    tp = TOP(pt['id'].split('/')[-1], {'id': sid(pt['id']), 'n': pt['display_name'], 'sf': pt['subfield']['display_name'],
                                        'f': pt['field']['display_name']}) if pt else None
    kws = [KW(x['display_name']) for x in (w.get('keywords') or [])[:4]]
    insts, cc, aus = set(), set(), set()
    for a in w.get('authorships') or []:
        for i in a.get('institutions') or []:
            if sid(i['id']) == JMF_INST or sid(i['id']) in BAD_HOSTS: continue
            insts.add(sid(i['id']))
        cc.update(a.get('countries') or [])
        if (a.get('author') or {}).get('id'): aus.add(AU(sid(a['author']['id'])))
    src = ((w.get('primary_location') or {}).get('source') or {})
    cnp = w.get('citation_normalized_percentile') or {}
    th = [n for n, rx in TRX if rx.search(w.get('title') or '')]
    works.append(dict(
        i=k, t=w.get('title') or '(untitled)', y=w.get('publication_year'), d=(w.get('doi') or '').replace('https://doi.org/', ''),
        v=VEN(src.get('display_name')) if src.get('display_name') else None, ty=w.get('type'),
        c=w.get('cited_by_count') or 0, p1=1 if cnp.get('is_in_top_1_percent') else 0, p10=1 if cnp.get('is_in_top_10_percent') else 0,
        oa=(w.get('open_access') or {}).get('oa_status') or 'closed', k=''.join(c for c in 'FASCM' if c in conn), pk=pk, mk=mk,
        sp=e.get('support') if pk in 'FA' and e['cat'] == 'a' else None,
        pr=[PROGS.index(p) for p in e['programs'] if p in PROGS], tp=tp, kw=kws,
        co=sorted(cc), ins=sorted(insts), au=sorted(aus),
        fu=[FUN(sid(f['id']), {'id': sid(f['id']), 'n': f['display_name']}) for f in w.get('funders') or []],
        q=trim_quote(e.get('sentence')) if e['cat'] in 'abcde' and e.get('sentence') else '',
        qc=e['cat'], th=th, rt=1 if w.get('is_retracted') else 0,
    ))

# institution names for every lineage id we kept
inst_ids = sorted({i for w in works for i in w['ins']} | {h for r in center_rows for h in r['hosts']})


def inst_meta():
    res = {}
    for i in range(0, len(inst_ids), 100):
        d = get('institutions', {'filter': 'openalex:' + '|'.join(inst_ids[i:i + 100]), 'per-page': 100,
                                 'select': 'id,display_name,country_code,geo,type'})
        for r in d['results']:
            res[sid(r['id'])] = {'n': r['display_name'], 'cc': r.get('country_code'), 'city': (r.get('geo') or {}).get('city'), 'ty': r.get('type')}
    return res


im = cached('inst_meta_%d' % len(inst_ids), inst_meta)
for w in works:
    w['ins'] = [INST(i, {'id': i, **im.get(i, {'n': i})}) for i in w['ins']]
for r in center_rows:
    r['hosts'] = [INST(i, {'id': i, **im.get(i, {'n': i})}) for i in r['hosts']]

# ---------- landscape
fm = L['funder_meta']
KIND = {  # hand-checked organisation kind for the funders that appear in the field's top lists
    'F4320306433': 'Private foundation or charity', 'F4320321589': 'Private foundation or charity', 'F4320307078': 'Private foundation or charity',
    'F4320306082': 'Private foundation or charity', 'F4320311904': 'Private foundation or charity', 'F4320306182': 'Private foundation or charity',
    'F4320307303': 'Private foundation or charity', 'F4320320421': 'Other',
    'F4320310420': 'Company', 'F4320329568': 'Company', 'F4320311257': 'Company', 'F4320307765': 'Company',
    'F4320317296': 'University or institute', 'F4320313189': 'University or institute', 'F4320322308': 'University or institute',
    'F4320321421': 'University or institute', 'F4320323296': 'University or institute', 'F4320322315': 'University or institute',
    'F4320322670': 'University or institute',
}
ROR2KIND = {'government': 'Government', 'company': 'Company', 'education': 'University or institute', 'healthcare': 'Government',
            'facility': 'Government', 'nonprofit': 'Government', 'other': 'Government', None: 'Government'}
NIH_EXTRA = {'F4320309123', 'F4320338421'}
nih = set(L['nih_ids']) | NIH_EXTRA


PRIV_NAME = re.compile(r'foundation|fondation|fundaci|fondazione|stiftung|stichting|trust\b|society|soci[eé]t[eé]|association|charit|fund\b|fonds\b|initiative|alliance|league|ligue|telethon|téléthon|march of dimes|howard hughes', re.I)
NOT_PRIV = re.compile(r'national|science foundation|research foundation|forschungsgemeinschaft|promotion of science|fonds wetenschappelijk|fonds de la recherche|fonds national|research fund\b|government|ministry|ministerio|ministero|european|agency|council', re.I)


NAME_KIND = {
    'Georgia Clinical and Translational Science Alliance': 'Government', 'E-Rare': 'Government', 'US Immunodeficiency Network': 'Government',
    'Novo Nordisk Fonden': 'Private foundation or charity', 'European Society for Immunodeficiencies': 'Private foundation or charity',
    'Lastentautien Tutkimussäätiö': 'Private foundation or charity', 'Sigrid Juséliuksen Säätiö': 'Private foundation or charity',
    'Fisher Center for Alzheimer\'s Research Foundation': 'Private foundation or charity',
}
HOSP = re.compile(r'hospital|hôpita|medicine$|children.s|medical faculty|medizinische fakultät|sidra', re.I)


def kind_of(k, f):
    if k in KIND: return KIND[k]
    n = f.get('display_name', '')
    if n in NAME_KIND: return NAME_KIND[n]
    if HOSP.search(n) or f.get('org_type') == 'healthcare': return 'University or institute'
    t = f.get('org_type')
    if t == 'company': return 'Company'
    if t == 'education': return 'University or institute'
    if PRIV_NAME.search(f.get('display_name', '')) and not NOT_PRIV.search(f.get('display_name', '')): return 'Private foundation or charity'
    return ROR2KIND.get(t, 'Government')


def fund_rows(per, n=120):
    rows = []
    for g in L[f'funders_{per}'][:n]:
        k = sid(g['key'])
        f = fm.get(k, {})
        if not f: continue
        rows.append({'id': k, 'n': g['key_display_name'], 'cc': f.get('country_code'), 'c': g['count'],
                     'kind': kind_of(k, f), 'nih': k in nih})
    return rows


land = {
    'topic': L['topic'], 'fieldTotal': L['field_total'], 'fieldRecent': L['field_recent_total'],
    'fieldYear': sorted([[int(g['key']), g['count']] for g in L['field_by_year'] if g['key'].isdigit()]),
    'fundedYear': sorted([[int(g['key']), g['count']] for g in L['funded_by_year'] if g['key'].isdigit()]),
    'funders': {p: fund_rows(p) for p in ('recent', '2011_2020', 'all')},
    'nih': {p: L[f'nih_combined_{p}'] for p in ('recent', '2011_2020', 'all')},
    'trend': {k: sorted([[int(g['key']), g['count']] for g in v if g['key'].isdigit()]) for k, v in L['funder_trend'].items()},
    'countries': [[sid(g['key']), g['count']] for g in L['countries_recent'][:60]],
    'institutions': [[sid(g['key']), g['key_display_name'], g['count']] for g in L['institutions_recent'][:60]],
}
fnames = {sid(g['key']): g['key_display_name'] for p in ('recent', '2011_2020', 'all') for g in L[f'funders_{p}']}
land['trendNames'] = {k: ('NIH (all institutes)' if k == 'NIH' else fnames.get(k, k)) for k in land['trend']}

out = {
    'generated': datetime.date.today().isoformat(),
    'works': works, 'topics': TOP.items, 'keywords': KW.items, 'institutions': INST.items, 'funders': FUN.items,
    'venues': VEN.items, 'programs': PROGS, 'themes': [n for n, _ in THEMES], 'centers': center_rows,
    'landscape': land, 'nAuthors': len(AU.items),
}
js = 'window.JMF=' + json.dumps(out, separators=(',', ':'), ensure_ascii=False).replace('\ufffd', '') + ';\n'  # drop U+FFFD left by broken source encodings
open(f'{ROOT}/data/jmf.js', 'w').write(js)
c = collections.Counter(w['pk'] for w in works)
print('works', len(works), dict(c), 'centers rows', len(center_rows), 'size KB', len(js) // 1024)
print('multi', collections.Counter(w['k'] for w in works).most_common(12))
print('mention kinds', collections.Counter(w['mk'] for w in works if w['mk']))
print('themes', collections.Counter(t for w in works if w['pk'] != 'M' for t in w['th']))
