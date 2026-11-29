import { StatusNotificacaoPagamento } from "../../portas/VerificadorWebhookPagamento";

export type ProcessarNotificacaoPagamentoInputDTO = {
  referencia_provedor: string;
  status: StatusNotificacaoPagamento;
  ocorrido_em: string;
};

export type ProcessarNotificacaoPagamentoOutputDTO = {
  pagamento_id: string;
  pagamento_estado: string;
  inscricao_id: string;
  inscricao_estado: string;
}
