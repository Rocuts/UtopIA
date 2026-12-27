// ---------------------------------------------------------------------------
// Ley 2646 de 2026 (reforma tributaria y de ajuste fiscal, «rescate
// económico») — medidas como datos y avisos de vigencia. Módulo puro.
//
// Estado de la fuente: la ley fue sancionada el 24-dic-2026. Aquí sólo hay
// síntesis de fuentes SECUNDARIAS; ninguna medida se cotejó con el Diario
// Oficial. Por eso ninguna lleva `verificacion: 'primaria'` y los calculadores
// no liquidan con sus cifras: para el periodo afectado devuelven N/D o un aviso
// visible, nunca la regla de 2026 en silencio. Excepción: la nómina sí liquida los
// aportes de 2027 (fuentes coincidentes) y lo advierte en sus notas.
//
// Periodo: los impuestos de periodo se rigen por la ley vigente antes de
// iniciarlo (Arts. 338 y 363 C.P.). El año gravable 2026, que se declara en
// 2027, conserva sus reglas.
//
// Detalle, fuentes y contradicciones: docs/spec/normativa-2027.md.
// Al cotejar una medida con el texto oficial: pasar `verificacion` a 'primaria'
// Y tabular la regla nueva en su calculador; una cosa sin la otra reabriría el
// uso silencioso de la regla de 2026.
// ---------------------------------------------------------------------------

/** `coincidente`: ≥2 fuentes secundarias iguales. */
export type VerificacionReforma =
  | 'primaria'
  | 'coincidente'
  | 'contradictoria'
  | 'no_confirmada';

export type ClaveCalculoReforma =
  | 'renta_pn_tarifa'
  | 'renta_pn_depuracion'
  | 'renta_pn_obligacion_declarar'
  | 'renta_pj_tarifa'
  | 'tasa_minima_tributacion'
  | 'descuento_ica_gmf'
  | 'dividendos_pn'
  | 'patrimonio_pn'
  | 'iva_bienes_5'
  | 'iva_servicios_5'
  | 'iva_excluidos'
  | 'iva_exentos'
  | 'gmf'
  | 'simple_tope'
  | 'simple_tarifa'
  | 'retencion_laboral'
  | 'aportes_salud'
  | 'exoneracion_114_1'
  | 'sancion_facturacion'
  | 'alivio_sanciones_intereses'
  | 'normalizacion';

export interface MedidaReforma {
  id: string;
  titulo: { es: string; en: string };
  articulos: readonly string[];
  /** Síntesis de fuentes secundarias; no es el texto de la ley. */
  resumen: string;
  /** AAAA-MM-DD, hora de Colombia. */
  vigenteDesde: string;
  periodoGravableDesde: number;
  /** Último periodo en que aplica; `null` = sin final conocido. */
  periodoGravableHasta: number | null;
  verificacion: VerificacionReforma;
  fuentes: readonly string[];
  afecta: readonly ClaveCalculoReforma[];
  /** `true`: la regla de 2026 deja de servir. `false`: medida optativa o adicional. */
  reemplazaRegla: boolean;
}

