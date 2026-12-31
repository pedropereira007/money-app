// Lançar, Movimentos, Extrato e o detalhe de um lançamento.
import { avisos } from "./avisos.js";
import * as r from "./regras.js";
import * as o from "./operacoes.js";
import * as ct from "./contratos.js";
import * as cm from "./comecar.js";
import { icone } from "./icones.js";

/** app = { dados, mes, hoje(), ir(sub), voltar(), salvar(acao), tela, dinheiro, seguro, diaMes, nomeDoMes } */
let app;
export const ligar = contexto => { app = contexto; };

const $ = s => app.tela.querySelector(s);
const todos = s => [...app.tela.querySelectorAll(s)];
export const dataBR = d => d ? `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "Escolher";
export const topo = (titulo, direita = "<span></span>") => `<header class="topo"><button id="voltar"><b>‹ Voltar</b></button>${titulo}${direita}</header>`;
const LAPIS = '<button id="lapis" aria-label="Editar a compra toda"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3"/></svg></button>';
// "Desp. Lazer" vira "Lazer" na linha de baixo
const curta = c => app.seguro(String(c || "").replace(/^(Desp|Rec)\.\s*/, ""));
const linhaValor = v => `<span class="${v < 0 ? "sai" : "entra"}">${app.dinheiro(v)}</span>`;

// ---------------------------------------------------------------- peças: calendário e listas
export function folha(html) {
  const fundo = document.createElement("div");
  fundo.className = "fundo";
  fundo.innerHTML = `<div class="painel"><button class="fechar" aria-label="Fechar">×</button>${html}</div>`;
  fundo.addEventListener("click", e => { if (e.target === fundo || e.target.closest(".fechar")) fundo.remove(); });
  app.tela.append(fundo);
  return fundo;
}

export const botaoMes = nome => `<button type="button" id="escolher-mes" class="escolher">${nome}</button>`;
export const botaoAno = ano => `<button type="button" id="escolher-ano" class="escolher">${ano}</button>`;
export const topoDoMes = nome => `<header class="topo"><span></span>${botaoMes(nome)}<span></span></header>`;

// roleta de mês e ano ("AAAA-MM"), ou só de ano (número)
export function roleta(marcado, escolher) {
  const soAno = typeof marcado === "number";
  const ano = soAno ? marcado : Number(marcado.slice(0, 4)), hoje = Number(app.hoje().slice(0, 4));
  const de = Math.min(ano, hoje) - 10, anos = Array.from({ length: Math.max(ano, hoje) + 11 - de }, (_, i) => de + i);
  const nomes = Array.from({ length: 12 }, (_, i) => app.nomeDoMes(`2000-${String(i + 1).padStart(2, "0")}`).split(" ")[0]);
  const coluna = (id, rotulo, itens) => `<div id="${id}" role="group" aria-label="${rotulo}">${itens.map(x => `<button type="button">${x}</button>`).join("")}</div>`;
  const fundo = folha(`<b>${soAno ? "Escolher o ano" : "Escolher o mês"}</b><div class="roleta">
    ${soAno ? "" : coluna("roda-mes", "Mês", Array(21).fill(nomes).flat())}${coluna("roda-ano", "Ano", anos)}</div>
    <button class="principal" id="pronto">Pronto</button>`);
  const rodaMes = fundo.querySelector("#roda-mes"), rodaAno = fundo.querySelector("#roda-ano");
  const posicao = roda => Math.max(0, Math.min(roda.children.length - 1, Math.round(roda.scrollTop / 40)));
  for (const roda of [rodaMes, rodaAno].filter(Boolean)) {
    const marcar = () => [...roda.children].forEach((x, i) => x.classList.toggle("meio", i === posicao(roda)));
    roda.scrollTop = (roda === rodaAno ? ano - de : 120 + Number(marcado.slice(5)) - 1) * 40;
    roda.addEventListener("scroll", marcar);
    roda.addEventListener("click", e => {
      const i = [...roda.children].indexOf(e.target);
      if (i >= 0) roda.scrollTo({ top: i * 40, behavior: "smooth" });
    });
    marcar();
  }
  // passando de Dezembro para Janeiro (ou voltando), o ano acompanha
  if (rodaMes) {
    let volta = Math.floor(posicao(rodaMes) / 12);
    rodaMes.addEventListener("scroll", () => {
      const agora = Math.floor(posicao(rodaMes) / 12);
      if (agora === volta) return;
      rodaAno.scrollTop = (posicao(rodaAno) + agora - volta) * 40;
      volta = agora;
    });
  }
  fundo.querySelector("#pronto").addEventListener("click", () => {
    // ler antes de fechar: fora da tela a rolagem volta a zero
    const a = anos[posicao(rodaAno)], m = soAno ? 0 : posicao(rodaMes) % 12 + 1;
    fundo.remove();
    escolher(soAno ? a : `${a}-${String(m).padStart(2, "0")}`);
  });
}

export function calendario(marcada, escolher) {
  let mes = r.mesDe(marcada || app.hoje());
  const fundo = folha('<div class="cal"></div>'), caixa = fundo.querySelector(".cal");
  const desenhar = () => {
    const [a, m] = mes.split("-").map(Number);
    const vazios = new Date(a, m - 1, 1).getDay(), dias = new Date(a, m, 0).getDate();
    const celulas = "<span></span>".repeat(vazios) + Array.from({ length: dias }, (_, i) => {
      const d = r.diaNoMes(mes, i + 1);
      return `<button data-dia="${d}" class="${d === marcada ? "marcado" : d === app.hoje() ? "hoje" : ""}">${i + 1}</button>`;
    }).join("");
    caixa.innerHTML = `<div class="calmes">${botaoMes(app.nomeDoMes(mes))}</div><div class="dias">${[..."DSTQQSS"].map(x => `<i>${x}</i>`).join("")}${celulas}</div>`;
  };
  caixa.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (b?.id === "escolher-mes") roleta(mes, m => { mes = m; desenhar(); });
    else if (b?.dataset.dia) { fundo.remove(); escolher(b.dataset.dia); }
  });
  desenhar();
}

export function listaDeCategorias(tipo, escolher) {
  const lista = o.categorias(app.dados, tipo, app.hoje());
  const fundo = folha('<input type="text" class="busca" placeholder="Buscar categoria"><div class="opcoes"></div>');
  const caixa = fundo.querySelector(".opcoes"), busca = fundo.querySelector(".busca");
  const mostrar = () => {
    const q = r.semAcento(busca.value);
    caixa.innerHTML = lista.filter(c => !q || r.semAcento(c["Categoria"]).includes(q) || r.semAcento(c["Grupo"]).includes(q))
      .map(c => `<button data-nome="${app.seguro(c["Categoria"])}">${app.seguro(c["Categoria"])}<small>${app.seguro(c["Grupo"])}</small></button>`).join("");
  };
  busca.addEventListener("input", mostrar);
  caixa.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (b) { fundo.remove(); escolher(b.dataset.nome); }
  });
  mostrar();
}

/** Liga o botão de data de uma folha; devolve a função que lê o dia escolhido. */
export function dataNaFolha(fundo, id, data, mudou) {
  const botao = fundo.querySelector(`#${id}`);
  botao.addEventListener("click", () => calendario(data, d => { data = d; botao.textContent = dataBR(d); mudou?.(); }));
  return () => data;
}

export const campoData = (id, rotulo, data) => `<div class="campo"><label>${rotulo}</label><button type="button" id="${id}">${dataBR(data)}</button></div>`;
export const escolha = (id, rotulo, opcoes, atual, vazio = "") => `<div class="campo"><label for="${id}">${rotulo}</label><select id="${id}">
  ${vazio ? `<option value="">${vazio}</option>` : ""}${opcoes.map(x => `<option ${x === atual ? "selected" : ""}>${app.seguro(x)}</option>`).join("")}</select></div>`;
export const texto = (id, rotulo, valor, extra = "") => `<div class="campo"><label for="${id}">${rotulo}</label><input id="${id}" type="text" autocomplete="off" value="${app.seguro(valor)}" ${extra}></div>`;
export const campoValor = (valor, rotulo = "Valor") => `<div class="campo valor"><label for="valor">${rotulo}</label><input id="valor" type="text" inputmode="decimal" placeholder="0,00" autocomplete="off" value="${valor}"></div>`;
export const numero = v => v ? v.toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "";
const contas = () => r.contas(app.dados);
const aplicacoes = () => app.dados["Aplicações"].map(a => a["Aplicação"]);

async function tentar(acao, depois = app.voltar) {
  try { await app.salvar(acao); depois(); }
  catch (e) { $(".aviso").textContent = e.message; $(".aviso").scrollIntoView({ block: "center" }); }
}

