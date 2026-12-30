// Rekenwerk en productgegevens, zonder scherm. Ook te gebruiken vanuit Node (zie tests).
const NUT = ['kcal', 'p', 'c', 'f', 'v', 'sf', 'su', 'z']; // v = vezels, sf = verzadigd vet, su = suikers, z = zout
const OFF = 'https://world.openfoodfacts.org';

const num = v => {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const n = Number(String(v).trim().replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
};

// Geeft een geldige code terug (UPC-A wordt EAN-13), of null als het controlecijfer niet klopt.
function cleanCode(raw) {
  let s = String(raw ?? '').replace(/[\s-]/g, '');
  if (!/^(\d{8}|\d{12,14})$/.test(s)) return null;
  const d = [...s].map(Number), check = d.pop();
  const sum = d.reverse().reduce((a, x, i) => a + x * (i % 2 ? 1 : 3), 0);
  if ((10 - sum % 10) % 10 !== check) return null;
  if (s.length === 12) s = '0' + s;
  return s.length === 14 && s[0] === '0' ? s.slice(1) : s;
}

function fromOFF(code, p) {
  const n = p.nutriments || {}, set = p.nutrition?.aggregated_set;
  const perOk = set && /^100/.test(set.per || '');
  const get = k => num(n[k + '_100g']) ?? (perOk ? num(set.nutrients?.[k]?.value ?? set.nutrients?.[k]?.value_computed) : null);
  const kj = get('energy-kj') ?? num(n.energy_100g);
  const kcal = get('energy-kcal') ?? (kj === null ? null : Math.round(kj / 4.184));
  const ml = p.product_quantity_unit === 'ml' || set?.per === '100ml' || p.nutrition_data_per === '100ml' || /\d\s*(ml|cl|l)\b/i.test(p.quantity || '');
  const pos = v => num(v) || null, f = get('fat'), c = get('carbohydrates'), sf = get('saturated-fat'), su = get('sugars'), na = get('sodium');
  const part = (x, whole) => x === null || (whole !== null && x > whole + .2) ? null : x; // een deel kan niet groter zijn dan het geheel
  return {
    code, src: 'off', name: p.product_name_nl || p.product_name || p.generic_name || '',
    brand: Array.isArray(p.brands) ? p.brands.join(', ') : p.brands || '',
    unit: ml ? 'ml' : 'g', serving: pos(p.serving_quantity), pack: pos(p.product_quantity),
    kcal, p: get('proteins'), c, f, v: get('fiber'), sf: part(sf, f), su: part(su, c), z: get('salt') ?? (na === null ? null : na * 2.5)
  };
}

// {product} | {missing:true}; gooit een fout bij netwerkproblemen.
async function lookup(code, fetcher = fetch) {
  const fields = 'code,product_name,product_name_nl,generic_name,brands,quantity,product_quantity,product_quantity_unit,serving_quantity,nutrition_data_per,nutriments,nutrition';
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 12000);
  try {
    const r = await fetcher(`${OFF}/api/v2/product/${code}.json?fields=${fields}`, { signal: ctl.signal });
    if (r.status === 404) return { missing: true };
    if (!r.ok) throw Error(r.status === 429 ? 'druk' : 'http ' + r.status);
    const j = await r.json();
    return j.product && j.status !== 0 ? { product: fromOFF(code, j.product) } : { missing: true };
  } finally { clearTimeout(t); }
}

