# Jeffrey Modell Foundation in OpenAlex

A dashboard of research connected to the Jeffrey Modell Foundation (JMF), built from [OpenAlex](https://openalex.org) for JMF to react to and iterate on.

Tabs: Overview (by year, country, institution, topic, open access), How JMF shows up (funded, acknowledged, JMF authors, Jeffrey Modell Center affiliations, mentions; programs named; evidence sentences), Jeffrey Modell Centers (every center affiliation, downloadable), 40 years (field growth and candidate milestones), Funding landscape (top funders, private foundations, co-funders, countries, institutions).

## Run

```
node server.js            # http://localhost:3000 (PORT env var on Railway)
```

No dependencies. Railway runs `npm start`.

## Rebuild the data

The page reads `data/jmf.js`, built by the scripts in `build/` (Python 3 with `requests` and `lxml`; needs an OpenAlex API key in `OPENALEX_API_KEY`). Raw pulls are cached in `data-raw/` (not committed).

```
cd build
python pull_sets.py        # every work linked to JMF (funder, full text, affiliations, title/abstract, JMF authors)
python fetch_tei.py        # GROBID full text for those works (OpenAlex content API, ~$0.01 each)
python classify.py         # read the JMF sentences, classify each work, tag programs
python pull_landscape.py   # field aggregates for "Immunodeficiency and Autoimmune Disorders" (T11725)
python build_data.py       # write data/jmf.js
```

Delete `data-raw/` to refresh everything from the live API.
