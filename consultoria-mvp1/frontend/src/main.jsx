import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

const api = import.meta.env.DEV ? (import.meta.env.VITE_API_URL || 'http://localhost:3001').replace(/\/$/,'') : '';
const labels = {fresh:'Respuesta nueva',cache_hit:'Desde caché',cache_fallback:'Salvavidas desde caché',cache_generated_fallback:'Generada desde caché'};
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
  const [question,setQuestion]=useState(''), [turns,setTurns]=useState([]), [error,setError]=useState(''), [busy,setBusy]=useState(false);
  const [connection,setConnection]=useState('loading'), [attempt,setAttempt]=useState(0);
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
  function reset(){ if(active.current){active.current.abort();active.current=null;}setBusy(false);setQuestion('');setTurns([]);setError('');lastQuestion.current=''; }
  function retry(turnId,id,q){ ask([id],q,true,'single',turnId); }
  return <div className="app">
    <header className="topbar">
      <div className="brand"><span className="brandmark" aria-hidden="true"><BotIcon/></span><span>ConsultorIA</span></div>
      <span className="toplabel">Espacio de consultas</span>
    </header>
    <div className="workspace">
      <aside className="rail" aria-label="Acciones">
        <button className="railactive" title="Consultas" aria-label="Consultas"><ChatIcon/></button>
        <button title="Nuevo chat" aria-label="Nuevo chat" onClick={reset}><PlusIcon/></button>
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
              <textarea id="question" value={question} maxLength={8000} onChange={e=>setQuestion(e.target.value)} placeholder="Escribe aquí lo que quieres preguntar…" rows="6" required/>
              <div className="fieldgroup"><span className="field">Modo de consulta</span>
                <div className="seg">{[['single','Individual'],['parallel','Paralelo']].map(([v,n])=><button type="button" key={v} className={mode===v?'chosen':''} aria-pressed={mode===v} onClick={()=>changeMode(v)}>{n}</button>)}</div>
              </div>
              <div className="fieldgroup"><span className="field">Modelos disponibles</span>
                <div className="chips">{models.map(m=><button type="button" key={m.id} aria-pressed={selected.includes(m.id)} className={selected.includes(m.id)?'chip selected':'chip'} onClick={()=>toggle(m.id)}><span className="dot"/>{m.name}{selected.includes(m.id)?' ✓':''}</button>)}</div>
                {connection!=='ready' && <div className="connection" role="status">
                  {connection==='loading'?'Buscando modelos…':connection==='empty'?'La API respondió, pero no tiene modelos habilitados.':'No se pudo conectar con la API. Revisa la dirección del backend publicado.'}
                  {connection!=='loading' && <button type="button" onClick={()=>setAttempt(x=>x+1)}>Volver a intentar</button>}
                </div>}
              </div>
              <div className="actions"><button className="primary" disabled={busy || connection!=='ready'} type="submit">Consultar <span aria-hidden="true">→</span></button>{busy && <button className="secondary" type="button" onClick={stop}>Detener</button>}</div>
            </form>
            {error && <div className="alert" role="alert">{error}</div>}
          </section>
          <section className="results">
            <div className="resulttitle"><span className="botbadge"><BotIcon/></span><div><h2>Respuestas</h2><p>Resultados por modelo</p></div></div>
            {turns.length===0 ? <div className="empty"><div className="emptyicon"><ChatIcon/></div><strong>Tu conversación empieza aquí</strong><p>Las respuestas aparecerán cuando envíes una pregunta.</p></div> :
              <div className="conversation">{turns.map((turn,index)=><article key={turn.id} className="turn">
                <div className="turnquestion"><span className="userbadge">Tú</span><div><small>Pregunta {index+1}</small><p>{turn.question}</p></div></div>
                <div className="grid">{turn.results.map(c=><section key={c.modelId} className="card">
                  <div className="cardhead"><span className="logo">{(models.find(m=>m.id===c.modelId)?.name || '?').slice(0,1)}</span><strong>{models.find(m=>m.id===c.modelId)?.name || c.modelId}</strong></div>
                  <div className="badge">{c.status==='loading'?'Cargando…':c.status==='stopped'?'Detenido':c.status==='error'?'Error':labels[c.source] || 'Respondido'}</div>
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
  </div>;
}
createRoot(document.getElementById('root')).render(<App/>);
