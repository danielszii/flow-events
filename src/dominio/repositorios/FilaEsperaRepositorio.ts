import { FilaEspera } from "../entidades/FilaEspera";
import { Inscricao, PrecoInscricao } from "../entidades/Inscricao";

export type ReservaAtomicaInput = {
  usuario_id: string;
  evento_id: string;
  lote_id: string;
  cpf: string;
  quantidade_total: number;
  limite_ingressos_cpf: number;
  reservado_em: Date;
  preco?: PrecoInscricao;
};

export type ReservaAtomicaResultado =
  | { tipo: "RESERVA"; inscricao: Inscricao }
  | { tipo: "FILA_ESPERA"; entrada: FilaEspera }
  | { tipo: "JA_NA_FILA" }
  | { tipo: "LIMITE_CPF_EXCEDIDO" }
  | { tipo: "CUPOM_INVALIDO" }
  | { tipo: "CUPOM_SEM_USOS" };

export type PromocaoAtomicaInput = {
  entrada_id: string;
  usuario_id: string;
  evento_id: string;
  lote_id: string;
  cpf: string;
  quantidade_total: number;
  limite_ingressos_cpf: number;
  reservado_em: Date;
};

export type PromocaoAtomicaResultado = Inscricao | null;

export interface FilaEsperaRepositorio {
  buscarPorUsuarioELote(usuario_id: string, lote_id: string): Promise<FilaEspera | null>;
  listarPorLoteEmOrdemDeEntrada(lote_id: string): Promise<FilaEspera[]>;
  salvar(entrada: FilaEspera): Promise<void>;
  remover(id: string): Promise<void>;
  reservarAtomica(input: ReservaAtomicaInput): Promise<ReservaAtomicaResultado>;
  promoverAtomica(input: PromocaoAtomicaInput): Promise<PromocaoAtomicaResultado>;
}
