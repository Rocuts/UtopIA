import { bajoRuta, PANTALLAS_CON_BASE } from '@/lib/config/modo-sin-base';

/**
 * Menú del espacio de trabajo: los nombres dicen qué hay detrás, no una
 * metáfora. Las rutas no cambian.
 */
export interface NavLink {
  href: string;
  es: string;
  en: string;
}

export interface NavSection extends NavLink {
  children?: readonly NavLink[];
}

export const NAV: readonly NavSection[] = [
  { href: '/workspace', es: 'Inicio', en: 'Home' },
  { href: '/workspace/comando', es: 'Indicadores', en: 'Indicators' },
  {
    href: '/workspace/contabilidad',
    es: 'Contabilidad',
    en: 'Accounting',
    children: [
      { href: '/workspace/contabilidad/asientos', es: 'Asientos', en: 'Entries' },
      { href: '/workspace/contabilidad/mayor', es: 'Libro mayor', en: 'General ledger' },
      { href: '/workspace/contabilidad/cuentas', es: 'Plan de cuentas', en: 'Chart of accounts' },
      { href: '/workspace/contabilidad/terceros', es: 'Terceros', en: 'Third parties' },
      { href: '/workspace/contabilidad/centros-de-costo', es: 'Centros de costo', en: 'Cost centers' },
      { href: '/workspace/contabilidad/conciliacion', es: 'Conciliación bancaria', en: 'Bank reconciliation' },
      { href: '/workspace/contabilidad/periodos', es: 'Periodos', en: 'Periods' },
      { href: '/workspace/contabilidad/apertura', es: 'Saldos iniciales', en: 'Opening balances' },
    ],
  },
  {
    href: '/workspace/escudo',
    es: 'Impuestos',
    en: 'Taxes',
    children: [
      { href: '/workspace/escudo/agente-fiscal', es: 'Análisis fiscal', en: 'Tax analysis' },
      { href: '/workspace/escudo/defensa-dian', es: 'Requerimientos DIAN', en: 'DIAN notices' },
      { href: '/workspace/escudo/devoluciones', es: 'Devoluciones', en: 'Refunds' },
      { href: '/workspace/escudo/planeacion-tributaria', es: 'Planeación tributaria', en: 'Tax planning' },
      { href: '/workspace/escudo/precios-transferencia', es: 'Precios de transferencia', en: 'Transfer pricing' },
      { href: '/workspace/escudo/supervivencia', es: 'Caja y contingencias', en: 'Cash and contingencies' },
    ],
  },
  {
    href: '/workspace/verdad',
    es: 'Auditoría',
    en: 'Audit',
    children: [
      { href: '/workspace/verdad/conciliacion-fiscal', es: 'Conciliación fiscal', en: 'Tax reconciliation' },
      { href: '/workspace/verdad/revisoria-fiscal', es: 'Revisoría fiscal', en: 'Statutory audit' },
      { href: '/workspace/verdad/dictamenes', es: 'Dictámenes', en: 'Opinions' },
    ],
  },
  {
    href: '/workspace/valor',
    es: 'Valoración',
    en: 'Valuation',
    children: [
      { href: '/workspace/valor/valoracion', es: 'Valor de la empresa', en: 'Company value' },
      { href: '/workspace/valor/inteligencia-financiera', es: 'Análisis financiero', en: 'Financial analysis' },
      { href: '/workspace/valor/due-diligence', es: 'Debida diligencia', en: 'Due diligence' },
    ],
  },
  {
    href: '/workspace/futuro',
    es: 'Proyecciones',
    en: 'Projections',
    children: [
      { href: '/workspace/futuro/escenarios', es: 'Escenarios', en: 'Scenarios' },
      { href: '/workspace/futuro/factibilidad', es: 'Factibilidad', en: 'Feasibility' },
      { href: '/workspace/futuro/macroeconomia', es: 'Economía', en: 'Economy' },
    ],
  },
  {
    href: '/workspace/pyme',
    es: 'Mi negocio',
    en: 'My business',
    children: [
      { href: '/workspace/pyme/libro', es: 'Ventas y gastos', en: 'Sales and expenses' },
      { href: '/workspace/pyme/fechas', es: 'Fechas de pago', en: 'Due dates' },
      { href: '/workspace/pyme/pagos', es: 'Lo que debo', en: 'What I owe' },
      { href: '/workspace/pyme/empleados', es: 'Empleados', en: 'Employees' },
      { href: '/workspace/pyme/historico', es: 'Meses anteriores', en: 'Past months' },
    ],
  },
  { href: '/workspace/alertas', es: 'Alertas', en: 'Alerts' },
  { href: '/workspace/contexto', es: 'Datos de la empresa', en: 'Company facts' },
];

const NAV_SIN_BASE = NAV.filter((s) => !bajoRuta(s.href, PANTALLAS_CON_BASE));

/** Menú de esta instalación: sin base no aparece lo que necesita guardarse en ella. */
export const navVisible = (sinBase: boolean) => (sinBase ? NAV_SIN_BASE : NAV);

const under = (href: string, pathname: string) =>
  pathname === href || (href !== '/workspace' && pathname.startsWith(`${href}/`));

/** Sección y enlace que corresponden a una ruta. */
export function resolveNav(pathname: string): { section: NavSection | null; link: NavLink | null } {
  const section = NAV.find((s) => under(s.href, pathname)) ?? null;
  const link = section?.children?.find((c) => under(c.href, pathname)) ?? null;
  return { section, link };
}