const F = {
  estatuto: 'https://estatuto.co/reforma',
  copiaLey: 'https://estatuto.co/descargas/ley-2646-de-2026.pdf',
  goyen: 'https://goyenlegal.com/ley-de-rescate',
  gerencie: 'https://www.gerencie.com/reforma-tributaria-2026.html',
  bu: 'https://bu.com.co/sites/default/files/2026-12/Newsflash_Reforma_tributaria_Ley_Rescate_Fiscal_vfinal.pdf',
  chapman:
    'https://chapmanwilches.com/ley-de-rescate-economico-supera-su-tramite-en-el-congreso-principales-cambios-tributarios-tras-la-conciliacion/',
  actSancion:
    'https://actualicese.com/presidente-abelardo-de-la-espriella-sanciono-la-ley-2646-de-2026-la-reforma-tributaria-y-de-ajuste-fiscal/',
  actCambios: 'https://actualicese.com/ley-rescate-economico-principales-cambios-2/',
  actDerogatorias: 'https://actualicese.com/derogatorias-ley-rescate-economico/',
  actAlivios: 'https://actualicese.com/alivios-en-sanciones-e-intereses-de-la-ley-de-rescate/',
  actNormalizacion: 'https://actualicese.com/normalizacion-tributaria-ley-de-rescate-economico/',
  actIcaGmf: 'https://actualicese.com/descuento-ica-gmf-ley-rescate-economico/',
  laboralSimple: 'https://laboraldia.com/2026/12/reformatributaria-cambios-en-el-regimen.html',
  laboralExoneracion: 'https://laboraldia.com/2026/12/reformatributaria-exoneracion-de.html',
  nexoSimple: 'https://nexo.legal/es/tarifas-regimen-simple/',
  alegraSobretasa: 'https://blog.alegra.com/colombia/sobretasa-renta-empresas-2027/',
  saldRentaPn:
    'https://www.siemprealdia.co/colombia/impuestos/tarifas-del-impuesto-de-renta-para-personas-naturales/',
  saldDeclarar:
    'https://www.siemprealdia.co/colombia/impuestos/personas-naturales-obligadas-a-declarar-renta/',
  saldSalud:
    'https://www.siemprealdia.co/colombia/impuestos/aportes-a-salud-2027-reforma-tributaria/',
  saldRetencion:
    'https://www.siemprealdia.co/colombia/impuestos/retencion-en-la-fuente-por-salarios/',
  bitakora: 'https://bitakora.co/ley-de-rescate-economico-nomina/',
  infobaeCalendario:
    'https://www.infobae.com/colombia/2026/12/25/el-calendario-de-la-ley-de-rescate-fiscal-sancionada-por-el-presidente-abelardo-de-la-espriella-asi-quedaron-las-fechas-de-los-cambios-tributarios/',
  infobaeGmf:
    'https://www.infobae.com/colombia/2026/12/22/transferencias-entre-cuentas-propias-de-bancos-cambiaran-desde-enero-de-2027-por-nuevas-medidas-que-tendra-el-cobro-del-impuesto-del-4x1000/',
  colombianoCalendario:
    'https://www.elcolombiano.com/negocios/impuestos-entran-vigor-en-2027-calendario-colombia-LE45273769',
} as const;

const ENERO_2027 = '2027-01-01';

