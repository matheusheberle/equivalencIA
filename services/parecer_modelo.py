"""Preenche o formulário oficial de análise curricular da UNIPAR.

O modelo (um .docx por curso, em documents/modelos/<código do curso>.docx) já
traz a matriz inteira: cada linha de disciplina UNIPAR tem o código na coluna 6
e o nome na coluna 7. Para cada disciplina com equivalência aprovada, o lado da
origem (colunas 1 a 5) recebe ano, código, nome, nota e carga horária; nas
demais, a coluna 3 recebe "CURSANDO x/aaaa" ou "A CURSAR x/aaaa" calculado a
partir do ingresso do aluno. O cabeçalho recebe nome, RA, ingresso e origem.
"""

import os
import re
import unicodedata
from dataclasses import dataclass, field

from docx import Document

PASTA_MODELOS = os.getenv("REPORT_TEMPLATES_DIR", "documents/modelos")

COL_ANO, COL_COD_ORIGEM, COL_DISC_ORIGEM, COL_NOTA_ORIGEM, COL_CH_ORIGEM = 1, 2, 3, 4, 5
COL_COD_UNIPAR, COL_DISC_UNIPAR = 6, 7  # a coluna NOTA da UNIPAR (11) fica em branco

_PERIODO = re.compile(r"^(\d+)\s*\.?\s*[ºªa°]?\s*Per[ií]odo", re.I)
_ROTULO_SITUACAO = re.compile(r"^(CURSANDO|A CURSAR)\b", re.I)


@dataclass
class Equivalencia:
    destino_codigo: str
    destino_nome: str
    origem_nome: str
    origem_codigo: str = ""
    origem_periodo: str = ""
    nota: str = ""
    carga: str = ""


@dataclass
class DadosParecer:
    nome: str
    ra: str = ""
    ingresso: str = ""  # "1/2025"
    curso_codigo: str = ""
    matriz: str = ""
    curso_origem: str = ""
    situacao_origem: str = ""
    procedencia: str = ""
    observacao: str = ""
    semestres_maximos: int = 0
    periodo_atual: int = 1
    equivalencias: list = field(default_factory=list)


def caminho_modelo(curso_codigo):
    """Modelo do curso, se existir; senão None (o sistema usa o parecer genérico)."""
    if not curso_codigo:
        return None
    caminho = os.path.join(PASTA_MODELOS, f"{curso_codigo}.docx")
    return caminho if os.path.isfile(caminho) else None


def _normalizar(texto):
    texto = unicodedata.normalize("NFKD", texto or "")
    texto = "".join(c for c in texto if not unicodedata.combining(c)).upper()
    return re.sub(r"[^A-Z0-9]+", " ", texto).strip()


def _somar_semestres(ingresso, n):
    """'1/2025' + 1 -> '2/2025'; + 2 -> '1/2026'."""
    m = re.fullmatch(r"([12])/(\d{4})", (ingresso or "").strip())
    if not m:
        return ""
    indice = int(m.group(2)) * 2 + int(m.group(1)) - 1 + n
    return f"{indice % 2 + 1}/{indice // 2}"


def _situacao_periodo(dados, periodo):
    """Como no formulário da coordenação: períodos anteriores ao de entrada ficam
    "A CURSAR"; o de entrada fica "CURSANDO <ingresso>"; os seguintes, "A CURSAR <semestre>"."""
    atual = dados.periodo_atual or 1
    if periodo < atual:
        return "A CURSAR"
    termo = _somar_semestres(dados.ingresso, periodo - atual)
    return f"{'CURSANDO' if periodo == atual else 'A CURSAR'} {termo}".strip()


def _definir_texto(celula, texto):
    """Troca o texto mantendo a formatação do primeiro trecho da célula."""
    paragrafos = celula.paragraphs
    primeiro = paragrafos[0]
    if primeiro.runs:
        primeiro.runs[0].text = texto
        for run in primeiro.runs[1:]:
            run.text = ""
    else:
        primeiro.add_run(texto)
    for paragrafo in paragrafos[1:]:
        for run in paragrafo.runs:
            run.text = ""


def _acrescentar(paragrafo, valor):
    """Acrescenta o valor depois do rótulo, no mesmo tamanho de letra do rótulo."""
    if not valor:
        return
    tamanho = next((r.font.size for r in paragrafo.runs if r.text.strip() and r.font.size), None)
    fonte = next((r.font.name for r in paragrafo.runs if r.text.strip() and r.font.name), None)
    run = paragrafo.add_run(" " + valor)
    run.bold = False
    if tamanho:
        run.font.size = tamanho
    if fonte:
        run.font.name = fonte


def _acrescentar_apos(run, valor):
    """Escreve o valor logo depois do rótulo do trecho ("Nome:" -> "Nome: Fulano")."""
    if valor:
        texto = run.text.rstrip()
        espacos = run.text[len(texto):]
        run.text = f"{texto} {valor}{espacos or ' '}"


def _celulas_unicas(linha):
    # Compara os próprios elementos: id() de proxies do lxml pode se repetir.
    vistas, resultado = set(), {}
    for indice, celula in enumerate(linha.cells):
        if celula._tc in vistas:
            continue
        vistas.add(celula._tc)
        resultado[indice] = celula
    return resultado


def _todas_as_tabelas(tabelas):
    for tabela in tabelas:
        yield tabela
        for linha in tabela.rows:
            for celula in linha.cells:
                yield from _todas_as_tabelas(celula.tables)


