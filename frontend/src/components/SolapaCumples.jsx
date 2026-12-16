import { useState, useEffect } from 'react';
import api from '../api/axios';
import { linkWhatsApp, normalizarTelefonoCO } from '../utils/whatsapp';
import { msgCumple } from '../recall/textos.js';
import { cumplesPorSaludar } from '../recall/cumples.js';
import { avisarCambioDeAvisos } from '../lib/avisosEvento.js';
import { Card, Button, Badge, Topbar, Page } from './ui';
import { IconWhatsApp, IconGift, IconCheckCircle, SpeciesAvatar } from './icons';
import Solapas from './SolapasRecordatorios.jsx';

// "hoy" / "ayer" / "hace 3 días" a partir de los días que pasaron del
// cumpleaños. Es el mismo vocabulario que usa `haceCuanto` en
// Recordatorios.jsx, pero de días enteros y no de un timestamp.
function cuando(dias) {
  if (dias === 0) return 'hoy';
  if (dias === 1) return 'ayer';
  return `hace ${dias} días`;
}

/**
 * Una mascota de la ventana de cumpleaños.
 *
 * SIN CASILLA DE SELECCIÓN, a diferencia de las vacunas. Un cumpleaños no
 * es una lista de pendientes que se despacha en tanda: son uno, dos o tres
 * mensajes al día y cada uno se lee antes de mandarlo. El envío guiado de
 * vacunas existe porque ahí son veinte.
 *
 * LA COLA SE VE APAGADA PERO SE PUEDE USAR. Un cumpleaños de anteayer sigue
 * valiendo la pena saludar —vale más que no saludar— pero no es lo mismo
 * que el de hoy, y la pantalla tiene que decir cuál es cuál sin tener que
 * leer la fecha.
 */
function FilaCumple({ item, onSaludar }) {
  const hoy = item.dias_desde === 0;
  const telOk = !!normalizarTelefonoCO(item.dueno_telefono);
  const saludado = !!item.saludado_at;

  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 12,
      padding: '12px 14px',
      borderBottom: '1px solid var(--border)',
      opacity: hoy ? 1 : 0.72,
      flexWrap: 'wrap',
    }}>
      <SpeciesAvatar especie={item.especie || 'otro'} size={38} ring={hoy}/>

      <div style={{ flex: 1, minWidth: 180 }}>
        <p style={{ margin: 0, fontSize: 13.5, fontWeight: 600, color: 'var(--text)' }}>
          {item.mascota_nombre}
          {item.raza && <span style={{ fontWeight: 400, color: 'var(--text-faint)' }}> · {item.raza}</span>}
        </p>
        <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
          {/* "1 año" y no "1 años". Es la clase de detalle que hace que un
              mensaje parezca escrito por una persona. */}
          Cumplió {item.edad} {item.edad === 1 ? 'año' : 'años'} {cuando(item.dias_desde)}
          {item.dueno_nombre && <> · {item.dueno_nombre}</>}
        </p>
      </div>

      {hoy && <Badge tone="verde">Hoy</Badge>}
      {saludado && (
        <Badge tone="success">
          <IconCheckCircle size={11}/> Saludado
        </Badge>
      )}

      <Button
        variant={saludado ? 'secondary' : 'primary'}
        size="sm"
        icon={<IconWhatsApp size={13}/>}
        disabled={!telOk}
        title={telOk
          ? (saludado ? 'Ya se registró el saludo: esto solo vuelve a abrir el chat' : 'Abre WhatsApp con el saludo escrito')
          : 'El dueño no tiene un número de WhatsApp válido'}
        onClick={() => onSaludar(item)}>
        {saludado ? 'Abrir chat' : 'Saludar'}
      </Button>
    </div>
  );
}

