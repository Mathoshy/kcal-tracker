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
const macroGoal = k => data.goals[k] ?? Math.round(data.goals.kcal * { p: .2 / 4, c: .5 / 4, f: .3 / 9 }[k]);
let day = dayKey(new Date()), stopCam = null, tab = 'dagboek', onShut = null;
const CORE = ['code', 'src', 'name', 'brand', 'unit', 'per', 'serving', 'pack', 'kcal', 'p', 'c', 'f'];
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
function toast(text, action, fn) {
  $('toast').replaceChildren(h('span', {}, text), ...(action ? [btn(action, () => { $('toast').className = ''; fn(); })] : []));
  const t = $('toast');
  // Als popover komt de melding ook boven een open venster te staan.
  try { t.setAttribute('popover', 'manual'); if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); } catch {}
  t.className = 'on'; clearTimeout(tt); tt = setTimeout(() => t.className = '', 6000);
}
function open(title, ...kids) {
  stopCam?.(); const f = onShut; onShut = null; f?.(); $('dlgTitle').textContent = title; $('body').replaceChildren(...kids);
  if (!$('dlg').open) $('dlg').showModal();
  $('dlg').scrollTop = 0;
}
const shut = () => $('dlg').close();
$('dlg').addEventListener('close', () => { stopCam?.(); $('body').replaceChildren(); const f = onShut; onShut = null; f?.(); });
$('close').onclick = shut;

// ---------- dagoverzicht ----------
const dayName = k => {
  const t = dayKey(new Date());
  if (k === t) return 'Vandaag'; if (k === addDays(t, -1)) return 'Gisteren';
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'long' });
};
function draw() {
  for (const t of TABS) { $('p-' + t).hidden = t !== tab; $('t-' + t).setAttribute('aria-current', t === tab ? 'page' : 'false'); }
  if (tab === 'recepten') return drawRecipes(); if (tab === 'training') return drawTraining(); if (tab === 'voortgang') return drawProgress();
  const list = data.log[day] || [], t = total(list), goal = data.goals.kcal, left = Math.round(goal - t.kcal);
  $('day').textContent = dayName(day); $('next').disabled = day >= dayKey(new Date()); $('next').style.opacity = $('next').disabled ? .25 : 1;
  $('left').textContent = fmt(Math.abs(left)); $('leftLabel').textContent = left < 0 ? 'kcal te veel' : 'kcal over';
  $('eaten').textContent = fmt(t.kcal); $('goal').textContent = fmt(goal);
  $('ring').setAttribute('stroke-dasharray', `${Math.min(100, t.kcal / goal * 100)} 100`); $('ring').style.opacity = t.kcal ? 1 : 0;
  $('ringWrap').setAttribute('aria-label', `${fmt(t.kcal)} van ${fmt(goal)} kcal, ${fmt(Math.abs(left))} ${$('leftLabel').textContent}`);
  $('macros').replaceChildren(...Object.entries(MAC).map(([k, n]) => {
    const g = macroGoal(k), unk = list.some(e => e[k] === null || e[k] === undefined), i = h('i');
    i.style.width = Math.min(100, t[k] / g * 100) + '%';
    return h('div', {}, n, h('div', { className: 'bar' }, i), h('b', {}, `${unk ? '≥ ' : ''}${fmt(t[k])} / ${fmt(g)} g`));
  }));
  const today = dayKey(new Date()), end = day > addDays(today, -7) ? today : day;
  const days = [...Array(7)].map((_, i) => addDays(end, i - 6)), kc = days.map(d => total(data.log[d] || []).kcal), max = Math.max(goal, ...kc);
  $('week').className = 'week'; $('week').replaceChildren(...days.map((d, i) => {
    const bar = h('i'); bar.style.height = kc[i] / max * 100 + '%';
    const [y, m, dd] = d.split('-').map(Number);
    const b = h('button', { type: 'button', className: d === day ? 'on' : '', onclick: () => { day = d; draw(); } }, h('span', { className: 'col' }, bar), h('span', {}, new Date(y, m - 1, dd).toLocaleDateString('nl-NL', { weekday: 'short' })));
    b.setAttribute('aria-label', `${dayName(d)}, ${fmt(kc[i])} kcal`); return b;
  }));
  $('log').replaceChildren(...MEALS.map((m, i) => {
    const l = list.filter(e => e.meal === m), add = btn('+', () => pick(m), 'add'); add.setAttribute('aria-label', 'Toevoegen aan ' + m.toLowerCase());
    return h('section', { className: 'card' }, h('div', { className: 'row' }, h('h3', {}, m, h('small', {}, l.length ? `${fmt(total(l).kcal)} kcal` : `Richtlijn ${fmt(Math.round(goal * SHARE[i] / 50) * 50)} kcal`)), add), ...l.map(e =>
      h('button', { type: 'button', className: 'item', onclick: () => amountForm(e.prod, e) }, h('span', {}, h('b', {}, e.name), h('small', {}, `${fmt(e.amount, 1)} ${e.unit} · E ${fmt(e.p)} · K ${fmt(e.c)} · V ${fmt(e.f)}`)), h('span', { className: 'kc' }, fmt(e.kcal)))));
  }));
  const w = data.water?.[day] || 0;
  $('wsum').textContent = `${fmt(w * .25, 2)} liter`;
  $('water').replaceChildren(...[...Array(Math.max(8, w + 1))].map((_, i) => {
    const b = h('button', { type: 'button', className: i < w ? 'full' : '', onclick: () => { (data.water ||= {})[day] = i + 1 === w ? i : i + 1; save(); } });
    b.setAttribute('aria-label', `${i + 1} ${i ? 'glazen' : 'glas'} water`); b.setAttribute('aria-pressed', i < w); return b;
  }));
}
$('prev').onclick = () => { day = addDays(day, -1); draw(); };
$('next').onclick = () => { day = addDays(day, 1); draw(); };

