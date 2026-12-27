'use client';

/**
 * Caso nuevo: qué trabajo se necesita. Cada renglón abre el formulario real del
 * caso (`openIntakeForType`), con lo que entrega y lo que hay que tener a mano.
 */

import { useWorkspace } from '@/context/WorkspaceContext';
import { useLanguage } from '@/context/LanguageContext';
import { SectionHeader } from '@/components/ui/SectionHeader';
import type { CaseType } from '@/types/platform';

interface CaseCopy {
  name: string;
  gives: string;
  needs: string;
}

interface CaseRow {
  caseType: CaseType;
  es: CaseCopy;
  en: CaseCopy;
}

interface CaseGroup {
  es: string;
  en: string;
  rows: CaseRow[];
}

const GROUPS: CaseGroup[] = [
  {
    es: 'Contabilidad y estados financieros',
    en: 'Accounting and financial statements',
    rows: [
      {
        caseType: 'niif_report',
        es: {
          name: 'Informe NIIF',
          gives: 'Estados financieros, notas, indicadores y acta, en Excel y PDF',
          needs: 'Balance de prueba con cuentas PUC',
        },
        en: {
          name: 'IFRS report',
          gives: 'Financial statements, notes, ratios and minutes, in Excel and PDF',
          needs: 'Trial balance with PUC accounts',
        },
      },
      {
        caseType: 'tax_reconciliation',
        es: {
          name: 'Conciliación fiscal',
          gives: 'Diferencias entre lo contable y lo fiscal, e impuesto diferido',
          needs: 'Balance de prueba y declaración de renta',
        },
        en: {
          name: 'Tax reconciliation',
          gives: 'Differences between book and tax figures, and deferred tax',
          needs: 'Trial balance and income tax return',
        },
      },
      {
        caseType: 'fiscal_audit_opinion',
        es: {
          name: 'Auditoría fiscal',
          gives: 'Consulta para preparar el dictamen de revisoría fiscal',
          needs: 'Informe NIIF emitido, para generar el dictamen',
        },
        en: {
          name: 'Statutory audit',
          gives: 'A consultation to prepare the statutory auditor’s opinion',
          needs: 'An issued IFRS report, to generate the opinion',
        },
      },
    ],
  },
  {
    es: 'Impuestos',
    en: 'Taxes',
    rows: [
      {
        caseType: 'dian_defense',
        es: {
          name: 'Defensa ante la DIAN',
          gives: 'Plazos, riesgos y propuesta de respuesta al acto',
          needs: 'El requerimiento, pliego o liquidación, y su fecha límite',
        },
        en: {
          name: 'DIAN defense',
          gives: 'Deadlines, risks and a proposed response to the notice',
          needs: 'The request, charges or assessment, and its deadline',
        },
      },
      {
        caseType: 'tax_refund',
        es: {
          name: 'Devolución de saldos',
          gives: 'Requisitos, plazos y documentos para pedir el saldo a favor',
          needs: 'Declaración con el saldo a favor y su periodo',
        },
        en: {
          name: 'Tax refund',
          gives: 'Requirements, deadlines and documents to claim the balance',
          needs: 'The return showing the balance in your favor, and its period',
        },
      },
      {
        caseType: 'tax_planning',
        es: {
          name: 'Planeación tributaria',
          gives: 'Alternativas lícitas, con su norma y sus riesgos',
          needs: 'Balance de prueba o estados financieros',
        },
        en: {
          name: 'Tax planning',
          gives: 'Lawful alternatives, with their legal basis and risks',
          needs: 'Trial balance or financial statements',
        },
      },
      {
        caseType: 'transfer_pricing',
        es: {
          name: 'Precios de transferencia',
          gives: 'Si hay obligación y qué documentación preparar',
          needs: 'Operaciones con vinculados y estados financieros',
        },
        en: {
          name: 'Transfer pricing',
          gives: 'Whether the regime applies and which documents to prepare',
          needs: 'Related-party transactions and financial statements',
        },
      },
    ],
  },
  {
    es: 'Finanzas y proyectos',
    en: 'Finance and projects',
    rows: [
      {
        caseType: 'financial_intel',
        es: {
          name: 'Análisis financiero',
          gives: 'Rentabilidad, costos, flujo de caja y punto de equilibrio',
          needs: 'Estados financieros o balance de prueba',
        },
        en: {
          name: 'Financial analysis',
          gives: 'Profitability, costs, cash flow and break-even',
          needs: 'Financial statements or trial balance',
        },
      },
      {
        caseType: 'business_valuation',
        es: {
          name: 'Valoración de empresa',
          gives: 'Valor por flujos descontados y múltiplos de mercado',
          needs: 'Balance de prueba o estados financieros',
        },
        en: {
          name: 'Business valuation',
          gives: 'Value by discounted cash flows and market multiples',
          needs: 'Trial balance or financial statements',
        },
      },
      {
        caseType: 'due_diligence',
        es: {
          name: 'Debida diligencia',
          gives: 'Plan de revisión contable, tributaria y legal, con sus riesgos',
          needs: 'Estados financieros, declaraciones y certificado de existencia',
        },
        en: {
          name: 'Due diligence',
          gives: 'Accounting, tax and legal review plan, with its risks',
          needs: 'Financial statements, tax returns and incorporation certificate',
        },
      },
      {
        caseType: 'feasibility_study',
        es: {
          name: 'Estudio de factibilidad',
          gives: 'Mercado, modelo financiero (VPN, TIR) y riesgos',
          needs: 'Sector y descripción del proyecto',
        },
        en: {
          name: 'Feasibility study',
          gives: 'Market, financial model (NPV, IRR) and risks',
          needs: 'Industry and project description',
        },
      },
    ],
  },
];

