// Investimentos: contratos, parcelas, aplicações e dívidas.
import * as r from "./regras.js";
import * as o from "./operacoes.js";
import * as c from "./contratos.js";
import { historicoDeInvestimentos, historicoDaAplicacao, contratoValeEm } from "./anual.js";
import { CLASSES } from "./cadastros.js";
import { folha, calendario, dataNaFolha, listaDeCategorias, campoData, escolha, texto, campoValor, numero, dataBR, topo } from "./telas.js";

let app;
export const ligar = contexto => { app = contexto; };

const $ = s => app.tela.querySelector(s);
const todos = s => [...app.tela.querySelectorAll(s)];
const contas = () => r.contas(app.dados);
const selo = (feito, nome) => `<em class="selo ${feito ? "feito" : "falta"}">${feito ? "✓ " : ""}${nome}</em>`;
const linha = (atributos, nome, abaixo, direita) =>
  `<button class="registro" ${atributos}><span>${app.seguro(nome)}<small>${abaixo}</small></span><span class="direita">${direita}</span></button>`;
const guardar = f => todos(".formulario input, .formulario select").forEach(x => { f[x.id] = x.type === "checkbox" ? x.checked : x.value; });
const pintar = (titulo, corpo, direita) => {
  app.tela.innerHTML = `${topo(titulo, direita)}<main>${corpo}</main>`;
  $("#voltar").addEventListener("click", app.voltar);
};
const ligarData = (f, campo = "data") => $(`#${campo}`)?.addEventListener("click", () => {
  guardar(f);
  calendario(f[campo], d => { f[campo] = d; app.redesenhar(); });
});
async function tentar(acao, depois = app.voltar, como = app.salvar) {
  try { await como(acao); depois(); }
  catch (e) {
    const aviso = app.tela.querySelector(".painel .aviso") || $(".aviso");
    if (!aviso) return alert(e.message);
    aviso.textContent = e.message;
    aviso.scrollIntoView({ block: "center" });
  }
}
const perguntar = (pergunta, acao, depois = app.redesenhar) => { if (confirm(pergunta)) tentar(acao, depois); };

// igual ao perguntar, mas com o Desfazer depois
const apagar = (pergunta, acao, depois = app.redesenhar) => { if (confirm(pergunta)) tentar(acao, depois, app.excluir); };

const taxaBR = v => String(v).replace(".", ",");
const recebidas = lista => lista.filter(p => p.situacao === "Recebida" || p.situacao === "Recebida antes").length;

function resumoDoContrato(t, k) {
  if (k["Situação"] === "Renegociado") return "Renegociado";
  if (k["Tipo"] === "Só juros") return `Só juros · ${taxaBR(k["Taxa (% ao mês)"])}% ao mês`;
  return `Dia ${Number(k["1ª parcela"].slice(8))} · ${recebidas(c.parcelas(t, k["ID"]))} de ${k["Parcelas"]}`;
}

// ---------------------------------------------------------------- tela principal
const titulo = (nome, desenho, cor = "entra") => `<b class="titulo ${cor}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${desenho}"/></svg><span>${nome}</span></b>`;
const total = (nome, v, cor = "") => `<div class="linha forte"><span>${nome}</span><span class="${cor}">${app.dinheiro(v)}</span></div>`;
// a linha dos 12 meses, com o primeiro e o último mês embaixo
function grafico(meses, rotulo) {
  const valores = meses.map(m => m.total);
  const menor = Math.min(...valores), folga = Math.max(...valores) - menor || 1;
  const pontos = valores.map((v, i) => `${5 + i * 290 / 11},${90 - (v - menor) / folga * 75}`).join(" ");
  const nome = m => app.nomeDoMes(m.mes);
  return `<svg viewBox="0 0 300 100" role="img" aria-label="${rotulo}"><polyline points="${pontos}"/></svg>
    <div class="linha leve"><span>${nome(meses[0])}</span><span>${nome(meses[11])}</span></div>`;
}

