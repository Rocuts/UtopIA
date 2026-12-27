/**
 * Cifras legales del año en curso para la pantalla de configuración, con su
 * norma y su estado. Todo sale del registro de parámetros anuales.
 */
import { anioBogota } from '@/data/calendars/vigencia';
import { formatCop } from '@/lib/charts/format';
import {
  parametroAnual,
  type ClaveParametroAnual,
} from '@/lib/normativa/parametros-anuales';

type Idioma = 'es' | 'en';

const COPY = {
  es: {
    SMMLV: 'Salario mínimo {anio}',
    AUXILIO_TRANSPORTE: 'Auxilio de transporte {anio}',
    UVT: 'UVT {anio}',
    proyecto: 'Proyecto, no se usa para liquidar',
    secundaria: 'Expedido, cotejado en fuentes secundarias',
    expedido: 'Expedido',
    sinDato: 'Sin norma registrada para {anio}',
  },
  en: {
    SMMLV: 'Minimum wage {anio}',
    AUXILIO_TRANSPORTE: 'Transport allowance {anio}',
    UVT: 'UVT {anio}',
    proyecto: 'Draft, not used for assessments',
    secundaria: 'Issued, checked against secondary sources',
    expedido: 'Issued',
    sinDato: 'No rule on record for {anio}',
  },
} as const;

export interface CifraLegal {
  clave: ClaveParametroAnual;
  nombre: string;
  /** Norma y estado. */
  detalle: string;
  /** `null` = N/D para ese año. */
  valor: string | null;
}

export function cifrasLegales(idioma: Idioma, anio: number = anioBogota()): CifraLegal[] {
  const c = COPY[idioma];
  const conAnio = (texto: string) => texto.replace('{anio}', String(anio));
  return (['SMMLV', 'AUXILIO_TRANSPORTE', 'UVT'] as const).map((clave) => {
    const p = parametroAnual(clave, anio);
    const estado =
      p?.estado === 'proyecto'
        ? c.proyecto
        : p?.verificacion === 'secundaria'
          ? c.secundaria
          : c.expedido;
    return {
      clave,
      nombre: conAnio(c[clave]),
      detalle: p ? `${p.norma}. ${estado}.` : conAnio(c.sinDato),
      valor: p ? formatCop(p.valorCop, idioma) : null,
    };
  });
}
