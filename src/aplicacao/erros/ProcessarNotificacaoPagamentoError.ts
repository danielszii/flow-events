export type ProcessarNotificacaoPagamentoErrorCodigo =
  | "PAGAMENTO_NAO_ENCONTRADO"
  | "INSCRICAO_NAO_ENCONTRADA"
  | "NOTIFICACAO_CONFLITANTE";

export class ProcessarNotificacaoPagamentoError extends Error {
  constructor(
    public readonly codigo: ProcessarNotificacaoPagamentoErrorCodigo,
    message: string,
  ) {
    super(message);
    this.name = "ProcessarNotificacaoPagamentoError";
  }
}
