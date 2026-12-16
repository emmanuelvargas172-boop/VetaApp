import { IconSyringe, IconGift } from './icons';

/**
 * El conmutador Vacunas | Cumpleaños.
 *
 * POR QUÉ ES UN ARCHIVO PROPIO. Lo necesitan las dos solapas, y las dos
 * solapas viven en archivos distintos. Si viviera en `Recordatorios.jsx`,
 * `SolapaCumples.jsx` tendría que importarlo de ahí mientras
 * `Recordatorios.jsx` importa `SolapaCumples.jsx`: import circular. Con
 * Vite eso no falla en el build, falla en tiempo de ejecución y con un
 * mensaje que no señala la causa.
 *
 * El contador va solo en Cumpleaños y cuenta los de HOY sin saludar (el
 * mismo criterio que el badge del menú y el Dashboard: `cumplesPorSaludar`).
 * Las DOS solapas se lo pasan, cada una con el dato que ya tiene: si solo
 * se lo pasara la de Cumpleaños, el badge del menú diría 2 y al llegar a
 * Vacunas la solapa no tendría número que lo explique. En Vacunas no se
 * pone número porque el de vacunas ya está arriba, en el subtítulo del
 * Topbar y en los grupos; repetirlo sería un tercer lugar donde el mismo
 * dato puede quedar desactualizado.
 */
export default function Solapas({ tab, onTab, cumples = 0 }) {
  const items = [
    { id: 'vacunas', label: 'Vacunas',    Icon: IconSyringe, count: 0 },
    { id: 'cumples', label: 'Cumpleaños', Icon: IconGift,    count: cumples },
  ];

  return (
    <div style={{ display: 'flex', gap: 4, marginBottom: 14, borderBottom: '1px solid var(--border)' }}>
      {items.map(({ id, label, Icon, count }) => {
        const activa = tab === id;
        return (
          <button
            key={id}
            onClick={() => onTab(id)}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 7,
              padding: '9px 14px',
              background: 'transparent',
              border: 'none',
              // La línea de abajo es lo que marca la solapa activa. Se
              // dibuja con borderBottom y un margen negativo de 1px para
              // que tape la línea del contenedor, no se sume a ella.
              borderBottom: `2px solid ${activa ? 'var(--verde-600)' : 'transparent'}`,
              marginBottom: -1,
              fontSize: 13, fontWeight: activa ? 600 : 500,
              color: activa ? 'var(--text)' : 'var(--text-muted)',
              cursor: 'pointer',
            }}>
            <Icon size={14} color={activa ? 'var(--verde-600)' : 'var(--text-muted)'}/>
            {label}
            {count > 0 && (
              <span style={{
                minWidth: 18, padding: '1px 5px',
                background: 'var(--verde-600)', color: '#fff',
                borderRadius: 'var(--r-full)',
                fontSize: 10.5, fontWeight: 700, lineHeight: '15px', textAlign: 'center',
              }}>{count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
