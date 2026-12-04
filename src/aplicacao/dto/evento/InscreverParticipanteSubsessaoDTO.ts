export type InscreverParticipanteSubsessaoInputDTO = {
  evento_id: string;
  subsessao_id: string;
  usuario_id: string;
}

export type InscreverParticipanteSubsessaoOutputDTO = {
  id: string;
  evento_id: string;
  subsessao_id: string;
  usuario_id: string;
  inscrito_em: string;
}
