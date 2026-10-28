# Motor de recall · cumpleaños de la mascota · diseño

Que `avisos` deje de ser la memoria de las vacunas y pase a ser la memoria
de **todo lo que la clínica le escribe al dueño**, y que el primer tipo
nuevo que la estrene sea el cumpleaños de la mascota, con el beneficio que
la veterinaria ofrezca en su tienda.

Escrito el 2026-10-28. Nace de un pedido del dueño después de mirar la
competencia: *"poner el cumpleaños de la mascota y recordárselo a la
veterinaria para escribirle al dueño de que tiene descuento en la petshop
que la veterinaria maneja"*, dentro de un encuadre más grande que dio en la
misma sesión: *"lo que yo quiero es un software para fidelización de los
clientes"*.

---

## 1. El problema

VetaApp tiene hoy un solo recall: la vacuna. `Recordatorios.jsx` lee
`vacunas.proxima_dosis`, calcula días, agrupa por urgencia y abre WhatsApp.
Funciona, y la tabla `avisos` (`006_avisos.sql`) le da memoria para no
escribirle al mismo dueño tres veces.

El problema es que esa memoria está casada con la vacuna. La FK es
`vacuna_id`, la vista de apoyo `avisos_ultimo` filtra `where vacuna_id is
not null`, y la ruta `POST /recordatorios/avisos` solo sabe insertar
vacunas. Cualquier motivo nuevo para escribirle al dueño —cumpleaños,
desparasitación, baño, recompra del alimento— no tiene dónde anotarse.

Y la fidelización vive justamente en esos motivos. Una vacuna vencida es
una obligación clínica; un saludo de cumpleaños con un beneficio en la
tienda es una razón para volver cuando no hay nada roto. La diferencia
entre un software de gestión y uno de fidelización es si existe el segundo.

### Lo que ya está construido

Media función está hecha y nadie la usa:

- `mascotas.fecha_nacimiento` existe desde `011_ficha_completa.sql:55`,
  en formato ISO `YYYY-MM-DD` garantizado por el CHECK
  `mascotas_fecha_nacimiento_iso`.
- `ModalMascota.jsx` ya captura ese campo y ya deriva la edad con
  `edadDesde()`.
- El importador ya la mapea (`importador/nucleo/plan.js:265`).
- `avisos` ya es la memoria, y `utils/whatsapp.js` ya es donde viven los
  textos que salen a nombre de la clínica.

El dato está. Lo que falta es leerlo y una tabla que sepa anotar algo que
no sea una vacuna.

---

## 2. Qué se mira de la competencia, y qué no

Se revisó OkVet (`okvet.co` y su sistema en `sys.okvet.co`) con el MCP del
navegador. Su ficha de mascota guarda veinte campos: género, color, talla,
estado reproductivo, temperamento, fallecido, alertas clínicas, alimento y
su cantidad y frecuencia, vivienda, frecuencia de baño, productos de baño,
último calor.

**No se copian los veinte.** La mayoría son relleno de ficha. De esa lista
este diseño toma **uno solo**, y por una razón que no es de paridad:

- **`fallecido`**, porque sin esa bandera el primer mensaje automático que
  mande VetaApp le va a desear feliz cumpleaños a un perro muerto. Eso no
  es un bug cosmético: quema al cliente para siempre, y es el riesgo que
  nace el día que se automatiza el saludo.

Los otros quedan registrados para un proyecto aparte. El más valioso —y el
que OkVet guarda sin explotar— es la terna **alimento + cantidad +
frecuencia**, porque con marca, kilos y consumo diario se calcula cuándo se
le acaba el concentrado, y eso es recompra recurrente en la tienda. Pero
esos campos no sirven a nada hasta que exista el recall de recompra, que no
está en este alcance.

De su interfaz sí se toma una idea para más adelante: el panel **"Mensajes
al propietario"** dentro de la ficha de la mascota. El historial de qué le
escribiste vive junto al historial clínico. La generalización de `avisos`
que hace este diseño es exactamente lo que ese panel necesitaría.

---

## 3. Decisiones tomadas

Las cuatro del dueño, en el orden en que las tomó:

1. **Alcance recortado.** El motor de recall, la pantalla de cumpleaños y
   `fallecido`. Los demás campos de ficha, fuera.
