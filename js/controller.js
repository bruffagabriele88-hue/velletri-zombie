'use strict';
// Controller della PlayStation 5 (DualSense), e in generale qualsiasi controller.
//
// Due livelli:
// 1. Tasti e levette (Gamepad API): funzionano in tutti i browser, anche in Safari.
// 2. Le funzioni speciali del DualSense (WebHID, solo Chrome ed Edge): grilletti adattivi diversi per ogni arma,
//    vibrazioni separate sinistra e destra, luce del controller, lucine dei giocatori, giroscopio.
//    Chrome chiede il permesso la prima volta (voce "Collega il controller" nel menù); poi si ricollega da solo.
//
// Tasti, come lo schema classico degli sparatutto su PS5:
//   levetta sinistra: cammina (poco = passo felpato, silenzioso; tutta = cammino normale; L3 = corsa)
//   levetta destra: gira lo sguardo      R2 spara       L2 mira nel mirino (con aggancio sul nemico)
//   R1 / L1 arma successiva / precedente   quadrato: ricarica (tenuto: apri cassa / rianima)
//   triangolo: piccone   cerchio: modalità costruzione (R2 muro, L2 rampa, R1 scatola, L1 trappola)
//   croce: ascolta (sonar); sul bus: lanciati     R3: girati verso il nemico che senti
//   frecce: su cura, giù piastra, sinistra granata, destra radar
//   touchpad: la situazione     Options: pausa     Create: dov'è la zona
//   Nei menù: levetta o frecce per scorrere, croce per scegliere, cerchio per tornare indietro.

const Pad = {
  attivo: false, indice: -1, prima: [], costruzione: false, corsa: false, quadratoDa: 0, quadratoUsato: false,
  hid: null, bt: false, seq: 0, ultimoInvio: 0, inviato: '', effetti: [], grilR: '', grilL: '', luce: '', led: -1,
  giroYaw: 0, ultimoGiro: 0, ultimoPasso: 0, cuore: 0,
};

// ---------------------------------------------------------------- tasti simulati: gli stessi della tastiera
function padTasto(code, giu = true, key) {
  document.dispatchEvent(new KeyboardEvent(giu ? 'keydown' : 'keyup', { code, key: key || code, bubbles: true, cancelable: true }));
}
function padPremi(code, key) { padTasto(code, true, key); setTimeout(() => padTasto(code, false, key), 50); }

// ================================================================ VIBRAZIONI
// Ogni effetto ha un'intensità per il motore sinistro (pesante, profondo) e per il destro (leggero, acuto),
// una durata e una forma. Ogni fotogramma si sommano e si mandano al controller.
function padVibra(sx, dx, ms, forma = 'piatta') {
  if (!Pad.attivo) return;
  Pad.effetti.push({ sx: lim(sx, 0, 1), dx: lim(dx, 0, 1), ms, t0: performance.now(), forma });
}
function intensitaVibrazione() {
  const ora = performance.now(); let sx = 0, dx = 0;
  Pad.effetti = Pad.effetti.filter(e => {
    const k = (ora - e.t0) / e.ms; if (k >= 1) return false;
    const f = e.forma === 'cala' ? 1 - k : e.forma === 'colpo' ? (k < 0.15 ? 1 : (1 - k) * 0.8) : e.forma === 'onda' ? 0.5 + 0.5 * Math.sin(k * Math.PI * 6) : 1;
    sx = Math.max(sx, e.sx * f); dx = Math.max(dx, e.dx * f);
    return true;
  });
  return [sx, dx];
}

