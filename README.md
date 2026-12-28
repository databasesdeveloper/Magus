# Escuela de Lenguaje Magus

Aplicación estática para Vercel con Supabase Auth, Postgres y Storage.

## Estructura

```text
magus/
├── schema.sql
├── migrations/
│   ├── 20261228_galeria_multiple_y_aviso_banner.sql
│   ├── 20261228_fotos_privadas_alumnos.sql
│   ├── 20261228_datos_apoderados.sql
│   ├── 20261228_consentimientos_apoderados.sql
│   └── 20261228_solicitudes_y_eventos.sql
├── index.html
├── admin.html
├── apoderados.html
├── vercel.json
├── assets/logo-magus.png
├── assets/vendor/
├── css/styles.css
└── js/
    ├── config.js
    ├── supabaseClient.js
    ├── publico.js
    ├── admin.js
    ├── apoderados.js
    └── utils/
        ├── common.js
        └── imageCompressor.js
```

## Configuración

1. Crea un proyecto Supabase nuevo y ejecuta `schema.sql` completo en el SQL Editor. El script está pensado para una instalación inicial, no para volver a ejecutarse sobre tablas existentes.
2. En `js/config.js`, reemplaza `SUPABASE_URL` y `SUPABASE_ANON_KEY` por la URL del proyecto y su clave pública anon/publishable. Estas credenciales son visibles en el navegador; **nunca** uses la clave `service_role` ni una clave secreta en el cliente.
3. En Authentication > Providers > Email, habilita el registro por correo y contraseña y la confirmación de correo. Configura el envío de correos de producción, límites y protección contra abusos adecuados. En Authentication > URL Configuration, establece la URL pública y añade `https://TU-DOMINIO/apoderados` a las URLs de redirección permitidas; añade también tu URL local si harás pruebas.
4. Crea el primer usuario con correo y contraseña en Supabase Authentication > Users. En el SQL Editor ejecuta la siguiente consulta sustituyendo el correo por el de esa cuenta:

   ```sql
   update public.perfiles_usuarios
   set rol = 'admin'
   where id = (select id from auth.users where email = 'admin@ejemplo.cl');
   ```

   Comprueba que se haya actualizado una fila. Para otros funcionarios, crea sus usuarios y cambia el rol en SQL a `educadora` o `fonoaudiologa`. Los usuarios nuevos se crean como `apoderado` por defecto; no existe una opción de autoasignación de roles.
5. Publica el contenido de esta carpeta en Vercel como sitio estático, sin comando de compilación y con la raíz del proyecto apuntando a esta carpeta. `vercel.json` habilita las rutas `/admin` y `/apoderados`. Para pruebas locales usa un servidor HTTP estático con fallback equivalente para esas rutas; abrir los archivos con `file://` no funciona.

Si ya ejecutaste la versión anterior de `schema.sql`, **no la vuelvas a ejecutar**. Ejecuta una sola vez `migrations/20261228_galeria_multiple_y_aviso_banner.sql` en el SQL Editor. Añade soporte para varias fotos por publicación y una imagen para el aviso principal, y conserva las fotos existentes.
Para habilitar fotos privadas por alumno, ejecuta también `migrations/20261228_fotos_privadas_alumnos.sql`. Si todavía no aplicaste la migración anterior, ejecuta primero la de galería y avisos. Las fotos de alumnos quedan en un bucket privado; solo el personal puede gestionarlas y solo los apoderados vinculados pueden leerlas.
Para habilitar los datos y fotos de apoderados, ejecuta una vez `migrations/20261228_datos_apoderados.sql`. No la ejecutes si instalaste el `schema.sql` actualizado desde cero. Aplícala inmediatamente antes de publicar la versión del portal que depende de ella: desde ese momento las cuentas existentes no podrán consultar información de alumnos hasta completar su perfil.
Para habilitar los consentimientos, ejecuta una vez `migrations/20261228_consentimientos_apoderados.sql` después de la migración de datos de apoderados y antes de publicar el portal correspondiente. La migración se cancela sin cambios si un alumno tiene varios apoderados: revisa los vínculos y resuélvelos manualmente antes de volver a ejecutarla. No la ejecutes si instalaste el `schema.sql` actualizado desde cero.
Para habilitar solicitudes de vinculación y eventos, ejecuta una vez `migrations/20261228_solicitudes_y_eventos.sql` **después** de las migraciones de datos de apoderados y consentimientos, y antes de publicar esta versión. La aprobación compara el RUT y crea el vínculo en una sola operación; el rechazo no concede acceso. Los eventos públicos usan la fecha de Chile y se muestran durante todo el día indicado. No la ejecutes si instalaste el `schema.sql` actualizado desde cero. No se ha ejecutado esta migración en el proyecto Supabase real.

## Acceso de apoderados

