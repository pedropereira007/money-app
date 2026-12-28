// Contratos (dinheiro emprestado a juros), aplicações e dívidas. Mesmas regras do banco.py do computador.
import { semAcento, centavos, mesDe, mesMais, diaNoMes } from "./regras.js";
import { achar, lerValor, lancar, confirmar, contaDe, categoriaDe, novoId } from "./operacoes.js";

export const TIPOS = ["Capital e juros", "Só juros", "Só capital"];
const erro = m => { throw new Error(m); };
const soma = (lista, f) => centavos(lista.reduce((s, x) => s + (f(x) || 0), 0));
const brl = v => v.toLocaleString("pt-BR", { minimumFractionDigits: 2 });

// arredonda como o round() do computador
function arredonda(x) {
  const c = x * 100;
  if (Number.isInteger(x * 8) && Math.abs(c % 1) === 0.5) { const f = Math.floor(c); return (f % 2 ? f + 1 : f) / 100; }
  return Number(x.toFixed(2));
}

export function parcelaPrice(capital, taxa, n) {
  const i = taxa / 100;
  return centavos(i ? capital * i / (1 - (1 + i) ** -n) : capital / n);
}

/** "1-13, 15" vira {1..13, 15} */
export function lerParcelas(texto) {
  const numeros = new Set();
  for (let parte of String(texto || "").replace(/;/g, ",").split(",")) {
    parte = parte.trim();
    if (!parte) continue;
    const m = parte.match(/^(\d{1,4})(?:\s*-\s*(\d{1,4}))?$/);
    if (!m || +m[1] < 1 || +(m[2] || m[1]) < +m[1]) erro(`Parcelas recebidas antes: não entendi '${parte}'. Ex.: 1-13, 15`);
    for (let k = +m[1]; k <= +(m[2] || m[1]); k++) numeros.add(k);
  }
  return numeros;
}

export const codigo = id => "CT" + String(id).padStart(2, "0");
export const contratoDe = (t, id) => achar(t, "Contratos", id);
export const nomeDoContrato = (t, id) => `${codigo(id)} · ${contratoDe(t, id)["Nome"]}`;
export const linhasDoContrato = (t, id) => t["Lançamentos"].filter(r => r["Contrato"] === id);
export const dataDaParcela = (c, k) => diaNoMes(mesMais(mesDe(c["1ª parcela"]), k - 1), Number(c["1ª parcela"].slice(8)));

/** Tabela original: parcela -> [juros, capital] */
function tabela(c) {
  let saldo = c["Capital"] || 0;
  const n = c["Parcelas"] || 0, i = (c["Taxa (% ao mês)"] || 0) / 100;
  const fixa = n ? parcelaPrice(saldo, c["Taxa (% ao mês)"] || 0, n) : 0, saida = new Map();
  for (let k = 1; k <= n; k++) {
    const juros = c["Tipo"] === "Capital e juros" ? arredonda(saldo * i) : 0;
    const capital = k === n ? saldo : Math.min(saldo, centavos(fixa - juros));
    saida.set(k, [juros, centavos(capital)]);
    saldo = centavos(saldo - capital);
  }
  return saida;
}

/** Capital que ainda falta voltar. */
export function saldoDevedor(t, id, ate) {
  const c = contratoDe(t, id);
  const todas = t["Etapas contratos"].filter(e => e["Contrato"] === id);
  const etapas = todas.filter(e => !ate || !e["Data"] || e["Data"] <= ate);
  let saldo = c["Capital"] || 0;
  for (const e of etapas) saldo += e["Tipo"] === "Emprestou mais" ? e["Valor"] || 0 : e["Tipo"] === "Devolveu capital" ? -(e["Valor"] || 0) : 0;
  const emEtapa = new Set(todas.map(e => e["Lançamento"]));
  for (const r of linhasDoContrato(t, id)) {
    if (r["Confirmado"] && r["Parte"] === "Capital" && r["Tipo"] === "Entrada" && !emEtapa.has(r["ID"])
        && (!ate || (r["Data pagamento"] || r["Data"]) <= ate)) saldo -= r["Realizado"] || 0;
  }
  const tab = tabela(c);
  for (const k of lerParcelas(c["Recebidas antes"])) {
    if (tab.has(k) && (!ate || dataDaParcela(c, k) <= ate)) saldo -= tab.get(k)[1];
  }
  return Math.max(0, centavos(saldo));
}

