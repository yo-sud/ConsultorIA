import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import pg from 'pg';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const app = express();
const port = Number(process.env.PORT || 3001);
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_URL?.includes('localhost') ? false : { rejectUnauthorized: false } });
app.use(cors({ origin: (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',').map(x => x.trim()) }));
app.use(express.json({ limit: '64kb' }));
const models = [
  ...(process.env.GROQ_API_KEY ? [{ id: 'groq', name: 'Groq', provider: 'groq' }] : []),
  ...(process.env.OPENROUTER_API_KEY ? [{ id: 'openrouter', name: 'OpenRouter', provider: 'openrouter' }] : [])
];

async function initDb() {
  await pool.query(`CREATE TABLE IF NOT EXISTS cache_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(), cache_key TEXT NOT NULL UNIQUE,
    question_original TEXT NOT NULL, question_normalized TEXT NOT NULL, model_id TEXT NOT NULL, mode TEXT NOT NULL,
    answer_text TEXT NOT NULL, answer_source TEXT NOT NULL DEFAULT 'fresh',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), last_used_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    reuse_count INT NOT NULL DEFAULT 0, is_valid BOOLEAN NOT NULL DEFAULT true
  );
  CREATE TABLE IF NOT EXISTS visitor_usage (
    visitor_id TEXT PRIMARY KEY, window_start TIMESTAMPTZ NOT NULL,
    request_count INT NOT NULL DEFAULT 0, updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );`);
}
function normalize(q) { return q.trim().toLowerCase().replace(/\s+/g, ' ').replace(/[?!.]+$/g, ''); }
function key(q, model, mode) { return createHash('sha256').update(`${normalize(q)}|${model}|${mode}`).digest('hex'); }
async function cacheGet(q, model, mode) {
  const result = await pool.query('SELECT * FROM cache_entries WHERE cache_key=$1 AND is_valid=true', [key(q, model, mode)]);
  if (!result.rowCount) return null;
  await pool.query('UPDATE cache_entries SET last_used_at=now(), reuse_count=reuse_count+1 WHERE id=$1', [result.rows[0].id]);
  return result.rows[0];
}
async function cachePut(q, model, mode, answer, source='fresh') {
  await pool.query(`INSERT INTO cache_entries(cache_key,question_original,question_normalized,model_id,mode,answer_text,answer_source)
    VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(cache_key) DO UPDATE SET answer_text=EXCLUDED.answer_text, answer_source=EXCLUDED.answer_source, created_at=now(),last_used_at=now(),is_valid=true`, [key(q, model, mode),q,normalize(q),model,mode,answer,source]);
}
async function checkLimit(visitorId) {
  const max = Number(process.env.LIMIT_MAX_REQUESTS || 20), windowMs = Number(process.env.LIMIT_WINDOW_SECONDS || 3600)*1000;
  const now = Date.now();
  const r = await pool.query('SELECT * FROM visitor_usage WHERE visitor_id=$1', [visitorId]);
  if (!r.rowCount || now - new Date(r.rows[0].window_start).getTime() >= windowMs) {
    await pool.query(`INSERT INTO visitor_usage(visitor_id,window_start,request_count,updated_at) VALUES($1,now(),1,now()) ON CONFLICT(visitor_id) DO UPDATE SET window_start=now(),request_count=1,updated_at=now()`, [visitorId]);
    return { ok: true };
  }
  if (r.rows[0].request_count >= max) return { ok: false };
  await pool.query('UPDATE visitor_usage SET request_count=request_count+1,updated_at=now() WHERE visitor_id=$1', [visitorId]);
  return { ok: true };
}
async function callModel(model, question, extra='') {
  const groq = model.provider === 'groq';
  const url = groq ? 'https://api.groq.com/openai/v1/chat/completions' : 'https://openrouter.ai/api/v1/chat/completions';
  const token = groq ? process.env.GROQ_API_KEY : process.env.OPENROUTER_API_KEY;
  const modelName = groq ? (process.env.GROQ_MODEL || 'openai/gpt-oss-120b') : (process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.3-70b-instruct:free');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Number(process.env.REQUEST_TIMEOUT_MS || 30000));
  try {
    const response = await fetch(url, { method:'POST', signal:controller.signal, headers:{'Authorization':`Bearer ${token}`,'Content-Type':'application/json', ...(groq ? {} : {'HTTP-Referer':process.env.SITE_URL || 'https://consultoria.example','X-Title':'ConsultorIA'})}, body:JSON.stringify({model:modelName,messages:[...(extra ? [{role:'system',content:`Usa esta respuesta previa solo como referencia y redacta una respuesta útil, corregida y autónoma.\n\nReferencia:\n${extra}`}]:[]),{role:'user',content:question}],temperature:0.7}) });
    if (!response.ok) {
      const detail=(await response.text()).slice(0,600);
      throw new Error(`HTTP ${response.status}: ${detail}`);
    }
    const data=await response.json();
    const text=data.choices?.[0]?.message?.content?.trim();
    if (!text) throw new Error('Respuesta vacía');
    return text;
  } finally { clearTimeout(timer); }
}
async function resolveModel(model, question, mode, forceNew) {
  const cached = await cacheGet(question, model.id, mode);
  if (cached && !forceNew) return { modelId:model.id,status:'ok',source:'cache_hit',text:cached.answer_text,cachedAt:cached.created_at };
  try {
    const text=await callModel(model,question);
    await cachePut(question,model.id,mode,text,'fresh');
    return {modelId:model.id,status:'ok',source:'fresh',text,cachedAt:null};
  } catch (err) {
    console.error('[AI_PROVIDER_ERROR]', JSON.stringify({provider:model.provider,model:model.id,modelName:model.provider==='groq'?(process.env.GROQ_MODEL||'openai/gpt-oss-120b'):(process.env.OPENROUTER_MODEL||'meta-llama/llama-3.3-70b-instruct:free'),message:err.message}));
    if (!cached) return {modelId:model.id,status:'error',source:null,text:'Este modelo no está disponible y no hay una respuesta guardada para esta pregunta.',error:err.message};
    const alternate=models.find(m=>m.id!==model.id);
    if (alternate) {
      try {
        const text=await callModel(alternate,question,cached.answer_text);
        await cachePut(question,model.id,mode,text,'cache_generated_fallback');
        return {modelId:model.id,status:'ok',source:'cache_generated_fallback',text,cachedAt:cached.created_at,notice:'Respuesta de respaldo generada con otro modelo.'};
      } catch {}
    }
    return {modelId:model.id,status:'ok',source:'cache_fallback',text:cached.answer_text,cachedAt:cached.created_at,notice:'Modelo no disponible. Respuesta entregada desde caché.'};
  }
}
app.get('/health', (_req,res)=>res.json({ok:true}));
app.get('/api/models', (_req,res)=>res.json({models:models.map(m=>({...m,enabled:true}))}));
app.post(['/api/ask','/api/ask/stream'], async (req,res)=>{
  const {visitorId,question,mode,modelIds,forceNew=false,cacheMode}=req.body || {};
  if (typeof visitorId!=='string' || visitorId.length<8 || typeof question!=='string' || !question.trim() || question.length>8000 || !['single','parallel'].includes(mode) || !Array.isArray(modelIds) || modelIds.length<1 || (mode==='single' && modelIds.length!==1) || (mode==='parallel' && modelIds.length<2)) return res.status(400).json({error:'Revisa la pregunta, el modo y los modelos seleccionados.'});
  if (new Set(modelIds).size!==modelIds.length || modelIds.some(id=>!models.some(m=>m.id===id))) return res.status(400).json({error:'Uno o más modelos no están habilitados.'});
  try {
    const limit=await checkLimit(visitorId);
    if (!limit.ok) return res.status(429).json({error:'Límite de consultas alcanzado para este visitante. Intenta más tarde.'});
    const effectiveMode=forceNew && ['single','parallel'].includes(cacheMode) ? cacheMode : mode;
    if (req.path.endsWith('/stream')) {
      res.setHeader('Content-Type','application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control','no-store');
      res.flushHeaders();
      await Promise.all(modelIds.map(async id=>{
        let result;
        try { result=await resolveModel(models.find(m=>m.id===id),question,effectiveMode,Boolean(forceNew)); }
        catch (err) { console.error('[AI_REQUEST_ERROR]', JSON.stringify({model:id,message:err.message})); result={modelId:id,status:'error',text:'No se pudo completar esta consulta.'}; }
        if (!res.destroyed) res.write(JSON.stringify(result)+'\n');
      }));
      return res.end();
    }
    const results=await Promise.all(modelIds.map(id=>resolveModel(models.find(m=>m.id===id),question,effectiveMode,Boolean(forceNew))));
    res.json({requestId:randomUUID(),results});
  } catch (err) { console.error(err); if(res.headersSent) return res.end(); res.status(500).json({error:'No se pudo completar la consulta. Intenta más tarde.'}); }
});
const frontendDirectory = fileURLToPath(new URL('../../frontend/dist/', import.meta.url));
app.use(express.static(frontendDirectory));

initDb().then(()=>app.listen(port,()=>console.log(`API lista en :${port}`))).catch(err=>{console.error('No se pudo conectar a PostgreSQL',err);process.exit(1)});
