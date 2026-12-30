{
const $ = id => document.getElementById(id), KEY = 'calorie-tracker-v1';
const MEALS = ['Ontbijt', 'Lunch', 'Avondeten', 'Tussendoor'];
const TABS = ['dagboek', 'recepten', 'training', 'voortgang'];
const SHARE = [.25, .3, .35, .1];
const MAC = { p: 'Eiwit', c: 'Koolhydraten', f: 'Vet' };
const fmt = (n, d = 0) => n === null || n === undefined ? '?' : n.toLocaleString('nl-NL', { maximumFractionDigits: d });
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

let data = { goals: { kcal: 2000, p: null, c: null, f: null }, products: {}, log: {} };
let broken = false;
try {
  const raw = localStorage.getItem(KEY);
  if (raw) { const d = JSON.parse(raw); if (validBackup(d)) data = d; else throw 0; }
} catch { broken = true; }
// Zonder eigen doel: 20% eiwit, 50% koolhydraten en 30% vet van de calorieën.
// Vezels: Voedingscentrum, minstens 25 g voor vrouwen en 30 g voor mannen.
const macroGoal = k => data.goals[k] ?? (k === 'v' ? data.profile?.sex === 'vrouw' ? 25 : 30 : null) ?? Math.round(data.goals.kcal * { p: .2 / 4, c: .5 / 4, f: .3 / 9 }[k]);
let day = dayKey(new Date()), stopCam = null, tab = 'dagboek', onShut = null, back = null; // back: maaltijd waarvan het toevoegscherm open staat
const CORE = ['code', 'src', 'name', 'brand', 'unit', 'per', 'serving', 'pack', 'label', 'kcal', 'p', 'c', 'f', 'v', 'sf', 'su', 'z'];
const clean = p => Object.fromEntries(CORE.filter(k => p[k] !== undefined).map(k => [k, p[k]]));

function save(redraw = true) {
  // Onleesbare oude gegevens eerst opzij zetten, nooit stil overschrijven.
  try {
    if (broken) { localStorage.setItem(KEY + '-kapot', localStorage.getItem(KEY) || ''); broken = false; }
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch { toast('Opslaan lukt niet. Maak een back-up via Instellingen.'); }
  navigator.storage?.persist?.();
  if (redraw) draw();
}

// Alle tekst gaat via textContent, dus productnamen kunnen nooit HTML worden.
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in e && k !== 'list' ? e[k] = v : e.setAttribute(k, v);
  e.append(...kids.filter(k => k !== null && k !== undefined && k !== false));
  return e;
}
const btn = (text, onclick, cls = '') => h('button', { type: 'button', onclick, className: cls }, text);
const field = (label, id, value, props = {}) => h('label', {}, label, h('input', { id, value: value ?? '', autocomplete: 'off', ...props }));
const numField = (label, id, value) => field(label, id, value === null || value === undefined ? '' : String(value).replace('.', ','), { inputMode: 'decimal' });

function svg(tag, attrs, ...kids) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids); return e;
}
let tt;
// Als popover komt de melding boven een open venster; in het venster zelf blijft de knop ook aan te tikken.
function showToast() {
  const t = $('toast'), home = $('dlg').open ? $('dlg') : document.body;
  if (t.parentNode !== home) home.append(t);
  try { t.setAttribute('popover', 'manual'); if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); } catch {}
}
const hideToast = () => { const t = $('toast'); t.className = ''; try { t.hidePopover(); } catch {} };
function toast(text, action, fn) {
  $('toast').replaceChildren(h('span', {}, text), ...(action ? [btn(action, () => { hideToast(); fn(); })] : []));
  const t = $('toast');
  showToast(); t.className = 'on'; clearTimeout(tt); tt = setTimeout(hideToast, 5000);
}
function open(title, ...kids) {
  hideToast(); // hoort bij het vorige scherm en zou knoppen bedekken
  stopCam?.(); const f = onShut; onShut = null; f?.(); $('dlgTitle').textContent = title; $('body').replaceChildren(...kids);
  if (!$('dlg').open) $('dlg').showModal();
  $('dlg').scrollTop = 0;
}
const shut = () => $('dlg').close();
$('dlg').addEventListener('close', () => { back = null; if ($('toast').className) showToast(); stopCam?.(); $('body').replaceChildren(); const f = onShut; onShut = null; f?.(); });
$('close').onclick = shut;

