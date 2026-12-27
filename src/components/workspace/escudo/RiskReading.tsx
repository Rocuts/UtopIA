'use client';

/**
 * Riesgo ante la DIAN: puntaje, nivel y factores que suman. Lo usan la pantalla
 * de Impuestos y el Análisis fiscal.
 */

import { dict } from '@/lib/i18n/dictionaries';
import { cn } from '@/lib/utils';
import { Prose, type Lang } from './report-ui';

type Nivel = 'bajo' | 'medio' | 'alto' | 'muy_alto' | 'critico';

const NIVEL: Record<Nivel, { es: string; en: string; ink: string }> = {
  bajo: { es: 'Riesgo bajo', en: 'Low risk', ink: 'text-success' },
  medio: { es: 'Riesgo medio', en: 'Medium risk', ink: 'text-warning' },
  alto: { es: 'Riesgo alto', en: 'High risk', ink: 'text-warning' },
  muy_alto: { es: 'Riesgo muy alto', en: 'Very high risk', ink: 'text-danger' },
  critico: { es: 'Riesgo crítico', en: 'Critical risk', ink: 'text-danger' },
};

export interface RiskReadingData {
  score: number;
  nivel: Nivel;
  factores: readonly { factor: string; descripcion: string; puntos: number; detalle?: string }[];
  /** `false`: sin utilidad antes de impuestos el puntaje no mide nada. */
  publicable?: boolean;
  noPublicableMotivo?: string | null;
}

export function RiskReading({ risk, language }: { risk: RiskReadingData; language: Lang }) {
  const t = dict[language].elite.areas.escudo.risk;
  const ds = dict[language].elite.dataStatus.escudo;

  if (risk.publicable === false) {
    return (
      <div role="status">
        <p className="text-lg font-semibold text-n-1000">{ds.riskNotDeterminable}</p>
        {/* El motivo del cálculo viene en español; en inglés se usa el del diccionario. */}
        <Prose>
          {language === 'es' && risk.noPublicableMotivo ? risk.noPublicableMotivo : ds.riskNotDeterminableReason}
        </Prose>
      </div>
    );
  }

  const nivel = NIVEL[risk.nivel];
  return (
    <>
      <p className="text-md text-n-800">
        <span className="text-2xl font-semibold tabular-nums text-n-1000">{risk.score}</span> /100{' '}
        <span className={cn('ml-2 font-semibold', nivel.ink)}>{nivel[language]}</span>
      </p>
      {risk.factores.length > 0 ? (
        <table className="tabla">
          <thead>
            <tr>
              <th scope="col">{t.factor}</th>
              <th scope="col" className="cifra">{t.points}</th>
            </tr>
          </thead>
          <tbody>
            {risk.factores.map((f, i) => (
              <tr key={`${f.factor}-${i}`}>
                <th scope="row">
                  {f.descripcion}
                  {f.detalle && <span className="mt-0.5 block text-n-700">{f.detalle}</span>}
                </th>
                <td className="cifra">{f.puntos}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <Prose>{t.noFactors}</Prose>
      )}
    </>
  );
}
