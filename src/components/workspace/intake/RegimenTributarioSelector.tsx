'use client';

// ---------------------------------------------------------------------------
// Régimen del impuesto de renta en el intake NIIF (I3-2, auditoria-calidad-31).
//
// El gate de emitibilidad no exige V10 (Tasa de Tributación Depurada, par. 6
// Art. 240 E.T.) al Régimen Simple, que sustituye el impuesto de renta
// (Art. 903 E.T.). Sin dato (`null`, opción por defecto) el informe se evalúa
// como régimen ordinario: V10 exigido. El régimen nunca se infiere del balance.
// ---------------------------------------------------------------------------

import { cn } from '@/lib/utils';
import type { Dictionary } from '@/lib/i18n/dictionaries';
import type { RegimenTributarioIntake } from '@/types/platform';
import { LABEL } from './pieces';

type Copy = Dictionary['niifIntake'];

export function RegimenTributarioSelector({
  value,
  onChange,
  t,
}: {
  value: RegimenTributarioIntake | null;
  onChange: (next: RegimenTributarioIntake | null) => void;
  t: Copy;
}) {
  const options: Array<{ value: RegimenTributarioIntake | null; label: string }> = [
    { value: null, label: t.regimenNone },
    { value: 'ordinario', label: t.regimenOrdinario },
    { value: 'simple', label: t.regimenSimple },
  ];
  return (
    <div>
      <span id="niif-regimen-tributario-label" className={LABEL}>
        {t.regimenTitle}
      </span>
      <div
        role="radiogroup"
        aria-labelledby="niif-regimen-tributario-label"
        aria-describedby="niif-regimen-tributario-hint"
        className="flex flex-wrap gap-2"
      >
        {options.map((opt) => {
          const active = value === opt.value;
          return (
            <button
              key={opt.value ?? 'none'}
              type="button"
              role="radio"
              aria-checked={active}
              data-regimen={opt.value ?? 'none'}
              onClick={() => onChange(opt.value)}
              className={cn(
                'h-10 rounded-sm border px-3.5 text-sm text-n-1000 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500',
                active
                  ? 'border-n-1000 bg-selected font-medium'
                  : 'border-n-400 bg-n-0 hover:border-n-700',
              )}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
      <p id="niif-regimen-tributario-hint" className="mt-1.5 text-sm leading-body text-n-700">
        {t.regimenHint}
      </p>
    </div>
  );
}
