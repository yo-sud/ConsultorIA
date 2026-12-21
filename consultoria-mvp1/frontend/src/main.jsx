import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

const api = import.meta.env.DEV ? (import.meta.env.VITE_API_URL || 'http://localhost:3001').replace(/\/$/, '') : '';
const labels = {
  fresh: 'Respuesta nueva',
  cache_hit: 'Desde caché',
  cache_fallback: 'Salvavidas desde caché',
  cache_generated_fallback: 'Generada desde caché'
};
const meta = {
  groq: { color: '#ea580c', bg: '#fff4ee' },
  openrouter: { color: '#6366f1', bg: '#f0f1ff' },
  gemini: { color: '#1a73e8', bg: '#ecf4ff' },
  chatgpt: { color: '#10a37f', bg: '#ecf9f5' }
};

function visitorId() {
  let id = localStorage.getItem('visitor_id');
  if (!id) { id = crypto.randomUUID(); localStorage.setItem('visitor_id', id); }
  return id;
}

function BotIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="4" y="8" width="16" height="12" rx="4"/><path d="M12 8V4m-2 0h4M2 12v4m20-4v4M9 13h.01M15 13h.01M9 17h6" strokeLinecap="round"/></svg>;
}
function ChatIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M20 11a8 8 0 0 1-8 8H7l-4 3 1-6a8 8 0 1 1 16-5Z" strokeLinejoin="round"/></svg>;
}
function MenuIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round"/></svg>;
}
function PlusIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 5v14M5 12h14" strokeLinecap="round"/></svg>;
}
function SendIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z" strokeLinecap="round" strokeLinejoin="round"/></svg>;
}
function FolderIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" strokeLinejoin="round"/></svg>;
}
function StopIcon() {
  return <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>;
}
function GroqIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M13.2 2 4.5 13.2h6.1L9.4 22l10.1-12.8h-6.4L13.2 2z"/>
    </svg>
  );
}
function OpenRouterIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="6" cy="6" r="2.2" fill="currentColor" stroke="none"/>
      <circle cx="18" cy="12" r="2.2" fill="currentColor" stroke="none"/>
      <circle cx="6" cy="18" r="2.2" fill="currentColor" stroke="none"/>
      <path d="M8.1 6.8 15.7 10.8M8.1 17.2l7.6-4"/>
    </svg>
  );
}
function GeminiIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2.5 14.1 8l5.4 2.1-5.4 2.1L12 17.5l-2.1-5.3L4.5 10.1 9.9 8 12 2.5z"/>
      <path d="M18.2 14.2l1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1 1-2.6z" opacity=".85"/>
    </svg>
  );
}
function OpenAIIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M22.28 9.82a5.98 5.98 0 0 0-.52-4.91 6.05 6.05 0 0 0-6.51-2.9A6 6 0 0 0 10.72 0a6.05 6.05 0 0 0-5.77 4.19 5.98 5.98 0 0 0-4 2.9 6.05 6.05 0 0 0 .74 7.1 5.98 5.98 0 0 0 .52 4.91 6.05 6.05 0 0 0 6.51 2.9A5.98 5.98 0 0 0 13.28 24a6.05 6.05 0 0 0 5.77-4.19 5.98 5.98 0 0 0 4-2.9 6.05 6.05 0 0 0-.77-7.09zM13.28 22.43a4.49 4.49 0 0 1-2.88-1.04l.14-.08 4.79-2.77a.78.78 0 0 0 .39-.68v-6.75l2.02 1.17.03.03v5.6a4.53 4.53 0 0 1-4.49 4.52zM3.63 18.29a4.49 4.49 0 0 1-.54-3.01l.14.09 4.79 2.77a.78.78 0 0 0 .79 0l5.84-3.37v2.34l-.02.04-4.85 2.8a4.53 4.53 0 0 1-6.15-1.66zM2.37 7.86a4.49 4.49 0 0 1 2.34-1.97v5.7a.78.78 0 0 0 .39.68l5.84 3.37-2.02 1.17-.04 0-4.85-2.8a4.53 4.53 0 0 1-1.66-6.15zm16.66 3.87-5.84-3.37 2.02-1.17.04 0 4.85 2.8a4.52 4.52 0 0 1-.7 8.16v-5.74a.78.78 0 0 0-.37-.68zM20.99 7.73l-.14-.09-4.79-2.77a.78.78 0 0 0-.79 0l-5.84 3.37V5.9l.02-.04 4.85-2.8a4.52 4.52 0 0 1 6.69 4.67zM8.34 13.1 6.32 11.93l-.03-.03V6.3a4.52 4.52 0 0 1 7.4-3.47l-.14.08-4.79 2.77a.78.78 0 0 0-.39.68l-.03 6.74zm1.1-2.37 2.6-1.5 2.6 1.5v3l-2.6 1.5-2.6-1.5v-3z"/>
    </svg>
  );
}
function ModelIcon({ id }) {
  if (id === 'groq') return <GroqIcon />;
  if (id === 'openrouter') return <OpenRouterIcon />;
  if (id === 'gemini') return <GeminiIcon />;
  if (id === 'chatgpt') return <OpenAIIcon />;
  return <BotIcon />;
}
function ModelMark({ id, name }) {
  const m = meta[id] || { color: '#6d5efc', bg: '#f1efff' };
  return <span className="logo" style={{ color: m.color, background: m.bg, borderColor: m.color + '33' }} title={name || id}><ModelIcon id={id} /></span>;
}

