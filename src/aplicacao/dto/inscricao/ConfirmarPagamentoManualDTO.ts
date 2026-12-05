export type ConfirmarPagamentoManualInputDTO = {
  pagamento_id: string;
};

export type ConfirmarPagamentoManualOutputDTO = {
  pagamento_id: string;
  pagamento_estado: string;
  inscricao_id: string;
  inscricao_estado: string;
}
