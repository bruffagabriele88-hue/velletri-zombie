'use strict';
// Battaglia reale: tu contro undici combattenti guidati dal computer, su un'isola di 95 metri di raggio.
// Ci si lancia in uno dei cinque luoghi, si aprono i forzieri, si costruisce, si scappa dalla tempesta.
// Ne resta uno solo. Tutto si capisce con le orecchie: i luoghi hanno un loro suono, i forzieri chiamano,
// gli avversari si sentono camminare, sparare e parlare dal punto in cui si trovano.

const B = {
  attiva: false, lancio: 'piazza', bot: [], morto: false, eliminazioni: 0, ultimoAggressore: null,
  zona: { cx: 0, cz: 0, r: 95 }, prossima: null, da: null, fase: 0, stadio: 'attesa', fine: 0,
  sorgTempesta: null, fontana: null, prossimoDanno: 0, eroFuori: false, prossimoLuogo: 0, prossimaVoce: 0,
};
const RAGGIO_ISOLA = 95;
const LUOGHI = {
  piazza: { nome: 'Piazza', x: 0, z: 0, forzieri: 18 },
  campanile: { nome: 'Campanile', x: 0, z: -62, forzieri: 13, suono: 'campane', ogni: 40, ref: 22, gain: 0.35 },
  fontana: { nome: 'Fontana', x: 62, z: 0, forzieri: 11 },
  canile: { nome: 'Canile', x: 0, z: 62, forzieri: 13, suono: 'cani', ogni: 22, ref: 14, gain: 0.6 },
  bosco: { nome: 'Bosco', x: -62, z: 0, forzieri: 13, suono: 'civetta', ogni: 16, ref: 12, gain: 0.6 },
};
// l'isola resta tutta aperta per due minuti dopo l'atterraggio, poi la tempesta comincia a restringerla
const FASI_TEMPESTA = [{ a: 120, c: 40, r: 60, d: 2 }, { a: 40, c: 30, r: 32, d: 4 }, { a: 25, c: 25, r: 14, d: 7 }, { a: 12, c: 20, r: 0, d: 10 }];
// qualità delle armi: più è alta, più fanno male
const RARITA = [[1, 'standard', 50], [1.15, 'migliorato', 30], [1.3, 'militare', 15], [1.5, 'forze speciali', 5]];
const NOMI_BOT = ['Ferri', 'Conti', 'Greco', 'Marino', 'Russo', 'Galli', 'Testa', 'Moretti', 'Colombo', 'Rinaldi', 'Serra'];
const ORDINALI = ['primo', 'secondo', 'terzo', 'quarto', 'quinto', 'sesto', 'settimo', 'ottavo', 'nono', 'decimo', 'undicesimo', 'dodicesimo'];
// come combattono gli avversari con ogni arma
const ARMI_BOT = {
  pistola: { suoni: ['sparo', 'sparo2', 'sparo3'], danno: 15, cadenza: 0.65, prob: 0.5, portata: 35, distanza: 10, valore: 1 },
  pompa: { suoni: ['pompa_sparo'], danno: 42, cadenza: 1.3, prob: 0.75, portata: 13, distanza: 5, valore: 2 },
  mitra: { suoni: ['arx_sparo', 'arx_sparo2'], danno: 10, cadenza: 0.16, raffica: 4, pausa: 1.1, prob: 0.4, portata: 45, distanza: 14, valore: 3 },
  piccone: { mischia: true, danno: 20, cadenza: 0.7, prob: 0.6, portata: 2.4, distanza: 1.2, valore: 0 },
  mitraglietta: { suoni: ['sparo', 'sparo2', 'sparo3'], danno: 9, cadenza: 0.09, raffica: 6, pausa: 1.0, prob: 0.38, portata: 30, distanza: 9, valore: 2 },
  lanciarazzi: { razzo: true, suoni: ['lancio'], danno: 70, cadenza: 3.2, prob: 0.55, portata: 60, distanza: 25, valore: 3 },
  precisione: { suoni: ['cecchino_sparo'], danno: 65, cadenza: 2.4, prob: 0.5, portata: 80, distanza: 30, valore: 3 },
};

// il carattere di ogni bot: come combatte e come si muove quando non ha nessuno davanti
const CARATTERI = { normale: '', cecchino: 'cecchino', aggressivo: 'aggressivo', prudente: 'prudente' };
function descriviCarattere(b) { return b.rivale ? ', il tuo rivale,' : CARATTERI[b.carattere] ? ', ' + CARATTERI[b.carattere] + ',' : ''; }
// quanto vale un'arma per un bot: il cecchino vuole il fucile di precisione, l'aggressivo le armi da vicino
function valoreArmaBot(b, arma) {
  return ARMI_BOT[arma].valore + (b.carattere === 'cecchino' && arma === 'precisione' ? 2 : 0) + (b.carattere === 'aggressivo' && (arma === 'pompa' || arma === 'mitraglietta') ? 1.5 : 0);
}
// il rivale: chi ti ha eliminato l'ultima volta. Si ricorda tra una partita e l'altra.
function leggiRivale() { try { return JSON.parse(localStorage.getItem('vz_rivale')) || null; } catch (e) { return null; } }
function salvaRivale(r) { try { if (r) localStorage.setItem('vz_rivale', JSON.stringify(r)); else localStorage.removeItem('vz_rivale'); } catch (e) { /* non disponibile */ } }
const CACCIA_DURATA = 300, CACCIA_DRONE = 25;

function nomeRarita(m) { return (RARITA.find(r => r[0] === m) || RARITA[0])[1]; }
function raritaCasuale() { let r = Math.random() * 100; for (const [m, , peso] of RARITA) { if (r < peso) return m; r -= peso; } return 1; }
function contenutoForziere() {
  const r = Math.random();
  if (r < 0.62) return { cont: scegli(['pompa', 'mitra', 'mitra', 'precisione', 'pistola', 'pompa', 'mitraglietta', 'mitraglietta', 'mitra']), rar: raritaCasuale(), materiali: 15 };
  if (r < 0.78) return { cont: 'pozione', materiali: 5 }; // una piastra balistica per il giubbotto
  if (r < 0.90) return { cont: scegli(['kit', 'bende']), materiali: 5 };
  if (r < 0.93) return { cont: 'granate', materiali: 5 };
  if (r < 0.965) return { cont: 'radar', materiali: 5 };
  if (r < 0.995) return { cont: 'silenziatore', materiali: 5 };
  return { cont: 'materiali', materiali: 0 };
}
function nuovoForziere(x, z, c) { return { id: Math.random().toString(36).slice(2), x, z, ...c, aTerra: true, prossimoPing: 0, detta: false }; }
function attorno(x, z, r) { const a = caso(-Math.PI, Math.PI), d = Math.sqrt(Math.random()) * r; return [x + Math.sin(a) * d, z - Math.cos(a) * d]; }

function leggiStatBR() { try { return JSON.parse(localStorage.getItem('vz_battaglia')) || { vittorie: 0, partite: 0 }; } catch (e) { return { vittorie: 0, partite: 0 }; } }
function salvaStatBR(s) { try { localStorage.setItem('vz_battaglia', JSON.stringify(s)); } catch (e) { /* non disponibile */ } }

// ---------------------------------------------------------------- avvio
const DIFFICOLTA = {
  facile: { nome: 'facile', bot: 7, prec: 0.6, cono: 2.2, reazione: 1.6, vista: 22 },
  normale: { nome: 'normale', bot: 11, prec: 1, cono: 1.7, reazione: 1, vista: 40 },
  difficile: { nome: 'difficile', bot: 11, prec: 1.3, cono: 1.25, reazione: 0.75, vista: 60 },
};
// numeri casuali ripetibili: in rete tutti costruiscono la stessa isola partendo dallo stesso seme
function generatoreCaso(seme) {
  let a = seme >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const reteBR = () => G.modalita === 'battaglia' && !!B.rete;
const comandoBR = () => !B.rete || D.ospite;          // chi fa muovere i bot, la tempesta e le casse
function umaniRemoti() { return B.rete ? [...D.altri.values()] : []; }
function squadraDi(f) { return f === 'io' ? B.mioTeam : f.team; }
function alleati(a, b) { return a !== b && squadraDi(a) === squadraDi(b); }
function compagniVivi() { return [...B.bot.filter(b => b.vivo && b.team === B.mioTeam), ...umaniRemoti().filter(a => a.vivo && a.team === B.mioTeam)]; }
function nomeDi(f) { return f === 'io' ? 'tu' : f ? f.nome || (f.def && f.def.nome) || '' : ''; }
// identificativo da mandare in rete: il codice del giocatore, oppure "b" più il numero del bot
function idDi(f) { if (!f) return null; if (f === 'io') return D.cid; if (f.remoto) return f.cid; if (f.bot) return 'b' + B.bot.indexOf(f); return null; }
function daId(s) { if (!s) return null; if (s === D.cid) return 'io'; if (s[0] === 'b') return B.bot[+s.slice(1)] || null; return D.altri.get(s) || null; }

async function battagliaAvvia(lancio, difficolta, opz = {}) {
  B.diff = DIFFICOLTA[difficolta] || B.diff || DIFFICOLTA.normale;
  B.squadre = [1, 2, 4].includes(opz.squadre) ? opz.squadre : B.squadre || 1;
  B.rete = !!opz.rete; B.seme = opz.seme || 0;
  G.stato = 'caricamento'; aggiornaPannello();
  G.citta = CENTRO_VELLETRI; G.osm = null;
  await preparaMappa();
  pulisciPartita();
  B.tutorial = !!opz.tutorial;
  B.caccia = !!opz.caccia && !opz.rete && !opz.tutorial;
  B.claude = !!opz.claude && !opz.rete && !opz.tutorial && !B.caccia;
  B.rivaleBot = null; B.cacciaFine = 0;
  G.modalita = 'battaglia'; G.pos = null; G.ondata = null;
  G.tempo = 0; G.campo = null; G.uccisi = 0; G.punti = 0; G.serie = { n: 0, fino: 0 }; G.ultimaFerita = -99; G.prossimaSpinta = 0;
  G.vita = 100; G.scudo = 0; G.alto = false; G.rampaSotto = null; G.cx = 0; G.cz = 0; G.velocitaExtra = 1;
  // come in Fortnite si parte col solo piccone: le armi si trovano nei forzieri
  G.arsenale = nuovoArsenale(null);
  G.arsenale.armi = { piccone: { caricatore: 0, camera: 0 } }; G.arsenale.corrente = 'piccone';
  G.arsenale.riserva = { '9mm': 0, cal12: 0, '762': 0, '308': 0, razzo: 0 };
  G.inventario = { granate: 0, kit: 0, cibo: 2, materiali: 40, pozioni: 0, radar: 0 };
  G.livello = 0; G.prossimaTurbo = 0; G.mira = false;
  D.trappole = []; D.radarFino = 0;
  B.detti30 = B.detti10 = false;
  B.lancio = lancio; B.attiva = true; B.morto = false; B.aTerra = false; B.finita = false; B.eliminazioni = 0; B.ultimoAggressore = null;
  B.inCasa = null; B.inCespuglio = false; B.vincitrice = null; B.dettaMeta = false; B.faseAnnunciata = null;
  // i cronometri della partita prima non valgono più: G.tempo ricomincia da zero
  for (const k of Object.keys(B)) if (/^(prossim|ultim|avviso)/.test(k) && typeof B[k] === 'number') B[k] = /^ultim/.test(k) ? -99 : 0;
  // da qui in poi, in rete, il caso è quello del seme comune: isola, forzieri, case, bus e bot uguali per tutti
  const casoVero = Math.random, mio = LUOGHI[lancio] || LUOGHI.piazza;
  if (B.seme) Math.random = generatoreCaso(B.seme);
  try {
  B.zona = { cx: 0, cz: 0, r: RAGGIO_ISOLA }; B.fase = 0; B.stadio = 'attesa'; B.fine = FASI_TEMPESTA[0].a + 4; B.eroFuori = false;
  B.prossima = prossimaZona(); B.annunciata = false; B.granateVive = [];

  // forzieri nei cinque luoghi
  D.casse = [];
  for (const L of Object.values(LUOGHI)) for (let i = 0; i < L.forzieri; i++) { const [x, z] = attorno(L.x, L.z, 13); D.casse.push(nuovoForziere(x, z, contenutoForziere())); }
  // altri forzieri sparsi per l'isola, lontano dai cinque luoghi
  for (let i = 0; i < 70; i++) { const [x, z] = attorno(0, 0, 90); D.casse.push(nuovoForziere(x, z, contenutoForziere())); }
  B.prossimaCassa = 25;
  creaCaseECespugli();

  // io: parto sul bus, sopra l'isola
  preparaBus(mio);

  // squadre: prima le persone, poi i bot riempiono i posti. Da soli, ognuno è una squadra a sé.
  const umani = B.rete ? D.giocatori.slice() : ['io'];
  const nBot = B.tutorial || B.claude ? 1 : B.rete ? Math.max(0, 12 - umani.length) : B.diff.bot;
  B.mioTeam = B.rete ? Math.floor(D.giocatori.indexOf(D.cid) / B.squadre) : 0;
  B.squadraUmani = {};
  umani.forEach((c, i) => { B.squadraUmani[c] = Math.floor(i / B.squadre); });

  // gli avversari: almeno due atterrano dove atterro io, così c'è subito da fare; i compagni atterrano con me
  const chiavi = Object.keys(LUOGHI), voci = vociSoldati();
  const atterraggi = [lancio, 'piazza', 'piazza', 'piazza', 'campanile', 'campanile', 'fontana', 'fontana', 'canile', 'canile', 'bosco', 'bosco'].filter((k, i) => !(i > 1 && k === lancio && Math.random() < 0.5));
  B.bot = NOMI_BOT.slice(0, nBot).map((nome, i) => {
    const team = B.caccia ? 1 : Math.floor((umani.length + i) / B.squadre), compagno = !B.rete && team === B.mioTeam;
    const L = compagno ? mio : LUOGHI[atterraggi[i % atterraggi.length]] || LUOGHI[scegli(chiavi)];
    let [x, z] = attorno(L.x, L.z, compagno ? 5 : 14);
    if (!compagno && Math.hypot(x - mio.x, z - mio.z) < 9) { x += 10; z += 6; }
    const b = {
      team, compagno,
      bot: true, tipo: 'soldato', def: { nome, raggio: 0.35 }, nome, x, z, vita: 100, scudo: 0, vivo: true, udito: false, ultimoSuono: -99,
      allertato: false, allertaFino: 0, occluso: false, occlusione: 0, alto: false, carica: false, stordito: 0, fase: Math.random() * 9, morteT: 0,
      sorgente: creaSorgente({ ref: 9, rolloff: 0.8, riverbero: 0.15 }), voce: voci.length ? voci[i % voci.length] : null, tono: caso(0.94, 1.06),
      arma: 'piccone', rar: 1, materiali: 40, livello: 0, granate: Math.random() < 0.5 ? 1 : 0, bersaglio: null, prossimoPensiero: caso(0, 0.5), prossimoSparo: 4 + caso(0, 2), colpiRaffica: 0,
      colpi: 0, passo: caso(0.88, 1.12), coraggio: caso(0.2, 0.5), sospetto: null, ingaggioT: 0,
      inAria: true, atterraA: compagno ? B.bus.tMeglio + caso(8, 10) : caso(4, B.bus.durata) + caso(7, 11),
      meta: null, prossimaMeta: 0, forziere: null, apreFino: 0, prossimoPasso: 0, prossimaCura: 20, ultimoAggressore: null, bravura: caso(0.75, 1.1), lato: Math.random() < 0.5 ? -1 : 1,
    };
    posiziona(b.sorgente, x, 0, z, true);
    return b;
  });
  // ognuno col suo carattere; nella caccia all'uomo partono già armati
  for (const b of B.bot) {
    b.carattere = b.compagno ? 'normale' : scegli(['normale', 'normale', 'cecchino', 'aggressivo', 'prudente']);
    if (b.carattere === 'aggressivo') { b.coraggio = 0.95; b.passo *= 1.08; }
    if (b.carattere === 'prudente') b.coraggio = 0.25;
    if (B.caccia) { b.arma = b.carattere === 'cecchino' ? 'precisione' : scegli(['pistola', 'pompa', 'mitra', 'mitraglietta']); b.colpi = CAPIENZA_BOT[b.arma]; b.scudo = 50; }
  }
  } finally { Math.random = casoVero; }
  // il rivale: se l'ultima volta qualcuno ti ha eliminato, stavolta c'è di nuovo e ti viene a cercare
  const riv = !B.rete && !B.tutorial && !B.claude ? leggiRivale() : null;
  if (B.claude) preparaClaude();
  if (riv && riv.nome) {
    const nemici = B.bot.filter(b => !b.compagno);
    const r = nemici.find(b => b.nome === riv.nome) || nemici[0];
    if (r) {
      r.nome = r.def.nome = riv.nome; r.rivale = true; r.volte = riv.volte || 1;
      r.bravura = Math.min(1.25, r.bravura + 0.15); r.coraggio = 0.9; if (r.carattere === 'prudente') r.carattere = 'normale';
      B.rivaleBot = r;
    }
  }
  G.nemici = B.bot.filter(b => b.team !== B.mioTeam);
  const radioVoci = ['radio', 'radio_romano', 'radio_napoletano'], primo = casoInt(0, 2);
  B.bot.filter(b => b.team === B.mioTeam).forEach((b, i) => { b.radio = radioVoci[(primo + i) % 3]; });
  if (B.rete) preparaUmaniRemoti();

  B.fontana = loopInPunto('fontana', LUOGHI.fontana.x, LUOGHI.fontana.z, 0.35, { ref: 5 });
  B.sorgTempesta = creaSorgente({ ref: 3, riverbero: 0.2 });
  B.sorgTempesta.src = suona('zona', { dest: B.sorgTempesta.ingresso, gain: 0, loop: true });
  B.prossimoLuogo = 6;

  aggiornaAscoltatore(G.x, G.z, G.rotta);
  avviaAmbiente();
  G.stato = 'gioco'; G.pausa = B.rete || (typeof TOCCO !== 'undefined' && TOCCO) ? false : document.pointerLockElement !== tela;
  if (B.tutorial) { tutorialInizia(); aggiornaAscoltatore(G.x, G.z, G.rotta); aggiornaPannello(); return; }
  avviaBus();
  const compagni = compagniVivi().map(c => c.nome);
  const squadra = B.squadre > 1 ? (compagni.length ? `Sei in squadra con ${compagni.join(' e ')}. ` : 'Sei in squadra. ') : '';
  const titolo = B.caccia ? "Caccia all'uomo: sei tu il bersaglio. " : B.claude ? `Sfida contro Claude, uno contro uno. ${statClaude()} ` : '';
  parla(`${G.pausa ? 'Clicca per partire. ' : ''}${titolo}${squadra}Sei sul bus, ${B.bus.verso}. Vuoi atterrare a ${mio.nome}: ti dico io quando lanciarti. Da 1 a 5 cambi luogo. Spazio per lanciarti.`, 2);
  aggiornaPannello();
}

// ---------------------------------------------------------------- il bus e la caduta
// Come in Fortnite: il bus attraversa l'isola in linea retta, si salta con Spazio, si cade in picchiata
// e poi si apre il deltaplano. Durante la caduta W va avanti, il mouse e le frecce girano.
// Un segnale sonoro arriva dal luogo scelto, così si sa dove planare.
const BUS = { quota: 110, velocita: 15, raggio: 118, picchiata: 24, vela: 6, apriA: 35, avantiPicchiata: 22, avantiVela: 12 };

function preparaBus(meta) {
  // una rotta dritta che passa a non più di 25 metri dal centro
  const a = caso(-Math.PI, Math.PI), [ux, uz] = avanti(a), [px, pz] = destraDi(a), o = caso(-25, 25);
  const ax = px * o - ux * BUS.raggio, az = pz * o - uz * BUS.raggio;
  const durata = 2 * BUS.raggio / BUS.velocita;
  // il momento migliore per saltare: quando il bus passa più vicino al luogo scelto, un po' prima
  const tMeglio = lim(((meta.x - ax) * ux + (meta.z - az) * uz) / BUS.velocita - 2.5, 1, durata - 1);
  B.bus = { ax, az, ux, uz, rotta: a, durata, t: 0, tMeglio, detto: false, prossimoTic: 0, verso: `da ${puntoCardinale(a + Math.PI)} verso ${puntoCardinale(a)}` };
  B.meta = meta; B.cielo = 'bus'; B.quota = BUS.quota; B.atterratoA = 1e9;
  G.x = ax; G.z = az; G.rotta = a; G.occupatoFino = Infinity;
}

// Il bus: registrazioni vere di un motore di bus (dentro la cabina, con le vibrazioni della carrozzeria)
// e di un bus in strada, più il vento fuori dai finestrini. Si parte con la porta ad aria compressa che si apre.
function anelloReale(nome, volume, filtro) {
  const ctx = Audio3D.ctx, g = ctx.createGain(); g.gain.value = 0;
  let dest = g;
  if (filtro) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filtro; f.connect(g); dest = f; }
  g.connect(Audio3D.master);
  const src = suona(nome, { dest, loop: true, offset: Math.random() * ((Audio3D.buf[nome] || {}).duration || 0) });
  g.gain.setTargetAtTime(volume, ctx.currentTime, 0.6);
  return { g, src, filtro: dest !== g ? dest : null };
}
function avviaBus() {
  const ctx = Audio3D.ctx;
  B.suonoBus = {
    motore: anelloReale('bus_motore', 0.85), strada: anelloReale('bus_strada', 0.45),
    vento: anelloReale('vento_forte', 0.08, 900), caduta: anelloReale('vento_caduta', 0), vela: anelloReale('paracadute', 0),
  };
  suona('porta_bus', { gain: 0.9, quando: 0.8 });
  clacson(ctx.currentTime + 2.4);
}
function clacson(quando) {
  const ctx = Audio3D.ctx, g = ctx.createGain(), f = ctx.createBiquadFilter();
  f.type = 'lowpass'; f.frequency.value = 1800; g.gain.setValueAtTime(0, quando);
  g.gain.linearRampToValueAtTime(0.12, quando + 0.02); g.gain.setValueAtTime(0.12, quando + 0.28); g.gain.linearRampToValueAtTime(0, quando + 0.34);
  for (const fr of [349, 440]) { const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = fr; o.connect(f); o.start(quando); o.stop(quando + 0.36); }
  f.connect(g).connect(Audio3D.master);
}
function volume(anello, v, tempo = 0.3) { if (anello) anello.g.gain.setTargetAtTime(v, Audio3D.ctx.currentTime, tempo); }
function fermaSuonoBus() {
  const S = B.suonoBus; if (!S) return;
  for (const a of [S.motore, S.strada, S.vento, S.caduta, S.vela]) volume(a, 0, 0.4);
  const via = B.busCheVa; B.busCheVa = null;
  setTimeout(() => { for (const a of [S.motore, S.strada, S.vento, S.caduta, S.vela]) try { a.src.stop(); } catch (e) { /* già fermo */ } if (via) fermaLoop(via); }, 2000);
  B.suonoBus = null;
}

