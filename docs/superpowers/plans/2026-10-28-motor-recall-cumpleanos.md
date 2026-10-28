# Motor de recall · cumpleaños de la mascota · plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que la tabla `avisos` deje de ser la memoria de las vacunas y pase a ser la memoria de todo lo que la clínica le escribe al dueño, y que el primer tipo nuevo sea el saludo de cumpleaños con el beneficio de la tienda de la veterinaria.

**Architecture:** La migración 017 generaliza `avisos` con `tipo` / `mascota_id` / `periodo` y un índice único parcial que garantiza un saludo por mascota por año. Toda la lógica que decide algo vive en dos módulos puros sin React (`recall/cumples.js` para las fechas, `recall/textos.js` para la redacción), porque este proyecto no tiene jsdom y lo que vive en el JSX no se puede probar. `api/axios.js` suma una ruta de lectura y extiende tres rutas existentes. La interfaz es una solapa nueva en Recordatorios, una tarjeta en el Dashboard, un checkbox en ModalMascota y dos campos en Ajustes.

**Tech Stack:** React 18 + Vite 5, Supabase (Postgres + PostgREST por `supabase-js` 2), vitest 2 **sin jsdom**, SQL corrido a mano en el SQL Editor del dashboard de Supabase.

**Spec:** `docs/superpowers/specs/2026-10-28-motor-recall-cumpleanos-design.md`

---

## Global Constraints

Valores exactos, copiados del spec. Valen para todas las tareas.

- **No hay jsdom.** `vitest run` corre sin navegador. Solo se prueban funciones puras exportadas. **Ningún componente React lleva test**, y por lo tanto **ninguna decisión puede vivir dentro de un componente** (regla ya escrita en `SubirArchivo.jsx:12-14`).
- **No hay CLI de Supabase ni `psql` en esta máquina.** El SQL se corre a mano en `https://supabase.com/dashboard/project/jpynwxazlvsphoqubrnx/sql/new`. Ver `~/.claude/.../memory/reference_supabase_sql_chrome_mcp.md`.
- **La migración 017 corre ANTES de cualquier cambio de frontend que escriba `tipo`, `mascota_id` o `periodo`.** Al revés, la pantalla escribe en columnas que no existen.
- **Un saludo por mascota por año**, garantizado por el índice `idx_avisos_cumple_anual`, no por la pantalla.
- **`periodo` es el año DEL CUMPLEAÑOS, no el año de hoy.** Un cumpleaños del 31/12/2026 saludado el 02/01/2027 se anota `periodo = '2026'`.
- **Cola de 3 días.** `DIAS_COLA = 3`. La ventana de la consulta son 4 días (hoy + 3 anteriores), y 5 patrones el 1 de marzo de un año no bisiesto.
- **29 de febrero:** en año no bisiesto se celebra el **1 de marzo**.
- **Edad 0 no es cumpleaños.** Una mascota nacida este mismo año nunca aparece.
- **El badge del menú y la tarjeta del Dashboard cuentan solo `dias_desde === 0`.** La cola no entra en los contadores.
- **`tipo` válidos:** exactamente `'vacuna'` y `'cumple'`. `default 'vacuna'`.
- **Textos por defecto, al carácter:**
  - con beneficio: `Hola Ángela, ¡hoy Noah cumple 3 años! 🎉 Para celebrarlo le tenemos 20% en la tienda toda la semana. Los esperamos. 🐾`
  - sin beneficio: `Hola Ángela, ¡hoy Noah cumple 3 años! 🎉 De parte de todo el equipo, un abrazo para los dos. 🐾`
- **`dias > 0` cambia el tiempo verbal:** `¡Noah cumplió 3 años!`, sin referencia al día.
- **`1 año` en singular.**
- **Beneficio vacío quita la frase completa.** Nunca queda `le tenemos .` colgando.
- **`plantilla_cumple` con texto gana y reemplaza el mensaje entero.** No hay perilla ni bandera: el campo lleno decide.
- **Variables de plantilla:** `mascota`, `dueno`, `edad`, `promo`, `clinica`. Una sola lista exportada (`VARIABLES`) alimenta al validador y al texto de ayuda.
- **Las funciones de traducción de errores devuelven `null` ante un error que no conocen**, nunca una frase genérica. Mismo criterio que `traducirErrorSql` en `archivos/limites.js`.
- **El aviso se registra DESPUÉS de abrir WhatsApp**, en segundo plano, y `window.open` va antes de cualquier `await` (si no, el navegador lo bloquea como popup). Comportamiento heredado de la 006, aceptado a propósito.
- **No se refactoriza `Recordatorios.jsx`** (631 líneas, sin red de tests). Solo se le agrega el conmutador de solapas.
- **No se toca la vista `avisos_ultimo`.** Filtra `where vacuna_id is not null` y las filas de cumpleaños van con `vacuna_id` nulo: quedan excluidas solas.
- **No se toca la RLS.** Las políticas de `avisos` y `mascotas` son por tabla, no por columna.
- **Fuera de alcance:** envío automático, recall de recompra, el resto de los campos de ficha de OkVet, el panel "Mensajes al propietario", y la migración que documente la deriva de `configuracion`.
- **Rama:** `recall-cumpleanos`, sacada de `main` limpio (`git checkout -b recall-cumpleanos`). Cada tarea termina en un commit sobre esa rama; el merge a `main` es el Step 2 de la Tarea 10.
- **Dominio de producción:** `https://vetaapp.veta-co.workers.dev`.

---

## File Structure

**Nuevos:**

| Archivo | Responsabilidad |
|---|---|
| `supabase/migrations/017_motor_recall.sql` | Generaliza `avisos`, agrega `mascotas.fallecido` y las dos columnas de `configuracion`. Crea el índice único anual. |
| `frontend/src/recall/cumples.js` | Las fechas. Qué cumpleaños se está celebrando, cuántos días pasaron, qué periodo anotar, qué sufijos consultar, y la traducción del error del índice. Cero React, cero `fetch`. |
| `frontend/src/recall/cumples.test.js` | Tests de lo anterior. |
| `frontend/src/recall/textos.js` | La redacción. Una sola plantilla por defecto, el interpolador, el validador y la vista previa. Cero React. |
| `frontend/src/recall/textos.test.js` | Tests de lo anterior. |
| `frontend/src/utils/edad.test.js` | Tests de `parsearISO` / `aISO` / `hoyISO`, que hoy no tienen ninguno. |
| `frontend/src/components/SolapasRecordatorios.jsx` | El conmutador `Vacunas` / `Cumpleaños`. Vive aparte porque lo importan los dos lados y si viviera en `Recordatorios.jsx` habría import circular. |
| `frontend/src/components/SolapaCumples.jsx` | La pantalla de cumpleaños: la lista, el estado vacío y el botón de WhatsApp. No decide nada: pregunta a `recall/*`. |

**Modificados:**

| Archivo | Cambio |
|---|---|
| `frontend/src/utils/edad.js` | Se extrae y exporta `parsearISO`, y se agregan `aISO` y `hoyISO`. `edadDesde` pasa a usar `parsearISO` y su comportamiento no cambia. |
| `frontend/src/api/axios.js` | `parseMascotaBody` suma `fallecido`. Helpers nuevos `cumplesDeHoy` / `saludosDeCumple` / `contarCumplesHoy`. Ruta nueva `GET /recordatorios/cumples`. Extensión de `POST /recordatorios/avisos`, `GET /recordatorios/pendientes` y `GET /dashboard`. |
| `frontend/src/components/ModalMascota.jsx` | Checkbox `fallecido` al final del formulario. |
| `frontend/src/pages/Recordatorios.jsx` | El `export default` actual se renombra a `SolapaVacunas` y recibe `tab`/`onTab`; un `export default` nuevo de ~12 líneas elige solapa. |
| `frontend/src/pages/Configuracion.jsx` | `CFG_DEFAULT` suma dos claves; la sección Notificaciones suma dos campos y la vista previa. |
| `frontend/src/pages/Dashboard.jsx` | Tarjeta de cumpleaños y `cumplesHoy: 0` en el objeto de respaldo. |
| `frontend/src/components/Sidebar.jsx` | El badge suma los cumpleaños de hoy. |
| `frontend/src/components/icons.jsx` | Un icono nuevo, `IconGift`, al lado de los demás. |

---

### Task 1: Migración 017 — generalizar `avisos`

**Files:**
- Create: `supabase/migrations/017_motor_recall.sql`
- Test: no hay. Las migraciones de este proyecto se verifican con consultas contra producción (el patrón está en `016_subir_limite_archivos.sql:102-125`).

**Interfaces:**
- Consumes: nada.
- Produces: las columnas `mascotas.fallecido`, `avisos.tipo`, `avisos.mascota_id`, `avisos.periodo`, `configuracion.promo_cumple`, `configuracion.plantilla_cumple`; la restricción `avisos_tipo_check`; el índice `idx_avisos_cumple_anual`. **El nombre del índice es la cadena que busca `traducirErrorAviso` en la Tarea 3: si se renombra, el rechazo deja de traducirse.**

- [ ] **Step 1: Escribir la migración**

Crear `supabase/migrations/017_motor_recall.sql` con este contenido exacto:

```sql
-- ============================================================
-- 017_motor_recall.sql
-- `avisos` deja de ser la memoria de las vacunas y pasa a ser la memoria
-- de todo lo que la clínica le escribe al dueño. El primer tipo nuevo que
-- la estrena es el cumpleaños de la mascota.
--
-- POR QUÉ. La 006 creó `avisos` para arreglar un bug concreto: "la app
-- abría wa.me y se olvidaba, al día siguiente la lista salía igual y el
-- mismo dueño recibía el mismo mensaje tres veces". Esa memoria quedó
-- casada con la vacuna —la FK es `vacuna_id` y la ruta solo sabe insertar
-- vacunas—, así que ningún otro motivo para escribirle al dueño tiene
-- dónde anotarse. Y la fidelización vive justamente en esos motivos: una
-- vacuna vencida es una obligación clínica, un saludo de cumpleaños con un
-- beneficio en la tienda es una razón para volver cuando no hay nada roto.
--
-- Se generaliza la tabla en vez de crear `avisos_cumple` aparte. Una tabla
-- nueva tendría riesgo cero para las vacunas, y se descartó porque deja
-- dos memorias de la misma cosa: la pregunta "¿qué le hemos escrito a este
-- dueño?" ya necesitaría un union, y con los seis recalls que este motor
-- existe para habilitar serían seis tablas y seis uniones.
--
-- LO QUE NO SE TOCA, Y POR QUÉ:
--   · La vista `avisos_ultimo` (006). Filtra `where vacuna_id is not null`
--     y las filas de cumpleaños van con `vacuna_id` nulo: quedan
--     excluidas solas. Durante el diseño se afirmó que esta vista se
--     rompía y era falso.
--   · La RLS. Las políticas de `avisos` y `mascotas` son POR TABLA
--     (`auth.uid() = user_id`), no por columna, así que las columnas
--     nuevas quedan protegidas por lo que ya existe. Mismo razonamiento
--     que dejó escrito la 011 al agregar `cedula` y `telefono2`.
--   · `tiene_modulo('recordatorios')`, que la 006 dejó valiendo solo para
--     los planes `completo` y `facturacion`. El cumpleaños hereda ese
--     muro: queda dentro del módulo pago.
--
-- ORDEN. Esta migración corre ANTES del frontend que la usa. Al revés, la
-- pantalla escribe `tipo` y `periodo` en columnas que no existen.
-- ============================================================


-- ---------- 1. LA BANDERA DE FALLECIDO ----------
-- Sin esta columna, el primer mensaje automático que mande VetaApp le va a
-- desear feliz cumpleaños a un perro muerto. No es un detalle cosmético:
-- quema al cliente para siempre, y es el riesgo que nace el día que se
-- automatiza el saludo.
--
-- Sin `fecha_fallecimiento`: nada la necesita todavía.
--
-- `not null default false` y no `boolean` nulable, para que ninguna
-- consulta tenga que escribir `coalesce(fallecido, false)` ni acordarse de
-- que `where fallecido = false` no trae las filas con null.
alter table public.mascotas
  add column if not exists fallecido boolean not null default false;


-- ---------- 2. LAS TRES COLUMNAS DE `avisos` ----------
-- El `default 'vacuna'` es lo que hace segura esta migración: las filas
-- que ya existen en producción quedan clasificadas bien sin un `update` de
-- backfill y sin una ventana en la que la columna esté nula.
--
-- `on delete set null` en `mascota_id` por el mismo motivo que `vacuna_id`
-- lo tiene en la 006: el aviso ya salió, y el historial de a quién se le
-- escribió no puede desaparecer porque alguien borre la mascota. Por eso
-- la tabla también copia `mascota_nombre`, `dueno_nombre` y `telefono`.
alter table public.avisos
  add column if not exists tipo       text not null default 'vacuna',
  add column if not exists mascota_id bigint references public.mascotas(id) on delete set null,
  add column if not exists periodo    text;

-- El NOMBRE de la restricción se conserva a propósito: `traducirErrorAviso`
-- (frontend/src/recall/cumples.js) reconoce el error de Postgres buscando
-- la cadena 'avisos_tipo_check' dentro del mensaje.
alter table public.avisos drop constraint if exists avisos_tipo_check;
alter table public.avisos add  constraint avisos_tipo_check
  check (tipo in ('vacuna', 'cumple'));


-- ---------- 3. EL ÍNDICE ANTIRREPETICIÓN ----------
-- La garantía dura de UN SALUDO POR MASCOTA POR AÑO. La pantalla puede
-- equivocarse; la base no. Es el mismo bug que la 006 vino a arreglar para
-- vacunas, resuelto acá en el motor y no en una vista.
--
-- El NOMBRE también se conserva a propósito: `traducirErrorAviso` busca
-- 'idx_avisos_cumple_anual' en el mensaje del 23505.
--
-- Parcial por tres razones, las tres necesarias:
--   · `tipo = 'cumple'` para no tocar las filas de vacuna, que SÍ pueden
--     repetirse legítimamente (una vacuna se avisa varias veces).
--   · `mascota_id is not null` para que dos mascotas borradas, ambas con
--     `mascota_id` en null por el `on delete set null`, no choquen entre
--     sí.
--   · `periodo is not null` por lo mismo del lado de las filas viejas.
--
-- POR QUÉ `periodo` ES UNA COLUMNA Y NO `extract(year from enviado_at)`:
-- porque no se puede indexar. `enviado_at` es timestamptz y
-- `extract(year from timestamptz)` NO es inmutable en Postgres —su
-- resultado depende del TimeZone de la sesión—, así que el motor rechaza
-- usarla en un índice. Una columna text con '2026' que escribe la
-- aplicación es explícita, inmutable e indexable.
--
-- `periodo` guarda EL AÑO DEL CUMPLEAÑOS QUE SE ESTÁ SALUDANDO, no el año
-- en que se manda el mensaje. La diferencia importa por la cola de tres
-- días: un cumpleaños del 31 de diciembre saludado el 2 de enero se anota
-- con periodo = '2026'. Si se anotara el año de hoy ('2027'), este índice
-- dejaría saludar a esa misma mascota otra vez en diciembre de 2027, que
-- es exactamente lo que existe para impedir.
create unique index if not exists idx_avisos_cumple_anual
  on public.avisos (user_id, mascota_id, tipo, periodo)
  where tipo = 'cumple' and mascota_id is not null and periodo is not null;


-- ---------- 4. LAS DOS COLUMNAS DE CONFIGURACIÓN ----------
-- `promo_cumple` es el beneficio en una línea ("20% en la tienda toda la
-- semana"). `plantilla_cumple` es el mensaje propio completo, y cuando
-- tiene texto GANA y reemplaza al de por defecto. No hay bandera ni
-- perilla: el campo lleno decide, y se vuelve atrás borrándolo.
--
-- OJO CON ESTA TABLA: `configuracion` existe en producción con 17 columnas
-- y 2 filas, pero NINGUNA migración la crea. Se la referencia en 002, 004,
-- 005, 007 y 015, y en axios.js:785, y nunca se la define. Es deriva de
-- esquema anterior a esta migración. El `add column if not exists` de acá
-- funciona en producción porque la tabla ya está; en un entorno nuevo
-- construido solo desde supabase/migrations/ falla, igual que falla hoy el
-- resto del código que la usa. No empeora nada y tampoco lo arregla:
-- escribir un `create table` adivinando su PK, sus defaults y su RLS sería
-- inventar. Corresponde una migración aparte, después de leer el DDL real.
alter table public.configuracion
  add column if not exists promo_cumple     text,
  add column if not exists plantilla_cumple text;


-- ---------- 5. QUÉ MIRAR DESPUÉS DE CORRERLA ----------
-- Las cuatro comprobaciones, para pegar en el SQL Editor.
--
-- select pg_get_constraintdef(oid) from pg_constraint
--  where conname = 'avisos_tipo_check';
--  -- esperado: CHECK ((tipo = ANY (ARRAY['vacuna'::text, 'cumple'::text])))
--
-- select count(*) filter (where tipo = 'vacuna') as viejas_ok,
--        count(*) filter (where tipo is null)    as sin_tipo
--   from public.avisos;
--  -- esperado: todas en 'vacuna', ninguna sin tipo
--
-- select indexdef from pg_indexes
--  where indexname = 'idx_avisos_cumple_anual';
--  -- esperado: CREATE UNIQUE INDEX ... (user_id, mascota_id, tipo, periodo)
--  --           WHERE ((tipo = 'cumple'::text) AND (mascota_id IS NOT NULL)
--  --                  AND (periodo IS NOT NULL))
--
-- select count(*) from public.mascotas where fallecido is null;
--  -- esperado: 0
```

- [ ] **Step 2: Correr la migración en producción**

No hay CLI. Abrir `https://supabase.com/dashboard/project/jpynwxazlvsphoqubrnx/sql/new`, esperar ~10 s a que monte React, pegar el archivo completo y correr.

Si se maneja el navegador con el MCP de Chrome, las seis trampas del DOM de ese dashboard están en `~/.claude/projects/-Users-emmanuelvv-Desktop-CLAUDE-PROYECTOS/memory/reference_supabase_sql_chrome_mcp.md`. Las tres que más cuestan: inyectar con `window.monaco.editor.getModels()[0].setValue(sql)` (el textarea no acepta `value`), buscar el botón con `/^Run/` (su texto es `"Run ⌘↵"`), y clickearlo **dos veces** (el primer click después de un `setValue` puede no correr nada).

Esperado: `Success. No rows returned`.

- [ ] **Step 3: Verificar contra producción**

Correr esta consulta sola, que devuelve las cuatro comprobaciones en una fila (el editor muestra un solo result set, así que conviene una consulta con subconsultas escalares):

```sql
select
  (select pg_get_constraintdef(oid) from pg_constraint
    where conname = 'avisos_tipo_check')                        as check_tipo,
  (select count(*) from public.avisos where tipo is null)       as avisos_sin_tipo,
  (select count(*) from public.avisos where tipo = 'vacuna')    as avisos_vacuna,
  (select indexdef from pg_indexes
    where indexname = 'idx_avisos_cumple_anual')                as idx,
  (select count(*) from public.mascotas where fallecido is null) as mascotas_sin_bandera,
  (select count(*) from information_schema.columns
    where table_name = 'configuracion'
      and column_name in ('promo_cumple', 'plantilla_cumple'))  as cols_config;
```

Esperado: `check_tipo` con los dos valores, `avisos_sin_tipo = 0`, `avisos_vacuna` igual al total de filas que había antes, `idx` con `UNIQUE` y el `WHERE` de tres condiciones, `mascotas_sin_bandera = 0`, `cols_config = 2`.

Los resultados de esa grilla no están en `innerText` (es virtualizada): leerlos con `document.querySelectorAll('[role="columnheader"], [role="gridcell"]')` y mapear `textContent`.

- [ ] **Step 4: Probar el índice a mano, y deshacer la prueba**

El índice es la garantía central de toda la función. Vale 30 segundos comprobar que rechaza de verdad y no solo que existe:

```sql
begin;
  -- EL user_id VA EXPLÍCITO, copiado de la mascota. Su default es
  -- `auth.uid()`, y en el SQL Editor el rol no es un usuario autenticado:
  -- `auth.uid()` devuelve null y el insert fallaría por el `not null`
  -- (23502) sin llegar nunca a tocar el índice. Peor: si la columna
  -- admitiera nulos, Postgres considera DISTINTOS dos nulos en un índice
  -- único y el segundo insert pasaría, dando por bueno un índice que no
  -- está protegiendo nada.
  insert into public.avisos (user_id, tipo, mascota_id, periodo, mascota_nombre)
  select user_id, 'cumple', id, '1999', nombre from public.mascotas limit 1;

  -- Este segundo insert, idéntico, TIENE que fallar con 23505.
  insert into public.avisos (user_id, tipo, mascota_id, periodo, mascota_nombre)
  select user_id, 'cumple', id, '1999', nombre from public.mascotas limit 1;
rollback;
```