const chave = (k, parte) => `${k}|${parte}`;

/** Parcelas ainda não recebidas: "parcela|parte" -> {numero, parte, valor} */
function aFazer(t, c, hoje) {
  const saida = new Map();
  if (c["Situação"] === "Renegociado" || !c["1ª parcela"]) return saida;
  const por = (numero, parte, valor) => saida.set(chave(numero, parte), { numero, parte, valor });
  const linhas = linhasDoContrato(t, c["ID"]);
  const mexidas = new Set(linhas.filter(r => r["Confirmado"] && r["Parcela"]).map(r => r["Parcela"]));
  const antes = lerParcelas(c["Recebidas antes"]), i = (c["Taxa (% ao mês)"] || 0) / 100;
  if (c["Tipo"] === "Só juros") {
    const ultimo = mesMais(mesDe(hoje), 1);
    for (let k = 1; mesDe(dataDaParcela(c, k)) <= ultimo; k++) {
      if (mexidas.has(k) || antes.has(k)) continue;
      const juros = centavos(saldoDevedor(t, c["ID"], dataDaParcela(c, k)) * i);
      if (juros > 0) por(k, "Juros", juros);
    }
    return saida;
  }
  // o que falta de parcelas parciais continua cobrado nelas
  const preso = linhas.filter(r => !r["Confirmado"] && mexidas.has(r["Parcela"]) && r["Parte"] === "Capital")
    .reduce((s, r) => s + (r["Orçado"] || 0), 0);
  let saldo = Math.max(0, centavos(saldoDevedor(t, c["ID"]) - preso));
  const faltam = [];
  for (let k = 1; k <= (c["Parcelas"] || 0); k++) if (!antes.has(k) && !mexidas.has(k)) faltam.push(k);
  if (!faltam.length) return saida;
  const fixa = parcelaPrice(c["Capital"], c["Taxa (% ao mês)"] || 0, c["Parcelas"]);
  for (const k of faltam) {
    if (saldo <= 0) break;
    const juros = c["Tipo"] === "Capital e juros" ? arredonda(saldo * i) : 0;
    const capital = k === faltam[faltam.length - 1] ? saldo : Math.min(saldo, centavos(fixa - juros));
    if (juros > 0) por(k, "Juros", juros);
    if (capital > 0) por(k, "Capital", centavos(capital));
    saldo = centavos(saldo - capital);
  }
  return saida;
}

const descricaoDaParcela = (c, numero, parte) =>
  `${codigo(c["ID"])} · ${c["Nome"]} · parcela ${numero}${c["Parcelas"] ? "/" + c["Parcelas"] : ""} · ${parte.toLowerCase()}`;

function novaLinha(t, c, numero, parte, valor, data, tipo = "Entrada", descricao) {
  const linha = {
    "ID": novoId(t, "Lançamentos"), "Mês": mesDe(data), "Data": data, "Tipo": tipo,
    "Categoria": c[parte === "Juros" ? "Categoria juros" : "Categoria capital"],
    "Descrição": descricao || descricaoDaParcela(c, numero, parte),
    "Orçado": valor, "Confirmado": false, "Realizado": null, "Data pagamento": null,
    "Conta": c["Conta"], "Forma": "", "Contrato": c["ID"], "Parcela": numero, "Parte": parte, "Fixo": false,
  };
  t["Lançamentos"].push(linha);
  return linha;
}

