export type Perfil = "administrador" | "almoxarifado" | "motorista" | "operador" | "gestor";

export type StatusInsumo = "pendente" | "em_transporte" | "entregue" | "aplicado";

export type EtapaTipo = "cadastro" | "saida" | "chegada" | "aplicacao";

export interface Talhao {
  id: string;
  nome: string;
  areaHa: number;
  /** Polígono do talhão: lista de [lat, lng] */
  poligono: [number, number][];
}

export interface Fazenda {
  id: string;
  nome: string;
  municipio: string;
  sede: { lat: number; lng: number };
  talhoes: Talhao[];
}

export interface Produto {
  id: string;
  nome: string;
  categoria: string;
  unidade: string;
  codigo?: string;
}

export interface OrdemServico {
  id: string;
  codigo: string;
  descricao: string;
  fazendaId: string;
  talhaoId: string;
  dataProgramada: string;
  responsavel: string;
  status: "aberta" | "em_andamento" | "concluida";
  planejamentoCarga?: { produtoId: string; areaHa: number; doseTHa: number };
}

export interface Carga {
  fornecedor: string;
  taraKg: number;
  brutoKg: number;
  areaPlanejadaHa: number;
  origemPeso: "manual" | "demonstrativo";
  areaAplicadaHa?: number;
  sobraT?: number;
  devolucaoT?: number;
  origemArea?: "informada" | "demonstrativa";
}

export interface Insumo {
  id: string;
  qrCode: string;
  produtoId: string;
  lote: string;
  quantidade: number;
  unidade?: string;
  notaFiscal: string;
  /** Data de vencimento (YYYY-MM-DD) */
  vencimento: string;
  quantidadeAplicada?: number;
  osId: string;
  fazendaId: string;
  talhaoId: string;
  status: StatusInsumo;
  veiculo?: string;
  motorista?: string;
  carga?: Carga;
}

export interface Evento {
  id: string;
  insumoId: string;
  tipo: EtapaTipo;
  dataHora: string;
  responsavel: string;
  perfil: Perfil;
  local: string;
  detalhe: string;
  lat: number;
  lng: number;
  localizacaoSimulada?: boolean;
}

export type DivergenciaTipo =
  | "fazenda_divergente"
  | "quantidade_divergente"
  | "nao_aplicado"
  | "qr_duplicado"
  | "os_divergente";

export interface Divergencia {
  id: string;
  insumoId: string;
  tipo: DivergenciaTipo;
  descricao: string;
  severidade: "alta" | "media" | "baixa";
  dataHora: string;
  resolvida: boolean;
}

export interface Usuario {
  id: string;
  nome: string;
  email: string;
  perfil: Perfil;
  ativo: boolean;
}

export interface ConfigEstouro {
  /** Até este % (absoluto) = dentro do padrão */
  limiteAtencao: number;
  /** Acima deste % (absoluto) = crítico */
  limiteCritico: number;
}

export interface AppData {
  config: ConfigEstouro;
  fazendas: Fazenda[];
  produtos: Produto[];
  ordens: OrdemServico[];
  insumos: Insumo[];
  eventos: Evento[];
  divergencias: Divergencia[];
  usuarios: Usuario[];
}
