"""Tiny OpenAlex client: key from the walden .env, retries, cursor paging, on-disk cache."""
import os, time, json, hashlib, requests

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'data-raw')
KEY = os.environ.get('OPENALEX_API_KEY')
if not KEY:
    for l in open(os.path.expanduser('~/OneDrive/Desktop/OPENALEX/openalex-walden/.env')):
        if l.startswith('OPENALEX_API_KEY='):
            KEY = l.split('=', 1)[1].strip().strip('"\'')
S = requests.Session()


def get(path, params=None):
    p = dict(params or {})
    p['api_key'] = KEY
    url = path if path.startswith('http') else 'https://api.openalex.org/' + path
    for i in range(6):
        try:
            r = S.get(url, params=p, timeout=90)
            if r.status_code == 200:
                return r.json()
        except requests.RequestException:
            pass
        time.sleep(2 * (i + 1))
    raise RuntimeError(f'{r.status_code} {path}: {r.text[:300]}')


def cached(name, fn):
    os.makedirs(RAW, exist_ok=True)
    f = os.path.join(RAW, name + '.json')
    if os.path.exists(f):
        return json.load(open(f))
    v = fn()
    json.dump(v, open(f, 'w'))
    return v


def allworks(filt, select, search=None):
    out, cur = [], '*'
    while cur:
        p = {'filter': filt, 'per-page': 200, 'cursor': cur, 'select': select}
        if search:
            p['search'] = search
        d = get('works', p)
        out += d['results']
        cur = d['meta'].get('next_cursor')
        if not d['results']:
            break
    return out


def group(filt, by, extra=None):
    p = {'filter': filt, 'group_by': by, 'per-page': 200}
    p.update(extra or {})
    return get('works', p)['group_by']


def count(filt):
    return get('works', {'filter': filt, 'per-page': 1, 'select': 'id'})['meta']['count']


def key(*a):
    return hashlib.md5(json.dumps(a).encode()).hexdigest()[:10]