function refazerParcelas(t, c, hoje) {
  const quer = aFazer(t, c, hoje);
  const mexidas = new Set(c["Situação"] === "Renegociado" ? [] : linhasDoContrato(t, c["ID"]).filter(r => r["Confirmado"]).map(r => r["Parcela"]));
  const sobram = new Set();
  for (const r of linhasDoContrato(t, c["ID"])) {
    if (r["Confirmado"] || !r["Parcela"] || mexidas.has(r["Parcela"])) continue;
    const k = chave(r["Parcela"], r["Parte"]), novo = quer.get(k);
    if (!novo) { sobram.add(r["ID"]); continue; }
    quer.delete(k);
    const data = dataDaParcela(c, r["Parcela"]);
    Object.assign(r, { "Orçado": novo.valor, "Data": data, "Mês": mesDe(data), "Conta": c["Conta"],
      "Categoria": c[r["Parte"] === "Juros" ? "Categoria juros" : "Categoria capital"],
      "Descrição": descricaoDaParcela(c, r["Parcela"], r["Parte"]) });
  }
  if (sobram.size) t["Lançamentos"] = t["Lançamentos"].filter(r => !sobram.has(r["ID"]));
  [...quer.values()].sort((a, b) => a.numero - b.numero || (a.parte !== "Juros") - (b.parte !== "Juros"))
    .forEach(x => novaLinha(t, c, x.numero, x.parte, x.valor, dataDaParcela(c, x.numero)));
}

/** As parcelas que entram sozinhas. */
export const refazerContratos = (t, hoje) => t["Contratos"].forEach(c => refazerParcelas(t, c, hoje));

/** Todas as parcelas do contrato, para mostrar. */
export function parcelas(t, id) {
  const c = contratoDe(t, id), tab = tabela(c), antes = lerParcelas(c["Recebidas antes"]), linhas = new Map();
  for (const r of linhasDoContrato(t, id)) {
    if (r["Parcela"]) linhas.set(r["Parcela"], [...(linhas.get(r["Parcela"]) || []), r]);
  }
  const numeros = new Set([...linhas.keys(), ...[...antes].filter(k => !tab.size || tab.has(k))]);
  return [...numeros].sort((a, b) => a - b).map(k => {
    const dela = linhas.get(k);
    let juros, capital, recebido, situacao, aberto = 0;
    if (!dela) {
      [juros, capital] = tab.get(k) || [0, 0];
      recebido = centavos(juros + capital);
      situacao = "Recebida antes";
    } else {
      juros = soma(dela.filter(r => r["Parte"] === "Juros"), r => r["Orçado"]);
      capital = soma(dela.filter(r => r["Parte"] === "Capital"), r => r["Orçado"]);
      const feitas = dela.filter(r => r["Confirmado"]);
      recebido = soma(feitas, r => r["Realizado"]);
      aberto = soma(dela.filter(r => !r["Confirmado"]), r => r["Orçado"]);
      situacao = !feitas.length ? "A receber" : feitas.length === dela.length ? "Recebida" : "Parcial";
      if (situacao === "Recebida") {
        juros = soma(feitas.filter(r => r["Parte"] === "Juros"), r => r["Realizado"]);
        capital = centavos(recebido - juros);
      }
    }
    return { numero: k, data: dataDaParcela(c, k), juros, capital, valor: centavos(juros + capital), recebido, aberto, situacao };
  });
}

// ---- contrato: criar, alterar, renegociar, excluir
function camposDoContrato(t, d) {
  const nome = String(d.nome || "").trim();
  if (!nome) erro("Dê um nome para o contrato.");
  if (!TIPOS.includes(d.tipo)) erro("Escolha o tipo do contrato.");
  const capital = lerValor(d.capital);
  if (capital <= 0) erro("O capital precisa ser maior que zero.");
  let taxa = 0, n = null;
  if (d.tipo !== "Só capital") {
    const texto = String(d.taxa ?? "").replace("%", "").replace(",", ".").trim();
    taxa = Number(texto);
    if (!texto || !(taxa >= 0 && taxa <= 100) || (d.tipo === "Só juros" && !taxa)) erro("Informe a taxa ao mês.");
  }
  if (d.tipo !== "Só juros") {
    n = Number(d.parcelas);
    if (!/^\d+$/.test(String(d.parcelas)) || n < 1 || n > 600) erro("Informe o número de parcelas.");
  }
  const antes = lerParcelas(d.recebidas_antes);
  if (n && antes.size && Math.max(...antes) > n) erro("Há parcela recebida antes maior que o total de parcelas.");
  if (!d.primeira) erro("Informe a data da 1ª parcela.");
  return {
    "Nome": nome, "Tipo": d.tipo, "Capital": capital, "Taxa (% ao mês)": taxa, "Parcelas": n, "1ª parcela": d.primeira,
    "Conta": contaDe(t, d.conta),
    "Categoria juros": d.tipo === "Só capital" ? "" : categoriaDe(t, d.categoria_juros, "Entrada")["Categoria"],
    "Categoria capital": categoriaDe(t, d.categoria_capital, "Entrada")["Categoria"],
    "Recebidas antes": String(d.recebidas_antes || "").trim(), "Anotações": String(d.anotacoes || "").trim(),
    "Emprestado em": d.emprestado_em || null,
  };
}

