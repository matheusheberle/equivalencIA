# equivalencIA

Sistema interno para apoiar a coordenação acadêmica na análise de aproveitamento de disciplinas. O coordenador cadastra e localiza alunos, reúne histórico e planos, revisa os dados extraídos, avalia sugestões e emite o parecer. O aluno não usa esta interface.

## Aplicação React e API

O novo fluxo usa React/Vite no navegador, FastAPI para os serviços e mantém o PostgreSQL e as operações de domínio existentes em `database.py`.

```text
React (frontend/) → FastAPI (api/) → PostgreSQL
                            ├──────→ extração de PDF/DOCX
                            └──────→ adaptador opcional de agente de equivalência
```

O código legado do Streamlit ainda está no repositório para execução local, mas o serviço publicado pelo Docker usa React e FastAPI; ele não inicia o `app.py`.

### Publicar um link gratuito no Render

O `render.yaml` e o `Dockerfile` publicam a interface React e a API FastAPI no mesmo serviço. O PostgreSQL fica em um serviço separado (por exemplo, no Render ou no Supabase); React não substitui o banco. No plano gratuito, o serviço do Render pode dormir após um período sem acessos e levar alguns segundos para acordar.

1. Envie o repositório para o GitHub e, no Render, crie um **Blueprint** conectado a esse repositório. O Render encontrará o `render.yaml` automaticamente.
2. No serviço criado, preencha `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` e `DB_PASSWORD` com os dados do banco de teste escolhido.
3. Para habilitar as sugestões com Gemini, crie uma chave no Google AI Studio e adicione `GEMINI_API_KEY` no Environment do Render. Não coloque a chave no GitHub. O Blueprint seleciona `gemini-3.8-flash` e a integração permanece sem chamadas até a chave ser configurada.
4. Aguarde o deploy concluir e abra a URL `.onrender.com` informada pelo Render. O login existente usa os coordenadores e unidades do banco conectado.

Não coloque senhas ou chaves no GitHub nem no `render.yaml`; informe os dados do banco nos Environment Variables do serviço Render. O `SESSION_SECRET` é gerado pelo Blueprint.

### Iniciar localmente

1. Crie/ative o ambiente virtual e instale as dependências Python:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

2. Configure `.env` com acesso ao PostgreSQL. Use `.env.example` como referência e não compartilhe credenciais.
3. Aplique uma vez, nesta ordem, as migrações `sql/migrations/auth_coordenacao.sql`, `sql/migrations/equivalencias_ia.sql` e `sql/migrations/ai_analysis_results.sql` no banco usado pelo projeto. A primeira cria as unidades e contas de coordenação e associa os dados existentes à unidade principal.
4. Defina `APP_ENV=development` durante testes locais e `SESSION_SECRET` no `.env` com um valor aleatório de pelo menos 32 caracteres. Para criar um valor no PowerShell: `py -c "import secrets; print(secrets.token_urlsafe(48))"`. O cadastro inicial aceita senha curta apenas em desenvolvimento; em produção, exige ao menos 12 caracteres.
5. Cadastre o primeiro acesso à coordenação sem colocar a senha no histórico do terminal:

```powershell
py scripts/create_coordinator.py
```

6. Inicie a API na raiz do repositório:

```powershell
uvicorn api.main:app --reload
```

7. Em outro terminal, inicie a interface React:

```powershell
cd frontend
pnpm install
pnpm run dev
```

A API aceita a origem `http://localhost:5173` por padrão. Para outro endereço, configure `FRONTEND_ORIGINS`. A URL da API pode ser definida no frontend com `VITE_API_URL` (por padrão, `http://localhost:8000/api`). Em produção, use HTTPS e `SESSION_COOKIE_SECURE=true`.

## Extração do histórico acadêmico (RF036–RF040)