// ---------- dagoverzicht ----------
const dayName = k => {
  const t = dayKey(new Date());
  if (k === t) return 'Vandaag'; if (k === addDays(t, -1)) return 'Gisteren';
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'long' });
};
// In de datumbalk een korte maand, zodat elke datum past.
const headDay = k => /^(Vandaag|Gisteren)$/.test(dayName(k)) ? dayName(k) : (([y, m, d]) => new Date(y, m - 1, d).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' }))(k.split('-').map(Number));
// Eigen tekeningen per maaltijd: kom, boterham, bord en appel.
const ART = [
  [['path', { d: 'M6 24h36a18 16 0 0 1-36 0z', fill: '#3f6650' }], ['ellipse', { cx: 24, cy: 24, rx: 18, ry: 6, fill: '#fff3d6' }], ['circle', { cx: 18, cy: 23, r: 3, fill: '#4f6fa8' }], ['circle', { cx: 25, cy: 25, r: 3, fill: '#c2456b' }], ['circle', { cx: 31, cy: 22.500, r: 3, fill: '#4f6fa8' }]],
  [['path', { d: 'M9 18c-4-8 6-11 15-11s19 3 15 11v5H9z', fill: '#d9a259' }], ['path', { d: 'M7 25c3-4 6 1 9-1s6 1 9-1 6 1 8-1 6 0 8 3z', fill: '#6f9e5b' }], ['path', { d: 'M9 26h30v4H9z', fill: '#c9503f' }], ['path', { d: 'M9 31h30v5a4 4 0 0 1-4 4H13a4 4 0 0 1-4-4z', fill: '#c58b42' }]],
  [['circle', { cx: 24, cy: 24, r: 19, fill: '#d8e2d6' }], ['circle', { cx: 24, cy: 24, r: 14, fill: '#fffdf8' }], ['path', { d: 'M14 25a10 9 0 0 1 11-10c3 5-4 12-11 10z', fill: '#e08a5f' }], ['circle', { cx: 29, cy: 21, r: 4, fill: '#6f9e5b' }], ['circle', { cx: 32, cy: 26, r: 4, fill: '#5b8a4a' }], ['ellipse', { cx: 24, cy: 31, rx: 7, ry: 3.500, fill: '#eecb75' }]],
  [['path', { d: 'M24 16c-4-4-15-3-15 9 0 9 7 17 11 17 2 0 2-1 4-1s2 1 4 1c4 0 11-8 11-17 0-12-11-13-15-9z', fill: '#c9503f' }], ['path', { d: 'M14 20c-2 2-2 6-1 9', fill: 'none', stroke: '#f0a090', 'stroke-width': 2.500, 'stroke-linecap': 'round' }], ['path', { d: 'M24 16c0-4 1-7 3-9', fill: 'none', stroke: '#6b4a2b', 'stroke-width': 2.500, 'stroke-linecap': 'round' }], ['path', { d: 'M27 11c2-5 7-5 10-4-1 4-6 6-10 4z', fill: '#6f9e5b' }]]
];
const mealArt = i => svg('svg', { viewBox: '0 0 48 48', width: 46, height: 46, class: 'art', 'aria-hidden': 'true' }, ...ART[i].map(([t, a]) => svg(t, a)));
const amountText = (p, a) => p.per === 1 ? `${fmt(a, 2)} ${a === 1 ? 'portie' : 'porties'}` : p.label && a === p.serving ? `${p.label} (${fmt(a, 1)} ${p.unit})` : `${fmt(a, 1)} ${p.unit}`;
// K, E, V en vezels; de letter zegt welke het is, de kleur helpt alleen.
const dots = x => h('span', { className: 'dots' }, ...[['c', 'K'], ['p', 'E'], ['f', 'V'], ['v', 'Vz']].filter(([k]) => k !== 'v' || typeof x[k] === 'number').map(([k, t]) => h('span', {}, h('i', { className: 'd-' + k }, t), `${fmt(x[k])}${typeof x[k] === 'number' ? ' g' : ''}`)));
// Tabel zoals op een etiket. cols: [kop, uitkomst van label()].
const ROWS = [['f', 'Vet', 1], ['sf', 'waarvan verzadigd', 1], ['uf', 'waarvan onverzadigd*', 1], ['c', 'Koolhydraten', 1], ['su', 'waarvan suikers', 1], ['v', 'Vezels', 1], ['p', 'Eiwit', 1], ['z', 'Zout', 2]];
const labelTable = (...cols) => h('div', {}, h('table', { className: 'label' },
  h('thead', {}, h('tr', {}, h('td', {}), ...cols.map(([t]) => h('th', { scope: 'col' }, t)))),
  h('tbody', {}, h('tr', {}, h('th', { scope: 'row' }, 'Energie'), ...cols.map(([, x]) => h('td', {}, `${fmt(x.kcal.sum)} kcal`))), ...ROWS.map(([k, n, d]) => h('tr', { className: /^waarvan/.test(n) ? 'sub' : '' }, h('th', { scope: 'row' }, n), ...cols.map(([, x]) => h('td', {}, x[k].sum === null ? 'onbekend' : `${x[k].missing ? '≥ ' : ''}${fmt(x[k].sum, d)} g`)))))),
  h('p', { className: 'note' }, '* Berekend als vet min verzadigd vet, dus bij benadering.'));
function dayLabel() {
  const list = data.log[day] || [], x = label(list), miss = ROWS.filter(([k]) => k !== 'uf' && x[k].missing), who = [...new Set(list.filter(e => label([e]).sf.missing || label([e]).su.missing || label([e]).v.missing || label([e]).z.missing).map(e => e.name))];
  open(`Voedingswaarden ${dayName(day).toLowerCase()}`, ...(list.length ? [labelTable(['Totaal', x]),
    miss.length ? h('p', { className: 'note' }, '≥ betekent minstens: van sommige producten is die waarde onbekend, en die is niet meegeteld.') : '',
    who.length ? h('details', {}, h('summary', {}, `Producten met een onbekende waarde (${who.length})`), h('ul', {}, ...who.map(n => h('li', {}, n))), h('p', { className: 'note' }, 'Tik in je dagboek op het product en dan op Waarden aanpassen om de waarden van het etiket in te vullen.')) : ''] : [h('p', { className: 'empty' }, 'Je hebt op deze dag nog niets ingevuld.')]));
}
const entryRow = e => h('button', { type: 'button', className: 'item', onclick: () => amountForm(e.prod, e) }, h('span', {}, h('b', {}, e.name), h('small', {}, amountText(e.prod, e.amount)), dots(e)), h('span', { className: 'kc' }, fmt(e.kcal)));
function draw() {
  for (const t of TABS) { $('p-' + t).hidden = t !== tab; $('t-' + t).setAttribute('aria-current', t === tab ? 'page' : 'false'); }
  if (tab === 'recepten') return drawRecipes(); if (tab === 'training') return drawTraining(); if (tab === 'voortgang') return drawProgress();
  const list = data.log[day] || [], t = total(list), acts = data.activities?.[day] || [], burn = acts.reduce((a, x) => a + x.kcal, 0), goal = data.goals.kcal + (data.goals.addBurn ? burn : 0), left = Math.round(goal - t.kcal);
  $('day').textContent = headDay(day); $('pickday').value = day; $('pickday').max = dayKey(new Date()); $('now').style.visibility = day === dayKey(new Date()) ? 'hidden' : 'visible'; $('next').disabled = day >= dayKey(new Date()); $('next').style.opacity = $('next').disabled ? .25 : 1;
  $('left').textContent = fmt(Math.abs(left)); $('leftLabel').textContent = left < 0 ? 'kcal te veel' : 'kcal over';
  $('eaten').textContent = fmt(t.kcal); $('goal').textContent = fmt(goal);
  $('ring').setAttribute('stroke-dasharray', `${Math.min(100, t.kcal / goal * 100)} 100`); $('ring').style.opacity = t.kcal ? 1 : 0;
  $('ringWrap').setAttribute('aria-label', `${fmt(t.kcal)} van ${fmt(goal)} kcal, ${fmt(Math.abs(left))} ${$('leftLabel').textContent}`);
  $('macros').replaceChildren(...[['p', 'Eiwit'], ['c', 'Koolh.'], ['f', 'Vet'], ['v', 'Vezels']].map(([k, n]) => {
    const g = macroGoal(k), unk = list.some(e => e[k] === null || e[k] === undefined), i = h('i');
    i.style.width = Math.min(100, t[k] / g * 100) + '%';
    return h('div', {}, n, h('div', { className: 'bar' }, i), h('b', {}, `${unk ? '≥ ' : ''}${fmt(t[k])} / ${fmt(g)} g`));
  }), btn('Alle voedingswaarden', dayLabel, 'more-nut'));
  $('log').replaceChildren(...MEALS.map((m, i) => {
    const l = list.filter(e => e.meal === m), add = btn('+', () => { scanDay = day; pick(m); }, 'add'), round = x => Math.round(x / 10) * 10; add.setAttribute('aria-label', 'Toevoegen aan ' + m.toLowerCase());
    return h('section', { className: 'card' }, h('div', { className: 'row' }, mealArt(i), h('h3', {}, m, h('small', {}, l.length ? `${fmt(total(l).kcal)} kcal` : `Aanbevolen: ${fmt(round(goal * SHARE[i] * .85))} tot ${fmt(round(goal * SHARE[i] * 1.15))} kcal`)), add), ...l.map(e => entryRow(e)), l.length || !missed(m, day).length ? null : (y => btn(`Overnemen van ${before(day)}, ${fmt(total(y).kcal)} kcal`, () => copyMeal(m, day), 'copy'))(missed(m, day)));
  }));
  const addAct = btn('+', () => activityForm(), 'add'); addAct.setAttribute('aria-label', 'Activiteit toevoegen');
  const due = backupDue(data, Date.now()); $('remind').hidden = !due;
  $('remind').replaceChildren(...(due ? [h('h3', {}, 'Bewaar een back-up'), h('p', { className: 'note' }, `${data.backupAt ? 'Je laatste back-up is ouder dan twee weken.' : 'Je hebt nog geen back-up.'} Alles staat alleen op dit apparaat. Kies bij het bewaren bijvoorbeeld Bestanden en dan iCloud Drive.`), h('div', { className: 'acts' }, btn('Back-up bewaren', backup, 'pri'), btn('Later', () => { data.backupLater = Date.now() + 7 * 864e5; save(); }))] : []));
  $('acts').replaceChildren(h('div', { className: 'row' }, h('h3', {}, 'Activiteiten', h('small', {}, `${fmt(burn)} kcal verbrand${acts.length && data.goals.addBurn ? ', opgeteld bij je dagdoel' : ''}`)), addAct), ...acts.map(x =>
    h('div', { className: 'item' }, h('span', {}, h('b', {}, x.name), h('small', {}, `${fmt(x.min)} minuten`)), h('span', { className: 'kc' }, fmt(x.kcal)), btn('Wis', () => { const d = day, old = data.activities[d]; data.activities[d] = old.filter(o => o !== x); save(); toast('Activiteit gewist', 'Terugzetten', () => { data.activities[d] = old; save(); }); }, 'txt'))));
  const w = data.water?.[day] || 0;
  $('wsum').textContent = `${fmt(w * .25, 2)} liter`;
  $('water').replaceChildren(...[...Array(Math.max(8, w + 1))].map((_, i) => {
    const b = h('button', { type: 'button', className: i < w ? 'full' : '', onclick: () => { (data.water ||= {})[day] = i + 1 === w ? i : i + 1; save(); } });
    b.setAttribute('aria-label', `${i + 1} ${i ? 'glazen' : 'glas'} water`); b.setAttribute('aria-pressed', i < w); return b;
  }));
}
$('prev').onclick = () => { day = addDays(day, -1); draw(); };
$('next').onclick = () => { day = addDays(day, 1); draw(); };
$('now').onclick = () => { day = dayKey(new Date()); draw(); };
// Het datumveld ligt onzichtbaar over de datum, zo opent de eigen kiezer van de telefoon. Leegmaken betekent vandaag.
$('pickday').onchange = e => { const v = e.target.value, t = dayKey(new Date()); if (v && !/^20\d\d-/.test(v)) return; day = !v || v > t ? t : v; draw(); e.target.blur(); };
$('pickday').onclick = e => { try { e.target.showPicker?.(); } catch {} };
// Vegen: naar rechts is een dag terug, naar links een dag vooruit. Vanaf de schermrand niet, dat is het teruggebaar van iOS.
let sw = null;
$('p-dagboek').addEventListener('touchstart', e => { const p = e.touches[0]; sw = e.touches.length === 1 && p.clientX > 24 && p.clientX < innerWidth - 24 ? [p.clientX, p.clientY, Date.now()] : null; }, { passive: true });
$('p-dagboek').addEventListener('touchend', e => {
  if (!sw) return; const p = e.changedTouches[0], dx = p.clientX - sw[0], dy = p.clientY - sw[1], quick = Date.now() - sw[2] < 700; sw = null;
  if (!quick || Math.abs(dx) < 60 || Math.abs(dx) < 2 * Math.abs(dy)) return;
  if (dx > 0) $('prev').click(); else if (!$('next').disabled) $('next').click();
}, { passive: true });
$('p-dagboek').addEventListener('touchcancel', () => { sw = null; });

// ---------- portie ----------
const mealNow = () => { const u = new Date().getHours(); return u >= 5 && u < 11 ? MEALS[0] : u >= 11 && u < 15 ? MEALS[1] : u >= 17 && u < 21 ? MEALS[2] : MEALS[3]; };
const makeEntry = (prod, a, meal, old) => ({ id: old?.id ?? uid(), at: old?.at ?? Date.now(), name: prod.name, unit: prod.unit, amount: a, meal, prod: clean(prod), ...portion(prod, a) });
function amountForm(prod, entry) {
  const known = data.products[prod.code] || {}, start = entry?.amount ?? habits(data.log, pickMeal ?? mealByTime(data.log, new Date()) ?? mealNow(), scanDay).get(prod.code)?.amount ?? known.last ?? prod.serving ?? (prod.per === 1 ? 1 : 100), meals = prod.per === 1;
  const amt = numField(meals ? 'Hoeveel porties?' : `Hoeveel ${prod.unit === 'ml' ? 'milliliter' : 'gram'}?`, 'amt', start), inp = amt.querySelector('input');
  const meal = h('select', { id: 'meal' }, ...MEALS.map(m => h('option', { value: m }, m))); meal.value = entry?.meal ?? pickMeal ?? mealByTime(data.log, new Date()) ?? mealNow();
  const res = h('div', { className: 'res', role: 'status' });
  const table = h('div'), per = label([portion(prod, meals ? 1 : 100)]);
  const upd = () => {
    const a = num(inp.value), x = portion(prod, a || 0); table.replaceChildren(labelTable(['Deze hoeveelheid', label([x])], [meals ? 'Per portie' : `Per 100 ${prod.unit}`, per]));
    res.replaceChildren(h('b', {}, fmt(x.kcal)), ' kcal', h('div', {}, Object.entries(MAC).map(([k, n]) => `${n} ${fmt(x[k], 1)}${x[k] === null ? '' : ' g'}`).concat(typeof x.v === 'number' ? `Vezels ${fmt(x.v, 1)} g` : []).join(' · ')));
  };
  inp.oninput = upd; upd();
  const set = v => () => { inp.value = String(v).replace('.', ','); upd(); };
  const chips = meals ? [[.5, 'Halve portie'], [1, '1 portie'], [2, '2 porties']] : [[prod.serving, prod.label || 'Portie'], [prod.pack, 'Hele verpakking'], [prod.pack && prod.pack / 2, 'Halve verpakking'], [100, '100 ' + prod.unit]].filter(c => c[0]);
  open(prod.name,
    h('p', { className: 'note' }, [prod.brand, `${fmt(prod.kcal)} kcal per ${meals ? 'portie' : '100 ' + prod.unit}`].filter(Boolean).join(', ')), favBtn(prod, true),
    amt, h('div', { className: 'chips' }, ...chips.map(([v, n]) => btn(meals || /^100 /.test(n) ? n : `${n} (${fmt(v, 1)} ${prod.unit})`, set(v)))),
    h('label', {}, 'Bij', meal), res,
    h('div', { className: 'acts' }, ...[btn(entry ? 'Opslaan' : 'Toevoegen', () => {
      const a = num(inp.value); if (!a) { inp.focus(); return toast('Vul een hoeveelheid in.'); }
      if (!entry) day = scanDay;
      if (entry) { const l = data.log[day]; l[l.findIndex(x => x.id === entry.id)] = makeEntry(prod, a, meal.value, entry); } else (data.log[day] ||= []).push(makeEntry(prod, a, meal.value));
      // Een oude regel aanpassen verandert het product zelf niet.
      data.products[prod.code] = { ...data.products[prod.code], ...(entry ? (data.products[prod.code] ? {} : clean(prod)) : clean(prod)), last: a, used: Date.now() };
      if (!entry) tab = 'dagboek';
      const to = back && meal.value; save(); if (to) pick(to, entry ? 'toegevoegd' : null); else shut(); toast(entry ? 'Aangepast' : `${prod.name} toegevoegd`);
    }, 'pri'), entry ? btn('Verwijderen', () => {
      const d = day, l = data.log[d], i = l.findIndex(x => x.id === entry.id); l.splice(i, 1); const to = back; save(); if (to) pick(to, 'toegevoegd'); else shut();
      toast('Verwijderd', 'Terugzetten', () => { (data.log[d] ||= []).splice(i, 0, entry); save(); });
    }) : null, meals ? null : btn('Waarden aanpassen', () => productForm(prod, null, entry))].filter(Boolean)),
    h('h3', { style: 'margin-top:20px' }, 'Voedingswaarden'), table,
    prod.src === 'basis' ? h('p', { className: 'note' }, 'Gemiddelde waarden uit USDA FoodData Central. Voor een merkproduct is de barcode nauwkeuriger.') : prod.src === 'off' ? h('p', { className: 'note' }, 'Gegevens: ', link(/^\d+$/.test(prod.code) ? `https://nl.openfoodfacts.org/product/${prod.code}` : 'https://nl.openfoodfacts.org', 'Open Food Facts'), ' (', link('https://opendatacommons.org/licenses/odbl/1-0/', 'ODbL'), '), ingevuld door vrijwilligers. Vergelijk bij twijfel met het etiket.') : null);
}
let scanDay = day, pickMeal = null;

// ---------- favorieten ----------
const STAR = 'M12 3l2.700 5.900 6.300.700-4.700 4.300 1.300 6.300L12 17l-5.600 3.200 1.300-6.300L3 9.600l6.300-.700z';
function favBtn(prod, text, after) {
  const b = btn(text ? 'Favoriet' : '', () => {
    const p = data.products[prod.code], on = !p?.fav;
    data.products[prod.code] = { ...(p || { ...clean(prod), used: Date.now() }), fav: on }; save(); set(); after?.();
  }, 'fav');
  b.prepend(svg('svg', { viewBox: '0 0 24 24', width: 24, height: 24 }, svg('path', { d: STAR })));
  const set = () => { const on = !!data.products[prod.code]?.fav; b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', on ? `${prod.name} is favoriet` : `Maak ${prod.name} favoriet`); }; set();
  return b;
}

// ---------- eigen of aangevuld product ----------
function productForm(p, message, entry) {
  const unit = h('select', { id: 'unit' }, h('option', { value: 'g' }, 'gram'), h('option', { value: 'ml' }, 'milliliter')); unit.value = p.unit || 'g';
  open(p.name || 'Product invullen', message ? h('p', { className: 'warn' }, message) : null, h('p', { className: 'note' }, 'Neem de waarden per 100 g of 100 ml over van het etiket. Je hoeft dit maar één keer te doen.'),
    field('Naam', 'name', p.name), h('div', { className: 'g2' }, h('label', {}, 'Per 100', unit), numField('Kcal', 'kcal', p.kcal), numField('Eiwit (g)', 'pp', p.p), numField('Vet (g)', 'pf', p.f), numField('Verzadigd vet (g)', 'ps', p.sf), numField('Koolhydraten (g)', 'pc', p.c), numField('Suikers (g)', 'pu', p.su), numField('Vezels (g)', 'pv', p.v), numField('Zout (g)', 'pz', p.z), numField('Portie', 'serving', p.serving)),
    h('div', { className: 'acts' }, btn('Verder', () => {
      const v = id => $(id).value, bad = ['kcal', 'pp', 'pc', 'pf', 'pv', 'ps', 'pu', 'pz', 'serving'].find(id => v(id).trim() && num(v(id)) === null);
      if (bad) { $(bad).focus(); return toast('Dit is geen geldig getal.'); }
      if (!v('name').trim()) { $('name').focus(); return toast('Vul een naam in.'); }
      const kcal = num(v('kcal'));
      if (kcal === null || kcal > 950) { $('kcal').focus(); return toast(kcal === null ? 'Vul de calorieën in.' : 'Meer dan 950 kcal per 100 kan niet. Staat er kJ?'); }
      for (const [a, b, m] of [['ps', 'pf', 'Verzadigd vet kan niet meer zijn dan het totale vet.'], ['pu', 'pc', 'Suikers kunnen niet meer zijn dan alle koolhydraten.']]) if (num(v(b)) !== null && num(v(a)) > num(v(b))) { $(a).focus(); return toast(m); }
      const prod = { ...p, code: p.code || 'eigen-' + uid(), src: 'eigen', name: v('name').trim(), unit: unit.value, kcal, p: num(v('pp')), c: num(v('pc')), f: num(v('pf')), v: num(v('pv')), sf: num(v('ps')), su: num(v('pu')), z: num(v('pz')), serving: num(v('serving')) || null };
      data.products[prod.code] = { ...data.products[prod.code], ...clean(prod), used: Date.now() };
      if (entry) { const l = data.log[day] || [], i = l.findIndex(x => x.id === entry.id); if (i >= 0) entry = l[i] = makeEntry(clean(prod), entry.amount, entry.meal, entry); }
      save(); amountForm(clean(prod), entry);
    }, 'pri')));
}

// ---------- opzoeken ----------
async function found(code) {
  const own = data.products[code]; if (own) return amountForm(own);
  const wait = h('p', {}, 'Product opzoeken…'); open('Barcode ' + code, wait);
  const live = () => wait.isConnected;
  try {
    // Antwoordt Open Food Facts traag, dan na 2,5 seconde het product uit de eigen lijst, als het daarin staat.
    const slow = new Promise(ok => setTimeout(() => catByCode(code).then(l => l && ok({ local: l })), 2500));
    const r = await Promise.race([lookup(code), slow]); if (!live()) return; if (r.local) return amountForm(r.local);
    const full = !r.missing && r.product.kcal !== null && r.product.name, own = full ? null : await catByCode(code); if (!live()) return; if (own) return amountForm(own);
    if (r.missing) return productForm({ code }, 'Dit product staat nog niet in Open Food Facts.');
    if (r.product.kcal === null || !r.product.name) return productForm(r.product, 'Dit product is gevonden, maar niet compleet. Vul aan wat ontbreekt.');
    amountForm(r.product);
  } catch {
    const own = live() && await catByCode(code); if (own && live()) return amountForm(own);
    if (live()) open('Opzoeken lukt niet', h('p', {}, 'Controleer je internetverbinding en probeer het opnieuw.'), h('div', { className: 'acts' }, btn('Opnieuw proberen', () => found(code), 'pri'), btn('Zelf invullen', () => productForm({ code }))));
  }
}

// ---------- scannen ----------
let ready;
const engine = () => ready ||= ZXingWASM.prepareZXingModule({ overrides: { locateFile: f => new URL('vendor/' + f, document.baseURI).href }, fireImmediately: true }).catch(e => { ready = null; throw e; });
async function read(img) {
  await engine();
  const r = await ZXingWASM.readBarcodes(img, { formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'], tryHarder: true, maxNumberOfSymbols: 1 });
  return r.length ? cleanCode(r[0].text) : null;
}
$('scan').onclick = () => { pickMeal = null; back = null; if (tab !== 'dagboek') day = dayKey(new Date()); scan(); };
async function scan() {
  scanDay = day;
  const video = h('video', { muted: true, playsInline: true }); video.setAttribute('playsinline', '');
  const cam = h('div', { className: 'cam' }, video), msg = h('p', { role: 'status' }, 'Camera starten…'), torch = btn('Lamp', null); torch.hidden = true;
  const file = h('input', { type: 'file', accept: 'image/*', id: 'photo' }); file.setAttribute('capture', 'environment');
  file.onchange = async () => {
    if (!file.files[0]) return; msg.textContent = 'Foto lezen…';
    try { const c = await read(file.files[0]); if (c) return found(c); msg.textContent = 'Geen barcode gevonden. Maak de foto scherper en dichterbij.'; } catch { msg.textContent = 'De foto kan niet worden gelezen.'; }
  };
  const code = field('Of typ het nummer onder de barcode', 'code', '', { inputMode: 'numeric' });
  open('Scan barcode', cam, msg, torch, h('div', { className: 'row' }, code, btn('Zoek', () => {
    const c = cleanCode($('code').value); c ? found(c) : msg.textContent = 'Dit nummer klopt niet. Controleer de cijfers.';
  })), h('label', {}, 'Of maak een foto van de barcode', file));
  code.style.flex = 1; code.nextSibling.style.alignSelf = 'end';
  let on = true, stream; stopCam = () => { on = false; stream?.getTracks().forEach(t => t.stop()); stopCam = null; };
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw { name: 'none' };
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
    if (!on) return stream.getTracks().forEach(t => t.stop());
    video.srcObject = stream; await video.play(); await engine();
    msg.textContent = 'Houd de barcode in het kader.';
    const track = stream.getVideoTracks()[0]; let lit = false;
    if (track.getCapabilities?.().torch) { torch.hidden = false; torch.onclick = () => track.applyConstraints({ advanced: [{ torch: lit = !lit }] }).catch(() => {}); }
    const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true }); let prev = null;
    while (on) {
      if (video.videoWidth) {
        cv.width = video.videoWidth; cv.height = video.videoHeight; cx.drawImage(video, 0, 0);
        const c = await read(cx.getImageData(0, 0, cv.width, cv.height));
        if (!on) return;
        if (c && c === prev) { navigator.vibrate?.(60); return found(c); } // twee keer dezelfde code, tegen leesfouten
        if (c) prev = c;
      }
      await new Promise(r => setTimeout(r, 90));
    }
  } catch (e) {
    if (!on) return; stopCam?.(); cam.hidden = true;
    msg.textContent = e.name === 'NotAllowedError' ? 'De app mag je camera niet gebruiken. Sta de camera toe in je browserinstellingen, of gebruik een optie hieronder.' : 'De camera werkt hier niet. Gebruik een optie hieronder.';
  }
}

// ---------- maaltijd van de dag ervoor ----------
const before = d => d === dayKey(new Date()) ? 'gisteren' : 'de dag ervoor';
const missed = (meal, d) => { const now = new Set((data.log[d] || []).filter(e => e.meal === meal).map(e => e.prod.code)); return (data.log[addDays(d, -1)] || []).filter(e => e.meal === meal && !now.has(e.prod.code)); };
function copyMeal(meal, d, after) {
  const es = missed(meal, d).map(e => makeEntry(e.prod, e.amount, meal)), ids = es.map(e => e.id); (data.log[d] ||= []).push(...es);
  for (const e of es) data.products[e.prod.code] = { ...clean(e.prod), ...data.products[e.prod.code], last: e.amount, used: Date.now() };
  save(); after?.();
  toast(`${es.length} ${es.length === 1 ? 'product' : 'producten'} overgenomen`, 'Ongedaan', () => { data.log[d] = data.log[d].filter(x => !ids.includes(x.id)); save(); after?.(); });
}

// ---------- merkproducten ----------
// Uittreksel uit Open Food Facts; wordt pas opgehaald als je producten gaat kiezen.
const CATALOG = 'data/producten.txt?v=20261230b', CATCACHE = 'lijst-20261230b'; // zelfde naam als D in sw.js
let cat = null, catBusy = null, catErr = false, brand = null;
async function getCat() {
  const c = await caches.open(CATCACHE).catch(() => null), old = await c?.match(CATALOG); if (old) return old.text();
  const r = await fetch(CATALOG); if (!r.ok) throw Error(r.status); c?.put(CATALOG, r.clone()).catch(() => {}); return r.text();
}
const loadCat = () => { catErr = false; return catBusy ||= getCat().then(t => { t = t.trimEnd(); cat = { rows: t.split('\n'), low: plain(t).split('\n') }; if (cat.rows.length !== cat.low.length) cat.low = cat.rows.map(plain); return cat; }).catch(e => { catBusy = null; catErr = true; throw e; }); };
const catProd = row => { const [code, name, brand, u, kcal, p, c, f, v, s, k, zoek, sf, su, z] = row.split('\t'); return { code, src: 'off', name, brand: brand || '', unit: u ? 'ml' : 'g', serving: num(s), pack: num(k), kcal: num(kcal), p: num(p), c: num(c), f: num(f), v: num(v), sf: num(sf), su: num(su), z: num(z), zoek: zoek || '' }; };
function catSearch(query, onlyBrand) {
  const words = plain(query).split(/\s+/).filter(Boolean), out = [], seen = new Set(), b = onlyBrand && plain(onlyBrand);
  for (let i = 0; i < cat.low.length && out.length < 2000; i++) {
    const l = cat.low[i]; if (b && !l.includes(b) || !words.every(w => l.includes(w))) continue;
    const p = catProd(cat.rows[i]); if (b && plain(p.brand) !== b && p.zoek !== b) continue;
    const score = words.length ? matchScore(p.name, `${p.brand} ${p.zoek}`, query) : 1, key = plain(p.name + p.brand) + Math.round(p.kcal / 5); if (!score || seen.has(key)) continue;
    seen.add(key); out.push({ ...p, score, rank: i });
  }
  return out;
}
async function catByCode(code) { try { const c = await loadCat(), i = c.rows.findIndex(r => r.startsWith(code + '\t')); return i < 0 ? null : catProd(c.rows[i]); } catch { return null; } }
const BRANDS = ['Upfront', 'Albert Heijn', 'Lidl', 'XXL Nutrition', 'Monster Energy', 'Jumbo', 'Holie', 'Tasty Basics', 'PLUS', 'Aldi', 'Picnic', 'Dirk', "G'woon", 'Vomar', 'Hoogvliet', 'Spar', 'Ekoplaza', 'Melkan', 'Campina', 'Quaker', "Lay's", 'Unox', 'Knorr', 'Heinz', 'HAK', 'Dr. Oetker'];
const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);

