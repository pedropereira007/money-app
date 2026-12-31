import { avisos, juntar } from "./avisos.js";
import { lerPlanilha } from "./planilha.js";
import * as r from "./regras.js";
import { ler, gravar, embaralhar, confere } from "./guardar.js";
import { montarBackup } from "./backup.js";
import * as cofre from "./cofre.js";
import * as telas from "./telas.js";
import { mudar, copiarOrcamento } from "./operacoes.js";
import * as investir from "./contratos_telas.js";
import * as ano from "./anual_telas.js";
import { previsao, patrimonio } from "./anual.js";
import { faltaComecar } from "./comecar.js";
import { saldoAplicacao, classeDe } from "./contratos.js";

const VERSAO = "10.0";
const tela = document.getElementById("tela");
const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const CORES = ["#0E4F45", "#3DA58A", "#D99A2B", "#C9603F", "#8a938e"];
let dados = null, mes = null, aba = "inicio", pagina = 0, ultimoBackup = null, temCodigo = false, sub = null, mesDoBackup = "", mudouDesde = "";
let conferencia = {}, senhaBackup = null;
const pilha = [];
const listaEstado = { filtro: "Todos" };
const cartaoEstado = {};
const extratoEstado = { naBarra: true };   // o extrato da barra de baixo não tem Voltar

