'use client';

/**
 * Crear o corregir un tercero o un centro de costo. Los mismos diálogos sirven
 * en su pantalla y dentro de un asiento, sin perder lo capturado.
 */

import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { GlassModal } from '@/components/ui/GlassModal';
import { useLanguage } from '@/context/LanguageContext';
import {
  displayIdentity,
  ID_TYPES,
  normalizeCostCenterCode,
  normalizeIdentity,
  type IdType,
} from '@/lib/accounting/auxiliaries/identity';
import {
  auxiliaryMessage,
  saveCostCenter,
  saveThirdParty,
  SaveError,
  type CostCenter,
  type ThirdParty,
  type ThirdPartyBody,
} from './auxiliaries';
import { controlClass, Field, Notice } from './ui';

interface DialogProps<T> {
  open: boolean;
  /** Registro que se corrige; sin él, se crea uno. */
  record?: T | null;
  /** Lo que se buscó sin éxito: llena el documento/código o el nombre. */
  initialText?: string;
  onClose: () => void;
  onSaved: (record: T) => void;
}

/** Envío común: valida, guarda y muestra el error dentro del diálogo. */
function useSave<T>(onSaved: (record: T) => void) {
  const { language } = useLanguage();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(issue: string | null, request: () => Promise<T>) {
    if (issue) {
      setError(auxiliaryMessage(issue, language));
      return;
    }
    setError(null);
    setSaving(true);
    try {
      onSaved(await request());
    } catch (err) {
      setError(auxiliaryMessage(err instanceof SaveError ? err.code : 'unknown', language));
    } finally {
      setSaving(false);
    }
  }
  return { saving, error, run };
}

function DialogShell({
  title,
  description,
  size,
  formId,
  saving,
  onClose,
  children,
}: {
  title: string;
  description?: string;
  size: 'md' | 'lg';
  formId: string;
  saving: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const es = useLanguage().language === 'es';
  return (
    <GlassModal
      open
      onClose={onClose}
      dismissOnBackdrop={false}
      title={title}
      description={description}
      size={size}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{es ? 'Cancelar' : 'Cancel'}</Button>
          <Button type="submit" form={formId} loading={saving}>{es ? 'Guardar' : 'Save'}</Button>
        </>
      }
    >
      {children}
    </GlassModal>
  );
}

// El formulario se monta al abrir: siempre empieza con los datos del registro.
export function ThirdPartyDialog(props: DialogProps<ThirdParty>) {
  return props.open ? <ThirdPartyForm {...props} /> : null;
}

export function CostCenterDialog(props: DialogProps<CostCenter>) {
  return props.open ? <CostCenterForm {...props} /> : null;
}

