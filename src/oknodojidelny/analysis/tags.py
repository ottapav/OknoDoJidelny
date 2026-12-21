"""Odhad kategorií (tagů) jídla podle názvu. Záměrně jen málo kategorií.

Nová kategorie = nový záznam v ``CATEGORIES`` (a barva ``.tag-<klíč>`` ve ``static/styles.css``).

Kategorie ``bezmase`` je odvozená: jídlo, u kterého nebylo nalezeno maso ani ryba.
Je to odhad z názvu – "zeleninová polévka" může být ve skutečnosti vařená na masovém vývaru.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

from ..model import TagInfo
from ..util.text import fold


@dataclass(frozen=True)
class Category:
    key: str
    label: str  # český popisek pro UI
    match: re.Pattern[str]  # vzor nad textem bez diakritiky, malými písmeny
    exclude: re.Pattern[str] | None = None  # pokud sedí, kategorii nepřiřadíme


def _cat(key: str, label: str, match: str, exclude: str | None = None) -> Category:
    return Category(key, label, re.compile(match), re.compile(exclude) if exclude else None)


CATEGORIES: list[Category] = [
    _cat(
        "maso",
        "Maso",
        r"kurec|kure\b|kuraci|vepr|hovez|hoved|\bkrut(i|a|e\b|ich)|kachn|husa|husi\b|maso|masov|gulas|svickov"
        r"|rizek|karbanat|sunk|klobas|parek|parky|spekacek|uzen|slanin|salam|\bmlet|sekan|jatr|spek|bucek|rolad"
        r"|plec\b|kyta|ragu|drubez|telec|jehn|kralic|cordon|kordon|nugetk|nugget|bolonsk",
        exclude=r"bezmas",
    ),
    _cat("ryba", "Ryby", r"\bryb|losos|tresk|pstruh|\bsled|\bkapr|tunak|makrel|hoki|pangas|morsk|sardink|zubac"),
    _cat(
        "lusteniny",
        "Luštěniny",
        r"cocka|cocko|cockov|hrach|hrachov|fazol|cizrn|sojov|soja|tofu|hummus|lusteninov|cervena cocka",
        exclude=r"fazolove lusk|lusky",
    ),
    _cat(
        "vejce",
        "Vejce",
        r"vejce|vajec|vajic|omelet|volske|michan\w* vejce|sazen\w* vejce",
        exclude=r"vajecn\w* (nudl|testovin|tarhon)",
    ),
    _cat(
        "sladke",
        "Sladké",
        r"palacink|livan|buchtick|buchta|kolac|babovk|nakyp|pudink|puding|zavin|makov|ovocn\w* knedl"
        r"|knedl\w* (s ovoc|jahod|boruvk|svestk)|tvarohov\w* knedl|jahodov|boruvkov|mlecn\w* ryze|ryzov\w* nakyp"
        r"|krupicov\w* kase|ovesn\w* kase|musli|dezert|marmelad|lekvar|griesov|zmrzlin",
    ),
]

MEATLESS_KEY = "bezmase"
MEATLESS_LABEL = "Bezmasé"

# Všechny kategorie včetně odvozené – hodí se pro UI a statistiky.
ALL_TAGS: list[TagInfo] = [TagInfo(key=c.key, label=c.label) for c in CATEGORIES] + [
    TagInfo(key=MEATLESS_KEY, label=MEATLESS_LABEL)
]


def estimate_tags(name: str) -> list[str]:
    """Vrátí klíče kategorií, které sedí na název jídla."""
    text = fold(name)
    tags = [c.key for c in CATEGORIES if c.match.search(text) and not (c.exclude and c.exclude.search(text))]
    if "maso" not in tags and "ryba" not in tags:
        tags.append(MEATLESS_KEY)
    return tags
