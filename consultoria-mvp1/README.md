# ConsultorIA — MVP 1

App web para consultas individuales/paralelas, caché PostgreSQL, límite por visitante y controles de detener/reintentar. El frontend es Vite + React y el backend Express.

## Antes de empezar
- Node.js 20+
- Cuenta GitHub, Vercel, Render y Neon
- API key de Groq. Para otro modelo alternativo configura también OpenRouter.

## Ejecutar localmente
1. Crea una base PostgreSQL en Neon y copia su connection string.
2. En `backend`, copia `.env.example` a `.env` y rellena `DATABASE_URL` y claves de proveedor.
3. En `frontend`, crea `.env` con `VITE_API_URL=http://localhost:3001`.
4. Desde la carpeta raíz ejecuta `npm install`, `npm install --prefix backend`, `npm install --prefix frontend`.
5. Ejecuta `npm run dev` y abre la dirección que indique Vite (normalmente http://localhost:5173).

Las tablas se crean automáticamente al iniciar el backend.

## Publicar
### Backend en Render
1. Sube esta carpeta a un repositorio GitHub.
2. En Render crea un **Web Service** conectado al repositorio.
3. Root Directory: `backend`; Build Command: `npm install`; Start Command: `npm start`.
4. Añade `DATABASE_URL`, `GROQ_API_KEY`, `GROQ_MODEL`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `CORS_ORIGIN`, `LIMIT_MAX_REQUESTS`, `LIMIT_WINDOW_SECONDS` y `REQUEST_TIMEOUT_MS` como variables. `CORS_ORIGIN` será la URL de Vercel, se puede añadir después.
5. Espera a que el servicio quede activo. Comprueba `https://TU-BACKEND.onrender.com/health`.

### Frontend en Vercel
1. En Vercel importa el mismo repositorio.
2. Root Directory: `frontend`; Framework Preset: Vite; Build Command: `npm run build`; Output Directory: `dist`.
3. Añade `VITE_API_URL=https://TU-BACKEND.onrender.com` y despliega.
4. Copia la URL asignada por Vercel y actualiza `CORS_ORIGIN` en Render con esa URL. Reinicia/re-despliega el backend.
5. Abre la URL de Vercel y prueba una consulta individual, una paralela y un reintento.

## Modelos
La configuración inicial expone Groq y, si se configura, OpenRouter. Ambos usan endpoints compatibles con chat completions. Los nombres de modelo se definen con `GROQ_MODEL` y `OPENROUTER_MODEL`. Revisa las cuotas y modelos disponibles en tus cuentas antes del despliegue.

## Alcance y notas
- No incluye registro, historial ni panel admin, que están fuera del MVP 1.
- La interfaz aborta la petición al detenerla. El proveedor podría haber empezado a procesarla antes de recibir la cancelación.
- El caché evita llamadas en preguntas repetidas. Si el proveedor falla, se devuelve la respuesta cacheada si existe. Si hay otro proveedor configurado, intenta generar una respuesta de respaldo usando la respuesta cacheada como contexto.
- El límite por `visitorId` es básico y puede reiniciarse si el usuario borra los datos del navegador.
- Las claves de proveedores van solo en Render. Nunca añadas claves a variables `VITE_*`.

## Subir a GitHub desde PowerShell

Crea primero un repositorio vacío en GitHub. Desde la carpeta del proyecto ejecuta, sustituyendo la URL por la de tu repositorio.

```powershell
git init
git add .
git commit -m "MVP 1 ConsultorIA"
git branch -M main
git remote add origin https://github.com/TU-USUARIO/TU-REPO.git
git push -u origin main
```

## Orden recomendado de publicación

1. En Neon crea un proyecto y copia la cadena de conexión desde **Connect**. Guárdala como `DATABASE_URL` en Render.
2. Obtén claves de Groq y OpenRouter si quieres habilitar el modo paralelo con los dos proveedores. Selecciona modelos disponibles en tus cuentas y configura sus identificadores en Render.
3. Publica el backend en Render siguiendo los pasos anteriores. Comprueba `/health` y `/api/models`. Este último debe listar dos modelos para usar el modo paralelo.
4. Importa el repositorio en Vercel y configura `VITE_API_URL` con la URL HTTPS de Render.
5. Una vez publicada la interfaz, configura `CORS_ORIGIN` en Render con el origen exacto de Vercel, sin ruta ni barra final. Vuelve a desplegar el backend.
6. Abre la URL pública de Vercel. Prueba una pregunta nueva, repítela para ver el caché y usa Reintentar para solicitar una respuesta nueva.

Los nombres de modelos del archivo de ejemplo son valores iniciales. Si alguno ya no está disponible, cambia la variable correspondiente por un identificador vigente del proveedor. La publicación requiere tus cuentas y credenciales. No se han desplegado servicios desde este proyecto.
