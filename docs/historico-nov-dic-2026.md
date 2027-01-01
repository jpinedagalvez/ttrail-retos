# Histórico noviembre–diciembre 2026: importación WhatsApp
Fecha de corte: 1 de enero de 2027 (exportación recibida).
Fuente: export de WhatsApp de Club Ttrail RETOS, solo texto; multimedia omitida.
Destino en Supabase: `public.ttrail_historical_results`.

## Importados en base de datos
- Noviembre: 9 marcas; clasificación copiada del 22/11; Joan confirma ganadores Nicholas Kelly e Irene el 01/12.
- Diciembre: 6 marcas; última clasificación escrita en el chat el 01/01/2027 entre 17:26 y 18:24.
- Estado diciembre: `declared_pending_evidence`, sin afirmar cierre oficial.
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
- Diciembre: las marcas Carlos 54:12 y Coral 52:18 del 16/12 quedan superadas por 46:53 y 44:28 en la lista del 01/01; no duplicar.
- Diciembre: Joan indica el 01/01 a las 15:53 que aún falta que quienes participaron se apunten en el ranking y anuncia ganador para el día siguiente. No dar los podios por cerrados.
- Normalizar identidades entre «Diana» / Diana Alonso y «Carlos» / Carlos Ramos solo cuando la correspondencia esté confirmada.
- La vista histórica 2026 de GitHub todavía usa `localStorage`. Este cambio añade un respaldo en Supabase, pero aún no conecta la vista a la nueva tabla.
