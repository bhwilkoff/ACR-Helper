// How this applicant sits beside others from the same country and region
// (Ben, 2026-12-25). Counts and averages from the committee's own sheet, each
// with how many applicants it covers. Nothing here scores, ranks, or suggests.
(function (root) {
  const ACR = typeof module !== 'undefined' && module.exports ? require('./acr-lib.js') : root.ACR;

  // All applications, from Metabase: one row each, with citizenship and cycle.
  const POOL_TAB = 'Metabase Data';
  // The regions of the UN's geoscheme (M49), as two-letter country codes.
  const REGIONS = {
    'Northern Africa': 'DZ EG LY MA SD TN EH',
    'Sub-Saharan Africa': 'AO BJ BW IO BF BI CV CM CF TD KM CG CD CI DJ GQ ER SZ ET TF GA GM GH GN GW KE LS LR MG MW ML MR MU YT MZ NA NE NG RE RW SH ST SN SC SL SO ZA SS TZ TG UG ZM ZW',
    'Latin America and the Caribbean': 'AI AG AR AW BS BB BZ BO BQ BV BR VG KY CL CO CR CU CW DM DO EC SV FK GF GD GP GT GY HT HN JM MQ MX MS NI PA PY PE PR BL KN LC MF VC SX GS SR TT TC UY VE VI',
    'Northern America': 'BM CA GL PM US',
    'Central Asia': 'KZ KG TJ TM UZ',
    'Eastern Asia': 'CN HK MO KP JP MN KR TW',
    'South-eastern Asia': 'BN KH ID LA MY MM PH SG TH TL VN',
    'Southern Asia': 'AF BD BT IN IR MV NP PK LK',
    'Western Asia': 'AM AZ BH CY GE IQ IL JO KW LB OM QA SA PS SY TR AE YE',
    'Eastern Europe': 'BY BG CZ HU PL MD RO RU SK UA',
    'Northern Europe': 'AX DK EE FO FI GG IS IE IM JE LV LT NO SJ SE GB',
    'Southern Europe': 'AL AD BA HR GI GR VA IT XK MT ME MK PT SM RS SI ES',
    'Western Europe': 'AT BE FR DE LI LU MC NL CH',
    'Oceania': 'AS AU CX CC CK FJ PF GU HM KI MH FM NR NC NZ NU NF MP PW PG PN WS SB TK TO TV UM VU WF',
  };
  const REGION_OF = {};
  for (const [name, codes] of Object.entries(REGIONS)) for (const c of codes.split(' ')) REGION_OF[c] = name;

  const AID_COLUMNS = ['EFC', 'Scholarship/Grant', 'Loan', 'WS'];
  const SCORE_COLUMNS = ACR.STAGE_GROUPS.find(g => g.title === 'Scores').columns;
  // Fewer others than this is too few to call anything unusual.
  const MIN_OTHERS = 5;
  const UNUSUAL = 0.9;

  let byName = null;
  const fold = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, 'and').replace(/[^a-z]/gi, '').toLowerCase();
  // A two-letter code, or the country's English name, to the code.
  function countryCode(v) {
    const s = String(v || '').trim();
    if (ACR.isEmpty(s)) return null;
    if (/^[A-Za-z]{2}$/.test(s)) return s.toUpperCase();
    if (!byName) {
      byName = new Map();
      for (const c of Object.keys(REGION_OF)) byName.set(fold(countryName(c)), c);
      for (const [n, c] of [['United States of America', 'US'], ['USA', 'US'], ['UK', 'GB'], ['Korea, Republic of', 'KR'], ['Republic of Korea', 'KR'],
        ['Viet Nam', 'VN'], ['Russian Federation', 'RU'], ['Iran, Islamic Republic of', 'IR'], ['Turkey', 'TR'], ['Turkiye', 'TR'],
        ['Czech Republic', 'CZ'], ['Myanmar', 'MM'], ['Ivory Coast', 'CI'], ['Hong Kong', 'HK'], ['Palestine', 'PS'], ['Palestine, State of', 'PS'],
        ['Taiwan, Province of China', 'TW'], ['Tanzania, United Republic of', 'TZ'], ['Bolivia, Plurinational State of', 'BO'],
        ['Venezuela, Bolivarian Republic of', 'VE'], ['Syrian Arab Republic', 'SY'], ['Moldova, Republic of', 'MD'],
        ['Cabo Verde', 'CV'], ['Democratic Republic of the Congo', 'CD'], ['DR Congo', 'CD'], ['Congo, The Democratic Republic of the', 'CD'],
        ['Republic of the Congo', 'CG'], ['Congo', 'CG'], ['Eswatini', 'SZ'], ['Swaziland', 'SZ'], ['The Gambia', 'GM'], ['Bahamas, The', 'BS'],
        ['Brunei Darussalam', 'BN'], ["Lao People's Democratic Republic", 'LA'], ['Macedonia', 'MK'], ['Myanmar', 'MM'], ['Burma', 'MM'],
        ['Palestinian Territory', 'PS'], ['Timor-Leste', 'TL'], ['Kyrgyz Republic', 'KG'], ['Slovak Republic', 'SK']]) byName.set(fold(n), c);
    }
    return byName.get(fold(s)) || null;
  }

  function countryName(code) {
    try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || code; } catch (_) { return code; }
  }

  // "$12,500" or "3.5" to a number; anything with words in it is not one.
  function number(v) {
    const s = String(v === undefined || v === null ? '' : v).replace(/[$,\s]/g, '').replace(/%$/, '');
    return /^-?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : null;
  }

  // Metabase's headers are long ("... → Unique ID"), so they are matched by their ends.
  function parsePool(values) {
    const head = (values[0] || []).map(ACR.headerKey);
    const find = end => head.findIndex(h => h.endsWith(end));
    const id = find('unique id'), country = find('primary citizenship'), cycle = find('application cycle');
    if (country < 0) return null;
    const seen = new Set();
    const out = [];
    for (const r of values.slice(1)) {
      const i = id < 0 ? '' : String(r[id] || '').trim();
      if (i && seen.has(i)) continue;
      if (i) seen.add(i);
      out.push({ id: i, code: countryCode(r[country]), cycle: cycle < 0 ? '' : String(r[cycle] || '').trim() });
    }
    return out;
  }

  // Everyone on the committee's tabs, once each, however many tabs they are on.
  // tabs: [{ headers, rows: [{ r, id }] }]. A Yes on any tab counts as Yes.
  function parseReviewed(tabs) {
    const RANK = { Admit: 3, Waitlist: 2, Reject: 1 };
    const people = new Map();
    for (const t of tabs) {
      const idx = ACR.columnIndex(t.headers);
      const get = (row, name) => { const i = idx.get(ACR.headerKey(name)); return i === undefined || row[i] === undefined ? '' : String(row[i]).trim(); };
      for (const row of t.rows) {
        let p = people.get(row.id);
        if (!p) people.set(row.id, p = { id: row.id, code: null, decision: null, values: {}, text: {} });
        p.code = p.code || countryCode(get(row.r, ACR.COUNTRY_COLUMN));
        const d = ACR.cellToDecision(get(row.r, ACR.DECISION_COLUMN));
        if (d && (!p.decision || RANK[d] > RANK[p.decision])) p.decision = d;
        for (const c of SCORE_COLUMNS.concat(AID_COLUMNS)) {
          const raw = get(row.r, c);
          const n = number(raw);
          if (n === null || p.values[c] !== undefined) continue;
          p.values[c] = n;
          p.text[c] = raw;
        }
      }
    }
    return people;
  }

  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  function median(a) {
    const s = a.slice().sort((x, y) => x - y);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  const tidy = n => Math.round(n * 100) / 100;

  function group(name, pool, people, inGroup, cycle) {
    const rows = [...people.values()].filter(p => inGroup(p.code));
    const g = { name, applications: null, reviewed: rows.length, Admit: 0, Waitlist: 0, Reject: 0, undecided: 0 };
    if (pool) g.applications = pool.filter(a => inGroup(a.code) && (!cycle || a.cycle === cycle)).length;
    for (const p of rows) g[p.decision || 'undecided']++;
    return g;
  }

  // pool: parsePool's rows, or null. people: parseReviewed's map.
  function compare(id, pool, people) {
    const self = people.get(id);
    if (!self || !self.code) return { none: 'The sheet has no citizenship country for this applicant.' };
    const code = self.code;
    const region = REGION_OF[code] || null;
    const listed = pool && pool.find(a => a.id === id);
    // Not listed: the cycle most of the committee's applicants are in, so the
    // count never quietly covers every year.
    let cycle = listed ? listed.cycle : '';
    if (pool && !cycle) {
      const counts = new Map();
      for (const a of pool) if (a.cycle && people.has(a.id)) counts.set(a.cycle, (counts.get(a.cycle) || 0) + 1);
      for (const [c, n] of counts) if (n > (counts.get(cycle) || 0)) cycle = c;
    }
    const places = [{ key: 'country', name: countryName(code), has: c => c === code }];
    if (region) places.push({ key: 'region', name: region, has: c => !!c && REGION_OF[c] === region });

    const groups = places.map(p => group(p.name, pool, people, p.has, cycle));
    const others = places.map(p => [...people.values()].filter(x => x.id !== id && p.has(x.code)));
    const money = [...people.values()].some(p => AID_COLUMNS.some(c => /\$/.test(p.text[c] || '')));
    const show = n => (money ? '$' : '') + Math.round(n).toLocaleString('en-US');

    const aid = [];
    for (const c of AID_COLUMNS) {
      const averages = others.map(list => {
        const nums = list.map(p => p.values[c]).filter(v => v !== undefined);
        return nums.length ? { average: show(mean(nums)), n: nums.length } : null;
      });
      if (averages.some(Boolean)) aid.push({ label: c, self: self.text[c] || null, averages });
    }

    // Unusual: above or below nine in ten of the others, with at least five of
    // them. Country first; the region only when the country has too few or
    // shows nothing for that column.
    const standouts = [];
    for (const c of SCORE_COLUMNS.concat(['EFC'])) {
      const v = self.values[c];
      if (v === undefined) continue;
      for (let i = 0; i < places.length; i++) {
        const nums = others[i].map(p => p.values[c]).filter(x => x !== undefined);
        if (nums.length < MIN_OTHERS) continue;
        const below = nums.filter(x => x < v).length;
        const above = nums.filter(x => x > v).length;
        const way = below / nums.length >= UNUSUAL ? 'higher' : above / nums.length >= UNUSUAL ? 'lower' : null;
        if (!way) continue;
        const m = median(nums);
        standouts.push({ label: c, value: self.text[c], way, count: way === 'higher' ? below : above, of: nums.length, place: places[i].name, median: c === 'EFC' ? show(m) : String(tidy(m)) });
        break;
      }
    }
    return {
      cycle, groups, aid, standouts,
      // Why a list may be empty.
      few: others.every(list => list.length < MIN_OTHERS),
      noPool: !pool,
      // Applications left out of the counts because their citizenship is blank or unrecognized.
      unread: pool ? pool.filter(a => !a.code && (!cycle || a.cycle === cycle)).length : 0,
    };
  }

  const lib = { POOL_TAB, REGION_OF, MIN_OTHERS, countryCode, countryName, number, parsePool, parseReviewed, compare };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.ACRCompare = lib;
})(typeof window !== 'undefined' ? window : globalThis);