2. **Dónde se ve:** *"grupo dentro de recordatorio pero también que
   aparezca en el dashboard"*. Las dos cosas.
3. **Cómo se configura el mensaje:** *"una mezcla entre la 1 y la 2
   dependiendo la veterinaria"* — campo de beneficio simple, con la opción
   de reemplazar la plantilla entera.
4. **La ventana:** solo el día exacto. No se listan cumpleaños próximos.

Y una quinta, técnica, tomada durante el diseño: **se generaliza `avisos`
en vez de crear una tabla nueva.**

### Por qué se generaliza `avisos` y no se crea otra tabla

Una tabla `avisos_cumple` aparte tendría riesgo cero para las vacunas y una
migración trivial. Se descartó porque deja dos memorias de la misma cosa.
La pregunta que la fidelización necesita responder es *"¿qué le hemos
escrito a este dueño?"*, y con dos tablas esa pregunta ya necesita un
`union`. Con los seis recalls que este motor existe para habilitar, son
seis tablas, seis rutas y seis uniones.

El proyecto ya pagó el costo de pensar la memoria una vez en la 006.
Duplicarla por un tipo nuevo es el camino a las seis tablas.

### Lo que se verificó antes de diseñar, y una corrección

Tres hechos se comprobaron contra producción, no contra el repositorio:

- **`configuracion` existe en producción** con 17 columnas y 2 filas, pero
  **ninguna migración la crea**. Se la referencia en cinco migraciones
  (`002`, `004`, `005`, `007`, `015`) y en `axios.js:785`, y nunca se la
  define. Es deriva de esquema. Ver sección 8.
- **`avisos` está detrás de `tiene_modulo('recordatorios')`**
  (`006_avisos.sql`), que solo es cierto para los planes `completo` y
  `facturacion`. El cumpleaños hereda ese muro.
- **La vista `avisos_ultimo` NO se rompe** al generalizar la tabla.
  Durante el diseño se afirmó lo contrario y era falso: la vista filtra
  `where vacuna_id is not null`, y las filas de cumpleaños van con
  `vacuna_id` nulo, así que quedan excluidas solas. La vista se queda como
  está y no se toca.

---

## 4. El modelo de datos — migración 017

### `mascotas`

```sql
alter table public.mascotas
  add column if not exists fallecido boolean not null default false;
```

Sin `fecha_fallecimiento`. Nada la necesita todavía.

### `avisos` — tres columnas

```sql
alter table public.avisos
  add column if not exists tipo       text not null default 'vacuna',
  add column if not exists mascota_id bigint references public.mascotas(id) on delete set null,
  add column if not exists periodo    text;

alter table public.avisos drop constraint if exists avisos_tipo_check;
alter table public.avisos add  constraint avisos_tipo_check
  check (tipo in ('vacuna', 'cumple'));
```

El `default 'vacuna'` es lo que hace segura la migración: las filas que ya
existen en producción quedan clasificadas bien sin un `update` de backfill
y sin una ventana en la que la columna esté nula.

`on delete set null` en `mascota_id` por el mismo motivo que `vacuna_id` lo
tiene en la 006: el aviso ya salió, y el historial de a quién se le
escribió no puede desaparecer porque alguien borre la mascota. Por eso la
tabla también copia `mascota_nombre`, `dueno_nombre` y `telefono`.

### El índice antirrepetición

```sql
create unique index if not exists idx_avisos_cumple_anual
  on public.avisos (user_id, mascota_id, tipo, periodo)
  where tipo = 'cumple' and mascota_id is not null and periodo is not null;
```

Es la garantía dura de **un saludo por mascota por año**. La pantalla puede
equivocarse; la base no. Es el mismo bug que la 006 vino a arreglar para
vacunas —*"al día siguiente la lista salía igual y el mismo dueño recibía
el mismo mensaje tres veces"*— y acá se resuelve en el motor, no en la
vista.

Parcial por tres razones, todas necesarias:

- **`tipo = 'cumple'`** para no tocar las filas de vacuna, que sí pueden
  repetirse legítimamente (una vacuna se avisa varias veces).
- **`mascota_id is not null`** para que dos mascotas borradas, ambas con
  `mascota_id` en null por el `on delete set null`, no choquen entre sí.
