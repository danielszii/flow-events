import { ParticipacaoSubsessao } from "../entidades/ParticipacaoSubsessao";

export type InscricaoSubsessaoResultado =
  | "REGISTRADA"
  | "USUARIO_NAO_ENCONTRADO"
  | "SUBSESSAO_NAO_ENCONTRADA"
  | "INSCRICAO_EVENTO_NAO_CONFIRMADA"
  | "JA_INSCRITO"
  | "CONFLITO_HORARIO";

export interface ParticipacaoSubsessaoRepositorio {
  inscreverAtomica(
    participacao: ParticipacaoSubsessao,
  ): Promise<InscricaoSubsessaoResultado>;
  listarPorUsuario(usuario_id: string): Promise<ParticipacaoSubsessao[]>;
}
