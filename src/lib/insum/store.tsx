import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { buildSeed } from "./seed";
import type { AppData, ConfigEstouro, Divergencia, Evento, Insumo, Perfil } from "./types";
import { ALMOXARIFADO } from "./geo";
import { consumoCarga, pesoLiquidoT, resumoOsCarga, validarMovimentoCarga, validarTicket, validarPlanoCarga, type NovoTicket, type NovoPlanoCarga } from "./cargas";
import { calcularEstouro } from "./estouro";

export interface Geo {
  lat: number;
  lng: number;
  simulada: boolean;
}

export interface NovoInsumo {
  produtoId: string;
  notaFiscal: string;
  lote: string;
  vencimento: string;
  osId: string;
  quantidade?: number | undefined;
  unidade?: string | undefined;
}

const STORAGE_KEY = "insumcerto:data:v3";

export interface LeituraResultado {
  ok: boolean;
  titulo: string;
  mensagem: string;
  divergencias: string[];
  insumo?: Insumo;
  geo?: Geo;
}

interface Ctx {
  data: AppData;
  usuarioAtual: { nome: string; perfil: Perfil };
  setUsuarioAtual: (u: { nome: string; perfil: Perfil }) => void;
  produto: (id: string) => AppData["produtos"][number] | undefined;
  fazenda: (id: string) => AppData["fazendas"][number] | undefined;
  ordem: (id: string) => AppData["ordens"][number] | undefined;
  talhaoNome: (fazendaId: string, talhaoId: string) => string;
  insumoPorQr: (qr: string) => Insumo | undefined;
  eventosDe: (insumoId: string) => Evento[];
  registrarSaida: (qr: string, p: { veiculo: string; motorista: string; fazendaId: string; geo: Geo }) => LeituraResultado;
  registrarChegada: (qr: string, p: { fazendaId: string; geo: Geo }) => LeituraResultado;
  registrarAplicacao: (qr: string, p: { quantidade: number; fazendaId: string; talhaoId: string; geo: Geo; areaHa?: number; sobraT?: number; devolucaoT?: number }) => LeituraResultado;
  criarInsumo: (n: NovoInsumo) => Insumo;
  criarTicket: (n: NovoTicket) => Insumo;
  criarOsCarga: (n: NovoPlanoCarga) => string;
  fecharOsCarga: (id: string) => void;
  setConfig: (c: ConfigEstouro) => void;
  resolverDivergencia: (id: string) => void;
  definirCodigoProduto: (id: string, codigo: string) => void;
  resetarDados: () => void;
}

const AppCtx = createContext<Ctx | null>(null);

