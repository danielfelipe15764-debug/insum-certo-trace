import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Printer, Truck } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/lib/insum/store";
import type { Insumo } from "@/lib/insum/types";
import { pesoLiquidoT } from "@/lib/insum/cargas";
import { calcularEstouro, fmtEstouro } from "@/lib/insum/estouro";
import { EstouroBadge } from "./EstouroBadge";
import { Button } from "@/components/ui/button";

export const fmtCarga = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

export function CargaDetails({ insumo, ticket = false }: { insumo: Insumo; ticket?: boolean }) {
  const { produto, fazenda, ordem, talhaoNome } = useApp();
  const [qr, setQr] = useState("");
  useEffect(() => {
    let ativo = true;
    if (ticket) QRCode.toDataURL(insumo.qrCode, { width: 320, margin: 2 }).then((url) => { if (ativo) setQr(url); }).catch(() => toast.error("Não foi possível gerar a imagem do QR."));
    return () => { ativo = false; };
  }, [insumo.qrCode, ticket]);
  const c = insumo.carga;
  if (!c) return null;
  const os = ordem(insumo.osId);
  const liquido = pesoLiquidoT(c.taraKg, c.brutoKg);
  const planejado = c.areaPlanejadaHa * (os?.planejamentoCarga?.doseTHa ?? 0);
  const desvio = calcularEstouro({ quantidade: planejado, quantidadeAplicada: liquido });
  const campos = [
    ["Produto", produto(insumo.produtoId)?.nome ?? ""], ["Lote", insumo.lote], ["Fornecedor", c.fornecedor],
    ["OS", os?.codigo ?? ""], ["Destino", `${fazenda(insumo.fazendaId)?.nome} · ${talhaoNome(insumo.fazendaId, insumo.talhaoId)}`],
    ["Placa", insumo.veiculo ?? ""], ["Motorista", insumo.motorista ?? ""],
    ["Tara", `${fmtCarga(c.taraKg)} kg`], ["Bruto", `${fmtCarga(c.brutoKg)} kg`], ["Líquido de saída", `${fmtCarga(liquido)} t`],
    ["Planejado nesta viagem", `${fmtCarga(planejado)} t · ${fmtCarga(c.areaPlanejadaHa)} ha`],
    ["Dose recomendada", `${fmtCarga(os?.planejamentoCarga?.doseTHa ?? 0)} t/ha`],
    ["Origem dos pesos", c.origemPeso === "manual" ? "Digitados na empresa" : "Demonstrativos"],
  ];
  function imprimir() {
    if (!qr) return;
    const w = window.open("", "_blank", "width=800,height=900");
    if (!w) { toast.error("Permita pop-ups para imprimir o ticket."); return; }
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Ticket ${esc(insumo.qrCode)}</title><style>body{font:14px Arial;color:#14281d;margin:28px}h1{color:#1d5c3a}header{display:flex;justify-content:space-between;align-items:center}img{width:180px;height:180px}table{width:100%;border-collapse:collapse}td,th{padding:8px;border-bottom:1px solid #ddd;text-align:left}p{line-height:1.6}@media print{button{display:none}}</style></head><body><header><div><h1>Insumo Certo</h1><h2>Ticket de insumo de aplicação</h2><b>${esc(insumo.qrCode)}</b></div><img src="${qr}" alt="QR Code do ticket"></header><table>${campos.map(([k, v]) => `<tr><th>${esc(k ?? "")}</th><td>${esc(v ?? "")}</td></tr>`).join("")}</table><p>Desvio de saída: ${desvio ? fmtEstouro(desvio.percentual) : "—"}<br>Dupla pesagem somente na empresa. Na fazenda: recebimento por leitura do QR, sem balança.<br>Dados simulados. Balança e Solinftec não conectados.</p><button onclick="window.print()">Imprimir ticket</button><script>window.onload=()=>window.print()</script></body></html>`);
    w.document.close();
  }
  return (
    <section className="space-y-3 rounded-xl border border-border bg-secondary/40 p-4">
      <h3 className="flex items-center gap-2 text-sm font-bold"><Truck className="h-4 w-4 text-primary" /> Ticket de insumo de aplicação</h3>
      <div className={ticket ? "grid gap-4 sm:grid-cols-[minmax(0,1fr)_180px]" : ""}>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          {campos.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-xs text-muted-foreground">{k}</dt><dd className="break-words font-semibold">{v}</dd></div>)}
        </dl>
        {ticket && <div className="space-y-2 text-center">{qr ? <img src={qr} width={180} height={180} alt={`QR Code do ticket ${insumo.qrCode}`} className="mx-auto rounded-xl" /> : <div className="h-[180px]" />}<p className="break-all text-xs font-bold">{insumo.qrCode}</p><Button onClick={imprimir} disabled={!qr}><Printer className="h-4 w-4" /> Imprimir ticket</Button></div>}
      </div>
      {desvio && <div className="flex flex-wrap items-center gap-2 text-sm"><span>Desvio na saída</span><EstouroBadge percentual={desvio.percentual} /></div>}
      {c.areaAplicadaHa !== undefined && <div className="rounded-xl bg-card p-3 text-sm" data-testid="consumo-carga">Consumo estimado: <b>{fmtCarga(insumo.quantidadeAplicada ?? 0)} t</b> em <b>{fmtCarga(c.areaAplicadaHa)} ha</b> · dose real <b>{fmtCarga((insumo.quantidadeAplicada ?? 0) / c.areaAplicadaHa)} t/ha</b>.<br />Sobra ainda na fazenda: {fmtCarga(c.sobraT ?? 0)} t · devolução ao estoque: {fmtCarga(c.devolucaoT ?? 0)} t.</div>}
      <p className="text-xs text-muted-foreground">Pesagem somente na empresa. Chegada por QR, sem balança na fazenda. Aplicado estimado por balanço de massa, não medido por sensor.</p>
    </section>
  );
}