// ---------- producten kiezen ----------
let pickTab = 'voor', sort = 'match', habit = new Map();
const PTABS = [['voor', 'Voor jou'], ['favoriet', 'Favorieten'], ['merken', 'Merken'], ['meer', 'Meer']];
const CATS = [['basis', 'Basis', 'Fruit, brood, vlees'], ['drank', 'Dranken', 'Koffie, sap, melk'], ['sport', 'Supplementen', 'Whey en repen'], ['uit', 'Uit eten', 'Friet, pizza'], ['eigen', 'Eigen', 'Zelf gemaakt']];
const FOODMAP = Object.fromEntries(FOODS.map(f => [f.code, f]));
// Basisproducten volgen de lijst in de app; alleen favoriet en laatste hoeveelheid komen uit de opslag.
const known = p => FOODMAP[p.code] ? { ...p, ...FOODMAP[p.code] } : p;
const saved = () => Object.entries(data.products).map(([code, p]) => known({ ...p, code }));
const recents = l => [...l].sort((a, b) => (b.used || 0) - (a.used || 0));
const defAmount = p => habit.get(p.code)?.amount ?? data.products[p.code]?.last ?? p.serving ?? (p.per === 1 ? 1 : 100);
function pick(meal, start) {
  pickMeal = meal; back = meal; const learn = () => { habit = habits(data.log, meal, scanDay); }; learn(); if (start) pickTab = start; else if (!$('dlg').open) { brand = null; pickTab = 'voor'; }
  let limit = 60, timer; loadCat().catch(() => {}).then(() => q.isConnected && show());
  const list = h('div'), sum = h('div', { className: 'sum' }), tabs = h('div', { className: 'tabs' }), q = h('input', { id: 'q', type: 'search', placeholder: 'Zoek een product', autocomplete: 'off', enterKeyHint: 'search' }); q.setAttribute('aria-label', 'Zoek een product');
  const sc = btn('', scan, 'scanb'); sc.setAttribute('aria-label', 'Scan barcode'); sc.append($('scan').querySelector('svg').cloneNode(true));
  const order = h('select', { id: 'sort' }, ...[['match', 'Beste resultaat'], ['naam', 'Naam'], ['weinig', 'Minste kcal'], ['eiwit', 'Meeste eiwit']].map(([v, t]) => h('option', { value: v }, t))); order.value = sort; order.setAttribute('aria-label', 'Sorteren');
  const here = () => (data.log[scanDay] || []).filter(e => e.meal === meal);
  const add = (p, a) => {
    const e = makeEntry(p, a, meal), l = data.log[scanDay] ||= []; l.push(e);
    data.products[p.code] = { ...data.products[p.code], ...clean(p), last: a, used: Date.now() }; save(); learn(); head();
    toast(`${p.name} toegevoegd`, 'Ongedaan', () => { data.log[scanDay] = data.log[scanDay].filter(x => x.id !== e.id); save(); if (q.isConnected) show(); });
  };
  const row = p => {
    const a = defAmount(p), x = portion(p, a), plus = btn('+', () => add(p, a), 'add'); plus.setAttribute('aria-label', `${p.name} direct toevoegen, ${amountText(p, a)}`);
    return h('div', { className: 'card food' }, h('button', { type: 'button', className: 'item', onclick: () => amountForm(p) }, h('span', {}, h('b', {}, p.name), h('small', {}, [amountText(p, a), `${fmt(x.kcal)} kcal`, p.brand].filter(Boolean).join(' · ')), dots(x))), favBtn(p, false, () => pickTab === 'favoriet' && show()), plus);
  };
  const mealRow = m => { const t = total(m.items.map(i => portion(i.prod, i.amount))), plus = btn('+', () => { const es = m.items.map(i => makeEntry(i.prod, i.amount, meal)); (data.log[scanDay] ||= []).push(...es); save(); head(); toast(`${m.name} toegevoegd`, 'Ongedaan', () => { const ids = es.map(e => e.id); data.log[scanDay] = data.log[scanDay].filter(x => !ids.includes(x.id)); save(); if (q.isConnected) show(); }); }, 'add'); plus.setAttribute('aria-label', `${m.name} toevoegen`);
    return h('div', { className: 'card food' }, h('div', { className: 'item' }, h('span', {}, h('b', {}, m.name), h('small', {}, `Maaltijd · ${m.items.length} producten · ${fmt(t.kcal)} kcal`), dots(t))), btn('Wis', () => { const old = data.meals; data.meals = old.filter(x => x !== m); save(); show(); toast('Maaltijd gewist', 'Terugzetten', () => { data.meals = old; save(); if (q.isConnected) show(); }); }, 'txt'), plus); };
  const sorted = (l, s) => sort === 'naam' ? [...l].sort((a, b) => a.name.localeCompare(b.name, 'nl')) : sort === 'weinig' ? [...l].sort((a, b) => a.kcal - b.kcal) : sort === 'eiwit' ? [...l].sort((a, b) => (b.p || 0) / (b.per || 100) * (b.per === 1 ? .003 : 1) - (a.p || 0) / (a.per || 100) * (a.per === 1 ? .003 : 1)) : s ? [...l].sort((a, b) => b.score - a.score || (a.rank ?? -1) - (b.rank ?? -1) || (b.used || 0) - (a.used || 0)) : l;
  const head = () => {
    const t = total(data.log[scanDay] || []), g = data.goals.kcal, bar = (v, m, c) => { const i = h('i'); i.style.width = Math.min(100, v / m * 100) + '%'; return h('div', { className: 'bar ' + c }, i); };
    sum.replaceChildren(h('span', {}, `${scanDay === dayKey(new Date()) ? '' : dayName(scanDay) + ' '}${fmt(t.kcal)} / ${fmt(g)} kcal`), bar(t.kcal, g, 'b-k'), here().length ? btn(`Toegevoegd (${here().length})`, () => { pickTab = 'toegevoegd'; q.value = ''; show(); }, 'txt') : '');
  };
  const show = () => {
    learn();
    const s = q.value.trim(), inBrand = pickTab === 'merken' && brand; q.placeholder = inBrand ? `Zoek bij ${brand}` : 'Zoek een product of merk';
    const stored = saved(), empty = t => h('p', { className: 'empty' }, t); order.hidden = !s && ['toegevoegd', 'eigen', 'voor', 'meer'].includes(pickTab) || pickTab === 'merken' && !brand && !s;
    const cat1 = CATS.find(c => c[0] === pickTab); for (const b of tabs.children) b.setAttribute('aria-pressed', (!s || !!inBrand) && b.dataset.t === (cat1 ? 'meer' : pickTab));
    let l = [], none = '', extra = [];
    const chips = () => h('div', { className: 'chips brands' }, ...(brand ? [brand, 'Ander merk'] : BRANDS).map(b => { const x = btn(b, () => { brand = brand ? null : b; q.value = ''; limit = 60; show(); }); x.setAttribute('aria-pressed', brand === b); return x; }));
    const waiting = () => catErr ? h('div', {}, empty('Merkproducten laden lukt niet. Controleer je internet.'), btn('Opnieuw proberen', () => { loadCat().catch(() => {}).then(() => q.isConnected && show()); show(); })) : empty('Merkproducten laden…');
    if (pickTab === 'merken' && (inBrand || !s)) {
      extra = [chips()]; if (!cat) extra.push(waiting()); else if (brand) l = catSearch(s, brand); else extra.push(empty(`Kies een merk, of zoek hierboven op naam. Er staan ${fmt(cat.rows.length)} producten in.`));
      if (cat && brand && !l.length) extra.push(empty(`Niets gevonden bij ${brand}.`));
    } else if (s) {
      const seen = new Set(), all = [...stored, ...FOODS, ...[...(data.recipes || []), ...RECIPES].map(recProd)].filter(p => !seen.has(p.code) && seen.add(p.code));
      l = all.map(p => ({ ...p, score: matchScore(p.name, `${p.brand || ''} ${p.zoek || ''}`, s) })).filter(p => p.score).map(p => ({ ...p, score: p.score + (habit.get(p.code)?.score ? 1 + Math.min(2, habit.get(p.code).score) : p.src === 'basis' ? 1.5 : p.used ? 1 : .5) }));
      if (s.length > 1 && cat) { const have = new Set(l.map(p => p.code)); l = l.concat(catSearch(s).filter(p => !have.has(p.code))); }
      extra = (data.meals || []).filter(m => matchScore(m.name, '', s)).map(mealRow); if (!cat) extra.push(waiting()); none = `Niets gevonden voor ‘${s}’. Scan de barcode of vul het product zelf in.`;
    } else if (pickTab === 'voor') {
      l = suggestions(habit).slice(0, 25).map(x => known({ ...x.prod, ...data.products[x.code], code: x.code })); const c = combo(data.log, meal, scanDay);
      const y = missed(meal, scanDay); if (y.length) extra.push(h('div', { className: 'card combo' }, h('b', {}, `Bij ${meal.toLowerCase()} ${before(scanDay)}`), h('p', {}, y.map(e => `${e.name} (${amountText(e.prod, e.amount)})`).join(', ')), h('div', { className: 'acts' }, btn(`Overnemen, ${fmt(total(y).kcal)} kcal`, () => copyMeal(meal, scanDay, () => q.isConnected && show()), 'pri'))));
      if (c && !c.codes.every(k => y.some(e => e.prod.code === k)) && !c.codes.some(k => habit.get(k)?.here) && !(data.meals || []).some(m => m.items.length === c.codes.length && m.items.every(i => c.codes.includes(i.prod.code)))) {
        const es = c.codes.map(k => { const x = habit.get(k); return makeEntry(x.prod, x.amount, meal); });
        extra.push(h('div', { className: 'card combo' }, h('b', {}, 'Dit eet je vaak samen'), h('p', {}, es.map(e => `${e.name} (${amountText(e.prod, e.amount)})`).join(', ')), h('small', {}, `${fmt(total(es).kcal)} kcal, ${c.n} keer in de afgelopen twee maanden`), h('div', { className: 'acts' }, btn('Alles toevoegen', () => { (data.log[scanDay] ||= []).push(...es); for (const e of es) data.products[e.prod.code] = { ...clean(e.prod), ...data.products[e.prod.code], last: e.amount, used: Date.now() }; save(); learn(); show(); toast(`${es.length} producten toegevoegd`, 'Ongedaan', () => { const ids = es.map(e => e.id); data.log[scanDay] = data.log[scanDay].filter(x => !ids.includes(x.id)); save(); learn(); if (q.isConnected) show(); }); }, 'pri'), btn('Bewaar als maaltijd', () => saveMeal(meal, es)))));
      }
      const now = new Set(l.map(p => p.code)), rec = recents(stored.filter(p => p.last && !now.has(p.code))).slice(0, 40);
      if (l.length && rec.length) { extra.push(...l.map(row), h('h3', { className: 'sub' }, 'Recent')); l = rec; } else l = l.concat(rec);
      none = 'Zoek hierboven een product of scan een barcode. De app onthoudt wat je vaak eet en zet dat hier klaar.';
    } else if (pickTab === 'meer') {
      extra = [h('div', { className: 'tiles two' }, ...CATS.map(([k, n, d]) => h('button', { type: 'button', className: 'tile', onclick: () => { pickTab = k; limit = 60; show(); } }, h('b', {}, n), h('small', {}, d))))];
    }
    else if (pickTab === 'favoriet') { l = recents(stored.filter(p => p.fav)); none = 'Tik op de ster bij een product om er een favoriet van te maken.'; }
    else if (pickTab === 'toegevoegd') { const es = here(); list.replaceChildren(...(es.length ? [h('div', { className: 'card' }, ...es.map(entryRow)), btn('Bewaar als maaltijd', () => saveMeal(meal, es))] : [empty(`Je hebt nog niets toegevoegd aan ${meal.toLowerCase()}.`)])); return head(); }
    else if (pickTab === 'eigen') {
      l = recents(stored.filter(p => p.src === 'eigen')).concat((data.recipes || []).map(recProd)); const tile = (t, sub, fn) => h('button', { type: 'button', className: 'tile', onclick: fn }, h('b', {}, t), h('small', {}, sub));
      extra = [h('div', { className: 'tiles' }, tile('Product maken', 'Van het etiket', () => productForm({})), tile('Recept maken', 'Met ingrediënten', () => { recipeForm({ meal }); }), tile('Maaltijd maken', `Uit je ${meal.toLowerCase()}`, () => { const es = here(); es.length ? saveMeal(meal, es) : toast(`Voeg eerst producten toe aan ${meal.toLowerCase()}. Daarna kun je ze samen bewaren.`); })), ...(data.meals || []).map(mealRow)];
    } else l = FOODS.filter(f => f.cat === pickTab);
    if (cat1 && !s) extra.unshift(h('div', { className: 'chips brands' }, ...[cat1[1], 'Andere categorie'].map((n, i) => { const x = btn(n, () => { pickTab = 'meer'; show(); }); x.setAttribute('aria-pressed', !i); return x; })));
    const all = pickTab === 'voor' && !s ? l : sorted(l, s); list.replaceChildren(...extra, ...all.slice(0, limit).map(row), ...(all.length > limit ? [btn('Meer tonen', () => { limit += 60; show(); }, 'wide more')] : []));
    if (!l.length && !extra.length) list.append(empty(none));
    if (s) list.append(h('div', { className: 'acts' }, btn('Scan barcode', scan, 'pri'), btn('Zelf invullen', () => productForm({ name: s }))));
    head();
  };
  tabs.append(...PTABS.map(([k, t]) => { const b = btn(t, () => { pickTab = k; q.value = ''; limit = 60; show(); }); b.dataset.t = k; return b; }));
  q.oninput = () => { clearTimeout(timer); timer = setTimeout(() => { limit = 60; if (q.isConnected) show(); }, 120); }; order.onchange = () => { sort = order.value; show(); };
  open(meal, h('div', { className: 'row find' }, q, sc), sum, tabs, order, list, h('div', { className: 'foot' }, btn('Klaar', () => { tab = 'dagboek'; day = scanDay; shut(); draw(); }, 'pri wide'))); show();
}
function saveMeal(meal, es) {
  open('Maaltijd bewaren', field('Naam', 'mn', '', { placeholder: `Bijvoorbeeld mijn vaste ${meal.toLowerCase()}` }), h('div', { className: 'card' }, ...es.map(e => h('div', { className: 'item' }, h('span', {}, h('b', {}, e.name), h('small', {}, amountText(e.prod, e.amount))), h('span', { className: 'kc' }, fmt(e.kcal))))),
    h('div', { className: 'acts' }, btn('Bewaren', () => { const name = $('mn').value.trim(); if (!name) { $('mn').focus(); return toast('Vul een naam in.'); } (data.meals ||= []).unshift({ id: uid(), name, items: es.map(e => ({ prod: clean(e.prod), amount: e.amount })) }); save(); pick(meal, 'eigen'); toast('Maaltijd bewaard'); }, 'pri')));
}

