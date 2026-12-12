'use strict';
// Motore audio: contesto ad alta frequenza, spazializzazione HRTF, riverbero di strada, suoni in loop.

const Audio3D = {
  ctx: null, master: null, mandataRiverbero: null, ambienteGain: null, buf: {},
  ascoltatore: { x: 0, z: 0, rotta: 0 },
};

// versione dei suoni: si cambia solo quando cambiano i file dei suoni (non a ogni aggiornamento del gioco)
const SUONI_VER = 1;
const SUONI_LOOP = new Set(['ambiente', 'battito', 'zona', 'bus_motore', 'bus_strada', 'paracadute', 'vento_caduta', 'vento_forte', 'fontana']);
const ELENCO_SUONI = [
  'bus_motore', 'bus_strada', 'porta_bus', 'vento_caduta', 'vento_forte', 'paracadute',
  'sparo', 'sparo2', 'sparo3', 'ak_sparo3', 'ak_sparo4', 'bossolo', 'grilletto_vuoto', 'sgancio', 'caricatore_cade', 'inserimento', 'carrello',
  'passo1', 'passo2', 'passo3', 'passo4', 'passo5', 'passo6', 'verso1', 'verso2', 'verso3', 'verso4',
  'ringhio', 'respiro1', 'respiro2', 'colpo_corpo', 'colpo_testa', 'corpo_cade', 'ambiente',
  'pompa_sparo', 'pompa_indietro', 'pompa_avanti', 'pompa_ciclo', 'cartuccia',
  'ak_sparo', 'ak_sparo2', 'ak_sgancio', 'ak_inserimento', 'ak_otturatore',
  'esplosione', 'lancio', 'granata_rimbalzo', 'arma_estrai', 'arma_riponi',
  'corridore_urlo', 'corridore_urlo2', 'corsa1', 'corsa2', 'corsa3', 'corsa4', 'corsa5', 'corsa6',
  'bruto_ruggito', 'bruto_ruggito2', 'bruto_passo', 'morso', 'lamento', 'soffoco',
  'nemico_raffica', 'nemico_sparo', 'sibilo', 'rimbalzo',
  'dolore1', 'dolore2', 'dolore3', 'battito', 'io_passo1', 'io_passo2', 'io_passo3', 'io_passo4', 'raccogli',
  'martello', 'legno_colpito', 'legno_rotto', 'filo_spinato',
  'fontana', 'campane', 'cani', 'civetta', 'sirena', 'orda',
  'arx_sparo', 'arx_sparo2', 'cecchino_sparo', 'razzo_parte', 'razzo_carica', 'sil_pistola', 'sil_pistola2', 'sil_fucile',
  'erba1', 'erba2', 'erba3', 'erba4', 'acqua1', 'acqua2', 'acqua3', 'acqua4', 'sassi1', 'sassi2', 'sassi3', 'sassi4',
];

function creaContesto() {
  const AC = window.AudioContext || window.webkitAudioContext;
  for (const sr of [96000, 48000, undefined]) {
    try { return sr ? new AC({ sampleRate: sr, latencyHint: 'interactive' }) : new AC(); } catch (e) { /* prova il successivo */ }
  }
}

function rispostaRiverbero(ctx, durata = 1.6) {
  // Strada stretta di centro storico: prime riflessioni sulle facciate + coda scura
  const sr = ctx.sampleRate, n = Math.floor(sr * durata);
  const ir = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      lp += (Math.random() * 2 - 1 - lp) * (0.35 - 0.25 * Math.min(1, t / durata));
      d[i] = lp * Math.pow(1 - t / durata, 2.2) * Math.exp(-t * 2.2);
    }
    for (const [t, a] of [[0.011, 0.5], [0.019, 0.35], [0.031, 0.3], [0.047, 0.22], [0.066, 0.15], [0.09, 0.1]]) {
      d[Math.floor((t + c * 0.0023) * sr)] += a;
    }
  }
  return ir;
}

// Suono del radiofaro di navigazione: due note brevi, chiare e diverse da qualunque suono del gioco
function creaPing(ctx) {
  const sr = ctx.sampleRate, n = Math.floor(sr * 0.5), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const a = t < 0.12 ? Math.sin(PI2 * 1568 * t) * Math.exp(-t * 30) : 0;
    const t2 = t - 0.12;
    const c = t2 > 0 ? Math.sin(PI2 * 2093 * t2) * Math.exp(-t2 * 9) : 0;
    d[i] = 0.5 * (a + c) * Math.min(1, t * 2000);
  }
  return b;
}
// Suono breve di "incrocio" (non spaziale): due legni
function creaTic(ctx, f = 1200) {
  const sr = ctx.sampleRate, n = Math.floor(sr * 0.08), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) { const t = i / sr; d[i] = Math.sin(PI2 * f * t) * Math.exp(-t * 60) * 0.5; }
  return b;
}

