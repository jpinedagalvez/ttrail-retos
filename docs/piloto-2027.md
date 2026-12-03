# TTRAIL 2027 · Integración y piloto

## Arquitectura

GitHub Pages sirve `index.html`, `supabase-app.js` y `ttrail-workspace.js`. Los 58 resultados de 2026 siguen en el histórico de solo lectura para visitantes. Las herramientas de administración local siguen accesibles desde Administración para conservar el flujo anterior. Las ligas 2027 consultan Supabase mediante la clave publicable. La Edge Function `ttrail-admin-athletes` usa privilegios elevados en servidor tras autenticar y verificar el rol; el navegador no recibe su clave privada.

Retos obtiene puestos y puntuación desde RPC SQL. Los filtros de categoría se aplican después de calcular los puestos. Los empates usan ranking de competición (1, 1, 3) y el mismo bonus para la misma posición. La participación usa meses distintos y las rachas dividen cada tramo consecutivo en grupos completos de tres. Los puestos de T-Center muestran el sorteo vigente en la clasificación anual y mensual sin filtros. Cada sorteo conserva periodo, puntos, candidatos, orden, autor y fecha. Si cambian los candidatos, se mantiene el registro histórico y la clasificación vuelve a señalar el empate.

Los nuevos envíos T-Center pasan por validación de inscripción, rol, evento, día, plazo y métricas. El registro cierra a las 00:00 del martes en Madrid. Las revisiones auditan autor y fecha en servidor. La referencia de una evidencia privada requiere una clave de objeto existente bajo el directorio del atleta. La descarga depende además de las políticas de Storage.

## Matriz de permisos esperada

| Acción | Visitante | Atleta | Atleta T-Center | Entrenador | Administración |
| --- | --- | --- | --- | --- | --- |
| Consultar histórico 2026 | Sí | Sí | Sí | Sí | Sí |
| Consultar retos publicados y enviar marca propia | — | Sí | Sí | Sí | Sí |
| Consultar retos futuros, gestionar calendario e importar marcas | — | — | — | — | Sí |
| Consultar T-Center | — | — | Sí | Sí | Sí |
| Enviar actividad propia | — | — | Sí | Con inscripción | Con inscripción |
| Registrar clase para otro atleta inscrito | — | — | — | Sí | Sí |
| Revisar y aprobar solicitudes | — | — | — | — | Sí |
| Descargar evidencia privada | — | Propia | Propia | Propia | Sí, para revisión |
| Crear cuenta, solicitar invitación o resolver sorteo | — | — | — | — | Sí |

Esta matriz describe el comportamiento previsto. Las políticas preexistentes y los permisos de Storage se deben verificar con credenciales de prueba en una instancia aislada antes del piloto. Las políticas nuevas son restrictivas para no ampliar los permisos de base.

## Despliegue de ensayo

1. Crea una copia no productiva del esquema TTRAIL de DEV, incluidos los permisos PostgreSQL, las políticas de Storage, las vistas de T-Center y los roles. La rama contiene migraciones incrementales y tres archivos SQL históricos bajo `sql/`. Reconcilia primero qué se aplicó en DEV. Conserva una exportación de esquema y una copia de seguridad de las tablas TTRAIL.
2. Antes de aplicar, comprueba los tipos y columnas que usa cada migración. Confirma la existencia de `ttrail_is_admin()`, las vistas de T-Center con una fila anual por atleta y la tabla `ttrail_events`. Consulta los duplicados pendientes/aprobados por atleta y reto. El índice nuevo aborta si existen duplicados. Resuélvelos mediante revisión autorizada, conservando los registros.
3. Aplica en orden las migraciones de `supabase/migrations/`. Verifica permisos con tokens de prueba, incluido el acceso directo a tablas, las vistas existentes y las llamadas a RPC. Confirma que el bucket `ttrail-evidence` es privado y limita los archivos a 10 MB.
4. Si necesitas probar la Edge Function, despliega en la instancia aislada y usa un origen de ensayo autorizado. La función actual solo permite el origen de GitHub Pages por CORS. Configura OTP de seis dígitos y un buzón de pruebas. Usa exclusivamente cuentas y evidencias sintéticas.
5. Sirve la web de ensayo apuntando a la instancia aislada mediante una copia local de la configuración publicable. Verifica el guion de aceptación. Mantén cerrada la promoción a GitHub Pages hasta obtener autorización y completar los casos bloqueantes.

