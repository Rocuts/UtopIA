import { describe, expect, it } from 'vitest';

import { ENCARGADOS, FINALIDADES, seccionesPolitica, versionPolitica } from '../politica';
import { leerResponsable, responsableCompleto, VARIABLES_RESPONSABLE } from '../responsable';

const completo = Object.fromEntries(Object.values(VARIABLES_RESPONSABLE).map((v) => [v, `valor ${v}`]));

describe('responsable del tratamiento', () => {
  it('sin configuración no inventa ningún dato', () => {
    const r = leerResponsable({});
    expect(Object.values(r).every((v) => v === null)).toBe(true);
    expect(responsableCompleto(r)).toBe(false);
  });

  it('un espacio en blanco cuenta como faltante', () => {
    const r = leerResponsable({ ...completo, UTOPIA_LEGAL_NIT: '   ' });
    expect(r.nit).toBeNull();
    expect(responsableCompleto(r)).toBe(false);
  });

  it('completar los datos cambia la versión: la autorización se vuelve a pedir', () => {
    const provisional = versionPolitica(leerResponsable({}));
    const definitiva = versionPolitica(leerResponsable(completo));
    expect(provisional).toMatch(/-provisional$/);
    expect(definitiva).not.toBe(provisional);
    expect(provisional.length).toBeLessThanOrEqual(48);
  });
});

describe('contenido de la política', () => {
  const es = seccionesPolitica('es');
  const en = seccionesPolitica('en');

  it('español e inglés tienen las mismas secciones y el mismo número de puntos', () => {
    expect(en.map((s) => [s.id, s.parrafos.length, s.lista?.length])).toEqual(
      es.map((s) => [s.id, s.parrafos.length, s.lista?.length]),
    );
  });

  it('informa derechos, procedimiento, conservación, tratamiento en el exterior e IA', () => {
    const ids = es.map((s) => s.id);
    for (const id of ['derechos', 'procedimiento', 'conservacion', 'transferencia', 'ia', 'sensibles']) {
      expect(ids).toContain(id);
    }
  });

  it('no promete cifrado de extremo a extremo', () => {
    const texto = es.flatMap((s) => s.parrafos).join(' ');
    expect(texto).toContain('no ofrece cifrado de extremo a extremo');
  });

  it('declara a los proveedores que el código invoca', () => {
    const nombres = ENCARGADOS.map((e) => e.nombre);
    expect(nombres).toEqual(
      expect.arrayContaining(['OpenAI', 'Vercel', 'Neon', 'Tavily', 'Cohere', 'Resend', 'Stripe', 'Upstash']),
    );
    expect(new Set(FINALIDADES.map((f) => f.id)).size).toBe(FINALIDADES.length);
  });
});