// da che lato arriva qualcosa rispetto a dove guardo: -1 tutto a sinistra, 1 tutto a destra
function padLato(x, z) {
  const ang = avvolgi(rottaVerso(G.x, G.z, x, z) - G.rotta);
  return Math.sin(ang);
}
// --- gli eventi del gioco, ognuno con la sua sensazione
const PadEventi = {
  sparo(tipo, raffica = 0) {
    const cresce = Math.min(1, 0.55 + raffica * 0.05);    // il rinculo della raffica sale colpo dopo colpo
    const S = {
      pistola: [0.55, 0.35, 70, 'colpo'], pompa: [1, 0.9, 170, 'colpo'], mitra: [0.7 * cresce, 0.55 * cresce, 75, 'colpo'],
      mitraglietta: [0.45 * cresce, 0.55 * cresce, 55, 'colpo'], precisione: [1, 0.7, 230, 'colpo'], piccone: [0.6, 0.2, 90, 'colpo'],
    }[tipo] || [0.5, 0.4, 60, 'colpo'];
    padVibra(...S);
  },
  vuoto() { padVibra(0, 0.25, 35); },                                   // clic a vuoto: un tic leggero a destra
  colpito(danno, x, z, testa) {
    const forza = lim(0.35 + danno / 60, 0.35, 1);
    if (testa) { padVibra(1, 1, 140, 'colpo'); return; }
    if (x === undefined) { padVibra(forza, forza, 160, 'cala'); return; }
    const lato = padLato(x, z);                                          // colpito da sinistra: vibra la mano sinistra
    padVibra(forza * (lato < 0.2 ? 1 : 0.25), forza * (lato > -0.2 ? 1 : 0.25), 170, 'colpo');
  },
  scudo() { padVibra(0.25, 0.6, 90, 'colpo'); },                        // il colpo preso dal giubbotto: più secco, più leggero
  esplosione(x, z) {
    const d = Math.hypot(x - G.x, z - G.z); if (d > 45) return;
    const f = lim(1.2 - d / 35, 0.15, 1), lato = padLato(x, z);
    padVibra(f * (lato < 0.3 ? 1 : 0.6), f * (lato > -0.3 ? 1 : 0.6), 380 + 300 * f, 'cala');
  },
  aSegno(testa) { padVibra(testa ? 0.35 : 0, testa ? 0.55 : 0.28, testa ? 70 : 35, 'colpo'); },   // il nemico preso: piccolo tic, più forte alla testa
  eliminazione() { padVibra(0.6, 0.6, 120, 'colpo'); setTimeout(() => padVibra(0.8, 0.8, 180, 'cala'), 150); },
  passoNemico(x, z) {                                                   // un passo vicino: un tocco leggerissimo dal lato giusto
    const d = Math.hypot(x - G.x, z - G.z); if (d > 9) return;
    const f = lim(0.22 - d * 0.02, 0.05, 0.22), lato = padLato(x, z);
    padVibra(f * (lato < 0 ? 1 : 0.2), f * (lato >= 0 ? 1 : 0.2), 35);
  },
  cassa() { padVibra(0.2, 0.45, 60, 'colpo'); },
  legno() { padVibra(0.3, 0.15, 55, 'colpo'); },
  ricaricaFase(forte) { padVibra(forte ? 0.35 : 0.1, forte ? 0.45 : 0.3, forte ? 70 : 40, 'colpo'); },
  atterra() { padVibra(1, 0.6, 260, 'cala'); },
  granata() { padVibra(0.15, 0.35, 50); },
  costruisci() { padVibra(0.25, 0.1, 45, 'colpo'); },
  cura() { padVibra(0.1, 0.2, 1200, 'onda'); },
};

