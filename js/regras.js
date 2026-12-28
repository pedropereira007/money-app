// As regras de dinheiro, iguais às do banco.py do computador.
// Datas são textos "aaaa-mm-dd"; meses são "aaaa-mm".

const cols = t => t.split("|").map(p => { const [nome, tipo] = p.split(":"); return [nome, tipo || "texto"]; });

export const ABAS = {
  "Lançamentos": cols("ID:num|Mês:mês|Data:data|Tipo|Categoria|Descrição|Orçado:val|Confirmado:sim|Realizado:val|Data pagamento:data|Conta|Forma|Contrato:num|Parcela:num|Parte|Fixo:sim"),
  "Cartão Compras": cols("ID:num|Fatura:mês|Cartão|Data:data|Categoria|Descrição|Valor:val|Parcela:num|Parcelas:num|Grupo:num|Fixo:sim"),
  "Cartão Orçamento": cols("Mês:mês|Categoria|Orçado:val"),
  "Faturas": cols("Fatura:mês|Cartão|Valor pago:val|Data pagamento:data|Conta"),
  "Mov Aplicações": cols("ID:num|Data:data|Aplicação|Tipo|Valor:val|Conta|Lançamento:num"),
  "Transferências": cols("ID:num|Data:data|De|Para|Valor:val|Descrição"),
  "Reembolsos": cols("ID:num|Mês:mês|Data:data|Descrição|Categoria|Valor:val|Conta|Forma|Data devolução:data|Conta devolução|Lançamento:num"),
  "Ajustes de Saldo": cols("ID:num|Data:data|Conta|Valor:val|Descrição"),
  "Dízimo extra": cols("ID:num|Mês:mês|Valor:val|Descrição"),
  "Saldo dívidas": cols("ID:num|Dívida:num|Mês:mês|Saldo:val|Parcelas restantes:num|Data:data|Amortizado no dia:val"),
  "Etapas contratos": cols("ID:num|Contrato:num|Data:data|Tipo|Valor:val|Descrição|Lançamento:num"),
  "Contratos": cols("ID:num|Nome|Tipo|Capital:val|Taxa (% ao mês):val|Parcelas:num|1ª parcela:data|Conta|Categoria juros|Categoria capital|Recebidas antes|Situação|Anterior:num|Anotações|Emprestado em:data"),
  "Dívidas": cols("ID:num|Nome|Categoria|Categoria extra|Taxa (% ao mês):val|Situação|Anotações"),
  "Limites": cols("Grupo|Limite:val"),
  "Ajustes": cols("Ajuste|Valor"),
  "Contas": cols("Conta|Saldo base:val"),
  "Cartões": cols("Cartão|Vencimento (dia):num|Fechamento (dia):num"),
  "Aplicações": cols("Aplicação|Saldo inicial:val|Classe"),
  "Categorias": cols("Grupo|Categoria|Tipo|Fixo:sim"),
};

export const centavos = v => (Math.round((v + Number.EPSILON * Math.sign(v)) * 100) || 0) / 100;
export const semAcento = t => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
const soma = (lista, f) => centavos(lista.reduce((s, x) => s + f(x), 0));

export const mesDe = data => data.slice(0, 7);
export function mesMais(mes, n) {
  const [a, m] = mes.split("-").map(Number);
  const t = a * 12 + m - 1 + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}
export function diaNoMes(mes, dia) {
  const [a, m] = mes.split("-").map(Number);
  return `${mes}-${String(Math.min(dia, new Date(a, m, 0).getDate())).padStart(2, "0")}`;
}

// ---- da planilha para os dados
const doSerial = n => new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000).toISOString().slice(0, 10);

