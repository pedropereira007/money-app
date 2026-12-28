// Visão anual (resumo, patrimônio, previsão) e cadastros.
import { abrirCompra } from "./telas.js";
import * as r from "./regras.js";
import * as o from "./operacoes.js";
import * as cad from "./cadastros.js";
import { valoresPorCategoria, patrimonio, previsao } from "./anual.js";
import { saldoAplicacao, classeDe } from "./contratos.js";
import { imposto, linhasDoImposto } from "./imposto.js";
import { montarPlanilha } from "./backup.js";
import { folha, escolha, texto, numero, topo, botaoAno, roleta } from "./telas.js";

let app;
export const ligar = contexto => { app = contexto; };

const $ = s => app.tela.querySelector(s);
const todos = s => [...app.tela.querySelectorAll(s)];
const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const valor = v => `<span class="${v < 0 ? "sai" : ""}">${app.dinheiro(v)}</span>`;
const linha = (atributos, nome, abaixo, direita) =>
  `<button class="registro" ${atributos}><span>${nome}${abaixo ? `<small>${abaixo}</small>` : ""}</span><span class="direita">${direita}</span></button>`;
const simples = (nome, direita) => `<div class="linha"><span>${nome}</span>${direita}</div>`;
const pintar = (titulo, corpo, direita) => {
  app.tela.innerHTML = `${topo(titulo, direita)}<main>${corpo}</main>`;
  $("#voltar").addEventListener("click", app.voltar);
};
const seletorDeAno = ano => `<div class="calmes">${botaoAno(ano)}</div>`;
const ligarAno = estado => {
  $("#escolher-ano")?.addEventListener("click", () => roleta(estado.ano, a => { estado.ano = a; app.redesenhar(); }));
};
const mesesDoAno = ano => MESES.map((_, i) => `${ano}-${String(i + 1).padStart(2, "0")}`);

// ---------------------------------------------------------------- visão anual
export function anual(estado) {
  estado.aba ??= "Resumo";
  estado.ano ??= Number(app.hoje().slice(0, 4));
  const abas = `<section class="quadro"><div class="chips">${["Resumo", "Patrimônio", "Previsão", "Imposto"].map(a =>
    `<button data-ver="${a}" aria-pressed="${a === estado.aba}">${a}</button>`).join("")}</div></section>`;
  ({ "Resumo": resumoDoAno, "Patrimônio": telaPatrimonio, "Previsão": telaPrevisao, "Imposto": telaImposto })[estado.aba](estado, abas);
  todos("[data-ver]").forEach(b => b.addEventListener("click", () => { estado.aba = b.dataset.ver; app.redesenhar(); }));
  ligarAno(estado);
}

function resumoDoAno(estado, abas) {
  const meses = mesesDoAno(estado.ano), valores = valoresPorCategoria(app.dados, meses);
  const total = tipo => meses.map(m => r.centavos(valores.filter(v => v.tipo === tipo).reduce((s, v) => s + (v.porMes[m] || 0), 0)));
  const entrou = total("Entrada"), saiu = total("Saída"), soma = l => r.centavos(l.reduce((s, v) => s + v, 0));
  const comDados = meses.map((m, i) => i).filter(i => entrou[i] || saiu[i]);
  pintar("Visão anual", `${abas}
    <section class="quadro">${seletorDeAno(estado.ano)}
      ${simples("Entrou no ano", `<span class="entra">${app.dinheiro(soma(entrou))}</span>`)}
      ${simples("Saiu no ano", `<span class="sai">${app.dinheiro(soma(saiu))}</span>`)}
      ${simples("Resultado", valor(r.centavos(soma(entrou) - soma(saiu))))}</section>
    <section class="quadro">${comDados.map(i => linha(`data-mes="${meses[i]}"`, MESES[i],
      `entrou ${app.dinheiro(entrou[i])} · saiu ${app.dinheiro(saiu[i])}`, valor(r.centavos(entrou[i] - saiu[i])))).join("")
      || '<p class="leve">Nada lançado neste ano.</p>'}</section>
    <section class="quadro lista"><button class="opcao" id="categorias"><span>Por categoria</span><i>›</i></button></section>`);
  todos("[data-mes]").forEach(b => b.addEventListener("click", () => app.abrirMes(b.dataset.mes)));
  $("#categorias").addEventListener("click", () => app.ir({ nome: "porCategoria", ano: estado.ano }));
}

