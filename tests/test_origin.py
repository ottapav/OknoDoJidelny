import pytest

from oknodojidelny.analysis.origin import estimate_origin
from oknodojidelny.util.text import clean_name, find_marker


def test_explicitni_v_a_p_maji_prednost_pred_heuristikou():
    v = estimate_origin("Smažený sýr, hranolky [V]")
    assert v.verdict == "vlastni"
    assert v.basis == "explicit"
    assert v.confidence == 1

    p = estimate_origin("Domácí svíčková [P]")
    assert p.verdict == "polotovar"
    assert p.basis == "explicit"


def test_znacka_je_tolerantni_k_mezeram_a_velikosti_pismen():
    assert find_marker("Guláš [ v ]") == "V"
    assert find_marker("Guláš [p]") == "P"
    assert find_marker("Guláš") is None


def test_protichudne_znacky_se_ignoruji_a_jde_se_heuristikou():
    r = estimate_origin("Hranolky [V] [P]")
    assert r.basis == "heuristic"
    assert r.verdict == "polotovar"
    assert "zároveň" in r.reasons[0]


@pytest.mark.parametrize(
    "name",
    ["Kuřecí nugetky, bramborová kaše", "Rybí prsty, brambory", "Smažený sýr, hranolky", "Pizza šunková"],
)
def test_typicke_polotovary(name):
    assert estimate_origin(name).verdict == "polotovar"


@pytest.mark.parametrize(
    "name",
    [
        "Hovězí guláš, houskový knedlík",
        "Svíčková na smetaně",
        "Domácí palačinky s tvarohem",
        "Vepřové na paprice, těstoviny",
    ],
)
def test_typicky_varena_jidla(name):
    assert estimate_origin(name).verdict == "vlastni"


def test_slabe_signaly_konci_jako_nejiste_ne_jako_falesna_jistota():
    r = estimate_origin("Obalovaný řízek, brambory")
    assert r.verdict == "nejiste"
    assert r.confidence < 0.5


def test_polevka_dostane_maly_bonus_ale_sama_verdikt_nezmeni():
    assert estimate_origin("Polévka bramborová", is_soup=True).verdict == "nejiste"
    assert estimate_origin("Polévka zeleninová", is_soup=True).verdict == "vlastni"


def test_bez_signalu_je_basis_none():
    r = estimate_origin("Chléb")
    assert (r.verdict, r.basis) == ("nejiste", "none")
    assert r.reasons == ["z názvu nelze původ poznat"]


def test_clean_name_odstrani_znacky_i_kody_alergenu_ale_ne_obycejne_zavorky():
    assert clean_name("Kuře na paprice (1a,3,7) [V]") == "Kuře na paprice"
    assert clean_name("Řízek (vepřový), brambory (1a)") == "Řízek (vepřový), brambory"