// sul bus o in volo, da 1 a 5: scelgo dove atterrare
function scegliLuogoInVolo(n) {
  const k = Object.keys(LUOGHI)[n - 1]; if (!k) return;
  B.meta = LUOGHI[k]; B.lancio = k;
  if (B.cielo === 'bus') {
    const U = B.bus;
    U.tMeglio = lim(((B.meta.x - U.ax) * U.ux + (B.meta.z - U.az) * U.uz) / BUS.velocita - 2.5, 1, U.durata - 1); U.detto = U.t >= U.tMeglio;
  }
  suona('tic', { gain: 0.5 });
  cieloInfo();
}

// Spazio sul bus: salto
function saltaDalBus() {
  if (B.cielo !== 'bus') return;
  B.cielo = 'caduta'; B.prossimaGuida = G.tempo + 0.3; B.prossimaFrase = G.tempo + 4;
  const S = B.suonoBus;
  if (S) {
    // fuori dal bus: la cabina sparisce, arriva il vento della caduta; il bus continua per la sua strada e lo senti allontanarsi
    volume(S.motore, 0, 0.25); volume(S.strada, 0, 0.25); volume(S.vento, 0.25, 0.2); volume(S.caduta, 1.0, 0.15);
    if (S.vento.filtro) S.vento.filtro.frequency.setTargetAtTime(6000, Audio3D.ctx.currentTime, 0.2);
    const U = B.bus;
    B.busCheVa = loopInPunto('bus_motore', G.x, G.z, 1.6, { ref: 25 }); B.busCheVa.t0 = U.t;
  }
  suona('porta_bus', { gain: 0.6, rate: 1.1 });
  suona('lancio', { gain: 0.9, rate: 0.7 });
  parla(`Lanciato! ${guidaCielo()} Tieni W per andare avanti.`, 1);
}

function guidaCielo() {
  const L = B.meta, d = Math.hypot(L.x - G.x, L.z - G.z);
  if (d < 6) return `${L.nome} sotto di te.`;
  return `${L.nome} ${direzioneRelativa(avvolgi(rottaVerso(G.x, G.z, L.x, L.z) - G.rotta))}, ${metri(d)}.`;
}
// tasto O in volo
function cieloInfo() {
  if (B.cielo === 'bus') {
    const manca = B.bus.tMeglio - B.bus.t;
    parla(manca > 0.5 ? `Lanciati tra ${Math.round(manca)} secondi per ${B.meta.nome}.` : `Lanciati adesso per ${B.meta.nome}!`, 1);
  } else parla(`${guidaCielo()} Altezza ${Math.round(B.quota)} metri${B.quota < BUS.apriA ? ', paracadute aperto' : ''}.`, 1);
}

function aggiornaCielo(dt) {
  if (B.cielo === 'bus') {
    const U = B.bus;
    U.t += dt;
    G.x = U.ax + U.ux * BUS.velocita * U.t; G.z = U.az + U.uz * BUS.velocita * U.t;
    // un tic che accelera mentre ci si avvicina al momento giusto, poi l'avviso a voce
    const manca = U.tMeglio - U.t;
    if (G.tempo >= U.prossimoTic && manca > 0) { suona('tic', { gain: 0.35, rate: 1 + lim(1 - manca / 10, 0, 1) * 0.6 }); U.prossimoTic = G.tempo + lim(manca / 6, 0.2, 1.2); }
    if (!U.detto && manca <= 0) { U.detto = true; suona('cassa_ping', { gain: 0.9 }); annuncio('lanciati', `Lanciati adesso per ${B.meta.nome}! Spazio.`, 2); }
    if (U.t >= U.durata - 0.5) { parla("Fine del volo: il pilota ti fa scendere.", 1); saltaDalBus(); }
    return;
  }
  if (B.busCheVa) {
    const U = B.bus, V = B.busCheVa; U.t += dt;
    const bx = U.ax + U.ux * BUS.velocita * U.t, bz = U.az + U.uz * BUS.velocita * U.t;
    posiziona(V, bx, BUS.quota - B.quota, bz);
    if (U.t - V.t0 > 14) { fermaLoop(V); B.busCheVa = null; }
  }
  // caduta: prima in picchiata, poi col paracadute
  const vela = B.quota < BUS.apriA;
  if (vela && !B.velaAperta) {
    B.velaAperta = true; suona('raccogli', { gain: 0.8, rate: 1.2 }); suona('lancio', { gain: 0.6, rate: 0.5 });
    const S = B.suonoBus; if (S) { volume(S.caduta, 0.15, 0.4); volume(S.vento, 0.35, 0.4); volume(S.vela, 0.7, 0.2); }
    annuncio('paracadute', 'Paracadute aperto.', 0);
  }
  B.quota -= (vela ? BUS.vela : BUS.picchiata) * dt;
  let f = 0;
  if (G.tasti.KeyW || G.tasti.ArrowUp) f += 1;
  if (G.tasti.KeyS || G.tasti.ArrowDown) f -= 0.5;
  if (f) {
    const [fx, fz] = avanti(G.rotta), v = (vela ? BUS.avantiVela : BUS.avantiPicchiata) * f * dt;
    G.x += fx * v; G.z += fz * v;
    const r = Math.hypot(G.x, G.z), max = RAGGIO_ISOLA - 2;
    if (r > max) { G.x *= max / r; G.z *= max / r; }
  }
  // il segnale dal luogo scelto: sempre più fitto man mano che ci si avvicina
  if (G.tempo >= B.prossimaGuida) {
    const L = B.meta, d = Math.hypot(L.x - G.x, L.z - G.z);
    suonaInPunto('cassa_ping', L.x, L.z, { gain: 1.3, ref: 60, riverbero: 0.1, rate: d < 10 ? 1.3 : 1 });
    B.prossimaGuida = G.tempo + lim(d / 60, 0.35, 1.2);
  }
  if (G.tempo >= B.prossimaFrase) { B.prossimaFrase = G.tempo + 5; parla(`${guidaCielo()} ${Math.round(B.quota)} metri.`, 0); }
  if (B.quota <= 0) atterra();
}

function atterra() {
  B.cielo = null; B.quota = 0; B.velaAperta = false; B.atterratoA = G.tempo;
  fermaSuonoBus();
  G.occupatoFino = G.tempo;
  // se fuori dall'isola (non dovrebbe), dentro
  const r = Math.hypot(G.x, G.z); if (r > RAGGIO_ISOLA - 2) { G.x *= (RAGGIO_ISOLA - 2) / r; G.z *= (RAGGIO_ISOLA - 2) / r; }
  // la tempesta e le casse col paracadute partono da adesso
  B.fine = G.tempo + FASI_TEMPESTA[0].a; B.annunciata = false; B.prossimaCassa = G.tempo + 25;
  suona('corpo_cade', { gain: 0.6, rate: 1.3 });
  colpoInizio();
  if (typeof PadEventi !== 'undefined') PadEventi.atterra();
  let vicino = null;
  for (const L of Object.values(LUOGHI)) { const d = Math.hypot(L.x - G.x, L.z - G.z); if (!vicino || d < vicino.d) vicino = { L, d }; }
  const dove = vicino.d < 20 ? vicino.L.nome : `${metri(vicino.d)} da ${vicino.L.nome}`;
  annuncio('aterra', "A terra. Trova un'arma.", 2);
  if (!B.caccia && B.bot.some(o => o.vivo && !alleati('io', o) && Math.hypot(o.x - G.x, o.z - G.z) < 30)) pianifica(3.4, () => annuncio('atterraggio_caldo', 'Atterraggio caldo: ci sono nemici vicini!', 2));
  if (!B.caccia && !B.claude) pianifica(1.8, () => parla(`${dove}. Hai solo il piccone. ${rimasti()} in gara.`, 1));
  else pianifica(1.2, () => parla(`${dove}.`, 1));
  if (compagniVivi().length) pianifica(5, () => { const c = compagniVivi()[0]; if (c) radio('seguo', `${c.nome}, alla radio`, c.radio); });
  if (B.caccia) {
    // undici contro uno: si parte armati, e la tempesta non c'è; si deve resistere cinque minuti
    const A = G.arsenale;
    A.armi.mitra = { caricatore: ARMI.mitra.capacita, camera: 1, rarita: 1.15 }; A.armi.pompa = { caricatore: ARMI.pompa.capacita, camera: 1, rarita: 1 };
    A.riserva[ARMI.mitra.munizione] += 120; A.riserva[ARMI.pompa.munizione] += 24; A.corrente = 'mitra';
    G.inventario.pozioni = 2; G.inventario.kit = 1; G.inventario.granate = 2; G.scudo = 50;
    B.fine = 1e9; B.cacciaFine = G.tempo + CACCIA_DURATA; B.prossimoDrone = G.tempo + CACCIA_DRONE; B.cacciaDetto = 5;
    pianifica(2.6, () => annuncio('caccia', 'Sei il bersaglio. Resisti.', 2));
    pianifica(5, () => parla('Hai il fucile d\'assalto, il fucile a pompa, due piastre e due granate. Undici ti cercano. Ogni tanto un drone dice a tutti dove sei: quando lo senti, spostati. Resisti cinque minuti.', 1));
  }
  if (B.claude) {
    // uno contro uno: tutti e due armati, niente tempesta
    const A = G.arsenale;
    A.armi.mitra = { caricatore: ARMI.mitra.capacita, camera: 1, rarita: 1.15 }; A.armi.pistola = { caricatore: ARMI.pistola.capacita, camera: 1, rarita: 1 };
    A.riserva[ARMI.mitra.munizione] += 120; A.riserva[ARMI.pistola.munizione] += 30; A.corrente = 'mitra';
    G.inventario.pozioni = 1; G.inventario.kit = 1; G.inventario.granate = 1; G.scudo = 50;
    B.fine = 1e9; B.prossimoOrecchio = G.tempo + 25;
    pianifica(2.5, () => claudeDice("Eccomi. Sono atterrato anch'io. Hai il fucile d'assalto, la pistola, una piastra e una granata, come me. Vediamo chi sente meglio.", true));
  }
  if (B.rivaleBot) pianifica(B.caccia ? 16 : 6, () => { const r = B.rivaleBot; if (!r || !r.vivo || B.morto) return; annuncio('rivale', 'Il tuo rivale è in partita.', 1); pianifica(2.4, () => parla(`È ${r.nome}. Ti ha eliminato ${r.volte === 1 ? 'l\'ultima volta' : r.volte + ' volte di fila'}. Ti sta cercando.`, 1)); });
}

