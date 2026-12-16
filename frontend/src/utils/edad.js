// Edad calculada a partir de la fecha de nacimiento (migración 011).
//
// Por qué existe: `mascotas.edad_anios` / `edad_meses` guardan la edad del
// día en que alguien la escribió, y nada registra cuál fue ese día. Un año
// después están mal y no hay forma de saber cuáles. Con la fecha de
// nacimiento la edad se deriva y nunca se desactualiza.
//
// Las dos columnas de edad siguen existiendo: hay mascotas viejas que solo
// tienen la edad escrita a mano y nunca van a tener fecha de nacimiento.
// La fecha, cuando está, es la que manda.

// '2023-04-18' → { anio: 2023, mes: 4, dia: 18, fecha: Date }, o null.
//
// Las dos trampas de fecha de este proyecto viven acá, en un solo lugar,
// porque las resuelven todos los que leen una fecha de la base:
//
//  · El Date se construye en HORA LOCAL (`new Date(a, m - 1, d)`) y no
//    desde la cadena. `new Date('2021-06-01')` se interpreta como UTC y
//    en Colombia retrocede al 31 de mayo.
//
//  · Se rechaza la fecha que no existe. El check de la 011 solo verifica
//    la forma: '2026-02-31' pasa el regex y Postgres lo guarda como
//    texto, pero el Date se desborda a marzo. La comparación de los tres
//    campos contra lo pedido es lo que lo atrapa.
//
// `mes` va de 1 a 12, no de 0 a 11: los meses de JavaScript son la fuente
// de la mitad de los errores de fecha, y este objeto se lee en otros
// archivos.
export function parsearISO(fechaISO) {
  const s = String(fechaISO || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;

  const [a, m, d] = s.split('-').map(Number);
  const fecha = new Date(a, m - 1, d);
  if (fecha.getFullYear() !== a || fecha.getMonth() !== m - 1 || fecha.getDate() !== d) return null;

  return { anio: a, mes: m, dia: d, fecha };
}

// Date → 'YYYY-MM-DD', en hora local.
//
// A mano y NO con `toISOString().slice(0, 10)`, que convierte a UTC: en
// Colombia, de 7 de la noche en adelante, toISOString ya devuelve la fecha
// de mañana. `axios.js` arrastra ese bug en su helper `iso`; acá no se
// repite, y por eso `recall/cumples.js` usa esta función y no esa.
export function aISO(fecha) {
  const m = String(fecha.getMonth() + 1).padStart(2, '0');
  const d = String(fecha.getDate()).padStart(2, '0');
  return `${fecha.getFullYear()}-${m}-${d}`;
}

// El día de hoy en hora local. `hoy` entra por parámetro para poder
// probarlo sin depender del reloj, igual que en `edadDesde`.
export const hoyISO = (hoy = new Date()) => aISO(hoy);

// null cuando no hay con qué calcular, para que la UI pueda mostrar lo que
// haya escrito a mano en vez de un "0 años" que parece un dato.
//
// `hoy` entra por parámetro para poder probarlo sin depender del reloj.
export function edadDesde(fechaISO, hoy = new Date()) {
  const p = parsearISO(fechaISO);
  if (!p) return null;
  const { anio: a, mes: m, dia: d, fecha: nac } = p;

  const ref = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  if (nac > ref) return null; // nacimiento en el futuro: es un error de digitación

  let anios = ref.getFullYear() - a;
  let meses = ref.getMonth() - (m - 1);
  // Todavía no se cumple el mes: el día del mes de referencia es anterior.
  if (ref.getDate() < d) meses -= 1;
  if (meses < 0) { anios -= 1; meses += 12; }

  return { anios, meses };
}

// Texto para mostrar. Se escribe completo ("3 años, 2 meses") y no
// abreviado ("3a 2m") porque donde se usa es un campo de formulario en
// modo lectura, no una celda de tabla apretada.
export function textoEdad(edad) {
  if (!edad) return '';
  const { anios, meses } = edad;
  if (anios === 0 && meses === 0) return 'Recién nacida';
  const partes = [];
  if (anios) partes.push(`${anios} año${anios !== 1 ? 's' : ''}`);
  if (meses) partes.push(`${meses} mes${meses !== 1 ? 'es' : ''}`);
  return partes.join(', ');
}