A leitura de PDF usa `pypdf` para extrair texto com o modo de layout; DOCX é lido com `python-docx`, incluindo parágrafos e tabelas. O fluxo preserva código, nome, nota, carga horária, período e situação quando o parser os identifica. Campos ausentes ficam vazios e são apresentados como “Não identificado” para revisão do coordenador. O sistema não usa OCR; PDFs compostos apenas por imagem mostram um aviso e precisam ser enviados em versão pesquisável.

Arquivos alterados para esta correção:
- `services/extracao_historico.py`: preservar campos identificados e não eliminar disciplina sem carga horária.
- `frontend/src/App.jsx`: exibir os seis campos e sinalizar os que não foram encontrados.
- `README.md`: registrar estratégia, bibliotecas, limitação de OCR e arquitetura publicada.

A API e o banco já armazenam nota e período, então esta correção não exige alteração de esquema ou migração.

### Leitura por IA para formatos desconhecidos

Os formatos já conhecidos (histórico UNIPAR, histórico UNIOESTE e formulário de equivalência UNIPAR) continuam lidos por regras, sem enviar nada para fora do servidor. Quando o histórico tem outro layout e o Gemini está configurado, `services/extracao_ia.py` envia o texto do documento ao Gemini, que devolve as disciplinas em formato estruturado (código, nome, nota, carga horária, período e situação), juntando nomes quebrados em várias linhas e ignorando cabeçalho, professores, assinaturas e rodapé. A API valida cada campo antes de salvar e a interface avisa que a leitura foi feita por IA.

Antes do envio, o texto é anonimizado: nome e RA do aluno (vindos do cadastro da análise), CPF, RG, e-mails, telefones e datas completas viram marcadores como `[ALUNO]` e `[CPF]`. A anonimização é por padrões e pode não cobrir dados escritos de forma incomum; use documentos de teste ou autorizados. Quando o Google responde que está sobrecarregado (HTTP 429 ou 5xx), o sistema tenta de novo após 3 e 8 segundos e, se continuar, usa o modelo de reserva `GEMINI_FALLBACK_MODEL` (padrão `gemini-3.5-flash-lite`). Se ainda assim o Gemini falhar, o sistema usa a leitura simples e avisa o coordenador com o motivo. Para desligar a leitura por IA, defina `AI_HISTORY_EXTRACTION=off`.

## Situação acadêmica na equivalência (RF044–RF045)

A validação usa `services/situacao_academica.py`: situações explicitamente aprovadas são elegíveis; reprovações são excluídas com o motivo; situações ausentes ou não reconhecidas ficam bloqueadas e aguardam correção. A API retorna o resultado e o motivo por disciplina para a interface React. A geração e o cadastro de sugestões continuam limitados às disciplinas confirmadas e aprovadas, e a conferência de carga horária segue aplicada.

Arquivos alterados:
- `api/main.py`: inclui classificação e motivo no retorno da extração.
- `frontend/src/App.jsx`: mostra o resultado e o motivo ao coordenador.
- `frontend/src/styles.css`: diferencia visualmente elegíveis, excluídas e bloqueadas, inclusive no tema noturno.
- `README.md`: registra a decisão técnica e os arquivos alterados.

Não foi necessária migração de banco: situação, confirmação e revisão já são persistidas.

## Comparação da carga horária (RF046–RF047)

Depois que o coordenador confirma o histórico, a etapa de análise permite selecionar uma disciplina de origem aprovada e uma disciplina de destino da unidade. O sistema compara as cargas usando a regra já aplicada à IA e às correspondências manuais: origem igual ou maior atende; origem menor não atende; valores ausentes ou inválidos ficam sem conclusão. A tela apresenta as duas cargas e o motivo, inclusive quando o critério não é atendido. Esta conferência informa a decisão ao coordenador e não cria uma equivalência automaticamente.

Arquivos alterados:
- `services/comparacao_carga_horaria.py`: regra compartilhada de comparação (já existente; reutilizada sem alteração).
- `api/main.py`: fornece opções do mesmo campus, valida aprovação/revisão e calcula o resultado.
- `frontend/src/api.js`: conecta a interface aos novos recursos da API.
- `frontend/src/App.jsx`: permite escolher as disciplinas e visualizar cargas, resultado e motivo.
- `frontend/src/styles.css`: apresenta os resultados de forma distinta, inclusive no tema noturno.
- `README.md`: registra a regra e as decisões técnicas.