function evolucao(t) {
  const meses = historicoDeInvestimentos(t, app.mes, app.hoje()), nome = m => app.nomeDoMes(m.mes);
  return `<section class="quadro evolucao"><b>Evolução do total (12 meses)</b>${grafico(meses, "Total investido nos últimos 12 meses")}
    ${[...meses].reverse().map(m => `<div class="registro"><span>${nome(m)}<small>${m.linhas.filter(l => l[1]).map(l => `${l[0]} ${app.dinheiro(l[1])}`).join(" · ")}</small></span><span class="direita">${app.dinheiro(m.total)}</span></div>`).join("")}</section>`;
}

/** Os números da tela no mês escolhido, como no computador. Mês futuro mostra os saldos de hoje. */
export function numerosDeInvestimentos(t, mes, hoje) {
  const atual = hoje.slice(0, 7), usado = mes < atual ? mes : atual, ate = usado === atual ? undefined : r.diaNoMes(usado, 31);
  const soma = (lista, f) => r.centavos(lista.reduce((s, x) => s + (f(x) || 0), 0));
  const contratos = t["Contratos"].filter(k => !ate || contratoValeEm(t, k, ate))
    .map(k => ({ k, saldo: !ate && k["Situação"] === "Renegociado" ? 0 : c.saldoDevedor(t, k["ID"], ate) }));
  // a próxima parcela em aberto de cada contrato
  for (const x of contratos) {
    const abertas = t["Lançamentos"].filter(l => l["Contrato"] === x.k["ID"] && l["Parcela"] && !l["Confirmado"]);
    const primeira = Math.min(...abertas.map(l => l["Parcela"])), dela = abertas.filter(l => l["Parcela"] === primeira);
    x.proxima = dela.length ? { data: dela[0]["Data"], valor: soma(dela, l => l["Orçado"]) } : null;
  }
  const rendeu = (nome, de = mes) => soma(t["Mov Aplicações"].filter(m => m["Tipo"] === "Rendimento" && r.mesDe(m["Data"]) === de
    && r.semAcento(m["Aplicação"]) === r.semAcento(nome)), m => m["Valor"]);
  const aplicacoes = t["Aplicações"].map(a => ({ nome: a["Aplicação"], classe: c.classeDe(t, a["Aplicação"]),
    saldo: c.saldoAplicacao(t, a["Aplicação"], ate), rendeu: rendeu(a["Aplicação"]) }));
  const capital = soma(contratos, x => x.saldo), aplicado = soma(aplicacoes, a => a.saldo), rendimento = soma(aplicacoes, a => a.rendeu);
  const noAno = soma(Array.from({ length: Number(mes.slice(5)) }, (_, i) => `${mes.slice(0, 4)}-${String(i + 1).padStart(2, "0")}`),
    m => soma(aplicacoes, a => rendeu(a.nome, m)));
  const linhas = t["Lançamentos"].filter(l => l["Mês"] === mes && l["Parte"] === "Juros");
  const juros = soma(linhas, l => l["Confirmado"] ? l["Realizado"] : l["Orçado"]);
  const recebido = soma(linhas.filter(l => l["Confirmado"]), l => l["Realizado"]);
  const total = r.centavos(capital + aplicado), antes = aplicado - rendimento;
  const tipos = [["Juros e capital", capital], ...CLASSES.map(n => [n, soma(aplicacoes.filter(a => a.classe === n), a => a.saldo)])];
  const dividas = t["Dívidas"].map(d => ({ d, saldo: c.saldoDivida(t, d["ID"], ate), faltam: c.ultimoSaldo(t, d["ID"], ate)?.["Parcelas restantes"] ?? null }));
  return { contratos, aplicacoes, dividas, tipos, total, capital, aplicado, rendimento, noAno, juros, recebido,
    porcento: antes ? 100 * rendimento / antes : 0 };
}

