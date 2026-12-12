// Memoria del gioco nel browser: suoni e grafica si scaricano una volta sola e poi si prendono da qui.
// La pagina e il codice invece arrivano sempre da internet, così gli aggiornamenti si vedono subito.
// Ogni file è salvato col suo indirizzo completo, versione compresa (?s=, ?v=): una versione nuova si riscarica da sola.
const MEMORIA = 'velletri-zombie-file-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin || !/\/(suoni|grafica)\//.test(u.pathname)) return;
  e.respondWith(caches.open(MEMORIA).then(async m => {
    const salvato = await m.match(e.request);
    if (salvato) return salvato;
    const nuovo = await fetch(e.request);
    if (nuovo.ok) m.put(e.request, nuovo.clone()).catch(() => { /* memoria piena: pazienza */ });
    return nuovo;
  }));
});