// ---------------------------------------------------------------- tempesta
function prossimaZona() {
  const f = FASI_TEMPESTA[B.fase]; if (!f) return null;
  const a = caso(-Math.PI, Math.PI), d = Math.random() * Math.max(0, B.zona.r - f.r) * 0.8;
  return { cx: B.zona.cx + Math.sin(a) * d, cz: B.zona.cz - Math.cos(a) * d, r: f.r };
}

// la tempesta: la voce del narratore, poi da che parte andare
function annunciaTempesta(avanza, testo) {
  if (!avanza && B.fase >= FASI_TEMPESTA.length - 1) annuncio('zona_finale', 'Zona finale. Ultimo scontro.', 1);
  else if (avanza) annuncio('tempesta_avanza', 'La tempesta avanza.', 1); else annuncio('tempesta_arriva', testo || 'La tempesta sta arrivando.', 1);
  pianifica(2.2, () => parla(`${avanza ? '' : (testo || '') + ' '}${dovePerLaZona()}`, 1));
}
function dovePerLaZona() {
  const P = B.prossima || B.zona, d = Math.hypot(P.cx - G.x, P.cz - G.z);
  if (d <= Math.max(P.r - 2, 1)) return 'Sei nella zona sicura.';
  return `Zona sicura ${direzioneRelativa(avvolgi(rottaVerso(G.x, G.z, P.cx, P.cz) - G.rotta))}, ${metri(Math.max(1, d - P.r))}.`;
}

function aggiornaTempesta() {
  const f = FASI_TEMPESTA[B.fase];
  if (B.cielo || B.caccia) return;
  if (comandoBR()) {
  if (f && !B.annunciata && B.fine - G.tempo < (B.fase === 0 ? 20 : 999) && G.tempo > (B.atterratoA || 0) + 5) { B.annunciata = true; annunciaTempesta(false, `Tempesta tra ${Math.round(B.fine - G.tempo)} secondi.`); }
  if (f && G.tempo >= B.fine) {
    if (B.stadio === 'attesa') {
      B.stadio = 'chiusura'; B.da = { ...B.zona }; B.fine = G.tempo + f.c;
      annunciaTempesta(true);
    } else {
      B.zona = { ...B.prossima }; B.fase++; B.stadio = 'attesa';
      const n = FASI_TEMPESTA[B.fase];
      if (n) { B.fine = G.tempo + n.a; B.prossima = prossimaZona(); B.annunciata = false; } else B.prossima = null;
    }
  }
  if (B.stadio === 'chiusura' && f && B.da) {
    const k = lim(1 - (B.fine - G.tempo) / f.c, 0, 1), P = B.prossima;
    B.zona = { cx: B.da.cx + (P.cx - B.da.cx) * k, cz: B.da.cz + (P.cz - B.da.cz) * k, r: B.da.r + (P.r - B.da.r) * k };
  }
  }
  // io e la tempesta: ronzio dal bordo quando è vicino, danni se sono fuori (lo scudo non protegge)
  const Z = B.zona, dx = G.x - Z.cx, dz = G.z - Z.cz, c = Math.hypot(dx, dz), fuori = c > Z.r;
  const [ux, uz] = c > 0.5 ? [dx / c, dz / c] : avanti(G.rotta);
  if (fuori) posiziona(B.sorgTempesta, G.x, 0.3, G.z); else posiziona(B.sorgTempesta, Z.cx + ux * Z.r, 0, Z.cz + uz * Z.r);
  B.sorgTempesta.src.guadagno.gain.setTargetAtTime(B.morto ? 0 : fuori ? 1.2 : Z.r - c < 10 ? 0.6 : 0, Audio3D.ctx.currentTime, 0.3);
  const danno = (FASI_TEMPESTA[Math.min(B.fase, FASI_TEMPESTA.length - 1)] || { d: 10 }).d;
  if (fuori && !B.morto && G.tempo > 4) {
    if (!B.eroFuori) { annuncio('fuori_zona', 'Sei fuori dalla zona sicura. Muoviti!', 2); pianifica(2.8, () => parla(dovePerLaZona(), 1)); B.prossimoDanno = G.tempo + 1; }
    if (G.tempo >= B.prossimoDanno) {
      B.prossimoDanno = G.tempo + 1;
      G.vita -= danno; G.effetti.dolore = 0.6; G.ultimaFerita = G.tempo;
      suona(scegli(['dolore1', 'dolore2', 'dolore3']), { gain: 0.5 });
      if (G.vita <= 0) { G.vita = 0; B.ultimoAggressore = null; morte(); }
    }
  }
  B.eroFuori = fuori;
  if (comandoBR()) for (const b of B.bot) {
    if (b.vivo && !b.inAria && Math.hypot(b.x - Z.cx, b.z - Z.cz) > Z.r && G.tempo >= (b.prossimoDannoT || 0)) { b.prossimoDannoT = G.tempo + 1; b.vita -= danno; if (b.vita <= 0) elimina(b, null); }
  }
  // la tempesta si porta via forzieri e costruzioni
  D.casse = D.casse.filter(k => Math.hypot(k.x - Z.cx, k.z - Z.cz) <= Z.r + 3);
  for (const k of G.costruzioni) if (!k.casa && Math.hypot(k.x - Z.cx, k.z - Z.cz) > Z.r + 3) k.vita = 0;
}

// ---------------------------------------------------------------- avversari
const PASSI_BOT = /^(io_passo|corsa|erba|acqua|sassi|legno_colpito|corpo_cade)/;
function suonoBot(b, nome, opz = {}) {
  b.ultimoSuono = G.tempo; b.udito = true;
  if (reteBR() && D.ospite && !PASSI_BOT.test(nome) && !opz.locale) duelloInvia({ t: 'bsu', i: B.bot.indexOf(b), n: nome, g: +(opz.gain ?? 1).toFixed(2), r: +(opz.rate ?? 1).toFixed(2) });
  return suona(nome, { dest: b.sorgente.ingresso, ...opz });
}
// categorie nuove: se una voce non le ha ancora registrate, usa una frase che ha già (o tace)
const RIPIEGO_FRASI = { visto: 'minaccia', perso: null, eliminato: 'attacco', cura: null, costruisce: 'carica', arma: null, provoca: 'attacco' };
function fraseBot(b, categoria) {
  if (RIPIEGO_FRASI[categoria] !== undefined && !((Audio3D.voci[b.voce] || {})[categoria] || []).length) { categoria = RIPIEGO_FRASI[categoria]; if (!categoria) return; }
  if (reteBR() && D.ospite) duelloInvia({ t: 'bvo', i: B.bot.indexOf(b), k: categoria });
  if (alleati('io', b)) { // i compagni parlano alla radio
    const cat = { minaccia: 'contatto', attacco: 'contatto', spara: 'contatto', ricarica: 'ricarica', colpito: 'colpito' }[categoria];
    if (cat && !B.morto) radio(cat, `${b.nome}, alla radio`, b.radio);
    return;
  }
  if (G.tempo < B.prossimaVoce || Math.hypot(b.x - G.x, b.z - G.z) > 30) return; // uno alla volta, e solo se è vicino
  B.prossimaVoce = G.tempo + 3.5;
  b.ultimoSuono = G.tempo;
  fraseNemico(b, categoria);
}
// un muro ferma la linea tra due punti solo se nessuno dei due sta più in alto del muro
function muroTra(ax, az, bx, bz, la = 0, lb = 0) {
  return G.costruzioni.find(c => c.tipo === 'barricata' && c.vita > 0 && (c.livello || 0) >= Math.max(la, lb) && segmentiIncrociati(ax, az, bx, bz, c.ax, c.az, c.bx, c.bz)) || null;
}
const posDi = f => f === 'io' ? [G.x, G.z] : [f.x, f.z];
const vivoDi = f => f === 'io' ? !B.morto : f.vivo && !f.inAria;
const eUmano = f => f === 'io' || !!(f && f.remoto);

// Un avversario si accorge di me solo se mi vede da vicino o mi sente: uno sparo, una corsa, un colpo ricevuto.
// Se poi mi perde, va a controllare l'ultimo punto in cui mi ha sentito, con passo cauto.
const CAPIENZA_BOT = { pistola: 15, pompa: 6, mitra: 30, precisione: 5, piccone: 0, mitraglietta: 30, lanciarazzi: 1 };
// La vista di un bot, come quella di un giocatore che ci vede: davanti a sé (circa 140 gradi), fino a una certa distanza
// (più lontano con la difficoltà, e se sei in alto), mai attraverso muri e case, e nel cespuglio ti vede solo addosso.
function vistaBot(b, x, z, livello, nascostoLi, d) {
  const portata = ((B.diff && B.diff.vista) || 40) + (livello || 0) * 6;
  if (d > portata) return false;
  if (nascostoLi && d > 3.5) return false;
  if (d > 5 && b.dir !== undefined && Math.abs(avvolgi(rottaVerso(b.x, b.z, x, z) - b.dir)) > 1.22) return false; // fuori dal campo visivo
  return !muroTra(b.x, b.z, x, z, b.livello || 0, livello || 0);
}
function miPercepisce(b, d) {
  if (vistaBot(b, G.x, G.z, G.livello, nascosto(), d)) { if (d > 15 && G.tempo - (b.vistoIo || -99) > 8) b.appenaVisto = true; return true; }
  // vista: da vicino, se non c'è un muro in mezzo e non sono nascosto in un cespuglio
  if (d < 11 && !muroTra(b.x, b.z, G.x, G.z, b.livello || 0, G.livello || 0) && !(nascosto() && d > 3.5)) return true;
  if (G.tempo - (B.ultimoMioSparo || -99) < 2.5 && d < 110) return true;
  if (G.tempo - (B.ultimoMioSparoSilenziato || -99) < 2.5 && d < 18) return true; // col silenziatore mi sentono solo da vicino
  if (G.tempo - (G.ultimaCorsa || -99) < 0.8 && d < 24) return true;
  if (b.ultimoAggressore === 'io' && G.tempo < b.allertaFino) return true;
  if (b.bersaglio === 'io' && G.tempo - (b.vistoIo || -99) < 2.5 && d < 60) return true; // mi segue ancora per un attimo
  return false;
}
// lo stesso, per un giocatore in rete
function percepisceRemoto(b, a, d) {
  if (vistaBot(b, a.x, a.z, a.livello, a.nascosto, d)) return true;
  if (d < 11 && !muroTra(b.x, b.z, a.x, a.z, b.livello || 0, a.livello || 0) && !(a.nascosto && d > 3.5)) return true;
  if (G.tempo - (a.ultimoSparoT || -99) < 2.5 && d < 110) return true;
  if (a.mov === 2 && d < 24) return true;
  if (b.ultimoAggressore === a && G.tempo < b.allertaFino) return true;
  if (b.bersaglio === a && G.tempo - (b.vistoT || -99) < 2.5 && d < 60) return true;
  return false;
}
// il compagno umano più vicino che un bot segue (in squadra)
function capoDi(b) {
  let c = null;
  for (const f of ['io', ...umaniRemoti()]) {
    if (squadraDi(f) !== b.team || (f === 'io' ? B.morto : !f.vivo)) continue;
    const [x, z] = posDi(f), d = Math.hypot(x - b.x, z - b.z);
    if (!c || d < c.d) c = { f, d, x, z, aTerra: f === 'io' ? B.aTerra : !!f.aTerra };
  }
  return c;
}
function pensa(b) {
  // sceglie il bersaglio: il combattente vivo più vicino entro 38 metri
  let best = null;
  for (const f of ['io', ...umaniRemoti(), ...B.bot]) {
    if (f === b || !vivoDi(f) || alleati(b, f)) continue;
    if (f === 'io' && (B.cielo || G.tempo < B.atterratoA + 6)) continue; // in volo e nei primi secondi dopo l'atterraggio nessuno mi prende di mira
    // al massimo due avversari prendono di mira la stessa persona: di più non si capirebbe niente
    if (eUmano(f) && b.bersaglio !== f && B.bot.filter(o => o.vivo && o !== b && o.bersaglio === f).length >= (B.caccia ? 3 : 2)) continue;
    const [x, z] = posDi(f), d = Math.hypot(x - b.x, z - b.z);
    if (f === 'io') {
      if (!miPercepisce(b, d)) continue;
      b.vistoIo = G.tempo; if (!b.compagno) b.sospetto = { x: G.x + caso(-3, 3), z: G.z + caso(-3, 3), t: G.tempo };
    } else if (f.remoto) {
      if (!percepisceRemoto(b, f, d)) continue;
      b.vistoT = G.tempo;
    }
    if (d < (b.arma === 'piccone' ? 9 : eUmano(f) ? 70 : 45) && (!best || d < best.d)) best = { f, d };
  }
  if (b.allertato) { b.allertato = false; b.allertaFino = G.tempo + 8; }
  const sveglio = best && (eUmano(best.f) || best.d < 28 || G.tempo < b.allertaFino);
  const prima = b.bersaglio;
  b.bersaglio = sveglio ? best.f : null;
  if (prima === 'io' && !b.bersaglio && G.tempo - (b.dettoPerso || -99) > 20 && Math.random() < 0.5) { b.dettoPerso = G.tempo; fraseBot(b, 'perso'); }
  if (b.bersaglio && b.bersaglio !== prima) {
    b.ingaggioT = G.tempo; // la mira si assesta nei primi secondi, come per una persona
    b.prossimoSparo = Math.max(b.prossimoSparo, G.tempo + (b.bersaglio === 'io' ? caso(1.2, 2.0) * B.diff.reazione : caso(0.5, 1.1)) / b.bravura); // tempo di reazione
    if (b.bersaglio === 'io') { fraseBot(b, b.appenaVisto ? 'visto' : b.carattere === 'aggressivo' && Math.random() < 0.6 ? 'attacco' : 'minaccia'); b.appenaVisto = false; if (b.claude) claudeDice(scegli(['Ti ho trovato.', 'Eccoti.', 'Ti vedo. Pronto?'])); }
    // un compagno vede un nemico: me lo dice, con la direzione rispetto a me
    if (b.team === B.mioTeam && !B.morto && G.tempo - (B.ultimaChiamata || -9) > 6) {
      B.ultimaChiamata = G.tempo;
      const [tx, tz] = posDi(b.bersaglio);
      parla(`${b.nome}: nemico ${direzioneRelativa(avvolgi(rottaVerso(G.x, G.z, tx, tz) - G.rotta))}, ${metri(Math.hypot(tx - G.x, tz - G.z))}.`, 0);
    }
  }
  // senza nemici: va al forziere più vicino, se ce n'è uno
  if (!b.bersaglio && !b.forziere) {
    let f = null;
    // senza armi va a cercarle anche lontano; armato bene raccoglie solo quello che ha vicino, e più passa il tempo più pensa a combattere
    const dopo = G.tempo - B.atterratoA;
    const cerca = b.arma === 'piccone' ? 150 : B.caccia || dopo > 120 ? 10 : valoreArmaBot(b, b.arma) >= 2 ? 20 : 55;
    const capo = capoDi(b);
    for (const c of D.casse) {
      const d = Math.hypot(c.x - b.x, c.z - b.z);
      if (capo && Math.hypot(c.x - capo.x, c.z - capo.z) > 25) continue; // un compagno non si allontana troppo da me
      if (d < cerca && (!f || d < f.d)) f = { c, d };
    }
    b.forziere = f ? f.c : null;
  }
}

