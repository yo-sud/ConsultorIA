import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import pg from 'pg';
import { createHash, randomUUID, randomBytes, scryptSync, timingSafeEqual, createHmac } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const app = express();
const port = Number(process.env.PORT || 3001);
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_URL?.includes('localhost') ? false : { rejectUnauthorized: false } });
app.use(cors({ origin: (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',').map(x => x.trim()) }));
app.use(express.json({ limit: '2mb' }));
const models = [
  ...(process.env.GROQ_API_KEY ? [{ id: 'groq', name: 'Groq', provider: 'groq' }] : []),
  ...(process.env.OPENROUTER_API_KEY ? [{ id: 'openrouter', name: 'OpenRouter', provider: 'openrouter' }] : []),
  ...(process.env.GEMINI_API_KEY ? [{ id: 'gemini', name: 'Gemini', provider: 'gemini' }] : []),
  ...((process.env.OPENROUTER_API_KEY || process.env.OPENAI_API_KEY) ? [{ id: 'chatgpt', name: 'ChatGPT', provider: process.env.OPENAI_API_KEY ? 'openai' : 'openrouter_chatgpt' }] : [])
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
  );
  CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(), email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL, instructions TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS project_files (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    filename TEXT NOT NULL, mime_type TEXT NOT NULL DEFAULT '',
    size_bytes INT NOT NULL DEFAULT 0, content_text TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS chats (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT 'Nuevo chat', created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(), chat_id UUID NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
    role TEXT NOT NULL, model_id TEXT, content TEXT NOT NULL, source TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );`);
  await pool.query(`ALTER TABLE chats ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES projects(id) ON DELETE SET NULL;`);
}

const authSecret = process.env.AUTH_SECRET;
function sessionToken(userId) {
  const payload = Buffer.from(JSON.stringify({ sub: userId, exp: Date.now() + 7 * 86400000 })).toString('base64url');
  return payload + '.' + createHmac('sha256', authSecret).update(payload).digest('base64url');
}
function currentUserId(req) {
  if (!authSecret) return null;
  const token = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith('consultoria_session='))?.slice('consultoria_session='.length);
  if (!token) return null;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;
  const expected = createHmac('sha256', authSecret).update(payload).digest();
  const actual = Buffer.from(signature, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try { const data = JSON.parse(Buffer.from(payload, 'base64url').toString()); return data.exp > Date.now() ? data.sub : null; } catch { return null; }
}
function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  return salt + ':' + scryptSync(password, salt, 64).toString('hex');
}
function passwordMatches(password, stored) {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const actual = scryptSync(password, salt, 64), expected = Buffer.from(hash, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
function requireUser(req, res, next) {
  const id = currentUserId(req);
  if (!id) return res.status(401).json({ error: 'Inicia sesión para acceder al historial.' });
  req.userId = id;
  next();
}
function setSession(res, id) {
  res.setHeader('Set-Cookie', 'consultoria_session=' + sessionToken(id) + '; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800');
}

app.post('/api/auth/register', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!authSecret) return res.status(503).json({ error: 'Falta configurar AUTH_SECRET en Render.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 10) return res.status(400).json({ error: 'Usa un correo válido y una contraseña de al menos 10 caracteres.' });
  try {
    const result = await pool.query('INSERT INTO users(email,password_hash) VALUES($1,$2) RETURNING id,email', [email, hashPassword(password)]);
    setSession(res, result.rows[0].id);
    res.status(201).json({ user: result.rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Ese correo ya tiene una cuenta.' });
    console.error('[AUTH_REGISTER_ERROR]', err.message);
    res.status(500).json({ error: 'No se pudo crear la cuenta.' });
  }
});
app.post('/api/auth/login', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase(), password = String(req.body?.password || '');
  const result = await pool.query('SELECT id,email,password_hash FROM users WHERE email=$1', [email]);
  if (!result.rowCount || !passwordMatches(password, result.rows[0].password_hash)) return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
  setSession(res, result.rows[0].id);
  res.json({ user: { id: result.rows[0].id, email: result.rows[0].email } });
});
app.post('/api/auth/logout', (_req, res) => {
  res.setHeader('Set-Cookie', 'consultoria_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0');
  res.json({ ok: true });
});
app.get('/api/auth/me', async (req, res) => {
  const id = currentUserId(req);
  if (!id) return res.json({ user: null });
  const result = await pool.query('SELECT id,email FROM users WHERE id=$1', [id]);
  res.json({ user: result.rows[0] || null });
});
app.get('/api/projects', requireUser, async (req, res) => {
  const result = await pool.query('SELECT id,name,instructions,created_at,updated_at FROM projects WHERE user_id=$1 ORDER BY updated_at DESC', [req.userId]);
  res.json({ projects: result.rows });
});
app.post('/api/projects', requireUser, async (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 80);
  const instructions = String(req.body?.instructions || '').trim().slice(0, 4000);
  if (!name) return res.status(400).json({ error: 'Escribe un nombre para el proyecto.' });
  const result = await pool.query('INSERT INTO projects(user_id,name,instructions) VALUES($1,$2,$3) RETURNING id,name,instructions,created_at,updated_at', [req.userId, name, instructions]);
  res.status(201).json({ project: result.rows[0] });
});
app.patch('/api/projects/:id', requireUser, async (req, res) => {
  const name = req.body?.name !== undefined ? String(req.body.name).trim().slice(0, 80) : undefined;
  const instructions = req.body?.instructions !== undefined ? String(req.body.instructions).trim().slice(0, 4000) : undefined;
  if (name !== undefined && !name) return res.status(400).json({ error: 'El nombre no puede estar vacío.' });
  const current = await pool.query('SELECT id,name,instructions FROM projects WHERE id=$1 AND user_id=$2', [req.params.id, req.userId]);
  if (!current.rowCount) return res.status(404).json({ error: 'Proyecto no encontrado.' });
  const nextName = name ?? current.rows[0].name;
  const nextInstructions = instructions ?? current.rows[0].instructions;
  const result = await pool.query('UPDATE projects SET name=$1,instructions=$2,updated_at=now() WHERE id=$3 AND user_id=$4 RETURNING id,name,instructions,created_at,updated_at', [nextName, nextInstructions, req.params.id, req.userId]);
  res.json({ project: result.rows[0] });
});
app.delete('/api/projects/:id', requireUser, async (req, res) => {
  await pool.query('DELETE FROM projects WHERE id=$1 AND user_id=$2', [req.params.id, req.userId]);
  res.json({ ok: true });
});
app.get('/api/projects/:id/files', requireUser, async (req, res) => {
  const own = await pool.query('SELECT id FROM projects WHERE id=$1 AND user_id=$2', [req.params.id, req.userId]);
  if (!own.rowCount) return res.status(404).json({ error: 'Proyecto no encontrado.' });
  const result = await pool.query('SELECT id,filename,mime_type,size_bytes,created_at, length(content_text) AS chars FROM project_files WHERE project_id=$1 ORDER BY created_at DESC', [req.params.id]);
  res.json({ files: result.rows });
});
app.post('/api/projects/:id/files', requireUser, async (req, res) => {
  const own = await pool.query('SELECT id FROM projects WHERE id=$1 AND user_id=$2', [req.params.id, req.userId]);
  if (!own.rowCount) return res.status(404).json({ error: 'Proyecto no encontrado.' });
  const filename = String(req.body?.filename || '').trim().slice(0, 180);
  const content = String(req.body?.content || '').slice(0, 400000);
  if (!filename || !content.trim()) return res.status(400).json({ error: 'El archivo no contiene texto util.' });
  const result = await pool.query('INSERT INTO project_files(project_id,user_id,filename,mime_type,size_bytes,content_text) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,filename,mime_type,size_bytes,created_at,length(content_text) AS chars', [req.params.id, req.userId, filename, String(req.body?.mimeType || '').slice(0, 100), Math.max(0, Number(req.body?.size) || 0), content]);
  res.status(201).json({ file: result.rows[0] });
});
app.delete('/api/projects/:id/files/:fileId', requireUser, async (req, res) => {
  await pool.query('DELETE FROM project_files WHERE id=$1 AND project_id=$2 AND user_id=$3', [req.params.fileId, req.params.id, req.userId]);
  res.json({ ok: true });
});
app.get('/api/chats', requireUser, async (req, res) => {
  const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : null;
  const result = projectId
    ? await pool.query('SELECT id,title,project_id,created_at,updated_at FROM chats WHERE user_id=$1 AND project_id=$2 ORDER BY updated_at DESC', [req.userId, projectId])
    : await pool.query('SELECT id,title,project_id,created_at,updated_at FROM chats WHERE user_id=$1 ORDER BY updated_at DESC', [req.userId]);
  res.json({ chats: result.rows });
});
app.post('/api/chats', requireUser, async (req, res) => {
  const title = String(req.body?.title || 'Nuevo chat').slice(0, 120);
  const projectId = typeof req.body?.projectId === 'string' ? req.body.projectId : null;
  if (projectId) {
    const p = await pool.query('SELECT id FROM projects WHERE id=$1 AND user_id=$2', [projectId, req.userId]);
    if (!p.rowCount) return res.status(400).json({ error: 'Proyecto no válido.' });
  }
  const result = await pool.query('INSERT INTO chats(user_id,title,project_id) VALUES($1,$2,$3) RETURNING id,title,project_id', [req.userId, title, projectId]);
  res.status(201).json({ chat: result.rows[0] });
});
app.get('/api/chats/:id', requireUser, async (req, res) => {
  const chat = await pool.query('SELECT id,title,project_id FROM chats WHERE id=$1 AND user_id=$2', [req.params.id, req.userId]);
  if (!chat.rowCount) return res.status(404).json({ error: 'Chat no encontrado.' });
  const messages = await pool.query('SELECT role,model_id,content,source,created_at FROM messages WHERE chat_id=$1 ORDER BY created_at', [req.params.id]);
  res.json({ chat: chat.rows[0], messages: messages.rows });
});
app.post('/api/chats/:id/messages', requireUser, async (req, res) => {
  const { role, modelId, content, source } = req.body || {};
  if (!['user', 'assistant'].includes(role) || typeof content !== 'string' || content.length > 30000) return res.status(400).json({ error: 'Mensaje no válido.' });
  const chat = await pool.query('SELECT id FROM chats WHERE id=$1 AND user_id=$2', [req.params.id, req.userId]);
  if (!chat.rowCount) return res.status(404).json({ error: 'Chat no encontrado.' });
  await pool.query('INSERT INTO messages(chat_id,role,model_id,content,source) VALUES($1,$2,$3,$4,$5)', [req.params.id, role, modelId || null, content, source || null]);
  await pool.query('UPDATE chats SET updated_at=now() WHERE id=$1', [req.params.id]);
  res.status(201).json({ ok: true });
});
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
  const controller = new AbortController();
  const timeoutMs = Number(process.env.REQUEST_TIMEOUT_MS || 45000);
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const reference = extra ? `Usa esta respuesta previa solo como referencia y redacta una respuesta útil, corregida y autónoma.\n\nReferencia:\n${extra}\n\n` : '';
  const prompt = reference + question;
  const maxTokens = Math.min(Math.max(Number(process.env.MAX_RESPONSE_TOKENS || 700), 120), 4000);
  const reasoningReserve = Math.min(Math.max(Number(process.env.REASONING_RESERVE || 700), 0), 3000);
  const today = new Date().toISOString().slice(0, 10);
  const brevity = `Responde en español de forma clara y breve. Ve al punto y evita texto innecesario; solo da más detalle si el usuario lo pide. La fecha actual (UTC) es ${today}; úsala para responder preguntas sobre hoy, ayer o mañana.`;
  try {
    if (model.provider === 'groq' || model.provider === 'openrouter' || model.provider === 'openrouter_chatgpt' || model.provider === 'openai') {
      const groq = model.provider === 'groq';
      const openai = model.provider === 'openai';
      const openrouterChatgpt = model.provider === 'openrouter_chatgpt';
      const url = groq
        ? 'https://api.groq.com/openai/v1/chat/completions'
        : openai
          ? 'https://api.openai.com/v1/chat/completions'
          : 'https://openrouter.ai/api/v1/chat/completions';
      const token = groq ? process.env.GROQ_API_KEY : openai ? process.env.OPENAI_API_KEY : process.env.OPENROUTER_API_KEY;
      const rawModel = groq
        ? (process.env.GROQ_MODEL || 'openai/gpt-oss-120b')
        : openai
          ? (process.env.OPENAI_MODEL || 'gpt-4o-mini')
          : openrouterChatgpt
            ? (process.env.OPENROUTER_CHATGPT_MODEL || 'openai/gpt-oss-20b:free')
            : (process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.3-70b-instruct:free');
      const looksLikeKey = /^sk-or-v1-|^sk-|^AIza|^gsk_/.test(rawModel);
      const modelName = looksLikeKey
        ? (openrouterChatgpt ? 'openai/gpt-oss-20b:free' : 'meta-llama/llama-3.3-70b-instruct:free')
        : rawModel;
      const response = await fetch(url, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          ...((groq || openai) ? {} : { 'HTTP-Referer': process.env.SITE_URL || 'https://consultoria.example', 'X-Title': 'ConsultorIA' })
        },
        body: JSON.stringify({
          model: modelName,
          messages: [
            { role: 'system', content: brevity + (extra ? `\n\nUsa esta respuesta previa solo como referencia y redacta una respuesta útil, corregida y autónoma.\n\nReferencia:\n${extra}` : '') },
            { role: 'user', content: question }
          ],
          temperature: 0.5,
          max_tokens: (groq || openai) ? maxTokens : maxTokens + reasoningReserve,
          ...((groq || openai) ? {} : { reasoning: { effort: 'minimal', exclude: true } })
        })
      });
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 600);
        throw new Error(`HTTP ${response.status}: ${detail}`);
      }
      const data = await response.json();
      const choice = data.choices?.[0];
      const raw = choice?.message?.content;
      const text = (Array.isArray(raw)
        ? raw.map(p => (typeof p === 'string' ? p : (p?.text || p?.content || ''))).join('')
        : (raw || choice?.text || '')
      ).toString().trim();
      if (!text) {
        const reason = choice?.finish_reason ? ` (finish_reason: ${choice.finish_reason})` : '';
        throw new Error('El modelo no devolvió texto útil' + reason + '. Reintenta o cambia de modelo.');
      }
      return text;
    }

    if (model.provider === 'gemini') {
      const modelName = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`;
      const response = await fetch(url, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: brevity }] },
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.5, maxOutputTokens: maxTokens }
        })
      });
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 600);
        throw new Error(`HTTP ${response.status}: ${detail}`);
      }
      const data = await response.json();
      const candidate = data.candidates?.[0];
      const text = (candidate?.content?.parts || []).map(part => part.text || '').join('').trim();
      if (!text) {
        const reason = candidate?.finishReason ? ` (finishReason: ${candidate.finishReason})` : '';
        throw new Error('Respuesta vacía del modelo' + reason);
      }
      return text;
    }

    throw new Error(`Proveedor no soportado: ${model.provider}`);
  } catch (err) {
    if (err?.name === 'AbortError') throw new Error(`La consulta tardó demasiado y se canceló (${Math.round(timeoutMs/1000)}s).`);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
async function resolveModel(model, question, mode, forceNew, cacheQuestion=question) {
  const cached = await cacheGet(cacheQuestion, model.id, mode);
  if (cached && !forceNew) return { modelId:model.id,status:'ok',source:'cache_hit',text:cached.answer_text,cachedAt:cached.created_at };
  try {
    const text=await callModel(model,question);
    await cachePut(cacheQuestion,model.id,mode,text,'fresh');
    return {modelId:model.id,status:'ok',source:'fresh',text,cachedAt:null};
  } catch (err) {
        const rawModelName = model.provider === 'groq'
      ? (process.env.GROQ_MODEL || 'openai/gpt-oss-120b')
      : model.provider === 'openai'
        ? (process.env.OPENAI_MODEL || 'gpt-4o-mini')
        : model.provider === 'openrouter_chatgpt'
          ? (process.env.OPENROUTER_CHATGPT_MODEL || 'openai/gpt-oss-20b:free')
          : model.provider === 'gemini'
            ? (process.env.GEMINI_MODEL || 'gemini-2.5-flash')
            : (process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.3-70b-instruct:free');
    const modelName = /^sk-or-v1-|^sk-|^AIza|^gsk_/.test(rawModelName)
      ? (model.provider === 'openrouter_chatgpt' ? 'openai/gpt-oss-20b:free' : 'meta-llama/llama-3.3-70b-instruct:free')
      : rawModelName;
    console.error('[AI_PROVIDER_ERROR]', JSON.stringify({ provider: model.provider, model: model.id, modelName, message: err.message }));
    if (!cached) return {modelId:model.id,status:'error',source:null,text:'Este modelo no está disponible y no hay una respuesta guardada para esta pregunta.',error:err.message,notice:`Detalle: ${err.message.slice(0,300)}`};
    const alternate=models.find(m=>m.id!==model.id);
    if (alternate) {
      try {
        const text=await callModel(alternate,question,cached.answer_text);
        await cachePut(cacheQuestion,model.id,mode,text,'cache_generated_fallback');
        return {modelId:model.id,status:'ok',source:'cache_generated_fallback',text,cachedAt:cached.created_at,notice:'Respuesta de respaldo generada con otro modelo.'};
      } catch {}
    }
    return {modelId:model.id,status:'ok',source:'cache_fallback',text:cached.answer_text,cachedAt:cached.created_at,notice:'Modelo no disponible. Respuesta entregada desde caché.'};
  }
}
app.get('/health', (_req,res)=>res.json({ok:true}));
app.get('/api/models', (_req,res)=>res.json({models:models.map(m=>({...m,enabled:true}))}));
app.post(['/api/ask','/api/ask/stream'], async (req,res)=>{
  const {visitorId,question,mode,modelIds,forceNew=false,cacheMode,projectId}=req.body || {};
  if (typeof visitorId!=='string' || visitorId.length<8 || typeof question!=='string' || !question.trim() || question.length>8000 || !['single','parallel'].includes(mode) || !Array.isArray(modelIds) || modelIds.length<1 || (mode==='single' && modelIds.length!==1) || (mode==='parallel' && modelIds.length<2)) return res.status(400).json({error:'Revisa la pregunta, el modo y los modelos seleccionados.'});
  let projectInstructions = '';
  if (typeof projectId === 'string' && projectId) {
    const uid = currentUserId(req);
    if (uid) {
      const pr = await pool.query('SELECT instructions FROM projects WHERE id=$1 AND user_id=$2', [projectId, uid]);
      projectInstructions = String(pr.rows[0]?.instructions || '').trim().slice(0, 4000);
      const fileRows = await pool.query('SELECT filename,content_text FROM project_files WHERE project_id=$1 AND user_id=$2 ORDER BY created_at LIMIT 20', [projectId, uid]);
      const fileContext = fileRows.rows.map(f => `[Archivo: ${f.filename}]\n${f.content_text}`).join('\n\n').slice(0, 12000);
      projectInstructions = [projectInstructions, fileContext].filter(Boolean).join('\n\n').slice(0, 16000);
    }
  }
  if (new Set(modelIds).size!==modelIds.length || modelIds.some(id=>!models.some(m=>m.id===id))) return res.status(400).json({error:'Uno o más modelos no están habilitados.'});
  try {
    const limit=await checkLimit(visitorId);
    if (!limit.ok) return res.status(429).json({error:'Límite de consultas alcanzado para este visitante. Intenta más tarde.'});
    const effectiveMode=forceNew && ['single','parallel'].includes(cacheMode) ? cacheMode : mode;
    const finalQuestion = projectInstructions ? `Instrucciones del proyecto (síguelas al responder):\n${projectInstructions}\n\nPregunta del usuario:\n${question}` : question;
    const cacheQuestion = projectInstructions ? `[proyecto]${projectInstructions}\n[pregunta]${question}` : question;
    if (req.path.endsWith('/stream')) {
      res.setHeader('Content-Type','application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control','no-store');
      res.flushHeaders();
      await Promise.all(modelIds.map(async id=>{
        let result;
        try { result=await resolveModel(models.find(m=>m.id===id),finalQuestion,effectiveMode,Boolean(forceNew),cacheQuestion); }
        catch (err) { console.error('[AI_REQUEST_ERROR]', JSON.stringify({model:id,message:err.message})); result={modelId:id,status:'error',text:'No se pudo completar esta consulta.'}; }
        if (!res.destroyed) res.write(JSON.stringify(result)+'\n');
      }));
      return res.end();
    }
    const results=await Promise.all(modelIds.map(id=>resolveModel(models.find(m=>m.id===id),finalQuestion,effectiveMode,Boolean(forceNew),cacheQuestion)));
    res.json({requestId:randomUUID(),results});
  } catch (err) { console.error(err); if(res.headersSent) return res.end(); res.status(500).json({error:'No se pudo completar la consulta. Intenta más tarde.'}); }
});
const frontendDirectory = fileURLToPath(new URL('../../frontend/dist/', import.meta.url));
app.use(express.static(frontendDirectory));

initDb().then(()=>app.listen(port,()=>console.log(`API lista en :${port}`))).catch(err=>{console.error('No se pudo conectar a PostgreSQL',err);process.exit(1)});





