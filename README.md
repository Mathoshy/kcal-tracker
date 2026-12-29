# Kcal Tracker

Calorieëntracker voor op je telefoon: scan een barcode, kies de hoeveelheid en je ziet kcal, eiwit, koolhydraten en vet per dag. Met favorieten, recepten, workouts, gewicht, stappen en voor/na-foto's.

- Statische webapp zonder bouwstap. Lokaal starten: `python3 -m http.server` en open `http://localhost:8000`.
- De camera werkt alleen via https of localhost.
- Alles wat je invult, blijft op je eigen toestel. Alleen de barcode gaat naar Open Food Facts.
- Verhoog bij elke wijziging het versienummer in `sw.js` en achter `?v=` in `index.html`.

Basisproducten in `foods.js`: [USDA FoodData Central](https://fdc.nal.usda.gov), SR Legacy (CC0). MET-waarden van activiteiten: [2024 Adult Compendium of Physical Activities](https://pacompendium.com).

Productgegevens: [Open Food Facts](https://world.openfoodfacts.org), onder de Open Database License. Barcodes lezen: [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (MIT). Lettertype: Figtree (OFL).

## Merkproducten en leren

De app bevat ruim 72.000 merkproducten uit [Open Food Facts](https://world.openfoodfacts.org) (`data/producten.txt`). Dat bestand valt onder de [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/), zie `data/README.md`.

Suggesties, gebruikelijke hoeveelheden en de volgorde bij zoeken worden op het toestel berekend uit het eigen dagboek (`habits`, `combo` en `mealByTime` in `core.js`). Er gaat niets naar een server.