function ThirdPartyForm({ record, initialText = '', onClose, onSaved }: DialogProps<ThirdParty>) {
  const { language } = useLanguage();
  const es = language === 'es';
  const id = useId();
  const { saving, error, run } = useSave(onSaved);
  const typedNumber = /\d{3}/.test(initialText);
  const [form, setForm] = useState<ThirdPartyBody>(() => ({
    identificationType: record?.identificationType ?? 'NIT',
    identification: record ? displayIdentity(record) : typedNumber ? initialText : '',
    legalName: record?.legalName ?? (typedNumber ? '' : initialText),
    isCustomer: record?.isCustomer ?? false,
    isSupplier: record?.isSupplier ?? false,
    isEmployee: record?.isEmployee ?? false,
    email: record?.email ?? '',
    phone: record?.phone ?? '',
    address: record?.address ?? '',
    city: record?.city ?? '',
  }));
  const set = (patch: Partial<ThirdPartyBody>) => setForm((f) => ({ ...f, ...patch }));

  const identity = normalizeIdentity(form.identificationType, form.identification);
  const hint =
    identity.ok && identity.verificationDigit !== null
      ? es
        ? `Se guarda como ${displayIdentity(identity as { identification: string; verificationDigit: string })}`
        : `Saved as ${displayIdentity(identity as { identification: string; verificationDigit: string })}`
      : undefined;

  function submit(e: FormEvent) {
    e.preventDefault();
    void run(identity.ok ? null : identity.issue, () => saveThirdParty(record?.id ?? null, form));
  }

  const text = (key: 'email' | 'phone' | 'address' | 'city', label: string, type = 'text', max = 200) => (
    <Field label={label} htmlFor={`${id}-${key}`}>
      <input
        id={`${id}-${key}`}
        type={type}
        maxLength={max}
        className={controlClass}
        value={form[key] ?? ''}
        onChange={(e) => set({ [key]: e.target.value })}
      />
    </Field>
  );

  const roles: Array<['isCustomer' | 'isSupplier' | 'isEmployee', string]> = [
    ['isCustomer', es ? 'Cliente' : 'Customer'],
    ['isSupplier', es ? 'Proveedor' : 'Supplier'],
    ['isEmployee', es ? 'Empleado' : 'Employee'],
  ];

  return (
    <DialogShell
      title={record ? (es ? 'Corregir tercero' : 'Edit third party') : es ? 'Nuevo tercero' : 'New third party'}
      size="lg"
      formId={`${id}-form`}
      saving={saving}
      onClose={onClose}
    >
      <form id={`${id}-form`} onSubmit={submit} className="flex flex-col gap-4 py-2">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={es ? 'Tipo de documento' : 'Document type'} htmlFor={`${id}-type`}>
            <select
              id={`${id}-type`}
              className={controlClass}
              value={form.identificationType}
              onChange={(e) => set({ identificationType: e.target.value as IdType })}
            >
              {ID_TYPES.map((t) => (
                <option key={t.value} value={t.value}>{t[language]}</option>
              ))}
            </select>
          </Field>
          <Field label={es ? 'Número' : 'Number'} htmlFor={`${id}-number`} hint={hint}>
            <input
              id={`${id}-number`}
              type="text"
              required
              maxLength={40}
              autoComplete="off"
              className={controlClass}
              value={form.identification}
              onChange={(e) => set({ identification: e.target.value })}
            />
          </Field>
        </div>
        <Field label={es ? 'Nombre o razón social' : 'Name or company name'} htmlFor={`${id}-name`}>
          <input
            id={`${id}-name`}
            type="text"
            required
            maxLength={200}
            autoComplete="off"
            className={controlClass}
            value={form.legalName}
            onChange={(e) => set({ legalName: e.target.value })}
          />
        </Field>
        <fieldset>
          <legend className="mb-1 text-xs font-medium text-n-700">{es ? 'Relación con la empresa' : 'Relationship'}</legend>
          <div className="flex flex-wrap gap-x-6">
            {roles.map(([key, label]) => (
              <label key={key} className="flex min-h-10 items-center gap-2 text-sm text-n-1000">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-n-900"
                  checked={form[key]}
                  onChange={(e) => set({ [key]: e.target.checked })}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-2">
          {text('address', es ? 'Dirección (opcional)' : 'Address (optional)')}
          {text('city', es ? 'Municipio (opcional)' : 'City (optional)', 'text', 64)}
          {text('email', es ? 'Correo (opcional)' : 'Email (optional)', 'email')}
          {text('phone', es ? 'Teléfono (opcional)' : 'Phone (optional)', 'tel', 40)}
        </div>
        {error && <Notice alert>{error}</Notice>}
      </form>
    </DialogShell>
  );
}

function CostCenterForm({ record, initialText = '', onClose, onSaved }: DialogProps<CostCenter>) {
  const es = useLanguage().language === 'es';
  const id = useId();
  const { saving, error, run } = useSave(onSaved);
  // «ADM» o «01» parece código; «Tienda del centro», nombre.
  const typedCode = initialText.length <= 6 && normalizeCostCenterCode(initialText) !== null;
  const [code, setCode] = useState(record?.code ?? (typedCode ? initialText.toUpperCase() : ''));
  const [name, setName] = useState(record?.name ?? (typedCode ? '' : initialText));

  function submit(e: FormEvent) {
    e.preventDefault();
    void run(normalizeCostCenterCode(code) ? null : 'code_format', () =>
      saveCostCenter(record?.id ?? null, { code, name }),
    );
  }

  return (
    <DialogShell
      title={record ? (es ? 'Corregir centro de costo' : 'Edit cost center') : es ? 'Nuevo centro de costo' : 'New cost center'}
      description={
        es
          ? 'Una sede, un área o un proyecto al que quiera cargarle ingresos y gastos.'
          : 'A location, department or project you want to assign revenue and expenses to.'
      }
      size="md"
      formId={`${id}-form`}
      saving={saving}
      onClose={onClose}
    >
      <form id={`${id}-form`} onSubmit={submit} className="flex flex-col gap-4 py-2">
        <div className="grid gap-3 sm:grid-cols-[9rem_minmax(0,1fr)]">
          <Field label={es ? 'Código' : 'Code'} htmlFor={`${id}-code`}>
            <input
              id={`${id}-code`}
              type="text"
              required
              maxLength={16}
              autoComplete="off"
              placeholder="ADM"
              className={controlClass}
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </Field>
          <Field label={es ? 'Nombre' : 'Name'} htmlFor={`${id}-name`}>
            <input
              id={`${id}-name`}
              type="text"
              required
              maxLength={120}
              autoComplete="off"
              placeholder={es ? 'Administración' : 'Administration'}
              className={controlClass}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
        </div>
        {error && <Notice alert>{error}</Notice>}
      </form>
    </DialogShell>
  );
}