export function porCategoria(estado) {
  estado.tipo ??= "Saída";
  const t = app.dados, meses = mesesDoAno(estado.ano);
  const grupoDe = nome => (t["Categorias"].find(c => r.semAcento(c["Categoria"]) === r.semAcento(nome)) || {})["Grupo"] || "Sem grupo";
  const grupos = new Map();
  let total = 0;
  for (const v of valoresPorCategoria(t, meses)) {
    const soma = r.centavos(meses.reduce((s, m) => s + (v.porMes[m] || 0), 0));
    if (v.tipo !== estado.tipo || !soma) continue;
    const g = grupoDe(v.categoria);
    grupos.set(g, [...(grupos.get(g) || []), [v.categoria, soma]]);
    total += soma;
  }
  const ordem = (a, b) => r.semAcento(a[0]).localeCompare(r.semAcento(b[0]));
  pintar("Por categoria", `<section class="quadro"><div class="chips">${[["Saída", "Despesas"], ["Entrada", "Receitas"]].map(([tipo, nome]) =>
    `<button data-tipo="${tipo}" aria-pressed="${tipo === estado.tipo}">${nome}</button>`).join("")}</div>
    <p class="leve meio">Total de ${estado.ano}</p><p class="grande meio">${app.dinheiro(r.centavos(total))}</p></section>
    ${[...grupos].sort(ordem).map(([grupo, itens]) => `<section class="quadro">${simples(`<b>${app.seguro(grupo)}</b>`,
      `<b>${app.dinheiro(r.centavos(itens.reduce((s, i) => s + i[1], 0)))}</b>`)}
      ${itens.sort(ordem).map(([nome, soma]) => simples(app.seguro(nome), `<span>${app.dinheiro(soma)}</span>`)).join("")}</section>`).join("")}`);
  todos("[data-tipo]").forEach(b => b.addEventListener("click", () => { estado.tipo = b.dataset.tipo; app.redesenhar(); }));
}

function telaPatrimonio(estado, abas) {
  const t = app.dados, atual = r.mesDe(app.hoje()), hoje = patrimonio(t, atual);
  const meses = mesesDoAno(estado.ano).filter(m => m < atual).reverse();
  pintar("Visão anual", `${abas}
    <section class="quadro"><p class="leve">Patrimônio líquido hoje</p><p class="grande">${app.dinheiro(hoje.total)}</p>
      ${simples("Contas", valor(hoje.contas))}${simples("Aplicações", valor(hoje.aplicacoes))}
      ${simples("A receber", valor(hoje.aReceber))}${simples("Dívidas", valor(-hoje.dividas))}</section>
    <section class="quadro">${seletorDeAno(estado.ano)}<p class="leve meio">No fim de cada mês</p>${meses.map(m =>
      simples(MESES[Number(m.slice(5)) - 1], valor(patrimonio(t, m).total))).join("") || '<p class="leve meio">Nada antes deste mês.</p>'}</section>`);
}

function telaPrevisao(estado, abas) {
  const lista = previsao(app.dados, app.hoje());
  pintar("Visão anual", `${abas}
    <section class="quadro"><p class="leve">Pode aplicar agora</p><p class="grande entra">${app.dinheiro(lista[0].podeAplicar)}</p>
      <p class="leve">sem faltar em nenhum mês seguinte</p></section>
    <section class="quadro"><p class="leve">Saldo previsto no fim de cada mês</p>${lista.map(l => linha(`data-previsto="${l.mes}"`, MESES[Number(l.mes.slice(5)) - 1],
      `entra ${app.dinheiro(l.entradas)} · sai ${app.dinheiro(l.saidas)}`, valor(l.saldo) + "<small>›</small>")).join("")}</section>`);
  todos("[data-previsto]").forEach(b => b.addEventListener("click", () => app.ir({ nome: "mesPrevisto", mes: b.dataset.previsto })));
}