export function investimentos() {
  const t = app.dados, d = numerosDeInvestimentos(t, app.mes, app.hoje());
  const ativos = d.contratos.filter(x => x.saldo > 0), encerrados = d.contratos.filter(x => !(x.saldo > 0));
  const soma = lista => r.centavos(lista.reduce((s, v) => s + v, 0));
  const devido = soma(d.dividas.map(x => x.d["Situação"] === "Quitada" ? 0 : x.saldo || 0));
  const parte = v => `${d.total ? Math.round(100 * v / d.total) : 0}%`;
  const contrato = x => linha(`data-contrato="${x.k["ID"]}"`, c.nomeDoContrato(t, x.k["ID"]),
    resumoDoContrato(t, x.k) + (x.proxima ? `<br>próxima ${app.diaMes(x.proxima.data)} · ${app.dinheiro(x.proxima.valor)}` : ""), app.dinheiro(x.saldo));
  pintar("Investimentos", `
    <section class="quadro"><p class="leve meio">Total investido · ${app.nomeDoMes(app.mes)}</p><p class="grande meio">${app.dinheiro(d.total)}</p>
      <div class="dois centro2"><div>Rendimento no mês<b class="${d.rendimento < 0 ? "sai" : "entra"}">${app.dinheiro(d.rendimento)} · ${d.porcento.toFixed(2).replace(".", ",")}%</b><small>no ano ${app.dinheiro(d.noAno)}</small></div>
      <div>Juros do mês<b class="entra">${app.dinheiro(d.juros)}</b><small>recebido ${app.dinheiro(d.recebido)}</small></div></div></section>
    <section class="quadro"><b>Por tipo</b>${d.tipos.map(([nome, v]) => `<div class="linha"><span>${nome} · ${parte(v)}</span><span>${app.dinheiro(v)}</span></div>`).join("")}</section>
    <section class="quadro">${titulo("Juros e capital", "M12 4v10M8 10l4 4 4-4M5 19h14")}${ativos.map(contrato).join("") || '<p class="leve">Nenhum contrato em aberto.</p>'}
      ${total("Total", d.capital)}
      ${encerrados.length ? `<details><summary>Encerrados (${encerrados.length})</summary>${encerrados.map(contrato).join("")}</details>` : ""}</section>
    <section class="quadro">${titulo("Aplicações", "M4 16l6-6 4 4 6-7M15 7h5v5")}${d.aplicacoes.map(a => linha(`data-aplicacao="${app.seguro(a.nome)}"`, a.nome,
      `${a.classe}${a.rendeu ? ` · rendeu ${app.dinheiro(a.rendeu)}` : ""}`, app.dinheiro(a.saldo))).join("")
      || '<p class="leve">Nenhuma aplicação.</p>'}
      ${total(`Total · rendeu ${app.dinheiro(d.rendimento)}`, d.aplicado)}</section>
    <section class="quadro">${titulo("Dívidas", "M12 15V5M8 9l4-4 4 4M5 19h14", "sai")}${d.dividas.map(x => linha(`data-divida="${x.d["ID"]}"`, x.d["Nome"],
      x.d["Situação"] + (x.faltam === null || x.d["Situação"] === "Quitada" ? "" : ` · faltam ${x.faltam} parcelas`),
      x.saldo === null ? "sem saldo" : `<span class="sai">${app.dinheiro(x.d["Situação"] === "Quitada" ? 0 : x.saldo)}</span>`)).join("")
      || '<p class="leve">Nenhuma dívida cadastrada.</p>'}
      ${total("Total devido", devido, "sai")}</section>
    ${evolucao(t)}`,
    '<button id="novo-item" aria-label="Novo">+</button>');
  todos("[data-contrato]").forEach(b => b.addEventListener("click", () => app.ir({ nome: "contrato", id: Number(b.dataset.contrato) })));
  todos("[data-aplicacao]").forEach(b => b.addEventListener("click", () => app.ir({ nome: "aplicacao", aplicacao: b.dataset.aplicacao })));
  todos("[data-divida]").forEach(b => b.addEventListener("click", () => app.ir({ nome: "divida", id: Number(b.dataset.divida) })));
  $("#novo-item").addEventListener("click", () => {
    const fundo = folha('<b>Novo</b><button class="principal" data-novo="formContrato">Contrato</button><button class="principal" data-novo="novaDivida">Dívida</button>');
    fundo.querySelectorAll("[data-novo]").forEach(b => b.addEventListener("click", () => app.ir({ nome: b.dataset.novo })));
  });
}

