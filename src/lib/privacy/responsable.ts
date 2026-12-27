// ---------------------------------------------------------------------------
// Datos legales del responsable del tratamiento (Decreto 1377/2013, art. 13).
//
// Salen SÓLO de la configuración. Si falta alguno, la política lo muestra como
// «pendiente de configurar»: jamás se completa con un valor supuesto.
// ---------------------------------------------------------------------------

export interface ResponsableTratamiento {
  razonSocial: string | null;
  nit: string | null;
  domicilio: string | null;
  direccion: string | null;
  correo: string | null;
  telefono: string | null;
  /** Persona o área que atiende consultas y reclamos. */
  area: string | null;
}

export const VARIABLES_RESPONSABLE: Record<keyof ResponsableTratamiento, string> = {
  razonSocial: 'UTOPIA_LEGAL_RAZON_SOCIAL',
  nit: 'UTOPIA_LEGAL_NIT',
  domicilio: 'UTOPIA_LEGAL_DOMICILIO',
  direccion: 'UTOPIA_LEGAL_DIRECCION',
  correo: 'UTOPIA_LEGAL_CORREO',
  telefono: 'UTOPIA_LEGAL_TELEFONO',
  area: 'UTOPIA_LEGAL_AREA',
};

type Env = Record<string, string | undefined>;

export function leerResponsable(env: Env = process.env): ResponsableTratamiento {
  const leer = (campo: keyof ResponsableTratamiento) =>
    env[VARIABLES_RESPONSABLE[campo]]?.trim() || null;
  return {
    razonSocial: leer('razonSocial'),
    nit: leer('nit'),
    domicilio: leer('domicilio'),
    direccion: leer('direccion'),
    correo: leer('correo'),
    telefono: leer('telefono'),
    area: leer('area'),
  };
}

/** true sólo si están TODOS los datos que exige el artículo 13. */
export function responsableCompleto(r: ResponsableTratamiento): boolean {
  return Object.values(r).every((v) => v !== null);
}