export default function SolapaCumples({ tab, onTab }) {
  const [items, setItems] = useState([]);
  const [sinFecha, setSinFecha] = useState(0);
  const [cfg, setCfg] = useState({ promo_cumple: '', plantilla_cumple: '', clinica_nombre: '' });
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let vivo = true;
    // Los dos pedidos salen juntos. La configuración no se cachea entre
    // solapas a propósito: si la veterinaria acaba de cambiar el beneficio
    // en Ajustes, el saludo que mande en el siguiente clic tiene que
    // llevar el nuevo.
    Promise.all([
      api.get('/recordatorios/cumples'),
      api.get('/configuracion').catch(() => ({ data: null })),
    ])
      .then(([res, resCfg]) => {
        if (!vivo) return;
        setItems(res.data?.items || []);
        setSinFecha(res.data?.sin_fecha || 0);
        if (resCfg.data) {
          setCfg({
            promo_cumple: resCfg.data.promo_cumple || '',
            plantilla_cumple: resCfg.data.plantilla_cumple || '',
            clinica_nombre: resCfg.data.clinica_nombre || '',
          });
        }
      })
      .catch(() => { if (vivo) setError(true); })
      .finally(() => { if (vivo) setCargando(false); });
    return () => { vivo = false; };
  }, []);

  const deHoy = items.filter((i) => i.dias_desde === 0);
  const cola  = items.filter((i) => i.dias_desde > 0);
  // El numerito de la solapa NO es `deHoy.length`: usa el mismo criterio
  // que el badge del menú y el Dashboard (los de hoy sin saludar). La lista
  // sigue mostrando a los saludados; solo el contador los descuenta. Como
  // `saludar` marca la fila de forma optimista, baja en el mismo clic.
  const porSaludar = cumplesPorSaludar(items).length;

  // `window.open` va ANTES de cualquier await, igual que en
  // Recordatorios.jsx: si se espera al insert, el navegador deja de
  // considerar la apertura provocada por el clic y la bloquea como popup.
  const saludar = (item) => {
    const mensaje = msgCumple({
      mascota: item.mascota_nombre,
      dueno: item.dueno_nombre,
      edad: item.edad,
      dias: item.dias_desde,
      promo: cfg.promo_cumple,
      clinica: cfg.clinica_nombre,
      plantilla: cfg.plantilla_cumple,
    });
    const url = linkWhatsApp(item.dueno_telefono, mensaje);
    if (!url) return;
    window.open(url, '_blank', 'noopener');

    // SIN `mascota_id` O SIN `periodo` NO SE REGISTRA. El índice único
    // `idx_avisos_cumple_anual` solo deduplica cuando los dos vienen: sin
    // ellos, el POST dejaría pasar un segundo saludo a la misma mascota el
    // mismo año. El chat ya se abrió; lo que se omite es la constancia.
    if (!item.mascota_id || !item.periodo) {
      console.warn('[cumples] saludo sin mascota_id/periodo: se abre el chat pero no se registra');
      return;
    }

    // El registro va en segundo plano y su fallo es SILENCIOSO a propósito.
    // Hay un fallo esperado: si esta mascota ya fue saludada este año, el
    // índice único de la 017 rechaza el insert. Eso no es un problema que
    // la veterinaria tenga que resolver —el chat ya se abrió porque ella
    // lo pidió— y avisarlo sería contarle una regla nuestra en el momento
    // menos útil.
    api.post('/recordatorios/avisos', {
      tipo: 'cumple',
      mascota_id: item.mascota_id,
      periodo: item.periodo,
      mascota_nombre: item.mascota_nombre,
      dueno_nombre: item.dueno_nombre,
      telefono: item.dueno_telefono,
      mensaje,
    })
      .catch((e) => console.warn('[cumples] no se registró el saludo:', e?.message))
      // El aviso al badge del menú va acá por dos razones.
      //
      // En `finally` y no en `then`: el rechazo esperado del índice único
      // —ya saludada este año— también deja al servidor con la cuenta
      // correcta, así que el badge igual tiene que refrescarse.
      //
      // DESPUÉS del POST y no en el mismo clic: el Sidebar no descuenta
      // nada por su cuenta, le vuelve a preguntar al servidor. Si se
      // avisara antes de que el insert llegue, se traería el número viejo
      // y el badge quedaría igual de desactualizado, que es justo el
      // defecto que esto viene a cerrar.
      .finally(avisarCambioDeAvisos);

    // Optimista, como en vacunas: la fila se marca sin esperar al servidor.
    const ahora = new Date().toISOString();
    setItems((is) => is.map((i) => (
      i.mascota_id === item.mascota_id ? { ...i, saludado_at: ahora } : i
    )));
  };

  return (
    <>
      <Topbar
        title="Recordatorios WhatsApp"
        subtitle={
          cargando
            ? 'Cargando...'
            : deHoy.length === 0
              ? 'Hoy no cumple años ninguna mascota'
              : `${deHoy.length} ${deHoy.length === 1 ? 'mascota cumple' : 'mascotas cumplen'} años hoy`
        }
      />
      <Page>
        <Solapas tab={tab} onTab={onTab} cumples={porSaludar}/>

        {cargando ? (
          <Card style={{ padding: '60px 0', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
            <span className="vp-spinner"/>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-faint)' }}>Cargando cumpleaños...</p>
          </Card>
        ) : error ? (
          <Card style={{ padding: '40px 20px', textAlign: 'center' }}>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text)' }}>No se pudo cargar la lista.</p>
            <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--text-faint)' }}>
              Revisa la conexión y vuelve a entrar a esta pestaña.
            </p>
          </Card>
        ) : items.length === 0 ? (
          /* EL ESTADO VACÍO DICE EL SEGUNDO NÚMERO. "Hoy no cumple ninguna"
             sin más deja a la clínica sin saber si de verdad no hay
             cumpleaños o si la función no está viendo nada. Las mascotas sin
             fecha de nacimiento no pueden aparecer acá nunca, y ese es el
             techo real de toda la pantalla. */
          <Card padding={0} style={{ padding: '54px 24px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, textAlign: 'center' }}>
            <div style={{ width: 56, height: 56, borderRadius: 16, background: 'var(--verde-50)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: 4 }}>
              <IconGift size={26} color="var(--verde-500)"/>
            </div>
            <p style={{ margin: 0, fontSize: 15, fontWeight: 600, color: 'var(--text)' }}>Hoy no cumple años ninguna mascota</p>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-faint)', maxWidth: 420, lineHeight: 1.55 }}>
              {sinFecha > 0
                ? `Hay ${sinFecha} ${sinFecha === 1 ? 'mascota' : 'mascotas'} sin fecha de nacimiento: ${sinFecha === 1 ? 'esa no va a aparecer' : 'esas no van a aparecer'} acá nunca. Se completa desde su ficha.`
                : 'Todas tus mascotas tienen fecha de nacimiento, así que esta lista va a avisarte el día que toque.'}
            </p>
          </Card>
        ) : (
          <Card padding={0}>
            {/* Primero los de hoy, después la cola, sin encabezados de grupo
                mientras sean tan pocos: con tres filas, dos títulos pesan
                más que las filas. La opacidad y el badge "Hoy" ya separan. */}
            {[...deHoy, ...cola].map((item) => (
              <FilaCumple key={item.mascota_id} item={item} onSaludar={saludar}/>
            ))}
            <div style={{ padding: '10px 14px' }}>
              <p style={{ margin: 0, fontSize: 11.5, lineHeight: 1.5, color: 'var(--text-faint)' }}>
                La lista muestra los cumpleaños de hoy y los de los últimos 3
                días, por si no abriste la pestaña. El beneficio que se
                ofrece se configura en Ajustes → Notificaciones.
              </p>
            </div>
          </Card>
        )}
      </Page>
    </>
  );
}
