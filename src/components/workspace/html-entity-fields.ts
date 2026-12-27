import type { CompanyInfo } from '@/lib/agents/financial/types';

const ND = 'N/D';

const LAW_BY_TYPE: Record<string, string> = {
  SAS: 'Ley 1258/2008',
  SA: 'C. Co. Art. 110',
  LTDA: 'C. Co. Art. 353',
};

/** Datos de la empresa para la portada del HTML; lo no declarado es «N/D». */
export function htmlEntityFields(
  company: Pick<CompanyInfo, 'city' | 'entityType' | 'niifGroup'> | null,
) {
  const entityType = company?.entityType?.trim() || ND;
  return {
    entityCity: company?.city?.trim() || ND,
    entityType,
    // «S.A.S.», «sas» y «SAS» son el mismo tipo.
    entityLaw: LAW_BY_TYPE[entityType.toUpperCase().replace(/[.\s]/g, '')] ?? ND,
    entityGroup: company?.niifGroup ? `Grupo ${company.niifGroup}` : ND,
  };
}
