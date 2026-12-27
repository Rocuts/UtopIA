/**
 * CALENDARIOS MUNICIPALES 2027.
 *
 * Al 27-dic-2026 ninguna de las seis ciudades tiene resolución 2027 expedida
 * con fuentes coincidentes. Bogotá sólo tiene un PROYECTO; sus fechas no se
 * publican aquí. Se incluyen únicamente los vencimientos de 2027 que ya fijó la
 * resolución de 2026 para cerrar los períodos de ese año. Todo lo demás es N/D
 * (`sinResolucion`): no se copian ni se proyectan las fechas de 2026.
 *
 * Al expedirse la resolución: agregar las filas con dos fuentes coincidentes,
 * actualizar `lastVerified` y borrar `sinResolucion`.
 */

import type { CityCalendar, MunicipalDeadline } from './types';

const CONSULTA = '2026-12-27';

const ND: MunicipalDeadline = {
  obligation: 'ICA, ReteICA, predial y vehículos',
  period: 'Períodos de 2027',
  dueDate: 'pendiente',
  notes: 'N/D: sin resolución 2027 expedida que se haya podido contrastar. Confirme en la Secretaría de Hacienda.',
};

const sinDatos = (city: string, department: string, officialUrl: string): CityCalendar => ({
  city,
  department,
  officialUrl,
  lastVerified: CONSULTA,
  sinResolucion: `No se encontró la resolución de plazos 2027 de ${city} (consulta del ${CONSULTA}).`,
  deadlines: [ND],
});

export const MUNICIPAL_2027: CityCalendar[] = [
  {
    city: 'Bogotá',
    department: 'Cundinamarca',
    officialUrl: 'https://www.haciendabogota.gov.co/es/calendario-tributario',
    lastVerified: CONSULTA,
    sinResolucion:
      `Bogotá sólo tiene un proyecto de calendario 2027 (consulta del ${CONSULTA}); las fechas ` +
      'listadas son las que fijó la Resolución SDH-000195 de 2025 para cerrar 2026.',
    deadlines: [
      { obligation: 'Retención de ICA', period: 'Bimestre 6 de 2026 (Nov-Dic)', dueDate: '2027-01-15', notes: 'Resolución SDH-000195 de 2025. Fecha única, sin escalonar por NIT.' },
      { obligation: 'ICA Bimestral', period: 'Bimestre 6 de 2026 (Nov-Dic)', dueDate: '2027-02-12', regime: 'Común', notes: 'Resolución SDH-000195 de 2025. Fecha única, sin escalonar por NIT.' },
      { obligation: 'ICA Anual', period: 'Año gravable 2026', dueDate: '2027-02-26', notes: 'Resolución SDH-000195 de 2025, según fuentes secundarias; confirme en la Secretaría de Hacienda.' },
      ND,
    ],
  },
  {
    city: 'Medellín',
    department: 'Antioquia',
    officialUrl: 'https://www.medellin.gov.co/hacienda',
    lastVerified: CONSULTA,
    sinResolucion:
      `Medellín no ha expedido su calendario 2027 (consulta del ${CONSULTA}); la fecha listada ` +
      'es la que fijó la resolución de 2026 para cerrar ese año.',
    deadlines: [
      { obligation: 'Retención de ICA', period: 'Bimestre 6 de 2026 (Nov-Dic)', dueDate: '2027-01-20', notes: 'Según fuentes secundarias coincidentes.' },
      ND,
    ],
  },
  sinDatos('Cali', 'Valle del Cauca', 'https://www.cali.gov.co/hacienda'),
  sinDatos('Barranquilla', 'Atlántico', 'https://www.barranquilla.gov.co/hacienda'),
  sinDatos('Cartagena', 'Bolívar', 'https://hacienda.cartagena.gov.co/'),
  sinDatos('Bucaramanga', 'Santander', 'https://www.bucaramanga.gov.co/hacienda'),
];
