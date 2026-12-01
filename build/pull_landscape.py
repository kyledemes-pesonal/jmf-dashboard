"""Field-level aggregates for the landscape tab: works in the OpenAlex topic
'Immunodeficiency and Autoimmune Disorders' (T11725, primary topic)."""
import json, re
from oa import get, group, count, cached, RAW

T = 'primary_topic.id:T11725'
JMF = 'F4320306433'
RECENT = 'publication_year:2021-2026'
out = {'topic': {'id': 'T11725', 'name': 'Immunodeficiency and Autoimmune Disorders'}}

out['field_by_year'] = cached('field_by_year', lambda: group(T, 'publication_year'))
out['field_total'] = sum(g['count'] for g in out['field_by_year'])
out['field_recent_total'] = count(f'{T},{RECENT}')

for per, yf in [('recent', RECENT), ('2011_2020', 'publication_year:2011-2020'), ('all', None)]:
    f = f'{T},{yf}' if yf else T
    out[f'funders_{per}'] = cached(f'funders_{per}', lambda: group(f, 'funders.id'))
    out[f'funded_works_{per}'] = count(f + ',funders.id:!null') if False else None

# who are the top funders (country, ror) and what kind of organisation
top_ids = []
for per, n in (('recent', 120), ('2011_2020', 60), ('all', 60)):
    for g in out[f'funders_{per}'][:n]:
        k = g['key'].split('/')[-1]
        if k not in top_ids: top_ids.append(k)


def funder_meta():
    res = {}
    for i in range(0, len(top_ids), 50):
        d = get('funders', {'filter': 'openalex:' + '|'.join(top_ids[i:i + 50]), 'per-page': 50,
                            'select': 'id,display_name,country_code,ids,works_count'})
        for f in d['results']:
            res[f['id'].split('/')[-1]] = f
    return res


fm = cached('funder_meta_%d' % len(top_ids), funder_meta)
rors = sorted({f['ids']['ror'].split('/')[-1] for f in fm.values() if f.get('ids', {}).get('ror')})


def ror_types():
    res = {}
    for i in range(0, len(rors), 50):
        d = get('institutions', {'filter': 'ror:' + '|'.join(rors[i:i + 50]), 'per-page': 50, 'select': 'ror,type,display_name'})
        for r in d['results']:
            res[r['ror'].split('/')[-1]] = r['type']
    return res


rt = cached('ror_types_%d' % len(rors), ror_types)
for k, f in fm.items():
    ror = (f.get('ids') or {}).get('ror')
    f['org_type'] = rt.get(ror.split('/')[-1]) if ror else None
out['funder_meta'] = fm

# NIH as a whole: NIH and its institutes are separate funder records in OpenAlex
NIH_RX = re.compile(r'^(National Institutes? of|National Cancer Institute|National Heart, Lung|Eunice Kennedy Shriver|National Center for Advancing Translational|National Human Genome|National Eye Institute|National Library of Medicine|Fogarty|National Center for Research Resources|NIH)', re.I)
nih = [k for k, f in fm.items() if f.get('country_code') == 'US' and NIH_RX.search(f['display_name'])]
out['nih_ids'] = nih
for per, yf in [('recent', RECENT), ('2011_2020', 'publication_year:2011-2020'), ('all', None)]:
    f = f'{T},{yf}' if yf else T
    out[f'nih_combined_{per}'] = cached(f'nih_{per}', lambda: count(f + ',funders.id:' + '|'.join(nih)))

# yearly trend for the top funders (+ JMF, + NIH combined)
trend_ids = [g['key'].split('/')[-1] for g in out['funders_recent'][:14]]
if JMF not in trend_ids: trend_ids.append(JMF)
out['funder_trend'] = {}
for k in trend_ids:
    out['funder_trend'][k] = cached(f'trend_{k}', lambda: group(f'{T},funders.id:{k}', 'publication_year'))
out['funder_trend']['NIH'] = cached('trend_NIH', lambda: group(f'{T},funders.id:' + '|'.join(nih), 'publication_year'))
out['funded_by_year'] = cached('funded_by_year', lambda: group(f'{T},funders.id:!null', 'publication_year'))

# geography and institutions in the field since 2021
out['countries_recent'] = cached('countries_recent', lambda: group(f'{T},{RECENT}', 'authorships.countries'))
out['institutions_recent'] = cached('institutions_recent_direct', lambda: group(f'{T},{RECENT}', 'authorships.institutions.id'))
out['countries_all'] = cached('countries_all', lambda: group(T, 'authorships.countries'))

json.dump(out, open(f'{RAW}/landscape.json', 'w'))
print('field total', out['field_total'], 'recent', out['field_recent_total'])
for g in out['funders_recent'][:15]:
    k = g['key'].split('/')[-1]
    print(g['count'], g['key_display_name'], fm.get(k, {}).get('country_code'), fm.get(k, {}).get('org_type'))
print('NIH combined recent', out['nih_combined_recent'], 'ids', len(nih))