export const dadosDoContrato = c => ({
  nome: c["Nome"], tipo: c["Tipo"], capital: c["Capital"], taxa: c["Taxa (% ao mês)"] || 0, parcelas: c["Parcelas"],
  primeira: c["1ª parcela"], conta: c["Conta"], categoria_juros: c["Categoria juros"], categoria_capital: c["Categoria capital"],
  recebidas_antes: c["Recebidas antes"], anotacoes: c["Anotações"], emprestado_em: c["Emprestado em"],
});

export function criarContrato(t, dados) {
  const campos = camposDoContrato(t, dados), id = novoId(t, "Contratos");
  t["Contratos"].push({ "ID": id, ...campos, "Situação": "Ativo", "Anterior": null });
  return id;
}

/** As parcelas que faltam são refeitas; as recebidas não mudam. */
export function alterarContrato(t, id, dados) {
  const c = contratoDe(t, id), atual = { ...dadosDoContrato(c), ...dados };
  if (atual.tipo !== c["Tipo"] && linhasDoContrato(t, id).some(r => r["Confirmado"])) erro("Contrato com recebimento não muda de tipo. Use Renegociar.");
  Object.assign(c, camposDoContrato(t, atual));
}

/** O atual fica como histórico e nasce um novo ligado a ele. */
export function renegociar(t, id, dados, hoje) {
  const antigo = contratoDe(t, id);
  if (antigo["Situação"] === "Renegociado") erro("Esse contrato já foi renegociado.");
  const campos = camposDoContrato(t, { emprestado_em: hoje, ...dados }), novo = novoId(t, "Contratos");
  antigo["Situação"] = "Renegociado";
  t["Contratos"].push({ "ID": novo, ...campos, "Situação": "Ativo", "Anterior": id });
  return novo;
}

export function excluirContrato(t, id) {
  const c = contratoDe(t, id);
  if (linhasDoContrato(t, id).some(r => r["Confirmado"])) erro("Esse contrato já tem recebimento e não pode ser excluído.");
  if (t["Contratos"].some(o => o["Anterior"] === id)) erro("Exclua primeiro o contrato renegociado.");
  if (c["Anterior"]) contratoDe(t, c["Anterior"])["Situação"] = "Ativo";
  t["Lançamentos"] = t["Lançamentos"].filter(o => o["Contrato"] !== id);
  t["Etapas contratos"] = t["Etapas contratos"].filter(o => o["Contrato"] !== id);
  t["Contratos"].splice(t["Contratos"].indexOf(c), 1);
}

// ---- receber
const confirmarLinha = (r, valor, data, conta) =>
  Object.assign(r, { "Confirmado": true, "Realizado": centavos(valor), "Data pagamento": data, "Conta": conta });

const novoPasso = (t, id, data, tipo, valor, descricao = "", lancamento = null) =>
  t["Etapas contratos"].push({ "ID": novoId(t, "Etapas contratos"), "Contrato": id, "Data": data, "Tipo": tipo,
    "Valor": valor, "Descrição": String(descricao || "").trim(), "Lançamento": lancamento });