// ---------------------------------------------------------------- um contrato
export function contrato(estado) {
  const t = app.dados, k = t["Contratos"].find(x => x["ID"] === estado.id);
  if (!k) return app.voltar();
  const id = k["ID"], lista = c.parcelas(t, id), saldo = c.saldoDevedor(t, id), ativo = k["Situação"] !== "Renegociado";
  // todas numa lista só, em ordem, como no computador
  const parcela = p => {
    const aberta = p.situacao === "A receber" || p.situacao === "Parcial";
    return linha(`data-parcela="${p.numero}"`, `Parcela ${p.numero}`,
      `${dataBR(p.data)}<br>juros ${app.dinheiro(p.juros)} · capital ${app.dinheiro(p.capital)}`,
      app.dinheiro(aberta ? p.aberto : p.recebido) + selo(!aberta, p.situacao));
  };
  const avulsas = c.linhasDoContrato(t, id).filter(x => !x["Parcela"]);
  const passos = k["Tipo"] === "Só juros" ? c.passos(t, id).reverse() : [];
  pintar(c.codigo(id), `
    <section class="quadro"><b>${app.seguro(k["Nome"])}</b>
      <p class="leve">${k["Tipo"]}${k["Tipo"] === "Só capital" ? "" : ` · ${taxaBR(k["Taxa (% ao mês)"])}% ao mês`} · ${app.dinheiro(k["Capital"])}${ativo ? "" : " · Renegociado"}</p>
      <div class="linha"><span>Saldo devedor</span><b class="grande">${app.dinheiro(saldo)}</b></div>
      ${k["Parcelas"] ? `<progress class="entra" max="${k["Parcelas"]}" value="${recebidas(lista)}"></progress><p class="leve">${recebidas(lista)} de ${k["Parcelas"]} parcelas recebidas</p>` : ""}
      ${k["Anotações"] ? `<p class="leve">${app.seguro(k["Anotações"])}</p>` : ""}</section>
    <section class="quadro"><b>Parcelas</b>${lista.map(parcela).join("") || '<p class="leve">Nenhuma parcela ainda.</p>'}</section>
    ${k["Tipo"] === "Só juros" && passos.length ? `<section class="quadro"><b>Passos</b><p class="leve">Toque para excluir.</p>${passos.map(e => linha(`data-etapa="${e["ID"]}"`, e["Tipo"],
      `${dataBR(e["Data"])}${e["Descrição"] ? " · " + app.seguro(e["Descrição"]) : ""}`, `${app.dinheiro(e["Valor"])}<small>restou ${app.dinheiro(e.restou)}</small>`)).join("")}</section>` : ""}
    ${k["Tipo"] !== "Só juros" && avulsas.length ? `<section class="quadro"><b>Capital devolvido</b><p class="leve">Toque para desfazer.</p>${avulsas.map(x => linha(`data-capital="${x["ID"]}"`, "Devolução de capital",
      dataBR(x["Data pagamento"] || x["Data"]), app.dinheiro(x["Realizado"]))).join("")}</section>` : ""}
    <section class="quadro">
      ${saldo > 0 && ativo ? '<button class="item" data-modo="receber">Receber capital</button>' : ""}
      ${k["Tipo"] === "Só juros" && ativo ? '<button class="item" data-modo="emprestar">Emprestar mais</button><button class="item" data-modo="antiga">Etapa antiga</button>' : ""}
      ${ativo ? '<button class="item" id="alterar">Alterar contrato</button><button class="item" id="renegociar">Renegociar</button>' : ""}
      <button class="item sai" id="excluir">Excluir contrato</button></section>`);
  todos("[data-parcela]").forEach(b => b.addEventListener("click", () => app.ir({ nome: "parcela", id, numero: Number(b.dataset.parcela) })));
  todos("[data-modo]").forEach(b => b.addEventListener("click", () => app.ir({ nome: "capital", id, modo: b.dataset.modo })));
  $("#alterar")?.addEventListener("click", () => app.ir({ nome: "formContrato", id }));
  $("#renegociar")?.addEventListener("click", () => app.ir({ nome: "formContrato", id, renegociar: true }));
  $("#excluir").addEventListener("click", () => apagar("Excluir este contrato e as parcelas dele?", x => c.excluirContrato(x, id), app.voltar));
  todos("[data-etapa]").forEach(b => b.addEventListener("click", () => apagar("Excluir este passo? Se ele mexeu em conta, o saldo volta.", x => c.excluirEtapa(x, Number(b.dataset.etapa)))));
  todos("[data-capital]").forEach(b => b.addEventListener("click", () => perguntar("Desfazer esta devolução de capital?", x => c.desfazerCapital(x, Number(b.dataset.capital)))));
}

