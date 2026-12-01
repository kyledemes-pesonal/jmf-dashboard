/* Small, dependency-free chart kit: stacked columns, horizontal bars, lines, tables. */
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const fmt = (n) => (n == null ? '–' : Number(n).toLocaleString('en-US'));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const tip = () => document.getElementById('tip');

  function showTip(evt, html) {
    const t = tip();
    t.innerHTML = html;
    t.style.display = 'block';
    const pad = 14, r = t.getBoundingClientRect();
    let x = evt.clientX + pad, y = evt.clientY + pad;
    if (x + r.width > window.innerWidth - 8) x = evt.clientX - r.width - pad;
    if (y + r.height > window.innerHeight - 8) y = evt.clientY - r.height - pad;
    t.style.left = Math.max(8, x) + 'px';
    t.style.top = Math.max(8, y) + 'px';
  }
  function hideTip() { tip().style.display = 'none'; }
  function tipRows(title, rows) {
    return '<div class="tt">' + esc(title) + '</div>' + rows.map((r) =>
      '<div class="tr"><span>' + (r.color ? '<i class="badge" style="background:' + r.color + '"></i>' : '') + esc(r.label) + '</span><span>' + r.value + '</span></div>').join('');
  }

  function el(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs || {}) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function niceMax(v, ticks) {
    if (v <= 0) return 1;
    const raw = v / ticks, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
    return step * ticks;
  }
  // Rounded data-end on top, square on the baseline.
  function topRounded(x, y, w, h, r) {
    r = Math.min(r, w / 2, h);
    return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
  }
  function legend(host, items, line) {
    const d = document.createElement('div');
    d.className = 'legend';
    d.innerHTML = items.map((i) => '<span><i class="' + (line ? 'ln' : '') + '" style="background:' + i.color + '"></i>' + esc(i.label) + '</span>').join('');
    host.appendChild(d);
  }

  /* Stacked columns by year. opts: {years, series:[{key,label,color}], value(year,key), height, yLabel, tipExtra(year)} */
  function columns(host, o) {
    host.innerHTML = '';
    if (o.series.length > 1 && o.legend !== false) legend(host, o.series);
    const W = Math.max(300, host.clientWidth), H = o.height || 240;
    const m = { t: 10, r: 6, b: 24, l: 40 };
    const svg = el('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': o.aria || 'Column chart' }, host);
    const totals = o.years.map((y) => o.series.reduce((s, se) => s + (o.value(y, se.key) || 0), 0));
    const max = niceMax(Math.max(1, ...totals), 4);
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const bw = iw / o.years.length, gap = Math.max(1, Math.min(4, bw * 0.25));
    for (let i = 0; i <= 4; i++) {
      const v = (max / 4) * i, y = m.t + ih - (v / max) * ih;
      el('line', { x1: m.l, x2: W - m.r, y1: y, y2: y, class: i ? 'gridl' : 'base' }, svg);
      const t = el('text', { x: m.l - 6, y: y + 4, 'text-anchor': 'end' }, svg);
      t.textContent = o.pct ? v + '%' : fmt(v);
    }
    const every = o.years.length > 30 ? 5 : o.years.length > 14 ? 2 : 1;
    o.years.forEach((yr, i) => {
      const x = m.l + i * bw;
      if (yr % every === 0 || o.years.length <= 14) {
        const t = el('text', { x: x + bw / 2, y: H - 6, 'text-anchor': 'middle' }, svg);
        t.textContent = yr;
      }
      const hov = el('rect', { x, y: m.t, width: bw, height: ih, fill: 'transparent' }, svg);
      let base = m.t + ih;
      const visible = o.series.filter((se) => (o.value(yr, se.key) || 0) > 0);
      visible.forEach((se, j) => {
        const v = o.value(yr, se.key) || 0;
        let h = (v / max) * ih;
        const isTop = j === visible.length - 1;
        const hh = Math.max(0, h - (j > 0 ? 2 : 0));
        if (hh <= 0) { base -= h; return; }
        el('path', { d: isTop ? topRounded(x + gap / 2, base - h, bw - gap, hh, 3) : `M${x + gap / 2},${base}v${-hh}h${bw - gap}v${hh}Z`, fill: se.color, 'pointer-events': 'none' }, svg);
        base -= h;
      });
      hov.addEventListener('mousemove', (e) => {
        hov.setAttribute('class', 'hov');
        const rows = o.series.map((se) => ({ label: se.label, value: fmt(o.value(yr, se.key) || 0), color: se.color })).filter((r) => r.value !== '0');
        if (o.series.length > 1) rows.push({ label: 'Total', value: fmt(totals[i]) });
        showTip(e, tipRows(String(yr), rows.length ? rows : [{ label: 'None', value: '0' }]) + (o.tipExtra ? o.tipExtra(yr) : ''));
      });
      hov.addEventListener('mouseleave', () => { hov.setAttribute('class', ''); hideTip(); });
    });
  }

  /* Horizontal bars (HTML). rows:[{label, value, color, tag, title, key, value2, color2}] opts:{fmtv, onClick, selected, max, labels:[a,b]} */
  function bars(host, rows, o) {
    o = o || {};
    host.innerHTML = '';
    if (o.legend) legend(host, o.legend);
    const d = document.createElement('div');
    const two = rows.some((r) => r.value2 != null);
    d.className = 'bars' + (two ? ' two' : '');
    const max = o.max || Math.max(1, ...rows.map((r) => Math.max(r.value, r.value2 || 0)));
    const fv = o.fmtv || fmt;
    rows.forEach((r) => {
      const sel = o.selected != null && o.selected === r.key;
      const cells = [
        '<div class="bl" title="' + esc(r.title || r.label) + '"' + (sel ? ' style="font-weight:600"' : '') + '>' + esc(r.label) + (r.tag ? '<span class="tag">' + esc(r.tag) + '</span>' : '') + '</div>',
        '<div class="bt"><div class="bf" style="width:' + (100 * r.value / max) + '%;background:' + (r.color || 'var(--s1)') + '"></div>' +
          (r.value2 != null ? '<div class="bf bf2" style="width:' + (100 * r.value2 / max) + '%;background:' + (r.color2 || 'var(--s2)') + '"></div>' : '') + '</div>',
        '<div class="bv">' + (r.display || fv(r.value)) + '</div>'];
      const tipHtml = () => r.tip || tipRows(r.title || r.label, [{ label: o.unit || 'Works', value: fv(r.value), color: r.color }]
        .concat(r.value2 != null ? [{ label: o.unit2 || '', value: fv(r.value2), color: r.color2 }] : []));
      cells.forEach((h) => {
        const t = document.createElement('template');
        t.innerHTML = h;
        const c = t.content.firstChild;
        c.addEventListener('mousemove', (e) => showTip(e, tipHtml()));
        c.addEventListener('mouseleave', hideTip);
        if (o.onClick) { c.style.cursor = 'pointer'; c.addEventListener('click', () => o.onClick(r)); }
        d.appendChild(c);
      });
    });
    host.appendChild(d);
  }

  /* Lines. series:[{key,label,color,width,points:[[x,y]], emph}] opts:{x0,x1,height,fmty} */
  function lines(host, series, o) {
    o = o || {};
    host.innerHTML = '';
    legend(host, series, true);
    const W = Math.max(300, host.clientWidth), H = o.height || 260;
    const m = { t: 12, r: o.endLabels ? 120 : 10, b: 24, l: 40 };
    if (W < 520) m.r = 10;
    const svg = el('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': o.aria || 'Line chart' }, host);
    const xs = []; for (let x = o.x0; x <= o.x1; x++) xs.push(x);
    const ymax = niceMax(Math.max(1, ...series.flatMap((s) => s.points.filter((p) => p[0] >= o.x0 && p[0] <= o.x1).map((p) => p[1]))), 4);
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const X = (x) => m.l + ((x - o.x0) / Math.max(1, o.x1 - o.x0)) * iw, Y = (y) => m.t + ih - (y / ymax) * ih;
    for (let i = 0; i <= 4; i++) {
      const v = (ymax / 4) * i;
      el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: i ? 'gridl' : 'base' }, svg);
      const t = el('text', { x: m.l - 6, y: Y(v) + 4, 'text-anchor': 'end' }, svg);
      t.textContent = o.fmty ? o.fmty(v) : fmt(v);
    }
    const every = xs.length > 30 ? 5 : xs.length > 12 ? 2 : 1;
    xs.forEach((x) => { if (x % every === 0) { const t = el('text', { x: X(x), y: H - 6, 'text-anchor': 'middle' }, svg); t.textContent = x; } });
    const lookup = series.map((s) => new Map(s.points));
    const ordered = series.map((s, i) => [s, i]).sort((a, b) => (a[0].emph ? 1 : 0) - (b[0].emph ? 1 : 0));
    ordered.forEach(([s, i]) => {
      const pts = xs.map((x) => [x, lookup[i].get(x) || 0]);
      el('path', { d: 'M' + pts.map((p) => X(p[0]) + ',' + Y(p[1])).join('L'), fill: 'none', stroke: s.color, 'stroke-width': s.width || 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, svg);
    });
    if (o.endLabels && W >= 520) {
      const ends = series.map((s, i) => ({ s, y: Y(lookup[i].get(o.x1) || 0) })).sort((a, b) => a.y - b.y);
      for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;
      ends.forEach((e) => { const t = el('text', { x: X(o.x1) + 6, y: e.y + 4 }, svg); t.textContent = e.s.short || e.s.label; if (e.s.emph) t.setAttribute('style', 'fill:var(--ink);font-weight:600'); });
    }
    const cross = el('line', { y1: m.t, y2: m.t + ih, stroke: 'var(--axis)', 'stroke-width': 1, visibility: 'hidden' }, svg);
    const dots = series.map((s) => el('circle', { r: 4, fill: s.color, stroke: 'var(--card)', 'stroke-width': 2, visibility: 'hidden' }, svg));
    const hit = el('rect', { x: m.l, y: m.t, width: iw, height: ih, fill: 'transparent' }, svg);
    hit.addEventListener('mousemove', (e) => {
      const r = svg.getBoundingClientRect();
      const x = Math.round(o.x0 + ((e.clientX - r.left - m.l) / iw) * (o.x1 - o.x0));
      const xx = Math.min(o.x1, Math.max(o.x0, x));
      cross.setAttribute('x1', X(xx)); cross.setAttribute('x2', X(xx)); cross.setAttribute('visibility', 'visible');
      series.forEach((s, i) => { const v = lookup[i].get(xx) || 0; dots[i].setAttribute('cx', X(xx)); dots[i].setAttribute('cy', Y(v)); dots[i].setAttribute('visibility', 'visible'); });
      const rows = series.map((s, i) => ({ label: s.label, v: lookup[i].get(xx) || 0, color: s.color })).sort((a, b) => b.v - a.v).map((r) => ({ label: r.label, value: o.fmty ? o.fmty(r.v) : fmt(r.v), color: r.color }));
      showTip(e, tipRows(String(xx), rows));
    });
    hit.addEventListener('mouseleave', () => { cross.setAttribute('visibility', 'hidden'); dots.forEach((d) => d.setAttribute('visibility', 'hidden')); hideTip(); });
  }

  /* Table with search, sort, paging and CSV download. cols:[{key,label,num,html(row),csv(row)}] */
  function table(host, cols, rows, o) {
    o = o || {};
    host.innerHTML = '';
    const st = { q: '', sort: o.sort || null, dir: -1, page: 0 };
    const size = o.pageSize || 15;
    const bar = document.createElement('div');
    bar.className = 'tbar';
    bar.innerHTML = (o.search === false ? '<span></span>' : '<input type="search" placeholder="' + esc(o.placeholder || 'Search') + '">') +
      '<span><span class="small cnt"></span> ' + (o.csv ? '<button class="btn" type="button">Download CSV</button>' : '') + '</span>';
    host.appendChild(bar);
    const wrap = document.createElement('div'); wrap.className = 'tscroll'; host.appendChild(wrap);
    const pager = document.createElement('div'); pager.className = 'pager'; host.appendChild(pager);
    const filtered = () => {
      let r = rows;
      if (st.q) { const q = st.q.toLowerCase(); r = r.filter((x) => cols.some((c) => String(c.csv ? c.csv(x) : x[c.key] ?? '').toLowerCase().includes(q))); }
      if (st.sort) { const c = cols.find((c) => c.key === st.sort); const v = (x) => (c.sortv ? c.sortv(x) : x[c.key]); r = r.slice().sort((a, b) => (v(a) > v(b) ? 1 : v(a) < v(b) ? -1 : 0) * st.dir); }
      return r;
    };
    function draw() {
      const r = filtered(), pages = Math.max(1, Math.ceil(r.length / size));
      st.page = Math.min(st.page, pages - 1);
      const slice = r.slice(st.page * size, st.page * size + size);
      wrap.innerHTML = '<table class="t"><thead><tr>' + cols.map((c) => '<th class="' + (c.num ? 'n' : '') + '" data-k="' + c.key + '">' + esc(c.label) + (st.sort === c.key ? (st.dir < 0 ? ' ↓' : ' ↑') : '') + '</th>').join('') + '</tr></thead><tbody>' +
        slice.map((x) => '<tr>' + cols.map((c) => '<td class="' + (c.num ? 'n' : '') + '">' + (c.html ? c.html(x) : esc(c.num ? fmt(x[c.key]) : x[c.key])) + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
      wrap.querySelectorAll('th').forEach((th) => th.addEventListener('click', () => { const k = th.dataset.k; st.dir = st.sort === k ? -st.dir : (cols.find((c) => c.key === k).num ? -1 : 1); st.sort = k; draw(); }));
      bar.querySelector('.cnt').textContent = fmt(r.length) + ' rows';
      pager.innerHTML = pages > 1 ? '<button class="btn" data-p="-1" type="button">Previous</button><span>Page ' + (st.page + 1) + ' of ' + pages + '</span><button class="btn" data-p="1" type="button">Next</button>' : '';
      pager.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { st.page = Math.max(0, Math.min(pages - 1, st.page + Number(b.dataset.p))); draw(); }));
    }
    const inp = bar.querySelector('input');
    if (inp) inp.addEventListener('input', () => { st.q = inp.value; st.page = 0; draw(); });
    if (o.csv) bar.querySelector('button').addEventListener('click', () => downloadCSV(o.csv, cols.filter((c) => c.csv !== false), filtered()));
    draw();
  }

  function downloadCSV(name, cols, rows) {
    const q = (v) => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const out = [cols.map((c) => q(c.csvLabel || c.label)).join(',')].concat(rows.map((r) => cols.map((c) => q(c.csv ? c.csv(r) : r[c.key])).join(',')));
    const blob = new Blob(['﻿' + out.join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
  }

  window.Charts = { columns, bars, lines, table, legend, fmt, esc, showTip, hideTip, tipRows, downloadCSV };
})();
