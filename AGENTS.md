<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Data stays simulated (seed.ts + store.tsx, localStorage); bump STORAGE_KEY when the data shape changes so old saved data is discarded.
- Maps use Leaflet with keyless Esri World Imagery tiles, loaded only in the browser via SatMap (lazy + ClientOnly); never import leaflet from route modules.
- GitHub Pages CI build (.github/workflows/deploy-pages.yml) is env-gated: GITHUB_PAGES=1 + VITE_BASE=/<repo>/ switches vite.config.ts to TanStack SPA mode (nitro disabled). Never set GITHUB_PAGES in Lovable builds — the sandbox wrapper pins cloudflare-module.
- Overage (estouro) is computed only by calcularEstouro/faixaEstouro in src/lib/insum/estouro.ts so every screen agrees.
- Farm PDF maps are drawn on a canvas from tiles (neutral background fallback) instead of screenshotting the DOM, so download never fails on CORS.
- Consumption monitoring (calda) logic lives in src/lib/insum/calda.ts (pure, tested); demo cycles in calda-seed.ts are static, not in the store, so the sensor/Solinftec feed can replace them later.
- Load tickets remain Insumo records with optional carga metadata and OS-level planning; pure validation and mass-balance rules live in cargas.ts, so QR tracking, reports and OS totals share the same simulated data. Weigh only at the company; never request arrival weights or claim live scale/Solinftec integration.
- Load applications keep quantidade as recommended mass for the applied area, quantidadeAplicada as estimated consumption, and original tara/bruto in carga; compute actual dispatched mass from those weights, avoiding double-counting planned OS totals across trips.
