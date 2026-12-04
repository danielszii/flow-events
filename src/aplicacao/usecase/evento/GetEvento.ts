import { EventoRepositorio } from "../../../dominio/repositorios/EventoRepositorio";
import { GetEventoInputDTO, GetEventoOutputDTO } from "../../dto/evento/GetEventoDTO";
import { UseCase } from "../UseCase";
import { SubsessaoRepositorio } from "../../../dominio/repositorios/SubsessaoRepositorio";

export class GetEvento implements UseCase<GetEventoInputDTO, GetEventoOutputDTO> {
  constructor(
    private readonly eventoRepositorio: EventoRepositorio,
    private readonly subsessaoRepositorio: SubsessaoRepositorio,
  ) { }

  public async execute(inputDto: GetEventoInputDTO): Promise<GetEventoOutputDTO> {

    const evento = await this.eventoRepositorio.buscarPorId(inputDto.id);

    if (!evento) {
      return null;
    }

    const subsessoes = await this.subsessaoRepositorio.listarPorEvento(evento.id);

    return {
      id: evento.id,
      titulo: evento.titulo,
      descricao: evento.descricao,
      data_hora_inicio: evento.data_hora_inicio,
      data_hora_fim: evento.data_hora_fim,
      limite_ingressos_cpf: evento.limite_ingressos_cpf,
      estado: evento.estado,
      criado_em: evento.criado_em,
      sub_sessoes: subsessoes.map((subsessao) => ({
        id: subsessao.id,
        evento_id: subsessao.evento_id,
        titulo: subsessao.titulo,
        descricao: subsessao.descricao,
        tipo: subsessao.tipo,
        data_hora_inicio: subsessao.data_hora_inicio,
        data_hora_fim: subsessao.data_hora_fim,
        criado_em: subsessao.criado_em,
      })),
    };
  }
}