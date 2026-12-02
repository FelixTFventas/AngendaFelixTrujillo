# Activación de Supabase

La aplicación ya contiene la URL y la clave pública del proyecto. La clave administrativa no debe agregarse a ningún archivo del frontend.

## 1. Crear la base de datos

1. Abre el proyecto `agenda-felix-trujillo` en Supabase.
2. Entra en **SQL Editor** y crea una consulta nueva.
3. Copia y ejecuta todo el contenido de `supabase/schema.sql`.
4. Confirma que la ejecución termine sin errores.

### Actualizar un proyecto existente

Si el proyecto ya estaba en funcionamiento antes de incorporar asesores sin acceso, ejecuta una sola vez `supabase/add-external-advisors.sql` desde **SQL Editor**. El script migra los asesores y las citas actuales sin cambiar sus identificadores.

Después, ejecuta una sola vez `supabase/expand-unique-advisor-colors.sql`. Esta segunda migración amplía la paleta a doce colores y reserva un color diferente para cada asesor, incluso cuando esté inactivo. Si encuentra colores repetidos, conserva la asignación más antigua y distribuye automáticamente colores libres. Solo se detiene si existen más de doce asesores.

Finalmente, ejecuta una sola vez `supabase/add-appointment-creators.sql` para que el detalle de cada cita pueda mostrar el nombre del usuario que la creó sin exponer otros datos de su perfil.

Para activar los resultados y el dashboard actual en un proyecto existente que ya tiene **Captado**, ejecuta `supabase/add-appointment-outcomes-dashboard.sql` en **SQL Editor**, antes de publicar el frontend. La función anterior de `supabase/add-appointment-dashboard.sql` se conserva por compatibilidad, pero no es necesario volver a ejecutar ese archivo. No requiere nuevas Edge Functions. Las instalaciones nuevas ya incluyen ambos dashboards en `supabase/schema.sql`.

Para añadir **Captado**, ejecuta `supabase/add-appointment-capture-source.sql` y después `supabase/require-capture-source-for-commercial-visits.sql` en **SQL Editor**, antes de publicar el formulario actualizado. Si ya ejecutaste el primer archivo, ejecuta únicamente el segundo para ajustar la obligatoriedad a **Visita comercial**. Ninguno modifica las citas existentes. Tras publicar, recarga la aplicación en los dispositivos abiertos: las visitas comerciales nuevas necesitan el medio de captación. Las instalaciones nuevas ya incluyen la regla final en `supabase/schema.sql`.

Para actualizar las opciones de Captado a **Avisos** y **Pagina Web**, retirando WhatsApp de las nuevas selecciones, ejecuta después `supabase/update-appointment-capture-sources.sql`. Si Captado ya funciona, ejecuta **solo este nuevo archivo**. Conserva WhatsApp histórico, sin reclasificar citas ni cambiar resultados o permisos. Consulta **Medio de captación de la cita → Activar Avisos y Pagina Web**.

## 2. Crear el administrador inicial

1. Entra en **Authentication > Users**.
2. Selecciona **Add user > Create new user**.
3. Usa el correo `asesorventasfelixtrujillo@gmail.com`.
4. Escribe una contraseña temporal de al menos 10 caracteres.
5. Activa la opción para marcar el correo como confirmado.
6. Regresa a **SQL Editor** y ejecuta `supabase/bootstrap-admin.sql`.

Yunior Lara quedará como administrador y asesor del equipo de Ventas. En el primer ingreso deberá reemplazar la contraseña temporal.

## 3. Publicar las funciones

En **Edge Functions**, crea y publica estas dos funciones usando los archivos indicados:

- `admin-create-user`: `supabase/functions/admin-create-user/index.ts`
- `change-password`: `supabase/functions/change-password/index.ts`

Después de aplicar `supabase/expand-unique-advisor-colors.sql`, vuelve a desplegar `admin-create-user` para que acepte la paleta ampliada y valide colores ocupados.

Supabase proporciona automáticamente a las funciones `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`. No copies esos valores al HTML ni a `supabase-config.js`.

También se pueden publicar con Supabase CLI:

```powershell
npx supabase login
npx supabase link --project-ref hohqupxxgtldssbvrhlx
npx supabase functions deploy admin-create-user
npx supabase functions deploy change-password
```

## 4. Crear el resto del equipo