// ---------------------------------------------------------------- lançar e alterar
export function lancar(estado) {
  const TIPOS = ["Despesa", "Receita", "Cartão", "Transf.", "Aplicação"];
  const f = estado.f ??= { valor: "", data: app.hoje(), mes: null, categoria: "", descricao: "", paguei: false,
    conta: "", forma: "", de: "", para: "", aplicacao: "", movimento: "Aplicação" };
  estado.tipo ??= "Despesa";
  const tipo = estado.tipo === "Receita" ? "Entrada" : "Saída";
  const meses = o.mesesPossiveis(app.dados, f.data);
  if (!meses.includes(f.mes)) f.mes = meses.includes(app.mes) ? app.mes : meses[0];
  const doLancamento = estado.tipo === "Despesa" || estado.tipo === "Receita";
  const investe = () => o.tipoDeAplicacao(app.dados, { "Tipo": tipo, "Categoria": f.categoria });

  let corpo;
  if (estado.tipo === "Cartão") {
    const cartoes = app.dados["Cartões"].map(c => c["Cartão"]);
    if (!cartoes.includes(f.cartao)) f.cartao = cartoes[0] || "";
    f.parcelas ||= 1;
    const sugerida = f.cartao ? o.faturaSugerida(app.dados, f.cartao, f.data) : r.mesDe(f.data);
    const fatura = f.fatura || sugerida;
    const meses = [...new Set([fatura, ...[-1, 0, 1, 2, 3].map(n => r.mesMais(sugerida, n)),
      ...(estado.id ? [-3, -2, -1, 1, 2, 3].map(n => r.mesMais(fatura, n)) : [])])].sort();
    const info = estado.id ? o.compraInteira(app.dados, estado.id) : null;
    const pagas = estado.toda && info.pagas.length ? `<p class="aviso">Já paga: parcela ${info.pagas.map(x => x["Parcela"] || 1).join(", ")}. Se salvar, ela também muda.</p>` : "";
    corpo = pagas + campoValor(f.valor, estado.toda ? "Valor total" : "Valor") + campoData("data", "Data da compra", f.data)
      + escolha("cartao", "Cartão", cartoes, f.cartao)
      + `<div class="campo"><label for="fatura">${estado.toda && info.parcelas > 1 ? `Fatura da parcela ${info.primeira}` : "Fatura"}</label><select id="fatura">${meses.map(m =>
          `<option value="${m}" ${m === fatura ? "selected" : ""}>${app.nomeDoMes(m)}</option>`).join("")}</select></div>`
      + (estado.id && !estado.toda ? "" : `<div class="campo"><label for="parcelas">Parcelas</label><select id="parcelas">${Array.from({ length: 48 }, (_, i) =>
          `<option ${i + 1 === Number(f.parcelas) ? "selected" : ""}>${i + 1}</option>`).join("")}</select></div><p class="leve" id="frase"></p>`)
      + `<div class="campo"><label>Categoria</label><button type="button" id="categoria">${app.seguro(f.categoria || "Escolher")}</button></div>`
      + texto("descricao", "Descrição", f.descricao)
      + `<label class="linha">É um estorno<input type="checkbox" id="estorno" ${f.estorno ? "checked" : ""}></label>`
      + (estado.id ? `<label class="linha">Repete todo mês<input type="checkbox" id="fixo" ${f.fixo ? "checked" : ""}></label>` : "")
      + `<p class="aviso" role="alert"></p><button class="principal" id="salvar">Salvar</button>
      ${!estado.id ? '<button class="ligacao" id="outro">Salvar e lançar outro</button>' : estado.toda ? "" : '<button class="ligacao sai" id="apagar">Excluir</button>'}`;
  } else {
    corpo = campoValor(f.valor) + campoData("data", "Data", f.data);
    if (doLancamento) {
      if (meses.length > 1) corpo += `<div class="campo"><label>Entra no mês de</label><button type="button" id="mes">${app.nomeDoMes(f.mes)} ⇄</button></div>`;
      corpo += `<div class="campo"><label>Categoria</label><button type="button" id="categoria">${app.seguro(f.categoria || "Escolher")}</button></div>`
        + texto("descricao", "Descrição", f.descricao);
      if (!estado.id) corpo += `<div class="chips"><button type="button" data-paguei="1" aria-pressed="${f.paguei}">${tipo === "Entrada" ? "Já recebi" : "Já paguei"}</button>
        <button type="button" data-paguei="0" aria-pressed="${!f.paguei}">${tipo === "Entrada" ? "Vou receber" : "Vou pagar"}</button></div>`;
      corpo += escolha("conta", "Conta", contas(), f.conta, "Escolher") + escolha("forma", "Forma", o.FORMAS, f.forma, "Escolher");
      if (!estado.id && f.paguei && investe()) corpo += escolha("aplicacao", "Aplicação", aplicacoes(), f.aplicacao, "Nenhuma");
    } else if (estado.tipo === "Transf.") {
      corpo += escolha("de", "De", contas(), f.de, "Escolher") + escolha("para", "Para", contas(), f.para, "Escolher")
        + texto("descricao", "Descrição", f.descricao);
    } else {
      corpo += escolha("movimento", "O que foi", ["Aplicação", "Resgate", "Rendimento"], f.movimento)
        + escolha("aplicacao", "Aplicação", aplicacoes(), f.aplicacao, "Escolher")
        + (f.movimento === "Rendimento" ? "" : escolha("conta", "Conta", contas(), f.conta, "Escolher"));
    }
    corpo += `<p class="aviso" role="alert"></p><button class="principal" id="salvar">Salvar</button>
      ${estado.id ? "" : '<button class="ligacao" id="outro">Salvar e lançar outro</button>'}`;
  }
  const parcela = estado.tipo === "Cartão" && estado.id && !estado.toda ? app.dados["Cartão Compras"].find(x => x["ID"] === estado.id) : null;
  const titulo = !estado.id ? "Lançar" : estado.toda ? "Compra toda" : parcela?.["Parcelas"] > 1 ? `Parcela ${parcela["Parcela"]} de ${parcela["Parcelas"]}` : "Alterar";
  app.tela.innerHTML = `${topo(titulo, parcela ? LAPIS : undefined)}<main><section class="quadro formulario">
    ${estado.id ? "" : `<div class="tipos">${TIPOS.map(t => `<button type="button" data-tipo="${t}" aria-pressed="${t === estado.tipo}">${t}</button>`).join("")}</div>`}
    ${corpo}</section></main>`;

  const guardar = () => todos(".formulario input, .formulario select").forEach(c => { f[c.id] = c.type === "checkbox" ? c.checked : c.value; });
  // a fatura acompanha a data e o cartão até o dono escolher outra
  $("#fatura")?.addEventListener("change", () => { f.faturaEscolhida = true; });
  ["#cartao"].forEach(s => $(s)?.addEventListener("change", () => { guardar(); if (!f.faturaEscolhida) f.fatura = ""; app.redesenhar(); }));
  const frase = () => {
    const p = $("#frase");
    if (!p) return;
    try {
      const v = o.dividir(o.lerValor($("#valor").value), Number($("#parcelas").value));
      const n = x => app.dinheiro(x);
      p.textContent = v.length === 1 ? "" : v[0] === v[1] ? `${v.length} de ${n(v[0])}` : `1 de ${n(v[0])} e ${v.length - 1} de ${n(v[1])}`;
    } catch { p.textContent = ""; }
  };
  $("#parcelas")?.addEventListener("change", frase);
  if (estado.tipo === "Cartão") $("#valor")?.addEventListener("input", frase);
  frase();
  const redesenhar = () => app.redesenhar();
  $("#voltar").addEventListener("click", app.voltar);
  todos("[data-tipo]").forEach(b => b.addEventListener("click", () => { guardar(); estado.tipo = b.dataset.tipo; f.categoria = ""; redesenhar(); }));
  todos("[data-paguei]").forEach(b => b.addEventListener("click", () => { guardar(); f.paguei = b.dataset.paguei === "1"; redesenhar(); }));
  $("#data")?.addEventListener("click", () => { guardar(); calendario(f.data, d => { f.data = d; if (!f.faturaEscolhida) f.fatura = ""; redesenhar(); }); });
  $("#mes")?.addEventListener("click", () => { guardar(); f.mes = meses.find(m => m !== f.mes); redesenhar(); });
  $("#categoria")?.addEventListener("click", () => { guardar(); listaDeCategorias(estado.tipo === "Cartão" ? "Saída" : tipo, c => { f.categoria = c; redesenhar(); }); });
  $("#movimento")?.addEventListener("change", () => { guardar(); redesenhar(); });

  const acao = t => {
    const c = { ...f, tipo };
    if (estado.tipo === "Cartão") {
      const compra = { ...c, valor: f.estorno ? -Math.abs(o.lerValor(f.valor)) : o.lerValor(f.valor), fatura: f.fatura };
      if (!estado.id) return o.comprar(t, compra);
      return estado.toda ? o.alterarCompra(t, estado.id, compra) : o.alterarParcela(t, estado.id, compra);
    }
    if (estado.tipo === "Transf.") return o.transferir(t, c);
    if (estado.tipo === "Aplicação") return o.movimentarAplicacao(t, { ...c, tipo: f.movimento });
    if (estado.id) return o.alterar(t, estado.id, c);
    const id = o.lancar(t, c);
    // dízimo à mão vira extra na linha do mês: não há o que confirmar aqui
    if (f.paguei && !(tipo === "Saída" && o.eDizimo(c.categoria))) o.confirmar(t, id, { data: f.data, conta: f.conta, forma: f.forma, aplicacao: investe() ? f.aplicacao : "" });
  };
  $("#salvar")?.addEventListener("click", () => {
    guardar();
    if (estado.toda && o.compraInteira(app.dados, estado.id).pagas.length) {
      if (!confirm("Há parcela já paga. Mudar também altera a fatura paga: se o valor dela aumentar, a diferença volta a ficar a pagar; o que você já pagou continua registrado. Mudar mesmo assim?")) return;
      f.incluirPagas = true;
    }
    tentar(acao);
  });
  $("#lapis")?.addEventListener("click", () => {
    const info = o.compraInteira(app.dados, estado.id);
    Object.assign(f, { valor: numero(Math.abs(info.total)), estorno: info.total < 0, fatura: info.fatura, parcelas: info.parcelas });
    estado.toda = true;
    redesenhar();
  });
  $("#outro")?.addEventListener("click", () => {
    guardar();
    tentar(acao, () => { Object.assign(f, { valor: "", descricao: "", categoria: "", parcelas: 1, estorno: false }); redesenhar(); });
  });
  $("#apagar")?.addEventListener("click", () => excluirCompra(estado.id));
}

