import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/context/LanguageContext', () => ({ useLanguage: () => ({ language: 'es', t: {} }) }));
import { topesRevisorFiscal, type FormaSocietaria } from '@/lib/normativa/revisor-fiscal';
import { AuditorResult, StatutoryAuditorCheck } from '../StatutoryAuditorCheck';

const limits = topesRevisorFiscal(2026)!;
const text = (kind: FormaSocietaria, assets: bigint | null, income: bigint | null) =>
  renderToStaticMarkup(<AuditorResult kind={kind} assets={assets} income={income} limits={limits} es />).replace(/<[^>]+>/g, ' ');

describe('¿Debe tener revisor fiscal?', () => {
  it('sin elegir el tipo de sociedad no afirma nada ni trae cifras', () => {
    const html = renderToStaticMarkup(<StatutoryAuditorCheck year={2026} />);
    expect(html).toContain('Activos brutos al 31 de diciembre de 2025');
    expect(html).not.toMatch(/obligada|Debe tener|\$/);
  });

  it('no concluye con una cifra faltante', () => {
    expect(text('sas', null, null)).toContain('Escriba los activos y los ingresos');
    expect(text('sas', BigInt(100), null)).toContain('Escriba los ingresos');
  });

  it('muestra las cifras frente al tope y señala cuál obliga', () => {
    const t = text('sas', BigInt(100), limits.ingresosCents);
    expect(t).toContain('Debe tener revisor fiscal en 2026');
    expect(t).toContain('$4.270.500.000,00');
    expect(t).toMatch(/Ingresos brutos\s+· llega al tope/);
    expect(t).not.toMatch(/Activos brutos\s+· llega/);
  });

  it('por debajo de los topes avisa que hay otras causas', () => {
    const t = text('ltda', BigInt(100), BigInt(100));
    expect(t).toContain('No está obligada por su tamaño en 2026');
    expect(t).toContain('los estatutos');
  });

  it('una S.A. siempre, sin cifras', () => {
    expect(text('acciones', null, null)).toContain('siempre debe tenerlo');
  });

  it('año sin salario mínimo cargado: lo dice', () => {
    expect(renderToStaticMarkup(<StatutoryAuditorCheck year={2030} />)).toContain('Aún no está cargado el salario mínimo');
  });
});
