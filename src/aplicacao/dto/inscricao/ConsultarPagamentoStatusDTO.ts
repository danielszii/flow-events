import { EstadoPagamento } from "../../../dominio/entidades/Pagamento";

export type ConsultarPagamentoStatusInputDTO = {
  pagamento_id: string;
};

export type ConsultarPagamentoStatusOutputDTO = {
  pagamento_id: string;
  inscricao_id: string;
  estado: EstadoPagamento;
  valor_centavos: number;
  moeda: string;
  referencia_provedor: string | null;
  processado_em: string | null;
};