function excluirCompra(id) {
  const apagar = async proximas => {
    try { await app.excluir(t => o.excluirCompra(t, id, proximas)); app.voltar(); }
    catch (e) { $(".aviso").textContent = e.message; }
  };
  const proximas = o.proximasParcelas(app.dados, id).length;
  if (!proximas) { if (confirm("Excluir esta compra?")) apagar(false); return; }
  const fundo = folha(`<b>Excluir parcela</b><p class="leve">Há ${proximas} parcela(s) depois desta.</p>
    <button class="principal" data-q="0">Só esta</button><button class="principal" data-q="1">Esta e as próximas</button>`);
  fundo.querySelectorAll("[data-q]").forEach(b => b.addEventListener("click", () => { fundo.remove(); apagar(b.dataset.q === "1"); }));
}

// ---------------------------------------------------------------- cartão: fatura do mês
export function cartao(estado) {
  const t = app.dados, mes = app.mes, cartoes = t["Cartões"].map(c => c["Cartão"]);
  if (!cartoes.includes(estado.cartao)) estado.cartao = r.faturasDoMes(t, mes).find(c => cartoes.includes(c)) || cartoes[0];
  const nome = estado.cartao;
  const todasDoCartao = r.compras(t, mes).filter(c => r.semAcento(c["Cartão"]) === r.semAcento(nome));
  const categorias = todasDoCartao.map(c => c["Categoria"]);
  const escolhidas = (estado.categorias || []).filter(x => categorias.includes(x)), ordem = estado.ordem || "Data";
  const recentes = (a, b) => (b["Data"] || "").localeCompare(a["Data"] || "") || b["ID"] - a["ID"];
  const itens = todasDoCartao.filter(c => !escolhidas.length || escolhidas.includes(c["Categoria"])).sort(
    ordem === "Nome" ? (a, b) => r.semAcento(a["Descrição"] || a["Categoria"]).localeCompare(r.semAcento(b["Descrição"] || b["Categoria"])) || recentes(a, b)
      : ordem === "Valor" ? (a, b) => Math.abs(b["Valor"]) - Math.abs(a["Valor"]) || recentes(a, b) : recentes);
  const total = r.totalFatura(t, mes, nome), falta = r.faltaNaFatura(t, mes, nome), paga = o.faturaPaga(t, mes, nome);
  const pago = t["Faturas"].some(x => x["Fatura"] === mes && r.semAcento(x["Cartão"]) === r.semAcento(nome));
  const [fecha, vence] = nome ? o.datasDaFatura(t, nome, mes) : [];
  const orcado = r.orcamento(t, mes).sort((a, b) => b.orcado - a.orcado || r.semAcento(a.categoria).localeCompare(r.semAcento(b.categoria)));
  const vista = nome && estado.vista === "orcamento" ? "orcamento" : "compras";
  const cabeca = topoDoMes(app.nomeDoMes(mes));
  app.tela.innerHTML = `${vista === "compras" ? cabeca.replace("<span></span>", CALCULADORA) : cabeca}<main>
    <section class="quadro">${cartoes.length > 1 ? `<div class="chips rolar">${cartoes.map(c => `<button data-cartao="${app.seguro(c)}" aria-pressed="${c === nome}">${app.seguro(c)}</button>`).join("")}</div>` : ""}
      <p class="leve meio">${app.seguro(nome || "Nenhum cartão")} · fatura ${paga ? "paga" : total ? "aberta" : "sem compras"}</p>
      <p class="grande meio">${app.dinheiro(total)}</p>
      <p class="leve meio">${fecha ? "Fecha " + app.diaMes(fecha) : ""}${vence ? " · Vence " + app.diaMes(vence) : ""}</p>
      ${pago && falta ? `<p class="leve meio">Falta pagar ${app.dinheiro(falta)}</p>` : ""}
      ${falta ? '<button class="principal" id="pagar">Pagar fatura</button>' : ""}
      ${pago ? '<button class="ligacao meio largo" id="desfazer">Desfazer pagamento</button>' : ""}
      ${nome ? '<button class="ligacao contorno" id="conferir">Conferir fatura</button>' : ""}</section>
    ${nome ? `<div class="vistas">${[["compras", "Compras"], ["orcamento", "Orçamento"]].map(([v, rotulo]) => `<button data-vista="${v}" aria-pressed="${v === vista}">${rotulo}</button>`).join("")}</div>` : ""}
    ${vista === "orcamento" ? quadroDoOrcamento(orcado) : `<section class="quadro"><div class="ordem">${camposDeLista(categorias, escolhidas, ordem)}</div>
      <div class="linha forte"><span>${itens.length} ${itens.length === 1 ? "compra" : "compras"}</span>${escolhidas.length ? `<span>${app.dinheiro(r.centavos(itens.reduce((s, c) => s + c["Valor"], 0)))}</span>` : ""}</div>${itens.map(c => `<button class="registro" data-compra="${c["ID"]}" data-soma="${c["Valor"]}">
      ${icone(c["Categoria"])}<span>${app.seguro(c["Descrição"] || c["Categoria"])}<small>${etiqueta(c["Categoria"])}${app.diaMes(c["Data"])}${c["Parcelas"] > 1 ? ` · parcela ${c["Parcela"]} de ${c["Parcelas"]}` : ""}</small></span>
      <span>${app.dinheiro(c["Valor"])}</span></button>`).join("") || '<p class="leve">Nenhuma compra nesta fatura.</p>'}</section>`}</main>`;
  todos("[data-vista]").forEach(b => b.addEventListener("click", () => { estado.vista = b.dataset.vista; app.redesenhar(); }));
  $("#escolher-mes").addEventListener("click", app.escolherMes);
  todos("[data-cartao]").forEach(b => b.addEventListener("click", () => { estado.cartao = b.dataset.cartao; app.redesenhar(); }));
  $("#pagar")?.addEventListener("click", () => app.ir({ nome: "pagar", cartao: nome, fatura: mes }));
  $("#desfazer")?.addEventListener("click", () => {
    if (confirm("Desfazer o pagamento desta fatura? O saldo da conta volta."))
      app.salvar(x => o.desfazerFatura(x, mes, nome)).then(app.redesenhar, e => alert(e.message));
  });
  todos("[data-compra]").forEach(b => b.addEventListener("click", () => abrirCompra(Number(b.dataset.compra))));
  $("#conferir")?.addEventListener("click", () => app.ir({ nome: "conferir", cartao: nome, fatura: mes }));
  todos("[data-orcar]").forEach(b => b.addEventListener("click", () => orcar(mes, b.dataset.orcar)));
  $("#orcar-nova")?.addEventListener("click", () => listaDeCategorias("Saída", c => orcar(mes, c)));
  if (vista === "compras") ligarSoma(`cartao ${mes} ${nome} ${escolhidas}`);
  ligarCamposDeLista(estado);
}

// orçado, realizado e saldo do mês em colunas (todos os cartões juntos), como no computador
function quadroDoOrcamento(linhas) {
  const soma = campo => r.centavos(linhas.reduce((s, l) => s + l[campo], 0));
  const orcado = soma("orcado"), realizado = soma("realizado"), saldo = r.centavos(orcado - realizado);
  const colunas = (nome, o, g, s) => `<span class="colunas"><span>${nome}</span><span>${app.dinheiro(o)}</span><span>${app.dinheiro(g)}</span><span class="${s < 0 ? "sai" : ""}">${app.dinheiro(s)}</span></span>`;
  const faixa = (usado, de) => `<span class="faixa"><i class="${usado > de ? "estourou" : ""}" style="width:${de > 0 ? Math.min(100, usado / de * 100) : usado > 0 ? 100 : 0}%"></i></span>`;
  return `<section class="quadro orcamento">
    <div class="colunas titulo"><span>Categoria</span><span>Orçado</span><span>Realizado</span><span>Saldo</span></div>
    ${linhas.map(l => `<button type="button" class="categoria" data-orcar="${app.seguro(l.categoria)}">
      ${colunas(app.seguro(curta(l.categoria)), l.orcado, l.realizado, l.saldo)}${faixa(l.realizado, l.orcado)}</button>`).join("")
      || '<p class="leve">Nada orçado nem gasto neste mês.</p>'}
    <div class="total">${colunas("Total", orcado, realizado, saldo)}${faixa(realizado, orcado)}</div>
    <button class="ligacao contorno" id="orcar-nova">+ Orçar categoria</button></section>`;
}