// ---------- activiteiten ----------
// MET-waarden uit het 2024 Adult Compendium of Physical Activities.
const SPORT = [['Wandelen', 3.8], ['Stevig wandelen', 4.8], ['Rustig fietsen', 6.8], ['Stevig fietsen', 8], ['Hardlopen, 8 km/u', 8.5], ['Hardlopen, 10 km/u', 9.3], ['Krachttraining', 3.5], ['Crosstrainer', 5], ['Roeimachine', 5], ['Zwemmen', 5.8], ['Voetbal', 7], ['Tennis', 6.8], ['Yoga', 2.3], ['Traplopen', 6.8], ['Schoonmaken', 3.3], ['Iets anders', null]];
function activityForm() {
  const W = data.weight || {}, last = W[Object.keys(W).sort().pop()], sel = h('select', { id: 'an' }, ...SPORT.map(([n]) => h('option', { value: n }, n)));
  const own = field('Naam', 'ao', ''), min = numField('Minuten', 'am', 30), kg = numField('Je gewicht (kg)', 'aw', last ?? 75), kc = numField('Verbrand (kcal)', 'ak', '');
  const calc = () => { const m = SPORT.find(s => s[0] === sel.value)[1]; own.hidden = m !== null; kg.hidden = m === null; if (m !== null) kc.querySelector('input').value = burned(m, num(min.querySelector('input').value) || 0, num(kg.querySelector('input').value) || 0); };
  sel.onchange = () => { kc.querySelector('input').value = ''; calc(); }; for (const f of [min, kg]) f.querySelector('input').oninput = calc; calc();
  open('Activiteit', h('label', {}, 'Wat heb je gedaan?', sel), own, h('div', { className: 'g2' }, min, kg, kc), h('p', { className: 'note' }, 'Dit is een schatting van wat je extra verbrandt boven rust. Je kunt het getal aanpassen.'),
    h('div', { className: 'acts' }, btn('Toevoegen', () => {
      const n = own.hidden ? sel.value : $('ao').value.trim(), m = num($('am').value), k = num($('ak').value);
      if (!n) { $('ao').focus(); return toast('Vul een naam in.'); } if (!m || m > 1440) { $('am').focus(); return toast('Vul het aantal minuten in.'); } if (k === null || k > 10000) { $('ak').focus(); return toast('Vul de verbrande calorieën in.'); }
      ((data.activities ||= {})[day] ||= []).push({ id: uid(), name: n, min: m, kcal: Math.round(k) }); save(); shut();
    }, 'pri')));
}

