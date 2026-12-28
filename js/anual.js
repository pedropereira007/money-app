// Visão anual, patrimônio e previsão. Mesmas regras do banco.py do computador (só leem os dados).
import { semAcento, centavos, mesDe, mesMais, diaNoMes, contas, saldoTotal, compras, faturasDoMes, cartaoPorCategoria, resumo, emprestimo } from "./regras.js";
import { eDizimo, faturaPaga } from "./operacoes.js";
import { saldoAplicacao, saldoDevedor, saldoDivida, ultimoSaldo, classeDe } from "./contratos.js";
import { CLASSES } from "./cadastros.js";

const soma = (lista, f) => centavos(lista.reduce((s, x) => s + (f(x) || 0), 0));

/** Valores de cada mês por tipo e categoria, com o cartão e sem o dinheiro emprestado. */
export function valoresPorCategoria(t, meses) {
  const valores = new Map();
  const somar = (tipo, categoria, mes, valor) => {
    const k = `${tipo}|${categoria}`;
    if (!valores.has(k)) valores.set(k, { tipo, categoria, porMes: {} });
    const v = valores.get(k).porMes;
    v[mes] = centavos((v[mes] || 0) + valor);
  };
  for (const r of t["Lançamentos"]) {
    if (meses.includes(r["Mês"]) && !emprestimo(r)) somar(r["Tipo"], r["Categoria"], r["Mês"], (r["Confirmado"] ? r["Realizado"] : r["Orçado"]) || 0);
  }
  for (const mes of meses) for (const [categoria, valor] of cartaoPorCategoria(t, mes)) somar("Saída", categoria, mes, valor);
  return [...valores.values()];
}

// ---- patrimônio
/** Doze meses até o escolhido: o total de cada linha no fim do mês. Mês futuro mostra o de hoje. */
export function historicoDeInvestimentos(t, mes, hoje) {
  const atual = hoje.slice(0, 7);
  return Array.from({ length: 12 }, (_, i) => mesMais(mes, i - 11)).map(m => {
    const usado = m < atual ? m : atual, ate = usado === atual ? undefined : diaNoMes(usado, 31);
    const linhas = CLASSES.map(classe => [classe, centavos(t["Aplicações"].filter(a => classeDe(t, a["Aplicação"]) === classe)
      .reduce((s, a) => s + saldoAplicacao(t, a["Aplicação"], ate), 0))]);
    linhas.push(["Capital a juros", centavos(t["Contratos"].filter(c => ate ? contratoValeEm(t, c, ate) : c["Situação"] !== "Renegociado")
      .reduce((s, c) => s + saldoDevedor(t, c["ID"], ate), 0))]);
    return { mes: m, linhas, total: centavos(linhas.reduce((s, l) => s + l[1], 0)) };
  });
}

export function contratoValeEm(t, c, data) {
  const primeira = c["1ª parcela"];
  const inicio = c["Emprestado em"] || (primeira && diaNoMes(mesMais(mesDe(primeira), -1), Number(primeira.slice(8))));
  if (inicio && inicio > data) return false;
  return !t["Contratos"].some(n => n["Anterior"] === c["ID"] && (!n["Emprestado em"] || n["Emprestado em"] <= data));
}

export function patrimonio(t, mes) {
  const fim = diaNoMes(mes, 31);
  const emContas = saldoTotal(t, fim);
  const aplicacoes = soma(t["Aplicações"], a => saldoAplicacao(t, a["Aplicação"], fim));
  const aReceber = soma(t["Contratos"].filter(c => contratoValeEm(t, c, fim)), c => saldoDevedor(t, c["ID"], fim));
  const dividas = soma(t["Dívidas"].filter(d => d["Situação"] !== "Quitada"), d => saldoDivida(t, d["ID"], fim));
  return { contas: emContas, aplicacoes, aReceber, dividas, total: centavos(emContas + aplicacoes + aReceber - dividas) };
}

// ---- previsão
const PARCELA = /\((\d{1,3})\s*\/\s*(\d{1,3})\)/g;