function orcar(mes, categoria) {
  const atual = r.orcamento(app.dados, mes).find(l => l.categoria === categoria)?.orcado || 0;
  // num mês que ainda não tem orçamento, o anterior vem inteiro antes da primeira mudança
  const completar = t => { if (mes >= r.mesDe(app.hoje())) o.copiarOrcamento(t, mes); };
  const fundo = folha(`<b>${app.seguro(categoria)}</b><div class="campo"><label for="orcado">Orçado no mês</label>
    <input id="orcado" type="text" inputmode="decimal" autocomplete="off" value="${numero(atual)}"></div>
    <p class="leve" id="erro">Vazio ou zero tira o orçado.</p><button class="principal" id="gravar">Guardar</button>
    ${atual ? '<button class="ligacao contorno sai" id="tirar">Excluir deste mês</button>' : ""}`);
  fundo.querySelector("#tirar")?.addEventListener("click", async () => {
    try { await app.excluir(t => o.definirOrcado(t, mes, categoria, "")); fundo.remove(); app.redesenhar(); }
    catch (e) { fundo.querySelector("#erro").textContent = e.message; }
  });
  fundo.querySelector("#gravar").addEventListener("click", async () => {
    try { await app.salvar(t => { completar(t); o.definirOrcado(t, mes, categoria, fundo.querySelector("#orcado").value); }); fundo.remove(); app.redesenhar(); }
    catch (e) { fundo.querySelector("#erro").textContent = e.message; }
  });
}

export function pagar(estado) {
  const falta = r.faltaNaFatura(app.dados, estado.fatura, estado.cartao);
  const f = estado.f ??= { valor: numero(falta), data: app.hoje(), conta: "" };
  app.tela.innerHTML = `${topo("Pagar fatura")}<main><section class="quadro formulario">
    <b>${app.seguro(estado.cartao)} · ${app.nomeDoMes(estado.fatura)}</b><p class="leve">Falta ${app.dinheiro(falta)}</p>
    ${campoValor(f.valor)}${campoData("data", "Data do pagamento", f.data)}${escolha("conta", "Conta", contas(), f.conta, "Escolher")}
    <p class="aviso" role="alert"></p><button class="principal" id="confirmar">Confirmar pagamento</button></section></main>`;
  const guardar = () => todos(".formulario input, .formulario select").forEach(c => { f[c.id] = c.value; });
  $("#voltar").addEventListener("click", app.voltar);
  $("#data").addEventListener("click", () => { guardar(); calendario(f.data, d => { f.data = d; app.redesenhar(); }); });
  $("#confirmar").addEventListener("click", () => { guardar(); tentar(t => o.pagarFatura(t, estado.fatura, { ...f, cartao: estado.cartao })); });
}

// ---------------------------------------------------------------- um lançamento: confirmar, desfazer, alterar, excluir
export function detalhe(estado) {
  const linha = app.dados["Lançamentos"].find(x => x["ID"] === estado.id);
  if (!linha) return app.voltar();
  const entrada = linha["Tipo"] === "Entrada", automatica = linha["Parte"] || linha["Contrato"];
  const f = estado.f ??= { valor: numero(linha["Orçado"]), data: app.hoje(), conta: linha["Conta"], forma: linha["Forma"], aplicacao: "" };
  const cabeca = `<b>${app.seguro(linha["Descrição"] || linha["Categoria"])}</b>
    <p class="leve">${app.seguro(linha["Categoria"])} · ${dataBR(linha["Data"])} · mês de ${app.nomeDoMes(linha["Mês"])}</p>`;
  let corpo;
  const parcela = linha["Contrato"] && linha["Parcela"], devolucao = linha["Contrato"] && !parcela && entrada;
  if (linha["Contrato"]) corpo = `<p class="grande">${app.dinheiro(linha["Confirmado"] ? linha["Realizado"] : linha["Orçado"])}</p>
    ${linha["Confirmado"] ? `<p class="leve">${entrada ? "Recebido" : "Pago"} em ${dataBR(linha["Data pagamento"])} · ${app.seguro(linha["Conta"])}</p>` : ""}
    <p class="aviso" role="alert"></p>
    ${parcela && !linha["Confirmado"] ? '<button class="principal" id="receber-parcela">Receber</button>' : ""}
    ${linha["Confirmado"] && (parcela || devolucao) ? '<button class="principal" id="desfazer-contrato">Desfazer o recebimento</button>' : ""}
    <button class="ligacao meio largo" id="contrato">Abrir o contrato</button>`;
  else if (linha["Confirmado"]) corpo = `<p class="grande">${app.dinheiro(linha["Realizado"])}</p>
    <p class="leve">${entrada ? "Recebido" : "Pago"} em ${dataBR(linha["Data pagamento"])} · ${app.seguro(linha["Conta"])}${linha["Forma"] ? " · " + linha["Forma"] : ""}</p>
    <p class="aviso" role="alert"></p><button class="principal" id="desfazer">Desfazer ${entrada ? "o recebimento" : "o pagamento"}</button>
    ${o.podeReembolsar(app.dados, linha) ? '<button class="ligacao contorno" id="reembolso">Foi reembolsado</button>' : ""}`;
  else if (estado.edicao) corpo = campoValor(estado.edicao.valor) + campoData("vence", "Vencimento", estado.edicao.data)
    + '<p class="leve">O app continua calculando os 10%. O que você mudar aqui fica somado ao cálculo.</p>'
    + '<p class="aviso" role="alert"></p><button class="principal" id="gravar-dizimo">Guardar</button><button class="ligacao meio largo" id="desistir">Cancelar</button>';
  else corpo = campoValor(f.valor) + campoData("data", entrada ? "Data do recebimento" : "Data do pagamento", f.data)
    + escolha("conta", "Conta", contas(), f.conta, "Escolher") + escolha("forma", "Forma", o.FORMAS, f.forma, "Escolher")
    + (o.tipoDeAplicacao(app.dados, linha) ? escolha("aplicacao", "Aplicação", aplicacoes(), f.aplicacao, "Nenhuma") : "")
    + `<p class="aviso" role="alert"></p><button class="principal" id="confirmar">Confirmar ${entrada ? "recebimento" : "pagamento"}</button>`;
  app.tela.innerHTML = `${topo(linha["Confirmado"] ? "Lançamento" : entrada ? "Receber" : "Pagar")}<main>
    <section class="quadro formulario">${cabeca}${corpo}</section>
    ${automatica ? "" : `<section class="quadro"><label class="linha">Repete todo mês<input type="checkbox" id="repete" role="switch" ${linha["Fixo"] ? "checked" : ""}></label></section>`}
    ${!automatica && !linha["Confirmado"] ? '<section class="quadro"><button class="item" id="alterar">Alterar</button><button class="item sai" id="excluir">Excluir</button></section>' : ""}
    ${linha["Parte"] === "Dízimo" && !linha["Confirmado"] && !estado.edicao ? '<section class="quadro"><button class="item" id="editar-dizimo">Editar valor e vencimento</button></section>' : ""}</main>`;

  const guardar = () => todos(".formulario input, .formulario select").forEach(c => { f[c.id] = c.value; });
  $("#voltar").addEventListener("click", app.voltar);
  $("#data")?.addEventListener("click", () => { guardar(); calendario(f.data, d => { f.data = d; app.redesenhar(); }); });
  $("#repete")?.addEventListener("change", e => { guardar(); app.salvar(t => o.repetir(t, linha["ID"], e.target.checked)).then(app.redesenhar, erro => alert(erro.message)); });
  $("#confirmar")?.addEventListener("click", () => { guardar(); tentar(t => o.confirmar(t, linha["ID"], f)); });
  $("#editar-dizimo")?.addEventListener("click", () => { guardar(); estado.edicao = { valor: numero(linha["Orçado"]), data: linha["Data"] }; app.redesenhar(); });
  $("#desistir")?.addEventListener("click", () => { estado.edicao = null; app.redesenhar(); });
  $("#vence")?.addEventListener("click", () => { const e = estado.edicao; e.valor = $("#valor").value; calendario(e.data, d => { e.data = d; app.redesenhar(); }); });
  $("#gravar-dizimo")?.addEventListener("click", async () => {
    const edicao = { valor: $("#valor").value, data: estado.edicao.data };
    try {
      await app.salvar(t => o.editarDizimo(t, linha["ID"], edicao));
      estado.edicao = null; estado.f = null; app.redesenhar();
    } catch (e) { $(".formulario .aviso").textContent = e.message; }
  });
  $("#reembolso")?.addEventListener("click", () => app.ir({ nome: "reembolso", id: linha["ID"] }));
  $("#contrato")?.addEventListener("click", () => app.ir({ nome: "contrato", id: linha["Contrato"] }));
  $("#receber-parcela")?.addEventListener("click", () => app.ir({ nome: "parcela", id: linha["Contrato"], numero: linha["Parcela"] }));
  $("#desfazer-contrato")?.addEventListener("click", () => {
    if (!confirm(parcela ? "Desfazer o recebimento desta parcela? Juros e capital voltam juntos, e ela fica a receber."
      : "Desfazer esta devolução de capital? O lançamento é apagado.")) return;
    tentar(t => parcela ? ct.desfazerParcela(t, linha["Contrato"], linha["Parcela"]) : ct.desfazerCapital(t, linha["ID"]));
  });
  $("#desfazer")?.addEventListener("click", () => { if (confirm("Desfazer? O saldo da conta volta.")) tentar(t => o.desfazer(t, linha["ID"])); });
  $("#excluir")?.addEventListener("click", () => {
    if (!confirm("Excluir este lançamento?")) return;
    app.excluir(t => o.excluir(t, linha["ID"])).then(app.voltar, e => alert(e.message));
  });
  $("#alterar")?.addEventListener("click", () => app.ir({
    nome: "lancar", id: linha["ID"], tipo: entrada ? "Receita" : "Despesa",
    f: { valor: numero(linha["Orçado"]), data: linha["Data"], mes: linha["Mês"], categoria: linha["Categoria"],
      descricao: linha["Descrição"], conta: linha["Conta"], forma: linha["Forma"] },
  }, true));
}

