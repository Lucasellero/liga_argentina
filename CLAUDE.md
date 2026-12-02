# CLAUDE.md — Liga Argentina Basketball Stats

## Proyecto
Dashboard de estadísticas y scouting de la Liga Argentina de Básquet (Temporada Regular 2025/26).
Busca ser una herramienta util para equipos y aficionados con conocimientos del deporte y datos.
Desplegado en **Vercel** desde `docs/` (configurado en `vercel.json`).

## Deployment
- **Versionado de JS/CSS (noviembre 2026)**: el mismo `scripts/minify.js` agrega `?v=<hash del contenido>` a cada `.js`/`.css` local referenciado en los HTML (solo en el build de Vercel). Necesario porque `vercel.json` permite reutilizar JS/CSS hasta un día (`stale-while-revalidate`) y el HTML no se cachea: tras un deploy el navegador mezclaba HTML nuevo con JS viejo y rompía la navegación (caso real: pestaña Clutch en blanco, 28/11/2026). Referenciar los assets sin query string en el HTML; una referencia a un archivo inexistente hace fallar el build.
- **Plataforma**: Vercel. El repo es `Lucasellero/liga_argentina` en GitHub. Vercel deploya automáticamente al hacer push a `main`.
- **Root servido**: `docs/` (definido en `vercel.json` → `outputDirectory: "docs"`).
- **URL base**: `https://<proyecto>.vercel.app/` → sirve `docs/index.html`.
- **Build step (agosto 2026)**: `vercel.json` tiene `"buildCommand": "npm run build"`, que corre `scripts/minify.js` (usa `esbuild`) para minificar los 5 JS de liga (`liga_argentina.js`, `liga_nacional.js`, `liga_femenina.js`, `liga_proximo.js`, `argentina_formativas.js`) **solo en el contenedor de build de Vercel**. El código fuente en el repo (`docs/*/​*.js`) queda sin minificar y se sigue editando directo, como siempre — nunca correr `npm run build` sobre el checkout local si vas a commitear después, porque sobreescribe esos archivos in place. `esbuild` no renombra identificadores de scope global en modo transform (sin `bundle`), así que las funciones invocadas desde `onclick="..."` en los HTML sobreviven intactas — verificado antes de mergear este cambio.

### Cómo agregar una nueva liga
Cada liga vive como subcarpeta dentro de `docs/`. Pasos:

1. **Copiar los archivos** de la nueva liga a `docs/<nombre-liga>/`:
   ```
   cp -r /ruta/local/<nombre-liga>/docs docs/<nombre-liga>
   ```
   La subcarpeta debe contener: `index.html`, los CSVs (`*.csv`) y `logos/`.

2. **Actualizar el link de navegación cruzada** en el nuevo `docs/<nombre-liga>/index.html`:
   - El link hacia liga_argentina debe ser `href="../"` (sube un nivel al root).
   - El link hacia otra liga hermana debe ser `href="../<otra-liga>/"`.

3. **Actualizar el link en `docs/index.html`** (liga_argentina) que apunta a la nueva liga:
   - Usar `href="<nombre-liga>/"` (path relativo desde el root, sin `../`).

4. **Commitear y pushear**:
   ```bash
   git add docs/<nombre-liga>/ docs/index.html
   git commit -m "Add <nombre-liga>"
   git push origin main
   ```

### Regla clave de rutas
> Todos los paths entre ligas deben ser **relativos al root deployado** (`docs/`).
> - Desde `docs/index.html` hacia una sub-liga: `liga_nacional/` ✓
> - Desde `docs/liga_nacional/index.html` hacia el root: `../` ✓
> - Desde `docs/liga_nacional/index.html` hacia otra sub-liga: `../liga_regional/` ✓
> - Nunca usar paths que suban más de un nivel (`../../`) porque rompen en deployment.

### Auth — login compartido entre ligas

**Estado (agosto 2026): reactivado.** Estuvo desactivado entre julio y agosto 2026 mientras Supabase estaba restringido por exceder la cuota de egress (ver "Incidente: Supabase egress excedido" más abajo) — el modal de 5 min y el botón `#headerLogin` se sacaron por completo en las 4 ligas. Una vez confirmado que Supabase volvió a estar sano (`HTTP 200` en `/auth/v1/settings`, sin restricción), se restauró el comportamiento original completo descrito abajo, verificado por navegador headless en las 4 ligas antes de pushear.

**Nota sobre el panel admin (Mercado de Pases):** en el camino de ida y vuelta del login, `docs/liga_argentina/liga_argentina.js` y `docs/liga_nacional/liga_nacional.js` habían perdido por completo la lógica que muestra `#mktAdminWrap` (chequeo de `ADMIN_EMAILS` dentro del bloque `isAuthed`) — quedó `display:none` fijo sin ningún código que lo revirtiera, dejando el botón de generar placas inalcanzable para cualquiera. Se restauró junto con el resto del auth guard.

El `login.html` y `register.html` viven en `docs/` (raíz) y son compartidos por todas las ligas.

**Flujo de login:**
1. Cada `docs/<liga>/index.html` tiene un auth guard al inicio del script.
2. Si el token es válido, muestra el nombre del usuario en el header y oculta el botón `#headerLogin`.
3. Si no hay token (o está expirado), se muestra el botón **"Iniciar sesión"** (`#headerLogin`) en el header en todo momento. Después de **5 minutos exactos** (`setTimeout` de 300000ms) aparece un modal bloqueante sin botón de cerrar que obliga al login o registro.
4. El modal tiene dos botones: "Iniciar sesión" → `login.html` y "Registrarme gratis" → `register.html`.
5. `login.html` lee el parámetro `returnTo` después del login exitoso y redirige a esa ruta. Si no hay `returnTo`, vuelve a `index.html` (liga_argentina).
6. El logout (`authLogout()`) redirige a `../login.html?returnTo=<liga>/`.

**Botón `#headerLogin`:** `<a>` con `id="headerLogin"` ubicado en el header (esquina superior derecha), junto a `#headerUser`. Visible por defecto en el HTML (`display:inline-flex`). El auth guard lo oculta (`display:none`) si el usuario está autenticado. Lleva a `../login.html?returnTo=<liga>/`. Al agregar una nueva liga, copiar el elemento con el `returnTo` correcto.

**Nota:** el tiempo transcurrido se persiste en `sessionStorage` con la clave `scouteado_session_start`. Si el usuario recarga la página, el timer continúa desde donde quedó. Al cerrar la pestaña, `sessionStorage` se limpia y el timer vuelve a 0. Si navega entre ligas dentro de la misma pestaña, la clave persiste y el tiempo sigue corriendo.

**Regla al agregar una nueva liga:** definir `LOGIN_URL` y `REGISTER_URL` correctos en el auth guard (`../login.html?returnTo=<nombre-liga>/` y `../register.html`). El modal los usa para los botones.

### Register — selección de liga y club

`register.html` tiene un selector encadenado de **Liga → Club**:

1. El usuario primero elige su liga (`<select id="liga">`): `liga_argentina`, `liga_nacional` o `liga_femenina`.
2. Al cambiar la liga, `onLigaChange()` puebla dinámicamente el `<select id="club">` con los equipos de esa liga y lo habilita (arranca `disabled`).
3. Ambos campos son requeridos. Si el usuario intenta registrarse sin seleccionarlos, aparecen los mensajes de error `ligaErr` / `clubErr`.

**Equipos por liga (objeto `TEAMS_BY_LIGA` en el script de `register.html`):**
- `liga_argentina` (34 equipos, temporada 2026/27, 17 Norte + 17 Sur — ver `CONF_NORTE`/`CONF_SUR` en `liga_argentina.js`): incluye los 7 que entraron (BARRIO JARDIN (T), EL CEIBO (SF), MITRE (POSADAS), RIACHUELO (LR), UNION (SF), REGATAS (SN), RIVER) y RACING (A), que sigue en la categoría. Salieron COLON (SF), EL TALAR, ESTUDIANTES (T), FUSION RIOJANA, HURACAN (LH), LANÚS (ascendió a Liga Nacional) y RIVADAVIA (MZA).
- `liga_nacional` (18 equipos, temporada 2026/27): ARGENTINO (J), ATENAS (C), BOCA, FERRO, GIMNASIA (CR), INDEPENDIENTE (O), INSTITUTO, LA UNION FSA., LANUS, OBERA, OLIMPICO (LB), PEÑAROL (MDP), PLATENSE, QUIMSA, RACING (CH), REGATAS (C), SAN LORENZO, SAN MARTIN (C). **LANÚS ascendió** desde Liga Argentina. **OBRAS y UNION (SF) salieron de la categoría** (descenso/baja) y ya no compiten en Liga Nacional 2026/27.
- `liga_femenina` (18 equipos): BOCHAS (CC), CHAÑARES, DEP. BERAZATEGUI, EL BIGUA (NQN), EL TALAR, FERRO, FUSION RIOJANA, GORRIONES (RIO IV), HINDU (C), INDEPENDIENTE (NQN), INSTITUTO, LANUS, NAUTICO (R), OBRAS, QUIMSA, ROCAMORA, SAN JOSE (MENDOZA), UNION FLORIDA
- `liga_proximo` (19 equipos): ARGENTINO (J), ATENAS (C), BOCA, FERRO, GIMNASIA (CR), INDEPENDIENTE (O), INSTITUTO, LA UNION FSA., OBERA, OBRAS, OLIMPICO (LB), PEÑAROL (MDP), PLATENSE, QUIMSA, RACING (CH), REGATAS (C), SAN LORENZO, SAN MARTÍN (C), UNION (SF)

**Metadata guardada en Supabase** (`auth/v1/signup` → campo `data`):
```json
{ "nombre": "...", "apellido": "...", "telefono": "...", "liga": "liga_nacional", "club": "OBRAS" }
```
El campo `liga` usa el valor del `<option value="">` (snake_case), no el label visible.

**Al agregar un nuevo equipo a una liga:** actualizar el array correspondiente en `TEAMS_BY_LIGA` dentro de `register.html`.

### Botones de navegación entre ligas (header)

**⚠️ ESTADO ACTUAL (desde noviembre 2026): Liga Desarrollo volvió a la navegación; Liga Femenina sigue oculta.** El header propio de `docs/liga_proximo/index.html` tampoco linkea más a Femenina (se sacó ese botón). El 05/11/2026 se agregó `<a class="hseg-opt" href="../liga_proximo/">Desarrollo</a>` al selector segmentado de Liga (`.hseg`) en los headers de `docs/liga_argentina/index.html` y `docs/liga_nacional/index.html` (orden Nacional → Argentina → Desarrollo), porque la temporada 2026/27 de Desarrollo ya arrancó (primer partido 27/09/2026) y hay clientes que la usan. Lo que sigue describe el estado de septiembre 2026, vigente todavía para Femenina: los headers de `docs/liga_argentina/index.html` y `docs/liga_nacional/index.html` solo muestran botones hacia **Liga Nacional ↔ Liga Argentina**; los `<a href="../liga_femenina/">` y `<a href="../liga_proximo/">` fueron eliminados de ambos. Decisión de producto: esas dos ligas no arrancaron su temporada 2026/27 (ver "Flujo de actualización automática") y no se quería que el usuario navegara a un dashboard sin datos nuevos. Las páginas `docs/liga_femenina/index.html` y `docs/liga_proximo/index.html` **siguen desplegadas** (accesibles por URL directa o por quien tenga el link, y su propio header interno sigue linkeando a las demás ligas sin cambios) — esto es solo una desconexión de la navegación visible, no un unpublish. `register.html` tampoco se tocó: `TEAMS_BY_LIGA` sigue ofreciendo `liga_femenina` y `liga_proximo` como opción de registro.

**Para reactivar los botones** (cuando esas ligas retomen temporada): restaurar los dos `<a href="../liga_femenina/">…</a>` y `<a href="../liga_proximo/">…</a>` en el header de `docs/liga_argentina/index.html` y `docs/liga_nacional/index.html` — ver el bloque "Botones de las otras ligas" más abajo para el markup exacto (mismo estilo violeta, mismo orden).

Cuando las 4 ligas están activas en la navegación, cada página tiene **4 botones** de navegación cruzada en el header, uno por cada liga. Orden fijo: **Liga Nacional → Liga Argentina → Liga Femenina → Liga Desarrollo**.

**Botón de la liga activa (página actual):**
- Renderizado como `<span>` (no `<a>`, no es clickeable)
- `cursor:default; font-weight:700`
- Color teal (`--teal-l`): `border:1.5px solid rgba(45,212,191,.7); background:rgba(45,212,191,.22)`
- Aplica a **todas** las ligas (Nacional, Argentina, Femenina y Desarrollo)

**Botones de las otras ligas (links):**
- Renderizado como `<a href="...">`
- Color violeta (`--purple-l`) para todos: `border:1px solid rgba(139,92,246,.3); background:rgba(139,92,246,.08)`
- Hover: `rgba(139,92,246,.18)`; `font-weight:600`

**Estilo común a todos los botones:**
- `display:inline-flex; align-items:center; justify-content:center; gap:5px; min-width:120px`
- `padding:3px 10px; border-radius:20px; font-size:0.68rem`
- Ícono `›` **siempre a la derecha** del texto (nunca a la izquierda)
- Al agregar una nueva liga: añadir su botón activo en la nueva página y su botón link (violeta) en las páginas activas, respetando el orden

### Actualizar CSVs de una liga desplegada
Reemplazar los archivos en `docs/<nombre-liga>/` y pushear. Vercel re-deploya automáticamente.

## Estructura

El repo tiene dos niveles: la raíz del repo (git root) y `liga_argentina/` que es el proyecto principal desplegado en Vercel.

```
<repo-root>/
  .github/workflows/scraper.yml  # CI/CD: corre scrapers diariamente y pushea
  .github/workflows/mercado.yml  # CI/CD: refresca Mercado de Pases (LA + LN) 4 veces al día y pushea
  backend/
    .env                         # Variables de entorno del backend
  scouting/                      # Análisis y reportes de scouting
    boca_scouting.py             # Script de análisis ofensivo (rebotes) Boca
    oreb_analysis.py             # Script de análisis de rebotes ofensivos
    Claude_Scouting.md           # Guía de prompts para scouting con Claude
    *.docx                       # Reportes de scouting exportados
  liga_argentina/                # Proyecto principal (Vercel lo sirve desde aquí)

liga_argentina/
  vercel.json                    # Config Vercel: outputDirectory = "docs"
  CLAUDE.md                      # Este archivo
  Scraper/
    data_scraper.py              # Scraper de stats (Liga Argentina)
    data_scraper_nacional.py     # Scraper de stats (Liga Nacional)
    data_scraper_femenina.py     # Scraper de stats (Liga Femenina)
    data_scraper_proximo.py      # Scraper de stats (Liga de Desarrollo)
    shot_map_scraper.py          # Scraper de mapas de tiro (Liga Argentina)
    shot_map_scraper_nacional.py # Scraper de mapas de tiro (Liga Nacional)
    shot_map_scraper_femenina.py # Scraper de mapas de tiro (Liga Femenina)
    shot_map_scraper_proximo.py  # Scraper de mapas de tiro (Liga de Desarrollo)
    pbp_scraper.py               # Scraper jugada a jugada (Liga Argentina)
    pbp_scraper_nacional.py      # Scraper jugada a jugada (Liga Nacional)
    pbp_scraper_femenina.py      # Scraper jugada a jugada (Liga Femenina)
    pbp_scraper_proximo.py       # Scraper jugada a jugada (Liga de Desarrollo)
    players_dob_scraper.py       # Scraper de fechas de nacimiento
    player_photos_scraper.py     # Scraper de fotos de jugadores (lee players_dob.csv)
    mercado_scraper.py           # Scraper del Mercado de Pases en vivo (Liga Argentina, fuente pickandroll.com.ar)
    mercado_scraper_nacional.py  # Scraper del Mercado de Pases en vivo (Liga Nacional, fuente pickandroll.com.ar)
    requirements.txt             # cloudscraper, pandas, bs4, lxml, playwright
  modelos/                       # ML: similitud entre jugadores
    CLAUDE_MODELOS.md            # Documentación técnica de los modelos
    similitud_liga_argentina/    # Paquete Python: similitud entre jugadores (Liga Argentina)
      feature_engineering.py
      normalization.py
      preprocessing.py
      queries.py
      similarity_model.py
    similitud_liga_nacional/     # Paquete Python: similitud entre jugadores (Liga Nacional)
      (misma estructura)
  docs/                          # Raíz servida por Vercel
    index.html                   # App Liga Argentina (SPA, ~3700 líneas, vanilla JS + Tailwind CDN)
    liga_argentina.csv           # Stats por jugador/partido (~11k filas)
    liga_argentina_shots.csv     # Mapa de tiros (~57k filas)
    liga_argentina_pbp.csv       # Jugada a jugada (eventos por partido)
    fixture_upcoming.csv         # Partidos por jugar (fecha,hora,local,visitante,estadio)
    players_dob.csv              # Fechas de nacimiento (compartido entre ligas)
    mercado.json                 # Mercado de pases en vivo (tab "Mercado")
    CLAUDE_MERCADO.md            # Documentación técnica del tab Mercado
    login.html                   # Auth compartida entre ligas
    register.html                # Registro compartido entre ligas
    logos/                       # JPEGs de equipos Liga Argentina + favicon/logo
    stories/                     # Artículos de análisis (no linkeados desde la app)
      story_equipos.html
      story_ferro.html
      story_independiente_o.html
      story_la_union_fsa.html
      story_jugador.html
      story_obras.html
      story_tomatis.html
      story_equipos.md           # Borrador/fuente del artículo de equipos
    liga_nacional/               # Liga Nacional (misma estructura, sirve en /liga_nacional/)
      index.html
      liga_nacional.csv
      liga_nacional_shots.csv
      liga_nacional_pbp.csv
      fixture_upcoming.csv
      mercado.json               # Mercado de pases en vivo (tab "Mercado")
      logos/
    liga_femenina/               # Liga Femenina (sirve en /liga_femenina/)
      (misma estructura)
    liga_proximo/                # Liga de Desarrollo (sirve en /liga_proximo/)
      (misma estructura)
```

## Flujo de actualización automática

**⚠️ ESTADO ACTUAL (desde septiembre 2026): el cron diario está REACTIVADO, acotado a Liga Argentina + Liga Nacional.** El 22/09/2026 se hizo el rollover de temporada para las 4 ligas (ver `docs/<liga>/archive/2025-26/` más abajo y el toggle de temporada del frontend), pero el cron de `scraper.yml` había quedado sin reactivar. La temporada 2026/27 de Liga Nacional ya arrancó (primer partido 28/09/2026, LANÚS vs GIMNASIA (CR)); Liga Argentina tiene el fixture confirmado (21/09/2026) pero al 29/09/2026 todavía no cargó partidos en el sitio. Liga Femenina **sigue sin arrancar su temporada 2026/27** — sus steps en `.github/workflows/scraper.yml` quedan comentados. **Liga de Desarrollo se reactivó el 05/11/2026** (steps descomentados, sumada a la descarga/subida de PBP a Supabase y al commit diario de sus CSVs de stats/shots; fix de `sys.exit(0)` aplicado a sus 3 scrapers, y `pbp_scraper_proximo.py` recibió los mismos guards de cache que `pbp_scraper.py` — descarta PBP sin `Fecha` o de otra temporada, necesario porque el archivo en Supabase todavía era el de 2025/26).

**Bug de `recaps.json` (corregido, septiembre 2026):** el 01/08/2026 el workflow había fallado en "Commitear CSVs actualizados" con `fatal: pathspec 'docs/liga_argentina/recaps.json' did not match any files` porque `recap_generator.py` podía terminar sin nunca haber escrito el archivo (si no había partidos nuevos, o si faltaba `ANTHROPIC_API_KEY`), y el `git add` de una lista fija fallaba sobre un archivo inexistente. Fix aplicado: `recap_generator.py` ahora crea `recaps.json` con `{}` apenas arranca si no existe, y el step de commit itera la lista de archivos con `[ -f "$f" ] && git add "$f"` en vez de pasarlos todos juntos a un solo `git add`, así un archivo faltante no corta el resto del step.

**Bug de "temporada sin arrancar" (corregido, septiembre 2026):** los 3 scrapers de Argentina/Nacional (`data_scraper*.py`, `shot_map_scraper*.py`, `pbp_scraper*.py`) hacían `sys.exit(1)` cuando no había partidos en el rango de fechas o el CSV de stats todavía no existía — un estado normal antes/al principio de temporada, no un error. Como GitHub Actions corta el job entero en el primer step que falla, esto rompía el workflow completo (incluida Liga Nacional, que corre después de Liga Argentina en la secuencia) todos los días hasta que Liga Argentina tuviera su primer partido cargado. Fix: esos casos ahora son `log.warning(...)` + `sys.exit(0)`. Liga de Desarrollo ya tiene el fix (noviembre 2026); Liga Femenina tiene el mismo patrón sin corregir — replicar este fix ahí cuando se reactiven sus steps.

**Bug de "boxes de partidos en curso" (corregido, noviembre 2026):** los scrapers de stats consideraban "jugado" a todo partido cuyo fixture mostrara marcador (`home_score is not None`), pero el fixture muestra el marcador **parcial** de los partidos en juego. Si el workflow corría mientras un partido estaba en curso, se guardaba un box a medias (o 0-0 con 0 posesiones) y, como la cache es por clave estable `fecha|local|visitante`, **nunca se re-scrapeaba** al terminar. Se vio el 31/10 y 08/11/2026 en Liga Nacional (QUIMSA–PEÑAROL 0-0, QUIMSA–INSTITUTO 51-41 en vez de 88-92, SAN LORENZO–SAN MARTÍN, RACING–REGATAS), y los mismos casos en Liga Argentina (3: CENTRAL ENTRERRIANO–REGATAS (SN), ROCAMORA–PROVINCIAL (R), RIACHUELO (LR)–BARRIO JARDIN (T)) y Desarrollo (2: BOCA–LA UNION FSA., GIMNASIA (CR)–OBERÁ); al correr el scraper corregido, 5 partidos de Argentina del 24/11 todavía en curso (0-0) se omitieron correctamente; también había tiros parciales de esos partidos en los `*_shots.csv`. Fix en `data_scraper.py`, `_nacional.py`, `_proximo.py` y `_femenina.py` (mismo `main()` en las 4):
- **Solo se guardan partidos finalizados.** `fetch_game_finalized()` consulta `/{liga}/partido/Marcador/{id}?handler=Recargar` (2 KB; la propia página del partido lo usa para su pill "Finalizado / En Curso") y lee `data-finalizada="true"`. El fixture no trae estado y la página completa del partido pesa 1,4 MB. Si no se puede determinar el estado (error de red), el partido se omite y se reintenta en la próxima corrida.
- **Re-scrape de boxes cacheados incompletos:** si el marcador del fixture no coincide con los `Puntos` de TOTALES ni con la suma de jugadores del CSV (`cached_game_scores` / `is_cached_game_incomplete`), el partido se re-scrapea (si ya terminó) y sus filas viejas se **reemplazan** por clave estable, sin duplicar. Si sigue en curso, se descartan las filas parciales del CSV. Excepción: marcador con exactamente un 0 (ej. 0-20) = ganado por defecto, el box queda en cero a propósito (caso COMUNICACIONES–SAN ISIDRO, 20/11/2026) y no se considera incompleto.
- **`shot_map_scraper*.py`:** un partido cacheado con menos de `SHOTS_MIN_RATIO` (90 %) de los intentos de campo del box (`T2I+T3I`) se re-scrapea y se reemplaza; el 10 % de tolerancia absorbe los 1-2 tiros que el sitio omite a veces. Partidos sin intentos en el box (ganados por defecto) no se scrapean. Si el re-scrape trae menos tiros TIRO2/TIRO3 que lo cacheado, se conserva lo viejo (se descartan las filas nuevas, con un `warning`) para no duplicar; ese partido seguirá apareciendo como incompleto en cada corrida.
- **`pbp_scraper.py` / `_nacional.py` / `_proximo.py`:** un partido cacheado cuyo marcador final del PBP (comparado sin importar el orden local/visitante) no coincide con los puntos del box se re-scrapea y reemplaza. Probado con `--dry-run` contra copias reales del PBP de Supabase, sin falsos positivos: Argentina 1 detectado (26/10/2026 REGATAS (SN)–RACING (A): PBP 106-104 vs box 108-104, faltan eventos en la fuente, así que podría re-scrapearse en cada corrida); Nacional 0; Desarrollo 1 (BOCA–LA UNION FSA. 09/11, PBP cortado en el 1er período). `pbp_scraper_femenina.py` y los `sys.exit(1)` de `data_scraper_femenina.py`/`shot_map_scraper_femenina.py` no se tocaron (liga desactivada).
- Para auditar a mano: `python3 scraper/data_scraper_nacional.py --dry-run` marca como `[cached INCOMPLETO …]` los boxes que se re-scrapearían.

**Conferencias de Liga Nacional (verificado noviembre 2026):** Nacional 2026/27 **no tiene conferencias** — la API oficial (`/api/clasificacion/21871/grupos`) devuelve un único grupo "SERIE REGULAR" y `renderStandings()` de `liga_nacional.js` arma una sola tabla (`#posAllTbody`) con los 18 equipos (incluido LANÚS, que ya tiene logo, `TEAM_CITY` y entrada en `register.html`). `CONF_NORTE`/`CONF_SUR` de `liga_nacional.js` son restos de temporadas anteriores y hoy solo alimentan la normalización de nombres (`_CANON_TEAM`); no asignarle conferencia a Lanús ahí sería inventar un dato que la fuente no tiene.

El workflow corre todos los días a las **01:30 y 06:00 ART** (cron `30 4 * * *` y `0 9 * * *` UTC). También se puede disparar manualmente desde GitHub Actions (`workflow_dispatch`).

**Secuencia completa (Argentina + Nacional + Desarrollo; Femenina comentada):**
1. Descargar PBP de Argentina y Nacional desde Supabase (para scraping incremental)
2. Scrapers Liga Argentina (stats, shots, PBP)
3. Scrapers Liga Nacional (stats, shots, PBP)
4. Limpieza de partidos fuera de temporada regular (clave estable, ver más abajo)
5. Subir PBP filtrado (Argentina + Nacional) a Supabase
6. `git commit` + `git push` → Vercel redeploya automáticamente

**Predicciones de victoria — ELIMINADAS (noviembre 2026):** existió un modelo de regresión logística (`modelos/modelo_liga_nacional.py`) que generaba `predicciones_upcoming.csv` y una barra "prob. victoria" en las cards de partidos próximos de Liga Nacional. Se borró todo (script, `.pkl`, CSV, step del workflow, código del frontend, CSS `.pcard-pred*`, `update_nacional.py` y `scikit-learn`/`joblib` de requirements). Los modelos de similitud (`modelos/similitud_*`) no se tocaron. No reintroducir sin acordarlo antes.

**Archivos que actualiza el commit diario:** CSVs de stats/shots de Argentina, Nacional y Desarrollo. Femenina no se toca mientras esté desactivada.

**Para reactivar Femenina y Desarrollo cuando arranquen sus temporadas:** descomentar sus steps en `scraper.yml`, agregarlas de nuevo a la lista `files` del step "Subir PBP a Supabase" y al loop de "Descargar PBP desde Supabase", y aplicarles el mismo fix de `sys.exit(0)` en "temporada sin arrancar" (arriba) — `FIXTURE_START_DATE` en ambos scrapers ya fue actualizado en el rollover del 22/09/2026.

**Para actualizar Liga Nacional manualmente** (equivale al workflow pero solo para esa liga): `scraper/update_nacional.py` se eliminó (noviembre 2026). Correr los 3 scrapers individuales a mano:
```bash
python scraper/data_scraper_nacional.py && python scraper/shot_map_scraper_nacional.py && python scraper/pbp_scraper_nacional.py
```

## Carpetas `archive/2025-26/`

