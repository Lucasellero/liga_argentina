// ── Avanzadas (Jugadores > Avanzadas y Equipos > Avanzadas) ─────────────────
// Lee advanced.json, generado por scraper/advanced_stats.py desde el jugada a jugada.
// Vistas de jugadores: % de canastas asistidas, últimos segundos, transición, on-off.
// Vistas de equipos:   % de canastas asistidas, últimos segundos, transición,
//                      dúos / quintetos (net rating) y dúos según la edad.
// Posesiones con la fórmula del sitio: FGA + 0.44·FTA − OREB + TOV.
// Se carga después de clutch.js (reusa _cEsc, _cDec, _cSigned) y necesita SEASON_DIR;
// opcionales: canonTeam, DOB_MAP/lookupDob/calcAge (edad de los dúos), CONF_NORTE/CONF_SUR.

let ADV_DATA = null;      // null = sin cargar, false = no disponible
let _advPromise = null;

const ADV_ZERO_KEYS = ['t2c', 't3c', 't2i', 't3i', 'a2', 'a3',
  'u5_a', 'u5_m', 'u5_3a', 'u5_3m', 'u10_a', 'u10_m', 'u10_3a', 'u10_3m',
  'tr_fga', 'tr_fta', 'tr_pts', 'tr_oreb', 'tr_to', 'hc_fga', 'hc_fta', 'hc_pts', 'hc_oreb', 'hc_to'];
const ADV_SEG_KEYS = ['secs', 'pf', 'pa', 'fga', 'fta', 'oreb', 'to', 'dfga', 'dfta', 'doreb', 'dto'];

const _advPoss = (fga, fta, oreb, to) => fga + 0.44 * fta - oreb + to;
const _advPct = (n, d) => d > 0 ? n / d * 100 : null;
const _advRatio = (n, d) => d > 0 ? n / d : null;

// Rating ofensivo / defensivo / net a partir de un objeto con claves de tramo (con prefijo)
function _advRatings(o, p) {
  const off = _advPoss(o[p + 'fga'], o[p + 'fta'], o[p + 'oreb'], o[p + 'to']);
  const def = _advPoss(o[p + 'dfga'], o[p + 'dfta'], o[p + 'doreb'], o[p + 'dto']);
  const ortg = off > 0 ? o[p + 'pf'] / off * 100 : null;
  const drtg = def > 0 ? o[p + 'pa'] / def * 100 : null;
  return { ortg, drtg, net: ortg != null && drtg != null ? ortg - drtg : null };
}