// ---------------------------------------------------------------- começar o mês
export function comecar(estado) {
  const t = app.dados, mes = estado.mes;
  const itens = estado.itens ??= cm.proporMes(t, mes).map(i => ({ ...i, texto: numero(i.valor) }));
  const nomeDe = i => i.onde === "orçamento" ? `Orçado · ${i.categoria}` : i.descricao || i.categoria;
  const detalheDe = i => i.onde === "cartão" ? app.seguro(i.cartao) : app.diaMes(i.data);
  const linhaDe = (i, n) => `<div class="proposta ${i.marcado ? "" : "fora"}">
    <input type="checkbox" data-marcar="${n}" ${i.marcado ? "checked" : ""} aria-label="${app.seguro(nomeDe(i))}">
    <span>${app.seguro(nomeDe(i))}${i.onde === "orçamento" ? "" : `<small>${detalheDe(i)} · ${i.onde === "lançamento"
      ? `<button type="button" data-fixo="${n}">${i.fixo ? "fixo" : "não fixo"}</button>` : "fixo"}</small>`}</span>
    <input type="text" data-valor="${n}" inputmode="decimal" autocomplete="off" value="${app.seguro(i.texto)}" class="${i.valor === null ? "sai" : ""}" aria-label="Valor"></div>`;
  // os marcados vêm primeiro; a ordem não muda enquanto se marca e desmarca
  itens.forEach(i => { i.ordem ??= i.marcado ? 0 : 1; });
  const grupo = (titulo, serve) => {
    const lista = itens.map((i, n) => [i, n]).filter(([i]) => serve(i))
      .sort(([a], [b]) => a.ordem - b.ordem || r.semAcento(nomeDe(a)).localeCompare(r.semAcento(nomeDe(b))));
    return lista.length ? `<section class="quadro"><b>${titulo}</b>${lista.map(([i, n]) => linhaDe(i, n)).join("")}</section>` : "";
  };
  app.tela.innerHTML = `${topo(`Começar ${app.nomeDoMes(mes).split(" ")[0]}`)}<main>
    ${grupo("Receitas", i => i.onde === "lançamento" && i.tipo === "Entrada")}
    ${grupo("Despesas", i => i.onde === "lançamento" && i.tipo === "Saída")}
    ${grupo("Cartão: orçamento e compras fixas", i => i.onde !== "lançamento")
      || (itens.length ? "" : '<section class="quadro"><p class="leve">Não há nada novo para copiar.</p></section>')}
    <p class="leve meio">Contratos e dízimo entram sozinhos.</p></main>
    <footer class="criar"><div id="totais"></div><p class="aviso" role="alert"></p><button class="principal" id="criar">Criar o mês</button></footer>`;
  const totais = () => {
    const v = cm.totaisDaProposta(t, mes, itens);
    $("#totais").innerHTML = [["Receitas", v.receitas, "entra"], ["Despesas", v.despesas, "sai"], ["Sobra", v.resultado, v.resultado < 0 ? "sai" : ""]]
      .map(([nome, valor, cor]) => `<span>${nome}<b class="${cor}">${app.dinheiro(valor)}</b></span>`).join("");
  };
  totais();
  $("#voltar").addEventListener("click", app.voltar);
  todos("[data-marcar]").forEach(c => c.addEventListener("change", () => {
    itens[c.dataset.marcar].marcado = c.checked;
    c.closest(".proposta").classList.toggle("fora", !c.checked);
    totais();
  }));
  todos("[data-fixo]").forEach(b => b.addEventListener("click", () => {
    const i = itens[b.dataset.fixo];
    i.fixo = !i.fixo;
    b.textContent = i.fixo ? "fixo" : "não fixo";
  }));
  todos("[data-valor]").forEach(c => c.addEventListener("input", () => {
    const i = itens[c.dataset.valor];
    i.texto = c.value;
    try { i.valor = o.lerValor(c.value); } catch { i.valor = null; }
    c.classList.toggle("sai", i.valor === null);
    totais();
  }));
  $("#criar").addEventListener("click", async () => {
    try { await app.salvar(x => cm.criarMes(x, mes, itens)); app.voltar(); }
    catch (e) { $(".aviso").textContent = e.message; }
  });
}

// ---------------------------------------------------------------- reembolso
export function reembolso(estado) {
  const linha = app.dados["Lançamentos"].find(x => x["ID"] === estado.id);
  if (!linha) return app.voltar();
  const f = estado.f ??= { valor: numero(linha["Realizado"]), data: app.hoje(), conta: linha["Conta"] };
  app.tela.innerHTML = `${topo("Foi reembolsado")}<main><section class="quadro formulario">
    <b>${app.seguro(linha["Descrição"] || linha["Categoria"])}</b><p class="leve">Pago ${app.dinheiro(linha["Realizado"])}</p>
    ${campoValor(f.valor, "Quanto voltou")}${campoData("data", "Dia em que caiu", f.data)}${escolha("conta", "Em qual conta", contas(), f.conta, "Escolher")}
    <p class="aviso" role="alert"></p><button class="principal" id="gravar">Guardar</button></section></main>`;
  const guardar = () => todos(".formulario input, .formulario select").forEach(c => { f[c.id] = c.value; });
  $("#voltar").addEventListener("click", app.voltar);
  $("#data").addEventListener("click", () => { guardar(); calendario(f.data, d => { f.data = d; app.redesenhar(); }); });
  $("#gravar").addEventListener("click", () => { guardar(); tentar(t => o.reembolsar(t, linha["ID"], f)); });
}

// ---------------------------------------------------------------- despesas por grupo, com os limites
export function grupos(estado) {
  const t = app.dados, lista = r.despesasPorGrupo(t, estado.mes).filter(g => g[1]).sort((a, b) => b[1] - a[1]);
  const total = r.centavos(lista.reduce((s, g) => s + g[1], 0));
  const linhaDe = ([nome, valor]) => {
    const limite = (t["Limites"].find(l => r.semAcento(l["Grupo"]) === r.semAcento(nome)) || {})["Limite"] || 0;
    const cheio = limite ? valor / limite : valor / total;
    const cor = !limite ? "var(--botao)" : valor > limite ? "var(--sai)" : valor >= limite * 0.85 ? "#D99A00" : "var(--botao)";
    return `<div class="grupo"><div class="linha"><span>${app.seguro(nome || "Sem grupo")} ${Math.round(valor / total * 100)}%</span><span>${app.dinheiro(valor)}</span></div>
      <div class="faixa"><i style="width:${Math.max(1, Math.min(100, cheio * 100))}%;background:${cor}"></i></div>
      ${limite ? `<small class="${valor > limite ? "sai" : ""}">${valor > limite ? "passou do limite" : "limite"} ${app.dinheiro(limite)}</small>` : ""}</div>`;
  };
  app.tela.innerHTML = `${topo("Despesas por grupo")}<main><section class="quadro">
    <p class="leve meio">${app.nomeDoMes(estado.mes)}</p>
    ${lista.map(linhaDe).join("") || '<p class="leve">Sem despesas neste mês.</p>'}
    ${lista.length ? `<div class="linha forte"><span>Total</span><span>${app.dinheiro(total)}</span></div>` : ""}</section>
    <section class="quadro"><button class="principal" id="editar-limites">Editar limites</button></section></main>`;
  $("#voltar").addEventListener("click", app.voltar);
  $("#editar-limites").addEventListener("click", () => app.ir({ nome: "limites" }));
}

// ---------------------------------------------------------------- avisos
export const linhaDeAviso = (a, i) => `<button type="button" class="alerta ${a.cor}" data-aviso="${i}"><span>${app.seguro(a.texto)}</span><i>›</i></button>`;
export const ligarAvisos = lista => todos("[data-aviso]").forEach(b => b.addEventListener("click", () => app.irParaAviso(lista[Number(b.dataset.aviso)])));
export function telaDeAvisos() {
  const lista = app.todosOsAvisos();
  app.tela.innerHTML = `${topo("Avisos")}<main><section class="quadro avisos">${lista.map(linhaDeAviso).join("") || '<p class="leve">Nada para conferir.</p>'}</section></main>`;
  $("#voltar").addEventListener("click", app.voltar);
  ligarAvisos(lista);
}

