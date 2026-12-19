import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

const api = import.meta.env.DEV ? (import.meta.env.VITE_API_URL || 'http://localhost:3001').replace(/\/$/,'') : '';
const labels = {fresh:'Respuesta nueva',cache_hit:'Desde cachÃ©',cache_fallback:'Salvavidas desde cachÃ©',cache_generated_fallback:'Generada desde cachÃ©'};
function visitorId() {
  let id=localStorage.getItem('visitor_id');
  if (!id) { id=crypto.randomUUID(); localStorage.setItem('visitor_id',id); }
  return id;
}
function BotIcon(){return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="4" y="8" width="16" height="12" rx="4"/><path d="M12 8V4m-2 0h4M2 12v4m20-4v4M9 13h.01M15 13h.01M9 17h6" strokeLinecap="round"/></svg>}
function ChatIcon(){return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M20 11a8 8 0 0 1-8 8H7l-4 3 1-6a8 8 0 1 1 16-5Z" strokeLinejoin="round"/></svg>}
function PlusIcon(){return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 5v14M5 12h14" strokeLinecap="round"/></svg>}
function App() {
  const [models,setModels]=useState([]), [selected,setSelected]=useState([]), [mode,setMode]=useState('single');
  const [question,setQuestion]=useState(''), [turns,setTurns]=useState([]), [screen,setScreen]=useState('landing'), [error,setError]=useState(''), [busy,setBusy]=useState(false);
  const [connection,setConnection]=useState('loading'), [attempt,setAttempt]=useState(0);
  const [user,setUser]=useState(null), [authOpen,setAuthOpen]=useState(false), [authMode,setAuthMode]=useState('register'), [authEmail,setAuthEmail]=useState(''), [authPassword,setAuthPassword]=useState(''), [authMessage,setAuthMessage]=useState(''), [savedChats,setSavedChats]=useState([]), [chatId,setChatId]=useState(null);
  const active=useRef(null), lastQuestion=useRef(''), lastMode=useRef('single');
  useEffect(()=>{
    const controller=new AbortController();
    setConnection('loading');setError('');
    fetch(`${api}/api/models`,{signal:controller.signal}).then(r=>{
      if(!r.ok) throw Error();return r.json();
    }).then(d=>{
      if(!Array.isArray(d.models)) throw Error();
      setModels(d.models);setSelected(d.models.slice(0,1).map(m=>m.id));
      setConnection(d.models.length?'ready':'empty');
    }).catch(e=>{if(e.name!=='AbortError') {setModels([]);setConnection('failed');}});
    return ()=>controller.abort();
  },[attempt]);
  useEffect(()=>{ fetch(`${api}/api/auth/me`).then(r=>r.json()).then(d=>{setUser(d.user);if(d.user) loadChats();}).catch(()=>{}); },[]);
  async function loadChats(){try{const r=await fetch(`${api}/api/chats`);if(r.ok)setSavedChats((await r.json()).chats||[]);else if(r.status===401){setUser(null);setSavedChats([]);}}catch{}}
  async function submitAuth(e){e.preventDefault();setAuthMessage('');try{const r=await fetch(`${api}/api/auth/${authMode}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:authEmail,password:authPassword})});const d=await r.json();if(!r.ok)throw Error(d.error||'No se pudo completar.');setUser(d.user);setAuthOpen(false);setAuthPassword('');setScreen('chat');await loadChats();}catch(e){setAuthMessage(e.message);}}
  async function signOut(){await fetch(`${api}/api/auth/logout`,{method:'POST'});setUser(null);setSavedChats([]);setChatId(null);setTurns([]);}
  async function openSavedChat(id){const r=await fetch(`${api}/api/chats/${id}`);if(!r.ok)return;const d=await r.json();setChatId(id);setTurns([]);for(let i=0;i<d.messages.length;){const q=d.messages[i++];if(q.role!=='user')continue;const group=[];while(i<d.messages.length&&d.messages[i].role==='assistant'){const m=d.messages[i++];group.push({modelId:m.model_id,status:'ok',source:m.source,text:m.content});}setTurns(t=>[...t,{id:crypto.randomUUID(),question:q.content,results:group}]);}setScreen('chat');}
  function changeMode(next) {
    setMode(next);
    if(next==='single') setSelected(s=>s.slice(0,1));
    else setSelected(models.slice(0,Math.max(2,selected.length)).map(m=>m.id));
  }
  function toggle(id) { setSelected(s=>mode==='single'?[id]:s.includes(id)?s.filter(x=>x!==id):[...s,id]); }
  async function ask(ids=selected, q=question, forceNew=false, requestMode=mode, targetTurnId=null) {
    if (!q.trim() || (requestMode==='parallel' && ids.length<2) || !ids.length) {setError('Escribe una pregunta y selecciona los modelos necesarios.');return;}
    if(active.current) active.current.abort();
    const controller=new AbortController();active.current=controller;setBusy(true);setError('');lastQuestion.current=q;if(!forceNew) lastMode.current=requestMode;
    let activeChatId=chatId;
    if(user&&!forceNew){try{if(!activeChatId){const cr=await fetch(`${api}/api/chats`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:q.slice(0,80)})});const cd=await cr.json();if(!cr.ok)throw Error(cd.error||'No se pudo crear el chat.');activeChatId=cd.chat.id;setChatId(activeChatId);await loadChats();}const mr=await fetch(`${api}/api/chats/${activeChatId}/messages`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:'user',content:q})});if(!mr.ok)throw Error('No se guardÃ³ tu pregunta en el historial.');}catch(e){setError(`No se pudo guardar el chat: ${e.message}`);}}
    const turnId=targetTurnId || crypto.randomUUID();
    if(targetTurnId) setTurns(items=>items.map(t=>t.id===turnId?{...t,results:t.results.map(x=>ids.includes(x.modelId)?{...x,status:'loading',text:undefined}:x)}:t));
    else setTurns(items=>[...items,{id:turnId,question:q,results:ids.map(id=>({modelId:id,status:'loading'}))}]);
    try {
      const response=await fetch(`${api}/api/ask/stream`,{method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,body:JSON.stringify({visitorId:visitorId(),question:q,mode:requestMode,modelIds:ids,forceNew,cacheMode:lastMode.current})});
      if(!response.ok) { const data=await response.json(); throw Error(data.error || 'Error de consulta.'); }
      const reader=response.body.getReader(), decoder=new TextDecoder();
      let buffer='';
      function apply(line) {
        if(!line.trim() || active.current!==controller) return;
        const result=JSON.parse(line);
        setTurns(items=>items.map(t=>t.id===turnId?{...t,results:t.results.map(x=>x.modelId===result.modelId?result:x)}:t));
        if(user&&activeChatId&&result.text) fetch(`${api}/api/chats/${activeChatId}/messages`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:'assistant',modelId:result.modelId,content:result.text,source:result.source})}).then(async r=>{if(!r.ok)setError('La respuesta apareciÃ³, pero no se pudo guardar en el historial.');await loadChats();}).catch(()=>setError('La respuesta apareciÃ³, pero fallÃ³ el guardado del historial.'));
      }
      while(true) {
        const {value,done}=await reader.read();
        buffer+=decoder.decode(value || new Uint8Array(),{stream:!done});
        const lines=buffer.split('\n');buffer=lines.pop();
        lines.forEach(apply);
        if(done) {apply(buffer);break;}
      }
    } catch(e) {
      if(active.current!==controller) return;
      if(e.name==='AbortError') setTurns(items=>items.map(t=>t.id===turnId?{...t,results:t.results.map(x=>x.status==='loading'?{...x,status:'stopped'}:x)}:t));
      else {setError(e.message || 'No se pudo conectar.');setTurns(items=>items.map(t=>t.id===turnId?{...t,results:t.results.map(x=>x.status==='loading'?{...x,status:'error',text:'Consulta fallida.'}:x)}:t));}
    } finally { if(active.current===controller){active.current=null;setBusy(false);} }
  }
  function stop(){active.current?.abort();}
  function reset(){ if(active.current){active.current.abort();active.current=null;}setBusy(false);setQuestion('');setTurns([]);setError('');setChatId(null); }
  function retry(turnId,id,q){ ask([id],q,true,'single',turnId); }
  if(screen==='landing') return <div className="landing"><header className="landingbar"><div className="brand"><span className="brandmark"><BotIcon/></span>ConsultorIA</div><button className="account-button" onClick={()=>setScreen('chat')}>Abrir consultor â†’</button></header><main className="landing-hero"><div className="hero-copy"><span className="hero-kicker">GROQ Â· OPENROUTER</span><h1>Una pregunta.<br/><em>Varias perspectivas.</em></h1><p>Consulta modelos de inteligencia artificial en un solo lugar. Pregunta a uno o compara respuestas en paralelo.</p><button className="primary" onClick={()=>setScreen('chat')}>Ir al consultor â†’</button><button className="hero-account" onClick={()=>{setScreen('chat');setAuthMode('register');setAuthOpen(true);}}>Crear una cuenta para guardar mi historial</button></div><div className="hero-preview"><div className="preview-head"><span className="botbadge"><BotIcon/></span><div><b>ConsultorIA</b><p>ComparaciÃ³n en paralelo</p></div></div><div className="preview-bubble"><small>TU PREGUNTA</small><p>Â¿CÃ³mo puedo organizar mejor mi semana?</p></div><div className="preview-bubble answer-bubble"><b>Groq</b><p>Define tus prioridades y reserva tiempo para tus tareas importantes.</p></div><div className="preview-bubble answer-bubble"><b>OpenRouter</b><p>Agrupa tareas similares y deja espacios para enfocarte.</p></div><div className="preview-bubble answer-bubble"><b>ChatGPT</b><p>Prioriza 3 objetivos y revisa tu avance al final del día.</p></div></div></main></div>;
  return <div className="app">
    <header className="topbar">
      <div className="brand"><span className="brandmark" aria-hidden="true"><BotIcon/></span><span>ConsultorIA</span></div>
      <div className="top-actions"><span className="toplabel">Espacio de consultas</span>{user?<><span className="account-email">{user.email}</span><button className="account-button" onClick={signOut}>Salir</button></>:<button className="account-button" onClick={()=>{setAuthMode('register');setAuthOpen(true);setAuthMessage('');}}>Crear cuenta / Entrar</button>}</div>
    </header>
    <div className="workspace">
      <aside className="rail" aria-label="Acciones">
        <button className="railactive" title="Consultas" aria-label="Consultas"><ChatIcon/></button>
        <button title="Nuevo chat" aria-label="Nuevo chat" onClick={reset}><PlusIcon/></button>
        {user&&<nav className="saved-chat-list"><strong>HISTORIAL</strong>{savedChats.length===0&&<small>Tus chats guardados aparecerÃ¡n aquÃ­.</small>}{savedChats.map(c=><button key={c.id} title={c.title} onClick={()=>openSavedChat(c.id)}>{c.title.slice(0,80)}</button>)}</nav>}
      </aside>
      <main className="shell">
        <div className="intro">
          <div><div className="eyebrow">CONSULTAS</div><h1>Consultor de IA</h1><p>Haz una pregunta y compara las respuestas de tus modelos.</p></div>
          <button className="secondary" onClick={reset}><PlusIcon/> Nuevo chat</button>
        </div>
        <div className="layout">
          <section className="panel">
            <h2>Preparar consulta</h2>
            <form onSubmit={e=>{e.preventDefault();ask();}}>
              <label htmlFor="question">Tu pregunta</label>
              <textarea id="question" value={question} maxLength={8000} onChange={e=>setQuestion(e.target.value)} placeholder="Escribe aquÃ­ lo que quieres preguntarâ€¦" rows="6" required/>
              <div className="fieldgroup"><span className="field">Modo de consulta</span>
                <div className="seg">{[['single','Individual'],['parallel','Paralelo']].map(([v,n])=><button type="button" key={v} className={mode===v?'chosen':''} aria-pressed={mode===v} onClick={()=>changeMode(v)}>{n}</button>)}</div>
              </div>
              <div className="fieldgroup"><span className="field">Modelos disponibles</span>
                <div className="chips">{models.map(m=><button type="button" key={m.id} aria-pressed={selected.includes(m.id)} className={selected.includes(m.id)?'chip selected':'chip'} onClick={()=>toggle(m.id)}><span className="dot"/>{m.name}{selected.includes(m.id)?' âœ“':''}</button>)}</div>
                {connection!=='ready' && <div className="connection" role="status">
                  {connection==='loading'?'Buscando modelosâ€¦':connection==='empty'?'La API respondiÃ³, pero no tiene modelos habilitados.':'No se pudo conectar con la API. Revisa la direcciÃ³n del backend publicado.'}
                  {connection!=='loading' && <button type="button" onClick={()=>setAttempt(x=>x+1)}>Volver a intentar</button>}
                </div>}
              </div>
              <div className="actions"><button className="primary" disabled={busy || connection!=='ready'} type="submit">Consultar <span aria-hidden="true">â†’</span></button>{busy && <button className="secondary" type="button" onClick={stop}>Detener</button>}</div>
            </form>
            {error && <div className="alert" role="alert">{error}</div>}
          </section>
          <section className="results">
            <div className="resulttitle"><span className="botbadge"><BotIcon/></span><div><h2>Respuestas</h2><p>Resultados por modelo</p></div></div>
            {turns.length===0 ? <div className="empty"><div className="emptyicon"><ChatIcon/></div><strong>Tu conversaciÃ³n empieza aquÃ­</strong><p>Las respuestas aparecerÃ¡n cuando envÃ­es una pregunta.</p></div> :
              <div className="conversation">{turns.map((turn,index)=><article key={turn.id} className="turn">
                <div className="turnquestion"><span className="userbadge">TÃº</span><div><small>Pregunta {index+1}</small><p>{turn.question}</p></div></div>
                <div className="grid">{turn.results.map(c=><section key={c.modelId} className="card">
                  <div className="cardhead"><span className="logo">{(models.find(m=>m.id===c.modelId)?.name || '?').slice(0,1)}</span><strong>{models.find(m=>m.id===c.modelId)?.name || c.modelId}</strong></div>
                  <div className="badge">{c.status==='loading'?'Cargandoâ€¦':c.status==='stopped'?'Detenido':c.status==='error'?'Error':labels[c.source] || 'Respondido'}</div>
                  {c.status==='loading'?<div className="spinner"/>:<div className="answer">{c.text}</div>}
                  {c.cachedAt && <small>Referencia guardada el {new Date(c.cachedAt).toLocaleString('es')}</small>}{c.notice && <p className="notice">{c.notice}</p>}
                  <button className="secondary" disabled={busy} onClick={()=>retry(turn.id,c.modelId,turn.question)}>Reintentar</button>
                </section>)}</div>
              </article>)}</div>}
          </section>
        </div>
        <footer>Las preguntas pueden guardarse para mejorar los tiempos de respuesta.</footer>
      </main>
    </div>
    {authOpen&&<div className="auth-backdrop"><section className="auth-dialog"><button className="auth-close" onClick={()=>setAuthOpen(false)}>Ã—</button><h2>{authMode==='register'?'Crear cuenta':'Iniciar sesiÃ³n'}</h2><p>Guarda y vuelve a abrir tus conversaciones.</p><form onSubmit={submitAuth}><label>Correo electrÃ³nico</label><input type="email" autoComplete="email" required value={authEmail} onChange={e=>setAuthEmail(e.target.value)}/><label>ContraseÃ±a</label><input type="password" autoComplete={authMode==='register'?'new-password':'current-password'} minLength={authMode==='register'?10:1} required value={authPassword} onChange={e=>setAuthPassword(e.target.value)}/>{authMode==='register'&&<small>Usa al menos 10 caracteres.</small>}{authMessage&&<div className="alert">{authMessage}</div>}<button className="primary" type="submit">{authMode==='register'?'Registrarme':'Entrar'}</button></form><button className="auth-switch" onClick={()=>{setAuthMode(authMode==='register'?'login':'register');setAuthMessage('');}}>{authMode==='register'?'Ya tengo cuenta':'Crear una cuenta'}</button></section></div>}
  </div>;
}
createRoot(document.getElementById('root')).render(<App/>);