function aggiornaBot(b, dt) {
  if (!b.vivo) { b.morteT += dt; return; }
  if (b.fantoccio) { aggiornaFantoccio(b); return; }
  if (b.inAria) {
    // ancora in volo: non si sente e non si vede finché non tocca terra
    b.udito = false;
    if (G.tempo < b.atterraA) return;
    b.inAria = false; b.prossimoSparo = G.tempo + 3;
    if (!B.cielo && Math.hypot(b.x - G.x, b.z - G.z) < 45) suonoBot(b, 'corpo_cade', { gain: 0.9, rate: 1.2 });
  }
  b.fase += dt;
  b.udito = G.tempo - b.ultimoSuono < 6; // chi sta zitto e fermo non si sa dov'è
  if (b.stordito > 0) b.stordito -= dt;
  if (G.tempo >= b.prossimoPensiero) { b.prossimoPensiero = G.tempo + 0.4; pensa(b); }
  const Z = B.zona, P = B.prossima || B.zona;
  const fuoriZona = Math.hypot(b.x - Z.cx, b.z - Z.cz) > Z.r - 2;
  const fuoriProssima = B.stadio === 'chiusura' && Math.hypot(b.x - P.cx, b.z - P.cz) > P.r - 3;
  let mx = 0, mz = 0, v = 0, capo = null;
  const T = b.bersaglio && vivoDi(b.bersaglio) ? b.bersaglio : null;
  if (T) { const [tx, tz] = posDi(T); b.dir = rottaVerso(b.x, b.z, tx, tz); } // in combattimento guarda il nemico
  const W = ARMI_BOT[b.arma];

  // una granata che fa bip lì vicino: scappa dalla parte opposta
  const granata = B.granateVive.find(g => g.boom > G.tempo && g.boom - G.tempo < 2.7 && Math.hypot(g.x - b.x, g.z - b.z) < 8.5);
  b.cauto = false;
  if (granata) {
    const d = Math.hypot(b.x - granata.x, b.z - granata.z) || 1; mx = (b.x - granata.x) / d; mz = (b.z - granata.z) / d; v = 5.2;
    if (!b.urlatoGranata) { b.urlatoGranata = true; if (Math.random() < 0.5) fraseBot(b, 'colpito'); }
  } else if (G.tempo < b.apreFino) { b.urlatoGranata = false; /* sta aprendo un forziere o si cura: fermo */ }
  else if ((capo = capoDi(b)) && capo.aTerra && capo.d < 60) {
    // il compagno è a terra: corre a rianimarlo
    if (capo.d > 1.4) { mx = (capo.x - b.x) / capo.d; mz = (capo.z - b.z) / capo.d; v = 4.4; b.rianima = 0; }
    else {
      b.rianima = (b.rianima || 0) + dt;
      if (!b.dettoRianimo && capo.f === 'io') { b.dettoRianimo = true; if (!radio('rianimo', `${b.nome} ti sta rianimando`, b.radio)) parla(`${b.nome} ti sta rianimando.`, 1); }
      if (b.rianima > 4) { b.rianima = 0; b.dettoRianimo = false; if (capo.f === 'io') rianimami(); else duelloInvia({ t: 'rianima', a: capo.f.cid }); }
    }
  }
  else if (G.tempo < (b.fugaFino || 0)) {
    // ferito grave: scappa via da chi lo colpisce, poi si ferma a curarsi
    const [ax, az] = b.fugaDa ? posDi(b.fugaDa) : [G.x, G.z], d = Math.hypot(b.x - ax, b.z - az) || 1;
    mx = (b.x - ax) / d - (az - b.z) / d * b.lato * 0.5; mz = (b.z - az) / d + (ax - b.x) / d * b.lato * 0.5; v = 4.6;
    if (G.tempo + dt >= b.fugaFino) { fraseBot(b, 'cura'); b.apreFino = G.tempo + 3.2; suonoBot(b, 'raccogli', { gain: 0.6, rate: 0.75 }); pianifica(3.2, () => { if (b.vivo) b.vita = Math.min(100, b.vita + 40); }); }
  } else if (fuoriZona || fuoriProssima) {
    const d = Math.hypot(P.cx - b.x, P.cz - b.z) || 1; mx = (P.cx - b.x) / d; mz = (P.cz - b.z) / d; v = fuoriZona ? 4.6 : 3.2;
  } else if (T) {
    const [tx, tz] = posDi(T), d = Math.hypot(tx - b.x, tz - b.z) || 1, ux = (tx - b.x) / d, uz = (tz - b.z) / d;
    // il cecchino tiene le distanze, l'aggressivo ti corre addosso, il prudente resta al riparo in casa
    const dist = b.carattere === 'cecchino' ? Math.max(W.distanza, 26) : b.carattere === 'aggressivo' ? W.distanza * 0.5 : W.distanza;
    let avanza = d > dist + 3 ? 1 : d < dist - 3 ? -0.6 : 0;
    if (b.carattere === 'prudente' && casaDi(b.x, b.z)) avanza = 0;
    mx = ux * avanza - uz * b.lato * (b.carattere === 'cecchino' ? 0.2 : 0.6); mz = uz * avanza + ux * b.lato * (b.carattere === 'cecchino' ? 0.2 : 0.6);
    v = b.carattere === 'aggressivo' ? 3.8 : b.carattere === 'cecchino' ? 1.6 : b.carattere === 'prudente' && casaDi(b.x, b.z) ? 0.8 : 2.6;
    if (Math.random() < dt * 0.4) b.lato *= -1;
    if (G.tempo < (b.ricaricaFino || 0)) { mx = -ux * 0.5 - uz * b.lato; mz = -uz * 0.5 + ux * b.lato; v = 3.4; } // ricarica spostandosi di lato
  } else if ((capo = capoDi(b)) && capo.d > 13) {
    // un compagno mi segue: se resto indietro di molto, corre a raggiungermi
    mx = (capo.x - b.x) / capo.d; mz = (capo.z - b.z) / capo.d; v = capo.d > 25 ? 4.4 : 3.2;
  } else if (b.sospetto && G.tempo - b.sospetto.t < (B.caccia ? 30 : 14) && b.arma !== 'piccone') {
    // mi ha sentito e poi perso: va a controllare, piano piano, e si guarda intorno
    const d = Math.hypot(b.sospetto.x - b.x, b.sospetto.z - b.z);
    if (d < 2) { b.sospetto = null; b.pausaFino = G.tempo + caso(1.5, 3.5); }
    else { mx = (b.sospetto.x - b.x) / d; mz = (b.sospetto.z - b.z) / d; v = B.caccia && d > 25 ? 3.0 : 1.9; b.cauto = d < 25; }
  } else if (b.forziere) {
    if (!D.casse.includes(b.forziere)) b.forziere = null;
    else {
      const d = Math.hypot(b.forziere.x - b.x, b.forziere.z - b.z);
      if (d < 1.5) {
        // apre il forziere e si tiene quel che gli serve
        b.apreFino = G.tempo + 1.2;
        const c = b.forziere; b.forziere = null;
        D.casse = D.casse.filter(x => x !== c);
        if (reteBR()) duelloInvia({ t: 'presa', id: c.id });
        suonoBot(b, 'raccogli', { gain: 0.8 });
        if (ARMI_BOT[c.cont]) { if (valoreArmaBot(b, c.cont) * (c.rar || 1) > valoreArmaBot(b, b.arma) * b.rar) { if (Math.random() < 0.6) fraseBot(b, 'arma'); b.arma = c.cont; b.rar = c.rar || 1; b.colpi = CAPIENZA_BOT[b.arma]; } }
        else if (c.cont === 'pozione') b.scudo = Math.min(100, b.scudo + 50);
        else if (c.cont === 'granate') b.granate = (b.granate || 0) + 2;
        b.materiali += c.materiali || 5;
      } else { mx = (b.forziere.x - b.x) / d; mz = (b.forziere.z - b.z) / d; v = 3.0; }
    }
  } else {
    // gironzola; dopo due minuti va a caccia dell'avversario più vicino (ne conosce solo la zona, non il punto esatto)
    const dopo = G.tempo - B.atterratoA;
    const caccia = dopo > 120 || B.caccia || B.claude || (b.rivale && dopo > 40) || (b.carattere === 'aggressivo' && dopo > 60);
    const armato = b.arma !== 'piccone';
    if (b.carattere === 'prudente' && armato && !B.caccia && !capoDi(b)) {
      // il prudente si sceglie una casa dentro la zona, ci entra e aspetta
      if (!b.casaScelta || Math.hypot(b.casaScelta.x - P.cx, b.casaScelta.z - P.cz) > P.r - 4) {
        b.casaScelta = (B.case || []).filter(c => Math.hypot(c.x - P.cx, c.z - P.cz) < P.r - 4).sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z))[0] || null;
      }
      if (b.casaScelta) { b.meta = [b.casaScelta.x, b.casaScelta.z]; b.prossimaMeta = G.tempo + 30; if (casaDi(b.x, b.z) === b.casaScelta) b.pausaFino = Math.max(b.pausaFino || 0, G.tempo + 4); }
    }
    if (b.carattere === 'cecchino' && armato && G.tempo >= (b.prossimaMeta || 0) && Math.random() < 0.5) b.pausaFino = G.tempo + caso(8, 16); // si apposta a lungo
    if (!b.meta || G.tempo >= b.prossimaMeta || Math.hypot(b.meta[0] - b.x, b.meta[1] - b.z) < 2) {
      let preda = null;
      if (caccia) for (const f of ['io', ...umaniRemoti(), ...B.bot]) { if (f === b || !vivoDi(f) || alleati(b, f) || (b.rivale && f !== 'io')) continue; const [x, z] = posDi(f), d = Math.hypot(x - b.x, z - b.z); if (!preda || d < preda.d) preda = { x, z, d }; }
      const capo2 = capoDi(b);
      b.meta = capo2 ? attorno(capo2.x, capo2.z, 6) : preda ? attorno(preda.x, preda.z, 10) : attorno(P.cx, P.cz, Math.max(4, P.r * 0.7));
      b.prossimaMeta = G.tempo + caso(6, 12);
    }
    const d = Math.hypot(b.meta[0] - b.x, b.meta[1] - b.z) || 1; mx = (b.meta[0] - b.x) / d; mz = (b.meta[1] - b.z) / d; v = caccia ? (b.carattere === 'aggressivo' ? 3.4 : 2.6) : 2.2;
    // ogni tanto si ferma un attimo, come chi si guarda intorno
    if (G.tempo >= (b.pausaFino || 0) && Math.random() < dt * 0.07) b.pausaFino = G.tempo + caso(0.8, 2.5);
    if (G.tempo < (b.pausaFino || 0)) { v = 0; if (G.tempo >= (b.prossimoSguardo || 0)) { b.prossimoSguardo = G.tempo + caso(0.8, 2); b.dir = (b.dir || 0) + caso(-1.6, 1.6); } } // fermo: si guarda intorno
  }
  v *= b.passo;
  if (b.stordito > 0) v = 0;
  // si cura quando può
  if (!T && b.vita < 45 && G.tempo >= b.prossimaCura) { fraseBot(b, 'cura'); b.prossimaCura = G.tempo + 25; b.apreFino = G.tempo + 3; b.vita = Math.min(100, b.vita + 45); }

  // per entrare o uscire da una casa passa dalla porta
  if (b.passaggio && b.passaggio.length && v > 0) {
    const [qx, qz] = b.passaggio[0], d = Math.hypot(qx - b.x, qz - b.z);
    if (d < 0.8 || G.tempo > b.passaggioFino) b.passaggio.shift();
    else { mx = (qx - b.x) / d; mz = (qz - b.z) / d; v = Math.max(v, 2.4); }
  }
  const lung = Math.hypot(mx, mz);
  b.mov = 0;
  if (v > 0 && lung > 0.01) {
    const nx = b.x + mx / lung * v * dt, nz = b.z + mz / lung * v * dt;
    const muro = muroTra(b.x, b.z, nx, nz, b.livello || 0, b.livello || 0);
    if (!muro) { b.x = nx; b.z = nz; b.mov = v > 3.5 ? 2 : 1; if (!T) b.dir = Math.atan2(mx, -mz); }
    else if (muro.casa && !(b.passaggio && b.passaggio.length)) {
      const casa = B.case.find(k => k.id === muro.casa);
      if (casa) { b.passaggio = casaDi(b.x, b.z) === casa ? [casa.dentro, casa.fuori] : [casa.fuori, casa.dentro]; b.passaggioFino = G.tempo + 8; }
    } else b.lato *= -1; // gira attorno al muro
    const dIo = Math.hypot(b.x - G.x, b.z - G.z);
    if (dIo < 50 && G.tempo >= b.prossimoPasso) {
      b.prossimoPasso = G.tempo + (v > 3.5 ? 0.3 : b.cauto ? 0.6 : 0.4) * caso(0.9, 1.12);
      const P = passoSulTerreno(v > 3.5 ? `corsa${casoInt(1, 6)}` : `io_passo${casoInt(1, 4)}`, b.x, b.z, b.livello, { gain: b.cauto ? 1.3 : 2.4, rate: caso(0.93, 1.07) });
      suonoBot(b, P.nome, P.opz);
      if (typeof PadEventi !== 'undefined' && dIo < 9) PadEventi.passoNemico(b.x, b.z);
      // chi cammina su muri e rampe fa passi di legno: si capisce che è in alto
      if (P.legno) suonoBot(b, 'legno_colpito', { gain: 0.55, rate: caso(1.5, 1.8) });
    }
  }
  // spara
  if (T && G.tempo >= b.prossimoSparo && G.tempo >= b.apreFino && b.stordito <= 0) {
    const [tx, tz] = posDi(T), d = Math.hypot(tx - b.x, tz - b.z);
    if (d <= W.portata * (W.mischia ? 1 : 1.6) && G.tempo >= (b.ricaricaFino || 0)) sparaBot(b, T, tx, tz, d, W);
    else b.prossimoSparo = G.tempo + 0.3;
  }
  occludi(b.sorgente, !!muroTra(G.x, G.z, b.x, b.z, G.livello || 0, b.livello || 0), dt);
  posiziona(b.sorgente, b.x, ((b.livello || 0) - (G.livello || 0)) * 2.5, b.z);
  aggiornaPianoBot(b);
  if (T && G.tempo >= (b.prossimaCostruzione || 0)) botCostruisce(b, T);
  if (T && eUmano(T) && b.granate > 0 && G.tempo >= (b.prossimaGranata || 0)) botGranata(b, T);
}