export function mesPrevisto(estado) {
  const l = previsao(app.dados, app.hoje()).find(x => x.mes === estado.mes);
  if (!l) return app.voltar();
  pintar("Previsão", `<section class="quadro"><p class="leve meio">${app.nomeDoMes(l.mes)}</p>
    <p class="leve meio">Saldo no fim do mês</p><p class="grande meio">${app.dinheiro(l.saldo)}</p></section>
    <section class="quadro">${l.itens.map(i => `<div class="registro"><span>${app.seguro(i.descricao)}<small>${app.seguro(i.origem)}</small></span>
      <span class="direita"><span class="${i.valor < 0 ? "sai" : "entra"}">${app.dinheiro(i.valor)}</span></span></div>`).join("") || '<p class="leve">Nada previsto.</p>'}</section>`);
}

function telaImposto(estado, abas) {
  const d = imposto(app.dados, estado.ano), ano = estado.ano;
  const item = (nome, abaixo, v) => `<div class="registro"><span>${app.seguro(nome)}${abaixo ? `<small>${abaixo}</small>` : ""}</span><span class="direita">${app.dinheiro(v)}</span></div>`;
  const quadro = (titulo, itens) => `<section class="quadro"><b>${titulo}</b>${itens.join("") || '<p class="leve">Nada neste ano.</p>'}</section>`;
  const nomes = (titulo, lista) => quadro(titulo, lista.map(([n, v]) => item(n, "", v)));
  pintar("Visão anual", `${abas}
    <section class="quadro">${seletorDeAno(ano)}<p class="leve">Pelo dia em que o dinheiro entrou ou saiu. Confira com um contador.</p>
      <p class="aviso" role="alert"></p><button class="principal" id="gerar">Gerar planilha</button></section>
    ${quadro("Bens e dívidas em 31/12", d.bens.filter(b => b.v[ano] || b.v[ano - 1])
      .map(b => item(b.nome, `${b.tipo} · em ${ano - 1}: ${app.dinheiro(b.v[ano - 1] || 0)}`, b.v[ano] || 0)))}
    ${quadro("Rendimentos (Rec.) mês a mês", d.rendimentos.map(([m, c, v]) => item(c, MESES[m - 1], v)))}
    ${nomes("Juros por contrato", d.juros)}${nomes("Rendimento das aplicações", d.aplicacoes)}
    ${nomes("Outras entradas", d.outras)}${nomes("Despesas por categoria", d.despesas)}`);
  // a planilha é montada antes, para o toque já abrir o compartilhar
  const pronta = montarPlanilha([[`Resumo ${ano}`, linhasDoImposto(d)]], `Resumo ${ano}.xlsx`);
  $("#gerar").addEventListener("click", async () => {
    try {
      const arquivo = await pronta;
      if (navigator.canShare?.({ files: [arquivo] })) await navigator.share({ files: [arquivo] });
      else {
        const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(arquivo), download: arquivo.name });
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      }
    } catch (e) {
      // fechar a tela de compartilhar sem escolher não é erro
      if (e.name !== "AbortError") $(".aviso").textContent = "Não consegui gerar a planilha. Tente de novo.";
    }
  });
}

// ---------------------------------------------------------------- cadastros
const lista = (atributos, nome, abaixo) =>
  `<button class="opcao" ${atributos}><span>${nome}${abaixo ? `<small>${abaixo}</small>` : ""}</span><i>›</i></button>`;
const nomesDe = (aba, coluna) => app.dados[aba].map(x => x[coluna]);