const portion = (prod, amount) => Object.fromEntries(NUT.map(k => [k, prod[k] === null || prod[k] === undefined ? null : prod[k] * amount / (prod.per || 100)]));
const total = list => Object.fromEntries(NUT.map(k => [k, list.reduce((a, e) => a + (e[k] || 0), 0)]));
// Telt een lijst op zoals op een etiket. Wat ontbreekt telt niet als 0: missing zegt van hoeveel producten de waarde onbekend is.
const has = x => typeof x === 'number';
const part = (e, k) => k === 'uf' ? (has(e.f) && has(part(e, 'sf')) ? Math.max(0, e.f - part(e, 'sf')) : null) : has(e[k]) ? e[k] : k === 'sf' && e.f === 0 || k === 'su' && e.c === 0 ? 0 : null;
const label = list => Object.fromEntries([...NUT, 'uf'].map(k => { const v = list.map(e => part(e, k)), ok = v.filter(has); return [k, { sum: ok.length ? ok.reduce((a, b) => a + b, 0) : null, missing: v.length - ok.length }]; }));
// Vult verzadigd vet, suikers, zout en vezels aan bij een ouder opgeslagen product, alleen als het echt hetzelfde product is. Bestaande waarden blijven staan.
const EXTRA = ['v', 'sf', 'su', 'z'];
const lacks = p => p.sf === undefined || p.su === undefined || p.z === undefined;
function enrich(prod, src) {
  const near = (a, b, d) => !has(a) || !has(b) || Math.abs(a - b) <= d;
  const same = src && near(prod.kcal, src.kcal, 5 + prod.kcal * .03) && near(prod.f, src.f, .6) && near(prod.c, src.c, 1.1) && (prod.per || 100) === (src.per || 100);
  return { ...prod, ...Object.fromEntries(EXTRA.map(k => [k, prod[k] ?? (same ? src[k] ?? null : null)])) };
}
const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (key, n) => { const [y, m, d] = key.split('-').map(Number); return dayKey(new Date(y, m - 1, d + n)); };

// Leest een aantal stappen uit geplakte tekst, zoals "8432", "8.432" of "8432,0 stappen".
function parseSteps(text) {
  const m = String(text ?? '').trim().match(/^\d[\d.,\u00a0\u202f ]*/); if (!m) return null;
  const s = m[0].replace(/[\s.,]+$/, ''), g = s.match(/^(\d{1,3}(?:[.,\s]\d{3})+)(?:[.,]\d+)?$/);
  const n = Math.round(Number(g ? g[1].replace(/\D/g, '') : s.replace(',', '.')));
  return Number.isFinite(n) && n <= 200000 ? n : null;
}

// Zoeken zonder hoofdletters en accenten; alle woorden moeten voorkomen.
const plain = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function matchScore(name, extra, query) {
  const words = plain(query).split(/\s+/).filter(Boolean), n = plain(name), all = n + ' ' + plain(extra);
  if (!words.every(w => all.includes(w))) return 0;
  return n.startsWith(words[0]) ? 3 : (' ' + n.replace(/[^a-z0-9]+/g, ' ')).includes(' ' + words[0]) ? 2 : 1;
}

