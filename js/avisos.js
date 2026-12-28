// Avisos ("Para conferir"): mesmas regras do banco.py do computador. Os vermelhos vêm primeiro.
import { semAcento, centavos, mesMais, diaNoMes, contas, saldo, faltaNaFatura, despesasPorGrupo, mesDe } from "./regras.js";
import { dizimo, janelaDoMes, datasDaFatura, excluir } from "./operacoes.js";
import { nomeDoContrato, contratoDe, receberParcela, ultimoSaldo } from "./contratos.js";

const DIAS_DE_AVISO = 5; // com quantos dias de antecedência avisar
const dataBR = d => d ? `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "";
const valorBR = v => (v < 0 ? "− " : "") + Math.abs(centavos(v || 0)).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const diasAte = (hoje, data) => Math.round((Date.parse(data) - Date.parse(hoje)) / 86400000);

export function recebimentosEmDobro(t) {
  const saida = [], usados = new Set(), parcelas = new Map();
  for (const r of t["Lançamentos"]) {
    if (!r["Contrato"] || !r["Parcela"] || r["Confirmado"]) continue;
    const k = `${r["Contrato"]}|${r["Parcela"]}|${r["Mês"]}`;
    if (!parcelas.has(k)) parcelas.set(k, []);
    parcelas.get(k).push(r);
  }
  for (const linhas of parcelas.values()) {
    const { "Contrato": contrato, "Parcela": parcela, "Mês": mes } = linhas[0];
    const total = linhas.reduce((s, r) => s + r["Orçado"], 0);
    const categorias = new Set(linhas.map(r => semAcento(r["Categoria"])));
    for (const r of t["Lançamentos"]) {
      if (usados.has(r["ID"]) || r["Contrato"] || r["Parte"] || r["Tipo"] !== "Entrada"
          || r["Mês"] !== mes || !categorias.has(semAcento(r["Categoria"]))) continue;
      const valor = (r["Confirmado"] ? r["Realizado"] : r["Orçado"]) || 0;
      const alvos = [total, ...linhas.filter(o => semAcento(o["Categoria"]) === semAcento(r["Categoria"])).map(o => o["Orçado"])];
      if (alvos.some(a => centavos(Math.abs(valor - a)) <= 1)) {
        usados.add(r["ID"]);
        saida.push({ contrato, parcela, lancamento: r["ID"] });
        break;
      }
    }
  }
  return saida;
}

/** Passa valor, dia e conta para a parcela e apaga o lançamento à mão. */
export function juntar(t, { contrato, parcela, lancamento }, hoje) {
  if (!recebimentosEmDobro(t).some(d => d.contrato === contrato && d.parcela === parcela && d.lancamento === lancamento)) {
    throw new Error("Esse recebimento em dobro não existe mais.");
  }
  const r = { ...t["Lançamentos"].find(x => x["ID"] === lancamento) };
  if (r["Confirmado"]) {
    for (const aba of ["Mov Aplicações", "Reembolsos", "Etapas contratos"]) {
      if (t[aba].some(x => x["Lançamento"] === lancamento)) throw new Error(`Esse lançamento está ligado a um registro de ${aba}.`);
    }
    t["Lançamentos"] = t["Lançamentos"].filter(x => x["ID"] !== lancamento);
    receberParcela(t, contrato, parcela, { valor: r["Realizado"], data: r["Data pagamento"] || r["Data"],
      conta: r["Conta"] || contratoDe(t, contrato)["Conta"] }, hoje);
  } else excluir(t, lancamento);
}

export function avisos(t, hoje) {
  const saida = [], mes = mesDe(hoje);
  const aviso = (cor, texto, ...alvo) => saida.push({ cor, texto, alvo });
  const nomeDe = r => r["Descrição"] || r["Categoria"];

  const atrasadas = new Map();
  for (const r of t["Lançamentos"]) {
    if (r["Confirmado"] || !r["Data"] || r["Data"] >= hoje) continue;
    if (r["Contrato"]) {
      const k = `${r["Contrato"]}|${r["Parcela"]}`;
      if (!atrasadas.has(k)) atrasadas.set(k, []);
      atrasadas.get(k).push(r);
    } else aviso("amarelo", `${nomeDe(r)}: ${dataBR(r["Data"])} sem confirmar`, "Lançamentos", r["ID"]);
  }
  for (const linhas of atrasadas.values()) {
    const { "Contrato": c, "Parcela": n } = linhas[0];
    aviso("vermelho", `${nomeDoContrato(t, c)}: parcela ${n} atrasada (${valorBR(linhas.reduce((s, r) => s + r["Orçado"], 0))})`, "Contratos", c);
  }

  const proximas = new Map(); // as parcelas de um contrato (juros e capital) saem num aviso só
  for (const r of t["Lançamentos"]) {
    if (r["Confirmado"] || !r["Data"]) continue;
    const dias = diasAte(hoje, r["Data"]);
    if (dias < 0 || dias > DIAS_DE_AVISO) continue;
    const k = r["Contrato"] ? `${r["Contrato"]}|${r["Parcela"]}` : `|${r["ID"]}`;
    if (!proximas.has(k)) proximas.set(k, []);
    proximas.get(k).push(r);
  }
  for (const linhas of [...proximas.values()].sort((a, b) => a[0]["Data"].localeCompare(b[0]["Data"]))) {
    const r = linhas[0], c = r["Contrato"], dias = diasAte(hoje, r["Data"]);
    const quando = dias === 0 ? "hoje" : dias === 1 ? "amanhã" : `em ${dias} dias`;
    const nome = c ? `${nomeDoContrato(t, c)}: parcela ${r["Parcela"]}` : nomeDe(r);
    aviso("amarelo", `${nome}: ${r["Tipo"] === "Entrada" ? "a receber" : "vence"} ${quando} (${valorBR(linhas.reduce((s, x) => s + (x["Orçado"] || 0), 0))})`,
      ...(c ? ["Contratos", c] : ["Lançamentos", r["ID"]]));
  }

  const faturas = new Map();
  for (const r of t["Cartão Compras"]) faturas.set(`${r["Fatura"]}|${semAcento(r["Cartão"])}`, [r["Fatura"], r["Cartão"]]);
  for (const k of [...faturas.keys()].sort()) {
    const [fatura, cartao] = faturas.get(k);
    if (!faltaNaFatura(t, fatura, cartao)) continue;
    let vence;
    try { vence = datasDaFatura(t, cartao, fatura)[1]; } catch { continue; }
    if (!vence) continue;
    if (vence < hoje) aviso("vermelho", `Fatura ${cartao} vencida em ${dataBR(vence)}`, "Faturas", fatura, cartao);
    else if (diasAte(hoje, vence) <= DIAS_DE_AVISO) aviso("amarelo", `Fatura ${cartao} vence em ${dataBR(vence)}`, "Faturas", fatura, cartao);
  }

  for (const c of contas(t)) if (saldo(t, c) < 0) aviso("vermelho", `Conta ${c} negativa`, "Contas", c);

  const gastos = new Map(despesasPorGrupo(t, mes).map(([g, v]) => [semAcento(g), v]));
  for (const l of t["Limites"]) {
    const limite = l["Limite"] || 0, gasto = gastos.get(semAcento(l["Grupo"])) || 0;
    if (limite <= 0 || gasto < limite * 0.85) continue;
    const estourou = gasto > limite;
    aviso(estourou ? "vermelho" : "amarelo", `Limite de ${l["Grupo"]} ${estourou ? "estourado" : "quase no fim"}`, "Limites", l["Grupo"]);
  }

  for (const d of recebimentosEmDobro(t)) {
    aviso("vermelho", `${nomeDoContrato(t, d.contrato)}: parcela ${d.parcela} recebida em dobro?`, "Dobro", d.contrato, d.parcela, d.lancamento);
  }

  const doDizimo = t["Lançamentos"].filter(r => r["Parte"] === "Dízimo");
  for (const m of [...new Set(doDizimo.map(r => r["Mês"]))].sort()) {
    const linha = doDizimo.find(r => r["Mês"] === m);
    const falta = linha["Confirmado"] ? Math.max(0, centavos(dizimo(t, m) - (linha["Realizado"] || 0))) : 0;
    if (falta) aviso("amarelo", `Dízimo de ${m.slice(5)}/${m.slice(0, 4)}: faltam ${valorBR(falta)}`, "Lançamentos", linha["ID"]);
  }

  for (const r of t["Lançamentos"]) {
    if (!r["Data"]) continue;
    const [de, ate] = janelaDoMes(t, r["Mês"]);
    if (r["Data"] < de || r["Data"] > ate) aviso("amarelo", `${nomeDe(r)}: data fora do mês`, "Lançamentos", r["ID"]);
  }

  for (const d of t["Dívidas"]) {
    if (d["Situação"] === "Quitada") continue;
    const info = ultimoSaldo(t, d["ID"]);
    if (!info) aviso("amarelo", `Dívida ${d["Nome"]} sem saldo informado`, "Dívidas", d["ID"]);
    else if (hoje >= diaNoMes(mesMais(mesDe(info["Data"]), 6), Number(info["Data"].slice(8)))) {
      aviso("amarelo", `Dívida ${d["Nome"]}: faz 6 meses sem conferir`, "Dívidas", d["ID"]);
    }
  }

  return saida.sort((a, b) => (a.cor !== "vermelho") - (b.cor !== "vermelho"));
}
