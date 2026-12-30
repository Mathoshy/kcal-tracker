"""Maakt data/producten.txt uit de CSV-export van Open Food Facts (ODbL).

Gebruik: curl -sSL https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz | gzip -dc | python3 tools/producten.py data/producten.txt
Kolommen: code, naam, merk, eenheid, kcal, eiwit, koolhydraten, vet, vezels (per 100), portie, verpakking, extra zoekwoord, verzadigd vet, suikers, zout. Leeg is onbekend. Meest gescand eerst.
"""
import html, re, sys, unicodedata, collections

BRANDS = ('upfront', 'xxl nutrition', 'xxlnutrition', 'monster energy', 'tasty basics', 'holie')
NICE = {'ah': 'Albert Heijn', 'albert heijn': 'Albert Heijn', 'ah to go': 'Albert Heijn', 'ah bio': 'Albert Heijn', 'ah excellent': 'Albert Heijn', 'albert heijn bio': 'Albert Heijn', 'albert heijn terra': 'Albert Heijn', 'albert heijn excellent': 'Albert Heijn', 'lidl': 'Lidl', 'jumbo': 'Jumbo', "jumbo's": 'Jumbo', 'jumbo s': 'Jumbo', 'plus': 'PLUS', 'aldi': 'Aldi', 'upfront': 'Upfront', 'xxl nutrition': 'XXL Nutrition', 'xxlnutrition': 'XXL Nutrition', 'xxl': 'XXL Nutrition', 'monster': 'Monster Energy', 'monster energy': 'Monster Energy', 'monster energy company': 'Monster Energy', 'holie': 'Holie', "holie's": 'Holie', 'holie s': 'Holie', 'holies': 'Holie', 'tasty basics': 'Tasty Basics', 'gwoon': "G'woon", "g'woon": "G'woon", 'g woon': "G'woon", 'vomar': 'Vomar', 'hoogvliet': 'Hoogvliet', 'picnic': 'Picnic'}
LIDL = {'milbona', 'chef select', 'alesto', 'vemondo', 'solevita', 'freeway', 'sondey', 'snack day', 'crownfield', 'pilos', 'favorina', 'italiamo', 'kania', 'baresa', 'freshona', 'harvest basket', 'saskia', 'bellarom', 'fin carre', 'mister choc', 'dulano', 'nautica', 'ocean sea', 'combino', 'golden sun', 'vitasia', 'maribel', 'tastino', 'mcennedy', 'gelatelli', 'bon gelati'}

plain = lambda s: unicodedata.normalize('NFD', s).encode('ascii', 'ignore').decode().lower().strip()

def tidy(s):
    s = s.replace('\\', '')
    while (t := html.unescape(s)) != s: s = t
    return s

def number(s):
    try: v = float(s)
    except (TypeError, ValueError): return None
    return v if 0 <= v < 1e5 else None

def valid(code):
    if not re.fullmatch(r'\d{8}|\d{13}', code): return False
    d = [int(x) for x in code]; c = d.pop()
    return (10 - sum(x * (1 if i % 2 else 3) for i, x in enumerate(reversed(d))) % 10) % 10 == c

def show(v): return '' if v is None else f'{round(v, 1):g}'

why = collections.Counter()
def wanted(code, brands, countries):
    """Verkocht in Nederland, een Nederlandse barcode uit België, of een van de gevraagde merken. Van Monster alleen de Europese blikjes."""
    if 'en:netherlands' in countries: return True
    if len(code) == 13 and code.startswith('87') and 'en:belgium' in countries: return True
    if any(b.startswith('monster') for b in brands): return code.startswith('50')
    return any(b in x for x in brands for b in BRANDS)

