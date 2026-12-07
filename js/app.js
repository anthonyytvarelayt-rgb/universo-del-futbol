// Base única con la carrera de cada jugador: de ella sale el mundo de la temporada en que empieza la partida.
const BASE = window.BASE_DATOS;
// Años en que se puede empezar: solo los que el motor da por jugables (aniosJugables); hasta entonces, 1958.
const ANIOS = (BASE && BASE.aniosJugables && BASE.aniosJugables.length ? BASE.aniosJugables : [1958]);
// Lo que la página necesita del año de inicio (colores de los clubes, ligas de cada país, Copa de Europa); cambia al empezar otra partida.
// Por defecto se empieza en 1958-59, la temporada con más datos revisados.
const ANIO_DEFECTO = ANIOS.includes(1958) ? 1958 : ANIOS[0];
let anioInicio = ANIO_DEFECTO, INFO, PAISES, EUROPA, CUADRO_REAL, PRENSA;
function cargarAnio(anio) {
  const D = Mundo.desdeBase(BASE, anio);
  anioInicio = anio;
  INFO = D.info; PAISES = D.paises; EUROPA = D.europa || [];
  PAISES.forEach((P) => Object.assign(INFO.clubes, P.info || {}));
  // Cruces reales de las ediciones con sorteo real, para comparar.
  CUADRO_REAL = new Map(EUROPA.filter((e) => e.cuadro).flatMap((e) => e.cuadro.flatMap((r) => r.cruces).map((c) => [e.anio + '|' + c.id, c])));
  PRENSA = Cronica.crear(INFO);
  ficticios = null;
}
const REALIDAD = {
  '1958-59': { liga: 'Barcelona', copa: 'Barcelona', europa: 'Real Madrid', pichichi: 'Di Stéfano (23)' },
  '1959-60': { liga: 'Barcelona', copa: 'Atlético Madrid', europa: 'Real Madrid', pichichi: 'Puskás (26)' },
  '1960-61': { liga: 'Real Madrid', copa: 'Atlético Madrid', europa: 'Benfica', pichichi: 'Puskás (28)' },
  '1961-62': { liga: 'Real Madrid', copa: 'Real Madrid', europa: 'Benfica', pichichi: 'Seminario (25)' },
  '1962-63': { liga: 'Real Madrid', copa: 'Barcelona', europa: 'Milan', pichichi: 'Puskás (26)' }
};
// Las temporadas de la partida: desde el año elegido hasta el último jugable.
let TEMPORADAS = 5;
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const corto = (n) => Cronica.apellido(n);
const copia = (x) => JSON.parse(JSON.stringify(x));
const mayus = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const lista = (xs) => (xs.length <= 1 ? xs.join('') : xs.slice(0, -1).join(', ') + ' y ' + xs[xs.length - 1]);
const escudo = (club) => { const c = INFO.clubes[club]; return c ? `<span class="escudo" style="background:linear-gradient(90deg, ${c.c1} 50%, ${c.c2} 50%)" aria-hidden="true"></span>` : '<span class="escudo" aria-hidden="true"></span>'; };
// Niveles a la vista en la escala acordada (1-1000); el motor usa por dentro su escala interna.
const nivel = (i) => Motor.escala.mostrar(i);
const sinApodo = (n) => String(n).replace(/\s*\(.*\)/, '');
const marcadorCruce = (c) => (c.b ? c.partidos.map((m) => `${m.ga}-${m.gb}${m.prorroga ? ' (pró.)' : m.desempate ? ' (des.)' : ''}`).join(' · ')
  + (c.penaltis ? ` · pen. ${c.penaltis}` : c.golesFuera ? ' · goles fuera' : '') : 'pasa sin jugar');
// Jugadores inventados para completar plantillas sin datos (marcados en los CSV o creados por el motor): llevan un asterisco.
let ficticios = null;
const esFicticio = (n) => (ficticios ||= new Set(PAISES.flatMap((P) => P.divisiones.flatMap((d) => d.clubes.flatMap((c) => c.jugadores.filter((j) => j.relleno).map((j) => j.n)))))).has(n) || /^(?:Suplente \d+ \(|Relleno )/.test(n);

// ---------- Estado de la partida ----------
// La partida avanza paso a paso: pretemporada, 30 jornadas con las rondas europeas en su mes, promoción,
// Copa, cierre de temporada y verano. Al acabar el verano empieza la temporada siguiente.
// La simulación va por delante en segundo plano: mientras se ve una temporada ya se calculan su verano y la siguiente.
let M = null, semilla, numPartida = 0;
let S = null;          // temporada en curso (resumen de Mundo.jugar)
let pasos = [], iPaso = 0, k = 0;
let teletipo = [], cerradas = [];
let jugando = false, temporizador = null, fin = false, ocupado = false;
let verK = null;
const nuevoEn = new Set();

// ---------- Simulador en segundo plano ----------
// El motor corre en un trabajador aparte para que la página no se congele; si el navegador no lo deja, corre aquí mismo.

function cuerpoSimulador(ambito) {
  let W = null, rr = null, sem = 0, ultimo = null;
  return (msg, responder) => {
    const Motor = ambito.Motor, Mundo = ambito.Mundo;
    // El mundo viaja sin su historia (la página guarda la suya) para que cada mensaje no crezca con los años.
    const foto = () => Object.assign({}, W, { historia: [] });
    if (msg.tipo === 'iniciar') { sem = msg.semilla; W = Mundo.nuevoMundo(Mundo.desdeBase(msg.base, msg.anio)); rr = Motor.rng(sem * 7 + 3); return; }
    // Foto del mundo al empezar una temporada, y vuelta a ella: recuperar no obliga a repetir la partida entera.
    // (nuevoMundo se llama igual al restaurar porque prepara las reglas de nacionalidad de cada país.)
    if (msg.tipo === 'restaurar') { sem = msg.semilla; Mundo.nuevoMundo(Mundo.desdeBase(msg.base, msg.anio)); W = msg.W; rr = Motor.rng(msg.rr); return; }
    if (msg.tipo === 'foto') { responder({ tipo: 'foto', k: msg.k, W, rr: rr.estado() }); return; }
    if (msg.tipo === 'jugar') {
      const fuerza = {}, cracks = new Set();
      W.clubes.forEach((c) => { fuerza[c.nombre] = Motor.fuerzaBruta(c); c.jugadores.filter((j) => j.niv >= 860).forEach((j) => cracks.add(j.n)); });
      ultimo = Mundo.jugar(W, sem * 1000 + msg.k * 97);
      Object.assign(ultimo, { fuerza, cracks, semilla: sem + msg.k });
      responder({ tipo: 'temporada', k: msg.k, S: ultimo, M: foto() });
    } else if (msg.tipo === 'verano') {
      Mundo.verano(W, ultimo, rr);
      // El motor solo mira las dos últimas temporadas enteras y quién ganó Europa en las cinco últimas:
      // lo demás de la historia se suelta para que la foto y la memoria no crezcan unos 8 MB por año.
      const h = W.historia;
      if (h.length > 5) h.splice(0, h.length - 5);
      for (let i = 0; i < h.length - 2; i++) if (h[i].R) h[i] = { europa: h[i].europa };
      // Lo que se queda en la historia del trabajador: solo lo que usa el año siguiente.
      responder({ tipo: 'verano', k: msg.k, S: ultimo, M: foto() });
    }
  };
}
let sim = null, generacion = 0;
const listos = new Map(), esperas = new Map();
function crearSimulador() {
  const gen = ++generacion;
  const recibir = (d) => {
    if (gen !== generacion) return;
    const clave = d.tipo + d.k;
    if (esperas.has(clave)) { esperas.get(clave)(d); esperas.delete(clave); } else listos.set(clave, d);
  };
  try {
    // En la página de un solo archivo el código va dentro de cada etiqueta; en el sitio por archivos, el trabajador los importa por su dirección.
    const fuentes = ['src-motor', 'src-atributos', 'src-epoca', 'src-mundial', 'src-mundiales', 'src-continentales-datos', 'src-dinamica', 'src-continentales', 'src-canteras', 'src-mundo'].map((id) => $(id)).filter(Boolean).map((el) => (el.src ? `importScripts(${JSON.stringify(el.src)});` : el.textContent)).join('\n;\n');
    const codigo = `${fuentes}\n;const atender = (${cuerpoSimulador.toString()})(self);\nself.onmessage = (e) => atender(e.data, (x) => self.postMessage(x));`;
    const w = new Worker(URL.createObjectURL(new Blob([codigo], { type: 'text/javascript' })));
    w.onmessage = (e) => recibir(e.data);
    // Si el simulador se para, se dice y se ofrece recuperar la partida guardada en vez de esperar para siempre.
    w.onerror = () => {
      if (gen !== generacion) return;
      const aviso = 'El simulador se ha parado. <button type="button" class="nombre" onclick="location.reload()">Recuperar la partida</button>';
      $('fechaTxt').innerHTML = aviso;
      if ($('cargando') && !$('cargando').hidden) $('cargando').innerHTML = aviso;
    };
    return { enviar: (m) => w.postMessage(m), cerrar: () => w.terminate() };
  } catch (e) {
    const atender = cuerpoSimulador(window);
    const cola = [];
    let corriendo = false;
    const siguiente = () => {
      if (!cola.length) { corriendo = false; return; }
      corriendo = true;
      const m = cola.shift();
      setTimeout(() => { atender(m, (x) => recibir(copia2(x))); siguiente(); }, 0);
    };
    return { enviar: (m) => { cola.push(m); if (!corriendo) siguiente(); }, cerrar: () => (cola.length = 0) };
  }
}
// Copia que conserva las referencias compartidas, como hace el trabajador.
const copia2 = (x) => (typeof structuredClone === 'function' ? structuredClone(x) : x);
const obtener = (tipo, kk) => new Promise((res) => {
  const clave = tipo + kk;
  if (listos.has(clave)) { const d = listos.get(clave); listos.delete(clave); res(d); } else esperas.set(clave, res);
});
// Pide el verano de esta temporada y la temporada siguiente, para tenerlos listos antes de llegar.
function adelantar(kk) {
  sim.enviar({ tipo: 'verano', k: kk });
  if (kk + 1 < TEMPORADAS) { sim.enviar({ tipo: 'foto', k: kk + 1 }); sim.enviar({ tipo: 'jugar', k: kk + 1 }); }
}

let fotoRestaurada = -1;
async function nuevaPartida(guardada) {
  fotoRestaurada = -1;
  parar();
  if (sim) sim.cerrar();
  listos.clear(); esperas.clear();
  numPartida = guardada ? guardada.numPartida || 1 : numPartida + 1;
  semilla = guardada ? guardada.semilla : numPartida === 1 ? 7 : (Date.now() % 1e6);
  k = 0; teletipo = []; cerradas = []; fin = false; S = null; M = null; verJ = null; salonCache = { clave: '', html: '' };
  ocupado = true; pintarMandos();
  $('fechaTxt').textContent = guardada ? 'Recuperando tu partida…' : 'Preparando la partida…';
  sim = crearSimulador();
  cargarAnio(guardada ? guardada.anio || 1958 : anioElegido());
  TEMPORADAS = Math.max(1, ANIOS[ANIOS.length - 1] - anioInicio + 1);
  // Con una foto de esta partida se empieza en su temporada; sin ella, desde el principio.
  const f = guardada ? await leerFoto() : null;
  if (f && f.version === VERSION_GUARDADO && f.semilla === semilla && f.numPartida === numPartida && f.anio === anioInicio && f.k > 0 && f.k <= guardada.k) {
    k = f.k; cerradas = f.cerradas; teletipo = f.teletipo; fotoRestaurada = f.k;
    sim.enviar({ tipo: 'restaurar', semilla, base: BASE, anio: anioInicio, W: f.W, rr: f.rr });
  } else sim.enviar({ tipo: 'iniciar', semilla, base: BASE, anio: anioInicio });
  sim.enviar({ tipo: 'jugar', k });
  await empezarTemporada(k);
  // Partida guardada: se vuelve a jugar en silencio hasta el punto donde se dejó (el motor da siempre lo mismo con la misma semilla).
  if (guardada) {
    while (!fin && (k < guardada.k || (k === guardada.k && iPaso < guardada.iPaso))) await avanzar(true);
    nota(paso(), 'Partida recuperada: sigues donde lo dejaste.');
  }
  ocupado = false;
  pintar();
}

async function empezarTemporada(kk) {
  const d = await obtener('temporada', kk);
  S = d.S; M = d.M; S.veranoHecho = false;
  // Al recuperar desde la foto de esta misma temporada no se vuelve a guardar (copiarla entera costaba segundos).
  if (kk > 0 && kk !== fotoRestaurada) { const antes = { cerradas: cerradas.slice(), teletipo: teletipo.slice() }; obtener('foto', kk).then((f) => guardarFoto(Object.assign(f, antes))); }
  pasos = calendario(S);
  iPaso = 0; verJ = null;
  adelantar(kk);
  nota(pasos[0], titularDe(pasos[0]).titular);
}

// Las rondas de Europa caen en su mes (otoño, invierno, primavera); la final, antes de la de Copa.
function calendario(S) {
  const p = [{ tipo: 'pre' }];
  const EU = S.R.EU, nEU = EU ? EU.rondas.length : 0;
  const huecos = nEU > 1 ? Array.from({ length: nEU - 1 }, (_, i) => Math.round(5 + i * (23 / Math.max(1, nEU - 2)))) : [];
  for (let j = 1; j <= 30; j++) {
    p.push({ tipo: 'jornada', j });
    huecos.forEach((h, i) => { if (h === j) p.push({ tipo: 'europa', ronda: i, j }); });
  }
  if (S.R.promos.length) p.push({ tipo: 'promocion' });
  const nC = S.R.C.rondas.length;
  for (let i = 0; i < nC; i++) {
    if (i === nC - 1 && nEU) p.push({ tipo: 'europa', ronda: nEU - 1 });
    p.push({ tipo: 'copa', ronda: i });
  }
  p.push({ tipo: 'cierre' }, { tipo: 'verano' });
  return p;
}

// Fecha aproximada de cada paso: la Liga empezaba a mediados de septiembre y la Copa iba en mayo y junio.
function fechaDe(p) {
  const anio = S.anio;
  const dia = (d) => { const f = new Date(Date.UTC(anio, 8, 14) + d * 864e5); return `${f.getUTCDate()} de ${MESES[f.getUTCMonth()]} de ${f.getUTCFullYear()}`; };
  if (p.tipo === 'pre') return `Septiembre de ${anio} · pretemporada`;
  if (p.tipo === 'jornada') return `Jornada ${p.j} · ${dia((p.j - 1) * 7)}`;
  if (p.tipo === 'europa') return p.j ? `${nombreEuropa(S)} · ${dia((p.j - 1) * 7 + 3)}` : `Final de la ${nombreEuropa(S)} · junio de ${anio + 1}`;
  if (p.tipo === 'promocion') return `Promoción · mayo de ${anio + 1}`;
  if (p.tipo === 'copa') return `${S.R.C.nombre} · ${p.ronda >= S.R.C.rondas.length - 2 ? 'junio' : 'mayo'} de ${anio + 1}`;
  if (p.tipo === 'cierre') return `Fin de temporada · junio de ${anio + 1}`;
  return `Verano de ${anio + 1}`;
}
const fechaCorta = (p) => (p.tipo === 'jornada' ? `J${p.j}` : { pre: 'Inicio', europa: 'Europa', promocion: 'Promoción', copa: 'Copa', cierre: 'Cierre', verano: 'Verano' }[p.tipo]);

// Lo que ya se sabe en el paso actual.
const paso = () => pasos[iPaso];
const jornadasVistas = () => pasos.slice(0, iPaso + 1).filter((p) => p.tipo === 'jornada').length;
const rondasVistas = (tipo) => pasos.slice(0, iPaso + 1).filter((p) => p.tipo === tipo).length;
const temporadaCerrada = () => pasos.slice(0, iPaso + 1).some((p) => p.tipo === 'cierre');

// Un paso adelante. "callado" sirve para recuperar una partida sin pintar cada paso.
async function avanzar(callado) {
  if (fin || !S) return;
  if (iPaso + 1 >= pasos.length) {
    cerradas.push(S);
    if (k + 1 >= TEMPORADAS) { fin = true; parar(); nota({ tipo: 'verano' }, `Fin de la partida: ${TEMPORADAS} temporadas jugadas.`); if (!callado) { pintar(); guardar(); } return; }
    k++;
    if (!callado) $('fechaTxt').textContent = 'Simulando la temporada…';
    await empezarTemporada(k);
    if (!callado) { pintar(); guardar(); }
    return;
  }
  iPaso++;
  const p = paso();
  if (p.tipo === 'verano' && !S.veranoHecho) {
    if (!callado) $('fechaTxt').textContent = 'Llega el verano…';
    const d = await obtener('verano', k);
    // El verano trae el mundo de después: edades, retiros, fichajes y ascensos.
    Object.assign(S, { movimientos: d.S.movimientos, retiros: d.S.retiros, mercado: d.S.mercado, novedades: d.S.novedades, banquillos: d.S.banquillos, objetivos: d.S.objetivos, finanzas: d.S.finanzas, duenos: d.S.duenos, presidentes: d.S.presidentes, escandalos: d.S.escandalos, culebrones: d.S.culebrones, vestuario: d.S.vestuario, estadios: d.S.estadios, promesas: d.S.promesas, confianza: d.S.confianza, sueldos: d.S.sueldos, dinamica: d.S.dinamica, veranoHecho: true });
    M = d.M;
  }
  // Al cerrar la temporada, el teletipo da los campeones de todas las ligas.
  if (p.tipo === 'cierre') {
    (S.otros || []).forEach((o) => {
      const c = o.campeon || o.campeones.map((x) => `${x.club} (${x.grupo})`).join(', ');
      if (c) nota(p, `${o.pais}: ${c}, ${o.campeon ? 'campeón' : 'campeones'} de ${o.liga || 'liga'}.`);
    });
    if (S.europa) nota(p, `Copa de Europa: ${S.europa}.`);
  }
  nota(p, titularDe(p).titular);
  // El cierre y el verano van juntos: la temporada se para con el resumen mundial ya completo.
  if (p.tipo === 'cierre') return avanzar(callado);
  if (callado) return;
  marcarNuevo({ jornada: ['comp'], europa: ['comp'], copa: ['comp'], promocion: ['comp'], verano: ['hoy', 'historia'] }[p.tipo] || []);
  pintar();
  if (p.tipo === 'pre' || p.tipo === 'verano' || iPaso % 6 === 0) guardar();
}

function nota(p, texto) {
  teletipo.unshift({ cuando: fechaCorta(p), texto, temporada: S.temporada });
  if (teletipo.length > 80) teletipo.length = 80;
}

// ---------- Reproducción ----------
// Semana: un paso. Mes: cuatro. Temporada: sigue sola y se para en los momentos grandes (finales) y al terminar.
// El paso a la temporada siguiente lo da siempre un botón.
let modo = 'temporada', meta = 0, rapido = false;
const finDeTemporada = () => !!S && !fin && paso() && paso().tipo === 'verano';
const hayOtra = () => k + 1 < TEMPORADAS;
const esFinal = (p) => (p.tipo === 'europa' && S.R.EU && p.ronda === S.R.EU.rondas.length - 1) || (p.tipo === 'copa' && p.ronda === S.R.C.rondas.length - 1);
function alResumen() { seccion = 'hoy'; verK = null; nuevoEn.delete('hoy'); window.scrollTo({ top: 0 }); }
async function tic() {
  if (!jugando) return;
  await avanzar();
  if (!jugando) return;
  if (finDeTemporada() || fin) { parar(); alResumen(); pintar(); return; }
  if (esFinal(paso()) || (modo === 'mes' && iPaso >= meta)) { parar(); return; }
  temporizador = setTimeout(tic, (paso().tipo === 'pre' ? 1200 : 600) / (rapido && modo === 'temporada' ? 3 : 1));
}
function jugar(m) {
  if (fin || ocupado || finDeTemporada()) return;
  // Volver a tocar Temporada mientras juega cambia la velocidad (normal / ×3).
  if (jugando && m === 'temporada' && modo === 'temporada') { rapido = !rapido; pintarMandos(); return; }
  clearTimeout(temporizador);
  modo = m || 'temporada'; meta = iPaso + 4;
  jugando = true; pintarMandos(); temporizador = setTimeout(tic, 150);
}
function parar() { const estaba = jugando; jugando = false; clearTimeout(temporizador); pintarMandos(); if (estaba) guardar(); }
async function pasoAMano() {
  if (ocupado || finDeTemporada()) return;
  if (jugando) parar();
  ocupado = true; pintarMandos();
  await avanzar();
  ocupado = false;
  if (finDeTemporada()) alResumen();
  pintar();
}
// Juega en silencio lo que queda de temporada y abre la edición especial.
async function saltarAlFinal() {
  if (ocupado || fin || finDeTemporada()) return;
  parar(); ocupado = true; pintarMandos();
  $('fechaTxt').textContent = 'Jugando el resto de la temporada…';
  while (!fin && !finDeTemporada()) await avanzar(true);
  ocupado = false;
  marcarNuevo(['comp', 'historia']);
  alResumen();
  pintar(); guardar();
}
// El único paso que cruza de una temporada a otra; la nueva empieza en pausa.
async function siguienteTemporada() {
  if (ocupado || !finDeTemporada() || !hayOtra()) return;
  ocupado = true; verK = null; pintarMandos();
  await avanzar();
  ocupado = false;
  seccion = 'hoy';
  pintar();
}

// ---------- Guardar la partida ----------
// Se guarda solo la semilla y el punto de la partida: con eso el motor rehace todo igual.
// Va en el espacio privado de cada persona en la página; si no está disponible, en este navegador.
const VERSION_GUARDADO = 103;
const CLAVE = 'universo-futbol-beta-partida';
let almacen = null;
async function prepararAlmacen() {
  try {
    if (!window.claude || !window.claude.use) return null;
    const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
    const id = db && user ? await user.id() : null;
    return id ? db.doc('data/users/' + id + '/partida') : null;
  } catch (e) { return null; }
}
let ultimoGuardado = '';
async function guardar() {
  if (!S) return;
  const datos = { version: VERSION_GUARDADO, semilla, numPartida, anio: anioInicio, k, iPaso, temporada: S.temporada, cuando: new Date().toISOString() };
  const clave = `${semilla}|${k}|${iPaso}`;
  if (clave === ultimoGuardado) return;
  ultimoGuardado = clave;
  let ok = false;
  if (almacen) { try { await almacen.set(datos); ok = true; } catch (e) { ok = false; } }
  if (!ok) { try { localStorage.setItem(CLAVE, JSON.stringify(datos)); ok = true; } catch (e) { ok = false; } }
  if (!ok) ultimoGuardado = '';  // no se pudo: se vuelve a intentar en este mismo punto
  $('guardado').textContent = ok ? `Guardada · ${S.temporada}` : '';
}
async function leerGuardada() {
  if (almacen) { try { const d = await almacen.get(); if (d.exists) return d.data(); } catch (e) { /* sigue con el navegador */ } }
  try { const x = localStorage.getItem(CLAVE); return x ? JSON.parse(x) : null; } catch (e) { return null; }
}
// La foto del mundo de la última temporada empezada va en este navegador (IndexedDB): es grande para la base de datos.
// Si falta o no coincide, la partida se recupera repitiéndola como antes.
function fotos(modo, hacer) {
  return new Promise((res) => {
    try {
      const pet = indexedDB.open('universo-futbol', 1);
      pet.onupgradeneeded = () => pet.result.createObjectStore('fotos');
      pet.onerror = () => res(null);
      pet.onsuccess = () => {
        try {
          const tx = pet.result.transaction('fotos', modo), r = hacer(tx.objectStore('fotos'));
          tx.oncomplete = () => res(r && r.result !== undefined ? r.result : null);
          tx.onerror = tx.onabort = () => res(null);
        } catch (e) { res(null); }
      };
    } catch (e) { res(null); }
  });
}
// Cada temporada cerrada va en su propia entrada y se escribe una sola vez: una foto única con todas
// pasaba del tope del navegador (unos 130 MB) hacia la séptima temporada y no se guardaba.
const idFoto = () => `${VERSION_GUARDADO}|${semilla}|${numPartida}|${anioInicio}`;
let cerradasEscritas = { id: '', n: 0 };
const guardarFoto = (f) => {
  // La identidad pertenece a esta solicitud, aunque la transacción se abra después de cambiar de partida.
  const id = idFoto();
  const foto = { version: VERSION_GUARDADO, semilla, numPartida, anio: anioInicio, k: f.k, W: f.W, rr: f.rr, nCerradas: f.cerradas.length, teletipo: f.teletipo, porPartes: true };
  const desde = cerradasEscritas.id === id ? Math.min(cerradasEscritas.n, f.cerradas.length) : 0;
  return fotos('readwrite', (st) => {
    for (let i = desde; i < f.cerradas.length; i++) st.put({ id, V: f.cerradas[i] }, 'c' + i);
    return st.put(foto, 'ultima');
  }).then((x) => { if (x !== null) cerradasEscritas = { id, n: f.cerradas.length }; return x; });
};
const leerFoto = async () => {
  const f = await fotos('readonly', (st) => st.get('ultima'));
  if (!f || !f.porPartes) return f && f.cerradas ? f : null;
  const id = `${f.version}|${f.semilla}|${f.numPartida}|${f.anio}`;
  const partes = [];
  await fotos('readonly', (st) => { for (let i = 0; i < f.nCerradas; i++) { const r = st.get('c' + i); r.onsuccess = () => { partes[i] = r.result; }; } return null; });
  for (let i = 0; i < f.nCerradas; i++) if (!partes[i] || partes[i].id !== id) return null;
  f.cerradas = partes.map((x) => x.V);
  cerradasEscritas = { id, n: f.nCerradas };
  return f;
};
async function borrarGuardada() {
  await fotos('readwrite', (st) => st.clear()); cerradasEscritas = { id: '', n: 0 };
  if (almacen) { try { await almacen.delete(); } catch (e) { /* nada */ } }
  try { localStorage.removeItem(CLAVE); } catch (e) { /* nada */ }
}

// ---------- Titulares por paso ----------
function tablaHasta(T, n, puntos) {
  const t = {};
  T.tabla.forEach((x) => (t[x.nombre] = { nombre: x.nombre, pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0, pts: 0, racha: [] }));
  const pv = puntos || (S && S.R.reglas && S.R.reglas.puntosVictoria) || 2;
  T.resultados.slice(0, n).flat().forEach((m) => {
    const a = t[m.local], b = t[m.visita];
    a.pj++; b.pj++; a.gf += m.ga; a.gc += m.gb; b.gf += m.gb; b.gc += m.ga;
    if (m.ga > m.gb) { a.g++; b.p++; a.pts += pv; a.racha.push('G'); b.racha.push('P'); }
    else if (m.ga < m.gb) { b.g++; a.p++; b.pts += pv; a.racha.push('P'); b.racha.push('G'); }
    else { a.e++; b.e++; a.pts++; b.pts++; a.racha.push('E'); b.racha.push('E'); }
  });
// Con todo igualado (antes de empezar) van por orden alfabético: el orden de llegada delataría la clasificación final.
  return Object.values(t).sort((x, y) => y.pts - x.pts || (y.gf - y.gc) - (x.gf - x.gc) || y.gf - x.gf || x.nombre.localeCompare(y.nombre, 'es'));
}
const esEspanol = (n) => M.clubes.some((c) => c.nombre === n && c.pais === 'España');
const enPartida = (n) => M.clubes.some((c) => c.nombre === n);
const divisionDe = (n) => (M.clubes.find((c) => c.nombre === n) || {}).division || 1;

function titularDe(p) {
  const R = S.R;
  if (p.tipo === 'pre') {
    const fav = R.T.tabla.map((t) => t.nombre).sort((a, b) => S.fuerza[b] - S.fuerza[a]).slice(0, 3);
    const eu = R.EU ? R.EU.rondas[0].cruces.flatMap((c) => [c.a, c.b]).filter((x) => x && esEspanol(x)) : [];
    return {
      titular: `Arranca la Liga ${S.temporada}`,
      entradilla: `${mayus(PRENSA.el(fav[0]))}, ${PRENSA.el(fav[1])} y ${PRENSA.el(fav[2])} salen como favoritos. ${R.EU ? `En la Copa de Europa juegan ${lista(eu.length ? eu : ['los campeones'])}.` : ''}`,
      breves: [
        { titular: 'Primera', texto: `${R.T.tabla.length} clubes, ${R.T.resultados.length} jornadas. Bajan dos y el 13.º y el 14.º van a la promoción.` },
        { titular: 'Segunda', texto: 'Dos grupos, Norte y Sur. Sube el campeón de cada uno.' }
      ].concat(cerradas.length ? [{ titular: 'Viene de', texto: `El campeón vigente es ${PRENSA.el(cerradas[cerradas.length - 1].campeon)}.` }] : [])
    };
  }
  if (p.tipo === 'jornada') {
    // La portada cuenta las mismas jornadas que enseña la tabla: una liga de 38 avanza algo más de una por paso.
    const T = R.T, tot = T.resultados.length, n = Math.round(p.j * tot / 30), n0 = Math.round((p.j - 1) * tot / 30);
    return PRENSA.portada({ res: T.resultados.slice(n0, n).flat(), antes: tablaHasta(T, n0), despues: tablaHasta(T, n), n, total: tot, puntos: (R.reglas && R.reglas.puntosVictoria) || 2, fuerza: S.fuerza, cracks: S.cracks, semilla: S.semilla, cambios: (T.cambios || []).filter((c) => c.jornada > n0 && c.jornada <= n) });
  }
  if (p.tipo === 'europa' || p.tipo === 'copa') {
    const C = p.tipo === 'europa' ? R.EU : R.C, ro = C.rondas[p.ronda];
    const nombre = p.tipo === 'europa' ? nombreEuropa(S) : 'Copa';
    if (ro.nombre === 'Final') return PRENSA.finalCopa(C);
    if (ro.grupos) {
      const lideres = ro.grupos.map((g) => g.tabla[0].nombre), fuera = ro.grupos.flatMap((g) => g.tabla.slice(2).map((t) => t.nombre));
      const esp = ro.grupos.flatMap((g) => g.tabla.filter((t) => esEspanol(t.nombre)).map((t) => `${PRENSA.el(t.nombre)} ${t.pasa ? 'pasa' : 'cae'} (${g.nombre}, ${t.pts} puntos)`));
      return { titular: `${nombre}: acaba la fase de grupos`, entradilla: `Pasan como primeros ${lista(lideres)}. ${esp.length ? mayus(esp.join('; ')) + '.' : ''}`,
        breves: fuera.slice(0, 3).map((n) => ({ titular: `${mayus(PRENSA.el(n))}, eliminado en la fase de grupos`, texto: '' })) };
    }
    const cr = ro.cruces.filter((c) => c.b);
    // Lo que más importa: los españoles en Europa; en la Copa, las sorpresas de los de abajo.
    const interes = p.tipo === 'europa'
      ? cr.filter((c) => esEspanol(c.a) || esEspanol(c.b))
      : cr.filter((c) => divisionDe(c.ganador) > divisionDe(c.ganador === c.a ? c.b : c.a));
    const frase = (c) => { const pierde = c.ganador === c.a ? c.b : c.a; return `${mayus(PRENSA.el(c.ganador))} elimina ${PRENSA.al(pierde)} (${marcadorCruce(c)})`; };
    const top = interes[0] || cr[0];
    return {
      titular: top ? `${nombre}: ${frase(top).replace(/ \(.*\)$/, '')}` : `${nombre}: ${ro.nombre.toLowerCase()}`,
      entradilla: `${ro.nombre}. ${(interes.length ? interes : cr).concat(cr.filter((c) => !interes.includes(c))).slice(0, 4).map(frase).join('. ')}.`,
      breves: interes.slice(1, 4).map((c) => ({ titular: frase(c).replace(/ \(.*\)$/, ''), texto: marcadorCruce(c) }))
    };
  }
  if (p.tipo === 'promocion') {
    return {
      titular: 'Promoción: se deciden las plazas de Primera',
      entradilla: R.promos.map((x) => `${mayus(PRENSA.el(x.ganador))} ${x.ganador === x.primera ? 'se salva ante' : 'sube a costa'} ${x.ganador === x.primera ? PRENSA.el(x.segunda) : PRENSA.del(x.primera)}`).join('. ') + '.',
      breves: R.promos.map((x) => ({ titular: `${x.primera} – ${x.segunda}`, texto: x.cruce.partidos.map((m) => `${m.ga}-${m.gb}`).join(' · ') }))
    };
  }
  if (p.tipo === 'cierre') {
    const pr = premiosDe(S, 'España'), revelacion = R.premios.revelacion;
    return {
      titular: `${mayus(PRENSA.el(S.campeon))}, campeón de Liga ${S.temporada}`,
      entradilla: `Copa para ${PRENSA.el(S.copa)}${S.europa ? `, Copa de Europa para ${PRENSA.el(S.europa)}` : ''}.${pr.pichichi ? ` Pichichi: ${pr.pichichi.nombre} con ${pr.pichichi.g} goles.` : ''}`,
      breves: [
        pr.mejor && { titular: 'Mejor jugador', texto: `${pr.mejor.nombre} (${pr.mejor.club}), nota ${pr.mejor.notaTemp.toFixed(2)}` },
        pr.zamora && { titular: 'Zamora', texto: `${pr.zamora.nombre}, ${pr.zamora.enc} goles en ${pr.zamora.pj} partidos` },
        revelacion && figuraReal(revelacion) && { titular: 'Revelación', texto: `${revelacion.nombre} (${revelacion.club})` },
        { titular: 'Bajan', texto: R.bajan.map((c) => c.nombre).join(' y ') },
        ...(S.otros || []).filter((o) => o.campeon || o.campeones.length).map((o) => ({ titular: `Campeón en ${o.pais}`, texto: o.campeon || o.campeones.map((x) => `${x.club} (${x.grupo})`).join(', ') }))
      ].filter(Boolean)
    };
  }
  // Verano
  const mer = S.mercado || [];
  const fich = mer.filter((x) => x.tipo === 'fichaje').sort((a, b) => b.niv - a.niv);
  const ini = (j) => (j.inicio ? j.inicio.niv : j.niv);
  const ret = (S.retiros || []).sort((a, b) => ini(b.j) - ini(a.j));
  const deb = mer.filter((x) => x.tipo === 'debut').sort((a, b) => b.tec - a.tec);
  const suben = (S.movimientos || []).filter((m) => m.a === 'Primera').map((m) => m.club);
  const gordo = fich[0], adios = ret[0];
  return {
    titular: adios && ini(adios.j) >= 850 ? `Se retira ${adios.j.n}` : gordo ? `${gordo.jugador} ficha por ${PRENSA.el(gordo.a)}` : `Verano de ${S.anio + 1}`,
    entradilla: `${fich.length} fichajes, ${ret.length} retiros y ${deb.length} debutantes. ${gordo ? `El fichaje del verano: ${gordo.jugador}, ${PRENSA.del(gordo.de)} ${PRENSA.al(gordo.a)}.` : ''}`,
    breves: [
      suben.length && { titular: 'Suben a Primera', texto: suben.join(', ') },
      adios && { titular: 'Se retira', texto: `${adios.j.n}, a los ${adios.edad} años` },
      deb.length && { titular: 'Debutan', texto: deb.slice(0, 3).map((x) => `${x.jugador} (${x.a})`).join(', ') }
    ].filter(Boolean)
  };
}


// ---------- Lo que pasó de verdad (marca ≠) ----------
// Nunca se pone al lado: solo una marca pequeña donde la partida se separa de la realidad; al tocarla, lo real.
// Copa de Europa: campeón real por año de inicio de la temporada.
const EUROPA_REAL = (() => {
  const r = {}, pon = (desde, hasta, club) => { for (let a = desde; a <= hasta; a++) r[a] = club; };
  pon(1955, 1959, 'Real Madrid'); pon(1960, 1961, 'Benfica'); pon(1962, 1962, 'Milan'); pon(1963, 1964, 'Inter'); pon(1965, 1965, 'Real Madrid');
  pon(1966, 1966, 'Celtic'); pon(1967, 1967, 'Manchester United'); pon(1968, 1968, 'Milan'); pon(1969, 1969, 'Feyenoord'); pon(1970, 1972, 'Ajax');
  pon(1973, 1975, 'Bayern Múnich'); pon(1976, 1977, 'Liverpool'); pon(1978, 1979, 'Nottingham Forest'); pon(1980, 1980, 'Liverpool'); pon(1981, 1981, 'Aston Villa');
  pon(1982, 1982, 'Hamburgo'); pon(1983, 1983, 'Liverpool'); pon(1984, 1984, 'Juventus'); pon(1985, 1985, 'Steaua de Bucarest'); pon(1986, 1986, 'Oporto');
  pon(1987, 1987, 'PSV Eindhoven'); pon(1988, 1989, 'Milan'); pon(1990, 1990, 'Estrella Roja'); pon(1991, 1991, 'Barcelona'); pon(1992, 1992, 'Marsella');
  pon(1993, 1993, 'Milan'); pon(1994, 1994, 'Ajax'); pon(1995, 1995, 'Juventus'); pon(1996, 1996, 'Borussia Dortmund'); pon(1997, 1997, 'Real Madrid');
  pon(1998, 1998, 'Manchester United'); pon(1999, 1999, 'Real Madrid'); pon(2000, 2000, 'Bayern Múnich'); pon(2001, 2001, 'Real Madrid'); pon(2002, 2002, 'Milan');
  pon(2003, 2003, 'Oporto'); pon(2004, 2004, 'Liverpool'); pon(2005, 2005, 'Barcelona'); pon(2006, 2006, 'Milan'); pon(2007, 2007, 'Manchester United');
  pon(2008, 2008, 'Barcelona'); pon(2009, 2009, 'Inter'); pon(2010, 2010, 'Barcelona'); pon(2011, 2011, 'Chelsea'); pon(2012, 2012, 'Bayern Múnich');
  pon(2013, 2013, 'Real Madrid'); pon(2014, 2014, 'Barcelona'); pon(2015, 2017, 'Real Madrid'); pon(2018, 2018, 'Liverpool'); pon(2019, 2019, 'Bayern Múnich');
  pon(2020, 2020, 'Chelsea'); pon(2021, 2021, 'Real Madrid'); pon(2022, 2022, 'Manchester City'); pon(2023, 2023, 'Real Madrid'); pon(2024, 2024, 'Paris Saint-Germain');
  return r;
})();
// Filas reales de liga de la base: [país, año, nivel, grupo, club, puesto, marca].
let REAL_LIGAS = null;
function filasReales(pais, anio) {
  if (!REAL_LIGAS) { REAL_LIGAS = new Map(); ((BASE && BASE.ligas) || []).forEach((x) => { const kk = x[0] + '|' + x[1]; if (!REAL_LIGAS.has(kk)) REAL_LIGAS.set(kk, []); REAL_LIGAS.get(kk).push(x); }); }
  return REAL_LIGAS.get(pais + '|' + anio) || [];
}
const puestoReal = (pais, anio, club) => { const x = filasReales(pais, anio).find((f) => f[4] === club && f[5]); return x ? x[5] : null; };
function campeonRealDe(pais, anio) {
  const xs = filasReales(pais, anio).filter((x) => x[2] === 1 && x[5] === 1);
  if (!xs.length) return null;
  const nacional = xs.find((x) => !x[3] || x[6] === 'campeón real');
  // Varias ligas regionales sin campeón nacional marcado: no hay con qué comparar.
  return nacional ? nacional[4] : xs.length === 1 ? xs[0][4] : null;
}
// Club real de un jugador en un año. Un último paso sin fecha de salida solo vale tres años: después no se sabe.
let JUG_REAL = null;
function clubReal(nombre, anio) {
  JUG_REAL ||= new Map(((BASE && BASE.jugadores) || []).map((j) => [j.n, j]));
  const j = JUG_REAL.get(nombre);
  if (!j) return null;
  let r = null;
  j.carrera.forEach((p, i) => {
    const hasta = p[3] != null ? p[3] : i + 1 < j.carrera.length ? j.carrera[i + 1][2] - 1 : p[2] + 3;
    if (p[2] <= anio && anio <= hasta) r = p[0];
  });
  return r;
}
const marcaDif = (real) => `<button type="button" class="dif" data-real="${esc(real)}" aria-label="Diferente a la realidad: ver qué pasó de verdad">≠</button>`;
const marcaSi = (sim, real) => (real && sim && real !== sim ? marcaDif(`De verdad: ${real}`) : '');
// Lo que la partida cambió de la historia en una temporada terminada. "grande" sale como noticia en Hoy.
const cacheDifs = new WeakMap();
function divergencias(V) {
  if (cacheDifs.has(V)) return cacheDifs.get(V);
  const xs = [];
  const eu = EUROPA_REAL[V.anio];
  if (V.europa && eu && V.europa !== eu) xs.push({ grande: true, titulo: `${V.europa} gana la ${nombreEuropa(V)} ${V.temporada}`, real: `De verdad la ganó el ${eu}.` });
  paisesDe(V).forEach((pais) => {
    const c = campeonDe(V, pais), real = campeonRealDe(pais, V.anio);
    if (c.campeon && real && c.campeon !== real) xs.push({ grande: ['España', 'Italia', 'Inglaterra'].includes(pais), titulo: `${c.campeon}, campeón de ${nombreLiga(V, pais)} ${V.temporada}`, real: `De verdad fue campeón el ${real}.` });
  });
  (V.mercado || []).filter((x) => x.tipo === 'fichaje' && nivel(x.niv) >= 560).forEach((x) => {
    const real = clubReal(x.jugador, V.anio + 1);
    if (real && real !== x.a) xs.push({ grande: nivel(x.niv) >= 640, titulo: `${x.jugador} deja el ${x.de} y ficha por el ${x.a} (${V.anio + 1})`, real: real === x.de ? `De verdad siguió en el ${x.de}.` : `De verdad jugó en el ${real}.`, jugador: x.jugador });
  });
  if (V.veranoHecho) cacheDifs.set(V, xs);
  return xs;
}

// ---------- Qué temporada se mira ----------
// verK = null sigue la temporada en curso; un número mira una temporada ya terminada (todo a la vista).
const temporadas = () => cerradas.concat(S && !cerradas.includes(S) ? [S] : []);
const VT = () => { const ts = temporadas(); return verK != null && ts[verK] ? ts[verK] : S; };
const cerradaV = (V) => V !== S || temporadaCerrada();
const rondasV = (V, tipo) => (V === S ? rondasVistas(tipo) : tipo === 'copa' ? V.R.C.rondas.length : V.R.EU ? V.R.EU.rondas.length : 0);
// Jornadas ya vistas de una liga: va al ritmo del calendario español (las de 34 o 42 jornadas, en proporción).
const vistasDe = (T, V) => (!T ? 0 : (V || S) === S ? Math.round(jornadasVistas() * T.resultados.length / 30) : T.resultados.length);
function selTemp() {
  const ts = temporadas();
  if (ts.length < 2) return '';
  const i = verK == null ? ts.length - 1 : verK;
  return `<select class="desplegable" data-accion="temporada" aria-label="Temporada">${ts.map((t, j) => `<option value="${j}"${j === i ? ' selected' : ''}>${t.temporada}${t === S && !temporadaCerrada() ? ' · en juego' : ''}</option>`).join('')}</select>`;
}

// ---------- Datos de cada país en una temporada ----------
const valorAnio = (x, anio) => { if (typeof x !== 'object' || x === null) return x; let v; Object.keys(x).map(Number).sort((a, b) => a - b).forEach((kk) => { if (anio >= kk) v = x[kk]; }); return v; };
const paisesDe = (V) => ['España'].concat((V.R.otros || []).map((o) => o.pais));
const otroEn = (V, pais) => (V.R.otros || []).find((o) => o.pais === pais);
const configPais = (pais) => (M.paises || []).find((p) => p.pais === pais);
const clubDe = (n) => M.clubes.find((c) => c.nombre === n);
const paisClub = (n) => (clubDe(n) || {}).pais;
// Las ligas de un país; "clave" es el nombre con el que cuentan sus partidos en las cifras de cada jugador.
function ligasDe(V, pais) {
  if (pais === 'España') return [{ grupo: 'Primera', nivel: 1, T: V.R.T, clave: 'Liga' }].concat(V.R.seg.map((s) => ({ grupo: s.grupo, nivel: 2, T: s.T, clave: 'Segunda' })));
  const o = otroEn(V, pais);
  return o ? o.ligas.map((l) => ({ grupo: l.grupo, nivel: l.nivel, T: l.T, clave: l.grupo })) : [];
}
const copaDe = (V, pais) => (pais === 'España' ? V.R.C : (otroEn(V, pais) || {}).C || null);
const reglasDe = (V, pais) => (pais === 'España' ? V.R.reglas : (otroEn(V, pais) || {}).reglas) || {};
const nombreLiga = (V, pais) => reglasDe(V, pais).liga || (pais === 'España' ? 'Primera División' : 'Liga');
const clavesTop = (V, pais) => ligasDe(V, pais).filter((l) => l.nivel === 1).map((l) => l.clave);
const golesLiga = (x, claves) => claves.reduce((s, kk) => s + ((x.por[kk] || {}).g || 0), 0);
function campeonDe(V, pais) {
  if (pais === 'España') return { campeon: V.campeon, sub: V.R.T.tabla[1].nombre, campeones: [] };
  const o = otroEn(V, pais) || {};
  return { campeon: o.campeon, sub: o.subcampeon, campeones: o.campeones || [] };
}
const figuraReal = (x) => !(x.j && x.j.relleno) && !esFicticio(x.nombre);
const mejorDe = (xs, f, minimo) => xs.filter((x) => x.pj >= (minimo || 1)).sort(f)[0] || null;
// Premios de un país: los del motor si su liga es única; si va por grupos, se calculan con sus ligas de arriba.
const cachePremiosDe = new WeakMap();
function premiosDe(V, pais) {
  if (V === S) return premiosDe0(V, pais);
  let m = cachePremiosDe.get(V); if (!m) cachePremiosDe.set(V, (m = new Map()));
  if (!m.has(pais)) m.set(pais, premiosDe0(V, pais));
  return m.get(pais);
}
function premiosDe0(V, pais) {
  const P = pais === 'España' ? V.R.premios : (otroEn(V, pais) || {}).premios;
  const claves = clavesTop(V, pais);
  const G = V.G.filter((x) => x.eq && x.eq.pais === pais && figuraReal(x));
  let zamora = P && P.zamora;
  if (zamora && !figuraReal(zamora)) {
    const porteros = ligasDe(V, pais).filter((l) => l.nivel === 1).flatMap((l) => l.T.jugadores)
      .filter((x) => x.pos === 'POR' && figuraReal(x));
    zamora = mejorDe(porteros, (a, b) => a.enc / a.pj - b.enc / b.pj || b.pj - a.pj, P.minZamora);
  }
  const pich = mejorDe(G.filter((x) => claves.some((kk) => x.por[kk])), (a, b) => golesLiga(b, claves) - golesLiga(a, claves) || a.pj - b.pj);
  return {
    pichichi: P && P.pichichi && figuraReal(P.pichichi) ? P.pichichi : pich && { nombre: pich.nombre, club: pich.club, g: golesLiga(pich, claves) },
    zamora,
    mejor: P && P.mejor && figuraReal(P.mejor) ? P.mejor : mejorDe(G, (a, b) => b.notaTemp - a.notaTemp, 15)
  };
}
// Jugadores de clubes de la partida que jugaron en una liga de primer nivel (los de Segunda no entran en las listas).
function figurasDe(V, pais) {
  const claves = Object.fromEntries(paisesDe(V).map((p) => [p, clavesTop(V, p)]));
  return V.G.filter((x) => figuraReal(x) && x.eq && (!pais || x.eq.pais === pais) && (claves[x.eq.pais] || []).some((kk) => x.por[kk]));
}
const nombreEuropa = (V) => (V.R && V.R.EU && V.R.EU.nombre) || Epoca.nombre('europa', null, V.anio) || 'Copa de Europa';
// Para los premios de época: ligas fuera de Europa, nacionalidades no europeas y grandes ligas (Bota de Oro con coeficiente).
const NO_EUROPA_LIGA = ['Argentina', 'Brasil'];
const NO_EUROPEOS = /Brasil|Argentina|Uruguay|Paraguay|Chile|Per[uú]|Colombia|Bolivia|Ecuador|Venezuela|M[eé]xico|Estados Unidos|Canad[aá]|Costa Rica|Honduras|Jamaica|Camer[uú]n|Nigeria|Ghana|Senegal|Costa de Marfil|Marruecos|Argelia|T[uú]nez|Egipto|Mal[ií]|Guinea|Congo|Sud[aá]frica|Liberia|Jap[oó]n|Corea|China|Australia|Ir[aá]n|Arabia/;
const GRANDES_LIGAS = ['España', 'Italia', 'Inglaterra', 'Alemania', 'Francia'];
// Los premios de una temporada terminada no cambian: se calculan una vez.
const cachePremios = new WeakMap();
// La temporada en curso también se guarda, mientras no llegue un estado nuevo (S cambia de objeto) ni se cierre:
// antes se recalculaba en cada llamada (370 veces al pintar, 6-10 segundos con unas temporadas jugadas).
let cachePremiosS = null;
function premiosMundo(V) {
  if (V !== S && cachePremios.has(V)) return cachePremios.get(V);
  if (V === S && cachePremiosS && cachePremiosS.S === S && cachePremiosS.cerrada === cerradaV(S)) return cachePremiosS.r;
  const r = premiosMundo0(V);
  if (V === S) cachePremiosS = { S, cerrada: cerradaV(S), r };
  return r;
}
function premiosMundo0(V) {
  const G = figurasDe(V);
  const r = {
    mejor: mejorDe(G, (a, b) => b.notaTemp - a.notaTemp, 15),
    goleador: mejorDe(G, (a, b) => b.g - a.g || a.pj - b.pj),
    asistente: mejorDe(G, (a, b) => b.a - a.a || b.g - a.g),
    portero: mejorDe(G.filter((x) => x.pos === 'POR'), (a, b) => a.enc / a.pj - b.enc / b.pj || b.pj - a.pj, 20),
    revelacion: mejorDe(G.filter((x) => Motor.edad(x.j, V.anio + 1) <= 21), (a, b) => b.notaTemp - a.notaTemp, 12)
  };
  // Los premios de verdad que existen ese año (Balón de Oro desde 1956, Bota de Oro desde 1967…), con sus reglas de entonces.
  const enEuropa = (x) => !NO_EUROPA_LIGA.includes(x.eq.pais), europeo = (x) => !x.j || !x.j.nacion || !NO_EUROPEOS.test(x.j.nacion);
  const porNota = (a, b) => b.notaTemp - a.notaTemp, joven = (x) => Motor.edad(x.j, V.anio + 1) <= 21;
  const goles = (x) => x.g * (V.anio >= 1996 && GRANDES_LIGAS.includes(x.eq.pais) ? 2 : V.anio >= 1996 ? 1.5 : 1);
  // El Balón de Oro no es solo la nota: pesan los títulos. Ganar la Copa de Europa, la liga o el Mundial sube al
  // candidato; así el mejor del mundo no gana dieciséis seguidos si su equipo no gana nada.
  const R = V.R || {}, ligas = new Set([R.T && R.T.tabla[0] && R.T.tabla[0].nombre].concat((R.otros || []).map((o) => o.campeon)).filter(Boolean));
  const finalEU = R.EU && cerradaV(V) ? R.EU.rondas[R.EU.rondas.length - 1].cruces[0] : null;
  const sel = (n) => sinTildes(n || '').replace('alemania federal', 'alemania').replace('rfa', 'alemania');
  const MU = R.MU && cerradaV(V) ? R.MU : null;
  const continentales = cerradaV(V) ? [R.EURO].concat(R.AMERICA || []).filter(Boolean) : [];
  // Porteros y defensas casi nunca lo ganan: necesitan un año mucho mejor que el de los atacantes.
  // Los títulos premian a quien los ganó de verdad: cuentan enteros para la figura del equipo, algo menos para sus
  // dos escuderos y poco para los demás (antes un suplente del campeón de Europa le quitaba el Balón a Messi).
  const puestoEn = new Map(), porEquipo = new Map();
  G.filter((x) => x.pj >= 15).forEach((x) => { if (!porEquipo.has(x.eq.nombre)) porEquipo.set(x.eq.nombre, []); porEquipo.get(x.eq.nombre).push(x); });
  porEquipo.forEach((xs) => xs.sort(porNota).forEach((x, i) => puestoEn.set(x, i)));
  const peso = (x) => { const i = puestoEn.has(x) ? puestoEn.get(x) : 9; return i === 0 ? 1 : i <= 2 ? 0.65 : 0.2; };
  // Y la liga donde se juega: brillar en una liga floja vale menos que hacerlo contra los mejores.
  const fuerzaLiga = {};
  if (V.fuerza) paisesDe(V).forEach((p) => { const fs = ligasDe(V, p).filter((l) => l.nivel === 1).flatMap((l) => l.T.tabla.map((t) => V.fuerza[t.nombre] || 0)).sort((a, b) => b - a).slice(0, 4); if (fs.length) fuerzaLiga[p] = fs.reduce((a, b) => a + b, 0) / fs.length; });
  const mejorLiga = Math.max(0, ...Object.values(fuerzaLiga));
  // Un monstruo de verdad (Pelé en el Santos) es el mejor juegue donde juegue: la liga floja casi no le resta (Anthony: "al Rei no se le nota").
  const descuento = (x) => (fuerzaLiga[x.eq.pais] ? Math.min(0.6, Math.max(0, (mejorLiga - fuerzaLiga[x.eq.pais]) / 150)) * (1 - Math.max(0, Math.min(0.85, (nivelEn(x) - 860) / 100))) : 0);
  // Y la clase: el Balón de Oro va a un jugador grande de verdad. A igual temporada pesa quién es mejor, y los títulos
  // cuentan menos para un jugador corriente del equipo campeón (antes lo ganaba un medio de 680 con seis goles).
  const nivelEn = (x) => { const t = x.j && (x.j.carrera || []).find((y) => y.temporada === V.temporada); return nivel(t && t.niv ? t.niv : x.j ? x.j.niv : 0); };
  // La clase desempata, no decide: con ±0,6 bastaba ser el de más nivel para ganarlo sin títulos (queja de Anthony:
  // Ronaldo con 47 goles y nada ganado por delante de Raúl con 28, la liga y la Copa de Europa siendo la figura).
  // Por abajo pesa más (Anthony, 1977: Souness, Currie y Bell, de 700, por delante de Cruyff porque su equipo arrasaba;
  // 2026-11-16 más aún: "¿quién diablos es Souness y por qué va por dos Balones?").
  const clase = (x) => { const n = nivelEn(x); return n >= 800 ? Math.min(0.2, (n - 800) / 500) : Math.max(-1, (n - 800) / 120); }, talla = (x) => Math.max(0.45, Math.min(1, (nivelEn(x) - 600) / 180));
  // El Balón de Oro mira lo mismo que el de verdad, en su orden:
  // 1) el rendimiento individual y lo decisivo que fue (nota, goles, asistencias y goles en la Copa de Europa);
  // 2) lo que ganó su equipo (Copa de Europa, liga, Mundial, Eurocopa o Copa América, otras copas);
  // 3) la clase del jugador y el juego limpio (las expulsiones ya bajan la nota; casi no pesa).
  const otrosTitulos = new Map(), sumaT = (club, v) => { if (club) otrosTitulos.set(club, (otrosTitulos.get(club) || 0) + v); };
  if (cerradaV(V)) {
    paisesDe(V).forEach((p) => { const C = copaDe(V, p); if (C) sumaT(C.campeon, 0.08); });
    [['UEFA', 0.14], ['RECOPA', 0.12], ['LIB', 0.18], ['INTER', 0.06], ['SUPER', 0.03]].forEach(([k, v]) => { if (R[k]) sumaT(R[k].campeon, v); });
  }
  const golesEU = (x) => (x.por && x.por.Europa ? x.por.Europa.g || 0 : 0);
  // Defensas y porteros: lo normal es que lo ganen medios y delanteros, así que parten con desventaja. Pero un monstruo
  // de su puesto (Beckenbauer, Baresi, Yashin) que además lo gana todo pierde ese lastre y recibe un extra por títulos,
  // que es su manera de ser decisivo (no puede sumar por goles). Pedido por Anthony.
  const atras = (x) => x.pos === 'POR' || x.pos === 'DEF';
  const monstruo = (x) => atras(x) ? Math.max(0, Math.min(1, (nivelEn(x) - 740) / 140)) : 0;
  const ganado = (x) => Math.min(1, colectivoBase(x) / 0.6);
  const lastre = (x) => (x.pos === 'POR' ? 0.7 : x.pos === 'DEF' ? 0.25 : 0) * (1 - monstruo(x) * ganado(x));
  // El Mundial (Anthony: "no es serio que alguien meta 7 u 8 en un Mundial, lo gane y no pase nada"): goles, asistencias
  // y nota en el torneo suben al jugador, y el mejor del torneo suma algo más. Ganarlo cuenta según lo clave que fue en su selección.
  const porNombreMU = new Map(); if (MU) (MU.jugadores || []).forEach((p) => { if (!porNombreMU.has(p.n)) porNombreMU.set(p.n, []); porNombreMU.get(p.n).push(p); });
  const enMU = (x) => { if (!MU || !x.j) return null; const ps = porNombreMU.get(x.nombre) || []; return ps.find((p) => sel(p.eq) === sel(x.j.nacion)) || ps[0] || null; };
  const mejorMU = MU ? (MU.jugadores || []).filter((p) => p.pj >= 5).sort((a, b) => b.nota - a.nota)[0] : null;
  const mundialInd = (x) => { const p = enMU(x); if (!p) return 0; return Math.min(0.75, Math.min(0.4, 0.055 * p.g) + Math.min(0.12, 0.03 * p.a) + (p.pj >= 3 ? Math.max(0, p.nota - 7) * 0.2 : 0) + (mejorMU && mejorMU.n === p.n ? 0.15 : 0)); };
  const pesoSel = (x) => { const p = enMU(x); if (!p) return Math.max(0.3, peso(x)); const i = (MU.jugadores || []).filter((q) => q.eq === p.eq && q.pj >= 3).sort((a, b) => b.nota - a.nota).findIndex((q) => q.n === p.n); return i === 0 ? 1 : i >= 0 && i <= 2 ? 0.7 : 0.35; };
  // Una nota altísima de un jugador corriente suele ser su equipo, que arrasa: por encima de 8,5 cuenta según su talla.
  const notaB = (x) => x.notaTemp > 8.5 ? 8.5 + (x.notaTemp - 8.5) * Math.max(0.3, Math.min(1, (nivelEn(x) - 600) / 300)) : x.notaTemp;
  // Una temporada increíble (Anthony: el mejor crack gana si su año es increíble, aunque su equipo no gane): los goles
  // cuentan más (68 de Pelé no pueden valer lo mismo que 35) y una nota de leyenda suma aparte.
  const historico = (x) => Math.min(0.4, Math.max(0, notaB(x) - 9.4));
  const individual = (x) => notaB(x) + historico(x) + Math.min(0.4, (x.g || 0) / 160) + Math.min(0.2, (x.a || 0) / 150) + Math.min(0.2, golesEU(x) / 45) - lastre(x) + 0.25 * monstruo(x) * ganado(x) + mundialInd(x) - descuento(x);
  const colectivoBase = (x) => talla(x) * peso(x) * ((ligas.has(x.eq.nombre) && cerradaV(V) ? 0.3 : 0)
    + (finalEU ? (R.EU.campeon === x.eq.nombre ? 0.55 : (finalEU.a === x.eq.nombre || finalEU.b === x.eq.nombre) ? 0.15 : 0) : 0)
    + (otrosTitulos.get(x.eq.nombre) || 0)
    // El doblete (liga y Copa de Europa) es el año grande de verdad: su figura parte como favorita (Anthony, 2026-11-16).
    + (finalEU && R.EU.campeon === x.eq.nombre && ligas.has(x.eq.nombre) && cerradaV(V) ? 0.2 : 0))
    + (MU && x.j && x.j.nacion ? (sel(MU.campeon) === sel(x.j.nacion) ? 0.5 : sel(MU.subcampeon) === sel(x.j.nacion) ? 0.15 : 0) * pesoSel(x) : 0)
    + (typeof Continentales !== 'undefined' ? Continentales.bonus(continentales, x.nombre, peso(x)) : 0);
  const colectivo = (x) => colectivoBase(x) * (1 + 0.25 * monstruo(x));  // extra de defensa monstruo a la mitad desde 2026-11-16 (Beckenbauer segundo con 6 goles)
  const memoMerito = new Map();  // se ordena con él: sin memoria se recalculaba miles de veces
  const merito = (x) => { let v = memoMerito.get(x); if (v === undefined) { v = individual(x) + colectivo(x) + clase(x); memoMerito.set(x, v); } return v; };
  r.meritoDe = (nombre) => { const o = G.filter((x) => x.pj >= 15).sort(porMerito), i = o.findIndex((x) => x.nombre === nombre), x = o[i]; return x ? { puesto: i + 1, nota: x.notaTemp, nivel: nivelEn(x), individual: individual(x), colectivo: colectivo(x), clase: clase(x) } : null; };
  const porMerito = (a, b) => merito(b) - merito(a);
  // La votación (Anthony: 30 nominados y un sistema de votos): los 30 de más mérito entran en la lista y votan 100
  // periodistas. Cada uno ve el año a su manera (algo de azar) y tira un poco por los de su país; da 5-4-3-2-1 puntos
  // a sus cinco (6-4-3-2-1 desde 2007). Gana el que más puntos suma. Siempre sale igual para la misma temporada.
  const filtroGran = (q) => (x) => q === 'europeos' ? europeo(x) && enEuropa(x) : q === 'club europeo' ? enEuropa(x) : true;
  const votos = new Map();
  const votar = (q) => {
    if (votos.has(q || '')) return votos.get(q || '');
    const lista = G.filter((x) => x.pj >= 15 && filtroGran(q)(x)).sort(porMerito).slice(0, 30);
    let h = 2166136261; for (const ch of `${V.temporada}|${q || ''}|${lista.map((x) => x.nombre).join(',')}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
    const azar = () => { h += 0x6D2B79F5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const normal = () => Math.sqrt(-2 * Math.log(azar() + 1e-12)) * Math.cos(2 * Math.PI * azar());
    // Un periodista por país, como el de verdad: antes salían de los países de los nominados y, si eran casi todos ingleses, votaban ingleses.
    const naciones = [...new Set(lista.map((x) => (x.j && x.j.nacion) || '').concat(paisesDe(V)).filter(Boolean))];
    // Cansancio del votante: al que lo ha ganado los tres últimos años le cuesta más convencer (Cruyff no lo gana ocho de nueve).
    const previos = temporadas().filter((T) => T !== V && cerradaV(T) && T.anio < V.anio && T.anio >= V.anio - 3).map((T) => { try { return (premiosMundo(T).ganadorMejor || {}).nombre; } catch (e) { return null; } });
    const cansancio = (n) => 0.1 * previos.filter((p) => p === n).length;
    const reparto = V.anio >= 2007 ? [6, 4, 3, 2, 1] : [5, 4, 3, 2, 1];
    const filas = lista.map((x) => ({ x, m: merito(x), puntos: 0, primeros: 0, votantes: 0 }));
    for (let k = 0; k < 100; k++) {
      const pais = naciones[Math.floor(azar() * naciones.length)];
      filas.map((f) => ({ f, v: f.m - cansancio(f.x.nombre) + 0.22 * normal() + (f.x.j && f.x.j.nacion === pais ? 0.25 : 0) })).sort((a, b) => b.v - a.v).slice(0, 5)
        .forEach(({ f }, i) => { f.puntos += reparto[i]; f.votantes++; if (i === 0) f.primeros++; });
    }
    const out = filas.sort((a, b) => b.puntos - a.puntos || b.primeros - a.primeros || b.m - a.m);
    votos.set(q || '', out); return out;
  };
  const calc = {
    balon: (q) => (votar(q)[0] || {}).x || null,
    bota: () => mejorDe(G.filter(enEuropa), (a, b) => goles(b) - goles(a) || a.pj - b.pj),
    fifa: () => (votar(null)[0] || {}).x || null, onze: () => mejorDe(G.filter(enEuropa), porNota, 15),
    golden: () => mejorDe(G.filter((x) => enEuropa(x) && joven(x)), porNota, 12), kopa: () => r.revelacion, yashin: () => r.portero
  };
  const linea = { bota: (j) => `${j.g} goles${V.anio >= 1996 ? ` · ${goles(j)} puntos` : ''}`, yashin: (j) => `${j.enc} goles en ${j.pj} partidos` };
  r.oficiales = Epoca.premios(V.anio).filter((p) => calc[p.id]).map((p) => ({ nombre: p.nombre, nota: p.nota, j: calc[p.id](p.quien), linea: linea[p.id] || ((j) => `nota ${j.notaTemp.toFixed(2)}`) })).filter((x) => x.j);
  // El podio del gran premio del año y por qué ganó.
  try {
    const gran = Epoca.premios(V.anio).find((p) => p.id === 'balon' || p.id === 'fifa');
    const vt = votar(gran && gran.id === 'balon' ? gran.quien : null);
    r.nominados = vt.map(({ x, puntos, primeros, votantes }) => { const p = enMU(x); return { nombre: x.nombre, club: x.club, nacion: (x.j && x.j.nacion) || '', pos: x.pos, g: x.g, a: x.a, nota: x.notaTemp, puntos, primeros, votantes, nivel: nivelEn(x), individual: individual(x), colectivo: colectivo(x), clase: clase(x), mundial: p ? { g: p.g, a: p.a, eq: p.eq } : null }; });
    r.podio = r.nominados.slice(0, 3);
    // Y si hubieran contado todos (Anthony: "algo que diga qué pasaría si se contaran no europeos"), como hizo France Football en 2015 con Pelé.
    if (gran && gran.quien && gran.quien !== 'todos') { const ab = votar(null).slice(0, 3).map(({ x, puntos }) => ({ nombre: x.nombre, club: x.club, nacion: (x.j && x.j.nacion) || '', puntos })); if (ab.length) r.abierto = { podio: ab, cambia: !vt[0] || ab[0].nombre !== vt[0].x.nombre }; }
    // Quien no podía ganarlo por la regla de la época (Anthony: "Rivelino, la mejor nota del mundo, y ni podio").
    if (gran && gran.quien) { const f = filtroGran(gran.quien), fuera = G.filter((x) => x.pj >= 15 && !f(x)).sort(porMerito)[0]; if (fuera && merito(fuera) > merito(vt[0].x)) r.fueraRegla = { nombre: fuera.nombre, club: fuera.club, nota: fuera.notaTemp, regla: gran.quien === 'europeos' ? 'hasta 1995 solo podían ganarlo los europeos que jugaban en Europa' : 'entonces solo podían ganarlo los que jugaban en Europa' }; }
  } catch (e) { r.podio = []; }
  r.nombreMejor = (Epoca.premios(V.anio).find((p) => p.id === 'balon' || p.id === 'fifa') || {}).nombre || 'Mejor jugador del mundo';
  r.ganadorMejor = (r.oficiales.find((x) => x.nombre === r.nombreMejor) || {}).j || r.mejor;
  cachePremios.set(V, r);
  return r;
}
// Ascensos y descensos de la primera categoría de un país.
function ascensosDe(V, pais) {
  const mov = V.movimientos || [], nombres = (xs) => xs.map((m) => m.club);
  if (pais === 'España') return { suben: nombres(mov.filter((m) => m.a === 'Primera' && !m.pais)), bajan: nombres(mov.filter((m) => m.a === 'Segunda' && !m.de && !m.pais)) };
  const xs = mov.filter((m) => m.pais === pais), P = configPais(pais) || {};
  if (ligasDe(V, pais).some((l) => l.nivel === 2)) return { suben: nombres(xs.filter((m) => m.sube && !m.de)), bajan: nombres(xs.filter((m) => !m.sube && m.a !== P.abajo)) };
  return { suben: nombres(xs.filter((m) => m.de)), bajan: nombres(xs.filter((m) => !m.sube)) };
}
// Goles y asistencias de unas ligas en lo que va de temporada.
function golesEnMarcha(V, filtro, ligasFiltro) {
  const t = new Map();
  paisesDe(V).filter((p) => !filtro || p === filtro).forEach((pais) => ligasDe(V, pais).filter((l) => (ligasFiltro ? ligasFiltro.includes(l.grupo) : l.nivel === 1)).forEach((l) => {
    l.T.resultados.slice(0, vistasDe(l.T, V)).flat().forEach((m) => m.eventos.forEach((e) => {
      if (e.tipo !== 'gol' && e.tipo !== 'pen') return;
      const club = e.lado === 0 ? m.local : m.visita;
      const suma = (quien, campo) => { const key = quien + '|' + club; const x = t.get(key) || { nombre: quien, club, pais, g: 0, a: 0 }; x[campo]++; t.set(key, x); };
      suma(e.quien, 'g'); if (e.asist) suma(e.asist, 'a');
    }));
  }));
  return [...t.values()];
}

// ---------- Piezas ----------
const colorClub = (n) => { const c = INFO.clubes[n]; return c ? `<span class="color" style="background:linear-gradient(90deg, ${c.c1} 50%, ${c.c2} 50%)" aria-hidden="true"></span>` : '<span class="color" aria-hidden="true"></span>'; };
const botonClub = (n) => `<button type="button" class="club" data-c="${esc(n)}">${colorClub(n)}<span>${esc(n)}</span></button>`;
const nombreJ = (n) => `<button type="button" class="nombre" data-j="${esc(n)}">${esc(n)}</button>${esFicticio(n) ? '<span title="Jugador inventado: no hay datos de esta plantilla">*</span>' : ''}`;
const premio = (titulo, j, linea) => (j ? `<div class="premio"><span>${titulo}</span><b>${nombreJ(j.nombre)}</b><small>${esc(j.club)}${paisClub(j.club) ? ' (' + esc(paisClub(j.club)) + ')' : ''} · ${linea(j)}</small></div>` : '');
const cachorro = (txt) => txt; // texto tal cual (para que se lea igual en el código que en la página)
const goleadorFila = (j, i, cifra, extra) => `<div class="goleador"><span class="n">${i + 1}</span><span class="quien">${nombreJ(j.nombre)}<small>${esc(j.club)}${extra ? ' · ' + extra : ''}</small></span><span class="cifra">${cifra}</span></div>`;
function incidencias(m) {
  return m.eventos.filter((e) => e.tipo === 'gol' || e.tipo === 'pen' || e.tipo === 'roja').map((e) =>
    e.tipo === 'roja' ? `roja a ${esc(corto(e.quien))} ${e.min}'` : `${esc(corto(e.quien))} ${e.min}'${e.tipo === 'pen' ? ' (p)' : ''}`).join(', ');
}
// Cada partido se puede abrir en su hoja: se guarda una referencia por número.
const PARTIDOS = new Map();
let numP = 0;
const regP = (m, comp) => { while (!m._id || (PARTIDOS.has(m._id) && PARTIDOS.get(m._id).m !== m)) m._id = ++numP; PARTIDOS.set(m._id, { m, comp }); return m._id; };
const selloDerbi = (m) => (m.derbi ? `<span class="sello">${esc(m.derbi)}</span> ` : '');
const partidos = (ms, comp) => ms.map((m) => `<button type="button" class="partido" data-partido="${regP(m, comp)}"><span>${esc(m.local)}</span><b>${m.ga}-${m.gb}</b><span>${esc(m.visita)}</span></button><div class="goles-partido">${selloDerbi(m)}${incidencias(m) || 'Sin goles'}</div>`).join('');
function fichaPartido(id) {
  const x = PARTIDOS.get(id);
  if (!x) return '<div class="vacio">Partido no encontrado.</div>';
  const m = x.m, ico = { gol: '⚽', pen: '⚽', roja: '🟥', amarilla: '🟨', lesion: '✚', penFallado: '✗' };
  const txt = (e) => e.tipo === 'gol' ? `${nombreJ(e.quien)}${e.asist ? `<small> asist. ${esc(corto(e.asist))}</small>` : ''}` : e.tipo === 'pen' ? `${nombreJ(e.quien)} <small>de penalti</small>` : e.tipo === 'roja' ? `${nombreJ(e.quien)} <small>expulsado</small>` : e.tipo === 'amarilla' ? `${nombreJ(e.quien)} <small>amarilla</small>` : e.tipo === 'lesion' ? `${nombreJ(e.quien)} <small>se lesiona${e.semanas ? ` · ${e.semanas} semana${e.semanas > 1 ? 's' : ''} de baja` : ''}</small>` : `${nombreJ(e.quien)} <small>falla un penalti</small>`;
  const ev = (m.eventos || []).filter((e) => ico[e.tipo]).map((e) => `<div class="evento ${e.lado ? 'visita' : ''}"><span class="min">${e.min}'</span><span>${ico[e.tipo]}</span><span>${txt(e)}</span></div>`).join('');
  const est = (m.estilos || []).map((k, i) => [(m.dibujos || [])[i], Motor.NOMBRE_ESTILO[k] || k].filter(Boolean).join(' · '));
  const gana = m.ga > m.gb ? m.local : m.gb > m.ga ? m.visita : null;
  return `<div class="arriba"><div><div class="sub">${esc(x.comp || 'Partido')}${m.derbi ? ' · ' + esc(m.derbi) : ''}</div><h1>${gana ? `Gana el ${esc(gana)}` : 'Empate'}</h1></div><div class="botones-hoja"><button type="button" class="redondo" data-cerrar aria-label="Cerrar">✕</button></div></div>`
    + `<div class="marcador"><div>${botonClub(m.local)}${est[0] ? `<small>${esc(est[0])}</small>` : ''}</div><b>${m.ga}-${m.gb}</b><div>${botonClub(m.visita)}${est[1] ? `<small>${esc(est[1])}</small>` : ''}</div></div>`
    + (x.once ? `<div class="recortes"><h2>Once titular · ${esc(x.once.club)}</h2><p>${x.once.nombres.map(nombreJ).join(' · ')}</p></div>` : '')
    + cronologia(m)
    + `<div class="eventos">${ev || '<div class="vacio">Sin goles ni incidencias.</div>'}</div>`
    + caraACara(m);
}
// Línea del partido: los goles de cada equipo en su minuto.
function cronologia(m) {
  const ev = (m.eventos || []).filter((e) => e.tipo === 'gol' || e.tipo === 'pen' || e.tipo === 'roja');
  if (!ev.length) return '';
  const fin = Math.max(90, ...ev.map((e) => e.min));
  const marca = (e) => `<span class="${e.tipo === 'roja' ? 'roja' : 'gol'}" style="left:${(100 * e.min / fin).toFixed(1)}%" title="${esc(corto(e.quien))} ${e.min}'"></span>`;
  return `<div class="cronologia" aria-hidden="true"><div class="pista">${ev.filter((e) => !e.lado).map(marca).join('')}</div><div class="medio"><span>0'</span><span>45'</span><span>${fin}'</span></div><div class="pista">${ev.filter((e) => e.lado).map(marca).join('')}</div></div>`;
}
// Todo lo que se han jugado estos dos clubes en la partida.
function caraACara(m0) {
  const a = m0.local, b = m0.visita, xs = [];
  for (const x of todosPartidos()) if (x.m !== m0 && ((x.m.local === a && x.m.visita === b) || (x.m.local === b && x.m.visita === a))) xs.push(x);
  if (!xs.length) return `<div class="palmares"><span class="rotulo">Cara a cara en la partida</span><div><span class="vacio">Es el primer partido entre ellos.</span><span></span></div></div>`;
  let ga = 0, e = 0, gb = 0;
  xs.forEach(({ m }) => { const fa = m.local === a ? m.ga : m.gb, fb = m.local === a ? m.gb : m.ga; if (fa > fb) ga++; else if (fa < fb) gb++; else e++; });
  return `<div class="palmares"><span class="rotulo">Cara a cara en la partida</span><div class="h2h"><span><b>${ga}</b> ${esc(corto(a))}</span><span><b>${e}</b> empates</span><span><b>${gb}</b> ${esc(corto(b))}</span></div>${xs.slice(-6).reverse().map(({ m, V, comp }) => `<button type="button" class="fila-btn" data-partido="${regP(m, comp + ' ' + V.temporada)}"><span>${esc(m.local)} – ${esc(m.visita)} <small>${esc(comp)} ${V.temporada}</small></span><span>${m.ga}-${m.gb}</span></button>`).join('')}</div>`;
}
function cruces(ro) {
  const club = (n, c) => `<span class="${c.ganador === n ? 'gana' : ''}">${esc(n)}</span>`;
  // Fase de grupos: la tabla de cada grupo y debajo sus partidos (ida · vuelta).
  if (ro.grupos) return ro.grupos.map((g) => `<div class="grupo"><h4>${esc(g.nombre)}</h4><table class="tabla mini"><thead><tr><th></th><th>Equipo</th><th>PJ</th><th>G</th><th>E</th><th>P</th><th>GF</th><th>GC</th><th>Pts</th></tr></thead><tbody>${g.tabla.map((t, i) => `<tr class="${t.pasa ? 'pasa' : ''}"><td>${i + 1}</td><td>${esc(t.nombre)}</td><td>${t.pj}</td><td>${t.g}</td><td>${t.e}</td><td>${t.p}</td><td>${t.gf}</td><td>${t.gc}</td><td><b>${t.pts}</b></td></tr>`).join('')}</tbody></table>${ro.cruces.filter((c) => c.grupo === g.nombre).map((c) => `<div class="cruce"><span>${esc(c.a)} – ${esc(c.b)}</span><span>${marcadorCruce(c)}</span></div>`).join('')}</div>`).join('');
  return ro.cruces.map((c) => `<div class="cruce"><span>${club(c.a, c)}${c.b ? ` – ${club(c.b, c)}` : ''}</span><span>${marcadorCruce(c)}</span></div>`).join('');
}

// Todos los partidos ya jugados de la partida (ligas, copas y Copa de Europa), para buscar cara a cara y tripletes.
function* todosPartidos() {
  for (const V of temporadas()) {
    for (const pais of paisesDe(V)) {
      for (const l of ligasDe(V, pais)) { const n = vistasDe(l.T, V); for (let i = 0; i < n; i++) for (const m of l.T.resultados[i]) yield { m, V, comp: l.nivel === 1 ? nombreLiga(V, pais) : l.grupo }; }
      const C = copaDe(V, pais);
      if (C) {
        const n = cerradaV(V) ? C.rondas.length : pais === 'España' ? rondasVistas('copa') : Math.round(rondasVistas('copa') * C.rondas.length / Math.max(1, S.R.C.rondas.length));
        for (const ro of C.rondas.slice(0, n)) for (const c of ro.cruces) for (const m of c.partidos || []) if (m.local) yield { m, V, comp: C.nombre };
      }
    }
    const EU = V.R.EU;
    if (EU) { const n = cerradaV(V) ? EU.rondas.length : rondasVistas('europa'); for (const ro of EU.rondas.slice(0, n)) for (const c of ro.cruces) for (const m of c.partidos || []) if (m.local) yield { m, V, comp: 'Copa de Europa' }; }
  }
}
// Color de un club para líneas de gráficos (si el primero es casi blanco, el segundo).
const colorLinea = (n, i) => { const c = INFO.clubes[n] || {}, claro = (h) => /^#?[EFef][0-9A-Fa-f]/.test(String(h || '').replace('#', '')); return c.c1 && !claro(c.c1) ? c.c1 : c.c2 && !claro(c.c2) ? c.c2 : ['#9E2A1F', '#1F5E9E', '#2F7A3E', '#B07A12', '#6A3D9A', '#555'][i % 6]; };
// Gráfico de líneas sencillo en SVG. invertir: el 1 arriba (posiciones).
function grafLineas(series, maxY, invertir, etiquetaY) {
  const W = 600, H = 220, iz = 28, de = 135, ar = 10, ab = 22, nX = Math.max(...series.map((x) => x.v.length));
  if (nX < 2) return '<div class="vacio">Hace falta más de una jornada.</div>';
  const X = (i) => iz + i * (W - iz - de) / (nX - 1), Y = (v) => ar + (invertir ? (v - 1) / Math.max(1, maxY - 1) : 1 - v / Math.max(1, maxY)) * (H - ar - ab);
  const ejes = [invertir ? 1 : 0, invertir ? maxY : maxY].map((v) => `<text x="${iz - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`).join('');
  const lin = series.map((sr) => `<polyline fill="none" stroke="${sr.color}" stroke-width="2.5" stroke-linejoin="round" points="${sr.v.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}"/><circle cx="${X(sr.v.length - 1)}" cy="${Y(sr.v[sr.v.length - 1])}" r="3.5" fill="${sr.color}"/>`).join('');
  // Etiquetas al final de cada línea, separadas para que no se pisen.
  const fin = series.map((sr) => ({ sr, y: Y(sr.v[sr.v.length - 1]) })).sort((a, b) => a.y - b.y);
  fin.forEach((f, i) => { if (i && f.y - fin[i - 1].y < 13) f.y = fin[i - 1].y + 13; });
  const etq = fin.map((f) => `<text x="${X(nX - 1) + 8}" y="${f.y + 4}" fill="${f.sr.color}" class="etq">${esc((f.sr.club ? f.sr.nombre : corto(f.sr.nombre)).slice(0, 18))}</text>`).join('');
  return `<svg class="grafico-lineas" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(etiquetaY)}"><line x1="${iz}" y1="${H - ab}" x2="${W - de}" y2="${H - ab}" class="eje"/>${ejes}<text x="${iz}" y="${H - 6}">J1</text><text x="${W - de}" y="${H - 6}" text-anchor="end">J${nX}</text>${lin}${etq}</svg>`;
}

// ---------- Seguidos ★ (en este navegador) ----------
const CLAVE_SIGUES = 'universo-futbol-sigues';
let sigues = [];
try { sigues = JSON.parse(localStorage.getItem(CLAVE_SIGUES) || '[]'); } catch (e) { sigues = []; }
if (!Array.isArray(sigues)) sigues = [];
const siguiendo = (tipo, n) => sigues.some((x) => x.tipo === tipo && x.n === n);
function alternarSigue(tipo, n) {
  sigues = siguiendo(tipo, n) ? sigues.filter((x) => !(x.tipo === tipo && x.n === n)) : sigues.concat([{ tipo, n }]);
  try { localStorage.setItem(CLAVE_SIGUES, JSON.stringify(sigues)); } catch (e) { /* solo en esta visita */ }
}

// ---------- Pintar ----------
let seccion = 'hoy';
function pintar() {
  pintarMandos();
  if (!S) return;
  $('cargando').hidden = true;
  if (verK != null && !temporadas()[verK]) verK = null;
  $('temporadaTxt').textContent = S.temporada; ponerEra(seccion === 'comp' ? VT().anio : S.anio);
  $('progresoBar').style.width = `${Math.round(100 * ((fin || finDeTemporada()) ? 1 : Math.min(1, jornadasVistas() / 30)))}%`;
  $('fechaTxt').textContent = fin ? 'Fin de la partida' : finDeTemporada() ? `Temporada terminada · verano de ${S.anio + 1}` : fechaDe(paso());
  document.querySelectorAll('#navegar button').forEach((b) => {
    if (b.dataset.s === seccion) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    b.classList.toggle('nuevo', nuevoEn.has(b.dataset.s));
  });
  ['hoy', 'comp', 'mundo', 'historia'].forEach((s) => ($('s-' + s).hidden = s !== seccion));
  ({ hoy: pintarHoy, comp: pintarComp, mundo: pintarMundo, historia: pintarHistoria })[seccion]();
  plegar($('s-' + seccion));
}
// Las listas largas de las tarjetas enseñan las 5 primeras filas y un botón para ver todo (se recuerda lo abierto).
const abiertas = new Set();
function plegar(raiz) {
  if (!raiz) return;
  raiz.querySelectorAll('.columnas > .caja').forEach((caja) => {
    const filas = [...caja.children].filter((x) => x.matches('.resultado, .goleador, .momento'));
    const rot = caja.querySelector('.rotulo'), clave = rot ? rot.textContent.replace(/\d+/g, '') : '';
    if (filas.length <= 6 || abiertas.has(clave) || caja.querySelector('.ver-todo')) return;
    const max = caja.classList.contains('lideres') ? 8 : 5;
    if (filas.length <= max + 1) return;
    filas.slice(max).forEach((f) => f.classList.add('plegado'));
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'ver-todo'; b.textContent = `Ver todo (${filas.length})`;
    b.addEventListener('click', () => { abiertas.add(clave); filas.forEach((f) => f.classList.remove('plegado')); b.remove(); });
    caja.appendChild(b);
  });
}
function marcarNuevo(xs) { xs.forEach((x) => { if (x !== seccion) nuevoEn.add(x); }); }

// Mandos de tiempo: una semana, un mes, la temporada entera (se para sola en los momentos grandes) y pausa.
function pintarMandos() {
  const t = $('tiempo');
  if (!S || ocupado && !jugando) {
    t.innerHTML = `<button type="button" class="grande" disabled>${S ? 'Simulando…' : 'Preparando…'}</button>`;
    return;
  }
  if (fin || (finDeTemporada() && !hayOtra())) { t.innerHTML = `<button type="button" class="grande" disabled>Fin de la partida · ${TEMPORADAS} temporadas</button>`; return; }
  if (finDeTemporada()) { t.innerHTML = `<button type="button" class="grande" data-tiempo="siguiente">Empezar la temporada ${Mundo.temporadaTxt(S.anio + 1)}</button>`; return; }
  const b = (id, txt, activo) => `<button type="button" data-tiempo="${id}" aria-pressed="${activo}">${txt}</button>`;
  t.innerHTML = b('semana', 'Semana', false) + b('mes', 'Mes', jugando && modo === 'mes') + b('temporada', jugando && modo === 'temporada' && rapido ? 'Temp. ×3' : 'Temporada', jugando && modo === 'temporada') + b('fin', 'Final', false) + b('pausa', 'Pausa', !jugando);
}

// ---------- Hoy: el periódico de la época ----------
// Las grandes noticias de la semana en todas las ligas: goleadas, tripletes, líderes nuevos.
function historiasSemana() {
  const V = S, out = [], n30 = jornadasVistas();
  paisesDe(V).forEach((pais) => {
    const top = ligasDe(V, pais).filter((l) => l.nivel === 1);
    top.forEach((l) => {
      const T = l.T, n = vistasDe(T, V), nAntes = Math.round((n30 - 1) * T.resultados.length / 30);
      if (!n || n === nAntes || paso().tipo !== 'jornada') return;
      const pv = reglasDe(V, pais).puntosVictoria;
      const etiqueta = top.length > 1 ? l.grupo : nombreLiga(V, pais);
      T.resultados.slice(nAntes, n).flat().forEach((m) => {
        const porJ = {};
        m.eventos.forEach((e) => { if (e.tipo === 'gol' || e.tipo === 'pen') porJ[e.quien] = (porJ[e.quien] || 0) + 1; });
        Object.entries(porJ).forEach(([q, g]) => {
          if (siguiendo('j', q)) out.push({ peso: 9 + g, seccion: '★ Sigues', titular: `${q} marca ${g === 1 ? 'un gol' : g + ' goles'}`, texto: `${m.local} ${m.ga}-${m.gb} ${m.visita}.`, jugador: q });
          if (g < 3) return;
          const club = m.eventos.find((e) => e.quien === q).lado === 0 ? m.local : m.visita;
          out.push({ peso: 4 + g * 2 + (S.cracks.has(q) ? 6 : 0), seccion: etiqueta, titular: `${q} marca ${['', '', '', 'tres', 'cuatro', 'cinco', 'seis'][g] || g} goles con el ${club}`, texto: `${m.local} ${m.ga}-${m.gb} ${m.visita}.`, jugador: q });
        });
        [m.local, m.visita].filter((c) => siguiendo('c', c)).forEach((c) => {
          const gf = c === m.local ? m.ga : m.gb, gc = c === m.local ? m.gb : m.ga;
          out.push({ peso: 6, seccion: '★ Sigues', titular: `${c}: ${gf > gc ? 'victoria' : gf < gc ? 'derrota' : 'empate'} ${gf}-${gc}`, texto: `${m.local} ${m.ga}-${m.gb} ${m.visita}.` });
        });
        const dif = Math.abs(m.ga - m.gb);
        if (dif >= 4) {
          const gana = m.ga > m.gb ? m.local : m.visita, pierde = gana === m.local ? m.visita : m.local;
          out.push({ peso: dif * 1.5 + ((S.fuerza[pierde] || 0) > (S.fuerza[gana] || 0) ? 4 : 0), seccion: etiqueta, titular: `${gana} golea al ${pierde}`, texto: `${m.local} ${m.ga}-${m.gb} ${m.visita}.` });
        }
      });
      const antes = tablaHasta(T, nAntes, pv), despues = tablaHasta(T, n, pv);
      const resto = (k2) => T.resultados.length - k2, mat = (tb, k2) => tb.length > 1 && tb[0].pts - tb[1].pts > resto(k2) * (pv || 2);
      if (mat(despues, n) && !mat(antes, nAntes)) out.push({ peso: 16, seccion: etiqueta, titular: `¡${despues[0].nombre}, campeón${resto(n) ? ` a falta de ${resto(n)} ${resto(n) === 1 ? 'jornada' : 'jornadas'}` : ''}!`, texto: `${despues[0].pts} puntos, ${despues[0].pts - despues[1].pts} más que el ${despues[1].nombre}. Ya nadie le alcanza.` });
      if (nAntes > 0 && antes[0].nombre !== despues[0].nombre) {
        const cae = despues.findIndex((x) => x.nombre === antes[0].nombre) + 1;
        out.push({ peso: 8, seccion: etiqueta, titular: `${despues[0].nombre}, nuevo líder`, texto: `${despues[0].pts} puntos tras la jornada ${n}. El ${antes[0].nombre} cae al ${cae}.º puesto.` });
      }
    });
  });
  if (n30 === 16 && paso().tipo === 'jornada') { try { out.push(...promesasEnero().sort((a, b) => b.peso - a.peso).slice(0, 3)); } catch (e) { /* sin promesas */ } }
  return out.sort((a, b) => b.peso - a.peso);
}
function pintarHoy() {
  const p = paso(), V = S;
  const cab = (derecha) => `<div class="cabecera-diario" title="Atajos: espacio juega o para, → una semana, M un mes, F al final, 1-4 secciones"><div class="nombre">${({radio:'La crónica de radio',revista:'La revista de la jornada',teletexto:'Fútbol · Teletexto',directo:'Central de marcadores'})[document.documentElement.dataset.edicion] || 'La edición del día'}</div><div class="bajo"><span>${esc(fechaDe(p).split(' · ').pop())}</span><span>${esc(derecha)}</span></div></div>`;
  if (finDeTemporada() || fin) { $('s-hoy').innerHTML = edicionEspecial(V) + hemeroteca(V); return; }
  const t = titularDe(p);
  const mundo = historiasSemana();
  // Portada: lo más grande de la semana; la crónica española entra como una noticia más.
  const espana = { peso: p.tipo === 'jornada' ? 7 : 20, seccion: p.tipo === 'jornada' ? 'Primera División' : p.tipo === 'europa' ? nombreEuropa(S) : p.tipo === 'copa' ? S.R.C.nombre : 'La temporada', titular: t.titular, texto: t.entradilla || '' };
  const todas = [espana].concat(mundo).sort((a, b) => b.peso - a.peso);
  const lead = todas[0], resto = todas.slice(1, 7);
  const breves = resto.map((x) => `<div class="breve"><span class="rotulo rojo">${esc(x.seccion)}</span><b>${esc(x.titular)}</b><span>${esc(x.texto)}</span></div>`).join('')
    + (t.breves || []).slice(0, lead === espana ? 3 : 0).map((b) => `<div class="breve"><span class="rotulo">España</span><b>${esc(b.titular)}</b><span>${esc(b.texto)}</span></div>`).join('');
  // Pichichi del mundo en lo que va de año.
  const goles = golesEnMarcha(V).sort((a, b) => b.g - a.g).slice(0, 5);
  // Resultados grandes: los partidos de la semana entre los clubes más fuertes.
  const grandes = [];
  if (p.tipo === 'jornada') paisesDe(V).forEach((pais) => ligasDe(V, pais).filter((l) => l.nivel === 1).forEach((l) => {
    const n = vistasDe(l.T, V), nAntes = Math.round((jornadasVistas() - 1) * l.T.resultados.length / 30);
    l.T.resultados.slice(nAntes, n).flat().forEach((m) => grandes.push({ m, pais, peso: Math.min(S.fuerza[m.local] || 0, S.fuerza[m.visita] || 0) }));
  }));
  const res = p.tipo === 'jornada'
    ? grandes.sort((a, b) => b.peso - a.peso).slice(1, 7).map(({ m, pais }) => `<button type="button" class="resultado fila-btn" data-partido="${regP(m, pais)}"><span>${selloDerbi(m)}${esc(m.local)} – ${esc(m.visita)}<small>${esc(pais)}</small></span><b>${m.ga}-${m.gb}</b></button>`).join('')
    : (p.tipo === 'europa' || p.tipo === 'copa') ? cruces((p.tipo === 'europa' ? S.R.EU : S.R.C).rondas[p.ronda]) : '<div class="vacio">Sin partidos esta semana.</div>';
  // Líderes de cada liga.
  const lideres = paisesDe(V).map((pais) => {
    const top = ligasDe(V, pais).filter((l) => l.nivel === 1);
    if (!top.length) return '';
    return top.map((l) => { const n = vistasDe(l.T, V), f = tablaHasta(l.T, n, reglasDe(V, pais).puntosVictoria)[0]; return n ? `<div class="resultado"><span>${botonClub(f.nombre)}<small>${esc(top.length > 1 ? l.grupo : pais)}</small></span><b>${f.pts}</b></div>` : ''; }).join('');
  }).join('');
  // El partido de la semana: el de los dos clubes más fuertes.
  const pds = grandes[0];
  const destacado = pds ? `<button type="button" class="destacado" data-partido="${regP(pds.m, pds.pais)}"><span class="rotulo">Partido de la semana · ${esc(pds.pais)}${pds.m.derbi ? ' · ' + esc(pds.m.derbi) : ''}</span><span class="marcador-mini"><span class="equipo-destacado">${escudo(pds.m.local)}<span>${esc(pds.m.local)}</span></span><b>${pds.m.ga}-${pds.m.gb}</b><span class="equipo-destacado">${escudo(pds.m.visita)}<span>${esc(pds.m.visita)}</span></span></span>${V.anio >= 1970 && V.anio < 1986 && pds.m.dibujos?.every(Boolean) ? `<small>Pizarra · ${pds.m.dibujos.map(esc).join(' frente a ')}</small>` : ''}<small>${incidencias(pds.m) || 'Sin goles'} · toca para ver la hoja</small></button>` : '';
  const previa = destacado ? '' : carteleraHtml(V);
  $('s-hoy').innerHTML = cab(p.tipo === 'jornada' ? `Jornada ${p.j}` : fechaCorta(p))
    + `<div class="hoy-apertura${destacado || previa ? '' : ' sin-partido'}"><article class="noticia noticia-principal"><div class="noticia-folio"><span class="rotulo">${esc(lead.seccion)}</span><span>${esc(S.temporada)}</span></div><h1 class="titulo">${esc(lead.titular)}</h1><p>${esc(lead.texto)}</p><span class="noticia-pie">${lead.jugador ? `<button type="button" class="ver-protagonista" data-j="${esc(lead.jugador)}">Ver jugador</button>` : ''}</span></article>${destacado || (previa ? `<aside class="avance-jornada">${previa}</aside>` : '')}</div>`
    + (jornadasVistas() ? '<button type="button" class="enlace-radio" data-radio-hoy><b>El transistor</b><span>Revivir los goles de la jornada española</span><i aria-hidden="true">↗</i></button>' : '')
    + previaDeCierre(V)
    + hemeroteca(V)
    + (breves ? `<div class="actualidad"><div class="separador-actualidad"><h2>En el resto del mundo</h2><span></span></div><div class="breves">${breves}</div></div>` : '')
    + `<div class="columnas">${crackSemana(grandes)}${destacado ? carteleraHtml(V) : ''}${pronosticosHtml()}${seguidosHtml()}${rachasHtml(V)}
        <div class="caja"><span class="rotulo">Resultados grandes</span>${res}</div>
        <div class="caja lideres"><span class="rotulo">Líderes</span>${lideres || '<div class="vacio">Las ligas aún no han empezado.</div>'}</div>
        <div class="caja"><span class="rotulo">Goleadores del mundo</span>${goles.length ? goles.map((j, i) => goleadorFila(j, i, j.g, esc(j.pais))).join('') : '<div class="vacio">Todavía no hay goles.</div>'}</div>
      </div>`;
}
// El jugador de la semana: goles y asistencias en los partidos de primera de esta jornada.
function crackSemana(grandes) {
  const t = new Map();
  grandes.forEach(({ m, pais }) => m.eventos.forEach((e) => {
    const suma = (q, pts, campo, lado) => { const kk = q; const x = t.get(kk) || { nombre: q, club: lado === 0 ? m.local : m.visita, pais, g: 0, a: 0, pts: 0, m }; x.pts += pts; x[campo]++; t.set(kk, x); };
    if (e.tipo === 'gol' || e.tipo === 'pen') { suma(e.quien, 3, 'g', e.lado); if (e.asist) suma(e.asist, 1.5, 'a', e.lado); }
  }));
  const x = [...t.values()].sort((a, b) => b.pts - a.pts || (S.cracks.has(b.nombre) ? 1 : 0) - (S.cracks.has(a.nombre) ? 1 : 0))[0];
  if (!x) return '';
  return `<div class="caja"><span class="rotulo">Crack de la semana</span><div class="crack"><span class="estrella" aria-hidden="true">★</span><span><b>${nombreJ(x.nombre)}</b><small>${esc(x.club)} · ${esc(x.pais)}</small><small>${x.g ? `${x.g} ${x.g === 1 ? 'gol' : 'goles'}` : ''}${x.g && x.a ? ' y ' : ''}${x.a ? `${x.a} ${x.a === 1 ? 'asistencia' : 'asistencias'}` : ''} · <button type="button" class="nombre" data-partido="${regP(x.m, x.pais)}">${esc(x.m.local)} ${x.m.ga}-${x.m.gb} ${esc(x.m.visita)}</button></small></span></div></div>`;
}
// Lo que viene: los partidos grandes de la próxima jornada.
function carteleraHtml(V) {
  if (finDeTemporada()) return '';
  const xs = [];
  paisesDe(V).forEach((pais) => ligasDe(V, pais).filter((l) => l.nivel === 1).forEach((l) => {
    const n = vistasDe(l.T, V); if (n >= l.T.resultados.length) return;
    l.T.resultados[n].forEach((m) => xs.push({ m, pais, peso: Math.min(S.fuerza[m.local] || 0, S.fuerza[m.visita] || 0) + (m.derbi ? 1e6 : 0) }));
  }));
  const top = xs.sort((a, b) => b.peso - a.peso).slice(0, 5);
  return top.length ? `<div class="caja"><span class="rotulo">Lo que viene</span>${top.map(({ m, pais }) => `<div class="resultado"><span>${selloDerbi(m)}${esc(m.local)} – ${esc(m.visita)}<small>${esc(pais)}</small></span><b>vs</b></div>`).join('')}</div>` : '';
}
// Pronósticos: eliges el campeón de cada liga hasta la jornada 10 y al final se ve cuántos acertaste.
const CLAVE_PRON = 'universo-futbol-pronosticos';
let pron = {};
try { pron = JSON.parse(localStorage.getItem(CLAVE_PRON) || '{}') || {}; } catch (e) { pron = {}; }
// Son opcionales: vienen apagados, se encienden en el inicio y se quitan desde su propia caja.
const CLAVE_PRON_ON = 'universo-futbol-pronosticos-on';
let pronOn = false;
try { pronOn = localStorage.getItem(CLAVE_PRON_ON) === 'si'; } catch (e) { pronOn = false; }
function ponerPron(si) { pronOn = !!si; try { localStorage.setItem(CLAVE_PRON_ON, pronOn ? 'si' : 'no'); } catch (e) { /* solo en esta visita */ } }
const clavePron = (V) => `${semilla}|${numPartida}|${V.temporada}`;
const paisesPron = (V) => paisesDe(V).filter((p) => ligasDe(V, p).filter((l) => l.nivel === 1).length === 1);
function guardarPron(pais, club) {
  const kk = clavePron(S); pron[kk] = Object.assign({}, pron[kk], { [pais]: club });
  if (!club) delete pron[kk][pais];
  try { localStorage.setItem(CLAVE_PRON, JSON.stringify(pron)); } catch (e) { /* solo en esta visita */ }
}
function pronosticosHtml() {
  if (!pronOn) return '';
  const V = S, mis = pron[clavePron(V)] || {}, abierto = jornadasVistas() < 10;
  if (!abierto && !Object.keys(mis).length) return '';
  const filas = paisesPron(V).map((pais) => {
    const L = ligasDe(V, pais).find((l) => l.nivel === 1);
    const clubes = L.T.tabla.map((t) => t.nombre).sort((a, b) => (S.fuerza[b] || 0) - (S.fuerza[a] || 0));
    return `<div class="resultado"><span>${esc(pais)}</span>${abierto ? `<select class="desplegable chico" data-accion="pron" data-pais="${esc(pais)}" aria-label="Campeón de ${esc(pais)}"><option value="">Elige…</option>${clubes.map((c) => `<option${mis[pais] === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>` : `<b>${esc(mis[pais] || '–')}</b>`}</div>`;
  }).join('');
  return `<div class="caja"><span class="rotulo">Tus pronósticos · ¿quién gana cada liga?<button type="button" class="copiar" data-quitar-pron style="float:right;margin:0;min-height:28px;padding:0 10px;font-size:12px">Quitar</button></span>${filas}<p class="nota-pie">${abierto ? 'Puedes cambiarlos hasta la jornada 10.' : 'Cerrados. Al final de la temporada verás cuántos acertaste.'}</p></div>`;
}
function resultadoPron(V) {
  const mis = pron[clavePron(V)];
  if (!pronOn || !mis || !Object.keys(mis).length) return '';
  const filas = Object.entries(mis).map(([pais, club]) => { const c = campeonDe(V, pais).campeon; return `<div class="resultado"><span>${esc(pais)}<small>dijiste ${esc(club)}${c ? ` · ganó ${esc(c)}` : ''}</small></span><b class="${c === club ? 'bien' : 'mala'}">${c === club ? '✓' : '✗'}</b></div>`; });
  const ok = Object.entries(mis).filter(([pais, club]) => campeonDe(V, pais).campeon === club).length;
  // Total de la partida, con todas las temporadas terminadas.
  let tot = 0, de = 0;
  cerradas.concat(cerradas.includes(V) ? [] : [V]).forEach((W) => { const x = pron[clavePron(W)] || {}; Object.entries(x).forEach(([pais, club]) => { de++; if (campeonDe(W, pais).campeon === club) tot++; }); });
  return `<div class="caja"><span class="rotulo">Tus pronósticos: ${ok} de ${Object.keys(mis).length}</span>${filas.join('')}<p class="nota-pie">En toda la partida llevas ${tot} aciertos de ${de}.</p></div>`;
}
// Rachas de las ligas de primera: invictos, victorias seguidas y goleadores que no fallan.
function rachasHtml(V) {
  const xs = [];
  paisesDe(V).forEach((pais) => ligasDe(V, pais).filter((l) => l.nivel === 1).forEach((l) => {
    const n = vistasDe(l.T, V); if (n < 4) return;
    const donde = ligasDe(V, pais).filter((x) => x.nivel === 1).length > 1 ? l.grupo : pais;
    tablaHasta(l.T, n, reglasDe(V, pais).puntosVictoria).forEach((t) => {
      const r = t.racha, cola = (f) => { let c = 0; for (let i = r.length - 1; i >= 0 && f(r[i]); i--) c++; return c; };
      const inv = cola((x) => x !== 'P'), vic = cola((x) => x === 'G'), der = cola((x) => x === 'P');
      if (vic >= 5) xs.push({ peso: vic * 2, club: t.nombre, txt: `${vic} victorias seguidas`, donde });
      else if (inv >= 8) xs.push({ peso: inv, club: t.nombre, txt: `${inv} partidos sin perder`, donde });
      if (der >= 5) xs.push({ peso: der * 1.5, club: t.nombre, txt: `${der} derrotas seguidas`, donde, mala: true });
    });
    const seguidas = new Map();
    l.T.resultados.slice(0, n).forEach((jor) => {
      const marcan = new Set();
      jor.forEach((m) => m.eventos.forEach((e) => { if (e.tipo === 'gol' || e.tipo === 'pen') marcan.add(e.quien + '|' + (e.lado ? m.visita : m.local)); }));
      [...seguidas.keys()].forEach((kk) => { if (!marcan.has(kk)) seguidas.delete(kk); });
      marcan.forEach((kk) => seguidas.set(kk, (seguidas.get(kk) || 0) + 1));
    });
    seguidas.forEach((c, kk) => { if (c >= 4) { const [q, club] = kk.split('|'); xs.push({ peso: c * 2.2, jugador: q, club, txt: `marca en ${c} jornadas seguidas`, donde }); } });
  }));
  const top = xs.sort((a, b) => b.peso - a.peso).slice(0, 7);
  return `<div class="caja"><span class="rotulo">Rachas</span>${top.length ? top.map((x) => `<div class="resultado"><span><span>${x.jugador ? nombreJ(x.jugador) : botonClub(x.club)}<small>${x.jugador ? esc(x.club) + ' · ' : ''}${esc(x.donde)}</small></span></span><b class="${x.mala ? 'mala' : ''}">${esc(x.txt)}</b></div>`).join('') : '<div class="vacio">Aún no hay rachas que contar.</div>'}</div>`;
}
function seguidosHtml() {
  const V = S;
  const filas = sigues.map((x) => {
    if (x.tipo === 'c') {
      const c = clubDe(x.n); if (!c) return '';
      const l = ligasDe(V, c.pais).find((l) => l.T.tabla.some((t) => t.nombre === x.n));
      let dato = '';
      if (l) { const tb = tablaHasta(l.T, vistasDe(l.T, V), reglasDe(V, c.pais).puntosVictoria), i = tb.findIndex((t) => t.nombre === x.n); dato = `${i + 1}.º · ${tb[i].pts} pts`; }
      return `<button type="button" class="ficha-btn" data-c="${esc(x.n)}"><span>${esc(x.n)}</span><span>${dato}</span></button>`;
    }
    const g = golesEnMarcha(V).find((y) => y.nombre === x.n), b = buscarJugador(x.n);
    const dato = b && !b.activo ? 'retirado' : `${g ? g.g : 0} goles${b ? ' · ' + esc(b.club) : ''}`;
    return `<button type="button" class="ficha-btn" data-j="${esc(x.n)}"><span>${esc(x.n)}</span><span>${dato}</span></button>`;
  }).join('');
  return `<div class="caja"><span class="rotulo">Sigues ★</span>${filas || '<div class="vacio">Toca ★ en la ficha de un jugador o un club para seguirlo aquí.</div>'}</div>`;
}
// Al terminar la temporada: el resumen mundial, con la historia que cambió como noticia.
// Portada de la temporada: la foto del año en una pantalla, con los colores del campeón de Europa.
function portadaDatos(V) {
  const pm = premiosMundo(V), hs = historiasDe(V), objs = V.objetivos || [];
  const crack = pm.ganadorMejor, eu = V.europa;
  const ligaDe = (club) => paisesDe(V).find((p) => campeonDe(V, p).campeon === club);
  const din = hs.find((h) => h.rot === 'Nace una dinastía' && (!V.europa || h.tit.includes(V.europa)));
  let titular;
  if (din) titular = din.tit;
  else if (crack && (crack.club === eu || ligaDe(crack.club))) titular = `El año de ${crack.nombre}`;
  else if (eu) titular = artClubes(`El ${eu} reina en Europa`);
  else titular = `La temporada ${V.temporada}`;
  const sorpresa = objs.filter((o) => (o.balanceLiga || o.balance) === 'superado' && o.esperado - o.puesto >= 3).sort((a, b) => (a.puesto - a.esperado) - (b.puesto - b.esperado) || a.prestigio - b.prestigio)[0];
  const fracaso = objs.filter((o) => o.balance === 'fracaso' && (o.descenso || o.prestigio >= 700)).sort((a, b) => (b.puesto - b.esperado) * b.prestigio - (a.puesto - a.esperado) * a.prestigio)[0];
  const ORDEN = ['Noche histórica', 'Récord histórico', 'Récord', 'Los Invencibles', 'Se acabó la maldición', 'Nace un duelo', 'Duelo de época', 'La cenicienta', 'De cuento', 'Cae un gigante', 'Polémica arbitral', 'El derbi del año', 'Polémica', 'El tridente', 'Adiós a una leyenda'];
  const momento = ORDEN.map((r) => hs.find((h) => h.rot === r)).find(Boolean) || hs.find((h) => h !== din && h.rot !== 'Se acaba una era') || hs[0];
  const info = (eu && INFO.clubes[eu]) || {};
  const claro = (h) => { const x = String(h || '').replace('#', ''); if (x.length < 6) return false; const n = parseInt(x.slice(0, 6), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) > 150; };
  let c1 = info.c1 || '#0B111B', c2 = info.c2 || '#F2C14E';
  if (claro(c1)) { if (!claro(c2)) [c1, c2] = [c2, c1]; else { c2 = c1; c1 = '#121826'; } }
  return { titular, eu, crack, sorpresa, fracaso, momento, c1, c2, liga: eu ? ligaDe(eu) : null, nombreEU: nombreEuropa(V) };
}
function portadaHtml(V, mini) {
  let d; try { d = portadaDatos(V); } catch (e) { return ''; }
  const caja = (rot, tit, txt) => tit ? `<div class="portada-caja"><span>${rot}</span><b>${tit}</b>${txt ? `<small>${txt}</small>` : ''}</div>` : '';
  if (mini) return `<button type="button" class="portada-mini" data-ver="${temporadas().indexOf(V)}" style="--p1:${d.c1};--p2:${d.c2}"><span>${V.temporada}</span><b>${esc(d.titular)}</b><small>${d.eu ? esc(d.eu) : ''}${d.crack ? ' · ' + esc(corto(d.crack.nombre)) : ''}</small></button>`;
  return `<section class="portada" style="--p1:${d.c1};--p2:${d.c2}"><div class="portada-cab"><span>Universo del fútbol · portada</span><span>${V.temporada}</span></div><h1>${esc(d.titular)}</h1>
    <div class="portada-rejilla">${caja('Campeón de Europa', d.eu ? botonClub(d.eu) : '', d.eu ? esc(d.nombreEU) + (d.liga ? ' y la liga' : '') : '')}${caja('El crack del año', d.crack ? nombreJ(d.crack.nombre) : '', d.crack ? `${esc(d.crack.club)} · ${d.crack.g} goles` : '')}${caja('La sorpresa', d.sorpresa ? botonClub(d.sorpresa.club) : '', d.sorpresa ? `${d.sorpresa.puesto}.º cuando se esperaba ${d.sorpresa.esperado}.º` : '')}${caja('Por debajo del objetivo', d.fracaso ? botonClub(d.fracaso.club) : '', d.fracaso ? `${d.fracaso.puesto}.º cuando se esperaba ${d.fracaso.esperado}.º` : '')}${caja('El momento', d.momento ? esc(d.momento.tit) : '', d.momento ? esc(d.momento.rot) : '')}</div>
    <button type="button" class="copiar portada-guardar" data-portada="${temporadas().indexOf(V)}">🖼 Guardar portada</button></section>`;
}
// La portada compartida también se compone como una página de periódico.
async function guardarPortada(btn) {
  const V = temporadas()[Number(btn.dataset.portada)];
  if (!V) return;
  const d = portadaDatos(V);
  const cv = document.createElement('canvas');
  cv.width = 1080;
  cv.height = 1350;
  const g = cv.getContext('2d');
  const papel = '#f7eed8', tinta = '#183743', acento = '#963520';
  const trazo = (x, y, ancho, alto, color = tinta) => {
    g.fillStyle = color;
    g.fillRect(x, y, ancho, alto);
  };
  const linea = (texto, x, y, tam, tipo = 'Georgia', color = tinta, max = 952) => {
    g.font = `bold ${tam}px ${tipo}`;
    g.fillStyle = color;
    const palabras = String(texto).split(/\s+/);
    let fila = '';
    for (const palabra of palabras) {
      const prueba = fila ? fila + ' ' + palabra : palabra;
      if (fila && g.measureText(prueba).width > max) {
        g.fillText(fila, x, y, max);
        fila = palabra;
        y += tam * 1.1;
      } else fila = prueba;
    }
    g.fillText(fila, x, y, max);
    return y + tam * 1.1;
  };
  trazo(0, 0, cv.width, cv.height, papel);
  trazo(64, 60, 952, 5);
  linea('UNIVERSO DEL FÚTBOL', 64, 117, 44);
  linea('CIERRE DE TEMPORADA · ' + V.temporada, 64, 157, 20, 'Arial', acento);
  trazo(64, 182, 952, 3);
  const imagen = new Image();
  imagen.src = 'css/tribuna-cierre.webp';
  try {
    await imagen.decode();
    const alto = Math.min(imagen.height, Math.round(imagen.width * 400 / 952));
    g.drawImage(imagen, 0, Math.round((imagen.height - alto) / 2), imagen.width, alto, 64, 205, 952, 400);
  } catch {
    trazo(64, 205, 952, 400);
    linea(V.temporada, 110, 480, 158, 'Georgia', papel, 860);
  }
  const tamTitular = d.titular.length > 75 ? 53 : 65;
  let y = linea(d.titular, 64, 684, tamTitular);
  trazo(64, y - 30, 952, 2);
  y += 20;
  const destacados = [
    [d.nombreEU, d.eu, d.liga ? 'También ganó su liga' : ''],
    ['Figura del año', d.crack?.nombre, d.crack ? `${d.crack.club} · ${d.crack.g} goles` : ''],
    ['La sorpresa', d.sorpresa?.club, d.sorpresa ? `${d.sorpresa.puesto}.º · se esperaba ${d.sorpresa.esperado}.º` : '']
  ].filter(([, nombre]) => nombre);
  destacados.forEach(([etiqueta, nombre, pie], i) => {
    const x = 64 + i * 323;
    linea(etiqueta.toUpperCase(), x, y, 18, 'Arial', acento, 292);
    const debajo = linea(nombre, x, y + 38, 34, 'Georgia', tinta, 292);
    if (pie) linea(pie, x, debajo, 20, 'Arial', tinta, 292);
  });
  const giro = desenlacesDeLiga(V).find((l) => l.cambio);
  if (giro && y < 960) {
    trazo(64, 1110, 952, 2);
    linea('VUELCO EN LA ÚLTIMA JORNADA', 64, 1153, 21, 'Arial', acento);
    linea(`${giro.campeon.nombre} adelantó a ${giro.tabla[0].nombre} en ${giro.nombre}.`, 64, 1195, 34);
  }
  trazo(64, 1270, 952, 2);
  linea('Resultados de tu partida', 64, 1311, 20, 'Arial');
  cv.toBlob(async (blob) => {
    if (!blob) return;
    const nombre = `portada-${V.temporada}.png`;
    const archivo = typeof File === 'function' ? new File([blob], nombre, { type: 'image/png' }) : null;
    if (archivo && navigator.userActivation?.isActive && navigator.canShare?.({ files: [archivo] })) {
      try {
        await navigator.share({ files: [archivo], title: d.titular });
        return;
      } catch (error) {
        if (error.name === 'AbortError') return;
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, 'image/png');
}
// Trabajamos con los puntos antes de jugar y con los emparejamientos, nunca con
// el marcador futuro. Los dos equipos de un partido comparten el mismo resultado.
function opcionesUltimaJornada(tabla, partidos, victoria) {
  const resultados = [[victoria, 0], [1, 1], [0, victoria]];
  const porClub = new Map();
  const puntosPrevios = new Map(tabla.map((t) => [t.nombre, t.pts]));
  partidos.forEach((m) => {
    porClub.set(m.local, { partido: m, lado: 0, rival: m.visita });
    porClub.set(m.visita, { partido: m, lado: 1, rival: m.local });
  });
  const casos = tabla.map((club) => {
    const juega = porClub.get(club.nombre);
    const escenarios = (juega ? ['Si gana', 'Si empata', 'Si pierde'] : ['Si descansa']).map((nombre, i) => {
      const marcador = juega && resultados[juega.lado ? 2 - i : i];
      const puntos = club.pts + (juega ? marcador[juega.lado] : 0);
      const depende = [], empates = [];
      for (const otro of tabla) {
        if (otro === club) continue;
        const cita = porClub.get(otro.nombre);
        const mismo = cita && juega && cita.partido === juega.partido;
        const posibles = cita ? mismo ? [marcador[cita.lado]] : [victoria, 1, 0] : [0];
        if (otro.pts + Math.min(...posibles) > puntos) return { nombre, estado: 'fuera' };
        if (otro.pts + Math.max(...posibles) > puntos) {
          const condicion = puntos - otro.pts >= 1 ? 'no puede ganar' : 'debe perder';
          depende.push([otro.nombre, condicion]);
        }
        if (posibles.includes(puntos - otro.pts)) empates.push(otro.nombre);
      }
      const incompatible = partidos.some((m) => m !== juega?.partido && !resultados.some(([local, visita]) =>
        puntosPrevios.get(m.local) + local <= puntos && puntosPrevios.get(m.visita) + visita <= puntos));
      if (incompatible) return { nombre, estado: 'fuera' };
      return { nombre, estado: depende.length ? 'depende' : empates.length ? 'desempate' : 'primero', depende, empates };
    });
    return { club, rival: juega?.rival, escenarios };
  });
  return casos.filter((x) => x.escenarios.some((e) => e.estado !== 'fuera'));
}

function ligasDeCierre(V, esPrevia) {
  return paisesDe(V).flatMap((pais) => {
    const ligas = ligasDe(V, pais).filter((L) => L.nivel === 1);
    return ligas.flatMap((L) => {
      const n = L.T.resultados.length;
      if (n < 2 || (esPrevia && vistasDe(L.T, V) !== n - 1)) return [];
      const pv = reglasDe(V, pais).puntosVictoria || 2;
      const tabla = tablaHasta(L.T, n - 1, pv);
      const casos = opcionesUltimaJornada(tabla, L.T.resultados[n - 1], pv);
      return [{ pais, L, n, tabla, casos, nombre: ligas.length > 1 ? L.grupo : nombreLiga(V, pais), regional: ligas.length > 1 }];
    });
  });
}

function escenarioHtml(e) {
  if (e.estado === 'fuera') return 'Se queda sin opciones.';
  if (e.estado === 'primero') return 'Acaba primero por puntos.';
  if (e.estado === 'desempate') return `Decide el desempate con ${esc(lista(e.empates))}.`;
  const requisitos = e.depende.map(([club, texto]) => `${esc(club)} ${texto}`);
  return requisitos.join(' y ') + (e.empates.length ? '. Si igualan a puntos, decide el desempate.' : '.');
}

function opcionesLigaHtml({ nombre, n, casos }) {
  return `<details><summary>${esc(nombre)} · jornada ${n} · ${casos.length} con opciones de acabar primero</summary>
      <p>Con igualdad en puntos, cuentan la diferencia de goles y después los goles a favor.</p>
    ${casos.map(({ club, rival, escenarios }) => `<article><h3>${botonClub(club.nombre)} · ${club.pts} pts</h3><p>${rival ? 'Contra ' + esc(rival) : 'Descansa'}</p>
        <dl>${escenarios.map((e) => `<div><dt>${e.nombre}</dt><dd>${escenarioHtml(e)}</dd></div>`).join('')}</dl></article>`).join('')}</details>`;
}

function previaDeCierre(V) {
  const ligas = ligasDeCierre(V, true).filter((x) => x.casos.length > 1);
  if (!ligas.length) return '';
  return `<section class="vispera-cierre"><h2>La víspera de la última jornada</h2>${ligas.map(opcionesLigaHtml).join('')}</section>`;
}

function jornadaDelTitulo(T, victoria) {
  const ultima = T.resultados.length, campeon = T.tabla[0];
  const partidos = new Map(T.tabla.map((t) => [t.nombre, t.pj]));
  let jornada;
  for (let j = ultima - 1; j >= 1; j--) {
    const posiciones = tablaHasta(T, j, victoria);
    const lider = posiciones[0];
    if (lider.nombre !== campeon.nombre || posiciones.slice(1).some((rival) =>
      rival.pts + (partidos.get(rival.nombre) - rival.pj) * victoria >= lider.pts)) break;
    jornada = j;
  }
  return jornada;
}

const cacheCierreLigas = new WeakMap();
function desenlacesDeLiga(V) {
  if (cacheCierreLigas.has(V)) return cacheCierreLigas.get(V);
  const finales = ligasDeCierre(V, false).map((d) => {
    const { L, n, casos, tabla } = d;
    const [campeon, segundo] = L.T.tabla;
    const diferencia = campeon.pts - segundo.pts;
    const cambio = campeon.nombre !== tabla[0].nombre;
    const ms = L.T.resultados[n - 1];
    const partido = ms.find((m) => m.local === campeon.nombre || m.visita === campeon.nombre);
    const balance = { ...d, campeon, segundo, diferencia, cambio, partido, abierta: casos.length > 1 };
    const pv = reglasDe(V, d.pais).puntosVictoria || 2;
    if (balance.abierta) balance.giros = girosUltimaJornada(balance, pv);
    else balance.jornadaTitulo = jornadaDelTitulo(L.T, pv);
    return balance;
  }).sort((a, b) => Number(b.cambio) - Number(a.cambio) || Number(b.abierta) - Number(a.abierta) ||
    Number(a.regional) - Number(b.regional) || a.diferencia - b.diferencia || a.pais.localeCompare(b.pais, 'es'));
  cacheCierreLigas.set(V, finales);
  return finales;
}

function girosUltimaJornada({ L, n, tabla }, pv) {
  const jornada = L.T.resultados[n - 1];
  const minutos = [...new Set(jornada.flatMap((m) => golesRadio(m).map((g) => g.min)))].sort((a, b) => a - b);
  const pitido = Math.max(90, ...minutos);
  const previas = L.T.resultados.slice(0, n - 1);
  let lider = tabla[0].nombre;
  const giros = [];
  for (const minuto of minutos) {
    const marcadores = jornada.map((m) => marcadorRadio(m, minuto));
    if (marcadores.includes(null)) return [];
    const partidos = jornada.map((m, i) => ({ local: m.local, visita: m.visita, ga: marcadores[i][0], gb: marcadores[i][1] }));
    const nuevo = minuto === pitido ? L.T.tabla[0].nombre : tablaHasta({ tabla: L.T.tabla, resultados: [...previas, partidos] }, n, pv)[0].nombre;
    if (lider === nuevo) continue;
    lider = nuevo;
    const detectados = jornada.flatMap((m) => golesRadio(m).filter((g) => g.min === minuto));
    giros.push({ minuto, lider, autores: detectados.map((g) => g.quien) });
  }
  return giros;
}

function botonesArchivoCierre(V) {
  return desenlacesDeLiga(V).map(({ L, pais, nombre }) =>
    `<button class="copiar" type="button" data-radio-final="${esc(L.grupo)}" data-pais="${esc(pais)}" data-anio="${V.anio}">Revivir · ${esc(nombre)}</button>`).join(' ');
}

function movimientosCierre(V) {
  const paises = paisesDe(V).map((pais) => ({ pais, ...ascensosDe(V, pais) })).filter((x) => x.suben.length || x.bajan.length);
  if (!paises.length) return '';
  return `<section class="vestuario-cierre" id="cierre-movimientos"><h2>Ascensos y descensos</h2><div class="columnas">${paises.map((x) =>
    `<article class="caja"><h3>${esc(x.pais)}</h3>${x.suben.length ? `<p><b>Suben</b> ${x.suben.map(botonClub).join(' ')}</p>` : ''}
    ${x.bajan.length ? `<p><b>Bajan</b> ${x.bajan.map(botonClub).join(' ')}</p>` : ''}</article>`).join('')}</div></section>`;
}

function dossierCierre(V, vestuario, relevos, movimientos, pm) {
  const finales = desenlacesDeLiga(V), primero = finales[0];
  if (!primero) return '';
  const conGiros = finales.find((d) => d.giros?.length);
  return `<section class="dossier-cierre" aria-label="Cierre de temporada"><div class="folio-cierre"><span>Universo del fútbol</span><b>${esc(V.temporada)}</b><span>Edición de cierre</span></div>
    <header><div><h1>Así se decidió</h1><p>${primero.cambio ? `El ${esc(primero.campeon.nombre)} adelantó al ${esc(primero.tabla[0].nombre)} en la última jornada.` :
      primero.abierta ? `El ${esc(primero.campeon.nombre)} defendió el liderato hasta el pitido final.` : `Los campeones y los partidos que cerraron la temporada.`}</p></div><img width="1100" height="733" src="css/tribuna-cierre.webp" alt="Ilustración de aficionados alzando sus bufandas en la grada al final de un partido"></header>
    <nav class="indice-cierre" aria-label="En esta edición"><a href="#cierre-ligas">Ligas</a><a href="#cierre-europa">Europa</a><a href="#cierre-premios">Premios</a>${movimientos ? '<a href="#cierre-movimientos">Ascensos y descensos</a>' : ''}${vestuario ? '<a href="#cierre-vestuario">Vestuario</a>' : ''}${relevos ? '<a href="#cierre-relevos">Relevos</a>' : ''}<a href="#cierre-verano">Verano</a><a href="#cierre-informe">Copiar informe</a><button type="button" data-portada="${temporadas().indexOf(V)}">Guardar portada</button></nav>
    <dl class="portadilla-datos">
      ${V.europa ? `<div><dt>${esc(nombreEuropa(V))}</dt><dd>${botonClub(V.europa)}${marcaSi(V.europa, EUROPA_REAL[V.anio])}</dd></div>` : ''}
      ${pm.ganadorMejor ? `<div><dt>${esc(pm.nombreMejor)}</dt><dd>${nombreJ(pm.ganadorMejor.nombre)}</dd></div>` : ''}
      ${torneosSelecciones(V).map(({ T, id }) => `<div><dt>${esc(tituloSeleccion(T))}</dt><dd><button type="button" class="nombre" data-ir-seleccion="${esc(id)}">${esc(T.campeon)}</button></dd></div>`).join('')}
    </dl>
    ${conGiros ? `<div class="giros-cierre"><h2>El liderato en juego <small>${esc(conGiros.nombre)}</small></h2><ol>${conGiros.giros.map((g) =>
      `<li><button type="button" data-radio-final="${esc(conGiros.L.grupo)}" data-pais="${esc(conGiros.pais)}" data-anio="${V.anio}" data-minuto="${g.minuto}">
      <b>${g.minuto}′</b><span>${esc(g.lider)} se pone primero<small>Goles de ${esc(lista(g.autores))}</small></span></button></li>`).join('')}</ol></div>` : ''}
    <div class="cinta-cierre" id="cierre-ligas">${finales.map(({ pais, L, n, nombre, regional, campeon, segundo, diferencia, cambio, abierta, partido, jornadaTitulo }) =>
      `<article><div class="rotulo">${esc(pais)} · ${esc(nombre)}</div><h2>${botonClub(campeon.nombre)}</h2>
      <p>${regional ? 'Primero del grupo' : 'Campeón'} · ${campeon.pts} pts${cambio ? ' · vuelco en la última jornada' : abierta ? ' · llegó a la última con opciones abiertas' : ''}</p>
      <p>${diferencia ? `${diferencia} ${diferencia === 1 ? 'punto' : 'puntos'} sobre el ${esc(segundo.nombre)}` : `Igualado a puntos con el ${esc(segundo.nombre)}`}</p>
      ${jornadaTitulo ? `<button class="acta-cierre sello-titulo" type="button" data-radio-final="${esc(L.grupo)}" data-pais="${esc(pais)}" data-anio="${V.anio}" data-jornada="${jornadaTitulo}">Aseguró el primer puesto en la J${jornadaTitulo} ↗</button>` : ''}
      ${partido ? `<button class="acta-cierre" type="button" data-partido="${regP(partido, nombre + ' · J' + n)}">${esc(partido.local)} <b>${partido.ga}–${partido.gb}</b> ${esc(partido.visita)}</button>` : ''}
      <button class="radio-cierre" type="button" data-radio-final="${esc(L.grupo)}" data-pais="${esc(pais)}" data-anio="${V.anio}">Revivir jornada ${n} <span aria-hidden="true">↗</span></button></article>`).join('')}</div></section>`;
}

function historiasVestuario(V) {
  const relatos = [];
  for (const pais of paisesDe(V)) for (const L of ligasDe(V, pais)) {
    const T = L.T;
    for (const t of T.tabla) for (const p of t.relevosPorteria || []) {
      const m = T.resultados[p.jornada - 1]?.find((x) => x.local === t.nombre || x.visita === t.nombre);
      if (!m) continue;
      const jornada = p.regreso ? `Volvió al once en la jornada ${p.regreso}.` : 'El portero lesionado no volvió al once esa liga.';
      relatos.push({ tipo: 'Portería', prioridad: p.titularidades, club: t.nombre, titulo: `${p.suplente} tuvo su oportunidad`,
        texto: `${p.portero} se lesionó en la jornada ${p.jornada} y causó baja ${p.semanas} semanas. ${p.suplente} fue titular en ${p.titularidades} partidos durante ese tramo y el equipo dejó la portería a cero en ${p.ceros}. ${jornada}`, m, L });
    }
    for (const c of T.cambios || []) {
      if (!c.antes || !c.primero) continue;
      const hasta = c.decimo || c.primero;
      const sale = c.antes.nombres.filter((j) => !hasta.nombres.includes(j));
      const entra = hasta.nombres.filter((j) => !c.antes.nombres.includes(j));
      const dibujo = c.antes.dibujo && hasta.dibujo ? c.antes.dibujo === hasta.dibujo ?
        `Se mantuvo el ${hasta.dibujo}.` : `Del ${c.antes.dibujo} al ${hasta.dibujo}.` : '';
      const m = T.resultados[hasta.jornada - 1]?.find((x) => x.local === c.club || x.visita === c.club);
      if (!m) continue;
      const cambiosOnce = [
        entra.length ? `Entraron ${lista(entra)}.` : '',
        sale.length ? `Salieron ${lista(sale)}.` : ''
      ].filter(Boolean).join(' ');
      relatos.push({ tipo: 'Banquillo', prioridad: c.decimo ? 7 + entra.length : entra.length, club: c.club,
        titulo: `El relevo de ${sinApodo(c.entra)} en el banquillo`,
        texto: `${sinApodo(c.entra)} relevó a ${sinApodo(c.sale)} en la jornada ${c.jornada}. ${c.decimo ? 'Décimo partido' : 'Debut'} frente al último once anterior. ${cambiosOnce || 'Repitió los titulares.'} ${dibujo}`, m, L, antes: c.antes, primero: c.primero, decimo: c.decimo });
    }
  }
  return relatos.sort((a, b) => b.prioridad - a.prioridad || a.club.localeCompare(b.club, 'es'));
}

function historiasVestuarioHtml(V) {
  const relatos = historiasVestuario(V);
  const destacados = ['Banquillo', 'Portería'].flatMap((tipo) => relatos.filter((d) => d.tipo === tipo).slice(0, 2));
  return destacados.length ? `<section class="vestuario-cierre" id="cierre-vestuario"><h2>Lo que cambió en el vestuario</h2><div class="columnas">${destacados.map((d) => `
    <article class="caja"><span class="rotulo">${d.tipo} · ${botonClub(d.club)}</span><h3>${esc(d.titulo)}</h3><p>${esc(d.texto)}</p>
    ${d.primero ? `<details><summary>Comparar las alineaciones</summary>
      ${[[d.antes, 'Último once anterior'], [d.primero, 'Debut'], [d.decimo, 'Décimo partido']].filter(([once]) => once).map(([once, nombre]) =>
        `<div><b>${nombre} · J${once.jornada}${once.dibujo ? ' · ' + esc(once.dibujo) : ''}</b><p>${once.nombres.map(nombreJ).join(' · ')}</p>
        ${(() => { const m = d.L.T.resultados[once.jornada - 1]?.find((x) => x.local === d.club || x.visita === d.club);
          return m ? `<button class="nombre" type="button" data-partido="${regP(m, d.L.grupo + ' · J' + once.jornada)}">Ver acta de la J${once.jornada}</button>` : ''; })()}</div>`).join('')}
      </details>` : ''}
    <button type="button" class="copiar" data-partido="${regP(d.m, d.L.grupo + ' · ' + V.temporada)}">Abrir el acta</button></article>`).join('')}</div></section>` : '';
}

// Solo evaluamos un reemplazo si el propio mercado relacionó la compra con la salida.
const cacheMinutosMercado = new WeakMap();
const cacheRelevosMercado = new WeakMap();
function minutosMercado(V) {
  if (cacheMinutosMercado.has(V)) return cacheMinutosMercado.get(V);
  const clubes = new Map();
  for (const x of V.G) {
    if (!x.min || !x.tit || !x.pos || !figuraReal(x)) continue;
    if (!clubes.has(x.club)) clubes.set(x.club, []);
    clubes.get(x.club).push(x);
  }
  for (const xs of clubes.values()) xs.sort((a, b) => b.min - a.min || b.tit - a.tit);
  cacheMinutosMercado.set(V, clubes);
  return clubes;
}

function relevosMercado(V) {
  if (cacheRelevosMercado.has(V)) return cacheRelevosMercado.get(V);
  const ts = temporadas();
  const clubes = minutosMercado(V);
  const relatos = [];
  for (const t of ts) {
    const distancia = V.anio - t.anio;
    if (distancia < 1 || distancia > 2 || !t.veranoHecho) continue;
    const mercado = t.mercado || [];
    const antes = minutosMercado(t);
    for (const fichaje of mercado) {
      if (fichaje.tipo !== 'fichaje' || !Number.isInteger(fichaje.reemplaza)) continue;
      const venta = mercado[fichaje.reemplaza];
      const club = fichaje.a;
      if (!venta || venta.de !== club || !venta.pos || venta.jugador === fichaje.jugador) continue;
      const salio = antes.get(club)?.find((x) => x.nombre === venta.jugador && x.tit >= 10);
      const puesto = clubes.get(club)?.filter((x) => x.pos === venta.pos) || [];
      const principal = puesto[0];
      if (!salio || !principal || principal.nombre === venta.jugador || principal.tit < 10) continue;
      const refuerzo = clubes.get(club)?.find((x) => x.nombre === fichaje.jugador);
      const canterano = t.mercado.some((x) => x.tipo === 'debut' && x.de === 'cantera' && x.a === club && x.jugador === principal.nombre);
      relatos.push({ club, venta, fichaje, principal, refuerzo, canterano, distancia, salio });
    }
  }
  relatos.sort((a, b) => Number(b.canterano) - Number(a.canterano) ||
    Number(b.principal.nombre !== b.fichaje.jugador) - Number(a.principal.nombre !== a.fichaje.jugador) ||
    b.salio.min - a.salio.min);
  cacheRelevosMercado.set(V, relatos);
  return relatos;
}

function relevoMercadoTexto(x) {
  const { venta, fichaje, principal, refuerzo, distancia, canterano } = x;
  const tiempo = distancia === 2 ? 'Dos temporadas después,' : 'En la temporada siguiente,';
  return `${venta.jugador} salió al ${venta.a} y el club fichó a ${fichaje.jugador} para cubrir su marcha. ${tiempo} ${principal.nombre}${canterano ? ', que debutó aquel verano,' : ''} lideró el puesto en minutos con ${principal.min} y ${principal.tit} titularidades.${
    principal.nombre === fichaje.jugador ? '' : refuerzo ? ` El refuerzo jugó ${refuerzo.min} minutos en el club.` : ''}`;
}

function fichaRelevoMercado(nombre, club = false) {
  const recientes = temporadas().filter(cerradaV).slice(-4).reverse();
  const xs = recientes.flatMap((V) => relevosMercado(V)
    .filter((d) => club ? d.club === nombre : [d.venta.jugador, d.fichaje.jugador, d.principal.nombre].includes(nombre))
    .map((d) => ({ d, temporada: V.temporada }))).slice(0, 3);
  return xs.length ? `<details class="recortes"><summary>Fichajes con perspectiva</summary>${xs.map(({ d, temporada }) =>
    `<article><b>${temporada} · ${botonClub(d.club)}</b><p>${esc(relevoMercadoTexto(d))}</p></article>`).join('')}</details>` : '';
}

function mercadoConPerspectiva(V) {
  const xs = relevosMercado(V).slice(0, 4);
  return xs.length ? `<section class="vestuario-cierre" id="cierre-relevos"><h2>Quién se quedó con el puesto</h2><div class="columnas">${xs.map((x) =>
    `<article class="caja"><span class="rotulo">${botonClub(x.club)}</span><h3>${nombreJ(x.venta.jugador)} → ${nombreJ(x.fichaje.jugador)}</h3>
      <p>${esc(relevoMercadoTexto(x))}</p>${x.principal.nombre !== x.fichaje.jugador ? `<p>${nombreJ(x.principal.nombre)}</p>` : ''}</article>`).join('')}</div></section>` : '';
}

function edicionEspecial(V) {
  const EU = V.R.EU, fEU = EU && EU.rondas[EU.rondas.length - 1].cruces[0];
  const difs = divergencias(V), grandes = difs.filter((d) => d.grande);
  const cartel = `<div class="cartel"><span class="trofeo-edicion" aria-hidden="true">🏆</span><span class="rotulo">Temporada ${V.temporada} · el salón de la gloria</span><span>${esc(nombreEuropa(V))} ${V.temporada}</span><b>${EU ? esc(EU.campeon) + marcaSi(EU.campeon, EUROPA_REAL[V.anio]) : 'No se jugó'}</b>${fEU && fEU.b ? `<small>Final: ${esc(fEU.a)} – ${esc(fEU.b)}, ${marcadorCruce(fEU)}</small>` : ''}</div>`;
  const campeones = paisesDe(V).map((pais) => {
    const c = campeonDe(V, pais), C = copaDe(V, pais), pr = premiosDe(V, pais), real = campeonRealDe(pais, V.anio);
    const quien = c.campeon ? botonClub(c.campeon) + marcaSi(c.campeon, real) : c.campeones.length ? c.campeones.map((x) => botonClub(x.club)).join(' ') + (real && !c.campeones.some((x) => real.includes(x.club)) ? marcaDif(`De verdad: ${real}`) : '') : 'sin liga';
    return `<div class="resultado"><span><span>${quien}<small>${esc(pais)} · ${esc(nombreLiga(V, pais))}${C ? ` · ${esc(C.nombre)}: ${esc(C.campeon)}` : ''}${pr.pichichi ? ` · goleador: ${esc(pr.pichichi.nombre)} (${pr.pichichi.g})` : ''}</small></span></span></div>`;
  }).join('');
  const supersNac = supercopasDe(V).map((C) => { const f = C.rondas[C.rondas.length - 1].cruces[0]; return `<div class="resultado"><span><span>${botonClub(C.campeon)}<small>${esc(C.nombre)}${f && f.b ? ` · ${esc(f.a)} – ${esc(f.b)}` : ''}</small></span></span></div>`; }).join('');
  const otras = OTRAS_COPAS.filter(([id]) => campeonOtra(V, id)).map(([id]) => { const C = otraCopa(V, id), f = C.rondas[C.rondas.length - 1].cruces[0]; return `<div class="resultado"><span><span>${botonClub(C.campeon)}<small>${esc(C.nombre)}${f && f.b ? ` · final: ${esc(f.a)} – ${esc(f.b)}` : ''}</small></span></span></div>`; }).join('');
  const pm = premiosMundo(V);
  const podio = `<div class="podio"><article><span class="rotulo">España · campeón de Liga</span><h2>${botonClub(V.campeon)}${marcaSi(V.campeon, campeonRealDe('España', V.anio))}</h2><p>${esc(nombreLiga(V, 'España'))} · ${V.temporada}</p></article>${pm.ganadorMejor ? `<article class="podio-oro"><span class="rotulo">${esc(pm.nombreMejor)}</span><h2>${nombreJ(pm.ganadorMejor.nombre)}</h2><p>${esc(pm.ganadorMejor.club)} · la temporada de una leyenda</p></article>` : ''}</div>`;
  const premios = [
    ...pm.oficiales.map((x) => premio(x.nombre, x.j, x.linea)),
    pm.oficiales.length ? '' : premio('Mejor jugador del mundo', pm.mejor, (j) => `nota ${j.notaTemp.toFixed(2)}`),
    premio('Máximo goleador', pm.goleador, (j) => `${j.g} goles`),
    premio('Más asistencias', pm.asistente, (j) => `${j.a} asistencias`),
    premio('Mejor portero', pm.portero, (j) => `${j.enc} goles en ${j.pj} partidos`),
    premio('Revelación (21 o menos)', pm.revelacion, (j) => `nota ${j.notaTemp.toFixed(2)}`)
  ].join('');
  let verano = '';
  if (V.veranoHecho) {
    const mer = V.mercado || [], ini = (j) => (j.inicio ? j.inicio.niv : j.niv);
    const fich = mer.filter((x) => x.tipo === 'fichaje').sort((a, b) => b.niv - a.niv).slice(0, 8);
    const ret = (V.retiros || []).filter((x) => ini(x.j) >= 780).sort((a, b) => ini(b.j) - ini(a.j)).slice(0, 5);
    const deb = mer.filter((x) => x.tipo === 'debut').sort((a, b) => b.tec - a.tec).slice(0, 5);
    const difJ = (x) => { const d = difs.find((y) => y.jugador === x.jugador); return d ? marcaDif(d.real) : ''; };
    const MOT_B = { llega: 'nuevo entrenador', fichado: 'se lo quita a otro club', 'fin de ciclo': 'fin de ciclo', despedido: 'despedido', 'se jubila': 'se jubila', relevo: 'relevo' };
    const banq = (V.banquillos || []).filter((x) => { try { return Mundo.maestro(x.entra || '') || Mundo.maestro(x.sale || ''); } catch (e) { return false; } }).slice(0, 8);
    const banqHtml = banq.length ? `<div class="caja"><span class="rotulo">Banquillos del verano</span>${banq.map((x) => `<div class="resultado"><span><span><b>${esc(x.club)}</b><small>${x.entra ? 'Llega ' + esc(x.entra) + (x.de ? ', del ' + esc(x.de) : '') : ''}${x.entra && x.sale ? ' · ' : ''}${x.sale ? 'Se va ' + esc(x.sale) + (x.entra ? '' : ' (' + (MOT_B[x.motivo] || x.motivo) + ')') : ''}</small></span></span></div>`).join('')}</div>` : '';
    verano = banqHtml + `<div class="caja"><span class="rotulo">Fichajes del verano</span>${fich.length ? fich.map((x) => `<div class="resultado"><span><span>${nombreJ(x.jugador)}${difJ(x)}<small>${esc(x.de)} → ${esc(x.a)}${x.motivo ? ' · ' + esc(x.motivo) : ''}${x.precio ? ' · ' + precioTxt(x.precio) : ''}</small></span></span><b>${nivel(x.niv)}</b></div>`).join('') : '<div class="vacio">Ninguno.</div>'}</div>
      <div class="caja homenajes"><span class="rotulo">El último aplauso · se retiran</span>${ret.length ? ret.map((x) => `<div class="resultado"><span><span>${nombreJ(x.j.n)}<small>${x.edad} años · ${esc(x.club)}</small></span></span></div>`).join('') : '<div class="vacio">Ninguna figura.</div>'}
      <span class="rotulo" style="margin-top:8px">Debutan</span>${deb.map((x) => `<div class="resultado"><span><span>${nombreJ(x.jugador)}<small>${esc(x.a)} · techo ${nivel(x.tec)}</small></span></span></div>`).join('')}</div>`;
  }
  const noticias = grandes.slice(0, 4).map((d) => `<article class="noticia"><div class="arriba"><span class="rotulo rojo">La historia cambia</span>${marcaDif(d.real)}</div><h2 class="titulo medio">${esc(d.titulo)}</h2></article>`).join('');
  const vestuario = historiasVestuarioHtml(V);
  const relevos = mercadoConPerspectiva(V);
  const movimientos = movimientosCierre(V);
  const reencuentrosEuropa = EU ? nochesRepetidas(V, EU, 'europa', EU.rondas.length) : '';
  return dossierCierre(V, vestuario, relevos, movimientos, pm) + movimientos + vestuario + relevos + portadaHtml(V) + `<div id="cierre-europa">${cartel}</div>` + reencuentrosEuropa + relatoHtml(`La final de la ${nombreEuropa(V)}, contada`, relatoEuropa(V)) + podio + torneosSelecciones(V).map(({ T, id }) => mundialCaja(V, T, id)).join('') + `<div id="cierre-informe">${exportarResumenHtml(V)}</div>` + noticias + sorpresasHtml(V) + `<div class="caja"><span class="rotulo">Campeones de ${V.temporada}</span>${campeones}</div>` + (otras ? `<div class="caja"><span class="rotulo">Otras copas internacionales</span>${otras}</div>` : '') + (supersNac ? `<div class="caja"><span class="rotulo">Supercopas</span>${supersNac}</div>` : '')
    + `<div class="caja" id="cierre-premios"><span class="rotulo">Premios mundiales</span><div class="premios">${premios}</div></div>`
    + `<div class="columnas" id="cierre-verano">${verano}${resultadoPron(V)}${seguidosHtml()}</div>`;
}

// Lo que nadie esperaba: las joyas que explotan y las insignias que se ganan jugando.
const GRADO_TXT = ['bronce', 'plata', 'oro', 'excepcional'];
function historiasMercado(V) {
  const mercado = V.mercado || [], usadas = new Set(), cadenas = [];
  const preceden = new Set(mercado.map((x) => x.reemplaza).filter(Number.isInteger));
  mercado.forEach((f, i) => {
    if (!Number.isInteger(f.reemplaza) || preceden.has(i)) return;
    const pasos = [f];
    let indice = f.reemplaza;
    while (Number.isInteger(indice) && indice >= 0 && indice < i) {
      const venta = mercado[indice];
      if (!venta || venta.tipo !== 'fichaje' || venta.de !== pasos[0].a) break;
      pasos.unshift(venta);
      i = indice;
      indice = venta.reemplaza;
    }
    if (pasos.length < 2 || usadas.has(pasos[0])) return;
    usadas.add(pasos[0]);
    cadenas.push({ rot: 'Fichajes en cadena', tit: `${pasos[0].jugador} abre una cadena de fichajes`,
      txt: pasos.map((x, k) => k === 0 ? `${x.jugador} sale de ${x.de} hacia ${x.a}` : `${x.a} busca su reemplazo y ficha a ${x.jugador} de ${x.de}`).join('. ') + '.' });
  });
  const veterano = mercado.find((x) => x.reputacion);
  if (veterano) cadenas.push({ rot: 'El peso de la trayectoria', tit: `${veterano.a} apuesta por ${veterano.jugador}`,
    txt: `Su nivel de temporadas anteriores le dio prioridad en la lista de candidatos. Llega de ${veterano.de} con ${veterano.edad} años.` });
  return cadenas.slice(0, 4);
}

const PUESTOS_DINAMICA = { POR: 'la portería', DEF: 'la defensa', MED: 'el centro del campo', DEL: 'la delantera' };
function dinamicaDe(V) {
  const nombres = PUESTOS_DINAMICA, out = [];
  const pon = (tema, titulo, texto) => out.push({ tema, titulo: artClubes(titulo), texto: artClubes(texto) });
  const perfiles = { cedidos: 'Dependió de cedidos y busca cubrir los puestos que pierde al devolverlos.', veteranos: 'Subió con veteranos y busca refuerzos más jóvenes.',
    jovenes: 'Subió con jóvenes que ya jugaban juntos. En el mercado procura conservar ese bloque.' };
  (V.dinamica || []).forEach((x) => {
    if (x.tipo === 'tactica') pon('Tácticas', `El ${x.dibujo} gana peso en ${x.pais}`,
      `${x.clubes.join(' y ')} obtuvieron buenos resultados con ese dibujo. Otros técnicos podrán probarlo si les encaja la plantilla.`);
    if (x.tipo === 'imitacion') pon('Tácticas', `El ${x.dibujo} se extiende en ${x.pais}`,
      `${x.clubes.join(', ')} se inclinaron por ese dibujo tras los resultados de otros clubes.`);
    if (x.tipo === 'ascenso') pon('Ascensos', `Así sube el ${x.club}`, perfiles[x.perfil]);
    if (x.tipo === 'recuperacion') pon('Alineaciones', `${x.suplente} conserva el puesto`,
      `${x.titular} volvió a estar disponible en el ${x.club}, pero ${x.suplente} siguió como titular tras ${x.partidos} partidos en el once durante la baja.`);
    if (x.tipo === 'enlace') pon('Tácticas', `${x.medio} y ${x.punta}, la conexión del ${x.club}`,
      `El pase y la visión del centrocampista se combinaron con los desmarques del delantero en ${x.partidos} partidos.`);
    if (x.tipo === 'ruta') pon('Ojeadores', `El ${x.club} vuelve a mirar hacia ${x.pais}`,
      `El rendimiento de ${x.jugador} reforzó el interés del club por ese mercado.`);
    if (x.tipo === 'prioridad') pon('Banquillos', `${x.tecnico} y la directiva priorizan puestos distintos`,
      `El técnico quería reforzar ${nombres[x.pedida]}. El club fichó a ${x.jugador} para ${nombres[x.comprada]} y dejó pendiente el puesto que pidió.`);
    if (x.tipo === 'sucesion') pon('Mercado', `El ${x.club} prepara su portería`,
      `Fichó a ${x.sustituto} como opción de futuro mientras ${x.titular} sigue en la plantilla.`);
    if (x.tipo === 'regreso') pon('Mercado', `${x.jugador} vuelve al ${x.club}`,
      `${x.desde ? 'Deja el ' + x.desde + ' y acepta' : 'Estaba libre y acepta'} menos de lo que pediría en otro contrato para volver al club donde se formó.`);
    if (x.tipo === 'vestuario') pon('Vestuario', `Tensión entre ${x.grupo === 'jovenes' ? 'los jóvenes' : 'los veteranos'} del ${x.club}`,
      `Con ${x.tecnico}, ${x.afectados.slice(0, 5).join(', ')} ${x.grupo === 'jovenes' ? 'apenas encontraron minutos en el primer equipo' : 'perdieron minutos respecto a la temporada anterior'}.`);
  });
  torneosSelecciones(V).forEach(({ T }) => (T.relevosGeneracion || []).forEach((x) =>
    pon('Selecciones', `${x.seleccion} cambia ${nombres[x.pos]}`, `${x.salidas.join(', ')} estaban entre los veteranos de la convocatoria anterior y quedaron fuera de esta lista.`)));
  const cuentas = V.finanzas || [];
  const conEuropa = cuentas.filter((x) => x.partidosContinental >= 4).sort((a, b) => (b.gastoContinental - b.continental) - (a.gastoContinental - a.continental))[0];
  if (conEuropa && conEuropa.gastoContinental) pon('Economía', `La factura continental del ${conEuropa.club}`,
    `${conEuropa.partidosContinental} partidos, ${eur(conEuropa.continental)} de ingresos adicionales y ${eur(conEuropa.gastoContinental)} de gastos por jugar y viajar. Los premios van aparte.`);
  const reserva = cuentas.filter((x) => x.reserva > 0 && x.ventas > 0).sort((a, b) => b.reserva - a.reserva)[0];
  if (reserva) pon('Economía', `El ${reserva.club} separa dinero de las ventas`, `Tiene ${eur(reserva.reserva)} reservados para compromisos del club. Esa cantidad queda fuera del presupuesto de fichajes.`);
  const porTV = cuentas.filter((x) => x.tv > 0).sort((a, b) => b.tv - a.tv)[0];
  if (porTV) pon('Economía', `El reparto de televisión beneficia al ${porTV.club}`,
    `El reparto más igualado le deja ${eur(porTV.tv)} adicionales de los ingresos de su liga.`);
  return out;
}
function dinamicaHtml(V) {
  const temas = new Map();
  dinamicaDe(V).forEach((x) => {
    const lista = temas.get(x.tema) || [];
    lista.push(x);
    temas.set(x.tema, lista);
  });
  if (!temas.size) return '';
  return `<div class="caja"><span class="rotulo">Cómo cambia el fútbol</span>${[...temas].map(([tema, noticias]) =>
    `<details><summary>${esc(tema)}</summary>${noticias.slice(0, 8).map((x) =>
      `<div class="resultado"><span><span>${esc(x.titulo)}<small>${esc(x.texto)}</small></span></span></div>`).join('')}</details>`).join('')}</div>`;
}

function sorpresasHtml(V) {
  const nov = V.veranoHecho ? V.novedades || [] : [];
  const joyas = nov.filter((x) => x.tipo === 'joya').sort((a, b) => b.tec - a.tec).slice(0, 3).map((x) => `<article class="noticia"><div class="arriba"><span class="rotulo rojo">La joya inesperada</span>${marcaDif(`De verdad su mejor nivel fue ${nivel(x.real)}`)}</div><h2 class="titulo medio">${nombreJ(x.jugador)} explota en el ${esc(x.club)}</h2><p>Tiene ${x.edad} años y nivel ${nivel(x.niv)}, pero esta temporada ha dado un salto que nadie vio venir. Los ojeadores ya hablan de un techo de ${nivel(x.tec)}. En este universo su carrera puede ser otra.</p></article>`).join('');
  const graves = nov.filter((x) => x.tipo === 'lesion' && x.niv >= 870).sort((a, b) => b.niv - a.niv).slice(0, 2).map((x) => `<article class="noticia"><span class="rotulo rojo">Lesión grave</span><h2 class="titulo medio">${nombreJ(x.jugador)} se rompe</h2><p>El jugador del ${esc(x.club)}, de ${x.edad} años, estará ${x.meses ? `${x.meses} meses` : 'meses'} parado${x.parte ? `: ${x.recae ? 'recae de ' : 'es '}${esc(x.parte)}` : ''}. Tenía nivel ${nivel(x.niv)} y vuelve con ${nivel(x.queda)}. Dentro de un año se sabrá si recupera lo que era.</p></article>`).join('');
  const vueltas = nov.filter((x) => x.tipo === 'regreso' && x.niv >= 850).sort((a, b) => b.niv - a.niv).slice(0, 2).map((x) => `<article class="noticia"><span class="rotulo rojo">El regreso</span><h2 class="titulo medio">${nombreJ(x.jugador)} vuelve a ser el que era</h2><p>Un año después de su lesión grave, el jugador del ${esc(x.club)} ha recuperado su nivel: ${nivel(x.niv)}.</p></article>`).join('');
  const records = nov.filter((x) => x.tipo === 'record').map((x) => `<article class="noticia hito-record"><span class="rotulo rojo">Récord histórico</span><h2 class="titulo medio">${esc(x.titulo)}</h2><p>${esc(x.texto)}</p></article>`).join('');
  const duelos = nov.filter((x) => x.tipo === 'rivalidad').map((x) => `<article class="noticia"><span class="rotulo rojo">Nace una rivalidad</span><h2 class="titulo medio">${nombreJ(x.a)} contra ${nombreJ(x.b)}</h2><p>Llevan tres temporadas entre los tres mejores del mundo, uno en el ${esc(x.clubA)} y otro en el ${esc(x.clubB)}. Desde hoy, cuando se enfrenten, los dos jugarán por encima de su nivel.</p></article>`).join('');
  const peso = (x) => x.grado * 1000 + (x.id === 'bandera' || x.id === 'hierro' ? -400 : 0) + x.niv;
  const ins = nov.filter((x) => x.tipo === 'insignia' && (x.grado >= 1 || x.niv >= 870)).sort((a, b) => peso(b) - peso(a)).slice(0, 10);
  const caja = ins.length ? `<div class="caja"><span class="rotulo">Insignias ganadas esta temporada</span>${ins.map((x) => `<div class="resultado"><span><span>${nombreJ(x.jugador)}<small>${esc(x.club)} · ${esc(Mundo.INSIGNIAS[x.id].efecto)}</small></span></span><span class="insignia g${x.grado}">${esc(x.nombre)}${Mundo.INSIGNIAS[x.id].temporal ? '' : ' · ' + GRADO_TXT[x.grado]}</span></div>`).join('')}</div>` : '';
  // Lo que pasa en los despachos y en los vestuarios también es noticia.
  const art = (rot, tit, txt) => `<article class="noticia"><span class="rotulo rojo">${rot}</span><h2 class="titulo medio">${artClubes(tit)}</h2><p>${artClubes(txt)}</p></article>`;
  const secuelas = nov.filter((x) => x.tipo === 'secuela' && x.antes >= 850).sort((a, b) => b.antes - a.antes).slice(0, 1).map((x) => art('Ya no es el mismo', `${nombreJ(x.jugador)} no se recupera de su lesión`, `Un año después${x.parte ? ` de romperse ${esc(x.parte)}` : ''}, el jugador del ${esc(x.club)} sigue lejos de lo que era: tenía nivel ${nivel(x.antes)} y hoy es ${nivel(x.niv)}. Con ${x.edad} años, quizá no vuelva a verse su mejor versión.`)).join('');
  const culeb = (V.culebrones || []).slice().sort((a, b) => b.niv - a.niv).slice(0, 2).map((x) => x.tipo === 'caido'
    ? art('Culebrón', `Se cae el fichaje de ${esc(x.jugador)} por el ${esc(x.a)}`, `Estaba todo hecho para dejar el ${esc(x.de)}: reconocimiento médico, camiseta preparada y foto en el estadio. A última hora todo salta por los aires y se queda donde estaba.`)
    : art('Culebrón', `${esc(x.jugador)} elige al ${esc(x.a)}`, `El ${esc(x.pierde)} pujó hasta el último día. Durante semanas no se habló de otra cosa; al final, el ${esc(x.a)} se lo lleva del ${esc(x.de)}.`));
  const vest = (V.vestuario || []).filter((x) => x.gana === 'jugador' || nivel(x.niv || 0) >= 680).slice(0, 2).map((x) => x.gana === 'jugador'
    ? art('Vestuario roto', `${esc(x.jugador)} gana el pulso a ${esc(sinApodo(x.entrenador))}`, `${x.confianza ? `La figura del ${esc(x.club)} dejó de creer en su técnico` : `Mal año en el ${esc(x.club)}`} y guerra abierta en el vestuario. La directiva elige a su estrella: el entrenador, a la calle.`)
    : art('Vestuario roto', `${esc(x.jugador)} choca con ${esc(sinApodo(x.entrenador))}`, `${x.confianza ? 'Hacía meses que no se hablaban: el jugador había perdido la confianza en su técnico.' : x.fiestero ? 'Las noches de fiesta y un mal año acabaron con la paciencia del técnico.' : 'Reproches en público, un entrenamiento a gritos y un mal año.'} El ${esc(x.club)} se pone del lado del entrenador${(V.mercado || []).some((y) => y.tipo === 'fichaje' && y.jugador === x.jugador) ? ' y lo vende este mismo verano' : ' y le busca salida'}.`));
  const estadios = (V.estadios || []).slice(0, 3).map((x) => x.cambio
    ? art('Estadio', `El ${esc(x.viejo)} pasa a llamarse ${esc(x.nuevo)}`, `Mismo campo, nombre nuevo: desde esta temporada el ${esc(x.club)} juega en el ${esc(x.nuevo)}.`)
    : x.mudanza ? art('Estadio', `El ${esc(x.club)} se muda al ${esc(x.nuevo)}`, `Deja el ${esc(x.viejo)} después de ${x.anios} años y desde esta temporada juega en el ${esc(x.nuevo)}.`)
    : art('Estadio nuevo', `El ${esc(x.club)} estrena el ${esc(x.nuevo)}`, `Adiós al ${esc(x.viejo)} después de ${x.anios} años. Último partido con lágrimas en la grada y, desde esta temporada, casa nueva: más asientos y más ingresos.`));
  const escandalos = (V.escandalos || []).map((x) => art('Escándalo', `El ${esc(x.club)}, en el centro de la tormenta`, `La federación de ${esc(x.pais)} investiga al club por ${esc(x.texto)}. De momento: una multa de ${eur(x.multa)}, el nombre del club por los suelos y la obligación de vender este verano para cuadrar las cuentas.`)).join('');
  const duenos = (V.duenos || []).map((x) => art('Nuevo dueño', `Llega el dinero al ${esc(x.club)}`, `Un nuevo propietario con una fortuna compra el club y promete fichajes y títulos. El ${esc(x.club)} pasa a jugar en otra liga económica: ojo a sus próximos veranos.`)).join('');
  const objs = V.objetivos || [], grande = (n) => (objs.find((o) => o.club === n) || {}).prestigio || 0;
  const fracasos = objs.filter((o) => o.balance === 'fracaso' && (o.descenso || o.prestigio >= 780)).sort((a, b) => b.prestigio - a.prestigio).slice(0, 2).map((o) => art('Balance de temporada', o.descenso ? `${esc(o.club)} desciende` : `${esc(o.club)} acaba ${o.puesto}.º`, `Su objetivo en liga era ${esc(Mundo.OBJETIVOS[o.objetivo].toLowerCase())}.`)).join('');
  const hazanas = objs.filter((o) => (o.balanceLiga || o.balance) === 'superado' && (o.objetivo === 'salvarse' || o.objetivo === 'media') && o.puesto <= 3).sort((a, b) => a.puesto - b.puesto || a.prestigio - b.prestigio).slice(0, 2).map((o) => art('La sorpresa del año', `El ${esc(o.club)}, ${o.puesto}.º en ${esc(o.pais)}`, `Empezó la temporada con un objetivo modesto (${esc(Mundo.OBJETIVOS[o.objetivo].toLowerCase())}) y ha acabado entre los tres primeros.`)).join('');
  const banq = (V.banquillos || []);
  const presis = (V.presidentes || []).filter((x) => grande(x.club) >= 700).slice(0, 2).map((x) => art('Nuevo presidente', `${esc(x.nombre)} toma el mando del ${esc(x.club)}`, `${x.sale ? `Releva a ${esc(x.sale)}. ` : ''}${esc((Mundo.ESTILOS_PRESIDENTE[x.estilo] || 'Llega con ideas propias').split(':').pop().trim().replace(/^./, (ch) => ch.toUpperCase()))}. El club cambia de manos y de manera de hacer las cosas.`)).join('');
  const adioses = banq.filter((x) => x.adios && grande(x.club) >= 700).slice(0, 2).map((x) => art('Fin de una era', `${esc(sinApodo(x.sale))} deja el ${esc(x.club)} después de ${x.anios} años`, 'No lo echa nadie: es él quien decide que el ciclo está cumplido. Se va con el respeto de la grada y el banquillo queda muy grande para el que venga.')).join('');
  const despidos = banq.filter((x) => x.motivo === 'despedido' && grande(x.club) >= 720).sort((a, b) => grande(b.club) - grande(a.club)).slice(0, 2).map((x) => art('Despido', `El ${esc(x.club)} echa a ${esc(x.sale)}`, `El equipo acabó ${x.puesto ? x.puesto + '.º' : 'lejos de lo esperado'} y la directiva no ha esperado más.`)).join('');
  const robos = banq.filter((x) => x.motivo === 'fichado').slice(0, 1).map((x) => art('Golpe en los banquillos', `${esc(x.entra)} deja el ${esc(x.de)} por el ${esc(x.club)}`, 'Un grande ha ido a buscar a su entrenador a otro club, y se lo ha llevado.')).join('');
  const lios = (V.mercado || []).filter((x) => x.tipo === 'fichaje' && x.motivo === 'acabó mal con su club' && x.niv >= 800).sort((a, b) => b.niv - a.niv).slice(0, 2).map((x) => art('Portazo', `${nombreJ(x.jugador)} acaba mal con el ${esc(x.de)}`, `Después de meses de tensión con el club, se marcha al ${esc(x.a)}.`)).join('');
  const renov = (V.mercado || []).filter((x) => x.tipo === 'renovación' && x.niv >= 900).sort((a, b) => b.niv - a.niv).slice(0, 1).map((x) => art('Renovación', `${nombreJ(x.jugador)} renueva con el ${esc(x.de)}`, `Se le acababa el contrato y podía irse gratis, pero ha firmado hasta ${x.hasta}.`)).join('');
  const gratis = (V.mercado || []).filter((x) => x.tipo === 'fichaje' && /gratis/.test(x.motivo || '') && x.niv >= 850).sort((a, b) => b.niv - a.niv).slice(0, 1).map((x) => art('Se va gratis', `${nombreJ(x.jugador)} deja el ${esc(x.de)} sin dejar un euro`, `No quiso renovar y, con el contrato acabado, ficha por el ${esc(x.a)}.`)).join('');
  const desarrollo = nov.filter((x) => x.tipo === 'desarrollo-lento' || x.tipo === 'desarrollo-reactivado')
    .sort((a, b) => b.tec - a.tec).slice(0, 2).map((x) => x.tipo === 'desarrollo-lento'
      ? art('Le falta continuidad', `${nombreJ(x.jugador)} busca más minutos`, `Jugó el ${x.porcentaje} % de los minutos de sus últimas ${x.temporadas} temporadas en competición. Su progreso se ha frenado y puede retomarlo si gana continuidad.`)
      : art('Recupera el ritmo', `${nombreJ(x.jugador)} vuelve a avanzar`, `Su última temporada en el ${esc(x.club)} le permitió recuperar continuidad o dar un salto de nivel.`)).join('');
  const rotos = nov.filter((x) => x.tipo === 'vestuario').slice(0, 1).map((x) => art('Vestuario roto', `Mal ambiente en el ${esc(x.club)}`, `${x.nombres.map(esc).join(' y ')} no se soportan y el grupo lo nota. Si nadie pone orden, el equipo rendirá por debajo de lo que vale.`)).join('');
  const bomba = (V.mercado || []).filter((x) => x.tipo === 'fichaje' && x.niv >= 930 && x.motivo && !/gratis|acabó mal/.test(x.motivo)).sort((a, b) => b.niv - a.niv).slice(0, 1).map((x) => art('El fichaje del verano', `${nombreJ(x.jugador)}, del ${esc(x.de)} al ${esc(x.a)}`, `Nivel ${nivel(x.niv)}${x.precio ? ', ' + precioTxt(x.precio) : ''}. El motivo: ${esc(x.motivo)}.`)).join('');
  const fiestas = nov.filter((x) => x.tipo === 'fiesta' && x.niv >= 850).sort((a, b) => b.niv - a.niv).slice(0, 1).map((x) => art('Fuera de forma', `${nombreJ(x.jugador)} vuelve del verano con kilos de más`, `El jugador del ${esc(x.club)} no se ha cuidado en vacaciones. Le costará toda la temporada recuperar su nivel.`)).join('');
  // El dinero: quién ha tirado la casa por la ventana y quién está al borde de la quiebra.
  const fin = V.finanzas || [], gastador = fin.slice().sort((a, b) => (b.compras - b.ventas) - (a.compras - a.ventas))[0], vendedor = fin.slice().sort((a, b) => (b.ventas - b.compras) - (a.ventas - a.compras))[0];
  const dinero = (gastador && gastador.compras - gastador.ventas > 0.25 * gastador.ingresos ? art('El talonario', `El ${esc(gastador.club)} tira la casa por la ventana`, `Gasta ${eur(gastador.compras)} en fichajes y solo ingresa ${eur(gastador.ventas)} por ventas. Le quedan ${eur(gastador.caja)} en caja.`) : '')
    + fin.filter((x) => x.rescate).slice(0, 2).map((x) => art('Al borde de la quiebra', `El ${esc(x.club)} tiene que refinanciar su deuda`, 'Años gastando más de lo que ingresa. El club pierde nombre y tendrá que vender.')).join('')
    + (vendedor && vendedor.ventas - vendedor.compras > 0.3 * vendedor.ingresos && vendedor !== gastador ? art('Hacer caja', `El ${esc(vendedor.club)} vende por ${eur(vendedor.ventas)}`, `Y solo gasta ${eur(vendedor.compras)}. Un verano de salidas que le deja ${eur(vendedor.caja)} en caja.`) : '');
  // Lo que dicen jugadores y entrenadores.
  const dichos = declaraciones(V), declara = dichos.length ? `<div class="caja"><span class="rotulo">Declaraciones</span>${dichos.map((d) => `<div class="resultado"><span><span>${d.rol === 'entrenador' ? `<button type="button" class="nombre" data-e="${esc(d.nombre)}" data-ec="${esc(d.club)}">${esc(sinApodo(d.nombre))}</button>` : nombreJ(d.nombre)} <small>${d.rol === 'entrenador' ? 'Entrenador · ' : ''}${esc(d.club || '')}</small><small><b>${esc(d.frase)}</b> ${esc(d.txt)}</small></span></span></div>`).join('')}</div>` : '';
  // El ego: un entrenador que se va al club de sus sueños.
  const egos = (V.banquillos || []).filter((x) => x.ego).map((x) => art('El banquillo soñado', `${esc(sinApodo(x.entra))} ya es entrenador del ${esc(x.club)}`, `${x.de ? `Deja el ${esc(x.de)} sin mirar atrás. ` : ''}«Solo hay un banquillo a la altura de lo que soy». Llega para ganarlo todo, y para que se hable de él.`)).join('');
  // Las leyendas vuelven al banquillo.
  const vuelven = (V.banquillos || []).filter((x) => x.leyenda && x.entra).slice(0, 2).map((x) => art('Vuelve una leyenda', `${esc(sinApodo(x.entra))}, nuevo entrenador del ${esc(x.club)}`, x.casa ? 'Fue figura de este club como jugador y ahora vuelve para sentarse en su banquillo. La grada lo recibe como a un hijo.' + (x.mentor ? ` Aprendió el oficio a las órdenes de ${esc(sinApodo(x.mentor))}.` : '') : ('Hace unos años era una figura sobre el césped. Ahora empieza su carrera en los banquillos.') + (x.mentor ? ` Aprendió el oficio a las órdenes de ${esc(sinApodo(x.mentor))}, y dicen que su equipo jugará igual.` : ''))).join('');
  // Triplete, sextete…: el club que lo gana todo.
  const plenos = plenosDe(V).slice(0, 2).map((x) => art(`¡${x.nombre[0].toUpperCase() + x.nombre.slice(1)}!`, `El ${esc(x.club)} gana ${x.t.length} títulos en un año`, `${esc(x.t.join(', '))}. ${x.t.length >= 6 ? 'Todo lo que se podía ganar. Un año para la historia del fútbol.' : x.t.length >= 3 && x.t.includes(nombreEuropa(V)) ? 'Liga, copa y Europa en la misma temporada: muy pocos equipos lo han conseguido.' : 'Una temporada redonda.'}`)).join('');
  // Las constantes de los entrenadores dan que hablar cada temporada.
  const dtNoticias = noticiasDT(V).map((x) => art(x.rot, x.tit, x.txt)).join('');
  // Récord mundial de traspaso: el fichaje más caro del verano supera a todos los anteriores de la partida.
  const caroHoy = (V.mercado || []).filter((x) => x.precio).sort((a, b) => b.precio - a.precio)[0], caroAntes = recordFichaje(temporadas(), V);
  const historias = historiasDe(V).map((h) => art(esc(h.rot), esc(h.tit), esc(h.txt))).join('');
  // Traiciones: quien se pone la camiseta del eterno rival. Pasa muy poco, y cuando pasa es portada.
  const traiciones = traicionesDe(V).slice(0, 3).map((x) => art('Traición', `${nombreJ(x.jugador)} ficha por el ${esc(x.a)}`, x.directa
    ? `Del ${esc(x.de)} al eterno rival, sin escalas${x.precio ? ` y por ${precioTxt(x.precio)}` : ''}. La afición que lo aplaudía ya quema su camiseta, y la vuelta al que fue su estadio promete ser un infierno.`
    : `Fue jugador del ${esc(x.traicion)} y ahora llega desde el ${esc(x.de)} para defender al enemigo. En su antigua casa no se lo van a perdonar.`)).join('');
  const recordT = caroHoy && caroAntes && caroHoy.precio > caroAntes.precio ? art('Récord de la partida', `${nombreJ(caroHoy.jugador)}, el fichaje más caro de la partida`, `El ${esc(caroHoy.a)} paga ${precioTxt(caroHoy.precio)} al ${esc(caroHoy.de)}. El récord anterior era de ${esc(caroAntes.jugador)}: ${precioTxt(caroAntes.precio)} en ${esc(caroAntes.temporada)}.`) : '';
  const promes = (() => { try { const ps = promesasDe(V), pick = (t, n) => ps.filter((x) => x.tipo === t).slice(0, n); return pick('rota', 2).concat(pick('cumplida', 1), pick('huerfana', 1), pick('lesion', 1), pick('nueva', 2)).map((x) => art(x.rot, esc(x.tit), esc(x.txt))).join(''); } catch (e) { return ''; } })();
  const confi = (() => { try { const cs = confianzaDe(V), pick = (t, n) => cs.filter((x) => x.tipo === t).slice(0, n); return pick('dimite', 1).concat(pick('rota', 2), pick('reencuentro', 1), pick('alta', 1)).map((x) => art(x.rot, esc(x.tit), esc(x.txt))).join(''); } catch (e) { return ''; } })();
  const salarios = sueldosDe(V).filter((x, i, xs) => xs.findIndex((y) => y.tipo === x.tipo) === i).slice(0, 4).map((x) => art(x.rot, esc(x.tit), esc(x.txt))).join('');
  const mercadoVivo = historiasMercado(V).map((x) => art(x.rot, esc(x.tit), esc(artClubes(x.txt)))).join('');
  return dinamicaHtml(V) + mercadoVivo + salarios + records + duelos + fracasos + hazanas + despidos + plenos + vest + promes + confi + culeb + estadios + escandalos + traiciones + adioses + presis + duenos + historias + secuelas + egos + declara + vuelven + robos + dtNoticias + recordT + dinero + bomba + lios + rotos + gratis + renov + desarrollo + joyas + graves + vueltas + fiestas + caja;
}
// Datos reales de formación y de maestros (datos/canteras.js). Solo se enseñan.
const canteraReal = (n) => (typeof CANTERAS_REALES !== 'undefined' && CANTERAS_REALES[n]) || null;
const canteraDe = (j) => j.cantera || (canteraReal(j.n) || [])[0] || '';
const maestrosDe = (n) => (typeof MAESTROS_REALES !== 'undefined' && MAESTROS_REALES[n]) || [];
// La relación entre dos entrenadores, en cualquiera de los dos sentidos: { alumno, maestro, r: [maestro, relación, club, desde, hasta] }.
function lazoDT(a, b) {
  const x = maestrosDe(a).find((r) => r[0] === b); if (x) return { alumno: a, maestro: b, r: x };
  const y = maestrosDe(b).find((r) => r[0] === a); return y ? { alumno: b, maestro: a, r: y } : null;
}
const lazoTxt = (r) => (r[1] === 'a' ? 'fue su ayudante' : r[1] === 'd' && !r[2] ? 'se declara su discípulo' : 'fue su jugador') + (r[2] ? ` en ${/^Selección/.test(r[2]) ? 'la ' + r[2] : artClubes('el ' + r[2])}` : '') + (r[3] ? ` (${r[3]}${r[4] && r[4] !== r[3] ? '-' + r[4] : ''})` : '') + (r[1] === 'd' && r[2] ? ' y se declara su discípulo' : '');
// La promesa de minutos: lo que se prometió este verano y cómo acabaron las del verano pasado.
// Devuelve piezas con rótulo, titular, texto y una frase, para las noticias, las declaraciones y el resumen copiado.
function promesasDe(V) {
  const P = V.promesas || {}, out = [], dt = (n) => sinApodo(n || 'el entrenador');
  const h = (t) => [...(t + V.temporada)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 9973, 7), elige = (xs, t) => xs[h(t) % xs.length];
  const orden = { rota: 0, cumplida: 1, huerfana: 2, lesion: 3, 'a medias': 4 };
  (P.resueltas || []).slice().sort((a, b) => (orden[a.estado] - orden[b.estado]) || b.niv - a.niv).forEach((x) => {
    const cifra = `${x.min} minutos en ${x.pj} ${x.pj === 1 ? 'partido' : 'partidos'} (el ${x.pct} % de lo que pudo jugar)`;
    const sale = (V.mercado || []).find((m) => m.tipo === 'fichaje' && m.jugador === x.jugador);
    if (x.estado === 'cumplida') out.push({ tipo: 'cumplida', niv: x.niv, rot: 'Promesa cumplida', tit: `${dt(x.dtHoy)} cumplió con ${x.jugador}`,
      txt: `El verano pasado ${x.dt === x.dtHoy ? 'le prometió' : `${dt(x.dt)} le prometió`} que iba a contar en el ${x.club}, y contó: ${cifra}${x.g >= 5 ? `, con ${x.g} goles` : ''}.`,
      quien: x.jugador, club: x.club, frase: elige([x.dtHoy && x.dtHoy !== x.dt ? `«${dt(x.dtHoy)} ha contado conmigo. Eso me ha dado confianza».` : '«El míster me dio su palabra y la mantuvo. Eso no se olvida».', '«Me dijeron que iba a jugar y he jugado. Ahora me toca a mí devolverlo».', '«Solo pedía una oportunidad de verdad. Me la dieron».'], x.jugador), pie: `${dt(x.dt)} le prometió minutos hace un año.` });
    else if (x.estado === 'rota') out.push({ tipo: 'rota', niv: x.niv, rot: 'Promesa rota', tit: `${x.jugador}: «Me prometieron minutos»`,
      txt: `${dt(x.dt)} aseguró el verano pasado que ${x.jugador} iba a contar en el ${x.club}. Ha jugado ${cifra}. ${sale ? `Se marcha al ${sale.a}.` : 'Sigue en el club, pero no lo olvida.'}`,
      quien: x.jugador, club: x.club, frase: elige(['«Me prometieron minutos y me he pasado el año en el banquillo».', '«Las palabras se las lleva el viento. Yo quiero jugar».', '«No pido regalos. Pido lo que me dijeron en verano».'], x.jugador), pie: `Jugó el ${x.pct} % tras la promesa de ${dt(x.dt)}.` });
    else if (x.estado === 'huerfana') out.push({ tipo: 'huerfana', niv: x.niv, rot: 'Promesa sin dueño', tit: `La palabra de ${dt(x.dt)} se fue con él`,
      txt: `Prometió minutos a ${x.jugador} y ya no está en el banquillo del ${x.club}. Con ${dt(x.dtHoy)} ha jugado ${cifra}. El nuevo técnico no se siente atado por lo que dijo otro.` });
    else if (x.estado === 'lesion') out.push({ tipo: 'lesion', niv: x.niv, rot: 'La promesa y la enfermería', tit: `Las lesiones se llevaron el año de ${x.jugador}`,
      txt: `${dt(x.dt)} le prometió minutos en el ${x.club}, pero pasó media temporada lesionado: ${x.min} minutos en todo el año. Nadie le reprocha nada al técnico.` });
    else out.push({ tipo: 'a medias', niv: x.niv, rot: 'Promesa a medias', tit: `${x.jugador}, ni titular ni olvidado`,
      txt: `${dt(x.dt)} le prometió minutos en el ${x.club} y le ha dado ${cifra}. La conversación de este verano no será fácil.` });
  });
  (P.nuevas || []).slice().sort((a, b) => b.niv - a.niv).forEach((x) => {
    const frase = x.motivo === 'joven' ? elige(['«Este año es el suyo. Va a jugar».', '«Tiene la edad que tiene, pero está preparado. Contará».', '«No lo voy a esconder más. Va a tener minutos».'], x.jugador)
      : x.motivo === 'fichaje' ? elige(['«Aquí va a ser importante. Por eso lo hemos traído».', '«Viene a jugar, no a mirar».'], x.jugador)
        : elige(['«Conmigo va a tener su oportunidad. Se lo he dicho a la cara».', '«Le he pedido que se quede. Va a jugar más».'], x.jugador);
    out.push({ tipo: 'nueva', niv: x.niv, rot: 'La promesa', tit: `${dt(x.dt)} promete minutos a ${x.jugador}`,
      txt: (x.motivo === 'joven' ? `El entrenador del ${x.club} se compromete en público con su joya de ${x.edad} años: ${frase}` : x.motivo === 'fichaje' ? `${x.jugador} se fue del ${x.de || 'su club'} porque no jugaba. En el ${x.club} le garantizan un sitio: ${frase}` : `${x.jugador} quería irse del ${x.club} para jugar más. Su entrenador lo convence de quedarse: ${frase}`) + ' Dentro de un año se verá si cumple.',
      quien: x.dt, club: x.club, frase, pie: `Sobre ${x.jugador}, este verano.` });
  });
  return out;
}
// Los importes firmados ya están en millones; no se vuelven a multiplicar por los precios de otra época.
// En millones con un decimal (o en miles si es poco): nadie lee una nómina euro a euro.
const salarioTxt = (v) => (v >= 1 ? `${(Math.round(v * 10) / 10).toLocaleString('es-ES')} millones €` : `${Math.round(v * 1000).toLocaleString('es-ES')} mil €`);
function sueldosDe(V) {
  const P = V.sueldos || {}, out = [];
  (P.ajustes || []).forEach((x) => out.push({ tipo: 'ajuste', rot: 'El precio de quedarse fuera', tit: `${x.club}, sin Europa y con una nómina alta`,
    txt: `La directiva reduce el presupuesto salarial a ${salarioTxt(x.objetivo)} al año. ${x.ventas.length ? `Ha vendido a ${x.ventas.join(', ')}. ` : ''}La nómina queda en ${salarioTxt(x.despues)}${x.despues > x.objetivo * 1.05 ? '; el ajuste sigue pendiente: los contratos vigentes se respetan.' : '.'}` }));
  (P.peticiones || []).slice().sort((a, b) => b.niv - a.niv).slice(0, 2).forEach((x) => out.push({ tipo: 'peticion', niv: x.niv, rot: 'La renovación',
    tit: x.estado === 'aceptada' ? `${x.club} mejora el contrato de ${x.jugador}` : `${x.jugador} pide un sueldo a la altura de su progreso`,
    txt: `Con ${x.edad} años y ${x.min} minutos, cobraba ${salarioTxt(x.cobra)} y pidió ${salarioTxt(x.pide)} al año. ` + (x.estado === 'aceptada' ? 'El club acepta y firma un nuevo contrato.' : x.estado === 'traspasado' ? `La petición quedó atrás con su fichaje por el ${x.destino}.` : 'El club aplaza la mejora porque no tiene margen; sigue cobrando lo pactado.'),
    quien: x.jugador, club: x.club,
    frase: x.estado === 'aceptada' ? '«El club ha reconocido mi trabajo. Ahora me toca responder en el campo».' : x.estado === 'traspasado' ? '«Empiezo una etapa nueva. El contrato anterior ya es historia».' : '«He crecido y quiero que mi contrato también lo refleje».' ,
    pie: x.estado === 'aceptada' ? 'Tras acordar la mejora de sueldo.' : x.estado === 'traspasado' ? `Tras fichar por el ${x.destino}.` : 'La mejora sigue pendiente; su sueldo no cambia.' }));
  (P.veteranos || []).slice().sort((a, b) => b.cobra - a.cobra).slice(0, 1).forEach((x) => out.push({ tipo: 'veterano', niv: x.niv, rot: 'El peso de un contrato', tit: `${x.jugador} conserva el sueldo que firmó`,
    txt: `Tiene ${x.edad} años y su nivel ha bajado desde la firma. El ${x.club} mantiene los ${salarioTxt(x.cobra)} anuales pactados hasta ${x.hasta}, aunque hoy pediría ${salarioTxt(x.pide)}.` }));
  (P.renovaciones || []).filter((x) => x.motivo === 'vencimiento').slice().sort((a, b) => b.niv - a.niv).slice(0, 1).forEach((x) => out.push({ tipo: 'renovacion', niv: x.niv, rot: 'Contrato renovado', tit: `${x.jugador} renueva con el ${x.club} hasta ${x.hasta}`,
    txt: `Al vencer su contrato, pacta ${salarioTxt(x.pide)} al año. Hasta ahora cobraba ${salarioTxt(x.cobra)}. La cantidad queda fijada hasta otra firma.` }));
  return out;
}
// La confianza entre jugadores y entrenadores: las que se rompen, los hombres de confianza, los reencuentros
// y el técnico que dimite porque le vendieron a su figura. Mismas piezas que promesasDe.
function confianzaDe(V) {
  const C = V.confianza || {}, out = [], dt = (n) => sinApodo(n || 'el entrenador');
  const h = (t) => [...(t + V.temporada)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 9973, 7), elige = (xs, t) => xs[h(t) % xs.length];
  (V.banquillos || []).filter((x) => x.dimite).forEach((x) => out.push({ tipo: 'dimite', niv: 9999, rot: 'Dimisión', tit: `${dt(x.sale)} deja el ${x.club}: «Me vendieron a ${x.vendido}»`,
    txt: `La directiva traspasó a su figura el verano pasado y el equipo lo pagó${x.puesto ? `: acabó ${x.puesto}.º` : ''}. El técnico no espera a que lo echen.`,
    quien: x.sale, club: x.club, frase: elige(['«Me pidieron resultados y me quitaron al mejor. Así no se puede trabajar».', '«Yo construí el equipo alrededor de él. Lo vendieron sin preguntarme».'], x.sale), pie: `Al dimitir. El club había vendido a ${x.vendido}.` }));
  (C.rotas || []).filter((x) => nivel(x.niv) >= 560).sort((a, b) => b.niv - a.niv).forEach((x) => {
    const sale = (V.mercado || []).find((m) => m.tipo === 'fichaje' && m.jugador === x.jugador);
    out.push({ tipo: 'rota', niv: x.niv, rot: 'Confianza rota', tit: `${x.jugador} ya no cree en ${dt(x.dt)}`,
      txt: `Ha jugado el ${x.pct} % de lo que pudo en el ${x.club}${x.promesa === 'rota' ? ', después de que le prometieran minutos' : ''}. ${x.estrella ? 'Es una de las figuras del equipo, y la' : 'La'} relación está rota: ${sale ? `se marcha al ${sale.a}` : 'quiere salir'}.`,
      quien: x.jugador, club: x.club, frase: elige(['«Con este entrenador no cuento. Está claro».', '«Yo he hecho mi parte. Él sabrá por qué no juego».', '«No tengo nada que hablar con el míster».'], x.jugador), pie: `Sobre ${dt(x.dt)}. Jugó el ${x.pct} %.` });
  });
  (C.altas || []).filter((x) => nivel(x.niv) >= 600).sort((a, b) => b.niv - a.niv).forEach((x) => out.push({ tipo: 'alta', niv: x.niv, rot: 'Hombre de confianza', tit: `${x.jugador}, el hombre de ${dt(x.dt)}`,
    txt: `Lo juega casi todo en el ${x.club} (el ${x.pct} %)${x.promesa === 'cumplida' ? ' y el técnico le cumplió lo que le prometió' : ''}. Un jugador que se siente así rinde más.`,
    quien: x.dt, club: x.club, frase: elige([`«Mientras yo esté aquí, ${corto(x.jugador)} juega».`, `«${corto(x.jugador)} es mi entrenador dentro del campo».`, `«Con jugadores como ${corto(x.jugador)} mi trabajo es fácil».`], x.jugador), pie: `Sobre ${x.jugador}.` }));
  const anteriores = new Set(temporadas().filter((T) => T.anio < V.anio)
    .flatMap((T) => ((T.confianza || {}).reencuentros || []).map((x) => JSON.stringify([x.jugador, x.dt, x.club]))));
  (C.reencuentros || []).filter((x) => nivel(x.niv) >= 560 && !anteriores.has(JSON.stringify([x.jugador, x.dt, x.club]))).sort((a, b) => b.niv - a.niv).forEach((x) => out.push(x.v > 0
    ? { tipo: 'reencuentro', niv: x.niv, rot: 'Reencuentro', tit: `${x.jugador} vuelve a las órdenes de ${dt(x.dt)}`, txt: `Coincidieron en el ${x.donde || 'pasado'} y el técnico le dio galones. Ahora se juntan en el ${x.club}.`, quien: x.jugador, club: x.club, frase: '«Con él siempre he jugado mi mejor fútbol».', pie: `Sobre ${dt(x.dt)}, con quien ya coincidió${x.donde ? ` en el ${x.donde}` : ''}.` }
    : { tipo: 'reencuentro', niv: x.niv, rot: 'Reencuentro incómodo', tit: `${x.jugador} se cruza otra vez con ${dt(x.dt)}`, txt: `En el ${x.donde || 'pasado'} acabaron mal: el técnico lo apartó. Ahora coinciden en el ${x.club}. Vuelven a trabajar juntos tras aquel desencuentro.`, quien: x.jugador, club: x.club, frase: '«Lo pasado, pasado está. Pero no se me ha olvidado».', pie: `Sobre ${dt(x.dt)}, que lo apartó${x.donde ? ` en el ${x.donde}` : ''}.` }));
  return out;
}
// Enero: la prensa revisa las promesas de minutos del verano con lo jugado en la primera vuelta.
function promesasEnero() {
  const prev = cerradas[cerradas.length - 1], ps = prev && prev.promesas && prev.promesas.nuevas; if (!ps || !ps.length || !S || !S.G) return [];
  return ps.filter((p) => p.anio === S.anio).map((p) => {
    const x = S.G.find((y) => y.nombre === p.jugador && y.club === p.club), jor = Math.max(0, ...S.G.filter((y) => y.club === p.club).map((y) => y.jorMitad || 0)); if (!jor) return null;
    const min = (x && x.minMitad) || 0, pct = Math.round(100 * min / (90 * jor)), dt = sinApodo(p.dt);
    return { peso: 5 + nivel(p.niv) / 100 + (pct < 35 ? 3 : 0), seccion: 'La promesa, a examen', jugador: p.jugador,
      titular: pct >= 55 ? `${dt} está cumpliendo con ${p.jugador}` : pct < 35 ? `${p.jugador} sigue esperando los minutos que le prometieron` : `${p.jugador} juega, pero menos de lo prometido`,
      texto: `En verano ${dt} dijo que iba a contar en el ${p.club}. A mitad de liga lleva ${min} minutos en ${jor} jornadas (el ${pct} %).${pct < 35 ? ' Queda media temporada para arreglarlo.' : ''}` };
  }).filter(Boolean);
}
function insigniasHtml(j) {
  const ids = Object.keys(j.ins || {});
  const cr = canteraReal(j.n), cant = canteraDe(j);
  if (!ids.length && !j.joya && !j.grave && !j.rival && !cant) return '';
  const chips = ids.sort((a, b) => j.ins[b] - j.ins[a]).map((id) => { const I = Mundo.INSIGNIAS[id]; return `<span class="insignia g${j.ins[id]}" title="${esc(I.efecto)}. ${j.cnt && j.cnt[id] != null ? j.cnt[id] + ' ' + esc(I.cuenta) : ''}"><b>${esc(I.nombre)}</b> ${I.temporal ? '' : GRADO_TXT[j.ins[id]]}<small>${esc(I.efecto)}</small></span>`; }).join('');
  const joya = j.joya ? `<span class="insignia g2"><b>Joya inesperada</b> ${j.joya}<small>Explotó en ${j.joya}: en la vida real no llegó tan alto</small></span>` : '';
  const grave = (j.lesiones || []).length ? j.lesiones.map((l, i) => `<span class="insignia"><b>${i ? 'Recaída' : 'Lesión grave'}</b> ${esc(l.temporada)}<small>${esc(l.parte)} · ${l.meses} meses fuera, a los ${l.edad} años${i === j.lesiones.length - 1 && j.grave ? (j.grave.vuelve ? ' · volvió a su nivel' : '') : ''}</small></span>`).join('') : j.grave ? `<span class="insignia"><b>Lesión grave</b> ${j.grave.anio}<small>${j.grave.vuelve ? 'Volvió a su nivel un año después' : 'Se rompió a los ' + j.grave.edad + ' años'}</small></span>` : '';
  return `<div><span class="rotulo">Marcado por esta partida</span><div class="insignias">${cant ? `<span class="insignia g1"><b>Canterano</b> ${esc(cant)}<small>${cr && cr[0] === cant ? `Llegó a su cantera en ${cr[1]} y debutó con el primer equipo en ${cr[2]}` : 'Se formó y debutó allí'}${Mundo.CANTERAS[cant] ? ' · una de las grandes escuelas' : ''}</small></span>` : ''}${joya}${j.rival ? `<span class="insignia g2"><b>Rival: ${esc(j.rival)}</b><small>Se crece cuando se enfrentan</small></span>` : ''}${chips}${grave}</div></div>`;
}

// ---------- Figuras: goles, asistencias, regates, pases y nota (de un país o del mundo) ----------
let figStat = 'g';
const STATS = [['g', 'Goles'], ['a', 'Asistencias'], ['r', 'Regates'], ['p', 'Pases'], ['nota', 'Nota']];
function figurasHtml(V, pais) {
  const pills = (xs) => `<div class="pildoras" role="group" aria-label="Estadística">${xs.map(([id, txt]) => `<button type="button" data-stat="${id}" aria-pressed="${id === figStat}">${txt}</button>`).join('')}</div>`;
  if (!cerradaV(V)) {
    if (!['g', 'a'].includes(figStat)) figStat = 'g';
    const campo = figStat;
    const xs = golesEnMarcha(V, pais).filter((x) => x[campo] > 0).sort((a, b) => b[campo] - a[campo] || b.g - a.g).slice(0, 15);
    return pills(STATS.slice(0, 2)) + (xs.length ? xs.map((j, i) => goleadorFila(j, i, j[campo], pais ? '' : esc(j.pais))).join('') : '<div class="vacio">Todavía no ha empezado la liga.</div>')
      + `<p class="nota-pie">En lo que va de temporada, ligas de primera. Regates, pases, notas y premios, al terminar la temporada.</p>`;
  }
  const G = figurasDe(V, pais);
  let xs, valor, ley;
  if (figStat === 'g') { xs = [...G].sort((a, b) => b.g - a.g || a.pj - b.pj); valor = (j) => j.g; ley = 'Goles en todas las competiciones.'; }
  else if (figStat === 'a') { xs = [...G].sort((a, b) => b.a - a.a || b.g - a.g); valor = (j) => j.a; ley = 'Asistencias en todas las competiciones.'; }
  else if (figStat === 'r') { xs = [...G].sort((a, b) => b.regates - a.regates); valor = (j) => j.regates; ley = 'Regates exitosos.'; }
  else if (figStat === 'p') { xs = [...G].sort((a, b) => b.pasesOk - a.pasesOk); valor = (j) => `${j.pasesOk} <small>${Math.round(100 * j.pasesOk / Math.max(1, j.pases))}%</small>`; ley = 'Pases completados (y acierto).'; }
  else { xs = G.filter((j) => j.pj >= 15).sort((a, b) => b.notaTemp - a.notaTemp); valor = (j) => j.notaTemp.toFixed(2); ley = 'Nota del año, mínimo 15 partidos.'; }
  const campo = { g: 'g', a: 'a', r: 'regates', p: 'pasesOk', nota: 'pj' }[figStat];
  const donde = (j) => Object.entries(j.por || {}).filter(([, v]) => v[campo] > 0).map(([kk, v]) => `${kk} ${v[campo]}`).join(' · ');
  let premios;
  if (pais) {
    const pr = premiosDe(V, pais);
    premios = [
      premio(pais === 'España' ? 'Pichichi' : 'Máximo goleador', pr.pichichi, (j) => `${j.g} goles en liga`),
      premio(pais === 'España' ? 'Zamora' : 'Portero menos goleado', pr.zamora, (j) => `${j.enc} goles en ${j.pj} partidos`),
      premio('Mejor jugador', pr.mejor, (j) => `nota ${j.notaTemp.toFixed(2)}`)
    ].join('');
  } else {
    const pm = premiosMundo(V);
    premios = [
      ...pm.oficiales.map((x) => premio(x.nombre, x.j, x.linea)),
      (pm.podio || []).length > 1 ? `<div class="premio"><span>Podio del ${esc(pm.nombreMejor)}</span>${pm.podio.map((x, i) => `<small>${i + 1}.º ${nombreJ(x.nombre)} · ${esc(x.club)} · ${x.g} goles, ${x.a} asist., nota ${x.nota.toFixed(2)}</small>`).join('')}<small>El rendimiento, los títulos y el ajuste por nivel deciden las nominaciones. El orden final sale de 100 papeletas simuladas. Influyen la nacionalidad y los premios recientes.</small></div>` : '',
      pm.abierto ? `<div class="premio"><span>Si hubiera estado abierto a todos</span>${pm.abierto.cambia ? `<small><b>Lo habría ganado ${nombreJ(pm.abierto.podio[0].nombre)}</b> (${esc(pm.abierto.podio[0].nacion)}, ${esc(pm.abierto.podio[0].club)})</small>` : '<small>Habría ganado el mismo.</small>'}<small>${pm.abierto.podio.map((x, i) => `${i + 1}.º ${nombreJ(x.nombre)} · ${x.puntos} puntos`).join(' · ')}</small></div>` : '',
      pm.fueraRegla && !pm.abierto ? `<div class="premio"><span>Se quedó sin poder optar</span><small>${nombreJ(pm.fueraRegla.nombre)} · ${esc(pm.fueraRegla.club)} · nota ${pm.fueraRegla.nota.toFixed(2)}: lo habría ganado, pero ${esc(pm.fueraRegla.regla)}.</small></div>` : '',
      (pm.nominados || []).length > 3 ? `<div class="premio"><span>Los ${pm.nominados.length} nominados y sus votos</span>${pm.nominados.map((x, i) => `<small>${i + 1}.º ${nombreJ(x.nombre)} · ${esc(x.club)} · <b>${x.puntos} puntos</b>${x.primeros ? ` (${x.primeros} ${x.primeros === 1 ? 'primer puesto' : 'primeros puestos'})` : ''} · ${x.g} goles${x.mundial && x.mundial.g ? `, ${x.mundial.g} en el Mundial` : ''}</small>`).join('')}</div>` : '',
      pm.oficiales.length ? '' : premio('Mejor jugador del mundo', pm.mejor, (j) => `nota ${j.notaTemp.toFixed(2)}`),
      premio('Máximo goleador', pm.goleador, (j) => `${j.g} goles`),
      premio('Más asistencias', pm.asistente, (j) => `${j.a} asistencias`),
      premio('Mejor portero', pm.portero, (j) => `${j.enc} goles en ${j.pj} partidos`),
      premioDT(V),
      premio('Revelación (21 o menos)', pm.revelacion, (j) => `nota ${j.notaTemp.toFixed(2)}`)
    ].join('');
  }
  return (premios ? `<span class="rotulo">Premios ${V.temporada}</span><div class="premios" style="margin:6px 0 12px">${premios}</div>` : '') + onceIdeal(G, pais ? `Once ideal de ${nombreLiga(V, pais)}` : 'Once ideal del mundo') + pills(STATS)
    + xs.slice(0, 15).map((j, i) => goleadorFila(j, i, valor(j), `${pais ? '' : esc(j.eq.pais) + ' · '}${donde(j)}`)).join('')
    + `<p class="nota-pie">${ley} Jugadores de primera división.</p>`;
}

// El once de la temporada: 1-4-3-3 por nota, mínimo 15 partidos.
// El once ideal: los de mejor nota en cada puesto, con cuatro de un mismo club como mucho (si no, el campeón lo copaba entero).
function onceDe(G) {
  const cupo = { POR: 1, DEF: 4, MED: 3, DEL: 3 }, O = { POR: [], DEF: [], MED: [], DEL: [] }, porClub = {};
  G.filter((x) => x.pj >= 15 && cupo[x.pos]).sort((a, b) => b.notaTemp - a.notaTemp).forEach((x) => {
    if (O[x.pos].length >= cupo[x.pos] || (porClub[x.club] || 0) >= 4) return;
    O[x.pos].push(x); porClub[x.club] = (porClub[x.club] || 0) + 1;
  });
  return O;
}
function onceIdeal(G, titulo) {
  const O = onceDe(G), lineas = [O.DEL, O.MED, O.DEF, O.POR];
  if (!lineas[3].length) return '';
  const chip = (x) => `<button type="button" class="en-campo" data-j="${esc(x.nombre)}"><b>${esc(corto(x.nombre))}</b><small>${esc(x.club)} · ${x.notaTemp.toFixed(1).replace('.', ',')}</small></button>`;
  return `<span class="rotulo">${esc(titulo)}</span><div class="campo">${lineas.map((l) => `<div class="linea">${l.map(chip).join('')}</div>`).join('')}</div>`;
}

// Noticias de los entrenadores con constante: polémicas de The Special One, pizarra de Guardiola, milagros de Klopp…
const POLEMICAS = [
  (n, c) => [`${n}: «El balance se hace con resultados»`, `El técnico del ${c} hace su balance: «Las explicaciones cuentan, pero los resultados también. Me aplico la misma exigencia que al equipo».`],
  (n, c) => [`${n} reivindica su trabajo`, `«También hay que reconocer lo que hemos ganado». El técnico del ${c} recuerda los títulos de su trayectoria en la partida.`],
  (n, c) => [`${n}: «No elijo el equipo para gustar a todos»`, `«Tengo que decidir lo que creo mejor para el ${c}. Después me toca responder por esas decisiones».`],
  (n, c, r) => [`${n} habla de la competencia`, `${r ? `Sobre el ${r}: ` : ''}«Respeto a los rivales, pero mi trabajo es mejorar al ${c}. Compararnos no sustituye a entrenar».`],
  (n, c) => [`${n}: «La exigencia empieza por mí»`, `El entrenador del ${c} evita cargar toda la responsabilidad en el vestuario: «No puedo pedirles que mejoren si yo no reviso lo que hago».`]
];
function noticiasDT(V) {
  const out = [];
  try {
    if (!cerradaV(V)) return out;
    const nacional = (T, club) => T.campeon === club || ((T.R || {}).otros || []).some((o) => o.campeon === club);
    const titulos = (club) => { const t = []; if (V.europa === club) t.push(nombreEuropa(V)); OTRAS_COPAS.forEach(([id]) => { if (campeonOtra(V, id) === club) t.push(otraCopa(V, id).nombre); }); paisesDe(V).forEach((p) => { const C = copaDe(V, p); if (C && C.campeon === club) t.push(C.nombre); }); return t; };
    (V.objetivos || []).forEach((o) => {
      const don = o.entrenador && Mundo.donDT(o.entrenador); if (!don) return;
      const n = sinApodo(o.entrenador), c = o.club, tit = titulos(c), liga = nacional(V, c), h = [...(n + V.temporada)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 9973, 7);
      const rival = (V.objetivos.filter((x) => x.pais === o.pais && x.club !== c).sort((a, b) => b.prestigio - a.prestigio)[0] || {}).club;
      if (don === 'special') {
        // Reivindicar títulos exige haberlos ganado en esta partida.
        const gano = liga || tit.length || temporadas().some((T) => T !== V && cerradaV(T) && T.anio < V.anio && (T.objetivos || []).some((p) => p.entrenador === o.entrenador && (nacional(T, p.club) || T.europa === p.club)));
        const lista = gano ? POLEMICAS : POLEMICAS.filter((_, i) => i !== 1);
        const [t, x] = lista[h % lista.length](n, c, rival);
        out.push({ rot: 'Polémica', tit: esc(t), txt: esc(x) + (liga || tit.length ? ` Y encima gana: ${esc([liga ? 'la liga' : ''].concat(tit).filter(Boolean).join(', '))}.` : '') });
      } else if (don === 'tactico' && liga) out.push({ rot: 'La pizarra', tit: `${esc(n)} da otra lección táctica`, txt: `El ${esc(c)} gana la liga jugando a lo que quiere su entrenador${tit.length ? `, y suma ${esc(tit.join(', '))}` : ''}. Media Europa copia ya sus dibujos.` });
      else if (don === 'resucita' && (o.esperado - o.puesto >= 5 || (tit.length && o.puesto <= o.esperado) || (liga && o.esperado >= 3)) && o.esperado >= 2) out.push({ rot: 'Resurrección', tit: `${esc(n)} ha revivido al ${esc(c)}`, txt: `${o.puesto < o.esperado ? `Se le esperaba ${o.esperado}.º y acaba ${o.puesto}.º${tit.length ? `, con ${esc(tit.join(', '))} en la vitrina` : ''}` : `Acaba ${o.puesto}.º y mete ${esc(tit.join(', '))} en la vitrina`}. Donde llega, el equipo vuelve a creer.` });
      else if (don === 'orejona' && V.europa === c) out.push({ rot: 'Rey de Europa', tit: `${esc(n)} lleva al ${esc(c)} a lo más alto de Europa`, txt: `El ${esc(c)} conquista la ${esc(nombreEuropa(V))} con ${esc(n)} en el banquillo.` });
      else if (don === 'muro' && (o.balance === 'superado' || liga) && o.esperado >= 3) out.push({ rot: 'Partido a partido', tit: `El ${esc(c)} de ${esc(n)} tumba a los gigantes`, txt: `Con menos nombre que sus rivales acaba ${o.puesto}.º. Nadie quiere jugar contra ellos.` });
      else if (don === 'loco' && o.aniosDT === 0 && o.balance === 'superado') out.push({ rot: 'Locura', tit: `El ${esc(c)} de ${esc(n)} enamora`, txt: 'Presión a todo el campo y ataque sin freno en su primer año. La duda de siempre: cuánto aguantarán las piernas.' });
      else if (don === 'eterno' && o.aniosDT >= 9 && o.aniosDT % 5 === 4) out.push({ rot: 'Toda una vida', tit: `${esc(n)} cumple ${o.aniosDT + 1} años en el ${esc(c)}`, txt: 'Han pasado plantillas enteras y él sigue en el mismo banquillo, rehaciendo el equipo una vez más.' });
    });
    // Comparar estilos no demuestra que haya una pelea: solo se cuenta la clasificación.
    const con = (don) => (V.objetivos || []).filter((o) => o.entrenador && Mundo.donDT(o.entrenador) === don);
    con('special').forEach((a) => con('tactico').filter((b) => b.pais === a.pais).slice(0, 1).forEach((b) => {
      const gana = a.puesto < b.puesto ? a : b, pierde = gana === a ? b : a;
      out.unshift({ rot: 'Dos estilos', tit: `${esc(sinApodo(a.entrenador))} y ${esc(sinApodo(b.entrenador))}: dos maneras de competir`, txt: `${esc(sinApodo(gana.entrenador))} acaba ${gana.puesto}.º con el ${esc(gana.club)}; ${esc(sinApodo(pierde.entrenador))}, ${pierde.puesto}.º con el ${esc(pierde.club)}. Comparten liga, pero cada técnico tiene su propia forma de dirigir.` });
    }));
  } catch (e) { /* sin noticias */ }
  return out.slice(0, 4);
}
// Declaraciones: primero los hechos, después el carácter. No consumen azar del simulador.
function declaraciones(V) {
  if (!cerradaV(V)) return [];
  const candidatos = [], pm = premiosMundo(V), G = figurasDe(V), objs = V.objetivos || [];
  const hash = (s) => [...s].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
  const anio = Number(V.anio) || parseInt(V.temporada, 10) || 0;
  const R = V.R || {}, campeones = new Map();
  const esp = V.campeon || (R.T && R.T.tabla[0] && R.T.tabla[0].nombre);
  if (esp) campeones.set(esp, { nombre: 'liga', pais: 'España' });
  (R.otros || []).filter((o) => o.campeon).forEach((o) => campeones.set(o.campeon, {
    nombre: o.campeonPorCopa && o.C ? o.C.nombre : (o.reglas || {}).liga || 'liga', pais: o.pais
  }));
  const car = (j) => { try { return Mundo.caracterDe(j); } catch (e) { return 'normal'; } };
  const pon = (tipo, rol, prioridad, rot, nombre, club, frases, txt) => {
    if (!nombre || !club) return;
    const xs = Array.isArray(frases) ? frases : [frases];
    candidatos.push({ tipo, rol, prioridad, rot, nombre, club, frases: xs, txt: artClubes(txt), orden: hash(nombre + tipo) });
  };
  // El año desplaza las variantes: un mismo protagonista no repite su frase al año siguiente.
  const opciones = (d) => { const xs = d.frases.map((frase, i) => ({ frase, variante: d.tipo + ':' + i })), i = (hash(d.nombre + d.tipo) + anio) % xs.length; return xs.slice(i).concat(xs.slice(0, i)); };
  const movs = (V.mercado || []).filter((x) => x.tipo === 'fichaje');
  const trasladados = new Set(movs.map((x) => x.jugador));
  const retiros = new Set((V.retiros || []).map((x) => x.j.n));
  const salida = (n) => movs.find((x) => x.jugador === n);

  // Una disputa documentada pesa más que una frase de premio o de presentación.
  (V.vestuario || []).forEach((x) => {
    pon('vestuario', 'jugador', 110, 'El vestuario', x.jugador, x.club,
      x.gana === 'jugador' ? ['«He dado mi opinión, pero el banquillo lo decide la directiva».', '«Mi trabajo sigue estando en el campo. El club ha tomado su decisión».']
        : [`«Mi relación con ${sinApodo(x.entrenador)} se ha deteriorado. No voy a negarlo».`, '«Tenemos diferencias. Fingir que no pasa nada no ayuda».'], `Tras el conflicto con ${sinApodo(x.entrenador)} en el ${x.club}.`);
  });
  // Solo se atribuye una declaración a quien figura en la resolución de esa promesa.
  ((V.promesas || {}).resueltas || []).forEach((x) => {
    const dt = sinApodo(x.dtHoy || x.dt || 'el entrenador');
    if (x.estado === 'rota') pon('promesa', 'jugador', 105, 'Promesa incumplida', x.jugador, x.club,
      [`«He jugado el ${x.pct} %. Esperaba tener más sitio en el ${x.club}».`, `«Quiero hablar de mis minutos con ${dt}. Lo de este año no era lo que esperaba».`, '«Necesito saber qué papel voy a tener antes de decidir mi futuro».'], `${x.min} minutos tras la promesa de ${sinApodo(x.dt)}.${salida(x.jugador) ? ` Después ficha por el ${salida(x.jugador).a}.` : ''}`);
    else if (x.estado === 'cumplida') pon('promesa', 'jugador', 85, 'La oportunidad llegó', x.jugador, x.club,
      [`«En el ${x.club} he tenido los minutos que necesitaba. Ahora me toca aprovecharlos».`, `«${dt} ha contado conmigo y eso se nota en la confianza».`, `«Con ${x.min} minutos ya he podido demostrar lo que puedo aportar».`], `Jugó el ${x.pct} % de los minutos disponibles.${x.dtHoy && x.dtHoy !== x.dt ? ` La promesa era de ${sinApodo(x.dt)}; los minutos llegaron con ${dt}.` : ''}`);
  });
  ((V.confianza || {}).rotas || []).filter((x) => nivel(x.niv) >= 560).forEach((x) => pon('confianza', 'jugador', 100, 'Confianza rota', x.jugador, x.club,
    [`«Con ${sinApodo(x.dt)} he tenido poco sitio. Tenemos que hablarlo».`, `«He jugado el ${x.pct} % de los minutos. Así cuesta encontrar continuidad».`, '«Necesito jugar para recuperar la confianza. Mi situación tiene que cambiar».'], `La relación con ${sinApodo(x.dt)} se deterioró en el ${x.club}.`));

  // Los técnicos tienen voz por lo que ocurrió en su equipo, aunque no sean maestros famosos.
  (V.banquillos || []).forEach((x) => {
    if (x.dimite && x.vendido) pon('dimision', 'entrenador', 115, 'El técnico dimite', x.sale, x.club,
      [`«La salida de ${x.vendido} cambió el proyecto. He decidido dejarlo».`, `«Sin ${x.vendido}, el equipo cambió y los resultados no acompañaron. Mi etapa termina aquí».`, '«No comparto el rumbo del proyecto. Prefiero dar un paso al lado».'], `Al dimitir del ${x.club}${x.puesto ? ` tras acabar ${x.puesto}.º` : ''}.`);
    else if (x.sale && x.motivo === 'despedido') pon('cese', 'entrenador', 92, 'Después del cese', x.sale, x.club,
      [`«El ${x.club} ha decidido cambiar de entrenador. Me hago responsable de mi parte».`, '«Los resultados no han sido suficientes para seguir. Me habría gustado terminar de otra manera».', '«Me toca aceptar la decisión. Gracias a quienes trabajaron conmigo».'], `Tras su destitución${x.puesto ? ` con el equipo ${x.puesto}.º` : ''}.`);
  });
  objs.forEach((o) => {
    if (!o.entrenador) return;
    const despedida = (V.banquillos || []).some((x) => x.club === o.club && x.sale === o.entrenador);
    const torneo = (R.otros || []).find((x) => x.pais === o.pais);
    const ambito = torneo && (torneo.ligas || []).filter((l) => l.nivel === 1).length > 1 ? 'en su grupo' : 'en liga';
    const contexto = `Balance de la fase de liga en el ${o.club}: ${o.puesto}.º ${ambito}${despedida ? '; después deja el banquillo' : ''}.`;
    const titulo = campeones.get(o.club);
    if (V.europa === o.club) pon('europa', 'entrenador', 108, 'El banquillo campeón', o.entrenador, o.club,
      [`«Ganar la ${nombreEuropa(V)} con el ${o.club} es algo que este grupo ya se ha ganado para siempre».`, `«Esta ${nombreEuropa(V)} lleva el trabajo de todo el vestuario. Ninguno la gana solo».`, '«Hoy toca disfrutar del título. Hemos llegado hasta el final y lo hemos ganado».'], `Tras conquistar la ${nombreEuropa(V)}. ${contexto}`);
    else if (titulo) pon('liga', 'entrenador', 96, 'El título desde el banquillo', o.entrenador, o.club,
      [`«El título es del ${o.club}. Este equipo se ha ganado ese premio».`, '«Ser campeones exige sostener el trabajo. El grupo lo ha hecho».', `«Ahora podemos decirlo: el ${o.club} es campeón. Antes había que demostrarlo».`, '«El título se celebra hoy, pero se ha construido en cada entrenamiento».'], `Campeón de ${titulo.nombre} en ${titulo.pais}. ${contexto}`);
    else if (!despedida && o.balance === 'fracaso') pon('balance', 'entrenador', 88, 'El técnico da la cara', o.entrenador, o.club,
      [`«Acabar ${o.puesto}.º no era el objetivo del ${o.club}. Yo también tengo que hacer autocrítica».`, '«No hemos llegado a lo que se esperaba. Las explicaciones tienen que empezar por mí».', `«El ${o.club} esperaba más de nosotros. No voy a esconderme detrás de los jugadores».`], contexto);
    else if (!despedida && o.balance === 'superado' && o.puesto < o.esperado) pon('sorpresa', 'entrenador', 90, 'Por encima del pronóstico', o.entrenador, o.club,
      [`«Nos situaban ${o.esperado}.º y hemos acabado ${o.puesto}.º. Este grupo merecía más confianza».`, `«El ${o.club} ha superado lo que se esperaba. El mérito es de quienes lo han sostenido en el campo».`, '«Hemos competido por encima de las expectativas. Ahora hay que consolidarlo».'], contexto);
  });
  ((V.promesas || {}).nuevas || []).forEach((x) => pon('nueva-promesa', 'entrenador', 82, 'El plan del entrenador', x.dt, x.club,
    [`«Quiero que ${x.jugador} tenga más minutos en el ${x.club} la próxima temporada».`, `«Cuento con ${x.jugador}. Mi compromiso es darle oportunidades para demostrarlo».`, `«Hemos hablado con ${x.jugador}: va a tener sitio en nuestros planes».`], `Promesa para la próxima temporada a ${x.jugador}.`));
  ((V.confianza || {}).altas || []).filter((x) => nivel(x.niv) >= 600).forEach((x) => pon('respaldo', 'entrenador', 80, 'La confianza del técnico', x.dt, x.club,
    [`«${x.jugador} me ha respondido en el campo. Por eso ha jugado el ${x.pct} % de los minutos».`, `«La continuidad de ${x.jugador} se explica por lo que aporta al equipo».`, `«Confío en ${x.jugador}. Los minutos que ha tenido reflejan esa confianza».`], `Sobre su papel en el ${x.club} esta temporada.`));

  const gan = pm.ganadorMejor, gj = gan && G.find((x) => x.nombre === gan.nombre);
  if (gan && gj) pon('premio', 'jugador', 90, 'Habla el ganador', gan.nombre, gan.club,
    ['conflictivo', 'fiestero'].includes(car(gj.j))
      ? [`«El ${pm.nombreMejor} reconoce mi temporada. Estoy orgulloso y quiero seguir ganando».`, '«Quería estar arriba y lo he conseguido. Eso no me quita el hambre».', '«Me tengo confianza, pero este premio había que ganarlo en el campo».']
      : [`«Ganar el ${pm.nombreMejor} es un orgullo. También se lo debo a mis compañeros».`, '«Hay mucho trabajo detrás de este premio. Hoy me acuerdo de quienes me han ayudado».', '«No se consigue algo así sin un equipo detrás. Gracias a todos».'], `Tras recibir el ${pm.nombreMejor} por la temporada ${V.temporada}.`);
  const seg = (pm.podio || [])[1], sj = seg && G.find((x) => x.nombre === seg.nombre);
  if (seg && gan && seg.nombre !== gan.nombre) pon('podio', 'jugador', 60, 'El segundo del podio', seg.nombre, seg.club,
    sj && car(sj.j) === 'conflictivo' ? [`«Yo también tenía argumentos para ganar. Felicito a ${gan.nombre}, pero no me conformo».`, '«Estar tan cerca me deja con ganas de más. Volveré a intentarlo».']
      : [`«Felicito a ${gan.nombre}. Acabar segundo en el ${pm.nombreMejor} también tiene mucho mérito».`, '«Me habría gustado ganar, claro. Me quedo con el reconocimiento a la temporada».', '«Me alegra estar entre los mejores. El premio lo decide la votación».'], `Segundo en el ${pm.nombreMejor}; el ganador fue ${gan.nombre}.`);
  // Nadie jura permanencia después de un traspaso, de retirarse o de romper la confianza.
  const rotos = new Set((V.vestuario || []).map((x) => x.jugador).concat(((V.confianza || {}).rotas || []).map((x) => x.jugador)));
  objs.filter((o) => o.balance === 'fracaso' && (o.descenso || o.prestigio >= 780)).forEach((o) => {
    const fig = G.filter((x) => x.club === o.club && x.pj >= 15 && !trasladados.has(x.nombre) && !retiros.has(x.nombre) && !rotos.has(x.nombre)).sort((a, b) => b.notaTemp - a.notaTemp)[0];
    if (fig) pon('balance-jugador', 'jugador', 65, 'Autocrítica en el vestuario', fig.nombre, o.club,
      [`«El ${o.club} ha acabado ${o.puesto}.º. Entiendo que la afición esperara más».`, '«No hemos dado lo que se esperaba de nosotros. También me incluyo».', '«Hay que revisar lo que hemos hecho mal, empezando por nosotros».'], `Balance de liga: ${o.puesto}.º en ${o.pais}.`);
  });
  sueldosDe(V).filter((x) => x.frase).forEach((x) => pon('sueldo', 'jugador', 70, x.rot, x.quien, x.club,
    [x.frase, `«Mi contrato en el ${x.club} también importa, pero mi trabajo sigue estando en el campo».`], x.pie));
  movs.filter((x) => x.precio > 0).slice().sort((a, b) => b.precio - a.precio).slice(0, 3).forEach((x) => pon('fichaje', 'jugador', 55, 'La presentación', x.jugador, x.a,
    [`«Llego del ${x.de} con ganas de ganarme un sitio en el ${x.a}».`, `«El ${x.a} ha apostado por mí. Ahora tengo que responder en el campo».`, '«El precio lo acuerdan los clubes. Mi trabajo es adaptarme y rendir».', `«Empieza una etapa en el ${x.a}. Tendré que demostrar lo que puedo aportar».`], `Presentación tras fichar por ${precioTxt(x.precio)}, procedente del ${x.de}.`));
  (V.retiros || []).filter((x) => (x.j.carrera || []).some((t) => nivel(t.niv || 0) >= 780)).forEach((x) => pon('retiro', 'jugador', 120, 'La despedida', x.j.n, x.club,
    [`«Cierro mi carrera a los ${x.edad} años. Gracias a quienes me acompañaron».`, '«Termina mi etapa como jugador. Me llevo mucho más que los resultados».', '«Decir adiós cuesta. Hoy me quedo con la gente con la que compartí el campo».'], `Al anunciar su retirada con ${x.edad} años.`));
  if (pm.goleador && pm.goleador.g > 0) pon('goles', 'jugador', 75, 'El goleador', pm.goleador.nombre, pm.goleador.club,
    [`«Estos ${pm.goleador.g} goles llevan muchos pases y mucho trabajo de mis compañeros».`, `«Acabar con ${pm.goleador.g} goles me da confianza. Ahora toca seguir trabajando».`, '«Me alegra acabar como goleador. El equipo me ha puesto en situación de marcar».'], `Máximo goleador del mundo en la partida: ${pm.goleador.g} goles.`);

  // Espacio propio para ambos papeles; una persona, una intervención y ninguna cita duplicada.
  candidatos.sort((a, b) => b.prioridad - a.prioridad || ((a.orden + anio) % 997) - ((b.orden + anio) % 997));
  const out = [], personas = new Set(), frases = new Set(), variantes = new Set(), temas = new Map();
  const toma = (d) => {
    const persona = sinApodo(d.nombre);
    if (personas.has(persona) || (temas.get(d.tipo) || 0) >= 2) return;
    const elegida = opciones(d).find((x) => !frases.has(x.frase) && !variantes.has(x.variante));
    if (!elegida) return;
    const frase = elegida.frase;
    variantes.add(elegida.variante);
    personas.add(persona); frases.add(frase); temas.set(d.tipo, (temas.get(d.tipo) || 0) + 1);
    out.push({ rot: d.rot, nombre: d.nombre, club: d.club, frase, txt: d.txt, rol: d.rol });
  };
  candidatos.filter((d) => d.rol === 'entrenador').some((d) => { toma(d); return out.length >= 3; });
  candidatos.filter((d) => d.rol === 'jugador').some((d) => { if (out.length < 8) toma(d); return out.length >= 8; });
  candidatos.forEach((d) => { if (out.length < 8) toma(d); });
  return out;
}
// Entrenador del año: el que más hizo con lo que tenía. Cuentan los títulos y quedar por encima de lo que tocaba.
const cacheDT = new WeakMap();
function entrenadorDelAnio(V) {
  if (!cerradaV(V) || !(V.objetivos || []).length) return null;
  if (cacheDT.has(V)) return cacheDT.get(V);
  const copas = new Set(paisesDe(V).map((p) => { const C = copaDe(V, p); return C && C.campeon; }).filter(Boolean));
  const otras = new Set(OTRAS_COPAS.filter(([id]) => id !== 'super' && id !== 'inter').map(([id]) => campeonOtra(V, id)).filter(Boolean));
  const xs = V.objetivos.filter((o) => o.entrenador).map((o) => {
    const liga = o.puesto === 1, eu = V.europa === o.club, meritos = [];
    if (eu) meritos.push(`campeón de la ${nombreEuropa(V)}`);
    if (liga) meritos.push('campeón de liga');
    if (copas.has(o.club)) meritos.push('campeón de copa');
    if (otras.has(o.club)) meritos.push('título europeo o continental');
    if (o.esperado - o.puesto >= 3) meritos.push(`${o.puesto}.º cuando se le esperaba ${o.esperado}.º`);
    const puntos = (eu ? 9 : 0) + (liga ? 5 + Math.max(0, (o.prestigio - 700) / 100) : 0) + (copas.has(o.club) ? 2 : 0) + (otras.has(o.club) ? 4 : 0) + Math.max(-3, Math.min(8, (o.esperado - o.puesto) * 0.9));
    return { nombre: o.entrenador, club: o.club, puntos, meritos };
  }).sort((a, b) => b.puntos - a.puntos);
  const r = xs[0] && xs[0].meritos.length ? xs[0] : null;
  cacheDT.set(V, r);
  return r;
}
const premioDT = (V) => { const t = entrenadorDelAnio(V); return t ? `<div class="premio"><span>Entrenador del año</span><b><button type="button" class="nombre" data-e="${esc(t.nombre)}" data-ec="${esc(t.club)}">${esc(sinApodo(t.nombre))}</button></b><small>${esc(t.club)} · ${esc(t.meritos.slice(0, 2).join(' y '))}</small></div>` : ''; };

// Resumen en texto para pegarlo en un chat o una nota.
const traicionesDe = (V) => (V.mercado || []).filter((x) => x.traicion && nivel(x.niv) >= 600).sort((a, b) => b.niv - a.niv);
// ---------- Historias del año: lo que un aficionado contaría (maldiciones, robos, fiascos, remontadas, despedidas) ----------
// Artículos de los clubes: «la Juventus», «la Roma», «Las Palmas» sin artículo, y los estadios que ya lo llevan («The Dell»).
const CLUBES_FEM = 'Juventus|Roma|Lazio|Fiorentina|Sampdoria|Real Sociedad|Atalanta|Cremonese|Salernitana|Ternana|Reggina|Pistoiese|Triestina|Reggiana|Lucchese|SPAL|Académica|Portuguesa|Ponte Preta|Chapecoense|UD Almería|União de Leiria|Cultural Leonesa';
const RE_FEM = [new RegExp(`\\b([Ee])l (${CLUBES_FEM})(?![\\wáéíóúñ])`, 'g'), new RegExp(`\\b([Dd])el (${CLUBES_FEM})(?![\\wáéíóúñ])`, 'g'), new RegExp(`\\b([Aa])l (${CLUBES_FEM})(?![\\wáéíóúñ])`, 'g')];
const SIN_ART = 'Las Palmas|The Dell|The Valley|The Hawthorns|La Bombonera|El Monumental|Les Corts|La Beaujoire';
const RE_SIN = [new RegExp(`\\b[Ee]l (${SIN_ART})\\b`, 'g'), new RegExp(`\\b([Dd])el (${SIN_ART})\\b`, 'g'), new RegExp(`\\b([Aa])l (${SIN_ART})\\b`, 'g')];
function artClubes(t) {
  return String(t).replace(RE_FEM[0], (m, e, c) => (e === 'E' ? 'La ' : 'la ') + c).replace(RE_FEM[1], '$1e la $2').replace(RE_FEM[2], '$1 la $2')
    .replace(RE_SIN[0], '$1').replace(RE_SIN[1], '$1e $2').replace(RE_SIN[2], '$1 $2');
}
// Solo las temporadas anteriores al arranque pertenecen al canon. Después manda la partida.
function europaConCanon(ts) {
  return Object.entries(EUROPA_REAL).filter(([anio]) => +anio < anioInicio)
    .map(([anio, europa]) => ({ anio: +anio, temporada: Mundo.temporadaTxt(+anio), europa }))
    .concat(ts);
}
function ultimoTituloLiga(ts, pais, club) {
  const jugado = ts.findLast((T) => campeonDe(T, pais).campeon === club);
  if (jugado) return jugado.anio;
  for (let anio = anioInicio - 1; anio >= 1930; anio--) {
    if (campeonRealDe(pais, anio) === club) return anio;
  }
  return null;
}
const cacheHistorias = new WeakMap();
function historiasDe(V) {
  if (V !== S && cacheHistorias.has(V)) return cacheHistorias.get(V);
  const out = [], intento = (f) => { try { f(); } catch (e) { /* una historia que falle no rompe las demás */ } };
  if (!cerradaV(V)) return out;
  const ts = temporadas().filter((T) => cerradaV(T) && T.anio <= V.anio).sort((a, b) => a.anio - b.anio), antes = ts.filter((T) => T.anio < V.anio);
  const finalista = (T) => { const ro = T.R && T.R.EU && T.R.EU.rondas, f = ro && ro[ro.length - 1].cruces[0]; return f && f.b ? (f.a === T.europa ? f.b : f.a) : null; };
  const fem = artClubes;
  const pon = (rot, tit, txt) => out.push({ rot, tit: fem(tit), txt: fem(txt) });
  // Maldiciones de la Copa de Europa.
  intento(() => {
    const sub = finalista(V); if (!V.europa) return;
    const perdidas = (c, Ts) => Ts.filter((T) => finalista(T) === c).length, ganadas = (c, Ts) => Ts.filter((T) => T.europa === c).length;
    if (!ganadas(V.europa, europaConCanon(antes)) && perdidas(V.europa, antes) >= 2) pon('Se acabó la maldición', `El ${V.europa} gana por fin la ${nombreEuropa(V)}`, `Había perdido ${perdidas(V.europa, antes)} finales en esta partida. Esta vez la copa se queda en casa.`);
    if (sub && !ganadas(sub, europaConCanon(ts)) && perdidas(sub, ts) >= 2) pon('Maldición', `El ${sub} vuelve a perder la final`, `Ya son ${perdidas(sub, ts)} finales de la ${nombreEuropa(V)} perdidas y ninguna ganada. En el club empiezan a creer que es cosa de brujas.`);
  });
  // Dueños de su liga que no pueden con Europa.
  intento(() => paisesDe(V).filter((p) => !NO_EUROPA_LIGA.includes(p)).forEach((pais) => {
    const c = campeonDe(V, pais).campeon; if (!c) return; let n = 0; for (let i = ts.length - 1; i >= 0 && campeonDe(ts[i], pais).campeon === c; i--) n++;
    if (n >= 4 && n % 2 === 0 && !ts.slice(-n).some((T) => T.europa === c)) pon('La espina', `${n} ligas seguidas del ${c}, y Europa se le resiste`, `Manda en ${pais} sin rival, pero en todo ese tiempo no ha levantado la ${nombreEuropa(V)}. Cada año que pasa pesa más.`);
  }));
  // Si no conocemos el último título, no sabemos cuándo empezó la sequía.
  intento(() => {
    const noticias = (V.objetivos || []).filter((o) => o.prestigio >= 820 && !NO_EUROPA_LIGA.includes(o.pais))
      .map((o) => {
        const ultimo = ultimoTituloLiga(antes, o.pais, o.club);
        return { ...o, n: ultimo == null ? 0 : V.anio - ultimo, gana: campeonDe(V, o.pais).campeon === o.club };
      });
    noticias.filter((o) => o.gana && o.n >= 6).sort((a, b) => b.n - a.n).slice(0, 2).forEach((o) =>
      pon('Fin de la sequía', `El ${o.club} vuelve a ganar la liga ${o.n} años después`, 'La espera se acaba con el título de esta temporada.'));
    noticias.filter((o) => !o.gana && [5, 8, 10, 12, 20].includes(o.n)).sort((a, b) => b.n - a.n).slice(0, 2).forEach((o) =>
      pon('Sequía', `El ${o.club} cumple ${o.n} años sin ganar la liga`, 'Sigue esperando el título.'));
  });
  // Balón de Oro: el robo, el eterno segundo y el que por fin lo gana.
  intento(() => {
    const pm = premiosMundo(V), pod = pm.podio || []; if (pod.length < 2) return;
    const g = pod[0], s = pod[1], nom = pm.nombreMejor || 'premio al mejor del mundo';
    const podios = (n, pos) => antes.filter((T) => { const p = premiosMundo(T).podio || []; return pos == null ? p.slice(1).some((x) => x.nombre === n) : p[pos] && p[pos].nombre === n; }).length;
    const ganados = (n) => antes.filter((T) => { const w = premiosMundo(T).ganadorMejor; return w && w.nombre === n; }).length;
    const merito = (x) => x.individual + x.colectivo + x.clase;
    const otro = (pm.nominados || pod).slice(1).filter((x) => merito(x) > merito(g) + 0.005).sort((a, b) => merito(b) - merito(a))[0];
    if (otro) pon('Debate en la votación', `${g.nombre} gana el ${nom} en las papeletas`, `${otro.nombre} tenía más mérito según la fórmula (${merito(otro).toFixed(2)} frente a ${merito(g).toFixed(2)}), pero ${g.nombre} recibió ${g.puntos} puntos de los periodistas frente a ${otro.puntos}.`);
    else if (s.nota - g.nota >= 0.2 && s.g >= g.g) pon('Polémica', `¿Le han robado el ${nom} a ${s.nombre}?`, `Lo gana ${g.nombre} (${g.g} goles, nota ${g.nota.toFixed(2)}), pero ${s.nombre} tuvo mejores números: ${s.g} goles y nota ${s.nota.toFixed(2)}. La votación favoreció al ganador. Sus notas y goles no eran el único criterio.`);
    if (!ganados(g.nombre) && podios(g.nombre) >= 2) pon('Por fin', `${g.nombre} gana el ${nom} que se le escapaba`, `Había subido ${podios(g.nombre)} veces al podio sin ganarlo. A la tercera, o a la que haga falta, fue la vencida.`);
    if (!ganados(s.nombre) && podios(s.nombre, 1) >= 1) pon('El eterno segundo', `${s.nombre}, otra vez a un paso`, `Segundo en el ${nom} por ${podios(s.nombre, 1) + 1}.ª vez sin haberlo ganado nunca. Siempre hay alguien que le quita la foto.`);
    const top = figurasDe(V).filter((x) => x.pj >= 20).sort((a, b) => b.notaTemp - a.notaTemp)[0];
    if (top && !pod.some((x) => x.nombre === top.nombre) && top.notaTemp - g.nota >= 0.3) pon('Fuera del podio', `${top.nombre}, el mejor según las notas, se queda sin premio`, `Nota ${top.notaTemp.toFixed(2)} con el ${top.club}, la más alta del mundo, y ni siquiera entra entre los tres primeros. Jugar lejos de los grandes títulos se paga.`);
  });
  // Selecciones: finales perdidas.
  intento(() => torneosSelecciones(V).forEach(({ id, T }) => {
    const tipo = String(id).split('-')[0], todas = ts.flatMap((X) => torneosSelecciones(X).filter((x) => String(x.id).split('-')[0] === tipo).map((x) => x.T));
    const perd = todas.filter((X) => X.subcampeon === T.subcampeon).length, gan = todas.filter((X) => X.campeon === T.subcampeon).length;
    if (T.subcampeon && perd >= 2 && !gan) pon('Maldición', `${T.subcampeon} pierde otra final`, `Son ya ${perd} finales perdidas de ${T.nombre || 'Mundial'} en esta partida, y ninguna ganada. Un país entero vuelve a quedarse a un partido.`);
  }));
  // Fichajes del verano pasado: el fiasco y el chollo.
  intento(() => {
    const prev = antes.find((T) => T.anio === V.anio - 1); if (!prev) return;
    const fs = (prev.mercado || []).filter((x) => x.tipo === 'fichaje' && x.precio != null && nivel(x.niv) >= 600); if (!fs.length) return;
    const caro = Math.max(...fs.map((x) => x.precio)), st = (x) => V.G.find((g) => g.nombre === x.jugador && g.club === x.a);
    const fiasco = fs.filter((x) => x.precio >= 0.45 * caro).map((x) => ({ x, g: st(x) })).filter(({ g }) => g && ((g.pj >= 15 && g.notaTemp < 6.95) || (g.pj < 12 && !g.lesiones))).sort((a, b) => b.x.precio - a.x.precio)[0];
    if (fiasco) pon('Fiasco', `${fiasco.x.jugador} no vale lo que costó`, `El ${fiasco.x.a} pagó ${precioTxt(fiasco.x.precio)} y se ha encontrado con ${fiasco.g.pj} partidos${fiasco.g.pj >= 15 ? ` y una nota de ${fiasco.g.notaTemp.toFixed(2)}` : ''}. En la grada ya preguntan quién firmó aquello.`);
    const chollo = fs.filter((x) => x.precio <= 0.12 * caro).map((x) => ({ x, g: st(x) })).filter(({ g }) => g && g.pj >= 20 && g.notaTemp >= 8.2).sort((a, b) => b.g.notaTemp - a.g.notaTemp)[0];
    if (chollo) pon('Chollo', `${chollo.x.jugador}, el mejor negocio del año`, `Llegó al ${chollo.x.a} ${chollo.x.precio ? `por ${precioTxt(chollo.x.precio)}` : 'gratis'} y responde con ${chollo.g.pos === 'POR' ? `${chollo.g.pj} partidos` : `${chollo.g.g} goles, ${chollo.g.a} asistencias`} y nota ${chollo.g.notaTemp.toFixed(2)}.`);
  });
  // Remontadas en Europa.
  intento(() => V.R.EU.rondas.slice(-4).forEach((ro) => ro.cruces.forEach((c) => {
    if (!c.partidos || c.partidos.length < 2 || !c.ganador) return;
    const m = c.partidos[0], dif = m.local === c.ganador ? m.ga - m.gb : m.gb - m.ga, pierde = c.a === c.ganador ? c.b : c.a, v = c.partidos[1];
    if (dif <= -2) pon('Noche histórica', `Remontada del ${c.ganador} ante el ${pierde}`, `Perdió la ida ${m.ga}-${m.gb} en ${ro.nombre.toLowerCase()} de la ${nombreEuropa(V)} y le dio la vuelta en la vuelta (${v.local} ${v.ga}-${v.gb} ${v.visita})${c.penaltis ? ', con penaltis incluidos' : ''}. De las que se cuentan durante años.`);
  })));
  // El derbi del año: la paliza más grande entre rivales.
  intento(() => {
    const ms = paisesDe(V).flatMap((p) => ligasDe(V, p).filter((l) => l.nivel === 1 && l.T && l.T.resultados).flatMap((l) => l.T.resultados.flat())).filter((m) => m && m.derbi && Math.abs(m.ga - m.gb) >= 3);
    const peso = (m) => ((V.objetivos || []).find((o) => o.club === m.local) || { prestigio: 500 }).prestigio + ((V.objetivos || []).find((o) => o.club === m.visita) || { prestigio: 500 }).prestigio + 60 * Math.abs(m.ga - m.gb);
    const m = ms.sort((a, b) => peso(b) - peso(a))[0]; if (!m) return;
    const gana = m.ga > m.gb ? m.local : m.visita, pierde = m.ga > m.gb ? m.visita : m.local;
    pon('El derbi del año', `${m.local} ${m.ga}-${m.gb} ${m.visita}`, `Paliza del ${gana} en ${/^(el|la|los|las) /i.test(m.derbi) ? m.derbi : `el ${m.derbi}`}${m.ga < m.gb ? ', y en campo contrario' : ''}. En el ${pierde} tardarán en olvidarlo.`);
  });
  // El alumno y el maestro (relaciones reales entre entrenadores): se juegan una liga o una final de Europa.
  intento(() => {
    const dt = (club) => ((V.objetivos || []).find((o) => o.club === club) || {}).entrenador;
    let dichas = 0;
    const cuenta = (ganador, perdedor, donde) => {
      const a = dt(ganador), b = dt(perdedor), l = a && b && a !== b && lazoDT(a, b); if (!l || dichas >= 2) return; dichas++;
      const al = sinApodo(l.alumno), ma = sinApodo(l.maestro), ganaAlumno = l.alumno === a;
      pon(ganaAlumno ? 'El alumno supera al maestro' : 'El maestro sigue mandando', ganaAlumno ? `${al} le gana ${donde} a ${ma}` : `${ma} le gana ${donde} a ${al}`,
        `${al} ${lazoTxt(l.r)}. Hoy se sientan en banquillos rivales: ${ganaAlumno ? al : ma} con el ${ganador} y ${ganaAlumno ? ma : al} con el ${perdedor}. ${ganaAlumno ? 'Esta vez la lección la dio el que antes escuchaba.' : 'El viejo profesor todavía tiene algo que enseñar.'}`);
    };
    const C = V.R.EU, f = C && C.rondas && C.rondas[C.rondas.length - 1].cruces[0], mf = f && f.partidos && f.partidos[f.partidos.length - 1];
    if (mf && f.ganador) cuenta(f.ganador, mf.local === f.ganador ? mf.visita : mf.local, `la final de la ${nombreEuropa(V)}`);
    const prev = antes[antes.length - 1], dtP = (club) => (((prev && prev.objetivos) || []).find((o) => o.club === club) || {}).entrenador;
    paisesDe(V).forEach((p) => { const c = campeonDe(V, p); if (!c.campeon || !c.sub) return; const a = prev && paisesDe(prev).includes(p) ? campeonDe(prev, p) : null;
      if (a && a.campeon === c.campeon && a.sub === c.sub && dtP(c.campeon) === dt(c.campeon) && dtP(c.sub) === dt(c.sub)) return; cuenta(c.campeon, c.sub, `la liga de ${p}`); });
  });
  // Árbitros: el penalti o la roja que deciden una final, y la liga que se va por un punto y un penalti.
  intento(() => {
    const finales = [[V.R.EU, nombreEuropa(V)]].concat(OTRAS_COPAS.map(([id]) => [otraCopa(V, id), (otraCopa(V, id) || {}).nombre]), paisesDe(V).filter((p) => GRANDES_LIGAS.includes(p)).map((p) => [copaDe(V, p), (copaDe(V, p) || {}).nombre]));
    let dichas = 0;
    finales.forEach(([C, nombre]) => {
      if (!C || !C.rondas || dichas >= 1) return; const c = C.rondas[C.rondas.length - 1].cruces[0], m = c && c.partidos && c.partidos[c.partidos.length - 1]; if (!m || !c.ganador) return;
      const ladoG = m.local === c.ganador ? 0 : 1, pierde = ladoG === 0 ? m.visita : m.local, margen = Math.abs(m.ga - m.gb), evs = m.eventos || [];
      const pen = evs.find((e) => e.tipo === 'pen' && e.lado === ladoG && e.min >= 70), roja = evs.find((e) => e.tipo === 'roja' && e.lado !== ladoG && e.min <= 40);
      if (pen && margen === 1 && !c.penaltis) { dichas++; pon('Polémica arbitral', `Un penalti en el minuto ${pen.min} decide la final de la ${nombre}`, `El ${c.ganador} gana ${Math.max(m.ga, m.gb)}-${Math.min(m.ga, m.gb)} al ${pierde} con un penalti transformado por ${pen.quien}. En el ${pierde} hablan de robo y piden explicaciones al árbitro.`); }
      else if (roja && margen <= 1) { dichas++; pon('Polémica arbitral', `La roja a ${roja.quien} marca la final de la ${nombre}`, `El ${pierde} jugó con uno menos desde el minuto ${roja.min} y acabó perdiendo contra el ${c.ganador}. La expulsión se discutirá durante años.`); }
    });
    paisesDe(V).filter((p) => GRANDES_LIGAS.includes(p)).forEach((pais) => {
      const l = ligasDe(V, pais).find((x) => x.nivel === 1 && x.T && x.T.tabla && x.T.resultados); if (!l || ligasDe(V, pais).filter((x) => x.nivel === 1).length > 1) return;
      const [a, b] = l.T.tabla; if (!a || !b || a.pts - b.pts > 1) return;
      const ult = l.T.resultados.slice(-3).flat().filter((m) => m && (m.local === a.nombre || m.visita === a.nombre));
      const m = ult.find((x) => { const lado = x.local === a.nombre ? 0 : 1, gf = lado ? x.gb : x.ga, gc = lado ? x.ga : x.gb; return gf - gc === 1 && (x.eventos || []).some((e) => e.tipo === 'pen' && e.lado === lado); });
      if (m) pon('Polémica arbitral', `La liga de ${pais} se decide por un penalti`, `El ${a.nombre} es campeón con ${a.pts} puntos, ${a.pts - b.pts ? 'uno más que' : 'los mismos que'} el ${b.nombre}, y en la recta final ganó ${m.local} ${m.ga}-${m.gb} ${m.visita} gracias a un penalti. En casa del subcampeón no hablan de otra cosa.`);
    });
  });
  // Aficiones: pañolada en el grande que decepciona, fiesta en la ciudad del pequeño que da la campanada.
  intento(() => {
    const objs = V.objetivos || [], antesDe = (club, k) => { const T = antes.find((X) => X.anio === V.anio - k); return T && (T.objetivos || []).find((o) => o.club === club); };
    objs.filter((o) => o.prestigio >= 780 && o.balance === 'fracaso' && o.puesto - o.esperado >= 3).sort((a, b) => b.prestigio - a.prestigio).slice(0, 2).forEach((o) => {
      const racha = [1, 2].every((k) => (antesDe(o.club, k) || {}).balance === 'fracaso');
      if (racha) pon('Tres temporadas difíciles', `El ${o.club} vuelve a quedarse corto`, `${o.puesto}.º cuando se esperaba ${o.esperado}.º. Es el tercer año seguido por debajo del objetivo.`);
      else pon('Por debajo del objetivo', `El ${o.club} acaba ${o.puesto}.º`, `Se esperaba el puesto ${o.esperado}.º. El balance de la temporada queda por debajo del objetivo.`);
    });
    objs.filter((o) => o.prestigio < 660 && (o.balanceLiga || o.balance) === 'superado' && o.puesto <= 3 && o.esperado - o.puesto >= 5 && (o.puesto !== 1 || campeonDe(V, o.pais).campeon === o.club) && GRANDES_LIGAS.includes(o.pais)).sort((a, b) => a.puesto - b.puesto).slice(0, 1).forEach((o) => pon('Una ciudad en la calle', o.puesto === 1 ? `El ${o.club}, campeón contra todo pronóstico` : `El ${o.club} acaba ${o.puesto}.º y lo celebra como un título`, `Nadie contaba con ellos (se les esperaba ${o.esperado}.º). Lleno todos los domingos y fiesta en la plaza: años así no se olvidan en un club de su tamaño.`));
  });
  // Generaciones de oro: un país que junta a cuatro o más cracks jóvenes a la vez.
  intento(() => {
    const cuenta = (T) => { const m = new Map(); figurasDe(T).forEach((x) => { const j = x.j; if (!j || j.relleno || !j.nacion || !j.nac) return; const edad = T.anio + 1 - +String(j.nac).slice(0, 4); if (edad > 23 || nivel(j.niv) < 700) return; const p = String(j.nacion).split('/')[0].trim(); m.set(p, (m.get(p) || []).concat({ n: x.nombre, niv: j.niv, edad })); }); return m; };
    const hoy = cuenta(V), prev = antes.length ? cuenta(antes[antes.length - 1]) : new Map();
    hoy.forEach((js, pais) => { if (js.length >= 4 && (prev.get(pais) || []).length < 4 && antes.length) pon('Generación de oro', `${pais} tiene una camada única`, `${js.sort((a, b) => b.niv - a.niv).slice(0, 5).map((x) => `${x.n} (${x.edad} años, nivel ${nivel(x.niv)})`).join(', ')}. Todos con 23 años o menos y ya entre los mejores. Si llegan juntos a un Mundial, ojo.`); });
  });
  // Dinastías: cuando nace una época y cuando se acaba.
  intento(() => dinastias(ts).forEach((e) => {
    if (e.tercero === V.anio) pon('Nace una dinastía', e.nombre, `Con lo ganado este año ya son ${e.ligas ? `${e.ligas} liga${e.ligas > 1 ? 's' : ''}` : ''}${e.ligas && e.europas ? ' y ' : ''}${e.europas ? `${e.europas} ${e.europas > 1 ? nombreEuropa(V).replace(/^(\S+)/, '$1s') : nombreEuropa(V)}` : ''} desde ${e.desde}. Ese equipo ya tiene nombre propio en la historia${e.figuras.length ? `: ${e.figuras.slice(0, 3).map((f) => f.n).join(', ')}` : ''}.`);
    else if (e.anioHasta === V.anio - 2 && !e.viva) pon('Se acaba una era', `Adiós ${e.nombre.replace(/^El /, 'al ').replace(/^La /, 'a la ')}`, `Dos años sin ganar la liga ni la ${nombreEuropa(V)} cierran una época que dejó ${e.titulos} grandes títulos entre ${e.desde} y ${e.hasta}.`);
  }));
  // Parejas y tridentes.
  intento(() => {
    const porClub = new Map(); figurasDe(V).filter((x) => x.g >= 15).forEach((x) => porClub.set(x.club, (porClub.get(x.club) || []).concat(x)));
    const xs = [...porClub.entries()].map(([club, js]) => { js.sort((a, b) => b.g - a.g); const tres = js.slice(0, 3), t3 = tres.reduce((t, x) => t + x.g, 0), t2 = js.slice(0, 2).reduce((t, x) => t + x.g, 0); return tres.length === 3 && t3 >= 75 ? { club, js: tres, tot: t3 } : js.length >= 2 && t2 >= 65 ? { club, js: js.slice(0, 2), tot: t2 } : null; }).filter(Boolean).sort((a, b) => b.tot - a.tot)[0];
    if (!xs) return;
    const sigla = xs.js.map((x) => sinTildes(corto(x.nombre)).replace(/[^a-z]/gi, '').charAt(0).toUpperCase()).join('');
    pon(xs.js.length === 3 ? 'El tridente' : 'La pareja', `La ${sigla} del ${xs.club}: ${xs.tot} goles`, `${xs.js.map((x) => `${x.nombre} (${x.g})`).join(', ')}. No hay defensa que aguante eso cada tres días.`);
  });
  // Despedidas: la carrera de la leyenda que se va.
  intento(() => (V.retiros || []).map((x) => ({ x, pico: Math.max(0, ...(x.j.carrera || []).map((t) => t.niv || 0), x.j.inicio ? x.j.inicio.niv : 0) })).filter((y) => nivel(y.pico) >= 780).sort((a, b) => b.pico - a.pico).slice(0, 3).forEach(({ x, pico }) => {
    const car = x.j.carrera || [], clubes = []; car.forEach((t) => { if (clubes[clubes.length - 1] !== t.club) clubes.push(t.club); });
    const pj = car.reduce((t, c) => t + (c.pj || 0), 0), g = car.reduce((t, c) => t + (c.g || 0), 0);
    let tit = 0, bo = 0; intento(() => { const pl = palmaresDe(null, x.j.n, true); tit = pl.filter((t) => !t[2]).length; bo = pl.filter((t) => t[2] && /Bal[oó]n de Oro|Mejor jugador del mundo|FIFA/.test(t[0])).length; });
    let sal = 0; intento(() => { sal = puestoSalon(x.j.n, x.j.retiro); });
    pon('Adiós a una leyenda', `Se retira ${x.j.n}`, `Cuelga las botas a los ${x.edad} años en el ${x.club}. En esta partida: ${pj} partidos y ${g} goles${clubes.length ? ` con ${clubes.join(', ')}` : ''}${tit ? `; ${tit} título${tit > 1 ? 's' : ''}` : ''}${bo ? ` y ${bo} ${bo > 1 ? 'veces' : 'vez'} mejor jugador del mundo` : ''}. Llegó a nivel ${nivel(pico)}. ${sal ? `Entra en el salón de la fama en el puesto ${sal} de toda la partida${sal === 1 ? ': el más grande que ha visto este universo' : ''}.` : 'El fútbol le debe un homenaje.'}`);
  }));
  // Duelos de época: dos cracks que se reparten el podio año tras año.
  intento(() => {
    const pod = (premiosMundo(V).podio || []).map((x) => x.nombre); if (pod.length < 2) return;
    const d = duelosDe(ts).find((x) => pod.includes(x.a) && pod.includes(x.b) && x.hasta === V.temporada && x.pa && x.pb); if (!d) return;
    const gana = pod[0] === d.a ? d.a : pod[0] === d.b ? d.b : null, otro = gana === d.a ? d.b : d.a;
    const yaEra = duelosDe(antes).some((x) => x.a === d.a && x.b === d.b && x.pa && x.pb);
    const dicha = (V.novedades || []).some((x) => x.tipo === 'rivalidad' && [x.a, x.b].includes(d.a) && [x.a, x.b].includes(d.b));
    if (!yaEra && !dicha) pon('Nace un duelo', `${d.a} contra ${d.b}`, `${d.anios === 3 ? 'Tercer año' : `${d.anios} años`} que los dos suben juntos al podio del mejor del mundo. Ya no es casualidad: esta época tiene dos nombres. Grandes premios: ${d.a} ${d.pa}, ${d.b} ${d.pb}.`);
    else if (gana) pon('Duelo de época', `${gana} gana otro asalto a ${otro}`, `${d.anios} años compartiendo podio. El marcador de grandes premios queda ${d.a} ${d.pa} – ${d.pb} ${d.b}, y la discusión de quién es mejor divide a los aficionados.`);
  });
  // Récords: cuando cae una marca de la partida o una marca real.
  intento(() => {
    if (antes.length < 3) return;
    const maxG = (T) => T.G.reduce((m, x) => (figuraReal(x) && x.g > (m ? m.g : 0) ? x : m), null), hoy = maxG(V);
    const prev = antes.map((T) => ({ T, x: maxG(T) })).filter((y) => y.x).sort((a, b) => b.x.g - a.x.g)[0];
    if (hoy && prev && hoy.g > prev.x.g && hoy.g >= 45) pon('Récord', `${hoy.nombre}: ${hoy.g} goles en una temporada`, `Nadie había marcado tantos en esta partida (la marca era de ${prev.x.nombre}, ${prev.x.g} en ${prev.T.temporada}).`);
    const REAL = { España: [50, 'Messi', '2011-12'], Inglaterra: [60, 'Dixie Dean', '1927-28'], Italia: [36, 'Higuaín e Immobile', '2015-16 y 2019-20'], Alemania: [41, 'Lewandowski', '2020-21'], Francia: [44, 'Skoblar', '1970-71'], Portugal: [47, 'Peyroteo', '1937-38'] };
    Object.entries(REAL).forEach(([pais, [r, quien, cuando]]) => {
      if (!paisesDe(V).includes(pais) || (pais === 'Alemania' && V.anio < 1963)) return; const pk = premiosDe(V, pais).pichichi;
      const prev = Math.max(0, ...antes.filter((T) => paisesDe(T).includes(pais)).map((T) => (premiosDe(T, pais).pichichi || {}).g || 0));
      if (!pk || pk.g <= Math.max(r, prev)) return;
      pon('Récord histórico', `${pk.nombre} rompe el récord de la liga de ${pais}`, `${pk.g} goles en liga, más que nadie en la historia real: la mejor marca era de ${quien}, con ${r} en ${cuando}${prev > r ? `, y en esta partida ya se había llegado a ${prev}` : ''}.`);
    });
    const cuenta = (Ts, f) => { const m = new Map(); Ts.forEach((T) => { const n = f(T); if (n) m.set(n, (m.get(n) || 0) + 1); }); return m; };
    const bal = (T) => { const w = premiosMundo(T).ganadorMejor; return w && w.nombre; };
    const w = bal(V), cb = cuenta(antes, bal), topB = Math.max(0, ...cb.values());
    if (w && (cb.get(w) || 0) + 1 > topB && topB >= 2) pon('Récord', `${w}, el jugador más premiado de la partida`, `Suma su ${(cb.get(w) || 0) + 1}.${[1, 3].includes((cb.get(w) || 0) + 1) ? 'er' : 'º'} premio al mejor del mundo y ya nadie tiene más. El récord real lo tiene Messi con 8 Balones de Oro.`);
    const ce = cuenta(europaConCanon(antes), (T) => T.europa), topE = Math.max(0, ...ce.values());
    if (V.europa && (ce.get(V.europa) || 0) + 1 > topE && topE >= 3) pon('Récord', `El ${V.europa}, el rey de Europa`, `Con esta ya son ${(ce.get(V.europa) || 0) + 1} ${nombreEuropa(V).replace(/^(\S+)/, '$1s')} contando el palmarés anterior al inicio.`);
    const carrera = (Ts) => { const m = new Map(); Ts.forEach((T) => T.G.forEach((x) => { if (x.g && figuraReal(x)) m.set(x.nombre, (m.get(x.nombre) || 0) + x.g); })); return [...m.entries()].sort((a, b) => b[1] - a[1])[0]; };
    const c0 = carrera(antes), c1 = carrera(ts);
    if (c0 && c1 && c1[0] !== c0[0] && c1[1] >= 350) pon('Récord', `${c1[0]}, máximo goleador de la historia`, `Con ${c1[1]} goles adelanta a ${c0[0]} como el que más ha marcado en esta partida.`);
  });

  // Familias: hermanos juntos o frente a frente, y el hijo que supera al padre.
  intento(() => {
    const club = (T, n) => { const g = T.G.find((x) => x.nombre === n && x.pj >= 10); return g ? g.club : null; };
    const prev = antes[antes.length - 1];
    FAMILIAS.forEach(([a, b, rel]) => {
      const ca = club(V, a), cb = club(V, b); if (!ca || !cb) return;
      const ape = corto(a) === corto(b) ? `los ${corto(a)}` : `${corto(a)} y ${corto(b)}`;
      if (ca === cb && rel === 'hermanos' && prev && !(club(prev, a) === ca && club(prev, b) === cb)) pon('La familia', `Los hermanos ${a.split(' ').slice(1).join(' ')}, juntos en el ${ca}`, `${a} y ${b} comparten vestuario${antes.some((T) => club(T, a) && club(T, a) === club(T, b)) ? ' otra vez' : ' por primera vez en esta partida'}. En casa, la cena del domingo ya es una charla técnica.`);
      if (ca !== cb && rel === 'hermanos') {
        const k = [ca, cb].sort().join('|'), ya = antes.some((T) => { const x = club(T, a), y = club(T, b); return x && y && x !== y && parejasDe(T).has([x, y].sort().join('|')); });
        if (!ya && parejasDe(V).has(k) && out.filter((h) => h.rot === 'Duelo en familia').length < 2) pon('Duelo en familia', `Hermano contra hermano: ${a} y ${b}`, `El ${ca} y el ${cb} se han visto las caras esta temporada, y con ellos dos ${ape}. La madre no sabe con qué camiseta ir al estadio.`);
      }
    });
    const todos = new Map(); M.clubes.forEach((c) => c.jugadores.forEach((j) => todos.set(j.n, j))); M.libres.forEach((j) => todos.set(j.n, j)); M.retirados.forEach((j) => todos.set(j.n, j));
    const pico = (j, hasta) => Math.max(0, ...((j && j.carrera) || []).filter((t) => +t.temporada.slice(0, 4) <= hasta).map((t) => nivel(t.niv || 0)));
    FAMILIAS.filter((f) => f[2] === 'padre').forEach(([p, h]) => {
      const jp = todos.get(p), jh = todos.get(h); if (!jp || !jh) return; const pp = pico(jp, V.anio); if (!pp) return;
      if (pico(jh, V.anio) > pp && pico(jh, V.anio - 1) <= pp && club(V, h)) pon('El hijo supera al padre', `${h} ya es mejor que ${p}`, `Ha llegado a nivel ${pico(jh, V.anio)} con el ${club(V, h)}; su padre nunca pasó de ${pp} en esta partida. En la familia ${corto(h)} hay nuevo número uno.`);
    });
  });
  // Mundial más vivo: la cenicienta y el grupo de la muerte.
  intento(() => torneosSelecciones(V).forEach(({ T }) => {
    const mv = mundialVivo(T), nombre = tituloSeleccion(T), al = /^(Eurocopa|Copa)/.test(nombre) ? 'a la' : 'al', del = /^(Eurocopa|Copa)/.test(nombre) ? 'de la' : 'del';
    if (mv.cenicienta) pon('La cenicienta', `${mv.cenicienta.eq}, ${mv.cenicienta.final} contra todo pronóstico`, `Llegó ${al} ${nombre} con la plantilla n.º ${mv.cenicienta.puesto} de ${mv.cenicienta.de}${mv.cenicienta.parcial ? ' con nivel registrado' : ''} y acabó ${mv.cenicienta.final}. Nadie la tenía en la quiniela.`);
    if (mv.muerte && mv.muerte.caen.length) pon('El grupo de la muerte', `${mv.muerte.caen.join(' y ')}, fuera en la primera fase`, `Les tocó el ${mv.muerte.nombre} ${del} ${nombre} (${mv.muerte.equipos.join(', ')}) y no lo superaron.`);
  }));
  // Apodos que nacen: Los Invencibles y El Eterno.
  intento(() => paisesDe(V).forEach((pais) => {
    const ls = ligasDe(V, pais).filter((x) => x.nivel === 1 && x.T && x.T.resultados); if (ls.length !== 1) return; const c = campeonDe(V, pais).campeon; if (!c) return;
    const f = tablaHasta(ls[0].T, ls[0].T.resultados.length, reglasDe(V, pais).puntosVictoria).find((t) => t.nombre === c);
    if (f && f.p === 0 && f.pj >= 20) pon('Los Invencibles', `El ${c} gana la liga sin perder un partido`, `${f.g} victorias y ${f.e} empates en ${f.pj} jornadas. En ${pais} ya no los llaman por su nombre: son Los Invencibles.`);
  }));
  intento(() => {
    const ed = (y) => V.anio + 1 - +String(y.j.nac).slice(0, 4);
    const seVa = new Set((V.retiros || []).map((r) => r.j.n)), prevH = antes.length ? historiasDe(antes[antes.length - 1]) : [], yaDicho = (n) => prevH.some((h) => h.rot === 'El Eterno' && h.tit.startsWith(n + ' '));
    const x = figurasDe(V).filter((y) => y.j && !y.j.relleno && y.j.nac && y.pj >= 15 && !seVa.has(y.nombre) && !yaDicho(y.nombre) && (ed(y) >= 40 || (ed(y) === 39 && nivel(y.j.niv) >= 700))).sort((a, b) => ed(b) - ed(a) || b.pj - a.pj)[0]; if (!x) return;
    const edad = V.anio + 1 - +String(x.j.nac).slice(0, 4);
    pon('El Eterno', `${x.nombre} sigue compitiendo con ${edad} años`, `${x.pj} partidos${x.pos !== 'POR' && x.g ? ` y ${x.g} ${x.g === 1 ? 'gol' : 'goles'}` : ''} esta temporada con el ${x.club}. Los rivales que lo vieron debutar ya son entrenadores.`);
  });
  // Bestias negras: se rompe un maleficio largo entre dos clubes.
  intento(() => {
    const grandes = new Set((V.objetivos || []).filter((o) => o.prestigio >= 760).map((o) => o.club)), rotos = [];
    parejasDe(V).forEach((ps, k) => {
      const [a, b] = k.split('|');
      [[a, true], [b, false]].forEach(([club, yo]) => {
        if (!grandes.has(club)) return; const rv = yo ? b : a; if (!((V.objetivos || []).find((o) => o.club === rv && o.prestigio >= 700))) return; const gana = (q) => (yo ? q.ga > q.gb : q.gb > q.ga);
        const iHoy = ps.findIndex(gana); if (iHoy < 0) return;
        const prev = antes.flatMap((T) => parejasDe(T).get(k) || []).concat(ps.slice(0, iHoy)); let n = 0; for (let i = prev.length - 1; i >= 0 && !gana(prev[i]); i--) n++;
        if (n >= 8) rotos.push({ club, rival: yo ? b : a, n });
      });
    });
    rotos.sort((x, y) => y.n - x.n).slice(0, 2).forEach((x) => pon('Se rompe el maleficio', `El ${x.club} vuelve a ganar al ${x.rival}`, `Llevaba ${x.n} partidos de liga seguidos sin poder con él. El ${x.rival} era su bestia negra; esta vez, no.`));
  });
  // Promesas que se pierden y jugadores que explotan tarde.
  intento(() => {
    const T7 = antes.find((T) => T.anio === V.anio - 7); if (!T7) return;
    const todos = new Map(); M.clubes.forEach((c) => c.jugadores.forEach((j) => todos.set(j.n, j))); M.libres.forEach((j) => todos.set(j.n, j)); M.retirados.forEach((j) => todos.set(j.n, j));
    const x = (T7.mercado || []).filter((d) => d.tipo === 'debut' && nivel(d.tec) >= 820).map((d) => { const j = todos.get(d.jugador); const pico = j ? Math.max(0, ...(j.carrera || []).filter((t) => +t.temporada.slice(0, 4) <= V.anio).map((t) => nivel(t.niv || 0))) : 0; return { d, j, pico }; }).filter((y) => y.j && y.pico && y.pico <= nivel(y.d.tec) - 220).sort((a, b) => b.d.tec - a.d.tec)[0];
    if (x) pon('Promesa perdida', `¿Qué fue de ${x.d.jugador}?`, `Debutó hace siete años con el ${x.d.a} y todos hablaban de un futuro crack (techo ${nivel(x.d.tec)}). Nunca pasó de ${x.pico}${x.j.retiro ? ' y ya se ha retirado' : ''}. Lesiones, malas decisiones o simplemente no era para tanto.`);
  });
  intento(() => {
    const nivT = (j, anio) => { const t = (j.carrera || []).find((y) => +y.temporada.slice(0, 4) === anio); return t ? nivel(t.niv || 0) : 0; };
    const x = figurasDe(V).filter((y) => y.j && !y.j.relleno && y.j.nac && y.pj >= 20).map((y) => { const nac = +String(y.j.nac).slice(0, 4), edad = V.anio + 1 - nac, hoy = nivT(y.j, V.anio) || nivel(y.j.niv), antesMax = Math.max(0, ...(y.j.carrera || []).filter((t) => +t.temporada.slice(0, 4) < V.anio).map((t) => nivel(t.niv || 0))); return { y, edad, hoy, antesMax }; })
      .filter((z) => z.edad >= 27 && z.hoy >= 750 && z.antesMax && z.antesMax < 670 && z.y.j.carrera.length >= 4).sort((a, b) => b.hoy - a.hoy)[0];
    if (x) pon('Explota tarde', `${x.y.nombre}, crack a los ${x.edad} años`, `Nunca había pasado de ${x.antesMax} y esta temporada se ha puesto en ${x.hoy} con el ${x.y.club}: ${x.y.pos === 'POR' ? `${x.y.pj} partidos` : `${x.y.g} goles`} y nota ${x.y.notaTemp.toFixed(2)}. Hay jugadores que tardan en encontrar su sitio.`);
  });
  // El once de la década, al cerrar cada década.
  intento(() => {
    if ((V.anio + 1) % 10 !== 0) return; const dec = ts.filter((T) => T.anio + 1 > V.anio + 1 - 10); if (dec.length < 5) return;
    const O = onceEpoca(dec, 3), xs = [...O.POR, ...O.DEF, ...O.MED, ...O.DEL]; if (xs.length < 11) return;
    const cs = xs.map((x) => corto(x.nombre)), nm = (x) => (cs.filter((c) => c === corto(x.nombre)).length > 1 ? x.nombre : corto(x.nombre));
    pon('El once de la década', `Los mejores de los ${V.anio + 1 - 10}`, `${O.POR.map(nm).join('')}; ${O.DEF.map(nm).join(', ')}; ${O.MED.map(nm).join(', ')}; ${O.DEL.map(nm).join(', ')}. Diez años resumidos en un equipo.`);
  });
  // Ascensos de cuento y caídas de gigantes.
  intento(() => {
    const prev = antes.find((T) => T.anio === V.anio - 1), subieron = new Set(((prev && prev.movimientos) || []).filter((m) => m.a === 'Primera').map((m) => m.club));
    (V.objetivos || []).filter((o) => subieron.has(o.club) && o.puesto <= 4).slice(0, 1).forEach((o) => pon('De cuento', `El recién ascendido ${o.club} acaba ${o.puesto}.º`, `Hace un año jugaba en Segunda; ahora ${o.puesto === 1 ? 'es campeón de liga' : 'jugará en Europa'}. ${o.puesto === 1 ? 'Algo así se cuenta una vez por generación.' : 'Nadie le daba más que la permanencia.'}`));
    const prest = (club) => ((V.objetivos || []).find((o) => o.club === club) || M.clubes.find((c) => c.nombre === club) || {}).prestigio || 0;
    (V.movimientos || []).filter((m) => m.a === 'Segunda' && prest(m.club) >= 720).sort((a, b) => prest(b.club) - prest(a.club)).slice(0, 2).forEach((m) => {
      let n = 0; for (let i = ts.length - 1; i >= 0 && (ts[i].objetivos || []).some((o) => o.club === m.club); i--) n++;
      pon('Cae un gigante', `El ${m.club} baja a Segunda`, `${n >= ts.length ? `No había bajado nunca en esta partida` : `Llevaba ${n} temporadas seguidas en Primera`}. Un día negro para millones de aficionados.`);
    });
    (V.movimientos || []).filter((m) => m.a === 'Primera').forEach((m) => {
      const k = antes.slice().reverse().findIndex((T) => (T.movimientos || []).some((x) => x.club === m.club && x.a === 'Segunda')); if (k < 0) return;
      const cuando = antes[antes.length - 1 - k], fue = (cuando.objetivos || []).find((o) => o.club === m.club); if (!fue || fue.prestigio < 720) return;
      const anios = V.anio - cuando.anio; if (anios >= 2) pon('Vuelve el gigante', `El ${m.club} regresa a Primera`, `${anios} años después de su descenso en ${cuando.temporada}. El purgatorio se acabó.`);
    });
  });
  if (V !== S) cacheHistorias.set(V, out);
  return out;
}

// ---------- Tanda 2: apodos, bestias negras, promesas, onces de época, ascensos y caídas, línea del tiempo ----------
// Partidos de liga (primera) de cada pareja de clubes, en orden: sirven para las bestias negras y los maleficios.
const cacheParejas = new WeakMap();
function parejasDe(V) {
  if (cacheParejas.has(V)) return cacheParejas.get(V);
  const m = new Map();
  paisesDe(V).forEach((p) => ligasDe(V, p).filter((l) => l.nivel === 1 && l.T && l.T.resultados).forEach((l) => l.T.resultados.forEach((j) => (j || []).forEach((x) => {
    if (!x || x.ga == null) return; const [a, b] = [x.local, x.visita].sort(), ga = a === x.local ? x.ga : x.gb, gb = a === x.local ? x.gb : x.ga;
    const k = a + '|' + b; if (!m.has(k)) m.set(k, []); m.get(k).push({ ga, gb, t: V.temporada });
  }))));
  if (cerradaV(V)) cacheParejas.set(V, m);
  return m;
}
// Balance de un club contra cada rival en toda la partida.
function balanceRivales(n, ts) {
  const out = new Map();
  ts.forEach((V) => parejasDe(V).forEach((ps, k) => {
    const [a, b] = k.split('|'); if (a !== n && b !== n) return; const r = a === n ? b : a, yo = a === n;
    const x = out.get(r) || { r, pj: 0, g: 0, e: 0, p: 0 };
    ps.forEach((q) => { const gf = yo ? q.ga : q.gb, gc = yo ? q.gb : q.ga; x.pj++; if (gf > gc) x.g++; else if (gf < gc) x.p++; else x.e++; });
    out.set(r, x);
  }));
  return [...out.values()];
}
function bestiasHtml(n) {
  try {
    const xs = balanceRivales(n, temporadas()).filter((x) => x.pj >= 6);
    const bestia = xs.filter((x) => x.p - x.g >= 3).sort((a, b) => (b.p - b.g) / b.pj - (a.p - a.g) / a.pj)[0];
    const victima = xs.filter((x) => x.g - x.p >= 4).sort((a, b) => (b.g - b.p) / b.pj - (a.g - a.p) / a.pj)[0];
    if (!bestia && !victima) return '';
    const f = (t, x) => `<div><span>${t}: ${botonClub(x.r)}</span><span><b>${x.g}</b> G · ${x.e} E · ${x.p} P</span></div>`;
    return `<div class="palmares"><span class="rotulo">Bestia negra y víctima favorita</span>${bestia ? f('😈 Su bestia negra', bestia) : ''}${victima ? f('🎯 Su víctima favorita', victima) : ''}</div>`;
  } catch (e) { return ''; }
}
// Apodos que la partida les pone a los clubes y a los jugadores por lo que hacen.
function apodosClub(n) {
  const out = [];
  try {
    const ts = temporadas().filter(cerradaV), c = M.clubes.find((x) => x.nombre === n) || {}, pais = c.pais;
    const inv = ts.filter((V) => { const l = ligasDe(V, pais).find((x) => x.nivel === 1 && x.T && x.T.tabla.some((t) => t.nombre === n)); if (!l || campeonDe(V, pais).campeon !== n) return false; const f = tablaHasta(l.T, l.T.resultados.length, reglasDe(V, pais).puntosVictoria).find((t) => t.nombre === n); return f && f.p === 0; });
    if (inv.length) out.push(['Los Invencibles', `ganó la liga sin perder (${inv.map((V) => V.temporada).join(', ')})`]);
    const copas = ts.filter((V) => (copaDe(V, pais) || {}).campeon === n).length; if (copas >= 5) out.push(['El Rey de Copas', `${copas} copas en la partida`]);
    const eu = europaConCanon(ts).filter((V) => V.europa === n).length; if (eu >= 5) out.push(['El Rey de Europa', `${eu} Copas de Europa`]);
    const ultimo = ultimoTituloLiga(ts, pais, n);
    const sin = ultimo == null || !ts.length ? 0 : ts[ts.length - 1].anio - ultimo;
    if ((c.prestigio || 0) >= 800 && sin >= 10) out.push(['El Gigante dormido', `${sin} años sin ganar la liga`]);
    const mov = ts.reduce((a, V) => a + (V.movimientos || []).filter((m) => m.club === n).length, 0); if (mov >= 5) out.push(['El Ascensor', `${mov} ascensos y descensos`]);
  } catch (e) { /* sin datos */ }
  return out;
}
function apodosJugador(j, n) {
  const out = [], car = j.carrera || [];
  try {
    const nac = +String(j.nac || '').slice(0, 4), edadT = (t) => +t.temporada.slice(0, 4) + 1 - nac;
    if (nac && car.some((t) => edadT(t) >= 39 && t.pj >= 10)) out.push(['El Eterno', 'jugando con 39 años o más']);
    const porClub = new Map(); car.forEach((t) => porClub.set(t.club, (porClub.get(t.club) || 0) + 1));
    if (porClub.size === 1 && car.length >= 12) out.push(['Hombre de un solo club', `${car.length} temporadas en el ${car[0].club}`]);
    if (porClub.size >= 7) out.push(['El Trotamundos', `${porClub.size} clubes`]);
    if (car.some((t) => t.g >= 55)) out.push(['El Cañonero', `${Math.max(...car.map((t) => t.g))} goles en una temporada`]);
    const pal = palmaresDe(null, n, true), eu = pal.filter((x) => !x[2] && /Copa de Europa|Liga de Campeones|Champions/.test(x[0])).length, pich = pal.filter((x) => x[2] && /Máximo goleador de (?!Mundial|Euro|Copa)/.test(x[0])).length;
    if (eu >= 4) out.push(['Míster Europa', `${eu} Copas de Europa`]);
    if (pich >= 4) out.push(['El Pichichi eterno', `${pich} veces máximo goleador de su liga`]);
  } catch (e) { /* sin datos */ }
  return out;
}
const apodosHtml = (xs) => (xs.length ? `<div class="rasgos apodos">${xs.map(([a, por]) => `<span class="oro" title="${esc(por)}">«${esc(a)}» <small>${esc(por)}</small></span>`).join('')}</div>` : '');
// El once reconoce rendimiento sostenido, nivel demostrado y títulos jugados en la época.
function onceEpoca(ts, minTemp) {
  const m = new Map();
  ts.forEach((V) => {
    const ligas = new Set(paisesDe(V).map((p) => campeonDe(V, p).campeon));
    const mundial = V.R.MU;
    const campeones = new Set(mundial ? (mundial.jugadores || []).filter((x) => x.eq === mundial.campeon && x.pj).map((x) => x.n) : []);
    figurasDe(V).forEach((x) => {
      if (x.pj < 12 || !x.pos) return;
      const y = m.get(x.nombre) || { nombre: x.nombre, pos: x.pos, clubes: new Map(), pj: 0, suma: 0, temp: 0, pico: 0, titulos: 0 };
      const ficha = x.j && (x.j.carrera || []).find((t) => t.temporada === V.temporada);
      if (ficha) y.pico = Math.max(y.pico, nivel(ficha.niv || 0));
      y.titulos += (ligas.has(x.club) ? 1 : 0) + (V.europa === x.club || (V.R.LIB || {}).campeon === x.club ? 2 : 0) + (campeones.has(x.nombre) ? 3 : 0);
      y.pj += x.pj;
      y.suma += x.notaTemp * x.pj;
      y.temp++;
      y.clubes.set(x.club, (y.clubes.get(x.club) || 0) + 1);
      m.set(x.nombre, y);
    });
  });
  const G = [...m.values()].filter((y) => y.temp >= minTemp).map((y) => {
    const media = y.suma / y.pj;
    const merito = media + Math.max(0, (y.pico - 650) / 200) + Math.min(0.6, 0.07 * y.titulos) + Math.min(0.35, 0.05 * y.temp);
    return { nombre: y.nombre, pos: y.pos, club: [...y.clubes].sort((a, b) => b[1] - a[1])[0][0], pj: y.pj, notaTemp: merito, media };
  });
  return onceDe(G);
}
function onceEpocaHtml(O, titulo, nota) {
  const lineas = [O.DEL, O.MED, O.DEF, O.POR]; if (!lineas[3].length) return '';
  const cs = lineas.flat().map((x) => corto(x.nombre)), nm = (x) => (cs.filter((c) => c === corto(x.nombre)).length > 1 ? x.nombre : corto(x.nombre));
  const chip = (x) => `<button type="button" class="en-campo" data-j="${esc(x.nombre)}"><b>${esc(nm(x))}</b><small>${esc(x.club)} · ${x.media.toFixed(1).replace('.', ',')}</small></button>`;
  return `<div class="caja"><span class="rotulo">${esc(titulo)}</span><div class="campo">${lineas.map((l) => `<div class="linea">${l.map(chip).join('')}</div>`).join('')}</div>${nota ? `<p class="nota-pie">${esc(nota)}</p>` : ''}</div>`;
}
function oncesHtml(ts) {
  try {
    const ultimo = ts[ts.length - 1]; if (!ultimo) return '';
    const dec = Math.floor((ultimo.anio + 1) / 10) * 10, cerrada = ts.filter((V) => V.anio + 1 > dec - 10 && V.anio + 1 <= dec), enCurso = ts.filter((V) => V.anio + 1 > dec);
    let html = '';
    if (enCurso.length >= 3) html += onceEpocaHtml(onceEpoca(enCurso, 2), `El once de los ${dec} (en curso)`);
    if (cerrada.length >= 5) html += onceEpocaHtml(onceEpoca(cerrada, 3), `El once de los ${dec - 10}`);
    if (ts.length >= 8) html += onceEpocaHtml(onceEpoca(ts, 4), 'El once de la historia de la partida', 'Se elige por nota, nivel máximo, títulos y continuidad. La cifra de la ficha es su nota media.');
    return html;
  } catch (e) { return ''; }
}
// Qué fue de las grandes promesas: los tres debutantes con más techo de cada verano y cómo les fue.
function promesasHtml(ts) {
  try {
    const todos = new Map(); M.clubes.forEach((c) => c.jugadores.forEach((j) => todos.set(j.n, { j, club: c.nombre }))); M.libres.forEach((j) => todos.set(j.n, { j, club: 'sin club' })); M.retirados.forEach((j) => todos.set(j.n, { j, club: 'retirado' }));
    const filas = ts.slice(-12, -2).reverse().map((V) => {
      const deb = (V.mercado || []).filter((x) => x.tipo === 'debut' && x.tec).sort((a, b) => b.tec - a.tec).slice(0, 3);
      return deb.map((x) => { const y = todos.get(x.jugador); if (!y) return ''; const pico = Math.max(0, ...(y.j.carrera || []).map((t) => nivel(t.niv || 0))), techo = nivel(x.tec), dif = pico - techo; const joven = ts[ts.length - 1].anio - V.anio < 5; const estado = dif >= -60 ? '✅ cumplió' : joven ? 'aún creciendo' : dif <= -200 ? '❌ se perdió' : 'a medias'; return `<div class="resultado"><span><span>${nombreJ(x.jugador)}<small>debutó en ${V.temporada} con el ${esc(x.a)} · prometía ${techo} · hoy: ${esc(y.club)}</small></span></span><b title="mejor nivel alcanzado">${pico || '–'} <small>${estado}</small></b></div>`; }).join('');
    }).join('');
    return filas ? `<details class="caja"><summary><span class="rotulo">Qué fue de las grandes promesas</span></summary>${filas}<p class="nota-pie">Las tres con más techo de cada verano. El número es lo más alto que han llegado.</p></details>` : '';
  } catch (e) { return ''; }
}
// Línea del tiempo de la partida: lo esencial de cada temporada en una tira.
function lineaTiempo(ts) {
  try {
    const fila = (V) => {
      const pm = premiosMundo(V), hs = historiasDe(V), sel = torneosSelecciones(V).filter(({ T }) => T && T.campeon).map(({ T }) => `${tituloSeleccion(T)}: ${T.campeon}`);
      const hito = hs.find((h) => /dinastía|Récord|duelo|Invencibles|Generación|Cae un gigante|maldición/i.test(h.rot + ' ' + h.tit));
      const caro = (V.mercado || []).filter((x) => x.precio).sort((a, b) => b.precio - a.precio)[0];
      const info = (V.europa && INFO.clubes[V.europa]) || {};
      return `<li style="--p1:${info.c1 || 'var(--gris)'}"><span class="lt-anio"><button type="button" class="nombre" data-ver="${temporadas().indexOf(V)}">${V.temporada}</button></span><div>${V.europa ? `<b>🏆 ${esc(V.europa)}</b>${marcaSi(V.europa, EUROPA_REAL[V.anio])}` : ''}${pm.ganadorMejor ? ` · ⭐ ${esc(pm.ganadorMejor.nombre)}` : ''}${sel.length ? `<small>🌍 ${esc(sel.join(' · '))}</small>` : ''}${caro ? `<small>💰 ${esc(caro.jugador)} al ${esc(caro.a)}, ${precioTxt(caro.precio)}</small>` : ''}${hito ? `<small>📖 ${esc(hito.tit)}</small>` : ''}</div></li>`;
    };
    return ts.length >= 2 ? `<details class="caja linea-tiempo"><summary><span class="rotulo">Línea del tiempo de tu universo</span> <small>${ts.length} temporadas</small></summary><ol>${ts.slice().reverse().map(fila).join('')}</ol><p class="nota-pie">La marca ≠ indica que el campeón de Europa no fue el de la historia real.</p></details>` : '';
  } catch (e) { return ''; }
}


// Familias reales: padres e hijos, hermanos. El juego cuenta cuando juegan juntos, se enfrentan o el hijo supera al padre.
const FAMILIAS = [
  ['Cesare Maldini', 'Paolo Maldini', 'padre'], ['Johan Cruyff', 'Jordi Cruyff', 'padre'], ['Diego Simeone', 'Giovanni Simeone', 'padre'], ['Mazinho', 'Thiago Alcántara', 'padre'], ['Lilian Thuram', 'Marcus Thuram', 'padre'],
  ['Alf-Inge Haaland', 'Erling Haaland', 'padre'], ['Peter Schmeichel', 'Kasper Schmeichel', 'padre'], ['Enrico Chiesa', 'Federico Chiesa', 'padre'], ['George Weah', 'Timothy Weah', 'padre'], ['Pablo Forlán', 'Diego Forlán', 'padre'], ['Periko Alonso', 'Xabi Alonso', 'padre'],
  ['Michael Laudrup', 'Brian Laudrup', 'hermanos'], ['Diego Milito', 'Gabriel Milito', 'hermanos'], ['Frank de Boer', 'Ronald de Boer', 'hermanos'], ['Filippo Inzaghi', 'Simone Inzaghi', 'hermanos'], ['Gary Neville', 'Phil Neville', 'hermanos'],
  ['Eden Hazard', 'Thorgan Hazard', 'hermanos'], ['Kolo Touré', 'Yaya Touré', 'hermanos'], ['Rio Ferdinand', 'Anton Ferdinand', 'hermanos'], ['Bobby Charlton', 'Jack Charlton', 'hermanos'], ['Franco Baresi', 'Giuseppe Baresi', 'hermanos'],
  ['Jérôme Boateng', 'Kevin-Prince Boateng', 'hermanos'], ['Paul Pogba', 'Florentin Pogba', 'hermanos'], ['Toni Kroos', 'Felix Kroos', 'hermanos'], ['Lars Bender', 'Sven Bender', 'hermanos'], ['Fabio Cannavaro', 'Paolo Cannavaro', 'hermanos'],
  ['Uli Hoeneß', 'Dieter Hoeneß', 'hermanos'], ['André Ayew', 'Jordan Ayew', 'hermanos'], ['Romelu Lukaku', 'Jordan Lukaku', 'hermanos'], ['Karlheinz Förster', 'Bernd Förster', 'hermanos'], ['Iñaki Williams', 'Nico Williams', 'hermanos'], ['Gonzalo Higuaín', 'Federico Higuaín', 'hermanos']
];
const familiaDe = (n) => FAMILIAS.filter((f) => f[0] === n || f[1] === n).map(([a, b, rel]) => (rel === 'hermanos' ? { otro: a === n ? b : a, txt: 'Hermano de' } : a === n ? { otro: b, txt: 'Padre de' } : { otro: a, txt: 'Hijo de' }));
// ---------- Tanda 3: Mundial más vivo y finales con relato ----------
// Fuerza de cada selección por su plantilla (media de sus once mejores) y lo lejos que llegó.
function mundialVivo(T) {
  const out = {};
  try {
    const porEq = new Map();
    const convocados = Object.entries(T.convocados || {});
    if (convocados.length) convocados.forEach(([equipo, xs]) => porEq.set(equipo, xs.map((x) => x[2] || 0)));
    else (T.jugadores || []).forEach((x) => porEq.set(x.eq, (porEq.get(x.eq) || []).concat(x.nivel || 0)));
    const fz = new Map([...porEq].map(([e, xs]) => [e, xs.sort((a, b) => b - a).slice(0, 11).reduce((t, v) => t + v, 0) / Math.max(1, Math.min(11, xs.length))]));
    const orden = [...fz].sort((a, b) => b[1] - a[1]).map((x) => x[0]), puesto = (e) => orden.indexOf(e) + 1;
    const G = (T.fases || []).find((F) => F.tipo === 'grupos');
    if (G && G.grupos && G.grupos.length >= 4) {
      const media = (g) => g.tabla.reduce((t, x) => t + (fz.get(x.equipo) || 0), 0) / g.tabla.length;
      const g = G.grupos.slice().sort((a, b) => media(b) - media(a))[0];
      out.muerte = { nombre: g.nombre, equipos: g.tabla.map((x) => x.equipo), caen: g.tabla.slice(2).map((x) => x.equipo).filter((e) => puesto(e) <= 8) };
    }
    const ko = (T.fases || []).filter((F) => F.tipo !== 'grupos' && !/tercer/i.test(F.nombre));
    if (ko.length >= 2) {
      const semis = ko[ko.length - 2].nombre, en = new Set((T.partidos || []).filter((p) => p.fase === semis || p.fase === ko[ko.length - 1].nombre).flatMap((p) => [p.a, p.b]));
      const c = [...en].map((e) => ({ e, p: puesto(e) })).filter((x) => x.p > Math.max(8, 0.6 * orden.length)).sort((a, b) => b.p - a.p)[0];
      if (c) out.cenicienta = { eq: c.e, puesto: c.p, de: orden.length, parcial: !convocados.length, final: T.campeon === c.e ? 'campeona' : T.subcampeon === c.e ? 'finalista' : 'semifinalista' };
    }
  } catch (e) { /* sin datos */ }
  return out;
}
// La final contada en pocas líneas: quién se adelantó, el empate, la roja, el héroe y cómo acabó.
function relatoFinal(m, A, B, pen, ganador, sel) {
  try {
    const al = (e) => (sel ? `a ${e}` : `al ${e}`), el = (e) => (sel ? e : `El ${e}`), elm = (e) => (sel ? e : `el ${e}`), q = (n) => { const x = /^Suplente \d+ \((.*)\)$/.exec(n || ''); return x ? `un suplente del ${x[1]}` : n; };
    const evs = (m.eventos || []).filter((e) => e.tipo === 'gol' || e.tipo === 'pen' || e.tipo === 'roja').slice().sort((a, b) => a.min - b.min);
    const lado = (e) => (e.eq ? (e.eq === 'a' ? 0 : 1) : e.lado), nom = [A, B], marca = [0, 0], lineas = [], goles = new Map();
    evs.forEach((e) => {
      const l = lado(e), eq = nom[l], min = Math.ceil(e.min), cuando = min > 90 && m.prorroga ? `Minuto ${min}, en la prórroga` : `Minuto ${min}`;
      if (e.tipo === 'roja') { lineas.push(`${cuando}: roja a ${q(e.quien)}. ${el(eq)} se queda con diez.`); return; }
      const antes = [...marca]; marca[l]++; goles.set(e.quien, (goles.get(e.quien) || 0) + 1);
      const pena = e.tipo === 'pen' ? ' de penalti' : '', tanteo = `(${marca[0]}-${marca[1]})`;
      let txt;
      if (antes[0] === antes[1]) txt = antes[0] === 0 ? `${q(e.quien)} adelanta ${al(eq)}${pena}` : `${q(e.quien)} vuelve a poner por delante ${al(eq)}${pena}`;
      else if (antes[l] < antes[1 - l]) txt = marca[0] === marca[1] ? `${q(e.quien)} empata${pena}${(min >= 85 && min <= 90) || min >= 115 ? '. ¡Empate agónico!' : ''}` : `${q(e.quien)} recorta${pena}`;
      else txt = `${q(e.quien)} amplía la ventaja${pena}`;
      lineas.push(`${cuando}: ${txt} ${tanteo}.`);
    });
    const heroe = [...goles].sort((a, b) => b[1] - a[1])[0];
    let fin = pen ? `Empate al final y penaltis: ${elm(ganador)} levanta la copa.` : `Final: ${A} ${m.ga}-${m.gb} ${B}.`;
    if (!evs.some((e) => e.tipo !== 'roja')) fin = pen ? `Ni un gol en todo el partido. Se decide en los penaltis y gana ${elm(ganador)}.` : fin;
    if (heroe && heroe[1] >= 2) fin += ` ${heroe[0]}, con ${heroe[1] === 2 ? 'un doblete' : heroe[1] === 3 ? 'un triplete' : heroe[1] + ' goles'}, es el héroe de la noche.`;
    return lineas.concat(fin);
  } catch (e) { return []; }
}
function relatoHtml(titulo, lineas) {
  return lineas.length ? `<details class="caja relato"><summary><span class="rotulo">${esc(titulo)}</span></summary><ol>${lineas.map((l) => `<li>${esc(l)}</li>`).join('')}</ol></details>` : '';
}
function relatoEuropa(V) {
  const ro = V.R && V.R.EU && V.R.EU.rondas, c = ro && ro[ro.length - 1].cruces[0], m = c && c.partidos && c.partidos[c.partidos.length - 1];
  if (!m || !c.ganador) return [];
  return relatoFinal(m, m.local, m.visita, c.penaltis, c.ganador);
}
function relatoSeleccion(T) {
  const ko = (T.fases || []).filter((F) => F.tipo !== 'grupos' && !/tercer/i.test(F.nombre)); if (!ko.length) return [];
  const ps = (T.partidos || []).filter((p) => p.fase === ko[ko.length - 1].nombre), m = ps[ps.length - 1]; if (!m) return [];
  return relatoFinal(m, m.a, m.b, m.penaltis, T.campeon, true);
}
// Ranking de selecciones: puntos por lo ganado en la partida (el Mundial vale el doble que un torneo continental).
function rankingSelecciones(V) {
  const pts = new Map(), suma = (p, v) => { if (p) pts.set(p, (pts.get(p) || 0) + v); };
  temporadas().filter((T) => cerradaV(T) && T.anio <= V.anio).forEach((T) => torneosSelecciones(T).forEach(({ id, T: X }) => {
    const k = id === 'mundial' ? 2 : 1; suma(X.campeon, 10 * k); suma(X.subcampeon, 6 * k);
    try { const fin = new Set([X.campeon, X.subcampeon]); (X.partidos || []).filter((m) => /semi/i.test(m.fase || m.ronda || '')).forEach((m) => [m.a || m.local, m.b || m.visita].forEach((e) => { if (e && !fin.has(e)) suma(e, 3 * k); })); } catch (e) { /* sin semifinales legibles */ }
  }));
  return [...pts.entries()].map(([pais, p]) => ({ pais, pts: p })).sort((a, b) => b.pts - a.pts);
}
// ---------- Dinastías: las épocas con nombre propio ----------
// Un club que gana tres ligas o Copas de Europa en pocos años (sin dos temporadas seguidas en blanco) hace época.
function dinastias(ts) {
  const cerr = ts.filter(cerradaV).sort((a, b) => a.anio - b.anio), porClub = new Map();
  cerr.forEach((V) => {
    const gana = new Map(), suma = (c, t) => { if (c) gana.set(c, (gana.get(c) || []).concat(t)); };
    paisesDe(V).forEach((p) => suma(campeonDe(V, p).campeon, 'liga'));
    if (V.europa) suma(V.europa, 'europa');
    gana.forEach((tit, c) => porClub.set(c, (porClub.get(c) || []).concat({ V, tit })));
  });
  const eras = [];
  porClub.forEach((xs, club) => {
    let run = [];
    const cierra = () => {
      const n = run.reduce((t, x) => t + x.tit.length, 0), eu = run.filter((x) => x.tit.includes('europa')).length;
      if (run.length && (n >= 4 || eu >= 3)) {
        const desde = run[0].V, hasta = run[run.length - 1].V, dentro = cerr.filter((V) => V.anio >= desde.anio && V.anio <= hasta.anio);
        const dts = new Map(); dentro.forEach((V) => { const o = (V.objetivos || []).find((x) => x.club === club); if (o && o.entrenador) dts.set(o.entrenador, (dts.get(o.entrenador) || 0) + 1); });
        const dt = [...dts.entries()].sort((a, b) => b[1] - a[1])[0];
        const js = new Map(); dentro.forEach((V) => V.G.filter((g) => g.club === club && g.pj >= 15 && g.j && !g.j.relleno).forEach((g) => { const k = js.get(g.nombre) || { n: g.nombre, t: 0, nota: 0, g: 0 }; k.t++; k.nota += g.notaTemp; k.g += g.g; js.set(g.nombre, k); }));
        const figuras = [...js.values()].filter((k) => k.t >= Math.max(1, Math.ceil(dentro.length / 2))).sort((a, b) => b.nota / b.t - a.nota / a.t).slice(0, 5);
        const ultima = cerr[cerr.length - 1];
        const actual = ((ultima.objetivos || []).find((o) => o.club === club) || {}).entrenador;
        const nombre = dt && dt[1] >= dentro.length / 2 && (hasta.anio < cerr[cerr.length - 1].anio - 1 || dt[0] === actual) ? `El ${club} de ${sinApodo(dt[0])}` : figuras[0] ? `El ${club} de ${corto(figuras[0].n)}` : `La era del ${club}`;
        eras.push({ club, nombre, desde: desde.temporada, hasta: hasta.temporada, anioHasta: hasta.anio, anioDesde: desde.anio, ligas: run.filter((x) => x.tit.includes('liga')).length, europas: eu, titulos: n, figuras, viva: hasta.anio >= cerr[cerr.length - 1].anio - 1, tercero: run.length >= 2 ? (() => { let k = 0; for (const x of run) { k += x.tit.length; if (k >= 4) return x.V.anio; } return run[run.length - 1].V.anio; })() : hasta.anio });
      }
      run = [];
    };
    xs.forEach((x) => { if (run.length && x.V.anio - run[run.length - 1].V.anio > 2) cierra(); run.push(x); });
    cierra();
  });
  return eras.sort((a, b) => b.titulos - a.titulos || a.anioDesde - b.anioDesde);
}
function dinastiasHtml(ts) {
  try {
    const es = dinastias(ts).slice(0, 8); if (!es.length) return '';
    return `<div class="caja"><span class="rotulo">Dinastías de la partida</span>${es.map((e) => `<div class="resultado"><span><span><button type="button" class="nombre" data-c="${esc(e.club)}">${esc(e.nombre)}</button><small>${esc(e.desde)} a ${esc(e.hasta)}${e.viva ? ' · sigue viva' : ''}</small><small>${e.figuras.map((f) => esc(corto(f.n))).join(', ')}</small></span></span><span>${e.ligas ? `${e.ligas} liga${e.ligas > 1 ? 's' : ''}` : ''}${e.ligas && e.europas ? ' · ' : ''}${e.europas ? `${e.europas} 🏆` : ''}</span></div>`).join('')}</div>`;
  } catch (e) { return ''; }
}
// ---------- Partidos de leyenda: las finales y noches que se recuerdan ----------
function partidosLeyenda(ts) {
  try {
    const xs = [];
    ts.filter(cerradaV).forEach((V) => {
      const copas = [[V.R.EU, nombreEuropa(V), 6]].concat(OTRAS_COPAS.map(([id]) => [otraCopa(V, id), (otraCopa(V, id) || {}).nombre, 3]), paisesDe(V).map((p) => [copaDe(V, p), (copaDe(V, p) || {}).nombre, 1]));
      copas.forEach(([C, nombre, peso]) => {
        if (!C || !C.rondas) return;
        C.rondas.slice(-3).forEach((ro, i, arr) => ro.cruces.forEach((c) => (c.partidos || []).forEach((m, k) => {
          const final = i === arr.length - 1, goles = m.ga + m.gb, ida = c.partidos[0], difIda = c.ganador && ida ? (ida.local === c.ganador ? ida.ga - ida.gb : ida.gb - ida.ga) : 0;
          const remonta = k > 0 && difIda <= -2 && k === c.partidos.length - 1;
          const nota = goles * 1.7 + (Math.abs(m.ga - m.gb) <= 1 ? 2 : 0) + (m.prorroga ? 2 : 0) + (c.penaltis && k === c.partidos.length - 1 ? 3 : 0) + (final ? 2 + peso : peso / 2) + (remonta ? 7 : 0) + (m.derbi ? 2 : 0);
          xs.push({ m, V, nota, txt: `${nombre} · ${ro.nombre}${remonta ? ' · remontada' : ''}${c.penaltis && k === c.partidos.length - 1 ? ' · penaltis' : m.prorroga ? ' · prórroga' : ''}`, comp: nombre });
        })));
      });
    });
    const top = xs.sort((a, b) => b.nota - a.nota).slice(0, 10); if (!top.length) return '';
    return `<div class="caja"><span class="rotulo">Partidos de leyenda</span>${top.map((x) => `<button type="button" class="resultado fila-btn" data-partido="${regP(x.m, x.comp)}"><span><span>${selloDerbi(x.m)}${esc(x.m.local)} <b>${x.m.ga}-${x.m.gb}</b> ${esc(x.m.visita)}<small>${esc(x.V.temporada)} · ${esc(x.txt)}</small></span></span><span>›</span></button>`).join('')}</div>`;
  } catch (e) { return ''; }
}
function lineasTablaInforme(tabla) {
  return tabla.map((t, i) => {
    const base = `${i + 1}. ${t.nombre || t.equipo} | ${t.pj} | ${t.g} | ${t.e} | ${t.p} | ${t.gf} | ${t.gc} | ${t.pts}`;
    const extra = [t.dibujo, t.entrenador && sinApodo(t.entrenador)].filter(Boolean);
    return base + (extra.length ? ' | ' + extra.join(' · ') : '');
  });
}

function cuadroInforme(C) {
  const lineas = [];
  if (C.campeon) lineas.push(`Campeón: ${C.campeon}`);
  for (const ronda of C.rondas || []) {
    lineas.push(ronda.nombre);
    for (const g of ronda.grupos || []) lineas.push(g.nombre, ...lineasTablaInforme(g.tabla));
    for (const c of ronda.cruces || []) {
      if (!c.b) {
        lineas.push(`  ${c.a}: ${c.sinRival || 'pasa sin jugar'}`);
        continue;
      }
      const marcadores = (c.partidos || []).map((m) => {
        const nombre = m.prorroga ? 'Solo prórroga: ' : m.desempate ? 'Desempate: ' : '';
        return `${nombre}${m.local} ${m.ga}–${m.gb} ${m.visita}`;
      });
      const extras = [c.penaltis && `tanda ${c.penaltis}`, c.golesFuera && 'goles fuera de casa', c.ganador && `gana ${c.ganador}`].filter(Boolean);
      if (marcadores.length || extras.length) lineas.push(`  ${c.grupo ? c.grupo + ' · ' : ''}${marcadores.concat(extras).join(' · ')}`);
    }
  }
  return lineas;
}

function informeSelecciones(V) {
  const lineas = [];
  for (const { T } of torneosSelecciones(V)) {
    lineas.push('', tituloSeleccion(T) + (T.sede ? ' · ' + T.sede : ''), `Campeón: ${T.campeon}`);
    for (const F of T.fases || []) {
      lineas.push(F.nombre);
      for (const g of F.grupos || []) lineas.push(g.nombre, ...lineasTablaInforme(g.tabla));
      for (const p of (T.partidos || []).filter((p) => p.fase === F.nombre)) {
        const tanda = Array.isArray(p.penaltis) ? p.penaltis.slice(0, 2).join('–') : p.penaltis;
        const extra = [p.ronda, p.prorroga && 'tras prórroga', tanda && `tanda ${tanda}`, p.sorteo && 'por sorteo'].filter(Boolean);
        lineas.push(`  ${p.a} ${p.ga}–${p.gb} ${p.b}${extra.length ? ' · ' + extra.join(' · ') : ''}`);
      }
    }
    const goleadores = (T.premios || {}).goleadores || [];
    if (goleadores.length) lineas.push('Goleadores', ...goleadores.map((x) => `  ${x.n} (${x.eq}): ${x.g} G en ${x.pj} PJ`));
    const listas = Object.entries(T.convocados || {});
    if (!listas.length) continue;
    lineas.push('Convocatorias · ° = jugador de fuera de las ligas simuladas');
    for (const [pais, jugadores] of listas) {
      const tecnico = (T.seleccionadores || {})[pais];
      lineas.push(`  ${pais}${tecnico ? ' · ' + sinApodo(tecnico) : ''}: ${jugadores.map(([nombre, pos, niv, simulado]) =>
        `${nombre}${simulado ? '' : '°'} (${pos}, nivel ${niv})`).join(' · ')}`);
    }
  }
  return lineas;
}

function informeAmpliado(V, pm) {
  const R = V.R;
  const out = ['','══════════ INFORME DETALLADO ══════════'];
  const sec = (titulo, lineas) => { if (lineas.length) out.push('', titulo, ...lineas); };
  sec('ASÍ SE DECIDIERON LAS LIGAS', desenlacesDeLiga(V).flatMap((d) => [
    `${d.pais} · ${d.nombre} | ${d.campeon.nombre} ${d.campeon.pts} pts · ${d.segundo.nombre} ${d.segundo.pts} pts${d.jornadaTitulo ? ' · primer puesto asegurado en J' + d.jornadaTitulo : ''}`,
    ...(d.giros || []).map((g) => `  ${g.minuto}′ · ${g.lider} primero en la tabla provisional. Goles de ${lista(g.autores)}.`)
  ]));
  const paises = paisesDe(V);
  const tabla = '# Club | PJ | G | E | P | GF | GC | Pts | dibujo y técnico si constan';
  for (const pais of paises) {
    const competiciones = ligasDe(V, pais).filter((l) => l.T?.tabla?.length);
    const lineas = [];
    const camp = campeonDe(V, pais);
    if (camp.campeon) lineas.push(`Campeón nacional: ${camp.campeon}${camp.sub ? ' · Subcampeón: ' + camp.sub : ''}`);
    for (const L of competiciones) {
      lineas.push('', L.grupo + (L.nivel > 1 ? ` · Nivel ${L.nivel}` : ''), tabla, ...lineasTablaInforme(L.T.tabla));
    }
    sec(`CLASIFICACIONES · ${pais.toUpperCase()}`, lineas);
    for (const L of competiciones.filter((l) => l.nivel === 1)) {
      const saldos = cuartoDeHora(L.T.resultados.flat(), reglasDe(V, pais).puntosVictoria || 2);
      sec(`PUNTOS GANADOS O PERDIDOS DESPUÉS DEL MINUTO 75 · ${L.grupo.toUpperCase()}`,
        saldos.map(([club, saldo]) => `${club} | ${saldo > 0 ? '+' : ''}${saldo} pts`));
    }
  }
  const copas = new Set([R.EU, R.LIB, R.UEFA, R.RECOPA, R.SUPER, R.INTER, ...supercopasDe(V),
    ...paises.map((p) => copaDe(V, p)), ...(R.otros || []).map((o) => o.F), ...(R.promos || []).map((p) => p.C)].filter(Boolean));
  if (copas.size) {
    out.push('', 'RESULTADOS DE COPA Y PROMOCIÓN', 'Tablas: # Equipo | PJ | G | E | P | GF | GC | Pts');
    for (const C of copas) out.push('', C.nombre, ...cuadroInforme(C));
  }
  const selecciones = informeSelecciones(V);
  if (selecciones.length) out.push('', 'TORNEOS DE SELECCIONES', 'Tablas: # Equipo | PJ | G | E | P | GF | GC | Pts', ...selecciones);

  sec('LAS GRANDES REMONTADAS DEL AÑO', remontadasDelAnio(V).map(({ m, club, margen, gol, comp }) =>
    `${comp} · ${m.local} ${m.ga}–${m.gb} ${m.visita} · ${club} remontó ${margen} ${margen === 1 ? 'gol' : 'goles'}. Gol de la victoria: ${gol.quien}, ${gol.min}′.`));
  sec('QUIÉN SE QUEDÓ CON EL PUESTO', relevosMercado(V).map((d) => `${d.club} · ${relevoMercadoTexto(d)}`));
  sec('BANQUILLOS Y RELEVOS EN LA PORTERÍA', historiasVestuario(V).map((d) => `${d.club} · ${d.titulo}. ${d.texto}`));
  const figura = (x) => `${x.nombre} (${x.club}) | ${x.pos} | ${x.pj} PJ | ${x.min ?? '—'} min | ${x.g} G | ${x.a} A | ${x.notaTemp.toFixed(2)} nota`;
  const G = figurasDe(V);
  for (const pais of paises) {
    const xs = G.filter((x) => x.eq.pais === pais && x.pj >= 10);
    if (!xs.length) continue;
    const porNota = xs.slice().sort((a, b) => b.notaTemp - a.notaTemp).slice(0, 10);
    const porGoles = xs.filter((x) => x.g > 0).sort((a, b) => b.g - a.g || a.pj - b.pj).slice(0, 10);
    const porAsistencias = xs.filter((x) => x.a > 0).sort((a, b) => b.a - a.a || a.pj - b.pj).slice(0, 5);
    sec(`FIGURAS · ${pais.toUpperCase()} · TODAS LAS COMPETICIONES`, [
      'Mejores notas', ...porNota.map(figura), 'Goles', ...porGoles.map(figura), 'Asistencias', ...porAsistencias.map(figura)
    ]);
  }
  sec(`VOTACIÓN DETALLADA · ${pm.nombreMejor.toUpperCase()}`, (pm.nominados || []).map((x, i) =>
    `${i + 1}. ${x.nombre} (${x.club}) · ${x.puntos} pts · ${x.primeros} primeros puestos · ${x.votantes} papeletas · rendimiento ${x.individual.toFixed(2)} · títulos ${x.colectivo.toFixed(2)} · nivel ${x.clase.toFixed(2)}`));

  sec('ASCENSOS Y DESCENSOS · TODOS LOS MOVIMIENTOS', (V.movimientos || []).map((x) => {
    const tipo = x.sube || x.a === 'Primera' || x.de ? 'Ascenso' : 'Descenso';
    return `${x.pais || 'España'} · ${x.club} · ${tipo}${x.de ? ' desde ' + x.de : ''} → ${x.a}`;
  }));
  const finanzas = (V.finanzas || []).slice().sort((a, b) => (a.pais || '').localeCompare(b.pais || '', 'es') || a.club.localeCompare(b.club, 'es'));
  const euros = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const dinero = (v) => Number.isFinite(v) ? euros.format(Math.round(v * 1e6)) : '—';
  if (finanzas.length) sec('CUENTAS DE TODOS LOS CLUBES REGISTRADOS', [
    'País | Club | Ingresos | Premios | Aporte del dueño | Nómina | Gastos | Compras | Ventas | Caja | Reserva | TV | Ingreso continental | Gasto continental | Obras',
    ...finanzas.map((f) => [f.pais, f.club, f.ingresos, f.premios, f.dueno, f.sueldos, f.gastos, f.compras, f.ventas, f.caja, f.reserva, f.tv, f.continental, f.gastoContinental, f.obras]
      .map((v, i) => i < 2 ? v || '—' : dinero(v)).join(' | '))
  ]);
  sec('REGISTRO COMPLETO DEL MERCADO', (V.mercado || []).map((x) => {
    const nota = [x.edad && x.edad + ' años', Number.isFinite(x.niv) && 'nivel ' + nivel(x.niv),
      Number.isFinite(x.precio) && (x.precio ? dinero(x.precio) : 'gratis'), x.hasta && 'hasta ' + x.hasta, x.motivo].filter(Boolean);
    const ruta = x.de && x.de !== x.a ? `${x.de} → ${x.a || 'sin club'}` : x.a || x.de || '—';
    return `${x.tipo} · ${x.jugador}${esFicticio(x.jugador) ? '*' : ''} · ${ruta}${nota.length ? ' · ' + nota.join(' · ') : ''}`;
  }));
  sec('TODOS LOS CAMBIOS DE BANQUILLO', (V.banquillos || []).map((x) =>
    [x.club, x.sale && 'sale ' + x.sale, x.entra && 'llega ' + x.entra, x.de && 'desde ' + x.de, x.motivo].filter(Boolean).join(' · ')));
  sec('TODAS LAS RETIRADAS REGISTRADAS', (V.retiros || []).filter((x) => x.j && !x.j.relleno).map((x) =>
    `${x.j.n} · ${x.edad} años · ${x.club}`));
  sec('PROMESAS DE MINUTOS · DETALLE', promesasDe(V).map((x) => `${x.rot}: ${x.tit}. ${x.txt}`));
  sec('RELACIONES CON LOS TÉCNICOS · DETALLE', confianzaDe(V).map((x) => `${x.rot}: ${x.tit}. ${x.txt}`));
  sec('DINÁMICA DE LA TEMPORADA · DETALLE', dinamicaDe(V).map((x) => `${x.tema} · ${x.titulo}. ${x.texto}`));
  return out;
}

function textoResumen(V, ampliado = false) {
  const pm = premiosMundo(V), out = [`⚽ UNIVERSO DEL FÚTBOL · TEMPORADA ${V.temporada}`];
  if (ampliado) out.push('Informe de la partida · resultados simulados', Number.isFinite(V.semilla) ? `Referencia de temporada: ${V.semilla}` : '');
  const sec = (t) => out.push('', t), intento = (f) => { try { f(); } catch (e) { /* una parte que falle no rompe el resumen */ } };
  const final = (C) => { const f = C && C.rondas && C.rondas[C.rondas.length - 1].cruces[0]; if (!f || !f.b) return ''; const otro = f.a === C.campeon ? f.b : f.a; return ` (final contra ${otro})`; };
  // La portada del año: el titular y los protagonistas.
  intento(() => {
    const d = portadaDatos(V); sec('📰 LA PORTADA');
    out.push(`• Titular: ${d.titular}`);
    if (d.crack) out.push(`• El crack del año: ${d.crack.nombre} (${d.crack.club}), ${d.crack.g} goles`);
    if (d.sorpresa) out.push(`• La sorpresa: ${d.sorpresa.club}, ${d.sorpresa.puesto}.º cuando se esperaba ${d.sorpresa.esperado}.º`);
    if (d.fracaso) out.push(`• Por debajo del objetivo: ${d.fracaso.club}, ${d.fracaso.puesto}.º cuando se esperaba ${d.fracaso.esperado}.º`);
    if (d.momento) out.push(`• El momento: ${d.momento.tit}`);
  });
  // Copas internacionales de clubes.
  intento(() => {
    sec('🏆 COPAS INTERNACIONALES');
    if (V.europa) out.push(`• ${nombreEuropa(V)}: ${V.europa}${final(V.R.EU)}`);
    intento(() => { const rl = relatoEuropa(V); if (rl.length) out.push(`   La final, contada: ${rl.join(' ')}`); });
    intento(() => { const ro = V.R.EU.rondas, fin = ro[ro.length - 1].cruces[0], sf = ro[ro.length - 2].cruces.flatMap((x) => [x.a, x.b]).filter((x) => x && x !== fin.a && x !== fin.b); if (sf.length) out.push(`   Cayeron en semifinales: ${sf.join(' y ')}`); });
    intento(() => { const ro = V.R.EU.rondas; if (ro.length < 3) return; const sm = new Set(ro[ro.length - 2].cruces.flatMap((x) => [x.a, x.b])), cu = ro[ro.length - 3].cruces.flatMap((x) => [x.a, x.b]).filter((x) => x && !sm.has(x)); if (cu.length && cu.length <= 4) out.push(`   Cayeron en cuartos: ${cu.join(', ')}`); });
    intento(() => {
      const g = new Map();
      V.R.EU.rondas.forEach((ro) => ro.cruces.forEach((c) => (c.partidos || []).forEach((m) => (m.eventos || []).forEach((e) => { if ((e.tipo !== 'gol' && e.tipo !== 'pen') || esFicticio(e.quien)) return; const club = e.lado === 0 ? m.local : m.visita, kk = e.quien + '|' + club; g.set(kk, { n: e.quien, club, g: (g.get(kk) || { g: 0 }).g + 1 }); }))));
      const xs = [...g.values()].sort((x, y) => y.g - x.g).slice(0, 3); if (xs.length) out.push(`   Goleadores: ${xs.map((x) => `${x.n} (${x.club}), ${x.g}`).join(' · ')}`);
    });
    intento(() => { const ant = temporadas().filter((T) => cerradaV(T) && T.anio === V.anio - 1)[0]; if (!ant || !ant.europa || ant.europa === V.europa) return; const ro = V.R.EU.rondas, k = ro.map((x) => x.cruces.some((c) => c.a === ant.europa || c.b === ant.europa)).lastIndexOf(true); out.push(`   El campeón del año pasado (${ant.europa}): ${k < 0 ? 'no la jugó' : k === ro.length - 1 ? 'perdió la final' : k === ro.length - 2 ? 'cayó en semifinales' : k === ro.length - 3 ? 'cayó en cuartos' : 'cayó pronto'}`); });
    OTRAS_COPAS.forEach(([id]) => { if (campeonOtra(V, id)) out.push(`• ${otraCopa(V, id).nombre}: ${campeonOtra(V, id)}${final(otraCopa(V, id))}`); });
  });
  intento(() => { const ps = plenosDe(V); if (ps.length) { sec('👑 LO GANARON TODO'); ps.forEach((x) => out.push(`• ${x.nombre.toUpperCase()} del ${x.club}: ${x.t.join(', ')}`)); } });
  // Selecciones: Mundial, Eurocopa, Copa América.
  intento(() => {
    const ts = torneosSelecciones(V); if (!ts.length) return;
    sec('🌍 SELECCIONES');
    intento(() => { const rk = rankingSelecciones(V).slice(0, 8); if (rk.length) out.push(`• Ranking de selecciones en la partida: ${rk.map((x, i) => `${i + 1}. ${x.pais} (${x.pts})`).join(', ')}`); });
    ts.forEach(({ T }) => out.push(`• ${tituloSeleccion(T)}: ${T.campeon}${T.subcampeon ? ` (final contra ${T.subcampeon})` : ''}${T.premios && T.premios.botaOro ? ` · goleador ${T.premios.botaOro.n} (${T.premios.botaOro.g})` : ''}${T.premios && T.premios.balonOro ? ` · mejor jugador ${T.premios.balonOro.n}` : ''}`));
    ts.forEach(({ T }) => { const rl = relatoSeleccion(T); if (rl.length) out.push(`   La final (${tituloSeleccion(T)}), contada: ${rl.join(' ')}`); const mv = mundialVivo(T); if (mv.muerte) out.push(`   Grupo de la muerte: ${mv.muerte.nombre} (${mv.muerte.equipos.join(', ')})`); if (mv.cenicienta) out.push(`   La cenicienta: ${mv.cenicienta.eq}, ${mv.cenicienta.final}`); });
    const seleccionadoresMostrados = new Set();
    ts.forEach(({ T }) => { const clave = T.campeon + '|' + ((T.seleccionadores || {})[T.campeon] || '') + '|' + ((T.seleccionadorClub || {})[T.campeon] || ''); if (!seleccionadoresMostrados.has(clave) && T.seleccionadores && T.seleccionadores[T.campeon]) out.push(`   Seleccionador de ${T.campeon}: ${sinApodo(T.seleccionadores[T.campeon])}${T.seleccionadorClub && T.seleccionadorClub[T.campeon] ? ` (lo compagina con el ${T.seleccionadorClub[T.campeon]})` : ''}`); seleccionadoresMostrados.add(clave); if ((T.ausentes || []).length) out.push(`   Fuera de la lista (${T.nombre || 'Mundial'}): ${T.ausentes.slice(0, 4).map((x) => `${x[0]} (${x[1]}, nivel ${x[2]})`).join(', ')}`); });
  });
  // Liga por liga: campeón, podio, copa, goleador, portero, ascensos y descensos.
  intento(() => {
    sec('🏟️ LIGAS');
    paisesDe(V).forEach((pais) => {
      const c = campeonDe(V, pais), pr = premiosDe(V, pais), quien = c.campeon || c.campeones.map((x) => x.club).join(' y '); if (!quien) return;
      const dt = c.campeon && ((V.objetivos || []).find((o) => o.club === c.campeon && o.pais === pais) || {}).entrenador;
      out.push(`• ${pais.toUpperCase()}: campeón ${quien}${dt ? ` (entrenador: ${sinApodo(dt)})` : ''}${c.sub ? `, segundo ${c.sub}` : ''}`);
      intento(() => { const top = ligasDe(V, pais).filter((l) => l.nivel === 1); if (top.length === 1 && top[0].T) out.push(`   Tabla: ${top[0].T.tabla.slice(0, 6).map((t, i) => `${i + 1}. ${t.nombre} (${t.pts})`).join(', ')}`); });
      intento(() => { const C = copaDe(V, pais); if (C && C.campeon) out.push(`   ${C.nombre}: ${C.campeon}${final(C)}`); });
      intento(() => { const SC = supercopasDe(V).find((x) => x.pais === pais); if (SC) out.push(`   ${SC.nombre}: ${SC.campeon}${final(SC)}`); });
      if (pr.pichichi) out.push(`   Goleador: ${pr.pichichi.nombre} (${pr.pichichi.club}), ${pr.pichichi.g} goles`);
      intento(() => { const top = ligasDe(V, pais).filter((l) => l.nivel === 1); if (top.length !== 1 || !top[0].T) return; const tb = top[0].T.tabla, t = tb[0];
        out.push(`   El campeón: ${t.gf} goles a favor y ${t.gc} en contra${tb[1] ? `, ${t.pts - tb[1].pts} ${t.pts - tb[1].pts === 1 ? 'punto' : 'puntos'} sobre el segundo` : ''}${t.dibujo ? `; juega con un ${t.dibujo}` : ''}`); });
      intento(() => { const gs = figurasDe(V, pais).filter((x) => x.g > 0).sort((x, y) => y.g - x.g).slice(0, 3); if (gs.length > 1) out.push(`   Goleadores (todas las competiciones): ${gs.map((x) => `${x.nombre} (${x.club}), ${x.g}`).join(' · ')}`); });
      intento(() => { const mj = figurasDe(V, pais).filter((x) => x.pj >= 15).sort((x, y) => y.notaTemp - x.notaTemp)[0]; if (mj) out.push(`   Mejor jugador de la liga: ${mj.nombre} (${mj.club}), nota ${mj.notaTemp.toFixed(2)}`); });
      if (pr.zamora && pr.zamora.nombre) out.push(`   Mejor portero: ${pr.zamora.nombre} (${pr.zamora.club})`);
      intento(() => { const a = ascensosDe(V, pais); if (a.suben.length) out.push(`   Suben: ${a.suben.join(', ')}`); if (a.bajan.length) out.push(`   Bajan: ${a.bajan.join(', ')}`); });
    });
  });
  // Premios del mundo y once ideal.
  intento(() => {
    sec('⭐ PREMIOS');
    if (pm.ganadorMejor) out.push(`• ${pm.nombreMejor}: ${pm.ganadorMejor.nombre} (${pm.ganadorMejor.club})`);
    if (pm.abierto) out.push(`   Si hubiera estado abierto a todos: ${pm.abierto.cambia ? `lo habría ganado ${pm.abierto.podio[0].nombre} (${pm.abierto.podio[0].nacion}). ` : 'habría ganado el mismo. '}Podio: ${pm.abierto.podio.map((x, i) => `${i + 1}.º ${x.nombre} ${x.puntos}`).join(' · ')}`);
    if (pm.fueraRegla && !pm.abierto) out.push(`   Sin poder optar: ${pm.fueraRegla.nombre} (${pm.fueraRegla.club}, nota ${pm.fueraRegla.nota.toFixed(2)}) lo habría ganado, pero ${pm.fueraRegla.regla}`);
    if ((pm.podio || []).length > 1) out.push(`   Podio: ${pm.podio.map((x, i) => `${i + 1}.º ${x.nombre} (${x.club}, ${x.puntos} puntos, ${x.g} goles, ${x.a} asistencias${x.mundial && x.mundial.g ? `, ${x.mundial.g} en el Mundial` : ''}, nota ${x.nota.toFixed(2)})`).join(' · ')}`);
    if ((pm.nominados || []).length > 3) out.push(`   Los ${pm.nominados.length} nominados (puntos de 100 periodistas): ${pm.nominados.map((x, i) => `${i + 1}. ${x.nombre} (${x.club}) ${x.puntos}`).join(', ')}`);
    intento(() => { const pt = (v) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(2).replace('.', ','); if ((pm.podio || []).length) out.push('   Los puntos de la votación deciden el podio. Cada periodista valora el mérito con variación, afinidad nacional y cansancio por premios recientes. El ajuste por nivel resta por debajo de 800 (hasta −1) y suma por encima (hasta +0,20).', `   Mérito para la nominación (rendimiento + títulos + ajuste por nivel): ${pm.podio.map((x) => `${x.nombre} ${x.individual.toFixed(2).replace('.', ',')} ${pt(x.colectivo)} ${pt(x.clase)} (nivel ${x.nivel}) = ${(x.individual + x.colectivo + x.clase).toFixed(2).replace('.', ',')}`).join(' · ')}`); });
    intento(() => (pm.oficiales || []).forEach((o) => { if (o.nombre !== pm.nombreMejor && o.j) out.push(`• ${o.nombre}: ${o.j.nombre} (${o.j.club}), ${o.linea(o.j)}`); }));
    if (pm.goleador) out.push(`• Máximo goleador del mundo: ${pm.goleador.nombre} (${pm.goleador.club}), ${pm.goleador.g} goles`);
    if (pm.asistente) out.push(`• Más asistencias: ${pm.asistente.nombre} (${pm.asistente.club}), ${pm.asistente.a}`);
    if (pm.portero) out.push(`• Mejor portero: ${pm.portero.nombre} (${pm.portero.club})`);
    if (pm.revelacion) out.push(`• Revelación (21 años o menos): ${pm.revelacion.nombre} (${pm.revelacion.club})`);
    intento(() => { const t = entrenadorDelAnio(V); if (t) out.push(`• Entrenador del año: ${sinApodo(t.nombre)} (${t.club}): ${t.meritos.join(', ')}`); });
    const G = figurasDe(V), O = onceDe(G), once = ['POR', 'DEF', 'MED', 'DEL'].map((p) => O[p].map((x) => `${x.nombre} (${x.club})`));
    if (once[0].length) out.push(`• Once ideal: ${once.map((l) => l.join(', ')).join(' / ')}`);
    const top = G.filter((x) => x.pj >= 15).sort((a, b) => b.notaTemp - a.notaTemp).slice(0, 5);
    if (top.length) out.push(`• Los 5 mejores del año: ${top.map((x) => `${x.nombre} ${x.notaTemp.toFixed(2).replace('.', ',')}`).join(', ')}`);
  });
  // Los mejores del mundo por nivel (no por la nota del año): para saber dónde anda cada crack.
  intento(() => {
    const xs = figurasDe(V).map((x) => { const t = ((x.j && x.j.carrera) || []).find((c) => c.temporada === V.temporada), niv = (t && t.niv) || (x.j && x.j.niv); return niv && !x.j.relleno ? { x, niv, t: { pj: x.pj, g: x.g, a: x.a, nota: x.notaTemp } } : null; }).filter(Boolean).sort((a, b) => b.niv - a.niv).slice(0, 15);
    if (!xs.length) return;
    sec('🌟 LOS 15 MEJORES DEL MUNDO (POR NIVEL)');
    xs.forEach(({ x, niv, t }, i) => out.push(`${i + 1}. ${x.nombre} (${x.club}${x.j.nac ? `, ${V.anio + 1 - +String(x.j.nac).slice(0, 4)} años` : ''}): nivel ${nivel(niv)} · ${t.pj} partidos, ${t.g} ${t.g === 1 ? 'gol' : 'goles'}${t.a ? `, ${t.a} ${t.a === 1 ? 'asistencia' : 'asistencias'}` : ''}${t.nota ? `, nota ${Number(t.nota).toFixed(2)}` : ''}`));
  });
  // Promesas: los mejores de 21 años o menos, por nivel.
  intento(() => {
    const xs = figurasDe(V).map((x) => { const t = ((x.j && x.j.carrera) || []).find((c) => c.temporada === V.temporada), niv = (t && t.niv) || (x.j && x.j.niv), edad = x.j && x.j.nac ? V.anio + 1 - +String(x.j.nac).slice(0, 4) : 99; return niv && !x.j.relleno && edad <= 21 ? { x, niv, edad } : null; }).filter(Boolean).sort((a, b) => b.niv - a.niv).slice(0, 8);
    if (!xs.length) return;
    sec('🌱 LOS MEJORES JÓVENES (21 AÑOS O MENOS)');
    xs.forEach(({ x, niv, edad }, i) => out.push(`${i + 1}. ${x.nombre} (${x.club}, ${edad} años): nivel ${nivel(niv)} · ${x.pj} partidos, ${x.g} goles${x.notaTemp ? `, nota ${x.notaTemp.toFixed(2)}` : ''}`));
  });
  // Con qué dibujo se juega este año en las primeras divisiones.
  intento(() => {
    const m = new Map(), camp = [];
    paisesDe(V).forEach((pais) => ligasDe(V, pais).filter((l) => l.nivel === 1 && l.T).forEach((l) => l.T.tabla.forEach((t, i) => { if (!t.dibujo) return; m.set(t.dibujo, (m.get(t.dibujo) || 0) + 1); if (i === 0) camp.push(`${t.nombre} (${t.dibujo})`); })));
    const tot = [...m.values()].reduce((a, b) => a + b, 0); if (!tot) return;
    sec('🧠 TÁCTICA DEL AÑO');
    out.push(`• Dibujos más usados en primera: ${[...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([d, n]) => `${d} (${Math.round(100 * n / tot)} %)`).join(', ')}`);
    if (camp.length) out.push(`• Los campeones: ${camp.join(', ')}`);
  });
  // La nómina pertenece al cierre copiado y se conserva al pasar al año siguiente.
  intento(() => {
    const fichas = (V.finanzas || []).filter((c) => Number.isFinite(c.sueldos)).sort((a, b) => b.sueldos - a.sueldos).slice(0, 6);
    if (!fichas.length) return;
    sec('💶 NÓMINAS DE LA TEMPORADA');
    out.push(`• Las más altas: ${fichas.map((c) => `${c.club}, ${salarioTxt(c.sueldos)}`).join(' · ')}`);
  });
  // Lo acumulado en la partida: quién lleva más Copas de Europa y Balones de Oro, y las rachas de liga vivas.
  intento(() => {
    const ts = temporadas().filter((T) => cerradaV(T) && T.anio <= V.anio).sort((a, b) => a.anio - b.anio); if (ts.length < 2) return;
    const cuenta = (xs) => { const m = new Map(); xs.filter(Boolean).forEach((x) => m.set(x, (m.get(x) || 0) + 1)); return [...m.entries()].sort((a, b) => b[1] - a[1]); };
    const lineas = [];
    const eu = cuenta(ts.map((T) => T.europa)).slice(0, 6); if (eu.length) lineas.push(`• ${nombreEuropa(V)} (desde ${ts[0].temporada}): ${eu.map(([c, n]) => `${c} ${n}`).join(', ')}`);
    const bo = cuenta(ts.map((T) => { const g = premiosMundo(T).ganadorMejor; return g && g.nombre; })).slice(0, 6); if (bo.length) lineas.push(`• ${pm.nombreMejor || 'Mejor jugador'}: ${bo.map(([c, n]) => `${c} ${n}`).join(', ')}`);
    if (ts.some((T) => { const p = premiosMundo(T); return p.abierto && p.abierto.cambia; })) { const ba = cuenta(ts.map((T) => { const p = premiosMundo(T); return p.abierto ? p.abierto.podio[0].nombre : (p.ganadorMejor || {}).nombre; })).slice(0, 6); lineas.push(`• Balón de Oro abierto a todos (si hubieran podido ganarlo los de fuera): ${ba.map(([c, n]) => `${c} ${n}`).join(', ')}`); }
    const rachas = [];
    paisesDe(V).forEach((pais) => { const c = campeonDe(V, pais).campeon; if (!c) return; let n = 0; for (let i = ts.length - 1; i >= 0 && campeonDe(ts[i], pais).campeon === c; i--) n++; if (n >= 2) rachas.push(`${c} ${n} ligas seguidas`); const tot = cuenta(ts.map((T) => campeonDe(T, pais).campeon)).slice(0, 5); if (tot.length) lineas.push(`• Ligas de ${pais}: ${tot.map(([k, m]) => `${k} ${m}`).join(', ')}`); });
    if (rachas.length) lineas.unshift(`• Rachas vivas: ${rachas.join(', ')}`);
    intento(() => { const ds = dinastias(ts).filter((e) => e.viva).slice(0, 4); if (ds.length) lineas.push(`• Dinastías vivas: ${ds.map((e) => `${e.nombre} (${e.desde} a ${e.hasta}: ${e.ligas} ${e.ligas === 1 ? 'liga' : 'ligas'}${e.europas ? `, ${e.europas} ${e.europas === 1 ? 'Copa' : 'Copas'} de Europa` : ''})`).join('; ')}`); });
    intento(() => { const du = duelosDe(ts).filter((d) => d.pa && d.pb).slice(0, 3); if (du.length) lineas.push(`• Duelos de época: ${du.map((d) => `${d.a} ${d.pa}-${d.pb} ${d.b} (${d.anios} años en el podio)`).join('; ')}`); });
    intento(() => { const cg = new Map(); ts.forEach((T) => T.G.forEach((x) => { if (x.g && figuraReal(x)) cg.set(x.nombre, (cg.get(x.nombre) || 0) + x.g); })); const top = [...cg.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5); if (top.length) lineas.push(`• Goleadores de toda la partida: ${top.map(([n, g]) => `${n} ${g}`).join(', ')}`); });
    intento(() => { const fin = (T) => { const ro = T.R && T.R.EU && T.R.EU.rondas, f = ro && ro[ro.length - 1].cruces[0]; return f && f.b ? (f.a === T.europa ? f.b : f.a) : null; }; const pf = cuenta(ts.map(fin)).filter(([, n]) => n >= 2).slice(0, 4); if (pf.length) lineas.push(`• Finales de ${nombreEuropa(V)} perdidas: ${pf.map(([c, n]) => `${c} ${n}`).join(', ')}`); });
    if (lineas.length) { sec('📜 PALMARÉS DE LA PARTIDA HASTA HOY'); lineas.forEach((l) => out.push(l)); }
  });
  // Directivas: quién cumplió y quién fracasó.
  intento(() => {
    const objs = V.objetivos || []; if (!objs.length) return;
    const fr = objs.filter((o) => o.balance === 'fracaso' && (o.descenso || o.prestigio >= 700)).sort((a, b) => b.prestigio - a.prestigio).slice(0, 6);
    const hz = objs.filter((o) => (o.balanceLiga || o.balance) === 'superado').sort((a, b) => a.puesto - b.puesto).slice(0, 6);
    const tit = objs.filter((o) => o.balance === 'superado' && o.copas && o.copas.length);
    if (!fr.length && !hz.length && !tit.length) return;
    sec('📋 OBJETIVOS DE LOS CLUBES');
    if (hz.length) out.push(`• Mejor de lo esperado: ${hz.map((o) => `${o.club} (${o.puesto}.º)`).join(', ')}`);
    if (tit.length) out.push(`• Temporadas de éxito por títulos: ${tit.map((o) => `${o.club} (${o.copas.join(', ')})`).join(' · ')}`);
    if (fr.length) out.push(`• Por debajo del objetivo: ${fr.map((o) => `${o.club} (${o.puesto}.º)`).join(', ')}`);
  });
  intento(() => { const hs = historiasDe(V); if (hs.length) { sec('📖 HISTORIAS DEL AÑO'); hs.forEach((h) => out.push(`• ${h.rot.toUpperCase()}: ${h.tit}${/[?!.]$/.test(h.tit) ? '' : '.'} ${h.txt}`)); } });
  intento(() => {
    const cambios = dinamicaDe(V);
    if (!cambios.length) return;
    sec('CÓMO CAMBIA EL FÚTBOL');
    [...new Set(cambios.map((x) => x.tema))].forEach((tema) => cambios.filter((x) => x.tema === tema).slice(0, 3)
      .forEach((x) => out.push(`• ${x.titulo}. ${x.texto}`)));
  });
  // El verano: fichajes con precio, banquillos, retiros y lo que pasó con los jugadores.
  if (V.veranoHecho) {
    out.push('', `━━━━━━━━━━ ☀️ VERANO DE ${V.anio + 1}: lo que pasa al acabar la temporada ━━━━━━━━━━`);
    intento(() => {
      const todos = (V.mercado || []).filter((x) => x.tipo === 'fichaje');
      const fich = todos.sort((a, b) => b.precio - a.precio || b.niv - a.niv).slice(0, 12); if (!fich.length) return;
      sec('💰 FICHAJES DEL VERANO');
      const caroAntes = recordFichaje(temporadas(), V), caroHoy = (V.mercado || []).filter((x) => x.precio).sort((a, b) => b.precio - a.precio)[0];
      if (caroHoy && caroAntes && caroHoy.precio > caroAntes.precio) out.push(`• ¡RÉCORD DE LA PARTIDA! ${caroHoy.jugador}, ${precioTxt(caroHoy.precio)} (antes: ${caroAntes.jugador}, ${precioTxt(caroAntes.precio)})`);
      fich.forEach((x) => out.push(`• ${x.jugador} (nivel ${nivel(x.niv)}${x.edad ? `, ${x.edad} años` : ''}): ${x.de} → ${x.a}${x.precio ? ` · ${precioTxt(x.precio)}` : x.precio === 0 ? ' · gratis' : ''}${x.motivo && !/gratis/.test(x.motivo) ? ` · ${x.motivo}` : ''}`));
      if (todos.length > fich.length) out.push(`   Se muestran ${fich.length} de ${todos.length} fichajes, por importe. El balance incluye todas las operaciones.`);
      historiasMercado(V).forEach((x) => out.push(`• ${x.tit}. ${x.txt}`));
      traicionesDe(V).slice(0, 4).forEach((x) => out.push(`• ¡TRAICIÓN! ${x.jugador} (nivel ${nivel(x.niv)}) ficha por el ${x.a}${x.directa ? `, directo desde el eterno rival (${x.de})` : `, y fue jugador del ${x.traicion}`}`));
      const ren = (V.mercado || []).filter((x) => x.tipo === 'renovación').sort((a, b) => b.niv - a.niv).slice(0, 4);
      if (ren.length) out.push(`• Renuevan: ${ren.map((x) => `${x.jugador} (${x.de})`).join(', ')}`);
    });
    intento(() => {
      const fin = V.finanzas || []; if (!fin.length) return;
      sec('🏦 EL DINERO');
      const neto = (x) => x.compras - x.ventas;
      out.push(`• Compradores con mayor gasto neto: ${fin.slice().sort((a, b) => neto(b) - neto(a)).slice(0, 4).filter((x) => neto(x) > 0).map((x) => `${x.club} (compró ${eur(x.compras)}, vendió ${eur(x.ventas)})`).join(', ')}`);
      out.push(`• Vendedores con mayor ingreso neto: ${fin.slice().sort((a, b) => neto(a) - neto(b)).slice(0, 3).filter((x) => neto(x) < 0).map((x) => `${x.club} (vendió ${eur(x.ventas)}, compró ${eur(x.compras)})`).join(', ')}`);
      out.push(`• Los más ricos: ${fin.slice().sort((a, b) => b.caja - a.caja).slice(0, 4).map((x) => `${x.club} (${eur(x.caja)} en caja)`).join(', ')}`);
      const deuda = fin.filter((x) => x.caja < 0).sort((a, b) => a.caja - b.caja).slice(0, 4); if (deuda.length) out.push(`• Con deudas: ${deuda.map((x) => `${x.club} (${eur(x.caja)})`).join(', ')}`);
      const res = fin.filter((x) => x.rescate); if (res.length) out.push(`• Tuvieron que refinanciar: ${res.map((x) => x.club).join(', ')}`);
    });
    intento(() => {
      const banq = (V.banquillos || []).filter((x) => x.entra || x.sale).slice(0, 10); if (!banq.length) return;
      sec('👔 BANQUILLOS');
      banq.forEach((x) => out.push(`• ${x.club}: ${x.entra ? `llega ${x.entra}${x.leyenda ? ' (leyenda que vuelve como entrenador)' : ''}${x.de ? ` (del ${x.de})` : ''}` : ''}${x.entra && x.sale ? '; ' : ''}${x.sale ? `se va ${x.sale}${x.motivo ? ` (${x.motivo})` : ''}` : ''}`));
    });
    intento(() => {
      const niv0 = (j) => (j.inicio ? j.inicio.niv : j.niv), ret = (V.retiros || []).filter((x) => !x.j.relleno && (nivel(niv0(x.j)) >= 600 || nivel(x.j.tec || 0) >= 760 || (x.j.carrera || []).some((t) => nivel(t.niv || 0) >= 700))).sort((a, b) => niv0(b.j) - niv0(a.j)).slice(0, 8);
      if (ret.length) { sec('👋 SE RETIRAN'); out.push(`• ${ret.map((x) => `${x.j.n} (${x.edad} años, ${x.club})`).join(', ')}`); }
    });
    intento(() => {
      const nov = V.novedades || [], de = (tipo) => nov.filter((x) => x.tipo === tipo);
      const lineas = [];
      de('record').slice(0, 4).forEach((x) => lineas.push(`• Récord: ${x.titulo}. ${x.texto || ''}`));
      const joy = de('joya').sort((a, b) => b.niv - a.niv).slice(0, 4); if (joy.length) lineas.push(`• Joyas que explotan: ${joy.map((x) => `${x.jugador} (${x.edad} años, ${x.club}, nivel ${nivel(x.niv)})`).join(', ')}`);
      const les = de('lesion').filter((x) => nivel(x.niv) >= 650).sort((a, b) => b.niv - a.niv).slice(0, 4); if (les.length) lineas.push(`• Lesiones graves: ${les.map((x) => `${x.jugador} (${x.club})${x.parte ? `, ${x.recae ? 'recae de ' : ''}${x.parte}, ${x.meses} meses` : ''}, baja de ${nivel(x.niv)} a ${nivel(x.queda)}`).join('; ')}`);
      const vue = de('regreso').filter((x) => nivel(x.niv) >= 650).slice(0, 3); if (vue.length) lineas.push(`• Vuelven de su lesión como eran: ${vue.map((x) => `${x.jugador} (${x.club})`).join(', ')}`);
      const secu = de('secuela').filter((x) => nivel(x.antes) >= 650).slice(0, 3); if (secu.length) lineas.push(`• No se recuperan de su lesión: ${secu.map((x) => `${x.jugador} (${x.club}), de ${nivel(x.antes)} a ${nivel(x.niv)}`).join(', ')}`);
      (V.estadios || []).forEach((x) => lineas.push(x.cambio ? `• ESTADIO: el ${x.viejo} del ${x.club} pasa a llamarse ${x.nuevo}` : x.mudanza ? `• ESTADIO: el ${x.club} deja el ${x.viejo} y se muda al ${x.nuevo}` : `• ESTADIO NUEVO: el ${x.club} deja el ${x.viejo} y estrena el ${x.nuevo}`));
      (V.vestuario || []).filter((x) => x.gana === 'jugador' || nivel(x.niv || 0) >= 600).slice(0, 3).forEach((x) => lineas.push(`• VESTUARIO ROTO en el ${x.club}: ${x.jugador} contra ${sinApodo(x.entrenador)}; ${x.gana === 'jugador' ? 'despiden al entrenador' : (() => { const m = (V.mercado || []).find((y) => y.tipo === 'fichaje' && y.jugador === x.jugador); return m ? `el jugador se va al ${m.a}` : 'el club le busca salida, pero nadie paga lo que pide y sigue'; })()}`));
      try { (() => { const ps = promesasDe(V), pick = (t, n) => ps.filter((x) => x.tipo === t).slice(0, n); return pick('rota', 3).concat(pick('cumplida', 3), pick('huerfana', 1), pick('lesion', 1), pick('nueva', 4)); })().forEach((x) => lineas.push(`• ${x.rot.toUpperCase()}: ${artClubes(x.tit)}. ${artClubes(x.txt)}`)); } catch (e) { /* sin promesas */ }
      try { (() => { const cs = confianzaDe(V), pick = (t, n) => cs.filter((x) => x.tipo === t).slice(0, n); return pick('dimite', 2).concat(pick('rota', 3), pick('reencuentro', 2), pick('alta', 2)); })().forEach((x) => lineas.push(`• ${x.rot.toUpperCase()}: ${artClubes(x.tit)}. ${artClubes(x.txt)}`)); } catch (e) { /* sin datos */ }
      sueldosDe(V).forEach((x) => lineas.push(`• ${x.rot.toUpperCase()}: ${artClubes(x.tit)}. ${artClubes(x.txt)}`));
      (V.culebrones || []).forEach((x) => lineas.push(x.tipo === 'caido' ? `• CULEBRÓN: se cae a última hora el fichaje de ${x.jugador} (${x.de}) por el ${x.a}` : `• CULEBRÓN: ${x.jugador} elige al ${x.a}; el ${x.pierde} pujó hasta el final`));
      (V.escandalos || []).forEach((x) => lineas.push(`• ESCÁNDALO: el ${x.club}, investigado por ${x.texto}; multa de ${eur(x.multa)} y pérdida de prestigio`));
      (V.duenos || []).forEach((x) => lineas.push(`• Nuevo dueño millonario en el ${x.club}`));
      (V.presidentes || []).forEach((x) => lineas.push(`• Nuevo presidente en el ${x.club}: ${x.nombre}${Mundo.ESTILOS_PRESIDENTE[x.estilo] ? ` (${Mundo.ESTILOS_PRESIDENTE[x.estilo].split(':')[0].toLowerCase()})` : ''}`));
      const est = de('desarrollo-lento').slice(0, 3);
      if (est.length) lineas.push(`• Jóvenes sin continuidad: ${est.map((x) => `${x.jugador} (${x.porcentaje} % de los minutos en ${x.temporadas} temporadas)`).join(', ')}`);
      const retoman = de('desarrollo-reactivado').slice(0, 3);
      if (retoman.length) lineas.push(`• Retoman su desarrollo: ${retoman.map((x) => `${x.jugador} (${x.club})`).join(', ')}`);
      const fie = de('fiesta').slice(0, 3); if (fie.length) lineas.push(`• Vuelven del verano fuera de forma: ${fie.map((x) => `${x.jugador} (${x.club})`).join(', ')}`);
      const ves = de('vestuario').slice(0, 4); if (ves.length) lineas.push(`• Mal ambiente todo el año en: ${ves.map((x) => x.club).join(', ')}`);
      if (lineas.length) { sec('📰 OTRAS NOTICIAS'); lineas.forEach((l) => out.push(l)); }
    });
  }
  intento(() => { const xs = noticiasDT(V); if (xs.length) { sec('🎙️ ENTRENADORES QUE DAN QUE HABLAR'); const sinHtml = (t) => { const d = document.createElement('div'); d.innerHTML = t; return d.textContent; }; xs.forEach((x) => out.push(`• ${x.rot}: ${sinHtml(x.tit)}. ${sinHtml(x.txt)}`)); } });
  intento(() => { const ds = declaraciones(V); if (ds.length) { sec('💬 DECLARACIONES'); ds.forEach((d) => out.push(`• ${d.nombre}${d.club ? ` (${d.club})` : ''}: ${d.frase} ${d.txt}`)); } });
  // Récords vigentes de la partida.
  intento(() => {
    const caja = document.createElement('div'); caja.innerHTML = recordsPartida(temporadas().filter(cerradaV), V);
    const filas = [...caja.querySelectorAll('.resultado')].map((f) => { const s = f.querySelector('small'), t = s ? s.textContent : ''; if (s) s.remove(); return `• ${t}: ${f.querySelector('span').textContent.trim()}, ${f.querySelector('b:last-child') ? f.querySelector('b:last-child').textContent : ''}`; });
    if (filas.length) { sec('📈 RÉCORDS DE LA PARTIDA (HASTA HOY)'); filas.forEach((l) => out.push(l)); }
  });
  if (ampliado) out.push(...informeAmpliado(V, pm));
  return artClubes(out.join('\n'));
}

function exportarResumenHtml(V, archivo = []) {
  const ref = V ? cerradas.indexOf(V) : 'archivo';
  const selector = V ? '' : `<label>Temporada <select class="desplegable">${archivo.map((t) => `<option value="${t.anio}">${esc(t.temporada)}</option>`).join('')}</select></label>`;
  return `<div class="exportar-resumen" role="group" aria-label="Copiar la temporada">
    ${selector}
    <button type="button" class="copiar" data-copiar="${ref}">Copiar resumen</button>
    <button type="button" class="copiar copia-detalle" data-copiar="${ref}" data-formato="detallado">Copiar informe detallado</button>
    <small role="status"></small></div>`;
}

async function copiarResumen(btn) {
  const grupo = btn.closest('.exportar-resumen');
  const V = btn.dataset.copiar === 'archivo'
    ? temporadas().find((t) => t.veranoHecho && t.anio === Number(grupo.querySelector('select').value))
    : cerradas[Number(btn.dataset.copiar)] || S;
  if (!V || !cerradaV(V)) return;
  const ampliado = btn.dataset.formato === 'detallado';
  const texto = textoResumen(V, ampliado);
  const estado = grupo.querySelector('[role="status"]');
  estado.textContent = '';
  try {
    await navigator.clipboard.writeText(texto);
    estado.textContent = ampliado ? 'Informe detallado copiado' : 'Resumen copiado';
  } catch {
    const dialogo = $('copiaResumen'), contenido = $('textoCopiaResumen');
    $('tituloCopiaResumen').textContent = `${ampliado ? 'Informe detallado' : 'Resumen'} · ${V.temporada}`;
    contenido.value = texto;
    dialogo.showModal();
    contenido.focus();
    contenido.select();
  }
}

// ---------- Competiciones ----------
let compPais = 'España', compSel = 'Primera', compVista = 'tabla';
function pintarComp() {
  const V = VT(), paises = paisesDe(V);
  if (!paises.includes(compPais)) compPais = 'España';
  const ligas = ligasDe(V, compPais), C = copaDe(V, compPais);
  const internacionales = cerradaV(V) ? torneosSelecciones(V) : [];
  const opciones = ligas.map((l) => [l.grupo, l.grupo]).concat(C ? [['copa', C.nombre]] : [], V.R.EU ? [['europa', nombreEuropa(V)]] : [], OTRAS_COPAS.filter(([id]) => otraCopa(V, id)).map(([id]) => [id, otraCopa(V, id).nombre]), internacionales.map(({ id, T }) => [id, tituloSeleccion(T)]));
  if (!opciones.some((o) => o[0] === compSel)) compSel = opciones.length ? opciones[0][0] : '';
  const internacional = internacionales.find((t) => t.id === compSel);
  const esCopa = compSel === 'copa' || compSel === 'europa' || !!otraCopa(V, compSel) || !!internacional;
  const vistas = esCopa ? [['tabla', 'Cuadro'], ['gol', 'Goleadores']] : [['tabla', 'Tabla'], ['res', 'Partidos'], ['gol', 'Goles'], ['fig', 'Figuras'], ['datos', 'Datos'], ['radio', 'Radio']];
  if (!vistas.some((v) => v[0] === compVista)) compVista = 'tabla';
  const cab = `<div class="selectores">
      <div class="fila-sel"><h1>Competiciones</h1><span style="display:flex;gap:8px;flex-wrap:wrap">${selTemp()}<select class="desplegable" data-accion="pais" aria-label="País">${paises.map((p) => `<option${p === compPais ? ' selected' : ''}>${esc(p)}</option>`).join('')}</select></span></div>
      <div class="pildoras" role="group" aria-label="Competición">${opciones.map(([id, txt]) => `<button type="button" data-comp="${esc(id)}" aria-pressed="${id === compSel}">${esc(txt)}</button>`).join('')}</div>
      <div class="segmento" role="group" aria-label="Vista" style="grid-template-columns: repeat(${vistas.length}, minmax(0, 1fr))">${vistas.map(([id, txt]) => `<button type="button" data-vista="${id}" aria-pressed="${id === compVista}">${txt}</button>`).join('')}</div>
    </div>`;
  let cuerpo;
  if (!opciones.length) cuerpo = `<div class="vacio">Esta temporada no hay liga en ${esc(compPais)}.</div>`;
  else if (internacional) cuerpo = mundialHtml(V, compVista === 'gol', internacional.T);
  else if (esCopa) cuerpo = compVista === 'gol' ? goleadoresCopa(V) : cuadroCopa(V);
  else {
    const L = ligas.find((l) => l.grupo === compSel);
    cuerpo = compVista === 'tabla' ? tablaLiga(V, L) : compVista === 'res' ? resultadosLiga(V, L) : compVista === 'fig' ? figurasHtml(V, compPais) : compVista === 'radio' ? radioLiga(V, L) : compVista === 'datos' ? datosLiga(V, L) : goleadoresLiga(V, L);
  }
  pausarRadio();
  $('s-comp').innerHTML = cab + cuerpo;
  if (compVista === 'radio') sintonizarRadio();
}
function torneosSelecciones(V) {
  const R = V.R || {}, r = [];
  if (R.MU) r.push({ id: 'mundial', T: R.MU });
  if (R.EURO) r.push({ id: R.EURO.id, T: R.EURO });
  [].concat(R.AMERICA || []).forEach((T) => r.push({ id: T.id, T }));
  return r;
}
const tituloSeleccion = (T) => `${T.nombre || 'Mundial'} ${T.edicion || T.anio}${T.etiqueta ? ' · ' + T.etiqueta : ''}`;
function diferenciaSubcampeon(T) {
  return T.referencia && T.referencia.subcampeon !== T.subcampeon ? marcaDif('De verdad fue subcampeón ' + T.referencia.subcampeon) : '';
}
function diferenciaGoleador(T) {
  const real = T.referencia, p = T.premios.botaOro;
  if (!real || !real.goleadores || !p) return '';
  const igual = real.goleadores.some((n) => sinTildes(n) === sinTildes(p.n));
  return igual && real.goles === p.g ? '' : marcaDif(`De verdad: ${real.goleadores.join(', ')} (${real.goles} goles)`);
}

// ---------- Mundial ----------
// El Mundial se juega al acabar la temporada (cada cuatro años) con las selecciones que fueron de verdad,
// pero con los jugadores de la partida. Los que no juegan en las ligas de la partida salen de su convocatoria real.
const mundialCampeon = (T) => `${esc(T.campeon)}${T.real && T.anio < 2026 && T.real !== T.campeon ? marcaDif(`De verdad lo ganó ${T.real}`) : ''}`;
function mundialCaja(V, T = V.R && V.R.MU, id = 'mundial') {
  if (!T) return '';
  const P = T.premios, mios = T.jugadores.filter((x) => x.mio && x.g > 0).sort((a, b) => b.g - a.g).slice(0, 5);
  return `<div class="caja mundial"><span class="rotulo">${esc(tituloSeleccion(T))} · ${esc(T.sede)}</span>
    <div class="crack"><span class="estrella" aria-hidden="true">🏆</span><span><b>${mundialCampeon(T)}</b><small>${T.nombre ? 'Campeón continental' : 'Campeón del mundo'}${T.subcampeon ? ` · subcampeón ${esc(T.subcampeon)}${diferenciaSubcampeon(T)}` : ''}</small></span></div>
    ${P.botaOro ? `<div class="resultado"><span><span>${nombreJ(P.botaOro.n)}<small>Bota de Oro · ${esc(P.botaOro.eq)}</small></span></span><span>${P.botaOro.g} goles${diferenciaGoleador(T)}</span></div>` : ''}
    ${P.balonOro ? `<div class="resultado"><span><span>${nombreJ(P.balonOro.n)}<small>Mejor jugador · ${esc(P.balonOro.eq)}</small></span></span><span>${String(P.balonOro.nota).replace('.', ',')}</span></div>` : ''}
    ${T.seleccionadores && T.seleccionadores[T.campeon] ? `<div class="resultado"><span><span>${esc(sinApodo(T.seleccionadores[T.campeon]))}<small>Seleccionador campeón · ${esc(T.campeon)}${T.seleccionadorClub && T.seleccionadorClub[T.campeon] ? ` · lo compagina con el ${esc(T.seleccionadorClub[T.campeon])}` : ''}</small></span></span><span></span></div>` : ''}
    ${(() => { const mv = mundialVivo(T); return (mv.muerte ? `<div class="resultado"><span><span>☠ ${esc(mv.muerte.nombre)}<small>El grupo de la muerte: ${esc(mv.muerte.equipos.join(', '))}${mv.muerte.caen.length ? ` · se quedó fuera ${esc(mv.muerte.caen.join(' y '))}` : ''}</small></span></span><span></span></div>` : '') + (mv.cenicienta ? `<div class="resultado"><span><span>✨ ${esc(mv.cenicienta.eq)}<small>La cenicienta: ${mv.cenicienta.final}, con la plantilla n.º ${mv.cenicienta.puesto} de ${mv.cenicienta.de}${mv.cenicienta.parcial ? ' con nivel registrado' : ''}</small></span></span><span></span></div>` : ''); })()}
    ${relatoHtml('La final contada', relatoSeleccion(T))}
    ${(T.ausentes || []).length ? `<p class="nota-pie">Se quedaron fuera de la lista: ${T.ausentes.slice(0, 4).map((x) => `${esc(x[0])} (${esc(x[1])}, nivel ${x[2]})`).join(', ')}.</p>` : ''}
    ${mios.length ? `<p class="nota-pie">De tus ligas: ${mios.map((x) => `${esc(x.n)} (${x.g})`).join(', ')}.</p>` : ''}
    <button type="button" class="nombre" data-ir-seleccion="${esc(id)}">Ver ${esc(tituloSeleccion(T))}</button></div>`;
}
function mundialHtml(V, goles, T = V.R.MU) {
  if (goles) return `<div class="caja"><span class="rotulo">Goleadores · ${esc(tituloSeleccion(T))}</span>${T.premios.goleadores.map((x, i) => `<div class="goleador"><span class="n">${i + 1}</span><span class="quien">${nombreJ(x.n)}<small>${esc(x.eq)} · ${x.pj} partidos</small></span><b>${x.g}${i === 0 ? diferenciaGoleador(T) : ''}</b></div>`).join('')}</div>`;
  const marcador = (p) => `${p.ga}-${p.gb}${p.prorroga ? ' (pró.)' : ''}${p.sorteo ? ' · sorteo' : ''}${p.ronda === 'Ida' || p.ronda === 'Vuelta' || p.ronda === 'Desempate' ? ' · ' + p.ronda : ''}${p.penaltis ? ` · pen. ${Array.isArray(p.penaltis) ? p.penaltis.slice(0, 2).join('-') : p.penaltis}` : ''}`;
  const fases = [...T.fases].reverse().map((F) => {
    if (F.tipo === 'grupos') return `<div class="ronda"><h3>${esc(F.nombre)}</h3>${F.grupos.map((g) => `<div class="grupo"><h4>${esc(g.nombre)}</h4><table class="tabla mini"><thead><tr><th></th><th>Selección</th><th>PJ</th><th>G</th><th>E</th><th>P</th><th>GF</th><th>GC</th><th>Pts</th></tr></thead><tbody>${g.tabla.map((t, i) => `<tr><td>${i + 1}</td><td>${esc(t.equipo)}</td><td>${t.pj}</td><td>${t.g}</td><td>${t.e}</td><td>${t.p}</td><td>${t.gf}</td><td>${t.gc}</td><td><b>${t.pts}</b></td></tr>`).join('')}</tbody></table><details class="convocatoria"><summary>Ver partidos</summary>${T.partidos.filter((p) => p.fase === F.nombre && (p.ronda === g.nombre || p.ronda.startsWith(g.nombre + ' ('))).map((p) => `<div class="cruce"><span>${esc(p.a)} – ${esc(p.b)}</span><span>${marcador(p)}</span></div>`).join('')}</details></div>`).join('')}</div>`;
    const ps = T.partidos.filter((p) => p.fase === F.nombre);
    return `<div class="ronda"><h3>${esc(F.nombre)}</h3>${ps.map((p) => { const c = (F.cruces || []).find((x) => (x.a === p.a && x.b === p.b) || (x.a === p.b && x.b === p.a)) || {}; return `<div class="cruce"><span><span class="${c.ganador === p.a ? 'gana' : ''}">${esc(p.a)}</span> – <span class="${c.ganador === p.b ? 'gana' : ''}">${esc(p.b)}</span></span><span>${marcador(p)}</span></div>`; }).join('')}</div>`;
  }).join('');
  const conv = Object.entries(T.convocados || {}).filter(([, v]) => v.some((x) => x[3])).sort((a, b) => b[1].filter((x) => x[3]).length - a[1].filter((x) => x[3]).length).slice(0, 8)
    .map(([pais, v]) => `<details class="convocatoria"><summary>${esc(pais)} <small>${v.filter((x) => x[3]).length} de tus ligas</small></summary><p>${v.map((x) => `${esc(x[0])}${x[3] ? '' : '°'} <small>${POS[x[1]] ? POS[x[1]].slice(0, 3) : x[1]} ${x[2]}</small>`).join(' · ')}</p></details>`).join('');
  return `<div class="caja mundial"><span class="rotulo">${esc(tituloSeleccion(T))} · ${esc(T.sede)}</span><div class="crack"><span class="estrella" aria-hidden="true">🏆</span><span><b>${mundialCampeon(T)}</b><small>${T.nombre ? 'Campeón continental' : 'Campeón del mundo'}${T.subcampeon ? ` · subcampeón ${esc(T.subcampeon)}${diferenciaSubcampeon(T)}` : ''}</small></span></div></div>`
    + fases + (conv ? `<div class="caja"><span class="rotulo">Convocatorias</span>${conv}<p class="nota-pie">° = ${T.nombre ? 'jugador real de una liga no simulada' : 'jugador de la convocatoria real, porque juega en una liga que no está en la partida'}.</p></div>` : '');
}
function mundialesHistoria() {
  const ms = temporadas().filter((V) => cerradaV(V)).flatMap((V) => torneosSelecciones(V).map((t) => Object.assign({ V }, t)));
  return ['Mundial', 'Eurocopa', 'Copa América'].map((nombre) => {
    const ts = ms.filter(({ T }) => (T.nombre || 'Mundial') === nombre).reverse();
    if (!ts.length) return '';
    return `<div class="caja"><span class="rotulo">${nombre === 'Mundial' ? 'Mundiales' : nombre === 'Eurocopa' ? 'Eurocopas' : 'Copas América'}</span>${ts.map(({ V, T, id }) => `<div class="resultado"><span><span><b>${mundialCampeon(T)}</b><small>${esc(tituloSeleccion(T))} · ${esc(T.sede)}${T.subcampeon ? ' · subcampeón ' + esc(T.subcampeon) + diferenciaSubcampeon(T) : ''}</small>${T.premios.botaOro ? `<small>Goleador: ${nombreJ(T.premios.botaOro.n)} (${T.premios.botaOro.g})${diferenciaGoleador(T)}</small>` : ''}<button type="button" class="nombre" data-ir-seleccion="${esc(id)}" data-temporada-torneo="${temporadas().indexOf(V)}">Ver torneo</button></span></span></div>`).join('')}</div>`;
  }).join('');
}
// Tabla solo con los partidos en casa ('l') o fuera ('v').
function tablaLado(T, n, pv, lado) {
  const t = {};
  T.tabla.forEach((x) => (t[x.nombre] = { nombre: x.nombre, pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0, pts: 0, racha: [] }));
  T.resultados.slice(0, n).flat().forEach((m) => {
    const yo = lado === 'l' ? t[m.local] : t[m.visita], gf = lado === 'l' ? m.ga : m.gb, gc = lado === 'l' ? m.gb : m.ga;
    yo.pj++; yo.gf += gf; yo.gc += gc;
    if (gf > gc) { yo.g++; yo.pts += pv; yo.racha.push('G'); } else if (gf < gc) { yo.p++; yo.racha.push('P'); } else { yo.e++; yo.pts++; yo.racha.push('E'); }
  });
  return Object.values(t).sort((x, y) => y.pts - x.pts || (y.gf - y.gc) - (x.gf - x.gc) || y.gf - x.gf || x.nombre.localeCompare(y.nombre, 'es'));
}
const formaHtml = (racha) => `<span class="forma" aria-label="Últimos partidos: ${racha.slice(-5).join(' ')}">${racha.slice(-5).map((r) => `<i class="${r}">${r}</i>`).join('')}</span>`;
let ladoTabla = 't';
function tablaLiga(V, L) {
  const T = L.T, n = vistasDe(T, V), pv0 = reglasDe(V, compPais).puntosVictoria || 2, final = n === T.resultados.length;
  const filas = ladoTabla === 't' ? tablaHasta(T, n, pv0) : tablaLado(T, n, pv0, ladoTabla);
  const movs = V.veranoHecho ? V.movimientos || [] : [];
  const anioReal = V.anio;
  const filasHtml = filas.map((t, i) => {
    const real = puestoReal(compPais, anioReal, t.nombre);
    // Solo se marca lo que llama la atención: el campeón que no fue, o un puesto muy lejos del real.
    const dif = final && real && ((real === 1) !== (i === 0) || Math.abs(real - (i + 1)) >= 5) ? marcaDif(`Puesto real: ${real}.º`) : '';
    const m = movs.find((x) => x.club === t.nombre && (compPais === 'España' ? !x.pais : x.pais === compPais));
    const cls = final && i === 0 && L.nivel === 1 ? 'camp' : m && (m.a === 'Segunda' || m.a === 'Tercera' || (m.pais && !m.sube)) && !m.de ? 'baja' : '';
    return `<tr class="${ladoTabla === 't' ? cls : ''}"><td>${i + 1}</td><td>${botonClub(t.nombre)}${ladoTabla === 't' ? dif : ''}</td><td>${t.pj}</td><td class="extra">${t.g}</td><td class="extra">${t.e}</td><td class="extra">${t.p}</td><td>${t.gf - t.gc > 0 ? '+' : ''}${t.gf - t.gc}</td><td class="pts">${t.pts}</td><td class="col-forma">${formaHtml(t.racha)}</td></tr>`;
  }).join('');
  const rg = reglasDe(V, compPais);
  const lados = `<div class="pildoras chicas" role="group" aria-label="Partidos">${[['t', 'Total'], ['l', 'En casa'], ['v', 'Fuera']].map(([id, tx]) => `<button type="button" data-lado="${id}" aria-pressed="${id === ladoTabla}">${tx}</button>`).join('')}</div>`;
  const queda = T.resultados.length - n, mate = !final && filas.length > 1 && ladoTabla === 't' && filas[0].pts - filas[1].pts > queda * pv0;
  return lados + (mate ? `<div class="aviso">🏆 ${esc(filas[0].nombre)} ya es campeón matemático: le quedan ${queda} ${queda === 1 ? 'jornada' : 'jornadas'} y saca ${filas[0].pts - filas[1].pts} puntos.</div>` : '') + `<div style="overflow-x:auto"><table class="tabla"><thead><tr><th style="text-align:left">#</th><th>Club</th><th>PJ</th><th class="extra">G</th><th class="extra">E</th><th class="extra">P</th><th>DG</th><th>Pts</th><th class="col-forma">Forma</th></tr></thead><tbody>${filasHtml}</tbody></table></div>
    <p class="nota-pie">${n ? `Tras la jornada ${n} de ${T.resultados.length}.` : 'Todavía no ha empezado.'} ${rg.puntosVictoria ? `${rg.puntosVictoria} puntos por victoria.` : ''} ≠ marca un puesto que no se parece al real; al tocarlo, dice el real.${M.clubes.some((c) => c.pais === compPais && c.jugadores.some((j) => j.relleno)) ? ' Los nombres con * son jugadores inventados para completar plantillas sin datos.' : ''}</p>`
    + faseFinal(V);
}
function faseFinal(V) {
  const o = compPais === 'España' ? null : otroEn(V, compPais);
  if (compPais === 'España' && compSel === 'Primera' && (V !== S || rondasVistas('promocion')) && V.R.promos.length)
    return `<div class="ronda"><h3>Promoción</h3>${V.R.promos.map((x) => `<div class="cruce"><span><span class="${x.ganador === x.primera ? 'gana' : ''}">${esc(x.primera)}</span> – <span class="${x.ganador === x.segunda ? 'gana' : ''}">${esc(x.segunda)}</span></span><span>${x.cruce.partidos.map((m) => `${m.ga}-${m.gb}`).join(' · ')}</span></div>`).join('')}</div>`;
  if (o && o.F && cerradaV(V)) return `<div class="ronda"><h3>${esc(o.F.nombre)}</h3></div>` + [...o.F.rondas].reverse().map((ro) => `<div class="ronda"><h3>${esc(ro.nombre)}</h3>${cruces(ro)}</div>`).join('');
  return '';
}
let verJ = null;
function resultadosLiga(V, L) {
  const T = L.T, nV = vistasDe(T, V);
  if (!nV) return '<div class="vacio">Todavía no ha empezado.</div>';
  const n = verJ == null ? nV : Math.max(1, Math.min(verJ, nV));
  const comp = `${L.nivel === 1 ? nombreLiga(V, compPais) : L.grupo} · jornada ${n}`;
  const prox = n === nV && nV < T.resultados.length ? `<div class="ronda"><h3>Próxima jornada (${nV + 1})</h3>${T.resultados[nV].map((m) => `<div class="cruce"><span>${esc(m.local)} – ${esc(m.visita)}</span><span>${m.derbi ? '<span class="sello">derbi</span>' : ''}</span></div>`).join('')}</div>` : '';
  return `<div class="navj"><button type="button" data-j-nav="-1" aria-label="Jornada anterior"${n <= 1 ? ' disabled' : ''}>◀</button><b>Jornada ${n}</b><button type="button" data-j-nav="1" aria-label="Jornada siguiente"${n >= nV ? ' disabled' : ''}>▶</button></div>` + partidos(T.resultados[n - 1], comp) + `<p class="nota-pie">Toca un partido para ver su hoja.</p>` + prox;
}
// El transistor vuelve a contar los goles de una jornada ya vista.
const golesRadio = (m) => (m.eventos || []).filter((e) => e.tipo === 'gol' || e.tipo === 'pen');
function marcadorRadio(m, minuto) {
  const goles = golesRadio(m);
  if (goles.some((e) => !Number.isFinite(e.min))) return null;
  const locales = goles.filter((e) => !e.lado).length;
  if (locales !== m.ga || goles.length - locales !== m.gb) return null;
  const marcador = [0, 0];
  for (const gol of goles) if (gol.min <= minuto) marcador[gol.lado ? 1 : 0]++;
  return marcador;
}

function cuartoDeHora(partidos, puntosVictoria) {
  const saldos = new Map();
  const puntos = (a, b) => a === b ? 1 : a > b ? puntosVictoria : 0;
  for (const m of partidos) {
    const parcial = marcadorRadio(m, 75);
    if (!parcial) continue;
    const [a, b] = parcial;
    saldos.set(m.local, (saldos.get(m.local) || 0) + puntos(m.ga, m.gb) - puntos(a, b));
    saldos.set(m.visita, (saldos.get(m.visita) || 0) + puntos(m.gb, m.ga) - puntos(b, a));
  }
  return [...saldos].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'));
}

function panelCuartoDeHora(partidos, pv) {
  const saldos = cuartoDeHora(partidos, pv);
  if (!saldos.length) return '';
  const extremos = saldos.filter((s) => s[1] > 0).slice(0, 3)
    .concat(saldos.filter((s) => s[1] < 0).slice(-3));
  return `<section class="balance-tardio"><h2>Los últimos quince</h2><p>Saldo de puntos al pitido final respecto al marcador del minuto 75.</p>
    ${extremos.map(([club, saldo]) => `<div>${botonClub(club)}<b>${saldo > 0 ? '+' : '−'}${Math.abs(saldo)} pts</b></div>`).join('') || '<p>Todos conservan el mismo saldo.</p>'}</section>`;
}

function radioLiga(V, L) {
  const n = vistasDe(L.T, V);
  if (!n) return '<div class="vacio">El transistor se abre al terminar la primera jornada de esta liga.</div>';
  const j = Math.min(n, verJ || n);
  const ms = L.T.resultados[j - 1];
  const maximo = Math.max(90, ...ms.flatMap((m) => golesRadio(m).map((e) => e.min)));
  const cierre = j === L.T.resultados.length && desenlacesDeLiga(V).find((d) => d.pais === compPais && d.L.grupo === L.grupo);
  return `<section class="radio-liga"><header><div><span class="rotulo">Radio de la liga · ${esc(L.grupo)} · ${esc(V.temporada)}</span><h2>El transistor</h2></div>
    <label>Jornada <select class="desplegable" data-accion="radio-jornada">${Array.from({ length: n }, (_, i) => `<option value="${i + 1}"${i + 1 === j ? ' selected' : ''}>${i + 1}</option>`).join('')}</select></label></header>
    <div class="dial"><label for="dial-minuto">Minuto <output id="radio-reloj" for="dial-minuto">0′</output></label><input type="range" id="dial-minuto" min="0" max="${maximo}" value="0">
    <button type="button" data-radio-reproducir>Reproducir</button>
    <label class="velocidad-radio">Ritmo <select id="ritmo-radio" aria-label="Velocidad de la radio"><option value="1">×1</option><option value="3">×3</option><option value="6">×6</option></select></label>
    <button type="button" data-radio-gol>Siguiente gol</button>
    ${typeof SpeechSynthesisUtterance === 'function' && window.speechSynthesis ? '<label class="voz-radio"><input type="checkbox" id="voz-radio"> Locución</label>' : ''}</div>
    ${cierre?.abierta ? `<div class="vispera-cierre vispera-radio">${opcionesLigaHtml(cierre)}</div>` : ''}
    <div id="radio-emision"></div></section>`;
}

let relojRadio = null;
function pausarRadio() {
  if ($('voz-radio')?.checked) window.speechSynthesis.cancel();
  clearInterval(relojRadio);
  relojRadio = null;
  const boton = $('dial-minuto')?.parentElement.querySelector('[data-radio-reproducir]');
  if (boton) boton.textContent = Number($('dial-minuto').value) === Number($('dial-minuto').max) ? 'Volver a escuchar' : 'Reproducir';
}

function reproducirRadio(boton) {
  const dial = $('dial-minuto');
  if (!dial) return;
  if (relojRadio) { pausarRadio(); return; }
  if (dial.value === dial.max) { dial.value = 0; sintonizarRadio(); }
  boton.textContent = 'Pausar relato';
  relojRadio = setInterval(() => {
    // Cada reproducción pertenece a una sola jornada y a una sola pantalla.
    if (dial !== $('dial-minuto') || !dial.isConnected || dial.closest('[hidden]')) { pausarRadio(); return; }
    if ($('voz-radio')?.checked && window.speechSynthesis.speaking) return;
    const proximo = Number(dial.parentElement.querySelector('[data-radio-gol]').dataset.radioGol);
    dial.value = Math.min(Number(dial.max), Number(dial.value) + Number($('ritmo-radio').value), proximo);
    sintonizarRadio();
  }, 440);
}

function sintonizarRadio() {
  const dial = $('dial-minuto');
  if (!dial) return;
  const V = VT(), L = ligasDe(V, compPais).find((l) => l.grupo === compSel);
  const j = Math.min(verJ || Infinity, vistasDe(L.T, V));
  const ms = L.T.resultados[j - 1], minuto = Number(dial.value), final = minuto === Number(dial.max);
  const parciales = ms.map((m) => {
    const goles = final ? [m.ga, m.gb] : marcadorRadio(m, minuto);
    return goles && { local: m.local, visita: m.visita, ga: goles[0], gb: goles[1] };
  });
  const pasadas = L.T.resultados.slice(0, j - 1);
  if (minuto) pasadas.push(parciales.filter(Boolean));
  const pv = reglasDe(V, compPais).puntosVictoria;
  const clasificar = (rondas) => tablaHasta({ tabla: L.T.tabla, resultados: rondas }, rondas.length, pv);
  const tabla = final && j === L.T.resultados.length ? L.T.tabla : clasificar(pasadas);
  const eventos = ms.flatMap((m) => golesRadio(m).map((e) => ({ ...e, club: e.lado ? m.visita : m.local }))).sort((a, b) => a.min - b.min);
  const proximo = eventos.find((e) => e.min > minuto);
  const salto = dial.parentElement.querySelector('[data-radio-gol]');
  salto.dataset.radioGol = proximo ? proximo.min : dial.max;
  salto.textContent = proximo ? 'Siguiente gol' : 'Pitido final';
  salto.disabled = final;
  const narrar = Boolean(relojRadio && $('voz-radio')?.checked);
  if (final || !relojRadio) pausarRadio();
  const reloj = final ? 'Final' : minuto + '′';
  $('radio-reloj').textContent = reloj;
  dial.setAttribute('aria-valuetext', final ? 'Pitido final' : 'Minuto ' + minuto);
  const vistos = eventos.filter((e) => e.min <= minuto);
  const ultimos = vistos.filter((e) => e.min === vistos.at(-1)?.min);
  if (narrar) {
    const goles = ultimos.filter((e) => e.min === minuto).map((e) => `Gol de ${e.quien} para ${e.club}.`);
    if (final) goles.push('Final de la jornada.');
    if (goles.length) {
      const voz = new SpeechSynthesisUtterance(`Minuto ${minuto}. ${goles.join(' ')}`);
      voz.lang = 'es';
      window.speechSynthesis.speak(voz);
    }
  }
  let relevo = '';
  if (minuto > 1 && ultimos.some((g) => g.min === minuto) && !parciales.includes(null)) {
    const antes = ms.map((m) => {
      const goles = marcadorRadio(m, minuto - 1);
      return goles && { local: m.local, visita: m.visita, ga: goles[0], gb: goles[1] };
    });
    if (antes.every(Boolean)) {
      const anterior = clasificar([...pasadas.slice(0, -1), antes])[0];
      if (tabla[0].nombre !== anterior.nombre) relevo = `<p class="relevo"><b>Cambio de líder.</b> ${esc(tabla[0].nombre)} adelanta a ${esc(anterior.nombre)} en la tabla.</p>`;
    }
  }
  const enGol = new Set(ultimos.filter((e) => e.min === minuto).map((e) => e.club));
  const marcadores = ms.map((m, i) => {
    const tocado = enGol.has(m.local) || enGol.has(m.visita);
    const marcador = parciales[i] ? parciales[i].ga + '–' + parciales[i].gb : 's/d';
    const texto = `<span>${esc(m.local)}</span><b>${marcador}</b><span>${esc(m.visita)}</span>`;
    return final
      ? `<button type="button" class="radio-partido radio-acta" data-partido="${regP(m, L.grupo + ' · J' + j + ' · ' + V.temporada)}">${texto}</button>`
      : `<div class="radio-partido${tocado ? ' radio-gol' : ''}">${texto}</div>`;
  }).join('');
  $('radio-emision').innerHTML = `<p class="radio-boletin" aria-live="polite">${ultimos.length ? ultimos.map((e) => `${e.min}′ · Gol de ${esc(e.quien)} (${esc(e.club)})`).join(' / ') : minuto ? 'Todavía no se ha marcado.' : 'Los equipos saltan al campo.'}</p>${relevo}
    <div class="radio-pliegos"><div><h3>En los campos</h3>${marcadores}${final ? '<p class="nota-pie">Pulsa un marcador para leer el acta.</p>' : ''}</div>
    <div><h3>${final ? 'Tabla al cierre' : minuto ? 'Tabla provisional' : 'Antes de la jornada'}</h3>${parciales.includes(null) && !final && minuto ? '<p>Faltan minutos de gol para calcular la tabla provisional.</p>' : `<ol class="radio-tabla">${tabla.map((t) => `<li><span>${esc(t.nombre)}</span><b>${t.pts} pts</b></li>`).join('')}</ol>`}</div></div>`;
}

function datosLiga(V, L) {
  const T = L.T, n = vistasDe(T, V), pv = reglasDe(V, compPais).puntosVictoria || 2;
  if (n < 2) return '<div class="vacio">Hacen falta al menos dos jornadas.</div>';
  const ms = T.resultados.slice(0, n).flat(), goles = ms.reduce((s2, m) => s2 + m.ga + m.gb, 0);
  const loc = ms.filter((m) => m.ga > m.gb).length, emp = ms.filter((m) => m.ga === m.gb).length, vis = ms.length - loc - emp;
  const goleada = ms.slice().sort((a, b) => Math.abs(b.ga - b.gb) - Math.abs(a.ga - a.gb) || (b.ga + b.gb) - (a.ga + a.gb))[0];
  const masGoles = ms.slice().sort((a, b) => (b.ga + b.gb) - (a.ga + a.gb))[0];
  const tb = tablaHasta(T, n, pv);
  const ataque = tb.slice().sort((a, b) => b.gf - a.gf)[0], defensa = tb.slice().sort((a, b) => a.gc - b.gc)[0], empates = tb.slice().sort((a, b) => b.e - a.e)[0];
  const rojas = ms.reduce((s2, m) => s2 + m.eventos.filter((e) => e.tipo === 'roja').length, 0);
  const pct = (x) => Math.round(100 * x / ms.length);
  const dato = (t, v, extra) => `<div class="dato"><small>${t}</small><b>${v}</b>${extra ? `<span>${extra}</span>` : ''}</div>`;
  // Carrera por el título: puesto de los seis primeros jornada a jornada.
  const top = tb.slice(0, 6).map((x) => x.nombre);
  const pos = top.map((c, i) => ({ nombre: c, club: true, color: colorLinea(c, i), v: [] }));
  for (let j = 1; j <= n; j++) { const t = tablaHasta(T, j, pv); pos.forEach((sr) => sr.v.push(t.findIndex((x) => x.nombre === sr.nombre) + 1)); }
  // Carrera del máximo goleador: goles acumulados de los cinco primeros.
  const gl = golesEnMarcha(V, compPais, [L.grupo]).sort((a, b) => b.g - a.g).slice(0, 5);
  const series = gl.map((x, i) => ({ nombre: x.nombre, color: ['#9E2A1F', '#1F5E9E', '#2F7A3E', '#B07A12', '#6A3D9A'][i], v: [] }));
  const acum = new Map(gl.map((x) => [x.nombre + '|' + x.club, 0]));
  for (let j = 0; j < n; j++) {
    T.resultados[j].forEach((m) => m.eventos.forEach((e) => { const kk = e.quien + '|' + (e.lado ? m.visita : m.local); if ((e.tipo === 'gol' || e.tipo === 'pen') && acum.has(kk)) acum.set(kk, acum.get(kk) + 1); }));
    gl.forEach((x, i) => series[i].v.push(acum.get(x.nombre + '|' + x.club)));
  }
  return `<div class="datos">${dato('Goles por partido', (goles / ms.length).toFixed(2).replace('.', ','), `${goles} en ${ms.length} partidos`)}
    ${dato('Gana el de casa', pct(loc) + '%', `empates ${pct(emp)}% · fuera ${pct(vis)}%`)}
    ${dato('Mayor goleada', `${goleada.ga}-${goleada.gb}`, `${esc(goleada.local)} – ${esc(goleada.visita)}`)}
    ${dato('Más goles en un partido', masGoles.ga + masGoles.gb, `${esc(masGoles.local)} ${masGoles.ga}-${masGoles.gb} ${esc(masGoles.visita)}`)}
    ${dato('Mejor ataque', ataque.gf, esc(ataque.nombre))}
    ${dato('Mejor defensa', defensa.gc, `goles en contra · ${esc(defensa.nombre)}`)}
    ${dato('Más empates', empates.e, esc(empates.nombre))}
    ${dato('Expulsiones', rojas, `una cada ${rojas ? Math.round(ms.length / rojas) : '–'} partidos`)}</div>
    ${panelCuartoDeHora(ms, pv)}
    <span class="rotulo" style="margin-top:14px">La carrera por el título · puesto jornada a jornada</span>${grafLineas(pos, tb.length, true, 'Puesto de los seis primeros en cada jornada')}
    ${series.length ? `<span class="rotulo" style="margin-top:14px">La carrera del máximo goleador · goles acumulados</span>${grafLineas(series, Math.max(1, ...series.map((x) => x.v[x.v.length - 1])), false, 'Goles acumulados de los cinco primeros')}` : ''}`;
}
function goleadoresLiga(V, L) {
  let xs;
  if (cerradaV(V)) {
    const clave = L.clave;
    xs = V.G.filter((x) => x.eq && x.eq.pais === compPais && x.por[clave] && (compPais !== 'España' || x.eq.grupo === L.grupo || L.nivel === 1)).map((x) => ({ nombre: x.nombre, club: x.club, g: x.por[clave].g, a: x.por[clave].a }));
  } else xs = golesEnMarcha(V, compPais, [L.grupo]);
  xs = xs.filter((x) => x.g > 0).sort((a, b) => b.g - a.g || b.a - a.a).slice(0, 20);
  return xs.length ? xs.map((j, i) => goleadorFila(j, i, j.g, `${j.a} asist.`)).join('') : '<div class="vacio">Todavía no hay goles.</div>';
}
// Supercopas de cada país y la cuenta de títulos de un club en una temporada (doblete, triplete… sextete).
const supercopasDe = (V) => (cerradaV(V) && V.R && V.R.SUPERNAC ? V.R.SUPERNAC : []);
function titulosTemporada(V, club) {
  const t = [];
  if (!cerradaV(V)) return t;
  paisesDe(V).forEach((p) => { const c = campeonDe(V, p); if (c.campeon === club) t.push('Liga'); const C = copaDe(V, p); if (C && C.campeon === club) t.push(C.nombre); });
  if (V.europa === club) t.push(nombreEuropa(V));
  OTRAS_COPAS.forEach(([id]) => { if (campeonOtra(V, id) === club) t.push(otraCopa(V, id).nombre); });
  supercopasDe(V).forEach((C) => { if (C.campeon === club) t.push(C.nombre); });
  return t;
}
const NOMBRE_PLENO = { 2: 'doblete', 3: 'triplete', 4: 'póquer', 5: 'quintuplete', 6: 'sextete', 7: 'septete' };
// Los plenos de la temporada: clubes con liga + copa + Copa de Europa (triplete) o más títulos.
function plenosDe(V) {
  if (!cerradaV(V)) return [];
  const clubes = new Set(paisesDe(V).map((p) => campeonDe(V, p).campeon).filter(Boolean)); if (V.europa) clubes.add(V.europa);
  const copas = new Set(paisesDe(V).map((p) => { const C = copaDe(V, p); return C && C.nombre; }).filter(Boolean));
  return [...clubes].map((c) => { const t = titulosTemporada(V, c), clasico = t.includes('Liga') && t.includes(nombreEuropa(V)) && t.some((x) => copas.has(x));
    return { club: c, t, nombre: t.length >= 6 ? 'sextete' : clasico ? NOMBRE_PLENO[t.length] || 'pleno' : `${t.length} títulos` }; })
    .filter((x) => x.t.length >= 3 && x.t.includes('Liga')).sort((a, b) => b.t.length - a.t.length);
}
// Otras copas internacionales de clubes: UEFA / Europa League, Libertadores e Intercontinental.
const OTRAS_COPAS = [['recopa', 'RECOPA'], ['uefa', 'UEFA'], ['super', 'SUPER'], ['liber', 'LIB'], ['inter', 'INTER']];
const otraCopa = (V, id) => { const k = (OTRAS_COPAS.find((x) => x[0] === id) || [])[1]; return k && V.R ? V.R[k] || null : null; };
const campeonOtra = (V, id) => { const C = otraCopa(V, id); return C && cerradaV(V) ? C.campeon : null; };
function copaSel(V) { return compSel === 'europa' ? V.R.EU : otraCopa(V, compSel) || copaDe(V, compPais); }
function rondasCopaVistas(V, C) {
  if (cerradaV(V)) return C.rondas.length;
  if (compSel === 'europa') return rondasVistas('europa');
  if (compSel === 'inter') return 0;
  if (otraCopa(V, compSel)) return S.R.EU ? Math.round(rondasVistas('europa') * C.rondas.length / S.R.EU.rondas.length) : 0;
  return compPais === 'España' ? rondasVistas('copa') : Math.round(rondasVistas('copa') * C.rondas.length / S.R.C.rondas.length);
}
function crucesDeCopa(C) {
  return (C?.rondas || []).flatMap((ronda) => (ronda.cruces || [])
    .filter((c) => c.a && c.b && c.ganador && !c.grupo && c.partidos?.length)
    .map((c) => ({ c, ronda: ronda.nombre })));
}

function nochesRepetidas(V, C, copa, vistos) {
  const historias = new Map();
  const pareja = (c) => JSON.stringify([c.a, c.b].sort());
  for (const T of temporadas()) {
    if (T.anio >= V.anio || V.anio - T.anio > 6) continue;
    const antigua = copa === 'europa' ? T.R.EU : copa === 'copa' ? copaDe(T, compPais) : otraCopa(T, copa);
    for (const { c, ronda } of crucesDeCopa(antigua)) {
      const k = pareja(c), xs = historias.get(k) || [];
      xs.push({ c, ronda, temporada: T.temporada, anio: T.anio });
      historias.set(k, xs);
    }
  }
  const actual = crucesDeCopa({ rondas: C.rondas.slice(0, vistos) });
  const pendientes = C.rondas[vistos]?.cruces || [];
  const duelos = new Map();
  for (const { c, ronda } of actual) duelos.set(pareja(c), { c, ronda, visto: true });
  for (const c of pendientes) if (c.a && c.b && !c.grupo && !duelos.has(pareja(c))) {
    duelos.set(pareja(c), { c, ronda: C.rondas[vistos].nombre });
  }
  const destacados = [...duelos.values()].flatMap((d) => {
    const historia = historias.get(pareja(d.c)) || [];
    return new Set(historia.map((x) => x.anio)).size >= 2 ? [{ ...d, historia }] : [];
  }).sort((a, b) => b.historia.length - a.historia.length).slice(0, 3);
  if (!destacados.length) return '';
  return `<section class="noches-repetidas"><h2>Viejos cruces, nueva cita</h2>${destacados.map(({ c, ronda, visto, historia }) =>
    `<details><summary>${esc(c.a)} – ${esc(c.b)} · ${esc(ronda)}</summary>
    <ol>${[...historia, ...(visto ? [{ temporada: V.temporada, c, ronda }] : [])].map((x) =>
      `<li><strong>${esc(x.temporada)}</strong> <span>${esc(x.ronda)} · gana ${esc(x.c.ganador)}</span>
      ${x.c.partidos.map((m) => `<button type="button" data-partido="${regP(m, C.nombre + ' · ' + x.temporada)}">${esc(m.local)} ${m.ga}–${m.gb} ${esc(m.visita)}${m.prorroga ? ' · prórroga' : ''}</button>`).join('')}
      ${x.c.penaltis ? `<small>Tanda ${esc(x.c.penaltis)}</small>` : ''}</li>`).join('')}</ol></details>`).join('')}</section>`;
}

function cuadroCopa(V) {
  const C = copaSel(V); if (!C) return '<div class="vacio">No se juega esta temporada.</div>';
  const n = rondasCopaVistas(V, C);
  const memoria = nochesRepetidas(V, C, compSel, n);
  if (!n) return memoria + `<div class="vacio">${compSel === 'inter' ? 'Se juega al acabar la temporada, entre el campeón de Europa y el de América.' : compSel === 'europa' || otraCopa(V, compSel) ? 'Empieza en otoño.' : 'Empieza en primavera, al terminar la liga.'}</div>`;
  const real = compSel === 'europa' ? EUROPA_REAL[V.anio] : null;
  const acabada = n === C.rondas.length;
  return (acabada ? `<div class="cartel"><span>Campeón</span><b>${esc(C.campeon)}${marcaSi(C.campeon, real)}</b></div>` : '')
    + memoria
    + C.rondas.slice(0, n).reverse().map((ro) => `<div class="ronda"><h3>${esc(ro.nombre)}</h3>${cruces(ro)}</div>`).join('');
}
function goleadoresCopa(V) {
  const C = copaSel(V); if (!C) return '<div class="vacio">No se juega esta temporada.</div>';
  const g = new Map();
  C.rondas.slice(0, rondasCopaVistas(V, C)).forEach((ro) => ro.cruces.forEach((c) => c.partidos.forEach((m) => (m.eventos || []).forEach((e) => {
    if ((e.tipo !== 'gol' && e.tipo !== 'pen') || esFicticio(e.quien)) return;
    const club = e.lado === 0 ? m.local : m.visita, kk = e.quien + '|' + club;
    g.set(kk, { nombre: e.quien, club, g: (g.get(kk) || { g: 0 }).g + 1 });
  }))));
  const xs = [...g.values()].sort((a, b) => b.g - a.g).slice(0, 15);
  return xs.length ? xs.map((j, i) => goleadorFila(j, i, j.g)).join('') : '<div class="vacio">Sin goles todavía.</div>';
}

// ---------- Mundo: el buscador ----------
let busq = '', busqTipo = 'j', busqPais = 'Todos', busqPos = 'Todas';
const sinTildes = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const POS = { POR: 'Portero', DEF: 'Defensa', MED: 'Centrocampista', DEL: 'Delantero' };
function pintarMundo() {
  const paises = paisesDe(S);
  const cab = `<div class="buscador"><h1>El fichero</h1>
      <label class="rotulo" for="busq">Busca un jugador, un club o un entrenador</label>
      <input type="search" id="busq" value="${esc(busq)}" placeholder="Pelé, Di Stéfano, Benfica…" autocomplete="off">
      <div class="pildoras" role="group" aria-label="Qué buscar">${[['j', 'Jugadores'], ['c', 'Clubes'], ['e', 'Entrenadores'], ['pr', 'Promesas'], ['ley', 'Salón de la fama']].map(([id, txt]) => `<button type="button" data-btipo="${id}" aria-pressed="${id === busqTipo}">${txt}</button>`).join('')}</div>
      <div class="fila-sel" style="justify-content:flex-start">
        <select class="desplegable" data-accion="bpais" aria-label="País">${['Todos'].concat(paises).map((p) => `<option value="${esc(p)}"${p === busqPais ? ' selected' : ''}>${p === 'Todos' ? 'Todos los países' : esc(p)}</option>`).join('')}</select>
        ${busqTipo === 'j' || busqTipo === 'pr' ? `<select class="desplegable" data-accion="bpos" aria-label="Puesto">${['Todas'].concat(Object.keys(POS)).map((p) => `<option value="${p}"${p === busqPos ? ' selected' : ''}>${p === 'Todas' ? 'Todos los puestos' : POS[p]}</option>`).join('')}</select>` : ''}
      </div>
    </div>
    ${comparaCon ? `<div class="aviso">⚖ Elige otro jugador para compararlo con <b>${esc(comparaCon)}</b>. <button type="button" class="nombre" data-comparar-fin>Cancelar</button></div>` : ''}
    <div id="figMundo"></div>
    <div class="resultados-busq" id="resBusq"></div>`;
  if (!$('busq')) $('s-mundo').innerHTML = cab;
  else {
    // Sin borrar lo que se está escribiendo: solo se rehacen los filtros y la lista.
    const foco = document.activeElement === $('busq');
    const valor = $('busq').value;
    $('s-mundo').innerHTML = cab;
    $('busq').value = valor;
    if (foco) { $('busq').focus(); $('busq').setSelectionRange(valor.length, valor.length); }
  }
  pintarResultados();
}
function pintarResultados() {
  const q = sinTildes(busq.trim()), okPais = (p) => busqPais === 'Todos' || p === busqPais;
  let filas = [];
  if (busqTipo === 'j') {
    const xs = [];
    M.clubes.forEach((c) => { if (okPais(c.pais)) c.jugadores.forEach((j) => xs.push({ j, club: c.nombre, pais: c.pais })); });
    filas = xs.filter((x) => (busqPos === 'Todas' || x.j.pos === busqPos) && (!q || sinTildes(x.j.n).includes(q)) && !/^Suplente \d+ \(/.test(x.j.n))
      .sort((a, b) => b.j.niv - a.j.niv).slice(0, 40)
      .map((x) => `<button type="button" data-j="${esc(x.j.n)}"><span><b>${esc(x.j.n)}${x.j.relleno ? '*' : ''}</b><small>${esc(POS[x.j.pos] || x.j.pos)} · ${esc(x.club)} · ${esc(x.pais)} · ${Motor.edad(x.j, S.anio + 1)} años</small></span><span class="nv">${nivel(x.j.niv)}${flecha(x.j)}<small>${esc(Motor.escala.categoria(nivel(x.j.niv)))}</small></span></button>`);
    if (q && filas.length < 40) {
      M.retirados.filter((j) => sinTildes(j.n).includes(q)).slice(0, 10).forEach((j) => filas.push(`<button type="button" data-j="${esc(j.n)}"><span><b>${esc(j.n)}</b><small>Retirado en ${j.retiro} con ${j.edad} años</small></span><span class="nv"></span></button>`));
    }
  } else if (busqTipo === 'c') {
    // Sin búsqueda: el ranking mundial de clubes por la media de sus once mejores.
    filas = M.clubes.filter((c) => okPais(c.pais) && c.division <= 2 && (!q || sinTildes(c.nombre).includes(q))).map((c) => ({ c, f: fuerzaClub(c) })).sort((a, b) => b.f - a.f).slice(0, 60)
      .map(({ c, f }, i) => `<button type="button" data-c="${esc(c.nombre)}"><span><b>${q ? '' : `<span class="puesto">${i + 1}</span>`}${colorClub(c.nombre)} ${esc(c.nombre)}</b><small>${esc(c.pais)} · ${esc(c.grupo || '')} · prestigio ${c.prestigio}</small></span><span class="nv">${f}<small>media del once</small></span></button>`);
  } else if (busqTipo === 'pr') {
    const xs = [];
    M.clubes.forEach((c) => { if (okPais(c.pais)) c.jugadores.forEach((j) => { if (Motor.edad(j, S.anio + 1) <= 21 && j.tec && !j.relleno) xs.push({ j, club: c.nombre, pais: c.pais }); }); });
    filas = xs.filter((x) => (busqPos === 'Todas' || x.j.pos === busqPos) && (!q || sinTildes(x.j.n).includes(q))).sort((a, b) => b.j.tec - a.j.tec).slice(0, 40)
      .map((x) => `<button type="button" data-j="${esc(x.j.n)}"><span><b>${esc(x.j.n)}</b><small>${esc(POS[x.j.pos] || x.j.pos)} · ${esc(x.club)} · ${Motor.edad(x.j, S.anio + 1)} años · hoy ${nivel(x.j.niv)}</small></span><span class="nv">${nivel(x.j.tec)}<small>techo</small></span></button>`);
  } else if (busqTipo === 'ley') {
    filas = M.retirados.filter((j) => (!q || sinTildes(j.n).includes(q)) && (j.carrera || []).length).map((j) => ({ j, top: Math.max(...j.carrera.map((t) => t.niv || 0)), g: j.carrera.reduce((s2, t) => s2 + t.g, 0), pj: j.carrera.reduce((s2, t) => s2 + t.pj, 0) }))
      .sort((a, b) => b.top - a.top || b.g - a.g).slice(0, 40)
      .map((x) => `<button type="button" data-j="${esc(x.j.n)}"><span><b>${esc(x.j.n)}</b><small>Retirado en ${x.j.retiro} con ${x.j.edad} años · ${x.g} goles en ${x.pj} partidos en la partida</small></span><span class="nv">${nivel(x.top)}<small>su mejor nivel</small></span></button>`);
    if (!filas.length && !q) filas = ['<div class="vacio">Aquí entran los jugadores que se retiran durante la partida. Juega una temporada entera.</div>'];
  } else {
    filas = M.clubes.filter((c) => okPais(c.pais) && c.division <= 2 && (c.entrenadores || []).length).map((c) => ({ t: entrenadorHoy(c), c }))
      .filter((x) => !q || sinTildes(x.t.nombre).includes(q)).sort((a, b) => a.c.division - b.c.division || b.c.prestigio - a.c.prestigio).slice(0, 60)
      .map((x) => `<button type="button" data-e="${esc(x.t.nombre)}" data-ec="${esc(x.c.nombre)}"><span><b>${esc(sinApodo(x.t.nombre))}</b><small>${esc(x.c.nombre)} · ${esc(x.c.pais)}</small></span><span class="nv"></span></button>`);
  }
  const fm = $('figMundo');
  if (fm) fm.innerHTML = !q && busqTipo === 'j' ? `<div class="caja" style="margin-bottom:14px"><div class="fila-sel"><span class="rotulo">Figuras ${busqPais === 'Todos' ? 'del mundo' : 'de ' + esc(busqPais)} · ${esc(S.temporada)}</span></div>${figurasHtml(S, busqPais === 'Todos' ? null : busqPais)}</div><span class="rotulo">Los mejores por nivel</span>` : '';
  $('resBusq').innerHTML = filas.length ? filas.join('') : '<div class="vacio">No encuentro nada con ese nombre. Prueba sin tildes o con el apellido.</div>';
}

// Cuánto ha cambiado el nivel desde su última temporada terminada.
const flecha = (j) => { const c = j.carrera || []; if (!c.length || c[c.length - 1].niv == null) return ''; const d = nivel(j.niv) - nivel(c[c.length - 1].niv); return Math.abs(d) < 3 ? '' : `<i class="flecha ${d > 0 ? 'sube' : 'baja'}" title="Cambio desde ${c[c.length - 1].temporada}">${d > 0 ? '▲' : '▼'}${Math.abs(d)}</i>`; };
const fuerzaClub = (c) => { const ns = c.jugadores.map((j) => j.niv).sort((a, b) => b - a).slice(0, 11); return ns.length ? nivel(ns.reduce((a, b) => a + b, 0) / ns.length) : 0; };

// ---------- Fichas: la hoja que sube ----------
// Índice por nombre, rehecho solo cuando llega un mundo nuevo (antes recorría todos los clubes en cada búsqueda:
// con muchas temporadas, segundos al pintar).
let indiceJug = null;
function buscarJugador(nombre) {
  if (!indiceJug || indiceJug.M !== M || indiceJug.n !== M.retirados.length + M.libres.length) {
    const ix = new Map();
    M.retirados.forEach((ret) => { ix.set(ret.n, { j: ret, club: null, activo: false, retiro: ret }); });
    M.libres.forEach((libre) => { ix.set(libre.n, { j: libre, club: 'sin club', activo: true }); });
    for (let k = M.clubes.length - 1; k >= 0; k--) { const c = M.clubes[k]; for (let i = c.jugadores.length - 1; i >= 0; i--) { const j = c.jugadores[i]; ix.set(j.n, { j, club: c.nombre, pais: c.pais, activo: true }); } }
    indiceJug = { M, n: M.retirados.length + M.libres.length, ix };
  }
  return indiceJug.ix.get(nombre) || null;
}
let fichaAbierta = null;
function abrirFicha(f) {
  fichaAbierta = f;
  // Tira de colores arriba de la hoja: el club de la ficha, el del jugador o los dos del partido.
  const cs = (n) => INFO.clubes[n] || null;
  let tira = null;
  if (f.tipo === 'c') tira = cs(f.n);
  else if (f.tipo === 'j') { const x = buscarJugador(f.n); tira = x && cs(x.club); }
  else if (f.tipo === 'p') { const x = PARTIDOS.get(f.id); if (x && cs(x.m.local) && cs(x.m.visita)) tira = { c1: cs(x.m.local).c1, c2: cs(x.m.visita).c1 }; }
  else if (f.club) tira = cs(f.club);
  const tiraHtml = tira ? `<div class="tira" aria-hidden="true" style="background:linear-gradient(90deg, ${tira.c1} 0 50%, ${tira.c2} 50% 100%)"></div>` : '';
  $('hoja').innerHTML = tiraHtml + '<div class="asa" aria-hidden="true"></div>' + (f.tipo === 'j' ? fichaJugador(f.n) : f.tipo === 'c' ? fichaClub(f.n) : f.tipo === 'p' ? fichaPartido(f.id) : fichaEntrenador(f.n, f.club));
  $('hojaFondo').hidden = false;
  $('hoja').scrollTop = 0;
  const cerrar = $('hoja').querySelector('[data-cerrar]'); if (cerrar) cerrar.focus();
}
function cerrarFicha() { $('hojaFondo').hidden = true; fichaAbierta = null; }
const botonesHoja = (tipo, n) => `<div class="botones-hoja"><button type="button" class="redondo" data-seguir="${tipo}" data-n="${esc(n)}" aria-pressed="${siguiendo(tipo, n)}" aria-label="${siguiendo(tipo, n) ? 'Dejar de seguir' : 'Seguir'}">★</button><button type="button" class="redondo" data-cerrar aria-label="Cerrar">✕</button></div>`;
// Lo que ganó en la partida, temporada a temporada, con el club en que estaba.
// El entrenador de hoy: el que se sienta en el banquillo en la jornada que se está viendo (no el último de la lista, que puede ser un relevo futuro).
function entrenadorHoy(c) {
  const lista = c.entrenadores || [];
  if (!lista.length) return null;
  const l = S && ligasDe(S, c.pais).find((x) => x.T.tabla.some((t) => t.nombre === c.nombre));
  const tr = l && l.T.tramos && l.T.tramos[c.nombre];
  if (tr && tr.length) {
    const n = Math.max(1, vistasDe(l.T, S)), hoy = tr.find((x) => x.desde <= n && (x.hasta == null || x.hasta >= n)) || tr[0];
    return lista.find((x) => x.nombre === hoy.nombre) || { nombre: hoy.nombre };
  }
  return lista[0];
}
let cachePalmares = null;
function palmaresDe(club, jugador, crudo) {
  const firma = temporadas().length + '|' + (S && cerradaV(S));
  if (!cachePalmares || cachePalmares.S !== S || cachePalmares.firma !== firma) cachePalmares = { S, firma, m: new Map() };
  const k = `${club}|${jugador}|${crudo ? 1 : 0}`;
  if (!cachePalmares.m.has(k)) cachePalmares.m.set(k, palmaresDe0(club, jugador, crudo));
  const v = cachePalmares.m.get(k); return Array.isArray(v) ? v.slice() : v;
}
function palmaresDe0(club, jugador, crudo) {
  const out = [];
  temporadas().filter(cerradaV).forEach((V) => {
    if (jugador) torneosSelecciones(V).forEach(({ T }) => {
      if (!T.jugadores.some((x) => x.n === jugador && x.mio && x.pj > 0)) return;
      const j = T.jugadores.find((x) => x.n === jugador && x.mio);
      if (j.eq === T.campeon) out.push([tituloSeleccion(T), String(T.edicion || T.anio)]);
      if (T.premios.botaOro && T.premios.botaOro.n === jugador) out.push(['Máximo goleador de ' + tituloSeleccion(T), String(T.edicion || T.anio), 1]);
    });
    const cl = club || ((buscarJugador(jugador) || {}).j || { carrera: [] }).carrera.filter((t) => t.temporada === V.temporada).map((t) => t.club).pop();
    if (!cl) return;
    const pais = paisClub(cl) || 'España', c = campeonDe(V, pais), C = copaDe(V, pais);
    // El campeón nacional es uno; ganar una regional o un estatal es otro título, con su nombre.
    if (c.campeon === cl) out.push([nombreLiga(V, pais), V.temporada]);
    c.campeones.filter((x) => x.club === cl).forEach((x) => { if (c.campeon !== cl || (x.grupo && c.campeones.length > 1 && x.grupo !== nombreLiga(V, pais))) out.push([c.campeon && x.grupo ? x.grupo : nombreLiga(V, pais), V.temporada]); });
    // Si el campeón nacional sale de la copa (Taça Brasil), es un solo trofeo.
    if (C && C.campeon === cl && !(otroEn(V, pais) || {}).campeonPorCopa) out.push([C.nombre, V.temporada]);
    if (V.europa === cl) out.push([nombreEuropa(V), V.temporada]);
    OTRAS_COPAS.forEach(([id]) => { if (campeonOtra(V, id) === cl) out.push([otraCopa(V, id).nombre, V.temporada]); });
    supercopasDe(V).forEach((C) => { if (C.campeon === cl) out.push([C.nombre, V.temporada]); });
    if (jugador) {
      const pm = premiosMundo(V), pp = premiosDe(V, pais);
      if (pm.oficiales.length) pm.oficiales.forEach((x) => { if (x.j.nombre === jugador) out.push([x.nombre, V.temporada, 1]); });
      else if (pm.mejor && pm.mejor.nombre === jugador) out.push(['Mejor jugador del mundo', V.temporada, 1]);
      if (pp.pichichi && pp.pichichi.nombre === jugador) out.push([`Máximo goleador de ${nombreLiga(V, pais)}`, V.temporada, 1]);
    }
  });
  if (crudo) return out;
  // Agrupa los mismos títulos: "Copa de Europa · 1958-59, 1959-60".
  const g = new Map(); out.forEach(([t, a]) => g.set(t, (g.get(t) || []).concat(a)));
  return [...g].map(([t, as]) => `<div><span>${esc(t)}${as.length > 1 ? ` (${as.length})` : ''}</span><span>${as.join(', ')}</span></div>`).join('');
}
// Comparador: se elige un jugador, luego otro, y salen cara a cara.
let comparaCon = null;
function cifrasJ(n) {
  const x = buscarJugador(n); if (!x) return null;
  const j = x.j, c = j.carrera || [], pj = c.reduce((s2, t) => s2 + t.pj, 0), g = c.reduce((s2, t) => s2 + t.g, 0);
  const notas = c.filter((t) => t.nota != null && t.pj >= 10).map((t) => t.nota);
  return { n, activo: x.activo, nivel: x.activo ? nivel(j.niv) : Math.max(0, ...c.map((t) => nivel(t.niv || 0))), techo: j.tec ? nivel(j.tec) : null, edad: x.activo ? Motor.edad(j, S.anio + 1) : x.retiro.edad, pj, g, gpp: pj ? g / pj : 0, nota: notas.length ? Math.max(...notas) : null, titulos: palmaresDe(null, n, true).filter((x) => !x[2]).length, club: x.club || 'retirado' };
}
function comparar(a, b) {
  const A = cifrasJ(a), B = cifrasJ(b); if (!A || !B) return '';
  const fila = (t, va, vb, fmt, menos) => { const ga = va != null && vb != null && (menos ? va < vb : va > vb), gb = va != null && vb != null && (menos ? vb < va : vb > va); return `<tr><td class="${ga ? 'gana' : ''}">${va == null ? '–' : fmt(va)}</td><th>${t}</th><td class="${gb ? 'gana' : ''}">${vb == null ? '–' : fmt(vb)}</td></tr>`; };
  const id = (v) => v, dec = (v) => v.toFixed(2).replace('.', ','), un = (v) => v.toFixed(1).replace('.', ',');
  return `<div class="comparador"><div class="fila-sel"><span class="rotulo">Cara a cara</span><button type="button" class="nombre" data-comparar-fin>Quitar</button></div><table><thead><tr><th>${nombreJ(A.n)}<small>${esc(A.club)}</small></th><th></th><th>${nombreJ(B.n)}<small>${esc(B.club)}</small></th></tr></thead><tbody>
    ${fila(A.activo ? 'Nivel hoy' : 'Mejor nivel', A.nivel, B.nivel, id)}${fila('Techo', A.techo, B.techo, id)}${fila('Edad', A.edad, B.edad, id, true)}${fila('Partidos', A.pj, B.pj, id)}${fila('Goles', A.g, B.g, id)}${fila('Goles por partido', A.gpp, B.gpp, dec)}${fila('Mejor nota de un año', A.nota, B.nota, un)}${fila('Títulos', A.titulos, B.titulos, id)}</tbody></table><p class="nota-pie">Cifras de la partida (desde ${Mundo.temporadaTxt(anioInicio)}).</p></div>`;
}
// Tripletes y récords personales del jugador en la partida.
function memorables(n, carrera) {
  const xs = [];
  for (const { m, V, comp } of todosPartidos()) {
    let g = 0, lado = 0;
    for (const e of m.eventos || []) if ((e.tipo === 'gol' || e.tipo === 'pen') && e.quien === n) { g++; lado = e.lado; }
    if (g >= 2) xs.push({ m, V, comp, g, club: lado ? m.visita : m.local });
  }
  const mejorTemp = carrera.slice().sort((a, b) => b.g - a.g)[0];
  const maxP = xs.slice().sort((a, b) => b.g - a.g)[0];
  const rec = [];
  if (mejorTemp && mejorTemp.g) rec.push(`<div><span>Mejor temporada</span><span>${mejorTemp.g} goles · ${mejorTemp.temporada} · ${esc(mejorTemp.club)}</span></div>`);
  if (maxP) rec.push(`<div><span>Más goles en un partido</span><span>${maxP.g} · ${esc(maxP.m.local)} ${maxP.m.ga}-${maxP.m.gb} ${esc(maxP.m.visita)}</span></div>`);
  const trip = xs.filter((x) => x.g >= 3);
  if (trip.length) rec.push(`<div><span>Tripletes o más</span><span>${trip.length}</span></div>`);
  const lista = trip.slice(-5).reverse().map((x) => `<button type="button" class="fila-btn" data-partido="${regP(x.m, x.comp + ' ' + x.V.temporada)}"><span>${x.g} goles · ${esc(x.m.local)} ${x.m.ga}-${x.m.gb} ${esc(x.m.visita)}</span><span>${esc(x.comp)} ${x.V.temporada}</span></button>`).join('');
  return rec.length ? `<div class="palmares"><span class="rotulo">Récords personales y partidos memorables</span>${rec.join('')}${lista}</div>` : '';
}
function compartirFicha(btn) {
  const n = btn.dataset.compartir, A = cifrasJ(n); if (!A) return;
  const x = buscarJugador(n), titulos = palmaresDe(null, n, true).map(([t, a]) => `${t} ${a}`).join(', ');
  const texto = `⚽ ${n} · ${A.club}${A.activo ? ` · nivel ${A.nivel} (${Motor.escala.categoria(A.nivel)})` : ''}\n${A.g} goles en ${A.pj} partidos en la partida${titulos ? `\n🏆 ${titulos}` : ''}`;
  const listo = () => { btn.textContent = '✓ Copiada'; setTimeout(() => { btn.textContent = '📋 Copiar ficha'; }, 2000); };
  try { navigator.clipboard.writeText(texto).then(listo, () => window.prompt('Copia la ficha:', texto)); } catch (e) { window.prompt('Copia la ficha:', texto); }
  return x;
}
// Puesto del jugador en el mundo, en su puesto y en su país (por nivel).
function rankingDe(j, pais) {
  const todos = M.clubes.flatMap((c) => c.jugadores.map((y) => ({ y, pais: c.pais }))).sort((a, b) => b.y.niv - a.y.niv);
  const pos = (f) => todos.filter(f).findIndex((x) => x.y === j) + 1;
  const g = pos(() => true), p = pos((x) => x.y.pos === j.pos), n = pos((x) => x.pais === pais);
  const plural = { POR: 'porteros', DEF: 'defensas', MED: 'centrocampistas', DEL: 'delanteros' }[j.pos] || 'de su puesto';
  return g ? `<div class="ranking"><span><b>N.º ${g}</b> del mundo</span><span><b>N.º ${p}</b> de los ${plural}</span><span><b>N.º ${n}</b> en ${esc(pais)}</span></div>` : '';
}
function actasDelJugador(nombre) {
  let primero, derbi;
  const finales = [];
  for (const V of temporadas()) {
    const clubes = new Set(V.G.filter((x) => x.nombre === nombre).map((x) => x.club));
    if (!clubes.size) continue;
    for (const pais of paisesDe(V)) for (const L of ligasDe(V, pais)) {
      if (primero && derbi) break;
      if (!L.T.tabla.some((t) => clubes.has(t.nombre))) continue;
      L.T.resultados.slice(0, vistasDe(L.T, V)).forEach((ronda, i) => ronda.forEach((m) => {
        if (!clubes.has(m.local) && !clubes.has(m.visita)) return;
        const gol = golesRadio(m).find((e) => e.quien === nombre);
        if (!gol) return;
        const dato = { m, gol, comp: `${L.grupo} · ${pais} · J${i + 1} · ${V.temporada}` };
        primero ||= dato;
        if (m.derbi) derbi ||= dato;
      }));
    }
    if (!cerradaV(V)) continue;
    const copas = new Set([V.R.EU, V.R.LIB, V.R.UEFA, V.R.RECOPA, ...paisesDe(V).map((p) => copaDe(V, p))]);
    for (const C of copas) {
      const f = C?.rondas?.at(-1)?.cruces?.[0];
      if (!f || f.penaltis || !f.b) continue;
      const ms = f.partidos || [];
      // En finales a partido único se puede atribuir el gol que rompió el último empate.
      if (!ms.length || ms.some((m, i) => i && !m.prorroga)) continue;
      let ventaja = 0, dato;
      for (const m of ms) for (const gol of golesRadio(m).sort((a,b) => a.min - b.min)) {
        const favor = (gol.lado ? m.visita : m.local) === C.campeon;
        ventaja += favor ? 1 : -1;
        if (favor && ventaja === 1) dato = { m, gol, comp: `${C.nombre} · final · ${V.temporada}` };
      }
      if (ventaja > 0 && dato?.gol.quien === nombre) finales.push(['Gol que decidió la final', dato]);
    }
  }
  const filas = [['Primer gol de liga registrado', primero], ['Primer gol en un derbi de liga', derbi], ...finales].filter(([,x]) => x);
  return filas.length ? `<section class="recortes"><h2>Goles para recordar</h2>${filas.map(([t,x]) => `<button type="button" data-partido="${regP(x.m,x.comp)}"><b>${t}</b> ${esc(x.m.local)} – ${esc(x.m.visita)} · ${x.gol.min}′<small>${esc(x.comp)}</small></button>`).join('')}</section>` : '';
}

function archivoOnce(club, pais) {
  let anterior;
  const filas = [];
  for (const V of temporadas().filter(cerradaV)) {
    const L = ligasDe(V, pais).find((l) => l.T.tabla.some((t) => t.nombre === club));
    const once = L?.T.tabla.find((t) => t.nombre === club)?.onceHabitual;
    if (!once) { anterior = null; continue; }
    const salen = anterior?.filter((n) => !once.nombres.includes(n)) || [];
    const entran = anterior ? once.nombres.filter((n) => !anterior.includes(n)) : [];
    const m = L.T.resultados[once.jornada - 1].find((p) => p.local === club || p.visita === club);
    const id = regP(m, L.grupo + ' · ' + V.temporada);
    PARTIDOS.get(id).once = { club, nombres: once.nombres };
    const titulo = campeonDe(V, pais).campeon === club ? ' · campeón de liga' : V.europa === club ? ' · campeón de Europa' : '';
    filas.push(`<details><summary>${V.temporada}${titulo} · ${once.partidos} ${once.partidos === 1 ? 'partido juntos' : 'partidos juntos'}</summary><p>${once.nombres.map(nombreJ).join(' · ')}</p>${once.ultima > once.jornada ? `<small>Primera aparición en la jornada ${once.jornada}, última en la ${once.ultima}.</small>` : ''}
      ${anterior ? `<p>${salen.length ? 'Salen del once habitual: ' + salen.map(esc).join(', ') + '. Entran: ' + entran.map(esc).join(', ') + '.' : 'Repiten los once titulares.'}</p>` : ''}
      <button type="button" class="nombre" data-partido="${id}">Ver su primera alineación · J${once.jornada}</button></details>`);
    anterior = once.nombres;
  }
  return filas.length ? `<section class="recortes"><h2>El once que hizo época</h2><p>La alineación inicial más repetida en liga cada temporada.</p>${filas.reverse().join('')}</section>` : '';
}

function hemeroteca(V) {
  const previa = temporadas().find((t) => t.anio === V.anio - 1);
  if (!previa || (!V.veranoHecho && (V !== S || jornadasVistas() < 16))) return '';
  const citas = promesasDe(previa).filter((x) => x.tipo === 'nueva');
  const filas = (previa.promesas?.nuevas || []).map((p) => {
    const cita = citas.find((q) => q.quien === p.dt && q.club === p.club && q.pie === `Sobre ${p.jugador}, este verano.`);
    if (!cita) return '';
    const cierre = V.promesas?.resueltas?.find((r) => r.jugador === p.jugador && r.club === p.club && r.dt === p.dt);
    const acta = V.G.find((g) => g.nombre === p.jugador && g.club === p.club);
    const jornadas = acta?.jorMitad || V.G.find((g) => g.club === p.club && g.jorMitad)?.jorMitad;
    if (!cierre && (!jornadas || V.veranoHecho)) return '';
    const balance = cierre ? `Al cierre, ${cierre.min} minutos en ${cierre.pj} partidos. ${cierre.estado === 'lesion' ? 'Las lesiones condicionaron su temporada.' : cierre.dtHoy && cierre.dt !== cierre.dtHoy ? 'El club cambió de entrenador.' : ''}` : `A mitad de liga, ${acta?.minMitad || 0} minutos en las primeras ${jornadas} jornadas del equipo.`;
    return `<article><blockquote>${esc(cita.frase)}</blockquote><small>${esc(sinApodo(p.dt))} sobre ${nombreJ(p.jugador)} · ${esc(p.club)} · verano de ${V.anio}</small><p>${esc(balance)}</p></article>`;
  }).filter(Boolean);
  return filas.length ? `<details class="recortes"><summary>Hemeroteca de promesas · ${V.temporada} · ${filas.length}</summary>${filas.join('')}</details>` : '';
}

function fichaJugador(n) {
  const x = buscarJugador(n);
  if (!x) return `<div class="arriba"><h1>${esc(n)}</h1>${botonesHoja('j', n)}</div><div class="vacio">No juega en ninguna de las ligas de la partida.</div>`;
  const j = x.j, carrera = j.carrera || [];
  const anioNac = parseInt(String(j.nac || '').slice(0, 4), 10);
  const sub = x.activo ? `${esc(x.club)}${x.pais ? ' · ' + esc(x.pais) : ''} · ${esc(POS[j.pos] || j.pos || '')}${anioNac ? ` · ${S.anio + 1 - anioNac} años` : ''}` : `Retirado en ${x.retiro.retiro} con ${x.retiro.edad} años`;
  const real = x.activo ? clubReal(n, S.anio) : null;
  const difClub = real && x.club !== 'sin club' && real !== x.club ? marcaDif(`De verdad, en ${S.temporada} jugaba en el ${real}`) : '';
  const nv = x.activo ? nivel(j.niv) : null, techo = j.tec ? nivel(j.tec) : null;
  // Gráfico: el nivel de cada temporada jugada y el de hoy.
  const puntos = carrera.map((t) => ({ y: t.temporada.slice(2, 4), v: nivel(t.niv) }));
  if (x.activo && !carrera.some((t) => t.temporada === S.temporada)) puntos.push({ y: S.temporada.slice(2, 4), v: nv, ahora: true });
  const ult = puntos.slice(-12);
  const grafico = ult.length ? `<div><span class="rotulo">Carrera, nivel por temporada</span><div class="grafico" style="margin-top:8px">${ult.map((p) => `<div class="${p.ahora ? 'ahora' : ''}"><span>${p.v}</span><i style="height:${Math.max(4, Math.round(p.v / 1000 * 80))}px"></i></div>`).join('')}</div><div class="ejes">${ult.map((p) => `<span>${p.y}</span>`).join('')}</div></div>` : '';
  // Cifras de la temporada que se juega (si ya terminó, todas las competiciones).
  let cif = { g: 0, a: 0, nota: null };
  if (cerradaV(S)) { const gx = S.G.find((y) => y.nombre === n); if (gx) cif = { g: gx.g, a: gx.a, nota: gx.pj >= 5 ? gx.notaTemp : null }; }
  else { const gx = golesEnMarcha(S).find((y) => y.nombre === n); if (gx) cif = { g: gx.g, a: gx.a, nota: null }; }
  const tot = carrera.reduce((s, t) => ({ pj: s.pj + t.pj + (t.sel ? t.sel.pj : 0), g: s.g + t.g + (t.sel ? t.sel.g : 0) }), { pj: 0, g: 0 });
  const sel = carrera.filter((t) => t.sel).map((t) => t.sel);
  const participaciones = sel.flatMap((t) => (t.mundial ? [{ nombre: 'Mundial', edicion: t.mundial }] : []).concat(t.torneos || []));
  const selTxt = sel.length ? `<div><span>🌍 ${esc(lista([...new Set(sel.map((t) => t.pais))]))} · ${esc(lista(participaciones.map((t) => tituloSeleccion(t))))}</span><span>${sel.reduce((a, x) => a + x.g, 0)} goles en ${sel.reduce((a, x) => a + x.pj, 0)} partidos con la selección</span></div>` : '';
  const ROL = { POR: 'Portero', DEF: 'Defensa', MED: 'Centrocampista', EXT: 'Extremo', DC: 'Delantero centro' };
  const rasgos = [];
  if (j.rol && ROL[j.rol]) rasgos.push(`<span class="fuerte">${ROL[j.rol]}</span>`);
  if (j.fin >= 1.15) rasgos.push('<span>Gran definidor</span>'); else if (j.fin && j.fin <= 0.85) rasgos.push('<span>Poco gol para su puesto</span>');
  try { const pf = Mundo.perfil(j); if (pf === 'precoz') rasgos.push('<span>Precoz</span>'); else if (pf === 'tardio' || pf === 'tardío') rasgos.push('<span>Madura tarde</span>'); } catch (e) { /* sin perfil */ }
  if (!j.relleno) { try { const ca = Mundo.CARACTERES[Mundo.caracterDe(j)]; if (ca) rasgos.push(`<span>${esc(ca)}</span>`); } catch (e) { /* sin datos */ } }
  if (x.activo && !j.relleno) { try { rasgos.push(`<span>Busca: ${esc(Mundo.DESEOS[Mundo.deseo(j)].toLowerCase())}</span>`); } catch (e) { /* sin datos */ } }
  if (techo && nv && techo - nv >= 80) rasgos.push('<span class="oro">Promesa: le queda mucho por crecer</span>');
  if (j.relleno || esFicticio(n)) rasgos.push('<span>Jugador inventado (sin datos de su plantilla)</span>');
  try { const d = duelosDe(temporadas()).find((y) => (y.a === n || y.b === n) && y.pa && y.pb); if (d) { const yo = d.a === n, otro = yo ? d.b : d.a; if (j.rival !== otro) rasgos.push(`<span class="oro">Su gran rival: ${esc(otro)} (${yo ? d.pa : d.pb}-${yo ? d.pb : d.pa} en grandes premios)</span>`); } } catch (e) { /* sin duelo */ }
  const ESTADO_P = { abierta: 'pendiente: se verá al acabar la temporada', cumplida: 'cumplida', rota: 'rota', 'a medias': 'a medias', lesion: 'la frenó una lesión', huerfana: 'el técnico se fue antes' };
  (j.promesas || []).slice(-2).forEach((p) => rasgos.push(`<span${p.estado === 'abierta' ? ' class="oro"' : ''}>Promesa de minutos de ${esc(sinApodo(p.dt))} (${p.anio}, ${esc(p.club)}): ${ESTADO_P[p.estado] || p.estado}${p.pct != null ? `, jugó el ${p.pct} %` : ''}</span>`));
  if (x.activo && j.conf) { const cl = clubDe(x.club), e0 = cl && cl.entrenadores && cl.entrenadores[0], v = j.conf.v;
    if (e0 && e0.nombre === j.conf.dt && Math.abs(v) >= 20) rasgos.push(`<span${v >= 60 || v <= -45 ? ' class="oro"' : ''}>${v >= 60 ? 'Hombre de confianza de' : v >= 20 ? 'Confía en' : v <= -45 ? 'Relación rota con' : 'Distanciado de'} ${esc(sinApodo(j.conf.dt))}${v > 0 ? ': rinde más con él' : ': rinde menos con él'}</span>`); }
  Object.entries(j.confMem || {}).slice(-2).forEach(([d, m]) => rasgos.push(`<span>Con ${esc(sinApodo(d))}${m.club ? ` en el ${esc(m.club)}` : ''}: ${m.v > 0 ? 'fue su hombre de confianza' : 'acabó mal'}</span>`));
  familiaDe(n).forEach((f) => rasgos.push(`<span>${f.txt} ${esc(f.otro)}</span>`));
  if (!x.activo) { try { const ps = puestoSalon(n); if (ps) rasgos.push(`<span class="oro">Salón de la fama: n.º ${ps}</span>`); } catch (e) { /* sin salón */ } }
  const palm = palmaresDe(null, n);
  const equipoCromo = INFO.clubes[x.club || carrera.at(-1)?.club] || {};
  return `<div class="carta-identidad"><div class="carta-emblema cromo" style="--camiseta:${esc(equipoCromo.c1 || '#42606a')};--segunda:${esc(equipoCromo.c2 || '#f1ebd9')}" aria-hidden="true"><i class="camiseta-cromo"></i><span>${x.activo ? nv : '★'}</span><small>${esc(POS[j.pos] || j.pos || 'Leyenda')}</small><b>${esc(n.split(' ').filter(Boolean).map((p) => p[0]).slice(0, 2).join(''))}</b></div><div class="arriba"><div><span class="rotulo">${x.activo ? 'Carta de jugador' : 'El legado'}</span><h1>${esc(n)}</h1><div class="sub">${sub}${difClub}</div>${j.completo ? `<div class="sub">${esc(j.completo)}</div>` : ''}</div>${botonesHoja('j', n)}</div></div>`
    + apodosHtml(apodosJugador(j, n))
    + (x.activo ? rankingDe(j, x.pais) : '')
    + (x.activo ? `<div class="niveles"><div class="nivel-hoy"><span>NIVEL HOY</span><b>${nv}</b><small>${techo ? `techo ${techo}` : ''}</small></div><div class="categoria"><span>CATEGORÍA</span><b>${esc(Motor.escala.categoria(nv))}</b><small>escala 1-1000</small></div></div>` : '')
    + (x.activo ? atributosHtml(j) + insigniasHtml(j) : '')
    + `<div class="cifras"><div><small>Goles ${S.temporada}</small><b>${cif.g}</b></div><div><small>Asist.</small><b>${cif.a}</b></div><div><small>${cif.nota != null ? 'Nota' : 'En la partida'}</small><b>${cif.nota != null ? cif.nota.toFixed(1).replace('.', ',') : `${tot.g} g / ${tot.pj} pj`}</b></div></div>`
    + (comparaCon && comparaCon !== n ? comparar(comparaCon, n) : '')
    + actasDelJugador(n)
    + fichaRelevoMercado(n)
    + `<div class="acciones-ficha"><button type="button" class="copiar" data-comparar="${esc(n)}">⚖ Comparar</button><button type="button" class="copiar" data-compartir="${esc(n)}">📋 Copiar ficha</button></div>`
    + grafico
    + memorables(n, carrera)
    + (x.activo && j.salario > 0 ? contratoJugador(j) : '')
    + (rasgos.length ? `<div><span class="rotulo">Estilo y rasgos</span><div class="rasgos" style="margin-top:6px">${rasgos.join('')}</div></div>` : '')
    + `<div class="palmares"><span class="rotulo">Palmarés en esta partida</span>${selTxt}${palm || (selTxt ? '' : '<div><span class="vacio">Todavía sin títulos.</span><span></span></div>')}</div>`
    + (carrera.length ? `<div class="palmares"><span class="rotulo">Temporadas</span>${carrera.slice().reverse().map((t) => `<div><span>${t.temporada} · ${esc(t.club)}${t.cedido ? ' (cedido)' : ''}</span><span>${t.pj} pj${t.min ? ` · ${t.min}'` : ''} · ${t.g} g${t.nota != null ? ' · ' + t.nota.toFixed(1).replace('.', ',') : ''}</span></div>`).join('')}</div>` : '');
}
// Los diez atributos del jugador hoy: en qué es bueno y en qué no (el portero enseña los suyos).
function atributosHtml(j) {
  const at = Motor.atributos(j, S.anio + 1), por = j.pos === 'POR';
  const cuales = por ? ['por', 'aer', 'fis', 'vel', 'pas', 'vis'] : Motor.ATRIBUTOS.filter((x) => x !== 'por');
  const mano = typeof ATRIBUTOS_A_MANO !== 'undefined' && ATRIBUTOS_A_MANO[j.n];
  return `<div class="panel-atributos"><span class="rotulo">Atributos${mano ? '' : ' (calculados con su puesto y sus goles reales)'}</span><div class="atributos">${cuales.map((x) => `<div><span>${Motor.NOMBRE_ATRIBUTO[x]}</span><i><b style="width:${at[x]}%" class="${at[x] >= 85 ? 'alto' : at[x] < 50 ? 'bajo' : ''}"></b></i><em>${at[x]}</em></div>`).join('')}</div></div>`;
}
function formaClub(l, n, pais) {
  const nV = vistasDe(l.T, S), t = tablaHasta(l.T, nV, reglasDe(S, pais).puntosVictoria).find((x) => x.nombre === n);
  const ult = l.T.resultados.slice(0, nV).flat().filter((m) => m.local === n || m.visita === n).slice(-5).reverse();
  const prox = nV < l.T.resultados.length ? l.T.resultados[nV].find((m) => m.local === n || m.visita === n) : null;
  if (!ult.length && !prox) return '';
  return `<div class="palmares"><span class="rotulo">Forma ${t && t.racha.length ? formaHtml(t.racha) : ''}</span>${ult.map((m) => `<button type="button" class="fila-btn" data-partido="${regP(m, l.grupo)}"><span>${esc(m.local)} – ${esc(m.visita)}</span><span>${m.ga}-${m.gb}</span></button>`).join('')}${prox ? `<div><span>Próximo: ${esc(prox.local)} – ${esc(prox.visita)}</span><span>jornada ${nV + 1}</span></div>` : ''}</div>`;
}
// Puesto final de cada temporada terminada.
function historialClub(n, pais) {
  const filas = temporadas().filter(cerradaV).map((V) => {
    const l = ligasDe(V, pais).find((x) => x.T.tabla.some((t) => t.nombre === n));
    if (!l) return `<div><span>${V.temporada}</span><span>sin liga</span></div>`;
    const i = tablaHasta(l.T, l.T.resultados.length, reglasDe(V, pais).puntosVictoria).findIndex((t) => t.nombre === n) + 1;
    return `<div><span>${V.temporada} · ${esc(l.nivel === 1 && ligasDe(V, pais).filter((x) => x.nivel === 1).length === 1 ? nombreLiga(V, pais) : l.grupo)}</span><span>${i === 1 && l.nivel === 1 ? '🏆 ' : ''}${i}.º</span></div>`;
  });
  return filas.length ? `<div class="palmares"><span class="rotulo">Temporada a temporada</span>${filas.reverse().join('')}</div>` : '';
}
// Máximos goleadores del club en la partida (también los que ya se fueron o se retiraron).
function goleadoresClub(n) {
  const suma = new Map();
  M.clubes.flatMap((c) => c.jugadores).concat(M.libres, M.retirados).forEach((j) => (j.carrera || []).forEach((t) => { if (t.club === n && t.g) suma.set(j.n, (suma.get(j.n) || 0) + t.g); }));
  const xs = [...suma].sort((a, b) => b[1] - a[1]).slice(0, 5);
  return xs.length ? `<div class="palmares"><span class="rotulo">Sus máximos goleadores en la partida</span>${xs.map(([q, g]) => `<div><span>${nombreJ(q)}</span><span>${g} goles</span></div>`).join('')}</div>` : '';
}
// Los sueldos se cuentan en «sueldos de un titular normal de Primera»; desde 1995 se enseñan en millones al año.
// El dinero va en euros de cada época: se mide contra el récord de traspaso de ese año.
function dineroTxt(v) { const m = v * Mundo.recordTraspaso(M.anio) / 22; return `${precioTxt(m >= 10 ? Math.round(m) : m >= 1 ? Math.round(m * 10) / 10 : Math.round(m * 100) / 100)} al año`; }
const BALANCE_TXT = { superado: 'Éxito', cumplido: 'Cumplió', cerca: 'Balance agridulce', fracaso: 'Por debajo del objetivo' };
function objetivoClub(c, l) {
  const cierre = S && S.veranoHecho ? S : null;
  const ultima = cierre || cerradas[cerradas.length - 1];
  const antes = ultima && (ultima.objetivos || []).find((o) => o.club === c.nombre);
  const enPrimera = l && (l.nivel === 1 || l.grupo === 'Primera');
  if (!enPrimera && !antes) return '';
  let filas = '';
  if (enPrimera && !cierre) {
    const porNombre = l.T.tabla.map((t) => clubDe(t.nombre)).filter(Boolean).sort((a, b) => b.prestigio - a.prestigio);
    const obj = Mundo.objetivoDe(porNombre.indexOf(c), l.T.tabla.length, c.prestigio);
    filas += `<div><span>Objetivo de esta temporada</span><span>${esc(Mundo.OBJETIVOS[obj])}</span></div>`;
  }
  if (c.vestuario && c.vestuario !== 'normal') {
    filas += `<div><span>Vestuario</span><span>${c.vestuario === 'unido' ? 'Unido: rinde por encima de lo que vale' : 'Roto: rinde por debajo de lo que vale'}</span></div>`;
  }
  if (antes) {
    const etiqueta = cierre ? 'Balance de la temporada' : 'La temporada pasada';
    const tabla = antes.descenso ? 'descenso' : `${antes.puesto}.º en la tabla`;
    const copas = antes.copas && antes.copas.length ? antes.copas.join(', ') : antes.finalMayor ? 'final de ' + antes.finalMayor : '';
    filas += `<div><span>${etiqueta}</span><span>${BALANCE_TXT[antes.balance]} · ${esc(tabla)}${copas ? ' · ' + esc(copas) : ''}</span></div>`;
  }
  return filas ? `<div class="palmares"><span class="rotulo">La directiva</span>${filas}</div>` : '';
}
// La caja del club: lo que tiene, lo que ingresó y lo que gastó el último año.
const eur = (v) => !v ? '0 €' : (v < 0 ? '−' : '') + precioTxt(Math.abs(v) >= 10 ? Math.round(Math.abs(v)) : Math.abs(v) >= 1 ? Math.round(Math.abs(v) * 10) / 10 : Math.round(Math.abs(v) * 100) / 100);
function cajaClub(c) {
  try {
    const f = c.finanzas; if (!f || c.caja == null) return '';
    const credito = Mundo.creditoDe(c, M.anio), estado = c.caja < -0.35 * f.ingresos ? '<b>endeudado: tiene que vender</b>' : c.caja < 0 ? 'en números rojos' : c.caja > 0.5 * f.ingresos ? 'caja llena' : 'cuentas sanas';
    const fila = (t, v) => `<div><span>${t}</span><span>${v}</span></div>`;
    return `<div class="palmares"><span class="rotulo">La caja del club · ${f.anio - 1}-${String(f.anio).slice(2)}</span>`
      + fila('Dinero en caja', `<b>${eur(c.caja)}</b> · ${estado}`)
      + fila('Puede gastar en fichajes', eur(Math.max(0, c.caja - (c.reservaVentas || 0) + credito)))
      + fila('Ingresos (taquilla, televisión, patrocinio)', eur(f.ingresos))
      + (c.reservaVentas ? fila('Ingresos de ventas reservados', eur(c.reservaVentas)) : '')
      + (f.tv ? fila('Efecto del reparto de televisión', eur(f.tv)) : '')
      + (f.partidosContinental ? fila('Ingresos adicionales por partidos continentales', eur(f.continental)) : '')
      + (f.gastoContinental ? fila('Viajes y gastos de partidos continentales', eur(-f.gastoContinental)) : '')
      + (f.premios ? fila('Premios por títulos y puestos', eur(f.premios)) : '')
      + (f.dueno ? fila('Dinero del dueño', eur(f.dueno)) : '')
      + fila('Sueldos', eur(-f.sueldos)) + fila('Otros gastos', eur(-(f.gastos - (f.gastoContinental || 0))))
      + (f.obras ? fila('Estadio, cantera y deudas viejas', eur(-f.obras)) : '')
      + fila('Fichajes del verano', `compró ${eur(f.compras)} · vendió ${eur(f.ventas)}`)
      + (c.rescate === f.anio ? fila('Aviso', '<b>Tuvo que refinanciar su deuda</b>') : '') + '</div>';
  } catch (e) { return ''; }
}
function contratoJugador(j) {
  const pendiente = j.revisionSalarial && j.revisionSalarial.estado === 'pendiente';
  return `<div class="palmares"><span class="rotulo">Su contrato</span><div><span>Cobra al año</span><span><b>${salarioTxt(Mundo.sueldoFirmado(j, M.anio))}</b></span></div><div><span>Pediría al firmar hoy</span><span>${salarioTxt(Mundo.euros(Mundo.sueldo(j), M.anio))}</span></div><div><span>Firmado en ${j.salarioAnio}</span><span>Hasta ${j.contrato}</span></div>${pendiente ? `<div><span>Petición de mejora</span><span>Pendiente desde ${j.revisionSalarial.anio}: ${salarioTxt(j.revisionSalarial.pide)} al año</span></div>` : ''}</div>`;
}
function dineroClub(c) {
  try {
    const paga = c.jugadores.reduce((t, j) => t + Mundo.cargaSalarial(j, M.anio), 0), puede = Mundo.limiteSueldos(c, M.anio);
    const estado = paga > puede * 1.15 ? ' · <b>en apuros: tiene que vender</b>' : paga > puede * 0.95 ? ' · al límite' : ' · con margen para fichar';
    return `<div class="palmares"><span class="rotulo">Cómo ficha y cuánto puede gastar</span><div><span>Forma de fichar</span><span>${esc(Mundo.POLITICAS[Mundo.politica(c)])}</span></div><div><span>Sueldos que paga</span><span>${salarioTxt(Mundo.euros(paga, M.anio))}</span></div><div><span>Lo que puede pagar</span><span>${salarioTxt(Mundo.euros(puede, M.anio))}${estado}</span></div>${c.ajusteSalarial && c.ajusteSalarial.anio === M.anio ? '<div><span>Sin clasificación europea</span><span>La directiva pide reducir la nómina</span></div>' : ''}</div>` + cajaClub(c);
  } catch (e) { return ''; }
}
const DIBUJO_TXT = {
  'WM': 'tres defensas, dos medios y cinco delanteros, el dibujo clásico de los años 50',
  '4-2-4': 'cuatro atrás y cuatro arriba, el del Brasil de Pelé',
  '4-3-3': 'tres delanteros y un centro del campo de tres',
  '4-4-2': 'dos líneas de cuatro y dos puntas',
  '5-3-2': 'cinco defensas con un hombre libre: el cerrojo',
  '3-5-2': 'tres centrales, cinco medios y dos puntas',
  '4-2-3-1': 'un solo punta con tres medios por detrás',
  '3-4-3': 'tres centrales y tres delanteros, muy valiente'
};
function fichaClub(n) {
  const c = clubDe(n), info = INFO.clubes[n] || {};
  if (!c) return `<div class="arriba"><h1>${esc(n)}</h1>${botonesHoja('c', n)}</div><div class="vacio">Este club no juega en la partida.</div>`;
  const l = ligasDe(S, c.pais).find((x) => x.T.tabla.some((t) => t.nombre === n));
  let puesto = '';
  if (l) { const tb = tablaHasta(l.T, vistasDe(l.T, S), reglasDe(S, c.pais).puntosVictoria), i = tb.findIndex((t) => t.nombre === n); puesto = `${i + 1}.º en ${l.grupo === 'Primera' ? 'Primera' : l.grupo} · ${tb[i].pts} pts`; }
  const real = l ? puestoReal(c.pais, S.anio, n) : null;
  const t = entrenadorHoy(c);
  const plantilla = c.jugadores.slice().sort((a, b) => b.niv - a.niv);
  const palm = palmaresDe(n, null);
  return `<div class="carta-identidad carta-club"><div class="carta-emblema emblema-club" aria-hidden="true">${escudo(n)}<small>CLUB</small></div><div class="arriba"><div><div class="sub">${esc(c.pais)} · ${esc(c.grupo || '')}${(() => { let e = null; try { e = Mundo.estadioDe(n, S.anio + 1); } catch (er) { /* sin dato */ } e = e || info.estadio; return e ? ' · 🏟 ' + esc(e) : ''; })()}</div><h1>${info.c1 ? `<span class="escudo" aria-hidden="true" style="background:linear-gradient(90deg, ${info.c1} 50%, ${info.c2} 50%)"></span>` : ''}${esc(n)}</h1></div>${botonesHoja('c', n)}</div></div>`
    + `<div class="cifras"><div><small>Puesto</small><b>${puesto ? puesto.split(' ')[0] : '–'}</b></div><div><small>Prestigio</small><b>${c.prestigio}</b></div><div><small>Entrenador</small><b style="font-size:14px">${t ? (`<button type="button" class="nombre" data-e="${esc(t.nombre)}" data-ec="${esc(n)}">${esc(sinApodo(t.nombre))}</button>`) : '–'}</b></div></div>`
    + (puesto ? `<div class="sub">${esc(puesto)}${real && real !== +puesto.split('.')[0] ? marcaDif(`Puesto real al final: ${real}.º`) : ''}</div>` : '')
    + (() => { const d = l && (l.T.tabla.find((x) => x.nombre === n) || {}).dibujo; return d ? `<div class="sub">Juega con un <b>${esc(d)}</b>${DIBUJO_TXT[d] ? `: ${DIBUJO_TXT[d]}` : ''}</div>` : ''; })()
    + (l ? formaClub(l, n, c.pais) : '')
    + `<div class="palmares"><span class="rotulo">Palmarés en esta partida</span>${palm || '<div><span class="vacio">Todavía sin títulos.</span><span></span></div>'}</div>`
    + presidenteClub(c)
    + objetivoClub(c, l)
    + dineroClub(c)
    + archivoOnce(n, c.pais)
    + fichaRelevoMercado(n, true)
    + historialClub(n, c.pais)
    + apodosHtml(apodosClub(n))
    + simbolosClub(n, c)
    + caraACara(n, c.pais)
    + bestiasHtml(n)
    + goleadoresClub(n)
    + `<div class="palmares"><span class="rotulo">Plantilla</span>${plantilla.map((j) => `<div><span>${nombreJ(j.n)} <small>${esc(POS[j.pos] || j.pos)}</small></span><span>${nivel(j.niv)}</span></div>`).join('')}</div>`;
}
// Capitán, ídolos y villanos: quién lleva el brazalete, a quién adora la grada y a quién no perdona.
function presidenteClub(c) {
  try { const p = Mundo.presidenteDe(c, S.anio + (S.veranoHecho ? 1 : 0)) || c.presidente; if (!p) return ''; const e = Mundo.ESTILOS_PRESIDENTE[p.estilo];
    return `<div class="palmares"><span class="rotulo">Presidente</span><div><span>${esc(p.nombre)}${e ? ` <small>${esc(e)}</small>` : ''}</span><span>desde ${p.desde}</span></div></div>`; } catch (e) { return ''; }
}
const anioNacTxt = (j) => +String(j.nac || '9999').slice(0, 4);
function simbolosClub(n, c) {
  try {
    const seguidas = (j) => { let k = 0; for (let i = (j.carrera || []).length - 1; i >= 0 && j.carrera[i].club === n; i--) k++; return k; };
    const cap = c.jugadores.filter((j) => !j.relleno && seguidas(j) >= 3).sort((a, b) => (Mundo.EMBLEMAS[b.n] === n) - (Mundo.EMBLEMAS[a.n] === n) || seguidas(b) - seguidas(a) || ((b.inicio || {}).club === n && (b.carrera[0] || {}).club === n) - ((a.inicio || {}).club === n && (a.carrera[0] || {}).club === n) || anioNacTxt(a) - anioNacTxt(b))[0];
    const todos = [].concat(...M.clubes.map((x) => x.jugadores), M.libres || [], M.retirados || []);
    const idolos = todos.map((j) => { const ts = (j.carrera || []).filter((t) => t.club === n && !t.cedido); return { j, n: ts.length, g: ts.reduce((t, x) => t + (x.g || 0), 0), pj: ts.reduce((t, x) => t + (x.pj || 0), 0), niv: Math.max(0, ...ts.map((x) => x.niv || 0)) }; })
      .filter((x) => x.n >= 5 && nivel(x.niv) >= 650 && !x.j.relleno).sort((a, b) => (b.n * 12 + b.niv / 4 + b.g / 3) - (a.n * 12 + a.niv / 4 + a.g / 3)).slice(0, 5);
    const villanos = temporadas().flatMap((T) => (T.mercado || []).filter((x) => x.traicion === n && nivel(x.niv) >= 550).map((x) => ({ x, T }))).slice(-4);
    const cant = todos.filter((j) => canteraDe(j) === n && !(M.retirados || []).includes(j) && nivel(j.niv || 0) >= 600).sort((a, b) => b.niv - a.niv).slice(0, 6);
    if (!cap && !idolos.length && !villanos.length && !cant.length && !Mundo.CANTERAS[n]) return '';
    return `<div class="palmares"><span class="rotulo">Símbolos del club</span>`
      + (cap ? `<div><span>Capitán: ${nombreJ(cap.n)}</span><span>${seguidas(cap)} años</span></div>` : '')
      + idolos.map((x) => `<div><span>Ídolo: ${nombreJ(x.j.n)}</span><span>${x.n} temp. · ${x.g} goles</span></div>`).join('')
      + (Mundo.CANTERAS[n] ? '<div><span>Cantera con sello <small>sus chavales llegan más lejos</small></span><span>★</span></div>' : '')
      + cant.map((j) => { const d = buscarJugador(j.n) || {}; return `<div><span>De la cantera: ${nombreJ(j.n)}${d.club && d.club !== n ? ` <small>hoy en el ${esc(d.club)}</small>` : ''}</span><span>${nivel(j.niv)}</span></div>`; }).join('')
      + villanos.map(({ x, T }) => `<div><span>Villano: ${nombreJ(x.jugador)} <small>se fue al ${esc(x.a)}</small></span><span>${esc(x.temporada || T.temporada)}</span></div>`).join('')
      + '</div>';
  } catch (e) { return ''; }
}
// Cara a cara: el balance de liga de un club contra sus grandes rivales del país, en toda la partida.
function caraACara(n, pais) {
  try {
    const rivales = M.clubes.filter((x) => x.pais === pais && x.nombre !== n).sort((a, b) => b.prestigio - a.prestigio).slice(0, 12).map((x) => x.nombre);
    const cuenta = new Map();
    temporadas().forEach((V) => ligasDe(V, pais).forEach((l) => {
      if (!l.T || !l.T.resultados || !l.T.tabla.some((t) => t.nombre === n)) return;
      l.T.resultados.slice(0, V === S ? vistasDe(l.T, S) : l.T.resultados.length).flat().forEach((m) => {
        if (m.local !== n && m.visita !== n) return;
        const r = m.local === n ? m.visita : m.local, gf = m.local === n ? m.ga : m.gb, gc = m.local === n ? m.gb : m.ga;
        const x = cuenta.get(r) || { r, pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0, paliza: null };
        x.pj++; x.gf += gf; x.gc += gc; if (gf > gc) x.g++; else if (gf < gc) x.p++; else x.e++;
        if (gf > gc && (!x.paliza || gf - gc > x.paliza.d)) x.paliza = { d: gf - gc, txt: `${gf}-${gc} (${V.temporada})` };
        cuenta.set(r, x);
      });
    }));
    const xs = rivales.map((r) => cuenta.get(r)).filter((x) => x && x.pj >= 2).slice(0, 4);
    if (!xs.length) return '';
    return `<div class="palmares"><span class="rotulo">Cara a cara en liga · sus grandes rivales</span>${xs.map((x) => `<div><span>${botonClub(x.r)} <small>${x.pj} partidos · goles ${x.gf}-${x.gc}${x.paliza ? ` · mayor victoria ${esc(x.paliza.txt)}` : ''}</small></span><span><b>${x.g}</b> G · ${x.e} E · ${x.p} P</span></div>`).join('')}</div>`;
  } catch (e) { return ''; }
}
// Ranking mundial de clubes: por prestigio de hoy.
function rankingClubes() {
  try {
    const xs = M.clubes.filter((c) => c.division === 1).sort((a, b) => b.prestigio - a.prestigio).slice(0, 20);
    return `<div class="caja"><span class="rotulo">Ranking mundial de clubes · hoy</span>${xs.map((c, i) => `<div class="resultado"><span><span>${i + 1}. ${botonClub(c.nombre)}<small>${esc(c.pais)}${c.entrenadores && c.entrenadores[0] ? ' · ' + esc(sinApodo(c.entrenadores[0].nombre)) : ''}</small></span></span><b>${c.prestigio}</b></div>`).join('')}</div>`;
  } catch (e) { return ''; }
}
function fichaEntrenador(n, club) {
  const c = clubDe(club), t = c && (c.entrenadores || []).find((x) => x.nombre === n);
  const rasgos = [];
  if (t && t.estilo) rasgos.push(`<span class="fuerte">${esc(Motor.NOMBRE_ESTILO[t.estilo] || t.estilo)}</span>`);
  if (Motor.DIBUJO_DT[n]) rasgos.push(`<span>Su dibujo de siempre: ${esc(Motor.DIBUJO_DT[n])}</span>`);
  try { const ma = Mundo.maestro(n); if (ma) rasgos.push(`<span class="oro">${ma >= 3 ? 'Leyenda de los banquillos' : 'Gran entrenador'}: su equipo rinde más</span>`); } catch (e) { /* sin dato */ }
  try { const mn = Mundo.MANO[n]; if (mn) rasgos.push(`<span>${esc(Mundo.MANOS[mn])}</span>`); } catch (e) { /* sin dato */ }
  try { const don = Mundo.donDT(n); if (don) rasgos.push(`<span class="oro">★ Constante: ${esc(Mundo.DONES_DT[don])}</span>`); } catch (e) { /* sin dato */ }
  try { const mt = Mundo.mentorDe(n, M); if (mt) rasgos.push(`<span>Discípulo de ${esc(sinApodo(mt))}</span>`);
    const dis = Object.keys(Mundo.MENTORES).filter((k) => Mundo.MENTORES[k] === n).concat(Object.keys((M && M.mentores) || {}).filter((k) => M.mentores[k] === n)); if (dis.length) rasgos.push(`<span>Sus discípulos: ${dis.slice(0, 6).map((x) => esc(sinApodo(x))).join(', ')}</span>`); } catch (e) { /* sin dato */ }
  const mios = maestrosDe(n).slice(0, 4), alumnos = typeof MAESTROS_REALES !== 'undefined' ? Object.keys(MAESTROS_REALES).filter((k) => MAESTROS_REALES[k].some((r) => r[0] === n)) : [];
  const escuela = (mios.length ? `<div class="palmares"><span class="rotulo">De quién aprendió</span>${mios.map((r) => `<div><span>${esc(sinApodo(r[0]))}</span><span><small>${esc(lazoTxt(r))}</small></span></div>`).join('')}</div>` : '')
    + (alumnos.length ? `<div><span class="rotulo">Entrenadores que aprendieron de él</span><div class="rasgos" style="margin-top:6px">${alumnos.slice(0, 12).map((x) => `<span>${esc(sinApodo(x))}</span>`).join('')}</div></div>` : '');
  try { if (Mundo.EGOS.has(n)) rasgos.push('<span class="oro">Maneja los grandes egos: sus estrellas no le montan pulsos</span>'); } catch (e) { /* sin dato */ }
  const titular = c && c.entrenadores && c.entrenadores[0] && c.entrenadores[0].nombre === n ? c.entrenadores[0] : null;
  let vestu = '';
  if (titular) {
    const cr = titular.credito || 0, anios = titular.anios || 0;
    rasgos.push(`<span>Crédito con la directiva: ${cr >= 3 ? 'muy alto, le perdonarían un mal año' : cr >= 1.5 ? 'alto' : cr >= 0.5 ? 'justo' : anios >= 2 ? 'en la cuerda floja' : 'recién llegado, por ganarse'}</span>`);
    if (c.vendida && c.vendida.dt === n && c.vendida.anio === M.anio) rasgos.push(`<span>La directiva le vendió a ${esc(c.vendida.jugador)} este verano</span>`);
    const con = c.jugadores.filter((j) => j.conf && j.conf.dt === n), fieles = con.filter((j) => j.conf.v >= 50).sort((a, b) => b.conf.v - a.conf.v).slice(0, 5), rotos = con.filter((j) => j.conf.v <= -40).sort((a, b) => a.conf.v - b.conf.v).slice(0, 4);
    vestu = (fieles.length ? `<div><span class="rotulo">Sus hombres de confianza</span><div class="rasgos" style="margin-top:6px">${fieles.map((j) => `<span>${esc(j.n)}</span>`).join('')}</div></div>` : '')
      + (rotos.length ? `<div><span class="rotulo">No se entiende con</span><div class="rasgos" style="margin-top:6px">${rotos.map((j) => `<span>${esc(j.n)}</span>`).join('')}</div></div>` : '');
  }
  if (t && t.fisico) rasgos.push('<span>Exige mucho físico</span>');
  if (t && t.merito) rasgos.push('<span>Sienta a quien no rinde</span>');
  if (t && t.fijo) rasgos.push('<span>Intocable en el banquillo</span>');
  const nac = t && t.nac ? parseInt(String(t.nac).slice(0, 4), 10) : null;
  const palm = palmaresDe(club, null);
  return `<div class="arriba"><div><div class="sub">Entrenador · ${esc(club)}${nac ? ` · ${S.anio + 1 - nac} años` : ''}</div><h1>${esc(sinApodo(n))}</h1></div><div class="botones-hoja"><button type="button" class="redondo" data-cerrar aria-label="Cerrar">✕</button></div></div>`
    + `<div><span class="rotulo">Estilo</span><div class="rasgos" style="margin-top:6px">${rasgos.join('') || '<span>Sin rasgos documentados</span>'}</div></div>`
    + vestu
    + escuela
    + `<div class="palmares"><span class="rotulo">Títulos de su club en la partida</span>${palm || '<div><span class="vacio">Todavía sin títulos.</span><span></span></div>'}</div>`
    + `<div><button type="button" class="ficha-btn" data-c="${esc(club)}"><span>Ver el ${esc(club)}</span><span>→</span></button></div>`;
}

// ---------- Historia ----------
let histPais = 'España';
const ERAS = [
  { nombre: 'Los pioneros', desde: 1930, hasta: 1949, color: '#A0703C', figuras: 'Meazza · Zamora · Leônidas · Mundiales de Uruguay e Italia' },
  { nombre: 'Di Stéfano y la Copa de Europa', desde: 1950, hasta: 1957, color: '#7A5CC8', figuras: 'Puskás · Di Stéfano · Kubala · el Milagro de Berna' },
  { nombre: 'Llega Pelé', desde: 1958, hasta: 1969, color: '#1F9D55', figuras: 'Pelé, 17 años · el Madrid de las cinco Copas · Eusébio' },
  { nombre: 'Fútbol total', desde: 1970, hasta: 1985, color: '#DD6A1F', figuras: 'Cruyff · Beckenbauer · Müller · debuta Maradona' },
  { nombre: 'Maradona y el Milan', desde: 1986, hasta: 1999, color: '#2B86CF', figuras: 'Maradona · Van Basten · Ronaldo Nazário · la ley Bosman' },
  { nombre: 'Messi y Cristiano', desde: 2000, hasta: 2026, color: '#C2255C', figuras: 'Zidane · Ronaldinho · Messi · Cristiano · Mbappé' }
];
const eraDe = (anio) => ERAS.find((e) => anio >= e.desde && anio <= e.hasta) || ERAS[0];
// El color de la época tiñe toda la página y su nombre sale en el panel.
function ponerEra(anio) {
  const e = eraDe(anio);
  document.documentElement.style.setProperty('--rojo', e.color);
  document.documentElement.dataset.edicion = anio < 1970 ? 'radio' : anio < 1986 ? 'revista' : anio < 2000 ? 'teletexto' : 'directo';
  $('eraTxt').textContent = e.nombre;
}
// Cuadrícula de campeones: una fila por país, una columna por temporada, con los colores del club.
// Salón de la fama: los grandes que ya se retiraron en esta partida, con sus números y sus títulos.
let salonCache = { clave: '', html: '' };
function salonDatos(hasta) {
  const cand = M.retirados.filter((j) => !j.relleno && (hasta == null || j.retiro <= hasta)).map((j) => ({ j, pico: Math.max(0, ...j.carrera.map((t) => nivel(t.niv || 0))) })).filter((x) => x.pico >= 650 && x.j.carrera.length >= 3).sort((a, b) => b.pico - a.pico).slice(0, 40);
  const filas = cand.map(({ j, pico }) => {
    const pal = palmaresDe(null, j.n, true), tit = pal.filter((x) => !x[2]).length, prem = pal.filter((x) => x[2] && /Balón|Mejor jugador|FIFA/.test(x[0])).length;
    const pj = j.carrera.reduce((a, t) => a + t.pj + (t.sel ? t.sel.pj : 0), 0), g = j.carrera.reduce((a, t) => a + t.g + (t.sel ? t.sel.g : 0), 0);
    const clubes = [...new Set(j.carrera.map((t) => t.club))];
    return { j, pico, tit, prem, pj, g, clubes, puntos: pico + 12 * tit + 45 * prem + g / 12 };
  }).sort((a, b) => b.puntos - a.puntos);
  return filas;
}
function puestoSalon(n, hasta) { const i = salonDatos(hasta).findIndex((x) => x.j.n === n); return i >= 0 && i < 25 ? i + 1 : 0; }
function salonFama(ts) {
  const clave = `${M.retirados.length}|${ts.length}`;
  if (salonCache.clave === clave) return salonCache.html;
  const filas = salonDatos().slice(0, 15);
  const html = filas.length ? `<div class="caja"><span class="rotulo">Salón de la fama · los que ya se retiraron</span>${filas.map((x, i) => `<div class="resultado"><span><span>${i + 1}. ${nombreJ(x.j.n)}<small>${esc(x.clubes.slice(0, 3).join(', '))}${x.clubes.length > 3 ? '…' : ''} · se retiró en ${x.j.retiro} con ${x.j.edad} años · ${x.pj} partidos, ${x.g} goles · ${x.tit} ${x.tit === 1 ? 'título' : 'títulos'}${x.prem ? ` · ${x.prem} ${x.prem === 1 ? 'vez' : 'veces'} mejor del mundo` : ''}</small></span></span><b>${x.pico}</b></div>`).join('')}<p class="nota-pie">El número es su mejor nivel en la partida. Entran los que llegaron a 650 o más. La clasificación combina nivel, títulos, premios y goles de la partida.</p></div>` : '';
  salonCache = { clave, html };
  return html;
}
function mapaCampeones(ts) {
  const paises = paisesDe(ts[ts.length - 1]);
  const celda = (club) => { if (!club) return '<td class="vacia">–</td>'; const c = INFO.clubes[club] || {}; return `<td><button type="button" class="chip-club" data-c="${esc(club)}" title="${esc(club)}" style="background:${c.c1 || '#888'};color:${c.c2 || '#fff'};border-color:${c.c2 || '#fff'}">${esc(club.replace(/^(Real|Club|FC|AC|SC|CF|Sporting de|Atlético|Stade de|Racing de) /, '').slice(0, 3).toUpperCase())}</button></td>`; };
  const movil = ['Europa'].concat(paises).map((p) => `<details><summary>${esc(p)}</summary>${ts.map((V) => { const c = p === 'Europa' ? [V.europa].filter(Boolean) : campeonDe(V, p).campeon ? [campeonDe(V, p).campeon] : campeonDe(V, p).campeones.map((x) => x.club); return `<div><span>${V.temporada}</span><span>${c.length ? c.map(botonClub).join(' ') : '–'}</span></div>`; }).join('')}</details>`).join('');
  return `<div class="caja" style="margin:18px 0"><span class="rotulo">Mapa de campeones</span><div class="mapa-movil">${movil}</div><div class="mapa-escritorio" style="overflow-x:auto"><table class="mapa"><thead><tr><th></th>${ts.map((V) => `<th>${V.temporada.slice(2)}</th>`).join('')}</tr></thead><tbody>
    <tr><th>Europa</th>${ts.map((V) => celda(V.europa)).join('')}</tr>
    ${[['recopa', 'Recopa'], ['uefa', 'UEFA'], ['super', 'Supercopa'], ['liber', 'Libertadores'], ['inter', 'Intercont.']].filter(([id]) => ts.some((V) => campeonOtra(V, id))).map(([id, t]) => `<tr><th>${t}</th>${ts.map((V) => celda(campeonOtra(V, id))).join('')}</tr>`).join('')}
    ${paises.map((p) => `<tr><th>${esc(p)}</th>${ts.map((V) => { const c = campeonDe(V, p); return celda(c.campeon || (c.campeones[0] || {}).club); }).join('')}</tr>`).join('')}</tbody></table></div><p class="nota-pie">Toca un escudo para ver el club.</p></div>`;
}
// Mejor jugador del mundo y máximo goleador de cada temporada.
function premiosPorAnio(ts) {
  return `<div class="caja"><span class="rotulo">Premios de cada año</span><table class="tabla"><thead><tr><th style="text-align:left">Año</th><th>Mejor del mundo</th><th>Goleador</th></tr></thead><tbody>${ts.slice().reverse().map((V) => { const pm = premiosMundo(V); return `<tr><td>${V.temporada}</td><td>${pm.ganadorMejor ? `${nombreJ(pm.ganadorMejor.nombre)}${pm.nombreMejor !== 'Mejor jugador del mundo' ? ` <small>${esc(pm.nombreMejor)}</small>` : ''}` : '–'}</td><td>${pm.goleador ? `${nombreJ(pm.goleador.nombre)} <small>${pm.goleador.g}</small>` : '–'}</td></tr>`; }).join('')}</tbody></table></div>`;
}
// Diario de la partida: todo lo que fue pasando, lo último primero.
function diarioHtml() {
  const xs = teletipo.slice(0, 40);
  return xs.length ? `<details class="diario"><summary><span class="rotulo">Diario de la partida</span> <small>${teletipo.length} entradas</small></summary>${xs.map((x) => `<div class="resultado"><span>${esc(x.texto)}<small>${esc(x.temporada)} · ${esc(x.cuando)}</small></span></div>`).join('')}</details>` : '';
}
// Tabla de todos los años de la partida en la primera de un país.
function clasificacionHistorica(ts) {
  const t = new Map();
  ts.forEach((V) => ligasDe(V, histPais).filter((l) => l.nivel === 1).forEach((l) => {
    tablaHasta(l.T, l.T.resultados.length, reglasDe(V, histPais).puntosVictoria).forEach((x, i) => {
      const y = t.get(x.nombre) || { nombre: x.nombre, temp: 0, pj: 0, pts: 0, gf: 0, tit: 0 };
      y.temp++; y.pj += x.pj; y.pts += x.pts; y.gf += x.gf; if (i === 0 && campeonDe(V, histPais).campeon === x.nombre) y.tit++;
      t.set(x.nombre, y);
    });
  }));
  const xs = [...t.values()].sort((a, b) => b.pts - a.pts).slice(0, 12);
  return `<div class="caja"><span class="rotulo">Clasificación histórica · ${esc(histPais)}</span>${xs.length ? `<table class="tabla"><thead><tr><th style="text-align:left">#</th><th>Club</th><th>Temp.</th><th>Ligas</th><th>Pts</th></tr></thead><tbody>${xs.map((x, i) => `<tr><td>${i + 1}</td><td>${botonClub(x.nombre)}</td><td>${x.temp}</td><td>${x.tit || ''}</td><td class="pts">${x.pts}</td></tr>`).join('')}</tbody></table>` : '<div class="vacio">Sin liga de primera.</div>'}</div>`;
}
// Los clubes con más títulos de la partida en todo el mundo.
function palmaresClubes(ts) {
  const t = new Map(), suma = (club, campo) => { if (!club) return; const y = t.get(club) || { club, eu: 0, liga: 0, copa: 0 }; y[campo]++; t.set(club, y); };
  europaConCanon(ts).forEach((V) => suma(V.europa, 'eu'));
  ts.forEach((V) => { paisesDe(V).forEach((p) => { suma(campeonDe(V, p).campeon, 'liga'); const C = copaDe(V, p); if (C) suma(C.campeon, 'copa'); }); });
  const xs = [...t.values()].sort((a, b) => (b.eu * 3 + b.liga * 2 + b.copa) - (a.eu * 3 + a.liga * 2 + a.copa)).slice(0, 12);
  return `<div class="caja"><span class="rotulo">Palmarés mundial de clubes</span><table class="tabla"><thead><tr><th style="text-align:left">#</th><th>Club</th><th>Europa</th><th>Ligas</th><th>Copas</th></tr></thead><tbody>${xs.map((x, i) => `<tr><td>${i + 1}</td><td>${botonClub(x.club)}</td><td>${x.eu || ''}</td><td>${x.liga || ''}</td><td>${x.copa || ''}</td></tr>`).join('')}</tbody></table><p class="nota-pie">Europa incluye los títulos anteriores al inicio. Ligas y copas cuentan lo jugado.</p></div>`;
}
// Precio de un traspaso (millones de euros).
const precioTxt = (v) => (v >= 1 ? `${String(v).replace('.', ',')} millones` : `${Math.round(v * 1000).toLocaleString('es-ES')} mil`) + ' €';
// El traspaso más caro hasta la temporada V (sin contarla si antes = true).
function recordFichaje(ts, hasta) {
  let m = null;
  ts.forEach((V) => { if (hasta && V.anio >= hasta.anio) return; (V.mercado || []).forEach((x) => { if (x.precio && (!m || x.precio > m.precio)) m = Object.assign({ V }, x); }); });
  return m;
}
// Duelos de época: dos cracks que se reparten el podio del gran premio año tras año (como Messi y Cristiano).
function duelosDe(ts) {
    const cerr = ts.filter((V) => cerradaV(V)), pares = new Map();
    cerr.forEach((V) => {
      const pd = premiosMundo(V).podio || []; if (pd.length < 2) return;
      for (let i = 0; i < pd.length; i++) for (let k = i + 1; k < pd.length; k++) {
        const [a, b] = [pd[i], pd[k]].sort((x, y) => (x.nombre < y.nombre ? -1 : 1)), clave = a.nombre + '|' + b.nombre;
        const d = pares.get(clave) || { a: a.nombre, b: b.nombre, anios: 0, pa: 0, pb: 0, ga: 0, gb: 0, desde: V.temporada, hasta: V.temporada };
        d.anios++; d.hasta = V.temporada; d.ga += a.g || 0; d.gb += b.g || 0;
        if (pd[0].nombre === a.nombre) d.pa++; else if (pd[0].nombre === b.nombre) d.pb++;
        pares.set(clave, d);
      }
    });
    return [...pares.values()].filter((d) => d.anios >= 3).sort((x, y) => y.anios - x.anios || (y.pa + y.pb) - (x.pa + x.pb));
}
function duelosCracks(ts) {
  try {
    const xs = duelosDe(ts).slice(0, 5);
    if (!xs.length) return '';
    return `<div class="caja"><span class="rotulo">Duelos de época</span>${xs.map((d) => `<div class="resultado"><span><span>${nombreJ(d.a)} <small>contra</small> ${nombreJ(d.b)}<small>${d.anios} años juntos en el podio (${esc(d.desde)} a ${esc(d.hasta)}) · goles en esos años: ${d.ga} a ${d.gb}</small></span></span><b>${d.pa} – ${d.pb}</b></div>`).join('')}<p class="nota-pie">El marcador son los grandes premios (Balón de Oro o mejor del mundo) que ganó cada uno mientras duró el duelo.</p></div>`;
  } catch (e) { return ''; }
}
// Récords de la partida: las marcas que hay que batir. Se calculan del archivo, no cambian nada.
// La fila de BASE de Di Stéfano arranca en 1958. El Madrid documenta su llegada en 1953.
const ESTANCIAS_PREVIAS = new Map([
  ['Alfredo Di Stéfano|1926-07-04', ['Real Madrid', 1953, 1957]],
]);
function temporadasPrevias(jugador, club) {
  const etapa = ESTANCIAS_PREVIAS.get(jugador.n + '|' + jugador.nac);
  if (!etapa || etapa[0] !== club) return 0;
  return Math.max(0, Math.min(etapa[2], anioInicio - 1) - etapa[1] + 1);
}
function recordsPartida(ts, hasta) {
  const cerr = ts.filter((V) => cerradaV(V) && (!hasta || V.anio <= hasta.anio)), tope = hasta ? hasta.anio : 9999;
  if (!cerr.length) return '';
  const todos = M.clubes.flatMap((c) => c.jugadores).concat(M.libres, M.retirados).filter((j) => !j.relleno && !esFicticio(j.n) && (j.carrera || []).length);
  const filas = [], fila = (titulo, quien, dato) => filas.push(`<div class="resultado"><span><span>${quien}<small>${esc(titulo)}</small></span></span><b>${esc(dato)}</b></div>`);
  let mg = null, mp = null, mf = null, mn = null, mc = null;
  todos.forEach((j) => {
    let pj = 0; const porClub = new Map();
    j.carrera.forEach((t) => {
      if (+t.temporada.slice(0, 4) > tope) return;
      pj += t.pj; porClub.set(t.club, (porClub.get(t.club) || 0) + 1);
      if (t.g && (!mg || t.g > mg.v || (t.g === mg.v && t.temporada < mg.t.temporada))) mg = { j, v: t.g, t };
      if (t.niv && (!mn || t.niv > mn.v)) mn = { j, v: t.niv, t };
    });
    if (!mp || pj > mp.v) mp = { j, v: pj };
    porClub.forEach((v, club) => {
      const previas = temporadasPrevias(j, club);
      if (!mf || v + previas > mf.v) mf = { j, v: v + previas, club, previas };
    });
    const clubes = porClub.size; if (!mc || clubes > mc.v) mc = { j, v: clubes };
  });
  if (mg) fila(`Más goles en una temporada · ${mg.t.club}, ${mg.t.temporada}`, nombreJ(mg.j.n), `${mg.v} goles`);
  if (mn) fila(`Mejor nivel alcanzado · ${mn.t.club}, ${mn.t.temporada}`, nombreJ(mn.j.n), `${nivel(mn.v)}`);
  if (mp && mp.v) fila('Más partidos jugados', nombreJ(mp.j.n), `${mp.v} partidos`);
  if (mf && mf.v > 4) fila(`Más temporadas en un club · ${mf.club}`, nombreJ(mf.j.n), `${mf.v} temporadas${mf.previas ? ` (${mf.previas} anteriores al inicio)` : ''}`);
  if (mc && mc.v > 2) fila('Más clubes en su carrera', nombreJ(mc.j.n), `${mc.v} clubes`);
  let pleno = null; cerr.forEach((V) => plenosDe(V).forEach((x) => { if (!pleno || x.t.length > pleno.t.length) pleno = Object.assign({ temporada: V.temporada }, x); }));
  if (pleno) fila(`Más títulos en una temporada · ${pleno.temporada} (${pleno.nombre})`, botonClub(pleno.club), `${pleno.t.length} títulos`);
  const caro = recordFichaje(cerr);
  if (caro) fila(`Fichaje más caro · ${caro.de} → ${caro.a}, ${caro.temporada}`, nombreJ(caro.jugador), precioTxt(caro.precio));
  // Premios: quién ha sido más veces el mejor del mundo y el máximo goleador.
  const veces = (f) => { const m = new Map(); cerr.forEach((V) => { const n = f(premiosMundo(V)); if (n) m.set(n, (m.get(n) || 0) + 1); }); return [...m.entries()].sort((a, b) => b[1] - a[1])[0]; };
  const bo = veces((pm) => pm.ganadorMejor && pm.ganadorMejor.nombre), go = veces((pm) => pm.goleador && pm.goleador.nombre);
  if (bo && bo[1] > 1) fila('Más veces mejor jugador del mundo', nombreJ(bo[0]), `${bo[1]} veces`);
  if (go && go[1] > 1) fila('Más veces máximo goleador del mundo', nombreJ(go[0]), `${go[1]} veces`);
  const dts = new Map(); cerr.forEach((V) => { const t = entrenadorDelAnio(V); if (t) dts.set(t.nombre, (dts.get(t.nombre) || 0) + 1); });
  const dt = [...dts.entries()].sort((x, y) => y[1] - x[1])[0];
  if (dt && dt[1] > 1) fila('Más veces entrenador del año', esc(sinApodo(dt[0])), `${dt[1]} veces`);
  // Rachas de clubes: ligas seguidas y Copas de Europa seguidas.
  const racha = (serie, campeones) => {
    const activas = new Map(), maximas = new Map();
    serie.forEach((V) => {
      const ganan = new Set(campeones(V).filter(Boolean));
      for (const club of activas.keys()) if (!ganan.has(club)) activas.delete(club);
      ganan.forEach((club) => {
        const v = (activas.get(club) || 0) + 1;
        activas.set(club, v);
        if (!maximas.has(club) || v > maximas.get(club).v) maximas.set(club, { club, v, hasta: V.temporada });
      });
    });
    const max = Math.max(1, ...Array.from(maximas.values(), (r) => r.v));
    return [...maximas.values()].filter((r) => r.v === max && max > 1);
  };
  racha(cerr, (V) => paisesDe(V).map((p) => campeonDe(V, p).campeon)).forEach((r) =>
    fila(`Más ligas seguidas · hasta ${r.hasta}`, botonClub(r.club), `${r.v} seguidas`));
  racha(europaConCanon(cerr), (V) => [V.europa]).forEach((r) =>
    fila(`Más Copas de Europa seguidas · hasta ${r.hasta} · incluye canon previo`, botonClub(r.club), `${r.v} seguidas`));
  return filas.length ? `<div class="caja"><span class="rotulo">Récords de la partida</span>${filas.join('')}</div>` : '';
}
// Goles de toda la partida, en todos los clubes, de activos y retirados.
function goleadoresHistoricos() {
  const xs = M.clubes.flatMap((c) => c.jugadores.map((j) => ({ j, club: c.nombre, activo: true }))).concat(M.libres.map((j) => ({ j, club: 'sin club', activo: true })), M.retirados.map((j) => ({ j, club: 'retirado', activo: false })))
    .map((x) => Object.assign(x, { g: (x.j.carrera || []).reduce((s2, t) => s2 + t.g, 0), pj: (x.j.carrera || []).reduce((s2, t) => s2 + t.pj, 0) }))
    .filter((x) => x.g > 0 && !x.j.relleno && !esFicticio(x.j.n)).sort((a, b) => b.g - a.g).slice(0, 12);
  return `<div class="caja"><span class="rotulo">Goleadores históricos de la partida</span>${xs.map((x, i) => goleadorFila({ nombre: x.j.n, club: x.club }, i, x.g, `${x.pj} partidos`)).join('') || '<div class="vacio">Todavía no hay goles.</div>'}</div>`;
}
// Un capítulo solo se abre con el verano del año terminado en nueve ya visto.
// Se reconstruye del archivo de la partida: no añade estado ni modifica resultados.
function libroDecadas(ts) {
  const finales = ts.filter((V) => V.anio % 10 === 9 && V.veranoHecho).slice().reverse();
  if (!finales.length) return '';
  const parrafo = (texto) => `<p>${esc(texto)}</p>`;
  const contar = (xs) => {
    const cuenta = new Map();
    xs.filter(Boolean).forEach((n) => cuenta.set(n, (cuenta.get(n) || 0) + 1));
    return [...cuenta].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'));
  };
  const dominio = (xs, titulo) => {
    const orden = contar(xs);
    if (!orden.length) return `${titulo}: no se disputó en los años recogidos.`;
    const lideres = orden.filter((x) => x[1] === orden[0][1]);
    return `${titulo}: ${lista(lideres.map(([n]) => n))} ${lideres.length > 1 ? 'compartieron el mando' : 'mandó'} con ${orden[0][1]} títulos. El palmarés quedó así: ${orden.map(([n, t]) => `${n} (${t})`).join(', ')}.`;
  };
  return `<section class="libro-decadas" aria-label="El libro de la década"><h2>El libro de la década</h2>${finales.map((finDecada) => {
    const desde = finDecada.anio - 9;
    const anos = ts.filter((V) => V.anio >= desde && V.anio <= finDecada.anio);
    const paises = [...new Set(anos.flatMap(paisesDe))];
    const jugadores = new Map();
    anos.forEach((V) => figurasDe(V).forEach((x) => {
      const j = jugadores.get(x.nombre) || { nombre: x.nombre, g: 0, pj: 0, nota: 0, valoradas: 0 };
      j.g += x.g; j.pj += x.pj;
      if (x.pj >= 15 && Number.isFinite(x.notaTemp)) { j.nota += x.notaTemp * x.pj; j.valoradas += x.pj; }
      jugadores.set(x.nombre, j);
    }));
    const todos = [...jugadores.values()];
    const mejores = todos.filter((j) => j.valoradas).sort((a, b) => b.nota / b.valoradas - a.nota / a.valoradas || b.valoradas - a.valoradas || a.nombre.localeCompare(b.nombre, 'es')).slice(0, 3);
    const goleadores = todos.filter((j) => j.g > 0).sort((a, b) => b.g - a.g || a.nombre.localeCompare(b.nombre, 'es'));
    const maximos = goleadores.filter((j) => j.g === goleadores[0].g);
    const novedades = anos.flatMap((V) => (V.novedades || []).map((x) => ({ ...x, temporada: V.temporada })));
    const joyas = novedades.filter((x) => x.tipo === 'joya').sort((a, b) => (b.tec - b.real) - (a.tec - a.real) || b.tec - a.tec);
    const sorpresa = joyas[0];
    const mundiales = anos.filter((V) => V.R.MU).map((V) => `${V.R.MU.anio}: ${V.R.MU.campeon}`);
    const sucesos = [
      ['insignia', 'Las insignias', (x) => `${x.jugador} ganó ${x.nombre} (${GRADO_TXT[x.grado] || 'sin grado'}, ${x.club})`],
      ['joya', 'Las joyas', (x) => `${x.jugador} despegó en el ${x.club} a los ${x.edad} años`],
      ['lesion', 'Las lesiones graves', (x) => `${x.jugador}, del ${x.club}, cayó de nivel ${nivel(x.niv)} a ${nivel(x.queda)}`],
      ['rivalidad', 'Las rivalidades', (x) => `${x.a} (${x.clubA}) y ${x.b} (${x.clubB}) iniciaron su duelo`],
      ['regreso', 'Los regresos', (x) => `${x.jugador} recuperó su nivel en el ${x.club}`],
      ['desarrollo-lento', 'Jóvenes que necesitaron minutos', (x) => `${x.jugador} jugó el ${x.porcentaje} % de los minutos en ${x.temporadas} temporadas`],
      ['desarrollo-reactivado', 'Retomaron su desarrollo', (x) => `${x.jugador} recuperó el ritmo en el ${x.club}`],
      ['fiesta', 'Los que llegaron fuera de forma', (x) => `${x.jugador} (${x.club}) volvió del verano fuera de forma`]
    ].map(([tipo, titulo, relatar]) => {
      // De las insignias solo las grandes (oro y excepcional): las demás son cientos por década.
      const xs = novedades.filter((x) => x.tipo === tipo && (tipo !== 'insignia' || x.grado >= 2) && (tipo !== 'lesion' || x.niv >= 870));
      return `<details class="decada-sucesos"><summary>${titulo} · ${xs.length}</summary>${xs.length ? anos.map((V) => {
        const noticias = xs.filter((x) => x.temporada === V.temporada);
        return noticias.length ? parrafo(`${V.temporada}: ${noticias.map(relatar).join('; ')}.`) : '';
      }).join('') : parrafo('No se registraron en estos años.')}</details>`;
    }).join('');
    return `<details class="decada"><summary><span class="rotulo">Crónica de ${desde}–${finDecada.anio + 1}</span><strong>Los años ${desde}</strong><span>${anos[0].temporada} — ${finDecada.temporada}</span></summary><article class="decada-pagina">
      ${parrafo(`Así se escribió esta década en tu partida: ${anos.length} temporadas, de ${anos[0].temporada} a ${finDecada.temporada}.${anos.length < 10 ? ' Es un capítulo parcial: la partida comenzó con la década ya en marcha.' : ''}`)}
      <h3>Los dueños del balón</h3>${paises.map((p) => parrafo(dominio(anos.flatMap((V) => {
        const c = campeonDe(V, p); return c.campeon ? [c.campeon] : c.campeones.map((x) => x.club);
      }), p))).join('')}
      ${parrafo(dominio(anos.map((V) => V.europa), 'Copa de Europa'))}
      ${parrafo(mundiales.length ? `Los Mundiales coronaron a estas selecciones: ${mundiales.join('; ')}.` : 'No se disputaron Mundiales en los años recogidos.')}
      <h3>Los nombres de la década</h3>
      ${parrafo(mejores.length ? `Los tres mejores por nota media ponderada por partidos fueron ${lista(mejores.map((j, i) => `${i + 1}. ${j.nombre} (${(j.nota / j.valoradas).toFixed(2)})`))}.` : 'No hay notas suficientes para elegir a los tres mejores.')}
      ${parrafo(maximos.length ? `${lista(maximos.map((j) => j.nombre))} ${maximos.length > 1 ? 'compartieron el primer puesto goleador' : 'fue el máximo goleador'} con ${maximos[0].g} goles.` : 'No se registraron goles.')}
      <p class="nota-pie">Se cuentan jugadores de ligas de primera y sus goles con clubes. La nota usa temporadas con al menos 15 partidos; los empates se ordenan por partidos valorados.</p>
      <h3>La mayor sorpresa</h3>${parrafo(sorpresa ? `${sorpresa.jugador} fue la joya que más se alejó de su techo real: irrumpió en el ${sorpresa.club} en ${sorpresa.temporada}, a los ${sorpresa.edad} años. Su techo en la partida llegó a ${nivel(sorpresa.tec)}. Así se elige la sorpresa de este capítulo.` : 'No se registraron joyas inesperadas: esta década no tiene una mayor sorpresa entre las novedades.')}
      <h3>Las huellas que quedaron</h3>${sucesos}
    </article></details>`;
  }).join('')}</section>`;
}
const cacheRemontadas = new WeakMap();
function remontadasDelAnio(V) {
  if (cacheRemontadas.has(V)) return cacheRemontadas.get(V);
  const recuerdos = [];
  for (const pais of paisesDe(V)) {
    for (const L of ligasDe(V, pais).filter((l) => l.nivel === 1)) {
      L.T.resultados.forEach((jornada, j) => jornada.forEach((m) => {
        if (m.ga === m.gb) return;
        const visitante = m.gb > m.ga;
        let ventaja = 0, peor = 0, decisivo;
        const goles = golesRadio(m).sort((a, b) => a.min - b.min);
        if (goles.length !== m.ga + m.gb) return;
        for (const gol of goles) {
          ventaja += Boolean(gol.lado) === visitante ? 1 : -1;
          peor = Math.min(peor, ventaja);
          if (ventaja === 1 && Boolean(gol.lado) === visitante) decisivo = gol;
        }
        if (peor < 0 && decisivo && ventaja === Math.abs(m.ga - m.gb)) {
          recuerdos.push({ m, club: visitante ? m.visita : m.local, margen: -peor, gol: decisivo,
            comp: `${L.grupo} · ${pais} · J${j + 1} · ${V.temporada}` });
        }
      }));
    }
  }
  const mejores = recuerdos.sort(ordenRemontada).slice(0, 3);
  cacheRemontadas.set(V, mejores);
  return mejores;
}
function ordenRemontada(a, b) {
  return b.margen - a.margen || b.gol.min - a.gol.min;
}
function memoriasRemontada(ts) {
  const top = ts.flatMap(remontadasDelAnio).sort(ordenRemontada).slice(0, 3);
  if (!top.length) return '';
  return `<section class="remontadas"><h2>Las grandes remontadas</h2><div>${top.map(({ m, club, margen, gol, comp }) =>
    `<button type="button" data-partido="${regP(m, comp)}"><small>${esc(comp)}</small><strong>${esc(m.local)} ${m.ga}–${m.gb} ${esc(m.visita)}</strong>
    <span>${esc(club)} perdía por ${margen} ${margen === 1 ? 'gol' : 'goles'}. ${esc(gol.quien)} marcó el gol de la victoria en el ${gol.min}′.</span></button>`).join('')}</div></section>`;
}

function pintarHistoria() {
  const ts = temporadas().filter(cerradaV);
  // La era la marca quien domina la partida: cada Copa de Europa vale tres ligas.
  const puntos = new Map();
  ts.forEach((V) => { if (V.europa) puntos.set(V.europa, (puntos.get(V.europa) || 0) + 3); paisesDe(V).forEach((p) => { const c = campeonDe(V, p).campeon; if (c) puntos.set(c, (puntos.get(c) || 0) + 1); }); });
  const dom = [...puntos].sort((a, b) => b[1] - a[1])[0];
  const era = eraDe(S ? S.anio : anioInicio);
  let colorEra = 'var(--rojo)', titulo = era.nombre, subt = `La partida empieza en ${Mundo.temporadaTxt(anioInicio)}. Los colores cambiarán con quien domine.`;
  if (dom) {
    const info = INFO.clubes[dom[0]] || {};
    const claro = (h) => /^#?[EFef][0-9A-Fa-f]/.test(String(h || '').replace('#', '')) ;
    colorEra = info.c1 && !claro(info.c1) ? info.c1 : info.c2 || 'var(--rojo)';
    const eu = ts.filter((V) => V.europa === dom[0]).length, ligas = ts.filter((V) => paisesDe(V).some((p) => campeonDe(V, p).campeon === dom[0])).length;
    titulo = `La era del ${dom[0]}`;
    subt = `${eu ? `${eu} ${eu === 1 ? 'Copa' : 'Copas'} de Europa` : ''}${eu && ligas ? ' y ' : ''}${ligas ? `${ligas} ${ligas === 1 ? 'liga' : 'ligas'}` : ''} en ${ts.length} ${ts.length === 1 ? 'temporada' : 'temporadas'}.`;
  }
  const paises = S ? paisesDe(S) : ['España'];
  if (!paises.includes(histPais)) histPais = 'España';
  const filas = ts.map((V) => {
    const c = campeonDe(V, histPais), real = campeonRealDe(histPais, V.anio);
    const liga = c.campeon ? esc(c.campeon) + marcaSi(c.campeon, real) : c.campeones.length ? c.campeones.map((x) => esc(x.club)).join(', ') : '–';
    return `<tr><td><button type="button" class="nombre" data-ver="${temporadas().indexOf(V)}">${V.temporada}</button></td><td>${liga}</td><td>${V.europa ? esc(V.europa) + marcaSi(V.europa, EUROPA_REAL[V.anio]) : '–'}</td></tr>`;
  }).join('');
  const R = M.records, recs = [];
  if (R.liga) recs.push(`<div class="record"><span>RÉCORD DE GOLES EN UNA LIGA</span><b>${esc(R.liga.quien)}, ${R.liga.g} goles (${esc(R.liga.temporada)})</b>${marcaDif(`Récord real de la época: ${Mundo.RECORD_REAL_LIGA.quien}, ${Mundo.RECORD_REAL_LIGA.goles} en ${Mundo.RECORD_REAL_LIGA.temporada}`)}</div>`);
  if (R.equipoPts) recs.push(`<div class="record"><span>MÁS PUNTOS EN UNA LIGA ESPAÑOLA</span><b>${esc(R.equipoPts.club)}, ${R.equipoPts.pts} puntos</b><small>${esc(R.equipoPts.temporada)}</small></div>`);
  if (R.equipoGoles) recs.push(`<div class="record"><span>MÁS GOLES DE UN EQUIPO EN UNA LIGA ESPAÑOLA</span><b>${esc(R.equipoGoles.club)}, ${R.equipoGoles.gf} goles</b><small>${esc(R.equipoGoles.temporada)}</small></div>`);
  if (R.partido) recs.push(`<div class="record"><span>GOLES EN UN PARTIDO</span><b>${esc(R.partido.quien)}, ${R.partido.g} goles</b><small>${esc(R.partido.partido)}, ${esc(R.partido.temporada)}</small></div>`);
  const momentos = ts.slice().reverse().flatMap((V) => divergencias(V)).slice(0, 15);
  const archivo = ts.filter((V) => V.veranoHecho).slice().reverse();
  $('s-historia').innerHTML = `<div class="era-cab" style="border-bottom-color:${colorEra}"><div class="rotulo" style="color:${colorEra === 'var(--rojo)' ? 'var(--rojo-txt)' : 'var(--gris)'}">${Mundo.temporadaTxt(anioInicio)} — hoy</div><h1>${esc(titulo)}</h1><p>${esc(subt)}</p></div>`
    + (archivo.length ? `<div class="caja"><span class="rotulo">Informes de temporada</span>${exportarResumenHtml(null, archivo)}</div>` : '')
    + `<div class="columnas"><div class="caja"><div class="fila-sel"><span class="rotulo">Campeones</span><select class="desplegable" data-accion="hpais" aria-label="Liga">${paises.map((p) => `<option${p === histPais ? ' selected' : ''}>${esc(p)}</option>`).join('')}</select></div>
        ${ts.length ? `<table class="campeones"><thead><tr><th>Año</th><th>${esc(histPais)}</th><th>Europa</th></tr></thead><tbody>${filas}</tbody></table><p class="nota-pie">Toca un año para ver ese año en Competiciones.</p>` : '<div class="vacio">La primera temporada todavía se está jugando.</div>'}</div>
      <div class="caja">${recs.join('') || '<div class="vacio">Los récords se apuntan al terminar cada temporada.</div>'}
        <span class="rotulo" style="margin-top:8px">Momentos que cambiaron la historia</span>
        ${momentos.length ? momentos.map((m) => `<div class="momento"><b>${esc(m.titulo)}</b>${marcaDif(m.real)}</div>`).join('') : '<div class="vacio">De momento, la historia va como fue.</div>'}</div></div>`
    + (ts.length > 1 ? `<section><label>Hemeroteca de temporada <select class="desplegable" data-accion="archivo-promesas">${ts.slice(1).reverse().map((t) => `<option value="${t.anio}">${esc(t.temporada)}</option>`).join('')}</select></label><div id="archivo-promesas">${hemeroteca(ts.at(-1)) || 'Sin promesas documentadas.'}</div></section>` : '')
    + (ts.length ? `<section class="vispera-cierre"><h2>Revivir una última jornada</h2>
      <label>Temporada <select class="desplegable" data-accion="fecha-cierre">${ts.slice().reverse().map((t) => `<option value="${t.anio}">${esc(t.temporada)}</option>`).join('')}</select></label>
      <div id="archivo-cierre">${botonesArchivoCierre(ts.at(-1))}</div></section>` : '')
    + memoriasRemontada(ts)
    + lineaTiempo(ts)
    + (ts.length ? `<details class="caja galeria-portadas"><summary><span class="rotulo">Portadas de cada temporada</span> <small>${ts.length}</small></summary><div class="portadas">${ts.slice().reverse().map((V) => portadaHtml(V, true)).join('')}</div></details>` : '')
    + libroDecadas(ts)
    + mundialesHistoria()
    + (ts.length ? mapaCampeones(ts) + `<div class="columnas">${clasificacionHistorica(ts)}${palmaresClubes(ts)}${goleadoresHistoricos()}${premiosPorAnio(ts)}${recordsPartida(ts)}${duelosCracks(ts)}${rankingClubes()}${dinastiasHtml(ts)}${partidosLeyenda(ts)}${salonFama(ts)}${oncesHtml(ts)}${promesasHtml(ts)}</div>` : '')
    + diarioHtml();
}

// ---------- Inicio: la línea del tiempo ----------
let anioSel = ANIO_DEFECTO, hayGuardada = false;
const anioElegido = () => anioSel;
const LAMINAS_INICIO = {
  radio: ['portada-programa.webp', 'Un futbolista corre tras el balón de cuero delante de la grada'],
  revista: ['portada-1970.webp', 'Un centrocampista de naranja protege el balón de dos rivales'],
  teletexto: ['portada-1986.webp', 'Un atacante de camiseta celeste regatea entre defensores'],
  directo: ['portada-2000.webp', 'Un remate a la luz de los focos, con la portería al fondo']
};

function pintarInicio() {
  // Se elige una época, no un año: la partida arranca en la primera temporada de la época que tenga datos.
  const sel = eraDe(anioSel);
  const opciones = ERAS.map((e) => ({ e, primero: ANIOS.find((a) => a >= e.desde && a <= e.hasta) }));
  opciones.sort((a, b) => Number(a.primero == null) - Number(b.primero == null));
  $('eras').innerHTML = opciones.map(({ e, primero }) => {
    return `<button type="button" class="era" data-era="${esc(e.nombre)}" style="--e:${e.color}" aria-pressed="${e === sel}"${primero == null ? ' disabled' : ''}><span class="anios-era">${e.desde}–${String(Math.min(e.hasta, 2026)).slice(2)}</span><b>${esc(e.nombre)}</b><small>${esc(e.figuras)}</small><span class="estado">${primero == null ? 'Próximamente' : `Empieza en ${Mundo.temporadaTxt(primero)}`}</span></button>`;
  }).join('');
  ponerEra(anioSel);
  const [lamina, texto] = LAMINAS_INICIO[document.documentElement.dataset.edicion];
  const imagen = $('laminaInicio');
  imagen.src = 'css/' + lamina;
  imagen.alt = 'Ilustración. ' + texto;
  $('inicioAnio').textContent = anioSel;
  $('inicioEra').textContent = sel.nombre;
  $('empezar').textContent = `${hayGuardada ? 'Nueva partida' : 'Empezar'} en ${Mundo.temporadaTxt(anioSel)}`;
  $('empezarCierre').textContent = hayGuardada ? 'Nueva partida y simular la primera temporada' : 'Simular la primera temporada';
  $('seguirPartida').hidden = !hayGuardada;
  if (hayGuardada && S) $('seguirPartida').textContent = `Continuar · ${S.temporada} · ${eraDe(S.anio).nombre}`;
  try { $('constantes').checked = localStorage.getItem('universo-futbol-constantes') !== 'no'; } catch (e) { /* por defecto encendido */ }
  $('pronosticos').checked = pronOn;
}
function abrirInicio() { pintarInicio(); $('inicio').hidden = false; $('cargando').hidden = true; window.scrollTo({ top: 0 }); }

// ---------- Eventos ----------
document.addEventListener('click', async (e) => {
  const dif = e.target.closest('.dif');
  if (dif) { const abierta = dif.classList.toggle('abierta'); dif.textContent = abierta ? '≠ ' + dif.dataset.real : '≠'; return; }
  const tb = e.target.closest('[data-tiempo]');
  if (tb) { const t = tb.dataset.tiempo; if (t === 'siguiente') siguienteTemporada(); else if (t === 'semana') pasoAMano(); else if (t === 'pausa') parar(); else if (t === 'fin') saltarAlFinal(); else jugar(t); return; }
  const nav = e.target.closest('#navegar button[data-s]');
  if (nav) { pausarRadio(); nav.blur(); seccion = nav.dataset.s; nuevoEn.delete(seccion); cerrarFicha(); pintar(); window.scrollTo({ top: 0 }); return; }
  if (e.target === $('hojaFondo') || e.target.closest('[data-cerrar]')) { cerrarFicha(); return; }
  if (e.target.closest('[data-quitar-pron]')) { ponerPron(false); pintarHoy(); return; }
  const sg = e.target.closest('[data-seguir]');
  if (sg) { alternarSigue(sg.dataset.seguir, sg.dataset.n); abrirFicha(fichaAbierta); if (seccion === 'hoy') pintarHoy(); return; }
  const pt = e.target.closest('[data-partido]');
  if (pt) { abrirFicha({ tipo: 'p', id: +pt.dataset.partido }); return; }
  const cmpF = e.target.closest('[data-comparar-fin]');
  if (cmpF) { comparaCon = null; if (fichaAbierta) abrirFicha(fichaAbierta); if (seccion === 'mundo') pintarMundo(); return; }
  const cmp = e.target.closest('[data-comparar]');
  if (cmp) { comparaCon = cmp.dataset.comparar; cerrarFicha(); seccion = 'mundo'; busqTipo = 'j'; pintar(); window.scrollTo({ top: 0 }); if ($('busq')) $('busq').focus(); return; }
  const cmt = e.target.closest('[data-compartir]');
  if (cmt) { compartirFicha(cmt); return; }
  const cp = e.target.closest('[data-copiar]');
  if (cp) { copiarResumen(cp); return; }
  const ptd = e.target.closest('[data-portada]');
  if (ptd) { guardarPortada(ptd); return; }
  const reproduce = e.target.closest('[data-radio-reproducir]');
  if (reproduce) { reproducirRadio(reproduce); return; }
  const golRadio = e.target.closest('[data-radio-gol]');
  if (golRadio) { pausarRadio(); $('dial-minuto').value = golRadio.dataset.radioGol; sintonizarRadio(); return; }
  const radioFinal = e.target.closest('[data-radio-final]');
  if (radioFinal) {
    const ts = temporadas(), i = ts.findIndex((t) => t.anio === Number(radioFinal.dataset.anio));
    if (i < 0 || !cerradaV(ts[i])) return;
    parar();
    verK = ts[i] === S ? null : i;
    verJ = Number(radioFinal.dataset.jornada) || null;
    compPais = radioFinal.dataset.pais;
    compSel = radioFinal.dataset.radioFinal;
    compVista = 'radio';
    seccion = 'comp';
    pintar();
    const dial = $('dial-minuto');
    if (dial && radioFinal.dataset.minuto) { dial.value = radioFinal.dataset.minuto; sintonizarRadio(); }
    window.scrollTo({ top: 0 });
    dial?.focus({ preventScroll: true });
    return;
  }
  if (e.target.closest('[data-radio-hoy]')) {
    parar(); verK = null; verJ = null; compPais = 'España'; compSel = 'Primera'; compVista = 'radio';
    seccion = 'comp'; pintar(); window.scrollTo({ top: 0 }); return;
  }
  const lv = e.target.closest('[data-lado]');
  if (lv) { ladoTabla = lv.dataset.lado; pintarComp(); return; }
  const j = e.target.closest('[data-j]');
  if (j && !j.closest('.anios')) { abrirFicha({ tipo: 'j', n: j.dataset.j }); return; }
  const c = e.target.closest('[data-c]');
  if (c) { abrirFicha({ tipo: 'c', n: c.dataset.c }); return; }
  const en = e.target.closest('[data-e]');
  if (en) { abrirFicha({ tipo: 'e', n: en.dataset.e, club: en.dataset.ec }); return; }
  const seleccion = e.target.closest('[data-ir-seleccion], [data-ir-mundial]');
  if (seleccion) {
    if (seleccion.dataset.temporadaTorneo != null) { const i = +seleccion.dataset.temporadaTorneo; verK = temporadas()[i] === S ? null : i; }
    compSel = seleccion.dataset.irSeleccion || 'mundial'; compVista = 'tabla'; verJ = null;
    seccion = 'comp'; cerrarFicha(); pintar(); window.scrollTo({ top: 0 }); return;
  }
  const comp = e.target.closest('[data-comp]');
  if (comp) { compSel = comp.dataset.comp; verJ = null; pintarComp(); return; }
  const vista = e.target.closest('[data-vista]');
  if (vista) { compVista = vista.dataset.vista; if (compVista === 'radio') parar(); pintarComp(); return; }
  const jn = e.target.closest('[data-j-nav]');
  if (jn) { const L = ligasDe(VT(), compPais).find((l) => l.grupo === compSel), nV = vistasDe(L.T, VT()); verJ = Math.max(1, Math.min(nV, (verJ == null ? nV : verJ) + +jn.dataset.jNav)); if (verJ >= nV) verJ = null; pintarComp(); return; }
  const st = e.target.closest('[data-stat]');
  if (st) { figStat = st.dataset.stat; if (seccion === 'comp') pintarComp(); else pintarResultados(); return; }
  const bt = e.target.closest('[data-btipo]');
  if (bt) { busqTipo = bt.dataset.btipo; pintarMundo(); return; }
  const ver = e.target.closest('[data-ver]');
  if (ver) { const i = +ver.dataset.ver; verK = temporadas()[i] === S ? null : i; seccion = 'comp'; pintar(); window.scrollTo({ top: 0 }); return; }
  const era = e.target.closest('[data-era]');
  if (era && !era.disabled) { const e = ERAS.find((x) => x.nombre === era.dataset.era), a = e && ANIOS.find((y) => y >= e.desde && y <= e.hasta); if (a != null) { anioSel = a; pintarInicio(); } return; }
  const an = e.target.closest('[data-anio]');
  if (an && !an.disabled) { anioSel = +an.dataset.anio; pintarInicio(); return; }
});
document.addEventListener('change', (e) => {
  const a = e.target.dataset && e.target.dataset.accion;
  if (a === 'temporada') { const i = +e.target.value; verK = temporadas()[i] === S ? null : i; verJ = null; pintar(); }
  else if (a === 'pais') { compPais = e.target.value; compSel = ''; verJ = null; pintarComp(); }
  else if (a === 'radio-jornada') { verJ = Number(e.target.value); pintarComp(); }
  else if (a === 'bpais') { busqPais = e.target.value; pintarMundo(); }
  else if (a === 'bpos') { busqPos = e.target.value; pintarMundo(); }
  else if (a === 'fecha-cierre') {
    const t = temporadas().find((v) => v.anio === Number(e.target.value) && cerradaV(v));
    if (t) $('archivo-cierre').innerHTML = botonesArchivoCierre(t);
  }
  else if (a === 'archivo-promesas') {
    const t = temporadas().find((v) => v.anio === Number(e.target.value) && cerradaV(v));
    if (t) $('archivo-promesas').innerHTML = hemeroteca(t) || 'Sin promesas documentadas.';
  }
  else if (a === 'hpais') { histPais = e.target.value; pintarHistoria(); }
  else if (a === 'pron') guardarPron(e.target.dataset.pais, e.target.value);
  else if (e.target.id === 'voz-radio' && !e.target.checked) window.speechSynthesis.cancel();
  else if (e.target.id === 'pronosticos') ponerPron(e.target.checked);
  else if (e.target.id === 'constantes') { try { localStorage.setItem('universo-futbol-constantes', e.target.checked ? 'si' : 'no'); } catch (x) { /* nada */ } }
});
document.addEventListener('input', (e) => { if (e.target.id === 'dial-minuto') { pausarRadio(); sintonizarRadio(); }
  else if (e.target.id === 'busq') { busq = e.target.value; pintarResultados(); } });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('hojaFondo').hidden) { cerrarFicha(); return; }
  // Atajos: espacio juega o para, → una semana, M un mes, F al final, Intro la temporada siguiente, 1-4 las secciones.
  if (e.ctrlKey || e.metaKey || e.altKey || !S || !$('inicio').hidden || !$('hojaFondo').hidden) return;
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName || '') || (e.target.tagName === 'BUTTON' && (e.key === ' ' || e.key === 'Enter'))) return;
  const k2 = e.key.toLowerCase();
  if (k2 === ' ') { e.preventDefault(); if (jugando) parar(); else jugar('temporada'); }
  else if (k2 === 'arrowright') pasoAMano();
  else if (k2 === 'm') jugar('mes');
  else if (k2 === 'f') saltarAlFinal();
  else if (k2 === 'enter' && finDeTemporada()) siguienteTemporada();
  else if ('1234'.includes(k2) && k2) { pausarRadio(); seccion = ['hoy', 'comp', 'mundo', 'historia'][+k2 - 1]; nuevoEn.delete(seccion); cerrarFicha(); pintar(); }
});
$('nueva').addEventListener('click', () => { pausarRadio(); parar(); abrirInicio(); });
$('seguirPartida').addEventListener('click', () => { $('inicio').hidden = true; if (S) ponerEra(S.anio); pintar(); });
async function arrancarPartida(hastaCierre) {
  $('inicio').hidden = true; $('cargando').hidden = false;
  await borrarGuardada(); ultimoGuardado = '';
  seccion = 'hoy'; verK = null; compPais = 'España'; compSel = 'Primera';
  hayGuardada = true;
  await nuevaPartida();
  if (hastaCierre) await saltarAlFinal();
}
$('empezar').addEventListener('click', () => arrancarPartida(false));
$('empezarCierre').addEventListener('click', () => arrancarPartida(true));

// Tema claro u oscuro a mano (si no se elige, el del sistema).
function ponerTema(t) {
  if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  const oscuro = t ? t === 'dark' : window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  $('tema').textContent = oscuro ? '☼' : '◐';
  $('tema').setAttribute('aria-label', oscuro ? 'Poner tema claro' : 'Poner tema oscuro');
}
// Sin elección guardada, el juego se abre con el papel claro del programa.
try { ponerTema(localStorage.getItem('universo-futbol-tema') || 'light'); } catch (e) { ponerTema('light'); }
$('tema').addEventListener('click', () => {
  const oscuro = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  const t = oscuro ? 'light' : 'dark';
  ponerTema(t);
  try { localStorage.setItem('universo-futbol-tema', t); } catch (e) { /* nada */ }
});

// Al abrir: si hay una partida guardada, se sigue donde se dejó; si no, se elige el año.
(async () => {
  pintarMandos();
  almacen = await Promise.race([prepararAlmacen(), new Promise((res) => setTimeout(() => res(null), 4000))]);
  const g = await leerGuardada();
  if (g && g.version === VERSION_GUARDADO) { hayGuardada = true; nuevaPartida(g); }
  else abrirInicio();
})();

// Con una ficha abierta, el tabulador no sale de ella.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab' || $('hojaFondo').hidden) return;
  const xs = [...$('hoja').querySelectorAll('button, a[href], input, select, [tabindex]:not([tabindex="-1"])')].filter((x) => !x.disabled && x.offsetParent !== null);
  if (!xs.length) return;
  const primero = xs[0], ultimo = xs[xs.length - 1], dentro = $('hoja').contains(document.activeElement);
  if (!dentro || (e.shiftKey && document.activeElement === primero)) { e.preventDefault(); (e.shiftKey ? ultimo : primero).focus(); }
  else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
});