// ---------- recepten ----------
let recMeal = MEALS[0];
const recProd = r => ({ code: 'recept-' + r.id, src: 'recept', name: r.name, unit: 'portie', per: 1, kcal: r.kcal, p: r.p, c: r.c, f: r.f, v: r.v ?? null, sf: r.sf ?? null, su: r.su ?? null, z: r.z ?? null });
function drawRecipes() {
  const own = data.recipes || [], l = [...own, ...RECIPES].filter(r => r.meal === recMeal);
  $('recipes').replaceChildren(h('div', { className: 'chips' }, ...MEALS.map(m => { const b = btn(m, () => { recMeal = m; draw(); }); b.setAttribute('aria-pressed', m === recMeal); return b; })),
    h('section', { className: 'card' }, ...l.map(r => h('button', { type: 'button', className: 'item', onclick: () => recipe(r) }, h('span', {}, h('b', {}, r.name), h('small', {}, `E ${fmt(r.p)} · K ${fmt(r.c)} · V ${fmt(r.f)}${own.includes(r) ? ' · eigen recept' : ''}`)), h('span', { className: 'kc' }, `${fmt(r.kcal)} kcal`)))),
    btn('Eigen recept toevoegen', () => recipeForm({ meal: recMeal })));
}
function recipe(r) {
  const own = (data.recipes || []).includes(r);
  open(r.name, h('p', { className: 'note' }, `Per portie ${fmt(r.kcal)} kcal, ${fmt(r.p)} g eiwit, ${fmt(r.c)} g koolhydraten, ${fmt(r.f)} g vet${own ? '' : ' (geschat)'}`), favBtn(recProd(r), true), h('details', {}, h('summary', {}, 'Alle voedingswaarden'), labelTable(['Per portie', label([portion(recProd(r), 1)])])),
    h('h3', { style: 'margin-top:18px' }, `Ingrediënten voor ${r.n === 1 ? '1 portie' : r.n + ' porties'}`), h('ul', {}, ...r.ing.map(i => h('li', {}, i))),
    h('h3', {}, 'Bereiding'), h('ol', {}, ...r.steps.map(s => h('li', {}, s))),
    h('div', { className: 'acts' }, btn('Toevoegen aan dagboek', () => { scanDay = day; pickMeal = r.meal; amountForm(recProd(r)); }, 'pri'), ...(own ? [btn('Aanpassen', () => recipeForm(r))] : [])));
}
function recipeForm(r) {
  const area = (label, id, v) => h('label', {}, label, h('textarea', { id, rows: 5, value: (v || []).join('\n') }));
  const meal = h('select', { id: 'rm' }, ...MEALS.map(m => h('option', { value: m }, m))); meal.value = r.meal;
  open(r.id ? 'Recept aanpassen' : 'Eigen recept', field('Naam', 'rn', r.name), h('div', { className: 'g2' }, h('label', {}, 'Soort', meal), numField('Aantal porties', 'rp', r.n ?? 1), numField('Kcal per portie', 'rk', r.kcal), numField('Eiwit per portie (g)', 're', r.p), numField('Koolhydraten (g)', 'rc', r.c), numField('Vet (g)', 'rf', r.f), numField('Verzadigd vet (g)', 'rsf', r.sf), numField('Suikers (g)', 'rsu', r.su), numField('Vezels (g)', 'rv', r.v), numField('Zout (g)', 'rz', r.z)),
    area('Ingrediënten, elk op een eigen regel', 'ri', r.ing), area('Bereiding, elke stap op een eigen regel', 'rs', r.steps),
    h('div', { className: 'acts' }, btn('Opslaan', () => {
      const name = $('rn').value.trim(), kcal = num($('rk').value), lines = id => $(id).value.split('\n').map(x => x.trim()).filter(Boolean);
      if (!name) { $('rn').focus(); return toast('Vul een naam in.'); } if (kcal === null) { $('rk').focus(); return toast('Vul de calorieën per portie in.'); }
      const x = { id: r.id || uid(), name, meal: meal.value, n: num($('rp').value) || 1, kcal, p: num($('re').value), c: num($('rc').value), f: num($('rf').value), v: num($('rv').value), sf: num($('rsf').value), su: num($('rsu').value), z: num($('rz').value), ing: lines('ri'), steps: lines('rs') };
      data.recipes = [x, ...(data.recipes || []).filter(o => o.id !== x.id)];
      const pr = recProd(x); if (data.products[pr.code]) data.products[pr.code] = { ...data.products[pr.code], ...pr };
      recMeal = x.meal; const to = back; save(); if (to) pick(to, 'eigen'); else shut();
    }, 'pri'), ...(r.id ? [btn('Verwijderen', () => { const old = data.recipes; data.recipes = old.filter(o => o.id !== r.id); save(); shut(); toast('Verwijderd', 'Terugzetten', () => { data.recipes = old; save(); }); })] : [])));
}

