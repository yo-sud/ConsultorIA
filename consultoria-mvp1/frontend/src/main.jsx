import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

const api = (import.meta.env.VITE_API_URL || 'http://localhost:3001').replace(/\/$/,'');
const labels = {fresh:'Respuesta nueva',cache_hit:'Desde caché',cache_fallback:'Salvavidas desde caché',cache_generated_fallback:'Generada desde caché'};
function visitorId() {
  let id=localStorage.getItem('visitor_id');
  if (!id) { id=crypto.randomUUID(); localStorage.setItem('visitor_id',id); }
  return id;
}
function App() {
  const [models,setModels]=useState([]), [selected,setSelected]=useState([]), [mode,setMode]=useState('single');
  const [question,setQuestion]=useState(''), [cards,setCards]=useState([]), [error,setError]=useState(''), [busy,setBusy]=useState(false);
  const active=useRef(null), lastQuestion=useRef(''), lastMode=useRef('single');
  useEffect(()=>{ fetch(`${api}/api/models`).then(r=>{if(!r.ok) throw Error();return r.json()}).then(d=>{
    setModels(d.models);setSelected(d.models.slice(0,1).map(m=>m.id));
  }).catch(()=>setError('No se pudo conectar con la API. Intenta recargar la página.')); return ()=>active.current?.abort(); },[]);
  function changeMode(next) {
    setMode(next);
    if(next==='single') setSelected(s=>s.slice(0,1));
    else setSelected(models.slice(0,Math.max(2,selected.length)).map(m=>m.id));
  }
  function toggle(id) { setSelected(s=>mode==='single'?[id]:s.includes(id)?s.filter(x=>x!==id):[...s,id]); }
  async function ask(ids=selected, q=question, forceNew=false, requestMode=mode) {
    if (!q.trim() || (requestMode==='parallel' && ids.length<2) || !ids.length) {setError('Escribe una pregunta y selecciona los modelos necesarios.');return;}
    if(active.current) active.current.abort();
    const controller=new AbortController();active.current=controller;setBusy(true);setError('');lastQuestion.current=q;if(!forceNew) lastMode.current=requestMode;
    if(forceNew) setCards(c=>c.map(x=>ids.includes(x.modelId)?{...x,status:'loading'}:x));
    else setCards(ids.map(id=>({modelId:id,status:'loading'})));
    try {
      const response=await fetch(`${api}/api/ask/stream`,{method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,body:JSON.stringify({visitorId:visitorId(),question:q,mode:requestMode,modelIds:ids,forceNew,cacheMode:lastMode.current})});
      if(!response.ok) { const data=await response.json(); throw Error(data.error || 'Error de consulta.'); }
      const reader=response.body.getReader(), decoder=new TextDecoder();
      let buffer='';
      function apply(line) {
        if(!line.trim() || active.current!==controller) return;
        const result=JSON.parse(line);
        setCards(c=>c.map(x=>x.modelId===result.modelId?result:x));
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
      if(e.name==='AbortError') setCards(c=>c.map(x=>x.status==='loading'?{...x,status:'stopped'}:x));
      else {setError(e.message || 'No se pudo conectar.');setCards(c=>c.map(x=>x.status==='loading'?{...x,status:'error',text:'Consulta fallida.'}:x));}
    } finally { if(active.current===controller){active.current=null;setBusy(false);} }
  }
  function stop(){active.current?.abort();}
  function reset(){ if(active.current){active.current.abort();active.current=null;}setBusy(false);setQuestion('');setCards([]);setError('');lastQuestion.current=''; }
  function retry(id){ const ids=[id]; ask(ids,lastQuestion.current,true,'single'); }
  return <main className="shell">
    <header><div><div className="eyebrow">LABORATORIO DE IA</div><h1>ConsultorIA</h1><p>Pregunta y compara respuestas de distintos modelos.</p></div><button className="secondary" onClick={reset}>Nuevo chat</button></header>
    <section className="panel"><form onSubmit={e=>{e.preventDefault();ask();}}>
      <label htmlFor="question">Tu pregunta</label><textarea id="question" value={question} maxLength={8000} onChange={e=>setQuestion(e.target.value)} placeholder="Escribe tu pregunta aquí…" rows="5" required/>
      <div className="controls"><div><span className="field">Modo</span><div className="seg">{[['single','Individual'],['parallel','Paralelo']].map(([v,n])=><button type="button" key={v} className={mode===v?'chosen':''} onClick={()=>changeMode(v)}>{n}</button>)}</div></div>
      <div className="models"><span className="field">Modelos</span><div className="chips">{models.map(m=><button type="button" key={m.id} className={selected.includes(m.id)?'chip selected':'chip'} onClick={()=>toggle(m.id)}>{selected.includes(m.id)?'✓ ':''}{m.name}</button>)}{!models.length && <span>Sin modelos disponibles</span>}</div></div></div>
      <div className="actions"><button className="primary" disabled={busy || !models.length} type="submit">Consultar</button>{busy && <button className="secondary" type="button" onClick={stop}>Detener</button>}</div>
    </form></section>
    {error && <div className="alert" role="alert">{error}</div>}
    {cards.length>0 && <section><h2>Respuestas</h2><div className="grid">{cards.map(c=><article key={c.modelId} className="card"><div className="cardhead"><span className="logo">{(models.find(m=>m.id===c.modelId)?.name || '?').slice(0,1)}</span><strong>{models.find(m=>m.id===c.modelId)?.name || c.modelId}</strong></div>
      <div className="badge">{c.status==='loading'?'Cargando…':c.status==='stopped'?'Detenido':c.status==='error'?'Error':labels[c.source] || 'Respondido'}</div>
      {c.status==='loading'?<div className="spinner"/>:<div className="answer">{c.text}</div>}
      {c.cachedAt && <small>Referencia guardada el {new Date(c.cachedAt).toLocaleString('es')}</small>}{c.notice && <p className="notice">{c.notice}</p>}
      <button className="secondary" disabled={busy} onClick={()=>retry(c.modelId)}>Reintentar</button></article>)}</div></section>}
    <footer>Las preguntas pueden guardarse para mejorar los tiempos de respuesta.</footer>
  </main>;
}
createRoot(document.getElementById('root')).render(<App/>);