// Carica i suoni otto alla volta, riprovando fino a tre volte quelli che non arrivano.
// Un suono che proprio non si carica viene saltato: il gioco parte lo stesso, senza quel suono.
async function caricaInGruppi(elenco, fatto) {
  const ctx = Audio3D.ctx;
  const uno = async ([nome, url]) => {
    for (let tentativo = 1; tentativo <= 3; tentativo++) {
      try {
        const r = await fetch(url);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        Audio3D.buf[nome] = await ctx.decodeAudioData(await r.arrayBuffer());
        break;
      } catch (e) {
        if (tentativo === 3) { console.error('suono non caricato', nome, e); if (typeof annota === 'function') annota(`suono non caricato: ${nome}`); }
        else await new Promise(r => setTimeout(r, 300 * tentativo));
      }
    }
    if (fatto) fatto();
  };
  let i = 0;
  const lavoratori = Array.from({ length: 8 }, async () => { while (i < elenco.length) await uno(elenco[i++]); });
  await Promise.all(lavoratori);
}

async function inizializzaAudio(avanzamento) {
  const A = Audio3D;
  A.ctx = creaContesto();
  const ctx = A.ctx;
  A.master = ctx.createGain(); A.master.gain.value = 0.9;
  const limitatore = ctx.createDynamicsCompressor(); // interviene solo sui picchi
  limitatore.threshold.value = -2; limitatore.knee.value = 0; limitatore.ratio.value = 20;
  limitatore.attack.value = 0.001; limitatore.release.value = 0.12;
  A.master.connect(limitatore).connect(ctx.destination);
  // "mondo": tutto ciò che sta fuori da me. Dopo un mio sparo si abbassa per un attimo, come fa l'orecchio vero.
  A.mondo = ctx.createGain(); A.mondo.connect(A.master);

  const riverbero = ctx.createConvolver();
  riverbero.buffer = rispostaRiverbero(ctx);
  A.mandataRiverbero = ctx.createGain(); A.mandataRiverbero.gain.value = 0.22;
  A.mandataRiverbero.connect(riverbero).connect(A.master);
  A.rumoreBreve = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.05), ctx.sampleRate);
  { const d = A.rumoreBreve.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }

  A.ambienteGain = ctx.createGain(); A.ambienteGain.gain.value = 0.10;
  A.ambienteGain.connect(A.mondo);

  const L = ctx.listener;
  if (L.forwardX) {
    L.positionY.value = 0; L.forwardY.value = 0; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
  }
  aggiornaAscoltatore(0, 0, 0);

  A.buf.ping = creaPing(ctx);
  A.buf.tic = creaTic(ctx, 1200);
  A.buf.tic2 = creaTic(ctx, 800);
  Object.assign(A.buf, creaSuoniDuello(ctx));
  if (typeof creaSuoniRealismo === 'function') Object.assign(A.buf, creaSuoniRealismo(ctx));
  let fatti = 0;
  // suoni compressi (suoni/c, vedi comprimi_suoni.py): brevi in MP3, in loop in FLAC. Hanno una versione loro (SUONI_VER),
  // che cambia solo quando cambiano i suoni: aggiornando il gioco non si riscaricano.
  await caricaInGruppi(ELENCO_SUONI.map(nome => [nome, `suoni/c/${nome}.${SUONI_LOOP.has(nome) ? 'flac' : 'mp3'}?s=${SUONI_VER}`]), () => { fatti++; if (avanzamento) avanzamento(fatti / ELENCO_SUONI.length); });
  // frasi dei nemici: voce -> categoria -> elenco di suoni
  try {
    A.voci = await (await fetch(`suoni/voci/elenco.json?s=${SUONI_VER}`)).json();
    const nomi = Object.values(A.voci).flatMap(c => Object.values(c).flat());
    await caricaInGruppi(nomi.map(nome => [nome, `suoni/c/voci/${nome}.mp3?s=${SUONI_VER}`]));
  } catch (e) { console.error('voci non caricate', e); A.voci = {}; }
  // il menù letto dal narratore: file piccoli, si caricano subito (se mancano, legge la voce del computer)
  try {
    const menu = await (await fetch(`suoni/voci/menu/elenco.json?s=${SUONI_VER}`)).json();
    await caricaInGruppi(menu.map(n => ['menu_' + n, `suoni/voci/menu/menu_${n}.mp3?s=${SUONI_VER}`]));
  } catch (e) { /* il menù lo legge il computer */ }
  try {
    const scelta = localStorage.getItem('vz_orecchie');
    if (scelta && scelta !== 'browser') { await caricaOrecchie(scelta); Orecchie.scelta = scelta; }
  } catch (e) { console.error('orecchie non caricate', e); Orecchie.scelta = 'browser'; }
  if (typeof caricaAmbientiReali === 'function') await caricaAmbientiReali();
  console.log('Audio pronto a', ctx.sampleRate, 'Hz, HRTF');
}

function aggiornaAscoltatore(x, z, rotta) {
  const A = Audio3D, L = A.ctx.listener, t = A.ctx.currentTime;
  A.ascoltatore = { x, z, rotta };
  if (A.fisse) for (const s of A.fisse) indiziDalVivo(s);
  Orecchie.cambiQui = 0;
  const ora = A.ctx.currentTime;
  for (const s of Orecchie.sorgenti) {
    if (s.moto) { const m = s.moto, k = lim((ora - m.t0) / m.durata, 0, 1); s.x = m.x1 + (m.x2 - m.x1) * k; s.z = m.z1 + (m.z2 - m.z1) * k; }
    aggiornaOrecchie(s);
  }
  const [fx, fz] = avanti(rotta);
  if (L.forwardX) {
    L.positionX.setTargetAtTime(x, t, 0.01); L.positionZ.setTargetAtTime(z, t, 0.01);
    L.forwardX.setTargetAtTime(fx, t, 0.005); L.forwardZ.setTargetAtTime(fz, t, 0.005);
  } else {
    L.setPosition(x, 0, z);
    L.setOrientation(fx, 0, fz, 0, 1, 0);
  }
}