function converter(valor, tipo) {
  if (typeof valor === "string") valor = valor.trim();
  if (tipo === "sim") return valor === true || semAcento(valor) === "sim";
  if (valor === null || valor === undefined || valor === "") return tipo === "texto" ? "" : null;
  if (tipo === "texto") return String(valor);
  if (tipo === "num" || tipo === "val") {
    let t = String(valor).replace("R$", "").replace("−", "-").replace(/\s/g, "");
    if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
    const n = typeof valor === "number" ? valor : Number(t);
    if (!Number.isFinite(n)) throw new Error(`número inválido: ${valor}`);
    return n;
  }
  if (tipo === "data") {
    if (typeof valor === "number") return doSerial(valor);
    const br = valor.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (br) return `${br[3]}-${br[2].padStart(2, "0")}-${br[1].padStart(2, "0")}`;
    if (/^\d{4}-\d{2}-\d{2}/.test(valor)) return valor.slice(0, 10);
    throw new Error(`data inválida: ${valor}`);
  }
  if (typeof valor === "number") return doSerial(valor).slice(0, 7);
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(valor)) return valor;
  throw new Error(`mês inválido: ${valor}`);
}

/** Recebe as abas lidas e devolve as tabelas, ou explica o que está errado. */
export function montarDados(abas) {
  for (const obrigatoria of ["Lançamentos", "Contas", "Categorias", "Cartões", "Cartão Compras"])
    if (!abas[obrigatoria]) throw new Error(`Falta a aba "${obrigatoria}". Este arquivo é o banco do Controle Financeiro?`);
  const t = {};
  for (const [nome, colunas] of Object.entries(ABAS)) {
    const [cabecalho = [], ...linhas] = abas[nome] || [];
    const onde = colunas.map(([coluna]) => cabecalho.findIndex(c => String(c).trim() === coluna));
    t[nome] = [];
    linhas.forEach((linha, i) => {
      if (!linha.some(c => c !== null && c !== undefined && c !== "")) return;
      const registro = {};
      colunas.forEach(([coluna, tipo], k) => {
        try {
          const v = converter(onde[k] < 0 ? null : linha[onde[k]], tipo);
          registro[coluna] = tipo === "val" && v !== null && coluna !== "Taxa (% ao mês)" ? centavos(v) : v;
        } catch (e) {
          throw new Error(`Aba "${nome}", linha ${i + 2}, coluna "${coluna}": ${e.message}`);
        }
      });
      t[nome].push(registro);
    });
  }
  return t;
}

// ---- contas
export const contas = t => t["Contas"].map(r => r["Conta"]);

export function movimentos(t, conta) {
  const alvo = semAcento(conta), saida = [];
  const somar = (nome, data, valor, descricao, origem, categoria = "") => {
    if (semAcento(nome) === alvo && valor) saida.push({ data, valor: centavos(valor), descricao, origem, categoria });
  };
  const pelo = new Set();
  for (const r of t["Lançamentos"]) if (r["Confirmado"]) {
    pelo.add(r["ID"]);
    somar(r["Conta"], r["Data pagamento"] || r["Data"], (r["Tipo"] === "Entrada" ? 1 : -1) * (r["Realizado"] || 0), r["Descrição"] || r["Categoria"], ["Lançamentos", r["ID"]], r["Categoria"]);
  }
  for (const r of t["Faturas"]) somar(r["Conta"], r["Data pagamento"], -(r["Valor pago"] || 0), `Fatura ${r["Cartão"]} ${r["Fatura"]}`, ["Faturas"]);
  for (const r of t["Mov Aplicações"]) {
    if (r["Tipo"] === "Rendimento" || pelo.has(r["Lançamento"])) continue;
    somar(r["Conta"], r["Data"], (r["Tipo"] === "Resgate" ? 1 : -1) * r["Valor"], `${r["Tipo"]} ${r["Aplicação"]}`, ["Mov Aplicações", r["ID"]]);
  }
  for (const r of t["Transferências"]) {
    somar(r["De"], r["Data"], -r["Valor"], r["Descrição"] || `Transferência para ${r["Para"]}`, ["Transferências", r["ID"]]);
    somar(r["Para"], r["Data"], r["Valor"], r["Descrição"] || `Transferência de ${r["De"]}`, ["Transferências", r["ID"]]);
  }
  for (const r of t["Reembolsos"]) {
    somar(r["Conta"], r["Data"], -r["Valor"], r["Descrição"], ["Reembolsos", r["ID"]]);
    if (r["Data devolução"]) somar(r["Conta devolução"], r["Data devolução"], r["Valor"], `Reembolso: ${r["Descrição"]}`, ["Reembolsos", r["ID"]]);
  }
  for (const r of t["Ajustes de Saldo"]) somar(r["Conta"], r["Data"], r["Valor"], r["Descrição"] || "Ajuste de saldo", ["Ajustes de Saldo", r["ID"]]);
  return saida.sort((a, b) => (a.data || "").localeCompare(b.data || ""));
}

