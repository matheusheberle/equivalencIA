import unittest

from api.main import ORIGIN_COURSES, _merge_suggestions


class SugestoesOrigemTest(unittest.TestCase):
    def test_usados_primeiro_sem_repetir(self):
        resultado = _merge_suggestions(["PUCPR", "  Ciência  da Computação "], ["pucpr", "UTFPR", "Ciência da Computação"])
        self.assertEqual(resultado, ["PUCPR", "Ciência da Computação", "UTFPR"])

    def test_ignora_vazios(self):
        self.assertEqual(_merge_suggestions(["", None, "  "], ["ADS"]), ["ADS"])

    def test_lista_inicial_de_cursos(self):
        self.assertIn("Análise e Desenvolvimento de Sistemas", ORIGIN_COURSES)


if __name__ == "__main__":
    unittest.main()
