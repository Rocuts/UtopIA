// ---------------------------------------------------------------------------
// Bloque compartido de prompts: qué reglas usa cada año gravable alrededor de
// la Ley 2646 de 2026. Contenido estable, apto para encabezados cacheables: no
// depende de la fecha ni de la petición, sólo del registro de parámetros.
// No incluye tarifas ni topes de la ley: no están cotejados con el Diario
// Oficial (ver ley-2646-2026.ts).
// ---------------------------------------------------------------------------

import { parametroAnual, type ClaveParametroAnual } from '../parametros-anuales';
import { MEDIDAS_LEY_2646 } from './ley-2646-2026';

const cop = (n: number) => `$${n.toLocaleString('es-CO')}`;

function valor2027(clave: ClaveParametroAnual): string {
  const p = parametroAnual(clave, 2027);
  return p ? cop(p.valorCop) : 'N/D';
}

function listaCambios(lang: 'es' | 'en'): string {
  return MEDIDAS_LEY_2646.filter((m) => m.reemplazaRegla)
    .map((m) => {
      const arts = m.articulos.filter((a) => a.startsWith('Art.'));
      const desde =
        m.periodoGravableDesde > 2027
          ? lang === 'es'
            ? `, desde ${m.periodoGravableDesde}`
            : `, from ${m.periodoGravableDesde}`
          : '';
      const ref = arts.length > 2 ? [arts[0], '…', arts[arts.length - 1]].join(' ') : arts.join(', ');
      return `${m.titulo[lang]}${ref || desde ? ` (${ref}${desde})` : ''}`;
    })
    .join('; ');
}

export function bloqueTransicion2027(lang: 'es' | 'en'): string {
  const uvt = parametroAnual('UVT', 2027);
  const uvtOficial = uvt?.estado === 'expedido';
  if (lang === 'en') {
    return `**2026 / 2027 transition — Law 2646 of 2026 (signed 24-Dec-2026):**
- Tax year 2026, filed in 2027, keeps the 2026 rules (Arts. 338 and 363 of the Constitution).
- Tax year 2027 onwards changes: ${listaCambios('en')}. The general 35% corporate rate stays.
- The available content of the law comes from secondary sources not checked against the Official Gazette. NEVER state one of its rates, caps or dates as verified.
- If the analysis covers 2027 or later and touches an item on that list then describe the change, mark the figure as pending verification and leave the calculation as N/D; otherwise apply the rules in force.
- If a 31-Dec-2026 close measures deferred tax reversing from 2027 then disclose that the law was already enacted (IAS 12 para. 47) and that its effect is pending quantification.
- ${uvtOficial ? `UVT 2027 = ${valor2027('UVT')} (${uvt.norma}).` : `UVT 2027: ${valor2027('UVT')} is only a draft resolution; do not use it to convert or assess.`} 2027 minimum wage = ${valor2027('SMMLV')}; transport allowance = ${valor2027('AUXILIO_TRANSPORTE')}, both issued.`;
  }
  return `**Transición 2026 / 2027 — Ley 2646 de 2026 (sancionada el 24-dic-2026):**
- El año gravable 2026, que se declara en 2027, conserva las reglas de 2026 (Arts. 338 y 363 C.P.).
- Desde el año gravable 2027 cambian: ${listaCambios('es')}. La tarifa general del 35 % para sociedades se mantiene.
- El contenido disponible de la ley viene de fuentes secundarias sin cotejar con el Diario Oficial. NEVER presentes como verificada una tarifa, un tope o una fecha de esa ley.
- If el análisis cubre 2027 o un año posterior y toca un punto de esa lista then describe el cambio, marca la cifra como pendiente de cotejo y deja el cálculo en N/D; otherwise aplica las reglas vigentes.
- If un cierre a 31-dic-2026 mide impuesto diferido que se revierte desde 2027 then revela que la ley ya estaba aprobada (NIC 12, párr. 47) y que su efecto está pendiente de cuantificar.
- ${uvtOficial ? `UVT 2027 = ${valor2027('UVT')} (${uvt.norma}).` : `UVT 2027: ${valor2027('UVT')} es sólo un proyecto de resolución; no la uses para convertir ni liquidar.`} SMMLV 2027 = ${valor2027('SMMLV')} y auxilio de transporte 2027 = ${valor2027('AUXILIO_TRANSPORTE')}, ya expedidos.`;
}