// ---------- portie ----------
const mealNow = () => { const u = new Date().getHours(); return u >= 5 && u < 11 ? MEALS[0] : u >= 11 && u < 15 ? MEALS[1] : u >= 17 && u < 21 ? MEALS[2] : MEALS[3]; };
function amountForm(prod, entry) {
  const known = data.products[prod.code] || {}, start = entry?.amount ?? known.last ?? prod.serving ?? (prod.per === 1 ? 1 : 100), meals = prod.per === 1;
  const amt = numField(meals ? 'Hoeveel porties?' : `Hoeveel ${prod.unit === 'ml' ? 'milliliter' : 'gram'}?`, 'amt', start), inp = amt.querySelector('input');
  const meal = h('select', { id: 'meal' }, ...MEALS.map(m => h('option', { value: m }, m))); meal.value = entry?.meal ?? pickMeal ?? mealNow();
  const res = h('div', { className: 'res', role: 'status' });
  const upd = () => {
    const a = num(inp.value), x = portion(prod, a || 0);
    res.replaceChildren(h('b', {}, fmt(x.kcal)), ' kcal', h('div', {}, Object.entries(MAC).map(([k, n]) => `${n} ${fmt(x[k], 1)}${x[k] === null ? '' : ' g'}`).join(' · ')));
  };
  inp.oninput = upd; upd();
  const set = v => () => { inp.value = String(v).replace('.', ','); upd(); };
  const chips = meals ? [[.5, 'Halve portie'], [1, '1 portie'], [2, '2 porties']] : [[prod.serving, 'Portie'], [prod.pack, 'Hele verpakking'], [prod.pack && prod.pack / 2, 'Halve verpakking'], [100, '100 ' + prod.unit]].filter(c => c[0]);
  open(prod.name,
    h('p', { className: 'note' }, [prod.brand, `${fmt(prod.kcal)} kcal per ${meals ? 'portie' : '100 ' + prod.unit}`].filter(Boolean).join(', ')), favBtn(prod, true),
    amt, h('div', { className: 'chips' }, ...chips.map(([v, n]) => btn(meals || /^100 /.test(n) ? n : `${n} (${fmt(v, 1)} ${prod.unit})`, set(v)))),
    h('label', {}, 'Bij', meal), res,
    h('div', { className: 'acts' }, ...[btn(entry ? 'Opslaan' : 'Toevoegen', () => {
      const a = num(inp.value); if (!a) { inp.focus(); return toast('Vul een hoeveelheid in.'); }
      if (!entry) day = scanDay;
      const e = { id: entry?.id ?? uid(), at: entry?.at ?? Date.now(), name: prod.name, unit: prod.unit, amount: a, meal: meal.value, prod: clean(prod), ...portion(prod, a) };
      const l = data.log[day] ||= [];
      if (entry) l[l.findIndex(x => x.id === entry.id)] = e; else l.push(e);
      // Een oude regel aanpassen verandert het product zelf niet.
      data.products[prod.code] = { ...data.products[prod.code], ...(entry ? (data.products[prod.code] ? {} : clean(prod)) : clean(prod)), last: a, used: Date.now() };
      if (!entry) tab = 'dagboek';
      save(); shut(); toast(entry ? 'Aangepast' : `${prod.name} toegevoegd`);
    }, 'pri'), entry ? btn('Verwijderen', () => {
      const d = day, l = data.log[d], i = l.findIndex(x => x.id === entry.id); l.splice(i, 1); save(); shut();
      toast('Verwijderd', 'Terugzetten', () => { (data.log[d] ||= []).splice(i, 0, entry); save(); });
    }) : meals ? null : btn('Waarden aanpassen', () => productForm(prod))].filter(Boolean)),
    prod.src === 'off' ? h('p', { className: 'note' }, 'Gegevens: Open Food Facts, ingevuld door vrijwilligers. Vergelijk bij twijfel met het etiket.') : null);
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
function productForm(p, message) {
  const unit = h('select', { id: 'unit' }, h('option', { value: 'g' }, 'gram'), h('option', { value: 'ml' }, 'milliliter')); unit.value = p.unit || 'g';
  open(p.name || 'Product invullen', message ? h('p', { className: 'warn' }, message) : null, h('p', { className: 'note' }, 'Neem de waarden per 100 g of 100 ml over van het etiket. Je hoeft dit maar één keer te doen.'),
    field('Naam', 'name', p.name), h('div', { className: 'g2' }, h('label', {}, 'Per 100', unit), numField('Kcal', 'kcal', p.kcal), numField('Eiwit (g)', 'pp', p.p), numField('Koolhydraten (g)', 'pc', p.c), numField('Vet (g)', 'pf', p.f), numField('Portie', 'serving', p.serving)),
    h('div', { className: 'acts' }, btn('Verder', () => {
      const v = id => $(id).value, bad = ['kcal', 'pp', 'pc', 'pf', 'serving'].find(id => v(id).trim() && num(v(id)) === null);
      if (bad) { $(bad).focus(); return toast('Dit is geen geldig getal.'); }
      if (!v('name').trim()) { $('name').focus(); return toast('Vul een naam in.'); }
      const kcal = num(v('kcal'));
      if (kcal === null || kcal > 950) { $('kcal').focus(); return toast(kcal === null ? 'Vul de calorieën in.' : 'Meer dan 950 kcal per 100 kan niet. Staat er kJ?'); }
      const prod = { ...p, code: p.code || 'eigen-' + uid(), src: 'eigen', name: v('name').trim(), unit: unit.value, kcal, p: num(v('pp')), c: num(v('pc')), f: num(v('pf')), serving: num(v('serving')) || null };
      data.products[prod.code] = { ...data.products[prod.code], ...clean(prod), used: Date.now() }; save(); amountForm(prod);
    }, 'pri')));
}

// ---------- opzoeken ----------
async function found(code) {
  const own = data.products[code]; if (own) return amountForm(own);
  const wait = h('p', {}, 'Product opzoeken…'); open('Barcode ' + code, wait);
  const live = () => wait.isConnected;
  try {
    const r = await lookup(code); if (!live()) return;
    if (r.missing) return productForm({ code }, 'Dit product staat nog niet in Open Food Facts.');
    if (r.product.kcal === null || !r.product.name) return productForm(r.product, 'Dit product is gevonden, maar niet compleet. Vul aan wat ontbreekt.');
    amountForm(r.product);
  } catch {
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
$('scan').onclick = () => { pickMeal = null; if (tab !== 'dagboek') day = dayKey(new Date()); scan(); };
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

// ---------- producten kiezen ----------
function pick(meal) {
  scanDay = day; pickMeal = meal; const list = h('div'), q = field('Zoek in je producten', 'q', '');
  const row = p => h('div', { className: 'pr' }, h('button', { type: 'button', className: 'item', onclick: () => amountForm(p) }, h('span', {}, h('b', {}, p.name), h('small', {}, p.brand || (p.per === 1 ? 'Recept' : ''))), h('span', { className: 'kc' }, fmt(p.kcal))), favBtn(p, false, show));
  const show = () => {
    const s = $('q')?.value.toLowerCase() || '';
    const l = Object.values(data.products).filter(p => `${p.name} ${p.brand || ''}`.toLowerCase().includes(s)).sort((a, b) => (b.used || 0) - (a.used || 0));
    const fav = l.filter(p => p.fav), rest = l.filter(p => !p.fav).slice(0, 40);
    list.replaceChildren();
    if (fav.length) list.append(h('h3', {}, 'Favorieten'), ...fav.map(row));
    if (rest.length) list.append(h('h3', {}, 'Eerder gebruikt'), ...rest.map(row));
    if (!l.length) list.append(h('p', { className: 'empty' }, s ? 'Niets gevonden.' : 'Producten die je scant of invult, vind je hier terug. Met de ster maak je er een favoriet van.'));
  };
  q.querySelector('input').oninput = show;
  open(meal || 'Producten', h('div', { className: 'acts' }, btn('Scan barcode', scan, 'pri'), btn('Zelf invullen', () => productForm({}))), q, list); show();
}

// ---------- recepten ----------
let recMeal = MEALS[0];
const recProd = r => ({ code: 'recept-' + r.id, src: 'recept', name: r.name, unit: 'portie', per: 1, kcal: r.kcal, p: r.p, c: r.c, f: r.f });
function drawRecipes() {
  const own = data.recipes || [], l = [...own, ...RECIPES].filter(r => r.meal === recMeal);
  $('recipes').replaceChildren(h('div', { className: 'chips' }, ...MEALS.map(m => { const b = btn(m, () => { recMeal = m; draw(); }); b.setAttribute('aria-pressed', m === recMeal); return b; })),
    h('section', { className: 'card' }, ...l.map(r => h('button', { type: 'button', className: 'item', onclick: () => recipe(r) }, h('span', {}, h('b', {}, r.name), h('small', {}, `E ${fmt(r.p)} · K ${fmt(r.c)} · V ${fmt(r.f)}${own.includes(r) ? ' · eigen recept' : ''}`)), h('span', { className: 'kc' }, `${fmt(r.kcal)} kcal`)))),
    btn('Eigen recept toevoegen', () => recipeForm({ meal: recMeal })));
}
function recipe(r) {
  const own = (data.recipes || []).includes(r);
  open(r.name, h('p', { className: 'note' }, `Per portie ${fmt(r.kcal)} kcal, ${fmt(r.p)} g eiwit, ${fmt(r.c)} g koolhydraten, ${fmt(r.f)} g vet${own ? '' : ' (geschat)'}`), favBtn(recProd(r), true),
    h('h3', { style: 'margin-top:18px' }, `Ingrediënten voor ${r.n === 1 ? '1 portie' : r.n + ' porties'}`), h('ul', {}, ...r.ing.map(i => h('li', {}, i))),
    h('h3', {}, 'Bereiding'), h('ol', {}, ...r.steps.map(s => h('li', {}, s))),
    h('div', { className: 'acts' }, btn('Toevoegen aan dagboek', () => { scanDay = day; pickMeal = r.meal; amountForm(recProd(r)); }, 'pri'), ...(own ? [btn('Aanpassen', () => recipeForm(r))] : [])));
}
function recipeForm(r) {
  const area = (label, id, v) => h('label', {}, label, h('textarea', { id, rows: 5, value: (v || []).join('\n') }));
  const meal = h('select', { id: 'rm' }, ...MEALS.map(m => h('option', { value: m }, m))); meal.value = r.meal;
  open(r.id ? 'Recept aanpassen' : 'Eigen recept', field('Naam', 'rn', r.name), h('div', { className: 'g2' }, h('label', {}, 'Soort', meal), numField('Aantal porties', 'rp', r.n ?? 1), numField('Kcal per portie', 'rk', r.kcal), numField('Eiwit per portie (g)', 're', r.p), numField('Koolhydraten (g)', 'rc', r.c), numField('Vet (g)', 'rf', r.f)),
    area('Ingrediënten, elk op een eigen regel', 'ri', r.ing), area('Bereiding, elke stap op een eigen regel', 'rs', r.steps),
    h('div', { className: 'acts' }, btn('Opslaan', () => {
      const name = $('rn').value.trim(), kcal = num($('rk').value), lines = id => $(id).value.split('\n').map(x => x.trim()).filter(Boolean);
      if (!name) { $('rn').focus(); return toast('Vul een naam in.'); } if (kcal === null) { $('rk').focus(); return toast('Vul de calorieën per portie in.'); }
      const x = { id: r.id || uid(), name, meal: meal.value, n: num($('rp').value) || 1, kcal, p: num($('re').value), c: num($('rc').value), f: num($('rf').value), ing: lines('ri'), steps: lines('rs') };
      data.recipes = [x, ...(data.recipes || []).filter(o => o.id !== x.id)];
      const pr = recProd(x); if (data.products[pr.code]) data.products[pr.code] = { ...data.products[pr.code], ...pr };
      recMeal = x.meal; save(); shut();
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
function drawProgress() {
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
  const file = new File([JSON.stringify({ ...data, photos })], `kcal-tracker-${dayKey(new Date())}.json`, { type: 'application/json' });
  const download = () => { const u = URL.createObjectURL(file); h('a', { href: u, download: file.name }).click(); setTimeout(() => URL.revokeObjectURL(u), 10000); };
  const give = async () => {
    if (!(matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] }))) return download();
    try { await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'NotAllowedError') toast('Je back-up is klaar.', 'Bewaren', give); else if (e.name !== 'AbortError') download(); }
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
  open('Instellingen', h('div', { className: 'g2' }, numField('Dagdoel (kcal)', 'gk', g.kcal), numField('Eiwit (g)', 'gp', g.p), numField('Koolhydraten (g)', 'gc', g.c), numField('Vet (g)', 'gf', g.f), numField('Stappen per dag', 'gs', g.steps || 8000)),
    h('p', { className: 'note' }, 'Laat je eiwit, koolhydraten en vet leeg, dan rekent de app met 20%, 50% en 30% van je dagdoel.'),
    h('div', { className: 'acts' }, btn('Opslaan', () => {
      const kcal = num($('gk').value); if (!kcal) { $('gk').focus(); return toast('Vul een dagdoel in.'); }
      data.goals = { kcal, p: num($('gp').value) || null, c: num($('gc').value) || null, f: num($('gf').value) || null, steps: parseSteps($('gs').value) || 8000 }; save(); shut();
    }, 'pri')),
    h('h3', { style: 'margin-top:28px' }, 'Back-up'), h('p', { className: 'note' }, 'Alles staat alleen op dit apparaat, ook je foto\'s. Verwijder je de app of de browsergegevens, dan is het weg. Een back-up bevat alles, dus bewaar hem op een privéplek. Alleen de gescande barcode gaat naar Open Food Facts.'),
    btn('Back-up bewaren', backup), h('label', {}, 'Back-up terugzetten', imp));
};

// Na middernacht weer op de juiste dag beginnen.
for (const t of TABS) $('t-' + t).onclick = () => { tab = t; draw(); scrollTo(0, 0); };
let seen = dayKey(new Date());
document.addEventListener('visibilitychange', () => { const n = dayKey(new Date()); if (!document.hidden && n !== seen) { if (day === seen && !$('dlg').open) day = n; seen = n; draw(); } });
draw();
if (broken) toast('Je opgeslagen gegevens zijn onleesbaar. Zet een back-up terug via Instellingen.');
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