/** Juros primeiro, o resto é capital. O que faltar continua a receber. */
export function receberParcela(t, id, numero, { valor, data, conta }, hoje) {
  refazerContratos(t, hoje);
  const c = contratoDe(t, id);
  conta = contaDe(t, conta);
  valor = lerValor(valor);
  if (valor <= 0) erro("O valor precisa ser maior que zero.");
  if (!data) erro("Escolha a data.");
  const abertas = linhasDoContrato(t, id).filter(r => r["Parcela"] === numero && !r["Confirmado"]);
  if (!abertas.length) erro("Essa parcela não está a receber.");
  const juros = abertas.filter(r => r["Parte"] === "Juros"), capital = abertas.filter(r => r["Parte"] === "Capital");
  const devidoJuros = soma(juros, r => r["Orçado"]), devido = centavos(devidoJuros + soma(capital, r => r["Orçado"]));
  const viraJuros = Math.min(valor, devidoJuros), viraCapital = centavos(valor - viraJuros);
  if (viraCapital > saldoDevedor(t, id)) erro(`O máximo para essa parcela é ${brl(centavos(devidoJuros + saldoDevedor(t, id)))}.`);
  const completa = valor >= devido;
  let resto = viraJuros;
  for (const r of juros) {
    const usa = Math.min(resto, r["Orçado"]);
    resto = centavos(resto - usa);
    if (!usa) continue;
    if (usa < r["Orçado"]) { novaLinha(t, c, numero, "Juros", centavos(r["Orçado"] - usa), r["Data"]); r["Orçado"] = usa; }
    confirmarLinha(r, usa, data, conta);
  }
  if (!viraCapital) return;
  let r = capital[0];
  if (!r) r = novaLinha(t, c, numero, "Capital", viraCapital, dataDaParcela(c, numero));
  else if (!completa && viraCapital < r["Orçado"]) {
    novaLinha(t, c, numero, "Capital", centavos(r["Orçado"] - viraCapital), r["Data"]);
    r["Orçado"] = viraCapital;
  }
  confirmarLinha(r, viraCapital, data, conta);
  if (c["Tipo"] === "Só juros") novoPasso(t, id, data, "Devolveu capital", viraCapital, `Junto com a parcela ${numero}`, r["ID"]);
}

/** Volta juros e capital juntos. */
export function desfazerParcela(t, id, numero) {
  const ids = new Set(linhasDoContrato(t, id).filter(r => r["Parcela"] === numero).map(r => r["ID"]));
  t["Etapas contratos"] = t["Etapas contratos"].filter(e => !ids.has(e["Lançamento"]));
  t["Lançamentos"] = t["Lançamentos"].filter(r => !ids.has(r["ID"]));
}

/** Devolução fora das parcelas, até o saldo devedor. */
export function receberCapital(t, id, { valor, data, conta }) {
  const c = contratoDe(t, id), falta = saldoDevedor(t, id);
  valor = lerValor(valor);
  if (!(valor > 0 && valor <= falta)) erro(`Informe até ${brl(falta)}.`);
  const r = novaLinha(t, c, null, "Capital", valor, data, "Entrada", `${nomeDoContrato(t, id)} · devolução de capital`);
  confirmarLinha(r, valor, data, contaDe(t, conta));
  if (c["Tipo"] === "Só juros") novoPasso(t, id, data, "Devolveu capital", valor, "", r["ID"]);
}

export function desfazerCapital(t, lancamento) {
  const r = achar(t, "Lançamentos", lancamento);
  if (!r["Contrato"] || r["Parcela"] || r["Tipo"] !== "Entrada") erro("Isso não é uma devolução de capital.");
  t["Etapas contratos"] = t["Etapas contratos"].filter(e => e["Lançamento"] !== lancamento);
  t["Lançamentos"].splice(t["Lançamentos"].indexOf(r), 1);
}

// ---- etapas (só no "Só juros")
function soJuros(t, id) {
  const c = contratoDe(t, id);
  if (c["Tipo"] !== "Só juros") erro("Isso só vale para contrato de 'Só juros'.");
  return c;
}

/** Sai da conta, sobe o capital e não conta como despesa. */
export function emprestarMais(t, id, { valor, data, conta, descricao }) {
  const c = soJuros(t, id);
  valor = lerValor(valor);
  if (valor <= 0) erro("O valor precisa ser maior que zero.");
  const r = novaLinha(t, c, null, "Capital", valor, data, "Saída", `${nomeDoContrato(t, id)} · emprestou mais`);
  confirmarLinha(r, valor, data, contaDe(t, conta));
  novoPasso(t, id, data, "Emprestou mais", valor, descricao, r["ID"]);
}

const emOrdem = (t, id) => t["Etapas contratos"].filter(e => e["Contrato"] === id)
  .sort((a, b) => (a["Data"] || "").localeCompare(b["Data"] || "") || a["ID"] - b["ID"]);
