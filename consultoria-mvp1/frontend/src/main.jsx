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
  groq: { color: '#ea580c', bg: '#fff4ee', letter: 'G' },
  openrouter: { color: '#6366f1', bg: '#f0f1ff', letter: 'OR' },
  gemini: { color: '#1a73e8', bg: '#ecf4ff', letter: 'Ge' },
  chatgpt: { color: '#10a37f', bg: '#ecf9f5', letter: 'GP' }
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
function PlusIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 5v14M5 12h14" strokeLinecap="round"/></svg>;
}
function SendIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z" strokeLinecap="round" strokeLinejoin="round"/></svg>;
}
function ModelMark({ id, name }) {
  const m = meta[id] || { color: '#6d5efc', bg: '#f1efff', letter: (name || '?').slice(0, 2).toUpperCase() };
  return <span className="logo" style={{ color: m.color, background: m.bg, borderColor: m.color + '33' }}>{m.letter}</span>;
}

function App() {
  const [models, setModels] = useState([]);
  const [selected, setSelected] = useState([]);
  const [mode, setMode] = useState('single');
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState([]);
  const [screen, setScreen] = useState('landing');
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
  const active = useRef(null);
  const lastQuestion = useRef('');
  const lastMode = useRef('single');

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
    fetch(`${api}/api/auth/me`).then(r => r.json()).then(d => { setUser(d.user); if (d.user) loadChats(); }).catch(() => {});
  }, []);

  async function loadChats() {
    try {
      const r = await fetch(`${api}/api/chats`);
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
      await loadChats();
    } catch (e) { setAuthMessage(e.message); }
  }

  async function signOut() {
    await fetch(`${api}/api/auth/logout`, { method: 'POST' });
    setUser(null); setSavedChats([]); setChatId(null); setTurns([]);
  }

  async function openSavedChat(id) {
    const r = await fetch(`${api}/api/chats/${id}`);
    if (!r.ok) return;
    const d = await r.json();
    setChatId(id);
    setTurns([]);
    for (let i = 0; i < d.messages.length;) {
      const q = d.messages[i++];
      if (q.role !== 'user') continue;
      const group = [];
      while (i < d.messages.length && d.messages[i].role === 'assistant') {
        const m = d.messages[i++];
        group.push({ modelId: m.model_id, status: 'ok', source: m.source, text: m.content });
      }
      setTurns(t => [...t, { id: crypto.randomUUID(), question: q.content, results: group }]);
    }
    setScreen('chat');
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
    lastQuestion.current = q;
    if (!forceNew) lastMode.current = requestMode;
    let activeChatId = chatId;
    if (user && !forceNew) {
      try {
        if (!activeChatId) {
          const cr = await fetch(`${api}/api/chats`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: q.slice(0, 80) }) });
          const cd = await cr.json();
          if (!cr.ok) throw Error(cd.error || 'No se pudo crear el chat.');
          activeChatId = cd.chat.id;
          setChatId(activeChatId);
          await loadChats();
        }
        const mr = await fetch(`${api}/api/chats/${activeChatId}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'user', content: q }) });
        if (!mr.ok) throw Error('No se guardó tu pregunta en el historial.');
      } catch (e) { setError(`No se pudo guardar el chat: ${e.message}`); }
    }
    const turnId = targetTurnId || crypto.randomUUID();
    if (targetTurnId) setTurns(items => items.map(t => t.id === turnId ? { ...t, results: t.results.map(x => ids.includes(x.modelId) ? { ...x, status: 'loading', text: undefined } : x) } : t));
    else setTurns(items => [...items, { id: turnId, question: q, results: ids.map(id => ({ modelId: id, status: 'loading' })) }]);
    try {
      const response = await fetch(`${api}/api/ask/stream`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal, body: JSON.stringify({ visitorId: visitorId(), question: q, mode: requestMode, modelIds: ids, forceNew, cacheMode: lastMode.current }) });
      if (!response.ok) { const data = await response.json(); throw Error(data.error || 'Error de consulta.'); }
      const reader = response.body.getReader(), decoder = new TextDecoder();
      let buffer = '';
      function apply(line) {
        if (!line.trim() || active.current !== controller) return;
        const result = JSON.parse(line);
        setTurns(items => items.map(t => t.id === turnId ? { ...t, results: t.results.map(x => x.modelId === result.modelId ? result : x) } : t));
        if (user && activeChatId && result.text) fetch(`${api}/api/chats/${activeChatId}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'assistant', modelId: result.modelId, content: result.text, source: result.source }) }).then(async r => { if (!r.ok) setError('La respuesta apareció, pero no se pudo guardar en el historial.'); await loadChats(); }).catch(() => setError('La respuesta apareció, pero falló el guardado del historial.'));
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
  function reset() { if (active.current) { active.current.abort(); active.current = null; } setBusy(false); setQuestion(''); setTurns([]); setError(''); setChatId(null); }
  function retry(turnId, id, q) { ask([id], q, true, 'single', turnId); }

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
          <p>Consulta varios modelos de inteligencia artificial en un solo lugar. Pregunta a uno o compara respuestas en paralelo, sin complicarte.</p>
          <div className="hero-cta">
            <button className="primary" onClick={() => setScreen('chat')}>Ir al consultor</button>
            <button className="hero-account" onClick={() => { setScreen('chat'); setAuthMode('register'); setAuthOpen(true); }}>Crear una cuenta para guardar mi historial</button>
          </div>
          <div className="hero-points">
            <span>Comparación en paralelo</span>
            <span>Respuestas con caché</span>
            <span>Sin iniciar sesión para usar</span>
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

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand brand-link" role="button" tabIndex={0} onClick={() => setScreen('landing')} onKeyDown={e => e.key === 'Enter' && setScreen('landing')}>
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
        <aside className="rail" aria-label="Acciones">
          <button className="railactive" title="Consultas" aria-label="Consultas"><ChatIcon /></button>
          <button title="Nuevo chat" aria-label="Nuevo chat" onClick={reset}><PlusIcon /></button>
          {user && (
            <nav className="saved-chat-list">
              <strong>HISTORIAL</strong>
              {savedChats.length === 0 && <small>Tus chats guardados aparecerán aquí.</small>}
              {savedChats.map(c => (
                <button key={c.id} className={chatId === c.id ? 'history-active' : ''} title={c.title} onClick={() => openSavedChat(c.id)}>
                  <span className="history-dot" aria-hidden="true" />
                  <span className="history-title">{c.title.slice(0, 80)}</span>
                </button>
              ))}
            </nav>
          )}
        </aside>

        <main className="shell">
          <div className="intro">
            <div>
              <div className="eyebrow">CONSULTAS</div>
              <h1>Consultor de IA</h1>
              <p>Haz una pregunta y compara las respuestas de tus modelos en un solo lugar.</p>
            </div>
            <button className="secondary" onClick={reset}><PlusIcon /> Nuevo chat</button>
          </div>

          <div className="layout">
            <section className="panel">
              <div className="panel-head">
                <h2>Preparar consulta</h2>
                <p className="panel-sub">Elige el modo, selecciona modelos y envía tu pregunta.</p>
              </div>
              <form onSubmit={e => { e.preventDefault(); ask(); }}>
                <label htmlFor="question">Tu pregunta</label>
                <textarea id="question" value={question} maxLength={8000} onChange={e => setQuestion(e.target.value)} placeholder="Escribe aquí lo que quieres preguntar..." rows="6" required />

                <div className="fieldgroup">
                  <span className="field">Modo de consulta</span>
                  <div className="seg">
                    {[['single', 'Individual'], ['parallel', 'Paralelo']].map(([v, n]) => (
                      <button type="button" key={v} className={mode === v ? 'chosen' : ''} aria-pressed={mode === v} onClick={() => changeMode(v)}>{n}</button>
                    ))}
                  </div>
                  <p className="hint">{mode === 'parallel' ? 'Se enviará la misma pregunta a varios modelos para comparar respuestas.' : 'Se enviará la pregunta a un solo modelo.'}</p>
                </div>

                <div className="fieldgroup">
                  <span className="field">Modelos disponibles</span>
                  <div className="chips">
                    {models.map(m => {
                      const mmeta = meta[m.id] || { color: '#6d5efc' };
                      const on = selected.includes(m.id);
                      return (
                        <button type="button" key={m.id} aria-pressed={on} className={on ? 'chip selected' : 'chip'} style={on ? { borderColor: mmeta.color + '66', background: mmeta.color + '12', color: mmeta.color } : {}} onClick={() => toggle(m.id)}>
                          <span className="dot" style={on ? { background: mmeta.color } : {}} />
                          {m.name}
                          {on ? ' ✓' : ''}
                        </button>
                      );
                    })}
                  </div>
                  {connection !== 'ready' && (
                    <div className="connection" role="status">
                      {connection === 'loading' ? 'Buscando modelos…' : connection === 'empty' ? 'La API respondió, pero no tiene modelos habilitados.' : 'No se pudo conectar con la API. Revisa la dirección del backend publicado.'}
                      {connection !== 'loading' && <button type="button" onClick={() => setAttempt(x => x + 1)}>Volver a intentar</button>}
                    </div>
                  )}
                </div>

                <div className="actions">
                  <button className="primary" disabled={busy || connection !== 'ready'} type="submit"><SendIcon /> Consultar</button>
                  {busy && <button className="secondary" type="button" onClick={stop}>Detener</button>}
                </div>
              </form>
              {error && <div className="alert" role="alert">{error}</div>}
            </section>

            <section className="results">
              <div className="resulttitle">
                <span className="botbadge"><BotIcon /></span>
                <div>
                  <h2>Respuestas</h2>
                  <p>Resultados por modelo{busy ? ' · consultando…' : ''}</p>
                </div>
              </div>

              {turns.length === 0 ? (
                <div className="empty">
                  <div className="emptyicon"><ChatIcon /></div>
                  <strong>Tu conversación empieza aquí</strong>
                  <p>Escribe una pregunta, elige uno o varios modelos y verás las respuestas en este panel.</p>
                  <div className="empty-tips">
                    <span>Modo individual</span>
                    <span>Modo paralelo</span>
                    <span>Caché inteligente</span>
                  </div>
                </div>
              ) : (
                <div className="conversation">
                  {turns.map((turn, index) => (
                    <article key={turn.id} className="turn">
                      <div className="turnquestion">
                        <span className="userbadge">Tú</span>
                        <div>
                          <small>Pregunta {index + 1}</small>
                          <p>{turn.question}</p>
                        </div>
                      </div>
                      <div className="grid">
                        {turn.results.map(c => {
                          const model = models.find(m => m.id === c.modelId);
                          const mmeta = meta[c.modelId] || { color: '#6d5efc', bg: '#f1efff' };
                          const statusLabel = c.status === 'loading' ? 'Cargando…' : c.status === 'stopped' ? 'Detenido' : c.status === 'error' ? 'Error' : (labels[c.source] || 'Respondido');
                          return (
                            <section key={c.modelId} className={`card ${c.status === 'loading' ? 'is-loading' : ''}`} style={{ '--accent': mmeta.color, '--accent-bg': mmeta.bg }}>
                              <div className="cardhead">
                                <ModelMark id={c.modelId} name={model?.name} />
                                <div className="cardhead-text">
                                  <strong>{model?.name || c.modelId}</strong>
                                  <span className="model-sub">Modelo de IA</span>
                                </div>
                              </div>
                              <div className={`badge badge-${c.status} badge-source-${c.source || 'none'}`}>{statusLabel}</div>
                              {c.status === 'loading' ? (
                                <div className="loading-state">
                                  <div className="spinner" style={{ borderTopColor: mmeta.color, borderColor: mmeta.color + '22', borderTop: `3px solid ${mmeta.color}` }} />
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
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>

          <footer>Las preguntas pueden guardarse para mejorar los tiempos de respuesta (caché). {!user && <button className="inline-link" onClick={() => { setAuthMode('register'); setAuthOpen(true); }}>Inicia sesión para guardar tu historial.</button>}</footer>
        </main>
      </div>

      {authOpen && (
        <div className="auth-backdrop" onClick={e => e.target === e.currentTarget && setAuthOpen(false)}>
          <section className="auth-dialog" role="dialog" aria-modal="true" aria-label={authMode === 'register' ? 'Crear cuenta' : 'Iniciar sesión'}>
            <button className="auth-close" onClick={() => setAuthOpen(false)} aria-label="Cerrar">×</button>
            <div className="auth-icon"><BotIcon /></div>
            <h2>{authMode === 'register' ? 'Crear cuenta' : 'Iniciar sesión'}</h2>
            <p>Guarda y vuelve a abrir tus conversaciones cuando quieras.</p>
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
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);

