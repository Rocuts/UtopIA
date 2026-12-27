import { describe, expect, it } from 'vitest';

import { moneyToText, textToMoney } from '../shared/money-text';

describe('campo de pesos', () => {
  it('lee el formato de cada idioma sin confundir miles con decimales', () => {
    expect(textToMoney('1.200.000,50', 'es')).toBe(1_200_000.5);
    expect(textToMoney('1,200,000.50', 'en')).toBe(1_200_000.5);
    expect(textToMoney('1,200', 'en')).toBe(1200);
    expect(textToMoney('1.200', 'es')).toBe(1200);
    expect(textToMoney('-20.000.000', 'es')).toBe(-20_000_000);
    expect(textToMoney('300000000', 'es')).toBe(300_000_000);
  });

  it('acepta el otro formato cuando no hay duda', () => {
    expect(textToMoney('-20.000.000', 'en')).toBe(-20_000_000);
    expect(textToMoney('1,200,000', 'es')).toBe(1_200_000);
  });

  it('cuenta los dígitos mientras los miles están descuadrados', () => {
    expect(textToMoney('1.200.00', 'es')).toBe(120_000);
  });

  it('vacío o ilegible es null, nunca 0', () => {
    expect(textToMoney('', 'es')).toBeNull();
    expect(textToMoney('  ', 'en')).toBeNull();
    expect(textToMoney('-', 'es')).toBeNull();
    expect(textToMoney('abc', 'es')).toBeNull();
    expect(moneyToText(null, 'es')).toBe('');
  });

  it('lo que escribe se vuelve a leer igual', () => {
    for (const language of ['es', 'en'] as const) {
      for (const value of [0, 1200, -20_000_000, 1_234_567.89]) {
        expect(textToMoney(moneyToText(value, language), language)).toBe(value);
      }
    }
  });
});
