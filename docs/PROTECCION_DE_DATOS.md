# Protección de datos personales

Qué datos personales trata la plataforma, con quién los comparte, cuánto los conserva, qué hace el código para cumplir la Ley 1581 de 2012 y qué falta que complete el dueño.

Este documento no es un concepto jurídico. Un abogado debe revisar la política antes de publicarla con los datos del responsable.

**Verificación de las normas (diciembre de 2026).** El acceso directo a los sitios oficiales estaba bloqueado. Los plazos y artículos se contrastaron con al menos dos fuentes independientes por búsqueda web: `verificacion: 'secundaria'`. Lo que no se pudo confirmar así aparece como N/D.

## Lo que debe completar el dueño

1. **Datos del responsable.** Defina las siete variables. Mientras falte una, `/privacidad` la muestra como «Pendiente de configurar» y la versión de la política lleva el sufijo `-provisional`. Al completarlas cambia la versión y la autorización se vuelve a pedir.

   | Variable | Contenido |
   |---|---|
   | `UTOPIA_LEGAL_RAZON_SOCIAL` | Razón social del responsable |
   | `UTOPIA_LEGAL_NIT` | NIT con dígito de verificación |
   | `UTOPIA_LEGAL_DOMICILIO` | Ciudad de domicilio |
   | `UTOPIA_LEGAL_DIRECCION` | Dirección |
   | `UTOPIA_LEGAL_CORREO` | Correo que atiende a los titulares |
   | `UTOPIA_LEGAL_TELEFONO` | Teléfono |
   | `UTOPIA_LEGAL_AREA` | Persona o área que atiende consultas y reclamos |

2. **Persona encargada.** Alguien debe revisar `/admin/privacidad` a diario. La plataforma calcula los vencimientos, pero no envía avisos ni correos: la respuesta aparece en Ajustes, y a quien radicó sin cuenta hay que escribirle.
3. **Contratos con los encargados.** Firme o archive el acuerdo de tratamiento de cada proveedor de la tabla siguiente. Con contrato de transmisión no hace falta informar al titular ni pedirle consentimiento para esa transmisión (Decreto 1377 de 2013, arts. 24 y 25; DUR 1074 de 2015, arts. 2.2.2.25.5.1 y 2.2.2.25.5.2). La Circular Externa SIC 003 de 2025 ofrece cláusulas modelo voluntarias.
4. **Región y retención de cada proveedor.** Confirme en sus paneles el país donde Neon, Tavily, Cohere, Resend, Stripe y Upstash tratan los datos, y cámbielo en `ENCARGADOS` (`src/lib/privacy/politica.ts`). Hoy dice «pendiente de confirmar».
5. **RNBD.** Deben inscribir sus bases las sociedades y entidades sin ánimo de lucro con activos totales superiores a 100.000 UVT, y las personas jurídicas públicas (Decreto 090 de 2018). Las bases nuevas se inscriben dentro de los dos meses siguientes a su creación. Fecha de la actualización anual: N/D, consúltela en la SIC.
6. **Contrato con los clientes.** La política dice que el cliente es responsable de los datos de sus terceros y empleados, y la plataforma su encargada. Ese reparto debe quedar en los términos del servicio, que todavía no existen.
7. **Estudio de impacto.** La Circular Externa SIC 002 de 2024 pide documentar idoneidad, necesidad, razonabilidad y proporcionalidad al usar IA con datos personales.

## Mapa de datos

El catálogo exacto, tabla por tabla, es `src/lib/privacy/catalogo.ts`. Una prueba falla si aparece una tabla nueva sin declarar.

| Datos | Dónde están | Al suprimir |
|---|---|---|
| Nombre, correo, contraseña (resumen), sesiones con IP | `user`, `session`, `account`, `verification` | Se seudonimizan o borran si el titular cierra la cuenta |
| Razón social, NIT, firmantes y tarjeta profesional | `workspaces` | Se vacían sólo si no queda nada que conservar |
| Terceros, asientos, bancos, activos, cierres | Tablas contables | Se conservan |
| Fotos de soportes, renglones, personas y salarios | `pyme_*` y Vercel Blob | Se conservan |
| Informes y decisiones tributarias | `reports`, `tax_engine_audits`, `workspace_facts`, `fact_decision_records` | Se conservan |
| Credenciales de ERP, llaves y destinos de la API | `erp_credentials`, `api_*` | Se borran; nunca se exportan |
| Balances remitidos por la API y sesiones de reparación | `api_trial_balances`, `repair_*` | Se borran (copias de trabajo) |
| Documentos indexados | `rag_chunks` de la empresa | Se borran; el corpus público no se toca |
| Alertas, avisos, simulaciones | `sentinel_alerts`, `notification_*`, `pyme_tax_calculations` | Se borran |
| Actividad con IP y consumo de modelos | `system_activity_log`, `agent_telemetry` | Se borran |
| Autorizaciones y trámites | `privacy_consents`, `privacy_requests` | Se conservan como prueba |
| Conversaciones, conexiones de ERP, informes locales | Navegador del titular | La pantalla de Ajustes los borra de ese navegador |

## Encargados

| Proveedor | Recibe | Cuándo |
|---|---|---|
| OpenAI | Texto, archivos, imágenes y voz que se analizan | Siempre |
| Vercel | Tráfico, registros técnicos, archivos en Blob | Siempre |
| Neon | Toda la base de datos | Siempre |
| Tavily | Texto de la búsqueda web | Si se busca |
| Cohere | Texto de la consulta | Si hay `COHERE_API_KEY` |
| Resend | Nombre, correo y contenido del aviso | Si está configurado |
| Stripe | Datos de pago y correo | Si hay facturación |
| Upstash | Dirección IP | Si está configurado |

