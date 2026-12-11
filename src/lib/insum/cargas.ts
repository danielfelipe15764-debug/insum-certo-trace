import type { AppData, Insumo, OrdemServico } from "./types";
import { calcularEstouro } from "./estouro";

export interface NovoTicket {
  osId: string;
  lote: string;
  fornecedor: string;
  placa: string;
  motorista: string;
  taraKg: number;
  brutoKg: number;
  areaPlanejadaHa: number;
  origemPeso: "manual" | "demonstrativo";
}

export interface NovoPlanoCarga {
  produtoId: string; fazendaId: string; talhaoId: string; areaHa: number; doseTHa: number; responsavel: string; dataProgramada: string;
}

export function validarPlanoCarga(data: AppData, n: NovoPlanoCarga) {
  const produto = data.produtos.find((p) => p.id === n.produtoId);
  const talhao = data.fazendas.find((f) => f.id === n.fazendaId)?.talhoes.find((t) => t.id === n.talhaoId);
  if (!produto || produto.unidade !== "t" || !talhao) throw new Error("Selecione produto em toneladas, fazenda e talhão válidos.");
  if (!Number.isFinite(n.areaHa) || n.areaHa <= 0 || n.areaHa > talhao.areaHa || !Number.isFinite(n.doseTHa) || n.doseTHa <= 0)
    throw new Error("Informe dose positiva e área positiva dentro da área do talhão.");
  if (!n.responsavel.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(n.dataProgramada)) throw new Error("Informe responsável e data programada.");
}

export function pesoLiquidoT(taraKg: number, brutoKg: number) {
  if (!Number.isFinite(taraKg) || !Number.isFinite(brutoKg) || taraKg <= 0 || brutoKg <= taraKg)
    throw new Error("Informe tara positiva e peso bruto maior que a tara, em kg.");
  return Math.round((brutoKg - taraKg) * 1000) / 1_000_000;
}

export function validarTicket(data: AppData, n: NovoTicket) {
  const os = data.ordens.find((o) => o.id === n.osId);
  if (!os?.planejamentoCarga || os.status === "concluida") throw new Error("Selecione uma OS de carga em aberto.");
  if (![n.lote, n.fornecedor, n.placa, n.motorista].every((s) => s.trim()))
    throw new Error("Preencha lote, fornecedor, placa e motorista.");
  pesoLiquidoT(n.taraKg, n.brutoKg);
  const reservada = data.insumos.filter((i) => i.osId === n.osId && i.carga).reduce((s, i) => s + (i.carga?.areaPlanejadaHa ?? 0), 0);
  if (!Number.isFinite(n.areaPlanejadaHa) || n.areaPlanejadaHa <= 0 || reservada + n.areaPlanejadaHa > os.planejamentoCarga.areaHa + 0.000001)
    throw new Error(`Área desta viagem deve ser positiva e caber nos ${(os.planejamentoCarga.areaHa - reservada).toFixed(2)} ha restantes da OS.`);
  return os;
}

export function consumoCarga(insumo: Insumo, areaHa: number, sobraT: number, devolucaoT: number, doseTHa: number) {
  if (!insumo.carga) throw new Error("Este item não é um ticket de carga.");
  const liquidoT = pesoLiquidoT(insumo.carga.taraKg, insumo.carga.brutoKg);
  if (![areaHa, sobraT, devolucaoT, doseTHa].every(Number.isFinite) || areaHa <= 0 || doseTHa <= 0 || sobraT < 0 || devolucaoT < 0 || sobraT + devolucaoT > liquidoT)
    throw new Error("Informe hectares positivos e sobras/devoluções não negativas, sem exceder a carga.");
  const aplicadoT = liquidoT - sobraT - devolucaoT;
  const esperadoT = areaHa * doseTHa;
  const desvio = calcularEstouro({ quantidade: esperadoT, quantidadeAplicada: aplicadoT })!;
  return { liquidoT, aplicadoT, esperadoT, doseRealTHa: aplicadoT / areaHa, desvio };
}

/** Cargas nunca retrocedem e leituras inválidas não alteram recebimento nem consumo. */
export function validarMovimentoCarga(insumo: Insumo, etapa: "saida" | "chegada" | "aplicacao", fazendaId: string, talhaoId?: string) {
  const erros: string[] = [];
  const anterior = { saida: "pendente", chegada: "em_transporte", aplicacao: "entregue" };
  if (insumo.status !== anterior[etapa]) erros.push(`Ticket fora de sequência ou lido duas vezes. Etapa atual: ${insumo.status.replace("_", " ")}.`);
  if (fazendaId !== insumo.fazendaId) erros.push("Fazenda informada diferente da fazenda de destino da OS.");
  if (etapa === "aplicacao" && talhaoId !== insumo.talhaoId) erros.push("Talhão informado diferente do talhão de destino da OS.");
  return erros;
}

export function resumoOsCarga(os: OrdemServico, insumos: Insumo[]) {
  const cargas = insumos.filter((i) => i.osId === os.id && i.carga);
  const planejadoT = (os.planejamentoCarga?.areaHa ?? 0) * (os.planejamentoCarga?.doseTHa ?? 0);
  const saidoT = cargas.filter((i) => i.status !== "pendente").reduce((s, i) => s + pesoLiquidoT(i.carga!.taraKg, i.carga!.brutoKg), 0);
  const aplicadoT = cargas.filter((i) => i.status === "aplicado").reduce((s, i) => s + (i.quantidadeAplicada ?? 0), 0);
  const devolvidoT = cargas.reduce((s, i) => s + (i.carga?.devolucaoT ?? 0), 0);
  const sobraT = cargas.reduce((s, i) => s + (i.carga?.sobraT ?? 0), 0);
  const areaAplicadaHa = cargas.reduce((s, i) => s + (i.carga?.areaAplicadaHa ?? 0), 0);
  const semChegada = cargas.filter((i) => i.status === "em_transporte").length;
  const pronto = cargas.length > 0 && cargas.every((i) => i.status === "aplicado") && areaAplicadaHa >= (os.planejamentoCarga?.areaHa ?? Infinity);
  return { cargas, planejadoT, saidoT, aplicadoT, devolvidoT, sobraT, areaAplicadaHa, semChegada, pronto,
    desvio: calcularEstouro({ quantidade: planejadoT, quantidadeAplicada: aplicadoT }) };
}