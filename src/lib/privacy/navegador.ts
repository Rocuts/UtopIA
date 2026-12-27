// Datos del titular que viven en SU navegador y no en el servidor.

/** Clave en el archivo exportado → clave en localStorage. */
const EXPORTABLES = {
  conversaciones: 'utopia_conversations',
  documentosDeConversaciones: 'utopia_conversation_docs',
  informesLocales: 'utopia_reports_v1',
  valoracionesDeRespuestas: 'utopia_msg_feedback',
  escenariosDeFactibilidad: 'futuro_factibilidad_scenarios_v1',
} as const;

const OTRAS_CLAVES = new Set<string>([
  'futuro_factibilidad_scenarios_v1',
  'ancora_completo_2025',
  'pyme_notif_perm',
]);

/** Tema e idioma (`utopia-*`, `language`) son de interfaz y se dejan. */
const esDatoDelTitular = (clave: string) => /^utopia[_.:]/.test(clave) || OTRAS_CLAVES.has(clave);

/** Conversaciones y demás. La lista de ERP conectados no se exporta: es de este equipo. */
export function leerDatosNavegador(almacen: Pick<Storage, 'getItem'>): Record<string, unknown> {
  const datos: Record<string, unknown> = {};
  for (const [nombre, clave] of Object.entries(EXPORTABLES)) {
    const crudo = almacen.getItem(clave);
    if (crudo === null) continue;
    try {
      datos[nombre] = JSON.parse(crudo);
    } catch {
      datos[nombre] = crudo;
    }
  }
  return datos;
}

export function limpiarNavegador(almacen: Storage): number {
  const claves = Array.from({ length: almacen.length }, (_, i) => almacen.key(i)).filter(
    (c): c is string => c !== null && esDatoDelTitular(c),
  );
  for (const c of claves) almacen.removeItem(c);
  return claves.length;
}

/** Añade los datos del navegador al JSON del servidor sin volver a interpretarlo. */
export function unirExportacion(servidor: string, navegador: Record<string, unknown>): string {
  // La marca va al final del archivo: si falta, la descarga se cortó.
  if (!servidor.endsWith('"completo":true}')) throw new Error('exportacion_incompleta');
  return `${servidor.slice(0, -1)},"navegador":${JSON.stringify(navegador)}}`;
}