// ---------------------------------------------------------------- uma parcela
export function parcela(estado) {
  const t = app.dados, id = estado.id;
  const p = t["Contratos"].some(x => x["ID"] === id) && c.parcelas(t, id).find(x => x.numero === estado.numero);
  if (!p) return app.voltar();
  const k = c.contratoDe(t, id), aReceber = p.situacao === "A receber" || p.situacao === "Parcial";
  const feitas = c.linhasDoContrato(t, id).filter(x => x["Parcela"] === p.numero && x["Confirmado"]);
  const f = estado.f ??= { valor: numero(p.aberto), data: app.hoje(), conta: k["Conta"] };
  const quebra = (nome, v, forte = "") => `<div class="linha ${forte}"><span>${nome}</span><span>${app.dinheiro(v)}</span></div>`;
  let corpo = `<b>${c.codigo(id)} · parcela ${p.numero}${k["Parcelas"] ? " de " + k["Parcelas"] : ""}</b><p class="leve">Vence ${dataBR(p.data)}</p>
    ${quebra("Juros", p.juros)}${quebra("Capital", p.capital)}${quebra("Parcela", p.valor, "forte")}`;
  if (feitas.length) corpo += `<p class="leve">Recebido ${app.dinheiro(p.recebido)} em ${dataBR(feitas[0]["Data pagamento"])} · ${app.seguro(feitas[0]["Conta"])}</p>`;
  if (p.situacao === "Recebida antes") corpo += '<p class="leve">Recebida antes de entrar no programa.</p>';
  if (aReceber) corpo += campoValor(f.valor, "Valor recebido") + campoData("data", "Data", f.data) + escolha("conta", "Conta", contas(), f.conta, "Escolher")
    + '<p class="leve">Se receber menos, o que faltar continua a receber.</p><p class="aviso" role="alert"></p><button class="principal" id="receber">Receber</button>';
  if (feitas.length) corpo += `<p class="aviso" role="alert"></p><button class="ligacao sai" id="desfazer">Desfazer o recebimento</button>`;
  pintar(aReceber ? "Receber parcela" : "Parcela", `<section class="quadro formulario">${corpo}</section>`);
  ligarData(f);
  $("#receber")?.addEventListener("click", () => { guardar(f); tentar(x => c.receberParcela(x, id, p.numero, f, app.hoje())); });
  $("#desfazer")?.addEventListener("click", () => perguntar("Desfazer o recebimento desta parcela? Juros e capital voltam juntos.", x => c.desfazerParcela(x, id, p.numero), app.voltar));
}

// ---------------------------------------------------------------- receber capital, emprestar mais, etapa antiga
export function capital(estado) {
  const t = app.dados, id = estado.id, modo = estado.modo;
  const titulo = { receber: "Receber capital", emprestar: "Emprestar mais", antiga: "Etapa antiga" }[modo];
  const f = estado.f ??= { valor: "", data: app.hoje(), conta: c.contratoDe(t, id)["Conta"], descricao: "", tipo: "Emprestou mais" };
  pintar(titulo, `<section class="quadro formulario"><b>${app.seguro(c.nomeDoContrato(t, id))}</b><p class="leve">Falta voltar ${app.dinheiro(c.saldoDevedor(t, id))}</p>
    ${modo === "antiga" ? '<p class="leve">Só registra o histórico: não mexe em nenhuma conta.</p>' + escolha("tipo", "O que aconteceu", ["Emprestou mais", "Devolveu capital", "Pagou juros"], f.tipo) : ""}
    ${campoValor(f.valor)}${campoData("data", "Data", f.data)}
    ${modo === "antiga" ? "" : escolha("conta", "Conta", contas(), f.conta, "Escolher")}
    ${modo === "receber" ? "" : texto("descricao", "Descrição", f.descricao)}
    <p class="aviso" role="alert"></p><button class="principal" id="salvar">Salvar</button></section>`);
  ligarData(f);
  $("#salvar").addEventListener("click", () => {
    guardar(f);
    const fazer = { receber: c.receberCapital, emprestar: c.emprestarMais, antiga: c.etapaAntiga }[modo];
    tentar(x => fazer(x, id, f));
  });
}

