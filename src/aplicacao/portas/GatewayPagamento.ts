export type CriarCobrancaInput = {
  referencia: string;
  valor_centavos: number;
  moeda: string;
  descricao: string;
  expira_em: string;
  chave_idempotencia: string;
};

export type CriarCobrancaOutput = {
  provedor: string;
  referencia_provedor: string;
  url_pagamento: string | null;
};

export interface GatewayPagamento {
  criarCobranca(input: CriarCobrancaInput): Promise<CriarCobrancaOutput>;
}