### Rollback

Detén el piloto y regresa primero al commit anterior de frontend. Si también debes revertir la base, guarda los envíos y registros de sorteos creados desde el despliegue. En una transacción, retira los triggers y funciones de revisión y publicación, las funciones/vista de sorteos, los triggers y funciones de evidencia y registros T-Center, las políticas restrictivas y el índice `ttrail_one_active_challenge_mark`, y las funciones y vistas de Retos, en el orden inverso de las migraciones. Antes de retirar las funciones de Retos, retira el trigger de asignación de categoría. Conserva `ttrail_internal.tc_draws` y `ttrail_internal.retos_season_categories` para auditoría. Verifica el estado anterior del índice de tracks y restaura la definición previa si corresponde. No borres el bucket ni restaures toda la base sobre escrituras posteriores.

## Aceptación para Joan y el responsable

| Caso | Resultado esperado |
| --- | --- |
| Solicitar código en buzón de prueba, introducir seis dígitos, cerrar sesión | Acceso al perfil correcto. Al salir desaparecen email, datos del dashboard y accesos restringidos. |
| Atleta no inscrito, inscrito, entrenador y administración | Cada perfil ve su navegación. El entrenador registra clases para una persona inscrita. Administración valida; el atleta y el entrenador no pueden aprobar. |
| Reto programado para el mes siguiente | Como atleta no aparece en calendario ni en consultas directas. Administración puede programarlo. Se publica a las 00:00 de Madrid. |
| Enviar una marca con imagen, GPX, FIT o TCX sintéticos y revisarla | Pendiente hasta decisión. Solo la marca aprobada puntúa. El archivo de otro atleta y el archivo mayor de 10 MB se rechazan. |
| Importar CSV sintético con filas válidas y luego duplicadas | La carga válida queda pendiente. La carga con duplicados falla sin generar filas parciales. |
| Registrar dos tracks válidos la misma semana y una actividad fuera de plazo | Solo el primer track activo se acepta. El registro tardío se rechaza. Los eventos oficiales coinciden en tipo y fecha. |
| Preparar empate tras cerrar el periodo, ejecutar y consultar sorteo | El resultado persiste y se audita. Dos llamadas para los mismos candidatos devuelven el mismo orden. |
| Recorrer Inicio, Retos, T-Center, Mi perfil e histórico en móvil y escritorio | Las áreas se abren según rol, sin desplazamiento horizontal de la página. El histórico mantiene las nueve marcas de noviembre. |

## Riesgos y pendientes

- El esquema DEV y el historial de migraciones no están completos en el repositorio. La conexión al host de Supabase devolvió HTTP 403 del proxy, por lo que faltan contrastar RLS y vistas reales, OTP por correo, Storage, Edge Function y ensayar el rollback.
- La categoría se fija por temporada al primer envío. Para participantes existentes, la migración toma la categoría de su perfil en ese momento. Revisa esas categorías y la métrica de cada reto antes de aplicar la migración. Si se publican dos retos en el mismo mes, se computa una participación y se toma el mayor bonus de podio del mes.
- La referencia de evidencia valida nombre y existencia. Falta verificar el contenido real de los archivos. La RPC de administración `ttrail_evidence_orphans()` lista hasta 250 candidatos sin referencia en ambas ligas tras 24 horas. Repite el inventario inmediatamente antes de borrar y usa la API de Storage en una ventana sin escrituras. El inventario no borra archivos. No elimines directamente filas de `storage.objects`.
- El frontend de T-Center todavía consume las vistas existentes y puede requerir paginación en clubes grandes. Verifica también la separación entre eventos oficiales, borradores y reservas con RLS real.
- Quedan pendientes el ensayo en DEV de importación masiva con archivos sintéticos, la autenticación real, las políticas de descarga, y las altas e invitaciones. Usa un buzón de prueba y no eleves roles automáticamente.
