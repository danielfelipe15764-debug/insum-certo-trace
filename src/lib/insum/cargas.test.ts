import { describe, expect, it } from "vitest";
import { buildSeed } from "./seed";
import { consumoCarga, pesoLiquidoT, resumoOsCarga, validarMovimentoCarga, validarTicket, validarPlanoCarga } from "./cargas";

describe("Tickets de insumos de aplicação", () => {
  const data = buildSeed();
  const carga = data.insumos.find((i) => i.qrCode === "QR-CARGA-000002")!;
  it("líquido é bruto menos tara, convertido de kg para t", () => {
    expect(pesoLiquidoT(15000, 39000)).toBe(24);
    expect(() => pesoLiquidoT(15000, 14000)).toThrow();
    expect(() => pesoLiquidoT(NaN, 39000)).toThrow();
  });
  it("2 t/ha × 12 ha são 24 t e múltiplas viagens não duplicam o planejamento", () => {
    const r = resumoOsCarga(data.ordens.find((o) => o.id === "os-c1")!, data.insumos);
    expect(r.planejadoT).toBe(24);
    expect(r.saidoT).toBe(25);
    expect(r.aplicadoT).toBe(12);
    expect(r.semChegada).toBe(1);
    expect(r.pronto).toBe(false);
  });
  it("recebimento exige só etapa e destino, nunca peso da fazenda", () => {
    expect(validarMovimentoCarga(carga, "chegada", carga.fazendaId)).toEqual([]);
    expect(validarMovimentoCarga(carga, "chegada", "faz-errada")).toContain("Fazenda informada diferente da fazenda de destino da OS.");
  });
  it("ticket já recebido ou aplicado não aceita leitura duplicada", () => {
    expect(validarMovimentoCarga({ ...carga, status: "entregue" }, "chegada", carga.fazendaId)).toHaveLength(1);
    expect(validarMovimentoCarga({ ...carga, status: "aplicado" }, "aplicacao", carga.fazendaId, carga.talhaoId)).toHaveLength(1);
  });
  it("aplicação sem chegada ou em talhão errado é bloqueada", () => {
    expect(validarMovimentoCarga(carga, "aplicacao", carga.fazendaId, carga.talhaoId)).toHaveLength(1);
    expect(validarMovimentoCarga({ ...carga, status: "entregue" }, "aplicacao", carga.fazendaId, "outro")).toHaveLength(1);
  });
  it("consumo desconta sobra e devolução e dose real usa hectares aplicados", () => {
    const r = consumoCarga(carga, 6, 0.5, 0.5, 2);
    expect(r.aplicadoT).toBe(12);
    expect(r.doseRealTHa).toBe(2);
    expect(r.desvio.percentual).toBe(0);
    expect(() => consumoCarga(carga, 0, 0, 0, 2)).toThrow();
    expect(() => consumoCarga(carga, 6, 10, 4, 2)).toThrow();
    expect(() => consumoCarga(carga, 6, -1, 0, 2)).toThrow();
  });
  it("fechamento guarda devolução ao estoque separada do aplicado", () => {
    const r = resumoOsCarga(data.ordens.find((o) => o.id === "os-c2")!, data.insumos);
    expect(r.planejadoT).toBe(24);
    expect(r.saidoT).toBe(24);
    expect(r.aplicadoT).toBe(23);
    expect(r.devolvidoT).toBe(1);
    expect(r.pronto).toBe(true);
  });
  it("ticket não reserva mais hectares que a OS permite", () => {
    expect(() => validarTicket(data, { osId: "os-c1", lote: "L1", fornecedor: "F", placa: "ABC1D23", motorista: "M", taraKg: 15000, brutoKg: 27000, areaPlanejadaHa: 1, origemPeso: "manual" })).toThrow("restantes");
  });
  it("planejamento aceita somente produto em t e área dentro do talhão", () => {
    const plano = { produtoId: "prd-9", fazendaId: "faz-1", talhaoId: "t-1a", areaHa: 12, doseTHa: 2, responsavel: "Carlos", dataProgramada: "2026-12-11" };
    expect(() => validarPlanoCarga(data, plano)).not.toThrow();
    expect(() => validarPlanoCarga(data, { ...plano, produtoId: "prd-1" })).toThrow();
    expect(() => validarPlanoCarga(data, { ...plano, areaHa: 125 })).toThrow();
    expect(() => validarPlanoCarga(data, { ...plano, doseTHa: 0 })).toThrow();
  });
});