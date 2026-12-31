// Guarda o programa no aparelho para abrir sem internet. Não guarda nem envia dados.
// Ao publicar uma mudança, aumentar a versão aqui e em js/app.js.
const VERSAO = "money-10.0";
const ARQUIVOS = ["./", "index.html", "estilo.css", "manifest.webmanifest", "js/app.js", "js/backup.js", "js/cofre.js", "js/guardar.js", "js/operacoes.js", "js/telas.js", "js/icones.js", "js/contratos.js", "js/contratos_telas.js", "js/anual.js", "js/anual_telas.js", "js/cadastros.js", "js/comecar.js", "js/imposto.js", "js/avisos.js", "js/planilha.js", "js/regras.js", "icones/icone-180.png", "icones/icone-192.png", "icones/icone-512.png"];

self.addEventListener("install", e => e.waitUntil(
  caches.open(VERSAO).then(c => c.addAll(ARQUIVOS.map(a => new Request(a, { cache: "reload" }))))));

self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(nomes => Promise.all(nomes.filter(n => n.startsWith("money-") && n !== VERSAO).map(n => caches.delete(n))))
    .then(() => self.clients.claim())));

// a versão nova só entra quando o dono toca em "atualizar"
self.addEventListener("message", e => { if (e.data === "atualizar") self.skipWaiting(); });

self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(VERSAO).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
