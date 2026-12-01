"""Pull every work linked to JMF by any route, with the fields the dashboard needs."""
import json
from oa import allworks, cached

SEL = ('id,doi,title,publication_year,publication_date,type,cited_by_count,fwci,'
       'citation_normalized_percentile,open_access,primary_location,primary_topic,topics,'
       'keywords,authorships,funders,awards,has_content,content_urls,is_retracted')
SETS = {
    'funded': 'funders.id:F4320306433',
    'fulltext': 'fulltext.search:"jeffrey modell"',
    'affiliation': 'raw_affiliation_strings.search:"jeffrey modell"',
    'title_abstract': 'title_and_abstract.search:"jeffrey modell"',
    'jmf_institution': 'authorships.institutions.lineage:I4210151911',
}
for name, f in SETS.items():
    ws = cached('set_' + name, lambda: allworks(f, SEL))
    print(name, len(ws))