// ---------------------------------------------------------------- somar os valores tocados
const CALCULADORA = '<button id="somar" aria-label="Somar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18H6zM9 7h6M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01"/></svg></button>';
let soma = null; // { tela, marcados }: ligada só na tela em que foi aberta
/** As linhas com data-soma passam a marcar e somar, em vez de abrir. */
function ligarSoma(tela) {
  if (soma && soma.tela !== tela) soma = null;
  const botao = $("#somar"), meio = $("main");
  botao.setAttribute("aria-pressed", Boolean(soma));
  botao.addEventListener("click", () => { soma = soma ? null : { tela, marcados: new Map() }; app.redesenhar(); });
  if (!soma) return;
  meio.classList.add("somando");
  const caixa = Object.assign(document.createElement("div"), { className: "somabox" });
  caixa.setAttribute("role", "status");
  caixa.innerHTML = '<span><small></small><b></b></span><button type="button">Fechar</button>';
  app.tela.append(caixa);
  caixa.querySelector("button").addEventListener("click", () => { soma = null; app.redesenhar(); });
  const linhas = todos("[data-soma]");
  const mostrar = () => {
    let total = 0, n = 0;
    linhas.forEach((l, i) => {
      const marcada = soma.marcados.has(i);
      l.classList.toggle("marcada", marcada);
      l.setAttribute("aria-pressed", marcada);
      if (marcada) { total += soma.marcados.get(i); n++; }
    });
    total = r.centavos(total);
    caixa.querySelector("small").textContent = n ? `${n} ${n === 1 ? "marcado" : "marcados"}` : "Toque nos valores";
    caixa.querySelector("b").textContent = app.dinheiro(total);
  };
  meio.addEventListener("click", e => {
    const l = e.target.closest("[data-soma]");
    if (!l) return;
    e.stopPropagation();
    const i = linhas.indexOf(l);
    if (soma.marcados.has(i)) soma.marcados.delete(i);
    else soma.marcados.set(i, Number(l.dataset.soma));
    mostrar();
  }, true);
  mostrar();
}

// ---------------------------------------------------------------- busca em todos os meses
const LUPA = '<button id="buscar" aria-label="Buscar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5"/></svg></button>';
export function busca(estado) {
  app.tela.innerHTML = `${topo("Buscar")}<main><section class="quadro">
    <input type="search" class="busca" id="termo" placeholder="Nome ou categoria" autocomplete="off" value="${app.seguro(estado.termo || "")}">
    <p class="leve">Em todos os meses</p><div id="achados"></div></section></main>`;
  const campo = $("#termo"), caixa = $("#achados");
  const mostrar = () => {
    estado.termo = campo.value;
    const lista = o.buscar(app.dados, campo.value);
    const somaDe = tipo => r.centavos(lista.filter(x => x.tipo === tipo).reduce((s, x) => s + x.valor, 0));
    const resumo = lista.length ? `<div class="linha forte"><span>${lista.length} ${lista.length === 1 ? "achado" : "achados"}</span></div>
      <div class="linha"><span>Entradas</span><span class="entra">${app.dinheiro(somaDe("Entrada"))}</span></div>
      <div class="linha"><span>Saídas</span><span class="sai">${app.dinheiro(somaDe("Saída"))}</span></div>` : "";
    caixa.innerHTML = resumo + lista.slice(0, 200).map(x => {
      const entra = x.tipo === "Entrada";
      const situacao = x.origem === "cartão" ? `${x.onde} · fatura ${x.confirmado ? "paga" : "aberta"}` : x.confirmado ? (entra ? "recebido" : "pago") : entra ? "a receber" : "a pagar";
      return `<button class="registro" data-origem="${x.origem}" data-id="${x.id}">${icone(x.categoria)}<span>${app.seguro(x.nome)}<small>${x.data ? dataBR(x.data) : app.nomeDoMes(x.mes)} · ${app.seguro(situacao)}</small></span><span class="direita">${linhaValor(entra ? x.valor : -x.valor)}</span></button>`;
    }).join("") || (campo.value.trim() ? '<p class="leve">Nada encontrado.</p>' : "");
    caixa.querySelectorAll("[data-id]").forEach(b => b.addEventListener("click", () => {
      const id = Number(b.dataset.id);
      if (b.dataset.origem === "cartão") abrirCompra(id);
      else app.ir({ nome: "detalhe", id });
    }));
  };
  $("#voltar").addEventListener("click", app.voltar);
  campo.addEventListener("input", mostrar);
  mostrar();
  if (!estado.termo) campo.focus();
}

// ---------------------------------------------------------------- alterar uma transferência
export function transferencia(estado) {
  const linha = app.dados["Transferências"].find(x => x["ID"] === estado.id);
  if (!linha) return app.voltar();
  const f = estado.f ??= { valor: numero(linha["Valor"]), data: linha["Data"], de: linha["De"], para: linha["Para"], descricao: linha["Descrição"] || "" };
  app.tela.innerHTML = `${topo("Alterar transferência")}<main><section class="quadro formulario">
    ${campoValor(f.valor)}${campoData("data", "Data", f.data)}${escolha("de", "De", contas(), f.de)}${escolha("para", "Para", contas(), f.para)}${texto("descricao", "Descrição", f.descricao)}
    <p class="aviso" role="alert"></p><button class="principal" id="gravar">Guardar</button>
    <button class="ligacao sai" id="apagar">Excluir transferência</button></section></main>`;
  const guardar = () => todos(".formulario input, .formulario select").forEach(c => { f[c.id] = c.value; });
  $("#voltar").addEventListener("click", app.voltar);
  $("#data").addEventListener("click", () => { guardar(); calendario(f.data, d => { f.data = d; app.redesenhar(); }); });
  $("#gravar").addEventListener("click", () => { guardar(); tentar(t => o.alterarTransferencia(t, linha["ID"], f)); });
  $("#apagar").addEventListener("click", () => {
    if (confirm("Excluir esta transferência?")) app.excluir(t => o.excluirRegistro(t, "Transferências", linha["ID"])).then(app.voltar, e => alert(e.message));
  });
}

// ---------------------------------------------------------------- categoria: etiqueta, filtro e ordem
const semPrefixo = c => String(c || "").replace(/^(Desp|Rec)\.\s*/, "");
/** "Grupo · Categoria" (uma vez só quando são iguais). */
function etiqueta(nome) {
  if (!nome) return "";
  const grupo = (app.dados["Categorias"].find(c => r.semAcento(c["Categoria"]) === r.semAcento(nome)) || {})["Grupo"] || "";
  return `<em class="cat">${app.seguro(grupo && r.semAcento(grupo) !== r.semAcento(semPrefixo(nome)) ? `${grupo} · ${semPrefixo(nome)}` : semPrefixo(nome))}</em>`;
}
/** Os dois campos de escolha. A categoria abre uma caixinha do app (a do iPhone não deixa diminuir a letra),
 *  onde dá para marcar várias. */
let categoriasDaTela = [], categoriasMarcadas = [];
function camposDeLista(categorias, escolhidas, ordem) {
  categoriasDaTela = [...new Set(categorias.filter(Boolean))].sort((a, b) => r.semAcento(semPrefixo(a)).localeCompare(r.semAcento(semPrefixo(b))));
  categoriasMarcadas = escolhidas;
  const texto = !escolhidas.length ? "Categoria: todas" : escolhidas.length === 1 ? semPrefixo(escolhidas[0]) : `${escolhidas.length} categorias`;
  return `<button type="button" id="categoria" aria-haspopup="true"><span>${app.seguro(texto)}</span><i>▾</i></button>
    <select id="ordem" aria-label="Ordenar">${["Data", "Nome", "Valor"].map(x => `<option value="${x}" ${x === ordem ? "selected" : ""}>Por ${x.toLowerCase()}</option>`).join("")}</select>`;
}
function abrirCategorias(estado, rolagem = 0) {
  const campo = $("#categoria").getBoundingClientRect(), fundo = document.createElement("div");
  // o que sobra abaixo do campo, sem passar por cima do menu; se for pouco, a caixinha sobe
  const altura = Math.max(220, window.innerHeight - campo.bottom - 90);
  const topo = Math.min(campo.bottom + 4, window.innerHeight - 90 - altura);
  fundo.className = "fundo solto";
  fundo.innerHTML = `<div class="caixa escolhas" role="group" aria-label="Categorias" style="top:${topo}px;left:${campo.left}px;max-height:${altura}px">${["", ...categoriasDaTela].map(x =>
    `<button type="button" data-categoria="${app.seguro(x)}" aria-pressed="${x ? categoriasMarcadas.includes(x) : !categoriasMarcadas.length}">${app.seguro(x ? semPrefixo(x) : "Todas")}</button>`).join("")}</div>`;
  app.tela.append(fundo);
  const caixa = fundo.firstElementChild;
  caixa.scrollTop = rolagem;
  fundo.addEventListener("click", e => {
    if (e.target === fundo) return fundo.remove();
    const nome = e.target.closest("[data-categoria]")?.dataset.categoria;
    if (nome === undefined) return;
    estado.categorias = !nome ? [] : categoriasMarcadas.includes(nome) ? categoriasMarcadas.filter(x => x !== nome) : [...categoriasMarcadas, nome];
    const onde = caixa.scrollTop;
    app.redesenhar();                 // a lista atrás já filtra; a caixinha volta no mesmo ponto
    abrirCategorias(estado, onde);
  });
}
function ligarCamposDeLista(estado) {
  $("#ordem")?.addEventListener("change", e => { estado.ordem = e.target.value; app.redesenhar(); });
  $("#categoria")?.addEventListener("click", () => abrirCategorias(estado));
}

