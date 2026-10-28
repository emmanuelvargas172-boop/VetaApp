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
