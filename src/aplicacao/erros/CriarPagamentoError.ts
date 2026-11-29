export type CriarPagamentoErrorCodigo =
  | "INSCRICAO_NAO_PENDENTE"
  | "RESERVA_EXPIRADA"
  | "LOTE_NAO_ENCONTRADO"
  | "CHAVE_IDEMPOTENCIA_EM_USO";

export class CriarPagamentoError extends Error {
  constructor(
    public readonly codigo: CriarPagamentoErrorCodigo,
    message: string,
  ) {
    super(message);
    this.name = "CriarPagamentoError";
  }
}