// ---------------------------------------------------------------- orecchie vere
// Misure di laboratorio di come arriva il suono alle orecchie di persone vere (SADIE II, University of York, licenza Apache 2.0):
// per ogni direzione intorno alla testa, una coppia di risposte all'impulso, orecchio sinistro e destro.
// Il suono passa attraverso quelle delle persona scelta col test delle orecchie, al posto del modello unico del browser.
const Orecchie = { scelta: 'browser', dati: {}, meta: null, sorgenti: new Set() };
async function caricaOrecchie(nome) {
  if (Orecchie.dati[nome]) return Orecchie.dati[nome];
  const ctx = Audio3D.ctx;
  if (!Orecchie.meta) Orecchie.meta = await (await fetch(`suoni/orecchie/elenco.json?s=${SUONI_VER}`)).json();
  const M = Orecchie.meta, grezzi = new Float32Array(await (await fetch(`suoni/orecchie/${nome}.bin?s=${SUONI_VER}`)).arrayBuffer());
  const nAz = 360 / M.passoAz, rapporto = ctx.sampleRate / 48000, n = Math.round(M.n * rapporto), buf = [];
  for (let e = 0; e < M.el.length; e++) for (let a = 0; a < nAz; a++) {
    const b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let o = 0; o < 2; o++) {
      const base = ((e * nAz + a) * 2 + o) * M.n, dest = b.getChannelData(o);
      // se la scheda audio non va a 48000 Hz, ricampiono la misura
      for (let i = 0; i < n; i++) { const p = i / rapporto, k = Math.floor(p), f = p - k; dest[i] = (grezzi[base + k] || 0) * (1 - f) + (grezzi[base + k + 1] || 0) * f; }
    }
    buf.push(b);
  }
  return (Orecchie.dati[nome] = { buf, nAz });
}
// da dove arriva il suono rispetto alla mia testa: aggiorna la coppia di orecchie, con una dissolvenza per non sentire scatti
function aggiornaOrecchie(s, subito = false) {
  const h = s.hrtf, A = Audio3D, ctx = A.ctx, L = A.ascoltatore, M = Orecchie.meta, t = ctx.currentTime;
  const dx = s.x - L.x, dz = s.z - L.z, [fx, fz] = avanti(L.rotta || 0), [rx, rz] = destraDi(L.rotta || 0);
  const davanti = dx * fx + dz * fz, destra = dx * rx + dz * rz, piano = Math.hypot(dx, dz), d = Math.hypot(piano, s.y);
  const az = ((Math.atan2(-destra, davanti) * 180 / Math.PI) + 360) % 360, el = Math.atan2(s.y, piano) * 180 / Math.PI;
  // volume con la distanza, come faceva il browser (modello inverso)
  const g = h.ref / (h.ref + h.rolloff * (Math.min(Math.max(d, h.ref), 200) - h.ref));
  if (subito) h.dist.gain.value = g; else h.dist.gain.setTargetAtTime(g, t, 0.02);
  let iEl = 0; M.el.forEach((v, i) => { if (Math.abs(v - el) < Math.abs(M.el[iEl] - el)) iEl = i; });
  const idx = iEl * h.set.nAz + Math.round(az / M.passoAz) % h.set.nAz;
  if (idx === h.idx || (!subito && h.idx >= 0 && t < h.prossimo)) return;
  if (!subito && h.idx >= 0 && Orecchie.cambiQui >= 6) return;   // al massimo sei filtri rifatti per fotogramma: gli altri al prossimo
  Orecchie.cambiQui = (Orecchie.cambiQui || 0) + 1;
  const k = h.idx < 0 ? h.attivo : 1 - h.attivo, c = ctx.createConvolver();
  c.normalize = false; c.buffer = h.set.buf[idx];
  if (h.conv[k]) { try { h.conv[k].disconnect(); } catch (e) { /* già staccato */ } }
  h.pre.connect(c); c.connect(h.gain[k]); h.conv[k] = c;
  if (h.idx < 0 || subito) { h.gain[k].gain.value = 1; h.gain[1 - k].gain.value = 0; }
  else { h.gain[k].gain.setTargetAtTime(1, t, 0.012); h.gain[1 - k].gain.setTargetAtTime(0, t, 0.012); }
  h.attivo = k; h.idx = idx; h.prossimo = t + 0.04;
}

