// O que muda os dados. Mesmas regras do banco.py do computador.
// Cada função trabalha numa cópia (mudar), e só grava se tudo der certo.
import { semAcento, centavos, mesDe, mesMais, diaNoMes, saldo, movimentos, compras, totalFatura, faltaNaFatura } from "./regras.js";
import { refazerContratos } from "./contratos.js";

export const FORMAS = ["Pix", "Boleto", "Débito", "Dinheiro", "Outro"];
const erro = m => { throw new Error(m); };
export const novoId = (t, aba) => t[aba].reduce((m, r) => Math.max(m, r["ID"] || 0), 0) + 1;
export const achar = (t, aba, id) => t[aba].find(r => r["ID"] === id) || erro("Esse registro não existe mais.");

export function lerValor(texto) {
  if (typeof texto === "number") return centavos(texto);
  let s = String(texto ?? "").replace("R$", "").replace("−", "-").replace(/\s/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  if (!/^-?(\d+(\.\d*)?|\.\d+)$/.test(s)) erro("Valor inválido.");
  return centavos(Number(s));
}
const positivo = v => { const n = lerValor(v); if (n <= 0) erro("O valor precisa ser maior que zero."); return n; };

// ---- o mês
export function fechamento(t) {
  const r = t["Ajustes"].find(a => semAcento(a["Ajuste"]) === semAcento("Mês fecha no dia") && a["Valor"]);
  const dia = r ? Math.trunc(Number(r["Valor"])) : 0;
  return dia >= 1 && dia <= 20 ? dia : 0;
}
export function janelaDoMes(t, mes) {
  const f = fechamento(t);
  return [diaNoMes(mes, 1), f ? diaNoMes(mesMais(mes, 1), f) : diaNoMes(mes, 31)];
}
/** Em que mês uma data entra. Nos primeiros dias pode ser o anterior (mês ainda aberto). */
export function mesesPossiveis(t, data) {
  const f = fechamento(t), mes = mesDe(data);
  return f && Number(data.slice(8)) <= f ? [mesMais(mes, -1), mes] : [mes];
}
const noMes = (t, data, mes) => {
  const [de, ate] = janelaDoMes(t, mes);
  if (!data || data < de || data > ate) erro("A data não é desse mês.");
  return data;
};

// ---- dízimo (10% das receitas "Rec." + extras), refeito a cada mudança
export const eDizimo = categoria => semAcento(categoria).includes("dizimo");
const linhaDoDizimo = (t, mes) => t["Lançamentos"].find(r => r["Mês"] === mes && r["Parte"] === "Dízimo");
const eReceita = r => r["Tipo"] === "Entrada" && semAcento(r["Categoria"]).startsWith("rec.");

export function dizimo(t, mes) {
  const receitas = t["Lançamentos"].filter(r => r["Mês"] === mes && eReceita(r))
    .reduce((s, r) => s + ((r["Confirmado"] ? r["Realizado"] : r["Orçado"]) || 0), 0);
  const extra = t["Dízimo extra"].filter(r => r["Mês"] === mes).reduce((s, r) => s + (r["Valor"] || 0), 0);
  return Math.max(0, centavos(centavos(receitas / 10) + extra));
}

const AJUSTE_DO_DIZIMO = "Ajuste do dízimo";
/** Muda o valor e o vencimento do dízimo ainda não pago. A diferença para os 10% fica guardada como
 *  dízimo extra, então o cálculo continua acompanhando as receitas sem apagar o que foi acrescentado. */
export function editarDizimo(t, id, { valor, data }) {
  const linha = achar(t, "Lançamentos", id);
  if (linha["Parte"] !== "Dízimo" || linha["Confirmado"]) erro("Só dá para editar o dízimo que ainda não foi pago.");
  const v = lerValor(valor), mes = linha["Mês"];
  if (!(v > 0)) erro("Informe um valor maior que zero.");
  t["Dízimo extra"] = t["Dízimo extra"].filter(r => !(r["Mês"] === mes && r["Descrição"] === AJUSTE_DO_DIZIMO));
  const diferenca = centavos(v - dizimo(t, mes));
  if (diferenca) t["Dízimo extra"].push({ "ID": novoId(t, "Dízimo extra"), "Mês": mes, "Valor": diferenca, "Descrição": AJUSTE_DO_DIZIMO });
  linha["Orçado"] = v;
  linha["Data"] = data;
}

function categoriaDoDizimo(t) {
  const c = t["Categorias"].find(r => r["Tipo"] === "Saída" && eDizimo(r["Categoria"]));
  if (c) return c["Categoria"];
  t["Categorias"].push({ "Grupo": "Dízimo", "Categoria": "Dízimo", "Tipo": "Saída", "Fixo": false });
  return "Dízimo";
}

export function refazerDizimo(t) {
  const aMao = new Set(t["Lançamentos"].filter(r => r["Tipo"] === "Saída" && !r["Parte"] && eDizimo(r["Categoria"])).map(r => r["Mês"]));
  const meses = new Set(t["Lançamentos"].filter(r => r["Parte"] === "Dízimo" || eReceita(r)).map(r => r["Mês"]));
  t["Dízimo extra"].forEach(r => meses.add(r["Mês"]));
  for (const mes of [...meses].sort()) {
    const linha = linhaDoDizimo(t, mes), valor = dizimo(t, mes);
    if (linha) {
      if (!linha["Confirmado"]) {
        if (valor) linha["Orçado"] = valor;
        else t["Lançamentos"].splice(t["Lançamentos"].indexOf(linha), 1);
      }
    } else if (valor && !aMao.has(mes)) {
      t["Lançamentos"].push({
        "ID": novoId(t, "Lançamentos"), "Mês": mes, "Data": diaNoMes(mes, 31), "Tipo": "Saída",
        "Categoria": categoriaDoDizimo(t), "Descrição": "Dízimo (10% das receitas)", "Orçado": valor,
        "Confirmado": false, "Realizado": null, "Data pagamento": null, "Conta": "", "Forma": "",
        "Contrato": null, "Parcela": null, "Parte": "Dízimo", "Fixo": false,
      });
    }
  }
}

/** Faz a mudança numa cópia. Se der erro, nada muda. */
export function mudar(t, acao, hoje) {
  const copia = structuredClone(t);
  const resultado = acao(copia);
  refazerContratos(copia, hoje);
  refazerDizimo(copia);
  return [copia, resultado];
}

// ---- lançamentos
export const categoriaDe = (t, nome, tipo) =>
  t["Categorias"].find(r => semAcento(r["Categoria"]) === semAcento(nome) && r["Tipo"] === tipo)
  || erro("Escolha uma categoria.");
export const contaDe = (t, nome) => (t["Contas"].find(r => semAcento(r["Conta"]) === semAcento(nome)) || erro("Escolha a conta."))["Conta"];
const forma = f => !f || FORMAS.includes(f) ? f || "" : erro("Forma de pagamento inválida.");

function campos(t, c) {
  return {
    "Mês": c.mes, "Data": noMes(t, c.data, c.mes), "Tipo": c.tipo, "Orçado": positivo(c.valor),
    "Categoria": categoriaDe(t, c.categoria, c.tipo)["Categoria"],
    "Descrição": String(c.descricao || "").trim(), "Conta": c.conta ? contaDe(t, c.conta) : "", "Forma": forma(c.forma),
  };
}

export function lancar(t, c) {
  const novo = campos(t, c);
  if (c.tipo === "Saída" && eDizimo(novo["Categoria"])) {
    const linha = linhaDoDizimo(t, c.mes);
    if (linha) {
      t["Dízimo extra"].push({ "ID": novoId(t, "Dízimo extra"), "Mês": c.mes, "Valor": novo["Orçado"], "Descrição": novo["Descrição"] });
      return linha["ID"];
    }
  }
  const id = novoId(t, "Lançamentos");
  t["Lançamentos"].push({
    "ID": id, ...novo, "Confirmado": false, "Realizado": null, "Data pagamento": null,
    "Contrato": null, "Parcela": null, "Parte": "", "Fixo": categoriaDe(t, c.categoria, c.tipo)["Fixo"],
  });
  return id;
}

const comum = r => { if (r["Parte"] || r["Contrato"]) erro("Essa linha é criada pelo programa e não pode ser mudada aqui."); };
const semVinculo = (t, id, abas) => {
  for (const aba of abas) if (t[aba].some(r => r["Lançamento"] === id)) erro(`Esse lançamento está ligado a um registro de ${aba}.`);
};

export function alterar(t, id, c) {
  const r = achar(t, "Lançamentos", id);
  comum(r);
  if (r["Confirmado"]) erro("Desfaça a confirmação antes de alterar.");
  Object.assign(r, campos(t, { ...c, tipo: r["Tipo"] }));
}

/** Liga ou desliga o "repete todo mês" de uma despesa ou receita, paga ou não. */
export function repetir(t, id, fixo) {
  const r = achar(t, "Lançamentos", id);
  comum(r);
  r["Fixo"] = Boolean(fixo);
}

export function excluir(t, id) {
  const r = achar(t, "Lançamentos", id);
  comum(r);
  if (r["Confirmado"]) erro("Desfaça a confirmação antes de excluir.");
  semVinculo(t, id, ["Mov Aplicações", "Reembolsos", "Etapas contratos"]);
  t["Lançamentos"].splice(t["Lançamentos"].indexOf(r), 1);
}

/** "Aplicação", "Resgate" ou "" conforme o lançamento ser de investimento. */
export function tipoDeAplicacao(t, r) {
  const grupo = (t["Categorias"].find(c => semAcento(c["Categoria"]) === semAcento(r["Categoria"])) || {})["Grupo"];
  if (r["Tipo"] === "Saída" && semAcento(grupo).startsWith("investimento")) return "Aplicação";
  if (r["Tipo"] === "Entrada" && semAcento(r["Categoria"]).endsWith("saque aplicacao")) return "Resgate";
  return "";
}

export function confirmar(t, id, { data, conta, forma: f, valor, aplicacao }) {
  const r = achar(t, "Lançamentos", id);
  if (r["Contrato"]) erro("Parcela de contrato é recebida pela tela do contrato.");
  if (r["Confirmado"]) erro("Já está confirmado.");
  if (!data) erro("Escolha a data.");
  Object.assign(r, {
    "Confirmado": true, "Realizado": positivo(valor === "" || valor == null ? r["Orçado"] || 0 : valor),
    "Data pagamento": data, "Conta": contaDe(t, conta), "Forma": forma(f) || r["Forma"],
  });
  if (aplicacao) {
    const tipo = tipoDeAplicacao(t, r) || erro("Esse lançamento não é de investimento.");
    novoMovimento(t, data, aplicacao, tipo, r["Realizado"], r["Conta"], r["ID"]);
  }
}

export function desfazer(t, id) {
  const r = achar(t, "Lançamentos", id);
  if (r["Contrato"]) erro("Parcela de contrato é desfeita pela tela do contrato.");
  semVinculo(t, id, ["Reembolsos", "Etapas contratos"]);
  t["Mov Aplicações"] = t["Mov Aplicações"].filter(m => m["Lançamento"] !== id);
  Object.assign(r, { "Confirmado": false, "Realizado": null, "Data pagamento": null });
}

// ---- transferências, ajustes e aplicações
export function transferir(t, { data, de, para, valor, descricao }) {
  de = contaDe(t, de); para = contaDe(t, para);
  if (de === para) erro("Escolha duas contas diferentes.");
  t["Transferências"].push({ "ID": novoId(t, "Transferências"), "Data": data, "De": de, "Para": para,
    "Valor": positivo(valor), "Descrição": String(descricao || "").trim() });
}

export function ajustarSaldo(t, conta, valorNoBanco, data) {
  conta = contaDe(t, conta);
  const diferenca = centavos(lerValor(valorNoBanco) - saldo(t, conta, data));
  if (diferenca) t["Ajustes de Saldo"].push({ "ID": novoId(t, "Ajustes de Saldo"), "Data": data, "Conta": conta,
    "Valor": diferenca, "Descrição": "Ajuste de saldo" });
  return diferenca;
}

function novoMovimento(t, data, aplicacao, tipo, valor, conta, lancamento = null) {
  const a = t["Aplicações"].find(r => semAcento(r["Aplicação"]) === semAcento(aplicacao)) || erro("Escolha a aplicação.");
  t["Mov Aplicações"].push({ "ID": novoId(t, "Mov Aplicações"), "Data": data, "Aplicação": a["Aplicação"],
    "Tipo": tipo, "Valor": valor, "Conta": conta, "Lançamento": lancamento });
}

export function movimentarAplicacao(t, { data, aplicacao, tipo, valor, conta }) {
  const v = lerValor(valor);
  if (tipo === "Rendimento") { if (!v) erro("O rendimento não pode ser zero."); conta = ""; }
  else { if (v <= 0) erro("O valor precisa ser maior que zero."); conta = contaDe(t, conta); }
  novoMovimento(t, data, aplicacao, tipo, v, conta);
}

export function excluirRegistro(t, aba, id) {
  const r = achar(t, aba, id);
  if (aba === "Mov Aplicações" && r["Lançamento"]) erro("Desfaça a confirmação do lançamento ligado a ele.");
  t[aba].splice(t[aba].indexOf(r), 1);
}

// ---- categorias: as 5 mais usadas dos últimos 6 meses no topo
export function categorias(t, tipo, hoje) {
  const inicio = mesMais(mesDe(hoje), -5), usos = new Map();
  const contar = c => usos.set(semAcento(c), (usos.get(semAcento(c)) || 0) + 1);
  t["Lançamentos"].forEach(r => { if (r["Mês"] >= inicio && !r["Parte"] && !r["Contrato"]) contar(r["Categoria"]); });
  t["Cartão Compras"].forEach(r => { if (r["Fatura"] >= inicio) contar(r["Categoria"]); });
  const nome = r => semAcento(r["Categoria"].replace(/^(desp|rec)\.\s*/i, ""));
  const todas = t["Categorias"].filter(r => r["Tipo"] === tipo).sort((a, b) => nome(a).localeCompare(nome(b)));
  const mais = todas.filter(r => usos.get(semAcento(r["Categoria"])))
    .sort((a, b) => usos.get(semAcento(b["Categoria"])) - usos.get(semAcento(a["Categoria"]))).slice(0, 5);
  return [...mais, ...todas.filter(r => !mais.includes(r))];
}

export function extrato(t, contas, mes) {
  const inicio = diaNoMes(mes, 1), fim = diaNoMes(mes, 31);
  let atual = contas.reduce((s, c) => s + (t["Contas"].find(r => r["Conta"] === c)["Saldo base"] || 0), 0);
  const todos = contas.flatMap(c => movimentos(t, c).map(m => ({ ...m, conta: c })))
    .sort((a, b) => (a.data || "").localeCompare(b.data || ""));
  atual = centavos(atual + todos.filter(m => (m.data || "") < inicio).reduce((s, m) => s + m.valor, 0));
  const linhas = todos.filter(m => m.data >= inicio && m.data <= fim)
    .map(m => ({ ...m, saldo: (atual = centavos(atual + m.valor)) }));
  return { linhas, fim: atual };
}

// ---- cartão
const mesmo = (a, b) => semAcento(a) === semAcento(b);
export const cartaoDe = (t, nome) => t["Cartões"].find(c => mesmo(c["Cartão"], nome)) || erro("Escolha o cartão.");
const pagamentos = (t, fatura, cartao) => t["Faturas"].filter(r => r["Fatura"] === fatura && mesmo(r["Cartão"], cartao) && r["Valor pago"] !== null);
export const faturaPaga = (t, fatura, cartao) => pagamentos(t, fatura, cartao).length > 0 && !faltaNaFatura(t, fatura, cartao);
const exigirAberta = (t, fatura, cartao) => {
  if (faturaPaga(t, fatura, cartao)) erro(`A fatura ${fatura.slice(5)}/${fatura.slice(0, 4)} do ${cartao} está paga. Desfaça o pagamento antes.`);
};

/** Até o dia do fechamento entra na fatura do mês; depois, na seguinte. */
export function faturaSugerida(t, cartao, data) {
  const dia = cartaoDe(t, cartao)["Fechamento (dia)"], mes = mesDe(data);
  return !dia || data <= diaNoMes(mes, dia) ? mes : mesMais(mes, 1);
}
export function datasDaFatura(t, cartao, fatura) {
  const c = cartaoDe(t, cartao), fecha = c["Fechamento (dia)"], vence = c["Vencimento (dia)"];
  return [fecha ? diaNoMes(fatura, fecha) : null,
    vence ? diaNoMes(mesMais(fatura, fecha && vence <= fecha ? 1 : 0), vence) : null];
}

const inteiroDeParcelas = n => /^\d+$/.test(String(n)) && n >= 1 && n <= 48 ? Number(n) : erro("As parcelas vão de 1 a 48.");
const novoGrupo = t => t["Cartão Compras"].reduce((m, r) => Math.max(m, r["Grupo"] || 0), 0) + 1;

/** Divide em centavos; a primeira leva a sobra. */
export function dividir(total, parcelas) {
  const inteiro = Math.round(Math.abs(total) * 100), cada = Math.floor(inteiro / parcelas), sinal = total < 0 ? -1 : 1;
  if (!cada) erro("Valor pequeno demais para tantas parcelas.");
  return Array.from({ length: parcelas }, (_, n) => sinal * (cada + (n === 0 ? inteiro - cada * parcelas : 0)) / 100);
}

export function comprar(t, { cartao, data, categoria, descricao, valor, parcelas = 1, fatura }) {
  cartao = cartaoDe(t, cartao)["Cartão"];
  const c = categoriaDe(t, categoria, "Saída"), total = lerValor(valor);
  if (!total) erro("O valor não pode ser zero.");
  parcelas = inteiroDeParcelas(parcelas);
  const valores = dividir(total, parcelas), primeira = fatura || faturaSugerida(t, cartao, data);
  const grupo = parcelas > 1 ? novoGrupo(t) : null;
  valores.forEach((v, n) => {
    const mes = mesMais(primeira, n);
    exigirAberta(t, mes, cartao);
    t["Cartão Compras"].push({ "ID": novoId(t, "Cartão Compras"), "Fatura": mes, "Cartão": cartao, "Data": data,
      "Categoria": c["Categoria"], "Descrição": String(descricao || "").trim(), "Valor": v,
      "Parcela": n + 1, "Parcelas": parcelas, "Grupo": grupo, "Fixo": Boolean(c["Fixo"]) && parcelas === 1 });
  });
}

/** As parcelas da mesma compra. */
export function compraInteira(t, id) {
  const r = achar(t, "Cartão Compras", id);
  const linhas = (r["Grupo"] ? t["Cartão Compras"].filter(o => o["Grupo"] === r["Grupo"]) : [r])
    .slice().sort((a, b) => (a["Parcela"] || 1) - (b["Parcela"] || 1));
  const pagas = linhas.filter(o => faturaPaga(t, o["Fatura"], o["Cartão"]));
  return { pagas, abertas: linhas.filter(o => !pagas.includes(o)),
    total: centavos(linhas.reduce((s, o) => s + o["Valor"], 0)), primeira: linhas[0]["Parcela"] || 1,
    fatura: linhas[0]["Fatura"], parcelas: Math.max(...linhas.map(o => o["Parcela"] || 1)) };
}

/** Refaz a compra com o novo total; o que está em fatura paga fica como está. */
export function alterarCompra(t, id, { cartao, data, categoria, descricao, valor, parcelas, fatura, fixo = false, incluirPagas = false }) {
  const info = compraInteira(t, id);
  // o dono foi avisado e quis mudar também o que está em fatura paga
  if (incluirPagas) Object.assign(info, { abertas: [...info.pagas, ...info.abertas], pagas: [] });
  const conferir = (mes, nome) => { if (!incluirPagas) exigirAberta(t, mes, nome); };
  cartao = cartaoDe(t, cartao)["Cartão"];
  categoria = categoriaDe(t, categoria, "Saída")["Categoria"];
  const total = lerValor(valor);
  if (!total) erro("O valor não pode ser zero.");
  parcelas = inteiroDeParcelas(parcelas);
  const unica = achar(t, "Cartão Compras", id);
  if (parcelas === 1 && info.parcelas === 1 && info.pagas.length + info.abertas.length === 1) {
    const novo = { "Cartão": cartao, "Data": data, "Categoria": categoria, "Descrição": String(descricao || "").trim(),
      "Valor": total, "Fatura": fatura, "Fixo": Boolean(fixo) };
    if (["Valor", "Cartão", "Fatura"].some(c => novo[c] !== unica[c])) {
      conferir(unica["Fatura"], unica["Cartão"]);
      conferir(novo["Fatura"], novo["Cartão"]);
    }
    return void Object.assign(unica, novo);
  }
  const primeira = info.primeira, pagas = new Set(info.pagas.map(o => o["Parcela"] || 1));
  const minimo = Math.max(primeira, ...pagas);
  if (parcelas < minimo) erro(`Já existe a parcela ${minimo} paga; a quantidade não pode ser menor.`);
  const numeros = [];
  for (let n = primeira; n <= parcelas; n++) if (!pagas.has(n)) numeros.push(n);
  if (!numeros.length) erro("Todas as parcelas já estão pagas. Desfaça o pagamento antes.");
  const pago = info.pagas.reduce((s, o) => s + Math.round(o["Valor"] * 100), 0), resto = Math.round(total * 100) - pago;
  if (pagas.size && (!resto || (resto > 0) !== (total > 0))) erro("O total precisa ser maior que o já pago.");
  const valores = dividir(resto / 100, numeros.length);
  const antigas = new Map(info.abertas.map(o => [o["Parcela"] || 1, o["ID"]]));
  let grupo = achar(t, "Cartão Compras", id)["Grupo"];
  if (parcelas > 1 && !grupo) grupo = novoGrupo(t);
  const sairam = new Set([...antigas].filter(([n]) => !numeros.includes(n)).map(([, i]) => i));
  numeros.forEach((n, ordem) => {
    const mes = mesMais(fatura, n - primeira);
    conferir(mes, cartao);
    const campos = { "Fatura": mes, "Cartão": cartao, "Data": data, "Categoria": categoria,
      "Descrição": String(descricao || "").trim(), "Valor": valores[ordem], "Parcela": parcelas > 1 ? n : null,
      "Parcelas": parcelas > 1 ? parcelas : null, "Grupo": parcelas > 1 ? grupo : null, "Fixo": Boolean(fixo) && parcelas === 1 };
    if (antigas.has(n)) Object.assign(achar(t, "Cartão Compras", antigas.get(n)), campos);
    else t["Cartão Compras"].push({ "ID": novoId(t, "Cartão Compras"), ...campos });
  });
  t["Cartão Compras"] = t["Cartão Compras"].filter(o => !sairam.has(o["ID"]));
}

/** Muda só uma parcela, como ao tocar nela no computador. */
export function alterarParcela(t, id, { cartao, data, categoria, descricao, valor, fatura, fixo = false }) {
  const r = achar(t, "Cartão Compras", id);
  const novo = { "Cartão": cartaoDe(t, cartao)["Cartão"], "Data": data, "Fatura": fatura, "Fixo": Boolean(fixo),
    "Categoria": categoriaDe(t, categoria, "Saída")["Categoria"], "Descrição": String(descricao || "").trim(), "Valor": lerValor(valor) };
  if (!novo["Valor"]) erro("O valor não pode ser zero.");
  if (["Valor", "Cartão", "Fatura"].some(c => novo[c] !== r[c])) {
    exigirAberta(t, r["Fatura"], r["Cartão"]);
    exigirAberta(t, novo["Fatura"], novo["Cartão"]);
  }
  Object.assign(r, novo);
}

export function proximasParcelas(t, id) {
  const r = achar(t, "Cartão Compras", id);
  return r["Grupo"] ? t["Cartão Compras"].filter(o => o["Grupo"] === r["Grupo"] && (o["Parcela"] || 0) > (r["Parcela"] || 0)) : [];
}

export function excluirCompra(t, id, proximas = false) {
  const ids = new Set([id, ...(proximas ? proximasParcelas(t, id).map(o => o["ID"]) : [])]);
  for (const i of ids) { const r = achar(t, "Cartão Compras", i); exigirAberta(t, r["Fatura"], r["Cartão"]); }
  t["Cartão Compras"] = t["Cartão Compras"].filter(r => !ids.has(r["ID"]));
}

export function pagarFatura(t, fatura, { cartao, conta, data, valor }) {
  cartao = cartaoDe(t, cartao)["Cartão"];
  if (faturaPaga(t, fatura, cartao)) erro("Essa fatura já está paga.");
  const v = valor === "" || valor == null ? faltaNaFatura(t, fatura, cartao) : lerValor(valor);
  if (v <= 0) erro("O valor precisa ser maior que zero.");
  t["Faturas"].push({ "Fatura": fatura, "Cartão": cartao, "Valor pago": v, "Data pagamento": data, "Conta": contaDe(t, conta) });
}

export function desfazerFatura(t, fatura, cartao) {
  t["Faturas"] = t["Faturas"].filter(r => !(r["Fatura"] === fatura && mesmo(r["Cartão"], cartao)));
}

/** Um orçamento por categoria, para todos os cartões juntos. Zero tira. */
/** Traz para um mês ainda sem orçamento o do último mês anterior que tem, com os mesmos valores. */
export function copiarOrcamento(t, mes) {
  const linhas = t["Cartão Orçamento"];
  if (linhas.some(r => r["Mês"] === mes)) return;
  const origem = linhas.map(r => r["Mês"]).filter(m => m < mes).sort().pop();
  linhas.push(...linhas.filter(r => r["Mês"] === origem).map(r => ({ ...r, "Mês": mes })));
}

export function definirOrcado(t, mes, categoria, valor) {
  categoria = categoriaDe(t, categoria, "Saída")["Categoria"];
  const v = lerValor(valor || 0);
  if (v < 0) erro("O orçado não pode ser negativo.");
  t["Cartão Orçamento"] = t["Cartão Orçamento"].filter(r => !(r["Mês"] === mes && mesmo(r["Categoria"], categoria)));
  if (v) t["Cartão Orçamento"].push({ "Mês": mes, "Categoria": categoria, "Orçado": v });
}

// ---- reembolso: só de despesa comum já paga; o que volta sai das despesas
export const podeReembolsar = (t, r) => r["Tipo"] === "Saída" && r["Confirmado"] && !r["Contrato"] && !r["Parte"]
  && r["Realizado"] > 0 && !t["Mov Aplicações"].some(m => m["Lançamento"] === r["ID"]);

export function reembolsar(t, id, { valor, data, conta }) {
  const r = achar(t, "Lançamentos", id);
  if (!podeReembolsar(t, r)) erro("Só dá para reembolsar uma despesa comum já paga.");
  const v = lerValor(valor);
  if (!(v > 0 && v <= r["Realizado"])) erro(`Informe até ${r["Realizado"].toLocaleString("pt-BR", { minimumFractionDigits: 2 })}.`);
  if (!data) erro("Escolha o dia em que caiu.");
  t["Reembolsos"].push({
    "ID": novoId(t, "Reembolsos"), "Mês": r["Mês"], "Data": r["Data pagamento"], "Descrição": r["Descrição"],
    "Categoria": r["Categoria"], "Valor": v, "Conta": r["Conta"], "Forma": r["Forma"],
    "Data devolução": data, "Conta devolução": contaDe(t, conta), "Lançamento": id,
  });
  r["Realizado"] = centavos(r["Realizado"] - v);
}

export function desfazerReembolso(t, id) {
  const e = achar(t, "Reembolsos", id);
  const r = t["Lançamentos"].find(x => x["ID"] === e["Lançamento"]);
  if (r && r["Confirmado"]) r["Realizado"] = centavos(r["Realizado"] + e["Valor"]);
  else { // a despesa não existe mais: volta como paga
    t["Lançamentos"].push({
      "ID": novoId(t, "Lançamentos"), "Mês": e["Mês"] || mesDe(e["Data"]), "Data": e["Data"], "Tipo": "Saída",
      "Categoria": e["Categoria"], "Descrição": e["Descrição"], "Orçado": e["Valor"], "Confirmado": true,
      "Realizado": e["Valor"], "Data pagamento": e["Data"], "Conta": e["Conta"], "Forma": e["Forma"],
      "Contrato": null, "Parcela": null, "Parte": "", "Fixo": false,
    });
  }
  t["Reembolsos"].splice(t["Reembolsos"].indexOf(e), 1);
}

export function alterarTransferencia(t, id, { data, de, para, valor, descricao }) {
  const r = achar(t, "Transferências", id);
  de = contaDe(t, de); para = contaDe(t, para);
  if (de === para) erro("Escolha duas contas diferentes.");
  Object.assign(r, { "Data": data, "De": de, "Para": para, "Valor": positivo(valor), "Descrição": String(descricao || "").trim() });
}

/** Lançamentos e compras de todos os meses, do mais novo para o mais antigo.
    O pagamento de fatura fica de fora para a compra não contar duas vezes. */
export function buscar(t, termo) {
  termo = semAcento(termo).trim();
  if (!termo) return [];
  const combina = r => semAcento(r["Descrição"]).includes(termo) || semAcento(r["Categoria"]).includes(termo);
  const achados = [], pagas = new Map();
  const achado = (r, origem, mes, tipo, valor, confirmado, onde) => achados.push({ origem, id: r["ID"], mes, data: r["Data"], tipo,
    categoria: r["Categoria"], nome: r["Descrição"] || r["Categoria"], valor: valor || 0, confirmado, onde });
  for (const r of t["Lançamentos"].filter(combina)) {
    achado(r, "conta", r["Mês"], r["Tipo"], r["Confirmado"] && r["Realizado"] !== null ? r["Realizado"] : r["Orçado"], Boolean(r["Confirmado"]), r["Conta"]);
  }
  for (const r of t["Cartão Compras"].filter(combina)) {
    const k = `${r["Fatura"]}|${r["Cartão"]}`;
    if (!pagas.has(k)) pagas.set(k, faturaPaga(t, r["Fatura"], r["Cartão"]));
    achado(r, "cartão", r["Fatura"], "Saída", r["Valor"], pagas.get(k), r["Cartão"]);
  }
  const chave = a => `${a.mes}|${a.data || ""}|${String(a.id).padStart(9, "0")}`;
  return achados.sort((a, b) => chave(b).localeCompare(chave(a)));
}
