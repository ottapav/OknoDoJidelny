# Okno do jídelny

Jednoduchá webová aplikace (Python, FastAPI), která:

1. nechá vybrat jídelnu ze strava.cz (z uloženého seznamu, nebo zadáním jejího čísla),
2. stáhne její **veřejný XML jídelníček**,
3. vyhodnotí každé jídlo – **vařené × polotovar** a **kategorie** (maso, ryby, luštěniny, vejce, sladké, bezmasé),
4. zobrazí jídelníček s hodnocením a na konci **statistiky za týden**.

Hodnocení je **odhad podle názvu jídla**. Jistotu dává jen to, když jídelna sama připíše k jídlu
`[V]` (vlastní výroba) nebo `[P]` (polotovar) – to aplikace bere jako fakt a v UI to označí „od jídelny“.
Statistiky ukazují i to, jak velká část jídel takto označená je.

Frontend jsou obyčejné soubory (HTML, CSS, ES moduly v prohlížeči) – **žádný Node.js ani build krok**.

## Spuštění

Potřebuje Python 3.10+.

```bash
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -e ".[dev]"

okno-do-jidelny            # http://127.0.0.1:8000   (nebo: python -m oknodojidelny)
pytest                     # testy
```

`HOST` a `PORT` jdou nastavit proměnnými prostředí. Interaktivní dokumentace API je na `/docs`.
Tlačítko **Použít ukázková data** funguje bez internetu. Odkaz `#/jidelna/<číslo>` otevře rovnou konkrétní jídelnu.

## Nasazení na Render

V repu je Render Blueprint [`render.yaml`](render.yaml): v dashboardu **New → Blueprint** vyber tohle repo.
Služba se sestaví příkazem `pip install .`, spustí se `uvicorn --factory oknodojidelny.app:create_app`
a Render kontroluje `/api/health`. Verze Pythonu je v [`.python-version`](.python-version).
Blueprint počítá s plánem `free` (po čase nečinnosti usíná, první požadavek je pak pomalejší) a regionem `frankfurt`.

Službu jde vytvořit i ručně (New → Web Service) s těmito hodnotami:

| Pole | Hodnota |
|---|---|
| Build Command | `pip install -r requirements.txt` (výchozí; soubor v repu nainstaluje aplikaci z `pyproject.toml`) |
| Start Command | `uvicorn --factory oknodojidelny.app:create_app --host 0.0.0.0 --port $PORT` |
| Health Check Path | `/health` (nebo `/api/health`) |

Health endpoint odpovídá `{"ok": true}` na `GET` i `HEAD`, takže ho lze použít i pro externí monitoring.

## Architektura

Všechno mezi moduly se předává ve stejném tvaru (`model.py`, pydantic), takže jde kterýkoli díl vyměnit.
Stejné modely jsou schématem JSON odpovědí API (v Pythonu `snake_case`, ven `camelCase`).

```
src/oknodojidelny/
  model.py               datový model (Menu → Day → Meal) a výstupy analýzy
  sources/
    strava.py            stažení XML ze strava.cz (Strava 5 → fallback Strava 4), httpx
    canteens.py          adresář jídelen (pluggable: cokoli s `async search(query)`)
  parsers/
    strava_xml.py        XML → Menu (tolerantní k variantám schématu, defusedxml)
  analysis/
    origin.py            vařené × polotovar: [V]/[P] + tabulka pravidel RULES
    tags.py              kategorie: tabulka CATEGORIES
    pipeline.py          pipeline analyzátorů (DEFAULT_ANALYZERS)
    stats.py             týdenní statistiky (DEFAULT_STAT_MODULES)
  util/                  text (diakritika, značky, alergeny), ISO týdny
  app.py                 FastAPI: endpointy, cache 10 min, statika
  static/                frontend (index.html, styles.css, js/components/*)
  data/                  canteens.json, demo-menu.xml
tests/                   pytest
render.yaml              Render Blueprint
```

### Jak to rozšířit

| Chci… | Udělám… |
|---|---|
| upravit/přidat pravidlo pro polotovar | řádek do `RULES` v `analysis/origin.py` (regex nad textem bez diakritiky + váha) |
| přidat kategorii jídel | záznam do `CATEGORIES` v `analysis/tags.py` + barva `.tag-<klíč>` v `static/styles.css` |
| přidat vlastní analýzu (kalorie, sezónnost…) | `Analyzer(id, run)` do `DEFAULT_ANALYZERS` v `analysis/pipeline.py` |
| přidat statistiku | `StatModule(id, compute)` do `DEFAULT_STAT_MODULES` v `analysis/stats.py` |
| napojit jiný zdroj než strava.cz | nový soubor v `sources/`, který vrací `Menu`; zapojit v `app.py` |
| jiný způsob vyhledání jídelny | třída s `async search(query)`; sloučit přes `CombinedDirectory` |

## Co je potřeba vědět

- **Schéma XML nebylo ověřeno proti živé službě.** Při vývoji byl strava.cz ze sandboxu nedostupný a oficiální
  popis XML se nepodařilo načíst. Endpointy pocházejí z komunitní knihovny
  [pyjidelnicek](https://github.com/VaclavJirka/pyjidelnicek). Parser proto hledá „dny“ a „jídla“ podle několika běžných
  názvů elementů a atributů (testy pokrývají čtyři různé varianty). Pokud na reálných datech něco chybí,
  stačí doplnit seznamy názvů na začátku `parsers/strava_xml.py` nebo přidat strategii do `STRATEGIES`.
  **První věc po nasazení: zkusit pár skutečných jídelen.** Zda strava.cz odpovídá i na požadavky
  z IP adres Renderu, také nevím.
- **Neexistuje (pokud vím) veřejný endpoint pro vyhledání jídelny podle názvu.** Proto je v `data/canteens.json` ruční
  seznam a jinou jídelnu jde otevřít zadáním čísla. Seznam stačí doplňovat.
- Jídelna musí mít **zapnutý veřejný jídelníček**, jinak XML nevrátí.
- Demo data jsou syntetická, nejde o skutečný jídelníček žádné jídelny.
- Nejde o oficiální službu strava.cz. Odpovědi se cachují 10 minut, ať se zbytečně nezatěžuje.
