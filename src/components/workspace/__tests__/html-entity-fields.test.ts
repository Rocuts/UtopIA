import { describe, expect, it } from 'vitest';
import { htmlEntityFields } from '../html-entity-fields';

describe('htmlEntityFields', () => {
  it('lo que no se declaró es N/D, no SAS ni Grupo 2', () => {
    const nd = { entityCity: 'N/D', entityType: 'N/D', entityLaw: 'N/D', entityGroup: 'N/D' };
    expect(htmlEntityFields(null)).toEqual(nd);
    expect(htmlEntityFields({ city: ' ', entityType: '' })).toEqual(nd);
  });

  it('la ley sale del tipo declarado, escrito con o sin puntos', () => {
    expect(htmlEntityFields({ entityType: 'S.A.S.', city: 'Cali', niifGroup: 1 })).toEqual({
      entityCity: 'Cali',
      entityType: 'S.A.S.',
      entityLaw: 'Ley 1258/2008',
      entityGroup: 'Grupo 1',
    });
    expect(htmlEntityFields({ entityType: 'Sucursal extranjera' }).entityLaw).toBe('N/D');
  });
});
