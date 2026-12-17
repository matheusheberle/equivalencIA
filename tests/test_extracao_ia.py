import io
import json
import urllib.error
import unittest
from unittest import mock

from docx import Document

from services import extracao_historico, extracao_ia
from services.extracao_ia import anonimizar


def _docx(linhas):
    documento = Document()
    for linha in linhas:
        documento.add_paragraph(linha)
    saida = io.BytesIO()
    documento.save(saida)
    return saida.getvalue()


HISTORICO_DESCONHECIDO = [
    "PONTIFÍCIA UNIVERSIDADE - HISTÓRICO ESCOLAR",
    "Nome: João Pedro de Souza Lima   RA: 2020.123.456   CPF: 123.456.789-00",
    "Nascimento: 21/10/1996   e-mail: joao.lima@exemplo.com",
    "Estrutura de     Estruturas     8.30   90   2021/1   Aprovado",
    "Dados            Prof. LANGARO",
]


class AnonimizacaoTest(unittest.TestCase):
    def test_remove_identificadores_do_aluno(self):
        texto = anonimizar("\n".join(HISTORICO_DESCONHECIDO), "João Pedro de Souza Lima", "2020123456")
        for dado in ("João", "Joao", "Pedro", "Souza", "Lima", "2020.123.456", "123.456.789-00",
                     "21/10/1996", "joao.lima@exemplo.com"):
            self.assertNotIn(dado, texto)
        self.assertIn("[ALUNO]", texto)
        self.assertIn("[RA]", texto)
        self.assertIn("[CPF]", texto)

    def test_preserva_dados_academicos(self):
        texto = anonimizar("\n".join(HISTORICO_DESCONHECIDO), "João Pedro de Souza Lima", "2020123456")
        for dado in ("Estruturas", "8.30", "90", "2021/1", "Aprovado"):
            self.assertIn(dado, texto)

    def test_ignora_acentos_e_maiusculas_no_nome(self):
        self.assertEqual(anonimizar("ALUNO: JOAO LIMA", "João Lima"), "ALUNO: [ALUNO] [ALUNO]")


class NormalizacaoTest(unittest.TestCase):
    def test_valida_campos_devolvidos(self):
        itens = [
            {"codigo": None, "nome": "Estrutura de Dados", "nota": "8,3", "carga_horaria": 90,
             "periodo": "2021/1", "situacao": "Aprovado"},
            {"nome": "x"},
            {"nome": "Ética", "nota": "abc", "carga_horaria": 5000, "situacao": "Ótimo"},
            "lixo",
        ]
        registros = extracao_ia._normalizar(itens)
        self.assertEqual(len(registros), 2)
        self.assertEqual(registros[0]["nota"], "8.3")
        self.assertEqual(registros[0]["carga_horaria"], "90")
        self.assertIsNone(registros[1]["nota"])
        self.assertIsNone(registros[1]["carga_horaria"])
        self.assertIsNone(registros[1]["situacao"])


@mock.patch.dict("os.environ", {"AI_PROVIDER": "gemini", "GEMINI_API_KEY": "teste"})
class FluxoExtracaoTest(unittest.TestCase):
    def test_formato_desconhecido_usa_ia_com_texto_anonimizado(self):
        resposta = [{"nome": "Estrutura de Dados", "nota": "8.30", "carga_horaria": 90,
                     "periodo": "2021/1", "situacao": "Aprovado", "codigo": None}]
        with mock.patch.object(extracao_ia, "_chamar_gemini", return_value=resposta) as chamada:
            registros, aviso = extracao_historico.extrair_disciplinas(
                "historico.docx", _docx(HISTORICO_DESCONHECIDO),
                nome_aluno="João Pedro de Souza Lima", ra="2020123456",
            )
        enviado = chamada.call_args.args[0]
        self.assertNotIn("Souza", enviado)
        self.assertNotIn("123.456.789-00", enviado)
        self.assertEqual([r["nome"] for r in registros], ["Estrutura de Dados"])
        self.assertIn("IA", aviso)

    def test_falha_da_ia_volta_para_leitura_simples_com_aviso(self):
        with mock.patch.object(extracao_ia, "_chamar_gemini", side_effect=RuntimeError("HTTP 429")):
            registros, aviso = extracao_historico.extrair_disciplinas(
                "historico.docx", _docx(HISTORICO_DESCONHECIDO), nome_aluno="João Lima",
            )
        self.assertTrue(registros)
        self.assertIn("não respondeu", aviso)

    def test_ia_sem_disciplinas_nao_cai_na_leitura_simples(self):
        with mock.patch.object(extracao_ia, "_chamar_gemini", return_value=[]):
            registros, aviso = extracao_historico.extrair_disciplinas(
                "historico.docx", _docx(HISTORICO_DESCONHECIDO),
            )
        self.assertEqual(registros, [])
        self.assertIn("Não consegui identificar", aviso)

    def test_ia_desligada_por_variavel(self):
        with mock.patch.dict("os.environ", {"AI_HISTORY_EXTRACTION": "off"}), \
                mock.patch.object(extracao_ia, "_chamar_gemini") as chamada:
            extracao_historico.extrair_disciplinas("historico.docx", _docx(HISTORICO_DESCONHECIDO))
        chamada.assert_not_called()

    def test_formato_conhecido_nao_chama_ia(self):
        linhas = ["   1/2021   123456   ALGORITMOS          (80) H/A    APROVADO"]
        with mock.patch.object(extracao_historico, "PdfReader") as leitor, \
                mock.patch.object(extracao_ia, "_chamar_gemini") as chamada:
            leitor.return_value.pages = [mock.Mock(extract_text=mock.Mock(return_value="\n".join(linhas)))]
            registros, _ = extracao_historico.extrair_disciplinas("historico.pdf", b"%PDF")
        chamada.assert_not_called()
        self.assertEqual(registros[0]["codigo"], "123456")


