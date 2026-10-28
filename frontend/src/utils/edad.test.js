import { describe, it, expect } from 'vitest';
import { parsearISO, aISO, hoyISO, edadDesde, textoEdad } from './edad.js';

describe('parsearISO', () => {
  it('parte una fecha ISO en sus tres números', () => {
    const p = parsearISO('2023-04-18');
    expect(p.anio).toBe(2023);
    expect(p.mes).toBe(4);
    expect(p.dia).toBe(18);
  });

  // La trampa que esta función existe para resolver: el Date se construye
  // en hora LOCAL. new Date('2023-04-18') es medianoche UTC, que en
  // Colombia (-05:00) es el 17 a las 19:00.
  it('construye el Date en hora local, no en UTC', () => {
    const p = parsearISO('2023-04-18');
    expect(p.fecha.getFullYear()).toBe(2023);
    expect(p.fecha.getMonth()).toBe(3);
    expect(p.fecha.getDate()).toBe(18);
  });

  // El check de la 011 verifica la FORMA, no que la fecha exista.
  it('rechaza una fecha que no existe', () => {
    expect(parsearISO('2026-02-31')).toBeNull();
  });

  it('rechaza lo que no es ISO', () => {
    expect(parsearISO('18/04/2023')).toBeNull();
    expect(parsearISO('2023-4-8')).toBeNull();
    expect(parsearISO('')).toBeNull();
    expect(parsearISO(null)).toBeNull();
    expect(parsearISO(undefined)).toBeNull();
  });

  it('acepta el 29 de febrero de un año bisiesto', () => {
    expect(parsearISO('2024-02-29').dia).toBe(29);
  });

  it('rechaza el 29 de febrero de un año no bisiesto', () => {
    expect(parsearISO('2023-02-29')).toBeNull();
  });
});

describe('aISO', () => {
  it('rellena mes y día con cero', () => {
    expect(aISO(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  // Ida y vuelta: es la propiedad de la que depende todo cumples.js.
  it('es la inversa de parsearISO', () => {
    expect(aISO(parsearISO('2026-12-31').fecha)).toBe('2026-12-31');
  });

  // Lo que toISOString haría mal: a las 20:00 en Colombia ya devuelve
  // la fecha de mañana.
  it('no corre la fecha con la hora del día', () => {
    expect(aISO(new Date(2026, 9, 28, 23, 59))).toBe('2026-10-28');
    expect(aISO(new Date(2026, 9, 28, 0, 1))).toBe('2026-10-28');
  });
});

describe('hoyISO', () => {
  it('toma el Date que se le pasa', () => {
    expect(hoyISO(new Date(2026, 9, 28, 22, 0))).toBe('2026-10-28');
  });

  it('sin argumento devuelve algo con forma ISO', () => {
    expect(hoyISO()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

// Estos tres no son nuevos comportamientos: son la red que permite
// extraer parsearISO sin cambiar lo que edadDesde ya hacía.
describe('edadDesde (no cambia)', () => {
  it('calcula años y meses', () => {
    expect(edadDesde('2023-04-18', new Date(2026, 5, 20))).toEqual({ anios: 3, meses: 2 });
  });

  it('devuelve null para un nacimiento futuro', () => {
    expect(edadDesde('2027-01-01', new Date(2026, 5, 20))).toBeNull();
  });

  it('devuelve null para una fecha imposible', () => {
    expect(edadDesde('2026-02-31', new Date(2026, 5, 20))).toBeNull();
  });

  it('cuenta cero años el mismo día del nacimiento', () => {
    expect(edadDesde('2026-06-20', new Date(2026, 5, 20))).toEqual({ anios: 0, meses: 0 });
  });

  it('textoEdad pone el singular de año', () => {
    expect(textoEdad({ anios: 1, meses: 0 })).toBe('1 año');
    expect(textoEdad({ anios: 2, meses: 1 })).toBe('2 años, 1 mes');
    expect(textoEdad(null)).toBe('');
  });
});