export function cadastros() {
  const t = app.dados, fecha = o.fechamento(t);
  const cartoes = t["Cartões"].map(c => `${c["Cartão"]} · fecha ${c["Fechamento (dia)"] || "—"}, vence ${c["Vencimento (dia)"] || "—"}`);
  const sem = cad.semCategoria(t), fora = cad.foraDoMes(t);
  const semNome = sem.slice(0, 20).map(([aba, id]) => {
    const x = t[aba].find(y => y["ID"] === id);
    return lista(`data-sem="${id}" data-aba-de="${aba}"`, `Sem categoria: ${app.seguro(x["Descrição"] || id)}`, app.seguro(x["Categoria"]));
  });
  const conferir = sem.length || fora.length ? `<section class="quadro lista conferir"><b>Para conferir</b>
    ${fora.length ? `<p>${fora.length} lançamento(s) com data fora do mês</p><button class="principal" id="ajustar-datas">Ajustar datas</button>` : ""}${semNome.join("")}</section>` : "";
  pintar("Cadastros", `${conferir}<section class="quadro lista">
    ${lista('data-ir="Contas"', "Contas", app.seguro(nomesDe("Contas", "Conta").join(", ")))}
    ${lista('data-ir="Cartões"', "Cartões", app.seguro(cartoes.join(" | ")))}
    ${lista('data-ir="Categorias"', "Categorias", `${t["Categorias"].length} categorias`)}
    ${lista('data-ir="Aplicações"', "Aplicações", `${t["Aplicações"].length} aplicações`)}
    ${lista('id="limites"', "Limites por grupo", `${t["Limites"].length} com limite`)}
    ${lista('id="fechamento"', "Fechamento do mês", fecha ? `dia ${fecha} do mês seguinte` : "no último dia do mês")}</section>`);
  todos("[data-ir]").forEach(b => b.addEventListener("click", () => app.ir({ nome: "listaDe", que: b.dataset.ir })));
  $("#limites").addEventListener("click", () => app.ir({ nome: "limites" }));
  $("#ajustar-datas")?.addEventListener("click", async () => {
    if (!confirm("Trazer esses lançamentos para o próprio mês, mantendo o dia?")) return;
    try { await app.salvar(x => cad.ajustarDatas(x)); app.redesenhar(); }
    catch (e) { alert(e.message); }
  });
  todos("[data-sem]").forEach(b => b.addEventListener("click", () => {
    const id = Number(b.dataset.sem);
    if (b.dataset.abaDe === "Cartão Compras") abrirCompra(id);
    else app.ir({ nome: "detalhe", id });
  }));
  $("#fechamento").addEventListener("click", () => {
    const fundo = folha(`<b>Fechamento do mês</b><p class="leve">De 1 a 20 se o mês passa da virada. Vazio: acaba no último dia.</p>
      ${texto("dia", "Dia", fecha || "", 'inputmode="numeric"')}<p class="aviso" role="alert"></p><button class="principal" id="gravar">Guardar</button>`);
    fundo.querySelector("#gravar").addEventListener("click", async () => {
      try { await app.salvar(x => cad.definirFechamento(x, fundo.querySelector("#dia").value)); app.redesenhar(); }
      catch (e) { fundo.querySelector(".aviso").textContent = e.message; }
    });
  });
}

export function limites() {
  const t = app.dados;
  const grupos = [...new Set([...t["Categorias"].filter(c => c["Tipo"] === "Saída").map(c => c["Grupo"]), ...t["Limites"].map(l => l["Grupo"])].filter(Boolean))]
    .sort((a, b) => r.semAcento(a).localeCompare(r.semAcento(b)));
  pintar("Limites", `<section class="quadro lista"><b>Limite por mês de cada grupo</b>${grupos.map(g => {
    const v = cad.limiteDoGrupo(t, g);
    return `<button class="opcao" data-grupo="${app.seguro(g)}"><span>${app.seguro(g)}</span><i>${v ? app.dinheiro(v) : "sem limite"} ›</i></button>`;
  }).join("")}</section>`);
  todos("[data-grupo]").forEach(b => b.addEventListener("click", () => {
    const g = b.dataset.grupo, v = cad.limiteDoGrupo(t, g);
    const fundo = folha(`<b>${app.seguro(g)}</b>${texto("limite", "Limite por mês", v ? String(v).replace(".", ",") : "", 'inputmode="decimal"')}
      <p class="leve">Vazio ou zero tira o limite.</p><p class="aviso" role="alert"></p><button class="principal" id="gravar">Guardar</button>`);
    fundo.querySelector("#gravar").addEventListener("click", async () => {
      try { await app.salvar(x => cad.definirLimite(x, g, fundo.querySelector("#limite").value)); fundo.remove(); app.redesenhar(); }
      catch (e) { fundo.querySelector(".aviso").textContent = e.message; }
    });
  }));
}