La máscara de identificadores (`redactPII`) actúa en el chat de texto, el chat de reparación y la exportación del chat a PDF. Los balances, informes, archivos, imágenes y voz llegan al modelo sin ella, y la política lo dice.

Estados Unidos figura entre los países con nivel adecuado de protección (Circular Externa SIC 005 de 2017). Eso no exime de la responsabilidad demostrada.

## Conservación

- **Libros y papeles del comerciante:** diez años desde el último asiento, documento o comprobante (Ley 962 de 2005, art. 28).
- **Soportes tributarios:** hasta la firmeza de la declaración (E.T., art. 632; Ley 962 de 2005, art. 46, modificado por la Ley 1819 de 2016, art. 304).

El derecho de supresión no procede cuando hay un deber legal o contractual de conservar el dato (Decreto 1377 de 2013, art. 9). La fecha que muestra la supresión es una estimación mínima: suma diez años al último asiento, movimiento, soporte o informe registrado.

**La plataforma no borra sola los datos retenidos cuando se cumple el plazo.** Esa depuración es manual.

## Cómo funciona

| Función | Ruta | Detalle |
|---|---|---|
| Política | `/privacidad`, `GET /api/privacidad/politica` | Pública, en español e inglés |
| Autorización | `/api/privacidad/autorizacion` | El servidor fija fecha, versión y huella del texto. Cada cambio es una fila nueva |
| Descarga | `GET /api/privacidad/exportar` | JSON por trozos, sin secretos ni id de la empresa |
| Consultas y reclamos | `/api/privacidad/solicitudes` | Radicado y vencimiento |
| Supresión | `/api/privacidad/supresion`, `/supresion/ejecutar` | Vista previa, radicado, frase escrita. Exige sesión iniciada |
| Administración | `/admin/privacidad`, `/api/admin/privacidad` | Cabecera `x-admin-token` con `UTOPIA_ADMIN_TOKEN` |

**Registro.** La casilla va sin marcar y es obligatoria sólo al crear la cuenta. Si la autorización no se guarda, el registro no continúa: muestra el fallo y permite reintentar. A los usuarios existentes se les pide al ingresar y pueden aplazarla.

**Fase anónima.** Sin cuenta se puede descargar y radicar. La supresión queda radicada para que la atienda una persona, porque nadie ha comprobado la identidad de quien la pide.

**Cierre de cuenta.** La fila del usuario se seudonimiza y conserva el vínculo con la empresa, para que los libros retenidos no queden sin dueño. En otros dispositivos la sesión puede seguir viva hasta cinco minutos, lo que dura su copia en la cookie.

### Plazos (Ley 1581 de 2012)

| Trámite | Término | Prórroga máxima |
|---|---|---|
| Consulta (art. 14) | 10 días hábiles | 5 días hábiles más |
| Reclamo, revocatoria, supresión (art. 15) | 15 días hábiles | 8 días hábiles más |

El conteo empieza el día siguiente al recibo, en hora de Colombia. Los festivos salen de `src/data/calendars/festivos.ts`, que incluye el de la Ley 2578 de 2026 (13 de julio de 2026, 12 de julio de 2027). El Día Cívico de abril (Decreto 500 de 2024) **cuenta como hábil**: rige para la Rama Ejecutiva nacional y contarlo da el vencimiento más temprano.

Si el reclamo llega incompleto, hay que pedir lo que falta dentro de los cinco días siguientes. Mientras se decide, la base debe llevar la leyenda «reclamo en trámite» en máximo dos días hábiles. La plataforma no pone esa leyenda.

## Incidentes de seguridad

El responsable y el encargado deben informar a la SIC las violaciones a los códigos de seguridad que pongan en riesgo la información de los titulares (Ley 1581 de 2012, art. 17 lit. n, y art. 18 lit. k). Plazo: **quince días hábiles** desde que se detecta y lo conoce el área encargada (Circular Única SIC, Título V).

1. **Contener.** Revoque llaves y sesiones, y rote los secretos afectados.
2. **Conservar evidencia.** Guarde los registros antes de que venzan en el proveedor. Anote la hora de detección: desde ahí corre el plazo.
3. **Delimitar.** Qué datos, cuántos titulares, qué empresas y desde cuándo. Use el mapa de este documento.
4. **Avisar a los clientes.** Son los responsables de los datos de sus terceros y necesitan la información para su propio reporte.
5. **Reportar a la SIC.** Si está obligado al RNBD, por ese sistema. Si no lo está, o actúa como encargado, por el aplicativo web de la SIC.
6. **Informar a los titulares** cuando el incidente pueda afectarlos, con lo que deben hacer.
7. **Documentar** causa, medidas y fechas, aunque concluya que no había que reportar.

## Límites conocidos

- Los archivos grandes subidos a Vercel Blob no quedan registrados por empresa, así que la supresión no los alcanza. Hay que depurarlos en el panel del proveedor.
- Suprimir en la plataforma no borra lo que un proveedor conserve según sus propias condiciones. Pídaselo aparte.
- Las copias de respaldo de la base conservan los datos hasta que vencen.
- Los registros de Contabilidad Pyme sin sincronizar permanecen en el navegador.
- Los nombres de los datos y los motivos de retención salen en español también en la interfaz en inglés.

## Normas en trámite

No aplican todavía: la reforma de la Ley 1581 (Proyecto de Ley Estatutaria 282 de 2026, Cámara) y los proyectos de ley de inteligencia artificial. `estado: 'proyecto'`. El CONPES 4144 de 2025 es política pública, no obliga. La Ley 1266 de 2008 (habeas data financiero) no aplica mientras la plataforma no opere información crediticia.