const sinal = e => e["Tipo"] === "Emprestou mais" ? 1 : e["Tipo"] === "Devolveu capital" ? -1 : 0;

function conferirDevolvido(t, id) {
  let saldo = contratoDe(t, id)["Capital"];
  for (const e of emOrdem(t, id)) {
    saldo += sinal(e) * (e["Valor"] || 0);
    if (centavos(saldo) < 0) erro("O devolvido não pode passar do emprestado.");
  }
}

/** Só o histórico, sem mexer em conta. */
export function etapaAntiga(t, id, { tipo, data, valor, descricao }) {
  soJuros(t, id);
  if (!["Emprestou mais", "Devolveu capital", "Pagou juros"].includes(tipo)) erro("Escolha o que aconteceu.");
  valor = lerValor(valor);
  if (valor <= 0) erro("O valor precisa ser maior que zero.");
  novoPasso(t, id, data, tipo, valor, descricao);
  conferirDevolvido(t, id);
}

/** Cada passo com o capital que restou. */
export function passos(t, id) {
  let saldo = contratoDe(t, id)["Capital"];
  return emOrdem(t, id).map(e => {
    saldo = centavos(saldo + sinal(e) * (e["Valor"] || 0));
    return { ...e, restou: saldo };
  });
}

export function excluirEtapa(t, etapa) {
  const e = achar(t, "Etapas contratos", etapa);
  t["Etapas contratos"].splice(t["Etapas contratos"].indexOf(e), 1);
  if (e["Lançamento"]) t["Lançamentos"] = t["Lançamentos"].filter(r => r["ID"] !== e["Lançamento"]);
  conferirDevolvido(t, e["Contrato"]);
}

// ---- aplicações
const mesmo = (a, b) => semAcento(a) === semAcento(b);
export const aplicacaoDe = (t, nome) => t["Aplicações"].find(r => mesmo(r["Aplicação"], nome)) || erro("Escolha uma aplicação.");

export function classeDe(t, nome) {
  const dada = aplicacaoDe(t, nome)["Classe"];
  return dada || (/\b(acao|acoes|fii|fiis|etf|etfs|cripto\w*|bitcoin|btc|variavel)\b/.test(semAcento(nome)) ? "Renda variável" : "Renda fixa");
}

export function saldoAplicacao(t, nome, ate) {
  let total = aplicacaoDe(t, nome)["Saldo inicial"] || 0;
  for (const m of t["Mov Aplicações"]) {
    if (mesmo(m["Aplicação"], nome) && (!ate || m["Data"] <= ate)) total += m["Tipo"] === "Resgate" ? -m["Valor"] : m["Valor"];
  }
  return centavos(total);
}

/** Saldo do extrato: a diferença vira rendimento. */
export function informarSaldoAplicacao(t, nome, saldo, data) {
  const diferenca = centavos(lerValor(saldo) - saldoAplicacao(t, nome, data));
  if (diferenca) t["Mov Aplicações"].push({ "ID": novoId(t, "Mov Aplicações"), "Data": data,
    "Aplicação": aplicacaoDe(t, nome)["Aplicação"], "Tipo": "Rendimento", "Valor": diferenca, "Conta": "", "Lançamento": null });
  return diferenca;
}

export function excluirMovimento(t, id) {
  const m = achar(t, "Mov Aplicações", id);
  if (m["Lançamento"]) erro("Desfaça a confirmação do lançamento ligado a ele.");
  t["Mov Aplicações"].splice(t["Mov Aplicações"].indexOf(m), 1);
}

// ---- dívidas
export const dividaDe = (t, id) => achar(t, "Dívidas", id);