// ---------- training ----------
const setText = s => s.kg ? `${fmt(s.kg, 2)} kg × ${fmt(s.reps)}` : `${fmt(s.reps)} keer`;
const byDate = l => [...l].sort((a, b) => b.at - a.at);
function drawTraining() {
  const all = byDate(data.workouts || []), names = [...new Map(all.flatMap(w => w.ex).filter(e => done(e).length).map(e => [exKey(e.name), e.name])).values()];
  $('training').replaceChildren(btn('Training starten', () => startWorkout(), 'pri wide'),
    ...(all.length ? [h('section', { className: 'card' }, h('h3', {}, 'Eerdere trainingen'), ...all.slice(0, 60).map(w => h('button', { type: 'button', className: 'item', onclick: () => workout(w) }, h('span', {}, h('b', {}, w.name || 'Training'), h('small', {}, `${dayName(w.day)} · ${w.ex.map(e => e.name).join(', ')}`)), h('span', { className: 'kc' }, (n => `${n} ${n === 1 ? 'set' : 'sets'}`)(w.ex.reduce((a, e) => a + done(e).length, 0)))))),
      h('section', { className: 'card' }, h('h3', {}, 'Records'), ...names.map(n => h('div', { className: 'item' }, h('span', {}, n), h('span', { className: 'kc' }, setText(exHistory(all, n).best)))))]
      : [h('p', { className: 'empty' }, 'Log hier je oefeningen, gewichten en herhalingen. De app onthoudt wat je de vorige keer deed en wat je record is.')]));
}
function startWorkout(from) {
  const w = { id: uid(), at: Date.now(), day: dayKey(new Date()), name: from?.name || '', ex: (from?.ex || []).map(e => ({ name: e.name, sets: e.sets.map(() => ({ kg: null, reps: null })) })) };
  (data.workouts ||= []).push(w); workout(w);
}
function workout(w) {
  const box = h('div'), names = [...new Set((data.workouts || []).flatMap(x => x.ex.map(e => e.name)))];
  const inp = (s, k, ph, label) => { const i = h('input', { inputMode: 'decimal', value: s[k] === null || s[k] === undefined ? '' : String(s[k]).replace('.', ','), placeholder: ph ?? '' }); i.setAttribute('aria-label', label); return i; };
  const show = () => box.replaceChildren(...w.ex.map((ex, xi) => {
    const { last, best } = exHistory(data.workouts, ex.name, w.at), rec = h('p', { className: 'rec', role: 'status' });
    const check = () => { const top = done(ex).find(s => best && better(s, best)); rec.textContent = top ? `Nieuw record: ${setText(done(ex).reduce((a, s) => better(s, a) ? s : a, null))}` : ''; };
    const el = h('section', { className: 'card ex' }, h('div', { className: 'row' }, h('h3', {}, ex.name), btn('Weg', () => { w.ex.splice(xi, 1); save(false); show(); toast(`${ex.name} verwijderd`, 'Terugzetten', () => { w.ex.splice(xi, 0, ex); save(false); show(); }); }, 'txt')),
      h('p', { className: 'note' }, last ? `Vorige keer: ${last.map(setText).join(', ')}. Record: ${setText(best)}.` : 'Eerste keer dat je deze oefening logt.'),
      ...ex.sets.map((s, i) => {
        const p = last?.[i] || last?.[last.length - 1], kg = inp(s, 'kg', p?.kg ? fmt(p.kg, 2) : '', `Set ${i + 1}, gewicht in kilo`), reps = inp(s, 'reps', p ? fmt(p.reps) : '', `Set ${i + 1}, herhalingen`), x = btn('×', () => { ex.sets.splice(i, 1); save(false); show(); }, 'ic'); x.setAttribute('aria-label', `Set ${i + 1} verwijderen`);
        const up = () => { s.kg = num(kg.value); s.reps = num(reps.value); save(false); check(); }; kg.oninput = up; reps.oninput = up;
        return h('div', { className: 'set' }, h('span', {}, String(i + 1)), kg, h('span', {}, 'kg ×'), reps, x);
      }), rec, btn('Set toevoegen', () => { const p = ex.sets[ex.sets.length - 1]; ex.sets.push({ kg: p?.kg ?? null, reps: p?.reps ?? null }); save(false); show(); }));
    check(); return el;
  }));
  const add = field('Oefening toevoegen', 'xn', '', { placeholder: 'Bijvoorbeeld squat' }); add.querySelector('input').setAttribute('list', 'xl');
  const push = () => { const n = $('xn').value.trim(); if (!n) return $('xn').focus(); w.ex.push({ name: n, sets: [{ kg: null, reps: null }] }); $('xn').value = ''; save(false); show(); };
  add.querySelector('input').onkeydown = e => { if (e.key === 'Enter') push(); };
  const name = field('Naam van de training', 'wn', w.name, { placeholder: 'Bijvoorbeeld benen' }); name.querySelector('input').oninput = e => { w.name = e.target.value.trim(); save(false); };
  const plus = btn('Voeg toe', push); plus.style.alignSelf = 'end'; add.style.flex = 1;
  const old = data.workouts.some(x => x === w) && w.ex.some(e => done(e).length);
  open(old ? dayName(w.day) : 'Training', name, box, h('div', { className: 'row' }, add, plus), h('datalist', { id: 'xl' }, ...names.map(n => h('option', { value: n }))),
    h('div', { className: 'acts' }, btn('Klaar', shut, 'pri'), ...(old ? [btn('Opnieuw doen', () => startWorkout(w)), btn('Verwijderen', () => { const l = data.workouts; data.workouts = l.filter(x => x !== w); save(); shut(); toast('Training verwijderd', 'Terugzetten', () => { data.workouts = l; save(); }); })] : [])));
  show();
  // Lege sets en lege trainingen niet bewaren.
  onShut = () => { w.ex.forEach(e => e.sets = done(e)); w.ex = w.ex.filter(e => e.sets.length); if (!w.ex.length) data.workouts = data.workouts.filter(x => x !== w); save(); };
}