export function listaDe(estado) {
  const t = app.dados, que = estado.que;
  let itens;
  if (que === "Contas") itens = t["Contas"].map(c => [c["Conta"], `saldo ${app.dinheiro(r.saldo(t, c["Conta"]))}`]);
  else if (que === "Cartões") itens = t["Cartões"].map(c => [c["Cartão"], `fecha ${c["Fechamento (dia)"] || "—"} · vence ${c["Vencimento (dia)"] || "—"}`]);
  else if (que === "Aplicações") itens = t["Aplicações"].map(a => [a["Aplicação"], `${classeDe(t, a["Aplicação"])} · ${app.dinheiro(saldoAplicacao(t, a["Aplicação"]))}`]);
  else itens = [...t["Categorias"]].sort((a, b) => (a["Tipo"] !== "Entrada") - (b["Tipo"] !== "Entrada") || r.semAcento(a["Categoria"]).localeCompare(r.semAcento(b["Categoria"])))
    .map(c => [c["Categoria"], [c["Tipo"], c["Grupo"], c["Fixo"] ? "fixo" : ""].filter(Boolean).join(" · ")]);
  pintar(que, `<section class="quadro lista">${itens.map(([nome, abaixo]) =>
    lista(`data-nome="${app.seguro(nome)}"`, app.seguro(nome), app.seguro(abaixo))).join("") || '<p class="leve">Nada cadastrado.</p>'}</section>`,
    '<button id="novo-item" aria-label="Novo">+</button>');
  todos("[data-nome]").forEach(b => b.addEventListener("click", () => app.ir({ nome: "cadastro", que, atual: b.dataset.nome })));
  $("#novo-item").addEventListener("click", () => app.ir({ nome: "cadastro", que }));
}

