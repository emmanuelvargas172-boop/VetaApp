// ============================================================
// VetaApp · recall/cumples.js
// Qué cumpleaños se está celebrando hoy, y cuánto hace que pasó.
//
// Afuera de todo componente, igual que `archivos/limites.js`. En este
// proyecto no hay jsdom: `vitest` corre sin navegador y solo se pueden
// probar funciones puras exportadas. De ahí la regla que ya dejó escrita
// `SubirArchivo.jsx:12-14` —lo que no se pueda probar no puede decidir
// nada—, y acá se decide A QUIÉN se le escribe. Un error de un día en
// estas funciones manda un saludo de cumpleaños el día equivocado, que es
// peor que no mandarlo.
//
// Nada de este archivo habla con la base ni con React. `hoyISO` entra
// siempre por parámetro, nunca se lee el reloj adentro: un módulo que mira
// `new Date()` por su cuenta solo se puede probar un día del año.
// ============================================================

import { parsearISO, aISO } from '../utils/edad.js';

/**
 * Cuántos días después del cumpleaños se sigue pudiendo saludar.
 *
 * No cambia la decisión de la ventana que tomó el dueño —"solo el día
 * exacto"—: el badge del menú y la tarjeta del Dashboard cuentan nada más
 * los de `dias_desde === 0`. Esta cola existe para que un día ocupado no
 * borre el saludo hasta el año siguiente: la fila sigue listada, apagada,
 * rescatable.
 *
 * Tiene un gemelo en la ventana de la consulta: `sufijosVentana` devuelve
 * DIAS_COLA + 1 sufijos. Si se mueve este número se mueve la consulta sola.
 */
export const DIAS_COLA = 3;

