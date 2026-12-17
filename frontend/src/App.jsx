import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity, ArrowDownToLine, ArrowLeft, ArrowRight, Building2, Check, CheckCircle2,
  ChevronDown, CircleHelp, Clock3, FileCheck2, FileText, GraduationCap,
  LayoutDashboard, ListChecks, LoaderCircle, Menu, Plus, Search,
  Settings2, ShieldCheck, Sparkles, Upload, UserRound, X, LogOut, LockKeyhole, Mail, Moon, Sun,
} from "lucide-react";
import {
  createAnalysis, decideSuggestion, downloadReport, extractHistory,
  createStudent, getAnalysis, getAnalyses, getCourses, getMatrices, requestAiAnalysis,
  searchStudents, updateStudent, addManualSuggestion, getCandidates, getPlanCoverage,
  saveHistoryReview, getSession, getUnits, login, logout, getOriginSuggestions,
  getWorkloadOptions, compareWorkload,
} from "./api";

const steps = [
  ["Aluno", "Identificação do aluno"],
  ["Origem do aproveitamento", "Instituição e curso de origem"],
  ["Destino", "Curso e matriz da universidade"],
  ["Documentos", "Histórico e planos de ensino"],
  ["Análise", "Leitura e comparação"],
  ["Revisão", "Decisão do coordenador"],
  ["Resultado", "Documento de aproveitamento"],
];

const emptyForm = {
  student_id: "", student_name: "", student_ra: "", origin_institution: "", origin_course: "",
  origin_status: "", target_course_id: "", target_matrix_id: "", term: "",
  history: null, plans: [],
};

