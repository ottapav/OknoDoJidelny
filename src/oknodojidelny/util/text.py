"""Drobné textové pomůcky sdílené analyzátory a parsery."""
from __future__ import annotations

import re
import unicodedata
from typing import Any

# Značky vlastní výroby / polotovaru, které jídelna může připsat: [V] a [P].
MARKER_RE = re.compile(r"\[\s*([VP])\s*\]", re.IGNORECASE)

_ALLERGEN_PAREN_RE = re.compile(r"\(\s*\d{1,2}[a-z]?(?:\s*[,;]\s*\d{1,2}[a-z]?)*\s*\)", re.IGNORECASE)


def fold(s: Any) -> str:
    """Zahodí diakritiku a převede na malá písmena: "Řízek" -> "rizek"."""
    decomposed = unicodedata.normalize("NFD", "" if s is None else str(s))
    return "".join(c for c in decomposed if not unicodedata.combining(c)).lower()


def find_marker(text: Any) -> str | None:
    """Najde explicitní značku. Vrací 'V', 'P', 'conflict' nebo None."""
    found = {m.group(1).upper() for m in MARKER_RE.finditer("" if text is None else str(text))}
    if not found:
        return None
    if len(found) > 1:
        return "conflict"
    return next(iter(found))


def clean_name(raw: Any) -> str:
    """Očistí název jídla pro zobrazení: odstraní [V]/[P] a závorku s kódy alergenů.

    "Kuře na paprice (1a,3,7) [V]" -> "Kuře na paprice". Obyčejné závorky zůstanou.
    """
    text = MARKER_RE.sub(" ", "" if raw is None else str(raw))
    text = _ALLERGEN_PAREN_RE.sub(" ", text)
    text = re.sub(r"\s+,", ",", text)
    return re.sub(r"\s{2,}", " ", text).strip()


def parse_allergens(value: Any) -> list[str]:
    """Vytáhne kódy alergenů z textu "1a,3,7" nebo "(1, 3, 7)" -> ["1", "3", "7"]."""
    if value is None:
        return []
    out: list[str] = []
    for code in re.findall(r"\d{1,2}", str(value)):
        if code not in out:
            out.append(code)
    return out


def to_iso_date(value: Any) -> str | None:
    """Z řetězce udělá ISO datum. Podporuje 2026-12-21, 21.12.2026, 21. 12. 2026, 21-12-2026."""
    s = ("" if value is None else str(value)).strip()
    m = re.search(r"(\d{4})-(\d{2})-(\d{2})", s)
    if m:
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
    m = re.search(r"(\d{1,2})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{4})", s)
    if m:
        return f"{m.group(3)}-{m.group(2).zfill(2)}-{m.group(1).zfill(2)}"
    return None