class ChamadaGeminiTest(unittest.TestCase):
    def _resposta(self, corpo):
        resposta = mock.MagicMock()
        resposta.__enter__.return_value.read.return_value = json.dumps(corpo).encode()
        return resposta

    @mock.patch.dict("os.environ", {"GEMINI_API_KEY": "teste"})
    def test_pede_raciocinio_minimo_e_recua_se_o_modelo_recusar(self):
        ok = {"candidates": [{"finishReason": "STOP", "content": {"parts": [
            {"text": json.dumps({"disciplinas": [{"nome": "Ética"}]})}]}}]}
        erro400 = urllib.error.HTTPError("url", 400, "bad", {}, None)
        with mock.patch("urllib.request.urlopen", side_effect=[erro400, self._resposta(ok)]) as abrir:
            itens = extracao_ia._chamar_gemini("texto")
        enviados = [json.loads(c.args[0].data)["generationConfig"].get("thinkingConfig") for c in abrir.call_args_list]
        self.assertEqual(enviados, [{"thinkingLevel": "minimal"}, {"thinkingLevel": "low"}])
        self.assertEqual(itens, [{"nome": "Ética"}])

    @mock.patch.dict("os.environ", {"GEMINI_API_KEY": "teste", "GEMINI_MODEL": "principal"})
    def test_sobrecarga_repete_e_usa_modelo_reserva(self):
        ok = {"candidates": [{"content": {"parts": [{"text": json.dumps({"disciplinas": []})}]}}]}
        e503 = lambda: urllib.error.HTTPError("url", 503, "busy", {}, None)
        with mock.patch("urllib.request.urlopen", side_effect=[e503(), e503(), e503(), self._resposta(ok)]) as abrir, \
                mock.patch("time.sleep") as dormir:
            self.assertEqual(extracao_ia._chamar_gemini("texto"), [])
        modelos = [c.args[0].full_url.split("/models/")[1].split(":")[0] for c in abrir.call_args_list]
        self.assertEqual(modelos, ["principal"] * 3 + ["gemini-3.5-flash-lite"])
        self.assertEqual([c.args[0] for c in dormir.call_args_list], [3, 8])

    @mock.patch.dict("os.environ", {"GEMINI_API_KEY": "teste", "GEMINI_MODEL": "principal"})
    def test_tempo_esgotado_vai_direto_ao_modelo_reserva(self):
        ok = {"candidates": [{"content": {"parts": [{"text": json.dumps({"disciplinas": []})}]}}]}
        with mock.patch("urllib.request.urlopen", side_effect=[TimeoutError(), self._resposta(ok)]) as abrir, \
                mock.patch("time.sleep") as dormir:
            self.assertEqual(extracao_ia._chamar_gemini("texto"), [])
        modelos = [c.args[0].full_url.split("/models/")[1].split(":")[0] for c in abrir.call_args_list]
        self.assertEqual(modelos, ["principal", "gemini-3.5-flash-lite"])
        dormir.assert_not_called()

    @mock.patch.dict("os.environ", {"GEMINI_API_KEY": "teste"})
    def test_sobrecarga_persistente_explica_o_motivo(self):
        e503 = lambda *a, **k: (_ for _ in ()).throw(urllib.error.HTTPError("url", 503, "busy", {}, None))
        with mock.patch("urllib.request.urlopen", side_effect=e503), mock.patch("time.sleep"):
            with self.assertRaisesRegex(RuntimeError, "HTTP 503.*sobrecarregado"):
                extracao_ia._chamar_gemini("texto")

    @mock.patch.dict("os.environ", {"GEMINI_API_KEY": "teste"})
    def test_json_cortado_vira_erro_com_motivo(self):
        cortado = {"candidates": [{"finishReason": "MAX_TOKENS", "content": {"parts": [{"text": '{"disciplinas": [{"nome"'}]}}]}
        with mock.patch("urllib.request.urlopen", return_value=self._resposta(cortado)):
            with self.assertRaisesRegex(RuntimeError, "MAX_TOKENS"):
                extracao_ia._chamar_gemini("texto")


if __name__ == "__main__":
    unittest.main()
