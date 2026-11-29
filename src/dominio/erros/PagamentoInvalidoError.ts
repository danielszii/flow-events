export class PagamentoInvalidoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PagamentoInvalidoError";
  }
}