export function adicionarDivida(t, { nome, categoria, categoria_extra, taxa, anotacoes }) {
  nome = String(nome || "").trim();
  if (!nome) erro("Dê um nome para a dívida.");
  categoria = categoriaDe(t, categoria, "Saída")["Categoria"];
  const extra = categoria_extra ? categoriaDe(t, categoria_extra, "Saída")["Categoria"] : "";
  const usadas = new Set(t["Dívidas"].flatMap(d => [semAcento(d["Categoria"]), semAcento(d["Categoria extra"])]).filter(Boolean));
  if (usadas.has(semAcento(categoria)) || (extra && usadas.has(semAcento(extra))) || mesmo(categoria, extra)) erro("Cada categoria só pode ser de uma dívida.");
  const numero = Number(String(taxa || 0).replace("%", "").replace(",", "."));
  if (Number.isNaN(numero)) erro("A taxa precisa ser um número.");
  t["Dívidas"].push({ "ID": novoId(t, "Dívidas"), "Nome": nome, "Categoria": categoria, "Categoria extra": extra,
    "Taxa (% ao mês)": numero, "Situação": "Ativa", "Anotações": String(anotacoes || "").trim() });
}

export const situacaoDivida = (t, id, quitada) => { dividaDe(t, id)["Situação"] = quitada ? "Quitada" : "Ativa"; };

export function excluirDivida(t, id) {
  t["Dívidas"].splice(t["Dívidas"].indexOf(dividaDe(t, id)), 1);
  t["Saldo dívidas"] = t["Saldo dívidas"].filter(s => s["Dívida"] !== id);
}

function amortizacoes(t, id) {
  const extra = semAcento(dividaDe(t, id)["Categoria extra"]);
  return t["Lançamentos"].filter(r => extra && r["Confirmado"] && semAcento(r["Categoria"]) === extra)
    .map(r => [r["Data pagamento"] || r["Data"], r["Realizado"] || 0]);
}

const informados = (t, id) => t["Saldo dívidas"].filter(s => s["Dívida"] === id && s["Saldo"] !== null)
  .map(s => ({ ...s, "Data": s["Data"] || diaNoMes(s["Mês"], 31) }))
  .sort((a, b) => a["Data"].localeCompare(b["Data"]) || a["ID"] - b["ID"]);

export const ultimoSaldo = (t, id, ate) => informados(t, id).filter(s => !ate || s["Data"] <= ate).pop() || null;

/** O último informado, menos as amortizações pagas depois. null se nunca informado. */
export function saldoDivida(t, id, ate) {
  const info = ultimoSaldo(t, id, ate);
  if (!info) {
    const primeiro = informados(t, id)[0];
    if (!primeiro) return null;
    return centavos(primeiro["Saldo"] + amortizacoes(t, id).filter(([d]) => ate < d && d <= primeiro["Data"]).reduce((s, x) => s + x[1], 0));
  }
  let depois = 0, noDia = 0;
  for (const [data, valor] of amortizacoes(t, id)) {
    if (data > info["Data"] && (!ate || data <= ate)) depois += valor;
    else if (data === info["Data"]) noDia += valor;
  }
  depois += Math.max(0, noDia - (info["Amortizado no dia"] || 0));
  return Math.max(0, centavos(info["Saldo"] - depois));
}

export function informarSaldoDivida(t, id, { saldo, data, restantes }) {
  dividaDe(t, id);
  saldo = lerValor(saldo);
  if (saldo < 0) erro("O saldo não pode ser negativo.");
  if (restantes && !/^\d+$/.test(String(restantes).trim())) erro("Parcelas que faltam precisa ser um número.");
  t["Saldo dívidas"].push({ "ID": novoId(t, "Saldo dívidas"), "Dívida": id, "Mês": mesDe(data), "Saldo": saldo,
    "Parcelas restantes": restantes ? Number(restantes) : null, "Data": data,
    "Amortizado no dia": centavos(amortizacoes(t, id).filter(([d]) => d === data).reduce((s, x) => s + x[1], 0)) });
}

export function amortizar(t, id, { valor, data, conta, forma }, mes) {
  const d = dividaDe(t, id), categoria = d["Categoria extra"];
  if (!categoria) erro("Essa dívida não tem categoria de amortização.");
  const prevista = t["Lançamentos"].find(r => r["Mês"] === mes && !r["Confirmado"] && mesmo(r["Categoria"], categoria));
  const lancamento = prevista ? prevista["ID"]
    : lancar(t, { mes, data, tipo: "Saída", categoria, descricao: `Amortização ${d["Nome"]}`, valor });
  confirmar(t, lancamento, { data, conta, forma, valor });
}
