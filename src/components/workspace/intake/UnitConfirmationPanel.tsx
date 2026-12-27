'use client';

// ---------------------------------------------------------------------------
// Confirmación EXPLÍCITA de la unidad de las cifras (P4-a, pendiente #4 de la
// auditoría integral 2026-09-24).
//
// Un balance que declara "en miles de pesos" / "en millones" se bloquea
// (recalculo-final-03) hasta que el usuario elige la unidad. La elección
// reenvía el archivo a /api/upload con `unitMultiplier`: el servidor reexpresa
// en centavos exactos, devuelve `rawData` con la directiva de la unidad y el
// informe deja la nota "cifras reexpresadas … por confirmación del usuario".
// Nunca se elige una unidad por defecto.
// ---------------------------------------------------------------------------

import { useState } from 'react';

import type { Dictionary } from '@/lib/i18n/dictionaries';
import {
  UNIDADES_MONETARIAS,
  type UnidadMonetaria,
  type UploadUnitInfo,
} from '@/lib/upload/ingest-directives';
import { cn } from '@/lib/utils';
import { Options, TEXT_BUTTON } from './pieces';

type Copy = Dictionary['niifIntake'];

function unitName(t: Copy, unidad: UnidadMonetaria): string {
  if (unidad === 'miles') return t.unitNameMiles;
  if (unidad === 'millones') return t.unitNameMillones;
  return t.unitNamePesos;
}

function unitOptionLabel(t: Copy, unidad: UnidadMonetaria): string {
  if (unidad === 'miles') return t.unitMiles;
  if (unidad === 'millones') return t.unitMillones;
  return t.unitPesos;
}

export function UnitConfirmationPanel({
  unit,
  status,
  error,
  onConfirm,
  t,
}: {
  unit: UploadUnitInfo;
  status: 'idle' | 'confirming' | 'error';
  error: string | null;
  onConfirm: (unidad: UnidadMonetaria) => void;
  t: Copy;
}) {
  const [changing, setChanging] = useState(false);
  const pending = unit.requiresConfirmation;
  const confirming = status === 'confirming';
  const showOptions = pending || changing;

  return (
    <div
      role={pending ? 'alert' : undefined}
      aria-live="polite"
      className={cn(
        'space-y-2 text-sm leading-body text-n-1000',
        pending ? 'bg-notice px-4 py-3' : 'border-t border-n-200 pt-3',
      )}
    >
      <h4 id="niif-unit-title" className="text-md font-semibold">
        {t.unitTitle}
      </h4>

      {unit.declared && (
        <p>
          {t.unitDeclared.replace('{unit}', unitName(t, unit.declared))}{' '}
          {unit.declaredText && <q>{unit.declaredText}</q>}
        </p>
      )}

      {pending ? (
        <p>{t.unitExplain}</p>
      ) : unit.confirmed ? (
        <p>
          {unit.confirmed === 'pesos'
            ? t.unitConfirmedPesos
            : t.unitConfirmed.replace('{unit}', unitName(t, unit.confirmed))}
        </p>
      ) : null}

      {showOptions && (
        <div className="pt-1">
          <Options
            labelledBy="niif-unit-title"
            options={UNIDADES_MONETARIAS.map((value) => ({
              value,
              label: unitOptionLabel(t, value),
            }))}
            isActive={(value) => unit.confirmed === value}
            onPick={(value) => {
              setChanging(false);
              onConfirm(value);
            }}
            disabled={confirming}
          />
        </div>
      )}

      {!pending && !changing && !confirming && (
        <button type="button" onClick={() => setChanging(true)} className={TEXT_BUTTON}>
          {t.unitChange}
        </button>
      )}

      {confirming && <p>{t.unitConfirming}</p>}
      {status === 'error' && (
        <p className="text-danger">
          {t.unitError}
          {error ? ` (${error})` : ''}
        </p>
      )}
    </div>
  );
}
