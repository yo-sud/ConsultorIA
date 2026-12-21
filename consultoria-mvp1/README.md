# ConsultorIA - Render unificado

React/Vite y Express se publican en un único servicio web. En producción la interfaz utiliza rutas relativas a la misma dirección del servidor. Neon sigue alojando PostgreSQL.

## Estructura

```text
backend/
frontend/
package.json
```

## Publicar en Render

1. Sube los archivos del proyecto descomprimido a GitHub. Conserva las carpetas `backend` y `frontend` juntas.
2. Abre el Web Service existente en Render y entra en Settings.
3. Cambia Root Directory a la carpeta que contiene ambas carpetas. Déjalo vacío si están en la raíz del repositorio.
4. Define Build Command como `npm install --prefix backend && npm install --prefix frontend && npm run build --prefix frontend`.
5. Define Start Command como `npm start --prefix backend`.
6. Conserva las variables existentes de Neon y de los proveedores que uses en Environment. No hace falta configurar VITE_API_URL para esta versión.

Variables de IA (opcional según proveedor, el modelo aparece solo si su key existe):
- `GROQ_API_KEY` (opcional `GROQ_MODEL`)
- `OPENROUTER_API_KEY` (opcional `OPENROUTER_MODEL`)
- `GEMINI_API_KEY` para Gemini (opcional `GEMINI_MODEL`, por defecto `gemini-3.5-flash-lite`)
- `ChatGPT (gratis vía OpenRouter)`: se habilita automáticamente si ya tienes `OPENROUTER_API_KEY`. Usa un modelo GPT-OSS free por defecto (`OPENROUTER_CHATGPT_MODEL=openai/gpt-oss-20b:free`). No requiere `OPENAI_API_KEY` ni cobro de OpenAI.
- `OPENAI_API_KEY` (opcional, solo si quieres la API oficial de OpenAI/ChatGPT y aceptas posible cobro; `OPENAI_MODEL` por defecto `gpt-4o-mini`)

> Para evitar cobros: usa Gemini en capa gratuita y no configures `OPENAI_API_KEY` oficial.

Ajustes opcionales de consumo/respuesta:
- `MAX_RESPONSE_TOKENS` (por defecto `700`): límite de texto visible por respuesta.
- `REASONING_RESERVE` (por defecto `700`, solo OpenRouter): tokens extra reservados para modelos que piensan antes de responder. Evita que se queden sin texto. Pon `0` para desactivar el margen.
- `REQUEST_TIMEOUT_MS` (por defecto `45000`): tiempo de espera por consulta.

7. Añade `AUTH_SECRET` en Environment con un valor aleatorio largo. Este valor firma las sesiones de inicio de sesión.
8. Guarda y vuelve a desplegar desde el código actualizado.
9. Abre la URL principal de Render. La interfaz debe aparecer allí. Comprueba también `/health` y `/api/models`.
10. Crea una cuenta desde el botón de la interfaz, consulta un modelo y verifica que el chat aparezca en la lista lateral.

Archivos por proyecto: abre un proyecto desde el lápiz ✎ y usa “Archivos del proyecto”. Acepta PDF, Word (.docx), TXT, MD y CSV (máx. 10 MB por archivo). El texto se extrae en el navegador y se guarda en Neon; ese texto se envía como contexto en las consultas del proyecto. Los PDF escaneados sin texto legible no se pueden procesar.

Vercel ya no es necesario para esta publicación. Mantén el despliegue anterior hasta comprobar que Render funciona.

## Desarrollo local

Con Node.js 20 o superior, instala las dependencias en la raíz y en ambas carpetas. Copia `backend/.env.example` a `backend/.env` y completa los valores. Ejecuta `npm run dev` desde la raíz. Vite utiliza la API local en el puerto 3001.
