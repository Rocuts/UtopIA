# Continuidad — UtopIA

Actualizado: 2026-12-27. Estado de `main` tras la actualización de cierre de 2026: normativa 2027, cifrado poscuántico,
firma de informes, Ley 1581, seguridad, accesibilidad y dependencias; y del rediseño completo de la interfaz.

## Interfaz

Contrato: [docs/spec/diseno-interfaz.md](../spec/diseno-interfaz.md). Léelo antes de tocar una pantalla.

- Zalando Sans en títulos y Geist en el resto; los colores no cambiaron. Iconos de Phosphor, sólo desde
  `src/components/ui/icons.ts`.
- La franja superior muestra la ecuación patrimonial del último informe; Inicio, los pendientes reales.
- El diario, los periodos, el mayor y la conciliación están conectados al servidor. Mi negocio guarda sin conexión y
  sincroniza una sola vez (`src/lib/pyme/localDB.ts`).
- Terceros y centros de costo (`src/lib/accounting/auxiliaries`): páginas, buscador en la línea del asiento y columnas
  NIT / Centro de costo en el archivo de saldos iniciales.
- Alertas administra los avisos por correo (`src/lib/notifications`): nadie los recibe sin aceptar desde su buzón, y la
  baja pide un clic. Sólo se ofrecen los eventos que algún proceso despacha.
- Ajustes lista y desconecta los ERP guardados en el servidor (`erp-connections-store.ts`).
- Revisoría fiscal calcula la obligación de tener revisor (`src/lib/normativa/revisor-fiscal.ts`).
- Las tres etapas del informe comparten fallos y reintento (`phase-failure.ts`); si el cliente se desconecta, el servidor
  deja de generar.
- `/admin` ya es una consola con datos reales; sólo está en español.
- Lo que sale de `localStorage` se lee después de hidratar (`useLocalStorageItem`, `WorkspaceContext`).

## Modo sin base de datos

La base de Neon se borró para no pagarla durante las pruebas. Lo enciende en Vercel la huella
de una clave en `next.config.ts`, o `UTOPIA_CLAVE_ACCESO` ([guía](../MODO_SIN_BASE.md)): ninguna conexión a Postgres, sin cuentas, entrada con clave en el proxy
(`src/lib/acceso`), normas buscadas en `src/data/tax_docs` (`src/lib/rag/normas-locales.ts`) y secciones con base
ocultas (`src/lib/config/modo-sin-base.ts`). Código nuevo que lea o escriba la base: usar `hayBase()`, no
`process.env.DATABASE_URL`, y si añade una pantalla o ruta que la necesite, sumarla a esas listas.

## Referencias

- Punto de partida: `main` `d23a137`. Rama de integración: `claude/optimistic-brahmagupta-arelkb`.
- Última verificación: vitest 636 archivos / 6.774 pruebas con Postgres 16 real (4 omitidas), `tsc`, build y ESLint sin
  errores; recorrido en navegador de lo nuevo (claro y oscuro, móvil, ES/EN) con correo simulado. Sin probar: IA real,
  Neon, ERP real, correo real y voz.
- Verificación sobre el conjunto integrado: (antes del rediseño) vitest 613 archivos / 6.551 pruebas con Postgres 16 real (4 omitidas); la
  misma suite con el reloj en enero de 2027, sin Postgres, 6.500 (55 omitidas); `tsc` sin errores; ESLint 0 errores
  (143 avisos); strict-mode y `npm run build` con credenciales ficticias, correctos. Recorrido en Chromium de
  registro, workspace, ajustes, Pyme, `/privacidad` y `/verificar`, sin errores de consola.
- La app arranca y registra usuarios contra una base sin la migración 0024 y sin las variables nuevas.
- Dos revisiones adversariales independientes (seguridad; cifras y normativa), con sus hallazgos corregidos.
- Auditoría financiera anterior, aún vigente: [2026-09-24](../reviews/auditoria-integral-niif-2026-09-24.md).
- **No probado:** LLM real, Neon, Vercel, Blob, Workflow ni ERP de producción.

## Lo que ya se implementó (no rehacer sin regresión probada)

- Entrada NIIF: `rawData` limpio y preprocesado re-derivado en el servidor; XLSX con RFC 4180, periodos por hoja,
  saldo inicial/final, `parseNumber` morfológico. Unidad "en miles/millones" sólo con la confirmación de la solicitud,
  en centavos exactos (un importe ambiguo de tres decimales bloquea); vencimientos declarados por cuenta; fecha de corte
  del título o del encabezado de la columna → periodo `AAAA-MM`.
- Curador: R8 no absorbe residuales, R5 no reescribe patrimonio, R12 detecta P&G acumulado (también con columna de
  saldo inicial), EFE R2 completo; motivos persistentes no se degradan en el Bridge.