function LoginPage({ onLogin }) {
  const [units, setUnits] = useState([]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [unitId, setUnitId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { getUnits().then((items) => { setUnits(items); if (items.length) setUnitId(String(items[0].id)); }).catch((e) => setError(e.message)); }, []);
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError("");
    try { await onLogin({ email: email.trim(), password, unit_id: Number(unitId) }); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <main className="login-page">
    <section className="login-brand-panel"><div className="login-brand"><span className="brand-mark"><GraduationCap size={23} /></span><span>equivalenc<span className="brand-accent">IA</span></span></div>
      <div className="login-story"><span className="login-eyebrow"><Sparkles size={14} /> GESTÃO ACADÊMICA</span><h1>Equivalências com clareza, do início ao parecer.</h1><p>Um espaço de trabalho para a coordenação organizar documentos, revisar evidências e acompanhar cada análise.</p>
        <div className="login-flow"><span>Cadastro</span><i /><span>Análise</span><i /><span>Revisão</span><i /><span>Parecer</span></div>
      </div><small className="login-footer">Ambiente institucional · Acesso restrito à coordenação</small>
    </section>
    <section className="login-form-panel"><form className="login-card" onSubmit={submit}>
      <span className="login-form-icon"><LockKeyhole size={19} /></span><div className="eyebrow">BEM-VINDA(O) DE VOLTA</div><h2>Entrar na coordenação</h2><p>Use seu e-mail institucional para continuar.</p>
      {error && <div className="login-error" role="alert">{error}</div>}
      <label className="login-field"><span>Unidade / campus</span><span className="login-input"><Building2 size={16} /><select value={unitId} onChange={(e) => setUnitId(e.target.value)} required disabled={!units.length}><option value="">{units.length ? "Selecione sua unidade" : "Nenhuma unidade disponível"}</option>{units.map((unit) => <option value={unit.id} key={unit.id}>{unit.name}</option>)}</select></span></label>
      <label className="login-field"><span>E-mail institucional</span><span className="login-input"><Mail size={16} /><input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nome@instituicao.edu.br" required /></span></label>
      <label className="login-field"><span>Senha</span><span className="login-input"><LockKeyhole size={16} /><input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Digite sua senha" required /></span></label>
      <button className="button button-primary login-submit" disabled={busy || !unitId}>{busy ? <LoaderCircle className="spin" size={16} /> : <LockKeyhole size={16} />} Entrar</button>
      <div className="login-secure"><ShieldCheck size={14} /> Sessão protegida · seus dados ficam associados à unidade selecionada</div>
    </form><small className="login-help">Problemas para acessar? Procure o administrador do sistema.</small></section>
  </main>;
}

function App() {
  const [theme, setTheme] = useState(() => window.localStorage.getItem("equivalencia-theme") || "light");
  const [user, setUser] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [screen, setScreen] = useState("home");
  const [analyses, setAnalyses] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(emptyForm);
  const [courses, setCourses] = useState([]);
  const [students, setStudents] = useState([]);
  const [matrices, setMatrices] = useState([]);
  const [busy, setBusy] = useState(false);
  const [aiRunning, setAiRunning] = useState(false);
  const [originOptions, setOriginOptions] = useState({ institutions: [], courses: [] });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [studentSearch, setStudentSearch] = useState("");
  const [showRegisterStudent, setShowRegisterStudent] = useState(false);
  const [editingStudent, setEditingStudent] = useState(null);
  const [registerBusy, setRegisterBusy] = useState(false);
  const [coordinatorNote, setCoordinatorNote] = useState("");

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem("equivalencia-theme", theme);
  }, [theme]);

  useEffect(() => {
    if (!error) return undefined;
    const timeoutId = window.setTimeout(() => setError(""), 5000);
    return () => window.clearTimeout(timeoutId);
  }, [error]);

  useEffect(() => {
    if (!notice) return undefined;
    const timeoutId = window.setTimeout(() => setNotice(""), 5000);
    return () => window.clearTimeout(timeoutId);
  }, [notice]);

  const refresh = async () => {
    try { setAnalyses(await getAnalyses()); } catch (e) { setError(e.message); }
  };
  useEffect(() => { getSession().then(setUser).catch(() => {}).finally(() => setAuthChecked(true)); }, []);
  useEffect(() => { if (user) { refresh(); getCourses().then(setCourses).catch(() => {}); searchStudents("").then(setStudents).catch(() => {}); } }, [user]);
  useEffect(() => { if (user) searchStudents(studentSearch).then(setStudents).catch(() => {}); }, [studentSearch, user]);
  useEffect(() => { if (user && step === 1) getOriginSuggestions().then(setOriginOptions).catch(() => {}); }, [user, step]);
  useEffect(() => {
    if (user && form.target_course_id) getMatrices(form.target_course_id).then(setMatrices).catch((e) => setError(e.message));
    else setMatrices([]);
  }, [form.target_course_id, user]);

  async function signIn(credentials) {
    await login(credentials);
    setUser(await getSession());
  }
  async function signOut() {
    await logout();
    setUser(null);
    setAnalyses([]);
    setCourses([]);
    setStudents([]);
  }

  const filtered = useMemo(() => analyses.filter((item) =>
    (item.student_name + " " + item.origin_course + " " + (item.protocol || item.id))
      .toLowerCase().includes(search.toLowerCase())), [analyses, search]);

  function change(key, value) { setForm((current) => ({ ...current, [key]: value })); }
  function openNew() {
    setForm(emptyForm); setStep(0); setActiveId(null); setAnalysis(null);
    setStudentSearch(""); setShowRegisterStudent(false); setError(""); setNotice(""); setScreen("wizard");
  }
  async function registerStudent() {
    if (!form.student_name.trim()) return setError("O nome do aluno é obrigatório.");
    setRegisterBusy(true); setError("");
    try {
      const student = await createStudent({ name: form.student_name.trim(), ra: form.student_ra.trim() });
      setForm((current) => ({ ...current, student_id: String(student.id), student_name: student.name, student_ra: student.ra || "" }));
      setStudents((current) => [student, ...current.filter((item) => item.id !== student.id)]);
      setShowRegisterStudent(false);
      setNotice("Cadastro do aluno salvo. Ele poderá ser usado em outras análises.");
    } catch (e) { setError(e.message); }
    finally { setRegisterBusy(false); }
  }
  async function saveStudentEdit() {
    if (!editingStudent?.name.trim()) return setError("O nome do aluno é obrigatório.");
    setRegisterBusy(true); setError("");
    try {
      const updated = await updateStudent(editingStudent.id, {
        name: editingStudent.name.trim(), ra: editingStudent.ra.trim(),
      });
      setStudents((current) => current.map((item) => item.id === updated.id ? updated : item));
      if (String(updated.id) === form.student_id) {
        setForm((current) => ({ ...current, student_name: updated.name, student_ra: updated.ra || "" }));
      }
      setEditingStudent(null); setNotice("Cadastro do aluno atualizado.");
    } catch (e) { setError(e.message); }
    finally { setRegisterBusy(false); }
  }
  async function openAnalysis(id) {
    setBusy(true); setError("");
    try {
      const data = await getAnalysis(id);
      setActiveId(id); setAnalysis(data);
      setStep(data.suggestions?.length
        ? (data.suggestions.every((s) => s.decision !== "pending") ? 6 : 5)
        : data.ai_result ? 5 : 4);
      setScreen("wizard");
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function continueStep() {
    setError(""); setNotice("");
    if (step === 0 && !form.student_id) return setError("Selecione ou cadastre o aluno antes de iniciar a análise.");
    if (step === 1 && (!form.origin_course || !form.origin_institution || !form.origin_status))
      return setError("Preencha instituição, curso e situação de origem.");
    if (step === 2 && (!form.target_course_id || !form.target_matrix_id))
      return setError("Selecione o curso e a matriz de destino.");
    if (step === 3) {
      if (!form.history) return setError("Anexe o histórico acadêmico para iniciar.");
      setBusy(true);
      try {
        const created = await createAnalysis(form);
        setActiveId(created.analysis_id);
        setAnalysis(created);
        setStep(4);
        setNotice("Solicitação registrada. Agora a extração pode ser iniciada.");
        await refresh();
      } catch (e) { setError(e.message); }
      finally { setBusy(false); }
      return;
    }
    setStep((n) => Math.min(n + 1, 6));
  }
  async function runExtraction() {
    setBusy(true); setError(""); setNotice("");
    try { setAnalysis(await extractHistory(activeId)); setNotice("Histórico lido. Confira os dados antes de continuar."); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function runAi() {
    setBusy(true); setAiRunning(true); setError(""); setNotice("");
    try {
      const result = await requestAiAnalysis(activeId);
      setAnalysis((a) => ({ ...a, suggestions: result.suggestions, ai_result: result.ai_result || null, source_reviews: result.source_reviews || [], ai_analysis_done: true }));
      setStep(5);
      if (result.ai_result?.status !== "matched" && result.ai_result?.message) setNotice(result.ai_result.message);
    } catch (e) {
      setError(e.message);
      try { setAnalysis(await getAnalysis(activeId)); } catch { /* mantém o erro original visível */ }
    }
    finally { setBusy(false); setAiRunning(false); }
  }
  async function saveDecision(suggestionId, decision) {
    try {
      // A resposta já traz a análise atualizada; não é preciso pedir de novo.
      const updated = await decideSuggestion(activeId, suggestionId, decision, "");
      setAnalysis((a) => ({ ...a, ...updated }));
      setNotice("Decisão do coordenador salva.");
    } catch (e) { setError(e.message); }
  }
  async function makeReport() {
    setBusy(true); setError("");
    try {
      const blob = await downloadReport(activeId, coordinatorNote);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url; link.download = "parecer-aproveitamento-" + activeId + ".docx";
      link.click(); URL.revokeObjectURL(url);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  if (!authChecked) return <div className="auth-loading"><div className="brand-mark"><GraduationCap size={22} /></div><LoaderCircle className="spin" size={18} /> Carregando área da coordenação…</div>;
  if (!user) return <LoginPage onLogin={signIn} />;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark"><GraduationCap size={22} /></div><span>equivalenc<span className="brand-accent">IA</span></span></div>
        <div className="workspace-label">{user.unit_name} <ChevronDown size={14} /></div>
        <div className="nav-group-label">ESPAÇO DE TRABALHO</div>
        <button className={"nav-item " + (screen === "home" ? "active" : "")} onClick={() => { setScreen("home"); setError(""); }}>
          <LayoutDashboard size={17} /> Visão geral
        </button>
        <button className={"nav-item " + (screen === "list" ? "active" : "")} onClick={() => setScreen("list")}>
          <ListChecks size={17} /> Análises <span className="nav-count">{analyses.length}</span>
        </button>
        <button className={"nav-item " + (screen === "students" ? "active" : "")} onClick={() => setScreen("students")}><UserRound size={17} /> Alunos</button>
        <button className="nav-item" onClick={openNew}><Plus size={17} /> Nova análise</button>
        <div className="sidebar-bottom">
          <div className="help-card"><div className="help-icon"><CircleHelp size={17} /></div><strong>Precisa de ajuda?</strong><span>Consulte o guia do coordenador</span><button>Ver guia <ArrowRight size={13} /></button></div>
          <div className="profile"><div className="avatar"><UserRound size={15} /></div><div className="profile-text"><strong>{user.name}</strong><span>{user.email}</span></div><button className="logout-button" title="Sair" onClick={signOut}><LogOut size={16} /></button></div>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <div className="topbar-leading">
            <button className="theme-toggle" type="button" onClick={() => setTheme((current) => current === "dark" ? "light" : "dark")} aria-label={theme === "dark" ? "Ativar tema claro" : "Ativar tema noturno"} title={theme === "dark" ? "Ativar tema claro" : "Ativar tema noturno"}>
              {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
              <span>{theme === "dark" ? "Tema claro" : "Modo noturno"}</span>
            </button>
            <div className="breadcrumbs"><span>Coordenação</span><span className="crumb-slash">/</span><strong>{screen === "wizard" ? (activeId ? "Análise de " + (analysis?.student_name || "…") : "Nova análise") : screen === "list" ? "Análises" : "Visão geral"}</strong>{screen === "wizard" && activeId && analysis?.protocol && <span className="crumb-protocol">Protocolo {analysis.protocol}</span>}</div>
          </div>
          <div className="topbar-actions"><span className="secure-tag"><ShieldCheck size={14} /> Área da coordenação</span><button className="icon-button" title="Sair" onClick={signOut}><LogOut size={16} /></button></div>
        </header>
        {error && <div className="toast toast-error"><X size={16} />{error}<button onClick={() => setError("")}><X size={15} /></button></div>}
        {notice && <div className="toast toast-success"><CheckCircle2 size={16} />{notice}<button onClick={() => setNotice("")}><X size={15} /></button></div>}
        {screen === "wizard" ? (
          <section className="content wizard-content">
            <div className="page-heading"><div><div className="eyebrow">FLUXO DE APROVEITAMENTO</div><h1>{activeId ? "Análise de aproveitamento" : "Nova análise"}</h1><p>Preencha os dados do aluno e prepare o processo para revisão da coordenação.</p></div>
              <button className="button button-quiet" onClick={() => { setScreen("home"); setError(""); }}><X size={16} /> Fechar</button>
            </div>
            <div className="wizard-layout">
              <nav className="step-rail" aria-label="Etapas da análise">
                {steps.map((item, index) => <button key={item[0]} onClick={() => index < step && setStep(index)} disabled={index > step} className={"rail-step " + (index === step ? "current" : index < step ? "done" : "")}>
                  <span className="rail-icon">{index < step ? <Check size={15} /> : index + 1}</span><span><strong>{item[0]}</strong><small>{item[1]}</small></span>
                </button>)}
              </nav>
              <div className="form-card">
                <div className="card-step-label">ETAPA {step + 1} DE 7</div>
                <h2>{steps[step][0]}</h2>
                <p className="form-intro">{step === 0 ? "Identifique o aluno para quem o coordenador está preparando o parecer." :
                  step === 1 ? "Informe a instituição e o curso em que o aluno cursou as disciplinas." :
                    step === 2 ? "Selecione o curso de referência e a matriz do aluno. A análise por IA compara o histórico com a matriz escolhida aqui." :
                  step === 3 ? "Anexe os documentos que serão usados na análise de aproveitamento." :
                  step === 4 ? "A extração organiza os dados do histórico; a IA poderá sugerir correspondências quando conectada." :
                  step === 5 ? "Confira as evidências e registre a decisão acadêmica para cada sugestão." :
                  "Gere o parecer com os itens revisados e aprovados pelo coordenador."}</p>
                {step === 0 && <div className="student-picker">
                  {form.student_id ? <div className="selected-student"><div className="table-avatar">{(form.student_name || "A").split(" ").map((s) => s[0]).slice(0,2).join("")}</div><div><strong>{form.student_name}</strong><small>{form.student_ra ? "RA " + form.student_ra : "RA não informado"} · cadastro reutilizável</small></div><button className="button button-quiet" onClick={() => { change("student_id", ""); setStudentSearch(""); }}>Trocar aluno</button></div> : <>
                    <label className="field">Localizar aluno cadastrado<div className="search-box student-search"><Search size={16} /><input value={studentSearch} onChange={(e) => setStudentSearch(e.target.value)} placeholder="Buscar por nome ou RA" /></div></label>
                    <div className="student-results">{students.slice(0, 5).map((student) => <div className="student-option-row" key={student.id}><button className="student-option" onClick={() => { setForm((current) => ({ ...current, student_id: String(student.id), student_name: student.name, student_ra: student.ra || "" })); setEditingStudent(null); setNotice(""); }}><span className="table-avatar">{student.name.split(" ").map((s) => s[0]).slice(0,2).join("")}</span><span><strong>{student.name}</strong><small>{student.ra ? "RA " + student.ra : "RA não informado"}</small></span><ArrowRight size={15} /></button><button className="edit-student-button" onClick={() => { setEditingStudent({ id: student.id, name: student.name, ra: student.ra || "" }); setShowRegisterStudent(false); }}>Editar</button></div>)}</div>
                    {editingStudent && <div className="register-form field-grid"><label className="field full">Nome completo<input value={editingStudent.name} onChange={(e) => setEditingStudent({ ...editingStudent, name: e.target.value })} /></label><label className="field full">RA · opcional<input value={editingStudent.ra} onChange={(e) => setEditingStudent({ ...editingStudent, ra: e.target.value })} /></label><div className="student-edit-actions"><button className="button button-quiet" onClick={() => setEditingStudent(null)}>Cancelar</button><button className="button button-primary" onClick={saveStudentEdit} disabled={registerBusy}>{registerBusy ? <LoaderCircle className="spin" size={15} /> : <Check size={15} />} Salvar alterações</button></div></div>}
                    <div className="register-divider"><span>ou</span></div>
                    <button className="button button-secondary" onClick={() => setShowRegisterStudent((v) => !v)}><Plus size={15} /> Cadastrar novo aluno</button>
                    {showRegisterStudent && <div className="register-form field-grid"><label className="field full">Nome completo<input value={form.student_name} onChange={(e) => change("student_name", e.target.value)} placeholder="Nome do aluno" /></label><label className="field full">RA · opcional<input value={form.student_ra} onChange={(e) => change("student_ra", e.target.value)} placeholder="RA, se disponível" /></label><button className="button button-primary" onClick={registerStudent} disabled={registerBusy}>{registerBusy ? <LoaderCircle className="spin" size={15} /> : <Check size={15} />} Salvar cadastro</button></div>}
                  </>}
                  <div className="inline-note student-note"><UserRound size={16} /><span>O cadastro do aluno é independente. Um mesmo aluno pode ter várias análises; seus dados não serão duplicados.</span></div>
                </div>}
                {step === 1 && <div className="field-grid"><label className="field">Instituição de origem<input value={form.origin_institution} onChange={(e) => change("origin_institution", e.target.value)} placeholder="Nome da instituição" list="origin-institutions" autoComplete="off" /><datalist id="origin-institutions">{originOptions.institutions.map((v) => <option key={v} value={v} />)}</datalist></label><label className="field">Curso de origem<input value={form.origin_course} onChange={(e) => change("origin_course", e.target.value)} placeholder="Ex.: Administração" list="origin-courses" autoComplete="off" /><datalist id="origin-courses">{originOptions.courses.map((v) => <option key={v} value={v} />)}</datalist></label><label className="field">Situação do curso<select value={form.origin_status} onChange={(e) => change("origin_status", e.target.value)}><option value="">Selecione</option><option>Concluído</option><option>Incompleto</option><option>Trancado</option></select></label></div>}
                {step === 2 && <div className="field-grid"><label className="field">Curso de referência<select value={form.target_course_id} onChange={(e) => { change("target_course_id", e.target.value); change("target_matrix_id", ""); }}><option value="">Selecione o curso</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.code}</option>)}</select></label><label className="field">Matriz curricular<select value={form.target_matrix_id} onChange={(e) => change("target_matrix_id", e.target.value)} disabled={!matrices.length}><option value="">Selecione a matriz</option>{matrices.map((m) => <option key={m.id} value={m.id}>{m.code}</option>)}</select></label><label className="field">Período de ingresso<input value={form.term} onChange={(e) => change("term", e.target.value)} placeholder="Ex.: 1/2027" /></label><div className="inline-note full"><GraduationCap size={17} /><span>O curso escolhido identifica a unidade acadêmica; a IA pesquisará as disciplinas de todos os cursos e matrizes dessa unidade. O coordenador decide o que se aplica à transferência.</span></div></div>}
                  {step === 3 && <div className="upload-stack"><FileDrop title="Histórico acadêmico" hint="Obrigatório · PDF ou DOCX · até 20 MB" file={form.history} onFile={(file) => change("history", file)} onRemove={() => change("history", null)} /><FileDrop title="Ementas ou planos de ensino da origem" hint="Envie os arquivos com nome da disciplina, ementa/conteúdo e carga horária para uma comparação mais confiável · PDF ou DOCX" multiple files={form.plans} onFiles={(files) => change("plans", files)} onRemove={(index) => change("plans", form.plans.filter((_, i) => i !== index))} /></div>}
                {step === 4 && <AnalysisPanel analysis={analysis} busy={busy} onExtract={runExtraction} onAnalyze={runAi} onReview={async (rows) => { try { const value = await saveHistoryReview(activeId, rows, true); setAnalysis(value); setNotice("Dados do histórico confirmados pelo coordenador."); } catch (e) { setError(e.message); } }} />}
                {step === 5 && <ReviewPanel analysis={analysis} busy={busy} aiRunning={aiRunning} onRetryAi={runAi} onDecision={saveDecision} onManual={async (data) => { try { setAnalysis(await addManualSuggestion(activeId, data)); setNotice("Correspondência manual adicionada à fila de revisão."); } catch (e) { setError(e.message); } }} />}
                {step === 6 && <ReportPreview analysis={analysis} note={coordinatorNote} setNote={setCoordinatorNote} busy={busy} onDownload={makeReport} />}
                <div className="form-footer"><button className="button button-quiet" onClick={() => step === 0 ? setScreen("home") : setStep(step - 1)}><ArrowLeft size={16} /> Voltar</button>
                  {step < 4 && <button className="button button-primary" onClick={continueStep} disabled={busy}>{busy ? <LoaderCircle className="spin" size={16} /> : null}{step === 3 ? "Registrar e continuar" : "Continuar"}<ArrowRight size={16} /></button>}
                  {step === 4 && analysis?.ai_analysis_done && <button className="button button-primary" onClick={() => setStep(5)}>Ir para revisão <ArrowRight size={16} /></button>}
                  {step === 5 && <button className="button button-primary" onClick={() => setStep(6)}>Concluir revisão <ArrowRight size={16} /></button>}
                </div>
              </div>
            </div>
          </section>
        ) : screen === "home" ? (
          <Dashboard analyses={analyses} onNew={openNew} onOpen={openAnalysis} onList={() => setScreen("list")} />
        ) : screen === "students" ? (
          <Students students={students} search={studentSearch} setSearch={setStudentSearch} onSave={async (student) => {
            try {
              const updated = await updateStudent(student.id, { name: student.name, ra: student.ra });
              setStudents((current) => current.map((item) => item.id === updated.id ? updated : item));
              setNotice("Cadastro do aluno atualizado."); setError("");
            } catch (e) { setError(e.message); }
          }} />
        ) : (
          <section className="content">
            <div className="page-heading"><div><div className="eyebrow">ACOMPANHAMENTO</div><h1>Análises</h1><p>Solicitações de aproveitamento acompanhadas pela coordenação.</p></div><button className="button button-primary" onClick={openNew}><Plus size={16} /> Nova análise</button></div>
            <AnalysisList analyses={filtered} search={search} setSearch={setSearch} onOpen={openAnalysis} />
          </section>
        )}
      </main>
    </div>
  );
}

function FileDrop({ title, hint, file, files = [], multiple, onFile, onFiles, onRemove }) {
  const inputRef = useRef(null);
  const picked = multiple ? files : file ? [file] : [];
  function handleFileChange(event) {
    const selected = Array.from(event.target.files || []);
    if (multiple) onFiles(selected);
    else onFile(selected[0] || null);
    event.target.value = "";
  }
  return <div className="file-drop"><input ref={inputRef} type="file" accept=".pdf,.docx" multiple={multiple} onChange={handleFileChange} /><div className="upload-icon"><Upload size={19} /></div><div className="file-copy"><strong>{title}</strong><span>{hint}</span>{picked.map((f, i) => <small className="file-chip" key={f.name}><FileText size={13} />{f.name}{onRemove && <button type="button" className="remove-file" onClick={() => onRemove(i)} aria-label={"Remover " + f.name}><X size={13} /></button>}</small>)}</div><span className="button button-quiet browse-button">Escolher arquivo</span></div>;
}
function Dashboard({ analyses, onNew, onOpen, onList }) {
  const waiting = analyses.filter((a) => a.status === "review").length;
  const recent = analyses.slice(0, 5);
  return <section className="content">
    <div className="welcome-row"><div><div className="eyebrow">ÁREA DA COORDENAÇÃO</div><h1>Painel da coordenação</h1><p>Acompanhe as análises de aproveitamento abertas para os alunos.</p></div><button className="button button-primary" onClick={onNew}><Plus size={16} /> Nova análise</button></div>
    <div className="metric-grid"><Metric icon={<Activity size={18} />} label="Análises em andamento" value={analyses.length} trend="Solicitações cadastradas" tone="blue" /><Metric icon={<Clock3 size={18} />} label="Aguardando revisão" value={waiting} trend="Precisam de decisão" tone="amber" /><Metric icon={<CheckCircle2 size={18} />} label="Concluídas" value={analyses.filter((a) => a.status === "complete").length} trend="Pareceres emitidos" tone="green" /></div>
    <div className="dashboard-grid"><section className="panel recent-panel"><div className="panel-heading"><div><h2>Solicitações recentes</h2><p>Últimas análises abertas pela coordenação</p></div><button className="text-button" onClick={onList}>Ver todas <ArrowRight size={14} /></button></div>{recent.length ? <AnalysisList analyses={recent} compact onOpen={onOpen} /> : <div className="empty-state"><div className="empty-art"><FileText size={26} /></div><strong>Nenhuma análise cadastrada</strong><span>Inicie um processo de aproveitamento para um aluno.</span><button className="button button-secondary" onClick={onNew}><Plus size={15} /> Nova análise</button></div>}</section><aside className="panel guide-panel"><div className="guide-eyebrow"><Sparkles size={15} /> FLUXO DO COORDENADOR</div><h2>Da documentação ao parecer</h2><p>Organize os documentos, acompanhe a análise e registre sua decisão em um só lugar.</p><div className="guide-steps">{["Identifique o aluno e os cursos", "Anexe histórico e planos de ensino", "Revise as sugestões e evidências", "Emita o parecer acadêmico"].map((s, i) => <div key={s}><span>{i + 1}</span>{s}</div>)}</div><button className="guide-link" onClick={onNew}>Começar uma análise <ArrowRight size={14} /></button></aside></div>
  </section>;
}
function Metric({ icon, label, value, trend, tone }) { return <div className="metric-card"><span className={"metric-icon " + tone}>{icon}</span><span className="metric-label">{label}</span><strong>{value}</strong><small>{trend}</small></div>; }
function Students({ students, search, setSearch, onSave }) {
  const [editing, setEditing] = useState(null);
  const matches = students.filter((student) => (student.name + " " + (student.ra || "")).toLowerCase().includes(search.toLowerCase()));
  return <section className="content"><div className="page-heading"><div><div className="eyebrow">CADASTROS REUTILIZÁVEIS</div><h1>Alunos</h1><p>Consulte e atualize cadastros usados em várias análises.</p></div></div>
    <div className="panel"><div className="table-tools"><label className="search-box"><Search size={16} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nome ou RA" /></label><span className="muted small">{matches.length} encontrados</span></div>
      {matches.length ? <table><thead><tr><th>NOME</th><th>RA</th><th></th></tr></thead><tbody>{matches.map((student) => <tr key={student.id}><td>{editing?.id === student.id ? <input className="student-edit-input" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /> : <strong>{student.name}</strong>}</td><td>{editing?.id === student.id ? <input className="student-edit-input" value={editing.ra} onChange={(e) => setEditing({ ...editing, ra: e.target.value })} placeholder="Opcional" /> : student.ra || "Não informado"}</td><td>{editing?.id === student.id ? <><button className="button button-quiet" onClick={() => setEditing(null)}>Cancelar</button> <button className="button button-primary" onClick={() => { onSave(editing); setEditing(null); }}>Salvar</button></> : <button className="button button-quiet" onClick={() => setEditing({ id: student.id, name: student.name, ra: student.ra || "" })}>Editar</button>}</td></tr>)}</tbody></table> : <div className="table-empty">Nenhum aluno encontrado. Os cadastros podem ser criados ao iniciar uma análise.</div>}
    </div></section>;
}
function AnalysisList({ analyses, search, setSearch, onOpen, compact }) {
  return <div className="table-wrap">{!compact && <div className="table-tools"><label className="search-box"><Search size={16} /><input value={search || ""} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por aluno, curso ou protocolo" /></label><button className="button button-quiet"><Menu size={15} /> Filtros</button></div>}
    {analyses.length ? <table><thead><tr><th>ALUNO / PROTOCOLO</th><th>CURSO DE ORIGEM</th><th>CURSO DE DESTINO</th><th>ETAPA</th><th>ATUALIZADO</th><th></th></tr></thead><tbody>{analyses.map((a) => <tr key={a.id} onClick={() => onOpen(a.id)}><td><div className="student-cell"><div className="table-avatar">{(a.student_name || "A").split(" ").map((s) => s[0]).slice(0, 2).join("")}</div><div><strong>{a.student_name || "Aluno"}</strong><small>Protocolo {a.protocol || a.id}</small></div></div></td><td>{a.origin_course || "—"}</td><td>{a.target_course || "—"}</td><td><span className={"status-pill " + (a.status === "complete" ? "status-done" : a.status === "review" ? "status-review" : "status-progress")}><i />{a.stage || (a.status === "complete" ? "Concluída" : "Em andamento")}</span></td><td>{a.updated_at || "Agora"}</td><td><button className="row-arrow"><ArrowRight size={16} /></button></td></tr>)}</tbody></table> : <div className="table-empty">Nenhum resultado encontrado.</div>}</div>;
}
function AnalysisPanel({ analysis, busy, onExtract, onAnalyze, onReview }) {
  const [edited, setEdited] = useState([]);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    setEdited((analysis?.extraction?.rows || []).map((r) => ({ ...r })));
    setDirty(false);
  }, [analysis]);
  const updateEditedRow = (index, changes) => {
    setDirty(true);
    setEdited((current) => current.map((row, rowIndex) =>
      rowIndex === index ? { ...row, ...changes } : row
    ));
  };
  if (!analysis) return <div className="empty-stage"><FileText size={22} /><strong>Solicitação ainda não carregada</strong><span>Volte e conclua o cadastro do aluno e dos documentos.</span></div>;
  return <div className="analysis-stage">
    <div className="stage-summary"><span className="summary-icon"><FileText size={18} /></span><div><strong>Histórico acadêmico</strong><small>{analysis.history_name || "Documento anexado"}</small></div><span className="tag tag-ready"><CheckCircle2 size={13} /> Recebido</span></div>
      {!analysis.extraction ? <div className="ai-prep"><div className="ai-orb"><Sparkles size={21} /></div><h3>Pronto para analisar o histórico</h3><p>O sistema primeiro lê os dados estruturados. Depois, o agente compara as ementas e cargas horárias com as disciplinas da matriz de destino.</p><button className="button button-primary" onClick={onExtract} disabled={busy}>{busy ? <LoaderCircle className="spin" size={16} /> : <Sparkles size={16} />} Ler histórico</button><div className="ai-contract"><span className="contract-dot" /> {busy ? "Lendo o histórico · formatos novos são lidos por IA e podem levar até 2 minutos" : "Formatos conhecidos são lidos na hora; os demais, por IA"}</div></div> : <>
      {analysis.extraction.warning && <div className="inline-warning">{analysis.extraction.warning}</div>}
      <ExtractedTable rows={edited} confirmed={analysis.extraction.confirmed} dirty={dirty} busy={busy} onChange={updateEditedRow} onConfirm={() => onReview(edited)} />
      <WorkloadComparisonPanel analysis={analysis} />
      {analysis.ai_result?.status === "error" && <div className="ai-error-note" role="status"><strong>Última tentativa não concluída</strong><span>{analysis.ai_result.message}</span></div>}
      <div className="ai-next"><div><Sparkles size={17} /><span><strong>Sugestões de equivalência por IA</strong><small>O agente poderá comparar ementas, conteúdos e carga horária.</small></span></div><button className="button button-primary" onClick={onAnalyze} disabled={!analysis.extraction.confirmed || dirty || busy} title={dirty ? "Salve e confirme suas alterações antes da análise" : !analysis.extraction.confirmed ? "Confirme os dados extraídos para continuar" : ""}>{busy ? <><LoaderCircle className="spin" size={15} /> Analisando…</> : <>{analysis.ai_result?.status === "error" ? "Tentar novamente" : "Solicitar análise"} <ArrowRight size={15} /></>}</button></div>
    </>}
    </div>;
}
function ExtractedTable({ rows, confirmed, dirty, busy, onChange, onConfirm }) {
  const [onlyAttention, setOnlyAttention] = useState(false);
  const [saving, setSaving] = useState(false);
  const confirm = async () => { setSaving(true); try { await onConfirm(); } finally { setSaving(false); } };
  const hasCode = rows.some((r) => (r.code || "").trim());
  const eligible = rows.filter((r) => r.academic_result === "Elegível").length;
  const excluded = rows.filter((r) => r.academic_result === "Excluída").length;
  const attention = rows.length - eligible;
  const totalHours = rows.reduce((sum, r) => sum + (parseInt(r.hours, 10) || 0), 0);
  const visible = rows.map((r, i) => [r, i]).filter(([r]) => !onlyAttention || r.academic_result !== "Elegível");
  const resultClass = (r) => r.academic_result === "Excluída" ? "academic-result-excluded" : r.academic_result === "Elegível" ? "academic-result-eligible" : "academic-result-blocked";
  const field = (r, i, key, label, placeholder, extra = {}) => <input aria-label={label} placeholder={placeholder} value={r[key] || ""} title={r[key] || ""} onChange={(e) => onChange(i, { [key]: e.target.value, ...extra })} />;
  return <>
    <div className="extract-head">
      <div><strong>Disciplinas identificadas</strong><span>Clique em qualquer campo para corrigir antes de confirmar.</span></div>
      {confirmed && !dirty ? <span className="tag tag-ready"><CheckCircle2 size={13} /> Dados confirmados</span> : dirty ? <span className="tag tag-warn">Alterações não confirmadas</span> : null}
    </div>
    <div className="extract-stats">
      <div><strong>{rows.length}</strong><span>disciplinas</span></div>
      <div className="stat-ok"><strong>{eligible}</strong><span>elegíveis</span></div>
      <button type="button" className={"stat-attention" + (onlyAttention ? " active" : "")} onClick={() => setOnlyAttention((v) => !v)} disabled={!attention && !onlyAttention} title="Mostrar só as que precisam de atenção">
        <strong>{attention}</strong><span>{onlyAttention ? "mostrando só estas (ver todas)" : "não elegíveis (filtrar)"}</span>
      </button>
      {excluded > 0 && <div className="stat-excluded"><strong>{excluded}</strong><span>delas por reprovação</span></div>}
      <div><strong>{totalHours.toLocaleString("pt-BR")} h</strong><span>carga somada</span></div>
    </div>
    <div className="editable-table-wrap"><table className="editable-table extract-table">
      <colgroup><col className="col-name" />{hasCode && <col className="col-code" />}<col className="col-num" /><col className="col-num" /><col className="col-period" /><col className="col-status" /><col className="col-result" /></colgroup>
      <thead><tr><th>DISCIPLINA</th>{hasCode && <th>CÓDIGO</th>}<th>NOTA</th><th>C.H.</th><th>PERÍODO</th><th>SITUAÇÃO</th><th>APROVEITAMENTO</th></tr></thead>
      <tbody>{visible.map(([r, i]) => <tr key={r.id || i} className={r.academic_result === "Elegível" ? "" : "row-attention"}>
        <td>{field(r, i, "name", "Nome da disciplina", "Não identificado")}</td>
        {hasCode && <td>{field(r, i, "code", "Código da disciplina", "—")}</td>}
        <td>{field(r, i, "grade", "Nota", "—")}</td>
        <td>{field(r, i, "hours", "Carga horária", "—")}</td>
        <td>{field(r, i, "period", "Período", "—")}</td>
        <td>{field(r, i, "status", "Situação acadêmica", "Não identificada", { academic_result: "Pendente", academic_reason: "Confirme os dados para atualizar a validação da situação." })}</td>
        <td className="eligibility-cell" title={r.academic_reason || ""}><strong className={"academic-result " + resultClass(r)}>{r.academic_result || "Pendente"}</strong>{r.academic_result !== "Elegível" && <small>{r.academic_reason || "Confirme os dados para validar a situação."}</small>}</td>
      </tr>)}
      {!visible.length && <tr><td colSpan={hasCode ? 7 : 6} className="table-empty">Nenhuma disciplina precisa de atenção.</td></tr>}</tbody>
    </table></div>
    {!hasCode && <p className="extract-note">A coluna Código está oculta porque o histórico não traz códigos de disciplina.</p>}
    <div className="extract-actions">
      <span>{dirty ? "Você alterou dados: confirme para revalidar a situação de cada disciplina." : confirmed ? "Dados confirmados. Você ainda pode corrigir e confirmar de novo." : "Confira as disciplinas e confirme para liberar a análise por IA."}</span>
      <button className="button button-primary" onClick={confirm} disabled={!rows.length || busy || saving}>{saving ? <LoaderCircle className="spin" size={15} /> : <Check size={15} />} {confirmed && !dirty ? "Confirmar novamente" : `Confirmar ${rows.length} disciplinas`}</button>
    </div>
  </>;
}
function WorkloadComparisonPanel({ analysis }) {
  const [options, setOptions] = useState({ sources: [], targets: [] });
  const [sourceId, setSourceId] = useState("");
  const [targetId, setTargetId] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setResult(null);
    setError("");
    if (!analysis?.extraction?.confirmed) {
      setOptions({ sources: [], targets: [] });
      return () => { active = false; };
    }
    setLoading(true);
    getWorkloadOptions(analysis.id)
      .then((value) => { if (active) { setOptions(value); setSourceId(""); setTargetId(""); } })
      .catch((e) => { if (active) setError(e.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [analysis?.id, analysis?.extraction?.confirmed]);

  async function compare() {
    setComparing(true);
    setError("");
    setResult(null);
    try {
      setResult(await compareWorkload(analysis.id, {
        source_id: Number(sourceId), target_id: Number(targetId),
      }));
    } catch (e) {
      setError(e.message);
    } finally {
      setComparing(false);
    }
  }

  if (!analysis?.extraction?.confirmed) return null;
  return <section className="workload-panel">
    <div className="workload-heading">
      <span className="workload-icon"><ListChecks size={17} /></span>
      <div><strong>Comparar carga horária</strong><small>Compare uma disciplina aprovada com qualquer disciplina da unidade.</small></div>
    </div>
    {loading ? <div className="workload-message">Carregando disciplinas…</div> : <>
      {!options.sources.length && <div className="workload-message">Não há disciplinas de origem aprovadas e confirmadas para comparar.</div>}
      {!!options.sources.length && <div className="workload-fields">
        <label className="field">Disciplina de origem
          <select value={sourceId} onChange={(e) => { setSourceId(e.target.value); setResult(null); }}>
            <option value="">Selecione uma disciplina aprovada</option>
            {options.sources.map((item) => <option key={item.id} value={item.id}>{item.name}{item.code ? " · " + item.code : ""}</option>)}
          </select>
        </label>
        <label className="field">Disciplina da UNIPAR
          <select value={targetId} onChange={(e) => { setTargetId(e.target.value); setResult(null); }}>
            <option value="">Selecione uma disciplina de destino</option>
            {options.targets.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.course} / {item.matrix || "Matriz"}</option>)}
          </select>
        </label>
        <button className="button button-secondary" onClick={compare} disabled={!sourceId || !targetId || comparing}>
          {comparing ? <LoaderCircle className="spin" size={15} /> : null} Comparar
        </button>
      </div>}
    </>}
    {error && <div className="workload-error" role="alert">{error}</div>}
    {result && <div className={"workload-result " + (result.attended === true ? "workload-pass" : result.attended === false ? "workload-fail" : "workload-pending")}>
      <strong>{result.attended === true ? "Critério atendido" : result.attended === false ? "Critério não atendido" : "Carga horária não identificada"}</strong>
      <span>{result.source.name}: {result.source.hours ? result.source.hours + "h" : "não identificada"} → {result.target.name}: {result.target.hours ? result.target.hours + "h" : "não identificada"}</span>
      <small>{result.reason}</small>
    </div>}
  </section>;
}

function ReviewPanel({ analysis, busy, aiRunning, onRetryAi, onDecision, onManual }) {
  const suggestions = analysis?.suggestions || [];
  const result = analysis?.ai_result;
  const emptyState = {
    insufficient_data: ["Dados insuficientes para comparar", result?.message || "Inclua conteúdo legível das disciplinas de origem e destino."],
    no_match: ["Nenhuma correspondência com evidência suficiente", result?.message || "A IA não encontrou conteúdo suficiente em comum para sugerir equivalência."],
    no_eligible_pairs: ["Nenhum par apto para análise", result?.message || "Confira a situação acadêmica e as cargas horárias."],
    unavailable: ["IA indisponível", result?.message || "A IA não está conectada."],
    error: ["Falha na análise por IA", result?.message || "Tente novamente."],
  }[result?.status] || ["Nenhuma sugestão automática", "Não há resultado salvo para esta análise. Você pode registrar a correspondência manualmente."];

  const incomplete = /não foram concluídos/.test(result?.message || "");
  const classified = classifySuggestions(suggestions);
  const multiTarget = new Set(suggestions.map((x) => x.target_course + x.target_matrix)).size > 1;
  const [coverage, setCoverage] = useState(null);
  const analysisId = analysis?.id;
  useEffect(() => { if (analysisId) getPlanCoverage(analysisId).then(setCoverage).catch(() => setCoverage(null)); }, [analysisId]);
  return <div className="review-stage">
    {coverage?.missing?.length > 0 && <div className="inline-warning plan-coverage">
      <strong>{coverage.plans ? `O plano de ensino enviado não traz ${coverage.missing.length} de ${coverage.approved} disciplinas aprovadas` : "Nenhum plano de ensino da origem foi enviado"}</strong>
      <span>Sem a ementa da origem, a IA não sugere equivalência para elas. Envie os planos que faltam ou registre a correspondência manualmente abaixo.</span>
      <details><summary>Ver disciplinas</summary><ul>{coverage.missing.map((n) => <li key={n}>{n}</li>)}</ul></details>
    </div>}
    {aiRunning && <div className="ai-result-banner ai-running" role="status">
      <strong><LoaderCircle className="spin" size={14} /> A IA está comparando as disciplinas</strong>
      <span>A comparação é feita em lotes e pode levar alguns minutos. As novas sugestões aparecem aqui ao terminar; mantenha esta página aberta.</span>
    </div>}
    {!aiRunning && result && suggestions.length > 0 && <div className={"ai-result-banner ai-result-" + result.status}>
      <strong>Última análise: {result.status === "matched" ? "sugestões encontradas" : emptyState[0]}</strong>
      <span>{result.message}</span>
      {incomplete && <button className="button button-secondary" onClick={onRetryAi} disabled={busy}>Completar análise</button>}
    </div>}
    {!aiRunning && !suggestions.length && <div className={"empty-stage ai-empty ai-result-" + (result?.status || "none")}>
      <Sparkles size={22} /><strong>{emptyState[0]}</strong><span>{emptyState[1]}</span>
      {(result?.status === "unavailable" || result?.status === "error") && <button className="button button-secondary" onClick={onRetryAi} disabled={busy}>{busy ? <LoaderCircle className="spin" size={15} /> : null} Tentar novamente</button>}
    </div>}
    {suggestions.length > 0 && <ReviewSummary suggestions={suggestions} classified={classified} busy={busy} onDecision={onDecision} />}
    {[["Recomendadas", "Confiança de 90% ou mais, sem repetição e com carga horária suficiente.", true], ["Conferir", "Veja o motivo em cada card antes de decidir.", false]].map(([title, hint, rec]) => {
      const group = classified.filter((c) => c.recommended === rec);
      if (!group.length) return null;
      return <section key={title} className={"review-group " + (rec ? "group-recommended" : "group-check")}>
        <div className="review-group-head"><strong>{title} <span>{group.length}</span></strong><small>{hint}</small></div>
        {group.map(({ s, reasons }) => <SuggestionCard key={s.id} s={s} reasons={reasons} showTarget={multiTarget} onDecision={onDecision} />)}
      </section>;
    })}
    {!aiRunning && <UnmatchedSources reviews={analysis?.source_reviews || []} />}
    <ManualSuggestionForm analysisId={analysis?.id} onSubmit={onManual} />
  </div>;
}

const VERDICT_LABEL = { no_match: "Sem destino equivalente", insufficient_data: "Falta ementa ou conteúdo", error: "Não analisada" };

function UnmatchedSources({ reviews }) {
  if (!reviews.length) return null;
  return <section className="unmatched">
    <div className="unmatched-head">
      <strong>{reviews.length} disciplina{reviews.length > 1 ? "s" : ""} aprovada{reviews.length > 1 ? "s" : ""} sem sugestão</strong>
      <span>A IA analisou e não sugeriu equivalência. Confira o motivo; se discordar, registre a correspondência manualmente logo abaixo.</span>
    </div>
    <ul>{reviews.map((r) => <li key={r.source_id}>
      <div><strong>{r.source_name}</strong>{r.source_hours ? <small> · {r.source_hours}h</small> : null}</div>
      <span className={"verdict verdict-" + r.verdict}>{VERDICT_LABEL[r.verdict] || r.verdict}</span>
      <p>{r.reason}</p>
    </li>)}</ul>
  </section>;
}

const EVIDENCE_FIELDS = [["overlap", "Pontos em comum"], ["source_topics", "Conteúdo de origem"], ["target_topics", "Conteúdo de destino"], ["workload", "Carga horária"], ["limitations", "Limitações dos dados"]];

const RECOMMENDED_MIN_CONFIDENCE = 0.9;

// Recomendada: confiança >= 90%, sem origem/destino repetidos em outra sugestão não recusada
// e sem tolerância de carga horária. O resto vai para "Conferir", com o motivo.
function classifySuggestions(suggestions) {
  const active = suggestions.filter((s) => s.decision !== "rejected");
  const bySource = {}, byTarget = {};
  for (const s of active) {
    (bySource[s.source_id] ||= []).push(s);
    (byTarget[s.target_id] ||= []).push(s);
  }
  return suggestions.map((s) => {
    const reasons = [];
    if (s.provider === "manual") return { s, reasons, recommended: true };
    if (s.confidence == null || s.confidence < RECOMMENDED_MIN_CONFIDENCE) reasons.push(`Confiança de ${s.confidence == null ? "—" : Math.round(s.confidence * 100) + "%"}, abaixo de 90%`);
    if (s.decision !== "rejected") {
      const sameSource = (bySource[s.source_id] || []).filter((x) => x.id !== s.id);
      const sameTarget = (byTarget[s.target_id] || []).filter((x) => x.id !== s.id);
      if (sameSource.length) reasons.push(`Origem também sugerida para ${sameSource.map((x) => x.target_name).join(", ")}: escolha uma`);
      if (sameTarget.length) reasons.push(`Destino também sugerido para ${sameTarget.map((x) => x.origin_name).join(", ")}: escolha uma`);
    }
    if (s.evidence?.workload_tolerance) reasons.push("Carga horária de origem abaixo da UNIPAR (tolerância)");
    return { s, reasons, recommended: reasons.length === 0 };
  });
}

function ReviewSummary({ suggestions, classified, busy, onDecision }) {
  const count = (d) => suggestions.filter((s) => s.decision === d).length;
  const pending = suggestions.filter((s) => s.decision === "pending");
  const recommendedPending = classified.filter((c) => c.recommended && c.s.decision === "pending").map((c) => c.s);
  const [working, setWorking] = useState(false);
  const first = suggestions[0];
  const approveRecommended = async () => {
    if (!window.confirm(`Aprovar ${recommendedPending.length === 1 ? "a sugestão recomendada pendente" : `as ${recommendedPending.length} sugestões recomendadas pendentes`}? As do grupo "Conferir" continuam pendentes.`)) return;
    setWorking(true);
    try { for (const s of recommendedPending) await onDecision(s.id, "approved"); } finally { setWorking(false); }
  };
  return <div className="review-summary">
    <div className="review-counts">
      <div><strong>{suggestions.length}</strong><span>sugestões</span></div>
      <div className="count-pending"><strong>{pending.length}</strong><span>pendentes</span></div>
      <div className="count-approved"><strong>{count("approved")}</strong><span>aprovadas</span></div>
      <div className="count-rejected"><strong>{count("rejected")}</strong><span>recusadas</span></div>
    </div>
    <div className="review-summary-side">
      <small>Destino: {first.target_course} · Matriz {first.target_matrix}</small>
      {recommendedPending.length > 0 && <button className="button button-secondary" onClick={approveRecommended} disabled={busy || working}>{working ? <LoaderCircle className="spin" size={15} /> : <CheckCircle2 size={15} />} {recommendedPending.length === 1 ? "Aprovar a recomendada" : `Aprovar as ${recommendedPending.length} recomendadas`}</button>}
    </div>
  </div>;
}

function SuggestionCard({ s, showTarget, reasons = [], onDecision }) {
  const ev = s.evidence && typeof s.evidence === "object" ? s.evidence : {};
  const items = EVIDENCE_FIELDS.map(([k, label]) => [label, String(ev[k] || "").trim()]).filter(([, v]) => v);
  const fallback = typeof s.evidence === "string" ? s.evidence : "";
  const conf = s.confidence != null ? Math.round(s.confidence * 100) : null;
  return <article className={"suggestion-card decision-" + s.decision}>
    <div className="suggestion-top">
      <div>
        <span className="suggestion-label">{s.provider === "manual" ? "CORRESPONDÊNCIA MANUAL" : "SUGESTÃO DA IA"}</span>
        <h3><span className="pair-origin">{s.origin_name}</span> <ArrowRight size={15} /> <span className="pair-target">{s.target_name}</span></h3>
        {showTarget && <small>{s.target_course} · Matriz {s.target_matrix}</small>}
      </div>
      {conf != null && <span className={"confidence " + (conf >= 85 ? "conf-high" : conf >= 70 ? "conf-mid" : "conf-low")}>{conf}% confiança</span>}
    </div>
    <p>{s.rationale}</p>
    {reasons.length > 0 && s.decision === "pending" && <ul className="check-reasons">{reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
    {(items.length > 0 || fallback) && <details className="evidence-details">
      <summary><ShieldCheck size={14} /> Ver evidências</summary>
      {items.length ? <dl>{items.map(([label, v]) => <div key={label}><dt>{label}</dt><dd>{v}</dd></div>)}</dl> : <p>{fallback}</p>}
    </details>}
    <div className="suggestion-actions">
      <span className={"tag decision-tag-" + s.decision}>{s.decision === "pending" ? "Pendente de revisão" : s.decision === "approved" ? "Aprovada" : "Recusada"}</span>
      <div>
        <button className={"button " + (s.decision === "rejected" ? "button-danger" : "button-quiet")} onClick={() => onDecision(s.id, "rejected")} disabled={s.decision === "rejected"}><X size={15} /> {s.decision === "rejected" ? "Recusada" : "Recusar"}</button>
        <button className={"button " + (s.decision === "approved" ? "button-success" : "button-primary")} onClick={() => onDecision(s.id, "approved")} disabled={s.decision === "approved"}><Check size={15} /> {s.decision === "approved" ? "Aprovada" : "Aprovar"}</button>
      </div>
    </div>
  </article>;
}

function ManualSuggestionForm({ analysisId, onSubmit }) {
  const [candidates, setCandidates] = useState([]);
  const [selection, setSelection] = useState("");
  const [rationale, setRationale] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => { if (analysisId) getCandidates(analysisId).then(setCandidates).catch((e) => setMessage(e.message)); }, [analysisId]);
  const pair = candidates.find((item) => item.source.id + ":" + item.target.id === selection);
  const save = async () => {
    if (!pair || !rationale.trim()) return setMessage("Escolha as disciplinas e descreva a justificativa.");
    setSaving(true); setMessage("");
    try { await onSubmit({ source_id: pair.source.id, target_id: pair.target.id, rationale: rationale.trim() }); setSelection(""); setRationale(""); }
    finally { setSaving(false); }
  };
  return <section className="manual-suggestion"><div><strong>Adicionar correspondência manual</strong><span>Somente disciplinas de origem aprovadas e com carga horária suficiente aparecem.</span></div><label className="field">Disciplina de origem e destino<select value={selection} onChange={(e) => setSelection(e.target.value)}><option value="">Selecione a correspondência</option>{candidates.map((item) => <option key={item.source.id + ":" + item.target.id} value={item.source.id + ":" + item.target.id}>{item.source.name} ({item.source.hours}h) → {item.target.name} ({item.target.hours}h) · {item.target.course} / {item.target.matrix}</option>)}</select></label><label className="field">Justificativa<input value={rationale} onChange={(e) => setRationale(e.target.value)} placeholder="Registre a justificativa da coordenação" /></label>{message && <small className="manual-message">{message}</small>}<button className="button button-secondary" onClick={save} disabled={saving || !candidates.length}>{saving ? <LoaderCircle className="spin" size={15} /> : <Plus size={15} />} Adicionar para revisão</button></section>;
}

function ReportPreview({ analysis, note, setNote, busy, onDownload }) {
  return <div className="report-preview">
    <div className="result-panel report-ready"><div className="result-icon"><FileCheck2 size={27} /></div><h3>Prévia do parecer</h3><p>Confira os dados que serão incluídos antes de baixar o documento.</p></div>
    <div className="preview-sheet"><div className="preview-brand">UNIPAR <span>· Coordenação acadêmica</span></div><h3>Parecer de aproveitamento de estudos</h3><div className="preview-meta"><div><small>ALUNO</small><strong>{analysis?.student_name || "—"}</strong></div><div><small>RA</small><strong>{analysis?.student_ra || "Não informado"}</strong></div><div><small>INSTITUIÇÃO DE ORIGEM</small><strong>{analysis?.origin_institution || "—"}</strong></div><div><small>CURSO DE REFERÊNCIA</small><strong>{analysis?.target_course || "—"} · Matriz {analysis?.target_matrix || "—"}</strong></div></div><div className="preview-table-title">Resultado das equivalências · {analysis?.suggestions?.length || 0}</div><table className="preview-table"><thead><tr><th>DISCIPLINA DE ORIGEM</th><th>DISCIPLINA DE DESTINO</th><th>CURSO / MATRIZ</th><th>DECISÃO</th></tr></thead><tbody>{(analysis?.suggestions || []).map((item) => <tr key={item.id}><td>{item.origin_name}</td><td>{item.target_name}</td><td>{item.target_course} · {item.target_matrix}</td><td>{item.decision === "approved" ? "Aprovada" : item.decision === "rejected" ? "Não aprovada" : "Pendente"}</td></tr>)}{!analysis?.suggestions?.length && <tr><td colSpan="4">Nenhuma equivalência sugerida ou registrada até o momento.</td></tr>}</tbody></table></div>
    <label className="field coordinator-note">Observação da coordenação<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Opcional · será incluída no parecer" /></label>
    <div className="report-actions"><span className="muted small">O parecer incluirá itens aprovados, não aprovados e pendentes para conferência da coordenação.</span><button className="button button-primary" onClick={onDownload} disabled={busy}>{busy ? <LoaderCircle className="spin" size={16} /> : <ArrowDownToLine size={16} />} Baixar parecer</button></div>
  </div>;
}

export default App;

