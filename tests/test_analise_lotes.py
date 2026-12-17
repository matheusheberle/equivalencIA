import json
import unittest
from unittest import mock

from api import main
from services import equivalencia_agent


def _candidato(fonte, destino, ementa="Ementa longa " * 40):
    return {
        "source": {"id": fonte, "name": f"Origem {fonte}", "hours": "90"},
        "target": {"id": destino, "name": f"Destino {destino}", "hours": "80", "course": "ADS",
                   "course_code": "61385", "matrix": "2024/1", "syllabus": ementa,
                   "content": None, "objectives": None},
    }


def _contexto(fontes, destinos):
    return {
        "origin": {"course": "Sistemas"},
        "source_plans": [{"text": "Plano da origem"}],
        "candidates": [_candidato(f, d) for f in fontes for d in destinos],
    }


class AgenteFalso:
    def __init__(self, respostas):
        self.respostas = list(respostas)
        self.lotes = []

    def analyze(self, contexto):
        self.lotes.append(sorted({c["source"]["id"] for c in contexto["candidates"]}))
        resposta = self.respostas.pop(0)
        if isinstance(resposta, Exception):
            raise resposta
        return resposta(contexto) if callable(resposta) else resposta


def _sugere_primeiro_par(contexto):
    par = contexto["candidates"][0]
    return {"status": "matched", "message": "ok", "suggestions": [{
        "source_id": par["source"]["id"], "target_id": par["target"]["id"], "confidence": 0.8,
        "rationale": "Conteúdo equivalente", "evidence": {}}]}


SEM_CORRESPONDENCIA = {"status": "no_match", "message": "nada", "suggestions": []}


