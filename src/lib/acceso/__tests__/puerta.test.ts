import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { estadoAcceso, hayBase } from '@/lib/config/modo-sin-base';
import { abrir, DURACION_PASE_S, huellaDePase, paseValido } from '../pase';
import { decidirEntrada } from '../puerta';

const CLAVE = 'clave-de-prueba-larga';
const ENV = { NODE_ENV: 'production', UTOPIA_CLAVE_ACCESO: CLAVE, DATABASE_URL: 'postgres://vieja' };
const AHORA = Date.UTC(2026, 11, 27);
const CERRADURA = { clave: CLAVE };
const PASE = abrir(CLAVE, CERRADURA, AHORA)!;

// Lo que se publica en next.config.ts: la huella, nunca la clave.
const PASE_HUELLA = createHash('sha256').update(`utopia-pase:v2:${CLAVE}`).digest('base64url');
const POR_HUELLA = { huella: huellaDePase(PASE_HUELLA) };

const pedir = (ruta: string, opciones: { metodo?: string; pase?: string; busqueda?: string; env?: Record<string, string> } = {}) =>
  decidirEntrada(
    { ruta, metodo: opciones.metodo ?? 'GET', pase: opciones.pase, busqueda: opciones.busqueda },
    opciones.env ?? ENV,
    AHORA,
  );

describe('estado de la entrada', () => {
  it('la clave manda sobre una DATABASE_URL olvidada', () => {
    expect(estadoAcceso(ENV)).toBe('con_clave');
    expect(hayBase(ENV)).toBe(false);
  });

  it('una clave corta no abre, y producción sin base ni clave tampoco', () => {
    expect(estadoAcceso({ UTOPIA_CLAVE_ACCESO: 'corta' })).toBe('clave_corta');
    expect(estadoAcceso({ NODE_ENV: 'production' })).toBe('sin_clave');
    expect(estadoAcceso({ NODE_ENV: 'production', UTOPIA_CLAVE_ACCESO: '   ' })).toBe('sin_clave');
    expect(estadoAcceso({ NODE_ENV: 'development' })).toBe('abierta');
    expect(estadoAcceso({ NODE_ENV: 'production', DATABASE_URL: 'postgres://x' })).toBe('con_base');
  });
});

describe('pase', () => {
  it('vale hasta que vence', () => {
    const pase = PASE;
    expect(paseValido(pase, CERRADURA, AHORA)).toBe(true);
    expect(paseValido(pase, CERRADURA, AHORA + DURACION_PASE_S * 1000 + 1000)).toBe(false);
  });

  it('no vale con otra clave, con la fecha cambiada ni con otra forma', () => {
    const pase = PASE;
    const [vence, sello] = pase.split('.');
    expect(paseValido(pase, { clave: 'otra-clave-distinta' }, AHORA)).toBe(false);
    expect(paseValido(`${Number(vence) + 1}.${sello}`, CERRADURA, AHORA)).toBe(false);
    for (const falso of [undefined, '', '.', vence, `${pase}.x`, `NaN.${sello}`]) {
      expect(paseValido(falso, CERRADURA, AHORA)).toBe(false);
    }
  });

  it('acepta la clave con espacios alrededor, no otra', () => {
    expect(abrir(` ${CLAVE} `, CERRADURA)).not.toBeNull();
    expect(abrir(CLAVE.toUpperCase(), CERRADURA)).toBeNull();
  });

  it('con sólo la huella abre la misma clave, y la huella no sirve de pase ni de clave', () => {
    expect(abrir(CLAVE, POR_HUELLA)).toBe(PASE_HUELLA);
    expect(paseValido(PASE_HUELLA, POR_HUELLA)).toBe(true);
    expect(abrir(POR_HUELLA.huella, POR_HUELLA)).toBeNull();
    for (const falso of [undefined, '', CLAVE, PASE, POR_HUELLA.huella]) {
      expect(paseValido(falso, POR_HUELLA)).toBe(false);
    }
  });
});

describe('puerta', () => {
  const pase = PASE;

  it('no interviene cuando hay base', () => {
    const env = { NODE_ENV: 'production', DATABASE_URL: 'postgres://x' };
    for (const ruta of ['/workspace', '/api/chat', '/api/cron/x', '/login']) {
      expect(pedir(ruta, { env })).toEqual({ tipo: 'pasar' });
    }
  });

  it('sin pase sólo se ven las páginas públicas', () => {
    for (const ruta of ['/', '/acceso', '/privacidad', '/robots.txt', '/api/acceso']) {
      expect(pedir(ruta)).toEqual({ tipo: 'pasar' });
    }
    expect(pedir('/workspace/escudo', { busqueda: '?a=1' })).toEqual({
      tipo: 'ir',
      a: '/acceso?next=%2Fworkspace%2Fescudo%3Fa%3D1',
    });
  });

  it('sin pase ninguna ruta de la API gasta saldo', () => {
    for (const ruta of ['/api/chat', '/api/realtime', '/api/upload', '/api/financial-report/niif', '/api/ruta-nueva']) {
      expect(pedir(ruta, { metodo: 'POST' })).toMatchObject({ tipo: 'responder', status: 401 });
    }
  });

  it('una página pública no acepta acciones del servidor', () => {
    expect(pedir('/', { metodo: 'POST' })).toMatchObject({ status: 405 });
  });

  it('con pase se usa la aplicación, menos lo que necesita base', () => {
    expect(pedir('/workspace', { pase })).toEqual({ tipo: 'pasar' });
    expect(pedir('/api/chat', { pase, metodo: 'POST' })).toEqual({ tipo: 'pasar' });
    expect(pedir('/workspace/contabilidad/asientos', { pase })).toEqual({ tipo: 'ir', a: '/workspace' });
    expect(pedir('/verificar', { pase })).toEqual({ tipo: 'ir', a: '/workspace' });
    expect(pedir('/api/pyme/books', { pase })).toMatchObject({ status: 503, cuerpo: { error: 'sin_base' } });
  });

  it('la huella publicada cierra igual aunque quede una DATABASE_URL', () => {
    const env = { NODE_ENV: 'production', DATABASE_URL: 'postgres://vieja', UTOPIA_HUELLA_CLAVE: POR_HUELLA.huella };
    expect(hayBase(env)).toBe(false);
    expect(pedir('/api/chat', { env, metodo: 'POST' })).toMatchObject({ status: 401 });
    expect(pedir('/api/chat', { env, metodo: 'POST', pase: PASE_HUELLA })).toEqual({ tipo: 'pasar' });
    // La clave del servidor manda sobre la huella.
    expect(pedir('/api/chat', { env: { ...env, UTOPIA_CLAVE_ACCESO: 'otra-clave-del-servidor' }, metodo: 'POST', pase: PASE_HUELLA }))
      .toMatchObject({ status: 401 });
  });

  it('las cuentas llevan a la clave y las tareas programadas se dan por hechas', () => {
    expect(pedir('/login')).toEqual({ tipo: 'ir', a: '/acceso' });
    expect(pedir('/api/cron/plazos')).toMatchObject({ status: 200 });
  });

  it('con la clave sin configurar no entra nadie', () => {
    const env = { NODE_ENV: 'production' };
    expect(pedir('/workspace', { env, pase })).toMatchObject({ tipo: 'ir' });
    expect(pedir('/api/chat', { env, pase, metodo: 'POST' })).toMatchObject({ status: 401 });
  });
});
