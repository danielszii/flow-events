export type CriarPagamentoInputDTO = {
  inscricao_id: string;
  chave_idempotencia: string;
};

export type CriarPagamentoOutputDTO = {
  id: string;
  estado: string;
  valor_centavos: number;
  moeda: string;
  expira_em: string;
};