// Catena spaziale: ingresso -> filtro aria -> orecchie (misurate, o il modello HRTF del browser) -> master (+ mandata al riverbero)
function creaSorgente(opz = {}) {
  const ctx = Audio3D.ctx;
  const ingresso = ctx.createGain();
  const aria = ctx.createBiquadFilter();
  aria.type = 'lowpass'; aria.frequency.value = 20000; aria.Q.value = 0.5;
  const panner = ctx.createPanner();
  panner.panningModel = 'HRTF';
  panner.distanceModel = 'inverse';
  panner.refDistance = opz.ref || 1.5;
  panner.rolloffFactor = opz.rolloff || 1;
  panner.maxDistance = 200;
  // Precisione "dal vivo": l'orecchio vero distingue davanti da dietro perché il padiglione colora il suono.
  // Le cuffie non lo fanno abbastanza, quindi lo rinforzo: dietro meno acuti e più "corpo" a 1000 Hz, davanti più presenza a 3500 Hz.
  const ombra = ctx.createBiquadFilter(); ombra.type = 'highshelf'; ombra.frequency.value = 4500; ombra.gain.value = 0;
  const banda = ctx.createBiquadFilter(); banda.type = 'peaking'; banda.frequency.value = 3500; banda.Q.value = 1.1; banda.gain.value = 0;
  // al massimo 40 suoni con le orecchie misurate insieme: oltre, il sistema leggero del browser
  const modo = opz.orecchie !== undefined ? opz.orecchie : Orecchie.scelta, set = modo !== 'browser' && Orecchie.sorgenti.size < 40 && Orecchie.dati[modo];
  let uscitaSpaziale = panner, hrtf = null;
  if (set) {
    // orecchie misurate: due convolutori che si danno il cambio, poi il volume della distanza
    const pre = ctx.createGain(), dist = ctx.createGain(), gA = ctx.createGain(), gB = ctx.createGain();
    gA.connect(dist); gB.connect(dist); dist.connect(opz.diretto ? Audio3D.master : Audio3D.mondo);
    hrtf = { set, pre, dist, gain: [gA, gB], conv: [null, null], attivo: 0, idx: -1, prossimo: 0, ref: opz.ref || 1.5, rolloff: opz.rolloff || 1 };
    ingresso.connect(aria).connect(ombra).connect(banda).connect(pre);
    uscitaSpaziale = pre;
  } else ingresso.connect(aria).connect(ombra).connect(banda).connect(panner).connect(opz.diretto ? Audio3D.master : Audio3D.mondo);
  // Il riflesso del terreno: all'aperto ogni suono arriva due volte, diretto e rimbalzato a terra un attimo dopo.
  // Il ritardo dipende dalla distanza: è così che dal vivo si capisce quanto è lontana una cosa.
  const ritardoTerra = ctx.createDelay(0.03); ritardoTerra.delayTime.value = 0.002;
  const terra = ctx.createBiquadFilter(); terra.type = 'lowpass'; terra.frequency.value = 5000;
  const gTerra = ctx.createGain(); gTerra.gain.value = 0;
  banda.connect(ritardoTerra).connect(terra).connect(gTerra).connect(uscitaSpaziale);
  const mandata = ctx.createGain();
  mandata.gain.value = opz.riverbero ?? 0.5;
  aria.connect(mandata).connect(Audio3D.mandataRiverbero);
  const ref = opz.ref || 1.5;
  // quanto l'aria smorza gli acuti con la distanza: chi è lontano nelle arene resta riconoscibile
  const s0 = { ingresso, aria, panner: hrtf ? hrtf.dist : panner, hrtf, mandata, ombra, banda, ritardoTerra, gTerra, x: 0, y: 0, z: 0, chiara: ref >= 5, aria_m: ref >= 8 ? 170 : ref >= 5 ? 90 : 30 };
  if (hrtf) Orecchie.sorgenti.add(s0);
  return s0;
}
function chiudiSorgente(s, dopo = 0) {
  setTimeout(() => {
    Orecchie.sorgenti.delete(s);
    try { s.panner.disconnect(); s.mandata.disconnect(); if (s.gTerra) s.gTerra.disconnect(); if (s.hrtf) for (const c of s.hrtf.conv) if (c) c.disconnect(); } catch (e) { /* già chiusa */ }
  }, dopo * 1000);
}

function posiziona(s, x, y, z, subito = false) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return; // mai valori impossibili nel motore audio
  const A = Audio3D, p = s.panner, t = A.ctx.currentTime;
  s.x = x; s.y = y; s.z = z;
  if (s.hrtf) aggiornaOrecchie(s, subito);
  else if (p.positionX) {
    if (subito) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; }
    else { p.positionX.setTargetAtTime(x, t, 0.01); p.positionY.setTargetAtTime(y, t, 0.01); p.positionZ.setTargetAtTime(z, t, 0.01); }
  } else p.setPosition(x, y, z);
  const d = Math.hypot(x - A.ascoltatore.x, y, z - A.ascoltatore.z);
  let f = 20000 * Math.exp(-d / (s.aria_m || 30)); // assorbimento dell'aria
  if (s.occl) f = f * (1 - s.occl) + Math.min(f, 650) * s.occl; // dietro un muro: ovattato
  s.aria.frequency.setTargetAtTime(f, t, 0.05);
  indiziDalVivo(s, subito);
}
// davanti o dietro, e quanto lontano: aggiorna i filtri della sorgente rispetto a dove guardo
const ALTEZZA_ORECCHIE = 1.6;
function indiziDalVivo(s, subito = false) {
  if (!s.ombra) return;
  const A = Audio3D, t = A.ctx.currentTime, L = A.ascoltatore;
  const dx = s.x - L.x, dz = s.z - L.z, d = Math.hypot(dx, dz);
  const [fx, fz] = avanti(L.rotta || 0);
  // c = 1 davanti, 0 di lato, -1 dietro; vicino a me (un metro) non coloro niente
  const c = d < 0.3 ? 0 : (dx * fx + dz * fz) / d, peso = Math.min(1, d / 1.5);
  const dietro = Math.max(0, -c), davanti = Math.max(0, c);
  const rinforzo = s.hrtf ? 0 : 1;
  const gOmbra = -9 * dietro * dietro * peso * rinforzo, gBanda = rinforzo * (dietro > 0 ? 3 * dietro * dietro : 2.5 * davanti * davanti) * peso, fBanda = dietro > 0 ? 1000 : 3500;
  // riflesso a terra: la strada in più del suono che rimbalza, tra una sorgente e un ascoltatore alti un metro e sessanta
  const strada = Math.sqrt(d * d + 4 * ALTEZZA_ORECCHIE * ALTEZZA_ORECCHIE) - d;
  const rit = lim(strada / 343, 0.0002, 0.028), gT = d < 0.5 || Math.abs(s.y) > 1 ? 0 : 0.28 * Math.min(1, d / 3);
  if (subito) { s.ombra.gain.value = gOmbra; s.banda.gain.value = gBanda; s.banda.frequency.value = fBanda; s.ritardoTerra.delayTime.value = rit; s.gTerra.gain.value = gT; return; }
  s.ombra.gain.setTargetAtTime(gOmbra, t, 0.04); s.banda.gain.setTargetAtTime(gBanda, t, 0.04);
  s.banda.frequency.setTargetAtTime(fBanda, t, 0.02);
  s.ritardoTerra.delayTime.setTargetAtTime(rit, t, 0.05); s.gTerra.gain.setTargetAtTime(gT, t, 0.05);
}

