'use client';

/** Buscadores de tercero y de centro de costo. Ofrecen sólo los activos. */

import { displayIdentity } from '@/lib/accounting/auxiliaries/identity';
import { useLanguage } from '@/context/LanguageContext';
import { listCostCenters, listThirdParties, type CostCenter, type ThirdParty } from './auxiliaries';
import { RecordCombobox, type RecordComboboxProps } from './RecordCombobox';

type PickerProps<T extends { id: string }> = Omit<RecordComboboxProps<T>, 'search' | 'label' | 'display' | 'texts'>;

const searchThirdParties = async (search: string) => (await listThirdParties({ search, limit: 20 })).rows;
const searchCostCenters = async (search: string) => (await listCostCenters({ search, limit: 20 })).rows;

export function ThirdPartyPicker(props: PickerProps<ThirdParty>) {
  const es = useLanguage().language === 'es';
  return (
    <RecordCombobox
      {...props}
      search={searchThirdParties}
      label={(p) => ({ code: displayIdentity(p), name: p.legalName })}
      display={(p) => p.legalName}
      texts={{
        clear: es ? 'Quitar tercero' : 'Clear third party',
        empty: es ? 'Ningún tercero coincide.' : 'No third party matches.',
        failed: es ? 'No se pudieron cargar los terceros.' : 'Third parties could not be loaded.',
        create: (text) => (es ? `Crear el tercero «${text}»` : `Create third party “${text}”`),
      }}
    />
  );
}

export function CostCenterPicker(props: PickerProps<CostCenter>) {
  const es = useLanguage().language === 'es';
  return (
    <RecordCombobox
      {...props}
      search={searchCostCenters}
      label={(c) => ({ code: c.code, name: c.name })}
      texts={{
        clear: es ? 'Quitar centro de costo' : 'Clear cost center',
        empty: es ? 'Ningún centro de costo coincide.' : 'No cost center matches.',
        failed: es ? 'No se pudieron cargar los centros de costo.' : 'Cost centers could not be loaded.',
        create: (text) => (es ? `Crear el centro de costo «${text}»` : `Create cost center “${text}”`),
      }}
    />
  );
}