export const MEDIDAS_LEY_2646: readonly MedidaReforma[] = [
  {
    id: 'renta_pn_tabla_241',
    titulo: {
      es: 'nueva tabla del impuesto de renta de personas naturales',
      en: 'new personal income tax table',
    },
    articulos: ['Art. 241 E.T.'],
    resumen:
      'Se agrega un tramo del 9 % entre 720 y 1.090 UVT (coincidente). Los tramos altos difieren entre fuentes: unas conservan 35/37/39 % y otras repiten el 39 % desde 8.670 UVT del primer debate.',
    vigenteDesde: ENERO_2027,
    periodoGravableDesde: 2027,
    periodoGravableHasta: null,
    verificacion: 'contradictoria',
    fuentes: [F.estatuto, F.saldRentaPn, F.gerencie, F.chapman],
    afecta: ['renta_pn_tarifa'],
    reemplazaRegla: true,
  },
  {
    id: 'renta_pn_depuracion',
    titulo: {
      es: 'topes de renta exenta laboral, límite global y dependientes',
      en: 'caps on exempt labour income, global limit and dependants',
    },
    articulos: ['Art. 206 num. 10 E.T.', 'Art. 336 E.T.'],
    resumen:
      'Renta exenta laboral: tope de 790 a 630 UVT anuales. Límite global: 40 % y de 1.340 a 1.180 UVT. Dependientes: de 72 a 40 UVT cada uno (alguna fuente dice que se elimina).',
    vigenteDesde: ENERO_2027,
    periodoGravableDesde: 2027,
    periodoGravableHasta: null,
    verificacion: 'coincidente',
    fuentes: [F.estatuto, F.actCambios, F.bitakora],
    afecta: ['renta_pn_depuracion', 'retencion_laboral'],
    reemplazaRegla: true,
  },
  {
    id: 'renta_pn_obligados_declarar',
    titulo: { es: 'topes para declarar renta', en: 'income tax filing thresholds' },
    articulos: ['Art. 592 E.T.'],
    resumen:
      'El tope de ingresos baja de 1.400 a 1.040 UVT, con renta líquida de hasta 720 UVT; el de patrimonio sigue en 4.500 UVT.',
    vigenteDesde: ENERO_2027,
    periodoGravableDesde: 2027,
    periodoGravableHasta: null,
    verificacion: 'coincidente',
    fuentes: [F.saldDeclarar, F.actCambios],
    afecta: ['renta_pn_obligacion_declarar'],
    reemplazaRegla: true,
  },
  {
    id: 'sobretasa_pj_par8',
    titulo: {
      es: 'sobretasa de renta para empresas de renta alta',
      en: 'income surtax for high-income companies',
    },
    articulos: ['Art. 240 par. 8 E.T.'],
    resumen:
      'La tarifa general del 35 % se mantiene. Se suman 5 puntos cuando la renta líquida gravable es de 38.000 UVT o más, con anticipo del 100 %; en 2029 y 2030 los puntos bajan según el PIB. No se acumula con la sobretasa financiera del par. 2. Las fuentes discrepan en los años (2027-2028 o 2027-2030).',
    vigenteDesde: ENERO_2027,
    periodoGravableDesde: 2027,
    periodoGravableHasta: 2030,
    verificacion: 'contradictoria',
    fuentes: [F.estatuto, F.alegraSobretasa, F.bu, F.chapman],
    afecta: ['renta_pj_tarifa'],
    reemplazaRegla: true,
  },
  {
    id: 'tasa_minima_par6',
    titulo: { es: 'alcance de la tasa mínima del 15 %', en: 'scope of the 15% minimum tax' },
    articulos: ['Art. 240 par. 6 E.T.'],
    resumen:
      'La tasa mínima del 15 % queda sólo para grupos multinacionales con ingresos consolidados de EUR 750 millones o más. El primer año gravable se infiere, no se confirmó.',
    vigenteDesde: ENERO_2027,
    periodoGravableDesde: 2027,
    periodoGravableHasta: null,
    verificacion: 'coincidente',
    fuentes: [F.bu, F.chapman, F.actCambios],
    afecta: ['tasa_minima_tributacion'],
    reemplazaRegla: true,
  },
  {
    id: 'descuento_ica_gmf_115',
    titulo: {
      es: 'descuento optativo del 50 % de ICA y GMF',
      en: 'optional 50% credit for ICA and GMF',
    },
    articulos: ['Art. 115 E.T.'],
    resumen:
      'Permite tomar como descuento el 50 % del ICA y del GMF en lugar de la deducción; excluye al sector financiero. No se halló confirmada la fecha de inicio.',
    vigenteDesde: ENERO_2027,
    periodoGravableDesde: 2027,
    periodoGravableHasta: null,
    verificacion: 'no_confirmada',
    fuentes: [F.actIcaGmf],
    afecta: ['descuento_ica_gmf'],
    reemplazaRegla: false,
  },
  {
    id: 'dividendos_pn_242',
    titulo: {
      es: 'dividendos de personas naturales residentes',
      en: 'dividends received by resident individuals',
    },
    articulos: ['Art. 242 E.T.', 'Art. 254-1 E.T.'],
    resumen:
      'Los dividendos vuelven a una cédula propia: 0 % hasta 300 UVT y 10 % sobre el exceso. Se deroga el descuento del Art. 254-1.',
    vigenteDesde: ENERO_2027,
    periodoGravableDesde: 2027,
    periodoGravableHasta: null,
    verificacion: 'coincidente',
    fuentes: [F.estatuto, F.actDerogatorias, F.chapman],
    afecta: ['dividendos_pn'],
    reemplazaRegla: true,
  },
  {
    id: 'patrimonio_derogado',
    titulo: {
      es: 'derogatoria del impuesto al patrimonio',
      en: 'repeal of the wealth tax',
    },
    articulos: ['Art. 292-3 E.T.', 'Art. 294-3 E.T.', 'Art. 295-3 E.T.', 'Art. 296-3 E.T.', 'Art. 297-3 E.T.', 'Art. 298-8 E.T.'],
    resumen:
      'Deja de causarse desde el 1 de enero de 2027. Las obligaciones causadas antes subsisten.',
    vigenteDesde: ENERO_2027,
    periodoGravableDesde: 2027,
    periodoGravableHasta: null,
    verificacion: 'coincidente',
    fuentes: [F.actDerogatorias, F.infobaeCalendario, F.chapman],
    afecta: ['patrimonio_pn'],
    reemplazaRegla: true,
  },
  {
    id: 'iva_excluidos_2027',
    titulo: {
      es: 'lista de bienes excluidos de IVA',
      en: 'list of VAT-excluded goods',
    },
    articulos: ['Art. 424 E.T.', 'Art. 428 E.T.'],
    resumen:
      'Pasan al 19 %: celulares y tabletas, computadores personales y envíos postales de hasta USD 200. Entran como excluidos las bicicletas y los vehículos eléctricos livianos de menor valor.',
    vigenteDesde: ENERO_2027,
    periodoGravableDesde: 2027,
    periodoGravableHasta: null,
    verificacion: 'contradictoria',
    fuentes: [F.infobaeCalendario, F.colombianoCalendario, F.goyen, F.actDerogatorias],
    afecta: ['iva_excluidos'],
    reemplazaRegla: true,
  },
  {
    id: 'iva_bienes_5_2027',
    titulo: { es: 'lista de bienes con IVA del 5 %', en: 'list of goods taxed at 5% VAT' },
    articulos: ['Art. 468-1 E.T.'],
    resumen:
      'La tarifa del 5 % continúa, pero cambia su lista: neveras de reposición pasan al 19 %, los licores al 19 % desde mayo de 2027 y los vehículos eléctricos e híbridos desde 2028.',
    vigenteDesde: ENERO_2027,
    periodoGravableDesde: 2027,
    periodoGravableHasta: null,
    verificacion: 'coincidente',
    fuentes: [F.infobaeCalendario, F.colombianoCalendario],
    afecta: ['iva_bienes_5'],
    reemplazaRegla: true,
  },
  {
    id: 'iva_servicios_5_2027',
    titulo: { es: 'lista de servicios con IVA del 5 %', en: 'list of services taxed at 5% VAT' },
    articulos: ['Art. 468-3 E.T.'],
    resumen:
      'Entran al 5 % los servicios turísticos a no residentes (2027 y 2028) y, desde 2028, servicios de software, alojamiento web y nube que estaban excluidos.',
    vigenteDesde: ENERO_2027,
    periodoGravableDesde: 2027,
    periodoGravableHasta: null,
    verificacion: 'coincidente',
    fuentes: [F.infobaeCalendario, F.colombianoCalendario],
    afecta: ['iva_servicios_5'],
    reemplazaRegla: true,
  },
  {
    id: 'iva_exentos_2029',
    titulo: { es: 'lista de bienes exentos de IVA', en: 'list of zero-rated goods' },
    articulos: ['Art. 477 E.T.'],
    resumen: 'Los paneles e inversores solares pasan de exentos al 19 % desde 2029.',
    vigenteDesde: '2029-01-01',
    periodoGravableDesde: 2029,
    periodoGravableHasta: null,
    verificacion: 'coincidente',
    fuentes: [F.infobaeCalendario, F.colombianoCalendario],
    afecta: ['iva_exentos'],
    reemplazaRegla: true,
  },
  {
    id: 'gmf_mismo_titular',
    titulo: {
      es: 'exención de GMF entre productos del mismo titular',
      en: 'GMF exemption between products of the same holder',
    },
    articulos: ['Art. 879 E.T.'],
    resumen: 'Quedan exentos los traslados entre productos del mismo titular.',
    vigenteDesde: ENERO_2027,
    periodoGravableDesde: 2027,
    periodoGravableHasta: null,
    verificacion: 'coincidente',
    fuentes: [F.infobaeGmf, F.actCambios],
    afecta: ['gmf'],
    reemplazaRegla: false,
  },
  {
    id: 'simple_tope_905',
    titulo: { es: 'tope de ingresos del Régimen Simple', en: 'SIMPLE regime income cap' },
    articulos: ['Art. 905 E.T.'],
    resumen:
      'El tope de ingresos sube de 100.000 a 130.000 UVT y se agregan condiciones de ingreso (rentas pasivas).',
    vigenteDesde: ENERO_2027,
    periodoGravableDesde: 2027,
    periodoGravableHasta: null,
    verificacion: 'coincidente',
    fuentes: [F.laboralSimple, F.nexoSimple, F.actCambios],
    afecta: ['simple_tope'],
    reemplazaRegla: true,
  },
  {
    id: 'simple_tarifas_908',
    titulo: { es: 'tarifas del Régimen Simple', en: 'SIMPLE regime rates' },
    articulos: ['Art. 908 E.T.'],
    resumen:
      'Nueva tabla con un quinto tramo (100.000 a 130.000 UVT) y tarifas distintas por grupo. Las fuentes no coinciden en todos los valores.',
    vigenteDesde: ENERO_2027,
    periodoGravableDesde: 2027,
    periodoGravableHasta: null,
    verificacion: 'contradictoria',
    fuentes: [F.laboralSimple, F.nexoSimple, F.gerencie],
    afecta: ['simple_tarifa'],
    reemplazaRegla: true,
  },
  {
    id: 'retencion_laboral_383',
    titulo: {
      es: 'tabla de retención por rentas de trabajo',
      en: 'withholding table for labour income',
    },
    articulos: ['Art. 383 E.T.'],
    resumen:
      'La tabla mensual baja su primer umbral de 95 a 65 UVT con un tramo del 9 %. Las fuentes difieren en los tramos altos.',
    vigenteDesde: ENERO_2027,
    periodoGravableDesde: 2027,
    periodoGravableHasta: null,
    verificacion: 'contradictoria',
    fuentes: [F.saldRetencion, F.bitakora, F.gerencie],
    afecta: ['retencion_laboral'],
    reemplazaRegla: true,
  },
  {
    id: 'exoneracion_114_1',
    titulo: {
      es: 'exoneración de aportes del empleador',
      en: 'employer payroll contribution exemption',
    },
    articulos: ['Art. 114-1 E.T.'],
    resumen:
      'La exoneración de salud, SENA e ICBF baja de menos de 10 SMLMV a hasta 3 SMLMV. Las fuentes señalan que sobre el exceso se cotiza 15 % (salud), 5 % (ICBF) y 3 % (SENA), y que la persona natural empleadora debe tener de 2 a 5 trabajadores.',
    vigenteDesde: ENERO_2027,
    periodoGravableDesde: 2027,
    periodoGravableHasta: null,
    verificacion: 'coincidente',
    fuentes: [F.laboralExoneracion, F.saldSalud, F.bitakora],
    afecta: ['exoneracion_114_1', 'aportes_salud'],
    reemplazaRegla: true,
  },
  {
    id: 'aporte_salud_trabajador',
    titulo: { es: 'aporte a salud del trabajador', en: 'employee health contribution' },
    articulos: ['Cotización obligatoria en salud (artículo no confirmado)'],
    resumen:
      'El trabajador aporta 4 % hasta 3 SMLMV y tarifas progresivas de 4,5 % a 6,5 % por encima.',
    vigenteDesde: ENERO_2027,
    periodoGravableDesde: 2027,
    periodoGravableHasta: null,
    verificacion: 'coincidente',
    fuentes: [F.saldSalud, F.bitakora],
    afecta: ['aportes_salud'],
    reemplazaRegla: true,
  },
  {
    id: 'sancion_no_facturar',
    titulo: {
      es: 'sanciones por no facturar o facturar sin requisitos',
      en: 'penalties for failing to invoice',
    },
    articulos: ['Régimen sancionatorio de facturación (artículos no confirmados)'],
    resumen:
      'Por no facturar se prevé una multa sobre los ingresos netos del mes anterior (5 %; 7 % en reincidencia) y por facturar sin requisitos sube el porcentaje.',
    vigenteDesde: ENERO_2027,
    periodoGravableDesde: 2027,
    periodoGravableHasta: null,
    verificacion: 'no_confirmada',
    fuentes: [F.actCambios],
    afecta: ['sancion_facturacion'],
    reemplazaRegla: true,
  },
  {
    id: 'alivio_sanciones_intereses',
    titulo: {
      es: 'alivio temporal de sanciones e intereses',
      en: 'temporary relief on penalties and interest',
    },
    articulos: ['Arts. 145 a 150 de la Ley 2646 de 2026'],
    resumen:
      'Para obligaciones en mora al 30-sep-2026: pago del 100 % del impuesto, 5 % de las sanciones (sin bajar de la mínima) e intereses reducidos, hasta el 30-jun-2027. Requiere verificar las condiciones de cada artículo.',
    vigenteDesde: '2026-12-24',
    periodoGravableDesde: 2027,
    periodoGravableHasta: 2027,
    verificacion: 'coincidente',
    fuentes: [F.actAlivios, F.goyen],
    afecta: ['alivio_sanciones_intereses'],
    reemplazaRegla: false,
  },
  {
    id: 'normalizacion_2027',
    titulo: { es: 'impuesto de normalización 2027', en: '2027 normalisation tax' },
    articulos: ['Capítulo de normalización de la Ley 2646 de 2026'],
    resumen:
      '15 % sobre activos omitidos y pasivos inexistentes al 1 de enero de 2027 (5 % para criptoactivos); declaración hasta el 30-jun-2027.',
    vigenteDesde: ENERO_2027,
    periodoGravableDesde: 2027,
    periodoGravableHasta: 2027,
    verificacion: 'coincidente',
    fuentes: [F.actNormalizacion, F.goyen],
    afecta: ['normalizacion'],
    reemplazaRegla: false,
  },
];

