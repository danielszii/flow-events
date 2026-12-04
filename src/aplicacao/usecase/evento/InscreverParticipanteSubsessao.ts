import { ParticipacaoSubsessao } from "../../../dominio/entidades/ParticipacaoSubsessao";
import { ParticipacaoSubsessaoRepositorio } from "../../../dominio/repositorios/ParticipacaoSubsessaoRepositorio";
import { ParticipacaoSubsessaoError } from "../../erros/ParticipacaoSubsessaoError";
import {
  InscreverParticipanteSubsessaoInputDTO,
  InscreverParticipanteSubsessaoOutputDTO,
} from "../../dto/evento/InscreverParticipanteSubsessaoDTO";
import { UseCase } from "../UseCase";

export class InscreverParticipanteSubsessao implements UseCase<
  InscreverParticipanteSubsessaoInputDTO,
  InscreverParticipanteSubsessaoOutputDTO
> {
  constructor(
    private readonly participacaoRepositorio: ParticipacaoSubsessaoRepositorio,
    private readonly obterAgora: () => Date = () => new Date(),
  ) {}

  public async execute(
    input: InscreverParticipanteSubsessaoInputDTO,
  ): Promise<InscreverParticipanteSubsessaoOutputDTO> {
    const usuarioId = this.validarId(input.usuario_id, "ID do participante");
    const eventoId = this.validarId(input.evento_id, "ID do evento");
    const subsessaoId = this.validarId(input.subsessao_id, "ID da subsessão");
    const participacao = ParticipacaoSubsessao.create(
      usuarioId,
      eventoId,
      subsessaoId,
      this.obterAgora(),
    );

    const resultado = await this.participacaoRepositorio.inscreverAtomica(participacao);
    if (resultado !== "REGISTRADA") {
      const mensagens = {
        USUARIO_NAO_ENCONTRADO: `Participante com ID ${usuarioId} não encontrado`,
        SUBSESSAO_NAO_ENCONTRADA: `Subsessão com ID ${subsessaoId} não encontrada neste evento`,
        INSCRICAO_EVENTO_NAO_CONFIRMADA:
          "É necessário ter uma inscrição confirmada no evento para participar da subsessão",
        JA_INSCRITO: "Participante já está inscrito nesta subsessão",
        CONFLITO_HORARIO:
          "O participante já está inscrito em outra subsessão que ocorre neste horário",
      } satisfies Record<Exclude<typeof resultado, "REGISTRADA">, string>;
      throw new ParticipacaoSubsessaoError(resultado, mensagens[resultado]);
    }

    return {
      id: participacao.id,
      evento_id: participacao.evento_id,
      subsessao_id: participacao.subsessao_id,
      usuario_id: participacao.usuario_id,
      inscrito_em: participacao.inscrito_em,
    };
  }

  private validarId(id: string, rotulo: string): string {
    if (typeof id !== "string" || !id.trim()) {
      throw new Error(`${rotulo} é obrigatório`);
    }
    return id.trim();
  }
}
