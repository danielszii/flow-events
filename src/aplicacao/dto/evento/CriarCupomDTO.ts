export type CriarCupomInputDTO = {
  evento_id: string;
  codigo: string;
  percentual_desconto: number;
  limite_usos: number;
  expira_em?: string;
  ativo?: boolean;
}

export type CriarCupomOutputDTO = {
  id: string;
  evento_id: string;
  codigo: string;
  percentual_desconto: number;
  limite_usos: number;
  expira_em: string | null;
  ativo: boolean;
}
