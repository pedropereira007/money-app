// Imposto de Renda: tudo pelo dia em que o dinheiro entrou ou saiu. Mesmas regras do banco.py do computador.
import { semAcento, centavos, contas, saldo, compras, totalFatura } from "./regras.js";
import { saldoAplicacao, saldoDevedor, saldoDivida, nomeDoContrato } from "./contratos.js";
import { contratoValeEm } from "./anual.js";

export function imposto(t, ano) {
  const inicio = `${ano}-01-01`, fim = `${ano}-12-31`, dentro = d => Boolean(d) && d >= inicio && d <= fim;
  const rendimentos = new Map(), juros = new Map(), aplicacoes = new Map(), outras = new Map(), despesas = new Map();
  const somar = (onde, k, v) => onde.set(k, centavos((onde.get(k) || 0) + v));
  const receita = c => semAcento(c).startsWith("rec.");

  for (const r of t["Lançamentos"]) {
    const data = r["Data pagamento"] || r["Data"];
    if (!r["Confirmado"] || !dentro(data) || !r["Realizado"]) continue;
    const mensal = () => somar(rendimentos, `${data.slice(5, 7)}|${r["Categoria"]}`, r["Realizado"]);
    if (r["Contrato"]) {
      if (r["Parte"] === "Juros") {
        somar(juros, nomeDoContrato(t, r["Contrato"]), r["Realizado"]);
        if (receita(r["Categoria"])) mensal();
      }
    } else if (r["Tipo"] === "Saída") somar(despesas, r["Categoria"], r["Realizado"]);
    else if (receita(r["Categoria"])) mensal();
    else somar(outras, r["Categoria"], r["Realizado"]);
  }
  // cartão: o valor pago, repartido entre as categorias da fatura
  for (const p of t["Faturas"]) {
    const total = totalFatura(t, p["Fatura"], p["Cartão"]);
    if (!dentro(p["Data pagamento"]) || !(total > 0)) continue;
    for (const c of compras(t, p["Fatura"]).filter(c => semAcento(c["Cartão"]) === semAcento(p["Cartão"]))) {
      somar(despesas, c["Categoria"], c["Valor"] * (p["Valor pago"] || 0) / total);
    }
  }
  for (const m of t["Mov Aplicações"]) if (m["Tipo"] === "Rendimento" && dentro(m["Data"])) somar(aplicacoes, m["Aplicação"], m["Valor"]);

  const bens = new Map();
  for (const a of [ano - 1, ano]) {
    const d = `${a}-12-31`;
    const guardar = (tipo, nome, v) => {
      const k = `${tipo}|${nome}`;
      if (!bens.has(k)) bens.set(k, { tipo, nome, v: {} });
      bens.get(k).v[a] = v;
    };
    for (const c of contas(t)) guardar("Conta", c, saldo(t, c, d));
    for (const x of t["Aplicações"]) guardar("Aplicação", x["Aplicação"], saldoAplicacao(t, x["Aplicação"], d));
    for (const c of t["Contratos"]) guardar("A receber", nomeDoContrato(t, c["ID"]), contratoValeEm(t, c, d) ? saldoDevedor(t, c["ID"], d) : 0);
    for (const x of t["Dívidas"]) guardar("Dívida", x["Nome"], saldoDivida(t, x["ID"], d) || 0);
  }
  const lista = m => [...m].sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  return {
    ano, bens: [...bens.values()],
    rendimentos: lista(rendimentos).map(([k, v]) => [Number(k.slice(0, 2)), k.slice(3), v]),
    juros: lista(juros), aplicacoes: lista(aplicacoes), outras: lista(outras), despesas: lista(despesas),
  };
}

/** As linhas da planilha "Resumo AAAA", na mesma ordem do computador. */
export function linhasDoImposto(d) {
  const { ano } = d, linhas = [["Confira com um contador"]];
  const bloco = (titulo, cabecalho, corpo) => linhas.push([], [{ n: titulo }], cabecalho, ...corpo);
  bloco("Bens e dívidas em 31/12", ["Tipo", "Nome", String(ano - 1), String(ano)],
    d.bens.map(b => [b.tipo, b.nome, { v: b.v[ano - 1] || 0 }, { v: b.v[ano] || 0 }]));
  bloco("Rendimentos (Rec.) mês a mês", ["Mês", "Categoria", "Valor"],
    d.rendimentos.map(([m, c, v]) => [`${String(m).padStart(2, "0")}/${ano}`, c, { v }]));
  for (const [titulo, chave] of [["Juros por contrato", "juros"], ["Rendimento das aplicações", "aplicacoes"],
    ["Outras entradas", "outras"], ["Despesas por categoria", "despesas"]]) {
    bloco(titulo, ["Nome", "Valor"], d[chave].map(([n, v]) => [n, { v }]));
  }
  return linhas;
}
