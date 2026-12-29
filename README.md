# Kcal Tracker

Calorieëntracker voor op je telefoon: scan een barcode, kies de hoeveelheid en je ziet kcal, eiwit, koolhydraten en vet per dag. Met favorieten, recepten, workouts, gewicht, stappen en voor/na-foto's.

- Statische webapp zonder bouwstap. Lokaal starten: `python3 -m http.server` en open `http://localhost:8000`.
- De camera werkt alleen via https of localhost.
- Alles wat je invult, blijft op je eigen toestel. Alleen de barcode gaat naar Open Food Facts.
- Verhoog bij elke wijziging het versienummer in `sw.js` en achter `?v=` in `index.html`.

Productgegevens: [Open Food Facts](https://world.openfoodfacts.org), onder de Open Database License. Barcodes lezen: [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (MIT). Lettertype: Figtree (OFL).