Cada liga (`docs/liga_argentina/`, `docs/liga_nacional/`, `docs/liga_femenina/`, `docs/liga_proximo/`) tiene una subcarpeta `archive/2025-26/` con los CSV completos de la temporada 2025/26 (stats, shots y PBP). Se movieron ahí el 22/09/2026 al arrancar la temporada 2026/27, porque los CSV no tienen columna de temporada y mezclar ambas en el mismo archivo habría hecho que el modelo entrenara sobre un historial sin poder distinguir una temporada de otra. Los CSV "en vivo" (`docs/<liga>/<liga>.csv`, etc.) quedaron vacíos (solo header) listos para que los scrapers los llenen con la temporada 2026/27.

El dashboard accede a esta carpeta a través del **toggle de temporada** agregado en el frontend (no es un archivo puramente histórico sin uso, a diferencia de lo que sería un archivo de solo-lectura).

## Partidos a excluir (torneos fuera de temporada regular)

Ciertos partidos son scrapeados automáticamente pero **no pertenecen a la temporada regular** y deben eliminarse del CSV después de cada scrape. Mecanismo único (desde septiembre 2026): clave estable `fecha|equipoA|equipoB` — **nunca `IdPartido`**, que es dinámico y cambia en cada request (ver sección "IDs dinámicos"). Este mecanismo vive en 3 lugares que hay que mantener en sync si aparece un torneo nuevo para excluir:

1. `scraper/data_scraper_nacional.py` — `BLOCKED_GAME_KEYS` (antes de que el partido entre al CSV de stats)
2. `scraper/pbp_scraper_nacional.py` — `BLOCKED_GAME_KEYS` (antes de que entre al CSV de PBP)
3. El step "Eliminar partidos fuera de temporada regular – Liga Nacional" en `scraper.yml` — `EXCLUDED_PAIRS` (limpieza post-hoc sobre los 3 CSV, por si un partido ya se coló)

`shot_map_scraper_nacional.py` no necesita su propia lista: la lista de partidos a scrapear la deriva del CSV de stats, así que un partido bloqueado en `data_scraper_nacional.py` nunca llega a `shot_map_scraper_nacional.py` tampoco.

Los 3 lugares están **vacíos para la temporada 2026/27** (los partidos de Copa Liga Malvinas y la Supercopa Boca-Instituto de 2025/26 quedaron archivados en `archive/2025-26/`). Si aparece un torneo especial esta temporada, completar los 3 con la misma clave, por ejemplo:
```python
BLOCKED_GAME_KEYS: set[tuple[str, frozenset[str]]] = {
    ("DD/MM/AAAA", frozenset({"EQUIPO_A", "EQUIPO_B"})),
}
```

## Fixes de datos del 24/11/2026 (Liga Argentina 2026/27; lógica compartida aplicada a las 4 ligas)

- **Partidos ganados por defecto (`FORFEIT_GAMES`)**: en `data_scraper*.py`, dict clave estable `fecha|local|visitante` → `(pts_local, pts_visit)`. Caso: COMUNICACIONES–SAN ISIDRO 20/11/2026 (Tribunal AdC, 20-0 a San Isidro): la página del partido dice 0-0 `FINALIZADO` y el fixture dice 0-20, o sea la fuente es inconsistente. `apply_forfeit_overrides()` pisa el marcador del fixture, `forfeit_rows()` guarda **solo las 2 filas TOTALES** (Puntos 0/20, `Ganado` correcto, 0 min, 0 intentos, sin jugadores) y el partido se trata como finalizado sin consultar `fetch_game_finalized`. `is_cached_game_incomplete` ahora, para marcador con un solo 0, compara solo los TOTALES con el marcador (si el box cacheado trae otra cosa se re-scrapea). `shot_map_scraper*` lo saltea solo (0 intentos). Para sumar otro caso: agregar la clave al dict de la liga. Frontend (solo `liga_argentina.js`): `buildRAW_T` detecta TOTALES con 0 min y 0 intentos, **no** los suma a PJ/PTS/ratings/gamelog y los guarda en `t._forfeits`; `teamRecordGames(t)` (gamelog + forfeits) alimenta `renderStandings()` y `getTeamStandingLabel()` → San Isidro suma W, Comunicaciones L. **Pendiente de portar el frontend** a Nacional/Femenina/Desarrollo (hoy no tienen casos); el partido tampoco aparece en el Fixture/historial de equipo de Argentina (no está en `_gamelog`).
- **Minutos != 12000 s**: ±1-3 s por partido es redondeo normal de la fuente; los desvíos grandes (BARRIO JARDIN 9288 s el 20/11, QUILMES (MDP) −32 s el 15/10, BOCHAS −90 s el 29/10) están **igual en la fuente** (también en su fila TOTALES), así que no se tocan.
- **`IdPartido` de shots desincronizado de stats**: causa = el fix de boxes en curso re-scrapea stats (ID dinámico nuevo) después de que los tiros ya se habían guardado con el ID viejo. Pasaba en Argentina, Nacional y Desarrollo (1 partido c/u). `sync_game_ids()` en `shot_map_scraper*.py` reescribe en cada corrida el `IdPartido` de los tiros al de la fila LOCAL TOTALES de stats (clave estable), aun si no hay partidos nuevos. Corre después de `data_scraper*` en el workflow.
- **Coordenadas de tiro fuera de 0-100**: `Left_pct/Top_pct/Zona` los entrega el sitio tal cual (`posicion_x/y`, `zona` del JSON `tiros`). En algunos partidos el sitio trae el sistema de coordenadas corrido/escalado. **Corregido (24/11/2026) solo UNIÓN (MDP)–RIVER 17/10 (RIVER, períodos 1-2)**: traslación estimada Left −46.5, Top +13.7 (sin espejado; los tiros de RIVER del 3.º/4.º cuarto del mismo partido ya están en el mismo aro/sistema), estimada con la `Zona` del sitio como ancla; es una **estimación**, no la coordenada original (38 tiros). Está fijada en `COORD_FIXES` de `shot_map_scraper.py` (clave estable `fecha|local|visitante` → lista de `{equipo, periodos, dx, dy, mirror, raw_left_gt}`), se aplica **solo a filas recién scrapeadas** (nunca a las cacheadas) y con guarda de idempotencia (`raw_left_gt`: solo si el `Left_pct` crudo sigue > 100), así que si el partido se re-scrapea, el cron reproduce el mismo resultado sin aplicarlo dos veces. Para agregar otro caso: estimar (dx, dy[, mirror]) con la `Zona` del sitio, sumar una entrada a `COORD_FIXES` con una guarda que distinga fila corrida de corregida, y aplicar el mismo cambio al CSV actual. **Sin corregir** (sin fix aprobado): RIACHUELO (LR)–MITRE 16/11 y OLIMPICO (LB)–FERRO 18/11 de Desarrollo (ambos equipos con escala ≈0.65–0.83); `shot_map_scraper*` avisa con `warning` cuando un partido trae tiros fuera de rango. Auditoría: `/workspace/liga_argentina-notes/scripts/audit_coords.py`.
- **Zonas**: `Zona` (Z1…Z14, FRANJA-SUPERIOR/INFERIOR) es del sitio y el frontend **no la usa** (`szcClassifyShot` clasifica por coordenadas + `Tipo`). FRANJA = franja pegada a la línea de banda en la esquina (y≈3-7 / 93-96), siempre triples. Z10/Z14/FRANJA son solo ~7 % de los triples porque la partición del sitio es distinta a la del frontend (que da ~18 % de esquinas por la regla de 45°). Los 14 tiros con `Tipo` ≠ `Zona` tienen el `Tipo` que coincide con el box (T2I/T3I por equipo-partido), así que es mala marca de zona/posición, no de tipo: no se tocan.
- **Mismo dorsal + equipo con distintos nombres** (revisado 30/11/2026): los casos de apellidos distintos son jugadores distintos (casi siempre suplentes con 0 min cuyo dorsal cambia en la planilla) o el mismo jugador con otro dorsal; no se normalizan. Los typos reales de apellido sí se normalizan con `PLAYER_NAME_ALIASES` (ver "Alias de nombres de jugadores" abajo).

### Alias de nombres de jugadores (30/11/2026)
- Caso real: SAN MARTÍN (C) dorsal 0 figuraba como `COLOMB, D.` (30/09–27/10/2026) y `COLLOMB, D.` (desde el 29/10) → el frontend (agrupa por `Nombre completo||Equipo`) lo partía en dos jugadores. **Es un typo de la planilla oficial** (el box del 30/09 trae "COLOMB", el del 15/11 "COLLOMB"; la ficha oficial dice "Diego Collomb" y `players_dob.csv`/`players_photos.csv` ya tenían COLLOMB). Se corrigió en `liga_nacional.csv` (5 filas, columnas `Apellido` y `Nombre completo`). Los shots solo usan `Dorsal` y el PBP de 2026/27 vive en Supabase con nombre completo cruzado por dorsal: no hizo falta tocarlos.
- Mecanismo: `scraper/player_aliases.py` → `PLAYER_NAME_ALIASES = {liga: {(equipo, nombre_crudo): nombre_canónico}}` + `canonical_player_name(liga, equipo, nombre)`. Lo aplican `_build_row()` de los 4 `data_scraper*.py` (importan `from player_aliases import ...`; funciona porque se corren como `python scraper/x.py`). El nombre canónico es el de la ficha oficial. **El scraper no reescribe filas ya cacheadas**: al sumar un alias, corregir también el CSV a mano (reemplazo en `Apellido` y `Nombre completo`).
- Búsqueda de otros casos (misma liga/equipo, apellido a distancia de edición ≤2 / contenido en otro / mismo dorsal, fechas sin superponerse) en las 4 ligas: COLLOMB fue el único. Para re-auditar: agrupar `Equipo+Nombre completo` y comparar pares con fechas disjuntas.

## Fuente de datos
- Liga Argentina URL base: `https://www.laliganacional.com.ar/laligaargentina`
- Liga Nacional URL base: `https://www.laliganacional.com.ar/laliga`
- Liga Femenina URL base: `https://www.laliganacional.com.ar/lfb`
- Liga de Desarrollo URL base: `https://www.laliganacional.com.ar/ligaproximo`
- Temporada Liga Argentina: desde `15/09/2026` (temporada 2026/27; fixture confirmado 21/09/2026, primer partido todavía no cargado en el sitio a esa fecha)
- Temporada Liga Nacional: desde `28/09/2026` (temporada 2026/27; primer partido 28/09/2026, LANÚS vs GIMNASIA (CR))
- Temporada Liga Femenina: desde `03/10/2025` (temporada 2025/26, sin arrancar 2026/27 todavía — ver "Flujo de actualización automática"). `FIXTURE_START_DATE` del scraper todavía no se actualizó para 26/27.
- Temporada Liga de Desarrollo: desde `27/09/2026` (primer partido LANÚS vs GIMNASIA (CR); cron reactivado el 05/11/2026)
- `PLAYOFF_DATE`/`PLAYOFF2_DATE`/`CUARTOS_DATE` en `liga_argentina.js` y `PLAYOFF_DATE` en `liga_nacional.js` dependen de `SEASON` (desde 01/10/2026): con `?season=2025-26` usan las fechas reales de 2025/26 (1/4, 15/4 y 30/4/2026 en Argentina; 23/4/2026 en Nacional) — antes estaban fijas en 2027 y la tabla archivada sumaba los playoffs como temporada regular. Para la temporada en curso quedaron en placeholders de abril 2027 (sin fecha real de playoffs todavía) — ajustar cuando la liga confirme el calendario de playoffs 2026/27, mismo criterio que se usó para 2025/26.
- `fase_id`/`grupo_ids` de `scraper/players_dob_scraper.py` (IDs internos del sitio, cambian por temporada): Liga Nacional actualizado a `fase_id=21871`/`grupo_ids=["41209"]` (Serie Regular 2026/27, confirmado vía `/api/clasificacion/{faseId}/grupos`). Liga Argentina actualizado el 28/10/2026 a `fase_id=21986`/`grupo_ids=["41441","41442"]` (Conf Norte + Sur, misma inspección). Liga Desarrollo actualizado el 05/11/2026 a `fase_id=21881`/`grupo_ids=["41319"]` (el `fase_id` sale del `<option value>` de `/ligaproximo/tabla-posiciones`; los grupos de `https://www.laliganacional.com.ar/api/clasificacion/{faseId}/grupos` — **en la raíz, sin prefijo de liga**: `/{liga}/api/...` da 404). Femenina **pendiente**. Desde el 28/10/2026 la lista de jugadores sale principalmente del **roster de cada equipo** (`/{liga}/equipo/.../roster`, equipos tomados de `/{liga}/tabla-posiciones` — `/{liga}/equipos` tiene los mismos links pero responde HTTP 404), complementado con la comparativa: la comparativa sola dejaba afuera ~30 jugadores por liga (sobre todo juveniles). `--ligas "Liga Argentina" "Liga Nacional"` re-scrapea solo esas ligas y conserva las filas de las demás.
- Scraper usa `cloudscraper` para evadir protección anti-bot
- `shot_map_scraper.py --full` regenera el CSV completo de tiros (Liga Argentina)
- `shot_map_scraper_nacional.py --full` regenera el CSV completo de tiros (Liga Nacional)
- `shot_map_scraper_femenina.py --full` regenera el CSV completo de tiros (Liga Femenina)
- `shot_map_scraper_proximo.py --full` regenera el CSV completo de tiros (Liga de Desarrollo)

## CSV: liga_argentina.csv
Columnas clave: `Fecha, Condicion equipos, Equipo, Rival, Nombre completo, IdPartido, Etapa, Titular`
Stats: `Puntos, T2A/T2I/T2%, T3A/T3I/T3%, T1A/T1I/T1%, DReb, OReb, TReb, Asistencias, Recuperos, Perdidas, Tapones cometidos/recibidos, Faltas Cometidas/Recibidas, Valoracion, Ganado`
- Filas `Nombre completo == "TOTALES"` son los totales de equipo por partido

## CSV: players_dob.csv
Columnas: `liga, nombre_completo, nombre_abreviado, fecha_nacimiento, url_perfil, equipo`
- `equipo` (agregada 28/10/2026, decisión explícita del usuario pese a la regla de no cambiar formatos de CSV): nombre del equipo **tal como figura en el CSV de stats** de esa liga. El scraper lo mapea desde el slug del roster (`san-martin-c` ↔ `SAN MARTÍN (C)`) y ajusta `nombre_abreviado` a la variante que usa stats para ese equipo (apellidos compuestos `FINETTI LOPEZ` → `FINETTI`, con/sin tilde). Las filas de Femenina/Desarrollo todavía no la tienen (vacía).
- Compartido por todas las ligas (una fila por jugador registrado)
- `liga`: nombre de la liga tal como aparece en el dashboard (ej. `"Liga Nacional"`, `"Liga Argentina"`)
- `nombre_abreviado`: formato `"APELLIDO, I."` — coincide con el campo `Nombre completo` del CSV de stats de cada liga. **Esta es la clave de matching.**
- `nombre_completo`: nombre completo sin abreviar (ej. `"AGUSTIN CAFFARO"`). No usar como clave de lookup.
- `fecha_nacimiento`: formato `DD/MM/YYYY`
- Usado en cada `index.html` para calcular la columna `Edad` de la tabla de jugadores. Se carga en paralelo con el CSV de stats en `initApp()` via `Promise.all`. Se indexa en `DOB_MAP` por `nombre_abreviado`.
- **Homónimos** (ej. `GOMEZ, M.` en UNION (SF) y en CENTRAL ENTRERRIANO, ambos en Liga Argentina 2026/27): Liga Argentina y Liga Nacional arman `DOB_MAP` con `addDob()` y buscan con `lookupDob(DOB_MAP, nombre, equipo)` (`docs/shared/common.js`): clave `nombre||equipo`, con fallback a solo nombre, que queda en `null` si el nombre tiene fechas distintas en la liga (mejor `—` que la edad de otro jugador). Femenina, Desarrollo y Formativas siguen indexando solo por nombre.
- `calcAge(dob)` calcula la edad exacta en años enteros (considera si el cumpleaños ya ocurrió en el año actual).
- `MANUAL_PLAYERS` en `players_dob_scraper.py`: jugadores que el sitio no lista en el roster o que figuran con otra grafía que el box (hoy: `COLOMB, D.` = Diego Collomb, SAN MARTÍN (C), 01/10/2004, dato dado por el usuario). Se agregan en cada corrida para que un re-scrape no los borre.
- Si el archivo no existe o falla el fetch, la app continúa sin errores y los jugadores sin DOB muestran `—`.

## CSV: players_photos.csv + docs/shared/fotos/
Generado por `scraper/player_photos_scraper.py` (noviembre 2026). Columnas: `liga, nombre_abreviado, equipo, jugador_id, foto`
- Fuente: endpoint `https://www.laliganacional.com.ar/fotos/{jugadorId}` (el mismo del `<img>` del perfil). El `jugadorId` sale de `url_perfil` de `players_dob.csv` — no visita perfiles, así que **correr `players_dob_scraper.py` antes** si cambiaron los rosters.
- El endpoint devuelve JPEG 162x200 (~5KB) si hay foto, o un SVG de silueta genérica si no hay: en ese caso no se guarda archivo y `foto` queda vacía.
- Fotos en `docs/shared/fotos/{jugadorId}.jpg`; `foto` es la ruta relativa a `docs/shared/`. Matching igual que DOB: `nombre_abreviado` + `equipo`.
- Incremental (no re-baja fotos existentes; `--force` para refrescar). `--ligas` conserva las filas de las demás ligas. No está en el cron ni conectado al frontend todavía.

## CSV: liga_argentina_shots.csv
Columnas: `IdPartido, Fecha, Equipo_local, Equipo_visitante, Local, Equipo, Dorsal, Periodo, Tipo, Resultado, Zona, Left_pct, Top_pct`
- `Tipo`: `TIRO1 | TIRO2 | TIRO3`
- `Resultado`: `CONVERTIDO | FALLADO`
- `Left_pct / Top_pct`: coordenadas en % del canvas (0–100)
- La cancha tiene ~6.51% de padding horizontal a cada lado (los tiros no van de 0% a 100%)
- Tiros convertidos en la web: `CANASTA-2P` / `CANASTA-3P` (no `TIRO2-CONVERTIDO`)

## index.html — Arquitectura
SPA pura, sin build para desarrollo/edición — el JS se sigue editando directo en `docs/*/*.js` sin paso intermedio. Vercel sí corre un build de minificación al desplegar (ver "Deployment" arriba), pero es transparente para el flujo de edición. Usa Tailwind CDN sólo para utilidades puntuales, el sistema de diseño es CSS custom con variables `--bg`, `--purple`, `--teal`, etc.

**Tipografía (noviembre 2026):** se reemplazó Inter por **Manrope** (texto/UI, `var(--font-sans)`) + **Space Grotesk** (acentos de marca/números grandes, `var(--font-display)`) — decisión del usuario, Inter se percibía "genérico, hecho por IA" (es el default de facto de casi todo dashboard generado con LLM). Ambas variables están definidas en `:root` de `docs/shared/common.css` (único `@import` de Google Fonts del sitio: `Manrope:wght@300;400;500;600;700;800` + `Space+Grotesk:wght@500;600;700`). `--font-display` se usa puntualmente donde hay un número o wordmark "hero": `.title` (SCOUTEADO), `.tgm-sb-score` (marcador grande del modal de partido), `.radar-card-val` (percentiles FIFA-style) — el resto del sitio (tablas, botones, inputs) usa `--font-sans`. `docs/login.html` y `docs/register.html` son standalone (no linkean `common.css`) y tienen su propio `@import`/`font-family` — **hay que mantenerlos en sync a mano** si se vuelve a tocar la tipografía. `docs/argentina_formativas/index.html` también se actualizó (linkea `common.css` igual que las 4 ligas).

**`docs/shared/` — CSS y JS compartidos entre las 5 ligas (encontrado/documentado septiembre 2026, refactor previo no documentado en su momento):**
- `docs/shared/common.css` — todos los estilos (`.pos-*`, `.leader-card`, `.radar-*`, `.szc-*`, `.home-insights`, etc.). Cada `docs/<liga>/index.html` lo linkea con `<link rel="stylesheet" href="../shared/common.css">`. Un cambio acá aplica a las 5 ligas a la vez — no hace falta copiar CSS liga por liga como sugieren notas de portabilidad más viejas en este archivo.
- `docs/shared/common.js` — lógica compartida cargada **antes** del JS propio de cada liga (`<script src="../shared/common.js"></script>` seguido de `<script src="liga_X.js"></script>`). Incluye al menos `buildRAW_J`, `renderBoxScore`, `drawConnections`, `onTCnxTeamChange`, `teamLogoHtml`, `renderTTable`/`renderTAdvTable`, `toggleTeamSelection`, y todo el modal de equipo/partido (`showTeamGames`, `showGameDetail`, `openPartidoModal`, `switchGameTab`, `switchTeamMainTab`, `renderTeamStanding`, `renderTeamUpcoming`, `renderTeamRoster`, `closeGameDetail`, `closeTeamGames`, `onTgmBack`) — confirmado por grep; puede haber más funciones movidas ahí que este documento todavía no relevó función por función.
- Cada liga sigue teniendo su **propio** `liga_<nombre>.js` con estado y funciones que no son compartidas (`PLAYERS`, `TEAMS`, `GAMES_ALL`, `buildRAW_T`, todo el bloque `radar*`, `buildHomeInsights`, etc.) — por eso funciones nuevas como el radar multi-jugador o Home Insights (ver más abajo) se implementaron por ahora solo en `liga_argentina.js` y quedan pendientes de portar a las demás.
- **Si algo parece "no estar definido" al leer un `liga_<nombre>.js` de punta a punta** (ej. se llama `buildRAW_J(rows)` pero no aparece `function buildRAW_J`), buscarlo en `docs/shared/common.js` antes de asumir que es un bug — es la causa más probable.

**Navegación (estructura actual):**

| Nav principal | Sub-sección | Section ID |
|---|---|---|
| Home | — | `posiciones` |
| Destacados | — | `lideres` |
| Fixture | — | `partidos` |
| Equipos | Tabla | `t-tabla` |
| Equipos | Quintetos | `quintetos` |
| Equipos | Comparar | `t-chart` |
| Equipos | Tiros | `t-tiro` |
| Equipos | Conexiones | `t-conexiones` |
| Jugadores | Tabla | `j-tabla` |
| Jugadores | Tiros | `j-tiro` |
| Jugadores | Comparar | `j-chart` |
| Jugadores | Conexiones | `j-conexiones` |
| Jugadores | Radar | `j-radar` |

**Secciones (IDs en el DOM):**
- `posiciones` — Home: dos tabs internos ("Temporada Regular" con tablas de posiciones filtradas a < PLAYOFF_DATE, y "Post Temporada" con series head-to-head del bracket)
- `lideres` — Líderes individuales por categoría (cards por categoría)
- `partidos` — Fixture: lista de partidos con filtros de fecha/equipo
- `t-tabla` — Tabla filtrable de equipos
- `quintetos` — Mejores quintetos por equipo (requiere PBP)
- `t-chart` — Scatter plot comparativo de equipos
- `t-tiro` — Mapa de zonas de tiro consolidado por equipo
- `t-conexiones` — Top 10 duplas de jugadores de un equipo ordenadas por asistencias/partido
- `j-tabla` — Tabla filtrable de jugadores
- `j-tiro` — Mapa de zonas de tiro por jugador
- `j-chart` — Scatter plot comparativo de jugadores
- `j-conexiones` — Grafo de conexiones (asistencias + puntos juntos) entre un jugador y sus compañeros
- `j-radar` — Radar hexagonal de perfil estadístico (percentiles en 6 ejes, estilo FIFA)

**Sistema de navegación — dos barras:**
- **`.main-tabs`**: barra principal con 5 botones (Home, Destacados, Fixture, Equipos, Jugadores). Los 3 primeros llaman `switchSection(id)` directamente. Equipos (`#grpEquipos`) y Jugadores (`#grpJugadores`) llaman `openGroup(group, defaultSection)`.
- **`.sub-tabs`**: barra secundaria que aparece debajo de `.main-tabs` cuando Equipos o Jugadores está activo. `#subEquipos` y `#subJugadores` se muestran/ocultan con `style.display`. Cada ítem de sub-tab llama `switchSection(id)`.
- **Por qué sub-barra y no dropdown flotante**: los `<select>` nativos del browser siempre se renderizan por encima de cualquier `z-index`, lo que causaba que los filtros de equipos aparecieran sobre el dropdown. La sub-barra empuja el contenido hacia abajo y no genera conflictos.

**Funciones JS de navegación:**
- `openGroup(group, defaultSection)` — activa el grupo (`'equipos'` | `'jugadores'`), muestra su sub-barra, y llama `switchSection(defaultSection)`.
- `switchSection(id)` — muestra la sección `sec-{id}`, actualiza el estado activo de `.main-tab` y `.sub-tab`. Si `id` pertenece a un grupo (`_SUB_GROUP`), muestra la sub-barra correspondiente y marca el ítem correcto.
- `_SUB_GROUP` — mapa `{sectionId → 'equipos'|'jugadores'}` para saber a qué grupo pertenece cada sección.
- `_SUB_IDX` — mapa `{sectionId → índice}` para saber qué índice de `.sub-tab` marcar como activo. Equipos: `t-tabla`=0, `t-tcmp`=1, `t-chart`=2, `quintetos`=3, `t-tiro`=4, `t-conexiones`=5. Jugadores: `j-tabla`=0, `j-tiro`=1, `j-chart`=2, `j-conexiones`=3, `j-radar`=4.
- `.main-tab.grp-active` — clase CSS adicional que se aplica al botón de grupo cuando alguna de sus sub-secciones está activa (color violeta, border-bottom violeta).

**Filtro de período (Jugadores y Equipos):**
Ambas tablas (`j-tabla`, `t-tabla`) tienen un toggle de período: **Temporada / Últ. 5 / Últ. 10**.
- Botones en `.tbl-toggle-wrap` junto a Básica/Avanzada. Estado: `jPeriod` / `tPeriod` (`'all'|'last5'|'last10'`).
- `setJPeriod(p)` / `setTPeriod(p)` actualizan el estado y re-renderizan.
- `getPlayerData(p)` / `getTeamData(t)` devuelven `p._last5`, `p._last10` o el objeto completo según el período activo.
- Las stats de período se precomputan en `initApp()` y se guardan en `player._last5`, `player._last10`, `team._last5`, `team._last10`.
- **Jugadores**: `buildRAW_J` guarda `_games[]` (filas CSV con `Segundos jugados > 0`). En `initApp` se ordenan por fecha y se pasan a `computeStatsFromGames(games, tm)` que replica todas las fórmulas de stats básicas y avanzadas.
- **Equipos**: `buildRAW_T` ya construye `_gamelog[]` ordenado por fecha. Se pasan a `computeTeamStatsFromGames(gamelog)` que computa W%, PTS/p, tiros, rebotes, ORtg, DRtg, NetRtg, EFG%, TS%, TOV%, ORB%, FTr, PACE.
- Layout del toggle wrap: `[Básica/Avanzada] [Temporada/Últ.5/Últ.10] [Todos/Local/Visitante] [Comparar jugadores / Comparar equipos]`. En mobile (`flex-direction:column`) se apilan verticalmente.

**Filtro por Conferencia (Jugadores, Equipos, Destacados):**
Permite ver estadísticas solo de la Conferencia Norte, Conferencia Sur, o ambas.
- **Estados**: `jConf` (jugadores), `tConf` (equipos), `lConf` (destacados). Valores: `'all'|'norte'|'sur'`.
- **Setter functions**: `setJConf(v)`, `setTConf(v)`, `setLConf(v)`. Cada una actualiza el estado, sincroniza todos los controles de UI asociados y llama a `onJFilter()` / `onTFilter()` / `buildLeaders()`.
- **Jugadores>Tabla** (`j-tabla`): pills en el sidebar (`jConfAll`, `jConfNorte`, `jConfSur`). Filtra en `getJFiltered()` usando `CONF_NORTE` / `CONF_SUR`.
- **Jugadores>Comparar** (`j-chart`): select `#jChartConf` en los controles del scatter plot. Comparte el estado `jConf` con Jugadores>Tabla — al cambiar uno el otro se sincroniza.
- **Equipos>Tabla** (`t-tabla`): pills en el sidebar (`tConfAll`, `tConfNorte`, `tConfSur`). Filtra en `getTFiltered()`.
- **Equipos>Comparar** (`t-chart`): select `#tChartConf` en los controles del scatter plot. Comparte el estado `tConf` con Equipos>Tabla.
- **Destacados** (`lideres`): pills en el header de la sección (`lConfAll`, `lConfNorte`, `lConfSur`). `buildLeaders()` filtra `cat.entries` por conferencia y luego toma `.slice(0,5)`.
- **LEADERS_DATA**: `top5()` y `top5Pct()` ya no hacen `.slice(0,5)` — almacenan todos los jugadores ordenados. El slice a 5 lo hace `buildLeaders()` después de filtrar por conferencia, garantizando siempre top 5 dentro de la conferencia seleccionada.