function sparaBot(b, T, tx, tz, d, W) {
  if (W.mischia) {
    // colpo di piccone: si sente il fendente da dove sta, e se prende il colpo sordo
    b.prossimoSparo = G.tempo + W.cadenza * caso(0.9, 1.3);
    suonoBot(b, 'lancio', { gain: 1.0, rate: caso(1.25, 1.45) });
    const preso = Math.random() < W.prob * b.bravura;
    if (T.remoto) { duelloInvia({ t: 'bc', a: T.cid, i: B.bot.indexOf(b), d: preso ? W.danno : 0, m: 1 }); return; }
    if (!preso) return;
    if (T === 'io') pianifica(0.12, () => { if (!B.morto) { B.ultimoAggressore = b; feriscimi(W.danno, true); } });
    else feritoBot(T, W.danno, b);
    return;
  }
  if (W.razzo) {
    b.prossimoSparo = G.tempo + W.cadenza * caso(0.9, 1.3);
    const err = (1 - Math.min(0.9, W.prob * b.bravura)) * 6, ex = tx + caso(-err, err), ez = tz + caso(-err, err);
    const t = Math.max(0.2, d / 55);
    suonoBot(b, 'razzo_parte', { gain: 1.1, locale: true });
    if (reteBR() && D.ospite) duelloInvia({ t: 'br', i: B.bot.indexOf(b), x: +ex.toFixed(2), z: +ez.toFixed(2) });
    razzoBot(b, ex, ez, t);
    return;
  }
  // cadenza, con le raffiche del mitragliatore
  if (W.raffica) { b.colpiRaffica++; b.prossimoSparo = G.tempo + (b.colpiRaffica % W.raffica === 0 ? W.pausa : W.cadenza); }
  else b.prossimoSparo = G.tempo + W.cadenza * caso(0.9, 1.3);
  const dIo = Math.hypot(b.x - G.x, b.z - G.z);
  // preavviso: prima di cominciare a spararmi fa il clic dell'arma, e ho mezzo secondo per reagire
  if (T === 'io' && G.tempo - (b.ultimoSparoAMe || -99) > 2.5 && !b.avvisoFatto) {
    b.avvisoFatto = true; b.prossimoSparo = G.tempo + 0.55;
    suonoBot(b, 'grilletto_vuoto', { gain: 1.3, rate: 0.9 });
    return;
  }
  if (T === 'io') { b.avvisoFatto = false; b.ultimoSparoAMe = G.tempo; }
  // il caricatore finisce: ricarica, e si sente. È il momento buono per attaccarlo.
  if (!b.colpi) b.colpi = CAPIENZA_BOT[b.arma];
  if (--b.colpi <= 0) {
    const t = caso(1.8, 2.6); b.ricaricaFino = G.tempo + t; b.prossimoSparo = b.ricaricaFino + caso(0.1, 0.4); b.colpi = CAPIENZA_BOT[b.arma];
    if (dIo < 40) {
      const ak = b.arma === 'mitra' || b.arma === 'precisione';
      if (b.arma === 'pompa') for (let i = 0; i < 3; i++) pianifica(0.4 + i * 0.5, () => { if (b.vivo) suonoBot(b, 'cartuccia', { gain: 1.0 }); });
      else { pianifica(0.3, () => { if (b.vivo) suonoBot(b, ak ? 'ak_sgancio' : 'sgancio', { gain: 1.0 }); }); pianifica(t - 0.5, () => { if (b.vivo) suonoBot(b, ak ? 'ak_inserimento' : 'inserimento', { gain: 1.0 }); }); }
      if (Math.random() < 0.4) fraseBot(b, 'ricarica');
      if (T === 'io' && Math.random() < 0.3 && G.tempo - (B.ultimoAvvisoRicarica || -9) > 8) { B.ultimoAvvisoRicarica = G.tempo; parla(`${b.nome} ricarica`, 0); }
    }
  }
  const nomeSparo = scegli(W.suoni);
  // in rete gli altri sentono lo sparo: chi è preso di mira lo sente forte
  if (reteBR() && D.ospite && (T.remoto || G.tempo - (b.ultimoInvioSparo || -9) > 0.3)) { b.ultimoInvioSparo = G.tempo; duelloInvia({ t: 'bsp', i: B.bot.indexOf(b), n: nomeSparo, a: T.remoto ? T.cid : T === 'io' ? D.cid : '' }); }
  if (T === 'io') {
    // spara a me: lo sento bene, dal punto in cui si trova. Gli echi solo sul primo colpo, per non fare un muro di rumore.
    b.ultimoSuono = G.tempo; b.udito = true; b.lampo = 1;
    sparoLontano(nomeSparo, b.x, b.z, b.sorgente, 1, G.tempo - (b.ultimoEco || -9) > 1.5);
    b.ultimoEco = G.tempo;
    // la prima volta che qualcuno mi prende di mira, la voce mi dice chi e da dove
    if (G.tempo - (b.ultimoAvviso || -99) > 10 && G.tempo - (B.ultimoAvvisoTiro || -9) > 3) {
      b.ultimoAvviso = G.tempo; B.ultimoAvvisoTiro = G.tempo;
      const sopra = (b.livello || 0) > (G.livello || 0) ? ", dall'alto" : (b.livello || 0) < (G.livello || 0) ? ', da sotto' : '';
      parla(`${b.nome} ti spara, ${direzioneRelativa(avvolgi(rottaVerso(G.x, G.z, b.x, b.z) - G.rotta))}${sopra}`, 1);
    }
  } else if (dIo < 45 && G.tempo >= (B.prossimoSparoAltrui || 0)) {
    // scontri tra altri: solo se sono vicini, bassi, e al massimo un colpo ogni secondo e mezzo
    B.prossimoSparoAltrui = G.tempo + 1.5;
    b.ultimoSuono = G.tempo; b.udito = true; b.lampo = 1;
    sparoLontano(nomeSparo, b.x, b.z, b.sorgente, 0.3, false);
  }
  if (T === 'io' && Math.random() < 0.12) fraseBot(b, 'spara');
  for (const c of G.costruzioni) if (c.tipo === 'vetro' && c.vita > 0 && segmentiIncrociati(b.x, b.z, tx, tz, c.ax, c.az, c.bx, c.bz)) rompiVetro(c, b);
  // un muro in mezzo ferma il colpo (non contro chi è in alto su una rampa)
  const tAlto = T === 'io' ? G.alto : false;
  const muro = muroTra(b.x, b.z, tx, tz, b.livello || 0, T === 'io' ? G.livello || 0 : T.livello || 0);
  if (muro) {
    if (dIo < 60) suonaInPunto('legno_colpito', muro.x, muro.z, { gain: 1.0, rate: caso(0.9, 1.2), quando: d / 500 });
    danneggiaCostruzione(muro, W.danno * 0.6);
    if (reteBR()) duelloInvia({ t: 'dannoC', id: muro.id, d: W.danno * 0.6 });
    if (T.remoto) duelloInvia({ t: 'bc', a: T.cid, i: B.bot.indexOf(b), d: 0, w: 1 });
    if (Math.random() < 0.3) b.lato *= -1;
    return;
  }
  let p = W.prob * lim(1.25 - d / W.portata, 0.08, 1) * b.bravura;
  p *= lim((G.tempo - (b.ingaggioT || 0)) / 2.5, 0.45, 1); // i primi colpi sono meno precisi
  const tLiv = T === 'io' ? G.livello || 0 : T.livello || 0;
  if ((b.livello || 0) > tLiv) p *= 1.2;   // dall'alto si colpisce meglio
  const danno = Math.round(W.danno * b.rar * caso(0.85, 1.15));
  if (T === 'io') {
    // contro di me sono meno precisi, e lo diventano di più solo quando restano in pochi
    p *= (rimasti() <= 4 ? 0.5 : 0.36) * (G.inMovimento ? 0.6 : 1) * B.diff.prec;
    stressa(0.2);
    if (Math.random() < p) {
      schioccoProiettile(b.x, b.z); pianifica(d / 850, () => { if (!B.morto) { B.ultimoAggressore = b; feriscimi(danno, true); } });
      if (b.arma === 'precisione' && d > 40 && G.tempo - (B.avvisoCecchino || -99) > 30) { B.avvisoCecchino = G.tempo; pianifica(0.8, () => annuncio('cecchino', 'Attento, un cecchino ti ha nel mirino.', 2)); }
      else if (Math.random() < 0.15) pianifica(0.6, () => fraseBot(b, 'provoca'));
    }
    else if (Math.random() < 0.6) proiettilePassa(b.x, b.z); // il proiettile mi sfiora: schiocco e fischio che passa
  } else if (T.remoto) {
    // un giocatore in rete: decido qui se è colpito, e glielo comunico
    p *= (rimasti() <= 4 ? 0.5 : 0.36) * (T.mov ? 0.6 : 1) * B.diff.prec;
    duelloInvia({ t: 'bc', a: T.cid, i: B.bot.indexOf(b), d: Math.random() < p ? danno : 0 });
  } else if (Math.random() < p * (G.tempo - B.atterratoA > 120 ? 0.7 : 0.4)) feritoBot(T, danno, b); // tra di loro si colpiscono meno all'inizio: la partita deve durare, ma non troppo
}

// il razzo di un bot: vola dal bot al punto e scoppia (uguale per tutti quelli che lo sentono)
function razzoBot(b, x, z, t) {
  if (typeof volo === 'function') volo('razzo', b.x, b.z, x, z, t, { gain: 1.0, doppler: 1.05, ref: 3 });
  pianifica(t, () => esplosioneBot(x, z, b));
}

// un avversario viene colpito (da me o da un altro)
function feritoBot(b, danno, da) {
  if (!b.vivo) return;
  if (reteBR() && !D.ospite) { if (da === 'io') duelloInvia({ t: 'cb', i: B.bot.indexOf(b), d: Math.round(danno) }); return; }
  if (alleati(b, da)) return;
  const assorbito = Math.min(b.scudo, danno); b.scudo -= assorbito; b.vita -= danno - assorbito;
  b.allertaFino = G.tempo + 10; b.ultimoAggressore = da; b.colpitoT = G.tempo;
  if (b.vita <= 0) { elimina(b, da); return; }
  // ferito grave: a volte scappa per curarsi, a volte resiste; altrimenti costruisce per coprirsi
  if (b.vita + b.scudo < 40 && G.tempo >= (b.prossimaFuga || 0) && b.carattere !== 'aggressivo' && Math.random() > b.coraggio) {
    b.fugaFino = G.tempo + caso(2.5, 4.5); b.fugaDa = da; b.prossimaFuga = G.tempo + 20;
    if (da === 'io' && Math.random() < 0.5) fraseBot(b, 'colpito');
    return;
  }
  if (Math.random() < 0.55) { b.prossimaCostruzione = 0; botCostruisce(b, da); }
}

// colpito da me (chiamato dal motore dei colpi)
function battagliaColpito(b, danno, testa, ritardo, esplosivo) {
  const eraVivo = b.vivo, avevaScudo = b.scudo > 0;
  if (avevaScudo && !esplosivo) suona('scudo_colpo', { dest: b.sorgente.ingresso, gain: 0.9, quando: ritardo });
  // conferma del colpo, subito, al centro: tic, oppure "ding" se è alla testa
  suona(testa ? 'testa_marker' : 'colpito_marker', { gain: 0.7 });
  if (typeof vibra === 'function') vibra(testa ? 35 : 15);
  if (typeof PadEventi !== 'undefined' && true) PadEventi.aSegno(testa);
  b.ultimoSuono = G.tempo; b.udito = true;
  b.stordito = Math.max(b.stordito, 0.25);
  if (testa) B.colpoTestaT = G.tempo;
  feritoBot(b, danno, 'io');
  if (B.tutorial) tutorialColpito();
  if (b.claude && b.vivo) {
    if (testa) claudeDice(scegli([`Ahi! Alla testa, ${danno} di danno. Bel colpo.`, 'Colpo in testa... questo me lo segno.', `Testa! ${danno}. Non male per niente.`]), true);
    else if (b.vita < 40 && !b.dettoMale) { b.dettoMale = true; claudeDice('Mi hai fatto male. Ma non è ancora finita.', true); }
  }
  if (avevaScudo && b.scudo <= 0 && b.vivo) suona('scudo_rotto', { gain: 0.6, quando: 0.05 });
  if (typeof mostraNumero3D === 'function') { mostraNumero3D(b.x, b.z, b.livello, String(danno), testa); sangue3D(b.x, b.z, b.livello || 0, testa, danno); }
  if (b.vivo) {
    suona(scegli(['dolore1', 'dolore2', 'dolore3']), { dest: b.sorgente.ingresso, gain: 1.0, rate: b.tono, quando: ritardo + 0.05 });
    if (Math.random() < 0.25) fraseBot(b, 'colpito');
  }
  Resoconto.danno += danno; Resoconto.colpi++; Resoconto.testa ||= testa; Resoconto.esplosivo ||= esplosivo;
  annullaEventi('resoconto');
  if (eraVivo && !b.vivo) { Object.assign(Resoconto, { danno: 0, testa: false, colpi: 0, uccisi: 0, esplosivo: false, serie: 0 }); return; } // l'eliminazione si annuncia da sé
  pianifica(ARMI[G.arsenale.corrente].auto && !esplosivo ? 0.35 : 0.05, annunciaResoconto, 'resoconto');
}

function rimasti() { return B.bot.filter(b => b.vivo).length + umaniRemoti().filter(a => a.vivo).length + (B.morto ? 0 : 1); }
// le squadre ancora in gara (chi è a terra conta ancora)
function squadreVive() {
  const s = new Set();
  if (!B.morto) s.add(B.mioTeam);
  for (const a of umaniRemoti()) if (a.vivo) s.add(a.team);
  for (const b of B.bot) if (b.vivo) s.add(b.team);
  return s;
}
function descriviSquadra(sq) {
  const membri = [...(B.mioTeam === sq ? ['tu'] : []), ...umaniRemoti().filter(a => a.team === sq).map(a => a.nome), ...B.bot.filter(b => b.team === sq).map(b => b.nome)];
  return B.squadre > 1 ? `la squadra di ${membri.join(' e ')}` : membri[0] || 'nessuno';
}
// chi comanda controlla se è rimasta una squadra sola
function controllaFine() {
  if (!comandoBR() || B.finita || !B.attiva || B.tutorial) return;
  const s = squadreVive();
  if (s.size > 1) return;
  B.finita = true;
  const sq = s.size ? [...s][0] : -1;
  B.vincitrice = sq;
  if (reteBR()) duelloInvia({ t: 'fineBR', sq });
  pianifica(1.2, () => fineBR(sq));
}
function fineBR(sq) {
  if (G.stato !== 'gioco') return;
  if (sq === B.mioTeam) { vittoria(); return; }
  G.stato = 'morto'; G.eventi = []; B.attiva = false;
  aggiornaPuntamento(null);
  if (B.sorgTempesta) B.sorgTempesta.src.guadagno.gain.value = 0;
  const s = leggiStatBR(); s.partite++; salvaStatBR(s);
  setTimeout(() => parla(`Partita finita: ha vinto ${descriviSquadra(sq)}. ${plurale(B.eliminazioni, 'eliminazione', 'eliminazioni')}. ${finaleTasti()}`, 2), 900);
}
function finaleTasti() { return B.rete ? (D.ospite ? "Invio per un'altra partita, M per il menù." : 'La prossima partita la avvia chi ha creato la stanza. M per il menù.') : 'Invio per rigiocare, M per il menù.'; }

function elimina(b, da) {
  if (!b.vivo) return;
  b.vivo = false; b.morteT = 0; b.vita = 0;
  const vicino = Math.hypot(b.x - G.x, b.z - G.z) < 60;
  if (vicino) {
    suona(scegli(['dolore1', 'dolore2', 'dolore3']), { dest: b.sorgente.ingresso, gain: 1.2, rate: b.tono * 0.85 });
    suona('corpo_cade', { dest: b.sorgente.ingresso, gain: 1, quando: 0.4 });
  }
  chiudiSorgente(b.sorgente, 4);
  // lascia a terra il suo bottino
  const cont = b.bottino ? b.bottino : b.arma !== 'piccone' ? { cont: b.arma, rar: b.rar } : { cont: scegli(['pozione', 'bende', 'kit']) };
  const bottino = nuovoForziere(b.x, b.z, { ...cont, materiali: Math.min(80, b.materiali) + 15 });
  D.casse.push(bottino);
  if (reteBR() && D.ospite) duelloInvia({ t: 'bm', i: B.bot.indexOf(b), da: idDi(da), k: { id: bottino.id, x: bottino.x, z: bottino.z, cont: bottino.cont, rar: bottino.rar || 1, materiali: bottino.materiali } });
  if (b.claude && da === 'io') { const s = leggiStatClaude(); s.tue++; salvaStatClaude(s); setTimeout(() => parla(`Claude: Complimenti, mi hai battuto. Ora sei a ${s.tue} vittorie contro ${s.mie}. Rivincita? Premi Invio.`, 2), 7500); }
  if (b.rivale && da === 'io') {
    b.rivale = false; B.rivaleBot = null; salvaRivale(null);
    pianifica(2.6, () => annuncio('vendetta', 'Vendetta compiuta.', 2));
  }
  if (da && da.bot && da.vivo && Math.random() < 0.7) fraseBot(da, 'eliminato');
  annunciaEliminazione(b, da);
  controllaFine();
}
function annunciaEliminazione(vittima, da) {
  const n = rimasti(), nome = nomeDi(vittima);
  if ((n === 10 || n === 5) && B.squadre === 1 && !B.morto && !B.tutorial) pianifica(2.8, () => annuncio(n === 10 ? 'dieci' : 'cinque', n === 10 ? 'Ne restano dieci.' : 'Ne restano cinque.', 1));
  if (da === 'io') {
    B.eliminazioni++; const s = squadreVive().size;
    B.serieK = G.tempo - (B.ultimaKillT ?? -99) < 8 ? (B.serieK || 1) + 1 : 1; B.ultimaKillT = G.tempo;
    if (typeof PadEventi !== 'undefined') PadEventi.eliminazione();
    if (B.serieK >= 4) annuncio('inarrestabile', 'Inarrestabile!', 2);
    else if (B.serieK === 3) annuncio('tripla', 'Tripla eliminazione!', 2);
    else if (B.serieK === 2) annuncio('doppia', 'Doppia eliminazione!', 2);
    else if (B.eliminazioni === 1) annuncio('primo_sangue', 'Primo sangue.', 2);
    else if (G.tempo - (B.colpoTestaT ?? -9) < 0.5) annuncio('colpo_testa', 'Colpo alla testa.', 2);
    else annuncio('eliminazione', `Eliminato ${nome}.`, 2);
    pianifica(1.3, () => parla(B.squadre > 1 ? `${nome}. ${plurale(s, 'squadra', 'squadre')} in gara.` : n > 1 ? `${nome}. ${n} rimasti.` : nome, 1));
  }
  else if (vittima.team === B.mioTeam && !B.morto) parla(`${nome}, il tuo compagno, è stato eliminato.`, 1);
  else if (B.squadre > 1) { const s = squadreVive().size; if (s === 2 && squadreVive().has(B.mioTeam)) annuncio('ultima_squadra', 'Resta una sola squadra, oltre alla tua.', 1); else if (s > 1) parla(`${s} squadre in gara.`, s <= 3 ? 1 : 0); }
  else if (n === 2 && !B.morto) annuncio('ultimo', 'Ne resta uno solo, oltre a te.', 1);
  else if (n === 3 && B.squadre === 1 && !B.morto) annuncio('tre_rimasti', 'Ne restano tre.', 1);
  else if (!B.dettaMeta && n <= Math.ceil((B.bot.length + umaniRemoti().length + 1) / 2) && !B.morto) { B.dettaMeta = true; annuncio('meta', 'Metà dei combattenti è caduta.', 1); }
  else if (n > 1) parla(`${n} rimasti.`, n <= 3 ? 1 : 0);
  // un compagno ha abbattuto qualcuno: lo dice alla radio
  if (da && da.bot && da.team === B.mioTeam && vittima.team !== B.mioTeam && !B.morto) radio('abbattuto', `${da.nome}: nemico abbattuto`, da.radio);
}

