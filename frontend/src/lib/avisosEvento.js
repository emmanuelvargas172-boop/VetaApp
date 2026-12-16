// Aviso de que los contadores de recordatorios quedaron viejos.
//
// POR QUÉ EXISTE. El badge del menú (`Sidebar`) se refresca por reloj —cada
// 5 minutos— y al volver a la pestaña del navegador. Para vacunas alcanza:
// una dosis que vence dentro de 20 días no cambia de un segundo al otro.
// Para un saludo de cumpleaños no: la veterinaria aprieta Saludar, ve bajar
// la tarjeta del Dashboard y el numerito de la solapa en el mismo clic, y
// el badge del menú se queda con el número de antes hasta cinco minutos.
// Tres números a la vista, uno distinto, sin nada que lo explique.
//
// `Sidebar` y `SolapaCumples` no comparten estado ni tienen un padre en
// común donde ponerlo, así que se avisan por un evento en `window`, que es
// la vía que ya usa el propio Sidebar (`visibilitychange`).
//
// El nombre va prefijado porque `window` es un bus compartido con
// extensiones del navegador y con cualquier script de terceros: un
// `avisos-cambiaron` pelado es una colisión esperando pasar.
export const AVISOS_CAMBIARON = 'vetaapp:avisos-cambiaron';

// Devuelve si el aviso salió. QUIEN LLAMA NO DEBE DEPENDER DE ESO: el
// saludo ya se mandó y la fila ya se marcó antes de llegar acá. Si no hay
// `window` (los tests corren sin jsdom) o el navegador rechaza el despacho,
// se pierde el refresco inmediato y el badge vuelve a su reloj de 5
// minutos, que es exactamente como se comportaba antes. Por eso no se
// propaga la excepción: romper el saludo por no poder refrescar un número
// sería cambiar un defecto cosmético por uno real.
export function avisarCambioDeAvisos() {
  if (typeof window === 'undefined' || !window?.dispatchEvent) return false;
  try {
    window.dispatchEvent(new Event(AVISOS_CAMBIARON));
    return true;
  } catch {
    return false;
  }
}
