# ConsultorIA â€” Render unificado

React/Vite y Express se publican en un Ãºnico servicio web. En producciÃ³n la interfaz utiliza rutas relativas a la misma direcciÃ³n del servidor. Neon sigue alojando PostgreSQL.

## Estructura

```text
backend/
frontend/
package.json
```

## Publicar en Render

1. Sube los archivos del proyecto descomprimido a GitHub. Conserva las carpetas `backend` y `frontend` juntas.
2. Abre el Web Service existente en Render y entra en Settings.
3. Cambia Root Directory a la carpeta que contiene ambas carpetas. DÃ©jalo vacÃ­o si estÃ¡n en la raÃ­z del repositorio.
4. Define Build Command como `npm install --prefix backend && npm install --prefix frontend && npm run build --prefix frontend`.
5. Define Start Command como `npm start --prefix backend`.
6. Conserva las variables existentes de Neon, Groq y OpenRouter en Environment. No hace falta configurar VITE_API_URL para esta versiÃ³n.
7. AÃ±ade `AUTH_SECRET` en Environment con un valor aleatorio largo. Este valor firma las sesiones de inicio de sesiÃ³n.
8. Guarda y vuelve a desplegar desde el cÃ³digo actualizado.
9. Abre la URL principal de Render. La interfaz debe aparecer allÃ­. Comprueba tambiÃ©n `/health` y `/api/models`.
10. Crea una cuenta desde el botÃ³n de la interfaz, consulta un modelo y verifica que el chat aparezca en la lista lateral.

Vercel ya no es necesario para esta publicaciÃ³n. MantÃ©n el despliegue anterior hasta comprobar que Render funciona.

## Desarrollo local

Con Node.js 20 o superior, instala las dependencias en la raÃ­z y en ambas carpetas. Copia `backend/.env.example` a `backend/.env` y completa los valores. Ejecuta `npm run dev` desde la raÃ­z. Vite utiliza la API local en el puerto 3001.