let seq = 1000;
const nid = (p: string) => `${p}-${Date.now().toString(36)}-${seq++}`;

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(() => buildSeed());
  const [usuarioAtual, setUsuarioAtual] = useState<{ nome: string; perfil: Perfil }>({
    nome: "Daniel Felipe",
    perfil: "administrador",
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as AppData;
        if (parsed.config && parsed.fazendas?.[0]?.sede) setData(parsed);
      }
    } catch {
      /* ignora */
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      /* ignora */
    }
  }, [data]);

  const value = useMemo<Ctx>(() => {
    const produto = (id: string) => data.produtos.find((p) => p.id === id);
    const fazenda = (id: string) => data.fazendas.find((f) => f.id === id);
    const ordem = (id: string) => data.ordens.find((o) => o.id === id);
    const insumoPorQr = (qr: string) =>
      data.insumos.find((i) => i.qrCode.trim().toUpperCase() === qr.trim().toUpperCase());

    function commit(mut: (d: AppData) => void) {
      setData((prev) => {
        const next: AppData = JSON.parse(JSON.stringify(prev));
        mut(next);
        return next;
      });
    }

    function novoEvento(
      d: AppData,
      insumoId: string,
      tipo: Evento["tipo"],
      local: string,
      detalhe: string,
      usr: { nome: string; perfil: Perfil },
      geo: Geo,
    ) {
      d.eventos.push({
        lat: geo.lat,
        lng: geo.lng,
        ...(geo.simulada ? { localizacaoSimulada: true } : {}),
        id: nid("evt"),
        insumoId,
        tipo,
        dataHora: new Date().toISOString(),
        responsavel: usr.nome,
        perfil: usr.perfil,
        local,
        detalhe,
      });
    }

    function novaDivergencia(
      d: AppData,
      insumoId: string,
      tipo: Divergencia["tipo"],
      descricao: string,
      severidade: Divergencia["severidade"],
    ) {
      d.divergencias.push({
        id: nid("div"),
        insumoId,
        tipo,
        descricao,
        severidade,
        dataHora: new Date().toISOString(),
        resolvida: false,
      });
    }

    function bloquearCarga(insumo: Insumo, etapa: "saida" | "chegada" | "aplicacao", fid: string, tid?: string): LeituraResultado | null {
      if (!insumo.carga) return null;
      const erros = validarMovimentoCarga(insumo, etapa, fid, tid);
      if (!erros.length) return null;
      commit((d) => {
        erros.forEach((e) => novaDivergencia(d, insumo.id, e.startsWith("Fazenda") ? "fazenda_divergente" : e.startsWith("Talhão") ? "os_divergente" : "qr_duplicado", `${insumo.qrCode}: ${e}`, "alta"));
      });
      return { ok: false, titulo: "Ticket não confirmado", mensagem: "Leitura registrada como alerta. A etapa e os volumes da carga foram preservados.", divergencias: erros, insumo };
    }

    return {
      data,
      usuarioAtual,
      setUsuarioAtual,
      produto,
      fazenda,
      ordem,
      talhaoNome: (fazendaId, talhaoId) =>
        fazenda(fazendaId)?.talhoes.find((t) => t.id === talhaoId)?.nome ?? "—",
      insumoPorQr,
      eventosDe: (insumoId) =>
        data.eventos
          .filter((e) => e.insumoId === insumoId)
          .sort((a, b) => a.dataHora.localeCompare(b.dataHora)),

      registrarSaida: (qr, p) => {
        const insumo = insumoPorQr(qr);
        if (!insumo)
          return { ok: false, titulo: "QR Code não encontrado", mensagem: `Nenhum insumo cadastrado com o código ${qr}.`, divergencias: [] };
        const bloqueio = bloquearCarga(insumo, "saida", p.fazendaId);
        if (bloqueio) return bloqueio;
        const prod = produto(insumo.produtoId)!;
        const os = ordem(insumo.osId)!;
        const div: string[] = [];
        if (insumo.status !== "pendente")
          div.push(`Este QR Code já teve saída registrada (status atual: ${insumo.status.replace("_", " ")}). Leitura duplicada.`);
        if (p.fazendaId !== insumo.fazendaId)
          div.push(`Destino informado (${fazenda(p.fazendaId)?.nome}) diferente da fazenda programada na ${os.codigo} (${fazenda(insumo.fazendaId)?.nome}).`);

        commit((d) => {
          const i = d.insumos.find((x) => x.id === insumo.id)!;
          i.status = "em_transporte";
          i.veiculo = p.veiculo;
          i.motorista = p.motorista;
          novoEvento(
            d,
            i.id,
            "saida",
            "Almoxarifado Central",
            `Saída registrada · ${prod.nome} · lote ${i.lote} · ${i.quantidade} ${prod.unidade} · veículo ${p.veiculo} · motorista ${p.motorista} · destino ${fazenda(p.fazendaId)?.nome}`,
            usuarioAtual,
            p.geo,
          );
          if (insumo.status !== "pendente")
            novaDivergencia(d, i.id, "qr_duplicado", `Segunda leitura de saída para ${i.qrCode}`, "baixa");
          if (p.fazendaId !== insumo.fazendaId)
            novaDivergencia(
              d,
              i.id,
              "fazenda_divergente",
              `Saída de ${i.qrCode} destinada a ${fazenda(p.fazendaId)?.nome}, mas a ${os.codigo} é da ${fazenda(insumo.fazendaId)?.nome}`,
              "alta",
            );
        });

        return {
          ok: div.length === 0,
          titulo: div.length ? "Saída registrada com divergência" : "Saída registrada",
          mensagem: `${prod.nome} · lote ${insumo.lote} · ${insumo.quantidade} ${prod.unidade} agora está EM TRANSPORTE para ${fazenda(p.fazendaId)?.nome}.`,
          divergencias: div,
          insumo,
          geo: p.geo,
        };
      },

      registrarChegada: (qr, p) => {
        const insumo = insumoPorQr(qr);
        if (!insumo)
          return { ok: false, titulo: "QR Code não encontrado", mensagem: `Nenhum insumo cadastrado com o código ${qr}.`, divergencias: [] };
        const bloqueio = bloquearCarga(insumo, "chegada", p.fazendaId);
        if (bloqueio) return bloqueio;
        const prod = produto(insumo.produtoId)!;
        const os = ordem(insumo.osId)!;
        const div: string[] = [];
        if (insumo.status === "pendente") div.push("Chegada lida sem registro de saída do almoxarifado.");
        if (insumo.status === "entregue" || insumo.status === "aplicado")
          div.push("Chegada já registrada anteriormente para este QR Code.");
        if (p.fazendaId !== insumo.fazendaId)
          div.push(`Leitura na ${fazenda(p.fazendaId)?.nome}, porém a ${os.codigo} está programada para a ${fazenda(insumo.fazendaId)?.nome}.`);

        commit((d) => {
          const i = d.insumos.find((x) => x.id === insumo.id)!;
          if (i.status !== "aplicado") i.status = "entregue";
          if (i.carga) d.divergencias.filter((x) => x.insumoId === i.id && x.descricao.includes("aguardando confirmação de chegada")).forEach((x) => { x.resolvida = true; });
          novoEvento(
            d,
            i.id,
            "chegada",
            fazenda(p.fazendaId)?.nome ?? "—",
            div.length
              ? `Chegada registrada com divergência · ${prod.nome} · lote ${i.lote}`
              : `Chegada validada · ${prod.nome} · lote ${i.lote} · destino confere com ${os.codigo}`,
            usuarioAtual,
            p.geo,
          );
          if (p.fazendaId !== insumo.fazendaId)
            novaDivergencia(
              d,
              i.id,
              "fazenda_divergente",
              `${i.qrCode} chegou na ${fazenda(p.fazendaId)?.nome} divergindo da ${os.codigo} (${fazenda(insumo.fazendaId)?.nome})`,
              "alta",
            );
          if (insumo.status === "entregue" || insumo.status === "aplicado")
            novaDivergencia(d, i.id, "qr_duplicado", `Leitura de chegada duplicada para ${i.qrCode}`, "baixa");
          if (insumo.status === "pendente")
            novaDivergencia(d, i.id, "os_divergente", `${i.qrCode} chegou sem saída registrada no almoxarifado`, "media");
        });

        return {
          ok: div.length === 0,
          titulo: div.length ? "Divergência na chegada" : "Chegada validada",
          mensagem: `${prod.nome} · lote ${insumo.lote} · ${os.codigo} · ${fazenda(p.fazendaId)?.nome}.`,
          divergencias: div,
          insumo,
          geo: p.geo,
        };
      },

      registrarAplicacao: (qr, p) => {
        const insumo = insumoPorQr(qr);
        if (!insumo)
          return { ok: false, titulo: "QR Code não encontrado", mensagem: `Nenhum insumo cadastrado com o código ${qr}.`, divergencias: [] };
        const bloqueio = bloquearCarga(insumo, "aplicacao", p.fazendaId, p.talhaoId);
        if (bloqueio) return bloqueio;
        if (insumo.carga) {
          const os = ordem(insumo.osId)!;
          try {
            const c = consumoCarga(insumo, p.areaHa ?? 0, p.sobraT ?? 0, p.devolucaoT ?? 0, os.planejamentoCarga?.doseTHa ?? 0);
            const outrasAreas = data.insumos.filter((i) => i.osId === os.id && i.id !== insumo.id).reduce((s, i) => s + (i.carga?.areaAplicadaHa ?? 0), 0);
            if (outrasAreas + (p.areaHa ?? 0) > (os.planejamentoCarga?.areaHa ?? 0) + 0.000001)
              throw new Error("Hectares aplicados excedem a área planejada da OS. Não conte a mesma área em duas viagens.");
            const alerta = Math.abs(c.desvio.percentual) > data.config.limiteAtencao;
            commit((d) => {
              const i = d.insumos.find((x) => x.id === insumo.id)!;
              i.status = "aplicado";
              i.quantidade = c.esperadoT;
              i.quantidadeAplicada = c.aplicadoT;
              i.carga = { ...i.carga!, areaAplicadaHa: p.areaHa!, sobraT: p.sobraT ?? 0, devolucaoT: p.devolucaoT ?? 0, origemArea: "informada" };
              novoEvento(d, i.id, "aplicacao", `${fazenda(i.fazendaId)?.nome} · ${fazenda(i.fazendaId)?.talhoes.find((t) => t.id === i.talhaoId)?.nome}`,
                `Consumo estimado por balanço: ${c.liquidoT} t saídas − ${p.sobraT ?? 0} t de sobra − ${p.devolucaoT ?? 0} t devolvidas = ${c.aplicadoT} t em ${p.areaHa} ha. Dose real ${c.doseRealTHa.toFixed(3)} t/ha; recomendada ${os.planejamentoCarga!.doseTHa} t/ha. Sem pesagem na fazenda.`, usuarioAtual, p.geo);
              if (alerta) novaDivergencia(d, i.id, "quantidade_divergente", `${i.qrCode}: desvio de aplicação ${c.desvio.percentual.toFixed(1)}% em relação à dose recomendada.`, "media");
            });
            return { ok: !alerta, titulo: alerta ? "Aplicação com desvio identificado" : "Aplicação confirmada", mensagem: `${c.aplicadoT.toFixed(3)} t aplicadas (estimativa), ${p.areaHa} ha · dose real ${c.doseRealTHa.toFixed(3)} t/ha. Devolução de ${p.devolucaoT ?? 0} t registrada como retorno ao estoque demonstrativo.`, divergencias: alerta ? [`Desvio ${c.desvio.percentual.toFixed(1)}% acima da tolerância de ${data.config.limiteAtencao}%.`] : [], insumo: { ...insumo, quantidade: c.esperadoT, quantidadeAplicada: c.aplicadoT }, geo: p.geo };
          } catch (e) {
            return { ok: false, titulo: "Confira os dados da aplicação", mensagem: e instanceof Error ? e.message : "Dados inválidos", divergencias: [] };
          }
        }
        const prod = produto(insumo.produtoId)!;
        const os = ordem(insumo.osId)!;
        const div: string[] = [];
        if (insumo.status === "aplicado") div.push("Este insumo já havia sido aplicado. Leitura duplicada.");
        if (insumo.status === "pendente" || insumo.status === "em_transporte")
          div.push("Aplicação registrada sem confirmação de chegada na fazenda.");
        if (p.fazendaId !== insumo.fazendaId)
          div.push(`Aplicação na ${fazenda(p.fazendaId)?.nome} diverge da fazenda da ${os.codigo} (${fazenda(insumo.fazendaId)?.nome}).`);
        if (p.talhaoId !== insumo.talhaoId)
          div.push(`Talhão informado diverge do talhão programado (${value_talhao(insumo.fazendaId, insumo.talhaoId)}).`);
        if (p.quantidade !== insumo.quantidade)
          div.push(`Quantidade aplicada (${p.quantidade} ${prod.unidade}) diferente da retirada (${insumo.quantidade} ${prod.unidade}).`);

        function value_talhao(fid: string, tid: string) {
          return fazenda(fid)?.talhoes.find((t) => t.id === tid)?.nome ?? "—";
        }

        commit((d) => {
          const i = d.insumos.find((x) => x.id === insumo.id)!;
          i.status = "aplicado";
          i.quantidadeAplicada = p.quantidade;
          novoEvento(
            d,
            i.id,
            "aplicacao",
            `${fazenda(p.fazendaId)?.nome} · ${value_talhao(p.fazendaId, p.talhaoId)}`,
            `Aplicação confirmada · ${prod.nome} · ${p.quantidade} ${prod.unidade} · ${os.codigo}`,
            usuarioAtual,
            p.geo,
          );
          if (p.quantidade !== insumo.quantidade)
            novaDivergencia(
              d,
              i.id,
              "quantidade_divergente",
              `${i.qrCode}: retirado ${insumo.quantidade} ${prod.unidade}, aplicado ${p.quantidade} ${prod.unidade}`,
              "media",
            );
          if (p.fazendaId !== insumo.fazendaId)
            novaDivergencia(
              d,
              i.id,
              "fazenda_divergente",
              `${i.qrCode} aplicado na ${fazenda(p.fazendaId)?.nome} em vez da ${fazenda(insumo.fazendaId)?.nome} (${os.codigo})`,
              "alta",
            );
          const ordemRef = d.ordens.find((o) => o.id === i.osId);
          if (ordemRef && !ordemRef.planejamentoCarga && d.insumos.filter((x) => x.osId === ordemRef.id).every((x) => x.status === "aplicado"))
            ordemRef.status = "concluida";
        });

        return {
          ok: div.length === 0,
          titulo: div.length ? "Aplicação com divergência" : "Aplicação confirmada",
          mensagem: `${prod.nome} · ${p.quantidade} ${prod.unidade} · ${os.codigo} · ${fazenda(p.fazendaId)?.nome}.`,
          divergencias: div,
          insumo,
          geo: p.geo,
        };
      },

      resolverDivergencia: (id) =>
        commit((d) => {
          const x = d.divergencias.find((v) => v.id === id);
          if (x) x.resolvida = true;
        }),

      definirCodigoProduto: (id, codigo) =>
        commit((d) => {
          const x = d.produtos.find((v) => v.id === id);
          if (x) x.codigo = codigo.trim().toUpperCase();
        }),

      criarInsumo: (n) => {
        const prod = produto(n.produtoId)!;
        const os = ordem(n.osId)!;
        if (os.planejamentoCarga) throw new Error("Para esta OS, emita um ticket de carga com dupla pesagem.");
        const maior = data.insumos.reduce((m, i) => Math.max(m, Number(i.qrCode.replace(/\D/g, "")) || 0), 100);
        let numero = maior + 1;
        while (data.insumos.some((i) => i.qrCode === `QR-INS-${String(numero).padStart(6, "0")}`)) numero++;
        const novo: Insumo = {
          id: nid("ins"),
          qrCode: `QR-INS-${String(numero).padStart(6, "0")}`,
          produtoId: n.produtoId,
          lote: n.lote.trim().toUpperCase(),
          notaFiscal: n.notaFiscal.trim(),
          vencimento: n.vencimento,
          quantidade: n.quantidade ?? 0,
          ...(n.unidade ? { unidade: n.unidade } : {}),
          osId: os.id,
          fazendaId: os.fazendaId,
          talhaoId: os.talhaoId,
          status: "pendente",
        };
        const un = n.unidade || prod.unidade;
        commit((d) => {
          d.insumos.push(novo);
          novoEvento(
            d,
            novo.id,
            "cadastro",
            ALMOXARIFADO.nome,
            `QR Code gerado para ${prod.nome} · NF ${novo.notaFiscal} · lote ${novo.lote} · venc. ${novo.vencimento.split("-").reverse().join("/")}${n.quantidade ? ` · ${n.quantidade} ${un}` : ""}`,
            usuarioAtual,
            { lat: ALMOXARIFADO.lat, lng: ALMOXARIFADO.lng, simulada: true },
          );
        });
        return novo;
      },

      setConfig: (c) => commit((d) => { d.config = c; }),

      criarTicket: (n) => {
        const os = validarTicket(data, n);
        const liquidoT = pesoLiquidoT(n.taraKg, n.brutoKg);
        const numero = data.insumos.reduce((m, i) => i.carga ? Math.max(m, Number(i.qrCode.replace("QR-CARGA-", "")) || 0) : m, 0) + 1;
        const novo: Insumo = {
          id: nid("carga"), qrCode: `QR-CARGA-${String(numero).padStart(6, "0")}`,
          produtoId: os.planejamentoCarga!.produtoId, lote: n.lote.trim().toUpperCase(), notaFiscal: "—", vencimento: "2027-12-31",
          quantidade: n.areaPlanejadaHa * os.planejamentoCarga!.doseTHa, unidade: "t", osId: os.id,
          fazendaId: os.fazendaId, talhaoId: os.talhaoId, status: "em_transporte", veiculo: n.placa.trim().toUpperCase(), motorista: n.motorista.trim(),
          carga: { fornecedor: n.fornecedor.trim(), taraKg: n.taraKg, brutoKg: n.brutoKg, areaPlanejadaHa: n.areaPlanejadaHa, origemPeso: n.origemPeso },
        };
        const desvio = calcularEstouro({ quantidade: novo.quantidade, quantidadeAplicada: liquidoT })!;
        commit((d) => {
          d.insumos.push(novo);
          const geo = { lat: ALMOXARIFADO.lat, lng: ALMOXARIFADO.lng, simulada: true };
          novoEvento(d, novo.id, "cadastro", "Balança da empresa", `Ticket criado · ${produto(novo.produtoId)?.nome} · fornecedor ${n.fornecedor} · lote ${novo.lote} · ${os.codigo}`, usuarioAtual, geo);
          novoEvento(d, novo.id, "saida", "Balança da empresa", `Dupla pesagem (${n.origemPeso}): tara ${n.taraKg} kg · bruto ${n.brutoKg} kg · líquido ${liquidoT} t · planejado nesta viagem ${novo.quantidade} t · placa ${novo.veiculo} · motorista ${novo.motorista}`, usuarioAtual, geo);
          const o = d.ordens.find((x) => x.id === os.id)!;
          o.status = "em_andamento";
          if (Math.abs(desvio.percentual) > d.config.limiteAtencao)
            novaDivergencia(d, novo.id, "quantidade_divergente", `${novo.qrCode}: saída ${liquidoT} t × planejado ${novo.quantidade} t nesta viagem (${desvio.percentual.toFixed(1)}%).`, "media");
          novaDivergencia(d, novo.id, "os_divergente", `${novo.qrCode}: carga em transporte, aguardando confirmação de chegada.`, "baixa");
        });
        return novo;
      },
      criarOsCarga: (n) => {
        validarPlanoCarga(data, n);
        const id = nid("os-carga");
        const numero = data.ordens.reduce((m, o) => Math.max(m, Number(o.codigo.split("-").at(-1)) || 0), 200) + 1;
        commit((d) => d.ordens.push({ id, codigo: `OS-2026-${String(numero).padStart(4, "0")}`, descricao: `Aplicação de ${produto(n.produtoId)?.nome}`, fazendaId: n.fazendaId, talhaoId: n.talhaoId, dataProgramada: n.dataProgramada, responsavel: n.responsavel.trim(), status: "aberta", planejamentoCarga: { produtoId: n.produtoId, areaHa: n.areaHa, doseTHa: n.doseTHa } }));
        return id;
      },
      fecharOsCarga: (id) => {
        const os = ordem(id);
        if (!os?.planejamentoCarga || !resumoOsCarga(os, data.insumos).pronto) throw new Error("Confirme todas as viagens e cubra a área planejada antes de fechar a OS.");
        commit((d) => { d.ordens.find((o) => o.id === id)!.status = "concluida"; });
      },

      resetarDados: () => setData(buildSeed()),
    };
  }, [data, usuarioAtual]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp() {
  const ctx = useContext(AppCtx);
  if (!ctx) throw new Error("useApp precisa estar dentro de AppDataProvider");
  return ctx;
}

export const statusLabel: Record<string, string> = {
  pendente: "Pendente",
  em_transporte: "Em transporte",
  entregue: "Entregue",
  aplicado: "Aplicado",
  aberta: "Aberta",
  em_andamento: "Em andamento",
  concluida: "Concluída",
};

export const divergenciaLabel: Record<string, string> = {
  fazenda_divergente: "Fazenda divergente",
  quantidade_divergente: "Quantidade divergente",
  nao_aplicado: "Produto não aplicado",
  qr_duplicado: "QR Code duplicado",
  os_divergente: "Fluxo fora de ordem",
};

export function fmtDataHora(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
