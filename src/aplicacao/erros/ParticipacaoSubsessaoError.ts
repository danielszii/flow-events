export type ParticipacaoSubsessaoErroCodigo =
  | "USUARIO_NAO_ENCONTRADO"
  | "SUBSESSAO_NAO_ENCONTRADA"
  | "INSCRICAO_EVENTO_NAO_CONFIRMADA"
  | "JA_INSCRITO"
  | "CONFLITO_HORARIO";

export class ParticipacaoSubsessaoError extends Error {
  constructor(
    public readonly codigo: ParticipacaoSubsessaoErroCodigo,
    message: string,
  ) {
    super(message);
    this.name = "ParticipacaoSubsessaoError";
  }
}
