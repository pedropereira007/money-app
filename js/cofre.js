// Planilha protegida por senha, no mesmo formato do Excel (criptografia "agile": AES-256 e SHA-512).
// A senha nunca é guardada: só o resultado embaralhado dela, com sal.

const GIROS = 100000;
const texto = new TextEncoder();
const utf16 = s => { const b = new Uint8Array(s.length * 2); for (let i = 0; i < s.length; i++) { b[2 * i] = s.charCodeAt(i) & 255; b[2 * i + 1] = s.charCodeAt(i) >> 8; } return b; };
const juntar = (...p) => { const r = new Uint8Array(p.reduce((s, x) => s + x.length, 0)); let i = 0; for (const x of p) { r.set(x, i); i += x.length; } return r; };
const le16 = n => new Uint8Array([n & 255, n >>> 8 & 255]);
const le32 = n => new Uint8Array([n & 255, n >>> 8 & 255, n >>> 16 & 255, n >>> 24 & 255]);
const sorte = n => crypto.getRandomValues(new Uint8Array(n));
const sha = async (...p) => new Uint8Array(await crypto.subtle.digest("SHA-512", juntar(...p)));
const b64 = b => btoa(String.fromCharCode(...b));
const de64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const iguais = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

const BLOCO = {
  entrada: [0xfe, 0xa7, 0xd2, 0x76, 0x3b, 0x4b, 0x9e, 0x79], valor: [0xd7, 0xaa, 0x0f, 0x6d, 0x30, 0x61, 0x34, 0x4e],
  chave: [0x14, 0x6e, 0x0b, 0xe7, 0xab, 0xac, 0xd0, 0xd6], hmacChave: [0x5f, 0xb2, 0xad, 0x01, 0x0c, 0xb9, 0xe1, 0xf6],
  hmacValor: [0xa0, 0x67, 0x7f, 0x02, 0xb2, 0x2c, 0x84, 0x33],
};

const importarChave = (k, uso) => crypto.subtle.importKey("raw", k, "AES-CBC", false, [uso]);
// o navegador sempre acrescenta um bloco de enchimento; aqui os tamanhos já são múltiplos de 16
async function cifrar(k, iv, dados) {
  const cheio = dados.length % 16 ? juntar(dados, new Uint8Array(16 - dados.length % 16)) : dados;
  return new Uint8Array(await crypto.subtle.encrypt({ name: "AES-CBC", iv }, await importarChave(k, "encrypt"), cheio)).slice(0, cheio.length);
}
async function decifrar(k, iv, dados) {
  const fim = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-CBC", iv: dados.slice(-16) }, await importarChave(k, "encrypt"), new Uint8Array(16).fill(16))).slice(0, 16);
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-CBC", iv }, await importarChave(k, "decrypt"), juntar(dados, fim)));
}

async function embaralharSenha(senha, sal, giros) {
  let h = await sha(sal, utf16(senha));
  const b = new Uint8Array(68);
  for (let i = 0; i < giros; i++) { b.set(le32(i)); b.set(h, 4); h = new Uint8Array(await crypto.subtle.digest("SHA-512", b)); }
  return h;
}
const derivar = async (h, bloco, bits = 256) => (await sha(h, new Uint8Array(bloco))).slice(0, bits / 8);

/** O que fica guardado no aparelho para proteger os próximos backups. */
export async function prepararSenha(senha) {
  const sal = sorte(16);
  return { sal: b64(sal), chave: b64(await embaralharSenha(senha, sal, GIROS)) };
}
export const senhaConfere = async (senha, guardada) => iguais(await embaralharSenha(senha, de64(guardada.sal), GIROS), de64(guardada.chave));

export const temSenha = bytes => bytes.length > 512 && iguais(bytes.slice(0, 4), new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]));

