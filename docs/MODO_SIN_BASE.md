# Modo de pruebas sin base de datos

Permite usar la aplicación sin pagar una base de datos. Se entra con una clave.

**Estado actual:** encendido en lo que publica Vercel, con la huella de una clave en `next.config.ts` (bloque `env`).
La huella es pública y no permite averiguar la clave, que tiene el administrador. No depende de ninguna variable.

## Poner una clave propia

La variable `UTOPIA_CLAVE_ACCESO` reemplaza a la clave de la huella.

1. Elegir una clave de 12 caracteres o más. Quien la tenga puede entrar y gastar el saldo de OpenAI.
2. Crearla en el proyecto de Vercel (Settings, Environment Variables) con el nombre `UTOPIA_CLAVE_ACCESO`, para
   Production y, si se usan, para Preview.
3. Volver a publicar: las variables sólo se leen en un despliegue nuevo.

No hace falta quitar `DATABASE_URL` ni los secretos de inicio de sesión: con la clave puesta se ignoran.

Siguen siendo necesarias `OPENAI_API_KEY` y `TAVILY_API_KEY`, que son las que consumen saldo.

## Qué cambia

| | Con base | Sin base |
|---|---|---|
| Entrada | Correo y contraseña | La clave; dura 30 días en cada navegador |
| Asistente | Normas en la base vectorial | Normas en los archivos de `src/data/tax_docs` |
| Informes y consultas | En el servidor y en el navegador | Sólo en el navegador (los tres últimos informes) |
| Documentos subidos | Se indexan | Viajan con la conversación y no se guardan |
| Contabilidad, Mi negocio, Indicadores, Alertas, Datos de la empresa | Visibles | Ocultas |
| Conexiones ERP, plan, cuenta y solicitudes de datos en Ajustes | Visibles | Ocultas |
| Verificación de informes, API de clientes, tareas programadas | Activas | Apagadas |

Si la persona borra los datos del navegador o cambia de equipo, pierde sus informes.

Cambiar la clave y volver a publicar cierra la entrada de todos a la vez.

## Cambiar la clave sin entrar a Vercel

La clave debe ser aleatoria y larga (24 letras y números), porque su huella queda a la vista. La huella es
`sha256(base64url(sha256("utopia-pase:v2:" + clave)))` en hexadecimal; se reemplaza en `next.config.ts`.

## Estados de la entrada

Sin la huella (fuera de Vercel, o si se borra el bloque de `next.config.ts`):

| `UTOPIA_CLAVE_ACCESO` | `DATABASE_URL` | Resultado |
|---|---|---|
| 12 caracteres o más | cualquiera | Se entra con la clave |
| Menos de 12 | cualquiera | No entra nadie; `/acceso` explica por qué |
| Vacía | puesta | Aplicación completa |
| Vacía | vacía, en producción | No entra nadie: sin usuarios ni clave, cualquiera gastaría el saldo |
| Vacía | vacía, en desarrollo | Abierta |

## Volver a la base de datos

1. Crear la base y poner su dirección en `DATABASE_URL`.
2. Correr `npm run db:actualizar` y, para que el asistente encuentre normas, `npm run db:ingest`.
3. Borrar `UTOPIA_CLAVE_ACCESO` y el bloque `env` de `next.config.ts`, y volver a publicar.

Las secciones ocultas reaparecen. Los informes guardados en el navegador no se copian a la base.

## Búsqueda de normas en archivos

`src/lib/rag/normas-locales.ts` divide cada norma por artículos y ordena por coincidencia de palabras (BM25). En las
normas compiladas distingue el texto vigente, las notas del editor y las redacciones anteriores: las dos últimas salen
rotuladas y con menos peso. No hace llamadas externas. La primera consulta de cada servidor tarda unos dos segundos
mientras lee los archivos; las siguientes, menos de medio segundo.

Busca palabras, no significados: una pregunta con términos distintos a los de la norma puede no encontrarla.

Para medirla: `npx tsx scripts/normas-locales-medir.ts` o, con una sola consulta,
`npx tsx scripts/normas-locales-medir.ts "Art. 240 E.T."`.