// ---------------------------------------------------------------- novo, alterar e renegociar
export function formContrato(estado) {
  const t = app.dados, { id, renegociar } = estado;
  if (!estado.f) {
    const base = id ? c.contratoDe(t, id) : t["Contratos"].at(-1);
    const dados = base ? c.dadosDoContrato(base) : {};
    const f = id ? dados : { conta: dados.conta, categoria_juros: dados.categoria_juros, categoria_capital: dados.categoria_capital };
    if (renegociar) Object.assign(f, { capital: c.saldoDevedor(t, id), primeira: "", recebidas_antes: "", emprestado_em: app.hoje() });
    estado.f = { ...f, nome: f.nome || "", tipo: f.tipo || c.TIPOS[0], capital: numero(f.capital), taxa: taxaBR(f.taxa || ""),
      parcelas: f.parcelas || "", primeira: f.primeira || "", recebidas_antes: f.recebidas_antes || "", anotacoes: f.anotacoes || "" };
  }
  const f = estado.f;
  const categoria = (campo, rotulo) => `<div class="campo"><label>${rotulo}</label><button type="button" data-categoria="${campo}">${app.seguro(f[campo] || "Escolher")}</button></div>`;
  pintar(renegociar ? "Renegociar" : id ? "Alterar contrato" : "Novo contrato", `<section class="quadro formulario">
    ${texto("nome", "Nome", f.nome)}${escolha("tipo", "Tipo", c.TIPOS, f.tipo)}
    ${texto("capital", "Capital", f.capital, 'inputmode="decimal"')}
    ${f.tipo === "Só capital" ? "" : texto("taxa", "Taxa (% ao mês)", f.taxa, 'inputmode="decimal"')}
    ${f.tipo === "Só juros" ? "" : texto("parcelas", "Parcelas", f.parcelas, 'inputmode="numeric"')}
    ${campoData("primeira", "1ª parcela", f.primeira)}${escolha("conta", "Conta", contas(), f.conta, "Escolher")}
    ${f.tipo === "Só capital" ? "" : categoria("categoria_juros", "Categoria dos juros")}${categoria("categoria_capital", "Categoria do capital")}
    ${texto("recebidas_antes", "Recebidas antes", f.recebidas_antes, 'placeholder="ex.: 1-13, 15"')}
    ${campoData("emprestado_em", "Emprestado em", f.emprestado_em)}${texto("anotacoes", "Anotações", f.anotacoes)}
    <p class="aviso" role="alert"></p><button class="principal" id="salvar">Salvar</button></section>`);
  ligarData(f, "primeira");
  ligarData(f, "emprestado_em");
  $("#tipo").addEventListener("change", () => { guardar(f); app.redesenhar(); });
  todos("[data-categoria]").forEach(b => b.addEventListener("click", () => {
    guardar(f);
    listaDeCategorias("Entrada", nome => { f[b.dataset.categoria] = nome; app.redesenhar(); });
  }));
  $("#salvar").addEventListener("click", () => {
    guardar(f);
    tentar(x => {
      if (renegociar) c.renegociar(x, id, f, app.hoje());
      else if (id) c.alterarContrato(x, id, f);
      else c.criarContrato(x, f);
    }, renegociar ? () => { app.voltar(); app.voltar(); } : app.voltar);
  });
}