**Filtro Local/Visitante (solo Jugadores):**
La tabla `j-tabla` tiene un toggle adicional: **Todos / Local / Visitante**.
- Estado: `jLocVis` (`'all'|'local'|'visit'`). Función: `setJLocVis(v)`.
- Se combina con `jPeriod`: `getPlayerData(p)` selecciona la combinación correcta (ej. "Últ. 5 Local" devuelve `_last5Local`).
- Stats precomputadas en `initApp()` usando `_games[]` filtrado por `Condicion equipos === 'LOCAL'` o `'VISITANTE'`:
  | Propiedad | Descripción |
  |---|---|
  | `player._local` | Todos los partidos como local |
  | `player._visit` | Todos los partidos como visitante |
  | `player._last5Local` | Últimos 5 partidos como local |
  | `player._last10Local` | Últimos 10 partidos como local |
  | `player._last5Visit` | Últimos 5 partidos como visitante |
  | `player._last10Visit` | Últimos 10 partidos como visitante |
- Si el jugador no tiene partidos en esa condición, la propiedad es `null` y `getPlayerData` cae al objeto completo.

**Modal de equipo / partido** (`#teamGamesBackdrop`) — lógica en `docs/shared/common.js` (**compartida por las 5 ligas**, no por-liga; ver "`docs/shared/`" más arriba):

> **⚠️ Liga Argentina (noviembre 2026): el panel de equipo ya NO es un modal.** `showTeamGames(teamName)` ahora detecta si existe `#sec-t-ficha` en el DOM (solo Liga Argentina) y, si existe, navega a la sección **"Ficha de equipo"** (`openGroup('equipos','t-ficha')`) en vez de abrir el popup — ver "Ficha de Equipo (sección, no modal)" más abajo. El modal (`#teamGamesModal`) quedó reducido a **solo** el detalle de un partido puntual (`#tgmDetail`): se sigue abriendo como popup al clickear una fila del historial de partidos de la ficha, o directo desde una card de Fixture (`openPartidoModal`). Liga Nacional, Femenina y Desarrollo **siguen con el modal completo** descrito abajo (sin `#sec-t-ficha`, `showTeamGames` no entra al branch de redirección) hasta que se porte la sección.

