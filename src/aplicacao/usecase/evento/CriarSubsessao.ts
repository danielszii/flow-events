import { EventoRepositorio } from "../../../dominio/repositorios/EventoRepositorio";
import { Subsessao } from "../../../dominio/entidades/Subsessao";
import { SubsessaoRepositorio } from "../../../dominio/repositorios/SubsessaoRepositorio";
import { EventoNaoEncontradoError } from "../../erros/EventoNaoEncontradoError";
import {
  CriarSubsessaoInputDTO,
  CriarSubsessaoOutputDTO,
} from "../../dto/evento/CriarSubsessaoDTO";
import { UseCase } from "../UseCase";

export class CriarSubsessao implements UseCase<CriarSubsessaoInputDTO, CriarSubsessaoOutputDTO> {
  constructor(
    private readonly eventoRepositorio: EventoRepositorio,
    private readonly subsessaoRepositorio: SubsessaoRepositorio,
  ) {}

  public async execute(input: CriarSubsessaoInputDTO): Promise<CriarSubsessaoOutputDTO> {
    if (typeof input.evento_id !== "string" || !input.evento_id.trim()) {
      throw new Error("ID do evento é obrigatório");
    }

    const eventoId = input.evento_id.trim();
    const evento = await this.eventoRepositorio.buscarPorId(eventoId);
    if (!evento) {
      throw new EventoNaoEncontradoError(eventoId);
    }

    const subsessao = Subsessao.create(
      eventoId,
      input.titulo,
      input.descricao,
      input.tipo,
      input.data_hora_inicio,
      input.data_hora_fim,
      evento.data_hora_inicio,
      evento.data_hora_fim,
    );
    await this.subsessaoRepositorio.salvar(subsessao);

    return this.apresentar(subsessao);
  }

  private apresentar(subsessao: Subsessao): CriarSubsessaoOutputDTO {
    return {
      id: subsessao.id,
      evento_id: subsessao.evento_id,
      titulo: subsessao.titulo,
      descricao: subsessao.descricao,
      tipo: subsessao.tipo,
      data_hora_inicio: subsessao.data_hora_inicio,
      data_hora_fim: subsessao.data_hora_fim,
      criado_em: subsessao.criado_em,
    };
  }
}
