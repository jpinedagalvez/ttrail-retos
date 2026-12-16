# Validación local

Desde la raíz, inicia el servidor en una terminal:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

En otra terminal, con Node.js y Chromium en `/usr/bin/chromium`:

```sh
test_tools=/tmp/ttrail-test-deps
mkdir -p "$test_tools"
npm install --prefix "$test_tools" --cache /tmp/ttrail-npm-cache --no-save --no-package-lock --no-audit --no-fund playwright-core@1.65.2 @electric-sql/pglite@0.6.1
curl -fsS https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js -o "$test_tools/xlsx.full.min.js"
curl -fsS https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.0/dist/umd/supabase.min.js -o "$test_tools/supabase.min.js"
export NODE_PATH="$test_tools/node_modules"
export TTRAIL_XLSX_PATH="$test_tools/xlsx.full.min.js"
export TTRAIL_SUPABASE_PATH="$test_tools/supabase.min.js"
node --test tests/retos-rankings.cjs tests/reglamento.cjs
node tests/browser.cjs
node tests/auth-browser.cjs
```

- **SQL** ejecuta las migraciones sobre tablas sintéticas en PostgreSQL embebido. Verifica los tres resultados de referencia, rachas, empates, paginación, acceso a retos futuros, duplicados, publicación en Madrid, validación de marcas y actividades, separación de roles, evidencias referenciadas y auditoría de sorteos.
- **Chromium público** verifica 58 resultados históricos, incluidos los nueve de noviembre, clasificación, perfiles, migración repetible de `localStorage`, restricciones sin sesión y navegación móvil y de escritorio.
- **Chromium autenticado** usa el cliente real de Supabase con respuestas HTTP sintéticas. Verifica la interfaz de OTP, dashboard, atleta inscrito y no inscrito, entrenador, administrador y limpieza al cerrar sesión. Todos los accesos del navegador a Supabase se interceptan. La entrega de correo, las políticas reales y Storage requieren validación en DEV.

Los dos escenarios de Chromium sirven localmente las bibliotecas descargadas con TLS verificado. La conectividad directa de Chromium a jsDelivr y Supabase se comprueba por separado en el ensayo de despliegue.

La suite de reglamento comprueba los siete totales de referencia, rachas, empates, publicación, permisos, duplicados, correcciones y atomicidad. Chromium autenticado simula las RPC para registro manual y archivos CSV y Excel. Para ensayar el calendario privado en PGlite, usa el mismo entorno de pruebas y ejecuta `TTRAIL_SEED=/ruta/privada/calendario-2027.sql node --test tests/reglamento.cjs`. Usa únicamente el SQL de confianza revisado. No copies el archivo al repositorio público.
