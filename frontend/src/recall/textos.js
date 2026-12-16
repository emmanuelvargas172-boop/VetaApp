// ============================================================
// VetaApp · recall/textos.js
// El mensaje de cumpleaños que recibe el dueño.
//
// Separado de cumples.js porque son dos preguntas distintas: ese decide
// QUÉ CUMPLEAÑOS es hoy, este REDACTA. Y afuera del JSX por lo de siempre:
// sin jsdom, adentro del componente no se puede probar, y este texto sale
// a nombre de la clínica a un cliente que paga.
//
// `utils/whatsapp.js` es el hermano mayor de este archivo —ahí viven
// msgRecordatorioVacuna y msgRecordatorioCita—. El cumpleaños no va ahí
// por dos motivos: necesita una plantilla configurable por clínica, con
// validador y vista previa, y eso es bastante más que una función de una
// línea; y porque el motor de recall va a traer más tipos, que viven mejor
// juntos en `recall/` que mezclados con los helpers de WhatsApp.
// ============================================================

/**
 * Las cinco variables que se pueden escribir en `plantilla_cumple`.
 *
 * UNA SOLA LISTA, y de acá salen las dos cosas que tienen que coincidir:
 * lo que acepta `validarPlantilla` y lo que dice el texto de ayuda de
 * Ajustes. Mismo truco que `TIPOS` en `archivos/textos.js`: así la ayuda
 * no puede mentir sobre lo que el validador acepta.
 *
 * Congelada para que ninguna pantalla le agregue una por accidente y el
 * validador empiece a aceptar algo que nada interpola.
 *
 * Sin tildes y en minúscula: son llaves, no español. La etiqueta en
 * pantalla es otra cosa.
 */
export const VARIABLES = Object.freeze(['mascota', 'dueno', 'edad', 'promo', 'clinica']);

/**
 * Los datos de la vista previa de Ajustes.
 *
 * Nombres cortos y con tilde a propósito: 'Ángela' es lo que deja ver si
 * la codificación del mensaje se rompe en algún punto del camino a
 * WhatsApp. Y `dias: 0` porque la previa muestra el caso normal, que es el
 * día exacto.
 */
export const EJEMPLO = Object.freeze({ mascota: 'Noah', dueno: 'Ángela', edad: 3, dias: 0 });

// "3 años" / "1 año". El singular es el bug que ya se arregló una vez en
// `subtituloPaciente`, y se arregla de nuevo acá porque este texto lo lee
// el cliente de la clínica, no la veterinaria.
const textoAnios = (n) => `${n} año${n === 1 ? '' : 's'}`;

// Regex de variables: todo lo que esté escrito entre llaves, y NO solo lo
// que parezca un identificador. Dos defectos ya se corrigieron en esta
// línea y son el mismo: primero los espacios (`{ mascota }`), después los
// caracteres. `\w` no incluye la ñ, las tildes ni el guion, así que
// `{dueño}` —la forma en que un teclado en español escribe la variable
// `{dueno}— no matcheaba, `validarPlantilla` no la veía, Ajustes dejaba
// guardar e `interpolar` la mandaba cruda al cliente. El validador tiene
// que ver lo que se equivoca la gente, y lo que se equivoca la gente es,
// por definición, lo que no se parece a una variable válida.
//
// DECISIÓN SOBRE `{ dos palabras }`: SE CAPTURA entera ("dos palabras") y
// se reporta como desconocida. Con `[^}\s]+` esa llave no matchearía, el
// validador la dejaría pasar y saldría cruda en el WhatsApp. Se exigen
// llaves sin otras llaves adentro, y al menos un carácter visible: `{}` y
// `{ }` no son un intento de variable y no se reportan.
//
// Vive una sola vez acá para que `interpolar` y `validarPlantilla` nunca
// puedan divergir.
const VAR_RE = /\{\s*([^{}\s](?:[^{}]*[^{}\s])?)\s*\}/g;

// Reemplaza {llave} (o { llave }) por su valor. Lo que no reconoce lo deja
// CRUDO y no lo borra: una variable inventada tiene que verse.
// `validarPlantilla` impide que se guarde desde Ajustes, así que esto es la
// segunda red, y si algo llegó igual (una fila escrita por el SQL Editor)
// es mejor que se note.
function interpolar(texto, vals) {
  return String(texto).replace(VAR_RE, (crudo, llave) =>
    Object.prototype.hasOwnProperty.call(vals, llave) ? vals[llave] : crudo);
}

// Colapsa corridas de espacios/tabs horizontales en uno solo y elimina los
// que queden al final de cada línea. Solo `[ \t]`, NUNCA `\s`: los saltos
// de línea intencionales de un mensaje de WhatsApp de varias líneas tienen
// que sobrevivir. Hace trim() del resultado completo.
function limpiarEspacios(texto) {
  return texto
    .replace(/[ \t]{2,}/g, ' ')      // colapsa corridas horizontales
    .replace(/[ \t]+$/gm, '')        // borra trailing horizontal por línea
    .trim();
}

