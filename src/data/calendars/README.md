# Calendarios tributarios

## Estructura

```
src/data/calendars/
  festivos.ts                 → Días no hábiles. Fuente ÚNICA del repo
  reglas-nit.ts               → Dígito del NIT → día hábil
  generador-decreto-2229.ts   → Calendario nacional de un año (puro)
  nacional-2026.ts            → DIAN 2026, contrastado con publicaciones
  nacional-2027.ts            → DIAN 2027 calculado + plazos laborales y mercantil
  municipal-2026.ts / -2027.ts → Seis ciudades
  vigencia.ts                 → Año en curso en Bogotá y unión de dos años
  index.ts                    → Consultas y registro de años (`CALENDARIOS`)
```

## Reglas

- **Un año sin calendario responde vacío.** Nunca se sirven fechas de otro año.
- Sin año explícito se usa el de `America/Bogota` (`anioBogota()`), evaluado en
  cada llamada.
- Los avisos miran 90 días adelante (`cargarVencimientos`): desde octubre
  consultan también el año siguiente.
- `verified: true` significa confrontada una a una con la tabla oficial. Hoy
  ninguna fila lo es. `estado` dice de dónde sale la fecha.
- La UVT viene de `@/lib/normativa/parametros-anuales`. Si el año no tiene
  resolución expedida, `uvt` es `null`.

## Festivos

`festivosNacionales` (laboral y contable) y `diasNoHabilesDian` (plazos DIAN) no
son lo mismo: el segundo añade el Día Cívico de la Paz con la Naturaleza, tercer
viernes de abril (Decreto 500 de 2024), que no es festivo laboral.

**Ley 2578 de 2026.** Hizo festivo el 9 de julio, trasladado al lunes: 13-jul-2026
y 12-jul-2027. Por ella la DIAN corrió los vencimientos de julio de 2026
(Comunicado de Prensa 092 del 2-jul-2026). **Está demandada ante la Corte
Constitucional, sin decisión conocida al 27-dic-2026: el festivo de 2027 depende
de que siga vigente.** Si cae, quite la regla en `festivos.ts` y julio de 2027
pasa de 13–27 a 12–26.

## Calendario 2027: qué está contrastado

Consulta del 27-dic-2026, con fuentes secundarias (los sitios oficiales no fueron
accesibles desde el entorno). Detalle y enlaces en `nacional-2027.ts`.

| Fechas | Contraste |
|---|---|
| Enero | Página de vencimientos de la DIAN, vista por buscador, y otras |
| Renta GC y PJ, renta PN, SIMPLE anual | Dos o más fuentes; una discrepa en abril (no descuenta el Día Cívico) |
| IVA anual del SIMPLE, precios de transferencia, exógena PJ/PN | Una fuente |
| Exógena GC | Dos coinciden, una discrepa. La regla se infirió de la tabla de 2026 |
| El resto | Sólo la regla del Decreto 2229 de 2023 |

- **Patrimonio:** no se emite. La Ley 2646 de 2026 lo deroga desde 2027 según
  fuentes secundarias coincidentes.
- **GMF:** `vencimientosGmf(año)`. Es semanal y sólo obliga a los agentes
  retenedores, por eso no está en el calendario por NIT.
- **Municipal:** ninguna ciudad tiene resolución 2027 contrastable. Sólo se listan
  las fechas de 2027 que fijó la resolución de 2026; lo demás es N/D.
- **Decreto 1226 de 2026:** plazos transitorios para personas naturales de nueve
  seccionales afectadas por el sismo del 10-ago-2026. No cambia el calendario
  general de 2026 ni el de 2027, y no está modelado.

## Diferencias entre el generador y `nacional-2026.ts`

La prueba `generador-decreto-2229.test.ts` las fija; cualquier otra la rompe.

1. **Exógena GC, dígito 3:** la regla da 4-may-2026 y se publica 30-abr-2026, la
   más temprana de dos fuentes que discrepan.
2. **Retención de dic-2025 e IVA cuatrimestral sep-dic 2025** (vencen en enero de
   2026): el generador las emite y el archivo de 2026 nunca las tuvo.

## Cambio de año

1. `festivos.ts`: revise leyes de festivos nuevas y amplíe la cobertura.
   El generador lanza si el año no está revisado.
2. Cree `nacional-YYYY.ts` con `generarCalendarioNacional(YYYY)`. Revise si un
   decreto cambió los plazos y qué impuestos nacieron o se derogaron.
3. Contraste con dos o más calendarios publicados y anote las discrepancias.
4. Cree `municipal-YYYY.ts` con las resoluciones expedidas; sin resolución, N/D
   con `sinResolucion`. No copie las fechas del año anterior.
5. Añada la entrada en `CALENDARIOS` (`index.ts`).
6. Cuando la DIAN publique el comunicado anual, añada el año a
   `ANIOS_CON_COMUNICADO` en `src/lib/scrapers/dian-scraper.ts` con su URL y su
   tabla. Hasta entonces el cron responde `sin_fuente_oficial` y no escribe.
7. `npm run db:seed-calendar` (o `-- YYYY`). Repítalo si cambia los datos: la fila
   de Postgres tiene prioridad sobre estos archivos.
8. Actualice los documentos de `src/data/tax_docs` y ejecute `npm run db:ingest`.

## Fuentes oficiales

| Fuente | URL |
|---|---|
| DIAN | https://www.dian.gov.co/Calendarios |
| Bogotá | https://www.haciendabogota.gov.co/es/calendario-tributario |
| Medellín | https://www.medellin.gov.co/hacienda |
| Cali | https://www.cali.gov.co/hacienda |
| Barranquilla | https://www.barranquilla.gov.co/hacienda |
| Cartagena | https://hacienda.cartagena.gov.co/ |
| Bucaramanga | https://www.bucaramanga.gov.co/hacienda |
