# Altas de atletas de la Liga TTRAIL

## Preparar el censo

En Administración → Atletas → Importar censo, descarga la plantilla. Usa una columna email y una dirección por fila. Se admite CSV o XLSX de una sola hoja, hasta 1.000 filas de datos y 1 MB. Para una exportación de Train2Go, conserva solo el correo de los socios activos. No guardes el censo en GitHub.

Previsualiza el lote. Corrige duplicados y filas inválidas antes de confirmar. Se omiten perfiles existentes y correos ya autorizados. La importación añade autorizaciones de un uso. Omitir un correo en cargas posteriores no lo revoca. No se crean cuentas ni se envían invitaciones al importar.

## Primer acceso

En Inicio, marca la casilla de primera vez, introduce el correo del club, solicita el código y verifícalo. Completa el nombre que figurará en la clasificación y la categoría. El servidor comprueba la dirección verificada de la sesión. Las altas del censo se activan al enviar el formulario. Las demás requieren aprobación. Todas empiezan como atleta sin T-Center.

## Revisar solicitudes

En Administración → Atletas se muestran hasta 100 pendientes por antigüedad. Contrasta el correo con el club antes de aprobar o rechazar. Las solicitudes anteriores a una importación deben revisarse. El solicitante puede consultar el estado desde Inicio o volver a entrar. No hay notificaciones automáticas. Para rectificar un rechazo, el administrador puede vincular la cuenta existente.

## Despliegue y comprobación

Aplica la migración 20261216000200_censo.sql después de las migraciones anteriores y antes de publicar la web. Comprueba en Supabase que se permite el registro por email, que se exige la verificación y que tanto la plantilla de confirmación como la de acceso incluyen el código numérico. Verifica la entrega con un buzón controlado antes de convocar al club.

Ejecuta node --test tests/census.cjs junto con las pruebas indicadas en tests/README.md. Las pruebas de navegador simulan Auth y las llamadas a Supabase.