@mock.patch.object(main, "AI_BATCH_PAUSE", 0)
@mock.patch.object(main, "AI_BATCH_SIZE", 6)
class LotesTest(unittest.TestCase):
    def test_divide_disciplinas_de_origem_em_lotes(self):
        agente = AgenteFalso([_sugere_primeiro_par, SEM_CORRESPONDENCIA, _sugere_primeiro_par])
        with mock.patch.object(main, "_save_suggestions") as salvar:
            status, mensagem = main._run_ai_batches(1, agente, _contexto(range(1, 15), [100, 101]), "gemini", "m")
        self.assertEqual(agente.lotes, [[1, 2, 3, 4, 5, 6], [7, 8, 9, 10, 11, 12], [13, 14]])
        self.assertEqual(salvar.call_count, 2)
        self.assertEqual(status, "matched")
        self.assertIn("2 sugestão", mensagem)

    def test_lote_com_falha_nao_descarta_os_outros(self):
        agente = AgenteFalso([_sugere_primeiro_par, RuntimeError("Gemini retornou HTTP 503")])
        with mock.patch.object(main, "_save_suggestions") as salvar:
            status, mensagem = main._run_ai_batches(1, agente, _contexto(range(1, 9), [100]), "gemini", "m")
        salvar.assert_called_once()
        self.assertEqual(status, "matched")
        self.assertIn("1 de 2 lote(s) não foram concluídos", mensagem)

    def test_todos_os_lotes_falham_propaga_o_erro(self):
        agente = AgenteFalso([RuntimeError("a"), RuntimeError("b")])
        with mock.patch.object(main, "_save_suggestions"), self.assertRaisesRegex(RuntimeError, "b"):
            main._run_ai_batches(1, agente, _contexto(range(1, 9), [100]), "gemini", "m")

    def test_sugestao_fora_do_lote_e_descartada_sem_perder_as_validas(self):
        def mistura(contexto):
            par = contexto["candidates"][0]
            return {"status": "matched", "message": "ok", "suggestions": [
                {"source_id": 99, "target_id": 100, "confidence": 0.5, "rationale": "x", "evidence": {}},
                {"source_id": par["source"]["id"], "target_id": par["target"]["id"], "confidence": 0.9,
                 "rationale": "Conteúdo equivalente", "evidence": {}},
                {"source_id": par["source"]["id"], "target_id": par["target"]["id"], "confidence": 0.9,
                 "rationale": "repetida", "evidence": {}}]}
        agente = AgenteFalso([mistura])
        with mock.patch.object(main, "_save_suggestions") as salvar:
            status, mensagem = main._run_ai_batches(1, agente, _contexto([1], [100]), "gemini", "m")
        self.assertEqual(status, "matched")
        self.assertEqual(len(salvar.call_args[0][1]), 1)
        self.assertNotIn("não foram concluídos", mensagem)

    def test_so_sugestoes_invalidas_vira_sem_correspondencia(self):
        agente = AgenteFalso([{"status": "matched", "message": "ok", "suggestions": [
            {"source_id": 99, "target_id": 100, "confidence": 0.5, "rationale": "x", "evidence": {}}]}])
        with mock.patch.object(main, "_save_suggestions") as salvar:
            status, _ = main._run_ai_batches(1, agente, _contexto([1], [100]), "gemini", "m")
        salvar.assert_not_called()
        self.assertEqual(status, "no_match")

    def test_lote_sobrecarregado_e_repetido_uma_vez(self):
        agente = AgenteFalso([RuntimeError("Gemini retornou HTTP 503; serviço sobrecarregado"), _sugere_primeiro_par])
        with mock.patch.object(main, "_save_suggestions") as salvar, mock.patch.object(main.time, "sleep") as dormir:
            status, mensagem = main._run_ai_batches(1, agente, _contexto([1], [100]), "gemini", "m")
        salvar.assert_called_once()
        dormir.assert_called_once_with(main.AI_BATCH_RETRY_PAUSE)
        self.assertNotIn("não foram concluídos", mensagem)

    def test_disciplina_pulada_e_reanalisada_sozinha(self):
        def lote(contexto):
            par = contexto["candidates"][0]
            return {"status": "matched", "message": "ok", "suggestions": [{
                "source_id": par["source"]["id"], "target_id": par["target"]["id"], "confidence": 0.9,
                "rationale": "Equivalente", "evidence": {}}],
                "source_reviews": [{"source_id": par["source"]["id"], "verdict": "match", "reason": "ok"},
                                   {"source_id": 2, "verdict": "no_match", "reason": "Sem destino parecido."}]}

        def sozinha(contexto):
            par = contexto["candidates"][0]
            return {"status": "matched", "message": "ok", "suggestions": [{
                "source_id": par["source"]["id"], "target_id": par["target"]["id"], "confidence": 0.8,
                "rationale": "Achou na reanálise", "evidence": {}}],
                "source_reviews": [{"source_id": par["source"]["id"], "verdict": "match", "reason": "ok"}]}
        agente = AgenteFalso([lote, sozinha])
        with mock.patch.object(main, "_save_suggestions") as salvar, \
                mock.patch.object(main, "_save_source_reviews") as pareceres:
            status, mensagem = main._run_ai_batches(1, agente, _contexto([1, 2, 3], [100]), "gemini", "m")
        self.assertEqual(agente.lotes, [[1, 2, 3], [3]])
        self.assertEqual(salvar.call_count, 2)
        verdicts, covered = pareceres.call_args[0][1], pareceres.call_args[0][2]
        self.assertEqual(verdicts, {2: ("no_match", "Sem destino parecido.")})
        self.assertEqual(covered, {1, 3})
        self.assertIn("2 sugestão", mensagem)

    def test_reanalise_sem_par_guarda_motivo(self):
        lote = {"status": "no_match", "message": "nada", "suggestions": [], "source_reviews": []}
        sozinha = {"status": "insufficient_data", "message": "x", "suggestions": [],
                   "source_reviews": [{"source_id": 1, "verdict": "insufficient_data", "reason": "Ementa curta."}]}
        agente = AgenteFalso([lote, sozinha])
        with mock.patch.object(main, "_save_suggestions"), \
                mock.patch.object(main, "_save_source_reviews") as pareceres:
            main._run_ai_batches(1, agente, _contexto([1], [100]), "gemini", "m")
        self.assertEqual(pareceres.call_args[0][1], {1: ("insufficient_data", "Ementa curta.")})

    def test_pausa_entre_lotes(self):
        agente = AgenteFalso([SEM_CORRESPONDENCIA] * 3)
        with mock.patch.object(main, "_save_suggestions"), mock.patch.object(main, "AI_BATCH_PAUSE", 6), \
                mock.patch.object(main.time, "sleep") as dormir:
            main._run_ai_batches(1, agente, _contexto(range(1, 15), [100]), "gemini", "m")
        self.assertEqual([c.args[0] for c in dormir.call_args_list], [6, 6])

    def test_sem_correspondencias(self):
        agente = AgenteFalso([SEM_CORRESPONDENCIA])
        with mock.patch.object(main, "_save_suggestions"):
            status, _ = main._run_ai_batches(1, agente, _contexto([1, 2], [100]), "gemini", "m")
        self.assertEqual(status, "no_match")


@mock.patch.dict("os.environ", {"GEMINI_API_KEY": "teste"})
class PayloadTest(unittest.TestCase):
    def test_cada_ementa_vai_uma_vez(self):
        contexto = _contexto(range(1, 7), range(100, 140))
        resposta = {"candidates": [{"content": {"parts": [{"text": json.dumps(SEM_CORRESPONDENCIA)}]}}]}
        with mock.patch.object(equivalencia_agent, "_enviar_com_tentativas", return_value=resposta) as enviar:
            equivalencia_agent.GeminiAgent().analyze(contexto)
        corpo = enviar.call_args.args[2]
        payload = json.loads(corpo["contents"][0]["parts"][0]["text"])
        self.assertEqual(len(payload["target_disciplines"]), 40)
        self.assertEqual(len(payload["source_disciplines"]), 6)
        self.assertEqual(len(payload["eligible_pairs_source_id_target_id"]), 240)
        self.assertEqual(enviar.call_args.kwargs["niveis"], ("low", None))
        tamanho = len(corpo["contents"][0]["parts"][0]["text"])
        ementa = len(contexto["candidates"][0]["target"]["syllabus"])
        self.assertLess(tamanho, ementa * 60)  # antes: uma cópia por par (240 cópias)


if __name__ == "__main__":
    unittest.main()
