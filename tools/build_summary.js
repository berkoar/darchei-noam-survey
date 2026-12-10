// Builds summary.json: only the totals and comparisons the survey page shows, with no per-person rows.
// It runs the page's own calculations on the cleaned response file in a headless browser, so every
// figure matches what the page computed before.
// Usage: node tools/build_summary.js tools/calc-page.html.txt <folder holding the cleaned survey-responses.json,
//   comment-codes.json, comment-themes.json and meta.json; never commit it> <d3.min.js> data/summary.json
// calc-page.html.txt is the earlier version of index.html that worked the figures out from the responses.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const [htmlPath, dataDir, d3Path, outPath] = process.argv.slice(2);
const MIN = 5; // a column with fewer than 5 people answering is left out of the file, as the page already hides it
const FILTERS = ['', 'mem:member', 'mem:non']; // "Only include": everyone, members, non-members and former members

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('page error', e.message));
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'cdnjs.cloudflare.com') return route.fulfill({ path: d3Path, contentType: 'text/javascript' });
    if (url.hostname !== 'survey.test') return route.abort();
    if (url.pathname === '/' || url.pathname === '/index.html') return route.fulfill({ path: htmlPath, contentType: 'text/html' });
    if (url.pathname.startsWith('/data/')) return route.fulfill({ path: path.join(dataDir, path.basename(url.pathname)), contentType: 'application/json' });
    return route.abort();
  });
  await page.goto('http://survey.test/index.html');
  await page.waitForFunction(() => window.dash && dash.data('story').status === 'ok', null, { timeout: 60000 });

  const summary = await page.evaluate(({ MIN, FILTERS }) => {
    const CALCS = ['daily', 'who', 'totals', 'answers', 'problems', 'importance', 'agree', 'comments', 'commentStats', 'themeCounts', 'story'];
    const out = {};
    for (const id of CALCS) out[id] = dash.data(id).data;

    // Comments: keep each question's comments together but drop the response order, so comments
    // can't be lined up across questions.
    const QORDER = ['Current building', 'One improvement', 'Building fund', 'Anything else'];
    out.comments = out.comments
      .map((c) => ({ ...c }))
      .sort((a, b) => QORDER.indexOf(a.question) - QORDER.indexOf(b.question) || a.comment.localeCompare(b.comment));
    out.comments.forEach((c, i) => { c.id = i + 1; });

    // Explore: for each question, the "Everyone" column and one column per group, under each filter.
    // "Everyone else" is worked out on the page as Everyone minus the group.
    const X = window.dnExplore;
    const rows = dash.data('exploreAnswers').data;
    const enc = (col) => {
      if (col.base === 0) return { b: 0, na: col.notApply, c: {} };
      if (col.base < MIN) return { s: 1 };
      return { b: col.base, na: col.notApply, c: Object.fromEntries([...col.counts.entries()]) };
    };
    const explore = { min: MIN, filters: FILTERS, tables: {} };
    for (const xf of FILTERS) {
      const t = {};
      for (const q of X.QUESTIONS.keys()) {
        const all = X.build(rows, { xq: q, xf: xf || null, xby: null }).cols[0];
        const entry = { all: enc(all), g: {} };
        if (all.base >= MIN) {
          for (const gid of X.GROUP.keys()) {
            const r = X.build(rows, { xq: q, xf: xf || null, xby: gid });
            entry.g[gid] = enc(r.cols[1]);
          }
        }
        t[q] = entry;
      }
      explore.tables[xf] = t;
    }
    out.explore = explore;
    return out;
  }, { MIN, FILTERS });

  // Pack the Explore columns: per question one answer list, and each column as
  // [people answering, said "doesn't apply", count for each answer in that order];
  // null = 1 to MIN-1 people answering (left out of the file).
  const ex = summary.explore;
  const groups = Object.keys(ex.tables[''][Object.keys(ex.tables[''])[0]].g);
  const opts = {};
  for (const q of Object.keys(ex.tables[''])) {
    const seen = new Set();
    for (const xf of FILTERS) {
      const e = ex.tables[xf][q];
      [e.all, ...Object.values(e.g)].forEach((c) => c.c && Object.keys(c.c).forEach((k) => seen.add(k)));
    }
    opts[q] = [...seen];
  }
  const pack = (q, c) => (c.s ? null : [c.b, c.na, ...opts[q].map((o) => c.c[o] || 0)]);
  const tables = {};
  for (const xf of FILTERS) {
    tables[xf] = {};
    for (const q of Object.keys(ex.tables[xf])) {
      const e = ex.tables[xf][q];
      tables[xf][q] = [pack(q, e.all), Object.keys(e.g).length ? groups.map((gid) => pack(q, e.g[gid])) : []];
    }
  }
  summary.explore = { min: MIN, filters: FILTERS, groups, opts, tables };

  const meta = JSON.parse(fs.readFileSync(path.join(dataDir, 'meta.json'), 'utf8'));
  summary.about = {
    updatedAt: meta.updatedAt,
    responses: meta.responses,
    note: 'Totals and group comparisons only. No individual responses are in this file. Explore columns with fewer than ' + MIN + ' people answering are left out.',
  };
  fs.writeFileSync(outPath, JSON.stringify(summary));
  console.log('wrote', outPath, fs.statSync(outPath).size, 'bytes');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