Inicia sesión como Yunior y abre **Usuarios**. Crea cada cuenta con una contraseña temporal:

| Nombre | Correo | Rol | Equipo | Color |
|---|---|---|---|---|
| Harold Trujillo | `trujilloharoldfdo@gmail.com` | Asesor | Arrendamientos | Ámbar |
| Cristian Rojas | `asesor789felix@gmail.com` | Asesor | Arrendamientos | Turquesa |
| Paola Crespo | `atencionalcliente@felixtrujillofalla.com` | Asesor | Ventas | Azul |
| Patricia Trujillo | `comercial@felixtrujillofalla.com` | Asesor | Ventas | Violeta |
| Eliana Gómez | `administracion@felixtrujillofalla.com` | Supervisor | Sin equipo | Sin color |

## 5. Activar gestoras de Ventas

Después de crear a Paola y Patricia, ejecuta una sola vez todo el contenido de `supabase/enable-sales-team-appointment-managers.sql` en **SQL Editor**. El script valida sus perfiles antes de activar la capacidad y cancela toda la operación si no son asesoras de Ventas.

## 6. Crear asesores sin acceso

El administrador puede abrir **Usuarios > Asesores sin acceso** y registrar personas que solo necesitan recibir citas. Se solicita nombre, equipo y color; no se crea una cuenta en Authentication ni se requiere correo o contraseña.

Estos asesores pueden activarse o desactivarse desde la misma sección. Al desactivarlos dejan de aparecer en nuevas citas, pero se conserva todo su historial.

La paleta disponible es Ámbar, Turquesa, Azul, Violeta, Coral, Esmeralda, Índigo, Rosa, Naranja, Cian, Lima y Gris pizarra. Los colores asignados aparecen deshabilitados en los formularios y permanecen reservados al desactivar un asesor.

## Permisos aplicados

- Todos los usuarios activos pueden consultar todas las citas.
- Los asesores crean citas únicamente a su nombre y no pueden modificarlas.
- Paola Crespo y Patricia Trujillo gestionan todas las citas de Ventas y consultan Arrendamientos en modo lectura.
- La supervisora crea, edita, reasigna y elimina citas de cualquier equipo.
- El administrador gestiona usuarios y tiene control completo sobre las citas.
- Solo el administrador crea y activa o desactiva asesores sin acceso.
- Nadie puede consultar la agenda hasta cambiar su contraseña temporal.
- Solo el administrador y la supervisora pueden abrir el dashboard y ejecutar su consulta de indicadores. La capacidad de gestionar citas de un equipo no concede acceso al dashboard.

## Estados y resultados de citas

- **Estado** ofrece únicamente **Realizada**, **Arrendado** y **Cancelado** como resultados seleccionables.
- Una cita nueva puede guardarse con **Sin resultado todavía**; internamente queda `pending`. No se marca como realizada automáticamente, aunque cambie su fecha.
- Las citas antiguas pendientes o confirmadas conservan su estado si se editan otros datos sin elegir un resultado. No se reclasifica el historial.
- Los resultados se guardan como `completed`, `rented` y `cancelled`, respectivamente. Se puede cambiar de un resultado a otro, pero no borrar un resultado ya registrado ni asignar Confirmada a una cita nueva.
- Se mantienen los permisos existentes: el Estado está deshabilitado para asesores sin capacidad de gestionar citas; administrador, supervisora y gestoras conservan su alcance de edición.

### Activar esta actualización desde el panel de Supabase

Para el proyecto que ya tiene Captado y el catálogo SIMI funcionando:

1. Abre el proyecto en **Supabase → SQL Editor → New query**.
2. Copia **todo** el contenido de **`supabase/add-appointment-outcomes-dashboard.sql`**, pulsa **Run** y confirma que termine sin errores.
3. Después publica juntos **`index.html`**, **`app.js`** y **`dashboard.js`** actualizados en el alojamiento de la agenda.
4. Recarga con **Ctrl + F5** e ingresa como administrador o supervisora. Comprueba los tres resultados y los desgloses del Dashboard, cambiando periodo, equipo y asesor.

**Ejecuta solo este nuevo script para esta actualización.** No vuelvas a ejecutar `schema.sql`, las migraciones antiguas ni las de SIMI. No es necesario desplegar funciones, cambiar secretos o sincronizar de nuevo el catálogo. Este ajuste no modifica las citas existentes, el catálogo ni los permisos de la agenda. Las pruebas locales no sustituyen la comprobación con una sesión autenticada después de publicar.