- **`periodo is not null`** por lo mismo del lado de las filas viejas.

#### Por qué `periodo` es una columna y no `extract(year from enviado_at)`

Porque no se puede indexar. `enviado_at` es `timestamptz` y
`extract(year from timestamptz)` **no es inmutable** en Postgres: su
resultado depende del `TimeZone` de la sesión, así que el motor rechaza
usarla en un índice. Una columna `text` con `'2026'` que escribe la
aplicación es explícita, inmutable e indexable.

`periodo` guarda **el año del cumpleaños que se está saludando, no el año
en que se manda el mensaje.** La diferencia importa por la cola de tres
días de la sección 7: un cumpleaños del 31 de diciembre que se saluda el 2
de enero se anota con `periodo = '2026'`, el año del cumpleaños. Si se
anotara el año de hoy (`'2027'`), el índice único dejaría saludar a esa
misma mascota otra vez en diciembre de 2027, que es exactamente lo que el
índice existe para impedir.

### `configuracion` — dos columnas

```sql
alter table public.configuracion
  add column if not exists promo_cumple     text,
  add column if not exists plantilla_cumple text;
```

### RLS: no se toca

Las políticas de `avisos` y `mascotas` son **por tabla**
(`auth.uid() = user_id`), no por columna, así que las columnas nuevas
quedan protegidas por lo que ya existe. Es el mismo razonamiento que dejó
escrito la 011 cuando agregó `cedula` y `telefono2`.

El muro de `tiene_modulo('recordatorios')` sigue en pie, lo que significa
que **el cumpleaños queda dentro del módulo pago** (planes `completo` y
`facturacion`). Es coherente —es una función de Recordatorios— y es una
decisión de negocio reversible cambiando una línea de `tiene_modulo()`.

---

## 5. La lógica — dos módulos puros

En este proyecto **no hay jsdom**: `vitest` corre sin entorno de navegador,
y los tests existentes solo prueban funciones puras exportadas
(`Historias.test.jsx:1-10` documenta el patrón y por qué hace falta mockear
`lib/supabase.js`). De ahí la regla que ya dejó escrita
`SubirArchivo.jsx:12-14`: **lo que no se pueda probar no puede decidir
nada.**

Por eso las decisiones viven en dos módulos sin React, espejo de
`archivos/limites.js` + `archivos/textos.js`.

### `frontend/src/recall/cumples.js`

```js
DIAS_COLA                                 // 3 — la ventana es hoy + 3 días atrás
fechaDelCumple(fecha_nacimiento, hoyISO)  // el ISO del cumpleaños celebrado, o null
periodoDe(fechaCumpleISO)                 // '2026' — el año DEL CUMPLEAÑOS
diasDesdeCumple(fecha_nacimiento, hoyISO) // 0 = hoy, 1..3 = la cola, null = fuera
edadQueCumple(fecha_nacimiento, hoyISO)
sufijosVentana(hoyISO)                    // ['10-28','10-27',…] para el like de PostgREST
traducirErrorAviso(mensaje)               // 23505 → castellano; null si no lo conoce
```

`fechaDelCumple` es la función de la que cuelga todo lo demás: resuelve el
29 de febrero, resuelve el cruce de año de la cola, y le da a `periodoDe`
el dato correcto. `diasDesdeCumple` devolviendo `0` es lo que cuentan el
badge y el Dashboard; `1..3` es la cola rescatable.

Tres reglas explícitas. Cada una es un bug si se deja implícita:

**29 de febrero.** Una mascota nacida el 29/02 no cumple años tres de cada
cuatro. Regla: **en año no bisiesto se saluda el 1 de marzo.** Elegir una
fecha y escribirla acá es lo que evita que el caso se descubra en 2027 en
producción.

**Edad 0 no es cumpleaños.** Si `fecha_nacimiento` es hoy mismo, la mascota
nació hoy, no cumple años. Se excluye `edad < 1`. Sin esta regla, registrar
un cachorro recién nacido dispara un "cumple 0 años".

**Fecha futura o nula queda fuera.** El CHECK de la 011 garantiza el
formato o `null`, no que la fecha sea pasada.

