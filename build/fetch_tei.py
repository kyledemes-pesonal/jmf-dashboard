"""Download GROBID TEI XML (content API, ~$0.01 each) for every JMF-linked work that has it."""
import json, os
from concurrent.futures import ThreadPoolExecutor
from oa import RAW, S, KEY

NAMES = ['funded', 'fulltext', 'affiliation', 'title_abstract', 'jmf_institution']
allw = {}
for n in NAMES:
    for w in json.load(open(f'{RAW}/set_{n}.json')):
        allw[w['id'].split('/')[-1]] = w
os.makedirs(f'{RAW}/tei', exist_ok=True)
have = {f[:-4] for f in os.listdir(f'{RAW}/tei')}
todo = [w for k, w in allw.items() if (w.get('has_content') or {}).get('grobid_xml') and k not in have]
print('to fetch', len(todo))


def f(w):
    sid = w['id'].split('/')[-1]
    try:
        r = S.get(w['content_urls']['grobid_xml'], params={'api_key': KEY}, timeout=90)
        r.raise_for_status()
        open(f'{RAW}/tei/{sid}.xml', 'w').write(r.text)
    except Exception as e:
        print('fail', sid, e)


with ThreadPoolExecutor(6) as ex:
    list(ex.map(f, todo))
print(len(os.listdir(f'{RAW}/tei')))
