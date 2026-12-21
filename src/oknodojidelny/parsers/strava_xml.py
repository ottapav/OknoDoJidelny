"""Parser XML jídelníčku ze strava.cz -> normalizovaný ``Menu`` (viz ``model.py``).

POZOR: přesné schéma XML strava.cz jsem při vývoji nemohl ověřit proti živé službě
(síť sandboxu strava.cz blokovala). Parser proto není napsaný na pevné názvy
elementů, ale tolerantně – hledá "den" (cokoli s datem) a "jídlo" (cokoli s textem
názvu) podle několika běžných českých/anglických názvů elementů a atributů.
Jakmile bude k dispozici reálný vzorek, stačí doplnit seznamy názvů níže nebo
přidat vlastní strategii do ``STRATEGIES``.

Bezpečnost: XML pochází z internetu, proto se parsuje přes ``defusedxml``
(žádné entity, žádné externí DTD).
"""
from __future__ import annotations

import re
from typing import Callable
from xml.etree.ElementTree import Element, ParseError

from defusedxml import DefusedXmlException
from defusedxml import ElementTree as SafeET

from ..model import Day, Meal, Menu
from ..util.text import fold, parse_allergens, to_iso_date


class XmlParseError(ValueError):
    """XML nejde zpracovat (není well-formed, obsahuje zakázané entity…)."""


# Názvy polí (po ``_plain``: bez diakritiky, malá písmena, jen a-z0-9).
DATE_KEYS = {"datum", "date", "den", "dne", "datumjidla"}
NAME_KEYS = {"nazev", "name", "popis", "jidlo", "nazevjidla", "text", "pokrm", "menu"}
# Názvy, které jsou jako *podřízený element* pole (<nazev>…</nazev>), ne samostatné jídlo.
# "jidlo", "pokrm" a "menu" jako element naopak bereme jako jídlo: <jidlo>Guláš</jidlo>.
FIELD_NAME_KEYS = NAME_KEYS - {"jidlo", "pokrm", "menu"}
TYPE_KEYS = {"druh", "typ", "type", "kategorie", "skupina", "chod", "druhjidla", "cislo"}
ALLERGEN_KEYS = {"alergeny", "alergen", "alergenycisla", "allergens"}
PRICE_KEYS = {"cena", "price"}
ID_KEYS = {"id", "idjidla", "kod"}
CANTEEN_NAME_KEYS = ["nazevzarizeni", "nazevjidelny", "zarizeninazev", "jidelna", "zarizeni"]

# Elementy, které jsou jen pole jiného elementu (nikdy samostatné jídlo).
FIELD_TAGS = (FIELD_NAME_KEYS | TYPE_KEYS | ALLERGEN_KEYS | PRICE_KEYS | ID_KEYS | (DATE_KEYS - {"den", "dne"}))


def _plain(name: str) -> str:
    """Normalizuje název elementu/atributu: bez jmenného prostoru, diakritiky a speciálních znaků."""
    name = name.rsplit("}", 1)[-1]
    return re.sub(r"[^a-z0-9]", "", fold(name))


def _text(el: Element) -> str:
    return (el.text or "").strip()


def _is_leaf_text(el: Element) -> bool:
    return len(el) == 0 and bool(_text(el))


def _pick(el: Element, names: set[str] | list[str], *, child_names: set[str] | None = None) -> str | None:
    """První neprázdná hodnota pole: nejdřív atributy, pak podřízené elementy s textem."""
    wanted = set(names)
    for key, value in el.attrib.items():
        if _plain(key) in wanted and value.strip():
            return value.strip()
    child_wanted = wanted if child_names is None else child_names
    for child in el:
        if _plain(child.tag) in child_wanted and _is_leaf_text(child):
            return _text(child)
    return None


def _name_of(el: Element) -> str | None:
    """Název jídla: atribut/pole (nazev, popis…), jinak vlastní text elementu."""
    value = _pick(el, NAME_KEYS, child_names=FIELD_NAME_KEYS)
    if value:
        return value
    return _text(el) or None if _plain(el.tag) not in FIELD_TAGS else None


def _is_candidate(el: Element) -> bool:
    """Element, který vypadá jako jídlo (má název) – a sám není jen polem."""
    if _plain(el.tag) in FIELD_TAGS:
        return False
    return _name_of(el) is not None


def _has_nested_meals(el: Element) -> bool:
    return any(_is_candidate(c) or _has_nested_meals(c) for c in el)