Esperado: el segundo insert falla con `duplicate key value violates unique constraint "idx_avisos_cumple_anual"`. El `rollback` deja la tabla como estaba — correrlo igual aunque el bloque haya fallado.

Si en vez de eso falla el **primero**, leer el código: `23502` es el `user_id` nulo (no hay mascotas, o la subconsulta no trajo nada) y `23514` es el check de `tipo`. Ninguno de los dos prueba el índice.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/017_motor_recall.sql
git commit -m "Generalizar avisos para el motor de recall (migración 017)"
```

---

### Task 2: `parsearISO` exportado y con tests

**Files:**
- Modify: `frontend/src/utils/edad.js:16-41`
- Test: `frontend/src/utils/edad.test.js` (crear)

**Interfaces:**
- Consumes: nada.
- Produces:
  - `parsearISO(fechaISO)` → `{ anio: number, mes: number, dia: number, fecha: Date }` o `null`. `mes` es 1-12. `fecha` es un `Date` en **hora local**.
  - `aISO(fecha)` → `'YYYY-MM-DD'` desde un `Date`, en hora local.
  - `hoyISO(hoy = new Date())` → `'YYYY-MM-DD'` de hoy en hora local.
  - `edadDesde` y `textoEdad` siguen exportados con el mismo comportamiento.

**Por qué esta tarea existe:** `edadDesde` ya resuelve las dos trampas de fecha de este proyecto —que `new Date('2021-06-01')` se interpreta como UTC y en Colombia retrocede un día, y que `'2026-02-31'` pasa el regex pero se desborda a marzo— y lo hace en ocho líneas enterradas en la mitad de la función. `recall/cumples.js` necesita exactamente eso. Reimplementarlo sería tener dos parsers con dos criterios. Y `edad.js` **no tiene ningún test hoy**, así que extraer sin red es justo lo que esta tarea evita.

- [ ] **Step 1: Escribir los tests que fallan**

Crear `frontend/src/utils/edad.test.js`:

```js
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
```

- [ ] **Step 2: Correr los tests y ver que fallan**

Run: `cd frontend && npx vitest run src/utils/edad.test.js`
Esperado: FAIL. Los bloques de `parsearISO`, `aISO` y `hoyISO` fallan porque no están exportadas. Los de `edadDesde` y `textoEdad` ya pasan: son la red.

- [ ] **Step 3: Extraer `parsearISO` y agregar `aISO` / `hoyISO`**

En `frontend/src/utils/edad.js`, reemplazar el cuerpo de `edadDesde` (líneas 16-41) por esto, dejando el comentario de cabecera del archivo (líneas 1-10) y `textoEdad` tal como están:

```js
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
```

- [ ] **Step 4: Correr los tests y ver que pasan**

Run: `cd frontend && npx vitest run src/utils/edad.test.js`
Esperado: PASS, todos.

- [ ] **Step 5: Correr la suite entera**

Run: `cd frontend && npm test`
Esperado: PASS. La línea base antes de esta tarea era **251 tests en 13 archivos**; ahora son 14 archivos y más tests. Ninguno de los 251 puede fallar: `edadDesde` lo usan `axios.js:215` y `ModalMascota.jsx:35`, y su comportamiento no cambió.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/utils/edad.js frontend/src/utils/edad.test.js
git commit -m "Exportar parsearISO/aISO/hoyISO desde utils/edad con tests"
```

---

### Task 3: `recall/cumples.js` — las fechas

**Files:**
- Create: `frontend/src/recall/cumples.js`
- Test: `frontend/src/recall/cumples.test.js`

**Interfaces:**
- Consumes: `parsearISO`, `aISO` de `../utils/edad.js` (Tarea 2).
- Produces:
  - `DIAS_COLA = 3` (número).
  - `fechaDelCumple(fecha_nacimiento, hoyISO)` → ISO `'YYYY-MM-DD'` del cumpleaños que se está celebrando, o `null`.
  - `periodoDe(fechaCumpleISO)` → `'2026'` (string) o `null`.
  - `diasDesdeCumple(fecha_nacimiento, hoyISO)` → `0`..`3`, o `null`.
  - `edadQueCumple(fecha_nacimiento, hoyISO)` → número de años, o `null`.
  - `sufijosVentana(hoyISO)` → `['10-28', '10-27', ...]`, sufijos `MM-DD` **sin comodín y sin año**. 4 elementos, o 5 el 1 de marzo de un año no bisiesto.
  - `traducirErrorAviso(mensaje)` → frase en castellano, o `null` si no reconoce el error.

- [ ] **Step 1: Escribir los tests que fallan**

Crear `frontend/src/recall/cumples.test.js`:

```js
import { describe, it, expect } from 'vitest';
import {
  DIAS_COLA, fechaDelCumple, periodoDe, diasDesdeCumple,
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
```

- [ ] **Step 2: Correr los tests y ver que fallan**

Run: `cd frontend && npx vitest run src/recall/cumples.test.js`
Esperado: FAIL con `Failed to resolve import "./cumples.js"`.

- [ ] **Step 3: Escribir el módulo**

Crear `frontend/src/recall/cumples.js`:

```js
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
```

- [ ] **Step 4: Correr los tests y ver que pasan**

Run: `cd frontend && npx vitest run src/recall/cumples.test.js`
Esperado: PASS, todos.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/recall/cumples.js frontend/src/recall/cumples.test.js
git commit -m "Agregar recall/cumples.js: qué cumpleaños se celebra hoy"
```

---

### Task 4: `recall/textos.js` — la redacción

**Files:**
- Create: `frontend/src/recall/textos.js`
- Test: `frontend/src/recall/textos.test.js`

**Interfaces:**
- Consumes: nada. Este módulo no importa nada.
- Produces:
  - `VARIABLES` → `['mascota', 'dueno', 'edad', 'promo', 'clinica']`, congelado.
  - `EJEMPLO` → `{ mascota: 'Noah', dueno: 'Ángela', edad: 3, dias: 0 }`, congelado.
  - `msgCumple({ mascota, dueno, edad, dias, promo, clinica, plantilla })` → el mensaje completo (string). `edad` es un **número de años**; `dias` es `0`..`3`; `plantilla` con texto gana y reemplaza todo.
  - `validarPlantilla(texto)` → `{ ok: boolean, desconocidas: string[] }`.
  - `previewCumple(promo, plantilla, clinica)` → el mensaje armado con `EJEMPLO`, para la vista previa de Ajustes.

- [ ] **Step 1: Escribir los tests que fallan**

Crear `frontend/src/recall/textos.test.js`:

```js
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
```

- [ ] **Step 2: Correr los tests y ver que fallan**

Run: `cd frontend && npx vitest run src/recall/textos.test.js`
Esperado: FAIL con `Failed to resolve import "./textos.js"`.

- [ ] **Step 3: Escribir el módulo**

Crear `frontend/src/recall/textos.js`:

```js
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