El apoderado crea su propia cuenta en `/apoderados`, proporcionando nombre, apellido, teléfono, fecha de nacimiento, RUT y dirección, y confirma el correo. Al ingresar debe agregar una foto; las cuentas existentes también deben completar los datos pendientes. Puede añadir hasta dos responsables para su cuenta, cada uno con nombre y foto. Al guardar, los datos se muestran sobre los alumnos y pueden modificarse con **Editar mis datos**. Estos responsables no reciben cuentas ni acceso automático. Los datos y las fotos son privados, visibles solo para el apoderado y administración. Los datos iniciales también se guardan en los metadatos de Supabase Auth; considera ambas ubicaciones al definir eliminación y retención. El apoderado solicita un vínculo con nombre y RUT del alumno; un administrador debe verificar la identidad y relación con el niño antes de aprobar o rechazar la solicitud. Nunca se concede acceso solo por conocer un RUT o un correo. Una cuenta puede vincularse a varios alumnos, pero cada alumno puede tener solo un apoderado; el administrador puede revocar cada vínculo.

El apoderado registra por separado los permisos de cada alumno vinculado para galería pública, logros y redes sociales. Hasta que los registre, aparecen como **Pendiente** y no deben considerarse autorizados. El indicador antiguo gestionado por funcionarios se conserva como antecedente en la base de datos, pero no se interpreta como consentimiento del apoderado. Al desvincular una cuenta se elimina su decisión vigente para ese alumno; el nuevo apoderado deberá registrar otra. Los cambios de perfil y consentimiento generan notificaciones para administración. La aplicación no reconoce a las personas en las imágenes ni impide automáticamente publicar contenido sin permiso: el personal debe comprobar los consentimientos vigentes antes de cada publicación.

Los campos de RUT se formatean automáticamente con puntos y guion; los formularios vacíos muestran el ejemplo `12.345.678-9`. Los identificadores antiguos que no tienen formato de RUT se conservan; al editar un alumno se debe ingresar un RUT. El formato no verifica el dígito verificador.

La administración y las educadoras gestionan alumnos y evaluaciones. La administración y la fonoaudióloga gestionan informes y archivos privados; las educadoras no pueden leerlos. La fonoaudióloga puede consultar la nómina, pero no las evaluaciones. El personal puede gestionar publicaciones, avisos y eventos. Alumnos y apoderados se presentan como filas desplegables. Los apoderados solo leen los datos asociados a sus vínculos. La seguridad se aplica mediante RLS, no solo ocultando botones.
Un informe existente no se puede trasladar a otro alumno: crea uno nuevo si corresponde.

## Operación y privacidad

- Antes de publicar fotos, el personal debe comprobar la autorización de imagen de **todas** las personas que aparezcan. La aplicación registra la autorización, pero no reconoce personas ni impide automáticamente publicar imágenes sin consentimiento.
- La foto privada del perfil del alumno no se publica en la galería. Verifica la autorización correspondiente antes de cargarla y limita el acceso a funcionarios y apoderados vinculados.
- Las fotos de apoderados y responsables también son privadas. Al eliminar cuentas, revisa y borra sus objetos de Storage conforme a las políticas de retención; la eliminación de la cuenta no elimina automáticamente esos archivos.
- El horario no fue proporcionado: se muestra una indicación para consultarlo, en vez de inventarlo.
- Las fotos de galería y los banners de avisos se convierten en el navegador a WebP con calidad 0,75 y ancho máximo de 1280 px. Son públicos. Los respaldos de informes se guardan en un bucket privado y se abren mediante enlaces firmados de 60 segundos.
- Al reemplazar la imagen del aviso o borrar una publicación, informe o alumno, los archivos antiguos **no se eliminan automáticamente**. Un administrador debe revisar y borrar los objetos huérfanos desde Storage conforme a las políticas de retención de la escuela. No borres archivos que aún estén vinculados. También deben contemplarse las copias de seguridad y las políticas de eliminación de Supabase.
- Verifica que las configuraciones de correo, respaldo, retención, consentimiento, acceso institucional y cumplimiento de privacidad aplicables estén listas antes de cargar datos reales, especialmente datos de salud de menores. Usa cuentas separadas, contraseñas seguras y medidas adicionales de acceso en el proveedor. No uses datos reales en pruebas.
- Los botones **Descargar PDF** generan evaluaciones e informes bajo demanda con los datos actuales, la edad del alumno calculada para la fecha de Chile y su foto disponible. Los documentos no se guardan automáticamente en la base de datos. La generación respeta las políticas RLS vigentes; apoderados y funcionarios solo pueden descargar los registros que ya están autorizados a consultar. La escuela y las familias deben proteger las copias descargadas. Las bibliotecas y fuentes locales están en `assets/vendor/`; sus licencias están junto a los archivos.
- Tailwind, Supabase JS y fuentes se cargan desde CDN; el sitio requiere conexión a esos servicios. El mapa usa Google Maps. El Play CDN de Tailwind advierte que está pensado para desarrollo; para una publicación de producción se recomienda reemplazarlo por CSS compilado y fijar las versiones de las dependencias externas.

## Pruebas recomendadas antes del despliegue

Ejecuta `npm test` para las pruebas unitarias. Con datos ficticios, prueba inicio y cierre de sesión de cada rol, confirmación de correo, solicitudes, aprobación y rechazo de vínculos, creación y edición de contenido, compresión de imagen, descarga de PDF y acceso a archivos. Intenta acceder directamente con dos apoderados distintos a registros y archivos del otro y comprueba que RLS lo deniegue. Comprueba también que una educadora no pueda consultar informes ni una fonoaudióloga evaluaciones. Verifica estas pruebas nuevamente tras cualquier cambio de políticas.