`traducirErrorAviso` devuelve `null` ante un error que no reconoce, igual
que `traducirErrorSql` en `archivos/limites.js`: un error nuevo tiene que
salir crudo y no disfrazado de otro.

### `frontend/src/recall/textos.js`

```js
VARIABLES                  // ['mascota','dueno','edad','promo','clinica']
EJEMPLO                    // { mascota:'Noah', dueno:'Ángela', edad:3, dias:0 }
msgCumple({ mascota, dueno, edad, dias, promo, clinica, plantilla })
validarPlantilla(texto)    // { ok, desconocidas: [...] }
previewCumple(promo, plantilla, clinica)  // el mensaje con EJEMPLO, para Ajustes
```

`VARIABLES` es **una sola lista** que alimenta al validador y al texto de
ayuda de Ajustes. Mismo truco que `TIPOS` en `archivos/textos.js`: así la
ayuda no puede mentir sobre lo que el validador acepta.

Acá aterriza la mezcla que pidió el dueño:

- `plantilla_cumple` vacía → plantilla por defecto del código, con
  `promo_cumple` interpolada. Es el camino de la clínica que no quiere
  pensar en esto.
- `plantilla_cumple` con texto → **gana y reemplaza el mensaje entero**. Es
  el camino de la que quiere su propia voz.

Sin perilla ni bandera por clínica: **el campo lleno decide**. Se pasa de
un modo al otro borrando el campo.

Textos por defecto:

> **Con beneficio:** Hola Ángela, ¡hoy Noah cumple 3 años! 🎉 Para
> celebrarlo le tenemos 20% en la tienda toda la semana. Los esperamos. 🐾
>
> **Sin beneficio:** Hola Ángela, ¡hoy Noah cumple 3 años! 🎉 De parte de
> todo el equipo, un abrazo para los dos. 🐾

El beneficio vacío **quita la frase completa**; no deja "le tenemos ."
colgando. Y `1 año` va en singular, que es el bug que ya se arregló una vez
en `subtituloPaciente`.

**El `dias` cambia el tiempo verbal, y por eso es un parámetro.** La cola de
tres días de la sección 7 significa que el mensaje se puede estar mandando
dos días después. "¡Hoy Noah cumple 3 años!" mandado un 15 de marzo por un
cumpleaños del 13 es un mensaje que el dueño sabe que está mal, y lo que
comunica es que la clínica no mira lo que manda:

- `dias === 0` → `¡hoy Noah cumple 3 años!`
- `dias > 0` → `¡Noah cumplió 3 años!` — sin referencia al día. No se
  escribe "cumplió hace 2 días": el dueño no necesita que le recuerden que
  el saludo llegó tarde.

La plantilla propia no tiene este problema porque la escribe la clínica; la
variable `{edad}` interpola el número y el tiempo verbal lo pone ella.

---

## 6. Las rutas — `api/axios.js`

**`GET /recordatorios/cumples`**
Mascotas con `fallecido = false` cuyo `fecha_nacimiento` cae en la ventana,
con el dueño pegado por el join que ya usa `/recordatorios/vacunas`.

La ventana son **cuatro días**: hoy y los tres anteriores de la cola. La
consulta arma un `or` de cuatro patrones `like '%-MM-DD'` —uno por día—,
calculados en JavaScript, que es donde vive la regla del 29 de febrero. El
1 de marzo de un año no bisiesto, el patrón de ese día trae además
`%-02-29`, así que la ventana puede llegar a cinco patrones.

Cada fila sale con `dias_desde` (0 = hoy) y con `saludado_at`, que se
obtiene cruzando contra `avisos` por `(mascota_id, tipo, periodo)` — y el
`periodo` de cada fila es el de **su** cumpleaños, no el del año corriente,
por lo dicho en la sección 4.

El `like` con comodín al principio no usa índice. Es correcto para el
tamaño de estas tablas —la clínica más grande tiene cientos de mascotas— y
no se agrega un índice de expresión hasta que algo lo pida.

**`POST /recordatorios/avisos`**
Hoy solo acepta `vacuna_id` (`axios.js:636`). Se extiende con `tipo`,
`mascota_id` y `periodo`, **dejando `tipo: 'vacuna'` por defecto** para que
las llamadas que ya existen sigan funcionando sin tocarlas. Traduce el
`23505` del índice único.