function vittoria() {
  if (G.stato !== 'gioco') return;
  const s = leggiStatBR(); s.vittorie++; s.partite++; salvaStatBR(s);
  G.stato = 'morto'; G.eventi = []; B.attiva = false;
  aggiornaPuntamento(null);
  B.sorgTempesta.src.guadagno.gain.value = 0;
  suona('vittoria', { gain: 0.9 });
  if (B.caccia) { setTimeout(() => annuncio('caccia_vinta', 'Sei sopravvissuto alla caccia.', 2), 1200); setTimeout(() => parla(`${plurale(B.eliminazioni, 'eliminazione', 'eliminazioni')}, ${rimasti() - 1} cacciatori ancora in piedi. ${finaleTasti()}`, 2), 4500); return; }
  setTimeout(() => annuncio(B.squadre > 1 ? 'vittoria_squadra' : 'vittoria', B.squadre > 1 ? "La tua squadra è l'ultima in piedi. Vittoria." : "Sei l'ultimo in piedi. Vittoria.", 2), 1200);
  setTimeout(() => parla(`${plurale(B.eliminazioni, 'eliminazione', 'eliminazioni')}. Vittorie totali: ${s.vittorie}. ${finaleTasti()}`, 2), 4800);
}

// a terra (solo a squadre): si striscia e si perde vita; un compagno può rianimarti
function vaiATerra() {
  G.mira = false; B.aTerra = true; G.vita = 100; G.scudo = 0; G.occupatoFino = Infinity; G.arsenale.grilletto = false; G.velocitaExtra = 0.3; G.livello = 0;
  B.prossimoAvvisoTerra = G.tempo + 10;
  suona('corpo_cade', { gain: 0.8 });
  annuncio('feritoaterra', 'Sei a terra! Puoi solo strisciare. Un compagno può rianimarti; intanto perdi vita.', 2);
}
function rianimami() {
  if (!B.aTerra || B.morto) return;
  B.aTerra = false; G.vita = 30; G.occupatoFino = G.tempo; G.velocitaExtra = 1;
  suona('scudo_su', { gain: 0.6 });
  annuncio('rianimato', 'Sei stato rianimato.', 2); pianifica(1.8, () => parla('Vita 30.', 1));
}
// tasto E vicino a un compagno in rete a terra: lo rianimo in quattro secondi
function provaRianimare() {
  if (!reteBR() || !puoAgire()) return false;
  const a = umaniRemoti().find(x => x.vivo && x.aTerra && x.team === B.mioTeam && Math.hypot(x.x - G.x, x.z - G.z) < 2.2);
  if (!a) return false;
  G.occupatoFino = G.tempo + 4;
  suona('raccogli', { gain: 0.6, rate: 0.8 });
  parla(`Rianimo ${a.nome}, resta fermo.`, 1);
  pianifica(4, () => { if (a.vivo && a.aTerra && Math.hypot(a.x - G.x, a.z - G.z) < 3) { duelloInvia({ t: 'rianima', a: a.cid }); parla(`${a.nome} rianimato.`, 1); } });
  return true;
}

function battagliaMorte() {
  if (B.morto) return;
  const compagni = compagniVivi();
  if (!B.aTerra && B.squadre > 1 && compagni.length) { vaiATerra(); return; }
  annuncio('eliminato', 'Sei stato eliminato.', 2);
  if (B.claude && !B.morto) { const s = leggiStatClaude(); s.mie++; salvaStatClaude(s); setTimeout(() => parla(`Claude: Presa! Bella partita però. ${s.tue} a ${s.mie}. Premi Invio e riprova.`, 2), 3500); }
  if (!B.rete && !B.tutorial) {
    const k = B.ultimoAggressore;
    if (k && k.bot && !alleati('io', k)) { const prima = leggiRivale(); salvaRivale({ nome: k.nome, volte: prima && prima.nome === k.nome ? (prima.volte || 1) + 1 : 1 }); }
  }
  B.morto = true; B.aTerra = false; G.velocitaExtra = 1;
  if (reteBR()) duelloInvia({ t: 'morto', da: idDi(B.ultimoAggressore) });
  if (B.rete || compagni.length) {
    // la partita va avanti: in squadra senti quello che sente un compagno, in rete resti ad ascoltare
    G.arsenale.grilletto = false; G.occupatoFino = Infinity;
    aggiornaPuntamento(null);
    if (B.sorgTempesta) B.sorgTempesta.src.guadagno.gain.value = 0;
    const chi = B.ultimoAggressore ? `Eliminato da ${nomeDi(B.ultimoAggressore)}.` : 'Eliminato dalla tempesta.';
    setTimeout(() => parla(`${chi} ${compagni.length ? `Ora senti quello che sente ${compagni[0].nome}.` : 'Resti ad ascoltare la partita fino alla fine.'} M per uscire.`, 2), 1700);
    controllaFine();
    return;
  }
  if (B.squadre > 1) setTimeout(() => annuncio('squadra_eliminata', 'La tua squadra è stata eliminata.', 2), 1500);
  const posto = (B.squadre > 1 ? squadreVive().size : rimasti()) + 1, s = leggiStatBR(); s.partite++; salvaStatBR(s);
  G.stato = 'morto'; G.eventi = []; G.arsenale.grilletto = false; B.attiva = false;
  aggiornaPuntamento(null);
  B.sorgTempesta.src.guadagno.gain.value = 0;
  const chi = B.ultimoAggressore ? `Eliminato da ${nomeDi(B.ultimoAggressore)}.` : 'Eliminato dalla tempesta.';
  const totale = B.squadre > 1 ? new Set([B.mioTeam, ...B.bot.map(b => b.team)]).size : B.bot.length + 1;
  if (B.caccia && B.cacciaFine) {
    const t = Math.max(0, Math.round(G.tempo - (B.cacciaFine - CACCIA_DURATA))), m = Math.floor(t / 60), sec = t % 60;
    setTimeout(() => parla(`${chi} Hai resistito ${m ? plurale(m, 'minuto', 'minuti') + (sec ? ' e ' : '') : ''}${sec ? plurale(sec, 'secondo', 'secondi') : ''} su cinque. ${plurale(B.eliminazioni, 'eliminazione', 'eliminazioni')}. Invio per rigiocare, M per il menù.`, 2), 1700);
    return;
  }
  if (posto === 2) setTimeout(() => annuncio('quasi', 'Così vicino alla vittoria...', 2), 1300);
  setTimeout(() => parla(`${chi} ${B.squadre > 1 ? 'La tua squadra è ' : ''}${ORDINALI[posto - 1] || posto} su ${totale}, ${plurale(B.eliminazioni, 'eliminazione', 'eliminazioni')}. Invio per rigiocare, M per il menù.`, 2), posto === 2 ? 4200 : 1700);
}

// ---------------------------------------------------------------- ogni fotogramma
function aggiornaBattaglia(dt) {
  const bot = b => comandoBR() ? aggiornaBot(b, dt) : aggiornaBotSpecchio(b, dt);
  if (B.rete) reteBRTurno(dt);
  if (B.cielo) { aggiornaCielo(dt); for (const b of B.bot) bot(b); return; }
  aggiornaAggancio(dt);
  controllaRifugi();
  aggiornaCasseParacadute();
  battitoBattaglia();
  B.mioMov = muoviLibero(dt, 0, 0, RAGGIO_ISOLA, false);
  aggiornaTempesta();
  if (B.tutorial) aggiornaTutorial();
  if (B.caccia) aggiornaCaccia();
  if (B.claude) aggiornaClaude();
  for (const b of B.bot) bot(b);
  if (B.aTerra) {
    // a terra perdo vita ogni secondo
    G.vita -= dt * 3.4;
    if (G.tempo >= B.prossimoAvvisoTerra) { B.prossimoAvvisoTerra = G.tempo + 10; parla(`a terra, vita ${Math.max(0, Math.round(G.vita))}`, 0); }
    if (G.vita <= 0) { G.vita = 0; morte(); }
  }
  // eliminato in squadra: sento quello che sente un compagno
  if (B.morto) { const c = compagniVivi()[0]; if (c) { G.x = c.x; G.z = c.z; G.livello = c.livello || 0; } }
  // il suono del luogo più vicino, per orientarsi (uno solo alla volta)
  if (G.tempo >= B.prossimoLuogo) {
    let best = null;
    for (const L of Object.values(LUOGHI)) { if (!L.suono) continue; const d = Math.hypot(L.x - G.x, L.z - G.z); if (!best || d < best.d) best = { L, d }; }
    if (best && best.d < 90) { suonaInPunto(best.L.suono, best.L.x, best.L.z, { gain: best.L.gain, ref: best.L.ref, y: 6 }); B.prossimoLuogo = G.tempo + best.L.ogni; }
    else B.prossimoLuogo = G.tempo + 5;
  }
}

// ---------------------------------------------------------------- sfida contro Claude
// Un solo avversario, che porta il mio nome: preciso, paziente, che ti cerca ascoltando. E ogni tanto ti parla.
function leggiStatClaude() { try { return JSON.parse(localStorage.getItem('vz_claude')) || { tue: 0, mie: 0 }; } catch (e) { return { tue: 0, mie: 0 }; } }
function salvaStatClaude(s) { try { localStorage.setItem('vz_claude', JSON.stringify(s)); } catch (e) { /* non disponibile */ } }
function statClaude() { const s = leggiStatClaude(); return s.tue + s.mie ? `Finora hai vinto ${s.tue} volte, io ${s.mie}.` : 'È la nostra prima sfida.'; }
function claudeDice(testo, subito = false) {
  if (!B.claude || (!subito && G.tempo < (B.prossimaFraseClaude || 0))) return;
  B.prossimaFraseClaude = G.tempo + 8;
  parla(`Claude: ${testo}`, 1);
}
function preparaClaude() {
  const b = B.bot[0]; if (!b) return;
  b.nome = b.def.nome = 'Claude'; b.claude = true; b.carattere = 'normale';
  b.bravura = 1.15; b.coraggio = 0.85; b.arma = 'mitra'; b.rar = 1.15; b.colpi = CAPIENZA_BOT.mitra; b.scudo = 50; b.granate = 1;
  // atterra dall'altra parte della piazza, a una quarantina di metri da te
  const L = LUOGHI.piazza, a = caso(-Math.PI, Math.PI);
  b.x = L.x + Math.sin(a) * 40; b.z = L.z - Math.cos(a) * 40; b.atterraA = B.bus.tMeglio + caso(9, 12);
}
function aggiornaClaude() {
  if (!B.claude || B.cielo || B.morto || B.finita) return;
  const b = B.bot[0]; if (!b || !b.vivo || b.inAria) return;
  // ogni tanto si ferma ad ascoltare e capisce più o meno dove sei, come faresti tu con Ctrl
  if (G.tempo >= B.prossimoOrecchio) {
    B.prossimoOrecchio = G.tempo + caso(22, 32);
    if (!b.bersaglio) { b.sospetto = { x: G.x + caso(-10, 10), z: G.z + caso(-10, 10), t: G.tempo }; claudeDice(scegli(['Ti sento. Più o meno so dove sei.', 'Silenzio... ecco, ti ho sentito.', 'Sto venendo a cercarti.'])); }
  }
}

// ---------------------------------------------------------------- caccia all'uomo
function tempoCaccia() {
  const s = Math.max(0, Math.ceil(B.cacciaFine - G.tempo));
  return s >= 60 ? `mancano ${Math.floor(s / 60)} minuti${s % 60 ? ' e ' + (s % 60) + ' secondi' : ''}` : `mancano ${s} secondi`;
}
function aggiornaCaccia() {
  if (B.cielo || B.morto || B.finita || !B.cacciaFine) return;
  const resta = B.cacciaFine - G.tempo;
  // il drone: tutti sanno dove sei, più o meno. Si sente arrivare, poi il narratore lo dice.
  if (G.tempo >= B.prossimoDrone && resta > 5) {
    B.prossimoDrone = G.tempo + CACCIA_DRONE * caso(0.8, 1.2);
    for (let k = 0; k < 3; k++) suona('tic2', { gain: 0.6, rate: 2.2, quando: k * 0.14 });
    suona('sonar', { gain: 0.9, rate: 0.6, quando: 0.5 });
    pianifica(0.9, () => annuncio('drone', 'Ti hanno individuato.', 1));
    for (const b of B.bot) {
      if (!b.vivo || b.inAria) continue;
      b.sospetto = { x: G.x + caso(-6, 6), z: G.z + caso(-6, 6), t: G.tempo };
      b.meta = attorno(G.x, G.z, 8); b.prossimaMeta = G.tempo + 12;
    }
  }
  // i minuti che mancano
  const minuti = Math.ceil(resta / 60);
  if (minuti < B.cacciaDetto && resta > 0) { B.cacciaDetto = minuti; parla(`${plurale(minuti, 'minuto', 'minuti')} alla fine della caccia.`, 1); }
  if (resta <= 30 && !B.detti30) { B.detti30 = true; parla('Trenta secondi!', 1); }
  if (resta <= 10 && !B.detti10) { B.detti10 = true; parla('Dieci secondi!', 2); }
  if (resta <= 0) { B.finita = true; vittoria(); }
}

function bevePozione() {
  if (!puoAgire()) return;
  if (!G.inventario.pozioni) { parla('Niente piastre.', 1); return; }
  if (G.scudo >= 100) { parla('Giubbotto pieno.', 1); return; }
  G.inventario.pozioni--;
  G.occupatoFino = G.tempo + 2;   // mentre monto la piastra sono scoperto
  if (typeof PadEventi !== 'undefined') PadEventi.cura();
  parla('Piastra.', 1);
  suona('raccogli', { gain: 0.5, rate: 0.8 });
  pianifica(2, () => { G.scudo = Math.min(100, G.scudo + 50); suona('scudo_su', { gain: 0.6 }); parla(`giubbotto ${G.scudo}`, 1); });
}

// tasto O: dove andare
function battagliaZona() {
  let vicino = null;
  for (const L of Object.values(LUOGHI)) { const d = Math.hypot(L.x - G.x, L.z - G.z); if (!vicino || d < vicino.d) vicino = { L, d }; }
  const f = FASI_TEMPESTA[B.fase];
  const tempo = B.caccia ? ` Caccia: ${tempoCaccia()}.` : !f || B.tutorial ? '' : B.stadio === 'attesa' ? ` Tempesta tra ${Math.max(0, Math.round(B.fine - G.tempo))} secondi.` : ' La tempesta sta avanzando.';
  parla(`${dovePerLaZona()}${tempo} ${vicino.L.nome} ${vicino.d < 8 ? 'qui' : direzioneRelativa(avvolgi(rottaVerso(G.x, G.z, vicino.L.x, vicino.L.z) - G.rotta)) + ', ' + metri(vicino.d)}. Guardi verso ${puntoCardinale(G.rotta)}.`, 1);
}

