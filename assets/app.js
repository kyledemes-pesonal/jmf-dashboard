/* JMF in OpenAlex: dashboard logic. Data: window.JMF (built by build/build_data.py). */
(function () {
  const D = window.JMF;
  const C = window.Charts;
  const { fmt, esc } = C;
  const $ = (s, e) => (e || document).querySelector(s);
  const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
  const cname = (c) => { try { return c ? regionNames.of(c) : 'Unknown'; } catch (e) { return c; } };
  const pct = (a, b, d) => (b ? (100 * a / b).toFixed(d || 0) + '%' : '–');
  const YMIN = 1987, YMAX = Math.max(...D.works.map((w) => w.y || 0));
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const JMF_ID = 'F4320306433';
  const LASTFULL = YMAX - 1;
  const ytd = (y) => (y === YMAX ? '<div class="small" style="margin-top:4px">' + YMAX + ' so far (data as of ' + D.generated + ')</div>' : '');

  const CONN = {
    F: { short: 'Funded', label: 'Funded', color: 'var(--s1)', desc: 'OpenAlex lists JMF as a funder of the paper (from publisher metadata or the paper\'s own funding statement).' },
    A: { short: 'Acknowledged', label: 'Acknowledged in the text', color: 'var(--s2)', desc: 'The paper\'s funding or acknowledgements section credits JMF support, but OpenAlex doesn\'t link JMF as a funder yet.' },
    S: { short: 'JMF authors', label: 'Authored at JMF', color: 'var(--s3)', desc: 'An author lists the Jeffrey Modell Foundation itself as an affiliation.' },
    C: { short: 'Center affiliation', label: 'Jeffrey Modell Center affiliation', color: 'var(--s4)', desc: 'An author lists a Jeffrey Modell Center (diagnostic, research or excellence center) as an affiliation.' },
    M: { short: 'Mentions', label: 'Mentions JMF', color: 'var(--s5)', desc: 'The text mentions JMF without crediting support: it cites the 10 Warning Signs or Centers Network reports, lists a JMF grant in an author disclosure, or names JMF in passing.' },
  };
  const ORDER = ['F', 'A', 'S', 'C', 'M'];
  const MK = {
    warning: 'The 10 Warning Signs', network: 'Centers Network reports or data', disclosure: 'Author disclosures',
    other: 'Other mentions', unread: 'Full text not available',
  };
  const MK_DESC = {
    warning: 'Cites or uses the 10 Warning Signs.', network: 'Cites the Centers Network global reports, surveys or data.',
    disclosure: 'An author lists a JMF grant in a conflict-of-interest statement: support for the author, not for this paper.',
    other: 'Names JMF in passing, for example thanking it without describing support.', unread: 'OpenAlex found "Jeffrey Modell" in the text, but we couldn\'t read the full text to see why.',
  };
  const SUPPORT_ORDER = ['Grant or general funding', 'Support to a Jeffrey Modell Center', 'Fellowship or salary', 'In-kind (sequencing, tools)'];

  const st = { sel: new Set(['F', 'A', 'S', 'C']), y0: YMIN, y1: YMAX, tab: 'overview', period: 'recent', nih: true, prog: null, theme: 'All papers', evcat: 'all' };
  try { const t = localStorage.getItem('jmf-tab'); if (t) st.tab = t; } catch (e) { /* storage blocked */ }

  const inYears = (w) => w.y >= st.y0 && w.y <= st.y1;
  const primaryIn = (w, sel) => ORDER.find((c) => w.k.includes(c) && sel.has(c));
  const selected = () => D.works.filter((w) => inYears(w) && primaryIn(w, st.sel));
  const SUPPORTED = new Set(['F', 'A', 'S', 'C']);
  const workLink = (w) => '<a href="https://openalex.org/works/' + w.i + '" target="_blank" rel="noopener">' + esc(w.t) + '</a>';
  const badges = (w) => ORDER.filter((c) => w.k.includes(c)).map((c) => '<i class="badge" title="' + CONN[c].label + '" style="background:' + CONN[c].color + '"></i>').join('');
  const connText = (w) => ORDER.filter((c) => w.k.includes(c)).map((c) => CONN[c].short).join('; ');
  const countBy = (arr, keyf) => { const m = new Map(); arr.forEach((x) => { const ks = keyf(x); (Array.isArray(ks) ? ks : [ks]).forEach((k) => { if (k != null) m.set(k, (m.get(k) || 0) + 1); }); }); return m; };
  const top = (m, n) => Array.from(m.entries()).sort((a, b) => b[1] - a[1]).slice(0, n);
  const instName = (i) => D.institutions[i].n;
  const card = (title, sub, id, cls) => '<div class="card ' + (cls || '') + '"><h3>' + title + '</h3>' + (sub ? '<p class="sub">' + sub + '</p>' : '') + '<div id="' + id + '"></div></div>';

  /* ---------- filters ---------- */
  function initFilters() {
    const chips = $('#connchips');
    chips.innerHTML = ORDER.map((c) => '<button class="chip" type="button" data-c="' + c + '" aria-pressed="' + st.sel.has(c) + '" title="' + esc(CONN[c].desc) + '"><span class="sw" style="background:' + CONN[c].color + '"></span>' + CONN[c].short + '</button>').join('');
    chips.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      const c = b.dataset.c;
      if (st.sel.has(c)) { if (st.sel.size > 1) st.sel.delete(c); } else st.sel.add(c);
      chips.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', st.sel.has(x.dataset.c)));
      render();
    }));
    const opts = range(YMIN, YMAX).map((y) => '<option>' + y + '</option>').join('');
    $('#y0').innerHTML = opts; $('#y1').innerHTML = opts;
    $('#y0').value = st.y0; $('#y1').value = st.y1;
    $('#y0').addEventListener('change', (e) => { st.y0 = Math.min(+e.target.value, st.y1); e.target.value = st.y0; render(); });
    $('#y1').addEventListener('change', (e) => { st.y1 = Math.max(+e.target.value, st.y0); e.target.value = st.y1; render(); });
  }

  /* ---------- Overview ---------- */
  function overview() {
    const host = $('#tab-overview');
    const ws = selected();
    const sum = (f) => ws.reduce((s, w) => s + f(w), 0);
    const au = new Set(), ins = new Set(), co = new Set();
    ws.forEach((w) => { w.au.forEach((a) => au.add(a)); w.ins.forEach((i) => ins.add(i)); w.co.forEach((c) => co.add(c)); });
    const oa = ws.filter((w) => w.oa !== 'closed').length;
    const k = [
      [fmt(ws.length), 'Works'], [fmt(sum((w) => w.c)), 'Citations'], [fmt(au.size), 'Unique authors'], [fmt(ins.size), 'Institutions'],
      [fmt(co.size), 'Countries'], [pct(oa, ws.length), 'Open access'], [pct(sum((w) => w.p10), ws.length), 'In the top 10% most cited'],
    ];
    host.innerHTML =
      '<div class="kpis">' + k.map((x) => '<div class="kpi"><div class="v">' + x[0] + '</div><div class="l">' + x[1] + '</div></div>').join('') + '</div>' +
      card('Works per year', 'Each work is counted once, under its strongest connection to JMF (the order of the chips above). Hover for the yearly breakdown.', 'ov-years') +
      '<div class="grid g2" style="margin-top:14px">' +
      card('Countries', 'Works with at least one author in each country.', 'ov-countries') +
      card('Institutions', 'Works with at least one author at each institution (including its sub-units).', 'ov-inst') +
      card('Research topics', 'The main OpenAlex topic of each work.', 'ov-topics') +
      card('Open access', 'How each work can be read: gold, diamond and hybrid are open at the publisher; green is open in a repository; bronze is free to read without an open licence.', 'ov-oa') +
      '</div>' +
      '<h2>Most-cited works</h2><p class="note">Colored dots show every way a work is connected to JMF. "Top 1%" means among the 1% most-cited works of its field and year.</p><div class="card" id="ov-table"></div>';

    const years = range(st.y0, st.y1);
    const byYear = new Map();
    ws.forEach((w) => { const p = primaryIn(w, st.sel); const key = w.y + p; byYear.set(key, (byYear.get(key) || 0) + 1); });
    C.columns($('#ov-years'), { years, series: ORDER.filter((c) => st.sel.has(c)).map((c) => ({ key: c, label: CONN[c].label, color: CONN[c].color })), value: (y, c) => byYear.get(y + c) || 0, height: 260, aria: 'Works per year by connection to JMF', tipExtra: ytd });

    C.bars($('#ov-countries'), top(countBy(ws, (w) => w.co), 15).map(([c, n]) => ({ label: cname(c), value: n })));
    C.bars($('#ov-inst'), top(countBy(ws, (w) => w.ins), 15).map(([i, n]) => ({ label: instName(i), tag: D.institutions[i].cc, value: n })));
    C.bars($('#ov-topics'), top(countBy(ws, (w) => w.tp), 12).map(([t, n]) => ({ label: D.topics[t].n, title: D.topics[t].n + ' (' + D.topics[t].sf + ')', value: n })));
    const oaOrder = ['gold', 'diamond', 'hybrid', 'green', 'bronze', 'closed'];
    const oam = countBy(ws, (w) => w.oa);
    C.bars($('#ov-oa'), oaOrder.filter((s) => oam.get(s)).map((s) => ({ label: s[0].toUpperCase() + s.slice(1), value: oam.get(s), color: s === 'closed' ? 'var(--gray-series)' : 'var(--s1)', display: fmt(oam.get(s)) + ' · ' + pct(oam.get(s), ws.length) })));

    C.table($('#ov-table'), [
      { key: 't', label: 'Work', html: (w) => badges(w) + ' ' + workLink(w) + (w.p1 ? '<span class="tag">Top 1%</span>' : ''), csv: (w) => w.t },
      { key: 'y', label: 'Year', num: true, html: (w) => w.y },
      { key: 'v', label: 'Venue', html: (w) => esc(w.v != null ? D.venues[w.v] : ''), csv: (w) => (w.v != null ? D.venues[w.v] : '') },
      { key: 'c', label: 'Citations', num: true },
      { key: 'k', label: 'Connection', html: (w) => esc(connText(w)), csv: connText },
      { key: 'd', label: 'DOI', html: (w) => (w.d ? '<a href="https://doi.org/' + esc(w.d) + '" target="_blank" rel="noopener">' + esc(w.d) + '</a>' : ''), csv: (w) => w.d },
    ], ws, { sort: 'c', csv: 'jmf-works.csv', placeholder: 'Search titles, venues, DOIs' });
  }

  /* ---------- How JMF shows up ---------- */
  function connections() {
    const host = $('#tab-connections');
    const ws = D.works.filter(inYears);
    const pm = countBy(ws, (w) => w.pk);
    const supported = ws.filter((w) => w.pk !== 'M').length;
    const combos = top(countBy(ws.filter((w) => w.k.length > 1), (w) => w.k), 8);
    host.innerHTML =
      '<div class="callout">Between ' + st.y0 + ' and ' + st.y1 + ', OpenAlex finds <b>' + fmt(ws.length) + ' works</b> connected to JMF. <b>' + fmt(supported) + '</b> of them were supported by JMF or written at JMF or a Jeffrey Modell Center; the other ' + fmt(ws.length - supported) + ' mention JMF, mostly by citing the 10 Warning Signs or the Centers Network reports.</div>' +
      '<div class="grid g2">' +
      card('Five ways JMF shows up', 'Each work counted once, under its strongest connection. Hover for definitions.', 'cn-types') +
      card('Works with more than one connection', 'For example, a paper funded by JMF with an author at a Jeffrey Modell Center.', 'cn-combos') +
      card('What kind of support', 'For funded and acknowledged works whose funding statement we could read, the kind of support it describes.', 'cn-support') +
      card('JMF programs named in the papers', 'Works that name a JMF program or resource within a couple of sentences of JMF. Click a bar to list the works.', 'cn-progs') +
      '</div>' +
      '<div class="card" id="cn-proglist" style="margin-top:14px;display:none"></div>' +
      '<h2>Mentions</h2><p class="note">Works that mention JMF without crediting support. Most cite the 10 Warning Signs or the Centers Network reports, a measure of JMF\'s reach beyond the research it funds.</p>' +
      '<div class="grid g2">' + card('Why they mention JMF', '', 'cn-mk') + card('What they are about', 'Main topics of the works that mention JMF.', 'cn-mtopics') + '</div>' +
      '<div class="card" style="margin-top:14px"><h3>Recurring keywords in the mentions</h3><p class="sub">OpenAlex keywords on the works that mention JMF, with the number of works.</p><div class="kw" id="cn-kw"></div></div>' +
      '<h2>Read the evidence</h2><p class="note">The sentence in each paper that connects it to JMF, from the full text OpenAlex holds. Choose a category to narrow the list.</p>' +
      '<div class="card"><div class="chips" id="cn-evchips" style="margin-bottom:10px"></div><div id="cn-ev"></div></div>';

    C.bars($('#cn-types'), ORDER.map((c) => ({ key: c, label: CONN[c].label, value: pm.get(c) || 0, color: CONN[c].color,
      tip: C.tipRows(CONN[c].label, [{ label: 'Works', value: fmt(pm.get(c) || 0) }]) + '<div style="margin-top:4px;color:var(--ink-2)">' + esc(CONN[c].desc) + '</div>' })));
    C.bars($('#cn-combos'), combos.map(([k, n]) => ({ label: k.split('').map((c) => CONN[c].short).join(' + '), value: n })));
    const sp = countBy(ws.filter((w) => w.sp), (w) => w.sp);
    C.bars($('#cn-support'), SUPPORT_ORDER.map((s) => ({ label: s, value: sp.get(s) || 0 })));
    const pr = countBy(ws, (w) => w.pr);
    const progRows = D.programs.map((p, i) => ({ key: i, label: p, value: pr.get(i) || 0 })).sort((a, b) => b.value - a.value);
    const drawProgs = () => C.bars($('#cn-progs'), progRows, { selected: st.prog, onClick: (r) => { st.prog = st.prog === r.key ? null : r.key; drawProgs(); progList(); } });
    function progList() {
      const box = $('#cn-proglist');
      if (st.prog == null) { box.style.display = 'none'; return; }
      box.style.display = 'block';
      box.innerHTML = '<h3>' + esc(D.programs[st.prog]) + '</h3><p class="sub">Works that name this program near a JMF mention. Click the bar again to close.</p><div id="cn-proglist-t"></div>';
      C.table($('#cn-proglist-t'), [
        { key: 't', label: 'Work', html: (w) => badges(w) + ' ' + workLink(w) + (w.q ? '<blockquote class="q">' + esc(w.q) + '</blockquote>' : ''), csv: (w) => w.t },
        { key: 'y', label: 'Year', num: true, html: (w) => w.y },
        { key: 'c', label: 'Citations', num: true },
      ], ws.filter((w) => w.pr.includes(st.prog)), { sort: 'y', pageSize: 10, csv: 'jmf-program-' + st.prog + '.csv' });
    }
    drawProgs(); progList();

    const ms = ws.filter((w) => w.pk === 'M');
    const mk = countBy(ms, (w) => w.mk);
    C.bars($('#cn-mk'), Object.keys(MK).map((k) => ({ label: MK[k], value: mk.get(k) || 0, color: 'var(--s5)',
      tip: C.tipRows(MK[k], [{ label: 'Works', value: fmt(mk.get(k) || 0) }]) + '<div style="margin-top:4px;color:var(--ink-2)">' + esc(MK_DESC[k]) + '</div>' })));
    C.bars($('#cn-mtopics'), top(countBy(ms, (w) => w.tp), 10).map(([t, n]) => ({ label: D.topics[t].n, value: n, color: 'var(--s5)' })));
    $('#cn-kw').innerHTML = top(countBy(ms, (w) => w.kw), 30).map(([k, n]) => '<span>' + esc(D.keywords[k]) + '<b>' + n + '</b></span>').join('');

    const EVC = { all: 'All', a: 'Funding acknowledged', b: 'Center affiliation', c: 'Cites JMF resources', e: 'Author disclosure', d: 'Other' };
    const evAll = ws.filter((w) => w.q);
    const drawEv = () => {
      $('#cn-evchips').innerHTML = Object.keys(EVC).map((k) => '<button class="chip solid" type="button" data-k="' + k + '" aria-pressed="' + (st.evcat === k) + '">' + EVC[k] + ' <span class="small">' + fmt(k === 'all' ? evAll.length : evAll.filter((w) => w.qc === k).length) + '</span></button>').join('');
      $('#cn-evchips').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { st.evcat = b.dataset.k; drawEv(); }));
      C.table($('#cn-ev'), [
        { key: 't', label: 'Work and evidence', html: (w) => badges(w) + ' ' + workLink(w) + '<blockquote class="q">' + esc(w.q) + '</blockquote>', csv: (w) => w.t },
        { key: 'y', label: 'Year', num: true, html: (w) => w.y },
        { key: 'qc', label: 'Category', html: (w) => esc(EVC[w.qc]), csv: (w) => EVC[w.qc] },
        { key: 'q', label: 'Sentence', html: () => '', csv: (w) => w.q },
      ].filter((c) => c.key !== 'q'), st.evcat === 'all' ? evAll : evAll.filter((w) => w.qc === st.evcat), { sort: 'y', pageSize: 10, csv: 'jmf-evidence.csv', placeholder: 'Search titles and sentences' });
    };
    drawEv();
  }

  /* ---------- Centers ---------- */
  function centers() {
    const host = $('#tab-centers');
    const byW = new Map(D.works.map((w) => [w.i, w]));
    const rows = D.centers.filter((r) => r.y >= st.y0 && r.y <= st.y1);
    const works = new Set(rows.map((r) => r.w));
    const authors = new Set(rows.map((r) => r.aid || r.au));
    const hostOf = (r) => (r.hosts.length ? r.hosts[0] : null);
    const hostW = new Map();
    rows.forEach((r) => { const h = hostOf(r); const k = h == null ? 'none' : h; if (!hostW.has(k)) hostW.set(k, new Set()); hostW.get(k).add(r.w); });
    const ccW = new Map();
    rows.forEach((r) => r.cc.forEach((c) => { if (!ccW.has(c)) ccW.set(c, new Set()); ccW.get(c).add(r.w); }));
    const hostLabel = (h) => { if (h === 'none') return 'Host institution not identified'; const I = D.institutions[h]; return I.n + (I.city ? ', ' + I.city : ''); };
    const funded = Array.from(works).filter((id) => /[FA]/.test(byW.get(id).k)).length;
    host.innerHTML =
      '<div class="callout">JMF confirmed that a Jeffrey Modell Center affiliation usually means JMF has supported the work. Between ' + st.y0 + ' and ' + st.y1 + ', <b>' + fmt(works.size) + ' works</b> have at least one author at a Jeffrey Modell Center, by <b>' + fmt(authors.size) + ' authors</b> at <b>' + fmt(hostW.size) + ' host institutions</b> in ' + fmt(ccW.size) + ' countries. ' + fmt(funded) + ' of these works also credit JMF funding.</div>' +
      card('Works per year with a Jeffrey Modell Center author', '', 'ce-years') +
      '<div class="grid g2" style="margin-top:14px">' +
      card('Centers by host institution', 'The institution each Jeffrey Modell Center sits in, from the author\'s affiliation.', 'ce-hosts') +
      card('Centers by country', '', 'ce-cc') + '</div>' +
      '<h2>Every Jeffrey Modell Center affiliation</h2><p class="note">One row per author per paper, with the affiliation exactly as printed. Download the CSV to check them.</p><div class="card" id="ce-table"></div>';
    const yw = new Map();
    D.works.forEach((w) => { if (w.k.includes('C') && inYears(w)) yw.set(w.y, (yw.get(w.y) || 0) + 1); });
    C.columns($('#ce-years'), { years: range(st.y0, st.y1), series: [{ key: 'C', label: 'Works', color: CONN.C.color }], value: (y) => yw.get(y) || 0, height: 220, tipExtra: ytd });
    C.bars($('#ce-hosts'), Array.from(hostW.entries()).map(([h, s]) => [h, s.size]).sort((a, b) => b[1] - a[1]).slice(0, 20)
      .map(([h, n]) => ({ label: hostLabel(h), tag: h === 'none' ? '' : D.institutions[h].cc, value: n, color: CONN.C.color })));
    C.bars($('#ce-cc'), Array.from(ccW.entries()).map(([c, s]) => [c, s.size]).sort((a, b) => b[1] - a[1]).slice(0, 20).map(([c, n]) => ({ label: cname(c), value: n, color: CONN.C.color })));
    const trows = rows.map((r) => { const w = byW.get(r.w); const h = hostOf(r); return Object.assign({}, r, { host: h == null ? '' : D.institutions[h].n, city: h == null ? '' : (D.institutions[h].city || ''), country: r.cc.map(cname).join('; '), conn: connText(w), doi: w.d, wk: w }); });
    C.table($('#ce-table'), [
      { key: 'y', label: 'Year', num: true, html: (r) => r.y },
      { key: 'au', label: 'Author', html: (r) => (r.aid ? '<a href="https://openalex.org/authors/' + r.aid + '" target="_blank" rel="noopener">' + esc(r.au) + '</a>' : esc(r.au)) },
      { key: 'seg', label: 'Center (as printed)', html: (r) => esc(r.seg), csv: (r) => r.s, csvLabel: 'Affiliation (as printed)' },
      { key: 'host', label: 'Host institution', html: (r) => esc(r.host) + (r.city ? '<div class="small">' + esc(r.city) + '</div>' : '') },
      { key: 'city', label: 'City', html: () => '', csv: (r) => r.city },
      { key: 'country', label: 'Country' },
      { key: 't', label: 'Work', html: (r) => badges(r.wk) + ' ' + workLink(r.wk), csv: (r) => r.t },
      { key: 'conn', label: 'Connections', html: () => '', csv: (r) => r.conn },
      { key: 'doi', label: 'DOI', html: () => '', csv: (r) => r.doi },
    ].filter((c) => !['city', 'conn', 'doi'].includes(c.key) || false), trows, { sort: 'y', csv: 'jeffrey-modell-center-affiliations.csv', placeholder: 'Search authors, centers, institutions, countries' });
    // CSV should carry the hidden columns too
    const btn = $('#ce-table .tbar .btn');
    if (btn) {
      const fresh = btn.cloneNode(true); btn.replaceWith(fresh);
      fresh.addEventListener('click', () => C.downloadCSV('jeffrey-modell-center-affiliations.csv', [
        { key: 'y', label: 'Year' }, { key: 'au', label: 'Author' }, { key: 'aid', label: 'OpenAlex author id' }, { key: 's', label: 'Affiliation (as printed)' },
        { key: 'host', label: 'Host institution' }, { key: 'city', label: 'City' }, { key: 'country', label: 'Country' }, { key: 't', label: 'Work title' },
        { key: 'w', label: 'OpenAlex work id' }, { key: 'doi', label: 'DOI' }, { key: 'conn', label: 'Connections to JMF' }], trows));
    }
  }

  /* ---------- 40 years ---------- */
  function history() {
    const host = $('#tab-history');
    const L = D.landscape;
    const fy = new Map(L.fieldYear);
    const sup = D.works.filter((w) => w.pk !== 'M' && w.y >= YMIN);
    const supY = new Map(); sup.forEach((w) => { const key = w.y + w.pk; supY.set(key, (supY.get(key) || 0) + 1); });
    const supTopic = new Map(); sup.filter((w) => w.tp != null && D.topics[w.tp].id === L.topic.id).forEach((w) => supTopic.set(w.y, (supTopic.get(w.y) || 0) + 1));
    host.innerHTML =
      '<div class="callout">JMF was founded in 1987. That year OpenAlex has ' + fmt(fy.get(1987) || 0) + ' papers on immunodeficiency and autoimmune disorders; in ' + LASTFULL + ' it has ' + fmt(fy.get(LASTFULL) || 0) + '. This view sets the research connected to JMF against that growth and picks out papers that may mark milestones, as a starting point for the 40th anniversary story.</div>' +
      '<div class="grid g2">' +
      card('The field: papers per year', 'Works whose main OpenAlex topic is "' + esc(L.topic.name) + '".', 'hi-field') +
      card('Research connected to JMF: papers per year', 'Funded, acknowledged, JMF-authored or Jeffrey Modell Center works (mentions excluded).', 'hi-jmf') +
      '</div>' +
      '<div class="card" style="margin-top:14px"><h3>Share of the field connected to JMF</h3><p class="sub">Papers in the topic above that are connected to JMF, as a share of all papers in the topic each year.</p><div id="hi-share"></div></div>' +
      '<p class="note" style="margin-top:10px">Funding links in OpenAlex are sparse before about 2008, when publishers began depositing funder information, so the early years undercount JMF\'s role. Papers from JMF\'s first two decades show up mostly through Jeffrey Modell Center affiliations and acknowledgements in the full text.</p>' +
      '<h2>Candidate milestones</h2><p class="note">The most-cited papers connected to JMF in each decade, grouped by what their titles describe. This is a first cut by title keywords, not an expert judgment: the next step is to review it with JMF\'s scientific advisors and add the discoveries and treatments JMF already knows it contributed to.</p>' +
      '<div class="chips" id="hi-themes" style="margin-bottom:12px"></div><div class="tl" id="hi-tl"></div>';
    const yrs = range(YMIN, YMAX);
    C.columns($('#hi-field'), { years: yrs, series: [{ key: 'f', label: 'Papers', color: 'var(--gray-series)' }], value: (y) => fy.get(y) || 0, height: 220, tipExtra: ytd });
    C.columns($('#hi-jmf'), { years: yrs, series: ['F', 'A', 'S', 'C'].map((c) => ({ key: c, label: CONN[c].label, color: CONN[c].color })), value: (y, c) => supY.get(y + c) || 0, height: 220, tipExtra: ytd });
    C.lines($('#hi-share'), [{ key: 's', label: 'Share of the field connected to JMF', color: 'var(--s1)', points: yrs.map((y) => [y, fy.get(y) ? Math.round(1000 * (supTopic.get(y) || 0) / fy.get(y)) / 10 : 0]) }], { x0: 1995, x1: LASTFULL, height: 200, fmty: (v) => v + '%' });

    const themes = ['All papers'].concat(D.themes);
    const drawTl = () => {
      $('#hi-themes').innerHTML = themes.map((t) => '<button class="chip solid" type="button" aria-pressed="' + (st.theme === t) + '">' + esc(t) + '</button>').join('');
      $('#hi-themes').querySelectorAll('button').forEach((b, i) => b.addEventListener('click', () => { st.theme = themes[i]; drawTl(); }));
      const decs = [[1987, 1999, '1987–1999'], [2000, 2009, '2000s'], [2010, 2019, '2010s'], [2020, YMAX, '2020s']];
      $('#hi-tl').innerHTML = decs.map(([a, b, lab]) => {
        const xs = sup.filter((w) => w.y >= a && w.y <= b && (st.theme === 'All papers' || w.th.includes(st.theme))).sort((p, q) => q.c - p.c).slice(0, 6);
        return '<div class="dec"><h3>' + lab + '</h3><ul>' + (xs.length ? xs.map((w) => '<li>' + workLink(w) + '<div class="meta">' + badges(w) + ' ' + w.y + (w.v != null ? ' · ' + esc(D.venues[w.v]) : '') + ' · ' + fmt(w.c) + ' citations · ' + esc(connText(w)) + '</div></li>').join('') : '<li class="small">No papers found for this theme in this decade.</li>') + '</ul></div>';
      }).join('');
    };
    drawTl();
  }

  /* ---------- Funding landscape ---------- */
  function landscape() {
    const host = $('#tab-landscape');
    const L = D.landscape;
    const PER = { recent: ['2021–2026', 2021, YMAX], '2011_2020': ['2011–2020', 2011, 2020], all: ['All years', 1900, YMAX] };
    const [plab, pa, pb] = PER[st.period];
    let rows = L.funders[st.period].map((r) => Object.assign({}, r));
    if (st.nih) {
      rows = rows.filter((r) => !r.nih);
      rows.push({ id: 'NIH', n: 'NIH (all institutes)', cc: 'US', c: L.nih[st.period], kind: 'Government' });
      rows.sort((a, b) => b.c - a.c);
    }
    const rank = rows.findIndex((r) => r.id === JMF_ID) + 1;
    const jm = rows.find((r) => r.id === JMF_ID);
    const priv = rows.filter((r) => r.kind === 'Private foundation or charity');
    const privRank = priv.findIndex((r) => r.id === JMF_ID) + 1;
    const nextPriv = priv.find((r) => r.id !== JMF_ID);
    host.innerHTML =
      '<div class="filters" style="padding-top:4px"><span class="lab">Period</span><div class="chips" id="la-per"></div><button class="chip" id="la-nih" type="button" aria-pressed="' + st.nih + '"><span class="sw" style="background:var(--ink-2)"></span>Count NIH institutes as one funder</button></div>' +
      '<div class="callout">In ' + plab + ', JMF is credited on <b>' + fmt(jm ? jm.c : 0) + '</b> of the ' + (st.period === 'recent' ? fmt(L.fieldRecent) : 'all') + ' papers in "' + esc(L.topic.name) + '", <b>#' + rank + '</b> among all funders' + (st.nih ? ' (counting NIH as one)' : ' (NIH institutes counted separately)') + '. ' +
      (privRank === 1 ? 'It is the <b>most-credited private foundation</b> in the field' + (nextPriv ? ', ahead of ' + esc(nextPriv.n) + ' (' + fmt(nextPriv.c) + ')' : '') + '.' : '') + '</div>' +
      '<div class="grid g2">' +
      card('Top 20 funders of the field', 'Papers crediting each funder. Tags give the country and kind of funder.', 'la-top') +
      card('Foundations, charities and companies', 'The field\'s 15 most-credited non-government funders (universities, hospitals and institutes left out).', 'la-priv') + '</div>' +
      '<div class="card" style="margin-top:14px"><h3>How the leading funders have changed</h3><p class="sub">Papers per year in the field crediting JMF and the next largest funders, 2000–' + LASTFULL + '. NIH is left out so the others can be read: it grew from ' + fmt((new Map(L.trend.NIH || [])).get(2000) || 0) + ' papers in 2000 to ' + fmt((new Map(L.trend.NIH || [])).get(LASTFULL) || 0) + ' in ' + LASTFULL + '.</p><div id="la-trend"></div></div>' +
      '<h2>Who JMF funds alongside</h2><p class="note">Other funders credited on the papers JMF funds (' + plab + '). These are existing partners, and a guide to who else backs the same researchers.</p><div class="card" id="la-co"></div>' +
      '<h2>Where the field works, and where JMF is</h2><p class="note">Since 2021: each country\'s share of the field\'s papers, next to its share of JMF-connected papers in the field. Countries with a big share of the field and a small share of JMF\'s are places JMF has room to grow.</p><div class="card" id="la-cc"></div>' +
      '<h2>Institutions: partners and opportunities</h2><p class="note">The field\'s 60 most productive institutions since 2021 (including sub-units) and how many of their papers in the field are connected to JMF. Sort by any column.</p><div class="card" id="la-inst"></div>';
    $('#la-per').innerHTML = Object.keys(PER).map((k) => '<button class="chip solid" type="button" data-k="' + k + '" aria-pressed="' + (st.period === k) + '">' + PER[k][0] + '</button>').join('');
    $('#la-per').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { st.period = b.dataset.k; landscape(); }));
    $('#la-nih').addEventListener('click', () => { st.nih = !st.nih; landscape(); });
    const fRow = (r) => ({ label: r.n, tag: [r.cc, r.kind === 'Private foundation or charity' ? 'Foundation' : r.kind === 'Company' ? 'Company' : r.kind === 'University or institute' ? 'Institution' : ''].filter(Boolean).join(' · '), value: r.c, color: r.id === JMF_ID ? 'var(--s2)' : 'var(--s1)' });
    C.bars($('#la-top'), rows.slice(0, 20).map(fRow));
    C.bars($('#la-priv'), rows.filter((r) => r.kind === 'Private foundation or charity' || r.kind === 'Company').slice(0, 15).map(fRow));

    const T = L.trend, nm = L.trendNames;
    const pick = ['F4320321001', JMF_ID, 'F4320334764', 'F4320320883', 'F4320310420'].filter((k) => T[k]);
    const cols = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)'];
    const shortN = { [JMF_ID]: 'JMF', F4320321001: 'NSFC', F4320334764: 'JSPS', F4320320883: 'ANR', F4320310420: 'CSL Behring' };
    C.lines($('#la-trend'), pick.map((k, i) => ({ key: k, label: nm[k], short: shortN[k], color: cols[i], width: k === JMF_ID ? 3 : 2, emph: k === JMF_ID, points: T[k] })), { x0: 2000, x1: LASTFULL, height: 280, endLabels: true });

    const fw = D.works.filter((w) => w.k.includes('F') && w.y >= pa && w.y <= pb);
    const co = top(countBy(fw, (w) => w.fu.filter((f) => D.funders[f].id !== JMF_ID)), 15);
    C.bars($('#la-co'), co.map(([f, n]) => ({ label: D.funders[f].n, value: n, display: fmt(n) + ' · ' + pct(n, fw.length) })), { unit: 'JMF-funded papers' });

    const recent = D.works.filter((w) => w.pk !== 'M' && w.y >= 2021 && w.tp != null && D.topics[w.tp].id === L.topic.id);
    const jc = countBy(recent, (w) => w.co);
    C.bars($('#la-cc'), L.countries.slice(0, 20).map(([c, n]) => ({ label: cname(c), value: 100 * n / L.fieldRecent, value2: 100 * (jc.get(c) || 0) / Math.max(1, recent.length), color: 'var(--s1)', color2: 'var(--s2)',
      display: (100 * n / L.fieldRecent).toFixed(1) + '% · ' + (100 * (jc.get(c) || 0) / Math.max(1, recent.length)).toFixed(1) + '%' })),
    { fmtv: (v) => v.toFixed(1) + '%', unit: 'Share of the field', unit2: 'Share of JMF-connected papers', legend: [{ label: 'Share of the field\'s papers', color: 'var(--s1)' }, { label: 'Share of JMF-connected papers in the field', color: 'var(--s2)' }] });

    const ji = new Map();
    recent.forEach((w) => w.ins.forEach((i) => { const id = D.institutions[i].id; ji.set(id, (ji.get(id) || 0) + 1); }));
    const centerHosts = new Set(D.centers.flatMap((r) => r.hosts.map((h) => D.institutions[h].id)));
    const irows = L.institutions.map(([id, n, c]) => ({ id, n, c, j: ji.get(id) || 0, s: (ji.get(id) || 0) / c, ctr: centerHosts.has(id) ? 'Yes' : '' }));
    C.table($('#la-inst'), [
      { key: 'n', label: 'Institution', html: (r) => '<a href="https://openalex.org/institutions/' + r.id + '" target="_blank" rel="noopener">' + esc(r.n) + '</a>' },
      { key: 'c', label: 'Papers in the field', num: true },
      { key: 'j', label: 'Connected to JMF', num: true },
      { key: 's', label: 'Share', num: true, html: (r) => (100 * r.s).toFixed(0) + '%', csv: (r) => (100 * r.s).toFixed(1) },
      { key: 'ctr', label: 'Hosts a Jeffrey Modell Center', html: (r) => esc(r.ctr) },
    ], irows, { sort: 'c', pageSize: 20, csv: 'field-institutions.csv', placeholder: 'Search institutions' });
  }

  /* ---------- About ---------- */
  function about() {
    const host = $('#tab-about');
    const n = (c) => D.works.filter((w) => w.pk === c).length;
    host.innerHTML = '<div class="card" style="max-width:860px"><h3>How this was built</h3>' +
      '<p class="sub">All data comes from <a href="https://openalex.org">OpenAlex</a> (open, CC0), as of ' + esc(D.generated) + '. The dashboard combines five routes to JMF:</p>' +
      '<ul class="sub">' +
      '<li><b>Funded</b> (' + fmt(n('F')) + '): works whose OpenAlex record lists JMF (<a href="https://openalex.org/funders/F4320306433">F4320306433</a>, ROR 04cc1bd73) as a funder.</li>' +
      '<li><b>Acknowledged</b> (' + fmt(n('A')) + '): works that mention "Jeffrey Modell" in their full text, where reading the funding and acknowledgement sections shows JMF support (grants, fellowships, center support, sequencing through Jeffrey\'s Insights). Rules were checked by hand against a random sample of 40 works and agreed on 37.</li>' +
      '<li><b>Authored at JMF</b> (' + fmt(n('S')) + '): an author lists the Foundation itself as an affiliation, for example the Centers Network global reports.</li>' +
      '<li><b>Jeffrey Modell Center affiliation</b> (' + fmt(n('C')) + '): an author lists a Jeffrey Modell Center.</li>' +
      '<li><b>Mentions</b> (' + fmt(n('M')) + '): everything else that names JMF in its full text, title or abstract.</li></ul>' +
      '<p class="sub">Each work can have several connections; the charts count it once, under its strongest. The field is the OpenAlex topic "' + esc(D.landscape.topic.name) + '" (main topic of each work), ' + fmt(D.landscape.fieldTotal) + ' papers in all.</p>' +
      '<h3 style="margin-top:14px">Known gaps</h3><ul class="sub">' +
      '<li>Full text is available for about three in four works, so some acknowledgements are missed.</li>' +
      '<li>Funding links are sparse before about 2008, which undercounts JMF\'s early years.</li>' +
      '<li>JMF\'s own grant list would let OpenAlex link each paper to the specific JMF grant or program, with titles, investigators and dates.</li>' +
      '<li>Programs and milestone themes are matched by keyword and need review by people who know JMF\'s work.</li></ul>' +
      '<p class="sub"><button class="btn" type="button" id="dl-all">Download all ' + fmt(D.works.length) + ' works (CSV)</button></p></div>';
    $('#dl-all').addEventListener('click', () => C.downloadCSV('jmf-all-connected-works.csv', [
      { key: 'i', label: 'OpenAlex work id' }, { key: 'd', label: 'DOI' }, { key: 't', label: 'Title' }, { key: 'y', label: 'Year' },
      { key: 'v', label: 'Venue', csv: (w) => (w.v != null ? D.venues[w.v] : '') }, { key: 'c', label: 'Citations' },
      { key: 'pk', label: 'Strongest connection', csv: (w) => CONN[w.pk].label }, { key: 'k', label: 'All connections', csv: connText },
      { key: 'mk', label: 'Mention type', csv: (w) => (w.mk ? MK[w.mk] : '') }, { key: 'sp', label: 'Kind of support' },
      { key: 'pr', label: 'JMF programs named', csv: (w) => w.pr.map((p) => D.programs[p]).join('; ') },
      { key: 'tp', label: 'Main topic', csv: (w) => (w.tp != null ? D.topics[w.tp].n : '') }, { key: 'oa', label: 'Open access status' },
      { key: 'co', label: 'Countries', csv: (w) => w.co.join('; ') }, { key: 'q', label: 'Evidence sentence' }], D.works));
  }

  /* ---------- shell ---------- */
  const R = { overview, connections, centers, history, landscape, about };
  function render() {
    document.querySelectorAll('nav.tabs button').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === st.tab));
    document.querySelectorAll('section.tab').forEach((s) => s.classList.toggle('on', s.id === 'tab-' + st.tab));
    $('#filters').style.display = ['overview', 'connections', 'centers'].includes(st.tab) ? '' : 'none';
    $('#connchips').style.display = st.tab === 'overview' ? '' : 'none';
    $('#connchips').previousElementSibling.style.display = st.tab === 'overview' ? '' : 'none';
    C.hideTip();
    R[st.tab]();
  }
  document.querySelectorAll('nav.tabs button').forEach((b) => b.addEventListener('click', () => {
    st.tab = b.dataset.tab;
    try { localStorage.setItem('jmf-tab', st.tab); } catch (e) { /* storage blocked */ }
    render();
  }));
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(render, 150); });
  const tb = $('#themebtn');
  const setThemeLabel = () => { const dark = document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches); tb.textContent = dark ? 'Light mode' : 'Dark mode'; };
  tb.addEventListener('click', () => {
    const dark = tb.textContent === 'Dark mode';
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    try { localStorage.setItem('jmf-theme', document.documentElement.dataset.theme); } catch (e) { /* storage blocked */ }
    setThemeLabel(); render();
  });
  try { const t = localStorage.getItem('jmf-theme'); if (t) document.documentElement.dataset.theme = t; } catch (e) { /* storage blocked */ }
  setThemeLabel();
  $('#gen').textContent = 'Data as of ' + D.generated + '.';
  $('#draft').textContent = 'First version for discussion · data as of ' + D.generated;
  initFilters();
  render();
})();
