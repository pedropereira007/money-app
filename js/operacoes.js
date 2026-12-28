// O que muda os dados. Mesmas regras do banco.py do computador.
// Cada função trabalha numa cópia (mudar), e só grava se tudo der certo.
import { semAcento, centavos, mesDe, mesMais, diaNoMes, saldo, movimentos } from "./regras.js";

export const FORMAS = ["Pix", "Boleto", "Débito", "Dinheiro", "Outro"];
const erro = m => { throw new Error(m); };
const novoId = (t, aba) => t[aba].reduce((m, r) => Math.max(m, r["ID"] || 0), 0) + 1;
export const achar = (t, aba, id) => t[aba].find(r => r["ID"] === id) || erro("Esse registro não existe mais.");

export function lerValor(texto) {
  if (typeof texto === "number") return centavos(texto);
  let s = String(texto ?? "").replace("R$", "").replace("−", "-").replace(/\s/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  if (!/^-?(\d+(\.\d*)?|\.\d+)$/.test(s)) erro("Valor inválido.");
  return centavos(Number(s));
}
const positivo = v => { const n = lerValor(v); if (n <= 0) erro("O valor precisa ser maior que zero."); return n; };

// ---- o mês
export function fechamento(t) {
  const r = t["Ajustes"].find(a => semAcento(a["Ajuste"]) === semAcento("Mês fecha no dia") && a["Valor"]);
  const dia = r ? Math.trunc(Number(r["Valor"])) : 0;
  return dia >= 1 && dia <= 20 ? dia : 0;
}
export function janelaDoMes(t, mes) {
  const f = fechamento(t);
  return [diaNoMes(mes, 1), f ? diaNoMes(mesMais(mes, 1), f) : diaNoMes(mes, 31)];
}
/** Em que mês uma data entra. Nos primeiros dias pode ser o anterior (mês ainda aberto). */
export function mesesPossiveis(t, data) {
  const f = fechamento(t), mes = mesDe(data);
  return f && Number(data.slice(8)) <= f ? [mesMais(mes, -1), mes] : [mes];
}
const noMes = (t, data, mes) => {
  const [de, ate] = janelaDoMes(t, mes);
  if (!data || data < de || data > ate) erro("A data não é desse mês.");
  return data;
};

// ---- dízimo (10% das receitas "Rec." + extras), refeito a cada mudança
export const eDizimo = categoria => semAcento(categoria).includes("dizimo");
const linhaDoDizimo = (t, mes) => t["Lançamentos"].find(r => r["Mês"] === mes && r["Parte"] === "Dízimo");
const eReceita = r => r["Tipo"] === "Entrada" && semAcento(r["Categoria"]).startsWith("rec.");

export function dizimo(t, mes) {
  const receitas = t["Lançamentos"].filter(r => r["Mês"] === mes && eReceita(r))
    .reduce((s, r) => s + ((r["Confirmado"] ? r["Realizado"] : r["Orçado"]) || 0), 0);
  const extra = t["Dízimo extra"].filter(r => r["Mês"] === mes).reduce((s, r) => s + (r["Valor"] || 0), 0);
  return Math.max(0, centavos(centavos(receitas / 10) + extra));
}

function categoriaDoDizimo(t) {
  const c = t["Categorias"].find(r => r["Tipo"] === "Saída" && eDizimo(r["Categoria"]));
  if (c) return c["Categoria"];
  t["Categorias"].push({ "Grupo": "Dízimo", "Categoria": "Dízimo", "Tipo": "Saída", "Fixo": false });
  return "Dízimo";
}

export function refazerDizimo(t) {
  const aMao = new Set(t["Lançamentos"].filter(r => r["Tipo"] === "Saída" && !r["Parte"] && eDizimo(r["Categoria"])).map(r => r["Mês"]));
  const meses = new Set(t["Lançamentos"].filter(r => r["Parte"] === "Dízimo" || eReceita(r)).map(r => r["Mês"]));
  t["Dízimo extra"].forEach(r => meses.add(r["Mês"]));
  for (const mes of [...meses].sort()) {
    const linha = linhaDoDizimo(t, mes), valor = dizimo(t, mes);
    if (linha) {
      if (!linha["Confirmado"]) {
        if (valor) linha["Orçado"] = valor;
        else t["Lançamentos"].splice(t["Lançamentos"].indexOf(linha), 1);
      }
    } else if (valor && !aMao.has(mes)) {
      t["Lançamentos"].push({
        "ID": novoId(t, "Lançamentos"), "Mês": mes, "Data": diaNoMes(mes, 31), "Tipo": "Saída",
        "Categoria": categoriaDoDizimo(t), "Descrição": "Dízimo (10% das receitas)", "Orçado": valor,
        "Confirmado": false, "Realizado": null, "Data pagamento": null, "Conta": "", "Forma": "",
        "Contrato": null, "Parcela": null, "Parte": "Dízimo", "Fixo": false,
      });
    }
  }
}

/** Faz a mudança numa cópia. Se der erro, nada muda. */
export function mudar(t, acao) {
  const copia = structuredClone(t);
  const resultado = acao(copia);
  refazerDizimo(copia);
  return [copia, resultado];
}

// ---- lançamentos
const categoriaDe = (t, nome, tipo) =>
  t["Categorias"].find(r => semAcento(r["Categoria"]) === semAcento(nome) && r["Tipo"] === tipo)
  || erro("Escolha uma categoria.");
const contaDe = (t, nome) => (t["Contas"].find(r => semAcento(r["Conta"]) === semAcento(nome)) || erro("Escolha a conta."))["Conta"];
const forma = f => !f || FORMAS.includes(f) ? f || "" : erro("Forma de pagamento inválida.");

function campos(t, c) {
  return {
    "Mês": c.mes, "Data": noMes(t, c.data, c.mes), "Tipo": c.tipo, "Orçado": positivo(c.valor),
    "Categoria": categoriaDe(t, c.categoria, c.tipo)["Categoria"],
    "Descrição": String(c.descricao || "").trim(), "Conta": c.conta ? contaDe(t, c.conta) : "", "Forma": forma(c.forma),
  };
}

export function lancar(t, c) {
  const novo = campos(t, c);
  if (c.tipo === "Saída" && eDizimo(novo["Categoria"])) {
    const linha = linhaDoDizimo(t, c.mes);
    if (linha) {
      t["Dízimo extra"].push({ "ID": novoId(t, "Dízimo extra"), "Mês": c.mes, "Valor": novo["Orçado"], "Descrição": novo["Descrição"] });
      return linha["ID"];
    }
  }
  const id = novoId(t, "Lançamentos");
  t["Lançamentos"].push({
    "ID": id, ...novo, "Confirmado": false, "Realizado": null, "Data pagamento": null,
    "Contrato": null, "Parcela": null, "Parte": "", "Fixo": categoriaDe(t, c.categoria, c.tipo)["Fixo"],
  });
  return id;
}

const comum = r => { if (r["Parte"] || r["Contrato"]) erro("Essa linha é criada pelo programa e não pode ser mudada aqui."); };
const semVinculo = (t, id, abas) => {
  for (const aba of abas) if (t[aba].some(r => r["Lançamento"] === id)) erro(`Esse lançamento está ligado a um registro de ${aba}.`);
};

export function alterar(t, id, c) {
  const r = achar(t, "Lançamentos", id);
  comum(r);
  if (r["Confirmado"]) erro("Desfaça a confirmação antes de alterar.");
  Object.assign(r, campos(t, { ...c, tipo: r["Tipo"] }));
}

export function excluir(t, id) {
  const r = achar(t, "Lançamentos", id);
  comum(r);
  if (r["Confirmado"]) erro("Desfaça a confirmação antes de excluir.");
  semVinculo(t, id, ["Mov Aplicações", "Reembolsos", "Etapas contratos"]);
  t["Lançamentos"].splice(t["Lançamentos"].indexOf(r), 1);
}

/** "Aplicação", "Resgate" ou "" conforme o lançamento ser de investimento. */
export function tipoDeAplicacao(t, r) {
  const grupo = (t["Categorias"].find(c => semAcento(c["Categoria"]) === semAcento(r["Categoria"])) || {})["Grupo"];
  if (r["Tipo"] === "Saída" && semAcento(grupo).startsWith("investimento")) return "Aplicação";
  if (r["Tipo"] === "Entrada" && semAcento(r["Categoria"]).endsWith("saque aplicacao")) return "Resgate";
  return "";
}

export function confirmar(t, id, { data, conta, forma: f, valor, aplicacao }) {
  const r = achar(t, "Lançamentos", id);
  if (r["Contrato"]) erro("Parcela de contrato é recebida pela tela do contrato.");
  if (r["Confirmado"]) erro("Já está confirmado.");
  if (!data) erro("Escolha a data.");
  Object.assign(r, {
    "Confirmado": true, "Realizado": positivo(valor === "" || valor == null ? r["Orçado"] || 0 : valor),
    "Data pagamento": data, "Conta": contaDe(t, conta), "Forma": forma(f) || r["Forma"],
  });
  if (aplicacao) {
    const tipo = tipoDeAplicacao(t, r) || erro("Esse lançamento não é de investimento.");
    novoMovimento(t, data, aplicacao, tipo, r["Realizado"], r["Conta"], r["ID"]);
  }
}

export function desfazer(t, id) {
  const r = achar(t, "Lançamentos", id);
  if (r["Contrato"]) erro("Parcela de contrato é desfeita pela tela do contrato.");
  semVinculo(t, id, ["Reembolsos", "Etapas contratos"]);
  t["Mov Aplicações"] = t["Mov Aplicações"].filter(m => m["Lançamento"] !== id);
  Object.assign(r, { "Confirmado": false, "Realizado": null, "Data pagamento": null });
}

// ---- transferências, ajustes e aplicações
export function transferir(t, { data, de, para, valor, descricao }) {
  de = contaDe(t, de); para = contaDe(t, para);
  if (de === para) erro("Escolha duas contas diferentes.");
  t["Transferências"].push({ "ID": novoId(t, "Transferências"), "Data": data, "De": de, "Para": para,
    "Valor": positivo(valor), "Descrição": String(descricao || "").trim() });
}

export function ajustarSaldo(t, conta, valorNoBanco, data) {
  conta = contaDe(t, conta);
  const diferenca = centavos(lerValor(valorNoBanco) - saldo(t, conta, data));
  if (diferenca) t["Ajustes de Saldo"].push({ "ID": novoId(t, "Ajustes de Saldo"), "Data": data, "Conta": conta,
    "Valor": diferenca, "Descrição": "Ajuste de saldo" });
  return diferenca;
}

function novoMovimento(t, data, aplicacao, tipo, valor, conta, lancamento = null) {
  const a = t["Aplicações"].find(r => semAcento(r["Aplicação"]) === semAcento(aplicacao)) || erro("Escolha a aplicação.");
  t["Mov Aplicações"].push({ "ID": novoId(t, "Mov Aplicações"), "Data": data, "Aplicação": a["Aplicação"],
    "Tipo": tipo, "Valor": valor, "Conta": conta, "Lançamento": lancamento });
}

export function movimentarAplicacao(t, { data, aplicacao, tipo, valor, conta }) {
  const v = lerValor(valor);
  if (tipo === "Rendimento") { if (!v) erro("O rendimento não pode ser zero."); conta = ""; }
  else { if (v <= 0) erro("O valor precisa ser maior que zero."); conta = contaDe(t, conta); }
  novoMovimento(t, data, aplicacao, tipo, v, conta);
}

export function excluirRegistro(t, aba, id) {
  const r = achar(t, aba, id);
  if (aba === "Mov Aplicações" && r["Lançamento"]) erro("Desfaça a confirmação do lançamento ligado a ele.");
  t[aba].splice(t[aba].indexOf(r), 1);
}

// ---- categorias: as 5 mais usadas dos últimos 6 meses no topo
export function categorias(t, tipo, hoje) {
  const inicio = mesMais(mesDe(hoje), -5), usos = new Map();
  const contar = c => usos.set(semAcento(c), (usos.get(semAcento(c)) || 0) + 1);
  t["Lançamentos"].forEach(r => { if (r["Mês"] >= inicio && !r["Parte"] && !r["Contrato"]) contar(r["Categoria"]); });
  t["Cartão Compras"].forEach(r => { if (r["Fatura"] >= inicio) contar(r["Categoria"]); });
  const nome = r => semAcento(r["Categoria"].replace(/^(desp|rec)\.\s*/i, ""));
  const todas = t["Categorias"].filter(r => r["Tipo"] === tipo).sort((a, b) => nome(a).localeCompare(nome(b)));
  const mais = todas.filter(r => usos.get(semAcento(r["Categoria"])))
    .sort((a, b) => usos.get(semAcento(b["Categoria"])) - usos.get(semAcento(a["Categoria"]))).slice(0, 5);
  return [...mais, ...todas.filter(r => !mais.includes(r))];
}

export function extrato(t, contas, mes) {
  const inicio = diaNoMes(mes, 1), fim = diaNoMes(mes, 31);
  let atual = contas.reduce((s, c) => s + (t["Contas"].find(r => r["Conta"] === c)["Saldo base"] || 0), 0);
  const todos = contas.flatMap(c => movimentos(t, c).map(m => ({ ...m, conta: c })))
    .sort((a, b) => (a.data || "").localeCompare(b.data || ""));
  atual = centavos(atual + todos.filter(m => (m.data || "") < inicio).reduce((s, m) => s + m.valor, 0));
  const linhas = todos.filter(m => m.data >= inicio && m.data <= fim)
    .map(m => ({ ...m, saldo: (atual = centavos(atual + m.valor)) }));
  return { linhas, fim: atual };
}
