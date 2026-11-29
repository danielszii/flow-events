export type StatusNotificacaoPagamento = "APROVADO" | "RECUSADO";

export type NotificacaoPagamento = {
  referencia_provedor: string;
  status: StatusNotificacaoPagamento;
  ocorrido_em: string;
};

export interface VerificadorWebhookPagamento {
  verificarAssinatura(conteudo: string, assinatura: string | undefined): boolean;
}