export function saldo(t, conta, ate) {
  const base = t["Contas"].find(r => r["Conta"] === conta)["Saldo base"] || 0;
  return centavos(base + soma(movimentos(t, conta).filter(m => !ate || (m.data || "") <= ate), m => m.valor));
}
export const saldoTotal = (t, ate) => soma(contas(t), c => saldo(t, c, ate));

// ---- cartões
export const compras = (t, mes) => t["Cartão Compras"].filter(r => r["Fatura"] === mes);

export function faturasDoMes(t, mes) {
  const nomes = new Map();
  for (const r of compras(t, mes)) if (!nomes.has(semAcento(r["Cartão"]))) nomes.set(semAcento(r["Cartão"]), r["Cartão"]);
  return [...nomes.values()];
}
export const totalFatura = (t, mes, cartao) =>
  soma(compras(t, mes).filter(r => semAcento(r["Cartão"]) === semAcento(cartao)), r => r["Valor"]);
const pagamentos = (t, mes, cartao) => t["Faturas"].filter(r =>
  r["Fatura"] === mes && semAcento(r["Cartão"]) === semAcento(cartao) && r["Valor pago"] !== null);
export const faltaNaFatura = (t, mes, cartao) =>
  Math.max(0, centavos(totalFatura(t, mes, cartao) - soma(pagamentos(t, mes, cartao), r => r["Valor pago"])));
const faturaPaga = (t, mes, cartao) => pagamentos(t, mes, cartao).length > 0 && !faltaNaFatura(t, mes, cartao);
const tudoPago = (t, mes) => {
  const f = faturasDoMes(t, mes);
  return f.length > 0 && f.every(c => faturaPaga(t, mes, c));
};
export const faturasEmAberto = (t, mes) => soma(faturasDoMes(t, mes), c => faltaNaFatura(t, mes, c));

export function orcamento(t, mes) {
  const linhas = new Map();
  const linha = categoria => {
    const k = semAcento(categoria);
    if (!linhas.has(k)) linhas.set(k, { categoria, orcado: 0, realizado: 0 });
    return linhas.get(k);
  };
  for (const r of t["Cartão Orçamento"]) if (r["Mês"] === mes) { const l = linha(r["Categoria"]); l.orcado = centavos(l.orcado + (r["Orçado"] || 0)); }
  for (const r of compras(t, mes)) { const l = linha(r["Categoria"]); l.realizado = centavos(l.realizado + r["Valor"]); }
  return [...linhas.values()].map(l => ({ ...l, saldo: centavos(l.orcado - l.realizado) }));
}
export const reservaCartao = (t, mes) => tudoPago(t, mes) ? 0 : soma(orcamento(t, mes), l => Math.max(0, l.saldo));
export const cartaoPorCategoria = (t, mes) => orcamento(t, mes).map(l =>
  [l.categoria, !tudoPago(t, mes) && l.orcado ? Math.max(l.orcado, l.realizado) : l.realizado]);

// ---- resumo do mês
export const emprestimo = r => r["Tipo"] === "Saída" && Boolean(r["Contrato"]);

export function resumo(t, mes) {
  const doMes = t["Lançamentos"].filter(r => r["Mês"] === mes);
  const antes = t["Lançamentos"].filter(r => r["Mês"] < mes && !r["Confirmado"]);
  const somar = (linhas, tipo, confirmadas = false) => soma(
    linhas.filter(r => r["Tipo"] === tipo && (confirmadas || !r["Confirmado"]) && !emprestimo(r)),
    r => (confirmadas && r["Confirmado"] ? r["Realizado"] : r["Orçado"]) || 0);
  const receber = somar(doMes, "Entrada");
  const pagar = centavos(somar(doMes, "Saída") + faturasEmAberto(t, mes) + reservaCartao(t, mes));
  const antigas = new Set(t["Cartão Compras"].filter(r => r["Fatura"] < mes).map(r => r["Fatura"]));
  const pendencias = centavos(somar(antes, "Entrada") - somar(antes, "Saída") - soma([...antigas], m => faturasEmAberto(t, m)));
  const cartao = soma(cartaoPorCategoria(t, mes), c => c[1]);
  const atual = saldoTotal(t);
  return {
    saldo: atual, receber, pagar, pendencias,
    previsto: centavos(atual + receber - pagar + pendencias),
    entradas: somar(doMes, "Entrada", true),
    saidas: centavos(somar(doMes, "Saída", true) + cartao),
  };
}

