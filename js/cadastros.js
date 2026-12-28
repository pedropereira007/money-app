// Contas, cartões, categorias, aplicações e fechamento do mês. Mesmas regras do banco.py do computador.
import { semAcento, diaNoMes } from "./regras.js";
import { lerValor, categoriaDe, janelaDoMes } from "./operacoes.js";
import { aplicacaoDe } from "./contratos.js";

export const CLASSES = ["Renda fixa", "Renda variável"];
const erro = m => { throw new Error(m); };
const mesmo = (a, b) => semAcento(a) === semAcento(b);
const nomeObrigatorio = (nome, falta) => String(nome ?? "").trim() || erro(falta);
/** Troca o nome em todo lugar onde ele é usado. */
const trocar = (t, usos, antigo, novo) => {
  for (const [aba, coluna] of usos) for (const r of t[aba]) if (mesmo(r[coluna], antigo)) r[coluna] = novo;
};
const emUso = (t, usos, nome) => usos.some(([aba, coluna]) => t[aba].some(r => mesmo(r[coluna], nome)));

// ---- contas
const USOS_DE_CONTA = [["Lançamentos", "Conta"], ["Faturas", "Conta"], ["Mov Aplicações", "Conta"], ["Transferências", "De"],
  ["Transferências", "Para"], ["Reembolsos", "Conta"], ["Reembolsos", "Conta devolução"], ["Ajustes de Saldo", "Conta"], ["Contratos", "Conta"]];
const contaDe = (t, nome) => t["Contas"].find(r => mesmo(r["Conta"], nome)) || erro("Essa conta não existe mais.");

export function salvarConta(t, atual, { nome, base }) {
  nome = nomeObrigatorio(nome, "Dê um nome para a conta.");
  const registro = atual ? contaDe(t, atual) : null;
  if (t["Contas"].some(r => r !== registro && mesmo(r["Conta"], nome))) erro("Já existe uma conta com esse nome.");
  const valor = lerValor(base || "0");
  if (!registro) return void t["Contas"].push({ "Conta": nome, "Saldo base": valor });
  const antigo = registro["Conta"];
  registro["Saldo base"] = valor;
  registro["Conta"] = nome;
  trocar(t, USOS_DE_CONTA, antigo, nome);
}

export function excluirConta(t, nome) {
  const registro = contaDe(t, nome);
  if (emUso(t, USOS_DE_CONTA, nome)) erro("Essa conta está em uso e não pode ser excluída.");
  t["Contas"].splice(t["Contas"].indexOf(registro), 1);
}

// ---- cartões
const USOS_DE_CARTAO = [["Cartão Compras", "Cartão"], ["Faturas", "Cartão"]];
const cartaoDe = (t, nome) => t["Cartões"].find(r => mesmo(r["Cartão"], nome)) || erro("Esse cartão não existe mais.");

export function salvarCartao(t, atual, { nome, fechamento, vencimento }) {
  nome = nomeObrigatorio(nome, "Dê um nome para o cartão.");
  const registro = atual ? cartaoDe(t, atual) : null;
  if (t["Cartões"].some(r => r !== registro && mesmo(r["Cartão"], nome))) erro("Já existe um cartão com esse nome.");
  for (const dia of [vencimento, fechamento]) {
    if (!/^\d+$/.test(String(dia).trim()) || dia < 1 || dia > 31) erro("Os dias de fechamento e vencimento vão de 1 a 31.");
  }
  const campos = { "Cartão": nome, "Vencimento (dia)": Number(vencimento), "Fechamento (dia)": Number(fechamento) };
  if (!registro) return void t["Cartões"].push(campos);
  const antigo = registro["Cartão"];
  Object.assign(registro, campos);
  trocar(t, USOS_DE_CARTAO, antigo, nome);
}

export function excluirCartao(t, nome) {
  const registro = cartaoDe(t, nome);
  if (emUso(t, USOS_DE_CARTAO, nome)) erro("Esse cartão está em uso e não pode ser excluído.");
  t["Cartões"].splice(t["Cartões"].indexOf(registro), 1);
}

// ---- categorias
const USOS_DE_CATEGORIA = [["Lançamentos", "Categoria"], ["Cartão Compras", "Categoria"], ["Cartão Orçamento", "Categoria"],
  ["Reembolsos", "Categoria"], ["Contratos", "Categoria juros"], ["Contratos", "Categoria capital"],
  ["Dívidas", "Categoria"], ["Dívidas", "Categoria extra"]];
export const categoria = (t, nome) => t["Categorias"].find(r => mesmo(r["Categoria"], nome)) || erro("Essa categoria não existe mais.");
export const categoriaEmUso = (t, nome) => emUso(t, USOS_DE_CATEGORIA, nome);
export const limiteDoGrupo = (t, grupo) => (t["Limites"].find(r => mesmo(r["Grupo"], grupo)) || {})["Limite"] || 0;

export function definirLimite(t, grupo, valor) {
  valor = lerValor(valor || "0");
  t["Limites"] = t["Limites"].filter(r => !mesmo(r["Grupo"], grupo));
  if (valor > 0) t["Limites"].push({ "Grupo": grupo, "Limite": valor });
}

