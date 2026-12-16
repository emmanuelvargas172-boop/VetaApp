import { describe, it, expect } from 'vitest';
import {
  DIAS_COLA, cumplesPorSaludar, fechaDelCumple, periodoDe, diasDesdeCumple,
  edadQueCumple, sufijosVentana, traducirErrorAviso,
} from './cumples.js';

describe('fechaDelCumple', () => {
  it('devuelve el cumpleaños de este año cuando es hoy', () => {
    expect(fechaDelCumple('2023-10-28', '2026-10-28')).toBe('2026-10-28');
  });

  it('devuelve el cumpleaños cuando cayó dentro de la cola', () => {
    expect(fechaDelCumple('2023-10-28', '2026-10-29')).toBe('2026-10-28');
    expect(fechaDelCumple('2023-10-28', '2026-10-31')).toBe('2026-10-28');
  });

  it('devuelve null al cuarto día', () => {
    expect(fechaDelCumple('2023-10-28', '2026-11-01')).toBeNull();
  });

  it('devuelve null cuando el cumpleaños todavía no llegó', () => {
    expect(fechaDelCumple('2023-10-28', '2026-10-27')).toBeNull();
    expect(fechaDelCumple('2023-12-31', '2026-06-15')).toBeNull();
  });

  // LA REGLA DEL 29 DE FEBRERO. Una mascota nacida el 29/02 no cumple
  // años tres de cada cuatro. Se saluda el 1 de marzo.
  it('celebra el 29 de febrero el 1 de marzo en año no bisiesto', () => {
    expect(fechaDelCumple('2024-02-29', '2027-03-01')).toBe('2027-03-01');
  });

  it('celebra el 29 de febrero en su día cuando el año es bisiesto', () => {
    expect(fechaDelCumple('2020-02-29', '2024-02-29')).toBe('2024-02-29');
  });

  it('no celebra el 29 de febrero el 28 en año no bisiesto', () => {
    expect(fechaDelCumple('2024-02-29', '2027-02-28')).toBeNull();
  });

  // CRUCE DE AÑO. El 2 de enero sigue vivo el cumpleaños del 31 de
  // diciembre, y el año que devuelve es el del CUMPLEAÑOS.
  it('alcanza el cumpleaños del año anterior a través de la cola', () => {
    expect(fechaDelCumple('2020-12-31', '2027-01-02')).toBe('2026-12-31');
  });

  // EDAD 0 NO ES CUMPLEAÑOS. Un cachorro registrado el día que nació no
  // dispara un "cumple 0 años".
  it('devuelve null el día del nacimiento', () => {
    expect(fechaDelCumple('2026-10-28', '2026-10-28')).toBeNull();
  });

  it('devuelve null para una mascota nacida este año', () => {
    expect(fechaDelCumple('2026-03-10', '2026-03-10')).toBeNull();
    expect(fechaDelCumple('2026-03-10', '2026-03-12')).toBeNull();
  });

  it('devuelve null para un nacimiento futuro', () => {
    expect(fechaDelCumple('2030-10-28', '2026-10-28')).toBeNull();
  });

  it('devuelve null sin fecha de nacimiento', () => {
    expect(fechaDelCumple(null, '2026-10-28')).toBeNull();
    expect(fechaDelCumple('', '2026-10-28')).toBeNull();
    expect(fechaDelCumple('2026-02-31', '2026-10-28')).toBeNull();
  });

  it('devuelve null si el hoy que se le pasa no es ISO', () => {
    expect(fechaDelCumple('2023-10-28', 'hoy')).toBeNull();
  });
});

describe('periodoDe', () => {
  it('devuelve el año como texto', () => {
    expect(periodoDe('2026-10-28')).toBe('2026');
  });

  // EL CASO QUE EL ÍNDICE ÚNICO EXISTE PARA CUBRIR. Si acá saliera
  // '2027', la misma mascota se podría saludar otra vez en diciembre.
  it('un cumpleaños del 31/12/2026 saludado el 02/01/2027 es periodo 2026', () => {
    const cumple = fechaDelCumple('2020-12-31', '2027-01-02');
    expect(periodoDe(cumple)).toBe('2026');
  });

  it('devuelve null para lo que no es una fecha', () => {
    expect(periodoDe(null)).toBeNull();
    expect(periodoDe('')).toBeNull();
  });
});

