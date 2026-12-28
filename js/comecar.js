// Começar o mês: o que copiar do último mês usado. Mesmas regras do banco.py do computador.
// Contratos e dízimo entram sozinhos.
import { semAcento, centavos, mesDe, mesMais, diaNoMes, compras, emprestimo } from "./regras.js";
import { eDizimo, janelaDoMes, lancar, comprar, definirOrcado } from "./operacoes.js";

const PARCELA = /\((\d{1,3})\s*\/\s*(\d{1,3})\)/g;
const chave = (...partes) => partes.map(p => semAcento(p || "")).join("|");
const manual = r => !(r["Parte"] || r["Contrato"]);

export function mesAnteriorUsado(t, mes) {
  const meses = [...t["Lançamentos"].filter(manual), ...t["Cartão Orçamento"]].map(r => r["Mês"]).filter(m => m < mes);
  return meses.sort().pop() || null;
}

/** O mês ainda não foi começado: só tem o que entrou sozinho. */
export const faltaComecar = (t, mes) => !t["Lançamentos"].some(r => r["Mês"] === mes && manual(r)) && Boolean(mesAnteriorUsado(t, mes));

const mesesEntre = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5)) - Number(a.slice(5));

function dataNoNovoMes(t, data, origem, destino) {
  if (!data) return diaNoMes(destino, 31);
  const [inicio, fim] = janelaDoMes(t, destino), dia = Number(data.slice(8));
  const nova = diaNoMes(mesMais(destino, mesesEntre(origem, mesDe(data))), dia);
  return inicio <= nova && nova <= fim ? nova : diaNoMes(destino, dia);
}

export function proporMes(t, mes) {
  const origem = mesAnteriorUsado(t, mes), itens = [];
  if (!origem) return itens;
  // o que já existe no mês novo não volta a aparecer
  const ja = new Map();
  const contar = k => ja.set(k, (ja.get(k) || 0) + 1);
  for (const r of t["Lançamentos"]) if (r["Mês"] === mes) contar(chave(r["Tipo"], r["Categoria"], r["Descrição"]));
  for (const r of t["Cartão Compras"]) if (r["Fatura"] === mes) contar(chave("cartão", r["Cartão"], r["Categoria"], r["Descrição"]));
  const repetido = k => ja.get(k) ? (ja.set(k, ja.get(k) - 1), true) : false;

  for (const r of t["Lançamentos"]) {
    if (r["Mês"] !== origem || !manual(r) || eDizimo(r["Categoria"])) continue;
    let descricao = r["Descrição"] || "", marcado = Boolean(r["Fixo"]);
    const achados = [...descricao.matchAll(PARCELA)];
    if (achados.length) {
      const m = achados[achados.length - 1], atual = Number(m[1]), total = Number(m[2]);
      marcado = atual < total;
      if (marcado) descricao = descricao.slice(0, m.index) + `(${String(atual + 1).padStart(m[1].length, "0")}/${m[2]})` + descricao.slice(m.index + m[0].length);
    }
    if (repetido(chave(r["Tipo"], r["Categoria"], descricao))) continue;
    const pago = r["Confirmado"] && r["Realizado"] !== null;
    const reembolsado = t["Reembolsos"].filter(x => x["Lançamento"] === r["ID"]).reduce((s, x) => s + x["Valor"], 0);
    itens.push({ onde: "lançamento", tipo: r["Tipo"], categoria: r["Categoria"], descricao,
      valor: pago ? centavos(r["Realizado"] + reembolsado) : r["Orçado"] || 0, marcado, fixo: Boolean(r["Fixo"]),
      data: dataNoNovoMes(t, r["Data"], origem, mes), conta: r["Conta"], forma: r["Forma"] });
  }
  const comOrcado = new Set(t["Cartão Orçamento"].filter(r => r["Mês"] === mes).map(r => semAcento(r["Categoria"])));
  for (const r of t["Cartão Orçamento"]) {
    if (r["Mês"] === origem && !comOrcado.has(semAcento(r["Categoria"]))) {
      itens.push({ onde: "orçamento", categoria: r["Categoria"], descricao: "", valor: r["Orçado"] || 0, marcado: true, fixo: true });
    }
  }
  for (const r of compras(t, origem)) {
    if (!r["Fixo"] || (r["Parcelas"] || 1) > 1) continue;
    if (repetido(chave("cartão", r["Cartão"], r["Categoria"], r["Descrição"]))) continue;
    const data = r["Data"] ? diaNoMes(mesMais(mesDe(r["Data"]), mesesEntre(origem, mes)), Number(r["Data"].slice(8))) : null;
    itens.push({ onde: "cartão", categoria: r["Categoria"], descricao: r["Descrição"], valor: r["Valor"],
      marcado: true, fixo: true, cartao: r["Cartão"], data });
  }
  return itens;
}

