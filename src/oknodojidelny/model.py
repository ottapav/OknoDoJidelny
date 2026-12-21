"""Normalizovaný datový model.

Všechny moduly (zdroje, parsery, analyzátory, statistiky, API) se baví jen přes
tyto tvary – díky tomu jde kterýkoli díl vyměnit. Modely jsou zároveň schématem
JSON odpovědí API: v Pythonu se používají názvy ``snake_case``, ven jdou
jako ``camelCase`` (to čeká frontend).
"""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

Verdict = Literal["vlastni", "polotovar", "nejiste"]


class Origin:
    """Hodnoty verdiktu o původu jídla."""

    OWN: Verdict = "vlastni"
    SEMI: Verdict = "polotovar"
    UNSURE: Verdict = "nejiste"


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


# --- Vstup: to, co vrací parser ---------------------------------------------------


class Meal(CamelModel):
    id: str  # stabilní ID v rámci jídelníčku, např. "2026-12-21#2"
    type: str  # druh chodu tak, jak ho uvádí zdroj ("Polévka", "Oběd 1", ...)
    name: str  # původní text názvu (včetně případných značek [V]/[P])
    allergens: list[str] = []  # kódy alergenů ("1", "3", "7", ...)
    price: float | None = None


class Day(CamelModel):
    date: str  # ISO datum YYYY-MM-DD
    meals: list[Meal]


class Menu(CamelModel):
    canteen_id: str
    canteen_name: str | None = None
    source: str  # "strava.cz", "demo", ...
    days: list[Day] = []


# --- Výstup analyzátorů -----------------------------------------------------------


class OriginResult(CamelModel):
    verdict: Verdict
    confidence: float  # 0..1
    basis: Literal["explicit", "heuristic", "none"]
    reasons: list[str]  # lidsky čitelná odůvodnění


class AnalyzedMeal(CamelModel):
    # extra="allow": vlastní analyzátor může přidat libovolné další pole.
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="allow")

    meal: Meal
    display_name: str  # název očištěný o značky a alergeny
    is_soup: bool
    origin: OriginResult | None = None
    tags: list[str] = []  # klíče kategorií (viz analysis/tags.py)


class AnalyzedDay(CamelModel):
    date: str
    meals: list[AnalyzedMeal]


class AnalyzedMenu(CamelModel):
    canteen_id: str
    canteen_name: str | None = None
    source: str
    days: list[AnalyzedDay]


# --- Statistiky a odpověď API -----------------------------------------------------


class TagInfo(CamelModel):
    key: str
    label: str


class WeekStats(CamelModel):
    key: str  # "2026-W52"
    week: int
    year: int
    from_: str = Field(alias="from")  # pondělí (ISO datum)
    to: str  # neděle (ISO datum)
    stats: dict[str, Any]  # výstup stat modulů, klíč = id modulu


class MenuResponse(AnalyzedMenu):
    weeks: list[WeekStats]
    tags: list[TagInfo]
    demo: bool = False
    endpoint_version: int | None = None


class Canteen(CamelModel):
    id: str
    name: str
    city: str | None = None
    note: str | None = None


class CanteensResponse(CamelModel):
    canteens: list[Canteen]
