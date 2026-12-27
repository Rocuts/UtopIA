import type { Lang } from './indicator-rows';

/** Textos de un indicador: [nombre, qué mide, qué falta si es N/D, referencia]. */
export type Copy = readonly [label: string, detail: string, missing: string, reference: string | null];

const ES = {
  razon_corriente: [
    'Razón corriente',
    'Activo corriente por cada peso de pasivo corriente.',
    'El balance no tiene pasivo corriente.',
    '1,50 o más',
  ],
  prueba_acida: [
    'Prueba ácida',
    'Lo mismo, sin contar los inventarios.',
    'El balance no tiene pasivo corriente.',
    '1,00 o más',
  ],
  dias_caja: [
    'Días de caja',
    'Días que el efectivo cubre los costos y gastos sin vender nada.',
    'No se conocen los costos y gastos diarios del periodo.',
    '90 días o más',
  ],
  caja_proveedores: [
    'Efectivo menos proveedores',
    'Efectivo disponible (11) menos lo que se debe a proveedores nacionales (2205).',
    'Falta el saldo de efectivo o de proveedores.',
    'Mayor que $0',
  ],
  ebitda: [
    'EBITDA',
    'Utilidad operacional antes de depreciaciones y amortizaciones.',
    'Falta el detalle de ingresos operacionales (grupo 41).',
    null,
  ],
  margen_ebitda: [
    'Margen EBITDA',
    'EBITDA sobre ingresos operacionales netos.',
    'Falta el EBITDA o los ingresos operacionales del periodo.',
    '15,0% o más',
  ],
  margen_neto: [
    'Margen neto',
    'Utilidad neta sobre ingresos netos de devoluciones.',
    'El periodo no tiene ingresos netos.',
    '10,0% o más',
  ],
  roe: [
    'Rentabilidad del patrimonio (ROE)',
    'Utilidad neta anualizada sobre el patrimonio promedio.',
    'Falta la duración del periodo o el patrimonio no es positivo.',
    '15,0% o más',
  ],
  costo_por_peso: [
    'Costos y gastos por peso de ingreso',
    'Lo que cuesta operar por cada peso que entra. Menos es mejor.',
    'El periodo no tiene ingresos netos.',
    'Menos de 0,85',
  ],
  flujo_libre: [
    'Flujo de caja libre',
    'Flujo de operación menos la inversión en activos fijos.',
    'Falta un periodo anterior para calcular el flujo de operación.',
    'Mayor que $0',
  ],
  eva: [
    'Valor económico agregado (EVA)',
    'Utilidad operativa después de impuestos menos el costo del capital empleado.',
    'Falta declarar el costo de capital (WACC).',
    'Mayor que $0',
  ],
  reserva_renta: [
    'Reserva para el impuesto de renta',
    'Efectivo apartado para la renta del año.',
    'Falta la base fiscal verificada.',
    null,
  ],
  cobertura_renta: [
    'Cobertura del impuesto de renta',
    'Efectivo frente a la renta por pagar.',
    'Falta la base fiscal verificada.',
    null,
  ],
  renta_proyectada: [
    'Impuesto de renta del próximo año',
    'Impuesto sobre la renta líquida proyectada.',
    'Falta la base fiscal verificada.',
    null,
  ],
  cuadre: [
    'Diferencia del balance',
    'Activo menos pasivo menos patrimonio. Debe ser cero.',
    'Faltan saldos de balance.',
    '$0',
  ],
  integridad: [
    'Integridad de los asientos',
    'Revisión de los asientos: secuencias, montos repetidos y distribución de dígitos.',
    'Falta revisar los asientos contables del periodo.',
    '90 o más',
  ],
  consistencia: [
    'Consistencia de los saldos',
    'Saldos con la naturaleza de su clase, cuadre del balance y terceros.',
    'Faltan saldos para revisar.',
    '90 o más',
  ],
  conciliacion: [
    'Asientos conciliados con el banco',
    'Asientos cruzados con extractos bancarios sobre el total.',
    'Falta cargar y conciliar extractos bancarios.',
    '85,0% o más',
  ],
  variaciones: [
    'Cuentas con variaciones atípicas',
    'Cuentas que cambiaron más de 500% frente al periodo anterior, o costos que parecen omitidos.',
    'Falta un periodo anterior para comparar.',
    '0',
  ],
  observaciones: [
    'Observaciones del balance',
    'Notas de la revisión, incluidas las informativas; cada hallazgo crítico cuenta tres veces.',
    'Falta revisar el balance.',
    '0',
  ],
  crecimiento: [
    'Crecimiento de ingresos',
    'Ingresos netos frente al periodo anterior de igual duración.',
    'Falta un periodo anterior de igual duración.',
    '10,0% o más',
  ],
  caja_base: [
    'Duración de la caja al ritmo actual',
    'Meses hasta que el efectivo llega a cero si nada cambia.',
    'No se conocen los meses que cubre el periodo.',
    '24 meses o más',
  ],
  caja_conservadora: [
    'Duración de la caja con 15% menos ingresos',
    'Meses hasta que el efectivo llega a cero en el escenario conservador.',
    'No se conocen los meses que cubre el periodo.',
    '24 meses o más',
  ],
  capacidad_inversion: [
    'Capacidad de inversión',
    'Efectivo libre después del impuesto de renta pendiente y de 60 días de gastos.',
    'Falta la base fiscal verificada.',
    '30% del efectivo o más',
  ],
} satisfies Record<string, Copy>;

