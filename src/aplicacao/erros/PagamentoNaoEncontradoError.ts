export class PagamentoNaoEncontradoError extends Error {
  constructor(id: string) {
    super(`Pagamento com ID ${id} não encontrado`);
    this.name = "PagamentoNaoEncontradoError";
  }
}