function App() {
  const [models, setModels] = useState([]);
  const [selected, setSelected] = useState([]);
  const [mode, setMode] = useState('single');
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState([]);
  const [screen, setScreen] = useState('landing');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [connection, setConnection] = useState('loading');
  const [attempt, setAttempt] = useState(0);
  const [user, setUser] = useState(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState('register');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authMessage, setAuthMessage] = useState('');
  const [savedChats, setSavedChats] = useState([]);
  const [chatId, setChatId] = useState(null);
  const [projects, setProjects] = useState([]);
  const [currentProject, setCurrentProject] = useState(null);
  const [projectModal, setProjectModal] = useState(false);
  const [projectName, setProjectName] = useState('');
  const [projectInstructions, setProjectInstructions] = useState('');
  const [editingProjectId, setEditingProjectId] = useState(null);
  const [projectError, setProjectError] = useState('');
  const [projectFiles, setProjectFiles] = useState([]);
  const [fileError, setFileError] = useState('');
  const [fileBusy, setFileBusy] = useState(false);
  const active = useRef(null);
  const lastMode = useRef('single');
  const bottomRef = useRef(null);
  const composerRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    setConnection('loading');
    setError('');
    fetch(`${api}/api/models`, { signal: controller.signal }).then(r => {
      if (!r.ok) throw Error();
      return r.json();
    }).then(d => {
      if (!Array.isArray(d.models)) throw Error();
      setModels(d.models);
      setSelected(d.models.slice(0, 1).map(m => m.id));
      setConnection(d.models.length ? 'ready' : 'empty');
    }).catch(e => { if (e.name !== 'AbortError') { setModels([]); setConnection('failed'); } });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    fetch(`${api}/api/auth/me`).then(r => r.json()).then(d => {
      setUser(d.user);
      if (d.user) { loadProjects(); loadChats(null); }
    }).catch(() => {});
  }, []);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [turns, busy]);

  async function loadProjects() {
    try {
      const r = await fetch(`${api}/api/projects`);
      if (r.ok) setProjects((await r.json()).projects || []);
      else if (r.status === 401) { setUser(null); setProjects([]); }
    } catch {}
  }

  async function loadChats(projectId = currentProject?.id || null) {
    try {
      const url = projectId ? `${api}/api/chats?projectId=${encodeURIComponent(projectId)}` : `${api}/api/chats`;
      const r = await fetch(url);
      if (r.ok) setSavedChats((await r.json()).chats || []);
      else if (r.status === 401) { setUser(null); setSavedChats([]); }
    } catch {}
  }

  async function submitAuth(e) {
    e.preventDefault();
    setAuthMessage('');
    try {
      const r = await fetch(`${api}/api/auth/${authMode}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: authEmail, password: authPassword }) });
      const d = await r.json();
      if (!r.ok) throw Error(d.error || 'No se pudo completar.');
      setUser(d.user);
      setAuthOpen(false);
      setAuthPassword('');
      setScreen('chat');
      await loadProjects();
      await loadChats(null);
    } catch (e) { setAuthMessage(e.message); }
  }

  async function signOut() {
    await fetch(`${api}/api/auth/logout`, { method: 'POST' });
    setUser(null); setSavedChats([]); setProjects([]); setCurrentProject(null); setChatId(null); setTurns([]);
  }

  async function openSavedChat(id) {
    const r = await fetch(`${api}/api/chats/${id}`);
    if (!r.ok) return;
    const d = await r.json();
    setChatId(id);
    const proj = projects.find(p => p.id === d.chat?.project_id) || null;
    if (d.chat?.project_id) setCurrentProject(proj);
    const nextTurns = [];
    for (let i = 0; i < d.messages.length;) {
      const q = d.messages[i++];
      if (q.role !== 'user') continue;
      const group = [];
      while (i < d.messages.length && d.messages[i].role === 'assistant') {
        const m = d.messages[i++];
        group.push({ modelId: m.model_id, status: 'ok', source: m.source, text: m.content });
      }
      nextTurns.push({ id: crypto.randomUUID(), question: q.content, results: group });
    }
    setTurns(nextTurns);
    setScreen('chat');
    setSidebarOpen(false);
  }

  function openProjectModal(project = null) {
    setEditingProjectId(project?.id || null);
    setProjectName(project?.name || '');
    setProjectInstructions(project?.instructions || '');
    setProjectError('');
    setFileError('');
    setProjectModal(true);
    if (project?.id) loadProjectFiles(project.id); else setProjectFiles([]);
  }

  async function loadProjectFiles(projectId) {
    try {
      const r = await fetch(`${api}/api/projects/${projectId}/files`);
      const d = await r.json();
      setProjectFiles(Array.isArray(d.files) ? d.files : []);
    } catch { setProjectFiles([]); }
  }

  async function uploadProjectFiles(e) {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    if (!picked.length || !editingProjectId) return;
    setFileBusy(true);
    setFileError('');
    let saved = 0;
    for (const file of picked) {
      try {
        if (file.size > 10 * 1024 * 1024) throw Error(`${file.name}: máximo 10 MB.`);
        const buffer = await file.arrayBuffer();
        const lower = file.name.toLowerCase();
        let text = '';
        if (lower.endsWith('.pdf')) {
          const [pdfjs, workerUrl] = await Promise.all([
            import('pdfjs-dist'),
            import('pdfjs-dist/build/pdf.worker.min.mjs?url')
          ]);
          pdfjs.GlobalWorkerOptions.workerSrc = workerUrl.default;
          const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise;
          const pages = [];
          for (let i = 1; i <= doc.numPages; i++) {
            const page = await doc.getPage(i);
            const content = await page.getTextContent();
            pages.push(content.items.map(item => item.str || '').join(' '));
          }
          text = pages.join('\n');
        } else if (lower.endsWith('.docx')) {
          const mammoth = (await import('mammoth')).default;
          const result = await mammoth.extractRawText({ arrayBuffer: buffer });
          text = result.value || '';
        } else if (/\.(txt|md|csv)$/.test(lower)) {
          text = new TextDecoder().decode(buffer);
        } else {
          throw Error(`${file.name}: formato no soportado (usa PDF, DOCX, TXT, MD o CSV).`);
        }
        if (!text.trim()) throw Error(`${file.name}: no se pudo extraer texto (¿es un escaneo?).`);
        const r = await fetch(`${api}/api/projects/${editingProjectId}/files`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename: file.name, mimeType: file.type, size: file.size, content: text })
        });
        const d = await r.json();
        if (!r.ok) throw Error(d.error || `No se pudo guardar ${file.name}.`);
        saved++;
      } catch (err) { setFileError(err.message); }
    }
    setFileBusy(false);
    await loadProjectFiles(editingProjectId);
    if (saved) setFileError('');
  }

  async function deleteProjectFile(fileId) {
    if (!editingProjectId || !confirm('¿Eliminar este archivo del proyecto?')) return;
    await fetch(`${api}/api/projects/${editingProjectId}/files/${fileId}`, { method: 'DELETE' });
    await loadProjectFiles(editingProjectId);
  }

  async function saveProject(e) {
    e.preventDefault();
    setProjectError('');
    const payload = { name: projectName.trim(), instructions: projectInstructions.trim() };
    if (!payload.name) { setProjectError('Escribe un nombre para el proyecto.'); return; }
    try {
      const url = editingProjectId ? `${api}/api/projects/${editingProjectId}` : `${api}/api/projects`;
      const method = editingProjectId ? 'PATCH' : 'POST';
      const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const d = await r.json();
      if (!r.ok) throw Error(d.error || 'No se pudo guardar el proyecto.');
      setProjectModal(false);
      await loadProjects();
      if (!editingProjectId) { setCurrentProject(d.project); await loadChats(d.project.id); setChatId(null); setTurns([]); }
      else if (currentProject?.id === editingProjectId) { setCurrentProject(d.project); }
    } catch (err) { setProjectError(err.message); }
  }

  async function removeProject(id) {
    if (!confirm('¿Eliminar este proyecto? Los chats se conservarán, pero sin carpeta.')) return;
    await fetch(`${api}/api/projects/${id}`, { method: 'DELETE' });
    if (currentProject?.id === id) { setCurrentProject(null); await loadChats(null); } else { await loadChats(currentProject?.id || null); }
    await loadProjects();
  }

  function selectProject(project) {
    setCurrentProject(project);
    setChatId(null);
    setTurns([]);
    setError('');
    setSidebarOpen(false);
    loadChats(project?.id || null);
  }

  function changeMode(next) {
    setMode(next);
    if (next === 'single') setSelected(s => s.slice(0, 1).length ? s.slice(0, 1) : models.slice(0, 1).map(m => m.id));
    else setSelected(s => s.length >= 2 ? s : models.slice(0, Math.max(2, s.length || 2)).map(m => m.id));
  }

  function toggle(id) {
    setSelected(s => mode === 'single' ? [id] : s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  }

  async function ask(ids = selected, q = question, forceNew = false, requestMode = mode, targetTurnId = null) {
    if (!q.trim() || (requestMode === 'parallel' && ids.length < 2) || !ids.length) { setError('Escribe una pregunta y selecciona los modelos necesarios.'); return; }
    if (active.current) active.current.abort();
    const controller = new AbortController();
    active.current = controller;
    setBusy(true); setError('');
    if (!forceNew) lastMode.current = requestMode;
    let activeChatId = chatId;
    if (user && !forceNew) {
      try {
        if (!activeChatId) {
          const cr = await fetch(`${api}/api/chats`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: q.slice(0, 80), projectId: currentProject?.id || null }) });
          const cd = await cr.json();
          if (!cr.ok) throw Error(cd.error || 'No se pudo crear el chat.');
          activeChatId = cd.chat.id;
          setChatId(activeChatId);
          await loadChats(currentProject?.id || null);
        }
        const mr = await fetch(`${api}/api/chats/${activeChatId}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'user', content: q }) });
        if (!mr.ok) throw Error('No se guardó tu pregunta en el historial.');
      } catch (e) { setError(`No se pudo guardar el historial (conexión). Las respuestas se siguen mostrando. (${e.message})`); }
    }
    const turnId = targetTurnId || crypto.randomUUID();
    if (targetTurnId) setTurns(items => items.map(t => t.id === turnId ? { ...t, results: t.results.map(x => ids.includes(x.modelId) ? { ...x, status: 'loading', text: undefined } : x) } : t));
    else { setTurns(items => [...items, { id: turnId, question: q, results: ids.map(id => ({ modelId: id, status: 'loading' })) }]); setQuestion(''); }
    try {
      const response = await fetch(`${api}/api/ask/stream`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal, body: JSON.stringify({ visitorId: visitorId(), question: q, mode: requestMode, modelIds: ids, forceNew, cacheMode: lastMode.current, projectId: currentProject?.id || null }) });
      if (!response.ok) { const data = await response.json(); throw Error(data.error || 'Error de consulta.'); }
      const reader = response.body.getReader(), decoder = new TextDecoder();
      let buffer = '';
      function apply(line) {
        if (!line.trim() || active.current !== controller) return;
        const result = JSON.parse(line);
        setTurns(items => items.map(t => t.id === turnId ? { ...t, results: t.results.map(x => x.modelId === result.modelId ? result : x) } : t));
        if (user && activeChatId && result.text) fetch(`${api}/api/chats/${activeChatId}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'assistant', modelId: result.modelId, content: result.text, source: result.source }) }).then(async r => { if (!r.ok) setError('La respuesta se mostró, pero no se pudo guardar en el historial.'); await loadChats(currentProject?.id || null); }).catch(() => setError('La respuesta se mostró, pero falló la conexión al guardar el historial.'));
      }
      while (true) {
        const { value, done } = await reader.read();
        buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
        const lines = buffer.split('\n');
        buffer = lines.pop();
        lines.forEach(apply);
        if (done) { apply(buffer); break; }
      }
    } catch (e) {
      if (active.current !== controller) return;
      if (e.name === 'AbortError') setTurns(items => items.map(t => t.id === turnId ? { ...t, results: t.results.map(x => x.status === 'loading' ? { ...x, status: 'stopped' } : x) } : t));
      else { setError(e.message || 'No se pudo conectar.'); setTurns(items => items.map(t => t.id === turnId ? { ...t, results: t.results.map(x => x.status === 'loading' ? { ...x, status: 'error', text: 'Consulta fallida.' } : x) } : t)); }
    } finally { if (active.current === controller) { active.current = null; setBusy(false); } }
  }

  function stop() { active.current?.abort(); }
  function reset() { if (active.current) { active.current.abort(); active.current = null; } setBusy(false); setQuestion(''); setTurns([]); setError(''); setChatId(null); setSidebarOpen(false); }
  function retry(turnId, id, q) { ask([id], q, true, 'single', turnId); }
  function goHome() { setScreen('landing'); setSidebarOpen(false); }
  function onComposerKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!busy) ask(); }
  }

  if (screen === 'landing') return (
    <div className="landing">
      <header className="landingbar">
        <div className="brand"><span className="brandmark"><BotIcon /></span>ConsultorIA</div>
        <div className="landing-actions">
          <button className="ghost-light" onClick={() => { setScreen('chat'); setAuthMode('login'); setAuthOpen(true); }}>Iniciar sesión</button>
          <button className="account-button" onClick={() => setScreen('chat')}>Abrir consultor</button>
        </div>
      </header>
      <main className="landing-hero">
        <div className="hero-copy">
          <span className="hero-kicker">GROQ · OPENROUTER · CHATGPT · GEMINI</span>
          <h1>Una pregunta.<br /><em>Varias perspectivas.</em></h1>
          <p>Consulta varios modelos de inteligencia artificial en un solo lugar. Organiza tus conversaciones por proyectos y compara respuestas en paralelo.</p>
          <div className="hero-cta">
            <button className="primary" onClick={() => setScreen('chat')}>Ir al consultor</button>
            <button className="hero-account" onClick={() => { setScreen('chat'); setAuthMode('register'); setAuthOpen(true); }}>Crear una cuenta para guardar proyectos e historial</button>
          </div>
          <div className="hero-points">
            <span>Comparación en paralelo</span>
            <span>Proyectos con instrucciones</span>
            <span>Caché inteligente</span>
          </div>
        </div>
        <div className="hero-preview">
          <div className="preview-head">
            <span className="botbadge"><BotIcon /></span>
            <div><b>ConsultorIA</b><p>Comparación en paralelo</p></div>
          </div>
          <div className="preview-bubble question"><small>TU PREGUNTA</small><p>¿Cómo puedo organizar mejor mi semana?</p></div>
          <div className="preview-bubble answer-bubble"><div className="mini-model"><ModelMark id="groq" name="Groq" /><b>Groq</b></div><p>Define tus prioridades y reserva tiempo para tus tareas importantes.</p></div>
          <div className="preview-bubble answer-bubble"><div className="mini-model"><ModelMark id="gemini" name="Gemini" /><b>Gemini</b></div><p>Agrupa tareas similares y deja espacios libres para imprevistos.</p></div>
        </div>
      </main>
    </div>
  );

  const visibleChats = savedChats;

  return (
    <div className="app">
      <header className="topbar">
        <button className="menu-btn" aria-label="Abrir menú" onClick={() => setSidebarOpen(true)}><MenuIcon /></button>
        <div className="brand brand-link" role="button" tabIndex={0} onClick={goHome} onKeyDown={e => e.key === 'Enter' && goHome()}>
          <span className="brandmark" aria-hidden="true"><BotIcon /></span><span>ConsultorIA</span>
        </div>
        <div className="top-actions">
          <span className="toplabel">Espacio de consultas</span>
          {user ? (
            <>
              <span className="account-email">{user.email}</span>
              <button className="account-button" onClick={signOut}>Salir</button>
            </>
          ) : (
            <button className="account-button" onClick={() => { setAuthMode('register'); setAuthOpen(true); setAuthMessage(''); }}>Crear cuenta / Entrar</button>
          )}
        </div>
      </header>

      <div className="workspace">
        <aside className={sidebarOpen ? 'sidebar mobile-open' : 'sidebar'} aria-label="Navegación">
          <button className="sidebar-close" aria-label="Cerrar menú" onClick={() => setSidebarOpen(false)}>×</button>
          <div className="sidebar-top">
            <button className="new-chat-btn" onClick={reset}><PlusIcon /> Nuevo chat</button>
          </div>

          <div className="sidebar-section">
            <div className="sidebar-section-head">
              <span className="sidebar-title"><FolderIcon /> Proyectos</span>
              {user && <button className="icon-btn" title="Nuevo proyecto" aria-label="Nuevo proyecto" onClick={() => openProjectModal(null)}><PlusIcon /></button>}
            </div>
            {!user ? (
              <div className="sidebar-note">Inicia sesión para crear proyectos y guardar tu historial.</div>
            ) : (
              <div className="project-list">
                <button className={!currentProject ? 'nav-item active' : 'nav-item'} onClick={() => selectProject(null)}>
                  <span className="nav-dot" /> <span className="nav-label">Todos los chats</span>
                </button>
                {projects.length === 0 && <div className="sidebar-note subtle">Crea un proyecto para agrupar chats e instrucciones.</div>}
                {projects.map(p => (
                  <div key={p.id} className={currentProject?.id === p.id ? 'project-row active' : 'project-row'}>
                    <button className="nav-item project-name-btn" onClick={() => selectProject(p)} title={p.name}>
                      <span className="nav-dot" /> <span className="nav-label">{p.name}</span>
                    </button>
                    <div className="project-actions">
                      <button className="icon-btn small" title="Editar proyecto" onClick={() => openProjectModal(p)}>✎</button>
                      <button className="icon-btn small danger" title="Eliminar proyecto" onClick={() => removeProject(p.id)}>×</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="sidebar-section grow">
            <div className="sidebar-section-head">
              <span className="sidebar-title"><ChatIcon /> Chats</span>
            </div>
            {!user ? (
              <div className="sidebar-note subtle">Tus conversaciones aparecerán aquí cuando inicies sesión.</div>
            ) : (
              <div className="chat-list">
                {visibleChats.length === 0 && <div className="sidebar-note subtle">No hay chats en esta vista.</div>}
                {visibleChats.map(c => (
                  <button key={c.id} className={chatId === c.id ? 'nav-item active' : 'nav-item'} title={c.title} onClick={() => openSavedChat(c.id)}>
                    <span className="nav-dot" /> <span className="nav-label">{c.title.slice(0, 60)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="sidebar-footer">
            <div className="sidebar-brand"><span className="brandmark mini"><BotIcon /></span><span>ConsultorIA</span></div>
          </div>
        </aside>
        <div className={sidebarOpen ? 'sidebar-backdrop visible' : 'sidebar-backdrop'} onClick={() => setSidebarOpen(false)} aria-hidden="true" />

        <main className="chat-shell">
          <div className="chat-top">
            <div className="chat-top-left">
              <div className="eyebrow">{currentProject ? 'PROYECTO' : 'CONSULTAS'}</div>
              <h1>{currentProject ? currentProject.name : 'Consultor de IA'}</h1>
              <p>{currentProject
                ? (currentProject.instructions ? 'Este proyecto aplica sus instrucciones a tus consultas.' : 'Proyecto sin instrucciones. Puedes agregar instrucciones para guiar a los modelos.')
                : 'Pregunta a uno o varios modelos y compara sus respuestas en el mismo chat.'}</p>
              {currentProject && currentProject.instructions && <div className="project-instructions-preview"><strong>Instrucciones:</strong> {currentProject.instructions.slice(0, 160)}{currentProject.instructions.length > 160 ? '…' : ''}</div>}
            </div>
            {currentProject && <button className="secondary compact" onClick={() => openProjectModal(currentProject)}>Editar proyecto</button>}
          </div>

          <div className="messages" aria-live="polite">
            {turns.length === 0 ? (
              <div className="empty-chat">
                <div className="empty-chat-inner">
                  <div className="emptyicon"><ChatIcon /></div>
                  <strong>{currentProject ? `Proyecto: ${currentProject.name}` : '¿En qué puedo ayudarte hoy?'}</strong>
                  <p>{currentProject
                    ? 'Las preguntas que hagas aquí usarán las instrucciones del proyecto como contexto.'
                    : 'Escribe tu pregunta abajo. Puedes consultar un modelo o comparar varios en paralelo.'}</p>
                  <div className="empty-tips">
                    <span>Modo individual</span>
                    <span>Modo paralelo</span>
                    <span>Proyectos</span>
                    <span>Caché inteligente</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="conversation">
                {turns.map((turn, index) => (
                  <article key={turn.id} className="turn">
                    <div className="msg msg-user">
                      <div className="msg-avatar user">Tú</div>
                      <div className="msg-body">
                        <div className="msg-meta">Pregunta {index + 1}</div>
                        <div className="msg-text">{turn.question}</div>
                      </div>
                    </div>

                    <div className="msg msg-assistant">
                      <div className="msg-avatar bot"><BotIcon /></div>
                      <div className="msg-body">
                        <div className="msg-meta">Respuestas{currentProject ? ` · ${currentProject.name}` : ''}</div>
                        <div className="grid">
                          {turn.results.map(c => {
                            const model = models.find(m => m.id === c.modelId);
                            const mmeta = meta[c.modelId] || { color: '#6d5efc', bg: '#f1efff' };
                            const statusLabel = c.status === 'loading' ? 'Cargando…' : c.status === 'stopped' ? 'Detenido' : c.status === 'error' ? 'Error' : (labels[c.source] || 'Respondido');
                            const showBadge = c.status === 'loading' || c.status === 'stopped';
                            return (
                              <section key={c.modelId} className={`card ${c.status === 'loading' ? 'is-loading' : ''}`} style={{ '--accent': mmeta.color, '--accent-bg': mmeta.bg }}>
                                <div className="cardhead">
                                  <ModelMark id={c.modelId} name={model?.name} />
                                  <div className="cardhead-text">
                                    <strong>{model?.name || c.modelId}</strong>
                                    <span className="model-sub">Modelo de IA</span>
                                  </div>
                                  {showBadge && <div className={`badge badge-${c.status} badge-source-${c.source || 'none'}`}>{statusLabel}</div>}
                                </div>
                                {c.status === 'loading' ? (
                                  <div className="loading-state">
                                    <div className="spinner" style={{ borderColor: mmeta.color + '22', borderTopColor: mmeta.color }} />
                                    <span>Generando respuesta…</span>
                                  </div>
                                ) : (
                                  <div className="answer">{c.text}</div>
                                )}
                                {c.cachedAt && <small className="cache-note">Referencia guardada el {new Date(c.cachedAt).toLocaleString('es')}</small>}
                                {c.notice && <p className="notice">{c.notice}</p>}
                                {c.error && !c.notice && <p className="notice error-detail">Detalle: {c.error}</p>}
                                <div className="card-actions">
                                  <button className="secondary" disabled={busy} onClick={() => retry(turn.id, c.modelId, turn.question)}>Reintentar</button>
                                </div>
                              </section>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </article>
                ))}
                <div ref={bottomRef} />
              </div>
            )}
          </div>

          <div className="composer-wrap">
            {error && <div className="alert composer-alert" role="alert">{error}</div>}
            {connection !== 'ready' && (
              <div className="connection composer-connection" role="status">
                {connection === 'loading' ? 'Buscando modelos…' : connection === 'empty' ? 'La API respondió, pero no tiene modelos habilitados.' : 'No se pudo conectar con la API.'}
                {connection !== 'loading' && <button type="button" onClick={() => setAttempt(x => x + 1)}>Volver a intentar</button>}
              </div>
            )}
            <div className="composer">
              <div className="composer-controls">
                <div className="seg small">
                  {[['single', 'Individual'], ['parallel', 'Paralelo']].map(([v, n]) => (
                    <button type="button" key={v} className={mode === v ? 'chosen' : ''} aria-pressed={mode === v} onClick={() => changeMode(v)}>{n}</button>
                  ))}
                </div>
                <div className="composer-models" aria-label="Modelos">
                  {models.map(m => {
                    const mmeta = meta[m.id] || { color: '#6d5efc' };
                    const on = selected.includes(m.id);
                    return (
                      <button type="button" key={m.id} aria-pressed={on} className={on ? 'chip selected' : 'chip'} style={on ? { borderColor: mmeta.color + '66', background: mmeta.color + '10', color: mmeta.color } : {}} onClick={() => toggle(m.id)} title={m.name}>
                        <span className="dot" style={on ? { background: mmeta.color } : {}} />
                        {m.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="composer-input-row">
                <textarea
                  ref={composerRef}
                  id="question"
                  value={question}
                  maxLength={8000}
                  onChange={e => setQuestion(e.target.value)}
                  onKeyDown={onComposerKeyDown}
                  placeholder={currentProject ? `Escribe tu pregunta para "${currentProject.name}"...` : 'Escribe tu pregunta aquí...'}
                  rows="1"
                />
                {busy ? (
                  <button className="send-btn stop" type="button" onClick={stop} aria-label="Detener" title="Detener"><StopIcon /></button>
                ) : (
                  <button className="send-btn" type="button" onClick={() => ask()} disabled={connection !== 'ready' || !question.trim()} aria-label="Enviar" title="Enviar"><SendIcon /></button>
                )}
              </div>
              <div className="composer-foot">
                <span>{mode === 'parallel' ? 'Se consultarán los modelos seleccionados en paralelo.' : 'Se consultará el modelo seleccionado.'} Enter para enviar, Shift+Enter para salto de línea.</span>
              </div>
            </div>
            <footer className="chat-footer">Las preguntas pueden guardarse en caché para mejorar los tiempos de respuesta. {!user && <button className="inline-link" onClick={() => { setAuthMode('register'); setAuthOpen(true); }}>Inicia sesión para guardar tu historial.</button>}</footer>
          </div>
        </main>
      </div>

      {authOpen && (
        <div className="auth-backdrop" onClick={e => e.target === e.currentTarget && setAuthOpen(false)}>
          <section className="auth-dialog" role="dialog" aria-modal="true" aria-label={authMode === 'register' ? 'Crear cuenta' : 'Iniciar sesión'}>
            <button className="auth-close" onClick={() => setAuthOpen(false)} aria-label="Cerrar">×</button>
            <div className="auth-icon"><BotIcon /></div>
            <h2>{authMode === 'register' ? 'Crear cuenta' : 'Iniciar sesión'}</h2>
            <p>Guarda proyectos y vuelve a abrir tus conversaciones cuando quieras.</p>
            <form onSubmit={submitAuth}>
              <label>Correo electrónico</label>
              <input type="email" autoComplete="email" required value={authEmail} onChange={e => setAuthEmail(e.target.value)} placeholder="tu@correo.com" />
              <label>Contraseña</label>
              <input type="password" autoComplete={authMode === 'register' ? 'new-password' : 'current-password'} minLength={authMode === 'register' ? 10 : 1} required value={authPassword} onChange={e => setAuthPassword(e.target.value)} placeholder={authMode === 'register' ? 'Mínimo 10 caracteres' : 'Tu contraseña'} />
              {authMode === 'register' && <small>Usa al menos 10 caracteres.</small>}
              {authMessage && <div className="alert">{authMessage}</div>}
              <button className="primary" type="submit">{authMode === 'register' ? 'Registrarme' : 'Entrar'}</button>
            </form>
            <button className="auth-switch" onClick={() => { setAuthMode(authMode === 'register' ? 'login' : 'register'); setAuthMessage(''); }}>
              {authMode === 'register' ? '¿Ya tienes cuenta? Inicia sesión' : '¿No tienes cuenta? Regístrate'}
            </button>
          </section>
        </div>
      )}

      {projectModal && (
        <div className="auth-backdrop" onClick={e => e.target === e.currentTarget && setProjectModal(false)}>
          <section className="auth-dialog" role="dialog" aria-modal="true" aria-label={editingProjectId ? 'Editar proyecto' : 'Nuevo proyecto'}>
            <button className="auth-close" onClick={() => setProjectModal(false)} aria-label="Cerrar">×</button>
            <div className="auth-icon"><FolderIcon /></div>
            <h2>{editingProjectId ? 'Editar proyecto' : 'Nuevo proyecto'}</h2>
            <p>Los proyectos agrupan chats y aplican instrucciones a tus consultas (como en ChatGPT).</p>
            <form onSubmit={saveProject}>
              <label>Nombre del proyecto</label>
              <input type="text" required maxLength={80} value={projectName} onChange={e => setProjectName(e.target.value)} placeholder="Ej. Trabajo, Estudios, ConsultorIA..." />
              <label>Instrucciones del proyecto (opcional)</label>
              <textarea value={projectInstructions} maxLength={4000} onChange={e => setProjectInstructions(e.target.value)} placeholder="Ej. Respóndeme en español, de forma breve y práctica..." rows="5" />
              <small>Estas instrucciones se enviarán como contexto en las consultas hechas dentro del proyecto.</small>
              {editingProjectId && (
                <div className="project-files">
                  <label>Archivos del proyecto</label>
                  <small>PDF, Word (.docx), TXT, MD o CSV. Se extrae el texto y se usa como contexto en las consultas del proyecto.</small>
                  <input type="file" accept=".pdf,.docx,.txt,.md,.csv" multiple disabled={fileBusy} onChange={uploadProjectFiles} />
                  {fileBusy && <small>Extrayendo texto…</small>}
                  {projectFiles.length > 0 && (
                    <ul className="file-list">
                      {projectFiles.map(f => (
                        <li key={f.id}>
                          <span className="file-name" title={f.filename}>{f.filename}</span>
                          <small>{Number(f.chars || 0).toLocaleString()} caracteres</small>
                          <button type="button" className="icon-btn small danger" title="Eliminar archivo" onClick={() => deleteProjectFile(f.id)}>×</button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              {fileError && <div className="alert">{fileError}</div>}
              {projectError && <div className="alert">{projectError}</div>}
              <button className="primary" type="submit">{editingProjectId ? 'Guardar cambios' : 'Crear proyecto'}</button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
