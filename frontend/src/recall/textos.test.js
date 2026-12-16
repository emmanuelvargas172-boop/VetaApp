import { describe, it, expect } from 'vitest';
import { VARIABLES, EJEMPLO, msgCumple, validarPlantilla, previewCumple } from './textos.js';

const BASE = { mascota: 'Noah', dueno: 'Ángela', edad: 3, dias: 0 };

describe('msgCumple · plantilla por defecto', () => {
  // Los dos textos del spec, al carácter. Se comparan completos y no por
  // pedazos: es lo único que lee el cliente de la clínica.
  it('con beneficio dice el beneficio', () => {
    expect(msgCumple({ ...BASE, promo: '20% en la tienda toda la semana' })).toBe(
      'Hola Ángela, ¡hoy Noah cumple 3 años! 🎉 Para celebrarlo le tenemos ' +
      '20% en la tienda toda la semana. Los esperamos. 🐾'
    );
  });

  // SIN BENEFICIO SE CAE LA FRASE ENTERA. Lo que esto evita es un
  // "le tenemos ." colgando, que es el mensaje que delata que lo armó una
  // máquina con un campo vacío.
  it('sin beneficio cambia la frase, no la deja colgando', () => {
    expect(msgCumple({ ...BASE, promo: '' })).toBe(
      'Hola Ángela, ¡hoy Noah cumple 3 años! 🎉 De parte de todo el equipo, ' +
      'un abrazo para los dos. 🐾'
    );
  });

  it('un beneficio de solo espacios cuenta como vacío', () => {
    expect(msgCumple({ ...BASE, promo: '   ' })).toContain('un abrazo para los dos');
  });

  it('sin el campo promo se comporta como sin beneficio', () => {
    expect(msgCumple(BASE)).toContain('un abrazo para los dos');
  });
});

describe('msgCumple · el tiempo verbal', () => {
  // LA COLA DE 3 DÍAS. "¡Hoy Noah cumple 3 años!" mandado dos días después
  // es un mensaje que el dueño sabe que está mal.
  it('dias 0 dice "hoy cumple"', () => {
    expect(msgCumple({ ...BASE, dias: 0 })).toContain('¡hoy Noah cumple 3 años!');
  });

  it('dias 1 dice "cumplió", en pasado', () => {
    expect(msgCumple({ ...BASE, dias: 1 })).toContain('¡Noah cumplió 3 años!');
  });

  it('dias 3 también dice "cumplió"', () => {
    expect(msgCumple({ ...BASE, dias: 3 })).toContain('cumplió');
  });

  // No se escribe "cumplió hace 2 días": el dueño no necesita que le
  // recuerden que el saludo llegó tarde.
  it('nunca dice cuántos días pasaron', () => {
    expect(msgCumple({ ...BASE, dias: 2 })).not.toContain('días');
    expect(msgCumple({ ...BASE, dias: 2 })).not.toContain('hace');
  });

  it('sin dias se asume el día exacto', () => {
    expect(msgCumple({ mascota: 'Noah', dueno: 'Ángela', edad: 3 })).toContain('hoy Noah cumple');
  });
});

describe('msgCumple · singular y plural', () => {
  it('1 año va en singular', () => {
    expect(msgCumple({ ...BASE, edad: 1 })).toContain('cumple 1 año!');
  });

  it('2 años va en plural', () => {
    expect(msgCumple({ ...BASE, edad: 2 })).toContain('cumple 2 años!');
  });
});