Não é necessária migração de banco: os dados de carga horária já estão persistidos. A comparação pode ser consultada para qualquer disciplina destino da unidade, inclusive quando a carga da origem é insuficiente; apenas as equivalências aptas continuam liberadas para sugestão ou cadastro.

## Fluxo da coordenação

1. Localizar um cadastro de aluno ou cadastrar um novo. O mesmo cadastro pode ser reutilizado em várias análises; RA é opcional.
2. Registrar instituição, curso e situação de origem.
3. Selecionar um curso de referência e sua matriz e informar o período de ingresso. A análise de IA compara com as disciplinas da matriz escolhida; a correspondência manual pode usar qualquer curso/matriz da unidade.
4. Anexar o histórico (PDF ou DOCX) e os planos/ementas da origem (PDF ou DOCX) com conteúdo e carga horária para uma análise acadêmica mais confiável.
5. Extrair e revisar as disciplinas do histórico. Dados não identificados permanecem para correção do coordenador; documentos digitalizados sem camada de texto não têm OCR.
6. Confirmar os dados, consultar sugestões quando um adaptador de IA estiver conectado ou registrar uma correspondência manual. Só disciplinas explicitamente aprovadas e com carga de origem igual ou superior à carga de destino podem ser associadas.
7. Aprovar, rejeitar ou deixar pendente cada item e conferir a prévia do parecer.
8. Gerar o DOCX com itens aprovados, não aprovados e pendentes.

A IA é uma fonte de sugestões. A decisão acadêmica continua com o coordenador. A interface continua o fluxo mesmo quando a IA ainda não foi conectada.

## Comparação de conteúdo com IA

A integração usa `services/equivalencia_agent.py`, adaptador REST `GeminiAgent`, com `GEMINI_MODEL` (no Render, `gemini-3.8-flash`). Antes da chamada, a API exige histórico confirmado, disciplina de origem revisada e aprovada, carga horária suficiente, plano de origem com texto legível e conteúdo cadastrado nas disciplinas de destino. O Gemini compara ementas, tópicos, objetivos e carga horária; nome semelhante, sozinho, não é evidência.

O sistema envia ao Gemini o texto dos planos de origem e os dados acadêmicos usados na comparação; o nome e o RA do aluno não são enviados. Na leitura de históricos de formato desconhecido, o texto do histórico também é enviado, depois de anonimizado (veja “Leitura por IA para formatos desconhecidos”). A cota gratuita pode mudar. Use somente documentos de teste autorizados.

A comparação é feita em lotes de até `AI_BATCH_SIZE` disciplinas de origem (padrão 6), e cada disciplina e ementa vai uma única vez na requisição, com os pares aptos referenciados por id. Lotes que falharem não descartam os demais; a mensagem indica quantos ficaram pendentes. A resposta estruturada diferencia `matched`, `no_match` e `insufficient_data`, trazendo mensagem, justificativa, confiança e evidências (tópicos de origem e destino, sobreposição, carga horária e limitações). A API valida se os pares retornados estavam entre os candidatos autorizados. A interface mostra separadamente falta de dados, ausência de correspondência, falta de pares aptos, IA indisponível e falha; oferece nova tentativa quando a IA está indisponível ou falha. Sugestões começam pendentes e somente ações do coordenador aprovam ou rejeitam. Uma nova execução não apaga decisões humanas existentes.

Resultados e tentativas são associados à análise na tabela `analise_ia_resultado`, com status, serviço, modelo, mensagem e data. A migração `sql/migrations/ai_analysis_results.sql` precisa ser aplicada ao PostgreSQL antes da publicação para persistir esses estados. Sem a migração, a API continua respondendo, mas registra aviso e não consegue manter o estado após reabrir a análise.