/** Entradas do mês por categoria: o que já entrou e o que ainda falta. */
export function receitasPorCategoria(t, mes) {
  const soma_ = new Map();
  for (const r of t["Lançamentos"]) if (r["Mês"] === mes && r["Tipo"] === "Entrada")
    soma_.set(r["Categoria"], centavos((soma_.get(r["Categoria"]) || 0) + ((r["Confirmado"] ? r["Realizado"] : r["Orçado"]) || 0)));
  return [...soma_].sort((a, b) => b[1] - a[1]);
}

export function despesasPorGrupo(t, mes) {
  const grupoDe = categoria => (t["Categorias"].find(r => semAcento(r["Categoria"]) === semAcento(categoria)) || {})["Grupo"] || "";
  const itens = t["Lançamentos"]
    .filter(r => r["Mês"] === mes && r["Tipo"] === "Saída" && !emprestimo(r))
    .map(r => [r["Categoria"], (r["Confirmado"] ? r["Realizado"] : r["Orçado"]) || 0])
    .concat(cartaoPorCategoria(t, mes));
  const grupos = new Map();
  for (const [categoria, valor] of itens) grupos.set(grupoDe(categoria), centavos((grupos.get(grupoDe(categoria)) || 0) + valor));
  return [...grupos].sort((a, b) => b[1] - a[1]);
}

/** O que ainda não aconteceu no mês: contas a receber e a pagar e faturas abertas, por data. */
export function proximos(t, mes) {
  const saida = t["Lançamentos"].filter(r => r["Mês"] === mes && !r["Confirmado"] && !emprestimo(r))
    .map(r => ({ data: r["Data"], nome: r["Descrição"] || r["Categoria"], valor: r["Orçado"] || 0, entrada: r["Tipo"] === "Entrada" }));
  for (const cartao of faturasDoMes(t, mes)) {
    const falta = faltaNaFatura(t, mes, cartao);
    const dia = (t["Cartões"].find(r => semAcento(r["Cartão"]) === semAcento(cartao)) || {})["Vencimento (dia)"];
    // a fatura vence no mês seguinte quando o dia do vencimento já vem depois do fechamento
    const fecha = (t["Cartões"].find(r => semAcento(r["Cartão"]) === semAcento(cartao)) || {})["Fechamento (dia)"];
    if (falta) saida.push({ data: dia ? diaNoMes(mesMais(mes, fecha && dia <= fecha ? 1 : 0), dia) : null, nome: `Fatura ${cartao}`, valor: falta, entrada: false });
  }
  return saida.sort((a, b) => (a.data || "9").localeCompare(b.data || "9"));
}

/** O mês mais antigo que ainda tem pendência; senão, o atual. */
export function mesInicial(t, hoje) {
  const meses = [...new Set([...t["Lançamentos"].map(r => r["Mês"]), ...t["Cartão Compras"].map(r => r["Fatura"])])].sort();
  return meses.find(m => t["Lançamentos"].some(r => r["Mês"] === m && !r["Confirmado"]) || faturasEmAberto(t, m) > 0) || mesDe(hoje);
}

/** O mês fechado mais recente (tudo confirmado e faturas pagas), ou "". */
export function ultimoMesFechado(t, hoje) {
  const meses = new Set([...t["Lançamentos"].map(r => r["Mês"]), ...t["Cartão Compras"].map(r => r["Fatura"])]);
  return [...meses].filter(m => m <= mesDe(hoje)).sort().reverse()
    .find(m => !t["Lançamentos"].some(r => r["Mês"] === m && !r["Confirmado"]) && !faturasEmAberto(t, m)) || "";
}