// ---------- leren van het dagboek, alles op het toestel zelf ----------
const daysAgo = (key, today) => { const n = k => { const [y, m, d] = k.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; }; return Math.round(n(today) - n(key)); };
// Per product: hoe vaak (recent telt zwaarder) en hoeveel je er bij deze maaltijd van neemt.
function habits(log, meal, today) {
  const now = new Set((log[today] || []).filter(e => e.meal === meal).map(e => e.prod.code)), out = new Map();
  for (const [day, list] of Object.entries(log)) {
    const age = daysAgo(day, today); if (age < 0 || age > 180) continue;
    const w = .5 ** (age / 30), same = age % 7 === 0 ? 1.25 : 1, here = list.filter(e => e.meal === meal), together = age > 0 && here.some(e => now.has(e.prod.code));
    for (const e of list) {
      const h = out.get(e.prod.code) || { code: e.prod.code, prod: e.prod, at: -1, score: 0, days: new Set(), amounts: new Map() }; out.set(e.prod.code, h);
      if (e.meal === meal) { if (age > 0) h.days.add(day); h.score += w * same * (together ? 1.8 : 1); h.amounts.set(e.amount, (h.amounts.get(e.amount) || 0) + w); } else h.score += w * .15;
      if (e.at > h.at) { h.at = e.at; h.prod = e.prod; }
    }
  }
  for (const h of out.values()) { h.n = h.days.size; h.amount = [...h.amounts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null; h.here = now.has(h.code); }
  return out;
}
const suggestions = map => [...map.values()].filter(h => h.n >= 2 && !h.here).sort((a, b) => b.score - a.score);
// De grootste groep producten die op minstens drie dagen samen bij deze maaltijd stond.
function combo(log, meal, today) {
  const sets = Object.entries(log).filter(([d]) => { const a = daysAgo(d, today); return a > 0 && a <= 60; }).map(([, l]) => new Set(l.filter(e => e.meal === meal).map(e => e.prod.code))).filter(s => s.size > 1);
  let best = null; const seen = new Set();
  for (let i = 0; i < sets.length; i++) for (let j = i; j < sets.length; j++) {
    const c = [...sets[i]].filter(x => sets[j].has(x)).sort(), key = c.join('|'); if (c.length < 2 || seen.has(key)) continue; seen.add(key);
    const n = sets.filter(s => c.every(x => s.has(x))).length; if (n >= 3 && (!best || n * c.length > best.n * best.codes.length)) best = { codes: c, n };
  }
  return best;
}
// Welke maaltijd vul je rond dit tijdstip meestal in? Null zolang dat nog niet duidelijk is.
function mealByTime(log, now) {
  const min = d => d.getHours() * 60 + d.getMinutes(), t = min(now), c = {}; let sum = 0;
  for (const [day, list] of Object.entries(log)) for (const e of list) { const d = new Date(e.at); if (dayKey(d) !== day) continue; const x = Math.abs(min(d) - t); if (Math.min(x, 1440 - x) > 75) continue; (c[e.meal] ||= new Set()).add(day); }
  for (const m in c) { c[m] = c[m].size; sum += c[m]; }
  const top = Object.entries(c).sort((a, b) => b[1] - a[1])[0]; return top && top[1] >= 3 && top[1] / sum >= .6 ? top[0] : null;
}

// Extra verbranding boven rust, uit de MET-waarde van een activiteit.
const burned = (met, minutes, kg) => Math.round((met - 1) * kg * minutes / 60);

const exKey = n => String(n).trim().toLowerCase().replace(/\s+/g, ' ');
const done = ex => ex.sets.filter(s => s.reps > 0);
const better = (a, b) => !b || (a.kg || 0) > (b.kg || 0) || ((a.kg || 0) === (b.kg || 0) && a.reps > b.reps);
// Vorige keer en record voor een oefening, gerekend over trainingen vóór `before`.
function exHistory(workouts, name, before = Infinity) {
  let last = null, at = -1, best = null;
  for (const w of workouts) if (w.at < before) for (const ex of w.ex) if (exKey(ex.name) === exKey(name)) {
    const l = done(ex); if (!l.length) continue;
    if (w.at > at) { at = w.at; last = l; }
    for (const s of l) if (better(s, best)) best = s;
  }
  return { last, best };
}

// ---------- dagbehoefte ----------
// Rustverbruik volgens Mifflin-St Jeor, maal een factor voor beweging (sport zit daar al in).
// Afvallen: 15% minder met hooguit 500 kcal; aankomen: 10% meer met hooguit 300. Nooit onder het rustverbruik of 1.200/1.500 kcal.
function needs({ sex, age, cm, kg, act, goal, strength }) {
  const rest = 10 * kg + 6.25 * cm - 5 * age + (sex === 'man' ? 5 : -161), use = rest * act, bmi = kg / (cm / 100) ** 2, thin = bmi < 18.5, aim = thin && goal === 'af' ? 'blijf' : goal, r = x => Math.round(x / 10) * 10;
  const want = aim === 'af' ? use - Math.min(500, use * .15) : aim === 'aan' ? use + Math.min(300, use * .1) : use, floor = Math.max(rest, sex === 'man' ? 1500 : 1200), kcal = Math.max(r(want), Math.ceil(floor / 10) * 10);
  const p = Math.round((strength ? 1.6 : aim === 'af' ? 1.2 : .83) * Math.min(kg, 30 * (cm / 100) ** 2)), f = Math.round(kcal * .3 / 9), c = Math.max(0, Math.round((kcal - 4 * p - 9 * f) / 4));
  return { rest: r(rest), use: r(use), kcal, p, c, f, thin, floored: want < floor - 5, week: (kcal - use) * 7 / 7700 };
}

// Weekoverzicht, maandag tot en met zondag. Vandaag telt nog niet mee in de gemiddelden, want die dag is niet af.
const monday = key => { const [y, m, d] = key.split('-').map(Number); return addDays(key, -((new Date(y, m - 1, d).getDay() + 6) % 7)); };
function weekStats(data, start, today) {
  const days = [...Array(7)].map((_, i) => { const day = addDays(start, i), l = data.log[day] || []; return { day, n: l.length, ...total(l) }; }), full = days.filter(d => d.n && d.day < today);
  const avg = k => full.length ? full.reduce((a, d) => a + d[k], 0) / full.length : null;
  const kg = from => { const v = [...Array(7)].map((_, i) => data.weight?.[addDays(from, i)]).filter(x => x > 0); return v.length ? v.reduce((a, b) => a + b) / v.length : null; };
  return { days, count: full.length, kcal: avg('kcal'), p: avg('p'), kg: kg(start), kgBefore: kg(addDays(start, -7)) };
}
// Herinner aan een back-up zodra er op drie dagen iets is ingevuld en de laatste ouder is dan twee weken.
const backupDue = (data, now) => Object.values(data.log).filter(l => l.length).length >= 3 && now - (data.backupAt || 0) > 14 * 864e5 && now > (data.backupLater || 0);

function validBackup(d) {
  const obj = x => !!x && typeof x === 'object' && !Array.isArray(x), n = x => typeof x === 'number' && Number.isFinite(x), nn = x => x === null || x === undefined || n(x);
  const day = k => /^\d{4}-\d\d-\d\d$/.test(k), opt = (x, f) => x === undefined || f(x), days = x => obj(x) && Object.entries(x).every(([k, v]) => day(k) && n(v));
  return obj(d) && obj(d.goals) && n(d.goals.kcal) && obj(d.products) && Object.values(d.products).every(p => obj(p) && typeof p.name === 'string') && obj(d.log)
    && Object.entries(d.log).every(([k, l]) => day(k) && Array.isArray(l) && l.every(e => obj(e) && typeof e.name === 'string' && n(e.kcal) && obj(e.prod)))
    && opt(d.profile, p => obj(p) && ['man', 'vrouw'].includes(p.sex) && [p.born, p.cm, p.act].every(n))
    && opt(d.backupAt, n) && opt(d.backupLater, n)
    && opt(d.water, days) && opt(d.steps, days) && opt(d.weight, days)
    && opt(d.workouts, l => Array.isArray(l) && l.every(w => obj(w) && n(w.at) && day(w.day) && Array.isArray(w.ex) && w.ex.every(e => obj(e) && typeof e.name === 'string' && Array.isArray(e.sets) && e.sets.every(s => obj(s) && nn(s.kg) && nn(s.reps)))))
    && opt(d.activities, x => obj(x) && Object.entries(x).every(([k, l]) => day(k) && Array.isArray(l) && l.every(a => obj(a) && typeof a.name === 'string' && n(a.kcal) && n(a.min))))
    && opt(d.meals, l => Array.isArray(l) && l.every(m => obj(m) && typeof m.name === 'string' && Array.isArray(m.items) && m.items.every(i => obj(i) && n(i.amount) && obj(i.prod) && typeof i.prod.name === 'string')))
    && opt(d.recipes, l => Array.isArray(l) && l.every(r => obj(r) && typeof r.name === 'string' && n(r.kcal) && Array.isArray(r.ing) && Array.isArray(r.steps)));
}
if (typeof module !== 'undefined') module.exports = { num, cleanCode, fromOFF, lookup, portion, total, dayKey, addDays, validBackup, parseSteps, matchScore, burned, plain, habits, suggestions, combo, mealByTime, exHistory, better, done, needs, label, enrich, lacks, monday, weekStats, backupDue };