export function cadastro(estado) {
  const t = app.dados, { que, atual } = estado;
  const singular = { "Contas": "conta", "Cartões": "cartão", "Categorias": "categoria", "Aplicações": "aplicação" }[que];
  if (!estado.f) {
    if (que === "Contas") {
      const c = t["Contas"].find(x => x["Conta"] === atual);
      estado.f = { nome: atual || "", base: numero(c?.["Saldo base"]) };
    } else if (que === "Cartões") {
      const c = t["Cartões"].find(x => x["Cartão"] === atual);
      estado.f = { nome: atual || "", fechamento: c?.["Fechamento (dia)"] || "", vencimento: c?.["Vencimento (dia)"] || "" };
    } else if (que === "Aplicações") {
      const a = t["Aplicações"].find(x => x["Aplicação"] === atual);
      estado.f = { nome: atual || "", inicial: numero(a?.["Saldo inicial"]), classe: atual ? classeDe(t, atual) : cad.CLASSES[0] };
    } else {
      const c = atual ? cad.categoria(t, atual) : { "Grupo": "", "Tipo": "Saída", "Fixo": false };
      estado.f = { nome: atual || "", grupo: c["Grupo"], tipo: c["Tipo"], fixo: c["Fixo"], limite: numero(cad.limiteDoGrupo(t, c["Grupo"])) };
      estado.fixoAntes = c["Fixo"];
    }
  }
  const f = estado.f, decimal = 'inputmode="decimal"', inteiro = 'inputmode="numeric"';
  let campos = texto("nome", "Nome", f.nome);
  if (que === "Contas") campos += texto("base", "Saldo base", f.base, decimal) + '<p class="leve">O que a conta tinha antes do primeiro lançamento.</p>';
  else if (que === "Cartões") campos += texto("fechamento", "Dia do fechamento", f.fechamento, inteiro) + texto("vencimento", "Dia do vencimento", f.vencimento, inteiro);
  else if (que === "Aplicações") campos += texto("inicial", "Saldo inicial", f.inicial, decimal) + escolha("classe", "Classe", cad.CLASSES, f.classe);
  else {
    const grupos = [...new Set(t["Categorias"].map(c => c["Grupo"]).filter(Boolean))].sort((a, b) => r.semAcento(a).localeCompare(r.semAcento(b)));
    campos += texto("grupo", "Grupo", f.grupo, 'list="grupos"') + `<datalist id="grupos">${grupos.map(g => `<option value="${app.seguro(g)}">`).join("")}</datalist>`
      + (atual ? "" : escolha("tipo", "Tipo", ["Saída", "Entrada"], f.tipo))
      + `<label class="campo">Repete todo mês (fixo)<input type="checkbox" id="fixo" ${f.fixo ? "checked" : ""}></label>`
      + (f.tipo === "Saída" ? texto("limite", "Limite por mês do grupo", f.limite, decimal + ' placeholder="sem limite"') : "");
  }
  const emUso = que === "Categorias" && atual && cad.categoriaEmUso(t, atual);
  const destinos = emUso ? t["Categorias"].filter(c => c["Tipo"] === f.tipo && c["Categoria"] !== atual).map(c => c["Categoria"]).sort((a, b) => r.semAcento(a).localeCompare(r.semAcento(b))) : [];
  pintar(atual ? `Alterar ${singular}` : `${que === "Cartões" ? "Novo" : "Nova"} ${singular}`, `<section class="quadro formulario">${campos}
    <p class="aviso" role="alert"></p><button class="principal" id="salvar">Salvar</button></section>
    ${atual ? `<section class="quadro formulario">${emUso ? '<p class="leve">Essa categoria está em uso. Para excluir, escolha para onde vão os lançamentos.</p>'
      + escolha("destino", "Mover para", destinos, f.destino, "Escolher") : ""}<button class="item sai" id="excluir">Excluir ${singular}</button></section>` : ""}`);
  const guardar = () => todos(".formulario input, .formulario select").forEach(x => { f[x.id] = x.type === "checkbox" ? x.checked : x.value; });
  const tentar = async (acao, voltas = 1, como = app.salvar) => {
    try { await como(acao); while (voltas--) app.voltar(); }
    catch (e) { $(".aviso").textContent = e.message; $(".aviso").scrollIntoView({ block: "center" }); }
  };
  $("#tipo")?.addEventListener("change", () => { guardar(); app.redesenhar(); });
  $("#grupo")?.addEventListener("change", () => { guardar(); f.limite = numero(cad.limiteDoGrupo(t, f.grupo)); app.redesenhar(); });
  $("#salvar").addEventListener("click", () => {
    guardar();
    const desde = que === "Categorias" && atual && f.fixo !== estado.fixoAntes && confirm("Mudar também os lançamentos do mês atual em diante?") ? r.mesDe(app.hoje()) : null;
    const salvar = { "Contas": cad.salvarConta, "Cartões": cad.salvarCartao, "Categorias": cad.salvarCategoria, "Aplicações": cad.salvarAplicacao }[que];
    tentar(x => salvar(x, atual, f, desde));
  });
  $("#excluir")?.addEventListener("click", () => {
    guardar();
    if (!confirm(`Excluir ${atual}?`)) return;
    const excluir = { "Contas": cad.excluirConta, "Cartões": cad.excluirCartao, "Categorias": cad.excluirCategoria, "Aplicações": cad.excluirAplicacao }[que];
    tentar(x => excluir(x, atual, f.destino), 1, app.excluir);
  });
}