// ---------------------------------------------------------------- aplicação
export function aplicacao(estado) {
  const t = app.dados, nome = estado.aplicacao;
  const movimentos = t["Mov Aplicações"].filter(m => r.semAcento(m["Aplicação"]) === r.semAcento(nome))
    .sort((a, b) => b["Data"].localeCompare(a["Data"]) || b["ID"] - a["ID"]);
  const rendeu = r.centavos(movimentos.filter(m => m["Tipo"] === "Rendimento" && r.mesDe(m["Data"]) === app.mes).reduce((s, m) => s + m["Valor"], 0));
  const f = estado.f ??= { movimento: "Aplicação", valor: "", data: app.hoje(), conta: "" };
  pintar("Aplicação", `
    <section class="quadro"><p class="leve meio">${app.seguro(nome)}</p><p class="grande meio">${app.dinheiro(c.saldoAplicacao(t, nome))}</p>
      <p class="leve meio">Rendeu em ${app.nomeDoMes(app.mes)}: ${app.dinheiro(rendeu)}</p>
      <button class="ligacao meio largo" id="informar">Informar saldo do extrato</button></section>
    <section class="quadro formulario">${escolha("movimento", "O que foi", ["Aplicação", "Resgate", "Rendimento"], f.movimento)}
      ${campoValor(f.valor)}${campoData("data", "Data", f.data)}
      ${f.movimento === "Rendimento" ? "" : escolha("conta", "Conta", contas(), f.conta, "Escolher")}
      <p class="aviso" role="alert"></p><button class="principal" id="salvar">Salvar</button></section>
    <section class="quadro evolucao"><b>Evolução do saldo (12 meses)</b>${grafico(historicoDaAplicacao(t, nome, app.mes, app.hoje()), "Saldo nos últimos 12 meses")}</section>
    <section class="quadro"><b>Movimentos</b>${movimentos.slice(0, 30).map(m => linha(`data-movimento="${m["ID"]}"`, m["Tipo"],
      `${dataBR(m["Data"])}${m["Conta"] ? " · " + app.seguro(m["Conta"]) : ""}`, app.dinheiro(m["Valor"]))).join("") || '<p class="leve">Nenhum movimento.</p>'}</section>`);
  ligarData(f);
  $("#movimento").addEventListener("change", () => { guardar(f); app.redesenhar(); });
  $("#salvar").addEventListener("click", () => {
    guardar(f);
    tentar(x => o.movimentarAplicacao(x, { data: f.data, aplicacao: nome, tipo: f.movimento, valor: f.valor, conta: f.conta }),
      () => { f.valor = ""; app.redesenhar(); });
  });
  todos("[data-movimento]").forEach(b => b.addEventListener("click", () => apagar("Excluir este movimento?", x => c.excluirMovimento(x, Number(b.dataset.movimento)))));
  $("#informar").addEventListener("click", () => {
    const fundo = folha(`<b>Saldo no extrato</b><p class="leve">A diferença vira rendimento.</p>
      <div class="campo"><label for="extrato">Saldo</label><input id="extrato" type="text" inputmode="decimal" autocomplete="off"></div>
      ${campoData("dia", "Data", app.hoje())}
      <p class="aviso" role="alert"></p><button class="principal" id="gravar">Guardar</button>`);
    const dia = dataNaFolha(fundo, "dia", app.hoje());
    fundo.querySelector("#gravar").addEventListener("click", () =>
      tentar(x => c.informarSaldoAplicacao(x, nome, fundo.querySelector("#extrato").value, dia()), app.redesenhar));
  });
}

