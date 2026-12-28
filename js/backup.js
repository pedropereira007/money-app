// Monta o backup em Excel no próprio aparelho. Primeiro as abas de leitura, depois a base completa,
// no mesmo formato do programa do computador (é dela que o app restaura).
import * as r from "./regras.js";

const xml = t => String(t).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")
  .replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const serial = data => (Date.parse(data + "T00:00:00Z") - Date.UTC(1899, 11, 30)) / 86400000;
const letra = n => n < 26 ? String.fromCharCode(65 + n) : letra(Math.floor(n / 26) - 1) + letra(n % 26);

// uma célula é: texto, número, {v: número} (dinheiro), {d: data} ou vazio
function celula(valor, ref, estilo = "") {
  if (valor === null || valor === undefined || valor === "") return "";
  if (typeof valor === "object") {
    if ("n" in valor) return `<c r="${ref}" s="3" t="inlineStr"><is><t xml:space="preserve">${xml(valor.n)}</t></is></c>`;
    if ("d" in valor) return valor.d ? `<c r="${ref}" s="2"><v>${serial(valor.d)}</v></c>` : "";
    return `<c r="${ref}" s="1"><v>${valor.v}</v></c>`;
  }
  if (typeof valor === "number") return `<c r="${ref}"><v>${valor}</v></c>`;
  return `<c r="${ref}"${estilo} t="inlineStr"><is><t xml:space="preserve">${xml(valor)}</t></is></c>`;
}

const folha = linhas => `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<cols><col min="1" max="16" width="18" customWidth="1"/></cols><sheetData>${linhas.map((linha, i) =>
  `<row r="${i + 1}">${linha.map((v, k) => celula(v, letra(k) + (i + 1), i === 0 ? ' s="3"' : "")).join("")}</row>`).join("")}</sheetData></worksheet>`;

const ESTILOS = `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFD9D9D9"/></patternFill></fill></fills>
<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>
<cellXfs count="4"><xf/><xf numFmtId="4" applyNumberFormat="1"/><xf numFmtId="164" applyNumberFormat="1"/>
<xf fontId="1" fillId="2" applyFont="1" applyFill="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

// ---- abas de leitura
function abasDeLeitura(t, hoje) {
  const mes = r.mesDe(hoje), s = r.resumo(t, mes);
  const resumo = [["Resumo", "Valor"], ["Retrato do dia", { d: hoje }],
    ...r.contas(t).map(c => [`Saldo ${c}`, { v: r.saldo(t, c) }]),
    ["Saldo total", { v: s.saldo }], ["A receber no mês", { v: s.receber }],
    ["A pagar no mês", { v: -s.pagar }], ["Previsto no mês", { v: s.previsto }]];
  const movimentos = r.contas(t).flatMap(c => r.movimentos(t, c).map(m => ({ ...m, conta: c })))
    .sort((a, b) => (a.data || "").localeCompare(b.data || ""));
  const cartao = [...t["Cartão Compras"]].sort((a, b) => a["Fatura"].localeCompare(b["Fatura"]) || (a["Data"] || "").localeCompare(b["Data"] || ""));
  return [
    ["Resumo", resumo],
    ["Movimentação", [["Data", "Conta", "Categoria", "Descrição", "Valor"],
      ...movimentos.map(m => [{ d: m.data }, m.conta, m.categoria, m.descricao, { v: m.valor }])]],
    ["Cartão", [["Fatura", "Cartão", "Data", "Categoria", "Descrição", "Parcela", "Valor"],
      ...cartao.map(c => [c["Fatura"], c["Cartão"], { d: c["Data"] }, c["Categoria"], c["Descrição"],
        c["Parcelas"] > 1 ? `${c["Parcela"]}/${c["Parcelas"]}` : "", { v: -c["Valor"] }])]],
  ];
}

// ---- base completa
function abasDaBase(t) {
  return Object.entries(r.ABAS).map(([nome, colunas]) => [nome, [
    colunas.map(c => c[0]),
    ...t[nome].map(registro => colunas.map(([coluna, tipo]) => {
      const v = registro[coluna];
      if (tipo === "sim") return v ? "Sim" : "Não";
      if (v === null || v === "" || v === undefined) return "";
      if (tipo === "data") return { d: v };
      if (tipo === "val") return { v };
      return v;
    })),
  ]]);
}

// ---- o arquivo .xlsx é um zip
const TABELA = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc32 = b => (b.reduce((c, x) => TABELA[(c ^ x) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;
const bytes = (...pares) => {
  const b = new Uint8Array(pares.reduce((s, p) => s + p[0], 0)), v = new DataView(b.buffer);
  let i = 0;
  for (const [tam, valor] of pares) { tam === 2 ? v.setUint16(i, valor, true) : v.setUint32(i, valor, true); i += tam; }
  return b;
};

async function zipar(arquivos) {
  const partes = [], indice = [];
  let posicao = 0;
  for (const [nome, texto] of arquivos) {
    const cru = new TextEncoder().encode(texto), n = new TextEncoder().encode(nome);
    const menor = new Uint8Array(await new Response(new Blob([cru]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
    const comum = [[2, 20], [2, 0x0800], [2, 8], [2, 0], [2, 0x21], [4, crc32(cru)], [4, menor.length], [4, cru.length], [2, n.length], [2, 0]];
    const local = bytes([4, 0x04034b50], ...comum);
    indice.push(bytes([4, 0x02014b50], [2, 20], ...comum, [2, 0], [2, 0], [2, 0], [4, 0], [4, posicao]), n);
    partes.push(local, n, menor);
    posicao += local.length + n.length + menor.length;
  }
  const tamanho = indice.reduce((s, p) => s + p.length, 0);
  const fim = bytes([4, 0x06054b50], [2, 0], [2, 0], [2, arquivos.length], [2, arquivos.length], [4, tamanho], [4, posicao], [2, 0]);
  return new Blob([...partes, ...indice, fim], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export const montarBackup = (t, hoje) => montarPlanilha([...abasDeLeitura(t, hoje), ...abasDaBase(t)], `Backup Money ${hoje}.xlsx`);

export async function montarPlanilha(abas, nomeDoArquivo) {
  const tipo = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const relacoes = lista => `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${lista}</Relationships>`;
  const blob = await zipar([
    ["[Content_Types].xml", `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="${tipo}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${tipo}.styles+xml"/>
${abas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${tipo}.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", relacoes(`<Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/>`)],
    ["xl/workbook.xml", `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>
${abas.map(([nome], i) => `<sheet name="${xml(nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", relacoes(abas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("") +
      `<Relationship Id="rId${abas.length + 1}" Type="${rel}/styles" Target="styles.xml"/>`)],
    ["xl/styles.xml", ESTILOS],
    ...abas.map(([, linhas], i) => [`xl/worksheets/sheet${i + 1}.xml`, folha(linhas)]),
  ]);
  return new File([blob], nomeDoArquivo, { type: blob.type });
}