- Contrato NIIF: grupo 42/53 debajo de la utilidad operacional; E18–E27 (EFE contra el determinista, ECP, un código
  por renglón, subtotales por plazo con sustitución por la proyección determinista); comparativos del EFE/ECP
  calculados por el código con tres cortes o nota que pide el corte; ORI = Δ grupo 38; revaluación fuera de operación.
- Procedencia servidor (`src/lib/reports`): versión persistida por workspace con huellas (formato v2), `reportRef` en
  `/export`, `/html` y `/api/escudo/fiscal-anchor`; sello verificado / no verificado / BORRADOR; Markdown de las
  Partes I–III re-renderizado desde el JSON; veredictos del servidor que sólo endurecen; preprocesado re-derivado en
  todas las rutas de análisis; Partes IV/V sobre el consolidado del servidor.
- Partes IV/V persistidas (`src/lib/reports/audit-result-*.ts`): con `reportRef`, `/financial-audit` y
  `/financial-quality` corren sobre la versión persistida y guardan el resultado antes de responder, atado a
  `{reportId, reportHash}` (la Parte V además a la Parte IV que leyó); `/export` sólo incluye resultados por
  referencia, del mismo workspace y versión, completos y emparejados en ambos sentidos, y sólo entonces abre el
  gate `assuranceProvenance` del composer. Excel con hojas `Auditoria`/`Meta-auditoria`; el sello acredita la
  procedencia, no el contenido. La UI ya no hereda la auditoría del informe anterior tras recargar.
- Tenant por fase de autenticación (`src/lib/db/workspace.ts`): la fase la decide `isAuthConfigured()`, como en el
  proxy y en `requireAuthSession()`; en fase 2 sin sesión válida no hay tenant (null o `WorkspaceAuthRequiredError`)
  y la cookie anónima no se consulta. La fase 1 no cambia.
- Narrativa: validador de prosa en notas, acta y Parte II (corpus de 89 frases honestas y 58 falsas); KPIs sin ancla
  N/D; R6–R8 del HTML con ORI y comparativos fila por fila.
- Métricas: EBITDA único, ingresos operacionales netos como denominador, anualización y N/D con motivo; formato es-CO.
- Tributario/normativo: TTD N/D sin ID/UD y "no aplica" en el SIMPLE; regla única de crédito de renta; derogatorias;
  reserva legal por tipo societario; eficiencia fiscal del CCV N/D sin impuesto de referencia positivo (antes
  'media' inventada); sanciones y mora (usura del mes − 2 pp o N/D); retención 2/10 UVT; 35 % desde el
  AG 2022; M3/M5/M6 conectados; ajuste de precios de transferencia N/D sin base; tope del Art. 258 por escenario;
  Capa 2 catalogada desde el corpus.
- Contabilidad/ERP: reversos netean a cero, cierre anual en periodo 13, periodos sin solapamiento y dentro del mes,
  PUC sembrado conforme al Decreto 2650, sesiones ERP aisladas; Escudo con el mismo gate de balance que `/niif`.
- Normativa por año: UVT, SMMLV y auxilio salen de `parametros-anuales.ts`; un año sin norma expedida es N/D. La
  UVT 2027 es sólo un proyecto y no liquida. La Ley 2646 de 2026 está modelada como medidas con vigencia y estado de
  verificación; ninguna se cotejó con el Diario Oficial ([detalle](../spec/normativa-2027.md)).
- Calendario 2027 calculado con el Decreto 2229 y la Ley 2578; julio de 2026 corregido.
- Vault v2 (ML-KEM-768 + X25519 sobre AES-256-GCM) y firma Ed25519 + ML-DSA-65 de versiones y archivos: **inactivos
  hasta configurar sus semillas**.
- Partes IV/V idempotentes por versión, con `regenerate` explícito.
- Datos personales: autorización, solicitudes con plazo, exportación y supresión con retención legal.
- Los diez asistentes que terminan en el chat le entregan el formulario y el documento leído
  (`useStartIntakeConsultation`, `intakeMessage.ts`). Con documento, planeación, precios de transferencia, valoración,
  conciliación y factibilidad generan su informe (`intakePipeline.ts`, `src/context/useIntakeReports.ts`). El filtro de datos personales reconoce NIT y cédulas con puntos.
- 401 uniforme, propiedad por objeto, guard de destinos salientes, límites reales de archivos, CI con auditoría y SBOM.
- React 19 sin errores de lint; accesibilidad del workspace revisada con axe y teclado; límites de error y 404.

## Operación pendiente