const dinheiro = v => (v < 0 ? "− " : "") + Math.abs(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nomeDoMes = m => `${MESES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
const diaMes = d => d ? `${d.slice(8)}/${d.slice(5, 7)}` : "";
const hoje = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const seguro = t => String(t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const $ = s => tela.querySelector(s);

function mostrar(html) { tela.innerHTML = html; }

// ---------------------------------------------------------------- código
// teclado próprio: abre pronto, sem esperar o do aparelho
const teclado = () => `<div class="teclado">${[1, 2, 3, 4, 5, 6, 7, 8, 9, "", 0, "apagar"].map(k => k === "" ? "<span></span>"
  : `<button type="button" data-tecla="${k}"${k === "apagar" ? ' aria-label="Apagar"' : ""}>${k === "apagar" ? "⌫" : k}</button>`).join("")}</div>`;
// teclado de verdade também vale (no computador)
let teclar = null;
document.addEventListener("keydown", e => {
  if (!teclar || !$(".teclado")) return;
  if (/^[0-9]$/.test(e.key)) teclar(e.key);
  else if (e.key === "Backspace") teclar("apagar");
});

function pedirCodigo(titulo, aoCompletar, extra = "", tam = 6) {
  mostrar(`<div class="centro codigo"><div>
    <img src="icones/icone-180.png" alt="Money" width="76" height="76"><b>${titulo}</b>
    <div class="marcas" role="status">${"<span></span>".repeat(tam)}</div>
    <button type="button" class="ligacao" id="ver" aria-pressed="false">Ver o código</button>
    <p class="aviso" role="alert"></p>${teclado()}${extra}</div></div>`);
  const marcas = tela.querySelectorAll(".marcas span"), caixa = $(".marcas");
  let digitado = "", aVista = false, ocupado = false;
  const pintar = () => {
    marcas.forEach((m, i) => { m.className = i < digitado.length ? "cheia" : ""; m.textContent = aVista && i < digitado.length ? digitado[i] : ""; });
    caixa.classList.toggle("avista", aVista);
    caixa.setAttribute("aria-label", `${digitado.length} de ${tam} números`);
  };
  $("#ver").addEventListener("click", () => {
    aVista = !aVista;
    $("#ver").textContent = aVista ? "Esconder o código" : "Ver o código";
    $("#ver").setAttribute("aria-pressed", aVista);
    pintar();
  });
  teclar = async k => {
    if (ocupado) return;
    if (k === "apagar") digitado = digitado.slice(0, -1);
    else if (digitado.length < tam) digitado += k;
    $(".aviso").textContent = "";
    pintar();
    if (digitado.length < tam) return;
    ocupado = true;
    const erro = await aoCompletar(digitado);
    if (erro && caixa.isConnected) {
      digitado = "";
      ocupado = false;
      pintar();
      $(".aviso").textContent = erro;
    }
  };
  tela.querySelectorAll("[data-tecla]").forEach(b => b.addEventListener("click", () => teclar(b.dataset.tecla)));
  pintar();
}

const botaoCancelar = `<button type="button" class="ligacao contorno" id="cancelar">Cancelar</button>`;
const ligarCancelar = cancelar => cancelar && $("#cancelar").addEventListener("click", cancelar);

function criarCodigo(depois, cancelar, erro = "", tam = 6) {
  const extra = cancelar ? botaoCancelar : "";
  const escolha = `<div class="tamanho">${[6, 8].map(n =>
    `<button type="button" data-tam="${n}" aria-pressed="${n === tam}">${n} números</button>`).join("")}</div>`;
  pedirCodigo(`Crie um código de ${tam} números`, async primeiro => {
    pedirCodigo("Digite o código de novo", async segundo => {
      if (segundo !== primeiro) return criarCodigo(depois, cancelar, "Os dois não são iguais.", tam);
      pedirLembrete(primeiro, depois, cancelar);
    }, extra, tam);
    ligarCancelar(cancelar);
  }, escolha + extra, tam);
  ligarCancelar(cancelar);
  tela.querySelectorAll(".tamanho button").forEach(b =>
    b.addEventListener("click", () => criarCodigo(depois, cancelar, "", Number(b.dataset.tam))));
  $(".aviso").textContent = erro;
}

const primeiraLetra = t => [...t.trim()][0]?.toLocaleUpperCase("pt-BR") || "";
// a primeira letra em destaque, o resto escondido (sempre o mesmo tanto, para não entregar o tamanho)
const pista = letra => `<p class="pista" aria-label="Começa com ${seguro(letra)}"><b>${seguro(letra)}</b>•••••</p>`;

function pedirLembrete(codigo, depois, cancelar) {
  mostrar(`<div class="centro alto"><form class="cartao"><b>Se esquecer o código</b>
    <label for="lembrete">Lembrete de senha</label><input id="lembrete" type="text" autocomplete="off">
    <p>Se esquecer, o app mostra a primeira letra e você digita o nome.</p>
    <p class="aviso" role="alert"></p><button class="principal">Guardar</button>${cancelar ? botaoCancelar : ""}</form></div>`);
  ligarCancelar(cancelar);
  $("#lembrete").focus();
  $("form").addEventListener("submit", async e => {
    e.preventDefault();
    const nome = r.semAcento($("#lembrete").value);
    if (!nome) { $(".aviso").textContent = "Escreva o nome."; return; }
    await gravar("senha", { codigo: await embaralhar(codigo), lembrete: await embaralhar(nome), letra: primeiraLetra($("#lembrete").value), tam: codigo.length, erros: 0, espera: 0 });
    temCodigo = true;
    depois();
  });
}

/** Confere o código atual. Devolve a mensagem de erro, ou chama depois(). */
async function exigirCodigo(titulo, depois, cancelar) {
  const tam = (await ler("senha")).tam || 6;
  pedirCodigo(titulo, async digitado => {
    const s = await ler("senha");
    if (Date.now() < s.espera) return `Espere ${Math.ceil((s.espera - Date.now()) / 1000)} segundos.`;
    if (await confere(digitado, s.codigo)) {
      await gravar("senha", { ...s, erros: 0 });
      depois();
      return;
    }
    const erros = s.erros + 1;
    await gravar("senha", { ...s, erros: erros % 5, espera: erros >= 5 ? Date.now() + 60000 : 0 });
    return erros >= 5 ? "Muitas tentativas. Espere 60 segundos." : "Código errado.";
  }, `<button class="ligacao" id="esqueci">Esqueci o código</button>${cancelar ? botaoCancelar : ""}`, tam);
  $("#esqueci").addEventListener("click", () => esqueci(depois === abrirDados ? entrar : cancelar));
  ligarCancelar(cancelar);
}

// o código vem desligado; quem quiser liga em Mais
async function entrar() {
  temCodigo = Boolean(await ler("senha"));
  if (!temCodigo) return abrirDados();
  exigirCodigo("Digite o código", abrirDados);
}

async function esqueci(voltar) {
  const { letra } = await ler("senha");
  mostrar(`<div class="centro alto"><form class="cartao"><b>Esqueci o código</b>${letra ? pista(letra) : ""}
    <label for="lembrete">Lembrete de senha</label><input id="lembrete" type="text" autocomplete="off">
    <p class="aviso" role="alert"></p><button class="principal">Conferir</button>
    <button type="button" class="ligacao" id="voltar">Voltar</button></form></div>`);
  $("#voltar").addEventListener("click", voltar);
  $("form").addEventListener("submit", async e => {
    e.preventDefault();
    const s = await ler("senha");
    if (Date.now() < s.espera) { $(".aviso").textContent = "Espere um minuto."; return; }
    // quem cadastrou antes da versão 10 tem o nome guardado como "animal"
    if (await confere(r.semAcento($("#lembrete").value), s.lembrete || s.animal)) return criarCodigo(dados ? desenhar : abrirDados);
    const erros = s.erros + 1;
    await gravar("senha", { ...s, erros: erros % 5, espera: erros >= 5 ? Date.now() + 60000 : 0 });
    $(".aviso").textContent = "Não confere.";
  });
}

// ---------------------------------------------------------------- planilha
export async function importar(arquivo) {
  const novos = r.montarDados(await lerPlanilha(await arquivo.arrayBuffer()));
  await gravar("dados", novos);
  dados = novos;
  // o que veio de uma planilha já está guardado nela
  await marcarMudanca("");
  await atualizar();
  mes = r.mesInicial(dados, hoje());
  aba = "inicio";
  sub = null;
  pilha.length = 0;
  desenhar();
}

const campoDeArquivo = `<label class="principal">Escolher a planilha<input id="arquivo" type="file" accept=".xlsx" hidden></label><p class="aviso" role="alert"></p>`;

function ligarArquivo() {
  $("#arquivo").addEventListener("change", async e => {
    const arquivo = e.target.files[0];
    if (!arquivo) return;
    if (dados && !confirm("A planilha escolhida vai substituir os dados do celular. Continuar?")) return;
    $(".aviso").textContent = "Lendo a planilha...";
    try {
      const bytes = new Uint8Array(await arquivo.arrayBuffer());
      if (cofre.temSenha(bytes)) return abrirComSenha(bytes);
      await importar(arquivo);
    }
    catch (erro) { $(".aviso").textContent = erro.message; e.target.value = ""; }
  });
}

// backup protegido: pede a senha; o lembrete mostra a primeira letra
function abrirComSenha(bytes) {
  const letra = cofre.letraDoArquivo(bytes);
  mostrar(`<div class="centro alto"><form class="cartao"><b>Este backup tem senha</b>
    <label for="senha">Senha do backup</label><input id="senha" type="password" autocomplete="off">
    <p class="aviso" role="alert"></p><button class="principal">Abrir</button>
    ${letra ? '<button type="button" class="ligacao" id="lembrar">Ver lembrete</button><div id="pista"></div>' : ""}
    <button type="button" class="ligacao" id="voltar">Voltar</button></form></div>`);
  const sair = () => dados ? desenhar() : abrirDados();
  $("#voltar").addEventListener("click", sair);
  $("#lembrar")?.addEventListener("click", () => { $("#pista").innerHTML = pista(letra); });
  $("#senha").focus();
  $("form").addEventListener("submit", async e => {
    e.preventDefault();
    const senha = $("#senha").value;
    $(".aviso").textContent = "Abrindo...";
    try {
      const planilha = await cofre.abrir(bytes, senha);
      // celular novo: os próximos backups continuam protegidos
      if (!senhaBackup) {
        senhaBackup = { ...await cofre.prepararSenha(senha), letra };
        await gravar("senhaBackup", senhaBackup);
      }
      await importar(new Blob([planilha]));
    } catch (erro) { $(".aviso").textContent = erro.message; }
  });
}

// cadastrar, trocar ou tirar a senha do backup
function senhaDoBackup() {
  const atual = senhaBackup;
  mostrar(`<div class="centro alto"><form class="cartao"><b>Senha do backup</b>
    ${atual ? '<label for="atual">Senha atual</label><input id="atual" type="password" autocomplete="off">' : ""}
    <label for="nova">${atual ? "Senha nova" : "Senha"}</label><input id="nova" type="password" autocomplete="off">
    <label for="repete">Repita a senha</label><input id="repete" type="password" autocomplete="off">
    <label for="lembrete">Lembrete de senha</label><input id="lembrete" type="text" autocomplete="off">
    <button type="button" class="ligacao" id="ver">Ver a senha</button>
    <p>Mínimo de 8 caracteres. Se esquecer a senha, o backup não abre mais.</p>
    <p class="aviso" role="alert"></p><button class="principal">Guardar senha</button>
    ${atual ? '<button type="button" class="ligacao sai" id="tirar">Tirar a senha</button><button type="button" class="ligacao" id="esqueci">Esqueci a senha atual</button>' : ""}
    ${botaoCancelar}</form></div>`);
  ligarCancelar(desenhar);
  const dizer = texto => { $(".aviso").textContent = texto; };
  const atualConfere = async () => {
    dizer("Conferindo...");
    if (await cofre.senhaConfere($("#atual").value, atual)) return true;
    dizer("A senha atual não confere.");
    return false;
  };
  const guardar = async nova => {
    senhaBackup = nova;
    await gravar("senhaBackup", nova);
    desenhar();
  };
  $("#ver").addEventListener("click", () => {
    const esconder = $("#ver").textContent === "Esconder a senha";
    tela.querySelectorAll("#atual, #nova, #repete").forEach(c => { c.type = esconder ? "password" : "text"; });
    $("#ver").textContent = esconder ? "Ver a senha" : "Esconder a senha";
  });
  $("#tirar")?.addEventListener("click", async () => {
    if (await atualConfere() && confirm("Os próximos backups vão sair sem senha. Tirar a senha?")) await guardar(null);
  });
  $("#esqueci")?.addEventListener("click", async () => {
    if (confirm("Apagar a senha para cadastrar outra? Os backups já feitos continuam com a senha antiga.")) {
      await guardar(null);
      senhaDoBackup();
    }
  });
  $("form").addEventListener("submit", async e => {
    e.preventDefault();
    const senha = $("#nova").value, lembrete = $("#lembrete").value;
    if (senha.length < 8) return dizer("A senha precisa de 8 caracteres ou mais.");
    if (senha !== $("#repete").value) return dizer("As duas senhas não são iguais.");
    if (!r.semAcento(lembrete)) return dizer("Escreva o lembrete de senha.");
    if (r.semAcento(lembrete).includes(r.semAcento(senha))) return dizer("O lembrete não pode ser a própria senha.");
    if (atual && !await atualConfere()) return;
    dizer("Guardando...");
    await guardar({ ...await cofre.prepararSenha(senha), letra: primeiraLetra(lembrete) });
  });
}

async function abrirDados() {
  dados = await ler("dados") || null;
  ultimoBackup = await ler("backup") || null;
  mesDoBackup = await ler("mesDoBackup") || "";
  mudouDesde = await ler("mudouDesde") || "";
  conferencia = await ler("conferencia") || {};
  senhaBackup = await ler("senhaBackup") || null;
  if (!dados) {
    mostrar(`<div class="centro"><div class="cartao"><b>Traga a sua planilha</b>
      <p>Ela é lida só neste aparelho.</p>${campoDeArquivo}<p>Versão ${VERSAO}</p></div></div>`);
    return ligarArquivo();
  }
  await atualizar();
  mes = r.mesInicial(dados, hoje());
  desenhar();
}

// ---------------------------------------------------------------- telas
const DESENHOS = {
  cadeado: "M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z",
  inicio: "M4 11l8-7 8 7M6 10v10h12V10",
  lista: "M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1",
  extrato: "M3 10l9-6 9 6M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18",
  cartao: "M3 6h18v12H3zM3 10h18",
  mais: "M4 7h16M4 12h16M4 17h16",
};
const icone = n => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${DESENHOS[n]}"/></svg>`;

const ABAS = [["inicio", "Início"], ["lista", "Movimentos"], ["extrato", "Extrato"], ["cartao", "Cartão"], ["mais", "Mais"]];
let abaMarcada = null;   // onde o vidro estava
function barra() {
  const para = ABAS.findIndex(([id]) => id === aba), de = abaMarcada ?? para;
  abaMarcada = para;
  return `<nav><i class="vidro${de === para ? "" : " desliza"}" style="--de:${de};--para:${para}" aria-hidden="true"></i>${ABAS
    .map(([id, nome]) => `<button data-aba="${id}" ${aba === id ? 'aria-current="page"' : ""}>${icone(id)}${nome}</button>`).join("")}</nav>`;
}

function rosca(titulo, itens, vazio) {
  const grupos = itens.filter(g => g[1] > 0);
  const total = r.centavos(grupos.reduce((s, g) => s + g[1], 0));
  if (!total) return `<div class="folha"><b>${titulo}</b><p class="leve">${vazio}</p></div>`;
  const partes = grupos.length > 5 ? [...grupos.slice(0, 4), ["Outros", grupos.slice(4).reduce((s, g) => s + g[1], 0)]] : grupos;
  let antes = 0;
  const dentro = g => g[1] / total >= 0.06;   // fatia menor que isso não comporta o número
  const numeros = [];
  const arcos = partes.map((g, i) => {
    const p = g[1] / total * 100;
    const arco = `<circle cx="21" cy="21" r="15.9" stroke="${CORES[i]}" stroke-dasharray="${p} ${100 - p}" stroke-dashoffset="${-antes}"/>`;
    const meio = (antes + p / 2) / 100 * 2 * Math.PI - Math.PI / 2;
    if (dentro(g)) numeros.push(`<text class="fatia" x="${(21 + 15.9 * Math.cos(meio)).toFixed(2)}" y="${(22 + 15.9 * Math.sin(meio)).toFixed(2)}" text-anchor="middle">${Math.round(p)}%</text>`);
    antes += p;
    return arco;
  }).join("");
  return `<div class="folha"><b>${titulo}</b><div class="rosca">
    <svg viewBox="0 0 42 42" role="img" aria-label="Total ${dinheiro(total)}"><g fill="none" stroke-width="9.6" transform="rotate(-90 21 21)">${arcos}</g>${numeros.join("")}
    <text x="21" y="22.8" text-anchor="middle">${dinheiro(total)}</text></svg>
    <ul>${partes.map((g, i) => `<li><i style="background:${CORES[i]}"></i><span>${seguro(g[0] || "Sem grupo")}</span>${dentro(g) ? "" : `${Math.round(g[1] / total * 100)}%`}</li>`).join("")}</ul></div></div>`;
}

function entradasESaidas(entradas, saidas) {
  const maior = Math.max(entradas, saidas, 1);
  const barraDe = (nome, valor, classe) => `<div class="linha"><span>${nome}</span><span class="${classe}">${dinheiro(valor)}</span></div>
    <progress class="${classe}" max="${maior}" value="${Math.max(valor, 0)}"></progress>`;
  return `<div class="folha"><b>Entradas e saídas</b>${barraDe("Entradas", entradas, "entra")}${barraDe("Saídas", saidas, "sai")}
    <div class="linha"><span>Diferença</span><span>${dinheiro(r.centavos(entradas - saidas))}</span></div></div>`;
}

// investimentos e patrimônio como estavam no fim do mês escolhido
function investimentosEPatrimonio() {
  const p = patrimonio(dados, mes), fim = r.diaNoMes(mes, 31), grupos = new Map([["Juros e capital", p.aReceber]]);
  for (const a of dados["Aplicações"]) {
    const classe = classeDe(dados, a["Aplicação"]);
    grupos.set(classe, r.centavos((grupos.get(classe) || 0) + saldoAplicacao(dados, a["Aplicação"], fim)));
  }
  const investido = r.centavos(p.aplicacoes + p.aReceber);
  const linhas = [["Contas", p.contas], ["Investimentos", investido], ["Dívidas", -p.dividas]];
  return atalho(rosca("Investimentos", [...grupos].sort((a, b) => b[1] - a[1]), "Nenhum investimento."), "ver-investimentos")
    + `<div class="folha patrimonio" id="ver-patrimonio" role="button"><b>Patrimônio</b>${linhas.map(([nome, v]) =>
      `<div class="linha"><span>${nome}</span><span class="${v < 0 ? "sai" : ""}">${dinheiro(v)}</span></div>`).join("")}
      <p>Patrimônio líquido<b class="${p.total < 0 ? "sai" : ""}">${dinheiro(p.total)}</b></p></div>`;
}

// cada quadro dos gráficos abre a tela do que ele mostra
const atalho = (html, id) => html.replace(/class="folha( patrimonio)?"/, (classe) => `${classe} id="${id}" role="button"`);

// cartão, contas e próximos meses, como no Início do computador
function cartaoContasEMeses() {
  const linhas = r.orcamento(dados, mes), soma = campo => r.centavos(linhas.reduce((s, l) => s + l[campo], 0));
  const orcado = soma("orcado"), realizado = soma("realizado"), saldo = r.centavos(orcado - realizado);
  const item = (nome, v, classe = v < 0 ? "sai" : "") => `<div class="linha"><span>${nome}</span><span class="${classe}">${dinheiro(v)}</span></div>`;
  const ate = mes < r.mesDe(hoje()) ? r.diaNoMes(mes, 31) : undefined;
  const quadro = (id, titulo, corpo) => `<div class="folha compacta" id="${id}" role="button"><b>${titulo}</b>${corpo}</div>`;
  return quadro("ver-cartao", "Cartão do mês", item("Orçado", orcado) + item("Realizado", realizado) + item("Saldo", saldo, saldo < 0 ? "sai" : "entra")
      + `<progress class="${saldo < 0 ? "sai" : "entra"}" max="${Math.max(orcado, realizado, 1)}" value="${Math.max(realizado, 0)}"></progress>`)
    + quadro("ver-contas", "Contas", dados["Contas"].map(c => item(seguro(c["Conta"]), r.saldo(dados, c["Conta"], ate))).join(""))
    + quadro("ver-previsao", "Próximos meses", previsao(dados, hoje()).map(l => {
      const sobra = r.centavos(l.entradas - l.saidas);
      return `<div class="linha tres"><span>${nomeDoMes(l.mes).slice(0, 3)}</span><span class="${sobra < 0 ? "sai" : "leve"}">${sobra > 0 ? "+ " : ""}${dinheiro(sobra)}</span><span class="${l.saldo < 0 ? "sai" : ""}">${dinheiro(l.saldo)}</span></div>`;
    }).join(""));
}

function graficos() {
  const despesas = r.despesasPorGrupo(dados, mes), receitas = r.receitasPorCategoria(dados, mes);
  const total = l => r.centavos(l.reduce((s, g) => s + g[1], 0));
  return `<section class="quadro"><div class="carrossel">
    ${atalho(rosca("Despesas por categoria", despesas, "Sem despesas neste mês."), "ver-grupos")}
    ${atalho(rosca("Receitas por categoria", receitas, "Sem receitas neste mês."), "ver-receitas")}
    ${atalho(entradasESaidas(total(receitas), total(despesas)), "ver-movimentos")}
    ${investimentosEPatrimonio()}
    ${cartaoContasEMeses()}
    </div><div class="pontos">${[0, 1, 2, 3, 4, 5, 6, 7].map(i => `<i class="${i === pagina ? "este" : ""}"></i>`).join("")}</div></section>`;
}

function inicio() {
  const s = r.resumo(dados, mes);
  const inicial = r.saldoTotal(dados, r.diaNoMes(r.mesMais(mes, -1), 31));
  const lista = r.proximos(dados, mes);
  // mês que já passou mostra o que sobrou dele, não a previsão
  const passado = mes < r.mesDe(hoje()), quarto = passado ? r.centavos(s.entradas - s.saidas) : s.previsto;
  return `${telas.topoDoMes(nomeDoMes(mes))}
    <main class="fixa">
      <section class="quadro saldos${passado ? " fechado" : ""}"><div><b>${dinheiro(inicial)}</b>Inicial</div>
        <div class="atual" id="ver-extrato" role="button"><b>${dinheiro(s.saldo)}</b>Saldo atual</div><div><b class="${quarto < 0 ? "sai" : ""}">${dinheiro(quarto)}</b>${passado ? "Resultado do mês" : quarto < 0 ? "Falta prevista" : "Sobra prevista"}</div></section>
      <section class="quadro dois"><div id="ver-receber" role="button">↙ A receber<b class="entra">${dinheiro(s.receber)}</b></div><div id="ver-pagar" role="button">↗ A pagar<b class="sai">${dinheiro(s.pagar)}</b></div></section>
      ${quadroDeAvisos()}
      ${faltaComecar(dados, mes) ? `<section class="quadro"><button class="principal comecar" id="comecar">Começar ${nomeDoMes(mes).split(" ")[0]}</button></section>` : ""}
      ${graficos()}
      <section class="quadro proximos" id="ver-pendentes" role="button"><b>Próximos lançamentos</b><div class="rola">${lista.length ? lista.slice(0, 8).map(x =>
        `<div class="linha"><span>${diaMes(x.data)} · ${seguro(x.nome)}</span><span class="${x.entrada ? "entra" : ""}">${dinheiro(x.valor)}</span></div>`).join("")
        : '<p class="leve">Nada pendente neste mês.</p>'}</div></section>
    </main>`;
}

// os três avisos mais urgentes; o resto fica em "Ver todos"
/** Dia da primeira mudança depois do último backup; vazio quando está tudo guardado. */
async function marcarMudanca(dia) {
  mudouDesde = dia;
  await gravar("mudouDesde", dia);
}
const DIAS_SEM_BACKUP = 7;

// backup e versão nova também são avisos: somem quando resolvidos
function avisosDoApp() {
  const lista = [], fechado = r.ultimoMesFechado(dados, hoje());
  const dias = mudouDesde ? Math.round((Date.parse(hoje()) - Date.parse(mudouDesde)) / 86400000) : 0;
  if (fechado && fechado > mesDoBackup) lista.push({ cor: "amarelo", alvo: ["Backup"], texto: `${nomeDoMes(fechado)} fechou: faça o backup` });
  else if (dias >= DIAS_SEM_BACKUP) lista.push({ cor: "amarelo", alvo: ["Backup"], texto: `Mudanças há ${dias} dias sem backup` });
  if (temVersaoNova()) lista.push({ cor: "verde", alvo: ["Atualizar"], texto: "Há uma versão nova: tocar para atualizar" });
  return lista;
}
const todosOsAvisos = () => [...avisos(dados, hoje()), ...avisosDoApp()];
// no Início cabem três linhas; as do app nunca ficam escondidas
function avisosDoInicio() {
  const doApp = avisosDoApp();
  return [...avisos(dados, hoje()).slice(0, 3 - doApp.length), ...doApp];
}

function quadroDeAvisos() {
  const total = todosOsAvisos().length, visiveis = avisosDoInicio();
  if (!total) return "";
  return `<section class="quadro avisos"><b>Avisos (${total})</b>${visiveis.map(telas.linhaDeAviso).join("")}
    ${total > visiveis.length ? '<button class="ligacao" id="ver-avisos">Ver todos</button>' : ""}</section>`;
}

// o toque leva direto ao item, como no computador
async function irParaAviso({ alvo: [tipo, ...chave], texto }) {
  if (tipo === "Backup") return fazerBackup();
  if (tipo === "Atualizar") return atualizarApp();
  if (tipo === "Lançamentos") return ir({ nome: "detalhe", id: chave[0] });
  if (tipo === "Faturas") { mes = chave[0]; return contexto.abrirCartao(chave[1]); }
  if (tipo === "Contratos") return ir({ nome: "contrato", id: chave[0] });
  if (tipo === "Dívidas") return ir({ nome: "divida", id: chave[0] });
  if (tipo === "Contas") return ir({ nome: "extrato", conta: chave[0] });
  if (tipo === "Limites") return ir({ nome: "grupos", mes: r.mesDe(hoje()) });
  if (!confirm(`${texto}\n\nJuntar os dois? O valor vai para a parcela e o lançamento à mão é apagado.`)) return;
  const [contrato, parcela, lancamento] = chave;
  try { await contexto.salvar(t => juntar(t, { contrato, parcela, lancamento }, hoje())); } catch (e) { return alert(e.message); }
  desenhar();
}

async function fazerBackup() {
  // pelo Início não há onde escrever: só o erro aparece
  const aviso = $("#aviso-backup"), dizer = texto => { if (aviso) aviso.textContent = texto; else if (texto && texto !== "Preparando...") alert(texto); };
  dizer("Preparando...");
  try {
    let arquivo = await montarBackup(dados, hoje());
    if (senhaBackup) {
      const protegido = await cofre.proteger(new Uint8Array(await arquivo.arrayBuffer()), senhaBackup, senhaBackup.letra);
      arquivo = new File([protegido], arquivo.name, { type: arquivo.type });
    }
    if (navigator.canShare?.({ files: [arquivo] })) await navigator.share({ files: [arquivo] });
    else {
      const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(arquivo), download: arquivo.name });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    }
    ultimoBackup = hoje();
    await gravar("backup", ultimoBackup);
    mesDoBackup = r.ultimoMesFechado(dados, ultimoBackup);
    await gravar("mesDoBackup", mesDoBackup);
    await marcarMudanca("");
    desenhar();
  } catch (erro) {
    // fechar a tela de compartilhar sem escolher não é erro
    dizer(erro.name === "AbortError" ? "" : "Não consegui fazer o backup. Tente de novo.");
  }
}