/** Protege uma planilha (.xlsx). letra = primeira letra do lembrete, que fica legível no arquivo. */
export async function proteger(planilha, guardada, letra = "") {
  const sal = de64(guardada.sal), h = de64(guardada.chave);
  const chave = sorte(32), salDados = sorte(16), entrada = sorte(16);

  const partes = [le32(planilha.length), le32(0)];
  for (let i = 0, n = 0; i < planilha.length; i += 4096, n++) {
    partes.push(await cifrar(chave, (await sha(salDados, le32(n))).slice(0, 16), planilha.slice(i, i + 4096)));
  }
  const pacote = juntar(...partes);

  const chaveHmac = sorte(64);
  const hmac = new Uint8Array(await crypto.subtle.sign("HMAC", await crypto.subtle.importKey("raw", chaveHmac, { name: "HMAC", hash: "SHA-512" }, false, ["sign"]), pacote));
  const ivDe = async bloco => (await sha(salDados, new Uint8Array(bloco))).slice(0, 16);

  const comum = 'saltSize="16" blockSize="16" keyBits="256" hashSize="64" cipherAlgorithm="AES" cipherChaining="ChainingModeCBC" hashAlgorithm="SHA512"';
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<encryption xmlns="http://schemas.microsoft.com/office/2006/encryption" xmlns:p="http://schemas.microsoft.com/office/2006/keyEncryptor/password">` +
    `<keyData ${comum} saltValue="${b64(salDados)}"/>` +
    `<dataIntegrity encryptedHmacKey="${b64(await cifrar(chave, await ivDe(BLOCO.hmacChave), chaveHmac))}" encryptedHmacValue="${b64(await cifrar(chave, await ivDe(BLOCO.hmacValor), hmac))}"/>` +
    `<keyEncryptors><keyEncryptor uri="http://schemas.microsoft.com/office/2006/keyEncryptor/password"><p:encryptedKey spinCount="${GIROS}" ${comum} saltValue="${guardada.sal}" ` +
    `encryptedVerifierHashInput="${b64(await cifrar(await derivar(h, BLOCO.entrada), sal, entrada))}" ` +
    `encryptedVerifierHashValue="${b64(await cifrar(await derivar(h, BLOCO.valor), sal, await sha(entrada)))}" ` +
    `encryptedKeyValue="${b64(await cifrar(await derivar(h, BLOCO.chave), sal, chave))}"/></keyEncryptor></keyEncryptors></encryption>`;

  // partes fixas que o Excel espera encontrar no arquivo
  const nome = s => { const u = utf16(s); return juntar(le32(u.length), u, new Uint8Array((4 - u.length % 4) % 4)); };
  const um = juntar(le16(1), le16(0)), tresVersoes = juntar(um, um, um);
  const mapa = juntar(le32(1), le32(0), nome("EncryptedPackage"), nome("StrongEncryptionDataSpace"));

  return montarPasta([
    ["\x06DataSpaces/Version", juntar(nome("Microsoft.Container.DataSpaces"), tresVersoes)],
    ["\x06DataSpaces/DataSpaceMap", juntar(le32(8), le32(1), le32(mapa.length + 4), mapa)],
    ["\x06DataSpaces/DataSpaceInfo/StrongEncryptionDataSpace", juntar(le32(8), le32(1), nome("StrongEncryptionTransform"))],
    ["\x06DataSpaces/TransformInfo/StrongEncryptionTransform/\x06Primary", juntar(le32(88), le32(1), nome("{FF9A3F03-56EF-4613-BDD5-5A41C1D07246}"),
      nome("Microsoft.Container.EncryptionTransform"), tresVersoes, le32(0), le32(0), le32(0), le32(4))],
    ["EncryptionInfo", juntar(le16(4), le16(4), le32(0x40), texto.encode(xml))],
    ["EncryptedPackage", pacote],
    ["MoneyLembrete", texto.encode(letra)],
  ]);
}

/** Primeira letra do lembrete guardada no arquivo (ou vazio). */
export const letraDoArquivo = bytes => new TextDecoder().decode(abrirPasta(bytes).get("MoneyLembrete") || new Uint8Array());

/** Devolve a planilha aberta, ou avisa que a senha não confere. */
export async function abrir(bytes, senha) {
  const pasta = abrirPasta(bytes), info = pasta.get("EncryptionInfo"), pacote = pasta.get("EncryptedPackage");
  if (!info || !pacote || info[0] !== 4 || info[2] !== 4) throw new Error("Este arquivo usa uma proteção que o app não abre.");
  const xml = new TextDecoder().decode(info.slice(8));
  const marca = nome => xml.match(new RegExp(`<(?:p:)?${nome} [^>]*>`))[0];
  const valor = (m, a) => m.match(new RegExp(`${a}="([^"]*)"`))[1];
  const dados = marca("keyData"), dono = marca("encryptedKey");
  if (valor(dados, "hashAlgorithm") !== "SHA512" || valor(dono, "hashAlgorithm") !== "SHA512") throw new Error("Este arquivo usa uma proteção que o app não abre.");
  const sal = de64(valor(dono, "saltValue")), bits = Number(valor(dono, "keyBits"));
  const h = await embaralharSenha(senha, sal, Number(valor(dono, "spinCount")));
  const ler = async (bloco, campo) => decifrar(await derivar(h, bloco, bits), sal, de64(valor(dono, campo)));
  const entrada = await ler(BLOCO.entrada, "encryptedVerifierHashInput");
  const esperado = (await ler(BLOCO.valor, "encryptedVerifierHashValue")).slice(0, 64);
  if (!iguais(await sha(entrada), esperado)) throw new Error("Senha errada.");
  const chave = (await ler(BLOCO.chave, "encryptedKeyValue")).slice(0, Number(valor(dados, "keyBits")) / 8);

  const salDados = de64(valor(dados, "saltValue"));
  const tamanho = new DataView(pacote.buffer, pacote.byteOffset).getUint32(0, true);
  const partes = [];
  for (let i = 8, n = 0; i < pacote.length; i += 4096, n++) {
    partes.push(await decifrar(chave, (await sha(salDados, le32(n))).slice(0, 16), pacote.slice(i, i + 4096)));
  }
  return juntar(...partes).slice(0, tamanho);
}