## Dashboard de citas

- Disponible en escritorio y celular para los roles `admin` y `supervisor`.
- Permite seleccionar semana (lunes a domingo) o mes calendario, equipo y asesor.
- Muestra **total de citas, realizadas, arrendadas y canceladas** por asesor, con resúmenes separados de Arrendamientos y Ventas y tablas por **asunto** y **Captado**. Todos los desgloses usan los mismos filtros.
- Cada cita cuenta en un solo resultado: Arrendado no suma también como Realizada. Arrendadas cuenta citas con ese resultado, no inmuebles distintos ni contratos.
- El total incluye todos los estados. Se indica cuántas citas siguen sin uno de los tres resultados; por eso la suma de realizadas, arrendadas y canceladas puede ser menor que el total.
- Los asuntos históricos se conservan y las citas antiguas sin Captado se agrupan como **Sin registrar**.
- Se usa la fecha de la cita, no la de creación, y el asesor asignado, no el usuario que la registró.
- Los asesores activos aparecen con cero aunque no tengan citas. Los inactivos aparecen cuando tienen citas en el periodo.
- El equipo se toma del registro de la cita, para respetar el equipo guardado en el historial. Si un asesor tiene citas en ambos equipos, aparece una fila por equipo.
- Los indicadores se calculan en Supabase mediante `appointment_outcome_dashboard(date, date)`, que devuelve un solo objeto JSON con los tres desgloses agregados. No depende de las citas descargadas por la agenda ni trunca las agrupaciones al límite REST de 1.000 filas.
- La consulta no devuelve clientes, teléfonos, direcciones, notas ni datos del catálogo. Solo pueden ejecutarla administradores y supervisoras activos que ya cambiaron su contraseña temporal.
- Se actualizan al recibir cambios de citas en tiempo real. El frontend comprueba que los resultados y los tres desgloses coincidan: una respuesta incompleta muestra un error y permite reintentar, en vez de presentar ceros engañosos.
- Las citas eliminadas definitivamente no forman parte de las estadísticas.
- Los permisos de lectura de la agenda no cambian: todos los usuarios activos siguen consultando las citas. La restricción adicional se aplica a la pestaña y a la función de indicadores.

### Descargar el Dashboard en Excel

- El botón **Descargar Excel** aparece junto a los filtros, tanto en escritorio como en celular, para administradores y supervisoras con acceso al Dashboard.
- Descarga un archivo **`.xlsx` real** con cuatro hojas: **Resumen**, **Por asesor**, **Por asunto** y **Por Captado**.
- Todas las hojas respetan el periodo semanal o mensual, equipo y asesor seleccionados. Registran las fechas inicial y final incluidas, los filtros y la fecha de generación en UTC.
- Incluye **Total, Realizadas, Arrendadas, Canceladas y Sin resultado**, con totales numéricos, encabezados fijos, filtros de columnas y resumen por equipo. Conserva los asuntos históricos, Otros, Sin registrar, asesores activos sin citas e inactivos con historial.
- El botón permanece deshabilitado mientras se cargan los indicadores o si la respuesta es incompleta o falla. Un periodo vacío confirmado sí puede descargarse con ceros.
- Usa exclusivamente los agregados completos ya cargados: no consulta citas individuales, no devuelve campos adicionales de cliente, teléfono, dirección o Notas y no contacta a SIMI. Los textos se escriben como texto, nunca como fórmulas, macros ni enlaces externos.
- El archivo se genera localmente en el navegador, sin enviar los indicadores a otro servicio ni cargar una biblioteca desde un CDN. Una descarga fallida no borra los indicadores y permite volver a intentar.
- Ejemplo de nombre: `dashboard-citas_mes_2026-12-01_2026-12-31.xlsx`. El navegador lo guarda en su ubicación de descargas o solicita una ubicación, según su configuración.

**Activación si el Dashboard ya funciona:** publica juntos `index.html`, `app.js`, `dashboard.js` y el nuevo **`dashboard-excel.js`**. Recarga con **Ctrl + F5**, abre Dashboard, selecciona los filtros y pulsa **Descargar Excel**. No ejecutes SQL ni vuelvas a desplegar Edge Functions o sincronizar SIMI para este cambio.