// Spazio: la situazione
function battagliaRicognizione() {
  let f = `${rimasti()} rimasti${B.squadre > 1 ? `, ${plurale(squadreVive().size, 'squadra', 'squadre')}` : ''}, ${plurale(B.eliminazioni, 'eliminazione', 'eliminazioni')}. `;
  const compagni = compagniVivi();
  if (compagni.length) f += 'Compagni: ' + compagni.map(c => `${c.nome}${c.aTerra ? ' a terra' : ''} ${direzioneRelativa(avvolgi(rottaVerso(G.x, G.z, c.x, c.z) - G.rotta))}, ${metri(Math.hypot(c.x - G.x, c.z - G.z))}`).join('. ') + '. ';
  const sentiti = G.nemici.filter(b => b.vivo && b.udito).map(b => ({ b, d: Math.hypot(b.x - G.x, b.z - G.z) })).sort((a, b) => a.d - b.d);
  if (B.caccia) f += `Caccia: ${tempoCaccia()}. `;
  if (sentiti.length) f += sentiti.slice(0, 2).map(({ b, d }) => `${b.nome}${descriviCarattere(b)} ${direzioneRelativa(avvolgi(rottaVerso(G.x, G.z, b.x, b.z) - G.rotta))}, ${metri(d)}`).join('. ') + '. ';
  else f += 'Nessuno vicino che si senta. ';
  let cassa = null;
  for (const c of D.casse) { const d = Math.hypot(c.x - G.x, c.z - G.z); if (!cassa || d < cassa.d) cassa = { c, d }; }
  if (cassa && cassa.d < 60) f += `Forziere ${direzioneRelativa(avvolgi(rottaVerso(G.x, G.z, cassa.c.x, cassa.c.z) - G.rotta))}, ${metri(cassa.d)}. `;
  f += `${dovePerLaZona()} `;
  const st = armaStato();
  f += `${armaDef().nome}${st.rarita && st.rarita > 1 ? ' ' + nomeRarita(st.rarita) : ''} ${testoColpi(armaDef(), st)}. Vita ${Math.round(G.vita)}, giubbotto ${Math.round(G.scudo)}. ${G.inventario.materiali} materiali`;
  if (G.inventario.pozioni) f += `, ${plurale(G.inventario.pozioni, 'piastra', 'piastre')}`;
  if (G.inventario.cibo) f += `, ${G.inventario.cibo} bende`;
  if (G.inventario.kit) f += `, ${plurale(G.inventario.kit, 'kit', 'kit')}`;
  if (G.inventario.radar) f += `, ${plurale(G.inventario.radar, 'radar', 'radar')}`;
  parla(f + '.', 2);
}

// ferma i suoni continui della battaglia (chiamata quando si esce o si ricomincia)
function battagliaFerma() {
  fermaSuonoBus(); B.cielo = null; B.tutorial = false;
  if (B.sorgTempesta) { fermaLoop(B.sorgTempesta); B.sorgTempesta = null; }
  if (B.fontana) { fermaLoop(B.fontana); B.fontana = null; }
  B.attiva = false;
}

// ---------------------------------------------------------------- costruzioni a piani
// Ogni pezzo ha un piano (livello): 0 è il terreno. Una rampa costruita al piano L porta al piano L+1.
// Un muro al piano L ferma i colpi tra chi sta al piano L o più in basso.
function nuovoPezzo(tipo, x, z, ux, uz, livello) {
  const mezza = tipo === 'rampa' ? 1.2 : 1.7;
  return { id: Math.random().toString(36).slice(2), tipo, nome: tipo === 'rampa' ? 'rampa' : 'muro', x, z, livello,
    dirx: ux, dirz: uz, vita: tipo === 'rampa' ? 120 : 150, vitaMax: tipo === 'rampa' ? 120 : 150, pronta: true,
    ax: x - uz * mezza, az: z + ux * mezza, bx: x + uz * mezza, bz: z - ux * mezza, nato: G.tempo };
}
function pezzoGiaLi(tipo, x, z, livello) {
  return G.costruzioni.some(c => c.tipo === tipo && c.vita > 0 && (c.livello || 0) === livello && Math.hypot(c.x - x, c.z - z) < 1.3);
}

// costruzione istantanea (la usa il giocatore: un tasto premuto, o tenuto premuto per costruire a raffica)
// avversari della modalità in corso: i combattenti del computer, oppure gli amici del duello
function avversariArena() { return G.modalita === 'duello' ? [...D.altri.values()] : G.nemici; }
function sonoFuori() { return G.modalita === 'duello' ? D.fuori : B.morto || B.aTerra; }

function costruisciRapido(tipo) {
  if (costruireVietato()) return false;
  if (sonoFuori() || G.stato !== 'gioco' || (G.modalita === 'battaglia' && G.tempo < 3)) return false;
  const costo = 2;
  if (G.inventario.materiali < costo) { if (G.tempo - (B.avvisoMateriali || -9) > 2) { B.avvisoMateriali = G.tempo; parla('Materiali finiti.', 1); } return false; }
  const [fx, fz] = avanti(G.rotta), liv = G.livello || 0;
  if (tipo === 'rampa' && liv >= 6) { if (G.tempo - (B.avvisoPiano || -9) > 2) { B.avvisoPiano = G.tempo; parla('Piano massimo.', 1); } return false; }
  const dist = tipo === 'rampa' ? 2.2 : 2.0;
  const x = G.x + fx * dist, z = G.z + fz * dist;
  if (pezzoGiaLi(tipo, x, z, liv)) return false;
  G.inventario.materiali -= costo;
  const c = nuovoPezzo(tipo === 'rampa' ? 'rampa' : 'barricata', x, z, fx, fz, liv);
  G.costruzioni.push(c);
  if (D.attivo) duelloInvia({ t: 'costruzione', c2: c });
  suonaInPunto('legno_colpito', x, z, { gain: 0.9, rate: tipo === 'rampa' ? 1.15 : 1.45, y: liv * 2.5 - liv * 2.5 });
  if (typeof PadEventi !== 'undefined') PadEventi.costruisci();
  B.ultimaCostruzione = G.tempo;
  return true;
}

// tenendo premuto B o N si costruisce a raffica: un muro ogni 0,18 secondi, una rampa ogni 0,25
function aggiornaTurbo() {
  if (G.tempo < (G.prossimaTurbo || 0)) return;
  if (G.tasti.KeyB) { if (costruisciRapido('barricata')) G.prossimaTurbo = G.tempo + 0.1; }
  else if (G.tasti.KeyN) { if (costruisciRapido('rampa')) G.prossimaTurbo = G.tempo + 0.14; }
}

// su che piano sono: salgo sulle rampe, cado se sotto di me non c'è più niente
function pianoSotto(x, z, attuale) {
  let piano = 0;
  for (const c of G.costruzioni) {
    if (c.tipo !== 'rampa' || c.vita <= 0) continue;
    const l = c.livello || 0;
    if (Math.hypot(c.x - x, c.z - z) < 1.7 && l <= attuale && l + 1 > piano) piano = l + 1; // ci salgo dal suo piano o da sopra
  }
  return piano;
}
function aggiornaPianoMio() {
  const prima = G.livello || 0;
  let dopo = pianoSotto(G.x, G.z, prima);
  // posso salire di un solo piano alla volta
  if (dopo > prima + 1) dopo = prima + 1;
  if (dopo === prima) return;
  G.livello = dopo; G.alto = dopo > 0;
  if (dopo > prima) { suona('legno_colpito', { gain: 0.45, rate: 1.3 }); if (dopo === 1 || dopo % 2 === 0) parla(`piano ${dopo}`, 0); }
  else {
    const caduta = prima - dopo;
    suona('corpo_cade', { gain: 0.4, rate: 1.4 });
    parla(dopo === 0 ? 'a terra' : `piano ${dopo}`, 0);
    if (caduta >= 2 && !sonoFuori()) { B.ultimoAggressore = null; if (G.modalita === 'duello') D.ultimoColpoSubito = -99; feriscimi(10 * (caduta - 1)); }
  }
}
function aggiornaPianoBot(b) {
  const prima = b.livello || 0;
  let dopo = pianoSotto(b.x, b.z, prima);
  if (dopo > prima + 1) dopo = prima + 1;
  if (dopo !== prima) { b.livello = dopo; b.alto = dopo > 0; if (Math.hypot(b.x - G.x, b.z - G.z) < 40) suonoBot(b, 'legno_colpito', { gain: 0.6 }); }
}

// gli avversari costruiscono: muro verso chi gli spara, scatola quando sono feriti, rampe per salirti sopra
function botCostruisce(b, T) {
  if (!b.vivo || b.materiali < 2 || !T) return;
  b.prossimaCostruzione = G.tempo + caso(1.2, 2.6) / b.bravura;
  if (G.tempo - (b.dettoCostruisce || -99) > 15) { b.dettoCostruisce = G.tempo; fraseBot(b, 'costruisce'); }
  const [tx, tz] = posDi(T), d = Math.hypot(tx - b.x, tz - b.z) || 1, ux = (tx - b.x) / d, uz = (tz - b.z) / d;
  const liv = b.livello || 0, tLiv = T === 'io' ? G.livello || 0 : T.livello || 0;
  const piazza = (tipo, x, z, dx, dz, l) => {
    if (b.materiali < 2 || pezzoGiaLi(tipo, x, z, l)) return;
    b.materiali -= 2;
    const pezzo = nuovoPezzo(tipo, x, z, dx, dz, l);
    G.costruzioni.push(pezzo);
    if (reteBR()) duelloInvia({ t: 'costruzione', c2: pezzo });
    if (Math.hypot(x - G.x, z - G.z) < 50) { suonaInPunto('legno_colpito', x, z, { gain: 1.0, rate: tipo === 'rampa' ? 1.15 : 1.45, y: (l - (G.livello || 0)) * 2.5 }); b.ultimoSuono = G.tempo; b.udito = true; }
  };
  if (b.vita < 50 && !b.scatolaFatta && b.materiali >= 8) {
    // scatola: quattro muri intorno
    b.scatolaFatta = true;
    for (let i = 0; i < 4; i++) { const a = Math.atan2(ux, -uz) + i * Math.PI / 2, [fx, fz] = avanti(a); piazza('barricata', b.x + fx * 1.6, b.z + fz * 1.6, fx, fz, liv); }
  } else if (tLiv >= liv && liv < 5 && d < 30 && Math.random() < 0.5) {
    // corre in alto: rampa verso di te, e ci sale sopra
    piazza('rampa', b.x + ux * 2.2, b.z + uz * 2.2, ux, uz, liv);
    b.meta = [b.x + ux * 2.6, b.z + uz * 2.6]; b.prossimaMeta = G.tempo + 1.5;
  } else {
    piazza('barricata', b.x + ux * 1.8, b.z + uz * 1.8, ux, uz, liv);
  }
}

// ---------------------------------------------------------------- aiuti per giocare senza vista
// Opzione tenuto premuto: la mira si aggancia all'avversario più vicino che senti e lo segue
function aggiornaAggancio(dt) {
  const tenuto = G.tasti.AltLeft || G.tasti.AltRight;
  if (!tenuto || sonoFuori()) { B.agganciato = null; return; }
  let b = B.agganciato;
  const portata = Math.max(15, armaDef().portata);
  if (!b || !b.vivo || Math.hypot(b.x - G.x, b.z - G.z) > portata) {
    b = avversariArena().filter(x => x.vivo && x.udito && Math.hypot(x.x - G.x, x.z - G.z) < portata).sort((p, q) => Math.hypot(p.x - G.x, p.z - G.z) - Math.hypot(q.x - G.x, q.z - G.z))[0] || null;
    if (b && b !== B.agganciato) { suona('tic', { gain: 0.6, rate: 1.4 }); parla(`agganciato ${b.nome || b.def.nome}${descriviAltezza(b)}`, 0); }
    B.agganciato = b;
  }
  if (!b) return;
  const voluta = rottaVerso(G.x, G.z, b.x, b.z), diff = avvolgi(voluta - G.rotta);
  G.rotta = avvolgi(G.rotta + Math.sign(diff) * Math.min(Math.abs(diff), 7 * dt));
}

function descriviAltezza(b) {
  const d = (b.livello || 0) - (G.livello || 0);
  return d > 0 ? `, sopra di te${d > 1 ? ' di ' + d + ' piani' : ''}` : d < 0 ? ', sotto di te' : '';
}

// Z: mi giro verso l'avversario più vicino che sento; Maiuscolo più Z: verso il forziere più vicino
function giratiVerso(forziere) {
  if (forziere) {
    let c = null;
    for (const k of D.casse) { if (k.aTerra === false) continue; const d = Math.hypot(k.x - G.x, k.z - G.z); if (!c || d < c.d) c = { k, d }; }
    if (!c) { parla('Nessun forziere.', 1); return; }
    G.rotta = rottaVerso(G.x, G.z, c.k.x, c.k.z);
    suona('tic', { gain: 0.5 });
    parla(`forziere, ${metri(c.d)}`, 1);
    return;
  }
  const b = avversariArena().filter(x => x.vivo && x.udito).sort((p, q) => Math.hypot(p.x - G.x, p.z - G.z) - Math.hypot(q.x - G.x, q.z - G.z))[0];
  if (!b) { parla('Non senti nessuno. Prova con Ctrl.', 1); return; }
  G.rotta = rottaVerso(G.x, G.z, b.x, b.z);
  suona('tic', { gain: 0.6, rate: 1.4 });
  parla(`${b.nome}, ${metri(Math.hypot(b.x - G.x, b.z - G.z))}${descriviAltezza(b)}`, 1);
}

// Ctrl: modalità ascolto. Un sonar da ogni avversario entro 60 metri, uno dopo l'altro, dal più vicino:
// più acuto se è sopra di me, più grave se è sotto. Poi la voce riassume. Si può usare ogni 6 secondi.
function ascolta() {
  if (G.tempo < (B.prossimoAscolto || 0)) { parla('Ascolto non ancora pronto.', 0); return; }
  B.prossimoAscolto = G.tempo + 6;
  const vicini = avversariArena().filter(b => b.vivo && Math.hypot(b.x - G.x, b.z - G.z) < 60)
    .sort((p, q) => Math.hypot(p.x - G.x, p.z - G.z) - Math.hypot(q.x - G.x, q.z - G.z)).slice(0, 5);
  if (!vicini.length) { parla('Nessuno entro 60 metri.', 1); return; }
  vicini.forEach((b, i) => {
    const d = (b.livello || 0) - (G.livello || 0);
    suonaInPunto('sonar', b.x, b.z, { gain: 1.3, ref: 12, rate: d > 0 ? 1.35 : d < 0 ? 0.7 : 1, quando: 0.15 + i * 0.4, y: d * 2.5, riverbero: 0.1 });
    b.ultimoSuono = G.tempo + 3; b.udito = true; // per qualche secondo li segue anche il suono di puntamento
  });
  const sopra = vicini.filter(b => (b.livello || 0) > (G.livello || 0)).length;
  const primo = vicini[0], dPrimo = Math.hypot(primo.x - G.x, primo.z - G.z);
  pianifica(0.2 + vicini.length * 0.4, () => parla(`${plurale(vicini.length, 'vicino', 'vicini')}${sopra ? `, ${sopra} sopra di te` : ''}. Il più vicino ${direzioneRelativa(avvolgi(rottaVerso(G.x, G.z, primo.x, primo.z) - G.rotta))}, ${metri(dPrimo)}.`, 1));
}

// battito del cuore quando la vita è bassa
function battitoBattaglia() {
  // il cuore ora lo fa il realismo (realismo.js), che accelera anche con la paura e la fatica
  if (G.battito) { try { G.battito.stop(); } catch (e) { /* già fermo */ } G.battito = null; }
  if (false) {
    if (!G.battito) G.battito = suona('battito', { loop: true, gain: 0 });
    G.battito.guadagno.gain.setTargetAtTime(0.25 + (35 - G.vita) / 35 * 0.5, Audio3D.ctx.currentTime, 0.3);
  } else if (G.battito) { try { G.battito.stop(); } catch (e) { /* già fermo */ } G.battito = null; }
}

