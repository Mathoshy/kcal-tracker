{
const $ = id => document.getElementById(id), KEY = 'calorie-tracker-v1';
const MEALS = ['Ontbijt', 'Lunch', 'Avondeten', 'Tussendoor'];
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
let day = dayKey(new Date()), stopCam = null;

function save() {
  // Onleesbare oude gegevens eerst opzij zetten, nooit stil overschrijven.
  try {
    if (broken) { localStorage.setItem(KEY + '-kapot', localStorage.getItem(KEY) || ''); broken = false; }
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch { toast('Opslaan lukt niet. Maak een back-up via Instellingen.'); }
  navigator.storage?.persist?.();
  draw();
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

let tt;
function toast(text, action, fn) {
  $('toast').replaceChildren(h('span', {}, text), ...(action ? [btn(action, () => { $('toast').className = ''; fn(); })] : []));
  const t = $('toast');
  // Als popover komt de melding ook boven een open venster te staan.
  try { t.setAttribute('popover', 'manual'); if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); } catch {}
  t.className = 'on'; clearTimeout(tt); tt = setTimeout(() => t.className = '', 6000);
}
function open(title, ...kids) {
  stopCam?.(); $('dlgTitle').textContent = title; $('body').replaceChildren(...kids);
  if (!$('dlg').open) $('dlg').showModal();
  $('dlg').scrollTop = 0;
}
const shut = () => $('dlg').close();
$('dlg').addEventListener('close', () => { stopCam?.(); $('body').replaceChildren(); });
$('close').onclick = shut;

// ---------- dagoverzicht ----------
const dayName = k => {
  const t = dayKey(new Date());
  if (k === t) return 'Vandaag'; if (k === addDays(t, -1)) return 'Gisteren';
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'long' });
};
function draw() {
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
  $('week').replaceChildren(...days.map((d, i) => {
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
  const known = data.products[prod.code] || {}, start = entry?.amount ?? known.last ?? prod.serving ?? 100;
  const amt = numField(`Hoeveel ${prod.unit === 'ml' ? 'milliliter' : 'gram'}?`, 'amt', start), inp = amt.querySelector('input');
  const meal = h('select', { id: 'meal' }, ...MEALS.map(m => h('option', { value: m }, m))); meal.value = entry?.meal ?? pickMeal ?? mealNow();
  const res = h('div', { className: 'res', role: 'status' });
  const upd = () => {
    const a = num(inp.value), x = portion(prod, a || 0);
    res.replaceChildren(h('b', {}, fmt(x.kcal)), ' kcal', h('div', {}, Object.entries(MAC).map(([k, n]) => `${n} ${fmt(x[k], 1)}${x[k] === null ? '' : ' g'}`).join(' · ')));
  };
  inp.oninput = upd; upd();
  const set = v => () => { inp.value = String(v).replace('.', ','); upd(); };
  const chips = [[prod.serving, 'Portie'], [prod.pack, 'Hele verpakking'], [prod.pack && prod.pack / 2, 'Halve verpakking'], [100, '100 ' + prod.unit]].filter(c => c[0]);
  open(prod.name,
    h('p', { className: 'note' }, [prod.brand, `${fmt(prod.kcal)} kcal per 100 ${prod.unit}`].filter(Boolean).join(', ')),
    amt, h('div', { className: 'chips' }, ...chips.map(([v, n]) => btn(/^100 /.test(n) ? n : `${n} (${fmt(v, 1)} ${prod.unit})`, set(v)))),
    h('label', {}, 'Bij', meal), res,
    h('div', { className: 'acts' }, btn(entry ? 'Opslaan' : 'Toevoegen', () => {
      const a = num(inp.value); if (!a) { inp.focus(); return toast('Vul een hoeveelheid in.'); }
      if (!entry) day = scanDay;
      const e = { id: entry?.id ?? uid(), at: entry?.at ?? Date.now(), name: prod.name, unit: prod.unit, amount: a, meal: meal.value, prod, ...portion(prod, a) };
      const l = data.log[day] ||= [];
      if (entry) l[l.findIndex(x => x.id === entry.id)] = e; else l.push(e);
      data.products[prod.code] = { ...prod, last: a, used: Date.now() };
      save(); shut(); toast(entry ? 'Aangepast' : `${prod.name} toegevoegd`);
    }, 'pri'), entry ? btn('Verwijderen', () => {
      const d = day, l = data.log[d], i = l.findIndex(x => x.id === entry.id); l.splice(i, 1); save(); shut();
      toast('Verwijderd', 'Terugzetten', () => { (data.log[d] ||= []).splice(i, 0, entry); save(); });
    }) : btn('Waarden aanpassen', () => productForm(prod))),
    prod.src === 'off' ? h('p', { className: 'note' }, 'Gegevens: Open Food Facts, ingevuld door vrijwilligers. Vergelijk bij twijfel met het etiket.') : null);
}
let scanDay = day, pickMeal = null;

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
      data.products[prod.code] = { ...data.products[prod.code], ...prod, used: Date.now() }; save(); amountForm(prod);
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
$('scan').onclick = () => { pickMeal = null; scan(); };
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

// ---------- eerder gebruikt ----------
$('search').onclick = () => pick(null);
function pick(meal) {
  scanDay = day; pickMeal = meal; const list = h('div'), q = field('Zoek in je producten', 'q', '');
  const show = () => {
    const s = $('q')?.value.toLowerCase() || '';
    const l = Object.values(data.products).filter(p => `${p.name} ${p.brand || ''}`.toLowerCase().includes(s)).sort((a, b) => b.used - a.used).slice(0, 40);
    list.replaceChildren(...l.map(p => h('button', { type: 'button', className: 'item', onclick: () => amountForm(p) }, h('span', {}, h('b', {}, p.name), h('small', {}, p.brand || '')), h('span', { className: 'kc' }, fmt(p.kcal)))));
    if (!l.length) list.append(h('p', { className: 'empty' }, s ? 'Niets gevonden.' : 'Producten die je scant of invult, vind je hier terug.'));
  };
  q.querySelector('input').oninput = show;
  open(meal || 'Producten', h('div', { className: 'acts' }, btn('Scan barcode', scan, 'pri'), btn('Zelf invullen', () => productForm({}))), q, list); show();
}

// ---------- instellingen ----------
$('settings').onclick = () => {
  const imp = h('input', { type: 'file', accept: '.json,application/json', id: 'imp' });
  imp.onchange = async () => {
    try {
      const d = JSON.parse(await imp.files[0].text()); if (!validBackup(d) || !(d.goals.kcal > 0)) throw 0;
      const old = data; data = d; save(); shut(); toast('Back-up teruggezet', 'Ongedaan maken', () => { data = old; save(); });
    } catch { toast('Dit is geen geldige back-up.'); }
  };
  const g = data.goals;
  open('Instellingen', h('div', { className: 'g2' }, numField('Dagdoel (kcal)', 'gk', g.kcal), numField('Eiwit (g)', 'gp', g.p), numField('Koolhydraten (g)', 'gc', g.c), numField('Vet (g)', 'gf', g.f)),
    h('p', { className: 'note' }, 'Laat je eiwit, koolhydraten en vet leeg, dan rekent de app met 20%, 50% en 30% van je dagdoel.'),
    h('div', { className: 'acts' }, btn('Opslaan', () => {
      const kcal = num($('gk').value); if (!kcal) { $('gk').focus(); return toast('Vul een dagdoel in.'); }
      data.goals = { kcal, p: num($('gp').value) || null, c: num($('gc').value) || null, f: num($('gf').value) || null }; save(); shut();
    }, 'pri')),
    h('h3', { style: 'margin-top:28px' }, 'Back-up'), h('p', { className: 'note' }, 'Alles staat alleen op dit apparaat. Wis je de browsergegevens, dan is het weg. Alleen de gescande barcode gaat naar Open Food Facts.'),
    btn('Back-up bewaren', () => {
      const u = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
      h('a', { href: u, download: `kcal-tracker-${dayKey(new Date())}.json` }).click(); setTimeout(() => URL.revokeObjectURL(u), 10000);
    }), h('label', {}, 'Back-up terugzetten', imp));
};

// Na middernacht weer op de juiste dag beginnen.
let seen = dayKey(new Date());
document.addEventListener('visibilitychange', () => { const n = dayKey(new Date()); if (!document.hidden && n !== seen) { if (day === seen && !$('dlg').open) day = n; seen = n; draw(); } });
draw();
if (broken) toast('Je opgeslagen gegevens zijn onleesbaar. Zet een back-up terug via Instellingen.');
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