export interface ConsultaVigencia {
  claveCalculo: ClaveCalculoReforma;
  /** Año gravable del impuesto, o año de la operación si es instantáneo. */
  anioGravable: number;
}

export interface AvisoVigencia {
  codigo: 'LEY_2646_2026';
  medidaId: string;
  claveCalculo: ClaveCalculoReforma;
  anioGravable: number;
  /** `true`: la regla de 2026 no sirve y la nueva no está verificada ⇒ N/D. */
  bloqueante: boolean;
  verificacion: VerificacionReforma;
  articulos: readonly string[];
  fuentes: readonly string[];
  mensaje: string;
  mensajeEn: string;
}

/**
 * Avisos de la Ley 2646 para un cálculo y un periodo. Vacío cuando la reforma
 * no lo toca; siempre vacío para años gravables ≤ 2026.
 */
export function avisosDeVigencia({ claveCalculo, anioGravable }: ConsultaVigencia): AvisoVigencia[] {
  if (!Number.isInteger(anioGravable)) {
    throw new RangeError('Vigencia: el año gravable debe ser un entero.');
  }
  return MEDIDAS_LEY_2646.filter(
    (m) =>
      m.afecta.includes(claveCalculo) &&
      anioGravable >= m.periodoGravableDesde &&
      (m.periodoGravableHasta === null || anioGravable <= m.periodoGravableHasta),
  ).map((m) => {
    const bloqueante = m.reemplazaRegla && m.verificacion !== 'primaria';
    const arts = m.articulos.join(', ');
    return {
      codigo: 'LEY_2646_2026',
      medidaId: m.id,
      claveCalculo,
      anioGravable,
      bloqueante,
      verificacion: m.verificacion,
      articulos: m.articulos,
      fuentes: m.fuentes,
      mensaje:
        `La Ley 2646 de 2026 cambió ${m.titulo.es} (${arts}) para ${anioGravable}. ` +
        (bloqueante
          ? 'La regla de 2026 ya no aplica y la nueva está pendiente de cotejo con el texto oficial.'
          : 'Confirme las condiciones en el texto oficial antes de aplicarla.'),
      mensajeEn:
        `Law 2646 of 2026 changed the ${m.titulo.en} (${arts}) for ${anioGravable}. ` +
        (bloqueante
          ? 'The 2026 rule no longer applies and the new one is pending verification against the official text.'
          : 'Confirm the conditions in the official text before applying it.'),
    };
  });
}

/** `true` cuando no se puede liquidar ese cálculo con las reglas tabuladas. */
export function reglaBloqueadaPorReforma(consulta: ConsultaVigencia): boolean {
  return avisosDeVigencia(consulta).some((a) => a.bloqueante);
}

/** Ventana del alivio: desde la sanción (24-dic-2026) hasta el 30-jun-2027, hora Colombia. */
export function alivioLey2646Vigente(fecha: Date): boolean {
  const t = fecha.getTime();
  return (
    t >= Date.parse('2026-12-24T00:00:00-05:00') && t < Date.parse('2027-07-01T00:00:00-05:00')
  );
}