// ---------------------------------------------------------------- movimentos do mês
export function movimentos(estado) {
  const t = app.dados, mes = app.mes, filtro = estado.filtro || "Todos";
  const soma = lista => r.centavos(lista.reduce((s, x) => s + x[1], 0));
  const entrou = soma(r.receitasPorCategoria(t, mes)), saiu = soma(r.despesasPorGrupo(t, mes));
  let linhas = t["Lançamentos"].filter(x => x["Mês"] === mes).map(x => ({
    id: x["ID"], data: x["Confirmado"] ? x["Data pagamento"] || x["Data"] : x["Data"], nome: x["Descrição"] || x["Categoria"],
    valor: (x["Tipo"] === "Entrada" ? 1 : -1) * ((x["Confirmado"] ? x["Realizado"] : x["Orçado"]) || 0), feito: x["Confirmado"], categoria: x["Categoria"],
    previsto: x["Confirmado"] && r.centavos((x["Realizado"] || 0) - (x["Orçado"] || 0)) ? x["Orçado"] || 0 : null,
    situacao: x["Tipo"] === "Entrada" ? (x["Confirmado"] ? "recebido" : "a receber") : (x["Confirmado"] ? "pago" : "a pagar"),
  }));
  for (const cartao of r.faturasDoMes(t, mes)) {
    const falta = r.faltaNaFatura(t, mes, cartao), total = r.totalFatura(t, mes, cartao);
    linhas.push({ cartao, data: null, nome: `Fatura ${cartao}`, valor: -(falta || total), feito: !falta, situacao: falta ? "a pagar" : "paga" });
  }
  // Entradas e Saídas: tudo do tipo, confirmado ou não. A receber e A pagar: só o que falta.
  const entra = x => x.situacao.includes("receb");
  if (filtro === "Entradas" || filtro === "Saídas") linhas = linhas.filter(x => entra(x) === (filtro === "Entradas"));
  else if (filtro === "Confirmados") linhas = linhas.filter(x => x.feito);
  else if (filtro === "Pendentes") linhas = linhas.filter(x => !x.feito);
  else if (filtro !== "Todos") linhas = linhas.filter(x => !x.feito && entra(x) === (filtro === "A receber"));
  const categorias = linhas.map(x => x.categoria);
  const escolhidas = (estado.categorias || []).filter(x => categorias.includes(x));
  if (escolhidas.length) linhas = linhas.filter(x => escolhidas.includes(x.categoria));
  const somaDaCategoria = r.centavos(linhas.reduce((s, x) => s + x.valor, 0));
  const ordem = estado.ordem || "Data", porData = (a, b) => (a.data || "9").localeCompare(b.data || "9");
  linhas.sort(ordem === "Nome" ? (a, b) => r.semAcento(a.nome).localeCompare(r.semAcento(b.nome)) || porData(a, b)
    : ordem === "Valor" ? (a, b) => Math.abs(b.valor) - Math.abs(a.valor) || porData(a, b) : porData);
  app.tela.innerHTML = `${topoDoMes(app.nomeDoMes(mes)).replace("<span></span>", CALCULADORA).replace("<span></span></header>", LUPA + "</header>")}<main>
    <section class="quadro"><div class="chips filtros totais">${[["Entradas", "receber", entrou], ["Saídas", "pagar", saiu]].map(([x, cor, v]) =>
      `<button class="${cor}" data-filtro="${x}" aria-pressed="${x === filtro}">${x} <b>${app.dinheiro(v)}</b></button>`).join("")}</div>
    <div class="chips filtros">${[["Todos", "", ""], ["A receber", "receber", r.resumo(t, mes).receber], ["A pagar", "pagar", r.resumo(t, mes).pagar], ["Pendentes", "", ""], ["Confirmados", "", ""]].map(([x, cor, v]) =>
      `<button class="${cor}" data-filtro="${x}" aria-pressed="${x === filtro}">${x}${cor ? ` <b>${app.dinheiro(v)}</b>` : ""}</button>`).join("")}</div></section>
    <section class="quadro"><div class="ordem">${camposDeLista(categorias, escolhidas, ordem)}</div>
    ${escolhidas.length ? `<div class="linha forte"><span>${linhas.length} ${linhas.length === 1 ? "lançamento" : "lançamentos"}</span><span class="${somaDaCategoria < 0 ? "sai" : "entra"}">${app.dinheiro(somaDaCategoria)}</span></div>` : ""}
    ${linhas.length ? linhas.map(x => `<button class="registro" data-soma="${x.valor}" ${x.id ? `data-id="${x.id}"` : `data-fatura="${app.seguro(x.cartao)}"`}>
      ${icone(x.categoria, x.id ? "" : "cartao")}<span>${app.seguro(x.nome)}<small>${etiqueta(x.categoria)}${x.data ? app.diaMes(x.data) : ""}</small></span><span class="direita">${linhaValor(x.valor)}${x.previsto == null ? "" : `<span class="previsto">previsto ${app.dinheiro(x.previsto)}</span>`}<em class="selo ${x.feito ? "feito" : "falta"}">${x.feito ? "✓ " : ""}${x.situacao[0].toUpperCase() + x.situacao.slice(1)}</em></span></button>`).join("")
      : '<p class="leve">Nada aqui neste mês.</p>'}</section></main>`;
  $("#escolher-mes").addEventListener("click", app.escolherMes);
  todos("[data-filtro]").forEach(b => b.addEventListener("click", () => { estado.filtro = b.dataset.filtro === filtro ? "Todos" : b.dataset.filtro; app.redesenhar(); }));
  todos("[data-id]").forEach(b => b.addEventListener("click", () => app.ir({ nome: "detalhe", id: Number(b.dataset.id) })));
  todos("[data-fatura]").forEach(b => b.addEventListener("click", () => app.abrirCartao(b.dataset.fatura)));
  $("#buscar").addEventListener("click", () => app.ir({ nome: "busca" }));
  ligarCamposDeLista(estado);
  ligarSoma(`lista ${mes} ${filtro} ${escolhidas}`);
}

// ---------------------------------------------------------------- extrato
// a segunda linha de cada movimento, como no computador
function detalheDoExtrato(m) {
  const [aba, chave] = m.origem;
  if (aba === "Lançamentos") {
    const l = app.dados[aba].find(x => x["ID"] === chave);
    return [l["Categoria"], l["Forma"]].filter(Boolean).join(" · ");
  }
  return { "Faturas": "Fatura do cartão", "Ajustes de Saldo": "", "Reembolsos": "Reembolso", "Transferências": "entre contas" }[aba] ?? "Investimentos";
}

export function extrato(estado) {
  const t = app.dados, mes = estado.mes ??= r.mesDe(app.hoje()), conta = estado.conta || "";
  const { linhas, fim } = o.extrato(t, conta ? [conta] : contas(), mes);
  const anterior = r.centavos(fim - linhas.reduce((s, m) => s + m.valor, 0));
  // em "Todos", a transferência entre os próprios bancos não é entrada nem saída
  const contam = linhas.filter(m => conta || m.origem[0] !== "Transferências");
  const entradas = r.centavos(contam.reduce((s, m) => s + Math.max(m.valor, 0), 0));
  const saidas = r.centavos(contam.reduce((s, m) => s - Math.min(m.valor, 0), 0));
  const cabeca = topo("Extrato", `<span>${CALCULADORA}</span>`);
  app.tela.innerHTML = `${estado.naBarra ? cabeca.replace(/<button id="voltar">.*?<\/button>/, "<span></span>") : cabeca}<main><section class="quadro">
    <div class="chips rolar trilho">${["", ...contas()].map(c => `<button data-conta="${app.seguro(c)}" aria-pressed="${c === conta}">${app.seguro(c || "Todos")}</button>`).join("")}</div>
    <div class="calmes">${botaoMes(app.nomeDoMes(mes))}</div>
    ${conta ? '<button class="ligacao meio largo" id="ajustar">Ajustar saldo com o banco</button>' : ""}</section>
    <section class="quadro extrato">
      <div class="colunas titulo"><span>Data</span><span>Descrição</span><span>Entrada</span><span>Saída</span><span>Saldo</span></div>
      <div class="linha anterior"><span>Saldo no fim de ${app.nomeDoMes(r.mesMais(mes, -1)).toLowerCase()}</span><b>${app.dinheiro(anterior)}</b></div>
      ${linhas.map((m, i) => `<button class="colunas registro" data-i="${i}" data-soma="${m.valor}">
      <span>${app.diaMes(m.data)}</span><span>${app.seguro(m.descricao)}<small>${app.seguro([detalheDoExtrato(m), conta ? "" : m.conta].filter(Boolean).join(" · "))}</small></span>
      <span class="entra">${m.valor > 0 ? app.dinheiro(m.valor) : ""}</span><span class="sai">${m.valor < 0 ? app.dinheiro(-m.valor) : ""}</span><span>${app.dinheiro(m.saldo)}</span></button>`).join("")
      || '<p class="leve">Sem movimentos neste mês.</p>'}</section>
    <section class="quadro totais"><span>Entradas <b class="entra">${app.dinheiro(entradas)}</b></span>
      <span>Saídas <b class="sai">${app.dinheiro(saidas)}</b></span><span>Saldo final <b>${app.dinheiro(fim)}</b></span></section></main>`;
  $("main").classList.add("comtotais");
  $("#voltar")?.addEventListener("click", app.voltar);
  $("#escolher-mes").addEventListener("click", () => roleta(mes, m => { estado.mes = m; app.redesenhar(); }));
  todos("[data-conta]").forEach(b => b.addEventListener("click", () => { estado.conta = b.dataset.conta; app.redesenhar(); }));
  $("#ajustar")?.addEventListener("click", () => ajuste(conta, app.redesenhar));
  ligarSoma(`extrato ${mes} ${conta}`);
  todos("[data-i]").forEach(b => b.addEventListener("click", () => {
    const [aba, chave] = linhas[Number(b.dataset.i)].origem;
    if (aba === "Lançamentos") return app.ir({ nome: "detalhe", id: chave });
    if (aba === "Reembolsos") {
      if (confirm("Desfazer este reembolso?")) app.salvar(x => o.desfazerReembolso(x, chave)).then(app.redesenhar, e => alert(e.message));
      return;
    }
    if (aba === "Transferências") return app.ir({ nome: "transferencia", id: chave });
    const nomes = { "Ajustes de Saldo": "este ajuste de saldo", "Mov Aplicações": "este movimento da aplicação" };
    if (!nomes[aba]) return alert("Para desfazer o pagamento, use a aba Cartão no mês da fatura.");
    if (confirm(`Excluir ${nomes[aba]}?`)) app.excluir(x => o.excluirRegistro(x, aba, chave)).then(app.redesenhar, e => alert(e.message));
  }));
}

