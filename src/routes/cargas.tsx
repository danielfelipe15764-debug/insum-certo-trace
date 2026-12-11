import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { Scale, Truck, ClipboardCheck, PackageCheck } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/lib/insum/store";
import { calcularEstouro } from "@/lib/insum/estouro";
import { pesoLiquidoT, resumoOsCarga } from "@/lib/insum/cargas";
import { CargaDetails, fmtCarga } from "@/components/insum/CargaDetails";
import { StatusBadge } from "@/components/insum/StatusBadge";
import { EstouroBadge } from "@/components/insum/EstouroBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/cargas")({
  head: () => ({ meta: [
    { title: "Tickets de Carga · Insumo Certo" },
    { name: "description", content: "Tickets de insumos de aplicação, dupla pesagem na empresa, recebimento por QR sem balança na fazenda e fechamento por OS." },
    { property: "og:title", content: "Tickets de Carga · Insumo Certo" },
    { property: "og:description", content: "Planejado, saído e aplicado por viagem e ordem de serviço." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: Cargas,
});
const box = "rounded-2xl border border-border bg-card p-4 shadow-card";
const selectCls = "h-11 w-full min-w-0 rounded-xl border border-input bg-background px-3 text-sm";
function Campo({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block min-w-0 space-y-1.5"><span className="text-xs font-semibold text-muted-foreground">{label}</span>{children}</label>;
}
function Cargas() {
  const { data, produto, fazenda, talhaoNome, criarTicket, criarOsCarga, fecharOsCarga } = useApp();
  const [osId, setOsId] = useState(() => data.ordens.find((o) => o.planejamentoCarga && o.status !== "concluida" && data.insumos.filter((i) => i.osId === o.id && i.carga).reduce((s, i) => s + i.carga!.areaPlanejadaHa, 0) < o.planejamentoCarga.areaHa)?.id ?? "os-c1");
  const [aberto, setAberto] = useState("QR-CARGA-000002");
  const [erro, setErro] = useState("");
  const [peso, setPeso] = useState({ lote: "", fornecedor: "", placa: "", motorista: "", tara: "", bruto: "", area: "" });
  const [origem, setOrigem] = useState<"manual" | "demonstrativo">("manual");
  const [plano, setPlano] = useState({ produtoId: "prd-9", fazendaId: "faz-1", talhaoId: "t-1a", area: "12", dose: "2", responsavel: "Carlos Menezes", data: "2026-12-11" });
  const ordens = data.ordens.filter((o) => o.planejamentoCarga);
  const os = ordens.find((o) => o.id === osId);
  const cargas = data.insumos.filter((i) => i.carga).slice().reverse();
  const resumos = ordens.map((o) => ({ os: o, r: resumoOsCarga(o, data.insumos) }));
  const restante = os ? os.planejamentoCarga!.areaHa - cargas.filter((i) => i.osId === osId).reduce((s, i) => s + i.carga!.areaPlanejadaHa, 0) : 0;
  let liquido: number | null = null;
  try { liquido = pesoLiquidoT(Number(peso.tara), Number(peso.bruto)); } catch { /* ainda preenchendo */ }
  const esperado = Number(peso.area) * (os?.planejamentoCarga?.doseTHa ?? 0);
  const desvio = liquido !== null ? calcularEstouro({ quantidade: esperado, quantidadeAplicada: liquido }) : null;
  const mudar = (k: keyof typeof peso, v: string) => { setPeso((p) => ({ ...p, [k]: v })); if (k === "tara" || k === "bruto") setOrigem("manual"); };
  const falhou = (e: unknown) => setErro(e instanceof Error ? e.message : "Confira os campos.");
  return <div className="space-y-5">
    <div><h1 className="text-2xl font-extrabold">Tickets de Carga</h1><p className="mt-1 text-sm text-muted-foreground">Insumos de aplicação: da balança da empresa até o talhão.</p></div>
    <div className="rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm">Demonstração · dados salvos neste navegador. Balança e Solinftec não conectados. Na fazenda não há balança: recebimento por QR e consumo estimado com hectares, sobras e devoluções.</div>
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {[{ nome: "Viagens rastreadas", valor: String(cargas.length), Icon: Truck }, { nome: "Cargas sem chegada", valor: String(cargas.filter((i) => i.status === "em_transporte").length), Icon: ClipboardCheck }, { nome: "Total saído", valor: `${fmtCarga(resumos.reduce((s, x) => s + x.r.saidoT, 0))} t`, Icon: Scale }, { nome: "Devolvido ao estoque", valor: `${fmtCarga(resumos.reduce((s, x) => s + x.r.devolvidoT, 0))} t`, Icon: PackageCheck }].map(({ nome, valor, Icon }) => <div key={nome} className={box}><Icon className="h-5 w-5 text-primary" /><p className="mt-2 text-xs text-muted-foreground">{nome}</p><p className="mt-1 text-2xl font-extrabold">{valor}</p></div>)}
    </div>
    {erro && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{erro}</p>}
    <details className={box}><summary className="cursor-pointer font-bold">Planejar nova OS de aplicação</summary><p className="mt-2 text-xs text-muted-foreground">Área atendida nesta OS, não necessariamente o talhão inteiro. Exemplo demonstrativo: 2 t/ha × 12 ha = 24 t.</p>
      <form className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={(e) => { e.preventDefault(); setErro(""); try { const id = criarOsCarga({ produtoId: plano.produtoId, fazendaId: plano.fazendaId, talhaoId: plano.talhaoId, areaHa: Number(plano.area), doseTHa: Number(plano.dose), responsavel: plano.responsavel, dataProgramada: plano.data }); setOsId(id); toast.success("OS de aplicação criada. Emita as viagens abaixo."); } catch (err) { falhou(err); } }}>
        <Campo label="Produto da OS"><select className={selectCls} value={plano.produtoId} onChange={(e) => setPlano({ ...plano, produtoId: e.target.value })}>{data.produtos.filter((p) => p.unidade === "t").map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></Campo>
        <Campo label="Fazenda da OS"><select className={selectCls} value={plano.fazendaId} onChange={(e) => setPlano({ ...plano, fazendaId: e.target.value, talhaoId: "" })}>{data.fazendas.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}</select></Campo>
        <Campo label="Talhão da OS"><select required className={selectCls} value={plano.talhaoId} onChange={(e) => setPlano({ ...plano, talhaoId: e.target.value })}><option value="">Selecione</option>{fazenda(plano.fazendaId)?.talhoes.map((t) => <option key={t.id} value={t.id}>{t.nome} · {t.areaHa} ha</option>)}</select></Campo>
        <Campo label="Área planejada da OS (ha)"><Input required type="number" min="0.001" step="any" value={plano.area} onChange={(e) => setPlano({ ...plano, area: e.target.value })} /></Campo>
        <Campo label="Dose recomendada (t/ha)"><Input required type="number" min="0.001" step="any" value={plano.dose} onChange={(e) => setPlano({ ...plano, dose: e.target.value })} /></Campo>
        <Campo label="Responsável pela OS"><Input required maxLength={80} value={plano.responsavel} onChange={(e) => setPlano({ ...plano, responsavel: e.target.value })} /></Campo>
        <Campo label="Data programada"><Input required type="date" value={plano.data} onChange={(e) => setPlano({ ...plano, data: e.target.value })} /></Campo>
        <div className="flex items-end"><Button type="submit">Criar OS de aplicação</Button></div>
      </form>
    </details>
    <section className={box}>
      <h2 className="text-lg font-extrabold">Novo ticket · dupla pesagem</h2><p className="mt-1 text-sm text-muted-foreground">Tara e bruto em kg, medidos somente na empresa. Cada ticket registra uma saída.</p>
      <form className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={(e) => { e.preventDefault(); setErro(""); try { const i = criarTicket({ osId, lote: peso.lote, fornecedor: peso.fornecedor, placa: peso.placa, motorista: peso.motorista, taraKg: Number(peso.tara), brutoKg: Number(peso.bruto), areaPlanejadaHa: Number(peso.area), origemPeso: origem }); setAberto(i.qrCode); setPeso({ ...peso, tara: "", bruto: "", area: "" }); toast.success(`Ticket ${i.qrCode} emitido. Saída registrada.`); } catch (err) { falhou(err); } }}>
        <Campo label="OS do ticket"><select className={selectCls} value={osId} onChange={(e) => { setOsId(e.target.value); setPeso({ ...peso, area: "" }); }}>{ordens.filter((o) => o.status !== "concluida").map((o) => <option key={o.id} value={o.id}>{o.codigo} · {produto(o.planejamentoCarga!.produtoId)?.nome}</option>)}</select></Campo>
        <Campo label="Lote da carga"><Input required maxLength={40} value={peso.lote} onChange={(e) => mudar("lote", e.target.value)} /></Campo>
        <Campo label="Fornecedor"><Input required maxLength={80} value={peso.fornecedor} onChange={(e) => mudar("fornecedor", e.target.value)} /></Campo>
        <Campo label="Placa do caminhão"><Input required maxLength={15} value={peso.placa} onChange={(e) => mudar("placa", e.target.value.toUpperCase())} /></Campo>
        <Campo label="Motorista do ticket"><Input required maxLength={80} value={peso.motorista} onChange={(e) => mudar("motorista", e.target.value)} /></Campo>
        <Campo label="Área prevista desta viagem (ha)"><Input required type="number" min="0.001" step="any" value={peso.area} onChange={(e) => mudar("area", e.target.value)} /></Campo>
        <Campo label="Tara · caminhão vazio (kg)"><Input required type="number" min="1" step="any" value={peso.tara} onChange={(e) => mudar("tara", e.target.value)} /></Campo>
        <Campo label="Bruto · caminhão carregado (kg)"><Input required type="number" min="1" step="any" value={peso.bruto} onChange={(e) => mudar("bruto", e.target.value)} /></Campo>
        <div className="flex items-end"><Button type="button" variant="outline" onClick={() => { const area = Math.min(restante, 6); setPeso({ lote: "DEMO-2026", fornecedor: "Fornecedor demonstração", placa: "VWX-7781", motorista: "Luís Ferreira", area: area > 0 ? String(area) : "", tara: "15000", bruto: area > 0 ? String(15000 + area * (os?.planejamentoCarga?.doseTHa ?? 0) * 1000) : "" }); setOrigem("demonstrativo"); }}>Preencher demonstração</Button></div>
        <div className="space-y-2 rounded-xl bg-secondary p-3 text-sm sm:col-span-2 lg:col-span-3">
          <p>{os ? `${produto(os.planejamentoCarga!.produtoId)?.nome} · ${fazenda(os.fazendaId)?.nome} · ${talhaoNome(os.fazendaId, os.talhaoId)}` : "Planeje uma OS antes de emitir o ticket."}</p>
          <p>Área ainda disponível para viagens: <b>{fmtCarga(restante)} ha</b>. Planejado nesta viagem: <b>{fmtCarga(esperado)} t</b>.</p>
          <p>Peso líquido = bruto − tara: <b>{liquido !== null ? `${fmtCarga(liquido)} t` : "—"}</b> · origem {origem === "manual" ? "digitada" : "demonstrativa"}</p>
          {desvio && <div className="flex items-center gap-2">Desvio da saída <EstouroBadge percentual={desvio.percentual} /></div>}
        </div>
        <Button type="submit" disabled={!os || os.status === "concluida" || restante <= 0}>Emitir ticket e registrar saída</Button>
      </form>
    </section>
    <section className="space-y-3"><h2 className="text-lg font-extrabold">Fechamento por OS</h2><div className="grid gap-4 xl:grid-cols-2">{resumos.map(({ os: o, r }) => <article key={o.id} className={box} data-testid={`resumo-${o.id}`}>
      <div className="flex items-center justify-between gap-2"><h3 className="font-bold">{o.codigo}</h3><StatusBadge status={o.status} /></div><p className="mt-1 text-xs text-muted-foreground">{produto(o.planejamentoCarga!.produtoId)?.nome} · {fazenda(o.fazendaId)?.nome} · {fmtCarga(o.planejamentoCarga!.areaHa)} ha × {fmtCarga(o.planejamentoCarga!.doseTHa)} t/ha</p>
      <dl className="mt-3 grid grid-cols-3 gap-2">{[["Planejado", r.planejadoT], ["Saído", r.saidoT], ["Aplicado estimado", r.aplicadoT]].map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="text-lg font-extrabold">{fmtCarga(Number(v))} t</dd></div>)}</dl>
      <p className="mt-3 text-xs text-muted-foreground">{r.cargas.length} viagens · {r.semChegada} sem chegada · {fmtCarga(r.areaAplicadaHa)} ha aplicados<br />Sobra na fazenda {fmtCarga(r.sobraT)} t · devolução ao estoque {fmtCarga(r.devolvidoT)} t</p>
      {r.desvio && <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">Aplicado × planejado da OS <EstouroBadge percentual={r.desvio.percentual} />{o.status !== "concluida" && <span className="text-muted-foreground">Parcial até o fechamento</span>}</div>}
      <div className="mt-3 flex flex-wrap items-center gap-3"><Button variant="outline" disabled={!r.pronto || o.status === "concluida"} onClick={() => { setErro(""); try { fecharOsCarga(o.id); toast.success("OS fechada com os volumes e desvios registrados."); } catch (e) { falhou(e); } }}>Fechar OS</Button><Link to="/ler-qr" className="text-sm font-semibold text-primary">Confirmar chegada / aplicação</Link></div>
      {!r.pronto && <p className="mt-2 text-xs text-muted-foreground">Fechamento liberado após todas as viagens aplicadas e área planejada coberta. Desvios continuam visíveis.</p>}
    </article>)}</div></section>
    <section className="space-y-3"><h2 className="text-lg font-extrabold">Tickets e viagens</h2>{cargas.map((i) => <article key={i.id} className={box} data-testid={`ticket-${i.qrCode}`}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3"><div className="min-w-0"><h3 className="break-words text-sm font-bold">{i.qrCode} · {produto(i.produtoId)?.nome}</h3><p className="mt-1 text-xs text-muted-foreground">{data.ordens.find((o) => o.id === i.osId)?.codigo} · {i.veiculo} · {fmtCarga(pesoLiquidoT(i.carga!.taraKg, i.carga!.brutoKg))} t líquidas</p></div><StatusBadge status={i.status} /></div>
      <div className="mt-3 flex flex-wrap items-center gap-3"><Button variant="outline" onClick={() => setAberto(aberto === i.qrCode ? "" : i.qrCode)}>{aberto === i.qrCode ? "Ocultar ticket" : "Ver ticket e imprimir"}</Button><Link to="/rastreabilidade" search={{ qr: i.qrCode }} className="text-sm font-semibold text-primary">Rastrear viagem</Link></div>
      {aberto === i.qrCode && <div className="mt-4"><CargaDetails insumo={i} ticket /></div>}
    </article>)}</section>
  </div>;
}