// casse col paracadute: ogni 25-35 secondi ne cade una dentro la zona sicura, con contenuto migliore dei forzieri
function aggiornaCasseParacadute() {
  if (G.tempo < (B.prossimaCassa || 25) || !comandoBR()) return;
  B.prossimaCassa = G.tempo + caso(25, 35);
  const Z = B.prossima || B.zona;
  const [x, z] = attorno(Z.cx, Z.cz, Math.max(5, Z.r * 0.7));
  const c = contenutoForziere();
  if (c.rar) c.rar = Math.max(c.rar, 1.15); // almeno rara
  const cassa = { id: Math.random().toString(36).slice(2), x, z, ...c, materiali: 25 };
  duelloArrivaCassa(cassa);
  if (reteBR()) duelloInvia({ t: 'cassa', cassa });
}

// K: senti le costruzioni più vicine. Un colpo di legno dal punto di ognuna (dalle più vicine), poi la voce.
function senteCostruzioni() {
  const vicine = G.costruzioni.filter(c => c.vita > 0 && (c.tipo === 'barricata' || c.tipo === 'rampa') && !c.cabina && !c.casa)
    .map(c => ({ c, d: Math.hypot(c.x - G.x, c.z - G.z) })).filter(o => o.d < 25).sort((a, b) => a.d - b.d).slice(0, 4);
  // la casa più vicina (con la sua porta) e il cespuglio più vicino
  const piuVicino = l => l.map(c => ({ c, d: Math.hypot(c.x - G.x, c.z - G.z) })).sort((a, b) => a.d - b.d)[0];
  const ca = G.modalita === 'battaglia' ? piuVicino(B.case || []) : null, ce = G.modalita === 'battaglia' ? piuVicino(B.cespugli || []) : null;
  let casa = '';
  if (ca && ca.d < 60) {
    const dentro = casaDi(G.x, G.z) === ca.c, [qx, qz] = dentro ? ca.c.dentro : ca.c.fuori;
    suonaInPunto('porta', ca.c.portaX, ca.c.portaZ, { gain: 0.6, ref: 6 });
    casa += dentro ? ` Sei dentro: porta ${direzioneRelativa(avvolgi(rottaVerso(G.x, G.z, qx, qz) - G.rotta))}, ${metri(Math.hypot(qx - G.x, qz - G.z))}.` : ` ${ca.c.nome === 'chiesa' ? 'Chiesa' : 'Casa'} ${direzioneRelativa(avvolgi(rottaVerso(G.x, G.z, ca.c.x, ca.c.z) - G.rotta))}, ${metri(ca.d)}; la porta è ${direzioneRelativa(avvolgi(rottaVerso(G.x, G.z, qx, qz) - G.rotta))}.`;
  }
  if (ce && ce.d < 40) { suonaInPunto('erba1', ce.c.x, ce.c.z, { gain: 0.5, ref: 4, quando: 0.3 }); casa += ` Cespuglio ${direzioneRelativa(avvolgi(rottaVerso(G.x, G.z, ce.c.x, ce.c.z) - G.rotta))}, ${metri(ce.d)}.`; }
  if (!vicine.length) { parla(`Nessuna costruzione vicina.${casa}`, 1); return; }
  vicine.forEach(({ c }, i) => suonaInPunto('legno_colpito', c.x, c.z, { gain: 1.1, rate: c.tipo === 'rampa' ? 1.05 : 1.4, quando: 0.1 + i * 0.35, y: ((c.livello || 0) - (G.livello || 0)) * 2.5 }));
  const descrivi = ({ c, d }) => {
    const piano = (c.livello || 0) - (G.livello || 0);
    return `${c.tipo === 'rampa' ? 'rampa' : 'muro'} ${direzioneRelativa(avvolgi(rottaVerso(G.x, G.z, c.x, c.z) - G.rotta))}, ${metri(d)}${piano > 0 ? ', sopra' : piano < 0 ? ', sotto' : ''}, ${Math.round(c.vita / c.vitaMax * 100)} per cento`;
  };
  pianifica(0.15 + vicine.length * 0.35, () => parla(vicine.slice(0, 3).map(descrivi).join('. ') + '.' + casa, 1));
}

// ---------------------------------------------------------------- case di vetro
// Cabine di vetro sparse per l'isola. Da dentro senti tutto, ma gli avversari a più di 4 metri non ti vedono,
// finché non spari. Chi spara al vetro lo manda in pezzi, e le schegge feriscono chi sta lì intorno.
// ---------------------------------------------------------------- case e cespugli
// Le case hanno quattro muri robusti e una porta: i muri fermano i colpi e attutiscono i suoni,
// e dentro c'è sempre un forziere. Nei cespugli si resta nascosti finché non si spara o si corre.
const CASE_FISSE = [[16, 16, 'casa'], [-16, 16, 'casa'], [16, -16, 'casa'], [-16, -16, 'casa'], [0, -55, 'chiesa'], [8, 62, 'casa'], [62, -15, 'casa'], [62, 15, 'casa'], [-62, -12, 'capanna']];
const MEZZA_CASA = 3.4;
function creaCaseECespugli() {
  B.case = []; B.cespugli = []; B.cabine = [];
  const posti = CASE_FISSE.slice();
  for (let k = 0; posti.length < 15 && k < 300; k++) {
    const [x, z] = attorno(0, 0, 80);
    // lontano dai luoghi, dalle altre case e dai palazzi intorno alla piazza (tra 32 e 50 metri dal centro)
    if (Object.values(LUOGHI).every(L => Math.hypot(L.x - x, L.z - z) > 18) && posti.every(([a, b]) => Math.hypot(a - x, b - z) > 15) && Math.hypot(x, z) > 52) posti.push([x, z, 'casa']);
  }
  posti.forEach(([x, z, nome], k) => {
    // la porta guarda verso il centro dell'isola
    const lato = ((Math.round(rottaVerso(x, z, 0, 0) / (Math.PI / 2)) % 4) + 4) % 4;
    const [fx, fz] = avanti(lato * Math.PI / 2), [px, pz] = destraDi(lato * Math.PI / 2);
    const casa = { id: 'casa' + k, x, z, nome, porta: lato };
    casa.portaX = x + fx * MEZZA_CASA + px * 1.7; casa.portaZ = z + fz * MEZZA_CASA + pz * 1.7;
    casa.fuori = [casa.portaX + fx * 1.4, casa.portaZ + fz * 1.4]; casa.dentro = [casa.portaX - fx * 1.4, casa.portaZ - fz * 1.4];
    for (let s = 0; s < 4; s++) {
      const [ux, uz] = avanti(s * Math.PI / 2), [rx, rz] = destraDi(s * Math.PI / 2);
      for (const o of [-1.7, 1.7]) {
        if (s === lato && o > 0) continue; // qui c'è la porta
        const p = nuovoPezzo('barricata', x + ux * MEZZA_CASA + rx * o, z + uz * MEZZA_CASA + rz * o, ux, uz, 0);
        p.id = `${casa.id}-${s}${o > 0 ? 'b' : 'a'}`; p.casa = casa.id; p.nome = nome === 'chiesa' ? 'muro della chiesa' : 'muro di casa';
        p.vita = p.vitaMax = 500; p.nato = -9;
        G.costruzioni.push(p);
      }
    }
    D.casse.push(nuovoForziere(x + caso(-1.5, 1.5), z + caso(-1.5, 1.5), contenutoForziere())); // un forziere dentro ogni casa
    B.case.push(casa);
  });
  // cespugli: tanti nel bosco, altri sparsi per l'isola
  for (let k = 0; k < 12; k++) { const [x, z] = attorno(LUOGHI.bosco.x, LUOGHI.bosco.z, 26); B.cespugli.push({ id: 'ces' + k, x, z }); }
  for (let k = 0; k < 24; k++) {
    let x = 0, z = 0;
    for (let t = 0; t < 20; t++) { [x, z] = attorno(0, 0, 88); const r = Math.hypot(x, z); if (!casaDi(x, z, 1.5) && (r < 30 || r > 50)) break; }
    B.cespugli.push({ id: 'ces' + (k + 12), x, z });
  }
}
function casaDi(x, z, margine = 0) { return (B.case || []).find(c => Math.abs(x - c.x) < MEZZA_CASA - 0.1 + margine && Math.abs(z - c.z) < MEZZA_CASA - 0.1 + margine) || null; }
function cespuglioDi(x, z) { return (B.cespugli || []).find(c => Math.hypot(c.x - x, c.z - z) < 1.3) || null; }
// sono nascosto se sto in un cespuglio, a terra, e non ho sparato negli ultimi 3 secondi
function nascosto() { return G.modalita === 'battaglia' && !!cespuglioDi(G.x, G.z) && (G.livello || 0) === 0 && G.tempo - (B.ultimoMioSparo || -99) > 3; }
const nascostoNelVetro = nascosto;
function cabinaDi() { return null; }

// entro ed esco da case e cespugli: un suono e due parole
function controllaRifugi() {
  const casa = casaDi(G.x, G.z), ces = cespuglioDi(G.x, G.z);
  const id = casa ? casa.id : null;
  if (id !== B.inCasa) {
    if (casa) { suonaInPunto('porta', casa.portaX, casa.portaZ, { gain: 0.8, ref: 3 }); if (casa.nome === 'casa') annuncio('casa', 'Sei dentro una casa. I muri fermano i colpi.', 1); else parla(`Dentro ${casa.nome === 'chiesa' ? 'la chiesa' : 'la capanna'}. I muri fermano i colpi.`, 1); }
    else if (B.inCasa) { suona('porta', { gain: 0.45, rate: 1.1 }); parla('Fuori.', 0); }
    B.inCasa = id;
  }
  if (!!ces !== !!B.inCespuglio) {
    B.inCespuglio = !!ces;
    if (ces) { suona('erba2', { gain: 0.35 }); annuncio('nascosto', 'Sei nel cespuglio: nessuno ti vede, finché non spari o corri.', 1); }
    else parla('Fuori dal cespuglio.', 0);
  }
  // muovendosi tra le foglie si sente il fruscio
  if (ces && G.inMovimento && G.tempo >= (B.prossimoFruscio || 0)) { B.prossimoFruscio = G.tempo + 0.45; suona(`erba${casoInt(1, 4)}`, { gain: 0.12, rate: 1.2 }); }
}

// non si passa attraverso i muri delle case: si scivola lungo il muro, e la voce dice dov'è la porta
function bloccoCase(px, pz) {
  if (G.modalita !== 'battaglia') return false;
  const liv = G.livello || 0, attraversa = (ax, az, bx, bz) => { const m = muroTra(ax, az, bx, bz, liv, liv); return m && m.casa ? m : null; };
  const m = attraversa(px, pz, G.x, G.z); if (!m) return false;
  const nx = G.x, nz = G.z;
  if (!attraversa(px, pz, nx, pz)) { G.z = pz; }
  else if (!attraversa(px, pz, px, nz)) { G.x = px; }
  else { G.x = px; G.z = pz; }
  if (G.tempo - (B.ultimoUrto || -9) > 2.5) {
    B.ultimoUrto = G.tempo;
    suona('legno_colpito', { gain: 0.3, rate: 0.55 });
    const casa = B.case.find(k => k.id === m.casa);
    if (casa) {
      const [qx, qz] = casaDi(px, pz) === casa ? casa.dentro : casa.fuori;
      // se la porta è dietro la casa, conviene girarci intorno
      const dietro = muroTra(G.x, G.z, qx, qz, 0, 0);
      parla(dietro ? `Muro. La porta è dall'altra parte: gira intorno alla casa, ${metri(Math.hypot(qx - G.x, qz - G.z))}.` : `Muro. Porta ${direzioneRelativa(avvolgi(rottaVerso(G.x, G.z, qx, qz) - G.rotta))}, ${metri(Math.hypot(qx - G.x, qz - G.z))}.`, 0);
    }
  }
  return true;
}

function rompiVetro(c, da) {
  if (c.vita <= 0) return;
  c.vita = 0;
  suonaInPunto('vetro_rotto', c.x, c.z, { gain: 1.4, ref: 4, riverbero: 0.4 });
  if (typeof scheggeVetro3D === 'function') scheggeVetro3D(c);
  // le schegge colpiscono chi sta entro due metri e mezzo
  if (!B.morto && Math.hypot(G.x - c.x, G.z - c.z) < 2.6 && (G.livello || 0) === 0 && G.tempo - (B.ultimaScheggia || -9) > 1) {
    B.ultimaScheggia = G.tempo; // più vetri rotti insieme feriscono una volta sola
    if (da && da !== 'io') B.ultimoAggressore = da;
    parla('Schegge!', 1);
    feriscimi(15);
  }
  for (const b of B.bot) if (b.vivo && Math.hypot(b.x - c.x, b.z - c.z) < 2.6) feritoBot(b, 15, da || 'io');
}

// ---------------------------------------------------------------- granate degli avversari
// Lanciano una granata quando sei dietro un muro, in alto o nascosto. Dove cade si sente il rimbalzo,
// poi un bip sempre più fitto, e la voce avvisa se è vicina.
function botGranata(b, T = 'io') {
  b.prossimaGranata = G.tempo + caso(8, 14);
  const [tx, tz] = posDi(T), tLiv = T === 'io' ? G.livello || 0 : T.livello || 0;
  const dT = Math.hypot(tx - b.x, tz - b.z);
  const riparato = muroTra(b.x, b.z, tx, tz, b.livello || 0, tLiv) || tLiv > (b.livello || 0) || (T === 'io' ? nascosto() || !!casaDi(G.x, G.z) : T.nascosto);
  if (!riparato || dT > 25 || dT < 5 || Math.random() < 0.4) return;
  b.granate--;
  const gx = tx + caso(-2.5, 2.5), gz = tz + caso(-2.5, 2.5);
  if (reteBR()) duelloInvia({ t: 'bg', i: B.bot.indexOf(b), x: +gx.toFixed(2), z: +gz.toFixed(2) });
  sequenzaGranataBot(b, gx, gz);
}
// lancio, volo, rimbalzo, bip sempre più fitti, scoppio: uguale per tutti quelli che la sentono
function sequenzaGranataBot(b, gx, gz) {
  suonoBot(b, 'lancio', { gain: 1.0, locale: true });
  if (Math.random() < 0.6 && Math.hypot(b.x - G.x, b.z - G.z) < 35) { B.prossimaVoce = 0; fraseBot(b, 'granata'); }
  volo('granata_rimbalzo', b.x, b.z, gx, gz, 0.85, { gain: 0.25, doppler: 1.08, y: 2, ref: 2 }); // la granata in volo, che si avvicina
  B.granateVive.push({ x: gx, z: gz, boom: G.tempo + 3 });
  pianifica(0.9, () => {
    suonaInPunto('granata_rimbalzo', gx, gz, { gain: 1.0, rate: 0.75 });
    if (!B.morto && !alleati('io', b) && Math.hypot(G.x - gx, G.z - gz) < 8) parla(`Granata ${direzioneRelativa(avvolgi(rottaVerso(G.x, G.z, gx, gz) - G.rotta))}! Corri dall'altra parte.`, 1);
  });
  for (let t = 1.4; t < 2.95; t += 0.3 - (t - 1.4) * 0.12) pianifica(t, () => suonaInPunto('bip_granata', gx, gz, { gain: 1.0, ref: 3 }));
  pianifica(3.0, () => esplosioneBot(gx, gz, b));
}
function esplosioneBot(x, z, autore) {
  if (typeof PadEventi !== 'undefined') PadEventi.esplosione(x, z);
  suonaInPunto('esplosione', x, z, { gain: 1.6, riverbero: 1.2, ref: 4 });
  G.effetti.esplosioni.push({ x, z, t: 0 });
  const raggio = 7;
  const dIo = Math.hypot(G.x - x, G.z - z);
  // un muro in mezzo o un piano più in alto riparano dallo scoppio
  const riparo = muroTra(x, z, G.x, G.z, 0, 0) ? 0.3 : (G.livello || 0) > 0 ? 0.5 : 1;
  if (dIo < raggio && !B.morto && !alleati('io', autore)) { B.ultimoAggressore = autore; feriscimi(Math.round(70 * (1 - dIo / raggio) * riparo)); }
  B.granateVive = B.granateVive.filter(g => g.boom > G.tempo + 0.1);
  if (comandoBR()) for (const b of B.bot) { const d = Math.hypot(b.x - x, b.z - z); if (b.vivo && b !== autore && !alleati(b, autore) && d < raggio) feritoBot(b, Math.round(80 * (1 - d / raggio)), autore); }
  for (const c of G.costruzioni) if (Math.hypot(c.x - x, c.z - z) < raggio * 0.7) danneggiaCostruzione(c, c.casa ? 40 : 80);
}