## Asunto Otros: reservar un espacio en la agenda

- **Otros** se añade a los siete asuntos existentes. Permite registrar reuniones, capacitaciones y otras actividades sin inventar un cliente.
- Al seleccionarlo solo quedan visibles **Asunto, Día, Hora, Equipo, Asesor responsable y Notas**. Los datos necesarios para ubicar y asignar el espacio siguen siendo obligatorios.
- **Notas** es obligatorio y debe explicar para qué se utilizará el espacio; no se aceptan espacios en blanco. La validación se aplica en el formulario y en Supabase.
- Se ocultan Cliente, Teléfono, Inmueble, Captado y Estado. Una reserva nueva guarda cliente, teléfono y dirección vacíos, Captado sin registrar y estado interno `pending`, sin resultado automático ni consultas a SIMI.
- Al volver a otro asunto se restaura el formulario normal, el cliente obligatorio y Captado obligatorio únicamente para Visita comercial. Los borradores escritos antes de cambiar de asunto no se borran, pero no se envían al crear una reserva Otros.
- Al cambiar una cita existente a Otros, se conservan sus datos ocultos, vínculos de inmueble y resultado anterior para no perder historial. El detalle de Otros muestra la asignación, la fecha y hora, el creador y las Notas, sin campos de cliente ni botón de WhatsApp.
- Se mantienen todos los permisos actuales de creación y edición. La agenda muestra **Otros** y permite consultar las Notas en el detalle.
- En el Dashboard estas reservas cuentan dentro del total y bajo el asunto **Otros**. Las nuevas suman como sin resultado; el texto de las Notas no se utiliza como categoría ni se devuelve en la consulta de indicadores.
- La migración no modifica registros existentes. Si ya existía un asunto libre llamado Otros sin notas, se conserva y se deberá completar Notas al guardar cambios.

### Activar Otros en el proyecto actual

1. En **Supabase → SQL Editor → New query**, copia todo el contenido de **`supabase/add-other-appointment-subject.sql`** y pulsa **Run**.
2. Si termina sin errores, publica juntos **`index.html`** y **`app.js`** actualizados.
3. Recarga la agenda con **Ctrl + F5**. Crea una reserva con asunto Otros y Notas, comprueba su detalle y verifica que al volver a un asunto normal reaparezcan los campos habituales.

Ejecuta **solo este nuevo script** para habilitar Otros si ya activaste los resultados y el Dashboard. No repitas `schema.sql`, el SQL de resultados ni las migraciones de SIMI. No requiere desplegar Edge Functions ni actualizar el catálogo. El ajuste ya está incluido en `schema.sql` para instalaciones nuevas.

## Medio de captación de la cita

- **Captado** aparece debajo de **Inmueble o dirección**, con ocho opciones actuales: **Fijo, Finca Raíz, Proppit, Ciencuadras, Facebook, Instagram, Avisos y Pagina Web**.
- WhatsApp ya no se ofrece en nuevas selecciones. Las citas antiguas conservan el valor original y lo muestran al editar como **WhatsApp (histórico)**, sin permitir seleccionarlo en otras citas.
- Al editar una cita con WhatsApp puede mantenerse el medio sin cambios o sustituirse por una opción actual. Si se reemplaza y se guarda, no puede volver a asignarse WhatsApp. No se migran ni se agrupan automáticamente los registros antiguos bajo los nuevos medios.
- Supabase acepta los ocho medios actuales y únicamente permite WhatsApp si la misma cita ya lo tenía; las nuevas asignaciones de WhatsApp se rechazan también fuera del formulario.
- Es obligatorio al crear una cita con asunto **Visita comercial**, tanto en el formulario como en Supabase. Para los demás asuntos es opcional.
- Se guarda en `appointments.capture_source` y se muestra también en el detalle y al editar.
- Las visitas comerciales antiguas sin medio registrado conservan la compatibilidad: pueden editarse manteniendo el mismo asunto sin completar ese dato.
- Al cambiar otro asunto a **Visita comercial**, hay que seleccionar el medio. Si una visita comercial ya tiene un medio, no puede eliminarse mientras mantenga ese asunto.
- Para otros asuntos puede registrarse, cambiarse o eliminarse el medio, excepto en **Otros**, donde el campo se oculta. El formulario adapta la validación al cambiar el asunto sin borrar automáticamente la selección.
- No cambia los permisos de creación o edición de citas. El dashboard de resultados incluye un desglose por este medio de captación.
- El Dashboard y el Excel distinguen **Avisos**, **Pagina Web**, **WhatsApp** histórico y **Sin registrar**, aplicando los filtros habituales y sin alterar los totales.