// ---------------------------------------------------------------- a "pasta" interna do arquivo (formato composto da Microsoft)
const FIM = 0xfffffffe, LIVRE = 0xffffffff;

function montarPasta(arquivos) {
  const raiz = { nome: "Root Entry", tipo: 5, filhos: [] };
  const entradas = [raiz];
  for (const [caminho, dados] of arquivos) {
    const nomes = caminho.split("/");
    let pai = raiz;
    nomes.forEach((nome, i) => {
      let e = pai.filhos.find(f => f.nome === nome);
      if (!e) {
        e = i === nomes.length - 1 ? { nome, tipo: 2, dados, filhos: [] } : { nome, tipo: 1, filhos: [] };
        pai.filhos.push(e);
        entradas.push(e);
      }
      pai = e;
    });
  }
  entradas.forEach((e, i) => { e.n = i; e.esq = e.dir = e.filho = LIVRE; e.inicio = 0; e.tam = e.dados?.length || 0; });
  // irmãos em ordem: nome mais curto primeiro, depois alfabética
  const ordem = (a, b) => a.nome.length - b.nome.length || (a.nome.toUpperCase() < b.nome.toUpperCase() ? -1 : 1);
  const arvore = l => {
    if (!l.length) return LIVRE;
    const m = l.length >> 1;
    l[m].esq = arvore(l.slice(0, m));
    l[m].dir = arvore(l.slice(m + 1));
    return l[m].n;
  };
  entradas.forEach(e => { e.filho = arvore([...e.filhos].sort(ordem)); });

  const setores = [], fat = [];
  const gravar = dados => {
    if (!dados.length) return FIM;
    const primeiro = setores.length, n = Math.ceil(dados.length / 512);
    for (let i = 0; i < n; i++) {
      const s = new Uint8Array(512);
      s.set(dados.subarray(i * 512, i * 512 + 512));
      setores.push(s);
      fat.push(i === n - 1 ? FIM : primeiro + i + 1);
    }
    return primeiro;
  };
  const tabela = (lista, porSetor) => {
    const b = new Uint8Array(Math.ceil(lista.length / porSetor) * porSetor * 4).fill(255);
    lista.forEach((v, i) => b.set(le32(v), i * 4));
    return b;
  };

  const miudos = [], miniFat = [];
  for (const e of entradas.filter(e => e.tipo === 2)) {
    if (e.tam >= 4096) { e.inicio = gravar(e.dados); continue; }
    if (!e.tam) { e.inicio = FIM; continue; }
    const primeiro = miniFat.length, n = Math.ceil(e.tam / 64);
    for (let i = 0; i < n; i++) {
      const s = new Uint8Array(64);
      s.set(e.dados.subarray(i * 64, i * 64 + 64));
      miudos.push(s);
      miniFat.push(i === n - 1 ? FIM : primeiro + i + 1);
    }
    e.inicio = primeiro;
  }
  const miniFluxo = juntar(...miudos);
  raiz.tam = miniFluxo.length;
  raiz.inicio = gravar(miniFluxo);
  const inicioMiniFat = gravar(tabela(miniFat, 128)), setoresMiniFat = Math.ceil(miniFat.length / 128);

  const diretorio = new Uint8Array(Math.ceil(entradas.length / 4) * 512);
  for (let i = 0; i < diretorio.length / 128; i++) {
    const b = diretorio.subarray(i * 128, i * 128 + 128), e = entradas[i];
    b.fill(255, 68, 80);
    if (!e) continue;
    b.set(utf16(e.nome));
    b.set(le16((e.nome.length + 1) * 2), 64);
    b[66] = e.tipo;
    b[67] = 1;
    b.set(le32(e.esq), 68); b.set(le32(e.dir), 72); b.set(le32(e.filho), 76);
    b.set(le32(e.inicio), 116); b.set(le32(e.tam), 120);
  }
  const inicioDiretorio = gravar(diretorio);

  // setores da própria tabela (FAT) e, em arquivo grande, da lista deles (DIFAT)
  let nFat = 0, nDifat = 0;
  for (;;) {
    const f = Math.ceil((setores.length + nFat + nDifat) / 128), d = f > 109 ? Math.ceil((f - 109) / 127) : 0;
    if (f === nFat && d === nDifat) break;
    nFat = f; nDifat = d;
  }
  const inicioFat = setores.length, inicioDifat = inicioFat + nFat;
  const lista = Array.from({ length: nFat }, (_, i) => inicioFat + i);
  const tabelaFat = tabela([...fat, ...Array(nFat).fill(0xfffffffd), ...Array(nDifat).fill(0xfffffffc)], 128);
  for (let i = 0; i < nFat; i++) setores.push(tabelaFat.slice(i * 512, i * 512 + 512));
  for (let i = 0; i < nDifat; i++) {
    const parte = lista.slice(109 + i * 127, 109 + (i + 1) * 127);
    setores.push(tabela([...parte, ...Array(127 - parte.length).fill(LIVRE), i === nDifat - 1 ? FIM : inicioDifat + i + 1], 128));
  }

  const c = new Uint8Array(512);
  c.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  c.set(le16(0x3e), 24); c.set(le16(3), 26); c.set(le16(0xfffe), 28); c.set(le16(9), 30); c.set(le16(6), 32);
  c.set(le32(nFat), 44); c.set(le32(inicioDiretorio), 48); c.set(le32(4096), 56);
  c.set(le32(setoresMiniFat ? inicioMiniFat : FIM), 60); c.set(le32(setoresMiniFat), 64);
  c.set(le32(nDifat ? inicioDifat : FIM), 68); c.set(le32(nDifat), 72);
  c.fill(255, 76);
  lista.slice(0, 109).forEach((v, i) => c.set(le32(v), 76 + i * 4));
  return juntar(c, ...setores);
}

