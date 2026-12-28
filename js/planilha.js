// Lê o arquivo .xlsx dentro do próprio aparelho, sem biblioteca de fora e sem enviar nada.

async function abrirZip(buffer) {
  const bytes = new Uint8Array(buffer);
  const v = new DataView(buffer);
  let fim = bytes.length - 22;
  while (fim >= 0 && v.getUint32(fim, true) !== 0x06054b50) fim--;
  if (fim < 0) throw new Error("Este arquivo não é uma planilha do Excel (.xlsx).");
  const total = v.getUint16(fim + 10, true);
  let p = v.getUint32(fim + 16, true);
  const nomes = new TextDecoder();
  const itens = {};
  for (let i = 0; i < total; i++) {
    const metodo = v.getUint16(p + 10, true);
    const tamanho = v.getUint32(p + 20, true);
    const n = v.getUint16(p + 28, true), extra = v.getUint16(p + 30, true), com = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const nome = nomes.decode(bytes.subarray(p + 46, p + 46 + n));
    const inicio = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    itens[nome] = { metodo, dados: bytes.subarray(inicio, inicio + tamanho) };
    p += 46 + n + extra + com;
  }
  return async nome => {
    const item = itens[nome];
    if (!item) return null;
    if (item.metodo === 0) return nomes.decode(item.dados);
    const fluxo = new Blob([item.dados]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Response(fluxo).text();
  };
}

function decodificar(t) {
  return t.replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos);/g, (_, e) => {
    if (e[0] === "#") return String.fromCodePoint(e[1] === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
    return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[e];
  });
}

// junta os pedaços <t> de um texto (o Excel divide quando há formatação)
const textoDe = xml => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => decodificar(m[1])).join("");
const atributo = (tag, nome) => (tag.match(new RegExp(`\\s${nome}="([^"]*)"`)) || [])[1];

/** Devolve { nomeDaAba: [[célula, célula, ...], ...] } */
export async function lerPlanilha(buffer) {
  const ler = await abrirZip(buffer);
  const livro = await ler("xl/workbook.xml");
  if (!livro) throw new Error("Este arquivo não é uma planilha do Excel (.xlsx).");
  const ligacoes = {};
  for (const [tag] of (await ler("xl/_rels/workbook.xml.rels")).matchAll(/<Relationship\s[^>]*>/g)) {
    const alvo = atributo(tag, "Target");
    ligacoes[atributo(tag, "Id")] = alvo.startsWith("/") ? alvo.slice(1) : "xl/" + alvo;
  }
  const comuns = [...((await ler("xl/sharedStrings.xml")) || "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => textoDe(m[1]));
  const abas = {};
  for (const [tag] of livro.matchAll(/<sheet\s[^>]*>/g)) {
    const xml = await ler(ligacoes[atributo(tag, "r:id")]);
    const linhas = [];
    for (const [, corpo] of xml.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)) {
      const linha = [];
      for (const m of corpo.matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = " " + m[1], dentro = m[2] || "";
        let coluna = 0;
        for (const letra of atributo(attrs, "r").replace(/\d/g, "")) coluna = coluna * 26 + letra.charCodeAt(0) - 64;
        const tipo = atributo(attrs, "t");
        const bruto = (dentro.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
        let valor = null;
        if (tipo === "inlineStr") valor = textoDe(dentro);
        else if (bruto === undefined) valor = null;
        else if (tipo === "s") valor = comuns[Number(bruto)];
        else if (tipo === "b") valor = bruto === "1";
        else if (tipo === "str" || tipo === "e" || tipo === "d") valor = decodificar(bruto);
        else valor = Number(bruto);
        linha[coluna - 1] = valor;
      }
      linhas.push(linha);
    }
    abas[decodificar(atributo(tag, "name"))] = linhas;
  }
  return abas;
}
