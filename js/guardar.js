// Tudo fica só neste aparelho (IndexedDB). Nada vai para a internet.

const abrir = () => new Promise((ok, erro) => {
  const p = indexedDB.open("money", 1);
  p.onupgradeneeded = () => p.result.createObjectStore("tudo");
  p.onsuccess = () => ok(p.result);
  p.onerror = () => erro(p.error);
});

async function fazer(modo, acao) {
  const banco = await abrir();
  return new Promise((ok, erro) => {
    const t = banco.transaction("tudo", modo);
    const p = acao(t.objectStore("tudo"));
    t.oncomplete = () => { banco.close(); ok(p.result); };
    t.onerror = () => { banco.close(); erro(t.error); };
  });
}

export const ler = chave => fazer("readonly", s => s.get(chave));
export const gravar = (chave, valor) => fazer("readwrite", s => s.put(valor, chave));

// ---- código de entrada: só guardamos o resultado embaralhado (PBKDF2 com sal)
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");

export async function embaralhar(texto, sal = hex(crypto.getRandomValues(new Uint8Array(16)))) {
  const chave = await crypto.subtle.importKey("raw", new TextEncoder().encode(texto), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: new TextEncoder().encode(sal), iterations: 200000, hash: "SHA-256" }, chave, 256);
  return { sal, valor: hex(bits) };
}
export const confere = async (texto, guardado) => (await embaralhar(texto, guardado.sal)).valor === guardado.valor;