**`GET /recordatorios/pendientes`**
Hoy devuelve `{ urgentes }`. Pasa a `{ urgentes, cumples }`, que es lo que
alimenta el badge del menú y la tarjeta del Dashboard.

---

## 7. La interfaz

### `Recordatorios.jsx` — dos solapas

`Vacunas | Cumpleaños`. La solapa de vacunas queda igual. La de cumpleaños
tiene **fila propia** con el mismo vocabulario visual —avatar de especie,
mascota, dueño, botón de WhatsApp, el "ya saludado"—, pero no reusa
`RecordatorioRow`: esa fila calcula días a partir de `proxima_dosis` y
arrastra la casilla del envío en tanda, y un cumpleaños no tiene ninguna de
las dos cosas. Compartirla pediría cuatro condicionales adentro.

El conmutador de solapas vive en un archivo aparte
(`components/SolapasRecordatorios.jsx`) porque lo necesitan los dos lados;
dentro de `Recordatorios.jsx` haría un import circular con la solapa de
cumpleaños.

**El estado vacío es la pantalla principal, no el caso raro.** Con la
ventana en el día exacto, la mayoría de los días no cumple nadie. Si eso se
ve como un error, la clínica deja de abrir la solapa. El vacío dice dos
cosas útiles: que hoy no cumple ninguna mascota, y **cuántas mascotas no
tienen fecha de nacimiento cargada** — porque sin ese dato nunca van a
aparecer, y ese es el techo real de la función.

**Cola de tres días.** Los que cumplieron hace 1, 2 o 3 días siguen
listados como "cumplió hace 2 días", apagados pero rescatables. No cambia
la decisión de la ventana —el badge y el Dashboard cuentan solo los de
hoy—, sino que evita que un día ocupado borre el saludo hasta el año
siguiente.

### Dashboard

Tarjeta "Hoy cumple N mascota(s)" con enlace a `Recordatorios?tab=cumples`,
reusando el patrón `?tab=` que ya usa Configuración.

Se pinta **solo cuando N > 0**. El Dashboard es "qué necesita mi atención
hoy", y una tarjeta que dice "ninguno" casi todos los días es ruido que
enseña a ignorar esa zona de la pantalla. El costo es que la veterinaria no
descubre la función hasta el primer cumpleaños; lo compensa el estado vacío
de la solapa, que sí está siempre.

### `ModalMascota.jsx` — `fallecido`

Checkbox discreto al final del formulario, **nunca junto al nombre**, con
la consecuencia escrita al lado: *"No recibirá recordatorios ni saludos."*
Ese es el propósito entero del campo, y si no se lee ahí no se lee en
ningún lado.

El filtro aplica a **las dos** solapas. Mandar un recordatorio de vacuna
para una mascota muerta es el mismo error y cuesta una línea evitarlo.

### `Configuracion.jsx` — pestaña Notificaciones

Dos campos: **Beneficio de cumpleaños** (una línea) y **Mensaje propio**
(área de texto, opcional).

Debajo, **vista previa en vivo** con datos de ejemplo, y las variables
disponibles listadas desde `VARIABLES`. La previa no es adorno: permitir la
plantilla completa trae el riesgo de mandarle a un cliente `Hola {dueno}`,
y la previa más el validador son lo que compra esa libertad. Variable
desconocida → se marca y no deja guardar.

`CFG_DEFAULT` (`Configuracion.jsx:293`) suma las dos claves nuevas.

---

## 8. Bordes, riesgos y lo que queda afuera

### Bordes

- **Teléfono inservible** → botón apagado. `linkWhatsApp` ya devuelve
  `null` cuando no puede armar un número; nunca se abre una pestaña rota.
- **23505** (segundo saludo el mismo año) → `traducirErrorAviso` lo pasa a
  castellano, pero **no se le interrumpe a la veterinaria**: la fila ya
  viene marcada como saludada y el chat se abrió porque ella lo pidió. El
  mensaje traducido queda en la consola, igual que el fallo del registro de
  un aviso de vacuna. Un cartel de error acá contaría una regla nuestra en
  el momento menos útil.
- **Plan sin el módulo** → lo frena la RLS, y la UI ya tiene
  `ModuloNoIncluido.jsx`.