// ---------------------------------------------------------------- dívidas
export function divida(estado) {
  const t = app.dados, d = t["Dívidas"].find(x => x["ID"] === estado.id);
  if (!d) return app.voltar();
  const id = d["ID"], saldo = c.saldoDivida(t, id), info = c.ultimoSaldo(t, id), quitada = d["Situação"] === "Quitada";
  pintar("Dívida", `
    <section class="quadro"><p class="leve meio">${app.seguro(d["Nome"])} · ${d["Situação"]}</p>
      <p class="grande meio">${saldo === null ? "sem saldo" : app.dinheiro(saldo)}</p>
      <p class="leve meio">${info ? `Informado em ${dataBR(info["Data"])}${info["Parcelas restantes"] === null ? "" : ` · faltam ${info["Parcelas restantes"]} parcelas`}` : "Informe o saldo que o banco mostra."}</p>
      <p class="leve meio">Parcelas em ${app.seguro(d["Categoria"])}${d["Categoria extra"] ? ` · amortização em ${app.seguro(d["Categoria extra"])}` : ""}</p>
      ${d["Anotações"] ? `<p class="leve meio">${app.seguro(d["Anotações"])}</p>` : ""}
      <button class="principal" id="informar">Informar saldo</button></section>
    <section class="quadro">${d["Categoria extra"] && !quitada ? '<button class="item" id="amortizar">Amortizar</button>' : ""}
      <button class="item" id="quitar">${quitada ? "Voltar para ativa" : "Marcar como quitada"}</button>
      <button class="item sai" id="excluir">Excluir dívida</button></section>`);
  $("#informar").addEventListener("click", () => {
    const fundo = folha(`<b>Saldo da dívida</b>
      <div class="campo"><label for="saldo">Saldo</label><input id="saldo" type="text" inputmode="decimal" autocomplete="off"></div>
      <div class="campo"><label for="restantes">Parcelas que faltam</label><input id="restantes" type="text" inputmode="numeric" autocomplete="off"></div>
      ${campoData("dia", "Data", app.hoje())}
      <p class="aviso" role="alert"></p><button class="principal" id="gravar">Guardar</button>`);
    const dia = dataNaFolha(fundo, "dia", app.hoje());
    fundo.querySelector("#gravar").addEventListener("click", () => tentar(x => c.informarSaldoDivida(x, id,
      { saldo: fundo.querySelector("#saldo").value, restantes: fundo.querySelector("#restantes").value, data: dia() }), app.redesenhar));
  });
  $("#amortizar")?.addEventListener("click", () => {
    const fundo = folha(`<b>Amortizar</b><p class="leve">Entra como despesa paga no dia escolhido.</p>
      <div class="campo"><label for="quanto">Valor</label><input id="quanto" type="text" inputmode="decimal" autocomplete="off"></div>
      ${campoData("dia", "Data", app.hoje())}${escolha("de-conta", "Conta", contas(), "", "Escolher")}${escolha("forma", "Forma", o.FORMAS, "Boleto")}
      <p class="aviso" role="alert"></p><button class="principal" id="gravar">Amortizar</button>`);
    const dia = dataNaFolha(fundo, "dia", app.hoje());
    const mesDoDia = () => { const meses = o.mesesPossiveis(app.dados, dia()); return meses.includes(app.mes) ? app.mes : meses[0]; };
    fundo.querySelector("#gravar").addEventListener("click", () => tentar(x => c.amortizar(x, id, { data: dia(),
      valor: fundo.querySelector("#quanto").value, conta: fundo.querySelector("#de-conta").value, forma: fundo.querySelector("#forma").value }, mesDoDia()), app.redesenhar));
  });
  $("#quitar").addEventListener("click", () => tentar(x => c.situacaoDivida(x, id, !quitada), app.redesenhar));
  $("#excluir").addEventListener("click", () => apagar("Excluir esta dívida e os saldos informados?", x => c.excluirDivida(x, id), app.voltar));
}

export function novaDivida(estado) {
  const f = estado.f ??= { nome: "", categoria: "", categoria_extra: "", taxa: "", anotacoes: "" };
  const categoria = (campo, rotulo) => `<div class="campo"><label>${rotulo}</label><button type="button" data-categoria="${campo}">${app.seguro(f[campo] || "Escolher")}</button></div>`;
  pintar("Nova dívida", `<section class="quadro formulario">${texto("nome", "Nome", f.nome)}
    ${categoria("categoria", "Categoria das parcelas")}${categoria("categoria_extra", "Categoria das amortizações")}
    ${texto("taxa", "Taxa (% ao mês)", f.taxa, 'inputmode="decimal"')}${texto("anotacoes", "Anotações", f.anotacoes)}
    <p class="aviso" role="alert"></p><button class="principal" id="salvar">Salvar</button></section>`);
  todos("[data-categoria]").forEach(b => b.addEventListener("click", () => {
    guardar(f);
    listaDeCategorias("Saída", nome => { f[b.dataset.categoria] = nome; app.redesenhar(); });
  }));
  $("#salvar").addEventListener("click", () => { guardar(f); tentar(x => c.adicionarDivida(x, f)); });
}
