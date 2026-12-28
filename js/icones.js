// Ícones de categoria: um círculo com um desenho de traço ao lado de cada linha.
import { semAcento } from "./regras.js";

const D = {
  casa: "M4 11l8-7 8 7M6 10v10h12V10M10 20v-5h4v5",
  raio: "M13 3L5 14h6l-1 7 8-11h-6z",
  gota: "M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z",
  chama: "M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 2-6 2 1 3 2 3 4 2-2 2-5 1-9z",
  wifi: "M4 9a12 12 0 0 1 16 0M7 13a8 8 0 0 1 10 0M10 16.5a3.5 3.5 0 0 1 4 0M12 20h.01",
  predio: "M5 21V4h10v17M15 9h4v12M3 21h18M8 8h4M8 12h4M8 16h4",
  carro: "M5 16H4v-4l2-5h12l2 5v4h-1M4 12h16M7 16h10M7 16v3M17 16v3",
  bomba: "M5 21V5h8v16M3 21h12M7 8h4M13 10h3v7a1.5 1.5 0 0 0 3 0V8l-3-3",
  carrinho: "M3 4h2l2 11h11l2-8H6M9 20h.01M17 20h.01",
  talher: "M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21V3c-3 2-4 5-4 9h4",
  coracao: "M12 20C5 15 3 12 3 9a4.5 4.5 0 0 1 9-2 4.5 4.5 0 0 1 9 2c0 3-2 6-9 11z",
  pilula: "M9 20a4.2 4.2 0 0 1-5-6l8-9a4.2 4.2 0 0 1 6 6l-8 9zM8 9l7 6",
  oculos: "M3 14a3.5 3.5 0 1 0 7 0 3.5 3.5 0 0 0-7 0M14 14a3.5 3.5 0 1 0 7 0 3.5 3.5 0 0 0-7 0M10 13h4M3 14l2-8M21 14l-2-8",
  roupa: "M8 4L3 8l3 3 2-1v10h8V10l2 1 3-3-5-4c-1 3-7 3-8 0z",
  tesoura: "M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.5 7.5L20 19M8.5 16.5L20 5",
  presente: "M4 11h16v10H4zM3 7h18v4H3zM12 7v14M12 7C6 7 7 2 10 4l2 3zM12 7c6 0 5-5 2-3z",
  sacola: "M5 8h14l-1 13H6zM9 8V6a3 3 0 0 1 6 0v2",
  celular: "M7 3h10v18H7zM11 18h2",
  sol: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1 1M18 18l1 1M19 5l-1 1M6 18l-1 1",
  livro: "M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1zM12 6v14",
  repetir: "M4 11V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3",
  banco: "M3 9l9-5 9 5zM5 9v9M10 9v9M14 9v9M19 9v9M3 21h18",
  ferramenta: "M14 6a4 4 0 0 0-5 5l-6 6 3 3 6-6a4 4 0 0 0 5-5l-3 3-3-3z",
  papel: "M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7",
  grafico: "M4 20V4M4 20h16M7 15l4-4 3 3 5-6",
  dinheiro: "M3 6h18v12H3zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  cartao: "M3 6h18v12H3zM3 10h18",
  troca: "M4 9h15l-4-4M20 15H5l4 4",
  etiqueta: "M3 4h8l10 10-7 7L4 11zM8 8h.01",
};

// a primeira palavra encontrada no nome da categoria decide o desenho
const PALAVRAS = [
  ["salario", "dinheiro"], ["cashback", "dinheiro"], ["juros", "grafico"], ["saque", "banco"], ["aplicacao", "grafico"],
  ["investimento", "grafico"], ["vale alimentacao", "talher"], ["aluguel", "casa"], ["reembolso", "troca"],
  ["ipva", "papel"], ["iptu", "papel"], ["seguro", "papel"], ["prestacao apartamento", "casa"], ["prestacao carro", "carro"],
  ["prestac", "repetir"], ["amortizacao", "banco"], ["energia", "raio"], ["agua", "gota"], ["gas ", "chama"], ["gasolina", "bomba"],
  ["internet", "wifi"], ["condominio", "predio"], ["pedagio", "carro"], ["manutencao carro", "carro"], ["sitio", "ferramenta"],
  ["domesticos", "ferramenta"], ["utilidades", "casa"], ["mercado", "carrinho"], ["almoco", "talher"], ["jantar", "talher"],
  ["lanche", "talher"], ["oferta", "coracao"], ["dizimo", "coracao"], ["doac", "coracao"], ["saude", "pilula"], ["remedio", "pilula"],
  ["oculos", "oculos"], ["roupa", "roupa"], ["cabelo", "tesoura"], ["presente", "presente"], ["shopee", "sacola"],
  ["celular", "celular"], ["assinatura", "repetir"], ["lazer", "sol"], ["livro", "livro"], ["trabalho", "ferramenta"],
  ["banco", "banco"], ["conta", "papel"], ["casa", "casa"], ["rec.", "dinheiro"],
];

export function icone(categoria, fixo) {
  const nome = semAcento(categoria || "") + " ";
  const desenho = fixo || PALAVRAS.find(([palavra]) => nome.includes(palavra))?.[1] || "etiqueta";
  return `<i class="ic" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="${D[desenho]}"/></svg></i>`;
}