// ---------- voortgang ----------
let range = 90, chartRO = null;
const dateField = id => { const l = field('Datum', id, dayKey(new Date()), { type: 'date' }); l.querySelector('input').max = dayKey(new Date()); return l; };
const shortDate = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' }); };
const dnum = k => { const [y, m, d] = k.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
function lineChart(pts) {
  const box = h('div', { className: 'chart' }), tip = h('div', { className: 'tip' });
  const render = () => {
    const W = box.clientWidth; if (!W) return; const H = 200, L = 40, R = 14, T = 26, B = 44;
    const v = pts.map(p => p[1]), x0 = dnum(pts[0][0]), x1 = dnum(pts[pts.length - 1][0]);
    const step = [.5, 1, 2, 5, 10, 20, 50].find(s => (Math.max(...v) - Math.min(...v)) / s <= 3) || 100, lo = Math.floor(Math.min(...v) / step) * step, hi = Math.max(lo + step, Math.ceil(Math.max(...v) / step) * step);
    const X = k => x1 === x0 ? (L + W - R) / 2 : L + (dnum(k) - x0) / (x1 - x0) * (W - L - R), Y = n => T + (hi - n) / (hi - lo) * (H - T - B), P = pts.map(p => [X(p[0]), Y(p[1])]);
    const g = svg('svg', { width: W, height: H, role: 'img', 'aria-label': `Gewicht van ${fmt(v[0], 1)} naar ${fmt(v[v.length - 1], 1)} kilo` });
    const text = (x, y, a, t, c = '') => g.append(svg('text', { x, y, 'text-anchor': a, class: c }, t));
    for (let n = lo; n <= hi + 1e-9; n += step) { g.append(svg('line', { x1: L, x2: W - R, y1: Y(n), y2: Y(n), class: 'grid' })); text(L - 8, Y(n) + 4, 'end', fmt(n, 1)); }
    g.append(svg('path', { d: 'M' + P.map(p => p.join(' ')).join('L'), class: 'line' }));
    const [ex, ey] = P[P.length - 1]; g.append(svg('circle', { cx: ex, cy: ey, r: 5, class: 'dot' })); text(Math.min(ex + 6, W - 2), P.length > 1 && P[P.length - 2][1] < ey ? ey + 21 : ey - 12, 'end', `${fmt(v[v.length - 1], 1)} kg`, 'endl');
    if (x1 === x0) text(ex, H - 6, 'middle', shortDate(pts[0][0])); else { text(L, H - 6, 'start', shortDate(pts[0][0])); text(W - R, H - 6, 'end', shortDate(pts[pts.length - 1][0])); }
    const cross = svg('line', { y1: T, y2: H - B, class: 'cross', visibility: 'hidden' }), mark = svg('circle', { r: 5, class: 'dot', visibility: 'hidden' }); g.append(cross, mark);
    const move = e => {
      const mx = e.clientX - g.getBoundingClientRect().left, i = P.reduce((b, p, k) => Math.abs(p[0] - mx) < Math.abs(P[b][0] - mx) ? k : b, 0);
      cross.setAttribute('x1', P[i][0]); cross.setAttribute('x2', P[i][0]); mark.setAttribute('cx', P[i][0]); mark.setAttribute('cy', P[i][1]);
      for (const o of [cross, mark]) o.setAttribute('visibility', 'visible');
      tip.textContent = `${shortDate(pts[i][0])}: ${fmt(pts[i][1], 1)} kg`; tip.style.display = 'block'; tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, P[i][0] - tip.offsetWidth / 2)) + 'px';
    };
    const out = () => { tip.style.display = 'none'; for (const o of [cross, mark]) o.setAttribute('visibility', 'hidden'); };
    g.addEventListener('pointerdown', move); g.addEventListener('pointermove', move); g.addEventListener('pointerleave', out);
    box.replaceChildren(g, tip); out();
  };
  chartRO?.disconnect(); chartRO = new ResizeObserver(render); chartRO.observe(box); return box;
}
// ---------- kcal-calculator ----------
const ACT = [[1.2, 'Weinig, geen sport'], [1.375, 'Sport 1 tot 3 dagen per week'], [1.55, 'Sport 3 tot 5 dagen per week'], [1.725, 'Sport 6 of 7 dagen per week'], [1.9, 'Zwaar werk of topsport']];
const AIM = [['af', 'Rustig afvallen'], ['blijf', 'Op gewicht blijven'], ['aan', 'Rustig aankomen']];
const lastWeight = () => { const W = data.weight || {}; return W[Object.keys(W).sort().pop()]; };
const profileNeeds = (p, kg) => needs({ ...p, kg, age: new Date().getFullYear() - p.born });
function drawCalc() {
  const p = data.profile, g = data.goals.kcal, kg = lastWeight(), now = p && kg ? profileNeeds(p, kg) : null, moved = now && p.kcal === g && Math.abs(now.kcal - g) >= 50;
  $('calc').replaceChildren(h('div', { className: 'row' }, h('h3', {}, 'Kcal-calculator', h('small', {}, `Je dagdoel is nu ${fmt(g)} kcal`)), btn('Berekenen', () => calcForm(), 'pri')),
    h('p', { className: 'note' }, moved ? `Met je laatste gewicht kom je uit op ${fmt(now.kcal)} kcal per dag. Tik op Berekenen om dat te bekijken.` : 'Schat hoeveel kcal en eiwit je per dag nodig hebt.'));
}
function calcForm(start) {
  const p = data.profile || {}, year = new Date().getFullYear(), pickOne = (label, id, opts, v) => { const s = h('select', { id }, ...opts.map(([k, t]) => h('option', { value: k }, t))); s.value = v; return h('label', {}, label, s); };
  const form = h('div', {}, h('div', { className: 'g2' }, pickOne('Geslacht', 'cs', [['', 'Kies'], ['man', 'Man'], ['vrouw', 'Vrouw']], p.sex || ''), numField('Geboortejaar', 'cb', p.born), numField('Lengte (cm)', 'cl', p.cm), numField('Gewicht (kg)', 'cw', lastWeight())),
    pickOne('Hoeveel beweeg je?', 'ca', ACT, p.act || 1.375), pickOne('Wat is je doel?', 'cg', AIM, p.goal || 'blijf'), h('label', { className: 'check' }, h('input', { type: 'checkbox', id: 'ck', checked: !!p.strength }), 'Ik doe aan krachttraining'));
  const out = h('div'); out.setAttribute('aria-live', 'polite');
  const read = () => {
    const v = { sex: $('cs').value, born: num($('cb').value), cm: num($('cl').value), act: Number($('ca').value), goal: $('cg').value, strength: $('ck').checked }, kg = num($('cw').value);
    if (!v.sex) return { id: 'cs', msg: 'Kies man of vrouw.' };
    if (!Number.isInteger(v.born) || v.born < year - 100 || v.born > year) return { id: 'cb', msg: 'Vul je geboortejaar in, bijvoorbeeld 1995.' };
    if (year - v.born < 18) return { id: 'cb', msg: 'Deze berekening klopt alleen voor volwassenen.' };
    if (!v.cm || v.cm < 120 || v.cm > 230) return { id: 'cl', msg: 'Vul je lengte in centimeters in, bijvoorbeeld 178.' };
    if (!kg || kg < 30 || kg > 300) return { id: 'cw', msg: 'Vul je gewicht in kilo in.' };
    return { v, kg, n: profileNeeds(v, kg) };
  };
  const calc = () => {
    const x = read(); if (x.msg) return out.replaceChildren(h('p', { className: 'note' }, x.msg)); const { n, v } = x;
    out.replaceChildren(h('div', { className: 'res' }, h('div', {}, h('b', {}, fmt(n.kcal)), ' kcal per dag'), h('div', {}, `Eiwit ${fmt(n.p)} g · Koolhydraten ${fmt(n.c)} g · Vet ${fmt(n.f)} g`)),
      h('p', { className: 'note' }, `Je verbruikt naar schatting ${fmt(n.use)} kcal per dag, waarvan ${fmt(n.rest)} in rust.${Math.abs(n.week) >= .05 ? ` Met dit doel ga je ongeveer ${fmt(Math.abs(n.week), 1)} kg per week ${n.week < 0 ? 'omlaag' : 'omhoog'}.` : ''}`),
      ...[n.thin && h('p', { className: 'warn' }, `Je gewicht is laag voor je lengte.${v.goal === 'af' ? ' Daarom rekent de app niet met afvallen.' : ''} Overleg met je huisarts of een diëtist.`), n.floored && h('p', { className: 'note' }, 'De uitkomst is opgehoogd, omdat minder eten dan dit niet verstandig is zonder begeleiding.')].filter(Boolean),
      btn('Gebruik als dagdoel', () => {
        const x = read(); if (x.msg) { $(x.id).focus(); return toast(x.msg); }
        const old = { goals: data.goals, profile: data.profile, weight: data.weight }, today = dayKey(new Date());
        data.goals = { ...data.goals, kcal: x.n.kcal, p: x.n.p, c: x.n.c, f: x.n.f, addBurn: false }; data.profile = { ...x.v, kcal: x.n.kcal };
        if (x.kg !== lastWeight()) data.weight = { ...data.weight, [today]: x.kg };
        save(); shut(); toast(`Je dagdoel is nu ${fmt(x.n.kcal)} kcal`, 'Ongedaan', () => { for (const k in old) if (old[k] === undefined) delete data[k]; else data[k] = old[k]; save(); });
      }, 'pri wide'),
      h('p', { className: 'note' }, `Dit vervangt je huidige doelen.${data.goals.addBurn ? ' Verbrande kcal optellen gaat uit, want je sport zit al in deze berekening.' : ' Je sport zit al in deze berekening, dus verbrande kcal worden niet nog eens opgeteld.'} Een nieuw gewicht komt ook in je gewichtsverloop.`));
  };
  form.oninput = calc; // geen onchange: die ververst de knop precies terwijl je erop tikt
  open(start === true ? 'Welkom' : 'Kcal-calculator', ...(start === true ? [h('p', {}, 'Vul je gegevens in, dan rekent de app uit hoeveel je per dag nodig hebt. Je kunt dit later altijd aanpassen.'), h('div', { className: 'acts' }, btn('Overslaan', shut), btn('Ik heb een back-up', () => $('settings').onclick()))] : []), form, out, h('details', {}, h('summary', {}, 'Hoe wordt dit berekend?'), h('ol', {}, ...[
    'Je verbruik in rust: 10 × gewicht + 6,25 × lengte − 5 × leeftijd, en dan + 5 voor een man of − 161 voor een vrouw. Dit is de formule van Mifflin-St Jeor. Die kent alleen man en vrouw.',
    'Dat getal gaat maal een factor voor beweging, van 1,2 (weinig) tot 1,9 (zwaar werk of topsport).',
    'Bij afvallen gaat er 15% af, met hooguit 500 kcal. Bij aankomen komt er 10% bij, met hooguit 300 kcal.',
    'De uitkomst komt nooit onder je verbruik in rust, en nooit onder 1.200 kcal voor een vrouw of 1.500 kcal voor een man.',
    'Eiwit is 1,6 gram per kilo bij krachttraining, 1,2 bij afvallen en anders 0,83. Vet is 30% van je kcal en de rest is koolhydraten.'].map(t => h('li', {}, t)))),
    h('p', { className: 'note' }, 'Dit is een schatting. Kijk na een paar weken naar je gewicht en pas je doel zo nodig aan. Ben je zwanger, geef je borstvoeding, heb je een eetstoornis (gehad) of een ziekte, gebruik dit dan niet zonder je huisarts of diëtist.')); calc();
}
// ---------- weekoverzicht ----------
let weekFrom = null;
function drawWeek() {
  const today = dayKey(new Date()), cur = monday(today), from = weekFrom ||= cur, w = weekStats(data, from, today), goal = data.goals.kcal, max = Math.max(goal * 1.15, ...w.days.map(d => d.kcal)), first = Object.keys(data.log).filter(k => data.log[k].length).sort()[0];
  const nav = (t, label, to, off) => { const b = btn(t, () => { weekFrom = to; drawWeek(); }, 'nav'); b.setAttribute('aria-label', label); b.disabled = off; return b; };
  const bars = w.days.map(d => { const i = h('i'); i.style.height = d.kcal / max * 100 + '%'; const [y, m, dd] = d.day.split('-').map(Number), b = h('button', { type: 'button', className: d.day === today ? 'on' : '', disabled: d.day > today, onclick: () => { tab = 'dagboek'; day = d.day; draw(); scrollTo(0, 0); } }, h('span', { className: 'col' }, i), h('span', {}, new Date(y, m - 1, dd).toLocaleDateString('nl-NL', { weekday: 'short' })), h('small', {}, d.n ? fmt(d.kcal) : '–')); b.setAttribute('aria-label', `${dayName(d.day)}, ${d.n ? fmt(d.kcal) + ' kcal' : 'niets ingevuld'}`); return b; });
  const line = h('span', { className: 'goal' }); line.style.setProperty('--at', goal / max);
  const stat = (v, t, sub) => h('div', {}, h('small', {}, t), h('b', {}, v), h('small', {}, sub)), dk = w.kg && w.kgBefore ? w.kg - w.kgBefore : null;
  $('weekly').replaceChildren(h('div', { className: 'row' }, h('h3', {}, 'Weekoverzicht', h('small', {}, from === cur ? 'Deze week' : `${shortDate(from)} t/m ${shortDate(addDays(from, 6))}`)), nav('‹', 'Vorige week', addDays(from, -7), !first || from <= first), nav('›', 'Volgende week', addDays(from, 7), from >= cur)),
    h('div', { className: 'week kcal' }, ...bars, line), h('p', { className: 'note' }, `De streep is je dagdoel van ${fmt(goal)} kcal. Tik op een dag om die te openen.`),
    h('div', { className: 'three stats' }, stat(w.kcal === null ? '–' : fmt(w.kcal), 'Kcal per dag', `doel ${fmt(goal)}`), stat(w.p === null ? '–' : `${fmt(w.p)} g`, 'Eiwit per dag', `doel ${fmt(macroGoal('p'))} g`), stat(w.kg ? `${fmt(w.kg, 1)} kg` : '–', 'Gewicht', dk === null ? 'gemiddeld' : Math.abs(dk) < .05 ? 'gelijk aan vorige week' : `${dk > 0 ? '+' : '−'}${fmt(Math.abs(dk), 1)} kg sinds vorige week`)),
    h('p', { className: 'note' }, w.count ? `Gemiddeld over ${w.count} ingevulde ${w.count === 1 ? 'dag' : 'dagen'}${from === cur ? ', vandaag telt nog niet mee' : ''}.` : from === cur ? 'Het gemiddelde verschijnt zodra er een hele dag is ingevuld.' : 'In deze week is niets ingevuld.'));
}
function drawProgress() {
  drawCalc(); drawWeek();
  const today = dayKey(new Date()), W = data.weight || {}, all = Object.keys(W).sort().map(k => [k, W[k]]), from = range ? addDays(today, -range) : '', pts = all.filter(p => p[0] >= from);
  const diff = pts.length > 1 ? pts[pts.length - 1][1] - pts[0][1] : null;
  $('weight').replaceChildren(h('div', { className: 'row' }, h('h3', {}, 'Gewicht'), btn('Invullen', weightForm, 'pri')),
    ...(all.length ? [h('div', { className: 'chips' }, ...[[30, '30 dagen'], [90, '90 dagen'], [0, 'Alles']].map(([n, t]) => { const b = btn(t, () => { range = n; draw(); }); b.setAttribute('aria-pressed', range === n); return b; })),
      pts.length ? lineChart(pts) : h('p', { className: 'empty' }, 'Geen metingen in deze periode.'),
      diff === null ? null : h('p', { className: 'note' }, Math.abs(diff) < .05 ? 'Gelijk gebleven in deze periode.' : `${fmt(Math.abs(diff), 1)} kg ${diff < 0 ? 'lichter' : 'zwaarder'} dan aan het begin van deze periode.`),
      h('details', {}, h('summary', {}, 'Alle metingen'), ...[...all].reverse().map(([k, v]) => h('div', { className: 'item' }, h('span', {}, dayName(k)), h('span', { className: 'kc' }, `${fmt(v, 1)} kg`), btn('Wis', () => { delete data.weight[k]; save(); toast('Meting gewist', 'Terugzetten', () => { (data.weight ||= {})[k] = v; save(); }); }, 'txt'))))].filter(Boolean)
      : [h('p', { className: 'empty' }, 'Vul je gewicht in om je verloop te zien.')]));
  const S = data.steps || {}, goal = data.goals.steps || 8000, n = S[today] || 0, days = [...Array(7)].map((_, i) => addDays(today, i - 6)), max = Math.max(goal, ...days.map(d => S[d] || 0)), i = h('i');
  i.style.width = Math.min(100, n / goal * 100) + '%';
  $('steps').replaceChildren(h('div', { className: 'row' }, h('h3', {}, 'Stappen', h('small', {}, `${fmt(n)} van ${fmt(goal)} vandaag`)), btn('Invullen', stepsForm, 'pri')), h('div', { className: 'bar soft' }, i),
    h('div', { className: 'week' }, ...days.map(d => { const b = h('i'); b.style.height = (S[d] || 0) / max * 100 + '%'; const [y, m, dd] = d.split('-').map(Number); const e = h('button', { type: 'button', className: d === today ? 'on' : '', onclick: () => stepsForm(d) }, h('span', { className: 'col' }, b), h('span', {}, new Date(y, m - 1, dd).toLocaleDateString('nl-NL', { weekday: 'short' }))); e.setAttribute('aria-label', `${dayName(d)}, ${fmt(S[d] || 0)} stappen`); return e; })));
  drawPhotos();
}
function weightForm() {
  const all = Object.keys(data.weight || {}).sort(), last = data.weight?.[all[all.length - 1]];
  open('Gewicht', h('div', { className: 'g2' }, numField('Gewicht (kg)', 'kg', last), dateField('wd')), h('div', { className: 'acts' }, btn('Opslaan', () => {
    const v = num($('kg').value), d = $('wd').value; if (!v || v < 20 || v > 400) { $('kg').focus(); return toast('Vul een gewicht in kilo in.'); }
    if (!d || d > dayKey(new Date())) { $('wd').focus(); return toast('Kies vandaag of een eerdere datum.'); }
    (data.weight ||= {})[d] = v; save(); shut();
  }, 'pri')));
}
function stepsForm(d) {
  const f = numField('Aantal stappen', 'st', typeof d === 'string' ? data.steps?.[d] : data.steps?.[dayKey(new Date())]), date = dateField('sd'); f.querySelector('input').inputMode = 'numeric'; if (typeof d === 'string') date.querySelector('input').value = d;
  const steps = ['Open de app Opdrachten op je iPhone en maak een nieuwe opdracht.', 'Voeg de actie toe die gezondheidsmetingen zoekt. Kies als type Stappen en als begindatum vandaag.', 'Voeg de actie toe die statistieken berekent en kies Som.', 'Voeg de actie toe die iets naar het klembord kopieert.', 'Voer de opdracht uit, open Kcal Tracker en tik hier op Plakken.'];
  open('Stappen', h('div', { className: 'g2' }, f, date), h('div', { className: 'acts' }, btn('Opslaan', () => {
    const v = parseSteps($('st').value), k = $('sd').value; if (v === null) { $('st').focus(); return toast('Vul een aantal stappen in.'); }
    if (!k || k > dayKey(new Date())) { $('sd').focus(); return toast('Kies vandaag of een eerdere datum.'); }
    (data.steps ||= {})[k] = v; save(); shut();
  }, 'pri'), btn('Plakken', async () => {
    try { const v = parseSteps(await navigator.clipboard.readText()); if (v === null) return toast('Er staat geen aantal stappen op je klembord.'); $('st').value = v; toast('Geplakt. Tik op Opslaan.'); } catch { toast('Plakken mag niet. Vul het aantal zelf in.'); }
  })), h('details', {}, h('summary', {}, 'Stappen uit Gezondheid halen'), h('p', { className: 'note' }, 'Een webapp mag Apple Gezondheid niet zelf uitlezen. Met een eigen opdracht hoef je het aantal niet over te typen:'), h('ol', {}, ...steps.map(s => h('li', {}, s))), h('p', { className: 'note' }, 'De namen van de acties kunnen per iOS-versie iets anders zijn. Draag je ook een Apple Watch, dan kan de som hoger uitvallen dan in Gezondheid.')));
}

