import unittest
from unittest import mock

from api import main


class ToleranciaTest(unittest.TestCase):
    def test_origem_maior_ou_igual_sem_tolerancia(self):
        r = main._workload_fit("90", "80")
        self.assertTrue(r["atendido"])
        self.assertFalse(r["tolerancia"])

    def test_dentro_da_tolerancia(self):
        r = main._workload_fit("75", "80")
        self.assertTrue(r["atendido"])
        self.assertTrue(r["tolerancia"])
        self.assertIn("75", r["motivo"])

    def test_fora_da_tolerancia(self):
        self.assertFalse(main._workload_fit("60", "80")["atendido"])

    def test_tolerancia_zero_volta_a_regra_estrita(self):
        with mock.patch.object(main, "AI_WORKLOAD_TOLERANCE", 0):
            self.assertFalse(main._workload_fit("75", "80")["atendido"])

    def test_marca_evidencia_dos_pares_na_tolerancia(self):
        contexto = {"candidates": [{"source": {"id": 1}, "target": {"id": 2},
                                    "workload_check": {"within_tolerance": True, "reason": "75h abaixo de 80h"}}]}
        sugestoes = [{"source_id": 1, "target_id": 2, "evidence": {"limitations": "nada"}}]
        main._mark_tolerance(sugestoes, contexto)
        self.assertTrue(sugestoes[0]["evidence"]["workload_tolerance"])
        self.assertTrue(sugestoes[0]["evidence"]["limitations"].startswith("ATENÇÃO: 75h"))

    def test_nome_normalizado_para_busca_no_plano(self):
        self.assertEqual(main._normalize_name("Métodos  Ágeis em\nTI"), "metodos ageis em ti")


if __name__ == "__main__":
    unittest.main()
