import os
import unittest
from io import BytesIO

from docx import Document

from services.parecer_modelo import (
    DadosParecer, Equivalencia, _somar_semestres, caminho_modelo, preencher_modelo,
)

MODELO = os.path.join("documents", "modelos", "61927.docx")


class SemestresTest(unittest.TestCase):
    def test_soma_semestres(self):
        self.assertEqual(_somar_semestres("1/2025", 0), "1/2025")
        self.assertEqual(_somar_semestres("1/2025", 1), "2/2025")
        self.assertEqual(_somar_semestres("2/2025", 1), "1/2026")
        self.assertEqual(_somar_semestres("1/2025", 12), "1/2031")
        self.assertEqual(_somar_semestres("", 3), "")

    def test_sem_modelo_para_o_curso(self):
        self.assertIsNone(caminho_modelo("00000"))
        self.assertIsNone(caminho_modelo(None))


@unittest.skipUnless(os.path.isfile(MODELO), "modelo oficial não está no repositório")
class PreenchimentoTest(unittest.TestCase):
    def _texto(self, documento):
        saida = BytesIO()
        documento.save(saida)
        partes = []
        def tabelas(ts):
            for t in ts:
                for r in t.rows:
                    for c in r.cells:
                        partes.append(c.text)
                        tabelas(c.tables)
        doc = Document(BytesIO(saida.getvalue()))
        tabelas(doc.tables)
        partes += [p.text for p in doc.paragraphs]
        return "\n".join(partes)

    def test_preenche_cabecalho_equivalencias_e_situacao(self):
        dados = DadosParecer(
            nome="Aluna Teste", ra="123456", ingresso="2/2026", curso_codigo="61927", matriz="2025/1",
            curso_origem="ADS", situacao_origem="Transferência", procedencia="PUCPR",
            equivalencias=[
                Equivalencia("615301", "BANCO DE DADOS E SQL", "Banco de Dados I", "BD1", "2020/2", "9.13", "90"),
                # Código provisório no banco: encontra a linha pelo nome.
                Equivalencia("ES-SC-P6-03", "TESTE E QUALIDADE DE SOFTWARE", "Testes", "", "2021/2", "9", "90"),
                Equivalencia("XYZ", "NÃO EXISTE NO MODELO", "Outra", "", "2020/1", "8", "60"),
            ],
        )
        documento, sobras = preencher_modelo(MODELO, dados)
        texto = self._texto(documento)
        self.assertEqual([s.destino_nome for s in sobras], ["NÃO EXISTE NO MODELO"])
        for esperado in ("Aluna Teste", "123456", "2/2026", "Banco de Dados I", "BD1", "Testes",
                         "PUCPR", "CURSANDO 2/2026", "A CURSAR 1/2027", "2/2032"):
            self.assertIn(esperado, texto)
        self.assertNotIn("CURSANDO 1/2025", texto)
        self.assertEqual(texto.count("9.13"), 1)  # nota só do lado da origem
        self.assertIn("sem linha correspondente", texto)


class PeriodoDeEntradaTest(unittest.TestCase):
    def test_aluno_que_entra_no_terceiro_periodo(self):
        from services.parecer_modelo import _situacao_periodo
        dados = DadosParecer(nome="x", ingresso="1/2026", periodo_atual=3)
        self.assertEqual(_situacao_periodo(dados, 1), "A CURSAR")
        self.assertEqual(_situacao_periodo(dados, 3), "CURSANDO 1/2026")
        self.assertEqual(_situacao_periodo(dados, 4), "A CURSAR 2/2026")
        self.assertEqual(_situacao_periodo(dados, 5), "A CURSAR 1/2027")


@unittest.skipUnless(os.path.isfile(os.path.join("documents", "modelos", "61385.docx")), "modelo de ADS ausente")
class ModeloAdsTest(PreenchimentoTest):
    def test_preenche_modelo_de_ads(self):
        dados = DadosParecer(nome="Aluno Teste", ra="999", ingresso="1/2026", curso_codigo="61385", matriz="2024/1",
                             equivalencias=[Equivalencia("615260", "DESIGN FRONT END", "IHC", "", "2025/1", "8", "40")])
        documento, sobras = preencher_modelo(os.path.join("documents", "modelos", "61385.docx"), dados)
        texto = self._texto(documento)
        self.assertEqual(sobras, [])
        for esperado in ("Aluno Teste", "IHC", "CURSANDO 1/2026", "A CURSAR 2/2026", "2/2029", "2024/1"):
            self.assertIn(esperado, texto)


if __name__ == "__main__":
    unittest.main()