/** Lê os arquivos da raiz da pasta interna. */
function abrirPasta(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u32 = i => v.getUint32(i, true);
  const tam = 1 << v.getUint16(30, true), setor = n => bytes.subarray((n + 1) * tam, (n + 2) * tam);
  const numeros = b => Array.from({ length: b.length / 4 }, (_, i) => new DataView(b.buffer, b.byteOffset).getUint32(i * 4, true));
  const ondeFat = Array.from({ length: 109 }, (_, i) => u32(76 + i * 4));
  for (let d = u32(68), k = u32(72); k > 0 && d < FIM; k--) {
    const l = numeros(setor(d));
    d = l.pop();
    ondeFat.push(...l);
  }
  const fat = ondeFat.slice(0, u32(44)).flatMap(n => numeros(setor(n)));
  const cadeia = (inicio, tabela, pegar) => {
    const partes = [];
    for (let n = inicio; n < FIM; n = tabela[n]) {
      if (partes.length > tabela.length) throw new Error("Arquivo danificado.");
      partes.push(pegar(n));
    }
    return juntar(...partes);
  };
  const diretorio = cadeia(u32(48), fat, setor);
  const d = new DataView(diretorio.buffer);
  const entrada = i => ({
    nome: String.fromCharCode(...Array.from({ length: Math.max(0, d.getUint16(i * 128 + 64, true) / 2 - 1) }, (_, k) => d.getUint16(i * 128 + k * 2, true))),
    tipo: diretorio[i * 128 + 66], esq: d.getUint32(i * 128 + 68, true), dir: d.getUint32(i * 128 + 72, true), filho: d.getUint32(i * 128 + 76, true),
    inicio: d.getUint32(i * 128 + 116, true), tam: d.getUint32(i * 128 + 120, true),
  });
  const raiz = entrada(0), miniFluxo = cadeia(raiz.inicio, fat, setor), miniFat = numeros(cadeia(u32(60), fat, setor));
  const achados = new Map(), fila = [raiz.filho], vistos = new Set();
  while (fila.length) {
    const i = fila.pop();
    if (i === LIVRE || vistos.has(i) || i * 128 >= diretorio.length) continue;
    vistos.add(i);
    const e = entrada(i);
    fila.push(e.esq, e.dir);
    if (e.tipo !== 2) continue;
    const dados = e.tam >= 4096 ? cadeia(e.inicio, fat, setor) : cadeia(e.tam ? e.inicio : FIM, miniFat, n => miniFluxo.subarray(n * 64, n * 64 + 64));
    achados.set(e.nome, dados.slice(0, e.tam));
  }
  return achados;
}