/** O que o mês vai ter: o que está marcado, o que já existe (contratos) e o dízimo. */
export function totaisDaProposta(t, mes, itens) {
  const marcados = itens.filter(i => i.marcado && i.valor !== null);
  const linhas = t["Lançamentos"].filter(r => r["Mês"] === mes && r["Parte"] !== "Dízimo" && !emprestimo(r))
    .map(r => [r["Tipo"], r["Categoria"], (r["Confirmado"] ? r["Realizado"] : r["Orçado"]) || 0]);
  for (const i of marcados) if (i.onde === "lançamento") linhas.push([i.tipo, i.categoria, i.valor]);
  const somar = tipo => linhas.filter(l => l[0] === tipo).reduce((s, l) => s + l[2], 0);
  const receitas = somar("Entrada");
  let despesas = somar("Saída");

  // cartão: por categoria, o maior entre o orçado e as compras
  const orcado = new Map(), gasto = new Map();
  for (const r of t["Cartão Orçamento"]) if (r["Mês"] === mes) orcado.set(semAcento(r["Categoria"]), r["Orçado"] || 0);
  for (const r of compras(t, mes)) gasto.set(semAcento(r["Categoria"]), (gasto.get(semAcento(r["Categoria"])) || 0) + r["Valor"]);
  for (const i of marcados) {
    const destino = i.onde === "orçamento" ? orcado : i.onde === "cartão" ? gasto : null;
    if (destino) destino.set(semAcento(i.categoria), (destino.get(semAcento(i.categoria)) || 0) + i.valor);
  }
  for (const k of new Set([...orcado.keys(), ...gasto.keys()])) despesas += orcado.has(k) ? Math.max(orcado.get(k), gasto.get(k) || 0) : gasto.get(k);

  const linha = t["Lançamentos"].find(r => r["Mês"] === mes && r["Parte"] === "Dízimo");
  const aMao = linhas.some(l => l[0] === "Saída" && eDizimo(l[1]));
  if (linha && linha["Confirmado"]) despesas += linha["Realizado"] || 0;
  else if (!aMao) {
    const base = linhas.filter(l => l[0] === "Entrada" && semAcento(l[1]).startsWith("rec.")).reduce((s, l) => s + l[2], 0);
    const extra = t["Dízimo extra"].filter(r => r["Mês"] === mes).reduce((s, r) => s + (r["Valor"] || 0), 0);
    despesas += Math.max(0, centavos(base / 10) + extra);
  }
  return { receitas: centavos(receitas), despesas: centavos(despesas), resultado: centavos(receitas - despesas) };
}

/** Grava os itens marcados, com o valor que estiver neles. Tudo ou nada (dentro de mudar). */
export function criarMes(t, mes, itens) {
  if (itens.some(i => i.marcado && i.valor === null)) throw new Error("Há um valor inválido (em vermelho). Corrija antes de criar.");
  for (const i of itens) {
    if (!i.marcado) continue;
    if (i.onde === "orçamento") definirOrcado(t, mes, i.categoria, i.valor);
    else if (i.onde === "cartão") {
      comprar(t, { cartao: i.cartao, data: i.data || diaNoMes(mes, 1), categoria: i.categoria, descricao: i.descricao, valor: i.valor, fatura: mes });
      t["Cartão Compras"][t["Cartão Compras"].length - 1]["Fixo"] = true;
    } else {
      const id = lancar(t, { mes, data: i.data, tipo: i.tipo, categoria: i.categoria, descricao: i.descricao, valor: i.valor, conta: i.conta, forma: i.forma });
      t["Lançamentos"].find(r => r["ID"] === id)["Fixo"] = i.fixo;
    }
  }
}