1. Base de producción: se creó con `db:push`, así que `db:migrate` falla en ella. Crear una copia (*branch*) en Neon,
   ejecutar `npm run db:actualizar` (sólo lee y dice qué falta) y luego `npm run db:actualizar -- --aplicar`. Aplica
   en una transacción lo que falte de 0000–0025 y el índice de 0020, deja al día el registro y desde ahí `db:migrate`
   sirve. Hasta aplicar la 0024 `/api/privacidad/*` responde 503 y no queda constancia de las autorizaciones; sin la
   0023 falla la lectura de `workspaces`. Qué garantiza: `src/lib/db/actualizar-base.ts`.
   Costo: la base duerme tras 5 minutos sin uso. Las tareas diarias van juntas (`vercel.ts`) y nada debe consultar
   desde una pestaña oculta (`src/hooks/useVisibleInterval.ts`). En pruebas basta el plan gratuito de Neon.
2. `npm run db:seed-tax-rules` (antes fallaba siempre), `npm run db:seed-calendar` y `npm run db:ingest`.
3. Cifrado: con este código en **todos** los entornos, seguir `docs/security/CRIPTOGRAFIA_POSCUANTICA.md`. Respaldar la
   semilla antes de usarla; perderla hace irrecuperable lo cifrado con ella. Esperar 30 horas antes de recifrar.
4. Firma: confirmar el dominio público (`NEXT_PUBLIC_APP_URL`) y configurar `UTOPIA_SIGNING_SEED`.
5. `UTOPIA_LEGAL_*` con los datos del responsable; revisión de la política por un abogado; alguien que atienda
   `/admin/privacidad` cada día (no hay correos automáticos).
6. Cuando la DIAN expida la UVT 2027: `UTOPIA_UVT_OFICIAL` y la entrada en
   `escudo-survival/normative/catalog/leyes-reformas.ts`.
7. Registrar cada mes la usura en `TASA_USURA_CERTIFICADA`.
8. Revisar activos fijos con valor residual 0 y diferidos con categoría `other` modificados tras crearse: una edición
   parcial antigua pudo reiniciar esos campos.
9. Avisar a consumidores del API v1 y de las rutas internas: lista en *Operación* de la auditoría del 2026-09-24.

## Pendientes

- Cotejar la Ley 2646, los Decretos 1985 y 1986 de 2026 y el calendario 2027 con el texto oficial. Lo contradictorio
  entre fuentes sigue en N/D.
- El dictamen de revisoría fiscal se pide desde el informe NIIF, por `reportRef`/`auditRef`, y no puede ser limpio si el
  informe tiene bloqueantes o su Parte IV no es favorable. No se persiste en el servidor: queda en el historial local.
- Los cinco informes especializados corren en la pestaña: cambiar de área no los corta, cerrarla sí.
- 15 vulnerabilidades altas transitivas sin parche compatible (0 críticas); motivo en `docs/AUDITORIA_OWASP_2026-08.md`.
- Lector de pantalla real.
- Avisos por correo: comprobar en producción la bandera, el proveedor, `NOTIFICATIONS_FROM`, `UTOPIA_INTERNAL_SECRET` y
  `NEXT_PUBLIC_APP_URL`. Salen sólo en español. Las alertas del Centinela y un cierre detenido no envían correo.
- Topes del revisor fiscal y salario mínimo de 2025: confirmados por extractos de búsqueda, no con el texto oficial.
- Al cambiar el archivo tras un fallo hay que volver a excluir los hechos del negocio.
- Saldos de apertura sin tercero o centro de costo: entran con aviso (`allowMissingAuxiliaries`, sólo asientos que deriva
  el sistema) y se enlazan los que ya existan; no se crean terceros desde el archivo.
- Los textos de alertas, obligaciones y riesgos que redacta el servidor salen sólo en español.
- `0020_workspaces_user_id_uq.sql` se aplica a mano (índice `CONCURRENTLY`): no está en el diario a propósito.
- Designar un contacto de seguridad y publicar `SECURITY.md` y `security.txt`.
- Los de la auditoría del 2026-09-24 que siguen abiertos: filas del dashboard de la Parte II sin ancla, límites del
  validador de prosa y saldos de ERP que sólo
  entregan movimientos.

## Próxima tarea recomendada

Con `OPENAI_API_KEY` y autorización para su costo, medir el pipeline con el LLM real y revisar visualmente un PDF y un
Excel. Los cinco informes especializados nunca se han ejecutado con el modelo real desde la interfaz.

## Cómo ahorrar contexto al continuar

Lee `AGENTS.md`, este archivo y la fila pertinente de `MAP.md`. La sección *Fase 2* del informe resume qué se hizo por
paquete; `docs/ARCHITECTURE.md` (procedencia) describe los contratos de las rutas. Los informes fechados describen su
commit; verifica el código antes de repetir conclusiones. Con worktrees en paralelo no uses `git stash` (la pila es
compartida); comprueba el fallo de una prueba con copias de archivos.