function suona(nome, { dest, gain = 1, rate = 1, quando = 0, riverbero = 0, loop = false, offset = 0 } = {}) {
  const A = Audio3D, b = A.buf[nome]; if (!b) return null;
  const src = A.ctx.createBufferSource();
  src.buffer = b; src.playbackRate.value = rate; src.loop = loop;
  const g = A.ctx.createGain(); g.gain.value = gain;
  src.connect(g).connect(dest || A.master);
  if (riverbero) { const m = A.ctx.createGain(); m.gain.value = riverbero; g.connect(m).connect(A.mandataRiverbero); }
  src.start(A.ctx.currentTime + quando, offset);
  src.guadagno = g;
  return src;
}

// Suono una tantum in un punto del mondo
// Suoni brevi nello spazio: col sistema leggero del browser. Le orecchie misurate costano un filtro nuovo per ogni suono,
// e con la raffica (sparo, echi, bossoli, rimbalzi) erano decine al secondo: il gioco si bloccava anche per secondi.
// Restano con le orecchie misurate i suoni in cui la direzione precisa conta davvero.
const SUONI_PRECISI = new Set(['sonar', 'cassa_ping', 'luccichio', 'bip_granata', 'granata_rimbalzo', 'esplosione', 'porta', 'lancio']);
function suonaInPunto(nome, x, z, opz = {}) {
  if (opz.orecchie === undefined && !SUONI_PRECISI.has(nome)) opz = { ...opz, orecchie: 'browser' };
  const s = creaSorgente(opz);
  posiziona(s, x, opz.y ?? 0, z, true);
  const src = suona(nome, { ...opz, dest: s.ingresso });
  if (src) src.onended = () => chiudiSorgente(s);
  return src;
}
// Suono una tantum vicino a me: destra, avanti, alto in metri rispetto a dove guardo
function suonaVicino(nome, dx, df, alto, opz = {}) {
  const A = Audio3D.ascoltatore, [rx, rz] = destraDi(A.rotta), [fx, fz] = avanti(A.rotta);
  return suonaInPunto(nome, A.x + dx * rx + df * fx, A.z + dx * rz + df * fz, { ...opz, y: alto });
}

// Sorgente in loop in un punto fisso (fontane, campane...)
function loopInPunto(nome, x, z, gain, opz = {}) {
  const s = creaSorgente({ ref: opz.ref || 3, riverbero: 0.3 });
  posiziona(s, x, 0, z, true);
  s.src = suona(nome, { dest: s.ingresso, gain, loop: true, offset: Math.random() * (Audio3D.buf[nome]?.duration || 0) });
  (Audio3D.fisse = Audio3D.fisse || new Set()).add(s);
  return s;
}
function fermaLoop(s) { if (!s) return; if (Audio3D.fisse) Audio3D.fisse.delete(s); try { s.src.stop(); } catch (e) { /* ferma */ } chiudiSorgente(s, 0.1); }

// ---------------------------------------------------------------- suono di puntamento
// Altezza: sale man mano che mi avvicino alla direzione del bersaglio; centrato = tono pieno e fisso.
// Pulsazione: tanto più rapida quanto più il bersaglio è vicino.
const Mira = { osc: null, osc2: null, arm: null, impulso: null, uscita: null, prossimo: 0, centrato: false, impulsi: [], freq: 220 };

function creaPuntamento() {
  const ctx = Audio3D.ctx;
  Mira.osc = ctx.createOscillator(); Mira.osc.type = 'sine';
  Mira.osc2 = ctx.createOscillator(); Mira.osc2.type = 'sine';
  Mira.arm = ctx.createGain(); Mira.arm.gain.value = 0;
  Mira.impulso = ctx.createGain(); Mira.impulso.gain.value = 0;
  Mira.uscita = ctx.createGain(); Mira.uscita.gain.value = 0.05;
  Mira.osc.connect(Mira.impulso);
  Mira.osc2.connect(Mira.arm).connect(Mira.impulso);
  Mira.impulso.connect(Mira.uscita).connect(Audio3D.master);
  Mira.osc.start(); Mira.osc2.start();
}

