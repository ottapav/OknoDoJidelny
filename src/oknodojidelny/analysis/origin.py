"""Odhad původu jídla: vlastní výroba (vařené) × polotovar × nejisté.

1. Pokud jídelna připsala značku ``[V]`` (vlastní výroba) nebo ``[P]`` (polotovar),
   bereme ji jako fakt (``basis = "explicit"``).
2. Jinak se sečtou váhy pravidel z tabulky ``RULES`` (``basis = "heuristic"``).
   Záporná váha = spíš polotovar / hotový výrobek, kladná = spíš se vaří.

Jde o ODHAD podle názvu jídla. Názvy sami o sobě původ neprozradí, proto u slabých
signálů raději vracíme "nejiste" než falešnou jistotu. Tabulku pravidel stačí
upravit nebo rozšířit – kód kolem se měnit nemusí.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

from ..model import Origin, OriginResult
from ..util.text import find_marker, fold


@dataclass(frozen=True)
class Rule:
    pattern: re.Pattern[str]
    weight: float
    reason: str


def _r(pattern: str, weight: float, reason: str) -> Rule:
    # Vzory se aplikují na text bez diakritiky a malými písmeny (viz ``fold``).
    return Rule(re.compile(pattern), weight, reason)


RULES: list[Rule] = [
    # --- silné signály: polotovar / hotový výrobek ---
    _r(r"nugetk|nugget", -2.5, "nugetky jsou typický mražený polotovar"),
    _r(r"rybi (prst|tycink)|rybi tycink|rybi prsty", -2.5, "rybí prsty/tyčinky jsou mražený polotovar"),
    _r(r"\bkroket", -2.5, "krokety bývají hotový polotovar"),
    _r(r"hranolk|americk\w+ brambor|bramborove (lupinky|tycinky|vlocky)", -2, "hranolky a podobné přílohy bývají mražený polotovar"),
    _r(r"smazen\w* syr|syrove tycink|hermelin.*(smazen|obalovan)", -2, "smažený sýr bývá mražený polotovar"),
    _r(r"cordon bleu|kordon blu", -1.5, "cordon bleu bývá hotový polotovar"),
    _r(r"pizza|pizz", -1.5, "pizza bývá z polotovaru"),
    _r(r"lasagn", -1.5, "lasagne bývají z polotovaru"),
    _r(r"parek|parky|spekacek|hot ?dog|klobas|salam", -1.5, "uzenina / hotový masný výrobek"),
    _r(r"instantn|z prasku|z pytlik|pytlikov", -2.5, "zmínka o instantním / práškovém základu"),
    _r(r"mrazen|hluboce zmrazen", -2.5, "zmínka o mraženém výrobku"),
    _r(r"pirohy|pirozk|taschen|taska\b", -1.5, "pirohy/taštičky bývají z polotovaru"),
    _r(r"bramborove (noky|knedl)|noky\b", -1, "bramborové noky/knedlíky bývají z polotovaru (prášku)"),
    _r(r"(?<!bramborove )\bknedlik", -0.5, "knedlíky se často kupují nebo dělají z prášku"),
    _r(r"bramborove (placky|pyre)|bramborova kase", -0.5, "kaše/placky se často dělají z prášku"),
    _r(r"rizek|karbanat", -0.5, "obalované maso se často kupuje předsmažené"),
    _r(r"obalovan|v testicku|v trene|trenych? (bulk|strouh)", -0.5, "obalované/v těstíčku – často hotový polotovar"),
    _r(
        r"dezert|jogurt|termix|pribinacek|tvarohov\w* dezert|ovocny jogurt|musli|cerealie|keks|susenk|oplatk"
        r"|bageta|sendvic|toast|tousty|croissant|rohlik|kobliha|donut",
        -1.5,
        "hotový / zakoupený výrobek",
    ),
    _r(r"zavin|kolac|buchtick", -0.5, "sladké pečivo se často kupuje hotové"),
    # --- signály: vaří se ---
    _r(r"domaci|po domacku", 2.5, "jídlo je označené jako domácí"),
    _r(r"vlastni (vyroba|vyrobk)|z vlastni", 3, "uvedena vlastní výroba"),
    _r(r"cerstv", 1, "zmínka o čerstvých surovinách"),
    _r(r"z vyvaru|vyvar", 1.5, "zmínka o vývaru"),
    _r(
        r"svickov|gulas|ragu|na smetane|na paprice|na cibulce|na houbach|na kmine|na divoko|po cikansku"
        r"|po mlynarsku|ve smetane|dusen|pecen|zapecen|rizoto|bramborak|kulajda|cesnecka|prisada|knedlo ?zelo",
        2,
        "typicky vařený / pečený pokrm",
    ),
    _r(r"\bkas[eiy]\b|omack|omacc", 0.5, "kaše/omáčka se obvykle vaří z surovin"),
    _r(r"salat|zelenin|mrkv|zeli\b|okurk|rajce|redkv", 1, "čerstvá zelenina / salát"),
]

# Polévky se obvykle vaří; slabý kladný signál.
SOUP_BONUS = (0.8, "polévky se ve školních jídelnách obvykle vaří")

# Prahy skóre pro verdikt.
THRESHOLD_SEMI = -1.5
THRESHOLD_OWN = 1.5


def _clamp01(x: float) -> float:
    return max(0.0, min(1.0, x))


def estimate_origin(name: str, *, is_soup: bool = False) -> OriginResult:
    """Odhadne původ jídla podle jeho názvu (včetně případných značek [V]/[P])."""
    # 1) explicitní značka od jídelny
    marker = find_marker(name)
    if marker == "V":
        return OriginResult(verdict=Origin.OWN, confidence=1, basis="explicit", reasons=["jídelna uvádí [V] – vlastní výroba"])
    if marker == "P":
        return OriginResult(verdict=Origin.SEMI, confidence=1, basis="explicit", reasons=["jídelna uvádí [P] – polotovar"])

    # 2) heuristika podle názvu
    text = fold(name)
    score = 0.0
    reasons: list[str] = []
    for rule in RULES:
        if rule.pattern.search(text):
            score += rule.weight
            reasons.append(rule.reason)
    if is_soup:
        score += SOUP_BONUS[0]
        reasons.append(SOUP_BONUS[1])
    if marker == "conflict":
        reasons.insert(0, "v názvu jsou značky [V] i [P] zároveň – ignoruji je")

    if score <= THRESHOLD_SEMI:
        verdict = Origin.SEMI
    elif score >= THRESHOLD_OWN:
        verdict = Origin.OWN
    else:
        verdict = Origin.UNSURE

    # Čím dál od prahů, tím vyšší jistota; strop 0.85, protože jde pořád o odhad.
    if verdict == Origin.UNSURE:
        confidence = _clamp01(0.3 + abs(score) * 0.05)
    else:
        confidence = _clamp01(min(0.85, 0.45 + (abs(score) - 1) * 0.12))

    return OriginResult(
        verdict=verdict,
        confidence=round(confidence, 2),
        basis="heuristic" if reasons else "none",
        reasons=reasons or ["z názvu nelze původ poznat"],
    )