// Mais mostra só as telas; o que é ajuste fica na engrenagem
const ENGRENAGEM = '<button id="engrenagem" aria-label="Configurações"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM10.5 3h3l.5 2.5 1.8.8 2.200-1.400 2.100 2.100-1.400 2.200.8 1.8 2.500.5v3l-2.500.5-.8 1.8 1.400 2.200-2.100 2.100-2.200-1.400-1.800.8-.5 2.500h-3l-.5-2.500-1.800-.8-2.200 1.400-2.100-2.100 1.400-2.200-.8-1.800L2 13.500v-3l2.500-.5.8-1.800-1.400-2.200L6 3.900l2.200 1.400 1.800-.8z"/></svg></button>';
// uma linha da lista: texto à esquerda, setinha ou chave à direita
const opcao = (id, nome, { icone = "", abaixo = "", direita = "›" } = {}) =>
  `<button class="opcao" id="${id}">${icone ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icone}"/></svg>` : ""}<span>${nome}${abaixo ? `<small>${abaixo}</small>` : ""}</span><i>${direita}</i></button>`;
const chave = (id, nome, ligada) =>
  `<label class="opcao"><span>${nome}</span><input type="checkbox" id="${id}" role="switch" ${ligada ? "checked" : ""}></label>`;

function mais() {
  return `<header class="topo"><span></span>Mais${ENGRENAGEM}</header><main>
    <section class="quadro lista">${opcao("investimentos", "Investimentos e contratos", { icone: "M4 4v16h16M7 15l4-5 3 3 5-6" })}
    ${opcao("anual", "Visão anual", { icone: "M5 5h14v15H5zM5 9h14M8 3v4M16 3v4" })}
    ${opcao("cadastros", "Cadastros", { icone: "M4 6h16M4 12h16M4 18h16M8 4v4M15 10v4M10 16v4" })}</section></main>`;
}

function configuracoes() {
  const escuro = document.documentElement.dataset.tema === "escuro";
  const ultimo = ultimoBackup ? `Último: ${diaMes(ultimoBackup)}/${ultimoBackup.slice(0, 4)}` : "Nenhum backup ainda.";
  return `<header class="topo"><button id="voltar"><b>‹ Voltar</b></button>Configurações<span></span></header><main>
    <section class="quadro lista">${chave("escuro", "Modo escuro", escuro)}${chave("pedir", "Pedir código ao abrir", temCodigo)}
    ${temCodigo ? opcao("trocar", "Trocar código") : ""}</section>
    <section class="quadro lista">${opcao("backup", "Fazer backup", { abaixo: ultimo })}
    ${opcao("senha-backup", "Senha do backup", { abaixo: senhaBackup ? "Ligada" : "Sem senha" })}
    <label class="opcao"><span>Restaurar ou importar<small>A planilha escolhida substitui os dados do celular.</small></span><i>›</i><input id="arquivo" type="file" accept=".xlsx" hidden></label>
    <p class="aviso" id="aviso-backup" role="alert"></p></section>
    <section class="quadro lista"><div class="opcao"><span>Versão</span><span class="fim">${VERSAO}</span></div>
    ${registro ? opcao("procurar", "Procurar atualização") + '<p class="leve" id="resposta"></p>' : ""}</section></main>`;
}

/** Abre uma tela por cima (lançar, detalhe, extrato). Com trocar, substitui a atual. */
function ir(nova, trocar = false) {
  if (!trocar) pilha.push(sub);
  sub = nova;
  desenhar();
}
function voltar() {
  sub = pilha.pop() || null;
  desenhar();
}

const contexto = {
  tela, dinheiro, seguro, diaMes, nomeDoMes, hoje, ir, voltar, redesenhar: () => desenhar(),
  abrirCartao(nome) { cartaoEstado.cartao = nome; aba = "cartao"; sub = null; pilha.length = 0; desenhar(); },
  get dados() { return dados; },
  get mes() { return mes; },
  irParaAviso(a) { irParaAviso(a); },
  todosOsAvisos,
  escolherMes() { telas.roleta(mes, m => { mes = m; desenhar(); }); },
  abrirMes(m) { mes = m; aba = "lista"; sub = null; pilha.length = 0; listaEstado.filtro = "Todos"; desenhar(); },
  get conferencia() { return conferencia; },
  guardarConferencia(chave, valor) { conferencia = { ...conferencia, [chave]: valor }; return gravar("conferencia", conferencia); },
  async salvar(acao) {
    const [novos] = mudar(dados, acao, hoje());
    await gravar("dados", novos);
    dados = novos;
    if (!mudouDesde) await marcarMudanca(hoje());
  },
};
// depois de excluir aparece o Desfazer; ele só vale se nada mais mudou
contexto.excluir = async acao => {
  const antes = dados;
  await contexto.salvar(acao);
  const depois = dados;
  document.querySelector(".desfazer")?.remove();
  const barraDeDesfazer = Object.assign(document.createElement("div"), { className: "desfazer" });
  barraDeDesfazer.setAttribute("role", "status");
  barraDeDesfazer.innerHTML = "<span>Excluído</span><button>Desfazer</button>";
  barraDeDesfazer.querySelector("button").addEventListener("click", async () => {
    barraDeDesfazer.remove();
    if (dados !== depois) return alert("Não dá mais para desfazer: os dados já mudaram depois.");
    try { await gravar("dados", antes); dados = antes; desenhar(); }
    catch (e) { alert(e.message); }
  });
  document.body.append(barraDeDesfazer);
  setTimeout(() => barraDeDesfazer.remove(), 8000);
};
telas.ligar(contexto);
investir.ligar(contexto);
ano.ligar(contexto);
const TELAS = { ...telas, ...investir, ...ano, avisos: telas.telaDeAvisos };

// o orçamento do cartão passa para o mês novo uma vez só: o que for excluído depois não volta
async function trazerOrcamento() {
  const atual = r.mesDe(hoje());
  if ((await ler("orcamentoCopiado") || "") >= atual) return;
  const [novos] = mudar(dados, t => copiarOrcamento(t, atual), hoje());
  if (JSON.stringify(novos) !== JSON.stringify(dados)) { await gravar("dados", novos); dados = novos; }
  await gravar("orcamentoCopiado", atual);
}

// parcelas de contrato e dízimo que entram sozinhos, como o computador faz ao abrir
async function atualizar() {
  try {
    await trazerOrcamento();
    const [novos] = mudar(dados, () => {}, hoje());
    if (JSON.stringify(novos) === JSON.stringify(dados)) return;
    await gravar("dados", novos);
    dados = novos;
  } catch (e) { console.error(e); }
}

function ligarBarra() {
  tela.querySelectorAll("nav button").forEach(b => b.addEventListener("click", () => {
    aba = b.dataset.aba;
    sub = null;
    pilha.length = 0;
    desenhar();
  }));
}

// o + abre as opções em leque, como no desenho
const OPCOES = [
  ["Receita", "Receita", "M17 7L7 17M7 9v8h8", "var(--entra)"],
  ["Despesa", "Despesa", "M7 17L17 7M9 7h8v8", "var(--sai)"],
  ["Compra no cartão", "Cartão", "M3 6h18v12H3zM3 10h18", "#8a5a00"],
  ["Transferência", "Transf.", "M4 9h15l-4-4M20 15H5l4 4", "#1f5f99"],
];

// canto do +: b/t = baixo ou em cima, d/e = direita ou esquerda
function cantoDoBotao(menu, canto) {
  menu.classList.toggle("alto", canto[0] === "t");
  menu.classList.toggle("esq", canto[1] === "e");
}

/** Deixa o + ser levado com o dedo; ao soltar ele corre para o canto mais perto. */
function arrastavel(menu, botao) {
  let inicio = null, movendo = false, acabouDeMover = false;
  botao.addEventListener("pointerdown", e => {
    const q = botao.getBoundingClientRect();
    inicio = { x: e.clientX, y: e.clientY, esq: q.left, topo: q.top };
    movendo = acabouDeMover = false;
    try { botao.setPointerCapture(e.pointerId); } catch {}
  });
  botao.addEventListener("pointermove", e => {
    if (!inicio) return;
    const dx = e.clientX - inicio.x, dy = e.clientY - inicio.y;
    if (!movendo && Math.hypot(dx, dy) < 8) return;
    movendo = true;
    menu.classList.remove("aberto");
    menu.classList.add("movendo");
    Object.assign(botao.style, { left: `${inicio.esq + dx}px`, top: `${inicio.topo + dy}px`, right: "auto", bottom: "auto" });
  });
  const soltar = () => {
    inicio = null;
    if (!movendo) return;
    movendo = false;
    acabouDeMover = true;
    const antes = botao.getBoundingClientRect();
    const canto = (antes.top + antes.height / 2 < innerHeight / 2 ? "t" : "b") + (antes.left + antes.width / 2 < innerWidth / 2 ? "e" : "d");
    botao.removeAttribute("style");
    menu.classList.remove("movendo");
    cantoDoBotao(menu, canto);
    localStorage.setItem("canto", canto);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const depois = botao.getBoundingClientRect();
    botao.animate([{ translate: `${antes.left - depois.left}px ${antes.top - depois.top}px`, scale: 1.2 }, { translate: "0px 0px", scale: 1 }],
      { duration: 450, easing: "cubic-bezier(.3,1.4,.5,1)" });
  };
  botao.addEventListener("pointerup", soltar);
  botao.addEventListener("pointercancel", soltar);
  return () => { const foi = acabouDeMover; acabouDeMover = false; return foi; };
}

function botaoDeLancar() {
  const menu = document.createElement("div");
  menu.className = "leque";
  menu.innerHTML = `<div class="opcoes-leque">${OPCOES.map(([nome, tipo, desenho, cor]) =>
    `<button data-tipo="${tipo}"><span>${nome}</span><i style="color:${cor}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${desenho}"/></svg></i></button>`).join("")}</div>
    <button class="mais-botao" id="novo" aria-label="Lançar" aria-expanded="false">+</button>`;
  const botao = menu.querySelector("#novo");
  cantoDoBotao(menu, localStorage.getItem("canto") || "bd");
  const arrastou = arrastavel(menu, botao);
  const abrir = sim => {
    menu.classList.toggle("aberto", sim);
    botao.setAttribute("aria-expanded", sim);
  };
  menu.addEventListener("click", e => {
    if (arrastou()) return;          // soltar depois de arrastar não abre o leque
    const opcao = e.target.closest("[data-tipo]");
    if (opcao) return ir({ nome: "lancar", tipo: opcao.dataset.tipo });
    abrir(e.target.closest("#novo") ? !menu.classList.contains("aberto") : false);
  });
  tela.append(menu);
}

document.addEventListener("touchstart", () => {}, { passive: true });

// puxar para baixo atualiza a tela; só nas telas da barra, para não apagar o que está sendo digitado
const PUXAO = 70;
let puxando = null, atualizando = false;
const roda = Object.assign(document.createElement("div"), { className: "puxar", innerHTML: "<i></i>" });
roda.setAttribute("aria-hidden", "true");
document.body.append(roda);
function mostrarRoda(distancia) {
  roda.style.translate = `0 ${distancia}px`;
  roda.style.opacity = Math.min(1, distancia / PUXAO);
  roda.firstChild.style.rotate = `${distancia * 4}deg`;
}
tela.addEventListener("touchstart", e => {
  puxando = null;
  const meio = e.target.closest("#tela > main"), lista = e.target.closest(".rola");
  if (atualizando || sub || !dados || !meio || meio.scrollTop > 0 || lista?.scrollTop > 0 || tela.querySelector(".fundo, .leque.aberto")) return;
  puxando = { x: e.touches[0].clientX, y: e.touches[0].clientY, d: 0 };
}, { passive: true });
tela.addEventListener("touchmove", e => {
  if (!puxando) return;
  const dx = e.touches[0].clientX - puxando.x, dy = e.touches[0].clientY - puxando.y;
  if (dy <= 0 || Math.abs(dx) > dy) { puxando.d = 0; return mostrarRoda(0); }
  puxando.d = Math.min(110, dy / 2);
  mostrarRoda(puxando.d);
}, { passive: true });
tela.addEventListener("touchend", async () => {
  const d = puxando?.d || 0;
  puxando = null;
  if (d < PUXAO) return mostrarRoda(0);
  atualizando = true;
  mostrarRoda(PUXAO);
  roda.classList.add("girando");
  await Promise.all([atualizar(), registro?.update().catch(() => {}), new Promise(ok => setTimeout(ok, 800))]);
  if (temVersaoNova()) return atualizarApp();
  roda.classList.remove("girando");
  mostrarRoda(0);
  atualizando = false;
  if (!sub) { telaAnterior = null; desenhar(); }     // os quadros entram de novo
});
tela.addEventListener("touchcancel", () => { puxando = null; if (!atualizando) mostrarRoda(0); });

// só o meio da tela rola; ao redesenhar a mesma tela, a rolagem fica onde estava
let telaAnterior = null;
function desenhar() {
  const rolagem = tela.querySelector("main")?.scrollTop || 0;
  tela.classList.toggle("entrando", (sub || aba) !== telaAnterior);
  pintar();
  const atual = sub || aba, meio = tela.querySelector("main");
  if (meio && atual === telaAnterior) meio.scrollTop = rolagem;
  telaAnterior = atual;
}

function pintar() {
  if (sub?.nome === "config") {
    mostrar(configuracoes() + barra());
    ligarConfiguracoes();
    return ligarBarra();
  }
  if (sub) {
    TELAS[sub.nome](sub);
    tela.insertAdjacentHTML("beforeend", barra());
    return ligarBarra();
  }
  if (aba === "lista") {
    telas.movimentos(listaEstado);
    tela.insertAdjacentHTML("beforeend", barra());
    botaoDeLancar();
    return ligarBarra();
  }
  if (aba === "extrato") {
    telas.extrato(extratoEstado);
    tela.insertAdjacentHTML("beforeend", barra());
    return ligarBarra();
  }
  if (aba === "cartao") {
    telas.cartao(cartaoEstado);
    tela.insertAdjacentHTML("beforeend", barra());
    botaoDeLancar();
    return ligarBarra();
  }
  mostrar((aba === "inicio" ? inicio() : mais()) + barra());
  ligarBarra();
  if (aba === "inicio") {
    botaoDeLancar();
    // a folga (que faz rolar) só entra quando o + ficaria em cima da última linha
    const lista = $(".proximos .rola");
    lista.classList.toggle("folga", !$(".leque").classList.contains("alto") && lista.lastElementChild.getBoundingClientRect().bottom > $("#novo").getBoundingClientRect().top);
  }
  if (aba === "inicio") {
    $("#escolher-mes").addEventListener("click", contexto.escolherMes);
    telas.ligarAvisos(avisosDoInicio());
    $("#ver-avisos")?.addEventListener("click", () => ir({ nome: "avisos" }));
    $("#ver-grupos").addEventListener("click", () => ir({ nome: "grupos", mes }));
    $("#comecar")?.addEventListener("click", () => ir({ nome: "comecar", mes }));
    const carrossel = $(".carrossel");
    carrossel.scrollLeft = pagina * carrossel.clientWidth;
    carrossel.addEventListener("scroll", () => {
      pagina = Math.round(carrossel.scrollLeft / carrossel.clientWidth);
      tela.querySelectorAll(".pontos i").forEach((p, i) => p.classList.toggle("este", i === pagina));
    });
  }
  if (aba === "inicio") {
    const lista = filtro => { listaEstado.filtro = filtro; aba = "lista"; desenhar(); };
    $("#ver-extrato").addEventListener("click", () => ir({ nome: "extrato" }));
    $("#ver-receber").addEventListener("click", () => lista("A receber"));
    $("#ver-pagar").addEventListener("click", () => lista("A pagar"));
    $("#ver-pendentes").addEventListener("click", () => lista("Pendentes"));
    $("#ver-receitas").addEventListener("click", () => lista("Entradas"));
    $("#ver-movimentos").addEventListener("click", () => lista("Todos"));
    $("#ver-investimentos").addEventListener("click", () => ir({ nome: "investimentos" }));
    $("#ver-patrimonio").addEventListener("click", () => ir({ nome: "anual", aba: "Patrimônio" }));
    $("#ver-cartao").addEventListener("click", () => { aba = "cartao"; desenhar(); });
    $("#ver-contas").addEventListener("click", () => ir({ nome: "extrato" }));
    $("#ver-previsao").addEventListener("click", () => ir({ nome: "anual", aba: "Previsão" }));
  }
  if (aba === "mais") {
    $("#engrenagem").addEventListener("click", () => ir({ nome: "config" }));
    $("#investimentos").addEventListener("click", () => ir({ nome: "investimentos" }));
    $("#anual").addEventListener("click", () => ir({ nome: "anual" }));
    $("#cadastros").addEventListener("click", () => ir({ nome: "cadastros" }));
  }
}

function ligarConfiguracoes() {
  $("#voltar").addEventListener("click", voltar);
  ligarArquivo();
  $("#backup").addEventListener("click", fazerBackup);
  $("#senha-backup").addEventListener("click", senhaDoBackup);
  $("#pedir").addEventListener("change", e => {
    if (e.target.checked) return criarCodigo(desenhar, desenhar);
    exigirCodigo("Digite o código para desligar", async () => {
      await gravar("senha", null);
      temCodigo = false;
      desenhar();
    }, desenhar);
  });
  $("#trocar")?.addEventListener("click", () => exigirCodigo("Digite o código atual", () => criarCodigo(desenhar, desenhar), desenhar));
  $("#procurar")?.addEventListener("click", async () => {
    const resposta = $("#resposta");
    try {
      await registro.update();
      resposta.textContent = registro.installing || registro.waiting ? "Baixando a atualização..." : "Você já está na versão mais nova.";
      avisarAtualizacao();
    } catch { resposta.textContent = "Sem internet agora."; }
  });
  $("#escuro").addEventListener("change", e => {
    document.documentElement.dataset.tema = e.target.checked ? "escuro" : "";
    localStorage.setItem("tema", document.documentElement.dataset.tema);
  });
}

// ---------------------------------------------------------------- uso sem internet e atualização
let registro = null;

const temVersaoNova = () => Boolean(registro?.waiting && navigator.serviceWorker.controller);
function atualizarApp() {
  navigator.serviceWorker.addEventListener("controllerchange", () => location.reload());
  registro.waiting.postMessage("atualizar");
}

// mostra o aviso assim que a versão nova chega, sem tirar o dono de onde está
function avisarAtualizacao() {
  if (!temVersaoNova()) return;
  const resposta = $("#resposta");
  if (resposta) {
    resposta.innerHTML = '<button type="button" class="ligacao">Versão nova pronta: tocar para atualizar</button>';
    resposta.firstChild.addEventListener("click", atualizarApp);
  } else if ($(".saldos") && !document.querySelector(".fundo")) desenhar();
}

async function instalar() {
  if (!("serviceWorker" in navigator) || location.protocol !== "https:") return;
  navigator.storage?.persist?.();
  registro = await navigator.serviceWorker.register("sw.js");
  avisarAtualizacao();
  registro.addEventListener("updatefound", () => {
    const novo = registro.installing;
    novo.addEventListener("statechange", () => { if (novo.state === "installed") avisarAtualizacao(); });
  });
  // procura versão nova ao abrir e ao voltar para o app
  const procurar = () => registro.update().catch(() => {});
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") procurar(); });
  procurar();
}

document.documentElement.dataset.tema = localStorage.getItem("tema") || "";
instalar().catch(() => {});
entrar();
