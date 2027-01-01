# Histórico noviembre–diciembre 2026: importación WhatsApp
Fecha de corte: 1 de enero de 2027 (exportación recibida).
Fuente: export de WhatsApp de Club Ttrail RETOS, solo texto; multimedia omitida.
Destino en Supabase: `public.ttrail_historical_results`.

## Importados en base de datos
- Noviembre: 9 marcas; clasificación copiada del 22/11; Joan confirma ganadores Nicholas Kelly e Irene el 01/12.
- Diciembre: 7 marcas después de la revisión de capturas; seis con evidencia revisada o aceptada por el usuario y una (Andrés) aún pendiente.
- Estado diciembre: se distingue `evidence_reviewed` de `declared_pending_evidence`; el reto todavía no está cerrado oficialmente.
- No se importaron capturas originales, no disponibles en el ZIP.
- No se actualizaron las tablas `ttrail_challenge_entries` de 2027 porque exigen vinculación a identidades Supabase Auth.

## Imágenes que requieren revisión manual
- 15/11 10:48 — autor numérico: comunica «mi mejor tiempo» y aporta captura, pero no escribe el dato.
- 22/11 14:38 y 14:50 — autor numérico: resultados de 5 km extraídos de una actividad de 10 km; tiempo no visible.
- 22/11 14:52 — autor numérico: carrera de Soria, 5 km; tiempo no visible.
- 16/12 13:44 — captura enviada, hora sin dato en el mensaje; el 16/12 21:21 se anota Carlos 54:12.
- 17/12 14:20 y 14:21 — dos capturas de resultados sin cifra en el texto.
- 24/12 10:28 — Maribel adjunta captura, sin cifra en texto (después aparece 51:13 en clasificación).
- 31/12 13:01 — Coral anuncia nueva marca y envía dos capturas: posterior clasificación indica 44:28.
- 31/12 20:33 — Diana envía captura: posterior clasificación indica 48:50.
- 01/01 00:35 — participante identificado solo por teléfono adjunta captura, sin tiempo transcrito.
- 01/01 16:31 — dos imágenes de participante identificado solo por teléfono, sin valor ni certeza de que correspondan a diciembre.

## Reconciliación
- Noviembre: la clasificación del 22/11 recoge 4 hombres y 5 mujeres. Algunas fotos podrían representar marcas adicionales, reemplazadas o que nunca se anotaron en la clasificación; confirmar antes de ampliar.
- Diciembre: 54:12 pertenece a Carlos Frías (confirmado mediante captura); el 46:53 figuraba como Carlos Ramos en clasificación escrita y no se mantiene como resultado atribuido. Coral: 44:28 aceptada por el usuario.
- Diciembre: Joan indica el 01/01 a las 15:53 que aún falta que quienes participaron se apunten en el ranking y anuncia ganador para el día siguiente. No dar los podios por cerrados.
- Diana queda normalizada a Diana Alonso. Carlos queda normalizado a Carlos Frías según captura facilitada por el usuario; no confundir con Carlos Ramos.
- La vista histórica 2026 de GitHub todavía usa `localStorage`. Este cambio añade un respaldo en Supabase, pero aún no conecta la vista a la nueva tabla.

## Revisión de capturas aportadas el 01/01/2027
- Ledesma: San Silvestre Vallecana, 10,07 km, 45:43. Nuevo resultado incorporado.
- Diana Alonso: 10,07 km, 48:50. Identidad normalizada desde «Diana».
- Coral: el usuario acepta 44:28; captura del reloj muestra 9,82 km y 44:29,8. Excepción explícita (no validar automáticamente por distancia).
- Maribel Téllez, alias Mariquilla Power: 10,01 km, 51:13 de tiempo en movimiento.
- Maxi Roccia: captura con vuelta de 10 km y mejor registro de 50:56.
- Carlos Frías (no Ramos): captura Strava 10,27 km, 54:12 de tiempo en movimiento, Soria. Sustituye la antigua fila «Carlos Ramos, 46:53». La marca 46:53 se conserva únicamente como antecedente no atribuido, no como resultado verificado.
- Andrés Martín: 45:20 continúa pendiente de evidencia.
- Diciembre sigue pendiente de cierre oficial. Cambios del histórico 2026 no equivalen a alta de atletas en Supabase Auth.

## Confirmación final del responsable del club
El responsable confirma expresamente «todos confirmados» el 01/01/2027. Se marcan los siete resultados existentes de diciembre como `admin_confirmed` en Supabase, incluida la marca de Andrés Martín (45:20), que carecía de captura. Noviembre mantiene sus nueve resultados `official_chat`.
La marca de 46:53 atribuida anteriormente a «Carlos Ramos» no se incorpora: no se conoce de forma fiable la identidad de ese tiempo y no sustituye al resultado acreditado de Carlos Frías (54:12). No inventar una octava participación.
La PR permanece sin fusionar y la web de histórico 2026 sigue usando localStorage hasta integrar su consulta con Supabase.