// ================================================================ GRILLETTI ADATTIVI (DualSense)
// Effetti del controller (formule pubbliche della comunità DualSense): ogni effetto sono 11 byte.
function grilSpento() { return [0x05, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]; }
// resistenza da una posizione (0-9) in giù, forza 1-8
function grilResistenza(pos, forza) {
  if (forza < 1) return grilSpento();
  const f = (forza - 1) & 7; let zone = 0, attive = 0;
  for (let i = pos; i < 10; i++) { zone |= f << (3 * i); attive |= 1 << i; }
  return [0x21, attive & 0xff, (attive >> 8) & 0xff, zone & 0xff, (zone >> 8) & 0xff, (zone >> 16) & 0xff, (zone >>> 24) & 0xff, 0, 0, 0, 0];
}
// "arma": il grilletto resiste da inizio a fine (2-8) poi scatta, come un grilletto vero; forza 1-8
function grilArma(inizio, fine, forza) {
  const zone = (1 << inizio) | (1 << fine);
  return [0x25, zone & 0xff, (zone >> 8) & 0xff, (forza - 1) & 7, 0, 0, 0, 0, 0, 0, 0];
}
// vibrazione nel grilletto, da una posizione in giù: ampiezza 1-8, frequenza in colpi al secondo
function grilVibra(pos, ampiezza, frequenza) {
  if (ampiezza < 1) return grilSpento();
  const a = (ampiezza - 1) & 7; let zone = 0, attive = 0;
  for (let i = pos; i < 10; i++) { zone |= a << (3 * i); attive |= 1 << i; }
  return [0x26, attive & 0xff, (attive >> 8) & 0xff, zone & 0xff, (zone >> 8) & 0xff, (zone >> 16) & 0xff, (zone >>> 24) & 0xff, 0, 0, frequenza & 0xff, 0];
}
// che cosa sente il dito su R2 e L2, momento per momento
function profiloGrilletti() {
  const A = G.arsenale;
  if (G.stato !== 'gioco' || G.pausa || !A) return [grilSpento(), grilSpento()];
  if (Pad.costruzione) return [grilArma(2, 4, 3), grilArma(2, 4, 3)];           // costruire: uno scatto leggero, come un interruttore
  if (B.cielo) return [grilSpento(), grilSpento()];
  const def = armaDef(), st = armaStato() || {}, scarica = !def.mischia && !st.camera && !st.caricatore;
  let R;
  if (A.ricarica || scarica) R = grilSpento();                                   // scarica o in ricarica: molle e vuoto
  else switch (A.corrente) {
    case 'pistola': R = grilArma(4, 6, 5); break;                                // scatto corto e secco
    case 'pompa': R = A.pompaDaFare ? grilResistenza(0, 8) : grilArma(2, 6, 8); break;   // duro, poi si rompe; durante la pompa resta bloccato
    case 'precisione': R = grilArma(2, 8, 7); break;                             // corsa lunga e pesante
    case 'mitra': R = A.grilletto ? grilVibra(2, 6, 11) : grilResistenza(3, 3); break;      // in raffica batte contro il dito
    case 'mitraglietta': R = A.grilletto ? grilVibra(2, 4, 16) : grilResistenza(3, 2); break;
    case 'piccone': R = grilResistenza(4, 5); break;                             // resistenza a metà, come colpire qualcosa di duro
    default: R = grilResistenza(4, 3);
  }
  const L = def.mischia ? grilSpento() : G.mira ? grilResistenza(2, 2) : grilResistenza(6, 2);   // nel mirino: appoggiato alla spalla
  return [R, L];
}

// ================================================================ LUCE
function coloreLuce() {
  if (G.stato !== 'gioco') return [10, 20, 60];
  if (G.modalita === 'battaglia' && B.cielo) return [20, 60, 200];               // sul bus: blu
  if (G.modalita === 'battaglia' && B.aTerra) return Math.floor(performance.now() / 300) % 2 ? [255, 0, 0] : [40, 0, 0];   // a terra: rosso lampeggiante
  const v = lim(G.vita / 100, 0, 1);
  return v > 0.66 ? [0, 200, 60] : v > 0.33 ? [230, 170, 0] : [230, 20, 10];
}