/**
 * La plantilla de por defecto, todavía con las variables sin reemplazar.
 *
 * Devuelve una plantilla y no el texto final para que haya UN SOLO
 * interpolador: el de la clínica y el de por defecto pasan por la misma
 * función, así que no pueden divergir en cómo tratan una variable.
 *
 * Dos decisiones viven acá:
 *
 *  · EL BENEFICIO VACÍO SE LLEVA LA FRASE ENTERA. No queda "le tenemos ."
 *    colgando. Una clínica sin promoción manda un saludo que se lee bien.
 *
 *  · `dias > 0` CAMBIA EL TIEMPO VERBAL. La cola de tres días significa
 *    que el mensaje puede salir dos días después, y "¡hoy Noah cumple 3
 *    años!" mandado un 15 por un cumpleaños del 13 es un mensaje que el
 *    dueño sabe que está mal. Lo que comunica es que la clínica no mira lo
 *    que manda. No se escribe "cumplió hace 2 días": el dueño no necesita
 *    que le recuerden que el saludo llegó tarde.
 */
function plantillaDefecto({ dueno, promo, dias }) {
  // Las dos formas se escriben enteras, en minúscula y en mayúscula, en
  // vez de capitalizar con charAt(0).toUpperCase(). Si se capitalizara la
  // plantilla cruda, '{mascota}' se volvería '{Mascota}' y la variable
  // dejaría de interpolarse: el dueño recibiría el nombre del placeholder.
  const festejo = dias === 0
    ? { minus: 'hoy {mascota} cumple {edad}', mayus: 'Hoy {mascota} cumple {edad}' }
    : { minus: '{mascota} cumplió {edad}',    mayus: '{mascota} cumplió {edad}' };

  const apertura = dueno
    ? `Hola {dueno}, ¡${festejo.minus}!`
    : `¡${festejo.mayus}!`;

  const cierre = promo
    ? 'Para celebrarlo le tenemos {promo}. Los esperamos.'
    : 'De parte de todo el equipo, un abrazo para los dos.';

  return `${apertura} 🎉 ${cierre} 🐾`;
}

/**
 * El mensaje de cumpleaños, listo para WhatsApp.
 *
 * Acá aterriza la mezcla que pidió el dueño —"una mezcla entre la 1 y la 2
 * dependiendo la veterinaria"—:
 *
 *  · `plantilla` vacía → la de por defecto, con `promo` interpolada. Es el
 *    camino de la clínica que no quiere pensar en esto.
 *  · `plantilla` con texto → GANA Y REEMPLAZA EL MENSAJE ENTERO. Es el
 *    camino de la que quiere su propia voz.
 *
 * Sin perilla ni bandera por clínica: EL CAMPO LLENO DECIDE. Se pasa de un
 * modo al otro borrando el campo, y no hay un tercer estado posible
 * ("plantilla escrita pero apagada") que después nadie entienda.
 *
 * @param mascota   nombre de la mascota.
 * @param dueno     nombre del dueño.
 * @param edad      NÚMERO de años que cumple. `null` lo omite.
 * @param dias      0 el día exacto, 1..3 en la cola.
 * @param promo     `configuracion.promo_cumple`.
 * @param clinica   `configuracion.clinica_nombre`.
 * @param plantilla `configuracion.plantilla_cumple`.
 */
export function msgCumple({
  mascota = '', dueno = '', edad = null, dias = 0,
  promo = '', clinica = '', plantilla = '',
} = {}) {
  const vals = {
    // "tu mascota" y no un hueco: una mascota sin nombre no debería
    // existir (la columna es NOT NULL), pero este texto sale a un cliente
    // y no es donde se quiere averiguar que la hipótesis era falsa.
    mascota: String(mascota || '').trim() || 'tu mascota',
    dueno:   String(dueno || '').trim(),
    edad:    edad == null ? '' : textoAnios(edad),
    promo:   String(promo || '').trim(),
    clinica: String(clinica || '').trim(),
  };

  // `.trim()` antes de decidir: un campo con un espacio quedó vacío de
  // hecho, y tratarlo como plantilla mandaría un mensaje en blanco.
  const propia = String(plantilla || '').trim();
  const texto = propia || plantillaDefecto({ dueno: vals.dueno, promo: vals.promo, dias });

  // limpiarEspacios colapsa los huecos que deja una {promo} vacía y elimina
  // el trailing por línea. Solo actúa sobre espacios horizontales: los saltos
  // de línea de una plantilla de varias líneas sobreviven intactos.
  return limpiarEspacios(interpolar(texto, vals));
}

/**
 * ¿Esta plantilla usa alguna variable que no existe?
 *
 * Existe por el riesgo que trae permitir la plantilla completa: mandarle a
 * un cliente `Hola {nombre}`. La vista previa más este validador son lo
 * que compra esa libertad. Variable desconocida → Ajustes la marca y no
 * deja guardar.
 *
 * @returns `{ ok, desconocidas }`. `desconocidas` va sin repetidos y en el
 *          orden en que aparecen, que es el orden en que la clínica las
 *          va a buscar en el texto.
 */
export function validarPlantilla(texto) {
  const halladas = [...String(texto || '').matchAll(VAR_RE)].map((m) => m[1]);
  const desconocidas = [...new Set(halladas.filter((v) => !VARIABLES.includes(v)))];
  return { ok: desconocidas.length === 0, desconocidas };
}

/**
 * El mensaje con datos de ejemplo, para la vista previa de Ajustes.
 *
 * No es adorno: es la única forma de que la clínica vea lo que va a
 * recibir su cliente ANTES de que lo reciba.
 */
export function previewCumple(promo, plantilla, clinica = '') {
  return msgCumple({ ...EJEMPLO, promo, plantilla, clinica });
}