function loadAdvanced() {
  if (!_advPromise) {
    _advPromise = fetch(SEASON_DIR + 'advanced.json?v=' + new Date().toISOString().slice(0, 10))
      .then(r => {
        if (r.status === 404) return null;
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(data => {
        if (!data) { ADV_DATA = false; return; }
        const canon = typeof canonTeam === 'function' ? canonTeam : n => n;
        data.jugadores.forEach(p => { p.equipo = canon(p.equipo); });
        data.equipos.forEach(t => { t.equipo = canon(t.equipo); });
        data.duos.forEach(d => { d.equipo = canon(d.equipo); });
        data.quintetos.forEach(d => { d.equipo = canon(d.equipo); });
        const fill = r => {
          ADV_ZERO_KEYS.forEach(k => { r[k] = r[k] || 0; r['opp_' + k] = r['opp_' + k] || 0; });
        };
        const teamByName = new Map(data.equipos.map(t => [t.equipo, t]));
        data.equipos.forEach(t => { fill(t); advDeriveTeam(t); });
        data.jugadores.forEach(p => { fill(p); advDerivePlayer(p, teamByName.get(p.equipo)); });
        const seg = r => {
          r.min = r.secs / 60;
          Object.assign(r, _advRatings(r, ''));
        };
        data.duos.forEach(seg);
        data.quintetos.forEach(seg);
        ADV_DATA = data;
      })
      .catch(err => { _advPromise = null; throw err; });
  }
  return _advPromise;
}

// Campos comunes a jugadores y equipos (prefijo '' propio, 'opp_' del rival en equipos)
function advDeriveCommon(r, p) {
  const g = k => r[p + k];
  r[p + 'tcc'] = g('t2c') + g('t3c');
  r[p + 'astN'] = g('a2') + g('a3');
  r[p + 'pAst'] = _advPct(r[p + 'astN'], r[p + 'tcc']);
  r[p + 'pAst2'] = _advPct(g('a2'), g('t2c'));
  r[p + 'pAst3'] = _advPct(g('a3'), g('t3c'));
  r[p + 'trPoss'] = _advPoss(g('tr_fga'), g('tr_fta'), g('tr_oreb'), g('tr_to'));
  r[p + 'hcPoss'] = _advPoss(g('hc_fga'), g('hc_fta'), g('hc_oreb'), g('hc_to'));
  r[p + 'poss'] = r[p + 'trPoss'] + r[p + 'hcPoss'];
  r[p + 'trFreq'] = _advPct(r[p + 'trPoss'], r[p + 'poss']);
  r[p + 'pppTr'] = _advRatio(g('tr_pts'), r[p + 'trPoss']);
  r[p + 'pppHc'] = _advRatio(g('hc_pts'), r[p + 'hcPoss']);
}

function advDerivePlayer(p, team) {
  advDeriveCommon(p, '');
  p.minOn = (p.on_secs || 0) / 60;
  const on = {}, off = {};
  ADV_SEG_KEYS.forEach(k => {
    on[k] = p['on_' + k] || 0;
    off[k] = team ? (team['tot_' + k] || 0) - on[k] : 0;
  });
  p.minOff = off.secs / 60;
  const ron = _advRatings(on, ''), roff = _advRatings(off, '');
  p.ortgOn = ron.ortg; p.drtgOn = ron.drtg; p.netOn = ron.net;
  p.ortgOff = roff.ortg; p.drtgOff = roff.drtg; p.netOff = roff.net;
  const dif = (a, b) => a != null && b != null ? a - b : null;
  p.netDiff = dif(p.netOn, p.netOff);
  p.offDiff = dif(p.ortgOn, p.ortgOff);
  p.defDiff = dif(p.drtgOff, p.drtgOn);   // positivo = el equipo defiende mejor con él
}

function advDeriveTeam(t) {
  advDeriveCommon(t, '');
  advDeriveCommon(t, 'opp_');
}

// ── Formato ─────────────────────────────────────────────────────────────────
const _aP = v => v == null ? '—' : v.toFixed(1) + '%';
const _aD = (v, d = 1) => v == null ? '—' : v.toFixed(d);
const _aS = (v, d = 1) => _cSigned(v, d);

// Ventana de los últimos segundos activa (5 o 10)
const advState = {
  j: { view: 'ast', sort: null, dir: 'desc', conf: 'all', win: 10, mode: 'duos', params: {}, q: '', team: '' },
  t: { view: 'ast', sort: null, dir: 'desc', conf: 'all', win: 10, mode: 'duos', params: {}, q: '', team: '' },
};

const _aw = kind => 'u' + advState[kind].win + '_';
const _aWin = (r, p, kind) => {
  const w = _aw(kind), g = k => r[p + w + k];
  return { a: g('a'), m: g('m'), a3: g('3a'), m3: g('3m') };
};

function _avCol(key, label, tip, html, extra = {}) {
  return { key, label, tip, html, ...extra };
}
const _avText = (key, label, tip, html, search) => ({ key, label, tip, html, text: true, sort: r => String(search ? search(r) : r[key]) });

const _avPlayerCol = _avText('nombre', 'Jugador', 'Nombre del jugador',
  r => `<span class="p-name-cell">${playerAvatarHtml(r.nombre, r.equipo, 26)}${_cEsc(r.nombre)}</span>`);
const _avTeamHtml = eq => `<span style="display:flex;align-items:center;gap:5px">${teamLogoHtml(eq)}<span class="team-name-link" data-team="${_cEsc(eq)}">${_cEsc(eq)}</span></span>`;
const _avTeamCol = _avText('equipo', 'Equipo', 'Equipo', r => _avTeamHtml(r.equipo));

// Etiquetas del mínimo y opciones. field(r, kind) = valor que se compara con el mínimo.
const ADV_VIEWS = {
  j: [
    { id: 'ast', label: '% asistidas',
      note: 'Porcentaje de las canastas convertidas por el jugador que llevaron asistencia. Se vincula cada asistencia con la canasta anterior del mismo equipo (hasta 10 s en el reloj). Mide solo canastas convertidas, no catch-and-shoot. Los % de dobles y triples solo ordenan con 15 o más canastas de ese tipo.',
      params: [{ id: 'min', label: 'Mínimo de canastas', opts: [10, 25, 50, 100, 150], field: r => r.tcc, suffix: ' canastas' }],
      defaultSort: 'pAst3',
      cols: () => [_avPlayerCol, _avTeamCol,
        _avCol('pj', 'PJ', 'Partidos jugados', r => r.pj),
        _avCol('tcc', 'Canastas', 'Canastas convertidas (dobles + triples)', r => r.tcc),
        _avCol('astN', 'Asistidas', 'Canastas convertidas con asistencia', r => r.astN),
        _avCol('pAst', '% asist.', '% de canastas convertidas que fueron asistidas', r => `<strong>${_aP(r.pAst)}</strong>`),
        _avCol('a2', '2P asist.', 'Dobles convertidos con asistencia / dobles convertidos', r => `${r.a2}/${r.t2c}`),
        _avCol('pAst2', '% 2P', '% de dobles convertidos que fueron asistidos', r => _aP(r.pAst2), { minAtt: 15, att: 't2c' }),
        _avCol('a3', '3P asist.', 'Triples convertidos con asistencia / triples convertidos', r => `${r.a3}/${r.t3c}`),
        _avCol('pAst3', '% 3P', '% de triples convertidos que fueron asistidos', r => `<strong>${_aP(r.pAst3)}</strong>`, { minAtt: 15, att: 't3c' })] },
    { id: 'ult', label: 'Últimos segundos', win: true,
      note: 'Tiros de campo en los últimos 5 o 10 segundos de cada cuarto (y de las prórrogas), según el reloj de juego. Hay poco volumen — unos 2 tiros por partido entre los dos equipos en los últimos 5 segundos — así que se muestra como líderes de la temporada.',
      params: [{ id: 'min', label: 'Mínimo de intentos', opts: [1, 2, 3, 5, 8, 10], field: (r, k) => _aWin(r, '', k).a, suffix: ' intentos' }],
      defaultSort: 'm',
      cols: k => [_avPlayerCol, _avTeamCol,
        _avCol('pj', 'PJ', 'Partidos jugados', r => r.pj),
        _avCol('a', 'Intentos', 'Tiros de campo intentados', r => _aWin(r, '', k).a, { sort: r => _aWin(r, '', k).a }),
        _avCol('m', 'Convertidos', 'Tiros de campo convertidos', r => `<strong>${_aWin(r, '', k).m}</strong>`, { sort: r => _aWin(r, '', k).m }),
        _avCol('pct', 'TC%', '% de tiros de campo. Al ordenar, solo cuentan 3 o más intentos', r => _aP(_advPct(_aWin(r, '', k).m, _aWin(r, '', k).a)),
          { sort: r => _advPct(_aWin(r, '', k).m, _aWin(r, '', k).a), minAtt: 3, att: r => _aWin(r, '', k).a }),
        _avCol('a3', '3P', 'Triples convertidos / intentados', r => `${_aWin(r, '', k).m3}/${_aWin(r, '', k).a3}`, { sort: r => _aWin(r, '', k).m3 }),
        _avCol('pj2', 'Int./PJ', 'Intentos por partido jugado', r => _aD(_advRatio(_aWin(r, '', k).a, r.pj), 2), { sort: r => _advRatio(_aWin(r, '', k).a, r.pj) })] },
    { id: 'trans', label: 'Transición',
      note: 'Transición: tiro, ida a la línea o pérdida hasta 8 segundos después de un recupero o rebote defensivo propio, en el mismo período y sin cambio de posesión en el medio. El resto es media cancha. Posesiones = FGA + 0,44·FTA − OREB + TOV del jugador. PPP = puntos por posesión.',
      params: [{ id: 'min', label: 'Mínimo de posesiones', opts: [50, 100, 200, 300, 500], field: r => r.poss, suffix: ' posesiones' }],
      defaultSort: 'trFreq',
      cols: () => [_avPlayerCol, _avTeamCol,
        _avCol('pj', 'PJ', 'Partidos jugados', r => r.pj),
        _avCol('poss', 'Pos.', 'Posesiones usadas (FGA + 0,44·FTA − OREB + TOV)', r => Math.round(r.poss)),
        _avCol('trPoss', 'Pos. trans.', 'Posesiones en transición', r => Math.round(r.trPoss)),
        _avCol('trFreq', '% trans.', '% de sus posesiones que fueron en transición', r => `<strong>${_aP(r.trFreq)}</strong>`),
        _avCol('pppTr', 'PPP trans.', 'Puntos por posesión en transición', r => _aD(r.pppTr, 2), { minAtt: 20, att: 'trPoss' }),
        _avCol('pppHc', 'PPP media', 'Puntos por posesión en media cancha', r => _aD(r.pppHc, 2), { minAtt: 20, att: 'hcPoss' }),
        _avCol('tr_pts', 'Pts trans.', 'Puntos en transición', r => r.tr_pts),
        _avCol('hc_pts', 'Pts media', 'Puntos en media cancha', r => r.hc_pts)] },
    { id: 'onoff', label: 'On-off',
      note: 'Rendimiento del equipo con el jugador en cancha contra el jugador en el banco, en puntos por 100 posesiones. "Dif. defensa" es positiva cuando el equipo recibe menos puntos con él en cancha. El banco incluye todos los partidos del equipo, también los que el jugador no estaba en el plantel.',
      params: [
        { id: 'min', label: 'Mín. en cancha', opts: [50, 100, 200, 300, 500, 800], field: r => r.minOn, suffix: ' min' },
        { id: 'min2', label: 'Mín. en el banco', opts: [25, 50, 100, 200, 300], field: r => r.minOff, suffix: ' min' }],
      defaultSort: 'netDiff',
      cols: () => [_avPlayerCol, _avTeamCol,
        _avCol('pj', 'PJ', 'Partidos jugados', r => r.pj),
        _avCol('minOn', 'Min on', 'Minutos en cancha', r => Math.round(r.minOn)),
        _avCol('minOff', 'Min off', 'Minutos del equipo con el jugador en el banco', r => Math.round(r.minOff)),
        _avCol('netOn', 'Net on', 'Net rating del equipo con el jugador en cancha', r => _aS(r.netOn)),
        _avCol('netOff', 'Net off', 'Net rating del equipo con el jugador en el banco', r => _aS(r.netOff)),
        _avCol('netDiff', 'On − off', 'Net on − net off: cuánto mejora el equipo con él en cancha', r => `<strong>${_aS(r.netDiff)}</strong>`),
        _avCol('ortgOn', 'Ataque on', 'Puntos por 100 posesiones con él en cancha', r => _aD(r.ortgOn)),
        _avCol('ortgOff', 'Ataque off', 'Puntos por 100 posesiones con él en el banco', r => _aD(r.ortgOff)),
        _avCol('offDiff', 'Dif. ataque', 'Ataque on − ataque off', r => _aS(r.offDiff)),
        _avCol('drtgOn', 'Defensa on', 'Puntos recibidos por 100 posesiones con él en cancha (menor = mejor)', r => _aD(r.drtgOn), { asc: true }),
        _avCol('drtgOff', 'Defensa off', 'Puntos recibidos por 100 posesiones con él en el banco', r => _aD(r.drtgOff), { asc: true }),
        _avCol('defDiff', 'Dif. defensa', 'Defensa off − defensa on: positivo = defiende mejor con él', r => _aS(r.defDiff))] },
  ],
  t: [
    { id: 'ast', label: '% asistidas',
      note: 'Porcentaje de las canastas convertidas que llevaron asistencia, del equipo y de sus rivales (lo que permite). Se vincula cada asistencia con la canasta anterior del mismo equipo (hasta 10 s en el reloj).',
      params: [], defaultSort: 'pAst3',
      cols: () => [_avTeamCol,
        _avCol('pj', 'PJ', 'Partidos jugados', r => r.pj),
        _avCol('tcc', 'Canastas', 'Canastas convertidas', r => r.tcc),
        _avCol('pAst', '% asist.', '% de canastas del equipo con asistencia', r => `<strong>${_aP(r.pAst)}</strong>`),
        _avCol('pAst2', '% 2P', '% de dobles asistidos', r => _aP(r.pAst2)),
        _avCol('pAst3', '% 3P', '% de triples asistidos', r => `<strong>${_aP(r.pAst3)}</strong>`),
        _avCol('opp_pAst', '% asist. rival', '% de canastas de los rivales con asistencia', r => _aP(r.opp_pAst)),
        _avCol('opp_pAst2', '% 2P rival', '% de dobles asistidos de los rivales', r => _aP(r.opp_pAst2)),
        _avCol('opp_pAst3', '% 3P rival', '% de triples asistidos de los rivales', r => _aP(r.opp_pAst3))] },
    { id: 'ult', label: 'Últimos segundos', win: true,
      note: 'Tiros de campo en los últimos 5 o 10 segundos de cada cuarto (y de las prórrogas), del equipo y de sus rivales.',
      params: [], defaultSort: 'm',
      cols: k => [_avTeamCol,
        _avCol('pj', 'PJ', 'Partidos jugados', r => r.pj),
        _avCol('a', 'Intentos', 'Tiros de campo intentados', r => _aWin(r, '', k).a, { sort: r => _aWin(r, '', k).a }),
        _avCol('m', 'Convertidos', 'Tiros de campo convertidos', r => `<strong>${_aWin(r, '', k).m}</strong>`, { sort: r => _aWin(r, '', k).m }),
        _avCol('pct', 'TC%', '% de tiros de campo', r => _aP(_advPct(_aWin(r, '', k).m, _aWin(r, '', k).a)), { sort: r => _advPct(_aWin(r, '', k).m, _aWin(r, '', k).a) }),
        _avCol('a3', '3P', 'Triples convertidos / intentados', r => `${_aWin(r, '', k).m3}/${_aWin(r, '', k).a3}`, { sort: r => _aWin(r, '', k).m3 }),
        _avCol('oa', 'Int. rival', 'Intentos de los rivales', r => _aWin(r, 'opp_', k).a, { sort: r => _aWin(r, 'opp_', k).a }),
        _avCol('om', 'Conv. rival', 'Convertidos de los rivales (menor = mejor)', r => _aWin(r, 'opp_', k).m, { sort: r => _aWin(r, 'opp_', k).m, asc: true }),
        _avCol('opct', 'TC% rival', '% de tiros de campo de los rivales (menor = mejor)', r => _aP(_advPct(_aWin(r, 'opp_', k).m, _aWin(r, 'opp_', k).a)),
          { sort: r => _advPct(_aWin(r, 'opp_', k).m, _aWin(r, 'opp_', k).a), asc: true })] },
    { id: 'trans', label: 'Transición',
      note: 'Transición: tiro, ida a la línea o pérdida hasta 8 segundos después de un recupero o rebote defensivo propio, en el mismo período y sin cambio de posesión en el medio. El resto es media cancha. PPP = puntos por posesión (FGA + 0,44·FTA − OREB + TOV). "Rival" es lo que el equipo permite.',
      params: [], defaultSort: 'trFreq',
      cols: () => [_avTeamCol,
        _avCol('pj', 'PJ', 'Partidos jugados', r => r.pj),
        _avCol('trFreq', '% trans.', '% de las posesiones del equipo que fueron en transición', r => `<strong>${_aP(r.trFreq)}</strong>`),
        _avCol('pppTr', 'PPP trans.', 'Puntos por posesión en transición', r => `<strong>${_aD(r.pppTr, 2)}</strong>`),
        _avCol('pppHc', 'PPP media', 'Puntos por posesión en media cancha', r => _aD(r.pppHc, 2)),
        _avCol('trPG', 'Trans./PJ', 'Posesiones en transición por partido', r => _aD(_advRatio(r.trPoss, r.pj))),
        _avCol('opp_trFreq', '% trans. rival', '% de las posesiones de los rivales que fueron en transición (menor = mejor)', r => _aP(r.opp_trFreq), { asc: true }),
        _avCol('opp_pppTr', 'PPP trans. rival', 'Puntos por posesión que permite en transición (menor = mejor)', r => _aD(r.opp_pppTr, 2), { asc: true }),
        _avCol('opp_pppHc', 'PPP media rival', 'Puntos por posesión que permite en media cancha (menor = mejor)', r => _aD(r.opp_pppHc, 2), { asc: true })] },
    { id: 'duos', label: 'Dúos y quintetos', modes: true,
      note: 'Net rating por 100 posesiones con los jugadores juntos en cancha (FGA + 0,44·FTA − OREB + TOV). Con pocos minutos el net rating es muy volátil: usá el mínimo de minutos juntos.',
      params: [{ id: 'min', label: 'Mín. minutos juntos', opts: [10, 20, 30, 50, 100, 200], field: r => r.min, suffix: ' min' }],
      defaultSort: 'net', cols: null },
    { id: 'edad', label: 'Dúos y edad', modes: false, edad: true,
      note: 'Edad sumada de cada dúo (edades actuales, según players_dob.csv) cruzada con su net rating juntos. Solo entran dúos con las dos fechas de nacimiento cargadas.',
      params: [{ id: 'min', label: 'Mín. minutos juntos', opts: [10, 20, 30, 50, 100, 200], field: r => r.min, suffix: ' min' }],
      defaultSort: 'net', cols: null },
  ],
};

const _avShort = n => n.split(',')[0];   // "APELLIDO, I." → "APELLIDO"
const _avNames = r => r.jugadores ? r.jugadores.map(_avShort).join(' · ') : `${_avShort(r.a)} · ${_avShort(r.b)}`;

function _avSegCols(label) {
  return [
    _avText('lineup', label, label, r => `<span class="av-names">${_cEsc(_avNames(r))}</span>`, r => _avNames(r)),
    _avTeamCol,
    _avCol('min', 'Min', 'Minutos juntos en cancha', r => _aD(r.min)),
    _avCol('pf', 'PF', 'Puntos a favor con ellos en cancha', r => r.pf),
    _avCol('pa', 'PC', 'Puntos en contra con ellos en cancha', r => r.pa, { asc: true }),
    _avCol('ortg', 'OffRtg', 'Puntos a favor por 100 posesiones', r => _aD(r.ortg)),
    _avCol('drtg', 'DefRtg', 'Puntos en contra por 100 posesiones (menor = mejor)', r => _aD(r.drtg), { asc: true }),
    _avCol('net', 'Net', 'OffRtg − DefRtg', r => `<strong>${_aS(r.net)}</strong>`),
  ];
}

// ── Edad de los dúos ────────────────────────────────────────────────────────
function _advAge(name, team) {
  if (typeof DOB_MAP === 'undefined' || typeof calcAge !== 'function') return null;
  const dob = typeof lookupDob === 'function' ? lookupDob(DOB_MAP, name, team) : DOB_MAP[name];
  return dob ? calcAge(dob) : null;
}
let _advAgeCache = null;
function advDuosWithAge() {
  if (_advAgeCache) return _advAgeCache;
  const out = [];
  let missing = 0;
  ADV_DATA.duos.forEach(d => {
    const ea = _advAge(d.a, d.equipo), eb = _advAge(d.b, d.equipo);
    if (ea == null || eb == null) { missing++; return; }
    out.push({ ...d, ageA: ea, ageB: eb, ageSum: ea + eb });
  });
  _advAgeCache = { rows: out, missing };
  return _advAgeCache;
}

const ADV_AGE_COLS = [
  _avText('lineup', 'Dúo', 'Jugadores del dúo', r => `<span class="av-names">${_cEsc(_avShort(r.a))} (${r.ageA}) · ${_cEsc(_avShort(r.b))} (${r.ageB})</span>`, r => _avNames(r)),
  _avTeamCol,
  _avCol('ageSum', 'Edad sumada', 'Suma de las edades de los dos jugadores', r => `<strong>${r.ageSum}</strong>`),
  _avCol('min', 'Min', 'Minutos juntos en cancha', r => _aD(r.min)),
  _avCol('ortg', 'OffRtg', 'Puntos a favor por 100 posesiones', r => _aD(r.ortg)),
  _avCol('drtg', 'DefRtg', 'Puntos en contra por 100 posesiones (menor = mejor)', r => _aD(r.drtg), { asc: true }),
  _avCol('net', 'Net', 'OffRtg − DefRtg', r => `<strong>${_aS(r.net)}</strong>`),
];

// Dispersión edad sumada vs. net rating, con recta de regresión ponderada por minutos
function advAgeChart(rows) {
  const pts = rows.filter(r => r.net != null);
  if (pts.length < 3) return '<p class="qnt-empty">Muy pocos dúos con esos filtros para graficar.</p>';
  const W = 700, H = 340, L = 46, R = 14, T = 14, B = 38;
  const xs = pts.map(r => r.ageSum), ys = pts.map(r => r.net);
  const x0 = Math.floor(Math.min(...xs) / 5) * 5, x1 = Math.ceil(Math.max(...xs) / 5) * 5;
  const yMax = Math.max(10, Math.ceil(Math.max(...ys.map(Math.abs)) / 10) * 10);
  const sx = v => L + (v - x0) / (x1 - x0 || 1) * (W - L - R);
  const sy = v => T + (yMax - v) / (2 * yMax) * (H - T - B);
  let sw = 0, mx = 0, my = 0;
  pts.forEach(r => { sw += r.min; mx += r.min * r.ageSum; my += r.min * r.net; });
  mx /= sw; my /= sw;
  let sxy = 0, sxx = 0, syy = 0;
  pts.forEach(r => { const dx = r.ageSum - mx, dy = r.net - my; sxy += r.min * dx * dy; sxx += r.min * dx * dx; syy += r.min * dy * dy; });
  const slope = sxx > 0 ? sxy / sxx : 0, icpt = my - slope * mx;
  const corr = sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
  const gx = [], gy = [];
  for (let v = x0; v <= x1; v += 5) gx.push(`<line x1="${sx(v)}" y1="${T}" x2="${sx(v)}" y2="${H - B}" stroke="rgba(255,255,255,.06)"/><text x="${sx(v)}" y="${H - B + 16}" fill="var(--muted)" font-size="10" text-anchor="middle">${v}</text>`);
  for (let v = -yMax; v <= yMax; v += yMax / 2) gy.push(`<line x1="${L}" y1="${sy(v)}" x2="${W - R}" y2="${sy(v)}" stroke="rgba(255,255,255,${v === 0 ? .22 : .06})"/><text x="${L - 6}" y="${sy(v) + 3}" fill="var(--muted)" font-size="10" text-anchor="end">${v > 0 ? '+' : ''}${v}</text>`);
  const maxMin = Math.max(...pts.map(r => r.min));
  const dots = pts.map(r => `<circle cx="${sx(r.ageSum).toFixed(1)}" cy="${sy(Math.max(-yMax, Math.min(yMax, r.net))).toFixed(1)}" r="${(3 + 4 * Math.sqrt(r.min / maxMin)).toFixed(1)}" fill="${r.net >= 0 ? 'rgba(45,212,191,.55)' : 'rgba(167,139,250,.55)'}" stroke="${r.net >= 0 ? '#2dd4bf' : '#a78bfa'}" stroke-width=".8"><title>${_cEsc(r.a)} + ${_cEsc(r.b)} (${_cEsc(r.equipo)})\nEdad sumada ${r.ageSum} · ${r.min.toFixed(0)} min · Net ${r.net > 0 ? '+' : ''}${r.net.toFixed(1)}</title></circle>`).join('');
  const line = `<line x1="${sx(x0)}" y1="${sy(slope * x0 + icpt)}" x2="${sx(x1)}" y2="${sy(slope * x1 + icpt)}" stroke="#fbbf24" stroke-width="1.6" stroke-dasharray="5 4"/>`;
  return `<div class="av-chart"><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Edad sumada contra net rating">${gx.join('')}${gy.join('')}${line}${dots}
    <text x="${(L + W - R) / 2}" y="${H - 4}" fill="var(--muted)" font-size="11" text-anchor="middle">Edad sumada del dúo</text>
    <text transform="translate(12 ${(T + H - B) / 2}) rotate(-90)" fill="var(--muted)" font-size="11" text-anchor="middle">Net rating juntos</text></svg>
    <p class="av-chart-note">${pts.length} dúos · cada punto es un dúo (más grande = más minutos juntos) · recta ponderada por minutos: ${slope >= 0 ? '+' : ''}${slope.toFixed(2)} de net por año sumado · correlación ${corr.toFixed(2)}</p></div>`;
}

// ── Interfaz ────────────────────────────────────────────────────────────────
const _AV_PREFIX = { j: 'avj', t: 'avt' };
const _avEl = (kind, name) => document.getElementById(_AV_PREFIX[kind] + name);
const _avViews = kind => ADV_VIEWS[kind];
const _avView = kind => _avViews(kind).find(v => v.id === advState[kind].view);
const _avHasConf = kind => document.getElementById(`sec-${kind}-avz`).hasAttribute('data-conf');

function _avBuild(kind) {
  const sec = document.getElementById(`sec-${kind}-avz`);
  if (sec.childElementCount) return;
  const x = _AV_PREFIX[kind];
  sec.innerHTML = `
  <div id="${x}Msg" class="qnt-empty">Cargando estadísticas avanzadas...</div>
  <div id="${x}Content" style="display:none">
    <div class="av-views" id="${x}Views"></div>
    <div class="ctrl-sidebar av-bar" id="${x}Bar"></div>
    <p class="clutch-note" id="${x}Note"></p>
    <div id="${x}Extra"></div>
    <div class="table-wrap" id="${x}TableWrap">
      <div class="table-card av-card" id="${x}Card"><table><thead id="${x}Thead"></thead><tbody id="${x}Tbody"></tbody></table></div>
    </div>
  </div>`;
}

function _avShow(kind, message) {
  const msg = _avEl(kind, 'Msg');
  msg.textContent = message || '';
  msg.style.display = message ? '' : 'none';
  _avEl(kind, 'Content').style.display = message ? 'none' : '';
}

// Mejor valor por defecto: la opción más exigente que deja al menos 15 filas
function _avAutoMin(rows, param, kind) {
  let pick = param.opts[0];
  param.opts.forEach(o => { if (rows.filter(r => param.field(r, kind) >= o).length >= 15) pick = o; });
  return pick;
}

// Con varios mínimos se eligen en orden, cada uno sobre las filas que dejaron los anteriores
function _avAutoParams(kind) {
  const st = advState[kind], v = _avView(kind);
  let rows = _avBaseRows(kind);
  v.params.forEach(p => {
    st.params[p.id] = _avAutoMin(rows, p, kind);
    rows = rows.filter(r => p.field(r, kind) >= st.params[p.id]);
  });
}

function _avBaseRows(kind) {
  const st = advState[kind], v = _avView(kind);
  if (v.id === 'duos') return st.mode === 'quintetos' ? ADV_DATA.quintetos : ADV_DATA.duos;
  if (v.id === 'edad') return advDuosWithAge().rows;
  return kind === 'j' ? ADV_DATA.jugadores : ADV_DATA.equipos;
}

function _avSetView(kind, id) {
  const st = advState[kind];
  st.view = id; st.params = {}; st.sort = null; st.q = ''; st.team = '';
  _avAutoParams(kind);
  _avDrawChrome(kind);
  renderAdvanced(kind);
}

function _avDrawChrome(kind) {
  const st = advState[kind], v = _avView(kind), x = _AV_PREFIX[kind];
  _avEl(kind, 'Views').innerHTML = _avViews(kind).map(o =>
    `<button class="av-pill${o.id === v.id ? ' active' : ''}" onclick="advSetView('${kind}','${o.id}')">${o.label}</button>`).join('');
  const pills = (label, items, cur, fn) => `<div class="fsb-group"><span class="fsb-lbl">${label}</span><div class="fsb-pills">${
    items.map(([val, text]) => `<button class="${String(cur) === String(val) ? 'active' : ''}" onclick="${fn}('${kind}',${typeof val === 'number' ? val : `'${val}'`})">${text}</button>`).join('')}</div></div>`;
  let html = '';
  const base = _avBaseRows(kind);
  const teams = [...new Set(base.map(r => r.equipo))].sort();
  if (kind === 'j') html += `<div class="fsb-group"><span class="fsb-lbl">Buscar jugador</span><div class="search-wrap">
    <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
    <input type="text" id="${x}Search" placeholder="Nombre..." value="${_cEsc(st.q)}" oninput="advSetQuery('${kind}',this.value)"/></div></div>`;
  html += `<div class="fsb-group"><span class="fsb-lbl">Equipo</span><select class="op-select av-select" onchange="advSetTeam('${kind}',this.value)">
    <option value="">Todos los equipos</option>${teams.map(t => `<option value="${_cEsc(t)}"${st.team === t ? ' selected' : ''}>${_cEsc(t)}</option>`).join('')}</select></div>`;
  if (_avHasConf(kind) && v.id !== 'edad') html += pills('Conferencia', [['all', 'Todos'], ['norte', 'Norte'], ['sur', 'Sur']], st.conf, 'advSetConf');
  if (v.win) html += pills('Ventana', [[5, 'Últ. 5 seg.'], [10, 'Últ. 10 seg.']], st.win, 'advSetWin');
  if (v.modes) html += pills('Tipo', [['duos', 'Dúos'], ['quintetos', 'Quintetos']], st.mode, 'advSetMode');
  v.params.forEach(p => {
    html += `<div class="fsb-group"><span class="fsb-lbl">${p.label}</span><select class="op-select av-select" onchange="advSetParam('${kind}','${p.id}',this.value)">${
      p.opts.map(o => `<option value="${o}"${st.params[p.id] == o ? ' selected' : ''}>${o}${p.suffix || ''}</option>`).join('')}</select></div>`;
  });
  html += `<div class="fsb-footer"><div class="stat-count">Mostrando <span id="${x}Count">—</span></div></div>`;
  _avEl(kind, 'Bar').innerHTML = html;
  _avEl(kind, 'Note').textContent = v.note;
}

function advSetView(kind, id) { if (ADV_DATA) _avSetView(kind, id); }
function advSetQuery(kind, q) { advState[kind].q = q; renderAdvanced(kind); }
function advSetTeam(kind, t) { advState[kind].team = t; renderAdvanced(kind); }
function advSetConf(kind, c) { advState[kind].conf = c; _avDrawChrome(kind); renderAdvanced(kind); }
function advSetWin(kind, w) { advState[kind].win = Number(w); advState[kind].sort = null; _avDrawChrome(kind); renderAdvanced(kind); }
function advSetMode(kind, m) {
  advState[kind].mode = m; advState[kind].sort = null;
  _avView(kind).params.forEach(p => { p.opts = m === 'quintetos' ? [5, 10, 20, 30, 50] : [10, 20, 30, 50, 100, 200]; });
  _avAutoParams(kind);
  _avDrawChrome(kind); renderAdvanced(kind);
}
function advSetParam(kind, id, val) { advState[kind].params[id] = Number(val); renderAdvanced(kind); }

function advSortBy(kind, key) {
  const st = advState[kind];
  const cols = _avCols(kind);
  const col = cols.find(c => c.key === key);
  if (st.sort === key) st.dir = st.dir === 'desc' ? 'asc' : 'desc';
  else { st.sort = key; st.dir = col && (col.asc || col.text) ? 'asc' : 'desc'; }
  renderAdvanced(kind);
}

function _avCols(kind) {
  const st = advState[kind], v = _avView(kind);
  if (v.id === 'duos') return _avSegCols(st.mode === 'quintetos' ? 'Quinteto' : 'Dúo');
  if (v.id === 'edad') return ADV_AGE_COLS;
  return v.cols(kind);
}

const _avNorm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

function _avFiltered(kind) {
  const st = advState[kind], v = _avView(kind);
  const confSet = st.conf === 'norte' && typeof CONF_NORTE !== 'undefined' ? CONF_NORTE
    : st.conf === 'sur' && typeof CONF_SUR !== 'undefined' ? CONF_SUR : null;
  const q = _avNorm(st.q.trim());
  return _avBaseRows(kind).filter(r =>
    (!confSet || v.id === 'edad' || confSet.has(r.equipo)) &&
    (!st.team || r.equipo === st.team) &&
    (!q || _avNorm(r.nombre || r.jugadores?.join(' ') || `${r.a || ''} ${r.b || ''}`).includes(q) || _avNorm(r.equipo).includes(q)) &&
    v.params.every(p => p.field(r, kind) >= (st.params[p.id] || 0)));
}

function _avSortRows(rows, cols, st, v) {
  const key = st.sort || v.defaultSort;
  const col = cols.find(c => c.key === key) || cols[0];
  const sign = st.dir === 'desc' ? -1 : 1;
  const getv = r => {
    if (col.minAtt) {
      const att = typeof col.att === 'function' ? col.att(r) : r[col.att];
      if (att < col.minAtt) return null;
    }
    return col.sort ? col.sort(r) : r[col.key];
  };
  if (col.text) return rows.sort((a, b) => -sign * String(getv(a)).localeCompare(String(getv(b)), 'es'));
  return rows.sort((a, b) => {
    const av = getv(a), bv = getv(b);
    if (av == null || bv == null) return av == null && bv == null ? 0 : av == null ? 1 : -1;
    return sign * (av - bv);
  });
}

function renderAdvanced(kind) {
  if (!ADV_DATA) return;
  const st = advState[kind], v = _avView(kind);
  const cols = _avCols(kind);
  if (!st.sort) { st.dir = (cols.find(c => c.key === v.defaultSort) || {}).asc ? 'asc' : 'desc'; }
  const rows = _avSortRows(_avFiltered(kind), cols, st, v);
  const sortKey = st.sort || v.defaultSort;
  const arrow = key => sortKey === key ? (st.dir === 'desc' ? 'sd' : 'sa') : '';
  _avEl(kind, 'Thead').innerHTML = '<tr><th class="rank-th">#</th>' + cols.map(c =>
    `<th data-k="${c.key}" data-tip="${_cEsc(c.tip)}" class="${c.text ? 'av-text' : 'av-stat'} ${arrow(c.key)}">${c.label}</th>`).join('') + '</tr>';
  _avEl(kind, 'Thead').querySelectorAll('th[data-k]').forEach(el =>
    el.addEventListener('click', () => advSortBy(kind, el.dataset.k)));
  const medals = st.dir === 'desc' && !st.sort;
  const body = _avEl(kind, 'Tbody');
  body.innerHTML = rows.slice(0, 300).map((r, i) =>
    `<tr class="${medals && i < 3 ? 'top' + (i + 1) : ''}"><td class="rank-cell">${i + 1}</td>${cols.map(c =>
      `<td class="${c.text ? 'av-text' : 'av-stat'}"${c.text ? ' style="background:var(--bg)"' : ''}>${c.html(r)}</td>`).join('')}</tr>`).join('')
    || `<tr><td colspan="${cols.length + 1}" class="clutch-none">Sin resultados para esos filtros</td></tr>`;
  body.querySelectorAll('[data-team]').forEach(el => el.addEventListener('click', () => showTeamGames(el.dataset.team)));

  let extra = '';
  if (v.id === 'edad') {
    const { missing } = advDuosWithAge();
    extra = advAgeChart(rows) + (missing ? `<p class="clutch-note">${missing} dúos quedaron afuera porque falta la fecha de nacimiento de alguno de los dos.</p>` : '');
  }
  _avEl(kind, 'Extra').innerHTML = extra;
  const noun = v.id === 'duos' ? (st.mode === 'quintetos' ? 'quintetos' : 'dúos') : v.id === 'edad' ? 'dúos' : kind === 'j' ? 'jugadores' : 'equipos';
  _avEl(kind, 'Count').textContent = `${rows.length} ${noun}`;
}

async function openAdvanced(kind) {
  _avBuild(kind);
  try {
    await loadAdvanced();
  } catch (err) {
    _avShow(kind, 'No se pudieron cargar las estadísticas avanzadas. Volvé a entrar a la pestaña para reintentar.');
    return;
  }
  if (!ADV_DATA) { _avShow(kind, 'Todavía no hay estadísticas avanzadas para esta temporada.'); return; }
  if (!ADV_DATA.equipos.length) { _avShow(kind, 'Todavía no hay partidos con jugada a jugada.'); return; }
  _avShow(kind, '');
  if (!_avEl(kind, 'Views').childElementCount) _avSetView(kind, advState[kind].view);
  else renderAdvanced(kind);
}