/** Os próximos meses. Cada um traz em 'itens' o que entra e sai. */
export function previsao(t, hoje, meses = 6) {
  const atual = mesDe(hoje);
  const categoriaDe = r => `${r["Tipo"]}|${semAcento(r["Categoria"])}`;
  const textoDe = r => semAcento(String(r["Descrição"] || "").replace(PARCELA, ""));
  const temParcela = r => [...String(r["Descrição"] || "").matchAll(PARCELA)];
  const comuns = t["Lançamentos"].filter(r => !(r["Parte"] || r["Contrato"] || eDizimo(r["Categoria"])));
  const recentes = [3, 2, 1].map(n => mesMais(atual, -n)); // o mês atual ainda não acabou
  const vistos = new Map(), parcelados = new Map();
  for (const r of [...comuns].sort((a, b) => a["Mês"].localeCompare(b["Mês"]) || a["ID"] - b["ID"])) {
    if (r["Mês"] > atual) continue;
    const achados = temParcela(r);
    if (achados.length) {
      const m = achados[achados.length - 1];
      parcelados.set(`${categoriaDe(r)}|${textoDe(r)}`, { r, atual: Number(m[1]), total: Number(m[2]), categoria: categoriaDe(r) });
    } else if (recentes.includes(r["Mês"])) {
      const k = categoriaDe(r);
      if (!vistos.has(k)) vistos.set(k, new Map());
      vistos.get(k).set(r["Mês"], [...(vistos.get(k).get(r["Mês"]) || []), r]);
    }
  }
  const ultimo = recentes[2];
  const repetem = [...vistos].filter(([, v]) => v.size >= 2 && v.has(ultimo)).map(([k, v]) => [k, v.get(ultimo)]);
  // a mesma parcela já pode estar adiante com a descrição um pouco diferente
  const soltos = [...parcelados].filter(([, p]) => ![...parcelados.values()]
    .some(o => o.categoria === p.categoria && o.total === p.total && o.atual > p.atual && o.r["Mês"] > p.r["Mês"]));

  const valorDe = r => (r["Confirmado"] ? r["Realizado"] : r["Orçado"]) || 0;
  const mesesEntre = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5)) - Number(a.slice(5));
  const dividaAcabou = (categoria, mes) => {
    for (const d of t["Dívidas"]) {
      if (semAcento(d["Categoria"]) !== categoria) continue;
      if (d["Situação"] === "Quitada") return true;
      const info = ultimoSaldo(t, d["ID"]);
      if (info && info["Parcelas restantes"] !== null) return mesesEntre(info["Mês"], mes) > info["Parcelas restantes"];
    }
    return false;
  };
  const doDizimo = (t["Categorias"].find(c => c["Tipo"] === "Saída" && eDizimo(c["Categoria"])) || {})["Categoria"] || "Dízimo";

  let saldo = saldoTotal(t);
  const saida = [];
  for (let n = 0; n < meses; n++) {
    const mes = mesMais(atual, n), lancados = t["Lançamentos"].filter(r => r["Mês"] === mes), itens = [];
    let receitas = 0;
    const somar = (tipo, descricao, categoria, origem, valor) => {
      if (valor) itens.push({ descricao: descricao || categoria, categoria, origem, valor: tipo === "Entrada" ? valor : -valor });
    };
    for (const r of lancados) if (!r["Confirmado"]) somar(r["Tipo"], r["Descrição"], r["Categoria"], "já lançado", r["Orçado"] || 0);
    const repetir = (r, origem) => {
      somar(r["Tipo"], r["Descrição"], r["Categoria"], origem, valorDe(r));
      if (r["Tipo"] === "Entrada" && semAcento(r["Categoria"]).startsWith("rec.")) receitas += valorDe(r);
    };
    // o lançado no mês vale mais que a repetição (parcela numerada não conta)
    const ja = new Set(lancados.filter(r => !temParcela(r).length).map(categoriaDe));
    for (const [k, linhas] of repetem) {
      if (!ja.has(k) && !dividaAcabou(k.slice(k.indexOf("|") + 1), mes)) linhas.forEach(r => repetir(r, "repete do último mês"));
    }
    const descritos = new Set(lancados.map(r => `${categoriaDe(r)}|${textoDe(r)}`));
    for (const [k, p] of soltos) {
      const passo = mesesEntre(p.r["Mês"], mes);
      if (passo > 0 && p.atual + passo <= p.total && !descritos.has(k)) repetir(p.r, `parcela ${p.atual + passo}/${p.total}`);
    }
    // cartão: por categoria, o maior entre o que já está na fatura e o orçamento (sem orçamento, o do último mês encerrado)
    const comOrcado = [...new Set(t["Cartão Orçamento"].map(r => r["Mês"]))];
    const base = comOrcado.includes(mes) ? mes : comOrcado.filter(m => m < atual).sort().pop();
    const orcado = new Map(t["Cartão Orçamento"].filter(r => r["Mês"] === base).map(r => [semAcento(r["Categoria"]), r["Orçado"] || 0]));
    const gasto = new Map();
    for (const r of compras(t, mes)) gasto.set(semAcento(r["Categoria"]), (gasto.get(semAcento(r["Categoria"])) || 0) + r["Valor"]);
    const faturas = faturasDoMes(t, mes);
    if (!(faturas.length && faturas.every(c => faturaPaga(t, mes, c)))) {
      let cartao = [...new Set([...orcado.keys(), ...gasto.keys()])]
        .reduce((s, k) => s + (orcado.has(k) ? Math.max(orcado.get(k), gasto.get(k) || 0) : gasto.get(k)), 0);
      const pago = faturas.reduce((s, c) => s + soma(t["Faturas"].filter(f => f["Fatura"] === mes && semAcento(f["Cartão"]) === semAcento(c)), f => f["Valor pago"]), 0);
      cartao = Math.max(0, cartao - pago);
      somar("Saída", "Cartão (faturas e orçamento)", "", "faturas e orçamento", centavos(cartao));
    }
    somar("Saída", "Dízimo das receitas previstas", doDizimo, "10% das receitas previstas", centavos(receitas / 10));
    if (!n) {
      const pendente = resumo(t, mes).pendencias;
      somar(pendente > 0 ? "Entrada" : "Saída", "Pendências de meses anteriores", "", "meses anteriores", Math.abs(pendente));
    }
    const entradas = itens.reduce((s, i) => s + Math.max(0, i.valor), 0);
    const saidas = -itens.reduce((s, i) => s + Math.min(0, i.valor), 0);
    saldo = centavos(saldo + entradas - saidas);
    itens.sort((a, b) => (a.valor < 0) - (b.valor < 0) || Math.abs(b.valor) - Math.abs(a.valor));
    saida.push({ mes, entradas: centavos(entradas), saidas: centavos(saidas), saldo, itens });
  }
  saida.forEach((l, n) => { l.podeAplicar = Math.max(0, Math.min(...saida.slice(n).map(x => x.saldo))); });
  return saida;
}

/** O saldo de uma aplicação no fim de cada um dos 12 meses até o escolhido. */
export function historicoDaAplicacao(t, nome, mes, hoje) {
  const atual = hoje.slice(0, 7);
  return Array.from({ length: 12 }, (_, i) => mesMais(mes, i - 11)).map(m => {
    const usado = m < atual ? m : atual;
    return { mes: m, total: saldoAplicacao(t, nome, usado === atual ? undefined : diaNoMes(usado, 31)) };
  });
}