function ajuste(conta, depois) {
  const hoje = app.hoje();
  const fundo = folha(`<b>Ajustar ${app.seguro(conta)}</b><p class="leve" id="noapp"></p>
    <div class="campo"><label for="nobanco">Quanto há no banco</label><input id="nobanco" type="text" inputmode="decimal" autocomplete="off"></div>
    ${campoData("dia", "Data", hoje)}<p class="leve" id="previa"></p><button class="principal" id="gravar">Ajustar</button>`);
  const campo = fundo.querySelector("#nobanco"), previa = fundo.querySelector("#previa");
  const mostrar = () => {
    const atual = r.saldo(app.dados, conta, dia());
    fundo.querySelector("#noapp").textContent = `No app, em ${dataBR(dia())}: ${app.dinheiro(atual)}`;
    try { previa.textContent = `Será lançado um ajuste de ${app.dinheiro(r.centavos(o.lerValor(campo.value) - atual))}`; }
    catch { previa.textContent = ""; }
  };
  const dia = dataNaFolha(fundo, "dia", hoje, () => mostrar());
  campo.addEventListener("input", mostrar);
  mostrar();
  fundo.querySelector("#gravar").addEventListener("click", async () => {
    try { await app.salvar(t => o.ajustarSaldo(t, conta, campo.value, dia())); fundo.remove(); depois(); }
    catch (e) { previa.textContent = e.message; }
  });
}

export function abrirCompra(id) {
  const c = app.dados["Cartão Compras"].find(x => x["ID"] === id);
  app.ir({ nome: "lancar", tipo: "Cartão", id, f: {
    valor: numero(Math.abs(c["Valor"])), estorno: c["Valor"] < 0, data: c["Data"], cartao: c["Cartão"], fatura: c["Fatura"],
    faturaEscolhida: true, parcelas: 1, categoria: c["Categoria"], descricao: c["Descrição"], fixo: c["Fixo"] } });
}

// ---------------------------------------------------------------- conferir a fatura com a do banco
// As marcas e o valor do banco ficam só neste aparelho; não mudam nenhum dado.
const diasEntre = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;

export function conferir(estado) {
  const t = app.dados, { cartao, fatura } = estado, chave = `${fatura}|${cartao}`;
  const doCartao = m => r.compras(t, m).filter(c => r.semAcento(c["Cartão"]) === r.semAcento(cartao));
  const itens = doCartao(fatura).sort((a, b) => (a["Data"] || "").localeCompare(b["Data"] || "") || a["ID"] - b["ID"]);
  const total = r.totalFatura(t, fatura, cartao);
  const guardado = app.conferencia[chave] || { banco: "", marcas: [] };
  const marcas = new Set(guardado.marcas);
  // se o valor ou a data mudarem, a marca cai
  const assinatura = c => `${c["ID"]}|${c["Valor"]}|${c["Data"]}`;
  const fechos = [fatura, r.mesMais(fatura, -1)].map(m => o.datasDaFatura(t, cartao, m)[0]).filter(Boolean);
  const nomeDa = c => c["Descrição"] || c["Categoria"];
  const repetida = c => itens.some(x => x !== c && x["Valor"] === c["Valor"] && x["Data"] === c["Data"]);
  const lido = () => { try { return guardado.banco === "" ? null : o.lerValor(guardado.banco); } catch { return null; } };
  const diferenca = () => lido() === null ? null : r.centavos(lido() - total);
  const avisos = c => [repetida(c) && "pode estar repetida",
    diferenca() && r.centavos(c["Valor"] + diferenca()) === 0 && "mesmo valor da diferença",
    c["Data"] && fechos.some(d => diasEntre(c["Data"], d) <= 2) && "perto do fechamento"].filter(Boolean);

  app.tela.innerHTML = `${topo("Conferir fatura")}<main>
    <section class="quadro formulario"><p class="leve meio">${app.seguro(cartao)} · ${app.nomeDoMes(fatura)}</p>
      ${campoValor(app.seguro(guardado.banco), "Valor na fatura do banco")}
      <div class="linha"><span>Lançado no app</span><span>${app.dinheiro(total)}</span></div></section>
    <section class="quadro fica"><div class="linha forte" id="resultado" aria-live="polite"></div></section>
    <div id="dicas"></div>
    <section class="quadro">${itens.map((c, i) => `<div class="conferida"><button type="button" class="marca" data-i="${i}">
      <span>${app.seguro(nomeDa(c))}<small></small></span><b>${app.dinheiro(c["Valor"])}</b></button><button data-compra="${c["ID"]}" aria-label="Abrir a compra">›</button></div>`).join("")
      || '<p class="leve">Nenhuma compra nesta fatura.</p>'}</section>
    <section class="quadro"><button class="principal" id="lancar-falta">Lançar compra que falta</button></section></main>`;

  // a mesma caixa da calculadora, embaixo
  $("main").classList.add("somando");
  const caixa = Object.assign(document.createElement("div"), { className: "somabox" });
  caixa.setAttribute("role", "status");
  caixa.innerHTML = '<span><small></small><b></b></span><button type="button">Limpar</button>';
  app.tela.append(caixa);

  const atualizar = () => {
    const d = diferenca();
    $("#resultado").innerHTML = d === null ? '<span class="leve">Digite o valor para ver a diferença.</span><span></span>'
      : d === 0 ? '<span class="entra">✓ Confere</span><span></span>'
      : `<span>${d > 0 ? "Falta lançar" : "Sobrando no app"}</span><span class="sai">${app.dinheiro(Math.abs(d))}</span>`;
    // o que falta pode ter ido para a fatura vizinha
    const fora = d > 0 ? [-1, 1].flatMap(n => doCartao(r.mesMais(fatura, n))).filter(c => c["Valor"] === d) : [];
    $("#dicas").innerHTML = fora.map(c => `<p class="dica">${app.seguro(nomeDa(c))}, de ${app.diaMes(c["Data"])}, tem esse valor e está na fatura de ${app.nomeDoMes(c["Fatura"])}.
      <button class="ligacao" data-compra="${c["ID"]}">Abrir</button></p>`).join("");
    $("#dicas").querySelectorAll("[data-compra]").forEach(b => b.addEventListener("click", () => abrirCompra(Number(b.dataset.compra))));
    todos(".conferida small").forEach((s, i) => { s.textContent = [app.diaMes(itens[i]["Data"]), ...avisos(itens[i])].join(" · "); });
    const feitas = itens.filter(c => marcas.has(assinatura(c)));
    caixa.querySelector("small").textContent = feitas.length ? `${feitas.length} ${feitas.length === 1 ? "marcado" : "marcados"} de ${itens.length}` : "Toque nas compras para somar";
    caixa.querySelector("b").textContent = app.dinheiro(r.centavos(feitas.reduce((s, c) => s + c["Valor"], 0)));
    todos(".conferida .marca").forEach((b, i) => {
      const marcada = marcas.has(assinatura(itens[i]));
      b.parentElement.classList.toggle("marcada", marcada);
      b.setAttribute("aria-pressed", marcada);
    });
  };
  const guardar = () => app.guardarConferencia(chave, { banco: guardado.banco, marcas: [...marcas] });

  $("#voltar").addEventListener("click", app.voltar);
  $("#valor").addEventListener("input", e => { guardado.banco = e.target.value.trim(); atualizar(); guardar(); });
  todos(".marca").forEach(m => m.addEventListener("click", () => {
    const a = assinatura(itens[m.dataset.i]);
    marcas[marcas.has(a) ? "delete" : "add"](a);
    atualizar();
    guardar();
  }));
  caixa.querySelector("button").addEventListener("click", () => { marcas.clear(); atualizar(); guardar(); });
  todos(".conferida [data-compra]").forEach(b => b.addEventListener("click", () => abrirCompra(Number(b.dataset.compra))));
  $("#lancar-falta").addEventListener("click", () => app.ir({ nome: "lancar", tipo: "Cartão", f: {
    valor: "", data: app.hoje(), mes: null, categoria: "", descricao: "", paguei: false, conta: "", forma: "", de: "", para: "",
    aplicacao: "", movimento: "Aplicação", cartao, fatura, faturaEscolhida: true } }));
  atualizar();
}