// bersaglio: {errore (rad, assoluto), distanza, centrato} oppure null per silenzio
function aggiornaPuntamento(bersaglio) {
  const t = Audio3D.ctx.currentTime;
  if (!bersaglio) {
    Mira.impulso.gain.cancelScheduledValues(t);
    Mira.impulso.gain.setTargetAtTime(0, t, 0.02);
    Mira.prossimo = 0; Mira.centrato = false;
    return;
  }
  Mira.centrato = bersaglio.centrato;
  const vicinanza = Math.pow(1 - bersaglio.errore / Math.PI, 2);          // 0 alle spalle, 1 davanti
  Mira.freq = Mira.centrato ? 880 : 220 * Math.pow(2, 2 * vicinanza) * 0.97;
  Mira.osc.frequency.setTargetAtTime(Mira.freq, t, 0.015);
  // sopra di me: una quinta in su che rende il suono più brillante; sotto: un'ottava in giù, più cupo
  const disl = bersaglio.dislivello || 0;
  Mira.osc2.frequency.setTargetAtTime(Mira.freq * (disl > 0 ? 1.5 : disl < 0 ? 0.5 : 2), t, 0.015);
  Mira.arm.gain.setTargetAtTime(Mira.centrato ? 0.35 : disl ? 0.45 : 0, t, 0.01);
  const k = Math.pow(lim((bersaglio.distanza - 1) / 29, 0, 1), 0.8);
  const intervallo = 0.07 + 0.63 * k;
  const durata = intervallo * (Mira.centrato ? 0.72 : 0.4);
  if (Mira.prossimo < t) Mira.prossimo = t + 0.02;
  while (Mira.prossimo < t + 0.1) {           // pianificazione in anticipo, a prova di scatti del frame
    const s = Mira.prossimo, g = Mira.impulso.gain;
    g.setValueAtTime(0, s);
    g.linearRampToValueAtTime(1, s + 0.006);
    g.setValueAtTime(1, s + durata - 0.012);
    g.linearRampToValueAtTime(0, s + durata);
    Mira.impulsi.push({ s, d: durata, centrato: Mira.centrato, freq: Mira.freq });
    Mira.prossimo = s + intervallo;
  }
  while (Mira.impulsi.length > 8) Mira.impulsi.shift();
}

// ---------------------------------------------------------------- musica di tensione
// Generata dal gioco: bordone cupo e tamburi bassi, al centro e sotto i 400 Hz,
// così non copre i suoni acuti da cui si capisce la direzione dei nemici.
// Più i nemici sono vicini e numerosi, più il ritmo accelera e il suono si apre.
const Musica = { attiva: true, gain: null, filtro: null, bordone: null, prossimo: 0, passo: 0, intensita: 0, rumore: null };

function creaMusica() {
  const ctx = Audio3D.ctx;
  Musica.gain = ctx.createGain(); Musica.gain.gain.value = 0.10;
  Musica.gain.connect(Audio3D.master);
  Musica.filtro = ctx.createBiquadFilter(); Musica.filtro.type = 'lowpass'; Musica.filtro.frequency.value = 180; Musica.filtro.Q.value = 3;
  Musica.bordone = ctx.createGain(); Musica.bordone.gain.value = 0;
  for (const [f, tipo] of [[55, 'sawtooth'], [55.35, 'sawtooth'], [82.4, 'triangle'], [41.2, 'sine']]) {
    const o = ctx.createOscillator(); o.type = tipo; o.frequency.value = f; o.connect(Musica.filtro); o.start();
  }
  Musica.filtro.connect(Musica.bordone).connect(Musica.gain);
  const n = Math.floor(ctx.sampleRate * 0.2), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  Musica.rumore = b;
}