const TEXT = {
  es: {
    title: 'Caso nuevo',
    subtitle:
      'Elija el trabajo que necesita. Se abre un formulario corto; lo que escriba queda como borrador mientras lo completa.',
    name: 'Trabajo',
    gives: 'Qué se entrega',
    needs: 'Qué se necesita',
  },
  en: {
    title: 'New case',
    subtitle:
      'Choose the work you need. A short form opens; what you type is kept as a draft while you complete it.',
    name: 'Work',
    gives: 'What you get',
    needs: 'What is needed',
  },
} as const;

export function IntakeCasesPage() {
  const { openIntakeForType } = useWorkspace();
  const { language } = useLanguage();
  const t = TEXT[language];

  return (
    <div className="mx-auto w-full max-w-[1240px] px-5 pb-20 pt-8 md:px-9">
      <SectionHeader titleAs="h1" title={t.title} subtitle={t.subtitle} />

      {GROUPS.map((group) => (
        <section key={group.es} className="mt-10 first-of-type:mt-8">
          <h2 className="font-heading text-xl text-n-1000">{group[language]}</h2>
          <table className="tabla mt-2 md:table-fixed">
            <thead className="max-md:sr-only">
              <tr>
                <th scope="col" className="md:w-[26%]">
                  {t.name}
                </th>
                <th scope="col">{t.gives}</th>
                <th scope="col">{t.needs}</th>
              </tr>
            </thead>
            <tbody>
              {group.rows.map((row) => {
                const copy = row[language];
                return (
                  <tr key={row.caseType}>
                    <th scope="row">
                      <button
                        type="button"
                        onClick={() => openIntakeForType(row.caseType)}
                        className="min-h-10 rounded-xs text-left text-md font-semibold text-n-1000 underline decoration-n-400 underline-offset-4 hover:decoration-n-1000 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500 md:min-h-0"
                      >
                        {copy.name}
                      </button>
                      <span className="block text-n-700 md:hidden">{copy.gives}</span>
                      <span className="mt-1 block text-n-700 md:hidden">
                        {t.needs}: {copy.needs}
                      </span>
                    </th>
                    <td className="text-n-1000 max-md:hidden">{copy.gives}</td>
                    <td className="text-n-700 max-md:hidden">{copy.needs}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}
