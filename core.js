// Rekenwerk en productgegevens, zonder scherm. Ook te gebruiken vanuit Node (zie tests).
const NUT = ['kcal', 'p', 'c', 'f'];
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
  const pos = v => num(v) || null;
  return {
    code, src: 'off', name: p.product_name_nl || p.product_name || p.generic_name || '',
    brand: Array.isArray(p.brands) ? p.brands.join(', ') : p.brands || '',
    unit: ml ? 'ml' : 'g', serving: pos(p.serving_quantity), pack: pos(p.product_quantity),
    kcal, p: get('proteins'), c: get('carbohydrates'), f: get('fat')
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

const portion = (prod, amount) => Object.fromEntries(NUT.map(k => [k, prod[k] === null || prod[k] === undefined ? null : prod[k] * amount / 100]));
const total = list => Object.fromEntries(NUT.map(k => [k, list.reduce((a, e) => a + (e[k] || 0), 0)]));
const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (key, n) => { const [y, m, d] = key.split('-').map(Number); return dayKey(new Date(y, m - 1, d + n)); };

function validBackup(d) {
  const obj = x => x && typeof x === 'object' && !Array.isArray(x);
  return obj(d) && obj(d.goals) && obj(d.products) && obj(d.log) && Object.entries(d.log).every(([k, l]) =>
    /^\d{4}-\d\d-\d\d$/.test(k) && Array.isArray(l) && l.every(e => obj(e) && typeof e.name === 'string' && typeof e.kcal === 'number'));
}
if (typeof module !== 'undefined') module.exports = { num, cleanCode, fromOFF, lookup, portion, total, dayKey, addDays, validBackup };