export type IndicatorKey = keyof typeof ES;

const EN: Record<IndicatorKey, Copy> = {
  razon_corriente: [
    'Current ratio',
    'Current assets per peso of current liabilities.',
    'The balance has no current liabilities.',
    '1.50 or more',
  ],
  prueba_acida: [
    'Quick ratio',
    'The same, without counting inventory.',
    'The balance has no current liabilities.',
    '1.00 or more',
  ],
  dias_caja: [
    'Days of cash',
    'Days that cash covers costs and expenses with no sales.',
    'The daily costs and expenses of the period are unknown.',
    '90 days or more',
  ],
  caja_proveedores: [
    'Cash minus suppliers',
    'Available cash (11) minus what is owed to domestic suppliers (2205).',
    'The cash or suppliers balance is missing.',
    'Above $0',
  ],
  ebitda: [
    'EBITDA',
    'Operating profit before depreciation and amortization.',
    'The breakdown of operating revenue (group 41) is missing.',
    null,
  ],
  margen_ebitda: [
    'EBITDA margin',
    'EBITDA over net operating revenue.',
    'EBITDA or operating revenue for the period is missing.',
    '15.0% or more',
  ],
  margen_neto: [
    'Net margin',
    'Net income over revenue net of returns.',
    'The period has no net revenue.',
    '10.0% or more',
  ],
  roe: [
    'Return on equity (ROE)',
    'Annualized net income over average equity.',
    'The length of the period is missing or equity is not positive.',
    '15.0% or more',
  ],
  costo_por_peso: [
    'Costs and expenses per peso of revenue',
    'What it costs to operate for each peso that comes in. Lower is better.',
    'The period has no net revenue.',
    'Less than 0.85',
  ],
  flujo_libre: [
    'Free cash flow',
    'Operating cash flow minus investment in fixed assets.',
    'A prior period is needed to calculate operating cash flow.',
    'Above $0',
  ],
  eva: [
    'Economic value added (EVA)',
    'After-tax operating profit minus the cost of capital employed.',
    'The cost of capital (WACC) has not been declared.',
    'Above $0',
  ],
  reserva_renta: [
    'Income tax reserve',
    'Cash set aside for this year’s income tax.',
    'The verified tax base is missing.',
    null,
  ],
  cobertura_renta: [
    'Income tax coverage',
    'Cash compared with income tax payable.',
    'The verified tax base is missing.',
    null,
  ],
  renta_proyectada: [
    'Next year’s income tax',
    'Tax on projected taxable income.',
    'The verified tax base is missing.',
    null,
  ],
  cuadre: [
    'Balance difference',
    'Assets minus liabilities minus equity. It must be zero.',
    'Balance sheet figures are missing.',
    '$0',
  ],
  integridad: [
    'Journal entry integrity',
    'Review of entries: sequences, repeated amounts and digit distribution.',
    'The journal entries of the period have not been reviewed.',
    '90 or more',
  ],
  consistencia: [
    'Balance consistency',
    'Balances with the nature of their class, balance check and third parties.',
    'There are no balances to review.',
    '90 or more',
  ],
  conciliacion: [
    'Entries reconciled with the bank',
    'Entries matched against bank statements over the total.',
    'Bank statements have not been loaded and reconciled.',
    '85.0% or more',
  ],
  variaciones: [
    'Accounts with unusual changes',
    'Accounts that changed more than 500% against the prior period, or costs that seem omitted.',
    'A prior period is needed to compare.',
    '0',
  ],
  observaciones: [
    'Notes on the balance',
    'Notes from the review, informational ones included; each critical finding counts three times.',
    'The balance has not been reviewed.',
    '0',
  ],
  crecimiento: [
    'Revenue growth',
    'Net revenue against the prior period of equal length.',
    'A prior period of equal length is needed.',
    '10.0% or more',
  ],
  caja_base: [
    'How long cash lasts at the current pace',
    'Months until cash reaches zero if nothing changes.',
    'The number of months in the period is unknown.',
    '24 months or more',
  ],
  caja_conservadora: [
    'How long cash lasts with 15% less revenue',
    'Months until cash reaches zero in the conservative scenario.',
    'The number of months in the period is unknown.',
    '24 months or more',
  ],
  capacidad_inversion: [
    'Investment capacity',
    'Cash left after pending income tax and 60 days of expenses.',
    'The verified tax base is missing.',
    '30% of cash or more',
  ],
};

export const INDICATOR_COPY: Record<Lang, Record<IndicatorKey, Copy>> = { es: ES, en: EN };
