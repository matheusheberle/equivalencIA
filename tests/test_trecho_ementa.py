import unittest

from api import main

PLANO = """SUMÁRIO
Métodos Ágeis em TI ........ 3
DevOps ........ 4
PLANO DE ENSINO
Disciplina: Métodos Ágeis em TI  Carga horária: 75h
EMENTA: Manifesto ágil, Scrum, Kanban, XP, cultura DevOps e integração com operações, métricas ágeis.
Disciplina: DevOps Carga horária: 75h
EMENTA: Versionamento, integração contínua, entrega contínua, containers e pipelines."""


class TrechoEmentaTest(unittest.TestCase):
    def test_recorta_cada_disciplina(self):
        trechos = main._syllabus_excerpts(PLANO, ["Métodos Ágeis em TI", "DevOps"])
        self.assertIn("Scrum", trechos["Métodos Ágeis em TI"])
        self.assertNotIn("containers", trechos["Métodos Ágeis em TI"])
        self.assertIn("containers", trechos["DevOps"])

    def test_nome_citado_dentro_de_outra_ementa_nao_corta(self):
        trechos = main._syllabus_excerpts(PLANO, ["Métodos Ágeis em TI", "DevOps"])
        self.assertIn("métricas ágeis", trechos["Métodos Ágeis em TI"])

    def test_disciplina_ausente_nao_tem_trecho(self):
        self.assertNotIn("Ética", main._syllabus_excerpts(PLANO, ["Ética", "DevOps"]))


if __name__ == "__main__":
    unittest.main()
