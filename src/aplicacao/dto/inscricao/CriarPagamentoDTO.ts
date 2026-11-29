export type CriarPagamentoInputDTO = {
  inscricao_id: string;
  chave_idempotencia: string;
};

export type CriarPagamentoOutputDTO = {
  id: string;
  estado: string;
  valor_centavos: number;
  moeda: string;
  referencia_provedor: string | null;
  url_pagamento: string | null;
  expira_em: string;
};