### Activar Avisos y Pagina Web

Si Captado ya está funcionando:

1. Abre **Supabase → SQL Editor → New query**.
2. Copia todo el contenido de **`supabase/update-appointment-capture-sources.sql`**, pulsa **Run** y confirma que termine sin errores.
3. Después publica juntos **`index.html`** y **`app.js`** actualizados.
4. Recarga con **Ctrl + F5**. Comprueba las ocho opciones al crear una cita y que una cita antigua con WhatsApp conserve su medio al editarla.

Ejecuta **solo este nuevo archivo** para esta actualización. No repitas `schema.sql` ni los SQL anteriores de Captado, resultados, Otros o SIMI. No requiere desplegar Edge Functions ni sincronizar el catálogo. Las instalaciones nuevas ya incluyen este ajuste en `schema.sql`. Los navegadores con una versión antigua deberán recargar: Supabase ya no permitirá crear citas nuevas con WhatsApp.

## Buscador de inmuebles SIMI

Para activar el catálogo de solo lectura, sigue **[SIMI-SETUP.md](SIMI-SETUP.md)**. Requiere `supabase/add-simi-property-catalog.sql`, la función `simi-catalog-sync` y la clave guardada como secreto en Supabase. No modifica la web ni SIMI. El buscador solo aparece para **Visita comercial**; los demás asuntos conservan la dirección manual. La actualización periódica es opcional y se configura después de confirmar las cuotas.

Para activar la sincronización reanudable, ejecuta además **`supabase/add-simi-batch-sync.sql`** antes de desplegar la función y la agenda actualizadas. Si el catálogo ya existe, ejecuta únicamente esta nueva migración. Conserva las citas y el catálogo anterior, guarda cada página en una tabla privada y publica solo al completar la descarga. Las instalaciones nuevas ya incluyen la configuración en `supabase/schema.sql`.

Si ya activaste los lotes y una página falla con `SIMI_FORMAT`, el diagnóstico manual sin perder avances requiere **`supabase/add-simi-page-inspection.sql`**, ambos archivos actualizados de la Edge Function y el frontend nuevo. Consulta **SIMI-SETUP.md → Revisar una página detenida**. No publica ni reinicia la carga, y no requiere cambiar secretos.

Para cerrar una carga detenida con un aviso de “sin resultados” y un total publicado verificado independientemente en SIMI, ejecuta después **`supabase/add-simi-confirmed-publication.sql`** y publica la función y el frontend actualizados. El script no publica por sí solo: habilita la validación y confirmación del administrador. Consulta **SIMI-SETUP.md → Publicar la carga guardada**. `schema.sql` ya incluye este ajuste para instalaciones nuevas.

## Citas que desaparecían después de guardar al superar 1.000 registros

La agenda ahora consulta las citas en páginas de 500 con conteo exacto y orden estable por fecha, hora e identificador. Continúa hasta recibir el total completo, incluso si el límite del servidor es menor. No sustituye la lista visible con páginas parciales ni la vacía cuando falla una actualización.

Las respuestas antiguas se descartan al iniciar otra lectura, confirmar un guardado o eliminación, cambiar de sesión o cerrar sesión. Después de guardar se consulta de nuevo la agenda completa; no se repite la escritura de la cita. Los eventos de una sesión anterior tampoco pueden reactivar la carga.

**Activación:** publicar el `app.js` actualizado y recargar la agenda con **Ctrl + F5**. No requiere SQL, Edge Functions nuevas, cambios de permisos ni modificaciones del catálogo SIMI. Las citas que ya existen en Supabase aparecerán al completar la lectura; no vuelvas a crearlas para evitar duplicados.

## Pruebas locales

Con Node.js instalado, ejecuta `npm ci` y después `npm test`. Las pruebas comprueban periodos, filtros, acceso por rol, actualización de la interfaz y la función SQL en un PostgreSQL local en memoria. No se conectan al proyecto de Supabase ni modifican datos reales. Las dependencias de pruebas no son necesarias para publicar la aplicación estática.
