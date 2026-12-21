from oknodojidelny.analysis.tags import estimate_tags


def test_maso_ryba_lusteniny_vejce_sladke():
    assert "maso" in estimate_tags("Vepřová svíčková na smetaně")
    assert "ryba" in estimate_tags("Pečený losos, kaše")
    assert "lusteniny" in estimate_tags("Čočka na kyselo, vejce")
    assert "vejce" in estimate_tags("Čočka na kyselo, vejce")
    assert "sladke" in estimate_tags("Palačinky s tvarohem")


def test_bezmase_je_ani_maso_ani_ryba():
    assert "bezmase" in estimate_tags("Zeleninové rizoto se sýrem")
    assert "bezmase" not in estimate_tags("Hovězí guláš")
    assert "bezmase" not in estimate_tags("Rybí prsty")


def test_falesne_poplachy():
    assert "maso" not in estimate_tags("Polévka hrachová s krutony")  # krutony nejsou krůta
    assert "ryba" not in estimate_tags("Kuřecí filé na grilu")  # filé není ryba
    assert "lusteniny" not in estimate_tags("Fazolové lusky na smetaně")  # zelenina


def test_bezmase_v_nazvu_nevyvola_maso():
    assert "maso" not in estimate_tags("Bezmasé lasagne")