def _pretty_type(tag: str) -> str:
    tag = tag.rsplit("}", 1)[-1]
    return tag[:1].upper() + tag[1:]


# Obecné názvy elementů, ze kterých druh chodu odvodit nejde (<jidlo>Guláš</jidlo>).
_GENERIC_TAGS = {"jidlo", "pokrm", "menu", "polozka", "item", "meal"}


class _Collector:
    def __init__(self) -> None:
        self.by_date: dict[str, list[dict]] = {}
        self.canteen_name: str | None = None

    def emit(self, date: str, raw: dict) -> None:
        self.by_date.setdefault(date, []).append(raw)


def _find_canteen_name(el: Element) -> str | None:
    for key in CANTEEN_NAME_KEYS:
        value = _pick(el, {key})
        if value and not to_iso_date(value) and len(value) > 2 and not value.isdigit():
            return value
    return None


def _meal_from(el: Element, inherited_type: str | None) -> dict | None:
    name = _name_of(el)
    if not name:
        return None
    price_raw = _pick(el, PRICE_KEYS)
    price: float | None = None
    if price_raw:
        cleaned = re.sub(r"[^\d.]", "", price_raw.replace(",", "."))
        try:
            price = float(cleaned)
        except ValueError:
            price = None
    return {
        "type": _pick(el, TYPE_KEYS) or inherited_type or "",
        "name": name,
        "allergens": parse_allergens(_pick(el, ALLERGEN_KEYS)),
        "price": price,
    }


def generic_walk(root: Element) -> tuple[dict[str, list[dict]], str | None]:
    """Strategie č. 1: obecný průchod stromem.

    Drží si kontext (datum, druh chodu) a emituje jídlo všude, kde najde element
    s názvem a ví, na jaký den patří.
    """
    out = _Collector()

    def visit(el: Element, date: str | None, type_: str | None, *, is_root: bool) -> None:
        own_date = _pick(el, DATE_KEYS)
        date = (to_iso_date(own_date) if own_date else None) or date

        if out.canteen_name is None:
            out.canteen_name = _find_canteen_name(el)

        nested = _has_nested_meals(el)
        explicit_type = _pick(el, TYPE_KEYS)
        if explicit_type and nested:
            type_ = explicit_type  # skupina jídel s druhem (<chod druh="Polévky">…)

        if date and not nested:
            tag = _plain(el.tag)
            tag_type = None if is_root or tag in _GENERIC_TAGS or tag in DATE_KEYS else _pretty_type(el.tag)
            meal = _meal_from(el, type_ or tag_type)
            if meal:
                out.emit(date, meal)
                return

        for child in el:
            if _plain(child.tag) in FIELD_TAGS and len(child) == 0:
                continue  # pole rodiče (datum, druh, název…), ne jídlo; kontejner s jídly (<chod>) se prochází
            visit(child, date, type_, is_root=False)

    visit(root, None, None, is_root=True)
    return out.by_date, out.canteen_name


Strategy = Callable[[Element], "tuple[dict[str, list[dict]], str | None]"]
STRATEGIES: list[Strategy] = [generic_walk]

_XML_DECL_RE = re.compile(r"^\s*<\?xml[^>]*\?>")


def parse_strava_xml(xml_text: str, *, canteen_id: str | int, source: str = "strava.cz") -> Menu:
    """Převede XML text na ``Menu``. Prázdný jídelníček vrací jako ``Menu`` bez dnů.

    :raises XmlParseError: XML není well-formed nebo obsahuje zakázané konstrukce.
    """
    # Deklarace kódování by kolidovala s už dekódovaným textem; BOM taky pryč.
    text = _XML_DECL_RE.sub("", xml_text.lstrip("\ufeff"), count=1)
    try:
        root = SafeET.fromstring(text)
    except (ParseError, DefusedXmlException, ValueError) as err:
        raise XmlParseError(f"XML se nepodařilo zpracovat: {err}") from err

    menu = Menu(canteen_id=str(canteen_id), source=source, days=[])
    for strategy in STRATEGIES:
        by_date, canteen_name = strategy(root)
        if not by_date:
            continue
        menu.canteen_name = canteen_name
        menu.days = [
            Day(
                date=date,
                meals=[
                    Meal(id=f"{date}#{i}", type=r["type"], name=r["name"], allergens=r["allergens"], price=r["price"])
                    for i, r in enumerate(raws)
                ],
            )
            for date, raws in sorted(by_date.items())
        ]
        return menu
    return menu