function tamburo(t, f0, f1, durata, forza) {
  const ctx = Audio3D.ctx, o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + durata * 0.6);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(forza, t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + durata);
  o.connect(g).connect(Musica.gain); o.start(t); o.stop(t + durata + 0.05);
}
function spazzola(t, forza) {
  const ctx = Audio3D.ctx, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = Musica.rumore; f.type = 'bandpass'; f.frequency.value = 300; f.Q.value = 1.5;
  g.gain.setValueAtTime(forza, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
  s.connect(f).connect(g).connect(Musica.gain); s.start(t);
}

// intensita da 0 (calma) a 1 (circondato)
function aggiornaMusica(intensita) {
  if (!Musica.gain) return;
  const ctx = Audio3D.ctx, t = ctx.currentTime, M = Musica;
  M.intensita += (Math.max(0, intensita) - M.intensita) * 0.03;
  const zitta = !M.attiva || intensita < 0;
  const I = zitta ? 0 : M.intensita;
  M.bordone.gain.setTargetAtTime(zitta ? 0 : 0.10 + 0.25 * I, t, 0.5);
  M.filtro.frequency.setTargetAtTime(150 + 450 * I, t, 0.5);
  if (zitta) { M.prossimo = 0; return; }
  const ottavo = 60 / (64 + 76 * I) / 2;
  if (M.prossimo < t) M.prossimo = t + 0.05;
  while (M.prossimo < t + 0.15) {
    const s = M.prossimo, k = M.passo % 16;
    if (k === 0 || k === 8 || (I > 0.45 && (k === 6 || k === 14))) tamburo(s, 95, 38, 0.45, 0.9);
    if (I > 0.2 && (k === 4 || k === 12)) tamburo(s, 150, 90, 0.25, 0.45);
    if (I > 0.65 && k % 2 === 1) spazzola(s, 0.12 + 0.1 * I);
    M.passo++; M.prossimo += ottavo;
  }
}
// colpo di tamburo profondo a inizio ondata
function colpoInizio() {
  if (!Musica.gain) return;
  const t = Audio3D.ctx.currentTime + 0.05;
  tamburo(t, 70, 28, 1.8, 1.3); tamburo(t + 0.5, 70, 28, 1.8, 1.0);
}

// ---------------------------------------------------------------- realismo degli spari
// Uno sparo vero non è un solo suono: c'è lo schiocco secco, il botto basso che si sente nel petto,
// la meccanica dell'arma, gli echi che tornano dalle facciate dei palazzi e l'orecchio che per un attimo si chiude.

// botto basso (pressione dello sparo)
function bottoBasso(f0, f1, durata, forza, quando = 0) {
  const ctx = Audio3D.ctx, t = ctx.currentTime + quando, o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + durata * 0.7);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(forza, t + 0.003); g.gain.exponentialRampToValueAtTime(0.001, t + durata);
  o.connect(g).connect(Audio3D.master); o.start(t); o.stop(t + durata + 0.05);
}
// schiocco secco iniziale (transiente acuto che le registrazioni compresse perdono)
function schiocco(forza, quando = 0) {
  const ctx = Audio3D.ctx, t = ctx.currentTime + quando, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = Audio3D.rumoreBreve; f.type = 'highpass'; f.frequency.value = 2500;
  g.gain.setValueAtTime(forza, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.018);
  s.connect(f).connect(g).connect(Audio3D.master); s.start(t); s.stop(t + 0.03);
}
// l'orecchio si chiude per un attimo dopo il mio sparo; col fucile a pompa resta un leggero fischio
function orecchie(forza) {
  const ctx = Audio3D.ctx, t = ctx.currentTime, g = Audio3D.mondo.gain;
  g.cancelScheduledValues(t);
  g.setTargetAtTime(1 - 0.5 * forza, t, 0.004);
  g.setTargetAtTime(1, t + 0.09 + 0.1 * forza, 0.18 + 0.25 * forza);
  if (forza >= 0.9) {
    const o = ctx.createOscillator(), gg = ctx.createGain();
    o.frequency.value = 4300; gg.gain.setValueAtTime(0.006, t + 0.05); gg.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    o.connect(gg).connect(Audio3D.master); o.start(t + 0.05); o.stop(t + 1.7);
  }
}
// echi dello sparo sulle facciate: tre riflessioni a distanze diverse, sempre le stesse per ogni luogo
function echiStrada(nome, x, z, forza, quanti = 3) {
  if (typeof echiArena === 'function' && typeof G !== 'undefined' && inArena()) { echiArena(nome, x, z, forza); return; }
  const cx = Math.floor(x / 20), cz = Math.floor(z / 20);
  let seme = Math.abs((cx * 73856093) ^ (cz * 19349663)) % 2147483647 || 1;
  const rnd = () => (seme = (seme * 16807) % 2147483647) / 2147483647;
  const base = rnd() * PI2;
  for (const [ang, dMin, dMax, k] of [[0, 14, 28, 0.55], [Math.PI * (0.8 + rnd() * 0.4), 22, 45, 0.45], [Math.PI * (0.4 + rnd() * 0.3), 55, 110, 0.35]].slice(0, quanti)) {
    const d = dMin + rnd() * (dMax - dMin), [fx, fz] = avanti(base + ang);
    suonaInPunto(nome, x + fx * d, z + fz * d, { quando: 2 * d / 343, gain: forza * k, rate: 0.96, ref: d * 0.6, riverbero: 0.9 });
  }
}
// sparo di qualcun altro, sentito da lontano: arriva in ritardo (il suono viaggia a 343 metri al secondo), più scuro, con i suoi echi
function sparoLontano(nome, x, z, sorgente, forza = 1, echi = true) {
  const A = Audio3D.ascoltatore, d = Math.hypot(x - A.x, z - A.z), ritardo = d / 343;
  const opz = { gain: 1.3 * forza, rate: caso(0.97, 1.03), quando: ritardo, riverbero: 0.8 };
  if (sorgente) suona(nome, { ...opz, dest: sorgente.ingresso }); else suonaInPunto(nome, x, z, { ...opz, ref: 5 });
  if (echi) echiStrada(nome, x, z, 0.35 * forza);
  if (typeof codaLontana === 'function') codaLontana(nome, d, 0.5 * forza);
}

