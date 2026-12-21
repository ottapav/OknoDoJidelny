"""Pipeline analýzy jídelníčku.

Analyzátor je funkce ``(ctx) -> dict`` s částečným výsledkem, který se slije do
``AnalyzedMeal``. Nový analyzátor (odhad kalorií, sezónnost, vegetariánské varianty…)
= přidat ``Analyzer`` do ``DEFAULT_ANALYZERS`` nebo ho předat do
``analyze_menu(menu, analyzers=[...])``. Vrácená pole navíc se objeví ve výstupu.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable, Sequence

from ..model import AnalyzedDay, AnalyzedMeal, AnalyzedMenu, Day, Meal, Menu
from ..util.text import clean_name, fold
from .origin import estimate_origin
from .tags import estimate_tags


@dataclass(frozen=True)
class AnalyzerContext:
    meal: Meal
    day: Day
    is_soup: bool
    display_name: str


@dataclass(frozen=True)
class Analyzer:
    id: str
    run: Callable[[AnalyzerContext], dict[str, Any]]


def is_soup_meal(meal: Meal) -> bool:
    return "polevk" in fold(meal.type) or fold(meal.name).lstrip().startswith("polevk")


DEFAULT_ANALYZERS: list[Analyzer] = [
    Analyzer("origin", lambda ctx: {"origin": estimate_origin(ctx.meal.name, is_soup=ctx.is_soup)}),
    Analyzer("tags", lambda ctx: {"tags": estimate_tags(ctx.meal.name)}),
]


def analyze_menu(menu: Menu, analyzers: Sequence[Analyzer] | None = None) -> AnalyzedMenu:
    analyzers = DEFAULT_ANALYZERS if analyzers is None else analyzers
    days: list[AnalyzedDay] = []
    for day in menu.days:
        meals: list[AnalyzedMeal] = []
        for meal in day.meals:
            soup = is_soup_meal(meal)
            display = clean_name(meal.name)
            ctx = AnalyzerContext(meal=meal, day=day, is_soup=soup, display_name=display)
            fields: dict[str, Any] = {"meal": meal, "display_name": display, "is_soup": soup}
            for analyzer in analyzers:
                fields.update(analyzer.run(ctx))
            meals.append(AnalyzedMeal(**fields))
        days.append(AnalyzedDay(date=day.date, meals=meals))
    return AnalyzedMenu(canteen_id=menu.canteen_id, canteen_name=menu.canteen_name, source=menu.source, days=days)