describe('msgCumple · plantilla propia', () => {
  it('la plantilla propia reemplaza el mensaje entero', () => {
    const r = msgCumple({
      ...BASE,
      promo: '20% en la tienda',
      clinica: 'Veterinaria Patitas',
      plantilla: '{mascota} cumple {edad} hoy. {promo}. — {clinica}',
    });
    expect(r).toBe('Noah cumple 3 años hoy. 20% en la tienda. — Veterinaria Patitas');
  });

  it('interpola las cinco variables', () => {
    const r = msgCumple({
      ...BASE, promo: 'P', clinica: 'C',
      plantilla: '{mascota}|{dueno}|{edad}|{promo}|{clinica}',
    });
    expect(r).toBe('Noah|Ángela|3 años|P|C');
  });

  // Una plantilla de solo espacios no es una plantilla: cae en la de por
  // defecto. Es el camino de vuelta sin tener que borrar el campo
  // carácter por carácter.
  it('una plantilla en blanco cae en la de por defecto', () => {
    expect(msgCumple({ ...BASE, plantilla: '   ' })).toContain('Hola Ángela');
  });

  it('una variable desconocida se deja cruda y no se borra', () => {
    expect(msgCumple({ ...BASE, plantilla: 'Hola {inventada}' })).toBe('Hola {inventada}');
  });
});

describe('msgCumple · campos faltantes', () => {
  // Sin nombre del dueño el saludo arranca con el festejo, en mayúscula.
  // "Hola , ¡hoy..." es el error que delata el campo vacío.
  it('sin dueño no deja "Hola ," colgando', () => {
    const r = msgCumple({ mascota: 'Noah', dueno: '', edad: 3, dias: 0 });
    expect(r).not.toContain('Hola ,');
    expect(r).toBe('¡Hoy Noah cumple 3 años! 🎉 De parte de todo el equipo, un abrazo para los dos. 🐾');
  });

  // Mayúscula sin tocar el placeholder: si se capitalizara la plantilla
  // cruda, '{mascota}' se volvería '{Mascota}' y la variable dejaría de
  // interpolarse.
  it('sin dueño y en pasado no rompe la variable de la mascota', () => {
    expect(msgCumple({ mascota: 'Noah', dueno: '', edad: 3, dias: 2 })).toContain('¡Noah cumplió 3 años!');
  });

  it('sin nombre de mascota no deja un hueco', () => {
    expect(msgCumple({ mascota: '', dueno: 'Ángela', edad: 3 })).toContain('tu mascota');
  });

  it('sin edad no escribe "null años"', () => {
    const r = msgCumple({ mascota: 'Noah', dueno: 'Ángela', edad: null });
    expect(r).not.toContain('null');
    expect(r).not.toContain('undefined');
  });

  it('sin argumentos no revienta', () => {
    expect(typeof msgCumple()).toBe('string');
  });
});

describe('validarPlantilla', () => {
  it('acepta una plantilla con variables conocidas', () => {
    expect(validarPlantilla('Hola {dueno}, {mascota} cumple {edad}')).toEqual({ ok: true, desconocidas: [] });
  });

  it('acepta una plantilla sin ninguna variable', () => {
    expect(validarPlantilla('Feliz cumpleaños')).toEqual({ ok: true, desconocidas: [] });
  });

  it('acepta el texto vacío', () => {
    expect(validarPlantilla('').ok).toBe(true);
    expect(validarPlantilla(null).ok).toBe(true);
  });

  // El riesgo que la plantilla libre trae: mandarle a un cliente
  // "Hola {nombre}". El validador es lo que compra esa libertad.
  it('reporta una variable inventada', () => {
    expect(validarPlantilla('Hola {nombre}')).toEqual({ ok: false, desconocidas: ['nombre'] });
  });

  it('no repite la misma variable inventada dos veces', () => {
    expect(validarPlantilla('{x} y {x} y {y}').desconocidas).toEqual(['x', 'y']);
  });

  it('las cinco de VARIABLES pasan todas', () => {
    expect(validarPlantilla(VARIABLES.map((v) => `{${v}}`).join(' ')).ok).toBe(true);
  });
});