def convert(r):
    code = r['code']
    if len(code) == 12: code = '0' + code
    brands = [b.strip() for b in re.sub(r'\bxx:', '', tidy(r['brands'])).split(',') if b.strip()]; low = [plain(b) for b in brands]
    if not wanted(code, low, r['countries_tags']): return None
    why['bekeken'] += 1
    if not valid(code): why['barcode'] += 1; return None
    name = re.sub(r'\s+', ' ', tidy(r['product_name'])).strip(' -,.')
    if name.isupper() and len(name) > 6: name = name.capitalize()
    name = name[:1].upper() + name[1:]
    if len(name) < 2 or name.isdigit(): why['naam'] += 1; return None
    kcal, kj = number(r['energy-kcal_100g']), number(r['energy-kj_100g']) or number(r['energy_100g'])
    if kcal is None and kj is not None: kcal = kj / 4.184
    if kcal is None: why['geen kcal'] += 1; return None
    p, c, f, v = (number(r[k + '_100g']) for k in ('proteins', 'carbohydrates', 'fat', 'fiber'))
    if None in (p, c, f): why['geen macro'] += 1; return None
    if kcal > 910 or max(p, c, f, v or 0) > 100.5 or p + c + f > 106: why['onmogelijk'] += 1; return None
    est = 4 * p + 4 * c + 9 * f + 2 * (v or 0); cats = r['categories_tags']
    # Energie en macro's moeten bij elkaar passen; alcohol, zoetstoffen en azijn zijn uitzonderingen.
    if kcal > est * 1.3 + 25 and not re.search(r'alcohol|beer|wine|spirit|liqueur|vinegar', cats): why['past niet'] += 1; return None
    if kcal < est * .75 - 25 and not re.search(r'sweet|candies|chewing|protein|bar|sugar|diet|supplement|chocolat', cats): why['past niet'] += 1; return None
    if kcal == 0 and est > 8: why['past niet'] += 1; return None
    i = next((i for i, x in enumerate(low) if x in NICE), 0); brand = NICE.get(low[i], brands[i]) if brands else ''
    if any('coca-cola' in x or 'coca cola' in x for x in low): brand = 'Coca-Cola'
    if brand == 'Monster Energy': name = re.sub(r'^Monster - ', '', name)
    extra = 'lidl' if any(x in LIDL or 'lidl' in x for x in low) and brand != 'Lidl' else 'ah' if brand == 'Albert Heijn' else ''
    if brand and plain(name).startswith(plain(brand) + ' '): name = name[len(brand):].strip(' -,') or name
    qty = (r['quantity'] + ' ' + r['serving_size']).lower()
    unit = 'ml' if re.search(r'\d\s*(ml|cl|dl|l|liter|litre)\b', qty) and not re.search(r'\d\s*(g|gr|gram|kg)\b', qty) else 'g'
    if brand == 'Monster Energy': unit = 'ml'
    serving, pack = number(r['serving_quantity']), number(r['product_quantity'])
    serving = serving if serving and 1 <= serving <= 1000 else None; pack = pack if pack and 5 <= pack <= 5000 else None
    # Een 'portie' die een heel pak van een halve kilo of meer is, is geen portie.
    if serving and serving == pack and serving >= (1000 if unit == 'ml' else 500): serving = None
    sf, su, z, na = (number(r[k + '_100g']) for k in ('saturated-fat', 'sugars', 'salt', 'sodium'))
    if z is None and na is not None: z = na * 2.5
    # Een deel kan niet groter zijn dan het geheel; dan is de waarde onbruikbaar.
    if sf is not None and sf > f + .2: sf = None
    if su is not None and su > c + .2: su = None
    if z is not None and z > 100: z = None
    # In Europa is de koolhydraatwaarde op het etiket al zonder vezels.
    row = [code, name[:90].replace('\t', ' '), brand[:40].replace('\t', ' '), 'm' if unit == 'ml' else '', f'{kcal:.0f}', show(p), show(c), show(f), show(v), show(serving), show(pack), extra, show(sf), show(su), '' if z is None else f'{round(z, 2):g}']
    return number(r['unique_scans_n']) or 0, number(r['completeness']) or 0, row

def main(out):
    head = sys.stdin.buffer.readline().decode().rstrip('\n').split('\t'); ix = {c: i for i, c in enumerate(head)}
    need = 'code product_name brands quantity product_quantity serving_size serving_quantity countries_tags categories_tags unique_scans_n completeness energy-kj_100g energy-kcal_100g energy_100g fat_100g carbohydrates_100g fiber_100g proteins_100g saturated-fat_100g sugars_100g salt_100g sodium_100g'.split()
    keys = [b'netherlands'] + [b.encode() for b in BRANDS]; rows = {}
    for line in sys.stdin.buffer:
        if line[:2] != b'87' and not any(k in line.lower() for k in keys): continue
        r = line.decode('utf8', 'replace').rstrip('\n').split('\t')
        if len(r) != len(head): continue
        x = convert({c: r[ix[c]] for c in need})
        if x: rows[x[2][0]] = x
    rows = sorted(rows.values(), key=lambda x: (-x[0], -x[1], x[2][0]))
    with open(out, 'w', encoding='utf8') as f: f.write('\n'.join('\t'.join(x[2]).rstrip('\t') for x in rows) + '\n')
    print(len(rows), dict(why))

if __name__ == '__main__': main(sys.argv[1])