// ---------- foto's, in een aparte opslag op dit toestel ----------
let dbp = null;
const db = () => dbp ||= new Promise((ok, no) => { const r = indexedDB.open('kcal-tracker-fotos', 1); r.onupgradeneeded = () => r.result.createObjectStore('f', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => { dbp = null; no(r.error); }; });
const tx = async (mode, fn) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction('f', mode), r = fn(t.objectStore('f')); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); }); };
const allPhotos = async () => (await tx('readonly', s => s.getAll())).sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : a.at - b.at);
let urls = [], cmp = [null, null];
async function drawPhotos() {
  let l; try { l = await allPhotos(); } catch { return $('photos').replaceChildren(h('h3', {}, "Voor/na-foto's"), h('p', { className: 'empty' }, "Foto's opslaan werkt niet in deze browser.")); }
  if (tab !== 'voortgang') return;
  urls.forEach(u => URL.revokeObjectURL(u)); urls = [];
  const src = p => { const u = URL.createObjectURL(new Blob([p.buf], { type: p.type })); urls.push(u); return u; };
  const f = h('input', { type: 'file', accept: 'image/*', id: 'pf', className: 'hide' }); f.onchange = () => f.files[0] && addPhoto(f.files[0]);
  const pair = [l.find(p => p.id === cmp[0]) || l[0], l.find(p => p.id === cmp[1]) || l[l.length - 1]];
  const side = i => { const s = h('select', {}, ...l.map(p => h('option', { value: p.id }, shortDate(p.day) + ' ' + p.day.slice(0, 4)))); s.value = pair[i].id; s.setAttribute('aria-label', i ? 'Foto rechts' : 'Foto links'); s.onchange = () => { cmp[i] = s.value; drawPhotos(); }; return h('div', {}, h('img', { src: src(pair[i]), alt: `Foto van ${shortDate(pair[i].day)}` }), s); };
  $('photos').replaceChildren(h('div', { className: 'row' }, h('h3', {}, "Voor/na-foto's"), btn('Toevoegen', () => f.click(), 'pri'), f),
    ...(l.length > 1 ? [h('div', { className: 'cmp' }, side(0), side(1))] : []),
    ...(l.length ? [h('div', { className: 'thumbs' }, ...[...l].reverse().map(p => { const b = h('button', { type: 'button', onclick: () => photo(p) }, h('img', { src: src(p), alt: '' }), h('span', {}, shortDate(p.day))); b.setAttribute('aria-label', `Foto van ${dayName(p.day)} openen`); return b; }))] : []),
    h('p', { className: 'note' }, "Je foto's blijven op dit toestel en worden nergens naartoe gestuurd."));
}
async function addPhoto(file) {
  try {
    const img = await createImageBitmap(file), k = Math.min(1, 1400 / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .85)), p = { id: uid(), at: Date.now(), day: dayKey(new Date()), type: 'image/jpeg', buf: await b.arrayBuffer() };
    await tx('readwrite', s => s.put(p)); navigator.storage?.persist?.(); cmp = [null, null]; photo(p, true); drawPhotos();
  } catch { toast('Deze foto kan niet worden opgeslagen.'); }
}
function photo(p, fresh) {
  const u = URL.createObjectURL(new Blob([p.buf], { type: p.type })), d = dateField('pd'); d.querySelector('input').value = p.day;
  open(fresh ? 'Foto toegevoegd' : dayName(p.day), h('img', { src: u, alt: 'Je foto', className: 'full' }), d, h('div', { className: 'acts' }, btn('Opslaan', async () => { const v = $('pd').value; if (!v || v > dayKey(new Date())) return toast('Kies vandaag of een eerdere datum.'); p.day = v; await tx('readwrite', s => s.put(p)); shut(); drawPhotos(); }, 'pri'),
    btn('Verwijderen', async () => { await tx('readwrite', s => s.delete(p.id)); shut(); drawPhotos(); toast('Foto verwijderd', 'Terugzetten', async () => { await tx('readwrite', s => s.put(p)); drawPhotos(); }); })));
  onShut = () => URL.revokeObjectURL(u);
}

// ---------- back-up ----------
const toB64 = buf => { const a = new Uint8Array(buf); let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode(...a.subarray(i, i + 32768)); return btoa(s); };
const fromB64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0)).buffer;
async function backup() {
  let photos = [], lost = false; try { photos = (await allPhotos()).map(({ buf, ...p }) => ({ ...p, b64: toB64(buf) })); } catch { lost = true; }
  const now = Date.now(), made = () => { data.backupAt = now; delete data.backupLater; save(); };
  const file = new File([JSON.stringify({ ...data, backupAt: now, photos })], `kcal-tracker-${dayKey(new Date())}.json`, { type: 'application/json' });
  const download = () => { const u = URL.createObjectURL(file); h('a', { href: u, download: file.name }).click(); setTimeout(() => URL.revokeObjectURL(u), 10000); made(); };
  const give = async () => {
    if (!(matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] }))) return download();
    try { await navigator.share({ files: [file] }); made(); } catch (e) { if (e.name === 'NotAllowedError') toast('Je back-up is klaar.', 'Bewaren', give); else if (e.name !== 'AbortError') download(); }
  };
  await give(); if (lost) toast("Let op: je foto's zitten niet in deze back-up.");
}
async function restore(file) {
  let d, photos;
  try { ({ photos = [], ...d } = JSON.parse(await file.text())); if (!validBackup(d) || !(d.goals.kcal > 0) || !Array.isArray(photos)) throw 0; } catch { return toast('Dit is geen geldige back-up.'); }
  const old = data; data = d; save(); shut(); let bad = 0;
  for (const p of photos) try { if (!/^\d{4}-\d\d-\d\d$/.test(p.day)) throw 0; const rec = { id: String(p.id), at: Number(p.at) || 0, day: p.day, type: 'image/jpeg', buf: fromB64(p.b64) }; await tx('readwrite', s => s.put(rec)); } catch { bad++; }
  draw(); toast(bad ? `Back-up teruggezet, maar ${bad} foto's niet` : 'Back-up teruggezet', 'Ongedaan maken', () => { data = old; save(); });
}

// ---------- instellingen ----------
$('settings').onclick = () => {
  const imp = h('input', { type: 'file', accept: '.json,application/json', id: 'imp' }); imp.onchange = () => imp.files[0] && restore(imp.files[0]);
  const g = data.goals;
  open('Instellingen', h('div', { className: 'g2' }, numField('Dagdoel (kcal)', 'gk', g.kcal), numField('Eiwit (g)', 'gp', g.p), numField('Koolhydraten (g)', 'gc', g.c), numField('Vet (g)', 'gf', g.f), numField('Vezels (g)', 'gv', macroGoal('v')), numField('Stappen per dag', 'gs', g.steps || 8000)),
    h('label', { className: 'check' }, h('input', { type: 'checkbox', id: 'gb', checked: !!g.addBurn }), 'Tel verbrande kcal op bij mijn dagdoel'), data.profile ? h('p', { className: 'note' }, 'Komt je dagdoel uit de calculator? Laat dit dan uit, want je sport zit daar al in.') : '',
    h('p', { className: 'note' }, 'Laat je eiwit, koolhydraten en vet leeg, dan rekent de app met 20%, 50% en 30% van je dagdoel. Voor vezels is het advies van het Voedingscentrum minstens 25 g voor vrouwen en 30 g voor mannen.'),
    h('div', { className: 'acts' }, btn('Opslaan', () => {
      const kcal = num($('gk').value); if (!kcal) { $('gk').focus(); return toast('Vul een dagdoel in.'); }
      data.goals = { kcal, p: num($('gp').value) || null, c: num($('gc').value) || null, f: num($('gf').value) || null, v: num($('gv').value) === macroGoal('v') && !g.v ? null : num($('gv').value) || null, steps: parseSteps($('gs').value) || 8000, addBurn: $('gb').checked }; save(); shut();
    }, 'pri')),
    h('h3', { style: 'margin-top:28px' }, 'Back-up'), h('p', { className: 'note' }, 'Alles staat alleen op dit apparaat, ook je foto\'s. Verwijder je de app of de browsergegevens, dan is het weg. Een back-up bevat alles, dus bewaar hem op een privéplek. Alleen de gescande barcode gaat naar Open Food Facts.'),
    h('p', { className: 'note' }, data.backupAt ? `Laatste back-up: ${dayName(dayKey(new Date(data.backupAt))).toLowerCase()}. De app herinnert je er elke twee weken aan.` : 'Je hebt nog geen back-up gemaakt.'), btn('Back-up bewaren', backup), h('label', {}, 'Back-up terugzetten', imp), h('h3', {}, 'Slimmer door gebruik'), h('p', { className: 'note' }, 'De app leert van je dagboek wat je bij welke maaltijd eet en hoeveel. Dat gebeurt alleen op dit apparaat.'), h('h3', {}, 'Bronnen'), h('p', { className: 'note' }, 'Merkproducten bevatten gegevens van ', link('https://nl.openfoodfacts.org', 'Open Food Facts'), ', beschikbaar onder de ', link('https://opendatacommons.org/licenses/odbl/1-0/', 'Open Database License'), '. Basisproducten komen uit ', link('https://fdc.nal.usda.gov', 'USDA FoodData Central'), '.'));
};

// Na middernacht weer op de juiste dag beginnen.
for (const t of TABS) $('t-' + t).onclick = () => { tab = t; draw(); scrollTo(0, 0); };
let seen = dayKey(new Date());
document.addEventListener('visibilitychange', () => { const n = dayKey(new Date()); if (!document.hidden && n !== seen) { if (day === seen && !$('dlg').open) day = n; seen = n; draw(); } });
// ---------- oudere producten aanvullen ----------
// Producten van voor deze versie missen verzadigd vet, suikers en zout. Die worden één keer opgezocht; wat dan onbekend blijft, krijgt null.
async function fillOld() {
  const all = () => [...Object.values(data.log).flat().map(e => e.prod), ...Object.values(data.products), ...(data.meals || []).flatMap(m => m.items.map(i => i.prod))];
  const codes = new Set(all().filter(lacks).map(p => p.code)); if (!codes.size) return;
  const src = new Map([...FOODS, ...RECIPES.map(recProd)].map(p => [p.code, p])); let c = null, n = 0;
  if ([...codes].some(k => /^\d+$/.test(k))) try { c = await loadCat(); for (const r of c.rows) { const k = r.slice(0, r.indexOf('\t')); if (codes.has(k)) src.set(k, catProd(r)); } } catch {}
  for (const k of codes) {
    if (/^\d+$/.test(k) && !src.has(k)) { if (n++ >= 8) continue; if (n > 1) await new Promise(ok => setTimeout(ok, 5000)); try { const r = await lookup(k); src.set(k, r.product || null); } catch { continue; } }
    const s = src.get(k) || null, fix = p => p && p.code === k && lacks(p) ? enrich(p, s) : p;
    for (const l of Object.values(data.log)) for (const e of l) if (e.prod.code === k && lacks(e.prod)) { e.prod = fix(e.prod); const x = portion(e.prod, e.amount); for (const q of ['v', 'sf', 'su', 'z']) e[q] ??= x[q]; }
    if (data.products[k]) data.products[k] = fix(data.products[k]);
    for (const m of data.meals || []) for (const i of m.items) i.prod = fix(i.prod);
  }
  save(!$('dlg').open);
}
draw();
// Alleen als er op dit toestel nog nooit iets is opgeslagen.
if (!broken && localStorage.getItem(KEY) === null) { calcForm(true); onShut = () => { data.started = true; save(); }; }
if (!broken) setTimeout(() => fillOld().catch(() => {}), 1500);
if (broken) toast('Je opgeslagen gegevens zijn onleesbaar. Zet een back-up terug via Instellingen.');
navigator.storage?.persist?.().catch(() => {}); // vraag de browser om de gegevens niet zelf op te ruimen
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
