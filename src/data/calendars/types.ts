/**
 * Tipos compartidos para el sistema de calendarios tributarios.
 *
 * GUÍA DE ACTUALIZACIÓN ANUAL:
 * Estos tipos rara vez cambian. Solo modifícalos si el gobierno
 * introduce un nuevo tipo de obligación o cambia la estructura.
 */

// --- Nacional ---

/** Tipo de contribuyente que consulta el calendario (contrato de la tool). */
export type CalendarTaxpayerType = 'persona_juridica' | 'persona_natural' | 'gran_contribuyente';

/** De dónde sale una fecha que nadie ha confrontado con la tabla oficial. */
export type EstadoFecha =
  | 'calculado_decreto_2229'
  | 'calculado_regla_exogena'
  | 'coincide_publicacion_dian'
  | 'plazo_legal';

/** Texto que acompaña a la fecha. `notes` empieza siempre por él. */
export const ETIQUETA_ESTADO_FECHA: Readonly<Record<EstadoFecha, string>> = {
  calculado_decreto_2229:
    'Calculado según Decreto 2229 de 2023, pendiente de confirmación por la DIAN.',
  calculado_regla_exogena:
    'Calculado con la regla de días hábiles observada en la tabla de exógena de 2026, pendiente de confirmación por la DIAN.',
  coincide_publicacion_dian:
    'Calculado según Decreto 2229 de 2023; coincide con los vencimientos de enero de 2027 que publicó la DIAN, consultados en fuentes secundarias.',
  plazo_legal: 'Plazo fijado directamente por la ley, no por la DIAN.',
};

export interface NationalDeadline {
  /** Nombre de la obligación ("Declaración de Renta PJ", "IVA Bimestral B1") */
  obligation: string;
  /** Período al que aplica ("Año gravable 2025", "Enero 2026", "Bimestre 1") */
  period: string;
  /** Último dígito del NIT (0-9) */
  nitDigit: number;
  /** Fecha de vencimiento ISO "2026-04-10" o "pendiente" si no se ha publicado */
  dueDate: string;
  /** Artículo del E.T. o decreto que lo respalda */
  legalBasis: string;
  /** Notas adicionales */
  notes?: string;
  /**
   * Indica si la fecha fue confirmada contra el decreto oficial DIAN publicado.
   * `false` (default) = fecha inferida por patrón histórico (NO oficial).
   * Cualquier respuesta al usuario DEBE incluir disclaimer cuando verified=false.
   */
  verified?: boolean;
  /** Origen de la fecha. No implica `verified`: ver ETIQUETA_ESTADO_FECHA. */
  estado?: EstadoFecha;
  /**
   * Tipos de contribuyente a los que aplica la obligación. Ausente = se infiere
   * del nombre de la obligación (ver `aplicaATipoContribuyente` en ./index.ts);
   * si el nombre no indica tipo, aplica a todos.
   */
  taxpayerTypes?: CalendarTaxpayerType[];
}

// --- Municipal ---

export interface MunicipalDeadline {
  /** Nombre de la obligación ("ICA Bimestral", "Predial", "Retención de ICA") */
  obligation: string;
  /** Período ("Bimestre 1", "Cuota 1", "Anual") */
  period: string;
  /** Fecha de vencimiento ISO o "pendiente" */
  dueDate: string;
  /** Régimen ("Común", "Simplificado", "Preferencial") */
  regime?: string;
  /** Notas ("Con descuento del 10%", "Último dígito NIT 1-5") */
  notes?: string;
}

export interface CityCalendar {
  city: string;
  department: string;
  /** URL de la Secretaría de Hacienda para verificar */
  officialUrl: string;
  /** Fecha de última verificación ISO */
  lastVerified: string;
  deadlines: MunicipalDeadline[];
  /**
   * Presente cuando el municipio NO tiene resolución del año con fuentes
   * coincidentes: el calendario es N/D y se debe buscar en la fuente oficial.
   */
  sinResolucion?: string;
}

// --- Configuración del año ---

export interface YearCalendar {
  year: number;
  /** Decreto que establece el calendario nacional */
  nationalDecree: string;
  /** UVT expedida para el año; `null` = N/D (sólo hay proyecto o nada). */
  uvt: number | null;
  /** Resolución que fija la UVT */
  uvtResolution: string;
  /** Fecha de última actualización de este archivo */
  lastUpdated: string;
  /** Obligaciones nacionales indexadas por último dígito del NIT */
  national: NationalDeadline[];
  /** Calendarios municipales por ciudad */
  municipal: CityCalendar[];
}