// ---------------------------------------------------------------- suoni generati per il duello
function creaSuoniDuello(ctx) {
  const sr = ctx.sampleRate;
  const crea = (durata, fn) => { const n = Math.floor(sr * durata), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = fn(i / sr, durata); return b; };
  return {
    // zona che si chiude: ronzio elettrico minaccioso, in loop
    zona: crea(2, t => (Math.sin(PI2 * 58 * t) * 0.5 + Math.sin(PI2 * 116 * t + Math.sin(PI2 * 7 * t)) * 0.3 + Math.sin(PI2 * 232 * t) * 0.12 * (0.5 + 0.5 * Math.sin(PI2 * 3 * t))) * 0.6),
    // cassa a terra: tre note calde che si ripetono, diverse da ogni altro suono
    cassa_ping: crea(0.6, t => { const k = Math.floor(t / 0.14), f = [523, 659, 784][Math.min(k, 2)], tl = t - Math.min(k, 2) * 0.14; return Math.sin(PI2 * f * t) * Math.exp(-tl * 14) * 0.5; }),
    // cassa che scende col paracadute: fischio che cala per tre secondi
    cassa_cade: crea(3, (t, D) => Math.sin(PI2 * (1400 * t - 180 * t * t)) * 0.25 * Math.min(1, t * 8) * Math.min(1, (D - t) * 6) * (0.7 + 0.3 * Math.sin(PI2 * 9 * t))),
    // colpo assorbito dallo scudo
    scudo_colpo: crea(0.25, t => Math.sin(PI2 * (1800 - 4000 * t) * t) * Math.exp(-t * 18) * 0.5),
    // fanfara di vittoria: quattro note che salgono
    vittoria: crea(2.2, t => { const n = [392, 523, 659, 784, 1047], k = Math.min(4, Math.floor(t / 0.22)), tl = t - k * 0.22; return (Math.sin(PI2 * n[k] * t) * 0.35 + Math.sin(PI2 * n[k] * 2 * t) * 0.12 + Math.sin(PI2 * n[k] * 1.5 * t) * 0.1) * Math.exp(-tl * (k === 4 ? 1.6 : 5)); }),
    // caduta dal cielo: vento che fischia
    caduta: crea(3, (t, D) => (Math.random() * 2 - 1) * 0.25 * Math.min(1, t * 3) * Math.min(1, (D - t) * 4) * (0.6 + 0.4 * Math.sin(PI2 * (2 + t) * t))),
    // conferma del colpo: tic secco; alla testa un "ding" a due note; scudo spaccato: vetro
    colpito_marker: crea(0.06, t => Math.sin(PI2 * 2600 * t) * Math.exp(-t * 90) * 0.45),
    testa_marker: crea(0.25, t => (Math.sin(PI2 * 1760 * t) + 0.6 * Math.sin(PI2 * 3520 * t)) * Math.exp(-t * 16) * 0.35),
    scudo_rotto: crea(0.5, t => ((Math.random() * 2 - 1) * Math.exp(-t * 22) * 0.5 + Math.sin(PI2 * 4200 * t) * Math.exp(-t * 8) * 0.15 + Math.sin(PI2 * 5300 * t) * Math.exp(-t * 10) * 0.12)),
    // sonar della modalità ascolto
    sonar: crea(0.35, t => Math.sin(PI2 * 1100 * t) * Math.exp(-t * 11) * 0.6 * Math.min(1, t * 400)),
    // vetro che va in mille pezzi: lo schianto e poi i frammenti che tintinnano cadendo
    vetro_rotto: crea(1.6, t => {
      const schianto = (Math.random() * 2 - 1) * Math.exp(-t * 14) * 0.7;
      let tintinni = 0;
      for (let k = 0; k < 9; k++) { const t0 = 0.04 + k * 0.13 + (k * 0.037) % 0.09; if (t > t0) tintinni += Math.sin(PI2 * (3200 + k * 410) * (t - t0)) * Math.exp(-(t - t0) * 30) * 0.18; }
      return schianto + tintinni;
    }),
    // bip della granata innescata
    bip_granata: crea(0.07, t => Math.sin(PI2 * 2100 * t) * Math.min(1, t * 600) * Math.min(1, (0.07 - t) * 300) * 0.45),
    // luccichio magico di un forziere vicino: campanelle che salgono e un soffio d'aria
    luccichio: crea(1.5, t => {
      let v = (Math.random() * 2 - 1) * 0.03 * Math.sin(Math.PI * t / 1.5);
      const note = [2093, 2637, 3136, 3951, 4186, 3520];
      for (let k = 0; k < note.length; k++) { const t0 = k * 0.17; if (t > t0) v += Math.sin(PI2 * note[k] * (t - t0)) * Math.exp(-(t - t0) * 5) * 0.14; }
      return v;
    }),
    scudo_su: crea(0.5, t => Math.sin(PI2 * (300 + 900 * t) * t) * Math.sin(Math.PI * t / 0.5) * 0.4),
  };
}

// Nel duello il missaggio è "essenziale": restano solo i suoni che servono a giocare,
// e quelli che dicono dove sono avversari e casse sono più forti di tutto il resto.
function mixEssenziale() { return typeof G !== 'undefined' && (G.modalita === 'duello' || G.modalita === 'battaglia'); }
// modalità con arena aperta e muri che fermano i proiettili
// le voci dei soldati (non la radio dei compagni e non il narratore)
function vociSoldati() { return Object.keys(Audio3D.voci || {}).filter(k => !k.startsWith('radio') && k !== 'narratore'); }
function inArena() { return G.modalita === 'duello' || G.modalita === 'battaglia'; }