describe('previewCumple', () => {
  it('arma el mensaje con los datos de ejemplo', () => {
    expect(previewCumple('20% en la tienda toda la semana', '')).toBe(
      'Hola Ángela, ¡hoy Noah cumple 3 años! 🎉 Para celebrarlo le tenemos ' +
      '20% en la tienda toda la semana. Los esperamos. 🐾'
    );
  });

  it('respeta la plantilla propia', () => {
    expect(previewCumple('', 'Feliz cumple {mascota}')).toBe('Feliz cumple Noah');
  });

  it('el ejemplo es el día exacto, que es el caso normal', () => {
    expect(EJEMPLO.dias).toBe(0);
    expect(previewCumple('', '')).toContain('hoy Noah cumple');
  });
});

describe('VARIABLES', () => {
  it('son las cinco del spec, en orden', () => {
    expect(VARIABLES).toEqual(['mascota', 'dueno', 'edad', 'promo', 'clinica']);
  });

  // Una sola lista alimenta al validador y al texto de ayuda de Ajustes:
  // así la ayuda no puede mentir sobre lo que el validador acepta.
  it('está congelada', () => {
    expect(Object.isFrozen(VARIABLES)).toBe(true);
  });

  // Toda variable de la lista tiene que servir de verdad en una
  // plantilla. Una que se liste y no interpole es peor que no listarla.
  it('cada una interpola algo distinto de sí misma', () => {
    for (const v of VARIABLES) {
      const r = msgCumple({ ...BASE, promo: 'P', clinica: 'C', plantilla: `{${v}}` });
      expect(r).not.toBe(`{${v}}`);
    }
  });
});

// ─── Hallazgo 1: promo vacía en plantilla propia deja doble espacio ───────────
describe('msgCumple · limpieza de espacios en plantilla propia', () => {
  // El caso exacto del reporte: {promo} vacía deja "te ofrecemos  hoy" con
  // doble espacio. La salida tiene que colapsar la corrida a un solo espacio.
  it('promo vacía en plantilla propia no deja doble espacio', () => {
    const r = msgCumple({
      ...BASE,
      promo: '',
      plantilla: 'Hola {mascota} te ofrecemos {promo} hoy',
    });
    expect(r).toBe('Hola Noah te ofrecemos hoy');
  });

  // La limpieza solo actúa sobre espacios horizontales. Los saltos de línea
  // intencionales de un mensaje de WhatsApp de varias líneas tienen que sobrevivir.
  it('los saltos de línea intencionales no se colapsan', () => {
    const r = msgCumple({
      ...BASE,
      promo: '',
      plantilla: 'Hola {mascota}\n{promo}Saludos de {clinica}',
      clinica: 'Patitas',
    });
    // La línea del medio queda vacía pero el salto de línea sigue ahí.
    expect(r).toContain('\n');
    expect(r).toBe('Hola Noah\nSaludos de Patitas');
  });

  // La corrida de espacios puede ocurrir en cualquier posición. Al final de
  // una línea también tiene que limpiarse.
  it('espacios al final de línea se eliminan', () => {
    const r = msgCumple({
      ...BASE,
      promo: '',
      plantilla: 'Cumple {mascota} {promo}\nFeliz día',
    });
    expect(r).toBe('Cumple Noah\nFeliz día');
  });

  // Verificación explícita: los dos textos por defecto son copy aprobado y no
  // pueden cambiar ni un carácter. La limpieza tiene que ser un no-op sobre ellos.
  it('el texto por defecto con promo sale idéntico al carácter', () => {
    expect(msgCumple({ ...BASE, promo: '20% en la tienda toda la semana' })).toBe(
      'Hola Ángela, ¡hoy Noah cumple 3 años! 🎉 Para celebrarlo le tenemos ' +
      '20% en la tienda toda la semana. Los esperamos. 🐾'
    );
  });

  it('el texto por defecto sin promo sale idéntico al carácter', () => {
    expect(msgCumple({ ...BASE, promo: '' })).toBe(
      'Hola Ángela, ¡hoy Noah cumple 3 años! 🎉 De parte de todo el equipo, ' +
      'un abrazo para los dos. 🐾'
    );
  });
});