// ================================================================ INVIO AL DUALSENSE (WebHID)
const CRC_TAB = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(byte) { let c = 0xFFFFFFFF; for (const b of byte) c = CRC_TAB[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
// costruisce la parte comune del rapporto (47 byte), uguale via cavo e via Bluetooth
function rapportoComune(motoreSx, motoreDx, R, L, rgb, led, primaVolta) {
  const c = new Uint8Array(47);
  c[0] = 0x01 | 0x02 | 0x04 | 0x08;         // vibrazione compatibile, selezione vibrazione, grilletto destro, grilletto sinistro
  c[1] = 0x04 | 0x10;                        // luce, lucine dei giocatori
  c[2] = Math.round(motoreDx * 255);         // motore destro (leggero)
  c[3] = Math.round(motoreSx * 255);         // motore sinistro (pesante)
  c.set(R, 10); c.set(L, 21);
  c[38] = 0x04 | (primaVolta ? 0x02 : 0);    // vibrazione nuova maniera; la prima volta spengo la luce blu d'avvio
  if (primaVolta) c[41] = 0x02;
  c[42] = 0x02; c[43] = led & 0x1f;
  c[44] = rgb[0]; c[45] = rgb[1]; c[46] = rgb[2];
  return c;
}
async function inviaDualSense(motoreSx, motoreDx) {
  const d = Pad.hid; if (!d || !d.opened) return;
  const [R, L] = profiloGrilletti(), rgb = coloreLuce();
  const led = G.stato === 'gioco' ? [0, 0x04, 0x0A, 0x15, 0x1B, 0x1F][Math.ceil(lim(G.vita, 0, 100) / 20)] : 0;   // le lucine: la vita a tacche
  const firma = [Math.round(motoreSx * 40), Math.round(motoreDx * 40), R.join(), L.join(), rgb.join(), led].join('|');
  const ora = performance.now();
  if (firma === Pad.inviato && ora - Pad.ultimoInvio < 1000) return;   // niente di nuovo: non mando (ma ogni secondo ripeto)
  if (ora - Pad.ultimoInvio < 16) return;                              // al massimo sessanta volte al secondo
  const primaVolta = !Pad.inizializzato;
  Pad.inviato = firma; Pad.ultimoInvio = ora; Pad.inizializzato = true;
  const comune = rapportoComune(motoreSx, motoreDx, R, L, rgb, led, primaVolta);
  try {
    if (!Pad.bt) await d.sendReport(0x02, comune);
    else {
      // via Bluetooth: un numero di sequenza, un'etichetta e una firma di controllo in fondo
      const dati = new Uint8Array(77);
      dati[0] = (Pad.seq++ & 0x0f) << 4; dati[1] = 0x10; dati.set(comune, 2);
      const crc = crc32(new Uint8Array([0xA2, 0x31, ...dati.slice(0, 73)]));
      dati[73] = crc & 0xff; dati[74] = (crc >>> 8) & 0xff; dati[75] = (crc >>> 16) & 0xff; dati[76] = (crc >>> 24) & 0xff;
      await d.sendReport(0x31, dati);
    }
  } catch (e) { if (!Pad.erroreInvio) { Pad.erroreInvio = true; console.error('DualSense', e); } }
}
function apriDualSense(d) {
  if (!d) return;
  const avvia = () => {
    Pad.hid = d; Pad.inizializzato = false;
    Pad.bt = d.collections.some(c => (c.outputReports || []).some(r => r.reportId === 0x31));
    // via Bluetooth il controller manda i dati completi (giroscopio) solo dopo questa richiesta
    d.receiveFeatureReport(0x05).catch(() => {});
    d.oninputreport = e => leggiSensori(e);
    parla(`Controller PlayStation collegato${Pad.bt ? ' via Bluetooth' : ' col cavo'}: grilletti adattivi, vibrazioni e luce attivi.`, 1);
  };
  if (d.opened) avvia(); else d.open().then(avvia).catch(e => { console.error(e); parla('Non riesco ad aprire il controller. Chiudi le altre app che lo usano e riprova.', 1); });
}
async function collegaDualSense() {
  if (!navigator.hid) { parla('Per grilletti adattivi e vibrazioni serve Chrome. In questo browser il controller funziona solo con i tasti.', 2); return; }
  try {
    const [d] = await navigator.hid.requestDevice({ filters: [{ vendorId: 0x054C, productId: 0x0CE6 }, { vendorId: 0x054C, productId: 0x0DF2 }] });
    if (d) apriDualSense(d); else parla('Nessun controller scelto.', 1);
  } catch (e) { console.error(e); parla('Collegamento non riuscito.', 1); }
}
// giroscopio: girando il controller a destra e sinistra si corregge la mira, solo mentre si mira con L2
function leggiSensori(e) {
  const v = e.data, off = e.reportId === 0x31 ? 1 : 0;
  // dati del controller: levette (0-5), contatore (6), tasti (7-10), riservati (11-14), giroscopio x y z (15-20)
  if (v.byteLength < 19 + off) return;
  Pad.giroYaw = v.getInt16(17 + off, true) / 1024;   // gradi al secondo, sull'asse verticale
}

// ================================================================ TASTI E LEVETTE (Gamepad API, tutti i browser)
const ZONA_MORTA = 0.16;
function curva(v) { const a = Math.abs(v); if (a < ZONA_MORTA) return 0; const k = (a - ZONA_MORTA) / (1 - ZONA_MORTA); return Math.sign(v) * k * k * 0.6 + Math.sign(v) * k * 0.4; }
const ORDINE_ARMI = ['pistola', 'pompa', 'mitra', 'precisione', 'mitraglietta', 'piccone'];
const CODICE_ARMA = { pistola: 'Digit1', pompa: 'Digit2', mitra: 'Digit3', precisione: 'Digit4', piccone: 'Digit5', mitraglietta: 'Digit6' };
function armaVicina(passo) {
  const A = G.arsenale; if (!A) return;
  const mie = ORDINE_ARMI.filter(n => A.armi[n]); if (mie.length < 2) return;
  const i = mie.indexOf(A.corrente);
  padPremi(CODICE_ARMA[mie[(i + passo + mie.length) % mie.length]]);
}

function leggiPad(dt) {
  const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
  const g = pads.find(p => p.mapping === 'standard') || pads[0];
  if (!g) { if (Pad.attivo) { Pad.attivo = false; parla('Controller scollegato.', 1); G.leva = null; } return; }
  if (!Pad.attivo) {
    Pad.attivo = true; Pad.prima = g.buttons.map(b => b.pressed);
    const ps = /054c|dualsense|wireless controller/i.test(g.id);
    parla(`Controller collegato.${ps && !Pad.hid ? ' Per grilletti adattivi e vibrazioni, in Chrome scegli Collega il controller nel menù.' : ''}`, 1);
  }
  const p = g.buttons.map(b => b.pressed), v = g.buttons.map(b => b.value);
  const giu = i => p[i] && !Pad.prima[i], su = i => !p[i] && Pad.prima[i];
  const inGioco = G.stato === 'gioco' && !G.pausa;

  if (!inGioco) {
    // ---------------- menù, pause, fine partita
    const lx = g.axes[0] || 0, ly = g.axes[1] || 0;
    const levaSu = ly < -0.6 && !(Pad.levaMenu < -0.6), levaGiu = ly > 0.6 && !(Pad.levaMenu > 0.6); Pad.levaMenu = ly;
    const levaSx = lx < -0.6 && !(Pad.levaMenuX < -0.6), levaDx = lx > 0.6 && !(Pad.levaMenuX > 0.6); Pad.levaMenuX = lx;
    if (giu(12) || levaSu) padPremi('ArrowUp', 'ArrowUp');
    if (giu(13) || levaGiu) padPremi('ArrowDown', 'ArrowDown');
    if (giu(14) || levaSx) padPremi('ArrowLeft', 'ArrowLeft');
    if (giu(15) || levaDx) padPremi('ArrowRight', 'ArrowRight');
    if (G.stato === 'testOrecchie') { if (giu(0) || giu(17)) padPremi('Space', ' '); if (giu(1)) padPremi('Escape', 'Escape'); }
    else if (G.stato === 'gioco' && G.pausa) { if (giu(0) || giu(9)) { G.pausa = false; aggiornaPannello(); parla('Via.', 1); } if (giu(1)) padPremi('KeyM', 'm'); if (giu(3)) apriComandi('gioco'); }
    else if (G.stato === 'morto') { if (giu(0)) padPremi('Enter', 'Enter'); if (giu(1) || giu(9)) padPremi('KeyM', 'm'); }
    else if (G.stato === 'attesa') { if (giu(0)) padPremi('Enter', 'Enter'); if (giu(3)) padPremi('Space', ' '); if (giu(1)) padPremi('Escape', 'Escape'); }
    else if (G.stato === 'inizio') { if (giu(0)) padPremi('Enter', 'Enter'); }
    else { if (giu(0)) padPremi('Enter', 'Enter'); if (giu(1)) padPremi('Escape', 'Escape'); }
    G.leva = null;
    Pad.prima = p; return;
  }
  // nell'allenamento: croce = Invio (va avanti), cerchio = Cancella (ripete)
  const tutorial = G.modalita === 'battaglia' && B.tutorial;

  // ---------------- levetta sinistra: camminare. Poco = passo felpato, tutta = cammino; L3 = corsa
  const lx = curva(g.axes[0] || 0), ly = curva(g.axes[1] || 0), forza = Math.min(1, Math.hypot(lx, ly));
  if (giu(10)) { Pad.corsa = !Pad.corsa; }
  if (forza < 0.05) Pad.corsa = false;                                  // fermo: la corsa si spegne da sola
  G.leva = forza > 0.02 ? { f: -ly, l: lx, forza, corsa: Pad.corsa } : null;

  // ---------------- levetta destra: girarsi (più lenta nel mirino); giroscopio mentre si mira
  const rx = curva(g.axes[2] || 0);
  if (rx) ruota(rx * (G.sensibilita || 5) * 0.55 * dt * (G.mira ? 0.45 : 1));
  if (G.mira && Pad.hid && Math.abs(Pad.giroYaw) > 2) ruota(-Pad.giroYaw * GRADI * dt * 0.9);

  // ---------------- grilletti
  const r2 = v[7] > 0.35, l2 = v[6] > 0.35, r2prima = Pad.r2, l2prima = Pad.l2; Pad.r2 = r2; Pad.l2 = l2;
  if (Pad.costruzione) {
    if (r2 && !r2prima) padTasto('KeyB', true); if (!r2 && r2prima) padTasto('KeyB', false);
    if (l2 && !l2prima) padTasto('KeyN', true); if (!l2 && l2prima) padTasto('KeyN', false);
    if (giu(5)) padPremi('KeyT'); if (giu(4)) padPremi('KeyF');
  } else {
    if (r2 && !r2prima && G.arsenale) premiGrilletto();
    if (!r2 && r2prima && G.arsenale) rilasciaGrilletto();
    // L2: mirino e aggancio sul nemico che senti, insieme (come l'assistenza alla mira)
    if (l2 && !l2prima) { mira(true); padTasto('AltLeft', true); }
    if (!l2 && l2prima) { mira(false); padTasto('AltLeft', false); }
    if (giu(5)) armaVicina(1); if (giu(4)) armaVicina(-1);
  }
  // ---------------- tasti frontali
  if (giu(2)) { Pad.quadratoDa = performance.now(); Pad.quadratoUsato = false; }      // quadrato: ricarica, tenuto apre/rianima
  if (p[2] && !Pad.quadratoUsato && performance.now() - Pad.quadratoDa > 350) { Pad.quadratoUsato = true; padPremi('KeyE'); }
  if (su(2) && !Pad.quadratoUsato) padPremi('KeyR');
  if (giu(3)) { if (Pad.costruzione) { Pad.costruzione = false; parla('Armi.', 1); } padPremi('Digit5'); }   // triangolo: piccone
  if (giu(1)) {
    if (tutorial) padPremi('Backspace');
    else { Pad.costruzione = !Pad.costruzione; parla(Pad.costruzione ? 'Costruzione: R2 muro, L2 rampa, R1 scatola, L1 trappola.' : 'Armi.', 1); padVibra(0.2, 0.2, 60); }
  }
  if (giu(0)) {
    if (tutorial) padPremi('Enter', 'Enter');
    else if (G.modalita === 'battaglia' && B.cielo) padPremi('Space', ' ');          // sul bus: lanciati
    else padPremi('ControlLeft');                                                    // ascolta: il sonar
  }
  if (giu(11)) padPremi('KeyZ');                                                     // R3: girati verso il nemico
  if (giu(12)) padPremi('KeyH'); if (giu(13)) padPremi('KeyP'); if (giu(14)) padPremi('KeyQ'); if (giu(15)) padPremi('KeyL');
  if (giu(17)) padPremi('Space', ' ');                                               // touchpad: la situazione
  if (giu(8)) padPremi('KeyO');                                                      // Create: dov'è la zona
  if (giu(9)) { G.pausa = true; G.tasti = {}; G.leva = null; if (G.arsenale) G.arsenale.grilletto = false; aggiornaPannello(); parla('Pausa. Croce per riprendere, cerchio per il menù.', 2); }
  Pad.prima = p;
}

// ================================================================ OGNI FOTOGRAMMA
function aggiornaPad() {
  requestAnimationFrame(aggiornaPad);
  const ora = performance.now(), dt = Math.min(0.1, (ora - (Pad.ultimo || ora)) / 1000); Pad.ultimo = ora;
  try { leggiPad(dt); } catch (e) { if (!Pad.erroreLettura) { Pad.erroreLettura = true; console.error('controller', e); } }
  if (!Pad.attivo && !Pad.hid) return;
  // sensazioni continue: il motore del bus, il vento in caduta, il cuore quando sei messo male
  if (G.stato === 'gioco' && !G.pausa && G.modalita === 'battaglia') {
    if (B.cielo === 'bus') padVibra(0.12 + Math.random() * 0.04, 0.05, 40);
    else if (B.cielo) padVibra(0.08 + Math.random() * 0.12, 0.12 + Math.random() * 0.1, 40);
    const male = B.aTerra || (G.vita > 0 && G.vita < 30);
    if (male && ora >= Pad.cuore) {                                     // battito: tum-tum, più veloce se peggiori
      Pad.cuore = ora + (B.aTerra ? 1100 : 700 + G.vita * 12);
      padVibra(0.45, 0.1, 90, 'colpo'); setTimeout(() => padVibra(0.3, 0.05, 80, 'colpo'), 170);
    }
  }
  if (G.stato !== 'gioco' || G.pausa) Pad.effetti = [];
  const [sx, dx] = intensitaVibrazione();
  if (Pad.hid) inviaDualSense(sx, dx);
  else {
    // senza Chrome: la vibrazione normale del controller, se il browser la offre
    const g = (navigator.getGamepads ? [...navigator.getGamepads()] : []).find(Boolean);
    const att = g && g.vibrationActuator;
    if (att && (sx > 0.02 || dx > 0.02) && ora - (Pad.ultimaVib || 0) > 50) {
      Pad.ultimaVib = ora;
      try { att.playEffect('dual-rumble', { duration: 60, strongMagnitude: sx, weakMagnitude: dx }); } catch (e) { /* non supportata */ }
    }
  }
}

(function avviaPad() {
  window.addEventListener('gamepadconnected', () => { /* lo legge aggiornaPad */ });
  requestAnimationFrame(aggiornaPad);
  // se Chrome ha già il permesso da una volta precedente, mi ricollego da solo
  if (navigator.hid && navigator.hid.getDevices) {
    navigator.hid.getDevices().then(ds => { const d = ds.find(x => x.vendorId === 0x054C); if (d) apriDualSense(d); }).catch(() => {});
    navigator.hid.addEventListener('disconnect', e => { if (e.device === Pad.hid) { Pad.hid = null; parla('Controller PlayStation scollegato.', 1); } });
    navigator.hid.addEventListener('connect', e => { if (e.device.vendorId === 0x054C && !Pad.hid) apriDualSense(e.device); });
  }
})();