/** desde: mês a partir do qual os lançamentos também passam a repetir (ou não). */
export function salvarCategoria(t, atual, { nome, grupo, tipo, fixo, limite }, desde) {
  nome = String(nome ?? "").trim();
  grupo = String(grupo ?? "").trim();
  const registro = atual ? categoria(t, atual) : null;
  if (!nome || t["Categorias"].some(r => r !== registro && mesmo(r["Categoria"], nome))) erro("Dê um nome que ainda não exista.");
  let tipoFinal = tipo;
  if (registro) {
    const antiga = registro["Categoria"];
    tipoFinal = registro["Tipo"];
    registro["Categoria"] = nome;
    if (nome !== antiga) trocar(t, USOS_DE_CATEGORIA, antiga, nome);
    registro["Grupo"] = grupo;
    registro["Fixo"] = Boolean(fixo);
    if (desde) for (const r of t["Lançamentos"]) if (r["Mês"] >= desde && !r["Parte"] && mesmo(r["Categoria"], nome)) r["Fixo"] = Boolean(fixo);
  } else {
    if (tipo !== "Entrada" && tipo !== "Saída") erro("O tipo é Entrada ou Saída.");
    t["Categorias"].push({ "Grupo": grupo, "Categoria": nome, "Tipo": tipo, "Fixo": Boolean(fixo) });
  }
  if (tipoFinal === "Saída" && grupo) definirLimite(t, grupo, limite);
}

/** Só a chave "repete todo mês" da categoria; 'desde' leva junto os lançamentos daquele mês em diante. */
export function fixarCategoria(t, nome, fixo, desde) {
  const registro = categoria(t, nome);
  registro["Fixo"] = Boolean(fixo);
  if (desde) for (const r of t["Lançamentos"]) if (r["Mês"] >= desde && !r["Parte"] && mesmo(r["Categoria"], registro["Categoria"])) r["Fixo"] = Boolean(fixo);
}

export function excluirCategoria(t, nome, moverPara) {
  const registro = categoria(t, nome);
  if (categoriaEmUso(t, nome)) {
    if (!moverPara) erro("Categoria em uso: escolha para onde mover.");
    const destino = categoriaDe(t, moverPara, registro["Tipo"]);
    if (destino === registro) erro("Escolha outra categoria.");
    trocar(t, USOS_DE_CATEGORIA, registro["Categoria"], destino["Categoria"]);
  }
  t["Categorias"].splice(t["Categorias"].indexOf(registro), 1);
}

// ---- aplicações
export function salvarAplicacao(t, atual, { nome, inicial, classe }) {
  nome = String(nome ?? "").trim();
  const registro = atual ? aplicacaoDe(t, atual) : null;
  if (!nome || t["Aplicações"].some(r => r !== registro && mesmo(r["Aplicação"], nome))) erro("Dê um nome que ainda não exista.");
  if (!CLASSES.includes(classe)) erro("Classe inválida.");
  const campos = { "Aplicação": nome, "Saldo inicial": lerValor(inicial || "0"), "Classe": classe };
  if (!registro) return void t["Aplicações"].push(campos);
  const antigo = registro["Aplicação"];
  Object.assign(registro, campos);
  trocar(t, [["Mov Aplicações", "Aplicação"]], antigo, nome);
}

export function excluirAplicacao(t, nome) {
  const registro = aplicacaoDe(t, nome);
  if (emUso(t, [["Mov Aplicações", "Aplicação"]], nome)) erro("Essa aplicação está em uso e não pode ser excluída.");
  t["Aplicações"].splice(t["Aplicações"].indexOf(registro), 1);
}

// ---- fechamento do mês
const FECHAMENTO = "Mês fecha no dia";
export function definirFechamento(t, dia) {
  dia = String(dia ?? "").trim();
  if (dia && (!/^\d+$/.test(dia) || +dia < 1 || +dia > 20)) erro("O dia de fechamento vai de 1 a 20.");
  t["Ajustes"] = t["Ajustes"].filter(r => !mesmo(r["Ajuste"], FECHAMENTO));
  if (dia) t["Ajustes"].push({ "Ajuste": FECHAMENTO, "Valor": String(+dia) });
}

// ---- para conferir
export function semCategoria(t) {
  const nomes = new Set(t["Categorias"].map(r => semAcento(r["Categoria"])));
  return ["Lançamentos", "Cartão Compras"].flatMap(aba => t[aba].filter(r => !nomes.has(semAcento(r["Categoria"]))).map(r => [aba, r["ID"]]));
}

export function foraDoMes(t) {
  return t["Lançamentos"].filter(r => {
    if (!r["Data"]) return false;
    const [de, ate] = janelaDoMes(t, r["Mês"]);
    return r["Data"] < de || r["Data"] > ate;
  });
}

/** Traz lançamentos antigos para o próprio mês, mantendo o dia. */
export function ajustarDatas(t) {
  for (const r of foraDoMes(t)) r["Data"] = diaNoMes(r["Mês"], Number(r["Data"].slice(8)));
}
