# Liga Retos 2027

## Joan y Jon

El atleta envía por WhatsApp una captura de Strava, Garmin Connect o similar. El análisis de IA puede complementar la captura. Verifica identidad, fecha y resultado antes de aprobar. En Administración → Marcas por WhatsApp, elige una vía.

- **Manual**. Selecciona atleta, año y mes publicado. Introduce el resultado en la unidad indicada.
- **CSV o Excel**. Descarga la plantilla. Usa la primera hoja, encabezado `año;mes;atleta;resultado` y hasta 500 filas. En Excel usa cuatro columnas. El mes es numérico. Se admiten varios meses de 2027 en el mismo lote.
- **ChatGPT**. Copia el prompt del apartado de archivo, usa solo información autorizada y verifica el CSV antes de subirlo como archivo preparado con ChatGPT. La web no envía datos a proveedores de IA.

Introduce tiempos como texto mm:ss o h:mm:ss, o segundos numéricos. En Excel un tiempo de tipo hora se interpreta como fracción de día. Para evitar que Excel convierta minutos en horas, da formato de texto a la columna antes de escribir. Las distancias admiten m y km, el desnivel m+ y la participación social números enteros. Usa coma o punto decimal sin separador de miles.

Pulsa **Previsualizar**. Si dos nombres coinciden tras normalizar espacios, mayúsculas y acentos, selecciona el perfil. Si hay dudas, contrasta el identificador abreviado con administración. Revisa las columnas Anterior y Nuevo. Confirmar aprueba el lote completo y registra las correcciones. Para deshacer una marca incorrecta, vuelve a cargar el valor correcto y confirma. Si hay una solicitud pendiente anterior, resuélvela antes de importar.

## Cálculo y trazabilidad

Supabase devuelve puestos por sexo fijado al primer registro de la temporada. Solo se computa una marca aprobada por atleta y mes publicado. Gana el tiempo menor o la medida mayor. Los empates comparten puesto y puntos (1, 1, 3). Cada mes aporta 5 puntos, los tres primeros suman 5, 3 y 1. Cada tramo consecutivo aporta dos por cada bloque completo de tres. Completar doce meses suma 20. El histórico local de 2026 conserva sus propias reglas.

Para una integración directa autorizada, resuelve los nombres contra los perfiles y el calendario publicado con sesión admin. Detente ante cualquier ambigüedad. Llama a `ttrail_admin_import_marks` con `p_source=ia`, `p_confirm=false` y `p_rows` como lista de objetos con `athlete_id`, `challenge_id` y `mark` en segundos, metros o personas. Muestra los nombres y los valores anteriores y nuevos. Solo tras confirmación humana explícita reenvía la respuesta completa como `p_rows`, incluido `expected`, con el mismo origen y `p_confirm=true`. No entregues claves ni sesiones a ChatGPT. La RPC comprueba rol y valores al escribir. Un conflicto cancela todo el lote. El historial privado `ttrail_internal.mark_history` agrupa por batch y guarda actor, fecha, origen y ambos valores.

## Ensayo y despliegue

1. Sigue [el piloto](piloto-2027.md) en una copia aislada con respaldo de esquema, datos, permisos, funciones y políticas. Verifica las migraciones anteriores y los scripts históricos de sql/ ya instalados. No vuelvas a instalar las RPC antiguas. Comprueba que metric acepta Tiempo, Distancia, Desnivel + y Participantes, que mark admite milésimas, que los perfiles admiten talla nula y que no hay meses repetidos en 2027. Revisa vistas dependientes y políticas que permitan modificar roles. No continúes con discrepancias.
2. En ventana sin escrituras aplica `supabase/migrations/20261204000100_reglamento.sql`. En una sesión SQL privada del propietario ejecuta el archivo oficial **calendario-2027.sql** entregado aparte. Contiene la llamada a `ttrail_internal.seed_retos_2027` con doce objetos de campos month, title, metric y description. Guarda ese archivo en almacenamiento restringido fuera de Git y del directorio servido. La carga preserva IDs y se detiene ante retos distintos con marcas. Verifica doce filas y medianoche del primer día en Europe/Madrid.
3. Despliega la función ttrail-admin-athletes y los tres archivos web juntos. Comprueba origen CORS, OTP, RLS con cuentas de prueba de cada rol, invisibilidad de retos futuros en tablas, vistas y RPC, y permisos de Joan y Jon. Prueba alta sin talla, importación, corrección, auditoría y regresión de T-Center. La activación real requiere validación posterior al ensayo.
4. Ejecuta las [pruebas locales](../tests/README.md). El catálogo sintético permite probar el motor sin revelar el calendario. Repite con el archivo privado antes del despliegue.

## Reversión

Suspende las escrituras y exporta los registros posteriores al respaldo, incluido mark_history. Si falla una transacción, revierte esa transacción. Si ya se confirmó el despliegue, restaura el respaldo previo en una instancia aislada y recupera las versiones anteriores de la web y de la función. Contrasta los datos nuevos de ambas ligas, concilia los perfiles sin talla y conserva la auditoría antes de cambiar de instancia. Verifica permisos, históricos y puntuaciones previas antes de reabrir. No borres columnas ni restaures sobre datos posteriores sin conciliarlos.
