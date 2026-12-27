// El generador debe reproducir el calendario 2026 ya contrastado. Las
// diferencias se declaran una por una: si aparece otra, la prueba falla.
import { describe, expect, it } from 'vitest';
import { exogenaPJPNPorDosDigitos, rentaPNPorDosDigitos } from '@/lib/scrapers/dian-scraper';
import {
  fechaExogenaPersonas,
  fechaRentaPersonaNatural,
  generarCalendarioNacional,
  vencimientosGmf,
} from '../generador-decreto-2229';
import { NACIONAL_2026 } from '../nacional-2026';
import type { NationalDeadline } from '../types';

function fechasPorClave(filas: NationalDeadline[]): Map<string, string[]> {
  const mapa = new Map<string, string[]>();
  for (const d of filas) {
    const clave = `${d.obligation}|${d.nitDigit}`;
    mapa.set(clave, [...(mapa.get(clave) ?? []), d.dueDate].sort());
  }
  return mapa;
}

describe('Decreto 2229 de 2023 — el generador reproduce 2026', () => {
  const generado = generarCalendarioNacional(2026);

  // Períodos de 2025 que vencen en enero de 2026 y que el calendario 2026
  // nunca tuvo. En 2027 son los vencimientos de las primeras semanas del año.
  const ausentesEn2026 = generado.filter(
    (d) =>
      (d.obligation === 'Retención en la Fuente — Mensual' && d.period === 'Diciembre 2025') ||
      (d.obligation === 'IVA — Cuatrimestral' && d.period.includes('Sep-Dic 2025')),
  );

  it('coincide fecha a fecha, salvo la exógena GC del dígito 3', () => {
    expect(ausentesEn2026).toHaveLength(20);
    const calculado = fechasPorClave(generado.filter((d) => !ausentesEn2026.includes(d)));
    const publicado = fechasPorClave(NACIONAL_2026);
    expect([...calculado.keys()].sort()).toEqual([...publicado.keys()].sort());

    const diferencias = [...publicado]
      .filter(([clave, fechas]) => fechas.join() !== calculado.get(clave)!.join())
      .map(([clave, fechas]) => [clave, fechas, calculado.get(clave)]);
    expect(diferencias).toEqual([
      [
        'Información Exógena (Medios Magnéticos) — Grandes Contribuyentes|3',
        ['2026-04-30'], // publicada: la más temprana de dos fuentes que discrepan
        ['2026-05-04'], // regla: 1er día hábil de mayo
      ],
    ]);
  });

  it('reproduce las tablas de 2026 por los DOS últimos dígitos', () => {
    for (let dd = 0; dd <= 99; dd++) {
      expect(fechaRentaPersonaNatural(2026, dd), `renta PN ${dd}`).toBe(rentaPNPorDosDigitos(dd));
      expect(fechaExogenaPersonas(2026, dd), `exógena ${dd}`).toBe(exogenaPJPNPorDosDigitos(dd));
    }
  });

  it('nunca se declara verificado y lleva estado y etiqueta en la nota', () => {
    for (const d of generado) {
      expect(d.verified).toBe(false);
      expect(d.estado).toBeDefined();
      expect(d.notes).toMatch(/pendiente de confirmación por la DIAN/);
    }
  });

  it('falla en un año sin festivos revisados', () => {
    expect(() => generarCalendarioNacional(2028)).toThrow(/festivos verificado/i);
  });
});

describe('GMF — art. 1.6.1.13.2.39', () => {
  it('semanas de sábado a viernes con vencimiento el 2º día hábil siguiente', () => {
    const gmf = vencimientosGmf(2027);
    expect(gmf[0]).toEqual({ desde: '2027-01-02', hasta: '2027-01-08', dueDate: '2027-01-13' }); // 11-ene festivo
    expect(gmf[1]).toEqual({ desde: '2027-01-09', hasta: '2027-01-15', dueDate: '2027-01-19' });
    expect(gmf.at(-1)!.hasta).toBe('2027-12-31');
    expect(gmf).toHaveLength(52);
  });
});
