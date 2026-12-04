export type ReservarInscricaoInputDTO = {
  usuario_id: string;
  evento_id: string;
  lote_id: string;
  cupom_codigo?: string;
}

export type ReservarInscricaoOutputDTO =
  | {
    tipo: "RESERVA";
    id: string;
    estado: string;
    expira_em: string;
    valor_original_centavos: number;
    valor_desconto_centavos: number;
    valor_final_centavos: number;
  }
  | {
    tipo: "FILA_ESPERA";
    id: string;
    estado: "AGUARDANDO";
    criado_em: string;
    valor_original_centavos: number;
    valor_desconto_centavos: number;
    valor_final_centavos: number;
  };