const esBisiesto = (anio) => (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0;

/**
 * El día en que se celebra un mes/día en un año dado.
 *
 * Toda la regla del 29 de febrero vive en estas cuatro líneas: una mascota
 * nacida el 29/02 no cumple años tres de cada cuatro, y hay que elegir una
 * fecha. Se elige el 1 DE MARZO. Escribirlo acá es lo que evita que el
 * caso se descubra en 2027 en producción.
 */
function diaCelebrado(anio, mes, dia) {
  let m = mes, d = dia;
  if (mes === 2 && dia === 29 && !esBisiesto(anio)) { m = 3; d = 1; }
  return new Date(anio, m - 1, d);
}

// Diferencia en días entre dos Date de medianoche local.
//
// `Math.round` y no `Math.floor`: si el navegador de la clínica está en una
// zona con horario de verano, el salto de hora deja la resta en 2.958 días
// y un `floor` se comería un día entero de la cola. Los dos Date son
// medianoche, así que redondear nunca puede confundir dos días distintos.
const diasEntre = (a, b) => Math.round((b - a) / 86400000);

/**
 * El ISO del cumpleaños que se está celebrando, o `null`.
 *
 * Es la función de la que cuelga todo lo demás: resuelve el 29 de febrero,
 * resuelve el cruce de año de la cola, y le da a `periodoDe` el dato
 * correcto.
 *
 * Se prueban DOS años candidatos, el de hoy y el anterior, y no uno solo.
 * El anterior es lo que hace que el 2 de enero todavía alcance el
 * cumpleaños del 31 de diciembre.
 *
 * @param fecha_nacimiento ISO 'YYYY-MM-DD' de `mascotas.fecha_nacimiento`.
 * @param hoyISO           ISO del día de hoy, en hora local.
 */
export function fechaDelCumple(fecha_nacimiento, hoyISO) {
  const nac = parsearISO(fecha_nacimiento);
  const hoy = parsearISO(hoyISO);
  if (!nac || !hoy) return null;

  // Nacimiento en el futuro: error de digitación. El check de la 011
  // garantiza el formato o null, no que la fecha sea pasada.
  if (nac.fecha > hoy.fecha) return null;

  for (const anio of [hoy.anio, hoy.anio - 1]) {
    // EDAD 0 NO ES CUMPLEAÑOS. Si la mascota nació este mismo año, no
    // cumple años: nació. Sin esta línea, registrar un cachorro recién
    // nacido dispara un "cumple 0 años".
    if (anio <= nac.anio) continue;

    const celebrado = diaCelebrado(anio, nac.mes, nac.dia);
    const dias = diasEntre(celebrado, hoy.fecha);
    if (dias >= 0 && dias <= DIAS_COLA) return aISO(celebrado);
  }
  return null;
}

/**
 * El año del cumpleaños, como texto, para la columna `avisos.periodo`.
 *
 * Recibe la SALIDA de `fechaDelCumple` y no el día de hoy, y eso es el
 * punto entero de que exista: un cumpleaños del 31/12/2026 saludado el 2
 * de enero devuelve '2026'. Con '2027' —el año de hoy—, el índice único
 * `idx_avisos_cumple_anual` dejaría saludar a esa misma mascota otra vez
 * en diciembre de 2027, que es exactamente lo que el índice existe para
 * impedir.
 */
export function periodoDe(fechaCumpleISO) {
  const p = parsearISO(fechaCumpleISO);
  return p ? String(p.anio) : null;
}

/**
 * `0` el día exacto, `1`..`DIAS_COLA` en la cola, `null` fuera de la
 * ventana.
 *
 * El `0` es lo que cuentan el badge del menú y la tarjeta del Dashboard.
 */
export function diasDesdeCumple(fecha_nacimiento, hoyISO) {
  const cumple = fechaDelCumple(fecha_nacimiento, hoyISO);
  if (!cumple) return null;
  return diasEntre(parsearISO(cumple).fecha, parsearISO(hoyISO).fecha);
}

/**
 * EL CRITERIO ÚNICO de los contadores: cumpleaños de HOY que todavía no se
 * saludaron.
 *
 * Lo comparten el badge del menú, la tarjeta del Dashboard y el numerito
 * de la solapa Cumpleaños. Que sea UNA función es lo que impide que dos de
 * los tres discrepen: es el mismo motivo por el que `contarCumplesHoy` es
 * un solo helper en `api/axios.js`. Un contador que baja al saludar es uno
 * en el que la veterinaria confía; uno que no baja se aprende a ignorar.
 *
 * Recibe items YA cruzados con `avisos` (`saludado_at` relleno): sobre una
 * lista sin cruzar `saludado_at` es siempre null y esto contaría de más.
 * La LISTA no usa esto: sigue mostrando a los saludados con su etiqueta.
 * La cola (`dias_desde > 0`) tampoco cuenta, por lo que dice `DIAS_COLA`.
 */
export function cumplesPorSaludar(items) {
  return (items || []).filter((i) => i.dias_desde === 0 && !i.saludado_at);
}

/**
 * Cuántos años cumple, o `null` si no hay cumpleaños en la ventana.
 *
 * Se resta contra el año DEL CUMPLEAÑOS y no contra el de hoy, por lo
 * mismo que `periodoDe`: el 2 de enero, un cumpleaños del 31 de diciembre
 * cumplió los años de 2026, no los de 2027.
 */
export function edadQueCumple(fecha_nacimiento, hoyISO) {
  const cumple = fechaDelCumple(fecha_nacimiento, hoyISO);
  if (!cumple) return null;
  return parsearISO(cumple).anio - parsearISO(fecha_nacimiento).anio;
}

/**
 * Los sufijos `MM-DD` de la ventana: hoy y los `DIAS_COLA` anteriores.
 *
 * Sin año y SIN COMODÍN. La consulta se arma en `api/axios.js`, que es el
 * único que sabe en qué dialecto hay que pedirlo (PostgREST traduce `*` a
 * `%`, no se escribe `%` a mano). Acá vive la regla, allá la sintaxis:
 * así esta función se puede probar comparando arreglos de texto.
 *
 * EL QUINTO SUFIJO. El 1 de marzo de un año no bisiesto se agrega
 * `'02-29'`, porque los nacidos el 29 de febrero se celebran ese día y su
 * `fecha_nacimiento` nunca va a terminar en `-03-01`. Sin esta línea, una
 * mascota bisiesta no aparece nunca en los años no bisiestos — tres de
 * cada cuatro.
 */
export function sufijosVentana(hoyISO) {
  const hoy = parsearISO(hoyISO);
  if (!hoy) return [];

  const sufijos = [];
  for (let i = 0; i <= DIAS_COLA; i++) {
    // Restar en el constructor y no con setDate: `new Date(2027, 0, -1)`
    // ya normaliza hacia el año anterior.
    const d = new Date(hoy.anio, hoy.mes - 1, hoy.dia - i);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    sufijos.push(`${mm}-${dd}`);
    if (mm === '03' && dd === '01' && !esBisiesto(d.getFullYear())) sufijos.push('02-29');
  }
  return sufijos;
}

/**
 * El error de Postgres, dicho en castellano.
 *
 * Devuelve `null` —no una frase genérica— para lo que no conoce, igual que
 * `traducirErrorSql` en `archivos/limites.js`: así el llamador muestra el
 * mensaje crudo. Un error nuevo tapado detrás de "algo salió mal" es un
 * error que nadie va a encontrar.
 *
 * Las dos cadenas que busca son NOMBRES de objetos de la migración 017. Si
 * allá se renombran, acá deja de traducirse y la clínica ve el texto de
 * Postgres en inglés. Están anotadas en la propia migración.
 */
export function traducirErrorAviso(mensaje) {
  const m = mensaje || '';
  if (m.includes('idx_avisos_cumple_anual')) {
    return 'A esta mascota ya se le saludó el cumpleaños este año. ' +
           'El saludo es uno por mascota por año.';
  }
  if (m.includes('avisos_tipo_check')) {
    return 'Ese tipo de aviso no existe en la base. Recargá la página; ' +
           'si sigue pasando, avisanos.';
  }
  return null;
}