Arquivos desta implementação:
- `services/equivalencia_agent.py`: critérios, saída estruturada e status de conteúdo.
- `api/main.py`: verificações de dados, validação da resposta, preservação de decisões e persistência do resultado.
- `frontend/src/App.jsx`: mensagens distintas, exibição do resultado e nova tentativa.
- `frontend/src/styles.css`: apresentação visual dos estados.
- `sql/migrations/ai_analysis_results.sql`: armazenamento dos resultados e tentativas.
- `README.md`: serviço/modelo, critérios, integração e instruções da migração.

## Parecer institucional

Quando existe um modelo oficial para o curso de destino em `documents/modelos/<código do curso>.docx` (por exemplo `61927.docx`, Engenharia de Software), o botão de baixar parecer preenche esse formulário (`services/parecer_modelo.py`): nome, RA, ingresso, código do curso, matriz, prazo máximo (lido do próprio modelo) e a origem dos aproveitamentos no cabeçalho; em cada linha de disciplina UNIPAR com equivalência aprovada, o lado da origem recebe ano, código, nome, nota e carga horária, e a nota é repetida na coluna da UNIPAR. As demais linhas recebem "CURSANDO" ou "A CURSAR" com o semestre calculado a partir do ingresso. A linha é encontrada pelo código da disciplina e, se o código não bater, pelo nome; equivalências sem linha no modelo são listadas ao fim do documento. Os modelos guardados aqui não podem conter dados de alunos.

Sem modelo para o curso, a API usa `REPORT_TEMPLATE_PATH` (marcadores como `{{student_name}}`) ou gera um documento provisório.

## Banco e dados

A API reaproveita conexões com um pool (`psycopg_pool`, até `DB_POOL_MAX` conexões, padrão 5), porque abrir uma conexão nova com um banco remoto custa centenas de milissegundos. Defina `DB_POOL=off` para voltar a abrir uma conexão por uso.

`sql/schema.sql` descreve uma base nova. Migrações em `sql/migrations/` são incrementais e devem ser aplicadas uma única vez na base existente apropriada. Para o fluxo React, execute `sql/migrations/auth_coordenacao.sql` e `sql/migrations/equivalencias_ia.sql`. A migração não é executada automaticamente pela API.

Arquivos enviados permanecem associados à análise no PostgreSQL. Há limite padrão de 20 MB por documento, configurável em `MAX_DOCUMENT_BYTES`.

## Requisitos do documento recebido

O arquivo `requisitos-aproveitamento-disciplinas.docx` define uma visão de produto voltada a coordenadores e administradores. A aplicação já oferece login institucional, escolha de unidade, sessão protegida e separação de alunos, cursos e análises por unidade. O perfil administrativo avançado, importação Excel/CSV, trilha de auditoria completa e exportação PDF continuam como próximos incrementos.

## Estrutura principal

```text
api/                       API FastAPI
frontend/                  Interface React/Vite da coordenação
services/equivalencia_agent.py  Contrato do agente de IA
services/documentos.py     Validação e leitura de PDF/DOCX
sql/migrations/             Migrações incrementais do PostgreSQL
app.py                      Interface Streamlit anterior
```

## Segurança e privacidade

Use somente dados de teste ao desenvolver. Os pareceres enviados são documentos identificáveis e devem permanecer fora do Git. O acesso usa cookie `HttpOnly`, assinatura HMAC e senha com PBKDF2; cada coordenador é associado a uma unidade e as rotas de análise verificam a unidade proprietária. Configure segredos fortes e HTTPS antes de disponibilizar em ambiente real; CORS não substitui controle de acesso.

No Supabase, todas as tabelas do schema `public` devem ficar com Row Level Security ligado e sem políticas, para que a API pública (chave `anon`) não leia nem altere nada; o app conecta como `postgres` e não é afetado. Depois de qualquer migração que crie tabela, rode `sql/migrations/026_rls_todas_tabelas.sql`.