// ─── Hallazgo 2: { mascota } con espacios adentro no se interpola ─────────────
describe('validarPlantilla · espacios adentro de las llaves', () => {
  // Con el regex \{\w+\} actual, "{ mascota }" no matchea. El validador dice
  // ok: true (ninguna variable desconocida hallada) y el interpolador lo deja
  // crudo — el dueño recibe el placeholder en el mensaje de WhatsApp.
  it('acepta { mascota } con espacios adentro', () => {
    expect(validarPlantilla('Hola { dueno }, { mascota } cumple { edad }')).toEqual({
      ok: true,
      desconocidas: [],
    });
  });

  it('reporta { inventada } con espacios como desconocida', () => {
    expect(validarPlantilla('Hola { nombre }')).toEqual({
      ok: false,
      desconocidas: ['nombre'],
    });
  });
});

describe('msgCumple · espacios adentro de las llaves', () => {
  it('interpola { mascota } con espacios como si fuera {mascota}', () => {
    const r = msgCumple({
      ...BASE,
      promo: 'P',
      clinica: 'C',
      plantilla: 'Hola { mascota }, { dueno }. { promo } — { clinica }',
    });
    expect(r).toBe('Hola Noah, Ángela. P — C');
  });

  // El caso que delata el defecto: la veterinaria escribe { mascota } con
  // espacios, validarPlantilla dice ok, guarda, y el mensaje sale con el
  // placeholder crudo. Después del arreglo tiene que interpolarse.
  it('{ mascota } en plantilla no llega crudo al WhatsApp', () => {
    const r = msgCumple({ ...BASE, plantilla: 'Feliz cumple { mascota }' });
    expect(r).not.toContain('{ mascota }');
    expect(r).toContain('Noah');
  });
});

// ─── Revisión final · hallazgo 1: variables con ñ, tilde o guion ──────────────
// `\w` no incluye ñ, tildes ni guion: el validador no las veía y la variable
// salía cruda en el WhatsApp del cliente.
describe('validarPlantilla · caracteres que \\w no cubre', () => {
  it('reporta {dueño} (con ñ) como desconocida', () => {
    expect(validarPlantilla('Hola {dueño}')).toEqual({ ok: false, desconocidas: ['dueño'] });
  });

  it('reporta {mascota-nombre} (con guion) como desconocida', () => {
    expect(validarPlantilla('{mascota-nombre}')).toEqual({ ok: false, desconocidas: ['mascota-nombre'] });
  });

  it('reporta una variable con tilde ({clínica}) como desconocida', () => {
    expect(validarPlantilla('Desde {clínica}')).toEqual({ ok: false, desconocidas: ['clínica'] });
  });

  it('reporta {dos palabras} entera como desconocida', () => {
    expect(validarPlantilla('Hola { dos palabras }')).toEqual({ ok: false, desconocidas: ['dos palabras'] });
  });

  it('no confunde llaves vacías con una variable', () => {
    expect(validarPlantilla('a {} b { } c')).toEqual({ ok: true, desconocidas: [] });
  });
});

describe('msgCumple · la variable desconocida sigue cruda', () => {
  it('{dueño} con ñ queda cruda en la salida, no se borra', () => {
    const r = msgCumple({ ...BASE, plantilla: 'Hola {dueño}, feliz cumple {mascota}' });
    expect(r).toBe('Hola {dueño}, feliz cumple Noah');
  });

  it('{mascota-nombre} queda cruda y {dos palabras} también', () => {
    expect(msgCumple({ ...BASE, plantilla: '{mascota-nombre}' })).toBe('{mascota-nombre}');
    expect(msgCumple({ ...BASE, plantilla: 'x { dos palabras } y' })).toBe('x { dos palabras } y');
  });
});
