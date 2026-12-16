import { describe, it, expect, afterEach } from 'vitest';
import { AVISOS_CAMBIARON, avisarCambioDeAvisos } from './avisosEvento';

// Estos tests corren SIN jsdom, así que `window` no existe salvo donde se
// finge a propósito. Eso es justamente lo que hace probable al módulo: la
// rama sin navegador es el caso por defecto acá.
afterEach(() => { delete globalThis.window; });

describe('AVISOS_CAMBIARON', () => {
  it('lleva prefijo propio para no chocar con eventos de terceros', () => {
    expect(AVISOS_CAMBIARON).toBe('vetaapp:avisos-cambiaron');
  });
});

describe('avisarCambioDeAvisos', () => {
  it('no explota ni miente cuando no hay window', () => {
    expect(globalThis.window).toBeUndefined();
    expect(avisarCambioDeAvisos()).toBe(false);
  });

  it('despacha un solo evento con el tipo esperado', () => {
    const recibidos = [];
    globalThis.window = { dispatchEvent: (e) => { recibidos.push(e); return true; } };

    expect(avisarCambioDeAvisos()).toBe(true);
    expect(recibidos).toHaveLength(1);
    expect(recibidos[0].type).toBe('vetaapp:avisos-cambiaron');
  });

  it('despacha uno por llamada, sin acumular ni deduplicar', () => {
    let n = 0;
    globalThis.window = { dispatchEvent: () => { n += 1; return true; } };

    avisarCambioDeAvisos();
    avisarCambioDeAvisos();
    avisarCambioDeAvisos();
    expect(n).toBe(3);
  });

  it('devuelve false si el navegador no deja despachar, en vez de romper el saludo', () => {
    globalThis.window = { dispatchEvent: () => { throw new Error('bloqueado'); } };

    expect(() => avisarCambioDeAvisos()).not.toThrow();
    expect(avisarCambioDeAvisos()).toBe(false);
  });
});