describe('diasDesdeCumple', () => {
  it('cuenta 0 el día exacto', () => {
    expect(diasDesdeCumple('2023-10-28', '2026-10-28')).toBe(0);
  });

  it('cuenta 1, 2 y 3 en la cola', () => {
    expect(diasDesdeCumple('2023-10-28', '2026-10-29')).toBe(1);
    expect(diasDesdeCumple('2023-10-28', '2026-10-30')).toBe(2);
    expect(diasDesdeCumple('2023-10-28', '2026-10-31')).toBe(3);
  });

  it('devuelve null al cuarto día', () => {
    expect(diasDesdeCumple('2023-10-28', '2026-11-01')).toBeNull();
  });

  it('devuelve null para un cumpleaños que todavía no llegó', () => {
    expect(diasDesdeCumple('2023-10-28', '2026-10-27')).toBeNull();
  });

  it('cuenta bien cruzando el año', () => {
    expect(diasDesdeCumple('2020-12-31', '2027-01-02')).toBe(2);
  });

  // Con horario de verano un cálculo por milisegundos puede dar 2.95 días.
  // Colombia no tiene DST, pero el navegador de una clínica puede estar en
  // otra zona y un Math.floor acá borraría un día de la cola.
  it('no se cae por una hora de más o de menos', () => {
    expect(diasDesdeCumple('2023-03-10', '2026-03-13')).toBe(3);
  });
});

describe('edadQueCumple', () => {
  it('devuelve los años que cumple', () => {
    expect(edadQueCumple('2023-10-28', '2026-10-28')).toBe(3);
  });

  it('devuelve 1 en el primer cumpleaños', () => {
    expect(edadQueCumple('2025-10-28', '2026-10-28')).toBe(1);
  });

  it('cuenta contra el año del cumpleaños, no contra el de hoy', () => {
    expect(edadQueCumple('2020-12-31', '2027-01-02')).toBe(6);
  });

  it('devuelve null cuando no hay cumpleaños en la ventana', () => {
    expect(edadQueCumple('2023-10-28', '2026-06-01')).toBeNull();
    expect(edadQueCumple('2026-10-28', '2026-10-28')).toBeNull();
  });
});

describe('sufijosVentana', () => {
  it('devuelve hoy y los tres días anteriores, en MM-DD', () => {
    expect(sufijosVentana('2026-10-28')).toEqual(['10-28', '10-27', '10-26', '10-25']);
  });

  it('cruza el mes hacia atrás', () => {
    expect(sufijosVentana('2026-11-01')).toEqual(['11-01', '10-31', '10-30', '10-29']);
  });

  it('cruza el año hacia atrás', () => {
    expect(sufijosVentana('2027-01-02')).toEqual(['01-02', '01-01', '12-31', '12-30']);
  });

  // El quinto patrón: los nacidos el 29/02 nunca van a coincidir con
  // '03-01', así que el 1 de marzo de un año no bisiesto hay que pedir
  // los dos.
  it('agrega 02-29 el 1 de marzo de un año no bisiesto', () => {
    expect(sufijosVentana('2027-03-01')).toEqual(['03-01', '02-29', '02-28', '02-27', '02-26']);
  });

  it('no agrega 02-29 el 1 de marzo de un año bisiesto', () => {
    expect(sufijosVentana('2028-03-01')).toEqual(['03-01', '02-29', '02-28', '02-27']);
  });

  it('devuelve vacío si el hoy no es ISO', () => {
    expect(sufijosVentana('mañana')).toEqual([]);
  });

  it('devuelve DIAS_COLA + 1 sufijos en el caso normal', () => {
    expect(sufijosVentana('2026-06-15')).toHaveLength(DIAS_COLA + 1);
  });
});

describe('traducirErrorAviso', () => {
  it('traduce el choque del índice anual', () => {
    const m = 'duplicate key value violates unique constraint "idx_avisos_cumple_anual"';
    expect(traducirErrorAviso(m)).toContain('ya se le saludó');
  });

  it('traduce un tipo de aviso que la base no conoce', () => {
    expect(traducirErrorAviso('violates check constraint "avisos_tipo_check"')).toContain('tipo de aviso');
  });

  // Igual que traducirErrorSql en archivos/limites.js: lo que no se
  // conoce sale crudo. Un error nuevo tapado detrás de "algo salió mal"
  // es un error que nadie va a encontrar.
  it('devuelve null ante un error que no conoce', () => {
    expect(traducirErrorAviso('column "foo" does not exist')).toBeNull();
    expect(traducirErrorAviso('')).toBeNull();
    expect(traducirErrorAviso(null)).toBeNull();
  });
});

describe('cumplesPorSaludar', () => {
  const item = (dias_desde, saludado_at = null) => ({ dias_desde, saludado_at });

  it('cuenta los de hoy sin saludar', () => {
    expect(cumplesPorSaludar([item(0), item(0)])).toHaveLength(2);
  });

  it('descuenta a los de hoy que ya se saludaron', () => {
    expect(cumplesPorSaludar([item(0, '2026-10-28T15:00:00Z'), item(0)])).toHaveLength(1);
  });

  it('llega a cero cuando se saludó a todos', () => {
    expect(cumplesPorSaludar([item(0, 'x'), item(0, 'y')])).toEqual([]);
  });

  it('no cuenta la cola aunque no esté saludada', () => {
    expect(cumplesPorSaludar([item(1), item(3)])).toEqual([]);
  });

  it('tolera una lista ausente', () => {
    expect(cumplesPorSaludar(undefined)).toEqual([]);
  });
});