- **Mascota sin `fecha_nacimiento`** → no aparece nunca. Es correcto, y el
  estado vacío lo cuenta para que se pueda arreglar.

### Riesgo heredado, aceptado a propósito

**El aviso se registra después de abrir WhatsApp**, no después de enviarlo.
La app no envía nada: deja constancia de que se escribió. Si la clínica
cierra WhatsApp sin mandar el mensaje, la fila queda marcada como saludada
y el índice único impide reintentarlo ese año.

Es exactamente el comportamiento que ya tienen las vacunas desde la 006.
Se mantiene por coherencia, no porque sea ideal. La solución real es el
envío por la API de WhatsApp Business, que está fuera de alcance.

### Fuera de alcance, dicho explícito

- **Envío automático.** Requiere la API de WhatsApp Business de Meta:
  número verificado y plantillas aprobadas. La 006 ya dejó escrito por qué
  el envío es un clic manual.
- **Recall de recompra de alimento**, y con él los campos `alimento`,
  `cantidad` y `frecuencia`.
- **El resto de los campos de ficha** vistos en OkVet: sexo, esterilizado,
  color, talla, temperamento, alertas clínicas, baño.
- **El panel "Mensajes al propietario"** dentro de la ficha de la mascota.
  Este diseño lo habilita; no lo construye.
- **La migración que documente `configuracion`.** La 017 le agrega columnas
  con `add column if not exists`, que en producción funciona porque la
  tabla ya está. En un entorno nuevo construido solo desde
  `supabase/migrations/`, la tabla no existe y la 017 falla — igual que
  falla hoy el resto del código que la usa. No empeora nada y tampoco lo
  arregla. Escribir un `create table if not exists` adivinando su PK, sus
  defaults y su RLS sería inventar; corresponde una migración aparte,
  después de leer el DDL real de producción.

---

## 9. Pruebas

Unitarias sobre los dos módulos puros, que es todo lo que este proyecto
puede probar:

- `fechaDelCumple`: caso normal, **29 de febrero en año no bisiesto** (cae
  el 1 de marzo), `fecha_nacimiento` nula, fecha futura.
- `diasDesdeCumple`: `0` el día exacto, `1..3` en la cola, `null` al cuarto
  día y para un cumpleaños que todavía no llegó.
- `periodoDe`: **cruce de año** — un cumpleaños del 31/12/2026 saludado el
  02/01/2027 devuelve `'2026'`, no `'2027'`. Es el caso que impide saludar
  dos veces a la misma mascota.
- `edadQueCumple`: edad 0 excluida, singular de "1 año", plural.
- `msgCumple`: con beneficio, **sin beneficio** (que no quede la frase
  colgando), plantilla propia que gana sobre la de por defecto, y
  **`dias > 0` en pasado** ("cumplió", no "hoy cumple").
- `validarPlantilla`: variable inventada se reporta; plantilla válida pasa.
- `traducirErrorAviso`: traduce el 23505 y **devuelve `null` ante un error
  que no conoce**.

### Qué mirar en producción después de correr la 017

```sql
select pg_get_constraintdef(oid) from pg_constraint
 where conname = 'avisos_tipo_check';
 -- esperado: CHECK (tipo = ANY (ARRAY['vacuna'::text, 'cumple'::text]))

select count(*) filter (where tipo = 'vacuna') as viejas_ok,
       count(*) filter (where tipo is null)    as sin_tipo
  from public.avisos;
 -- esperado: todas en 'vacuna', ninguna sin tipo

select indexdef from pg_indexes
 where indexname = 'idx_avisos_cumple_anual';
 -- esperado: UNIQUE, parcial, sobre (user_id, mascota_id, tipo, periodo)

select count(*) from public.mascotas where fallecido is null;
 -- esperado: 0
```

---

## 10. Orden de implementación

1. **La migración 017 corre primero.** Al revés, la pantalla escribe `tipo`
   y `periodo` en columnas que no existen.
2. Los módulos puros con sus tests.
3. Las rutas de `axios.js`.
4. La interfaz: Recordatorios, Dashboard, ModalMascota, Configuración.

Es el mismo orden que dejó escrito la 016: la base acepta antes de que la
pantalla mande.