def _semestres_maximos_do_modelo(documento):
    """Lê "MÁXIMO: 12" do quadro de integralização do próprio modelo."""
    for tabela in _todas_as_tabelas(documento.tables[:1]):
        for linha in tabela.rows:
            for celula in linha.cells:
                m = re.search(r"M[AÁ]XIMO:\s*(\d+)", celula.text, re.I)
                if m:
                    return int(m.group(1))
    return 0


def _preencher_cabecalho(documento, dados):
    if not dados.semestres_maximos:
        dados.semestres_maximos = _semestres_maximos_do_modelo(documento)
    prazo = _somar_semestres(dados.ingresso, dados.semestres_maximos) if dados.semestres_maximos else ""
    valores_ingresso = {
        "SEMESTRE/ANO": dados.ingresso,
        "CODIGO CURSO": dados.curso_codigo,
        "MATRIZ": dados.matriz or "",
        "PERIODO SERIE": str(dados.periodo_atual),
        "PRAZO MAXIMO PARA CONCLUSAO": prazo,
    }
    rotulos = {
        "NOME": dados.nome,
        "RA": dados.ra,
        "CURSO": dados.curso_origem,
        "SITUACAO": dados.situacao_origem,
        "PROCEDENCIA": dados.procedencia,
    }
    vistos = set()
    for tabela in _todas_as_tabelas(documento.tables[:1]):
        linhas = tabela.rows
        for i, linha in enumerate(linhas):
            for celula in _celulas_unicas(linha).values():
                if celula._tc in vistos:
                    continue
                vistos.add(celula._tc)
                for paragrafo in celula.paragraphs:
                    texto = _normalizar(paragrafo.text)
                    if texto in rotulos and paragrafo.text.strip().endswith(":"):
                        _acrescentar(paragrafo, rotulos[texto])
                # Tabela "INGRESSO E CONCLUSÃO": rótulos numa linha, valores na seguinte.
                chave = _normalizar(celula.text).replace("SEMESTRE ANO", "SEMESTRE/ANO")
                if chave in valores_ingresso and i + 1 < len(linhas):
                    coluna = next(c for c, cel in _celulas_unicas(linha).items() if cel._tc is celula._tc)
                    abaixo = _celulas_unicas(linhas[i + 1]).get(coluna)
                    if abaixo is not None and valores_ingresso[chave]:
                        _definir_texto(abaixo, valores_ingresso[chave])
    if dados.observacao:
        documento.add_paragraph("Observação da coordenação: " + dados.observacao)


def _preencher_equivalencias(documento, dados):
    por_codigo, por_nome = {}, {}
    for eq in dados.equivalencias:
        por_codigo.setdefault(str(eq.destino_codigo).strip(), []).append(eq)
        por_nome.setdefault(_normalizar(eq.destino_nome), []).append(eq)
    usados, periodo = set(), None
    for tabela in documento.tables[1:]:
        for linha in tabela.rows:
            celulas = _celulas_unicas(linha)
            primeira = celulas.get(1)
            if primeira is not None and _normalizar(primeira.paragraphs[0].text) == "NOME N O":
                p = primeira.paragraphs[0]
                if p.runs:
                    _acrescentar_apos(p.runs[0], dados.nome)
                    _acrescentar_apos(p.runs[-1], dados.ra)
                for outra in celulas.values():
                    for paragrafo in outra.paragraphs:
                        if paragrafo.text.strip().upper().startswith("MATRIZ CURRICULAR") and paragrafo.text.strip().endswith(":"):
                            _acrescentar(paragrafo, (dados.matriz or "").replace("/", "-"))
                continue
            if COL_DISC_UNIPAR not in celulas:
                continue
            texto_unipar = celulas[COL_DISC_UNIPAR].text.strip()
            m = _PERIODO.match(texto_unipar)
            if m:
                periodo = int(m.group(1))
                continue
            codigo = celulas.get(COL_COD_UNIPAR).text.strip() if COL_COD_UNIPAR in celulas else ""
            if not texto_unipar or texto_unipar.upper() == "DISCIPLINA(S)" or periodo is None:
                continue
            achadas = por_codigo.get(codigo) or por_nome.get(_normalizar(texto_unipar)) or []
            if achadas:
                usados.update(id(eq) for eq in achadas)
                juntar = lambda campo: " / ".join(str(getattr(eq, campo) or "") for eq in achadas if getattr(eq, campo))
                _definir_texto(celulas[COL_ANO], juntar("origem_periodo"))
                _definir_texto(celulas[COL_COD_ORIGEM], juntar("origem_codigo"))
                _definir_texto(celulas[COL_DISC_ORIGEM], juntar("origem_nome"))
                _definir_texto(celulas[COL_NOTA_ORIGEM], juntar("nota"))
                _definir_texto(celulas[COL_CH_ORIGEM], juntar("carga"))
            elif COL_DISC_ORIGEM in celulas and _ROTULO_SITUACAO.match(celulas[COL_DISC_ORIGEM].text.strip()):
                _definir_texto(celulas[COL_DISC_ORIGEM], _situacao_periodo(dados, periodo))
    return [eq for eq in dados.equivalencias if id(eq) not in usados]


def preencher_modelo(caminho, dados):
    """Devolve (documento, equivalências que não acharam linha no modelo)."""
    documento = Document(caminho)
    _preencher_cabecalho(documento, dados)
    sobras = _preencher_equivalencias(documento, dados)
    if sobras:
        documento.add_paragraph(
            "Equivalências aprovadas sem linha correspondente no modelo: "
            + "; ".join(f"{eq.origem_nome} → {eq.destino_nome}" for eq in sobras)
        )
    return documento, sobras