// Reemplaza {llave} por su valor. Lo que no reconoce lo deja CRUDO y no lo
// borra: una variable inventada tiene que verse. `validarPlantilla` impide
// que se guarde desde Ajustes, así que esto es la segunda red, y si algo
// llegó igual (una fila escrita por el SQL Editor) es mejor que se note.
function interpolar(texto, vals) {
  return String(texto).replace(/\{(\w+)\}/g, (crudo, llave) =>
    Object.prototype.hasOwnProperty.call(vals, llave) ? vals[llave] : crudo);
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

  return interpolar(texto, vals);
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
  const halladas = [...String(texto || '').matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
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
```

- [ ] **Step 4: Correr los tests y ver que pasan**

Run: `cd frontend && npx vitest run src/recall/textos.test.js`
Esperado: PASS, todos.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/recall/textos.js frontend/src/recall/textos.test.js
git commit -m "Agregar recall/textos.js: el mensaje de cumpleaños configurable"
```

---

### Task 5: Las rutas de `api/axios.js`

**Files:**
- Modify: `frontend/src/api/axios.js` — import nuevo arriba (cerca de la línea 7), helpers después del bloque de avisos (línea 68), y cuatro rutas: `/dashboard` (506-553), `/recordatorios/pendientes` (612-618), `/recordatorios/avisos` POST (636-645), más la ruta nueva.
- Test: ninguno. `axios.js` habla con Supabase y no se puede probar sin red ni jsdom; por eso **toda la lógica ya está probada en las Tareas 3 y 4** y este archivo solo traduce a PostgREST y pega los pedazos.

**Interfaces:**
- Consumes: `hoyISO` de `../utils/edad.js`; `sufijosVentana`, `diasDesdeCumple`, `fechaDelCumple`, `periodoDe`, `edadQueCumple`, `traducirErrorAviso` de `../recall/cumples.js`.
- Produces:
  - `GET /recordatorios/cumples` → `{ items, sin_fecha }`. Cada `item`: `{ id, mascota_id, mascota_nombre, especie, raza, fecha_nacimiento, dueno_nombre, dueno_telefono, dias_desde, edad, periodo, saludado_at }`, ordenado por `dias_desde` ascendente. `sin_fecha` es cuántas mascotas vivas no tienen `fecha_nacimiento`.
  - `GET /recordatorios/pendientes` → `{ urgentes, cumples }` (antes solo `urgentes`).
  - `POST /recordatorios/avisos` acepta además `tipo`, `mascota_id`, `periodo`. Sin `tipo` inserta `'vacuna'`.
  - `GET /dashboard` suma `cumplesHoy`.

- [ ] **Step 1: Agregar el import**

En `frontend/src/api/axios.js`, línea 6, `import { edadDesde } from '../utils/edad';` pasa a:

```js
import { edadDesde, hoyISO } from '../utils/edad';
import {
  sufijosVentana, diasDesdeCumple, fechaDelCumple, periodoDe,
  edadQueCumple, traducirErrorAviso,
} from '../recall/cumples.js';
```

- [ ] **Step 2: Agregar los tres helpers de cumpleaños**

Pegar este bloque en `frontend/src/api/axios.js` justo después de `avisosRecientes` (después de la línea 68, antes del comentario `// Aplana la relación anidada de dueño sobre la mascota`):

```js
// ---------- cumpleaños (migración 017) ----------
// `hoyISO()` y NO el helper `hoy()` de arriba. `hoy()` usa
// `toISOString()`, que convierte a UTC: en Colombia, de 7 de la noche en
// adelante, devuelve la fecha de MAÑANA. Para una vacuna que se avisa con
// siete días de ventana eso no se nota; para un cumpleaños que dura un día
// significa saludar el día equivocado a partir de las 19:00.

// Las mascotas vivas cuyo cumpleaños cae en la ventana de 4 días.
//
// La consulta pide por SUFIJO de fecha (`like '*-10-28'`) y el filtro fino
// lo hace `diasDesdeCumple` en JavaScript. Dos motivos: la regla del 29 de
// febrero y el cruce de año no se escriben en SQL sin inventar, y así la
// decisión queda en el módulo que SÍ tiene tests.
//
// El `like` con comodín al principio no usa índice. Es correcto para el
// tamaño de estas tablas —la clínica más grande tiene cientos de
// mascotas— y no se agrega un índice de expresión hasta que algo lo pida.
async function cumplesDeHoy() {
  const hoyLocal = hoyISO();
  const sufijos = sufijosVentana(hoyLocal);
  if (sufijos.length === 0) return [];

  // `*` y no `%`: PostgREST traduce el asterisco, y dentro de la cadena de
  // `.or()` el porcentaje hay que escaparlo a mano.
  const filtro = sufijos.map((s) => `fecha_nacimiento.like.*-${s}`).join(',');

  const rows = unwrap(await supabase.from('mascotas')
    .select('id, nombre, especie, raza, fecha_nacimiento, duenos(nombre,telefono)')
    .eq('fallecido', false)
    .not('fecha_nacimiento', 'is', null)
    .or(filtro));

  const lista = [];
  for (const m of rows) {
    // El filtro fino: el sufijo trae a los nacidos ese día de CUALQUIER
    // año, incluido el año en curso (edad 0, que no es cumpleaños).
    const dias = diasDesdeCumple(m.fecha_nacimiento, hoyLocal);
    if (dias == null) continue;

    const d = m.duenos || {};
    lista.push({
      // `id` además de `mascota_id` porque las listas de React piden key y
      // el resto de este archivo usa `id` para eso.
      id: m.id,
      mascota_id: m.id,
      mascota_nombre: m.nombre,
      especie: m.especie ?? null,
      raza: m.raza ?? null,
      fecha_nacimiento: m.fecha_nacimiento,
      dueno_nombre: d.nombre ?? null,
      dueno_telefono: d.telefono ?? null,
      dias_desde: dias,
      edad: edadQueCumple(m.fecha_nacimiento, hoyLocal),
      // El periodo de SU cumpleaños, no el del año corriente. El 2 de
      // enero, un cumpleaños del 31 de diciembre va con '2026'.
      periodo: periodoDe(fechaDelCumple(m.fecha_nacimiento, hoyLocal)),
      saludado_at: null,
    });
  }
  // Los de hoy primero, la cola después.
  return lista.sort((a, b) => a.dias_desde - b.dias_desde);
}

// Rellena `saludado_at` cruzando contra `avisos` por (mascota_id, periodo).
//
// Si la tabla todavía no tiene las columnas de la 017 se devuelve la lista
// sin marcar en vez de romper la pantalla, igual que hace
// `ultimoAvisoPorVacuna` con la vista de la 006.
async function saludosDeCumple(items) {
  if (items.length === 0) return items;
  const { data, error } = await supabase.from('avisos')
    .select('mascota_id, periodo, enviado_at')
    .eq('tipo', 'cumple')
    .in('mascota_id', items.map((i) => i.mascota_id));
  if (error) {
    console.warn('[cumples] sin historial de saludos:', error.message);
    return items;
  }
  const mapa = new Map((data || []).map((a) => [`${a.mascota_id}|${a.periodo}`, a.enviado_at]));
  return items.map((i) => ({ ...i, saludado_at: mapa.get(`${i.mascota_id}|${i.periodo}`) ?? null }));
}

// Cuántas mascotas cumplen HOY. Alimenta el badge del menú y la tarjeta
// del Dashboard, que son dos rutas distintas: sin este helper el conteo
// viviría dos veces y los dos números podrían discrepar.
//
// La cola NO se cuenta. El badge y el Dashboard contestan "qué necesita mi
// atención hoy"; un contador que sigue en rojo tres días es un contador
// que la veterinaria aprende a ignorar — el mismo razonamiento que ya está
// escrito arriba de `/recordatorios/pendientes`.
//
// El try/catch no es decorativo: `/dashboard` resuelve un Promise.all, y
// si esta consulta falla porque la 017 no corrió todavía, el dashboard
// entero se cae. Devolver 0 lo degrada en vez de romperlo.
async function contarCumplesHoy() {
  try {
    const lista = await cumplesDeHoy();
    return lista.filter((c) => c.dias_desde === 0).length;
  } catch (e) {
    console.warn('[cumples] no se pudieron contar:', e?.message);
    return 0;
  }
}
```

- [ ] **Step 3: Guardar `fallecido` en `parseMascotaBody`**

En `frontend/src/api/axios.js`, dentro del objeto que devuelve `parseMascotaBody` (líneas 217-229), agregar la llave `fallecido` justo antes de `foto`:

```js
    peso: num(g('peso'), null),
    dueno_id: num(g('dueno_id'), null),
    // Migración 017. Llega como TEXTO ('true'/'false') porque ModalMascota
    // manda un FormData, y FormData convierte todo a cadena: un `false`
    // booleano llegaría acá como 'false', que en JavaScript es verdadero.
    // De ahí la comparación explícita contra la cadena.
    fallecido: g('fallecido') === true || g('fallecido') === 'true',
    foto,
```

- [ ] **Step 4: La ruta nueva `GET /recordatorios/cumples`**

Pegar esta ruta en el bloque `===== RECORDATORIOS =====`, después de `GET /recordatorios/vacunas` (después de la línea 632):

```js
  // Cumpleaños de la ventana (hoy y los 3 días anteriores), con el dueño
  // pegado y el saludo ya registrado si lo hay.
  //
  // Devuelve un sobre `{ items, sin_fecha }` y no un arreglo pelado porque
  // el estado vacío de la solapa necesita el segundo número: una mascota
  // sin fecha de nacimiento NUNCA va a aparecer en esta lista, y ese es el
  // techo real de la función. Pedirlo en una segunda ruta serían dos
  // viajes para pintar una pantalla.
  { m: 'GET', re: /^\/recordatorios\/cumples$/, fn: async () => {
    const [items, sin_fecha] = await Promise.all([
      cumplesDeHoy().then(saludosDeCumple),
      count('mascotas', (q) => q.is('fecha_nacimiento', null).eq('fallecido', false)),
    ]);
    return { items, sin_fecha };
  }},
```

- [ ] **Step 5: Extender `POST /recordatorios/avisos`**

Reemplazar la ruta de las líneas 636-645 por:

```js
  // Registro de un aviso ya enviado. Lo llama la página DESPUÉS de abrir
  // WhatsApp: no envía nada, solo deja constancia de que se escribió.
  // Copia nombre y teléfono porque la vacuna o la mascota pueden borrarse
  // después (las dos FK son `on delete set null`).
  //
  // `tipo` por defecto 'vacuna' para que las llamadas que ya existen sigan
  // funcionando sin tocarlas: Recordatorios.jsx manda solo `vacuna_id`.
  { m: 'POST', re: /^\/recordatorios\/avisos$/, fn: async ({ body }) => {
    const { vacuna_id, mascota_id, tipo, periodo, mascota_nombre, dueno_nombre, telefono, mensaje } = body || {};
    const { data, error } = await supabase.from('avisos').insert({
      tipo: tipo || 'vacuna',
      vacuna_id: vacuna_id ?? null,
      mascota_id: mascota_id ?? null,
      periodo: periodo ?? null,
      mascota_nombre: mascota_nombre || null,
      dueno_nombre: dueno_nombre || null,
      telefono: telefono || null,
      mensaje: mensaje || null,
    }).select('*').single();
    // No pasa por `unwrap`: el 23505 del índice único anual es un rechazo
    // ESPERADO —dos saludos a la misma mascota el mismo año— y la clínica
    // tiene que leerlo en castellano, no el texto de Postgres.
    // `traducirErrorAviso` devuelve null para lo que no conoce, y entonces
    // sale el mensaje crudo.
    if (error) throw apiError(traducirErrorAviso(error.message) || error.message);
    return data;
  }},
```

- [ ] **Step 6: Extender `GET /recordatorios/pendientes`**

Reemplazar las líneas 612-618 por:

```js
  { m: 'GET', re: /^\/recordatorios\/pendientes$/, fn: async () => {
    const [urgentes, cumples] = await Promise.all([
      supabase.from('vacunas').select('id')
        .gte('proxima_dosis', hoy()).lte('proxima_dosis', masDias(7)).then(unwrap),
      contarCumplesHoy(),
    ]);
    if (urgentes.length === 0) return { urgentes: 0, cumples };
    const avisados = await avisosRecientes(urgentes.map((v) => v.id));
    return { urgentes: urgentes.filter((v) => !avisados.has(v.id)).length, cumples };
  }},
```

- [ ] **Step 7: Extender `GET /dashboard`**

En la primera `Promise.all` de la ruta `/dashboard` (líneas 513-522), agregar `cumplesHoy` al destructuring y `contarCumplesHoy()` al final del arreglo:

```js
    const [citasHoy, atendidosHoy, citasAyer, totalMascotas, mascotasNuevasMes, vacunasProximas, vacunasUrgentes, vacunasSemana, cumplesHoy] = await Promise.all([
      count('citas', (q) => q.eq('fecha', h)),
      count('citas', (q) => q.eq('fecha', h).eq('estado', 'atendida')),
      count('citas', (q) => q.eq('fecha', masDias(-1))),
      count('mascotas'),
      count('mascotas', (q) => q.gte('created_at', inicioMes)),
      count('vacunas', (q) => q.gte('proxima_dosis', h).lte('proxima_dosis', masDias(30))),
      count('vacunas', (q) => q.gte('proxima_dosis', h).lte('proxima_dosis', masDias(3))),
      count('vacunas', (q) => q.gte('proxima_dosis', masDias(4)).lte('proxima_dosis', masDias(7))),
      contarCumplesHoy(),
    ]);
```

Y agregar `cumplesHoy` al objeto que la ruta devuelve (línea 548-552):

```js
    return {
      citasHoy, atendidosHoy, citasAyer, totalMascotas, mascotasNuevasMes,
      vacunasProximas, vacunasUrgentes, vacunasSemana, cumplesHoy,
      citasDelDia, semana, semanaHoy: idxDia(h), especies,
    };
```

- [ ] **Step 8: Correr la suite entera**

Run: `cd frontend && npm test`
Esperado: PASS. Nada de esta tarea tiene tests propios, pero el import nuevo puede romper los tests que mockean `lib/supabase.js` (`Historias.test.jsx`, `Importaciones.test.jsx`). Si alguno falla con un error de import, es que `recall/cumples.js` arrastró una dependencia que no debía: ese módulo no importa nada más que `utils/edad.js`.

- [ ] **Step 9: Comprobar que compila**

Run: `cd frontend && npm run build`
Esperado: `built in ...`, sin errores. Un nombre mal escrito en un import no aparece en `npm test` si ningún test toca ese archivo; el build sí lo encuentra.

- [ ] **Step 10: Commit**

```bash
git add frontend/src/api/axios.js
git commit -m "Agregar las rutas de cumpleaños y generalizar POST de avisos"
```

---

### Task 6: `fallecido` en `ModalMascota.jsx`

**Files:**
- Modify: `frontend/src/components/ModalMascota.jsx` — `INICIAL` (7-12), la carga del modo edición (42-57), el `FormData` del submit (136-145), y el final del formulario (antes del `</form>` de la línea 360).
- Test: ninguno (es un componente; sin jsdom no se puede probar). El dato lo guarda `parseMascotaBody`, que ya quedó hecho en la Tarea 5.

**Interfaces:**
- Consumes: la columna `mascotas.fallecido` (Tarea 1) y la llave `fallecido` de `parseMascotaBody` (Tarea 5, Step 3).
- Produces: nada que otra tarea consuma. Es el punto donde el dato entra a la base.

**Por qué esta tarea va antes de la pantalla de cumpleaños:** sin esta casilla, la columna existe y nadie la puede poner en `true`. La primera vez que la clínica abra la solapa de cumpleaños tiene que poder sacar de la lista a la mascota que murió, y si no puede, el primer saludo automático que mande VetaApp le va a desear feliz cumpleaños a un perro muerto.

- [ ] **Step 1: Sumar la llave al estado inicial**

En `frontend/src/components/ModalMascota.jsx`, líneas 7-12:

```js
const INICIAL = {
  nombre: '', especie: 'perro', especieOtro: '', raza: '',
  fecha_nacimiento: '', edad_anios: '', edad_meses: '', peso: '',
  dueno_cedula: '', dueno_nombre: '', dueno_telefono: '', dueno_telefono2: '', dueno_direccion: '',
  fallecido: false,
  foto: null,
};
```

- [ ] **Step 2: Leerla al abrir en modo edición**

En el `useEffect` que carga `mascotaEditar` (líneas 42-57), agregar la llave después de `dueno_direccion`:

```js
        dueno_direccion: mascotaEditar.dueno_direccion || '',
        // `!!` y no el valor crudo: una mascota creada antes de la 017
        // puede traer undefined desde una respuesta vieja en caché, y un
        // checkbox con `checked={undefined}` queda sin control.
        fallecido: !!mascotaEditar.fallecido,
        foto: null,
```

- [ ] **Step 3: Mandarla en el submit**

En `handleSubmit` (líneas 136-145), después de `fd.append('dueno_id', dueno_id);`:

```js
      fd.append('dueno_id', dueno_id);
      // FormData convierte todo a texto: esto llega a axios.js como
      // 'true' o 'false', y `parseMascotaBody` lo compara contra la cadena.
      fd.append('fallecido', form.fallecido ? 'true' : 'false');
      if (form.foto) fd.append('foto', form.foto);
```

- [ ] **Step 4: La casilla, al final del formulario**

Justo antes del `</form>` de la línea 360, agregar:

```jsx
        {/* La casilla va ACÁ, al final y discreta, y NUNCA junto al
            nombre. Es el único campo del formulario que se marca una vez
            en la vida, y arriba lo único que logra es que alguien lo
            marque por error con el cliente en frente.

            La consecuencia se escribe al lado, no en un tooltip: ese es el
            propósito entero del campo —que no le llegue un saludo de
            cumpleaños a una familia que acaba de perder a su mascota— y si
            no se lee ahí no se lee en ningún lado.

            Nada se borra ni se oculta: la ficha, la historia clínica y los
            archivos siguen enteros. Solo dejan de salir los recordatorios,
            los de vacuna y los de cumpleaños: mandar un recordatorio de
            vacuna para una mascota muerta es el mismo error y cuesta una
            línea evitarlo. */}
        <label className="flex items-start gap-3 mt-2 p-3 rounded-xl border border-gray-200 bg-gray-50 cursor-pointer">
          <input
            type="checkbox"
            className="mt-0.5 w-4 h-4 accent-verde-claro cursor-pointer"
            checked={form.fallecido}
            onChange={(e) => setForm((f) => ({ ...f, fallecido: e.target.checked }))}
          />
          <span className="text-sm text-gray-700">
            Esta mascota falleció
            <span className="block text-xs text-gray-500 mt-0.5">
              No recibirá recordatorios ni saludos. Su historia clínica y sus archivos se conservan.
            </span>
          </span>
        </label>
```

(Este componente usa clases de Tailwind y no `style={{}}`, al contrario de las páginas; se sigue su estilo, no el de las otras.)

- [ ] **Step 5: Probar a mano**

Run: `cd frontend && npm run dev`

Con el navegador en `http://localhost:3000`:
1. Abrir una mascota en editar → la casilla está abajo, desmarcada.
2. Marcarla y guardar.
3. Volver a abrir la misma mascota → la casilla sigue marcada. (Esto es lo que prueba que el `'true'` del FormData llegó a la base como booleano y volvió; si `parseMascotaBody` estuviera mal, se guardaría `true` siempre o `false` siempre.)
4. Desmarcarla, guardar, reabrir → desmarcada.

Comprobar en el SQL Editor:
```sql
select id, nombre, fallecido from public.mascotas where fallecido;
```
Esperado: exactamente la mascota que se marcó, con `fallecido = true`.

Dejarla desmarcada al terminar, salvo que se la quiera usar en la prueba de la Tarea 8.

- [ ] **Step 6: Correr la suite y el build**

Run: `cd frontend && npm test && npm run build`
Esperado: PASS y `built in ...`.

- [ ] **Step 7: Commit**

```bash
git add frontend/src/components/ModalMascota.jsx
git commit -m "Marcar una mascota como fallecida desde su ficha"
```

---

### Task 7: El beneficio y la plantilla en Ajustes

**Files:**
- Modify: `frontend/src/pages/Configuracion.jsx` — import nuevo (después de la línea 8), componente `SeccionCumple` nuevo (antes de `CFG_DEFAULT`, línea 293), `CFG_DEFAULT` (293-297), la guarda de `guardar()` (339-350) y la sección `tab === 'notif'` (477-487).
- Test: ninguno propio. La lógica de texto es `recall/textos.js` y ya tiene los tests de la Tarea 4; acá solo hay campos conectados a `cfg`. La verificación es a mano, en el Step 5.

**Interfaces:**
- Consumes: `VARIABLES`, `validarPlantilla`, `previewCumple` de `../recall/textos.js`. La ruta `PUT /configuracion` ya existe y manda el objeto entero, así que las dos claves nuevas viajan sin tocarla.
- Produces: `configuracion.promo_cumple` y `configuracion.plantilla_cumple` con contenido. Los consume `SolapaCumples.jsx` en la Tarea 8.

- [ ] **Step 1: El import**

En `frontend/src/pages/Configuracion.jsx`, después de la línea 8 (`import { CONJUNTOS, exportarTabla } from '../lib/exportar';`):

```js
import { VARIABLES, validarPlantilla, previewCumple } from '../recall/textos.js';
```

- [ ] **Step 2: Las dos claves nuevas en `CFG_DEFAULT`**

`CFG_DEFAULT` (línea 293) pasa a:

```js
const CFG_DEFAULT = {
  perfil_nombre: '', tarjeta_profesional: '', correo: '', telefono: '', especialidad: '', foto_url: '',
  clinica_nombre: '', nit: '', direccion: '', telefono_principal: '', correo_contacto: '',
  notif_recordatorio_auto: true, notif_whatsapp: true, notif_email: false, notif_sonido: true,
  // Migración 017. Las dos vacías: una clínica que no configura nada igual
  // puede saludar, con el mensaje de solo felicitación.
  promo_cumple: '', plantilla_cumple: '',
};
```

Esto no es cosmético: sin la clave en `CFG_DEFAULT`, el `<textarea>` arranca con `value={undefined}` y React lo vuelve un campo no controlado. El primer carácter que escriba la clínica se pierde.

- [ ] **Step 3: La sección**

Pegar este componente en `frontend/src/pages/Configuracion.jsx` justo **antes** de `const CFG_DEFAULT` (línea 293):

```jsx
/**
 * Beneficio de cumpleaños y mensaje propio.
 *
 * POR QUÉ ACÁ Y NO EN UNA PESTAÑA NUEVA. Son dos campos. Una pestaña
 * "Fidelización" con dos campos adentro es un lugar más donde buscar, y
 * la clínica ya tiene siete. Viven debajo de los interruptores de
 * notificaciones porque es el mismo asunto: qué les sale a los dueños.
 *
 * LA VISTA PREVIA NO ES ADORNO. Lo que se escribe acá se le manda a un
 * cliente por WhatsApp y no hay deshacer. El recuadro de abajo muestra el
 * mensaje terminado con datos de ejemplo —la misma función que arma el
 * mensaje real, no una imitación— así que si se lee raro, se ve antes de
 * mandarlo y no después.
 *
 * EL CAMPO DEL MENSAJE PROPIO ES PARA LA MINORÍA. La mayoría de clínicas
 * llena el beneficio y no vuelve. Por eso el beneficio va primero, grande
 * y con ejemplo, y la plantilla va después, marcada "opcional": el orden
 * dice cuál de los dos se espera que se use.
 */
function SeccionCumple({ cfg, upd }) {
  const plantilla = cfg.plantilla_cumple || '';
  const chequeo = validarPlantilla(plantilla);
  const ejemplo = previewCumple(cfg.promo_cumple, plantilla, cfg.clinica_nombre);

  return (
    <ConfigSection
      title="Saludo de cumpleaños"
      subtitle="Lo que se le escribe al dueño el día que su mascota cumple años"
    >
      <ConfigField
        label="Beneficio de cumpleaños"
        value={cfg.promo_cumple}
        onChange={upd('promo_cumple')}
        placeholder="20% en la tienda toda la semana"
      />
      <p style={{ margin: '-6px 2px 14px', fontSize: 11.5, lineHeight: 1.5, color: 'var(--text-faint)' }}>
        Se escribe tal cual en el mensaje, después de "Para celebrarlo le
        tenemos". Si lo dejas vacío, el saludo sale igual pero sin ofrecer
        nada: nunca queda la frase colgando.
      </p>

      <ConfigField
        label="Mensaje propio (opcional)"
        value={plantilla}
        onChange={upd('plantilla_cumple')}
        textarea
        placeholder="Déjalo vacío para usar el mensaje de arriba"
      />
      <p style={{ margin: '-6px 2px 10px', fontSize: 11.5, lineHeight: 1.5, color: 'var(--text-faint)' }}>
        Si escribes acá, este texto reemplaza el mensaje completo. Puedes usar{' '}
        {VARIABLES.map((v, i) => (
          <span key={v}>
            {i > 0 && ', '}
            <span className="mono" style={{ fontSize: 11 }}>{`{${v}}`}</span>
          </span>
        ))}
        {' '}y se cambian por los datos de cada mascota.
      </p>

      {/* El error dice QUÉ variable está mal y no "revisa el mensaje". El
          caso típico es un nombre casi correcto —{nombre} en vez de
          {mascota}— y sin verlo escrito no se encuentra. */}
      {!chequeo.ok && (
        <div style={{
          margin: '0 0 12px', padding: '9px 12px',
          background: 'var(--danger-soft)', border: '1px solid var(--danger-ring)',
          borderRadius: 'var(--r-md)', fontSize: 12, lineHeight: 1.5, color: 'var(--stone-800)',
        }}>
          {chequeo.desconocidas.length === 1 ? 'No existe la variable ' : 'No existen las variables '}
          {chequeo.desconocidas.map((v, i) => (
            <span key={v}>
              {i > 0 && ', '}
              <strong className="mono">{`{${v}}`}</strong>
            </span>
          ))}
          . Si guardas así, al dueño le llega el texto entre llaves tal cual.
          Las que existen son: {VARIABLES.map((v) => `{${v}}`).join(', ')}.
        </div>
      )}

      <div>
        <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6, letterSpacing: '0.02em', textTransform: 'uppercase' }}>
          Así le llega al dueño
        </label>
        <div style={{
          padding: '11px 13px',
          background: 'var(--verde-50)', border: '1px solid var(--verde-200)',
          borderRadius: 'var(--r-md)', fontSize: 13, lineHeight: 1.55,
          color: 'var(--stone-800)', whiteSpace: 'pre-wrap',
        }}>
          {ejemplo}
        </div>
        <p style={{ margin: '6px 0 0', fontSize: 11.5, color: 'var(--text-faint)' }}>
          Con datos de ejemplo. El mensaje real usa el nombre de la mascota,
          el del dueño y la edad que cumple.
        </p>
      </div>
    </ConfigSection>
  );
}
```

- [ ] **Step 4: Montarla y bloquear el guardado si la plantilla está mal**

En el bloque `tab === 'notif'` (línea 477), envolver lo que ya hay y agregar la sección:

```jsx
            {tab === 'notif' && (
              <>
                <ConfigSection title="Notificaciones" subtitle="Define cómo y cuándo recibir alertas del sistema">
                  <ToggleRow label="Recordatorios de vacuna automáticos" desc="Envía mensajes 7 días antes" value={cfg.notif_recordatorio_auto} onChange={updBool('notif_recordatorio_auto')}/>
                  <ToggleRow label="Notificaciones WhatsApp"             desc="Recibir alertas en tu teléfono"      value={cfg.notif_whatsapp} onChange={updBool('notif_whatsapp')}/>
                  <ToggleRow label="Notificaciones por correo"           desc="Resumen diario por email"            value={cfg.notif_email}    onChange={updBool('notif_email')}/>
                  <ToggleRow label="Sonidos de alerta"                   desc="Reproducir tonos para citas próximas" value={cfg.notif_sonido}   onChange={updBool('notif_sonido')}/>
                  <p style={{ margin: '6px 2px 0', fontSize: 11.5, color: 'var(--text-faint)' }}>
                    Recuerda pulsar <strong>Guardar cambios</strong> arriba para conservar estas preferencias.
                  </p>
                </ConfigSection>

                <SeccionCumple cfg={cfg} upd={upd}/>
              </>
            )}
```

Y en `guardar()` (línea 339), antes del `setGuardando(true)`:

```jsx
  const guardar = async () => {
    // Una variable inventada no rompe nada del lado nuestro: se guarda, y
    // el día del cumpleaños al dueño le llega "{nombre}" en medio del
    // saludo. Se frena acá, que es donde todavía se puede corregir.
    const chequeo = validarPlantilla(cfg.plantilla_cumple || '');
    if (!chequeo.ok) {
      alert(
        `El mensaje de cumpleaños usa ${chequeo.desconocidas.map((v) => `{${v}}`).join(', ')}, ` +
        `que no existe. Las variables válidas son: ${VARIABLES.map((v) => `{${v}}`).join(', ')}.`
      );
      return;
    }
    setGuardando(true);
```

El `alert` es el mismo recurso que ya usa esta función para el error de red (línea 347): no se introduce un sistema de avisos nuevo para un caso que la vista previa y el recuadro rojo ya hacen difícil de alcanzar.

- [ ] **Step 5: Probar a mano**

Run: `cd frontend && npm run dev`

En `http://localhost:3000/app/configuracion?tab=notif`:
1. La sección "Saludo de cumpleaños" aparece debajo de Notificaciones, con la vista previa ya armada y sin beneficio: `Hola Ángela, ¡hoy Noah cumple 3 años! 🎉 De parte de todo el equipo, un abrazo para los dos. 🐾`
2. Escribir `20% en la tienda toda la semana` en el beneficio → la vista previa cambia **mientras se escribe** a `... 🎉 Para celebrarlo le tenemos 20% en la tienda toda la semana. Los esperamos. 🐾`
3. Escribir en el mensaje propio `Feliz cumple {mascota}!` → la vista previa pasa a `Feliz cumple Noah!` (la plantilla gana, el beneficio deja de verse).
4. Cambiar a `Feliz cumple {nombre}!` → sale el recuadro rojo nombrando `{nombre}`, y **Guardar cambios** muestra el `alert` y no guarda.
5. Volver a `{mascota}`, guardar → "¡Guardado!".
6. Recargar la página → los dos campos siguen ahí. (Esto es lo que prueba que las columnas de la 017 existen de verdad; si la migración no corrió, el `PUT` falla con un error de columna desconocida.)
7. Vaciar el mensaje propio, guardar, recargar → vacío, y la vista previa vuelve al mensaje por defecto.

- [ ] **Step 6: Suite y build**

Run: `cd frontend && npm test && npm run build`
Esperado: PASS y `built in ...`.

- [ ] **Step 7: Commit**

```bash
git add frontend/src/pages/Configuracion.jsx
git commit -m "Configurar el beneficio y el mensaje de cumpleaños por clínica"
```

---

### Task 8: La solapa de Cumpleaños

**Files:**
- Create: `frontend/src/components/SolapasRecordatorios.jsx`
- Create: `frontend/src/components/SolapaCumples.jsx`
- Modify: `frontend/src/components/icons.jsx` — `IconGift`, después de `IconSyringe` (línea 109-116).
- Modify: `frontend/src/pages/Recordatorios.jsx` — import de `react-router-dom` y de los dos componentes nuevos (arriba), firma del componente (línea 356), `<Solapas>` como primer hijo de `<Page>` (línea 468), y un `export default` nuevo al final (después de la línea 631).
- Modify: `frontend/src/api/axios.js` — las mascotas fallecidas salen también de la lista de vacunas (`/recordatorios/vacunas`, líneas 619-632) y del contador del badge (`/recordatorios/pendientes`).
- Test: ninguno propio — no hay jsdom. Todo lo que decide ya está probado en las Tareas 3 y 4; estos dos archivos solo pintan. La verificación es el Step 8.

**Interfaces:**
- Consumes: `GET /recordatorios/cumples` → `{ items, sin_fecha }` y `POST /recordatorios/avisos` con `{ tipo: 'cumple', mascota_id, periodo, ... }` (Tarea 5). `msgCumple` (Tarea 4). `GET /configuracion` para `promo_cumple` / `plantilla_cumple` / `clinica_nombre` (Tarea 7).
- Produces:
  - `SolapasRecordatorios.jsx` → `export default function Solapas({ tab, onTab, cumples })`. `tab` es `'vacunas' | 'cumples'`; `onTab(id)` cambia de solapa; `cumples` es un número para el contador (por defecto `0`).
  - `SolapaCumples.jsx` → `export default function SolapaCumples({ tab, onTab })`.
  - `Recordatorios.jsx` → sigue exportando por defecto un componente sin props; `SolapaVacunas` queda interno.

- [ ] **Step 1: El icono**

En `frontend/src/components/icons.jsx`, después del bloque de `IconSyringe` (termina en la línea 116):

```jsx
export const IconGift = mkIcon(<>
  <rect x="3" y="8" width="18" height="13" rx="2"/>
  <line x1="12" y1="8" x2="12" y2="21"/>
  <line x1="3" y1="13" x2="21" y2="13"/>
  <path d="M12 8C12 8 10.5 3 7.5 3a2.5 2.5 0 0 0 0 5z"/>
  <path d="M12 8C12 8 13.5 3 16.5 3a2.5 2.5 0 0 1 0 5z"/>
</>);
```

- [ ] **Step 2: El conmutador de solapas**

Crear `frontend/src/components/SolapasRecordatorios.jsx`:

```jsx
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
 * El contador va solo en Cumpleaños y solo con los de HOY. En Vacunas no
 * se pone número porque el de vacunas ya está arriba, en el subtítulo del
 * Topbar y en los grupos; repetirlo en la solapa sería un tercer lugar
 * donde el mismo dato puede quedar desactualizado.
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
```

- [ ] **Step 3: La solapa de cumpleaños**

Crear `frontend/src/components/SolapaCumples.jsx`:

```jsx
import { useState, useEffect } from 'react';
import api from '../api/axios';
import { linkWhatsApp, normalizarTelefonoCO } from '../utils/whatsapp';
import { msgCumple } from '../recall/textos.js';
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
    }).catch((e) => console.warn('[cumples] no se registró el saludo:', e?.message));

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
        <Solapas tab={tab} onTab={onTab} cumples={deHoy.length}/>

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
```

- [ ] **Step 4: Convertir `Recordatorios.jsx` en dos solapas**

Tres cambios en `frontend/src/pages/Recordatorios.jsx`.

Primero, los imports. Después de la línea 1 (`import { useState, useEffect } from 'react';`):

```js
import { useSearchParams } from 'react-router-dom';
```

Y después de la línea 14 (`import { useEsMovil } from '../lib/useEsMovil';`):

```js
import Solapas from '../components/SolapasRecordatorios.jsx';
import SolapaCumples from '../components/SolapaCumples.jsx';
```

Segundo, la línea 356 pasa de

```js
export default function Recordatorios() {
```

a

```js
// Se renombra y deja de ser el export default: ahora es UNA de las dos
// solapas. Nada de su cuerpo cambia salvo el <Solapas> del Step siguiente.
// No se refactoriza nada más de este archivo en esta tarea: son 630 líneas
// que hoy funcionan y mezclar el cambio de solapas con una limpieza
// volvería imposible saber cuál de los dos rompió qué.
function SolapaVacunas({ tab, onTab }) {
```

Tercero, el conmutador como primer hijo de `<Page>`. La línea 468 (`      <Page>`) pasa a:

```jsx
      <Page>
        <Solapas tab={tab} onTab={onTab}/>
```

- [ ] **Step 5: El `export default` nuevo**

Pegar al final de `frontend/src/pages/Recordatorios.jsx`, después del `}` de la línea 631:

```jsx
/**
 * Elige solapa y nada más.
 *
 * El `?tab=cumples` existe para que la tarjeta del Dashboard y el badge
 * del menú puedan enlazar directo a los cumpleaños. Es el mismo mecanismo
 * que ya usa Configuracion.jsx con `?tab=plan`, incluido el borrado del
 * parámetro al cambiar de solapa: si quedara en la URL, recargar la
 * página devolvería siempre a la solapa del enlace y no a la que la
 * veterinaria estaba mirando.
 *
 * Cada solapa trae su propio Topbar. El subtítulo de vacunas cuenta
 * vacunas y el de cumpleaños cuenta cumpleaños; un Topbar compartido
 * tendría que decir las dos cosas siempre, y la mitad sería ruido.
 */
export default function Recordatorios() {
  const [params, setParams] = useSearchParams();
  const pedida = params.get('tab');
  const [tab, setTab] = useState(pedida === 'cumples' ? 'cumples' : 'vacunas');

  const irA = (id) => {
    setTab(id);
    if (params.has('tab')) { params.delete('tab'); setParams(params, { replace: true }); }
  };

  return tab === 'cumples'
    ? <SolapaCumples tab={tab} onTab={irA}/>
    : <SolapaVacunas tab={tab} onTab={irA}/>;
}
```

- [ ] **Step 6: Sacar a las fallecidas de la lista de vacunas**

Sin esto, una mascota marcada como fallecida desaparece de los cumpleaños pero sigue en la lista de vacunas, y la clínica recibe un recordatorio de refuerzo anual para un animal muerto. Es el mismo error que el campo vino a evitar.

En `frontend/src/api/axios.js`, la ruta `GET /recordatorios/vacunas` (líneas 619-632) pasa a:

```js
  { m: 'GET', re: /^\/recordatorios\/vacunas$/, fn: async ({ params = {} }) => {
    const dias = parseInt(params.dias) || 30;
    // `fallecido` entra en el select y el filtro se hace en JavaScript, y
    // no con `mascotas!inner(...)` + `.eq('mascotas.fallecido', false)`:
    // el hint de inner join cambia la forma de la respuesta para TODAS las
    // filas, incluidas las que tienen `mascota_id` nulo, que hoy se
    // devuelven con nombre null y así seguirían. Filtrar acá cuesta una
    // línea y no cambia nada más.
    const rows = unwrap(await supabase.from('vacunas')
      .select('*, mascotas(nombre,especie,raza,fallecido,duenos(nombre,telefono))')
      .gte('proxima_dosis', hoy()).lte('proxima_dosis', masDias(dias))
      .order('proxima_dosis', { ascending: true }));
    const vivas = rows.filter((v) => !v.mascotas?.fallecido);
    const avisos = await ultimoAvisoPorVacuna(vivas.map((v) => v.id));
    return vivas.map((v) => {
      const m = v.mascotas || {}; const d = m.duenos || {}; const { mascotas, ...r } = v;
      return { ...r, mascota_nombre: m.nombre ?? null, especie: m.especie ?? null, raza: m.raza ?? null,
               dueno_nombre: d.nombre ?? null, dueno_telefono: d.telefono ?? null,
               avisado_at: avisos.get(v.id) ?? null };
    });
  }},
```

Y en `GET /recordatorios/pendientes` (la versión que dejó la Tarea 5), la consulta de urgentes pasa a traer la mascota y filtrar igual, para que el badge y la lista cuenten lo mismo:

```js
  { m: 'GET', re: /^\/recordatorios\/pendientes$/, fn: async () => {
    const [urgentesRaw, cumples] = await Promise.all([
      supabase.from('vacunas').select('id, mascotas(fallecido)')
        .gte('proxima_dosis', hoy()).lte('proxima_dosis', masDias(7)).then(unwrap),
      contarCumplesHoy(),
    ]);
    // Un badge que cuenta una vacuna que la lista no muestra es un badge
    // que nunca se puede bajar a cero.
    const urgentes = urgentesRaw.filter((v) => !v.mascotas?.fallecido);
    if (urgentes.length === 0) return { urgentes: 0, cumples };
    const avisados = await avisosRecientes(urgentes.map((v) => v.id));
    return { urgentes: urgentes.filter((v) => !avisados.has(v.id)).length, cumples };
  }},
```

- [ ] **Step 7: Suite y build**

Run: `cd frontend && npm test && npm run build`
Esperado: PASS y `built in ...`. El build es el que importa en esta tarea: un import circular o un nombre mal escrito entre los tres archivos no lo ve ningún test.

- [ ] **Step 8: Probar a mano, con un cumpleaños de verdad**

Primero fabricar el caso en el SQL Editor. Hoy no cumple años ninguna mascota, así que sin esto no hay nada que mirar. `<ID_A>` y `<ID_B>` son dos `id` que salen de la primera consulta; **anotar su `fecha_nacimiento` original antes de pisarla**, porque el último paso la devuelve.

```sql
-- Guardar el valor de antes ANTES de pisarlo.
select id, nombre, fecha_nacimiento from public.mascotas order by id limit 5;

-- Una que cumple HOY y tiene 3 años.
update public.mascotas
   set fecha_nacimiento = (current_date - interval '3 years')::date
 where id = <ID_A>;

-- Una que cumplió hace 2 días y tiene 1 año (prueba el singular "1 año"
-- y el tiempo verbal en pasado).
update public.mascotas
   set fecha_nacimiento = (current_date - interval '1 year' - interval '2 days')::date
 where id = <ID_B>;
```

Run: `cd frontend && npm run dev`

En `http://localhost:3000/app/recordatorios`:
1. Arriba hay dos solapas; Vacunas está activa y la lista de vacunas es la de siempre.
2. La solapa Cumpleaños trae el contador en `1` (solo el de hoy; el de hace dos días no cuenta).
3. Entrar a Cumpleaños → dos filas. La primera con badge "Hoy", a opacidad llena, dice `Cumplió 3 años hoy`. La segunda apagada, `Cumplió 1 año hace 2 días`.
4. Pulsar **Saludar** en la de hoy → se abre WhatsApp Web con el mensaje armado, y la fila se marca "Saludado" sin recargar.
5. Confirmar en el SQL Editor que quedó la constancia:
   ```sql
   select tipo, mascota_id, periodo, mascota_nombre, left(mensaje, 60) as mensaje
     from public.avisos where tipo = 'cumple' order by enviado_at desc limit 3;
   ```
   Esperado: una fila, `tipo = cumple`, `periodo` = el año en curso, y el mensaje con el beneficio que se configuró en la Tarea 7.
6. Recargar la pestaña → la fila sigue con "Saludado" (ahora viene del cruce contra `avisos`, no del estado optimista).
7. Pulsar **Abrir chat** en esa misma fila → WhatsApp se abre otra vez, la consola del navegador muestra `[cumples] no se registró el saludo: Esta mascota ya recibió su saludo de cumpleaños este año.` y **no** aparece una segunda fila en `avisos`. Esto es lo que prueba que el índice único de la 017 está haciendo su trabajo.
8. Pulsar **Saludar** en la de hace 2 días → el mensaje dice `cumplió 1 año`, sin la palabra "hoy".
9. Marcar la mascota de hoy como fallecida (Tarea 6) y volver a entrar a Cumpleaños → desaparece de la lista, y el contador de la solapa baja. Desmarcarla.
10. Devolver las dos fechas de nacimiento a su valor original.

- [ ] **Step 9: Commit**

```bash
git add frontend/src/components/SolapasRecordatorios.jsx \
        frontend/src/components/SolapaCumples.jsx \
        frontend/src/components/icons.jsx \
        frontend/src/pages/Recordatorios.jsx \
        frontend/src/api/axios.js
git commit -m "Agregar la solapa de cumpleaños a Recordatorios"
```

---

### Task 9: El aviso en el Dashboard y en el menú

**Files:**
- Modify: `frontend/src/pages/Dashboard.jsx` — import de `useAuth` (después de la línea 3), objeto de respaldo (116-119) y la tarjeta (después del aviso de vacunas urgentes, que termina en la línea 174).
- Modify: `frontend/src/components/Sidebar.jsx` — estado `cumples` (junto a `urgentes`, línea ~45), su carga (el `useEffect` de las líneas ~48-62) y la cuenta del badge (línea 134).
- Test: ninguno propio, sin jsdom. Verificación a mano en el Step 5.

**Interfaces:**
- Consumes: `GET /dashboard` → `cumplesHoy` y `GET /recordatorios/pendientes` → `{ urgentes, cumples }`, los dos de la Tarea 5. La solapa `?tab=cumples` de la Tarea 8.
- Produces: nada que consuma otra tarea. Es la última pieza de interfaz.

- [ ] **Step 1: El respaldo del Dashboard**

En `frontend/src/pages/Dashboard.jsx`, el objeto de la línea 116 pasa a:

```js
  const stats = datos || {
    citasHoy: 0, atendidosHoy: 0, citasAyer: 0, totalMascotas: 0, mascotasNuevasMes: 0,
    vacunasProximas: 0, vacunasUrgentes: 0, cumplesHoy: 0, citasDelDia: [], semana: [], especies: [], semanaHoy: -1,
  };
```

Sin la clave, cuando `/dashboard` falla y `datos` queda nulo, `stats.cumplesHoy` es `undefined` y `undefined > 0` es `false`: la tarjeta no se dibuja y no se rompe nada. Se agrega igual porque este objeto es la lista escrita de lo que el Dashboard espera recibir, y una clave que falta ahí es una pista falsa para quien lea después.

- [ ] **Step 2: El import de `useAuth`**

Después de la línea 3 de `frontend/src/pages/Dashboard.jsx` (`import api from '../api/axios';`):

```js
import { useAuth } from '../lib/AuthContext';
```

Y dentro del componente, al lado de los otros hooks:

```js
  const { tieneModulo } = useAuth();
```

- [ ] **Step 3: La tarjeta**

Pegar en `frontend/src/pages/Dashboard.jsx` justo después del bloque `{stats.vacunasUrgentes > 0 && (...)}` (termina en la línea 174):

```jsx
        {/* POR QUÉ SE PIDE EL MÓDULO ACÁ. `/dashboard` cuenta cumpleaños
            para todos los planes —leer `mascotas` lo permite la RLS de
            cualquier plan— pero la pantalla para saludar está detrás del
            módulo de recordatorios. Sin esta condición, una clínica en plan
            Esencial leería "2 mascotas cumplen años hoy", pulsaría Saludar
            y aterrizaría en una pantalla de venta. Prometer y cobrar en el
            mismo clic es la forma más rápida de que no vuelva a creernos.

            Verde y no rojo, al contrario del aviso de vacunas de arriba:
            esto no es una urgencia, es una oportunidad. Si las dos cosas se
            ven igual, la veterinaria deja de distinguir qué tiene que
            atender ya. */}
        {tieneModulo('recordatorios') && stats.cumplesHoy > 0 && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px',
            background: 'linear-gradient(90deg, var(--verde-50), transparent 80%)',
            border: '1px solid var(--verde-200)', borderRadius: 'var(--r-lg)', marginBottom: 16,
          }}>
            <div style={{ width: 28, height: 28, borderRadius: 8, background: 'var(--surface)', border: '1px solid var(--verde-200)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: 'var(--verde-600)' }}>
              <IconGift size={14}/>
            </div>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--stone-800)' }}>
              <strong style={{ color: 'var(--verde-700)' }}>
                {stats.cumplesHoy === 1 ? '1 mascota cumple años hoy' : `${stats.cumplesHoy} mascotas cumplen años hoy`}
              </strong>
              {' '}· un mensaje al dueño vale más que un descuento
            </p>
            <div style={{ flex: 1 }}/>
            <button onClick={() => navigate('/app/recordatorios?tab=cumples')} style={{
              fontSize: 12, fontWeight: 600, padding: '4px 10px', borderRadius: 6,
              background: 'var(--surface)', border: '1px solid var(--verde-200)', color: 'var(--verde-700)', cursor: 'pointer',
              display: 'inline-flex', alignItems: 'center', gap: 4,
            }}>Saludar <IconArrowRight size={12}/></button>
          </div>
        )}
```

Y agregar `IconGift` al import de iconos (líneas 10-14):

```js
import {
  IconCalendar, IconCheckCircle, IconPaw, IconSyringe,
  IconWhatsApp, IconPlus, IconAlert, IconArrowRight, IconGift,
  SpeciesAvatar, especieCfg,
} from '../components/icons';
```

- [ ] **Step 4: El badge del menú**

En `frontend/src/components/Sidebar.jsx`, al lado de `const [urgentes, setUrgentes] = useState(0);`:

```js
  // Los cumpleaños de HOY, no la cola de 3 días. Un badge que sigue
  // encendido tres días después es un badge que se aprende a ignorar: es
  // el mismo razonamiento por el que `urgentes` descuenta las vacunas ya
  // avisadas.
  const [cumples, setCumples] = useState(0);
```

El `useEffect` que carga el contador pasa a:

```js
  useEffect(() => {
    if (!verRecordatorios) { setUrgentes(0); setCumples(0); return; }
    let vivo = true;
    const cargar = () => api.get('/recordatorios/pendientes')
      .then(res => {
        if (!vivo) return;
        setUrgentes(res.data?.urgentes || 0);
        setCumples(res.data?.cumples || 0);
      })
      .catch(() => {});
    cargar();
    // Sin websockets: se refresca al volver a la pestaña y cada 5 minutos,
    // que para un contador de vacunas es más que suficiente.
    const alVolver = () => { if (document.visibilityState === 'visible') cargar(); };
    document.addEventListener('visibilitychange', alVolver);
    const t = setInterval(cargar, 5 * 60 * 1000);
    return () => { vivo = false; document.removeEventListener('visibilitychange', alVolver); clearInterval(t); };
  }, [verRecordatorios]);
```

Y la línea 134:

```js
          // Un solo número para las dos solapas. Separar el badge en dos
          // pediría dos entradas de menú, y Recordatorios es un lugar, no
          // dos: lo que el badge contesta es "¿tengo algo pendiente ahí?".
          const count = id === 'recordatorios' ? urgentes + cumples : 0;
```

- [ ] **Step 5: Probar a mano**

Con el caso de la Tarea 8 Step 8 todavía montado (una mascota que cumple hoy), `cd frontend && npm run dev`:

1. En `http://localhost:3000/app` aparece la tarjeta verde debajo del aviso rojo de vacunas (o sola, si no hay vacunas urgentes), diciendo `1 mascota cumple años hoy`.
2. Pulsar **Saludar** → cae en Recordatorios con la solapa Cumpleaños abierta.
3. Cambiar a la solapa Vacunas → el `?tab=cumples` desaparece de la URL. Recargar → queda en Vacunas.
4. El badge del menú lateral, al lado de Recordatorios, es `urgentes + 1`.
5. Borrar la fecha de nacimiento de esa mascota (o devolverla a la original) y recargar → la tarjeta verde desaparece y el badge vuelve a `urgentes`.

- [ ] **Step 6: Suite y build**

Run: `cd frontend && npm test && npm run build`
Esperado: PASS y `built in ...`.

- [ ] **Step 7: Commit**

```bash
git add frontend/src/pages/Dashboard.jsx frontend/src/components/Sidebar.jsx
git commit -m "Avisar los cumpleaños del día en el Dashboard y en el menú"
```

---

### Task 10: Verificación en producción y cierre

Esta tarea no escribe código de la función: cierra el trabajo. Hasta acá todo se probó contra la base de desarrollo del navegador local; lo que falta es lo que la memoria `feedback_promesas_verificadas` exige — que lo que se dice que funciona esté rastreado al SQL que lo cumple.

**Files:**
- Modify: `/Users/emmanuelvv/.claude/projects/-Users-emmanuelvv-Desktop-CLAUDE-PROYECTOS/memory/project_vetaapp.md`
- Test: la suite completa, el build, y las consultas de abajo contra la base real.

**Interfaces:**
- Consumes: todo lo anterior.
- Produces: nada de código.

- [ ] **Step 1: Confirmar que la 017 está aplicada en la base real**

En el SQL Editor de Supabase (proyecto `jpynwxazlvsphoqubrnx`), una sola consulta que devuelva todo en una fila:

```sql
select
  (select count(*) from information_schema.columns
    where table_schema='public' and table_name='avisos'
      and column_name in ('tipo','mascota_id','periodo'))            as cols_avisos,
  (select count(*) from information_schema.columns
    where table_schema='public' and table_name='mascotas'
      and column_name='fallecido')                                   as col_fallecido,
  (select count(*) from information_schema.columns
    where table_schema='public' and table_name='configuracion'
      and column_name in ('promo_cumple','plantilla_cumple'))        as cols_config,
  (select count(*) from pg_indexes
    where schemaname='public' and indexname='idx_avisos_cumple_anual') as indice,
  (select count(*) from pg_constraint where conname='avisos_tipo_check') as check_tipo;
```

Esperado: `3 | 1 | 2 | 1 | 1`. Cualquier cero significa que la 017 no corrió entera y hay que volver a la Tarea 1.

- [ ] **Step 2: Merge a `main` y despliegue**

```bash
# Anotar el nombre del bundle que se está sirviendo AHORA, para poder
# comparar después del despliegue.
curl -s https://vetaapp.veta-co.workers.dev/ | grep -o 'assets/index-[^.]*\.js'

git checkout main && git pull
git merge --no-ff recall-cumpleanos -m "Motor de recall: cumpleaños de mascota"
git push
```

Esperar el build de Cloudflare y comprobar que sirve el bundle nuevo, no el viejo del caché:

```bash
curl -s https://vetaapp.veta-co.workers.dev/ | grep -o 'assets/index-[^.]*\.js'
curl -sI https://vetaapp.veta-co.workers.dev/assets/index-XXXX.js | grep -i 'http/\|content-type'
```

Esperado: el nombre del asset cambió respecto al que se anotó antes del merge (reemplazar `index-XXXX.js` por el nombre nuevo en el segundo comando). Pedir el asset directo tiene que dar `200` y `application/javascript`; si da `200 text/html` es el fallback del SPA y el archivo **no** existe: el despliegue no terminó o sirvió otra cosa.

- [ ] **Step 3: La prueba de punta a punta, en producción**

Con la cuenta real, en el dominio de producción:

1. Ajustes → Notificaciones → escribir un beneficio, ver la vista previa, guardar.
2. Poner la fecha de nacimiento de una mascota de prueba en el día de hoy de hace N años, desde su ficha (no por SQL: así se prueba también que `parseMascotaBody` no rompió el guardado de la ficha).
3. Dashboard → aparece la tarjeta verde.
4. Saludar → se abre WhatsApp con el mensaje y el beneficio.
5. Volver a intentar → el chat se abre, no se duplica la fila en `avisos`.
6. Marcar la mascota como fallecida → desaparece de Cumpleaños **y** de Vacunas.
7. Dejar la mascota como estaba: desmarcar `fallecido` y devolver la fecha de nacimiento.

```sql
-- La constancia de que el punto 4 y el 5 hicieron lo que se dice.
select tipo, mascota_id, periodo, enviado_at
  from public.avisos where tipo = 'cumple'
 order by enviado_at desc limit 5;
```

Esperado: exactamente **una** fila por (mascota, año), sin importar cuántas veces se pulsó el botón.

- [ ] **Step 4: Actualizar la memoria**

En `project_vetaapp.md`, agregar al bloque de lo verificado en producción una línea con el estado real y la fecha, en la misma forma que la que ya existe sobre los PDFs (12 MB / 7 por mascota). Tiene que decir: la 017 corrida, el saludo de cumpleaños con ventana de 4 días, un saludo por mascota y por año garantizado por `idx_avisos_cumple_anual`, el beneficio y la plantilla por clínica en `configuracion`, y `mascotas.fallecido` sacando a la mascota de los dos tipos de recordatorio.

No se escribe "queda listo el motor de recall": lo que quedó es la primera pieza. Decir más de lo que corrió es exactamente lo que `feedback_promesas_verificadas` prohíbe.

- [ ] **Step 5: Limpieza**

```bash
git branch -d recall-cumpleanos
git push origin --delete recall-cumpleanos
```

Borrar la rama solo **después** de que el Step 3 pasó en producción. Mientras la verificación no esté hecha, la rama es la única copia separada de este trabajo.
