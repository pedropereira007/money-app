// Lançar, Movimentos, Extrato e o detalhe de um lançamento.
import * as r from "./regras.js";
import * as o from "./operacoes.js";

/** app = { dados, mes, hoje(), ir(sub), voltar(), salvar(acao), tela, dinheiro, seguro, diaMes, nomeDoMes } */
let app;
export const ligar = contexto => { app = contexto; };

const $ = s => app.tela.querySelector(s);
const todos = s => [...app.tela.querySelectorAll(s)];
const dataBR = d => d ? `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "Escolher";
const topo = titulo => `<header class="topo"><button id="voltar" aria-label="Voltar">‹</button>${titulo}<span></span></header>`;
const linhaValor = v => `<span class="${v < 0 ? "sai" : "entra"}">${app.dinheiro(v)}</span>`;

// ---------------------------------------------------------------- peças: calendário e listas
function folha(html) {
  const fundo = document.createElement("div");
  fundo.className = "fundo";
  fundo.innerHTML = `<div class="painel"><button class="fechar" aria-label="Fechar">×</button>${html}</div>`;
  fundo.addEventListener("click", e => { if (e.target === fundo || e.target.closest(".fechar")) fundo.remove(); });
  app.tela.append(fundo);
  return fundo;
}

function calendario(marcada, escolher) {
  let mes = r.mesDe(marcada || app.hoje());
  const fundo = folha('<div class="cal"></div>'), caixa = fundo.querySelector(".cal");
  const desenhar = () => {
    const [a, m] = mes.split("-").map(Number);
    const vazios = new Date(a, m - 1, 1).getDay(), dias = new Date(a, m, 0).getDate();
    const celulas = "<span></span>".repeat(vazios) + Array.from({ length: dias }, (_, i) => {
      const d = r.diaNoMes(mes, i + 1);
      return `<button data-dia="${d}" class="${d === marcada ? "marcado" : d === app.hoje() ? "hoje" : ""}">${i + 1}</button>`;
    }).join("");
    caixa.innerHTML = `<div class="calmes"><button data-pular="-1" aria-label="Mês anterior">‹</button><b>${app.nomeDoMes(mes)}</b>
      <button data-pular="1" aria-label="Próximo mês">›</button></div><div class="dias">${[..."DSTQQSS"].map(x => `<i>${x}</i>`).join("")}${celulas}</div>`;
  };
  caixa.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (b?.dataset.pular) { mes = r.mesMais(mes, Number(b.dataset.pular)); desenhar(); }
    else if (b?.dataset.dia) { fundo.remove(); escolher(b.dataset.dia); }
  });
  desenhar();
}

function listaDeCategorias(tipo, escolher) {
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

const campoData = (id, rotulo, data) => `<div class="campo"><label>${rotulo}</label><button type="button" id="${id}">${dataBR(data)}</button></div>`;
const escolha = (id, rotulo, opcoes, atual, vazio = "") => `<div class="campo"><label for="${id}">${rotulo}</label><select id="${id}">
  ${vazio ? `<option value="">${vazio}</option>` : ""}${opcoes.map(x => `<option ${x === atual ? "selected" : ""}>${app.seguro(x)}</option>`).join("")}</select></div>`;
const texto = (id, rotulo, valor, extra = "") => `<div class="campo"><label for="${id}">${rotulo}</label><input id="${id}" type="text" autocomplete="off" value="${app.seguro(valor)}" ${extra}></div>`;
const campoValor = valor => `<div class="campo valor"><label for="valor">Valor</label><input id="valor" type="text" inputmode="decimal" placeholder="0,00" autocomplete="off" value="${valor}"></div>`;
const numero = v => v ? v.toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "";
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

  let corpo;
  if (estado.tipo === "Cartão") corpo = '<p class="leve">Lançar no cartão vem na próxima parte.</p>';
  else {
    corpo = campoValor(f.valor) + campoData("data", "Data", f.data);
    if (doLancamento) {
      if (meses.length > 1) corpo += `<div class="campo"><label>Entra no mês de</label><button type="button" id="mes">${app.nomeDoMes(f.mes)} ⇄</button></div>`;
      corpo += `<div class="campo"><label>Categoria</label><button type="button" id="categoria">${app.seguro(f.categoria || "Escolher")}</button></div>`
        + texto("descricao", "Descrição", f.descricao);
      if (!estado.id) corpo += `<div class="chips"><button type="button" data-paguei="1" aria-pressed="${f.paguei}">${tipo === "Entrada" ? "Já recebi" : "Já paguei"}</button>
        <button type="button" data-paguei="0" aria-pressed="${!f.paguei}">${tipo === "Entrada" ? "Vou receber" : "Vou pagar"}</button></div>`;
      corpo += escolha("conta", "Conta", contas(), f.conta, "Escolher") + escolha("forma", "Forma", o.FORMAS, f.forma, "Escolher");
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
  app.tela.innerHTML = `${topo(estado.id ? "Alterar" : "Lançar")}<main><section class="quadro formulario">
    ${estado.id ? "" : `<div class="tipos">${TIPOS.map(t => `<button type="button" data-tipo="${t}" aria-pressed="${t === estado.tipo}">${t}</button>`).join("")}</div>`}
    ${corpo}</section></main>`;

  const guardar = () => todos(".formulario input, .formulario select").forEach(c => { f[c.id] = c.value; });
  const redesenhar = () => lancar(estado);
  $("#voltar").addEventListener("click", app.voltar);
  todos("[data-tipo]").forEach(b => b.addEventListener("click", () => { guardar(); estado.tipo = b.dataset.tipo; f.categoria = ""; redesenhar(); }));
  todos("[data-paguei]").forEach(b => b.addEventListener("click", () => { guardar(); f.paguei = b.dataset.paguei === "1"; redesenhar(); }));
  $("#data")?.addEventListener("click", () => { guardar(); calendario(f.data, d => { f.data = d; redesenhar(); }); });
  $("#mes")?.addEventListener("click", () => { guardar(); f.mes = meses.find(m => m !== f.mes); redesenhar(); });
  $("#categoria")?.addEventListener("click", () => { guardar(); listaDeCategorias(tipo, c => { f.categoria = c; redesenhar(); }); });
  $("#movimento")?.addEventListener("change", () => { guardar(); redesenhar(); });

  const acao = t => {
    const c = { ...f, tipo };
    if (estado.tipo === "Transf.") return o.transferir(t, c);
    if (estado.tipo === "Aplicação") return o.movimentarAplicacao(t, { ...c, tipo: f.movimento });
    if (estado.id) return o.alterar(t, estado.id, c);
    const id = o.lancar(t, c);
    // dízimo à mão vira extra na linha do mês: não há o que confirmar aqui
    if (f.paguei && !(tipo === "Saída" && o.eDizimo(c.categoria))) o.confirmar(t, id, { data: f.data, conta: f.conta, forma: f.forma });
  };
  $("#salvar")?.addEventListener("click", () => { guardar(); tentar(acao); });
  $("#outro")?.addEventListener("click", () => {
    guardar();
    tentar(acao, () => { Object.assign(f, { valor: "", descricao: "", categoria: "" }); redesenhar(); });
  });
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
  if (linha["Contrato"]) corpo = `<p class="grande">${app.dinheiro(linha["Confirmado"] ? linha["Realizado"] : linha["Orçado"])}</p>
    <p class="leve">Parcela de contrato. Receber pelo app vem na parte de contratos.</p>`;
  else if (linha["Confirmado"]) corpo = `<p class="grande">${app.dinheiro(linha["Realizado"])}</p>
    <p class="leve">${entrada ? "Recebido" : "Pago"} em ${dataBR(linha["Data pagamento"])} · ${app.seguro(linha["Conta"])}${linha["Forma"] ? " · " + linha["Forma"] : ""}</p>
    <p class="aviso" role="alert"></p><button class="principal" id="desfazer">Desfazer ${entrada ? "o recebimento" : "o pagamento"}</button>`;
  else corpo = campoValor(f.valor) + campoData("data", entrada ? "Data do recebimento" : "Data do pagamento", f.data)
    + escolha("conta", "Conta", contas(), f.conta, "Escolher") + escolha("forma", "Forma", o.FORMAS, f.forma, "Escolher")
    + (o.tipoDeAplicacao(app.dados, linha) ? escolha("aplicacao", "Aplicação", aplicacoes(), f.aplicacao, "Nenhuma") : "")
    + `<p class="aviso" role="alert"></p><button class="principal" id="confirmar">Confirmar ${entrada ? "recebimento" : "pagamento"}</button>`;
  app.tela.innerHTML = `${topo(linha["Confirmado"] ? "Lançamento" : entrada ? "Receber" : "Pagar")}<main>
    <section class="quadro formulario">${cabeca}${corpo}</section>
    ${!automatica && !linha["Confirmado"] ? '<section class="quadro"><button class="item" id="alterar">Alterar</button><button class="item sai" id="excluir">Excluir</button></section>' : ""}</main>`;

  const guardar = () => todos(".formulario input, .formulario select").forEach(c => { f[c.id] = c.value; });
  $("#voltar").addEventListener("click", app.voltar);
  $("#data")?.addEventListener("click", () => { guardar(); calendario(f.data, d => { f.data = d; detalhe(estado); }); });
  $("#confirmar")?.addEventListener("click", () => { guardar(); tentar(t => o.confirmar(t, linha["ID"], f)); });
  $("#desfazer")?.addEventListener("click", () => { if (confirm("Desfazer? O saldo da conta volta.")) tentar(t => o.desfazer(t, linha["ID"])); });
  $("#excluir")?.addEventListener("click", () => {
    if (!confirm("Excluir este lançamento?")) return;
    app.salvar(t => o.excluir(t, linha["ID"])).then(app.voltar, e => alert(e.message));
  });
  $("#alterar")?.addEventListener("click", () => app.ir({
    nome: "lancar", id: linha["ID"], tipo: entrada ? "Receita" : "Despesa",
    f: { valor: numero(linha["Orçado"]), data: linha["Data"], mes: linha["Mês"], categoria: linha["Categoria"],
      descricao: linha["Descrição"], conta: linha["Conta"], forma: linha["Forma"] },
  }, true));
}

// ---------------------------------------------------------------- movimentos do mês
export function movimentos(estado) {
  const t = app.dados, mes = app.mes, filtro = estado.filtro || "Todos";
  const soma = lista => r.centavos(lista.reduce((s, x) => s + x[1], 0));
  const entrou = soma(r.receitasPorCategoria(t, mes)), saiu = soma(r.despesasPorGrupo(t, mes));
  let linhas = t["Lançamentos"].filter(x => x["Mês"] === mes).map(x => ({
    id: x["ID"], data: x["Confirmado"] ? x["Data pagamento"] || x["Data"] : x["Data"], nome: x["Descrição"] || x["Categoria"],
    valor: (x["Tipo"] === "Entrada" ? 1 : -1) * ((x["Confirmado"] ? x["Realizado"] : x["Orçado"]) || 0), feito: x["Confirmado"],
    situacao: x["Tipo"] === "Entrada" ? (x["Confirmado"] ? "recebido" : "a receber") : (x["Confirmado"] ? "pago" : "a pagar"),
  }));
  for (const cartao of r.faturasDoMes(t, mes)) {
    const falta = r.faltaNaFatura(t, mes, cartao), total = r.totalFatura(t, mes, cartao);
    linhas.push({ data: null, nome: `Fatura ${cartao}`, valor: -(falta || total), feito: !falta, situacao: falta ? "a pagar" : "paga" });
  }
  if (filtro !== "Todos") linhas = linhas.filter(x => !x.feito && (x.valor > 0) === (filtro === "A receber"));
  linhas.sort((a, b) => (a.data || "9").localeCompare(b.data || "9"));
  app.tela.innerHTML = `<header class="topo"><button id="antes" aria-label="Mês anterior">‹</button>${app.nomeDoMes(mes)}<button id="depois" aria-label="Próximo mês">›</button></header><main>
    <section class="quadro"><div class="dois centro2"><div>Entradas<b class="entra">${app.dinheiro(entrou)}</b></div><div>Saídas<b class="sai">${app.dinheiro(saiu)}</b></div></div>
    <div class="chips">${["Todos", "A receber", "A pagar"].map(x => `<button data-filtro="${x}" aria-pressed="${x === filtro}">${x}</button>`).join("")}</div></section>
    <section class="quadro">${linhas.length ? linhas.map(x => `<button class="registro" ${x.id ? `data-id="${x.id}"` : ""}>
      <span>${app.seguro(x.nome)}<small>${x.data ? app.diaMes(x.data) + " · " : ""}${x.situacao}</small></span>${linhaValor(x.valor)}</button>`).join("")
      : '<p class="leve">Nada aqui neste mês.</p>'}</section></main>`;
  $("#antes").addEventListener("click", () => app.mudarMes(-1));
  $("#depois").addEventListener("click", () => app.mudarMes(1));
  todos("[data-filtro]").forEach(b => b.addEventListener("click", () => { estado.filtro = b.dataset.filtro; movimentos(estado); }));
  todos("[data-id]").forEach(b => b.addEventListener("click", () => app.ir({ nome: "detalhe", id: Number(b.dataset.id) })));
}

// ---------------------------------------------------------------- extrato
export function extrato(estado) {
  const t = app.dados, mes = estado.mes ??= r.mesDe(app.hoje()), conta = estado.conta || "";
  const { linhas, fim } = o.extrato(t, conta ? [conta] : contas(), mes);
  app.tela.innerHTML = `${topo("Extrato")}<main><section class="quadro">
    <div class="chips rolar">${["", ...contas()].map(c => `<button data-conta="${app.seguro(c)}" aria-pressed="${c === conta}">${app.seguro(c || "Todos")}</button>`).join("")}</div>
    <div class="calmes"><button id="antes" aria-label="Mês anterior">‹</button><b>${app.nomeDoMes(mes)}</b><button id="depois" aria-label="Próximo mês">›</button></div>
    <p class="leve meio">Saldo no fim do mês</p><p class="grande meio">${app.dinheiro(fim)}</p>
    ${conta ? '<button class="ligacao meio largo" id="ajustar">Ajustar saldo com o banco</button>' : ""}</section>
    <section class="quadro">${linhas.length ? linhas.map((m, i) => `<button class="registro" data-i="${i}">
      <span>${app.seguro(m.descricao)}<small>${app.diaMes(m.data)} · ${app.seguro(m.conta)}</small></span>
      <span class="direita">${linhaValor(m.valor)}<small>${app.dinheiro(m.saldo)}</small></span></button>`).join("")
      : '<p class="leve">Sem movimentos neste mês.</p>'}</section></main>`;
  $("#voltar").addEventListener("click", app.voltar);
  $("#antes").addEventListener("click", () => { estado.mes = r.mesMais(mes, -1); extrato(estado); });
  $("#depois").addEventListener("click", () => { estado.mes = r.mesMais(mes, 1); extrato(estado); });
  todos("[data-conta]").forEach(b => b.addEventListener("click", () => { estado.conta = b.dataset.conta; extrato(estado); }));
  $("#ajustar")?.addEventListener("click", () => ajuste(conta, () => extrato(estado)));
  todos("[data-i]").forEach(b => b.addEventListener("click", () => {
    const [aba, chave] = linhas[Number(b.dataset.i)].origem;
    if (aba === "Lançamentos") return app.ir({ nome: "detalhe", id: chave });
    const nomes = { "Transferências": "esta transferência", "Ajustes de Saldo": "este ajuste de saldo", "Mov Aplicações": "este movimento da aplicação" };
    if (!nomes[aba]) return alert("Fatura e reembolso são mexidos pelas telas deles, que vêm depois.");
    if (confirm(`Excluir ${nomes[aba]}?`)) app.salvar(x => o.excluirRegistro(x, aba, chave)).then(() => extrato(estado), e => alert(e.message));
  }));
}

function ajuste(conta, depois) {
  const hoje = app.hoje(), atual = r.saldo(app.dados, conta, hoje);
  const fundo = folha(`<b>Ajustar ${app.seguro(conta)}</b><p class="leve">No app, hoje: ${app.dinheiro(atual)}</p>
    <div class="campo"><label for="nobanco">Quanto há no banco</label><input id="nobanco" type="text" inputmode="decimal" autocomplete="off"></div>
    <p class="leve" id="previa"></p><button class="principal" id="gravar">Ajustar</button>`);
  const campo = fundo.querySelector("#nobanco"), previa = fundo.querySelector("#previa");
  campo.addEventListener("input", () => {
    try { previa.textContent = `Será lançado um ajuste de ${app.dinheiro(r.centavos(o.lerValor(campo.value) - atual))}`; }
    catch { previa.textContent = ""; }
  });
  fundo.querySelector("#gravar").addEventListener("click", async () => {
    try { await app.salvar(t => o.ajustarSaldo(t, conta, campo.value, hoje)); fundo.remove(); depois(); }
    catch (e) { previa.textContent = e.message; }
  });
}
