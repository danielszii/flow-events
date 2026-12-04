export type CriarCupomInputDTO = {
  evento_id: string;
  codigo: string;
  percentual_desconto: number;
  limite_usos: number;
}

export type CriarCupomOutputDTO = {
  id: string;
  evento_id: string;
  codigo: string;
  percentual_desconto: number;
  limite_usos: number;
}