- Se abre al hacer clic en una fila de la tabla de Posiciones, en el **nombre** del equipo dentro de `Equipos > Tabla` (`.team-name-link`, ver más abajo — el resto de la fila sigue siendo el comparador de equipos), o en una card de partido (desde `partidos`, entra directo al detalle vía `openPartidoModal`).
- **Vista de equipo** (`showTeamGames(teamName)`): header con logo/récord, línea de posición (`#tgmStanding`, ver "Ficha de equipo" abajo), y dos tabs — **Partidos** (`#tgmGamesPanel`) y **Plantel** (`#tgmRosterPanel`). *(Solo ligas sin `#sec-t-ficha` — en Liga Argentina esto vive en la sección, con IDs `tf*` en vez de `tgm*`, ver abajo.)*
- **Vista de detalle de partido** (`tgmDetail`, se abre al clickear una fila del tab Partidos): tabs "Estadísticas" (stats head-to-head), "Mapa de tiro" (canvas con filtros equipo/tipo/resultado), "Box Score" (tabla por equipo, columnas #dorsal/Min/PTS/Dobles/Triples/TL/REB/RD/RO/AST/REC/PER/TAP/VAL, titulares con ●, DNP atenuados), "Evolución" (gráfico de diferencia de marcador). En Liga Argentina, `showGameDetail`/`openPartidoModal` arman el header del modal (`tgmLogo`/`tgmTitle`/`tgmRecord` → "EquipoA vs EquipoB" + fecha) de forma self-contained, porque ya no hay un `showTeamGames` previo que lo haya pre-llenado.
- Botón "‹ Volver" (`onTgmBack`): si fue abierto desde `partidos` (`_partidoMode=true`) cierra el modal entero; si fue desde la ficha de equipo (modal completo, otras ligas), vuelve a esa ficha (`closeGameDetail`) restaurando el tab (Partidos/Plantel) en el que estaba antes de entrar al detalle (`_teamModalTab`); en Liga Argentina (sin `#tgmGamesPanel` en el modal), además cierra el backdrop entero tras `closeGameDetail()` — no hay panel de equipo al cual "volver" dentro del modal, esa vista ya está detrás, en la sección.
- `switchGameTab(tab)` maneja los tabs de detalle (`'stats'|'map'|'box'|'evol'`); al activar `'box'` llama `renderBoxScore(_smState.gameId, _smState.local, _smState.visit)`.
- **Scroll horizontal del Box Score**: `.tgm-box-table-wrap` tiene `overflow-x:auto`. El selector `#teamGamesModal table{table-layout:fixed}` aplica a todas las tablas del modal y causaría que el box score recortara columnas en lugar de crear scroll. Se sobreescribe con `#teamGamesModal .tgm-box-table{table-layout:auto;}` (mayor especificidad: ID+clase > ID+elemento). **Al agregar una nueva liga, incluir esta regla CSS.**
- Todas las funciones que tocan `#tgmMainTabs`/`#tgmStanding`/`#tgmGamesPanel`/`#tgmRosterPanel` (`showGameDetail`, `openPartidoModal`, `closeGameDetail`) están guardadas con `if (el) ...` porque esos IDs no existen en el modal de Liga Argentina (se movieron a la sección) — no asumir que siempre están presentes al tocar este código.

**Ficha de equipo (tabs Partidos/Plantel del modal — Liga Nacional, Femenina, Desarrollo; septiembre 2026):**
- **Tab Partidos** (`#tgmGamesPanel`, activo por defecto): además del historial de partidos jugados (`#tgmTbody`, igual que antes), muestra hasta 2 próximos partidos del equipo (`renderTeamUpcoming`, en `#tgmUpcoming`) filtrando `GAMES_ALL` por `g.upcoming && (g.local===teamName||g.visit===teamName)`, ordenados por fecha con `_partidoFechaToDate`.
- **Tab Plantel** (`#tgmRosterPanel`, `renderTeamRoster`): filtra `PLAYERS` por `p.Equipo===teamName`, ordena por `PPG` desc, y muestra Dorsal (`p.DORSAL`), Nombre, Edad (`p.Edad`), PJ, PTS/P, REB/P, AST/P, REC/P, TAP/P. `switchTeamMainTab('games'|'roster')` alterna los paneles y clases `.active` de `#tgmMainTabGames`/`#tgmMainTabRoster`; se resetea a `'games'` cada vez que se abre `showTeamGames` para un equipo nuevo.
- **Línea de posición** (`#tgmStanding`, `renderTeamStanding`): delega en `getTeamStandingLabel(teamName)`, una función **no compartida** (definida en cada `liga_*.js`, no en `common.js`) porque el criterio de posición difiere por liga — Liga Argentina calcula rango dentro de `CONF_NORTE`/`CONF_SUR` ("1° en Conferencia Norte · N equipos"), Liga Nacional en la tabla general única ("1° en la tabla general · N equipos"). Devuelve `''` (oculta la línea, `:empty{display:none}`) si ningún equipo de la liga tiene partidos jugados todavía (temporada sin arrancar) o si el equipo no pertenece a ninguna conferencia conocida. Replica el mismo cálculo de récord/orden que `renderStandings()` de esa liga (duplicación deliberada y acotada, evita depender de que `renderStandings` ya se haya ejecutado).
- **Al abrir el detalle de un partido** (`showGameDetail`/`openPartidoModal`), se ocultan `#tgmMainTabs`, `#tgmStanding`, `#tgmGamesPanel` y `#tgmRosterPanel` enteros (no solo `#tgmBody` como antes) para que no queden visibles detrás del detalle; `closeGameDetail` los restaura y llama `switchTeamMainTab(_teamModalTab)`.
- **Acceso desde `Equipos > Tabla`**: el nombre del equipo en la celda (`renderTTable`/`renderTAdvTable`, en `common.js`) es un `<span class="team-name-link" onclick="event.stopPropagation();showTeamGames(...)">` — el `stopPropagation` evita que también dispare `toggleTeamSelection` (el click en el resto de la fila sigue seleccionando el equipo para el comparador de hasta 4). Mismo markup en Liga Argentina — `showTeamGames` decide adentro si abre el modal o navega a la sección, no hace falta un handler distinto.
- **Al portar a una liga nueva**: copiar el bloque HTML de `#tgmStanding`/`#tgmMainTabs`/`#tgmGamesPanel`/`#tgmRosterPanel` dentro de `#teamGamesModal` (toda la lógica JS ya es compartida vía `common.js`), y definir `getTeamStandingLabel(teamName)` en el `liga_*.js` de esa liga. Para portar la sección (en vez del modal), ver "Ficha de Equipo (sección, no modal)" abajo.

**Ficha de Equipo (sección, no modal) — solo Liga Argentina, noviembre 2026:**
- Sub-tab `Ficha` dentro de `Equipos` (`#sec-t-ficha`, `_SUB_GROUP['t-ficha']='equipos'`, `_SUB_IDX['t-ficha']=8`). Selector de equipo propio (`#tfTeam`, `tfInit()`/`onTfTeamChange()`), independiente del `#tzcTeam` de `t-tiro`.
- `renderTeamFicha(teamName)` orquesta: header (`tfLogo`/`tfTitle`/`tfRecord`/`tfKm`), standing (`tfStanding`, reusa `getTeamStandingLabel`), próximos partidos (`renderTeamFichaUpcoming` → `#tfUpcoming`), plantel con columna **Carga** (`renderTeamFichaRoster` → `#tfRosterTbody`, ver abajo), historial de partidos (`renderTeamFichaGames` → `#tfTbody`, cada fila abre `showGameDetail` igual que antes) y cuadro de tiro embebido (`renderTeamFichaShotChart` → `#tfShotCanvas`/`#tfShotSvg`/`#tfZoneCards`, temporada completa, sin filtros de período/local; con toggle propio Zonas/Calor, ver "Vistas Zonas / Calor"). Link "Ver completo y filtros →" (`tfOpenFullShotChart()`) salta a `t-tiro` con el equipo preseleccionado.
- **IDs propios (`tf*`), no se reusan los `tgm*`** del modal — se evaluó reusar los mismos IDs pero `openPartidoModal` (click directo en una card de Fixture) y `showGameDetail` (click en una fila del historial, ya sea desde el modal viejo o desde la ficha) comparten el header `tgmLogo`/`tgmTitle`/`tgmRecord` del modal para mostrar "EquipoA vs EquipoB" — si la ficha hubiera reusado esos IDs, se habrían pisado entre sí. Por eso la ficha tiene su propio header (`tf*`) y el modal (trimmed a solo `tgmDetail`) quedó self-contained.
- **Cuadro de tiro embebido**: reusa `renderTzcZoneChart(canvas, teamShots, svgId, cardsId)` y `tzcRenderZoneCards(statsAll, statsL10, statsL5, lStats, cardsId)` de `t-tiro` (ambas generalizadas con un 3er/4to parámetro de ID, default `'tzcSvg'`/`'tzcZoneCards'` para no romper `t-tiro`). `renderTeamFichaShotChart` pisa temporalmente las variables globales `tzc*` (mismo patrón que usa internamente `onTzcTeamChange`) y las restaura después del render síncrono, para no afectar el estado de `t-tiro` si el usuario la visita después — limitación conocida, no una arquitectura pura, documentada en un comentario en el código.
- **CSS**: `.tgm-scope` es un selector alternativo agregado a las reglas de `#teamGamesModal ...` relevantes (header, standing, tablas) en `docs/shared/common.css`, aplicado al wrapper `.tf-outer.tgm-scope` de la sección — reusa la tipografía/colores del modal sin duplicar CSS ni heredar su sizing de popup fijo.
- **Índice de "Frescura" (cansancio/energía) — primera versión, heurística, `computeEnergyIndex(player, team)` en `liga_argentina.js`:** combina minutos promedio del jugador en los últ. 5 partidos (`player._games.slice(-5)`) + km recorridos por el equipo en esos mismos 5 partidos (`computeTeamTravelKmWindow(team, 5)`, variante de `computeTeamTravelKm` en `common.js` que arranca la ventana desde la ciudad correcta aunque solo sume los últimos N tramos) + si hubo back-to-back (diff de fecha ≤1 día entre los últimos 2 partidos del equipo). Pesos: `0.55×minutos + 0.30×km + 0.15×b2b` normalizados 0–100 = `score` (carga, mayor = más cansado); si el equipo no tiene `TEAM_CITY` (los 7 equipos nuevos de 2026/27 sin ciudad mapeada, ver sección KM), se redistribuye a `0.7×minutos + 0.3×b2b`. **`<2` partidos jugados → se asume descansado al 100%** (`energyFullBatteryHtml()`, no `computeEnergyIndex` devolviendo `null` tratado como "sin dato" — decisión explícita: sin muestra reciente, mejor asumir fresco que mostrar vacío). Pesos/umbrales son ajustables (constantes `ENERGY_N`/`ENERGY_MIN_REF`/`ENERGY_KM_REF` al lado de la función) — no hay feedback real de usuarios todavía sobre si estos valores reflejan bien el cansancio percibido.
- **Nombre y visualización — batería, noviembre 2026:** la columna se llama **"Frescura"** (no "Carga" — nombre más evocador, y además el signo correcto: mayor % = mejor, no al revés). Muestra `100 − score` como energía restante, en forma de batería que se llena de 0 a 100% (`energyBatteryHtml(e)` / `energyFullBatteryHtml()` para el caso sin datos). Color interpolado rojo→ámbar→verde según el % (`energyColor(pct)`, 3 stops), vacía/roja = llega muy cargado, llena/verde = descansado. `title` nativo con el detalle (min/partido, km del equipo, back-to-back). CSS: `.energy-battery*` en `common.css`. `ENERGY_LABEL` (Alta/Media/Baja) se conserva solo para el texto del tooltip, ya no se muestra como pill de color.
- **Rediseño de la sección (noviembre 2026):** reemplazó el layout plano inicial (todo en una columna, `.tgm-scope` como una sola caja). Ahora: header en su propia card (`.tf-header-card`) con fondo degradé sutil violeta→teal, logo 48px, y récord/posición/KM como **chips** (`.tf-chip`, `.tf-chip-purple`, `.tf-chip-teal`) en vez de barras full-width apiladas; próximos partidos en `.tf-upcoming-row` (flex row, una card por partido en vez de filas apiladas). Debajo, **grid de 2 columnas** en desktop (`.tf-grid`, `minmax(0,1.35fr) minmax(0,1fr)`, colapsa a 1 columna `@media (max-width:980px)`): Plantel a la izquierda, Cuadro de tiro a la derecha — reduce mucho el scroll vertical. Historial de partidos queda full-width abajo. Cada bloque es su propia `.tf-card` (fondo `var(--surface)`, borde, `border-radius:14px`), look consistente con el resto del dashboard.
  - **Jerarquía en el plantel**: dorsal como badge-pill (`.tf-dorsal-badge`, no texto plano), fila del goleador (`i===0 && ppg>0`) resaltada con tinte violeta + barra lateral (`.tf-top-scorer`), columna PTS/P con barra inline proporcional al máximo del equipo (`.tf-pts-bar`, gradiente teal→violeta).
  - **Bug encontrado y corregido al armar el cuadro de tiro embebido**: `#tzcSvg`/`#szcSvg` tienen `position:absolute` **hardcodeado por ID** en `common.css` (no hay una regla genérica para "el SVG overlay de un cuadro de tiro") — el `#tfShotSvg` de la ficha no estaba en esa lista y se renderizaba apilado debajo del canvas en vez de superpuesto. Fix: agregar `#tfShotCanvas`/`#tfShotSvg` al mismo patrón. **Regla para futuros cuadros de tiro con ID propio**: siempre agregar el nuevo `<svg>` id a esa lista de selectores en `common.css`, si no el overlay no se ve.
  - **Bug de mobile encontrado y corregido**: `.tf-upcoming-row .tgm-upcoming-row{flex:1 1 260px}` (pensado para repartir ancho en la fila de escritorio) se reinterpreta como **alto** cuando el contenedor pasa a `flex-direction:column` en el breakpoint mobile, estirando cada card de "próximo partido" a ~260px y separando sus líneas internas con un hueco enorme. Fix: `@media (max-width:640px) { .tf-upcoming-row .tgm-upcoming-row{flex:0 1 auto;} }`. **Regla general**: cualquier `flex-basis` puesto para un layout en fila hay que resetearlo explícitamente si un breakpoint cambia ese contenedor a `flex-direction:column` — el basis no es direccional por sí solo.
- **Compactación del cuadro de tiro embebido (noviembre 2026)**: se sacó el panel lateral de "Zonas" (`.szc-right-panel`/`#tfZoneCards`) de la ficha — queda solo canvas+SVG, centrado (`.tf-shot-card .szc-body{justify-content:center}`, `.szc-canvas-wrap{width:min(440px,100%)}`). El detalle completo con cards de zona sigue disponible en `t-tiro` ("Ver completo →"). El HTML simplemente no tiene el div `#tfZoneCards`; no hizo falta tocar `tzcRenderZoneCards` — ya hace `if (!el) return`, así que el llamado existente (`renderTzcZoneChart(canvas, shots, 'tfShotSvg', 'tfZoneCards')`) sigue pasando ese id a propósito (para NO caer al default `'tzcZoneCards'`, que pisaría el panel real de `t-tiro`) y simplemente no renderiza nada.
- **Línea de tiempo de próximos partidos (`.tf-timeline`, dentro de la header card)**: reemplazó las cards apiladas de "próximo partido" (mostraba 2). Ahora muestra los **próximos 3 partidos** (`renderTeamFichaUpcoming`, `GAMES_ALL` filtrado + `.slice(0,3)`) en una fila con línea conectora (`::before`) y un dot por partido — fecha/hora arriba, rival+logo, chip de condición (Local/Visitante) y estadio abajo. Trunca con ellipsis en mobile (`.tf-timeline-vs span{max-width:70px}`).
- **KM de viaje por partido (solo de visitante), noviembre 2026**: `computeUpcomingTravelKm(teamName, upcomingGamesSorted)` en `liga_argentina.js` — chip teal (`.tf-timeline-km`) debajo del badge "Visitante" con el km de ESE tramo específico. **Respeta el concepto de gira** igual que `computeTeamTravelKm`/`computeTeamTravelKmWindow`: arranca desde la ciudad donde quedó el equipo tras su último partido jugado (recorre `team._gamelog` completo primero, sin mostrar nada de eso) y después recorre **todos** los próximos partidos del equipo en orden (no solo los 3 que se muestran — necesario para que el partido #2 o #3 de una gira calcule desde la ciudad del partido anterior, no desde la sede). Si el partido es de local, igual actualiza `currentCity` a la sede (para que el siguiente tramo parta bien) pero no le pinta km. Si el equipo no tiene `TEAM_CITY` (ver sección KM), la función devuelve un `Map` vacío y el chip simplemente no aparece — no rompe nada.
- **Portado a Liga Nacional y Liga de Desarrollo (noviembre 2026).** Liga Femenina sigue con el modal completo (no tiene `#sec-t-ficha`) — nadie pidió portarla todavía.
  - **Liga Nacional**: port 1:1, sin recortes — ya tenía `TEAM_CITY` completo (20/20 equipos) y `getTeamStandingLabel()` portado, así que el chip de KM y el km de gira en la timeline funcionan igual que en Argentina. `renderTzcZoneChart`/`tzcRenderZoneCards` de `liga_nacional.js` tenían la firma vieja (sin `svgId`/`cardsId`) — se les agregaron los mismos parámetros opcionales que ya tenía Argentina, sin tocar su comportamiento para `t-tiro` (quedan con los defaults `'tzcSvg'`/`'tzcZoneCards'`).
  - **Liga de Desarrollo** (`liga_proximo`): mismo port, con dos recortes deliberados por lo que YA tenía (o no tenía) esa liga:
    - **Sin KM**: `liga_proximo.js` no tiene `TEAM_CITY` (pendiente real, no placeholder — ver sección "KM recorridos" más arriba, nunca se relevaron las ciudades de sus equipos). `computeUpcomingTravelKm`/`t.KM` ya degradan solos a vacío (`typeof TEAM_CITY !== 'undefined'` guard en `common.js`) — el chip de KM del header y los chips de km en la timeline simplemente no aparecen, sin romper nada. Si se completa `TEAM_CITY` para Desarrollo a futuro, el KM de la Ficha empieza a andar solo, sin tocar código nuevo.
    - **Sin `tzcLocVis`**: a diferencia de Argentina/Nacional, `liga_proximo.js` nunca tuvo el toggle Local/Visitante en `t-tiro` (no existen `tzcLocVis`/`tzcApplyLocVis` ahí). `renderTeamFichaShotChart` de Desarrollo es una copia ADAPTADA (no 1:1) que pisa/restaura solo `tzcCurrentTeam`/`tzcTeamAllShots`/`tzcTeamGameIds`/`tzcPeriod` — sin la línea de `tzcLocVis`, que rompería con `ReferenceError` si se copiara tal cual desde Argentina.
  - **Toggle "Zonas/Calor" del cuadro de tiro NO se portó a ninguna de las dos** — es una feature más nueva y separada (con `szcViewMode`/`tfViewMode`/`szcDrawHeatmap`/`szcUpdateSvg(…, mode)`) que solo existe en `liga_argentina.js` por ahora; Nacional y Desarrollo quedaron con el cuadro de tiro simple (solo zonas) que ya tenían, sin el `.tbl-toggle`/`.tf-view-btn` en el HTML de su `#sec-t-ficha`. Si se porta esa feature en el futuro, ahí sí hay que portar el toggle a la Ficha también.
  - En ambas ligas se aplicó el mismo recorte del modal (`#teamGamesModal` → solo `#tgmDetail`) que en Argentina — nada de lógica común nueva, todo ya estaba preparado en `common.js` (`showTeamGames`/`showGameDetail` ya resuelven solos según exista o no `#sec-t-ficha` en el DOM).

**Sección "Tiro" (`j-tiro`):**
- Media cancha coloreada por zonas de eficiencia vs promedio de liga
- **Filtro de período**: toggle **Temporada / Últ. 5 / Últ. 10** en el `.szc-header` (junto al buscador). Estado: `szcPeriod` (`'all'|'last5'|'last10'`), jugador activo: `szcCurrentIdx`.
  - `setSzcPeriod(p)`: actualiza estado, botón activo, y re-renderiza si hay jugador seleccionado.
  - `szcFilterByPeriod(shots, period, gameIds)`: filtra tiros a los últimos N partidos. Acepta un tercer argumento `gameIds` (array de `IdPartido` del shots CSV, ordenados cronológicamente). Si `gameIds` está presente, usa `gameIds.slice(-n)` como fuente de verdad. Sin `gameIds` (fallback), deriva los partidos del shots CSV ordenando fechas con `new Date(ay,am-1,ad)` (DD/MM/YYYY). **No usar comparación lexicográfica sobre strings DD/MM/YYYY** — da resultados incorrectos entre fechas de distintos meses.
  - `player._gameIds`: array de `IdPartido` del **stats CSV**, en orden cronológico ascendente. Se computa en `initApp()` junto a `_last5`/`_last10`. **No usar directamente para filtrar shots** — los IDs dinámicos pueden diferir entre CSVs (ver sección "IDs dinámicos").
  - `szcPlayerGameIds`: variable global (inicialmente `null`) que se reconstruye en `selectSzcPlayer()` usando **IDs del shots CSV** (no `player._gameIds`). Se construye mapeando cada entrada de `player._games` a su shots ID via clave estable `fecha|local|visit`. Se pasa a todas las llamadas de `szcFilterByPeriod` (incluyendo las de `renderZoneChart` para las zone cards).
- **Filtro Local/Visitante**: toggle **Todos / Local / Visitante** en el `.szc-header` (junto al filtro de período). Por defecto "Todos".
  - Estado: `szcLocVis` (`'all'|'local'|'visit'`).
  - `szcApplyLocVis(shots)`: filtra por `s['Local'] === 'True'` (local) o `'False'` (visitante). Devuelve el array sin modificar si `szcLocVis === 'all'`.
  - `setSzcLocVis(v)`: actualiza estado, botón activo, y re-renderiza si hay jugador seleccionado.
  - Cuando `szcLocVis !== 'all'`, se pasa `null` como `gameIds` a `szcFilterByPeriod` (en lugar de `szcPlayerGameIds`). Esto hace que "Últ. 5 Local" tome los últimos 5 partidos como local (derivados de los tiros ya filtrados), no los últimos 5 partidos totales.
  - `selectSzcPlayer()` aplica `szcApplyLocVis` sobre `allShots` antes de llamar a `szcFilterByPeriod`. `renderZoneChart()` aplica `szcApplyLocVis` sobre `szcPlayerAllShots` al recomputar `statsAll`/`statsL10`/`statsL5` para las zone cards.
  - Los badges 2PT/3PT del header del jugador también reflejan solo los tiros de la condición seleccionada.
  - **Limitación conocida**: el matching `Equipo||Dorsal` falla si el jugador cambió dorsal durante la temporada (ej. NOVATTI en Liga Femenina usó #6 en un partido) o si hay dos jugadores con el mismo nombre abreviado en el mismo equipo (ej. MARTINEZ, M. #14 y #55 en UNION FLORIDA). En esos casos el mapa de tiros puede mostrar stats incompletas.
  - **Jugadores que llegan mid-season con dorsal ya usado**: si un jugador nuevo toma un número que ya usó otro jugador en el mismo equipo (ej. SCHATTMANN llega a Instituto con #20, que era de BOONE), `SHOTS_BY_PLAYER.get('INSTITUTO||20')` mezclaría tiros de ambos. **Fix aplicado**: en `selectSzcPlayer()`, `allShots` se pre-filtra por `player._gameIds` antes de cualquier filtro de período. Así cada jugador ve solo los tiros de los partidos donde él efectivamente jugó para ese equipo, independientemente de quién más usó ese dorsal.
- **7 zonas** (1 pintura + 3 mid-range 2pt + 3 triples):
  - `PAINT` — dentro del rectángulo de la pintura + área restringida (RA fusionada)
  - `MID_TOP` — mid-range techo (dy < -1.5m desde el aro, fuera de pintura, dentro del arco)
  - `MID_CENTER` — mid-range centro (|dy| ≤ 1.5m, fuera de pintura, dentro del arco)
  - `MID_BOT` — mid-range fondo (dy > 1.5m)
  - `CORNER_TOP` — triple esquina superior: ángulo > 45° hacia arriba desde el aro (`dy < -dx`)
  - `CORNER_BOT` — triple esquina inferior: ángulo > 45° hacia abajo desde el aro (`dy > dx`)
  - `ABOVE_BREAK` — todo el arco de 3pt dentro de los ±45° (wings + centro)
- **Rediseño visual (noviembre 2026) — dos vistas del gráfico, `Zonas` y `Calor`** (toggle `.shot-view-btn`, ver "Vistas Zonas / Calor" abajo). Todo el render del canvas vive en `docs/shared/common.js`; el overlay SVG (`szcUpdateSvg`) vive **solo en `liga_argentina.js`**.
- **Vista Zonas — canvas (`szcDrawZoneColors(ctx,W,H,m,stats,leagueStats)`)**: render en **alta resolución** (`canvas.width = W*dpr`, `dpr` tope 3; el CSS sigue en `width:100%`). La clasificación zona/sombra por píxel se calcula **una sola vez por resolución** y se cachea (`szcGetZoneMap`, caché de 2 entradas) — antes se reclasificaba cada píxel en cada render. Los límites entre zonas se suavizan con un blur leve (`ctx.filter`, si el navegador lo soporta). Sombreado de profundidad muy sutil (`shade = 1.05 − 0.07·t^0.8`, más luz cerca del aro) + luz difusa desde el aro + viñeta casi nula (alpha .14). **No subir el contraste del sombreado ni de la viñeta**: sobre el amarillo/hielo claro de la paleta enturbian los colores hacia caqui/gris.
- **Paleta de zonas (hielo → amarillo → fuego), `szcZoneColor(ps, ls)`**: interpolación continua entre anclas, diff = % de la zona − % de la liga (azul = por debajo, naranja/rojo = por encima):
  - diff ≤ −12%: `[49, 104, 190]` azul hielo profundo
  - diff = −6%:  `[104, 164, 236]`
  - diff = −2.5%: `[168, 214, 246]` hielo claro
  - diff = −1%:  `[236, 240, 228]` blanco cremoso (**evita el verde/gris** que sale al mezclar celeste con amarillo directamente)
  - diff =  0%:  `[253, 240, 176]` **amarillo claro = promedio de liga**
  - diff = +3%:  `[252, 198, 102]` ámbar suave
  - diff = +7%:  `[244, 122, 52]`  naranja fuerte
  - diff ≥ +12%: `[206, 24, 44]`   rojo
  - sin datos:   `[16, 19, 36]`    casi negro
  - La paleta es **compartida** (`common.js`): también la usan Nacional, Femenina y Desarrollo en su vista por zonas y en el borde de las tarjetas laterales.
  - Historial (para no repetir): se probó una escala azul→gris→naranja (se veía lavada), una oscura/sobria (las zonas casi no se distinguían) y violeta→magenta→naranja; la elegida es la de arriba por pedido explícito del usuario ("azul claro como hielo", "amarillo clarito en los puntos medios").
- **Panel lateral de zonas** (`.szc-right-panel` → `#szcZoneCards`): cards por cada zona con nombre, `makes/att`, `%` grande y `Liga X.X%` coloreado (naranja = por encima, azul = por debajo, neutro = similar). Renderizado por `szcRenderZoneCards()` al final de `renderZoneChart()`.
- **SVG overlay** (`#szcSvg`): posicionado absolutamente sobre el canvas (`pointer-events:none`). Generado por `szcUpdateSvg(pStats, leagueStats, svgId='szcSvg', mode='zones')`. **Todos los ids internos van prefijados con `svgId`** (`${svgId}_glow`, etc.) porque hay 3 SVG en la página (`szcSvg`, `tzcSvg`, `tfShotSvg`) y un `url(#id)` duplicado resuelve al primero del documento — que puede estar en una sección `display:none`, donde los gradientes/filtros no renderizan. Contiene:
  - Líneas de cancha (rect, arcos, aro, líneas de 3pt y corner) — `viewBox="0 0 14 15"` en metros. Más tablero (línea en x=1.2) y conector del aro.
  - **Modo `zones`**: líneas **finas de un solo color azul marino** (`rgba(18,36,84,.78)`, 0.045 m), sin halo ni glow, separadores punteados en el mismo tono (`mix-blend-mode:multiply`), relleno translúcido en la pintura, sin viñeta SVG. **Probado y descartado por el usuario**: línea blanca con sombra oscura por debajo ("parece un cómic") y bordes blancos sólidos entre zonas ("pésimo") — no reintroducir.
  - **Modo `heat`**: líneas blancas con glow azulado (`feGaussianBlur`) debajo, separadores de zona al 50 % de opacidad, viñeta SVG, **sin pills**.
  - **Pills por zona (solo modo `zones`)**: base oscura (gradiente `#171b3a→#080a1c`) + borde y barrita superior del color de la zona aclarado 45 %. Texto `%` blanco grande y `makes/att` debajo (`font-family` Manrope). **Tamaño y opacidad según volumen**: `scale = 0.86 + 0.2·√(att/maxAtt)`, opacidad .72 si `att < 5`. Sin delta vs liga y sin leyenda de escala (ambos **quitados a pedido del usuario**; el "Liga X.X%" del panel lateral sí se conserva).
- **Vistas Zonas / Calor (noviembre 2026)**: toggle `Zonas | Calor` (`.shot-view-btn`, `data-view`) junto a los de período y Local/Visitante, en `j-tiro` y `t-tiro`. Estado global `szcViewMode` (`'zones'` por defecto — el usuario pidió que se vea **primero** por zonas), `setShotView(mode)` actualiza ambos toggles y re-renderiza jugador y equipo activos. Las **tarjetas laterales siempre van por zona** en ambas vistas.
  - **`Calor` — `szcDrawHeatmap(ctx,W,H,m,shots)`** (`common.js`): mapa de **frecuencia** de tiros, densidad continua sin cortes por zona. Pasos: (1) acumula los tiros (sin `TIRO1`, solo media cancha `normLeft` 0–53, misma conversión a metros que `szcClassifyShot`: `x=(normLeft−6.51)·0.3219`, `y=Top·0.15`) en una grilla de 0,1 m (140×150); (2) suavizado gaussiano separable (sigma 4,5/5,5/7 celdas según cantidad de tiros: >3000 / >600 / menos); (3) normaliza por el máximo con **gamma 0,62** para que las zonas de poco volumen no se pierdan y colorea con la paleta `SZC_HEAT_STOPS` (negro azulado → violeta → magenta → naranja → ámbar → amarillo pálido; LUT de 256 en `szcHeatLut()`); (4) escala la grilla al canvas con suavizado bilineal y aplica una viñeta leve. Mide **frecuencia, no eficiencia** — la eficiencia vs liga está en `Zonas` y en las tarjetas.
  - **Ficha de equipo**: tiene su **propio** toggle (`.tf-view-btn`, `tfViewMode`, `setTfView`), **independiente** del de `j-tiro`/`t-tiro` y por defecto en `'zones'`. `renderTzcZoneChart` decide el modo con `svgId === 'tzcSvg' ? szcViewMode : tfViewMode`. El modo se conserva al cambiar de equipo dentro de la ficha y se reinicia al recargar la página (no hay persistencia).
  - **Alcance**: el overlay SVG nuevo, el mapa de calor y el toggle (j-tiro, t-tiro y Ficha) existen en **Liga Argentina y Liga Nacional** (Nacional portado en noviembre 2026: se copió `szcUpdateSvg` entero de Argentina, más `szcViewMode`/`setShotView`/`tfViewMode`/`setTfView` y el branch `heat` en `renderZoneChart`/`renderTzcZoneChart`; probado en WebKit con perfil iPhone). Femenina y Desarrollo heredan la paleta y el canvas de alta resolución (compartidos en `common.js`) pero siguen con su `szcUpdateSvg` viejo y sin toggle. **Pendiente de portar.**
- **Safari/iOS**: nunca usar `<feDropShadow>` en los SVG (Safari no lo soporta y no dibuja el elemento que lo referencia → los % del gráfico desaparecían en iPhone). Se reemplazó en todo el sitio por `feGaussianBlur`+`feOffset`+`feFlood`+`feComposite`+`feMerge`. Para probar iOS sin dispositivo: `python3 -m playwright install webkit` y `p.webkit.launch()` con `p.devices['iPhone 14']`.
- **Header del jugador**: nombre en mayúsculas + equipo en `--purple-l` + número de camiseta. Badges de resumen `2PT X/Y Z%` y `3PT X/Y Z%` calculados en `selectSzcPlayer()` desde los tiros crudos.
- Normalización: LOCAL ataca aro izquierdo (Left_pct < 50), VISIT se espeja (100 - Left_pct)
- Separadores de zona punteados (en modo `heat`: `rgba(255,255,255,.34)` al 50 %; en modo `zones`: azul marino, ver arriba):
  - dy = ±1.5m (límites MID_TOP/CENTER/BOT): línea horizontal desde el paint hasta el arco
  - Diagonal 45° (límites CORNER/ABOVE_BREAK): línea desde la intersección con el arco de 3pt (`bx + R3/√2`, `by ∓ R3/√2`) hasta el borde del canvas (`diagEdgeX = bx + by = 9.075m`). No empieza en el paint para no meterse en la zona 2pt.
- Centros de labels (`SZC_CENTERS`, en metros): `PAINT [3.0, 7.5]`, `MID_TOP [3.0, 3.2]`, `MID_CENTER [7.5, 7.5]`, `MID_BOT [3.0, 11.8]`, `CORNER_TOP [6.5, 1.5]`, `CORNER_BOT [6.5, 13.5]`, `ABOVE_BREAK [12.0, 7.5]`. PAINT/MID_TOP/MID_BOT comparten el mismo eje x (x=3.0) para alineación visual.
- Clasificación de corners: `szcClassifyCoord` chequea **primero** si `y < 0.9` o `y > 14.1` (bandas de la línea recta FIBA de corner), porque en esa franja algunos píxeles tienen `dist ≤ 6.75` pero están fuera de la línea de 3pt. Dentro de esa franja se aplica igual la diagonal 45° (`dy < -dx` → CORNER_TOP, `dy > dx` → CORNER_BOT, sino ABOVE_BREAK). Luego sigue el check `dist > 6.75` para el resto del arco. `szcClassifyShot` ídem — ambas funciones deben mantenerse consistentes
- **Totales garantizados**: `szcClassifyShot` usa `Tipo` del CSV (TIRO2/TIRO3) como fuente de verdad para 2pt vs 3pt; las coordenadas solo determinan la sub-zona. Esto asegura que la suma de zonas 2pt = T2I y suma de zonas 3pt = T3I de la tabla. Tiros con coordenadas inválidas defaultean a `PAINT` (2pt) o `ABOVE_BREAK` (3pt).
- Búsqueda de jugadores con autocomplete; matching por `Equipo||Dorsal` (numérico redondeado)
- `SHOTS_BY_PLAYER`: `Map<"Equipo||Dorsal" → rows[]>`, construido en `loadShots()` junto a `SHOTS_MAP`
- `LEAGUE_ZONE_STATS`: stats de toda la liga por zona, calculado lazy una vez cargado `SHOTS_MAP`
- `buildRAW_J` ahora guarda `DORSAL` (último valor de `Número Camiseta` visto por partido)

**Sección "Tiro Equipos" (`t-tiro`):**
Versión consolidada de `j-tiro` para un equipo completo. Misma lógica de zonas, coloreado y SVG overlay, pero con un `<select>` de equipos en lugar de autocomplete de jugadores.
- **Selector de equipo**: `#tzcTeam` (`<select>`). Poblado en `tzcInit()` la primera vez que se abre la sección (guard `options.length > 1`). Primera opción: `'— Liga —'` (valor `'__LIGA__'`) que muestra los tiros de toda la liga; luego los equipos en orden alfabético. Al cambiar: `onTzcTeamChange()`.
- **Opción "Liga"** (`value='__LIGA__'`): cuando se selecciona, `onTzcTeamChange()` recolecta todos los tiros de `SHOTS_MAP` sin filtrar por equipo (`isLiga = true`). `tzcTeamGameIds` es `null` (no hay gamelog de liga). El header muestra "Liga Argentina" / "Liga Nacional" según la liga. `renderTzcZoneChart()` pasa `null` como `lStats` a `tzcRenderZoneCards` y `szcUpdateSvg`, de modo que las zone cards no muestran el badge comparativo "Liga X.X%" (sería comparar la liga consigo misma) y el coloreado del court usa la paleta sin diferencial.
- **Filtro de período**: toggle **Temporada / Últ. 5 / Últ. 10**. Estado: `tzcPeriod` (`'all'|'last5'|'last10'`). Función: `setTzcPeriod(period)`.
- **Filtro Local/Visitante**: toggle **Todos / Local / Visitante** en el `.szc-header` (junto al filtro de período). Por defecto "Todos".
  - Estado: `tzcLocVis` (`'all'|'local'|'visit'`).
  - `tzcApplyLocVis(shots)`: filtra por `s['Local'] === 'True'` (local) o `'False'` (visitante). Devuelve el array sin modificar si `tzcLocVis === 'all'`.
  - `setTzcLocVis(v)`: actualiza estado, botón activo, y re-renderiza si hay equipo seleccionado.
  - Cuando `tzcLocVis !== 'all'`, se pasa `null` como `gameIds` a `szcFilterByPeriod` (en lugar de `tzcTeamGameIds`). Así "Últ. 5 Local" toma los últimos 5 partidos como local (derivados de los tiros ya filtrados).
  - `onTzcTeamChange()` aplica `tzcApplyLocVis` sobre `filteredShots` antes de `szcFilterByPeriod`. `renderTzcZoneChart()` aplica `tzcApplyLocVis` sobre `tzcTeamAllShots` al recomputar las zone cards.
  - Los badges 2PT/3PT del header de equipo también reflejan solo los tiros de la condición seleccionada.
- **Recolección de tiros on-demand**: en lugar de un `SHOTS_BY_TEAM` separado, `onTzcTeamChange()` itera `SHOTS_MAP` y filtra `s['Equipo'] === teamName`. Esto evita modificar la función `loadShots()` ya existente.
- **Ventana temporal para Últ. 5 / Últ. 10**: `tzcTeamGameIds` se construye en `onTzcTeamChange()` usando **IDs del shots CSV** (no `team._gamelog[].gameId`). Se mapea cada entrada del gamelog a su shots ID via clave estable `fecha|local|visit`. Se pasa a `szcFilterByPeriod(shots, period, tzcTeamGameIds)`. **No usar `team._gamelog.map(g => g.gameId)` directamente** — los IDs dinámicos pueden diferir entre CSVs (ver sección "IDs dinámicos").
- **SVG overlay**: reutiliza `szcUpdateSvg(pStats, leagueStats, 'tzcSvg', szcViewMode)` — el tercer argumento opcional `svgId` fue agregado a esa función para soportar ambas variantes sin duplicar código; el cuarto (`mode`, `'zones'|'heat'`) lo agregó el rediseño de noviembre 2026 (ver arriba). Comparte el toggle Zonas/Calor con `j-tiro`.
- **Panel lateral de zonas**: `tzcRenderZoneCards(statsAll, statsL10, statsL5, LEAGUE_ZONE_STATS)` — espejo de `szcRenderZoneCards` pero con ID `#tzcZoneCards` y estado `tzcPeriod`.
- **Canvas / SVG CSS**: `#tzcCanvas` y `#tzcSvg` tienen las mismas reglas que `#szcCanvas` / `#szcSvg`. En particular `#tzcSvg` necesita `position:absolute;top:0;left:0;width:100%;height:100%` para superponerse sobre el canvas como overlay.
- **Estado global**: `tzcPeriod`, `tzcLocVis`, `tzcCurrentTeam`, `tzcTeamAllShots[]`, `tzcTeamGameIds`.
- **Funciones JS**: `tzcInit()`, `onTzcTeamChange()`, `setTzcPeriod(period)`, `tzcApplyLocVis(shots)`, `setTzcLocVis(v)`, `renderTzcZoneChart(canvas, teamShots)`, `tzcRenderZoneCards(statsAll, statsL10, statsL5, lStats)`.
- **Nota de portabilidad**: al portar a otra liga, copiar el HTML `sec-t-tiro`, agregar `'t-tiro':'equipos'` a `_SUB_GROUP`, actualizar `_SUB_IDX` (ajustar el índice de `t-conexiones` si corresponde), y agregar `if(id==='t-tiro') { tzcInit(); }` en `switchSection`.
- **Integridad de datos (dos fuentes)**: el gráfico usa `liga_*_shots.csv` (SHOTS_MAP) para contar tiros; las tablas usan `liga_*.csv` (box score). Para validar que cruzan: `t2i + t3i` de SHOTS_MAP debe coincidir con `team.T2I + team.T3I` del box score. Para filtros de período, comparar contra `sum(g.myS.t2i + g.myS.t3i)` de los gamelog entries filtrados por `tzcTeamGameIds.slice(-n)`. En la práctica puede haber un gap si el scraper de tiros no cubrió todos los partidos.

**Shot map canvas:**
- `renderShotMap()` lee `Left_pct/Top_pct` directamente como % del canvas
- `drawCourt()` usa `PL = 0.0651 * W` para el padding, `mx = (W-2*PL)/28`, `my = H/15`
- Canvas ratio fijo: `H = W * 15/28` (cancha FIBA 28×15m)
- Usa `ctx.translate(PL,0) + ctx.scale(mx/my, 1)` para dibujar en espacio uniforme de metros

## KM recorridos — columna "KM" en Equipos > Tabla (septiembre 2026)

Muestra los kilómetros que cada equipo recorrió en la temporada para jugar sus partidos de visitante, siguiendo el fixture real. **Liga Argentina y Liga Nacional únicamente** (Femenina y Desarrollo no tienen la columna ni los datos de ciudad todavía).

**Criterio de cálculo — gira-aware por diseño, sin lógica especial de "gira":**
- `computeTeamTravelKm(team)` (en `docs/shared/common.js`) recorre `team._gamelog` (ya viene ordenado cronológicamente) arrancando en la ciudad sede del equipo, y por cada partido suma la distancia entre la ciudad **actual** y la ciudad del partido (la sede propia si jugó de local, la sede del rival si jugó de visitante) — y la ciudad actual pasa a ser esa.
- Esto hace que una gira (varios partidos de visitante seguidos sin volver a la sede) sume ciudad→ciudad→ciudad en vez de sede→ciudad→sede→ciudad→sede: **no hace falta detectar la gira explícitamente**, sale solo de seguir la secuencia real del fixture en vez de asumir ida-y-vuelta después de cada partido.
- Solo cuenta partidos ya jugados (`_gamelog`), no el fixture de próximos partidos — es un acumulado de temporada, como PTS o REB, no una proyección.
- Si el rival de algún partido no tiene ciudad mapeada en `TEAM_CITY`, ese tramo se saltea (no rompe el resto del cálculo); si el equipo no tiene NINGÚN tramo resoluble, `t.KM` queda en `null` y la tabla muestra `—`.

**Datos — todo estático, sin llamadas a APIs en tiempo real (el cliente no puede pegarle a un servicio de ruteo en cada carga de página):**
- `CITY_COORDS` (40 ciudades) y `CITY_DIST_KM` (matriz de distancia **real por ruta**, no línea recta, ~780 pares) viven en `docs/shared/common.js`, compartidos por ambas ligas porque varias ciudades se repiten entre ellas (Córdoba, Santa Fe, Mar del Plata, Santiago del Estero, Junín...).
- La matriz se generó UNA vez con una sola consulta al **OSRM Table Service** público (`router.project-osrm.org/table/v1/driving/...`, perfil `driving`) pasando las 40 coordenadas juntas — no se recalcula en cada carga ni pega a la API desde el navegador del usuario. Si hace falta regenerarla (ciudad nueva, corrección de coordenadas), armar la URL con todas las coordenadas `lon,lat` separadas por `;` y pedir `?annotations=distance`; la respuesta trae la matriz NxN completa en metros.
- `getRouteKm(cityA, cityB)` usa `CITY_DIST_KM` cuando el par está cargado, y cae a Haversine × `_ROUTE_CIRCUITY_FACTOR` (1.3, factor de sinuosidad típico de ruta terrestre en llanura) cuando no — red de seguridad para que un equipo/ciudad nuevo sin distancia precomputada no deje el cálculo en `null` de entrada si al menos tiene coordenadas.
- `TEAM_CITY` (equipo → nombre de ciudad) **sí es por liga** (cada `liga_*.js` define el suyo, ubicado justo después de su objeto `LOGOS`) porque el plantel de equipos difiere entre ligas.

**Casos de ciudad ambiguos, resueltos con investigación dirigida (ver también anotaciones inline donde aplica):**
- `BOCHAS (CC)` = Colonia Caroya, Córdoba (no "Carlos Casares")
- `CICLISTA (J)` = Junín, Buenos Aires
- `SAN ISIDRO` (Liga Argentina) = San Francisco, Córdoba (**no** el San Isidro de Buenos Aires)
- `HURACAN (LH)` = Las Heras, Mendoza
- `LA UNIÓN (C)` = Colón, Entre Ríos (distinto de `COLON (SF)` = ciudad de Santa Fe, y de `LA UNION FSA.` = Formosa)
- `REGATAS (C)` y `SAN MARTÍN (C)` (Liga Nacional) = Corrientes, **no** Córdoba (acá el patrón "(C)=Córdoba" que sí aplica a `ATENAS (C)`/`INSTITUTO` se rompe)
- `RACING (CH)` = Chivilcoy, Buenos Aires, **no** Chaco
- `INDEPENDIENTE (O)` = Oliva, Córdoba — entidad distinta de `OBERÁ` (Misiones)
- `GIMNASIA (CR)` = Comodoro Rivadavia, Chubut
- `EL TALAR` — única con confianza "media": la mayoría de las fuentes ubican al club en el barrio El Talar de Tigre (Buenos Aires), pero no se descarta del todo Agronomía (CABA). Si en algún momento se nota una distancia rara para ese equipo, es el primer sospechoso a re-verificar.

**Roster 2026/27 de Liga Argentina — resuelto (01/10/2026):** `CONF_NORTE`/`CONF_SUR` de `liga_argentina.js` ahora dependen de `SEASON` (el toggle 2025/26 conserva la composición vieja). 2026/27 = 34 equipos, 17+17, según el anuncio oficial: entran BARRIO JARDIN (T), EL CEIBO (SF), MITRE (POSADAS), RIACHUELO (LR), UNION (SF) (baja de Liga Nacional) en Norte y REGATAS (SN), RIVER en Sur; RACING (A) sigue en Sur. Los nombres de los equipos nuevos salen del sitio oficial pero hay que confirmarlos contra el CSV de stats cuando jueguen su primer partido. Los equipos nuevos todavía no tienen `TEAM_CITY` (la columna KM muestra `—`). `renderStandings()` de ambas ligas muestra en 0 a los equipos que todavía no jugaron. Nota histórica: **⚠️ Roster de equipos en transición (encontrado al implementar este feature, no relacionado a él):** al momento de este cambio, `CONF_NORTE`/`CONF_SUR` de `liga_argentina.js` y `liga_nacional.js` estaban con una edición a mitad de camino (commit `c76d7dd "chore: WIP en curso (logos, nav de ligas, scouting, KM viajado)"`) — varios equipos habían sido sacados de esos Sets (`COLON (SF)`, `ESTUDIANTES (T)`, `FUSION RIOJANA`, `HURACAN (LH)`, `RIVADAVIA (MZA)`, `EL TALAR`, `LANÚS`, `RACING (A)` en Liga Argentina; `OBRAS`, `UNION (SF)` en Liga Nacional) sin haber agregado todavía los reemplazos de la temporada 2026/27 (posible roster real: entran Barrio Jardín (T), El Ceibo (SF), Riachuelo (LR), Mitre (Posadas), River Plate — sin confirmar, pendiente de que se termine esa edición). `LOGOS` no fue tocado (los 34/19 equipos originales siguen ahí) y `TEAM_CITY` de este feature se armó sobre esos 34+19 equipos "viejos". Un dato ya confirmado en el fixture real: **Lanús ascendió a Liga Nacional** esta temporada (aparece en el CSV scrapeado con tilde, `LANÚS`) — se le agregó su entrada a `TEAM_CITY` de `liga_nacional.js` reutilizando la ciudad ya cargada para la Liga Argentina. Si se termina la edición del roster con clubes nuevos que no están en la lista de ciudades de arriba, van a mostrar `—` en la columna KM hasta que se les agregue `TEAM_CITY` (y, si hace falta, `CITY_COORDS`/`CITY_DIST_KM`).

**Columna en la tabla:** `<th data-c="KM" data-d="desc">` en `tCardBasic` de cada `index.html` (Liga Argentina y Liga Nacional) — el binding de sort por click en headers ya es genérico (lee `th.dataset.c`), no hizo falta JS nuevo para eso. En `renderTTable` (`common.js`), el sort de la columna KM es un caso especial (`a.KM`/`b.KM` directo, no pasa por `getTeamData()`) porque KM es un acumulado de temporada fijo, no varía con los toggles de período (Temporada/Últ.5/Últ.10) ni Local/Visitante — la celda siempre muestra el mismo valor sin importar esos filtros. Formato: `t.KM.toLocaleString('es-AR')` (separador de miles con punto). Clase CSS `.km-cell` (teal).

**Al portar a Liga Femenina / Liga de Desarrollo:** hace falta (1) relevar ciudad de cada equipo nuevo y agregarlas a `CITY_COORDS`/`CITY_DIST_KM` en `common.js` (algunas ya van a estar si comparten equipo con Liga Nacional, ej. Ferro/Obras/Instituto), (2) crear el `TEAM_CITY` de esa liga en su `liga_*.js`, (3) agregar el `<th data-c="KM">` a su `tCardBasic`.

## Rediseño UI (octubre 2026)

Bloque "REDISEÑO UI" al final de `docs/shared/common.css`. Puntos a tener en cuenta al tocar el front:
- **Filtros de Jugadores/Equipos**: el markup sigue siendo `.sidebar-layout > .ctrl-sidebar + .sidebar-main`, pero en desktop (`min-width:641px`) la `.ctrl-sidebar` se muestra como **barra horizontal arriba de la tabla** (flex-wrap) y `.fsb-pills` como segmentados horizontales. En celular sigue siendo el panel desplegable de "Filtros".
- **Header**: selectores segmentados `.hdr-switches > .hseg` (Temporada / Liga). `renderSeasonToggle()` escribe `.hseg-opt` dentro de `#seasonToggle`. Solo Liga Argentina y Liga Nacional; Femenina/Desarrollo conservan las píldoras viejas.
- **`#lastUpdate`** tiene `min-height` para que el header no cambie de alto; sin partidos muestra "Sin partidos jugados todavía".
- **Fixture**: barra `.pf-bar` (Desde/Hasta/Equipo). Sin partidos próximos, `showUpcomingDefault()` muestra los ya jugados (más reciente primero).
- **`select` nativos**: estilo unificado con flecha propia. Tailwind CDN inyecta `font-size:100%` en `select` después de `common.css` → se pisa con `html body select`.
- **Mínimo PJ de Jugadores**: `applyDefaultMinGames()` (common.js) baja el default del HTML (20+) según los PJ de la temporada; sin eso, al arranque de temporada la tabla y el gráfico quedaban vacíos.
- **Celular**: columna 2 (equipo/jugador) `position:sticky` en `.pos-table` y `.table-card`; `.main-tabs`/`.sub-tabs` con fade a la derecha.

## Ficha compacta y sin comparador T-T (28/11/2026, decisión del usuario)
- **Ficha sin scroll interno** (Argentina, Nacional, Desarrollo): las tablas de Plantel e Historial no llevan `max-height` ni scroll propio; solo scrollea la página. Estilos en el bloque "Ficha de equipo: proporciones compactas" al final de `common.css`. En ≤640px el Plantel oculta el dorsal y muestra Frescura solo como %, el Historial oculta el ícono de stats y la timeline oculta el estadio; en <360px se ocultan además Edad y las fotos. Probado sin desborde en todos los equipos a 320, 360, 390 y 1440px. Una columna nueva tiene que volver a probarse en esos anchos.
- **"Comparar T-T" eliminado** de las 4 ligas (pestaña, panel, selección de filas y su JS; `argentina_formativas` no se tocó). Las menciones a `t-tcmp`/`toggleTeamSelection` más abajo son históricas. Orden de sub-tabs de Equipos: Tabla → Ficha → el resto (`_SUB_IDX` sigue ese orden).

## Equipos > Tabla: vista Equipo / Rivales (30/11/2026, las 4 ligas)
- Selector `Vista` (`#tSideOwn`/`#tSideOpp`, `setTSide`). "Rivales" = lo que promedian los rivales contra cada equipo. Todo en `common.js`: `getTTableData(t)` toma el objeto de `getTeamData(t)` (respeta período/condición/etapa) y `computeOppStats` pasa su `_gamelog` por `computeTeamStatsFromGames` con `myS`/`oppS` invertidos. Cada objeto de período guarda su `_gamelog`.
- PJ/G/P/W%, PACE y ratings siguen siendo del equipo; KM, ORtg y NetRtg se ocultan (`.t-own-only`).
- Orden (`tSideDir`): primero la mejor defensa. Los colores avanzados se invierten. Tooltips en `T_OPP_TIPS`.
- Los filtros por estadística de Jugadores y Equipos (en las dos vistas) usan los valores visibles según período/condición/etapa; los gráficos comparativos usan `getJFiltered(true)`/`getTFiltered(true)` (temporada completa, stats propias). El mínimo de PJ de Jugadores sigue siendo sobre la temporada. Una columna nueva de la tabla de equipos necesita su tooltip en `T_OPP_TIPS` y revisar `tSideDir`.

## Clutch — Jugadores > Clutch y Equipos > Clutch (noviembre 2026, las 4 ligas)

**Definición (criterio NBA, decisión del usuario):** últimos 5 minutos del 4.º cuarto y **prórrogas enteras**, con diferencia ≤ 5 puntos **antes** de cada jugada (la situación puede entrar y salir del clutch). Constantes `WINDOW_SECS`, `OT_SECS`, `MAX_MARGIN` en `scraper/clutch_stats.py`.

- `scraper/clutch_stats.py <argentina|nacional|proximo|femenina> [--season 2025-26] [--pbp ruta]` lee el stats CSV + el PBP y escribe `docs/<liga>/clutch.json` (solo stdlib). Corre en `scraper.yml` después del PBP scraper (en Nacional, después de la limpieza de torneos especiales; Femenina comentado junto a sus scrapers, y al reactivarlo sumar su `clutch.json` a `FILES`) (`continue-on-error`), así el navegador no baja el PBP de Supabase (egress).
- **No usar `Marcador_local/visitante` del PBP**: la fuente inserta jugadas fuera de orden con marcadores que no corresponden. Se ordena por período/reloj/`NumAccion` y se reconstruye el marcador sumando canastas. Un partido entra solo si el reconstruido coincide con el box; si valen menos del 80 %, se conserva el JSON anterior. Los ganados por defecto se excluyen.
- **`Dorsal` en el PBP solo viene en cambios y rebotes**: `dorsal_map()` arma `(lado, nombre) -> dorsal` por partido y el nombre se resuelve contra el stats CSV por `(fecha, equipo, dorsal)`. Validado contra el box (partido completo): ≥ 99,9 % de coincidencia por jugador-partido en las 12 estadísticas, en Argentina, Nacional y Desarrollo.
- **La `ASISTENCIA` viene después de su canasta**: hereda si esa canasta fue clutch (`ASSIST_GAP_SECS`).
- No incluye faltas ni tapones (el PBP que se sube a Supabase no los conserva), ni minutos o +/- por jugador (haría falta seguir quién está en cancha). `PJ` de jugador = partidos con al menos una jugada registrada en el clutch.
- Frontend: `docs/shared/clutch.js` arma las dos pantallas con **los mismos componentes que Jugadores/Equipos > Tabla** (`.ctrl-sidebar` como barra de filtros, `.fsb-custom-select`, `.fsb-pills`, filtros por estadística encadenados, contador + "Limpiar filtros", `.table-card` con scroll superior sincronizado, medallas y columnas fijas). En cada `index.html` solo hay un contenedor vacío `<div class="section" id="sec-j-clutch">` / `sec-t-clutch`; el atributo `data-conf` activa el filtro de conferencia (Argentina y Femenina). No tiene Básica/Avanzada, Etapa, Período ni Condición porque `clutch.json` viene agregado por temporada. Los % de jugadores solo cuentan al ordenar con un mínimo de intentos (`CLUTCH_MIN_ATT`: TC 5, 3P 3, TL 4). Las 4 ligas tienen su `archive/2025-26/clutch.json` (estático, generado una vez con `--season 2025-26`, **sin separar regular de playoffs**; Femenina arranca el 09/01/2026 vía `START_DATES`, igual que su dashboard). Femenina 2026/27 todavía no tiene datos y muestra un aviso.
- Partidos excluidos en 2025/26 (PBP que no coincide con el box, o sin PBP): Argentina 4, Nacional 7, Desarrollo 6, Femenina ver salida del script; en los casos revisados de Femenina el PBP suma puntos de una jugadora que no figura en el box.
- **Pendiente:** separar Regular / Playoffs, resumen en la Ficha de equipo, y minutos / +/- por jugador.

## Avanzadas — Jugadores > Avanzadas y Equipos > Avanzadas (diciembre 2026, las 4 ligas)

Pedido de Liga Dev (6 métricas desde el PBP). **No se tocó la fórmula de posesiones** (`calcPoss` de Quintetos/Duplas/Tríos sigue siendo `FGA + 0.44·FTA − OREB + TOV`, decisión del usuario); las pestañas nuevas usan esa misma fórmula.

- `scraper/advanced_stats.py <argentina|nacional|proximo|femenina> [--season 2025-26] [--pbp ruta]` escribe `docs/<liga>/advanced.json` en **un solo recorrido** del PBP (reusa `load_box`, `dorsal_map`, etc. de `clutch_stats.py`; mismas validaciones: el marcador reconstruido debe coincidir con el box). Corre en `scraper.yml` después de Clutch (`continue-on-error`) y el JSON se commitea con los CSV. Las 4 ligas tienen `archive/2025-26/advanced.json` (~0,4–1 MB c/u). Femenina 2026/27: pendiente igual que Clutch. Verificado el 02/12/2026 con el PBP real de Supabase (138/138 partidos válidos en Argentina, 85/85 en Nacional y Desarrollo): dobles y triples convertidos por jugador coinciden 100 % con el box; los minutos en cancha coinciden salvo BARRIO JARDIN (T), cuyo box de la fuente ya trae minutos de más.
- **% asistidas** (`a2`/`a3` sobre `t2c`/`t3c`): cada `ASISTENCIA` se vincula con la última canasta de campo del mismo equipo en el mismo período a ≤10 s en el reloj (`ASSIST_GAP_SECS`, la fuente la anota DESPUÉS de la canasta). Cobertura ≈ 99,4 % de las asistencias del box. Solo canastas convertidas.
- **Últimos 5/10 s** (`u5_*`/`u10_*`): tiros de campo con reloj ≤ 5/10 s de cualquier período (≈ 2,2 tiros por partido en los últimos 5 s, entre los dos equipos). Se muestra como líderes con mínimo de intentos.
- **Transición** (`tr_*` vs `hc_*`): tiro, ida a la línea o pérdida a ≤ 8 s (`TRANSITION_SECS`) de un `RECUPERACION` o `REBOTE-DEFENSIVO` propio, mismo período y sin que el rival haya jugado ningún tiro/pérdida/rebote/recupero en el medio. Las segundas oportunidades heredan el tipo de la posesión. Posesiones por tipo = FGA + 0,44·FTA − OREB + TOV. **Límites**: el PBP no registra algunas pérdidas (violaciones, fuera de banda sin PERDIDA) y el reloj tiene ±1 s, así que es una estimación; ≈ 16 % de las posesiones salen en transición.
- **On-off / dúos / quintetos**: se reconstruyen los 5 en cancha con `CAMBIO-JUGADOR-ENTRA/SALE` (quinteto inicial de cada período = quienes entran con el reloj completo, 600 s o 300 s en prórroga; si faltan se arrastra el anterior). Un partido entra al on-off solo si ≥ 97 % del tiempo tuvo 5 vs 5 identificados por dorsal (`VALID_TRACKING`). `on_*` = acumulados con el jugador en cancha; `tot_*` (equipo) = total sobre los mismos tramos; el navegador calcula `off = tot − on`. Limitación: el banco incluye partidos del equipo en que el jugador todavía no estaba (fichajes a mitad de temporada). Dúos ≥ 10 min y quintetos ≥ 5 min juntos se exportan.
- **Dúos y edad**: suma de edades **actuales** (`calcAge(lookupDob(DOB_MAP, nombre, equipo))`) vs net; solo dúos con las dos fechas de nacimiento. En temporadas archivadas, los jugadores que ya no están en `players_dob.csv` dejan al dúo afuera (se muestra cuántos).
- Frontend: `docs/shared/advanced.js` (se carga después de `clutch.js`; reusa `_cEsc`, `_cSigned`), secciones `sec-j-avz`/`sec-t-avz` (con `data-conf` donde hay conferencias), sub-tab "Avanzadas" al final de Equipos y Jugadores, `openAdvanced(kind)` en `switchSection`. Cada vista declara sus columnas, su mínimo (autoselección: la opción más exigente que deja ≥ 15 filas) y su nota. CSS `.av-*` al final de `common.css`. `vercel.json` cachea `advanced.json`/`clutch.json` igual que los CSV.
- Para sumar una métrica: calcularla en `analyze_game()` con `bump(side, nombre, 'clave')` (suma a jugador y equipo; el rival queda en `opp_<clave>`), derivarla en `advDeriveCommon` y agregar la columna a la vista.

## Responsive
El frontend debe funcionar y verse bien tanto en celular como en computadora. Cualquier cambio de UI debe considerar ambos contextos.

Media query `@media (max-width:640px)` cubre:
- **Header**: logo 44px (vs 90px desktop), padding 10px 14px, `header-badges` ocultos (`display:none`), `#lastUpdate` oculto
- **Main tabs**: sin padding lateral, `overflow-x:auto` + `scroll-snap-type:x proximity`, scrollbar oculto, botones 13px 14px padding, fuente .72rem, iconos 12px
- **Sub tabs**: misma mecánica de scroll horizontal, padding 9px 16px, fuente .71rem, iconos 11px
- Controles apilados, padding 12px en lugar de 40px
- Leaders grid 1 columna, comparison grid 1 columna
- Modal 98% ancho / 92vh alto
- Shot map court 96% ancho
- `.scroll-bar-outer` con `margin:0 8px` (vs 40px desktop)

## Scroll horizontal de tablas

### Tablas de jugadores y equipos (`j-tabla`, `t-tabla`)
- `.table-card` usa `transform:scaleY(-1)` (y `table` interior con `scaleY(-1)`) para mostrar el scrollbar nativo en la parte superior del card
- `.scroll-bar-outer` / `.scroll-bar-inner`: scrollbar externo sincronizado que aparece justo encima de la tabla (entre el toggle básica/avanzada y el `table-wrap`). Sincronizan scroll con el `table-wrap` vía `setupScrollSync()` en JS
- `jScrollOuter` está ubicado justo antes de `jTableWrap` (después del toggle); `tScrollOuter` entre los controles y el toggle de equipos
- En mobile, `scroll-bar-outer` tiene `margin:0 8px` para alinearse con el padding reducido

### Tabla de Posiciones
- Cada `pos-table` está envuelta en `div.pos-table-scroll` con `overflow-x:auto`
- La clase `.pos-table-scroll` está definida en CSS junto al bloque `/* ── Posiciones ── */`

### Modal de partidos
- `tgm-body` tiene `overflow-x:auto` además de `overflow-y:auto` para que la tabla del historial sea scrolleable horizontalmente en mobile

## Flujo de carga de datos

### Inicio (`initApp()`)
Se llama al final del script al cargar la página. Muestra `#loadingOverlay` mientras trabaja.

```
Promise.all([
  fetch('<liga>.csv?v=<timestamp>'),          ← stats principales
  fetch('../players_dob.csv?v=<timestamp>')   ← fechas de nacimiento (catch→null si falla)
])
  → parseCSV(text)          ← parser CSV propio (maneja comillas, sin dependencias)
  → DOB_MAP = { [nombre_abreviado]: fecha_nacimiento }  ← indexado por liga
  → buildRAW_J(rows)        ← agrega stats de jugador por clave "Nombre||Equipo"
  → buildRAW_T(rows)        ← agrega stats de equipo desde filas TOTALES
  → calcular promedios y stats derivadas; d.Edad = calcAge(DOB_MAP[p['Nombre completo']])
  → poblar PLAYERS[], TEAMS[], TEAM_MAP{}, LEADERS_DATA{}
  → buildear GAMES_ALL (partidos únicos desde _gamelog[])
  → buildear GAME_PLAYERS_MAP (filas CSV por IdPartido, para box score)
  → poblar pTeam select + showUpcomingDefault()
  → onJFilter() + onTFilter() + buildLeaders() + renderStandings()
  → ocultar loadingOverlay
```

### `buildRAW_J(rows)`
- Filtra filas donde `Nombre completo !== "TOTALES"`
- Agrupa por clave compuesta `"Nombre completo||Equipo"` (permite mismo nombre en distintos equipos)
- `PJ` = partidos con `Segundos jugados > 0`
- Suma totales acumulados; los promedios se calculan después dividiendo por `PJ`

### `buildRAW_T(rows)`
- Filtra filas `Nombre completo === "TOTALES"` (una por equipo por partido)
- Agrupa por `Equipo`, acumula stats totales
- Construye `_gamelog[]` con stats individuales de cada partido (para el modal de juegos); cada entrada incluye `estadio` leído de `my['Estadio']`
- Calcula `OPP_PTS` buscando el rival en cada `IdPartido` (requiere exactamente 2 filas TOTALES por partido)

### Stats derivadas calculadas en `initApp()`
| Variable | Fórmula |
|---|---|
| `EFG%` | `(T2A + 1.5*T3A) / (T2I+T3I)` |
| `TS%` | `PTS / (2*(TCI + 0.44*T1I))` |
| `USG%` | `posesiones_jugador * min_equipo / (5 * min_jugador * posesiones_equipo)` |
| `ORtg` | `PTS / posesiones * 100` |
| `DRtg` | Tomado de `TEAM_MAP[equipo].DRtg` |
| `AST%` | Jugador: `AST / ((Min_jugador / (MinEq/5)) × TCC_Eq − TCC_jugador)` (fórmula de Basketball-Reference): % estimado de canastas de sus compañeros que asistió estando en cancha; `null` si el denominador es ≤ 0. Equipo: `AST / TCC`. Se calcula en `computeStatsFromGames()`, `computeTeamStatsFromGames()` e `initApp()`. Tablas avanzadas de jugadores (verde ≥ 25%) y equipos (verde ≥ 52%, rojo < 43%). No confundir con la columna `AST%` de Quintetos (`AST / FGM` del quinteto). |
| `ORB%` | `OReb_jugador × (MinEq/5) / (Min_jugador × (ORebEq + OPP_DReb))` — % de rebotes ofensivos disponibles capturados. Calculado en `computeStatsFromGames()` y en `initApp()` usando `tm.RO` y `tm.OPP_DReb`. |
| `DRB%` | `DReb_jugador × (MinEq/5) / (Min_jugador × (DRebEq + ORebRival))` — % de rebotes defensivos disponibles capturados. Calculado en `computeStatsFromGames()` usando `tm.RD` y `tm.OPP_RO`. `OPP_RO` se acumula en `buildRAW_T` como rebotes ofensivos del rival por partido. Verde ≥ 75%, rojo < 60%. |
| `FTr` | `T1I / (T2I+T3I)` — Free Throw Rate (tiros libres intentados / tiros de campo intentados). Calculado en `initApp()`, `computeStatsFromGames()` y `computeTeamStatsFromGames()`. Aparece en la tabla avanzada de jugadores (verde ≥ 0.35) y equipos (verde ≥ 0.28, rojo < 0.18). Usa `fVal()` (2 decimales, sin %). |
| `PACE` | Posesiones por partido del equipo |
| `Edad` | `calcAge(DOB_MAP[nombre_abreviado])` — edad en años enteros al día de hoy. Propagada a todos los objetos de período (`mkPeriod`, `mkLocVisPeriod`) para que el sort por edad funcione en todos los modos de vista. Jugadores sin DOB muestran `—`. |

### Datos de tiros (`SHOTS_MAP` + `SHOTS_BY_PLAYER`)
Carga **lazy**: se inicializa `null` y solo se fetch al abrir el tab "Mapa de tiro" o "Tiro" por primera vez.
```
loadShots()
  → fetch('liga_argentina_shots.csv?v=<timestamp>')
  → parseCSV(text)
  → SHOTS_MAP = Map<IdPartido → row[]>
  → SHOTS_BY_PLAYER = Map<"Equipo||Dorsal" → row[]>
```
- `LEAGUE_ZONE_STATS` se computa una vez (lazy) al primer render del zone chart, agregando todos los tiros de `SHOTS_MAP`

### Datos de jugada a jugada (`PBP_MAP` + `LINEUP_DATA`)
Carga **lazy**: se fetch al entrar al tab "Quintetos" por primera vez (o al entrar a Tríos/Duplas/Conexiones si el PBP no fue cargado antes).
```
loadPbp()
  → fetch('liga_argentina_pbp.csv?v=<timestamp>')
  → parseCSV(text)
  → PBP_MAP = Map<IdPartido → row[]>

computeLineups()   ← llamado una sola vez después de loadPbp()
  → itera PBP_MAP partido por partido
  → trackea localCourt / visitCourt (Set de nombres de jugadores)
  → acumula {secs, pf, pa, fga, fgm, fg3a, fg3m, fta, ast, oreb, dreb, to, dfga, dfgm, dfg3a, dfg3m, dfta, doreb, ddreb, dto} por segmento activo
  → LINEUP_DATA = Map<teamName → Map<lineupKey → stats>>
```

**⚠️ `Equipo_local` siempre vacío en los PBP scrapeados:**
El scraper construye la lista de partidos desde el CSV de stats, donde el IdPartido del LOCAL y del VISITANTE son distintos (los IDs son dinámicos y se generan por request). Como resultado, cada partido en el PBP queda con `Equipo_local = ""` y `Equipo_visitante` poblado.

`computeLineups` resuelve esto con inferencia por votación:
1. Pre-construye `_lastNameToTeam`: mapa `apellido → Set<equipo>` desde el array global `PLAYERS`
2. Para cada partido con `Equipo_local` vacío, escanea los eventos con `Equipo_lado = 'LOCAL'`, extrae el apellido de cada jugador y busca en `_lastNameToTeam` excluyendo al `visitTeam`
3. El equipo con más votos se usa como `localTeam`

Si no se puede inferir ningún equipo (partido sin eventos LOCAL con jugador), el partido se descarta con `return`. Esto cubre quintetos, tríos y duplas (que derivan de `LINEUP_DATA`).

**Manejo de límites de período en `computeLineups`:**
- El scraper emite `CAMBIO-JUGADOR-ENTRA` para los 5 titulares al inicio de **cada período**. Algunos partidos (≈8 en el dataset) omiten estos CAMBIO-ENTRA en períodos intermedios.
- **Modo "boundary"** (`localBndEntras` / `visitBndEntras`): al `FINAL-PERIODO`, se cierran segmentos, se mantienen courts, y se activan buffers vacíos. Los `CAMBIO-JUGADOR-ENTRA` que llegan antes del `INICIO-PERIODO` se bufferean (no se aplican al court todavía).
- Al `INICIO-PERIODO`: si buffer ≥5 jugadores → se reemplaza el court con ese lineup (caso normal). Si buffer <5 → se **conserva el court anterior** (partidos sin CAMBIO de inicio de período continúan tracking sin interrupción).
- Al `FINAL-PARTIDO`: se limpian courts, segs y poss completamente.
- Este doble mecanismo evita: (1) court creciendo a >5 por CAMBIO-ENTRA periódicos superponiéndose al court anterior, y (2) pérdida de tracking en partidos sin esos CAMBIO.
```

**Sección "Home" / Posiciones (`posiciones`):**

**⚠️ Cambios de noviembre 2026 en el Home (Liga Argentina y Liga Nacional):** se **sacó el tab "Post Temporada"** (y la barra de tabs completa: con un solo tab no tenía sentido) — el Home muestra directo las tablas de posiciones. En Liga Argentina además se **sacaron las tarjetas de Home Insights** (`#homeInsights`: Próximo partido / Goleador últ. 5 / Mejor Net Rating), por pedido del usuario ("muy feas"). Solo se borró el HTML: `switchPosTab`, `renderPostSeason` y `buildHomeInsights` siguen en los `.js` como código muerto (`buildHomeInsights` retorna solo si no existe el contenedor; las otras no se llaman desde ningún lado), y el CSS `.home-insights`/`.insight-card*` sigue en `common.css`. Lo que sigue describe el diseño anterior: tomarlo como referencia histórica del Home, no como estado actual de esos dos elementos.
La sección Home tiene dos tabs internos: **Temporada Regular** y **Post Temporada**.

- `PLAYOFF_DATE = new Date(2026, 3, 1)` — constante que delimita el fin de la temporada regular (1/04/2026). Definida antes de `CONF_NORTE` en el JS.
- `switchPosTab(tab)` — alterna entre `'regular'` y `'post'`. Muestra/oculta `#posRegPanel` / `#posPostPanel`. Si cambia a `'post'` y `#playoffContent` está vacío, llama `renderPostSeason()` (lazy).
- Tabs en HTML: `#posTabReg` / `#posTabPost` (clase `.pos-tab`, activo con `.active`).

**Tab "Temporada Regular" (`#posRegPanel`):**
- **Home Insights** (`#homeInsights`, septiembre 2026 — solo Liga Argentina por ahora): fila de hasta 3 tarjetas (`.insight-card`) arriba de las tablas de posiciones, generadas por `buildHomeInsights()` y llamadas al final de `renderStandings()`. Sin fetch ni CSV nuevo — usa datos que ya están en memoria (`GAMES_ALL`, `PLAYERS`, `TEAMS`):
  - **Próximo partido**: primer `GAMES_ALL.filter(g=>g.upcoming)` ordenado por fecha. Logos + fecha/hora/estadio.
  - **Goleador · Últ. 5 partidos**: jugador con mayor `_last5.PPG` (fallback a `PPG` de temporada completa si nadie tiene 5 partidos jugados todavía, ej. arranque de temporada).
  - **Mejor Net Rating**: equipo con mayor `TEAMS[].NetRtg` de la temporada (con `PJ>=1`).
  - Cada tarjeta se omite individualmente si no hay datos (ej. liga sin partidos jugados todavía solo muestra "Próximo partido"); el contenedor se oculta del todo si no hay ninguna. CSS en `docs/shared/common.css` (`.home-insights`, `.insight-card*`) — compartido por las 5 ligas, pero la función JS todavía solo existe en `liga_argentina.js`.
  - **Pendiente de portar**: Liga Nacional, Femenina y Desarrollo no tienen `buildHomeInsights()` en su JS ni el `<div id="homeInsights">` en su HTML.
- Tablas de posiciones Norte y Sur (`posNorteTbody` / `posSurTbody`).
- `renderStandings()` recalcula stats directamente desde `t._gamelog[]` filtrando por fecha `< PLAYOFF_DATE`. **No usa los totales acumulados de `TEAMS`** (que incluirían playoffs una vez scrapeados). Stats por juego: PJ, G, P, ptsFor, ptsAgainst, localG/P, visitG/P, last5. Ordenamiento: W% → PJ → PTS/P.

**Tab "Post Temporada" (`#posPostPanel`):**
- `renderPostSeason()` filtra `GAMES_ALL` por fecha `>= PLAYOFF_DATE`, ordena cronológicamente, y agrupa en series por par de equipos (clave = `[local, visit].sort().join('|')`).
- `teamA` = equipo local del primer partido de la serie. Los scores siempre se expresan como `teamA – teamB` independientemente de la localía en cada juego.
- Separación por conferencia: si `teamA` o `teamB` ∈ `CONF_NORTE` → `northSeries`, sino → `southSeries`.
- HTML inyectado en `#playoffContent`.

**Tarjetas de serie (`.series-card`):**
- Header: logo + nombre de equipo + marcador de serie (`winsA – winsB`). El equipo que va ganando recibe clase `.lead` en el contenedor (`.series-team.lead` → fondo violeta sutil) y en el nombre (`.series-team-name.lead` → texto brillante). No hay texto de estado ("Gana X-Y" eliminado; el score lo comunica).
- Filas de juego: `J1`, `J2`, `J3`. Jugado: `teamA_score – teamB_score` + fecha + botón **Stats**. Pendiente: hora + fecha en itálica.
- Botón **Stats** (`.sg-stats-btn`): `onclick="openPartidoModal(GAMES_ALL.find(x=>x.gameId==='${safeId}'))"` → abre el modal completo con estadísticas, mapa de tiros y box score. El `gameId` puede contener caracteres Base64 (`+`, `/`, `=`); se escapan las comillas simples con `safeId`.

**`fixture_upcoming.csv` en post-temporada:**
- Durante playoffs el archivo contiene el bracket completo (best-of-3). La deduplicación por `fecha|local|visit` garantiza que un partido ya scrapeado desplaza su entrada upcoming automáticamente.
- Los partidos de post-temporada aparecen tanto en la sección Fixture como en el tab Post Temporada de Home.

**Sección "Partidos" (`partidos`):**
- Filtros: rango de fechas (`pDateFrom`/`pDateTo`, inputs tipo `date`) + equipo (`pTeam`). `onPartidoFilter()` filtra `GAMES_ALL` y llama `renderPartidoList(filtered, ascending)`.
- **Vista por defecto (noviembre 2026)**: al entrar a la sección (o al limpiar filtros), `showUpcomingDefault()` fija `Desde = hoy` con `Hasta` vacío y muestra **todos los partidos de hoy en adelante** (incluye los ya jugados hoy) en orden ascendente. Antes mostraba solo el próximo día de partidos, y al elegir un equipo ese rango de un día seguía activo, así que equipos que no jugaban ese día quedaban con la lista vacía. `onPartidoFilter()` ordena ascendente si `Desde` es hoy o posterior, y descendente (más reciente primero) si el rango incluye el pasado.
- `showUpcomingDefault()` (en `docs/shared/common.js`, compartida por las 4 ligas con fixture): limpia el equipo, setea `pDateFrom` a hoy y `pDateTo` a vacío, y llama `renderPartidoList(fromToday, true)`. Si no hay ningún partido de hoy en adelante (temporada terminada, fixture sin publicar, o solo filas con fecha pasada como Liga Femenina), vacía ambas fechas y muestra los ya jugados, el más reciente primero. Liga Argentina renderiza ~470 cards de una vez; si se siente pesado en celulares lentos, paginar o agrupar por semana.
- `clearPartidoFilter()`: delega en `showUpcomingDefault()`.
- Cards agrupadas por fecha. El orden depende del parámetro `ascending` de `renderPartidoList`: ascendente en la vista default (próximos primero), descendente cuando hay filtros aplicados. Cada card muestra local vs visitante con logos, marcador, ganador en `--text-bright`, y estadio debajo de las badges.
- Al hacer clic en una card **de partido jugado** se llama `openPartidoModal(game)`, que setea `_partidoMode=true` y abre el modal de detalle directamente (sin mostrar la lista de juegos del equipo).
- `GAMES_ALL`: array global de partidos únicos construido en `initApp()` desde los `_gamelog[]` de `TEAMS`. Cada entrada: `{ gameId, fecha, local, visit, ptsLocal, ptsVisit, ganLocal, estadio, sLocal, sVisit }`. Ordenado por fecha ascendente. Se desduplicata por `gameId` usando un `Set`.
- **Partidos por jugar**: se leen de `docs/fixture_upcoming.csv` (columnas: `fecha,hora,local,visitante,estadio`). En `initApp()` se hace un `fetch` de ese archivo y se fusionan las filas en `GAMES_ALL` usando un Set de claves `fecha|local|visit` para evitar duplicados con partidos ya scrapeados. Las cards de estos partidos muestran hora y estadio en lugar del marcador, no tienen cursor pointer ni abren el modal. Cuando un partido se scrapea, su entrada en el CSV desplaza automáticamente la entrada upcoming (la clave ya existe → se ignora). Si el archivo no existe o falla el fetch, se ignora silenciosamente. **Para actualizar el fixture: reemplazar `fixture_upcoming.csv` sin tocar el HTML.**
  - **Liga Argentina y Liga Nacional (octubre 2026)**: el merge **descarta toda fila con fecha anterior a hoy** aunque no matchee ningún partido jugado (fantasmas, postergados), y la hora `00:00` (horario sin confirmar en el sitio de la liga) se guarda como `hora: ''` y se muestra "Hora a conf.". Pendiente portar a Femenina (Desarrollo ya lo tiene, noviembre 2026).
  - **Nombres de equipo canónicos (`canonTeam`/`canonTeamRows`, octubre 2026, Argentina + Nacional)**: el sitio cambió la grafía de algunos equipos en 2026/27 (`UNIÓN (MDP)`, `VILLA SAN MARTÍN`, `PICO FC` en Liga Argentina) y no coincidían con `LOGOS`/`CONF_*`/`TEAM_CITY` → el equipo aparecía con 0 partidos en Posiciones y sin logo, aunque sus jugadores tuvieran stats; además el partido jugado no desplazaba su fila del fixture. Fix: cada `liga_*.js` define `canonTeamRows(rows)` (definida justo después de `TEAM_CITY`), que lleva `Equipo/Rival/Equipo_local/Equipo_visitante/local/visitante` al nombre canónico de `LOGOS`/`CONF_*` comparando sin tildes, puntos ni espacios. Se aplica al leer stats, fixture y predicciones (en el JS de la liga) y tiros/PBP (`loadShots`/`loadPbp` en `common.js`, con guard `typeof canonTeamRows === 'function'` para las ligas que no la definen). **Al sumar un equipo nuevo, alcanza con agregarlo a `LOGOS`** con cualquier grafía: el CSV se normaliza a esa.
  - **Liga de Desarrollo (noviembre 2026)**: `scraper/fixture_scraper_proximo.py` regenera `docs/liga_proximo/fixture_upcoming.csv` desde el fixture del sitio (`/ligaproximo/fixture?handler=ProximosPartidos`, de hoy a `FIXTURE_END_DATE`), y corre en el workflow diario. Si el sitio no devuelve partidos no pisa el archivo. El merge del frontend de Desarrollo ya tiene el descarte de filas pasadas y el `00:00` → "Hora a conf." de Argentina/Nacional.
  - **Liga Argentina y Liga Nacional (noviembre 2026)**: `scraper/fixture_scraper.py <argentina|nacional>` regenera su `fixture_upcoming.csv` en cada corrida del workflow (mismo parseo que `fixture_scraper_proximo.py`, que importa). Los pasos tienen `continue-on-error`. Los horarios sin confirmar vienen como `00:00` y se actualizan solos cuando la liga los publica. **Femenina todavía no tiene scraper de fixture** — archivo estático a mano. Lo que sigue aplica a ese caso y a cualquier fila que el sitio deje colgada: el descarte automático por clave (`fecha|local|visit`) solo funciona si el partido efectivamente se jugó. Si una fila corresponde a un "partido de contingencia" (ej. posible partido 3 de una serie best-of-3 que se definió 2-0), **nunca se juega y nunca se descarta solo** — queda como "próximo" para siempre. Encontrado en julio 2026: 3 filas fantasma en `docs/liga_argentina/fixture_upcoming.csv` de series de semifinal ya definidas, eliminadas a mano. Revisar periódicamente (o al cierre de cada fase de playoffs) si quedan filas con fecha pasada que no matchean ningún partido jugado — esas son candidatas a fantasma y hay que borrarlas manualmente.
- `GAME_PLAYERS_MAP`: `Map<IdPartido → rows[]>` con todas las filas no-TOTALES del CSV, construido en `initApp()` desde `rows`. Usado por `renderBoxScore()` para el box score.
- `_partidoMode`: flag booleano. `true` cuando el modal fue abierto desde `partidos`. Controla el comportamiento del botón "‹ Volver" (`onTgmBack()`).
- Dorsal en box score formateado como `#15` (entero sin decimal): `#${Math.round(parseFloat(r['Número Camiseta'])||0)}`.
- El select `pTeam` se puebla desde todos los equipos en `GAMES_ALL` (jugados + upcoming), no solo desde `TEAMS`.
- **Nombres largos en cards**: `TEAM_NAME_BREAKS` (objeto literal antes de `renderPartidoList`) mapea nombres de equipo a su versión con `<br>`. `fmtTeamName(name)` lo aplica en los 4 `pcard-name` spans. `.pcard-name` usa `white-space:normal` para que el `<br>` renderice. Para agregar un nuevo equipo con nombre largo: añadir entrada a `TEAM_NAME_BREAKS`.

## Convenciones de código
- JS: `let DATA = null` para datos cargados una vez (lazy). `SHOTS_MAP` es `Map<gameId, rows[]>`
- Paleta: local = `#a78bfa` (purple-l), visitante = `#5eead4` (teal-l)
- Tiros convertidos: círculo relleno. Fallados: círculo vacío con X
- IDs de partido son strings Base64 (`IdPartido`)

## Fotos de jugadores (noviembre 2026) — Liga Argentina y Liga Nacional

- **Fuente**: `scraper/player_photos_scraper.py` baja `https://www.laliganacional.com.ar/fotos/{jugadorId}` (el `jugadorId` sale de `url_perfil` de `players_dob.csv`) a `docs/shared/fotos/{id}.jpg` y arma `docs/shared/players_photos.csv` (`liga, nombre_abreviado, equipo, jugador_id, foto`). Si el sitio devuelve SVG (silueta genérica) no se guarda y `foto` queda vacía. **El workflow diario NO lo corre**: son las fotos del media day de la temporada y no van a cambiar en toda la season. Cobertura al 24/11/2026: Argentina 482/485, Nacional 312/317 (Femenina y Desarrollo tienen el CSV pero la UI no las usa todavía).
- **Frontend** (helpers en `docs/shared/common.js`, estilos en `common.css` bloque "Fotos de jugadores"): `loadPhotos(ligaName)` se pide **en paralelo** con el stats CSV y el de DOB dentro del `Promise.all` de `initApp()` (no con `await` aparte, que serializaba la carga). `PHOTO_MAP` se indexa como `DOB_MAP` (`nombre||equipo` + fallback por nombre, `null` si hay homónimos con fotos distintas). `playerAvatarHtml(nombre, equipo, size)` devuelve un `<img class="p-avatar" loading="lazy">`; **sin foto o si la imagen falla (`onerror`) se muestra la silueta** (`PHOTO_SILHOUETTE`, SVG inline) — decisión explícita del usuario.
- **Dónde se ven**: Jugadores > Tabla (básica y avanzada, `.p-name-cell`), Ficha de equipo > Plantel (`.tf-name-cell`), header de Tiro por jugador (`#szcPlayerPhoto`, 52px; hubo que envolver el header en `.szc-player-id` en el HTML de ambas ligas), y Radar (fila `.radar-faces` arriba del gráfico + avatar en "jugadores similares").
- **Pendiente**: Liga Femenina y Desarrollo (helpers ya compartidos, falta enganchar `loadPhotos` y los puntos de render), y la Ficha de Desarrollo.

## Tooltips en encabezados de tabla

Todas las tablas tienen tooltips custom que se muestran al hacer hover sobre un `<th>`.

**Implementación:**
- Atributo `data-tip="..."` en cada `<th>` de `<thead>`
- `<div id="thTip">` ubicado justo **antes** del `<script>` principal (importante: debe estar en el DOM antes de que corra el script)
- CSS en `#thTip`: `position:fixed`, `z-index:9999`, usa variables `--surface2`, `--border2`, `--text`
- JS IIFE al final del `<script>`: event delegation global en `mouseover`/`mousemove`/`mouseout` sobre `thead th[data-tip]`. El div sigue el cursor con offset `+14px` horizontal, `-height-10px` vertical; se invierte si sale de la pantalla
- **Usar `data-tip`, NO `title`**: los `title` nativos del browser se migraron a `data-tip` para poder usar el tooltip custom estilizado

**Tablas con tooltips:**
- Tablas estáticas (HTML): `jCardBasic`, `jCardAdv`, `tCardBasic`, `tCardAdv`, tabla de posiciones Norte y Sur
- Tablas dinámicas (JS): box score (`renderBoxScore` → array `cols` con campo `tip`), quintetos (`QNT_COLS` con campo `tip`, template usa `data-tip="${c.tip}"`), conexiones equipo (array `cols` con campo `title`, template usa `data-tip="${c.title}"`)

## Vercel Analytics

Todos los HTML tienen Vercel Analytics habilitado via:
```html
<script defer src="/_vercel/insights/script.js"></script>
```
Ubicado justo antes de `</head>` en los 6 archivos: `docs/index.html`, `docs/login.html`, `docs/register.html`, `docs/liga_femenina/index.html`, `docs/liga_nacional/index.html`, `docs/liga_proximo/index.html`.

**Al agregar una nueva liga:** incluir este script en el nuevo `index.html` antes de `</head>`.

El script es servido automáticamente por Vercel cuando Analytics está habilitado en el dashboard (Settings → Analytics → Enable). En local no hace nada.

## Cambios que Claude debe evitar

- No cambiar el formato de los CSV
- No modificar el sistema de coordenadas del shot map
- No alterar la paleta de colores del proyecto (variables CSS `--bg`, `--purple`, `--teal`, etc.; la paleta de zonas de tiro sí puede cambiar)

## Routing — bug conocido y regla de rutas relativas

**Regla crítica**: nunca usar rutas relativas simples (ej. `'liga_nacional/'`) en redirects JS dentro de subcarpetas de `docs/`. Siempre usar rutas absolutas (`'/liga_nacional/'`) o relativas con nivel explícito (`'../liga_nacional/'`).

**Bug documentado (corregido en abril 2026):** `docs/liga_argentina/index.html` tenía este bloque al inicio del `<head>`:

```js
const _ref = document.referrer;
const _sameOrigin = _ref && new URL(_ref).host === window.location.host;
if (!_sameOrigin) window.location.replace('liga_nacional/');
```

Cuando alguien accedía a `/liga_argentina/` desde un link externo (WhatsApp, nueva pestaña, refrescar), `document.referrer` estaba vacío → `_sameOrigin` era falsy → se ejecutaba `replace('liga_nacional/')`. Esa ruta relativa desde `/liga_argentina/` resolvía a `/liga_argentina/liga_nacional/` (no existe) → **Vercel devolvía 404: NOT_FOUND**.

El bloque fue eliminado. No agregar redirects condicionales por referrer en páginas de liga; si hace falta redirigir tráfico externo, hacerlo desde `docs/index.html` (la raíz) con rutas absolutas.

**Por qué el resto del routing es correcto y no necesita cambios:**
- Vercel no necesita SPA rewrites porque cada liga tiene su propio `index.html` estático en `docs/<liga>/`
- El hash routing (`history.replaceState('#equipos/t-tabla')`) nunca llega al servidor — Vercel solo ve `/liga_argentina/`
- Refrescar o compartir un link con hash (`/liga_argentina/#jugadores/j-radar`) funciona correctamente

**Sección "Quintetos" (`quintetos`):**
- Selector de equipo (poblado desde `TEAMS` al abrir el tab) + filtro de minutos mínimos
- **Auto-carga al entrar al tab**: `switchSection('quintetos')` dispara `loadPbp()` + `computeLineups()` + `renderQuintetos()` inmediatamente, sin esperar selección de equipo. El valor por defecto del selector es `''` ("Toda la liga"), así que al entrar por primera vez el usuario ve el Top 20 league-wide sin interacción
- `computeLineups()` se ejecuta una sola vez y queda en `LINEUP_DATA` (si PBP ya fue cargado por otra sección, solo llama `renderQuintetos()`)
- Tabla ordenable por cualquier columna (default: Min ↓)
- **Tracking de posesiones por evento**: cada tiro/TL/rebote/pérdida/asistencia se acumula simultáneamente en el segmento activo del equipo atacante (ofensa) y del defensor (defensa)
- `calcPoss(fga, fta, oreb, to)` = `FGA + 0.44×FTA − OReb + TO`
- Stats por lineup:
  | Columna | Fórmula | Color |
  |---|---|---|
  | `Min` | minutos juntos | blanco (más = más brillante) |
  | `Pos` | `round((offPoss + defPoss) / 2)` | blanco |
  | `+/-` | `PF − PC` bruto | rojo→gris→verde |
  | `OffRtg` | `PF / offPoss × 100` | gris→violeta |
  | `DefRtg` | `PA / defPoss × 100` | gris→teal (invertido) |
  | `Net` | `OffRtg − DefRtg` | rojo→gris→verde |
  | `TC%` | `FGM / FGA × 100` | gris→violeta |
  | `3P%` | `3PM / 3PA × 100` | gris→violeta |
  | `AST%` | `AST / FGM × 100` | gris→violeta |
  | `TOV%` | `TO / (FGA + 0.44×FTA + TO) × 100` | gris→teal invertido (menor = mejor) |
  | `ORB%` | `OReb / (OReb + DReb_rival) × 100` | gris→violeta |
  | `DReb%` | `DReb / (DReb + OReb_rival) × 100` | gris→teal |
  | `3PA Rate` | `3PA / FGA × 100` | gris→blanco (neutro) |
  | `FTr` | `FTA / FGA` (ratio) | gris→violeta |
- `LINEUP_DATA`: `Map<teamName, Map<lineupKey, {players, secs, pf, pa, games, fga, fgm, fg3a, fg3m, fta, ast, oreb, dreb, to, dfga, dfgm, dfg3a, dfg3m, dfta, doreb, ddreb, dto}>>`
- `lineupKey` = jugadores del quinteto ordenados alfabéticamente y unidos por `~`
- Los headers de la tabla tienen `title` con descripción de cada stat (mismo patrón que ORtg/DRtg en otras tablas)
- `pbpElapsed(period, tiempo)` convierte `Periodo + "MM:SS"` (tiempo restante) a segundos totales transcurridos. Periods 1-4: 600s cada uno; OT (5+): 300s cada uno

## CSV: liga_argentina_pbp.csv
Columnas: `IdPartido, Fecha, Equipo_local, Equipo_visitante, NumAccion, Tipo, Equipo_lado, Dorsal, Jugador, Periodo, Tiempo, Marcador_local, Marcador_visitante`
- `NumAccion`: índice secuencial 0-based desde el inicio del partido (cronológico)
- `Tipo`: tipo de evento — `CANASTA-1P/2P/3P`, `TIRO1/2/3-FALLADO`, `REBOTE-DEFENSIVO/OFENSIVO`, `ASISTENCIA`, `FALTA-COMETIDA/RECIBIDA`, `TANTIDEPORTIVA`, `TECNICA`, `TAPON-COMETIDO/RECIBIDO`, `RECUPERACION`, `PERDIDA`, `CAMBIO-JUGADOR-ENTRA/SALE`, `TIEMPO-MUERTO-SOLICITADO`, `FLECHA-ALTERNANCIA-LOCAL/VISITANTE`, `INICIO/FINAL-PARTIDO`, `INICIO/FINAL-PERIODO`
- `Equipo_lado`: `LOCAL` | `VISITANTE` | `None` (eventos neutros como INICIO/FINAL-PARTIDO)
- `Dorsal`: número de camiseta cuando está disponible en el HTML (puede ser `None`)
- `Jugador`: nombre completo del jugador (formato `APELLIDO, NOMBRE`)
- `Periodo`: número de cuarto/prórroga (1-4 regular, 5+ OT). Para INICIO/FINAL-PERIODO viene del `<span>` del título
- `Tiempo`: reloj de juego en `MM:SS`. Solo en eventos con jugador (no en INICIO/FINAL-PARTIDO/PERIODO)
- `Marcador_local` / `Marcador_visitante`: marcador vigente en el momento del evento (forward-fill desde la última canasta). Arranca en `0 - 0` antes de la primera canasta. El valor en canastas refleja el marcador **después** de convertir.
- Fuente: `https://www.laliganacional.com.ar/laligaargentina/partido/en-vivo/{game_id}` (HTML puro, sin arrays JS)
- Datos lazy cargados del `liga_argentina.csv` para obtener la lista de partidos y nombres de equipos
- **`Equipo_local` siempre vacío**: el scraper construye la lista de partidos desde el CSV de stats donde el `IdPartido` del LOCAL y del VISITANTE son distintos (IDs dinámicos). Por esto `games[gid]` solo captura un equipo por gid — siempre el visitante. Ver fix en `computeLineups()` (inferencia por apellidos de jugadores)

## CSV: liga_nacional_pbp.csv
Mismo esquema y formato que `liga_argentina_pbp.csv`. Columnas idénticas: `IdPartido, Fecha, Equipo_local, Equipo_visitante, NumAccion, Tipo, Equipo_lado, Dorsal, Jugador, Periodo, Tiempo, Marcador_local, Marcador_visitante`
- Fuente: `https://www.laliganacional.com.ar/laliga/partido/en-vivo/{game_id}` (HTML puro, misma estructura)
- Scraper: `Scraper/pbp_scraper_nacional.py` — lógica de parsing idéntica a `pbp_scraper.py`, solo cambia `LEAGUE = "/laliga"` y los paths a `docs/liga_nacional/`
- Datos lazy cargados del `docs/liga_nacional/liga_nacional.csv` para obtener la lista de partidos y nombres de equipos
- **`Equipo_local` siempre vacío**: misma causa que en `liga_argentina_pbp.csv`. Ver fix en `computeLineups()` de `liga_nacional.js`

## CSV: liga_femenina_pbp.csv
Mismo esquema y formato que `liga_argentina_pbp.csv` y `liga_nacional_pbp.csv`.
- Fuente: `https://www.laliganacional.com.ar/lfb/partido/en-vivo/{game_id}`
- Scraper: `Scraper/pbp_scraper_femenina.py`
- Datos lazy cargados del `docs/liga_femenina/liga_femenina.csv`

## CSV: liga_proximo_pbp.csv
Mismo esquema y formato que los demás PBP CSVs.
- Fuente: `https://www.laliganacional.com.ar/ligaproximo/partido/en-vivo/{game_id}`
- Scraper: `Scraper/pbp_scraper_proximo.py`
- Datos lazy cargados del `docs/liga_proximo/liga_proximo.csv`

## Liga de Desarrollo — particularidades del dashboard
- Sirve en `/liga_proximo/` (subcarpeta `docs/liga_proximo/`)
- Una sola conferencia (igual que Liga Nacional, sin división Norte/Sur)
- Logos referenciados desde `../liga_nacional/logos/` (equipos idénticos a Liga Nacional; LANÚS agregado en 2026/27)
- **Modal de equipo (noviembre 2026)**: Desarrollo tenía el markup viejo de `#teamGamesModal` (sin `#tgmStanding`/`#tgmMainTabs`/`#tgmGamesPanel`/`#tgmRosterPanel`) mientras `showTeamGames`/`closeGameDetail` de `common.js` ya asumían el nuevo desde septiembre 2026 → el modal de equipo y el de partido (desde Fixture) tiraban `TypeError` y no abrían. Se copió el bloque de Liga Nacional y se definió `getTeamStandingLabel()` en `liga_proximo.js` con el mismo orden que su `renderStandings()` (tabla general única, sin `PLAYOFF_DATE`).
- **`players_dob.csv` de Desarrollo**: tiene las filas 2026/27 (con `equipo`) **y** las filas de 2025/26 que no se repiten (sin `equipo`), para que la temporada archivada siga mostrando edades. Re-correr `players_dob_scraper.py --ligas "Liga Desarrollo"` borra esas filas viejas — volver a agregarlas desde el historial de git si se re-scrapea.
- `canonTeamRows()` portada desde Liga Nacional (noviembre 2026): el sitio escribe `OBERÁ` / `LA UNION FSA.` y `LOGOS` tiene `OBERA` / `LA UNION FSA`; se normaliza al leer stats, fixture, tiros y PBP
- Sin filtro de `START_DATE` — muestra toda la temporada desde `22/09/2025`
- Jugador por defecto en Tiro: SOÑORA (OBRAS)
- CSVs: `liga_proximo.csv`, `liga_proximo_shots.csv`, `liga_proximo_pbp.csv`
- Filtro mínimo de PJ en tabla de jugadores: **10+ PJ** por defecto (mismo criterio que Liga Femenina)

## Liga Femenina — particularidades del dashboard
- El CSV `liga_femenina.csv` contiene datos desde `03/10/2025` (inicio de temporada)
- El dashboard filtra en `initApp()` las filas anteriores al `09/01/2026` (inicio Segunda Vuelta) con `START_DATE = new Date(2026, 0, 9)` antes de llamar a `buildRAW_J`/`buildRAW_T`
- Logos en `docs/liga_femenina/logos/` — objeto `LOGOS` poblado con los 18 equipos
- Tabla de posiciones dividida en **Conferencia Norte** y **Conferencia Sur** (igual que Liga Argentina), usando `CONF_NORTE` / `CONF_SUR` y `fillTable()` en `renderStandings()`
- **Conferencia Norte**: CHAÑARES, HINDU (C), INSTITUTO, QUIMSA, NÁUTICO (R), GORRIONES (RIO IV), SAN JOSE (MENDOZA), BOCHAS (CC), FUSION RIOJANA
- **Conferencia Sur**: OBRAS, FERRO, DEP. BERAZATEGUI, EL TALAR, UNION FLORIDA, INDEPENDIENTE (NQN), EL BIGUA (NQN), LANUS, ROCAMORA
- Filtro mínimo de PJ en tabla de jugadores: **10+ PJ** por defecto (vs 20+ en las otras ligas), porque se juegan menos partidos
- IDs de tabla: `posNorteTbody` / `posSurTbody` (reemplazaron `posAllTbody`)

## Integridad de datos PBP

### Duplicados en liga_argentina_pbp.csv / liga_nacional_pbp.csv
- La web de la liga puede servir eventos duplicados en ciertos partidos (misma fila idéntica, mismo `NumAccion`).
- **Eventos de bajo riesgo duplicados**: `FINAL-PERIODO`, `FINAL-PARTIDO` — el código JS los ignora en la segunda pasada por el guard `if (!seg...) return`.
- **Eventos de alto riesgo duplicados**: `TIRO*-FALLADO`, `REBOTE-*`, `CANASTA-*` — inflan stats en `computeLineups()` (fga, fg3a, dreb, etc.), afectando OffRtg/DefRtg/TC% de los quintetos.
- **Fix en scraper**: ambos scrapers aplican `drop_duplicates()` antes de guardar el CSV (con warning si encuentran algo).
- Si el CSV ya tiene duplicados, correr desde `liga_argentina/`:
  ```bash
  # Liga Argentina
  python3 -c "import pandas as pd; df=pd.read_csv('docs/liga_argentina_pbp.csv'); df.drop_duplicates(inplace=True); df.to_csv('docs/liga_argentina_pbp.csv', index=False)"
  # Liga Nacional
  python3 -c "import pandas as pd; df=pd.read_csv('docs/liga_nacional/liga_nacional_pbp.csv'); df.drop_duplicates(inplace=True); df.to_csv('docs/liga_nacional/liga_nacional_pbp.csv', index=False)"
  ```

**Secciones "Tríos" (`trios`) y "Duplas" (`duplas`) — Liga Argentina:**
- Selector de equipo + filtro de minutos mínimos (2/5/10/20 min, default 5)
- Primera opción del selector: `'Toda la liga'` (valor `''`) — muestra el top 20 de tríos/duplas de toda la liga ordenados por minutos totales.
- Carga lazy del PBP; `computeLineups()` se ejecuta si `LINEUP_DATA === null`. Luego se computan `TRIO_DATA` y `DUPLA_DATA` con `computeSublineups(3)` y `computeSublineups(2)`.
- `computeSublineups(size)` — itera `LINEUP_DATA` y genera todas las combinaciones de `size` jugadores por quinteto; acumula los mismos campos que `LINEUP_DATA` (secs, pf, pa, fga, fgm, …). Devuelve `Map<teamName, Map<comboKey, stats>>`.
- `_renderSublineupTable(dataMap, teamSel, minMin, sortKey, sortDir, ids, leagueLabel)` — función compartida para tríos y duplas:
  - **Vista "Toda la liga"** (`teamSel === ''`): muestra top 20 por minutos. Columnas: `LEAGUE_COLS` = `[Equipo, ...SUBLINEUP_COLS]`. Thead y tbody incluyen la columna `Equipo` con logo.
  - **Vista de equipo específico** (`teamSel` no vacío): filtra `dataMap.get(teamSel)`, orderable por cualquier columna. Columnas: `TEAM_COLS` = `[Equipo, ...SUBLINEUP_COLS]`. Thead y tbody también incluyen la columna `Equipo` con logo (mismo equipo en todas las filas). El `countEl` muestra `"N tríos · [logo] EQUIPO"`.
- `SUBLINEUP_COLS` — array de 15 columnas: `Jugadores, Min, Pos, +/-, OffRtg, DefRtg, Net, TC%, 3P%, AST%, TOV%, ORB%, DReb%, 3PA Rate, FTr`. Mismas fórmulas que Quintetos.
- `trioSortBy(col)` / `dupSortBy(col)` — alternan dirección de sort; solo aplican en la vista de equipo específico.
- Estado global: `TRIO_DATA`, `DUPLA_DATA`, `trioSort`, `trioDir`, `dupSort`, `dupDir`.

**Bug corregido (junio 2026) — columna Equipo faltante en vista de equipo específico:**
Al seleccionar un equipo en Tríos o Duplas, la tabla renderizaba sin la columna `Equipo`, usando `SUBLINEUP_COLS` directamente tanto para el thead como para el tbody (15 `<td>`). El `countEl` tampoco mostraba el nombre del equipo. La vista "Toda la liga" sí incluía `LEAGUE_COLS` con la columna `Equipo`.
**Fix**: en la ruta de equipo específico, se usa `TEAM_COLS = [Equipo, ...SUBLINEUP_COLS]` para el thead (con columna `Equipo` no-sortable), se añade `<td>` de equipo con logo como primer elemento de cada fila del tbody, y se actualiza `countEl.innerHTML` para mostrar `"N tríos · [logo] EQUIPO"`.

**Sección "Conexiones Equipo" (`t-conexiones`):**
- Selector de equipo → tabla con las 10 duplas de mayor conexión del equipo
- Carga lazy del PBP (igual que Quintetos y `j-conexiones`). `computeLineups()` se ejecuta si `LINEUP_DATA === null`.
- **Columnas de la tabla** (todas ordenables por clic en el header):
  | Columna | Descripción |
  |---|---|
  | Jugador A / Jugador B | Nombres de la dupla (stats CSV, formato abreviado) |
  | AST A→B | Asistencias de A a B en toda la temporada |
  | AST B→A | Asistencias de B a A en toda la temporada |
  | Total AST | Suma de ambas direcciones |
  | AST/Partido | `Total AST / PJ del equipo` — columna coloreada violeta→teal |
  | PJ juntos | Partidos en que ambos compartieron cancha (desde `LINEUP_DATA`) |
  | Min/PJ juntos | Minutos promedio por partido jugando juntos |
  | PTS/40 juntos | Puntos del equipo por 40 min con ambos en cancha |
- **Orden por defecto**: AST/Partido descendente.
- **Check de cobertura PBP**: badge sobre la tabla que muestra cuántas asistencias del PBP coinciden con el total del box score. Color: verde (≥90%), amarillo (70–89%), rojo (<70%).
  - `pbpAst` = asistencias del PBP emparejadas con una canasta (las usadas en la tabla)
  - `csvAst` = `teamObj.AST` (total acumulado del CSV de stats)
- `tCnxInit()` — puebla el select de equipos una sola vez (guard `options.length > 1`).
- `onTCnxTeamChange()` — async, carga PBP si necesario, computa y renderiza.
- `computeTeamConnections(team)` — retorna `{ rows, pbpAst, csvAst }`. Enumera todas las duplas únicas del plantel; retorna las 10 con mayor AST/partido.
- `onTCnxSort(col)` — alterna asc/desc en `_tCnxSort`; llama `renderTCnxTable()`.
- `renderTCnxTable()` — renderiza el badge de cobertura y la tabla ordenada.
- Estado global: `_tCnxRows[]` (top 10 rows), `_tCnxSort` (`{col, asc}`), `_tCnxCheck` (`{pbpAst, csvAst}`).

**Sección "Red de Asistencias" (`j-conexiones`):**
- Selector de equipo → selector de jugador (poblado con jugadores del equipo, ordenados por PPG desc) → grafo SVG dirigido
- Carga lazy del PBP al seleccionar equipo (igual que Quintetos). `computeLineups()` se ejecuta si `LINEUP_DATA === null`.

**Visualización — red dirigida:**
- SVG generado dinámicamente vía `innerHTML` en `drawConnections()`.
- **Nodo central**: jugador seleccionado (violeta, radio 38). Muestra apellido + `X.X ast/p` (asistencias dadas/partido a compañeros visibles).
- **Nodos periféricos**: compañeros con datos (radio 22), dispuestos en círculo. Borde violeta si da más AST de las que recibe; borde teal si recibe más.
- **Aristas dirigidas** — dos flechas separadas por par, cada una con su propia dirección:
  - **Violeta** (`#8b5cf6`): jugador central → compañero (asistencias *dadas*)
  - **Teal** (`#2dd4bf`): compañero → jugador central (asistencias *recibidas*)
- **Grosor de flecha** → `0.8 + (apg_dirección / maxApg) * 5.5` px por dirección independiente.
- **Curvas Bézier cuadráticas** para conexiones bidireccionales: cuando ambas direcciones superan el umbral (> 0.04 ast/p), las flechas se arquean en sentidos opuestos con `curva = dist * 0.14`. Para conexiones unidireccionales se usa línea recta.
- **Etiquetas de valor**: aparecen en la arista cuando `apg ≥ 0.08`, posicionadas en el punto medio de la curva Bézier (`0.25·P0 + 0.5·Q + 0.25·P2`) desplazadas perpendicularmente hacia afuera del arco.
- **Arrowhead** (`markerUnits="userSpaceOnUse"`, tamaño fijo 11×15px): forma cóncava `M0,0.5 L11,8 L0,15.5 L3,8 z`. El `refX=11` (punta) coincide exactamente con el endpoint del path = borde del círculo destino, sin gap ni solapamiento. Altura 15px garantiza visibilidad incluso con líneas gruesas (máx ~6.3px).
- **SVG filters**: `cnxShadow` en nodos periféricos; `cnxGlow` en nodo central.

**Datos retornados por `computeConnections(team, focusName)`:**
- `{ focusName, team, totalGames, focusApgGiven, focusApgReceived, connections[] }`
- `focusApgGiven` / `focusApgReceived`: suma de AST dadas/recibidas sobre todos los compañeros visibles dividida por `totalGames` (calculada antes del `slice(0,14)`).
- Cada conexión: `{ name, apg, astGiven, astReceived, totalAst, pts40, minTog, gamesTog }`.

**Tooltip (`cnxShowTip`):**
- Nodo central: AST dadas/partido + AST recibidas/partido.
- Nodo compañero: "→ AST dadas/partido" (violeta) + "← AST recibidas/partido" (teal) + PTS/40 juntos + min/partido juntos + partidos juntos.

**Matching de nombres stats↔PBP**: `Nombre completo` del stats CSV es abreviado (`"MERLO, A."`), mientras que `Jugador` del PBP CSV es el nombre completo (`"MERLO, ALEJANDRO"`). El bridge es el **dorsal**: `dorsalToPbp` mapea `dorsal(int) → PBP name` escaneando eventos del equipo en `PBP_MAP`. Luego `statsToPbp` mapea `statsName → pbpName` via `DORSAL` del player object.

- **Cálculo de asistencias**: itera `PBP_MAP` buscando `ASISTENCIA` del equipo, retrocede hasta 5 eventos para encontrar el `CANASTA-2P/3P` del mismo lado → par `(assister, scorer)` usando nombres PBP.
- **Cálculo de PTS/40 min juntos**: desde `LINEUP_DATA.get(team)`, suma `pf` y `secs` de todos los quintetos donde aparecen ambos jugadores (por nombre PBP). Normaliza: `(pf / secs * 60) * 40`.
- **Filtro de compañeros**: se muestran solo quienes tienen `gamesTog > 0 || totalAst > 0`. Máximo 14 compañeros (los de mayor conexión).
- `cnxInit()` — puebla el select de equipos una sola vez (guard `options.length > 1`).
- `onCnxTeamChange()` — async, carga PBP si es necesario, puebla select de jugadores.
- `onCnxPlayerChange()` — llama `computeConnections()` + `drawConnections()`.
- `drawConnections()` — escribe `svg.innerHTML`; re-dibuja en resize.
- `cnxShowTip(event, idx)` / `cnxHideTip()` — tooltip; `idx` referencia `_cnxNodes[]`.

**Sección "Radar de Jugador" (`j-radar`) — Liga Nacional y Liga Argentina:**
- Visualización tipo radar hexagonal (estilo FIFA) con 6 ejes expresados en percentil 0–100.
- **Criterio mínimo**: jugadores con ≥ 200 minutos jugados en la temporada (`RADAR_MIN_SEG = 12000` segundos). Los percentiles y la similitud se calculan solo dentro de ese conjunto.
- **Búsqueda con autocomplete**: mismo patrón que `j-tiro`. Hasta 3 inputs: jugador A (obligatorio), jugador B (opcional, checkbox "Comparar con otro jugador") y jugador C (opcional, solo visible si B está activo, checkbox "Agregar un tercer jugador"). **Soporte para 3 jugadores agregado en septiembre 2026, solo en Liga Argentina** — ver "Comparación multi-jugador (A/B/C)" más abajo.
- **Implementación SVG pura**, sin librerías externas. El SVG se genera dinámicamente via `radarBuildSvg()` con `viewBox="0 0 460 460"` (cx=cy=230, R=148) y es responsive (`width:100%;height:auto`). El viewBox de 460×460 da margen suficiente para que los labels de los ejes no queden recortados.

**6 ejes y su composición:**

| Eje | Fórmula |
|---|---|
| SCORING | mean(pct(PTS/40), pct(TCI/40)) |
| SHOOTING | mean(pct(T3I/TCI), pct(T3A/T3I)) |
| DEFENSE | mean(pct(REC/40), pct(TAP/40)) |
| REBOUNDING | mean(pct(REB/40), pct(ORB%), pct(DRB%)) |
| PLAYMAKING | mean(pct(AST/40), pct(AST/PER)) |
| EFFICIENCY | mean(pct(TS%), pct(EFG%)) |

Orden de ejes en el radar (sentido horario desde arriba): SCORING → SHOOTING → DEFENSE → REBOUNDING → PLAYMAKING → EFFICIENCY.

**Layout de la sección:**
```
#radarContent
  └─ .radar-main-row (flex, gap 28px)
       ├─ .radar-chart-col
       │    ├─ #radarSvgWrap   ← SVG del radar
       │    └─ #radarCards     ← cartas FIFA de percentiles (grid 3 columnas)
       └─ .radar-similar-col
            └─ #radarSimilar   ← panel de jugadores similares
  └─ #radarAxisDefs            ← composición de los 6 ejes (al final, flex-wrap)
```
- El párrafo "Percentiles calculados entre jugadores con ≥ 200 min…" fue eliminado de la UI.

**Cartas de percentiles (`#radarCards`):**
- Grid de 3 columnas × 2 filas (una carta por eje).
- Cada carta muestra: label del eje, score del jugador A (grande), score del jugador B si está en modo comparación (teal, más pequeño), barra de progreso.
- Clases CSS: `.radar-card`, `.radar-card-lbl`, `.radar-card-val`, `.radar-card-val-b`, `.radar-card-bar-wrap`, `.radar-card-bar`.

**Panel de jugadores similares (`#radarSimilar`):**
- Muestra los 5 jugadores más similares al jugador A usando similitud coseno ponderada con z-scores.
- El algoritmo replica el modelo Python `similitud_liga_nacional/` completamente en JS.
- Cada ítem: nombre del jugador, equipo, barra de similitud, porcentaje.
- Clases CSS: `.radar-similar-col`, `.radar-similar-title`, `.radar-sim-item`, `.radar-sim-header`, `.radar-sim-name`, `.radar-sim-meta`, `.radar-sim-bar-wrap`, `.radar-sim-bar`, `.radar-sim-score`.

**Modelo de similitud en JS (replica `similitud_liga_nacional/`):**
- 15 features con pesos (idénticos a `feature_engineering.py`):
  `pts_per40`(0.125), `fga_per40`(0.125), `ts_pct`/`efg_pct`/`t3p_pct`/`ft_pct`(0.0625 c/u), `ast_per40`/`ast_tov`(0.10 c/u), `trb_per40`/`orb_pct`/`drb_pct`/`stl_per40`/`blk_per40`(0.05 c/u), `t3pa_rate`/`fta_rate`(0.025 c/u).
- `radarBuildSimVectors()` — normaliza (z-score) por feature y aplica `sqrt(weight)` igual que el modelo Python. Cachea en `_radarSim`. Requiere que `radarComputePercentiles()` ya se haya ejecutado.
- `radarGetSimilar(pA, n=5)` — similitud coseno sobre los vectores ponderados; excluye al propio jugador; retorna top-n.
- `radarGetRaw(p)` fue extendido para incluir `ft_pct` (T1A/T1I) y `fta_rate` (T1I/TCI), necesarios para la similitud.

**Funciones JS:**
- `radarComputePercentiles()` — calcula y cachea en `_radarPct` los arrays ordenados de cada feature para los jugadores calificados. Se ejecuta una sola vez (lazy, guard `if (_radarPct) return`).
- `radarGetRaw(p)` — extrae valores crudos (per-40, ratios, %) desde el objeto `p` de `PLAYERS`. Para `ast_tov`: si `PER === 0` y `AST > 0`, retorna 10 (máximo implícito); si `AST === 0`, retorna 0. Incluye `ft_pct` y `fta_rate`.
- `radarPercentile(feat, val)` — búsqueda binaria en el array ordenado de la feature; retorna percentil 0–100.
- `radarGetScores(p)` — retorna objeto `{ SCORING, SHOOTING, DEFENSE, REBOUNDING, PLAYMAKING, EFFICIENCY }` (0–100 enteros). Para REBOUNDING: si `ORB%` o `DRB%` son null, se excluyen del promedio sin penalizar. Para SHOOTING: si 0 intentos de triple, `t3p_pct` es null y se usa `t3pa_rate` dos veces.
- `radarBuildSvg(entries)` — genera el SVG completo. `entries` es un array `[{ scores, color }, ...]` (1 a 3 elementos, `entries[0]` es el jugador A). Incluye: anillos de referencia (20/40/60/80/100) con dashes, líneas de eje, un polígono por entry (dibujados de atrás hacia adelante para que A quede arriba), dots en cada eje, y por cada eje un label con el nombre del eje + un valor apilado por jugador (blanco/bold para A, coloreado para el resto). **Antes de septiembre 2026 la firma era `radarBuildSvg(scoresA, nameA, scoresB, nameB)`, fija a 2 jugadores** — se generalizó a N para soportar el jugador C.
- `radarBuildSimVectors()` — construye vectores z-score ponderados para el pool de jugadores calificados. Cachea en `_radarSim`.
- `radarGetSimilar(pA, n=5)` — similitud coseno sobre `_radarSim`; retorna top-n similares al jugador A.
- `radarRender()` — orquesta: valida `_radarIdxA`, arma el array `entries` (A + B/C si están seleccionados y tienen scores válidos), llama `radarGetScores()`, inyecta SVG en `#radarSvgWrap`, construye cartas multi-valor en `#radarCards`, similares en `#radarSimilar` (siempre basado en A), composición de ejes en `#radarAxisDefs` (basado en A), y termina llamando a `radarRenderTrend()`.
- `radarAcInput(side)` / `radarAcSelect(side, idx, name)` / `radarAcKey(event, side)` / `radarAcOpen(side)` / `radarAcClose(side)` — autocomplete; `side` es `'A'`, `'B'` o `'C'`. Guarda índice en `_radarIdxA` / `_radarIdxB` / `_radarIdxC`.
- `radarToggleCmp()` — muestra/oculta `#radarSearchB` y el checkbox `#radarCmpToggle2` (jugador C). Al desactivar, limpia B **y** C (no tiene sentido tener C sin B).
- `radarToggleCmp2()` — muestra/oculta `#radarSearchC`. Al desactivar, limpia solo `_radarIdxC`.

**Comparación multi-jugador (A/B/C) — agregado septiembre 2026, solo Liga Argentina:**
- Pasó de comparar 2 jugadores a hasta 3. El checkbox "Agregar un tercer jugador" (`#radarCmpToggle2` / `#radarCmpCheck2`) solo es visible cuando B ya está activo.
- Jugador C usa el color ámbar `#f59e0b` (`RADAR_COLORS.C`), consistente con el resto de la paleta (A violeta, B teal).
- Las cartas de percentiles (`#radarCards`) y los labels de cada eje en el SVG apilan hasta 3 valores en vez de 2; "Jugadores similares" y "Composición de ejes" siguen calculándose solo sobre el jugador A (no tendría sentido mostrar similares de 3 jugadores a la vez).
- **Pendiente de portar a Liga Nacional** (que tiene su propia sección `j-radar` con el código viejo de 2 jugadores).

**Estado global:**
- `_radarPct` — objeto con arrays ordenados por feature; `null` hasta primer uso.
- `_radarIdxA` / `_radarIdxB` / `_radarIdxC` — índices en `PLAYERS`; `null` si no hay jugador seleccionado en ese slot.
- `_radarAcFocusIdx` — `{ A: -1, B: -1, C: -1 }` para navegación teclado en el dropdown.
- `_radarSim` — array de `{ p, i, raw, vec }` con los vectores ponderados; `null` hasta primer uso.

**Constantes:**
- `RADAR_MIN_SEG = 12000` — mínimo de segundos jugados para entrar al cálculo de percentiles y similitud.
- `RADAR_AXES` — array de 6 objetos `{ key, label, metrics[], desc }` que define ejes, sus métricas componentes y descripción en español. **Sin emojis** — el diseño es deliberadamente sobrio y profesional.
- `RADAR_COLORS` — `{ A: { fill, stroke }, B: { fill, stroke }, C: { fill, stroke } }`. A = violeta (`#8b5cf6`), B = teal (`#2dd4bf`), C = ámbar (`#f59e0b`).
- `_SIM_FEATS` — array de 15 objetos `{ k, w }` con las features y pesos del modelo de similitud.

**Evolución (time series) — agregado septiembre 2026, solo Liga Argentina:**
- Sección nueva debajo de "Composición de ejes" (`.radar-trend-section` → `#radarTrendSvgWrap` + `#radarTrendLegend`), muestra un gráfico de líneas SVG con la evolución partido a partido de A (y B/C si están seleccionados) en los últimos `RADAR_TREND_N = 10` partidos.
- **Sin CSV nuevo**: usa `player._games` (filas crudas del CSV de stats, ya ordenadas cronológicamente por `initApp()`), no requiere ningún fetch adicional.
- Toggle de métrica (`.radar-trend-btn`, reutiliza el estilo `.tbl-toggle`): Puntos / Valoración / Rebotes / Asistencias → `RADAR_TREND_STATS` mapea cada botón a su columna del CSV (`Puntos`, `Valoracion`, `TReb`, `Asistencias`).
- `radarSetTrendStat(key)` — cambia `_radarTrendStat` y re-renderiza.
- `radarTrendSeries(player)` — devuelve los últimos N partidos del jugador como `{ val, fecha, rival }` para la métrica activa.
- `radarBuildTrendSvg(entries)` — dibuja el SVG (gridlines horizontales, una polyline por jugador, dots con `<title>` nativo como tooltip mostrando jugador/fecha/rival/valor). Los jugadores se posicionan por índice de recencia (últim@ partido a la derecha), no por fecha absoluta — si dos jugadores tienen distinta cantidad de partidos jugados, sus líneas no necesariamente están alineadas por fecha real.
- `radarRenderTrend()` — arma las series de A/B/C presentes y llama a `radarBuildTrendSvg`; si nadie tiene partidos, muestra el empty state "Sin partidos suficientes para mostrar evolución".
- CSS: `.radar-trend-section`, `.radar-trend-header`, `.radar-trend-title`, `.radar-trend-legend`, `.radar-trend-legend-item`, `.radar-trend-dot` en `docs/shared/common.css`.
- **Pendiente de portar** a Liga Nacional.

**Jugador por defecto**: al abrir `j-radar` por primera vez (`_radarIdxA === null`), se busca CAFFARO en `PLAYERS` y se carga automáticamente. Mismo patrón que BARRALES en `j-tiro`. Si el usuario ya eligió otro jugador antes, no lo pisa.

**Composición de ejes (`#radarAxisDefs`):**
- Grid de 6 tarjetas (`.radar-axis-grid`, 3 columnas desktop / 2 columnas mobile).
- Cada tarjeta (`.radar-axis-card`) muestra: nombre del eje, score del jugador A, barra de progreso, y chips con las métricas componentes (`.radar-axis-metric`).
- El score se actualiza dinámicamente al cambiar de jugador junto con las cartas FIFA.
- `title` nativo en cada tarjeta con descripción en español del eje (visible en hover desktop).
- **Sin emojis** — el diseño es sobrio y profesional. No agregar íconos visuales a estos elementos.

**CSS relevante**: clases con prefijo `.radar-*`. El bloque responsive en `@media (max-width:640px)` apila `.radar-chart-col` y `.radar-similar-col` verticalmente, limita el SVG a `max-width:380px`, y reduce `.radar-axis-grid` a 2 columnas. Las cartas FIFA (`#radarCards`) mantienen 3 columnas en mobile. En mobile, `.radar-controls` usa `align-items:center` y `.radar-search-group` tiene `width:100%;max-width:340px` para centrar la barra de búsqueda.

**Jugador por defecto por liga**: Liga Nacional → CAFFARO; Liga Argentina → OSORES. Si el usuario ya eligió otro jugador antes, no lo pisa.

**Nota de portabilidad**: esta sección existe en `docs/liga_nacional/index.html` y `docs/liga_argentina/index.html`. Si se porta a otras ligas, copiar el bloque CSS `.radar-*` (en `docs/shared/common.css`), el HTML `sec-j-radar`, las funciones `radar*` y añadir `'j-radar':'jugadores'` a `_SUB_GROUP` y `'j-radar':4` a `_SUB_IDX`. **Ojo**: el jugador C, la generalización de `radarBuildSvg` a N jugadores, y la sección "Evolución" (ver arriba) solo están hechos en `liga_argentina.js` — Liga Nacional todavía tiene la versión vieja de 2 jugadores sin Evolución.

## IDs dinámicos del sitio — bug documentado (junio 2026)

### Problema
El sitio `laliganacional.com.ar` genera IDs de partido dinámicos que **cambian en cada request**. Cada vez que se accede al fixture, los mismos partidos tienen IDs distintos a los scrapeados anteriormente.

**Consecuencia**: el cache de los scrapers (stats y shots) comparaba `IdPartido` del fixture contra `IdPartido` del CSV → 0 matches → re-scrapeaba todos los partidos → los concatenaba al CSV existente → **el CSV crecía con duplicados en cada run del workflow**.

Al descubrirlo, el CSV de Liga Nacional tenía cada partido repetido ~7 veces (una por día de workflow). Se detectó porque el PBP scraper reportó 3508 "partidos" cuando deberían ser ~390.

### Fix aplicado (junio 2026)
Los scrapers `data_scraper_nacional.py` y `shot_map_scraper_nacional.py` fueron corregidos para usar **clave estable `fecha|local|visitante`** en lugar de `IdPartido` tanto para el cache como para el `drop_duplicates` al mergear.

Los mismos scrapers de las otras ligas (`data_scraper.py`, `data_scraper_femenina.py`, `data_scraper_proximo.py`, `shot_map_scraper.py`, etc.) tienen el mismo bug latente y deben aplicar el mismo fix si el sitio cambia el formato de IDs de esa liga también.

### Extensión del fix a todas las ligas + PBP (julio 2026)

El bug de junio 2026 solo se había corregido en `data_scraper_nacional.py` y `shot_map_scraper_nacional.py`. Las otras 3 ligas (Argentina, Femenina, Desarrollo) **y los 4 scrapers de PBP** (`pbp_scraper.py`, `pbp_scraper_nacional.py`, `pbp_scraper_femenina.py`, `pbp_scraper_proximo.py`) seguían cacheando por `IdPartido`, con dos consecuencias:

1. **El workflow diario nunca hacía scraping incremental**: como el `IdPartido` cambia en cada request, el caché nunca coincidía y el scraper de PBP re-scrapeaba literalmente todos los partidos de la temporada en cada corrida. Con miles de partidos "nuevos" cada día, el job de GitHub Actions (límite de 6h) terminaba cancelado (`Error: The operation was canceled.`) casi todos los días — visible en el historial de "Scraper diario" como corridas de ~6h con ⚠️/✗.
2. **Los CSVs de stats y tiros llevaban meses acumulando duplicados**: cada partido ya jugado se volvía a agregar bajo un `IdPartido` falso distinto en cada corrida exitosa. Se detectó al encontrar que la mitad de los partidos de Liga Argentina, Femenina y Desarrollo estaban repetidos hasta 8 veces en `liga_*.csv`.

**Fix aplicado**: se replicó el patrón de clave estable `fecha|local|visitante` (usando solo la fila `Condicion equipos == 'LOCAL'` para evitar contar el mismo partido dos veces, una por lado) en los 7 scrapers restantes:
- `data_scraper.py`, `data_scraper_femenina.py`, `data_scraper_proximo.py`
- `shot_map_scraper.py`, `shot_map_scraper_femenina.py`, `shot_map_scraper_proximo.py`
- `pbp_scraper.py`, `pbp_scraper_nacional.py`, `pbp_scraper_femenina.py`, `pbp_scraper_proximo.py`

De paso, en `pbp_scraper_nacional.py` y `data_scraper_nacional.py`, `BLOCKED_GAME_IDS` (usado para excluir la Supercopa Boca–Instituto del 05/03/2026) también dependía de un `IdPartido` fijo que nunca iba a volver a coincidir. En `pbp_scraper_nacional.py` se reemplazó por `BLOCKED_GAME_KEYS`, una clave `(fecha, frozenset({equipoA, equipoB}))` que no depende del ID dinámico.

**Completado en septiembre 2026**: `data_scraper_nacional.py` seguía con `BLOCKED_GAME_IDS` por `IdPartido` (el fix de julio solo había alcanzado a `pbp_scraper_nacional.py`), y el step de limpieza de torneos especiales en `scraper.yml` también filtraba por `IdPartido` fijo — ninguno de los dos borraba nada de forma confiable. Al reactivar el cron para la temporada 2026/27 se terminó de alinear todo a `BLOCKED_GAME_KEYS`/`EXCLUDED_PAIRS` por clave estable (ver sección "Partidos a excluir" más arriba); `shot_map_scraper_nacional.py` tenía además un `BLOCKED_GAME_IDS` que nunca se usaba en ningún lado (dead code) — se eliminó en vez de convertirlo.

**Limpieza única de los CSVs ya duplicados** (julio 2026):

| Archivo | Filas antes | Filas después | Reducción |
|---|---|---|---|
| `liga_argentina.csv` | 136.322 | 15.796 | -88.4% |
| `liga_argentina_shots.csv` | 725.518 | 80.648 | -88.9% |
| `liga_femenina.csv` | 80.379 | 9.295 | -88.4% |
| `liga_femenina_shots.csv` | 416.700 | 46.295 | -88.9% |
| `liga_proximo.csv` | 65.988 | 7.681 | -88.4% |
| `liga_proximo_shots.csv` | 413.486 | 45.888 | -88.9% |

Deduplicado con `drop_duplicates(subset=['Fecha','Condicion equipos','Equipo','Nombre completo'], keep='last')` para stats y `subset=['Fecha','Equipo_local','Equipo_visitante','Equipo','Dorsal','Periodo','Tipo','Resultado','Left_pct','Top_pct']` para shots (mismo criterio que usan ahora los scrapers al mergear). Verificado post-limpieza: Check 4 (cobertura shots vs T2I+T3I del box score) dio 100.1–100.5% en las 3 ligas — dentro del umbral ✓ documentado en "Integridad de datos".

**Importante — impacto en stats históricas**: antes de este fix, las estadísticas mostradas en el dashboard de Liga Argentina, Femenina y Desarrollo (PJ, promedios, totales) estaban infladas porque `buildRAW_J`/`buildRAW_T` sumaban cada partido duplicado varias veces. Liga Nacional no se vio afectada porque ya tenía el fix de junio. Después de esta limpieza los números vuelven a ser correctos.

**Pendiente (agosto 2026, sigue sin resolver)**: los CSVs de PBP (`liga_*_pbp.csv`) viven solo en Supabase Storage (gitignored, no están en este repo) y siguen bloateados — ~170MB combinados entre las 4 ligas al 13/08/2026 (Argentina 37.9MB, Nacional 46.1MB, Femenina 44.6MB, Desarrollo 41.0MB), con el mismo patrón de duplicación que los CSVs de stats/shots que sí se limpiaron.

**Por qué no se pudo deduplicar in situ (a diferencia de stats/shots)**: el archivo que sube el workflow a Supabase (`Subir PBP a Supabase` en `scraper.yml`) le saca la columna `Fecha` para aliviar peso, y `Equipo_local` ya viene vacío en el scraper crudo (bug documentado más abajo, "Equipo_local siempre vacío"). Sin fecha y sin equipo local confiable no hay clave estable para deduplicar con confianza — se probó agrupar por huella de contenido (secuencia completa de jugadas por `IdPartido`) y dio 728 sesiones para ~364 partidos reales de Liga Femenina (2x, no una sesión repetida N veces), pero ninguna huella matcheaba exacta entre pares — probablemente porque el lado LOCAL/VISITANTE queda invertido entre las dos copias del mismo partido. Deduplicar a ciegas ahí arriesgaba borrar partidos reales por error.

**Intento de re-scrape local (13/08/2026) — abortado**: correr los 4 `pbp_scraper_*.py --full` en paralelo en la notebook local falló en 2 de 4 ligas (Femenina, Desarrollo) con `TimeoutError` al leer su propio CSV de stats de entrada — sospecha de contención de I/O local (la carpeta del repo vive bajo `~/Desktop`, posible sync de iCloud interfiriendo con lecturas concurrentes). Se abortó todo el intento (incluidas Argentina y Nacional, que sí venían progresando bien) a pedido del usuario, para no seguir pegándole al sitio en vano mientras se evaluaba una alternativa.

**Solución elegida: workflow manual separado, sin tocar producción.** `.github/workflows/pbp_full_rescrape.yml` — disparo manual únicamente (`workflow_dispatch`, sin cron), corre los 4 `pbp_scraper_*.py --full` en paralelo (matrix de jobs, uno por liga, sin la contención de correr todo en una sola máquina local) y sube el resultado como **artifact descargable de la corrida** (`actions/upload-artifact`, retención 30 días) — no pisa el archivo de Supabase Storage ni hace commit a git. Diseño intencional: el archivo en producción sigue siendo el viejo hasta que alguien revise el artifact y decida subirlo a mano reemplazando el de Supabase.

**Para completar la limpieza cuando se decida:**
1. Actions → "PBP full re-scrape (manual, artifact only)" → Run workflow.
2. Esperar los 4 jobs del matrix (paralelos, deberían tardar bastante menos que corriendo secuencial/local).
3. Descargar los 4 artifacts (`<liga>_pbp_clean`), revisar tamaño y conteo de partidos.
4. Subir cada uno a mano al bucket `pbp` de Supabase Storage (Dashboard → Storage → pbp → reemplazar archivo), o pedir que se automatice el upload una vez validado el resultado.

**Gaps preexistentes en los archivos 2025/26 — corregidos (30/11/2026):** 4 partidos tenían los jugadores de un lado pero **sin la fila TOTALES LOCAL** (no era "solo TOTALES sin jugadores"): `03/06/2026 LANÚS vs SAN ISIDRO` (Liga Argentina) y `03/10/2025 GIMNASIA (CR) vs SAN MARTÍN (C)`, `09/01/2026 REGATAS (C) vs RACING (CH)`, `13/10/2025 OBERA vs UNION (SF)` (Desarrollo). El sitio ya solo expone la fase vigente (el fixture de 2025/26 devuelve 0 partidos) y el historial de git nunca tuvo esas filas, así que se reconstruyeron **sumando los jugadores** del lado local (mismo `IdPartido`, `Ganado=True`, Tiempo vacío como las demás TOTALES LOCAL, Titular False), verificando `Puntos = 2·T2A+3·T3A+T1A`, `TReb = DReb+OReb`, tapones cruzados contra el TOTALES rival y marcador local > rival. Se validó el método sobre las TOTALES reales: la suma de jugadores coincide en todas las columnas salvo `Faltas Cometidas` y `Valoracion` (en ~10 % de los partidos la fuente suma faltas de banco/técnicas que no están en los jugadores y las resta de la valoración, diff 1-3), así que esas dos columnas en las filas reconstruidas pueden estar 1-3 por debajo/encima del oficial. Efecto: antes el frontend de archivo igual mostraba el partido (fallback de `buildRAW_T` con suma de jugadores), pero el acumulado de temporada del equipo local (PJ, G/P, totales) se salteaba ese partido. Post-fix: TOTALES LOCAL == VISITANTE en las 4 ligas (Argentina 639, Nacional 397, Femenina 364, Desarrollo 345).

### Recuperación manual de un CSV duplicado
Si el CSV ya está duplicado, deduplicarlo con clave estable:
```bash
# Stats CSV
python3 -c "
import pandas as pd
df = pd.read_csv('docs/liga_nacional/liga_nacional.csv')
print(f'Antes: {len(df)} filas')
df = df.drop_duplicates(subset=['Fecha','Condicion equipos','Equipo','Nombre completo'], keep='last')
df.to_csv('docs/liga_nacional/liga_nacional.csv', index=False)
print(f'Después: {len(df)} filas')
"

# Shots CSV
python3 -c "
import pandas as pd
df = pd.read_csv('docs/liga_nacional/liga_nacional_shots.csv')
print(f'Antes: {len(df)} filas')
df = df.drop_duplicates(subset=['Fecha','Equipo_local','Equipo_visitante','Equipo','Dorsal','Periodo','Tipo','Resultado','Left_pct','Top_pct'], keep='last')
df.to_csv('docs/liga_nacional/liga_nacional_shots.csv', index=False)
print(f'Después: {len(df)} filas')
"
```

### Señales de alerta
- PBP scraper reporta muchos más partidos que el fixture real (~390 para Liga Nacional)
- El CSV de stats tiene más de ~10.000 filas (Liga Nacional, temporada completa ≈ 9.800 filas)
- `data_scraper_nacional.py` reporta `Ya cacheados: 0` teniendo un CSV existente

### Fix JS — shots no se mostraban en j-tiro y t-tiro (junio 2026)

El mismo problema de IDs dinámicos afectaba al **frontend de Liga Nacional**. `selectSzcPlayer()` filtraba los tiros del jugador comparando `player._gameIds` (IDs del stats CSV) contra `s['IdPartido']` de cada tiro (ID del shots CSV). Como los dos CSVs se scrapean en momentos distintos, los IDs no coincidían y se descartaba ~50% de los tiros (23 de 47 partidos de BOCA quedaban fuera).

**Fix aplicado en todos los JS de liga (`liga_nacional.js`, `liga_argentina.js`, `liga_femenina.js`, `liga_proximo.js`):**

**Parte 1 — j-tiro y t-tiro (acceso por jugador/equipo):**
- **`selectSzcPlayer` (j-tiro)**: reemplaza el filtro por ID con filtro por clave estable `fecha|Equipo_local|Equipo_visitante`, construida desde `player._games`. `szcPlayerGameIds` se reconstruye usando los IDs reales del shots CSV (no `player._gameIds`) para que el filtro de período también funcione.
- **`onTzcTeamChange` (t-tiro)**: mismo fix. El filtro de `filteredShots` usa clave estable derivada del gamelog del equipo. `tzcTeamGameIds` se reconstruye con los IDs del shots CSV en orden cronológico.

**Parte 2 — modal de partido: mapa de tiro y evolución del marcador (junio 2026):**

El modal de partido también usaba `IdPartido` del stats CSV para hacer lookups en los otros CSVs:
- **`renderShotMap`**: buscaba `SHOTS_MAP.get(gameId)` con el ID del stats CSV. `SHOTS_MAP` está indexado por el ID del shots CSV. → mapa de tiro vacío en el modal.
- **`computeScoreDelta`**: buscaba `PBP_MAP.get(gameId)` con el ID del stats CSV. `PBP_MAP` está indexado por el ID del PBP CSV. → gráfico de evolución vacío.

**Solución**: construir mapas paralelos indexados por clave estable:
- `SHOTS_STABLE_MAP = Map<"fecha|local|visit" → rows[]>` — construido en `loadShots()`.
- `PBP_STABLE_MAP = Map<"fecha|local|visit" → rows[]>` — construido en `loadPbp()`.
- `_smState.fecha` agregado al estado del modal y propagado desde `openPartidoModal(game)` y `showGameDetail(g, ...)`.
- `renderShotMap`: usa `SHOTS_STABLE_MAP.get(fecha + '|' + local + '|' + visit)`.
- `computeScoreDelta(gameId, stableKey)`: acepta `stableKey` opcional; prefiere `PBP_STABLE_MAP.get(stableKey)` sobre `PBP_MAP.get(gameId)`.

**Regla**: cada vez que se crucen datos entre CSVs (stats ↔ shots ↔ PBP), usar clave estable `fecha|local|visit` y NO `IdPartido`. Los mapas primarios (`SHOTS_MAP`, `PBP_MAP`) se mantienen por compatibilidad interna pero no deben usarse para lookups cross-CSV.

### Efecto secundario: cleanup de partidos excluidos
El script de exclusión documentado en "Partidos a excluir" también usaba `IdPartido` → no eliminaba nada. Si el workflow corrió varias veces antes del fix, los partidos excluidos (Copa Malvinas, Boca vs Instituto) pueden seguir en el CSV. Verificar con:
```bash
python3 -c "
import pandas as pd
df = pd.read_csv('docs/liga_nacional/liga_nacional.csv')
excl_dates = ['01/04/2026','02/04/2026','05/03/2026']
print(df[df['Fecha'].isin(excl_dates)][['Fecha','Equipo','Rival']].drop_duplicates())
"
```
Si aparecen filas, ejecutar el script de "Partidos a excluir" actualizado (que usa clave estable).

## Incidente: Supabase egress excedido — login desactivado (julio 2026)

### Síntoma
Todos los usuarios veían **"Credenciales incorrectas"** al intentar loguearse en `login.html`, sin importar si el email/contraseña eran correctos. El registro (`register.html`) fallaba de la misma forma.

### Causa raíz
El proyecto de Supabase (`repsndqhmyklxukffovf`) quedó **restringido por exceder la cuota de "Cached Egress"** del plan gratuito (5 GB). `curl` a cualquier endpoint del proyecto (auth, storage) devolvía HTTP 402:
```json
{"message":"Service for this project is restricted due to the following violations: exceed_cached_egress_quota. The project owner must upgrade their plan or remove spend caps to restore service."}
```
Con el proyecto restringido, **todo** falla (Auth incluido) — no es un problema específico de credenciales. `login.html` (`docs/login.html:427`) cae al mensaje genérico `'Credenciales incorrectas.'` porque el JSON de error de Supabase en este caso trae `message`, no `error_description`/`msg`/`error`, que es lo único que ese `catch` contempla. Por eso el síntoma visible engañaba.

**Qué generó el exceso de egress:** los 4 JS de liga (`liga_argentina.js`, `liga_nacional.js`, `liga_femenina.js`, `liga_proximo.js`) traen el CSV de PBP directamente desde Supabase Storage:
```js
const PBP_CSV = 'https://repsndqhmyklxukffovf.supabase.co/storage/v1/object/public/pbp/<liga>_pbp.csv';
```
y lo hacían con:
```js
const resp = await fetch(PBP_CSV + '?v=' + Date.now(), { cache: 'no-store' });
```
El `?v=' + Date.now()` cambia en cada milisegundo y `cache:'no-store'` desactiva el caché del navegador — cada apertura de las pestañas Quintetos/Tríos/Duplas/Conexiones (las 4 llaman `loadPbp()`) forzaba una descarga completa y fresca del CSV desde el origen, sin aprovechar nunca CDN ni caché de navegador. Con solo ~12 usuarios/mes ya se habían acumulado 6.1 GB contra el límite de 5 GB.

### Fix aplicado (código)
En los 4 archivos, se cambió la key de cache-busting de por-milisegundo a por-día, y se sacó `no-store` para permitir que el navegador honre el `Cache-Control` que mande Supabase:
```js
// Antes:
const resp = await fetch(PBP_CSV + '?v=' + Date.now(), { cache: 'no-store' });
// Después:
const resp = await fetch(PBP_CSV + '?v=' + new Date().toISOString().slice(0, 10));
```
**Pendiente (cuando el proyecto esté activo de nuevo):** resubir los CSVs del bucket `pbp` con `cacheControl: '86400'` explícito, para no depender del default de Supabase Storage.

### Auth guard desactivado (mientras dure la restricción)
Como el proyecto sigue restringido hasta que resetee el ciclo de facturación (o se haga upgrade), se desactivó el auth guard completo en los 4 JS de liga para que el sitio quede 100% navegable sin login, sin modal de 5 minutos y sin botón `#headerLogin` visible. El bloque completo (ver sección "Auth — login compartido entre ligas" para el comportamiento original) se reemplazó por:
```js
// ── Auth guard (desactivado — navegación libre sin login) ──────────────────────
(function() {
  const loginEl = document.getElementById('headerLogin');
  if (loginEl) loginEl.style.display = 'none';
})();
```
Esto se aplicó en `docs/liga_argentina/liga_argentina.js`, `docs/liga_nacional/liga_nacional.js`, `docs/liga_femenina/liga_femenina.js` y `docs/liga_proximo/liga_proximo.js`.


### Cómo reactivar el login
1. Confirmar en el dashboard de Supabase (Settings → Billing → Usage) que el proyecto ya no está restringido (o hacer upgrade a Pro si se necesita antes).
2. Restaurar el bloque de auth guard original en los 4 JS de liga (ver el bloque completo documentado en la sección "Auth — login compartido entre ligas" / historial de git antes de este commit).
3. Verificar que el fix de cache-busting del PBP (arriba) siga en pie — no revertirlo, es independiente del login y sigue siendo necesario para no volver a exceder la cuota.
4. Opcional pero recomendado: setear `cacheControl: '86400'` en los objetos del bucket `pbp` de Supabase Storage.

### Ciclo de facturación
Según el historial de facturas del proyecto, el ciclo renueva el **día 11 de cada mes**. El próximo reset estimado (a la fecha de este incidente, 31/07/2026) sería **11/08/2026** — confirmar la fecha exacta en el dashboard de Supabase, no asumir.

## Cache de CSVs servidos por Vercel (agosto 2026)

El fix de cache-busting aplicado al PBP en el incidente de Supabase (arriba) nunca se había extendido a los CSVs que sirve **Vercel** (no Supabase): `liga_*.csv`, `liga_*_shots.csv`, `players_dob.csv`, `fixture_upcoming.csv`. Estos fetches seguían con el mismo patrón agresivo:
```js
fetch(SHOTS_CSV + '?v=' + Date.now(), { cache: 'no-store' })   // shots: hasta 10MB por liga
```
Y `vercel.json` reforzaba esto a nivel de header, forzando `no-store` para **todos** los `.csv` sin excepción:
```json
{ "source": "/(.*)\\.csv", "headers": [{ "key": "Cache-Control", "value": "no-store" }] }
```
Resultado: cada carga de página, y cada apertura de las pestañas Tiro/Quintetos/Mercado, volvía a bajar el CSV completo sin ninguna posibilidad de caché (ni siquiera revalidación condicional vía ETag, que `no-store` también bloquea). No causó un incidente como el de Supabase porque el bandwidth de Vercel es más laxo, pero es el mismo patrón y escala mal a medida que los CSVs crecen temporada tras temporada.

**Fix aplicado**: mismo criterio que el de PBP/recaps, extendido a los 5 JS de liga (`liga_argentina.js`, `liga_nacional.js`, `liga_femenina.js`, `liga_proximo.js`, `argentina_formativas.js`) y a los 22 fetches de stats/shots/DOB/fixture/predicciones:
```js
// Antes:
fetch(CSV_PATH + '?v=' + Date.now(), { cache: 'no-store' })
// Después:
fetch(CSV_PATH + '?v=' + new Date().toISOString().slice(0, 10))
```
Y en `vercel.json`:
```json
{ "source": "/(.*)\\.csv", "headers": [{ "key": "Cache-Control", "value": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400" }] }
```
La app sigue invalidando el query param una vez por día (mismo comportamiento percibido por el usuario), pero ahora dentro de ese día el navegador y el edge de Vercel pueden servir el CSV desde caché en vez de re-transferirlo entero en cada tab switch.

**Regla al agregar un nuevo fetch de CSV**: nunca usar `cache:'no-store'` ni `Date.now()` como cache-buster — usar `new Date().toISOString().slice(0, 10)` (bust diario) y dejar que el header de `vercel.json` maneje el resto.

**Optimización de consumo de plan (noviembre 2026)** — objetivo explícito del usuario: no pagar más. `vercel.json` ahora tiene: `.js`/`.css` con `max-age=300, s-maxage=86400, stale-while-revalidate=86400` (antes `max-age=0, must-revalidate` → una revalidación por archivo por visita; Vercel purga el edge en cada deploy, el peor caso de staleness es ~5 min); imágenes (`jpg|jpeg|png|svg|webp|ico`, o sea logos) con `max-age=604800, s-maxage=2592000`; y **`/shared/fotos/*` con `max-age=31536000, immutable`** porque las fotos no cambian en la temporada. **Consecuencia de `immutable`**: si alguna foto *existente* se reemplaza, los navegadores que ya la tienen no la ven actualizada — hay que cambiarle el nombre al archivo o agregar `?v=` en la URL (un archivo nuevo, ej. un fichaje, no tiene problema). El `.html` sigue con `must-revalidate`. **Pendientes que no se pueden resolver desde el código**: el scraper pushea 2 veces por día y cada push dispara un deploy (el 24/11 hubo 8 commits → cuota de builds de Vercel); bajar a una corrida diaria sería el mayor ahorro restante, decisión de producto. Y subir los CSV de PBP al bucket de Supabase con `cacheControl: '86400'` (desde su dashboard). Tailwind por CDN es de un tercero (no consume el plan, solo velocidad de carga).


## Bugs en el shots CSV — documentados (junio 2026)

### Bug 1: `Equipo` y `Equipo_local` NaN para tiros del equipo local

**Síntoma**: en `liga_nacional_shots.csv`, el 50% de los tiros (`Local=True`) tenían `Equipo=NaN` y todas las filas tenían `Equipo_local=NaN`.

**Causa**: el scraper original almacenaba correctamente `Equipo_visitante` pero fallaba al escribir el nombre del equipo local en `Equipo` y `Equipo_local`.

**Impacto en el dashboard**:
- `j-tiro`: `SHOTS_BY_PLAYER` se construye con `s['Equipo']||s['Dorsal']` — los tiros locales con `Equipo=NaN` no aparecían en el mapa de ningún jugador local.
- `t-tiro`: filtra por `s['Equipo'] === teamName` — el equipo local nunca mostraba sus tiros.

**Fix**: reconstruir `Equipo_local` y `Equipo` desde el stats CSV via lookup `(Fecha, Equipo_visitante) → Equipo_local`:
```bash
python3 << 'EOF'
import pandas as pd
shots = pd.read_csv('docs/liga_nacional/liga_nacional_shots.csv')
stats = pd.read_csv('docs/liga_nacional/liga_nacional.csv')
visit_rows = stats[(stats['Nombre completo']=='TOTALES') & (stats['Condicion equipos']=='VISITANTE')]
lookup = {(r['Fecha'], r['Equipo']): r['Rival'] for _, r in visit_rows.iterrows()}
shots['Equipo_local'] = shots.apply(lambda r: lookup.get((r['Fecha'], r['Equipo_visitante']), float('nan')), axis=1)
shots.loc[shots['Local']==True, 'Equipo'] = shots.loc[shots['Local']==True, 'Equipo_local']
shots.to_csv('docs/liga_nacional/liga_nacional_shots.csv', index=False, encoding='utf-8-sig')
print(f'Equipo NaN: {shots["Equipo"].isna().sum()}  (esperado: 0)')
EOF
```

**El scraper nuevo (`shot_map_scraper_nacional.py` post-fix) ya escribe estos campos correctamente** — el bug solo existe en datos históricos.

---

### Bug 2: filas LOCAL TOTALES faltantes después de la deduplicación

**Síntoma**: ciertos partidos en el stats CSV tenían filas de jugadores locales pero sin la fila `TOTALES` del equipo local. El dashboard usa `TOTALES` para `calcOPP_PTS` y el gamelog — sin ella, el partido puede computarse incorrectamente.

**Causa**: la dedup masiva (de 86k → 10k filas) usó `keep='last'`. En algunos partidos (en particular playoffs y semis), la fila LOCAL TOTALES tenía un `IdPartido` diferente al resto de las filas del mismo partido (distintas sesiones de scrape con IDs dinámicos), y fue eliminada.

**Detección**: contar TOTALES LOCAL vs VISITANTE — deben ser iguales:
```bash
python3 -c "
import pandas as pd
df = pd.read_csv('docs/liga_nacional/liga_nacional.csv')
t = df[df['Nombre completo']=='TOTALES']
print('LOCAL:', len(t[t['Condicion equipos']=='LOCAL']))
print('VISIT:', len(t[t['Condicion equipos']=='VISITANTE']))
"
```

**Fix**: computar los TOTALES faltantes sumando las filas de jugadores locales:
```bash
python3 << 'EOF'
import pandas as pd, numpy as np
stats = pd.read_csv('docs/liga_nacional/liga_nacional.csv')
totales = stats[stats['Nombre completo']=='TOTALES']
local_keys = set(totales[totales['Condicion equipos']=='LOCAL'].apply(lambda r: f"{r['Fecha']}|{r['Equipo']}|{r['Rival']}", axis=1))
visit_keys = set(totales[totales['Condicion equipos']=='VISITANTE'].apply(lambda r: f"{r['Fecha']}|{r['Rival']}|{r['Equipo']}", axis=1))
missing = visit_keys - local_keys
print(f'Partidos con LOCAL TOTALES faltante: {len(missing)}')
for k in sorted(missing): print(f'  {k}')
EOF
```

Si hay faltantes, calcularlos a mano (sumar columnas numéricas de los jugadores locales) e insertarlos antes de volver a commitear.

---

## Integridad de datos

Antes de dar por bueno cualquier torneo nuevo o después de un scrape `--full`, correr los checks definidos en **`Skill.md`** (raíz del repo):

| Check | Qué verifica | Cuándo correr |
|---|---|---|
| Check 1 | Tiros de campo y libres: shots CSV vs box score | Al agregar torneo o después de `--full` |
| Check 2 | Asistencias: PBP vs box score (requiere PBP local) | Ídem, solo si PBP está disponible localmente |
| Check 3 | Resumen una línea por liga (todas las ligas a la vez) | Periódicamente o al cierre de cada fase |
| Check 4 | `j-tiro` suma = `t-tiro` total liga (tiros sin dorsal = 0) | Al agregar torneo o ante inconsistencias visuales |
| Check 5 | TOTALES LOCAL == TOTALES VISITANTE en stats CSV | Después de deduplicar o limpiar el CSV |

**Umbrales**: ✓ ≥99% · ~ 90–98% · ✗ <90%. Si hay gap, correr el scraper de shots con `--full`.

**Check 5 rápido**:
```bash
python3 -c "
import pandas as pd
df = pd.read_csv('docs/liga_nacional/liga_nacional.csv')
t = df[df['Nombre completo']=='TOTALES']
l, v = len(t[t['Condicion equipos']=='LOCAL']), len(t[t['Condicion equipos']=='VISITANTE'])
print(f'LOCAL={l} VISITANTE={v}', '✓' if l==v else '✗ DESBALANCEADO')
"
```

Los scripts listos para copiar-pegar están en `Skill.md`. Correr siempre desde la raíz del repo (`liga_argentina/`).

## Mercado de Pases — Liga Argentina y Liga Nacional (tab "Mercado")

Tab presente en Liga Argentina y Liga Nacional (primer botón del `.main-tabs`, sección `mercado`; no existe en Femenina ni Desarrollo — Pick and Roll no las trackea). Re-empaqueta el feed en vivo de pickandroll.com.ar con el mismo lenguaje visual del dashboard: KPIs, sidebar de clubes con % de plantel armado, y un tablero por club con las 5 posiciones (titulares confirmados / vacantes).

Documentación técnica completa (fuente de datos, esquema de `mercado.json`, mapeo de clubes, arquitectura del frontend, limitaciones conocidas): **`docs/liga_argentina/CLAUDE_MERCADO.md`** (cubre ambas ligas). Ese mismo archivo documenta también el **chat de IA** del tab (agosto 2026) — pregunta libre sobre altas/bajas/vacantes, solo para usuarios logueados.

Se actualiza automáticamente **4 veces al día** vía `.github/workflows/mercado.yml` (10:00, 13:00, 17:00 y 21:00 ART) — workflow independiente del scraper diario de stats (`scraper.yml`), para no bloquearlo si pickandroll cambia de estructura.

```bash
# Actualizar Mercado de Pases en vivo — Liga Argentina
python3 scraper/mercado_scraper.py

# Actualizar Mercado de Pases en vivo — Liga Nacional
python3 scraper/mercado_scraper_nacional.py
```

## Backend serverless (`api/`) — Vercel Functions

`vercel.json` tiene `rewrites: [{ source: "/api/:path*", destination: "/api/index" }]` — todo
request a `/api/*` entra a la función única **`api/index.js`** (Node.js, no Python), que rutea
a mano según `req.url`. Lógica pesada separada en `api/lib/*.js` (requerida desde `index.js`),
no todo apilado en el mismo archivo.

**Endpoints actuales**:
| Ruta | Qué hace | Auth |
|---|---|---|
| `POST /api/placas/generate` | Dispara el workflow `placas.yml` de GitHub Actions (genera placas de fichajes) | Admin (chequeo comentado temporalmente, ver comentario en el código — Supabase restringido) |
| `POST /api/mercado/chat` | Chat de IA del tab Mercado (ver `docs/liga_argentina/CLAUDE_MERCADO.md`) | Cualquier usuario logueado |

**Auth compartida** (`api/lib/auth.js`, función `getAuthedEmail(req)`): lee el header
`Authorization: Bearer <token>` y devuelve el email si es válido, `null` si no. Soporta dos
formatos de token:
1. JWT real de Supabase — se valida pegándole a `${SUPABASE_URL}/auth/v1/user`.
2. Token "bypass" temporal (`bypass.<base64 json>.bypass`) que emite `login.html` para las 3
   cuentas admin mientras Supabase sigue restringido (ver "Incidente: Supabase egress
   excedido") — se decodifica y valida el `exp` sin pegarle a Supabase.

**Env vars requeridas** (Vercel → Project Settings → Environment Variables, marcar Production +
Preview + Development):
- `SUPABASE_URL`, `SUPABASE_ANON_KEY` — mismas que usa `login.html`.
- `ADMIN_EMAILS` — emails admin separados por coma (para `/api/placas/generate`).
- `GH_PLACAS_TOKEN` — GitHub PAT fine-grained, permiso "Actions: Read and write" sobre este repo.
- `ANTHROPIC_API_KEY` — key de console.anthropic.com, para `/api/mercado/chat`. Vive solo en Vercel
  (el secret homónimo de GitHub Actions quedó sin uso al eliminar el recap automático, octubre 2026).

## Recap automático — ELIMINADO (octubre 2026)

Existió entre agosto y septiembre 2026 una pestaña "Recap" en el modal de partido (Liga Argentina y Liga Nacional) con crónicas generadas por Claude Haiku desde `scraper/recap_generator.py`. Se eliminó por completo el 01/10/2026 (script, `recaps.json`, steps de `scraper.yml`, tab del frontend) y el secret `ANTHROPIC_API_KEY` de GitHub Actions dejó de usarse (se puede borrar). No reintroducir sin acordarlo antes.

**Nota de estructura**: al escribir el recap automático se confirmó que el repo real difiere del árbol documentado en "Estructura" más arriba — el git root es `/Users/ramiellero/liga_argentina` directamente (no un monorepo padre), los scrapers viven en `scraper/` (minúscula) y **Liga Argentina también vive en su propia subcarpeta `docs/liga_argentina/`** (con `docs/index.html` como stub de redirect a `/liga_argentina/`), igual que las otras 3 ligas. Si algo en "Estructura" no coincide con lo que ves en el filesystem, confiá en el filesystem.

## Comandos útiles
```bash
# Actualizar stats de jugadores — Liga Argentina
python Scraper/data_scraper.py

# Actualizar stats de jugadores — Liga Nacional
python Scraper/data_scraper_nacional.py

# Actualizar stats de jugadores — Liga Femenina
python Scraper/data_scraper_femenina.py

# Actualizar mapa de tiros (sólo nuevos partidos) — Liga Argentina
python Scraper/shot_map_scraper.py

# Forzar re-scrape completo de tiros — Liga Argentina
python Scraper/shot_map_scraper.py --full

# Actualizar mapa de tiros (sólo nuevos partidos) — Liga Nacional
python Scraper/shot_map_scraper_nacional.py

# Forzar re-scrape completo de tiros — Liga Nacional
python Scraper/shot_map_scraper_nacional.py --full

# Actualizar mapa de tiros (sólo nuevos partidos) — Liga Femenina
python Scraper/shot_map_scraper_femenina.py

# Forzar re-scrape completo de tiros — Liga Femenina
python Scraper/shot_map_scraper_femenina.py --full

# Actualizar jugada a jugada (sólo partidos nuevos) — Liga Argentina
python Scraper/pbp_scraper.py

# Forzar re-scrape completo de jugada a jugada — Liga Argentina
python Scraper/pbp_scraper.py --full

# Actualizar jugada a jugada (sólo partidos nuevos) — Liga Nacional
python Scraper/pbp_scraper_nacional.py

# Forzar re-scrape completo de jugada a jugada — Liga Nacional
python Scraper/pbp_scraper_nacional.py --full

# Actualizar jugada a jugada (sólo partidos nuevos) — Liga Femenina
python Scraper/pbp_scraper_femenina.py

# Forzar re-scrape completo de jugada a jugada — Liga Femenina
python Scraper/pbp_scraper_femenina.py --full

# Actualizar stats de jugadores — Liga de Desarrollo
python Scraper/data_scraper_proximo.py

# Actualizar mapa de tiros (sólo nuevos partidos) — Liga de Desarrollo
python Scraper/shot_map_scraper_proximo.py

# Forzar re-scrape completo de tiros — Liga de Desarrollo
python Scraper/shot_map_scraper_proximo.py --full

# Actualizar jugada a jugada (sólo partidos nuevos) — Liga de Desarrollo
python Scraper/pbp_scraper_proximo.py

# Forzar re-scrape completo de jugada a jugada — Liga de Desarrollo
python Scraper/pbp_scraper_proximo.py --full

# Actualizar Mercado de Pases en vivo — Liga Argentina (tab "Mercado")
python3 scraper/mercado_scraper.py

# Actualizar Mercado de Pases en vivo — Liga Nacional (tab "Mercado")
python3 scraper/mercado_scraper_nacional.py
```
## Skill routing

When the user's request matches an available skill, invoke it via the Skill tool. When in doubt, invoke the skill.

Key routing rules:
- Product ideas/brainstorming → invoke /office-hours
- Strategy/scope → invoke /plan-ceo-review
- Architecture → invoke /plan-eng-review
- Design system/plan review → invoke /design-consultation or /plan-design-review
- Full review pipeline → invoke /autoplan
- Bugs/errors → invoke /investigate
- QA/testing site behavior → invoke /qa or /qa-only
- Code review/diff check → invoke /review
- Visual polish → invoke /design-review
- Ship/deploy/PR → invoke /ship or /land-and-deploy
- Save progress → invoke /context-save
- Resume context → invoke /context-restore
- Author a backlog-ready spec/issue → invoke /spec
