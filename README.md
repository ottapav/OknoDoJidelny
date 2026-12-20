# Okno do jídelny

Jednoduchá webová aplikace, která:

1. nechá vybrat jídelnu ze strava.cz (z uloženého seznamu, nebo zadáním jejího čísla),
2. stáhne její **veřejný XML jídelníček**,
3. vyhodnotí každé jídlo – **vařené × polotovar** a **kategorie** (maso, ryby, luštěniny, vejce, sladké, bezmasé),
4. zobrazí jídelníček s hodnocením a na konci **statistiky za týden**.

Hodnocení je **odhad podle názvu jídla**. Jistotu dává jen to, když jídelna sama připíše k jídlu
`[V]` (vlastní výroba) nebo `[P]` (polotovar) – to aplikace bere jako fakt a v UI to označí „od jídelny“.
Statistiky ukazují i to, jak velká část jídel takto označená je.

## Spuštění

```bash
npm install
npm start          # http://127.0.0.1:3000
npm test
```

Potřebuje Node.js 20+. `PORT` a `HOST` jdou nastavit proměnnými prostředí.
Tlačítko **Použít ukázková data** funguje bez internetu (`data/demo-menu.xml`).
Odkaz `#/jidelna/<číslo>` otevře rovnou konkrétní jídelnu.

## Architektura

Všechno mezi moduly se předává ve stejném tvaru (`src/model.js`), takže jde kterýkoli díl vyměnit.

```
src/
  model.js               datový model (Menu → Day → Meal) a typy výstupů analýzy
  sources/
    strava.js            stažení XML ze strava.cz (Strava 5 → fallback Strava 4)
    canteens.js          adresář jídelen (pluggable: objekt s metodou search)
  parsers/
    stravaXml.js         XML → Menu (tolerantní k variantám schématu)
  analysis/
    origin.js            vařené × polotovar: [V]/[P] + tabulka pravidel RULES
    tags.js              kategorie: tabulka CATEGORIES
    index.js             pipeline analyzátorů (DEFAULT_ANALYZERS)
    stats.js             týdenní statistiky (DEFAULT_STAT_MODULES)
  util/                  text (diakritika, značky, alergeny), ISO týdny
  app.js                 HTTP vrstva (čisté Node, bez frameworku), cache 10 min
server.js                vstupní bod
public/                  frontend: ES moduly bez build kroku (js/components/*)
data/                    canteens.json, demo-menu.xml
test/                    node:test
```

### Jak to rozšířit

| Chci… | Udělám… |
|---|---|
| upravit/přidat pravidlo pro polotovar | řádek do `RULES` v `src/analysis/origin.js` (regex nad textem bez diakritiky + váha) |
| přidat kategorii jídel | záznam do `CATEGORIES` v `src/analysis/tags.js` + barva `.tag-<klíč>` v `public/styles.css` |
| přidat vlastní analýzu (kalorie, sezónnost…) | analyzátor `{ id, run(ctx) }` do `DEFAULT_ANALYZERS` v `src/analysis/index.js` |
| přidat statistiku | modul `{ id, compute(ctx) }` do `DEFAULT_STAT_MODULES` v `src/analysis/stats.js` |
| napojit jiný zdroj než strava.cz | nový soubor v `src/sources/`, který vrací `Menu`; zapojit v `src/app.js` |
| jiný způsob vyhledání jídelny | objekt s `search(query)`; sloučit přes `combineDirectories` |

## Co je potřeba vědět

- **Schéma XML nebylo ověřeno proti živé službě.** Při vývoji byl strava.cz ze sandboxu nedostupný a oficiální
  popis XML se nepodařilo načíst. Endpointy pocházejí z komunitní knihovny
  [pyjidelnicek](https://github.com/VaclavJirka/pyjidelnicek). Parser proto hledá „dny“ a „jídla“ podle několika běžných
  názvů elementů a atributů (testy pokrývají tři různé varianty). Pokud na reálných datech něco chybí,
  stačí doplnit seznamy názvů na začátku `src/parsers/stravaXml.js` nebo přidat strategii do `STRATEGIES`.
  **První věc po nasazení: zkusit pár skutečných jídelen.**
- **Neexistuje (pokud vím) veřejný endpoint pro vyhledání jídelny podle názvu.** Proto je v `data/canteens.json` ruční
  seznam a jinou jídelnu jde otevřít zadáním čísla. Seznam stačí doplňovat.
- Jídelna musí mít **zapnutý veřejný jídelníček**, jinak XML nevrátí.
- Demo data jsou syntetická, nejde o skutečný jídelníček žádné jídelny.
- Nejde o oficiální službu strava.cz. Odpovědi se cachují 10 minut, ať se zbytečně nezatěžuje.
