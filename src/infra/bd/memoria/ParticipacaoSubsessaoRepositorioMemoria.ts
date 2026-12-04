import { EstadoInscricao } from "../../../dominio/entidades/Inscricao";
import { ParticipacaoSubsessao } from "../../../dominio/entidades/ParticipacaoSubsessao";
import {
  InscricaoSubsessaoResultado,
  ParticipacaoSubsessaoRepositorio,
} from "../../../dominio/repositorios/ParticipacaoSubsessaoRepositorio";
import { InscricaoRepositorio } from "../../../dominio/repositorios/InscricaoRepositorio";
import { SubsessaoRepositorio } from "../../../dominio/repositorios/SubsessaoRepositorio";
import { UsuarioRepositorio } from "../../../dominio/repositorios/UsuarioRepositorio";

export class ParticipacaoSubsessaoRepositorioMemoria implements ParticipacaoSubsessaoRepositorio {
  private readonly participacoes = new Map<string, ParticipacaoSubsessao>();
  private readonly locks = new Map<string, Promise<void>>();

  constructor(
    private readonly usuarioRepositorio: UsuarioRepositorio,
    private readonly inscricaoRepositorio: InscricaoRepositorio,
    private readonly subsessaoRepositorio: SubsessaoRepositorio,
  ) {}

  public async inscreverAtomica(
    participacao: ParticipacaoSubsessao,
  ): Promise<InscricaoSubsessaoResultado> {
    return this.serializarPorUsuario(participacao.usuario_id, async () => {
      const usuario = await this.usuarioRepositorio.buscarPorId(participacao.usuario_id);
      if (!usuario) {
        return "USUARIO_NAO_ENCONTRADO";
      }

      const subsessao = await this.subsessaoRepositorio.buscarPorId(participacao.subsessao_id);
      if (!subsessao || subsessao.evento_id !== participacao.evento_id) {
        return "SUBSESSAO_NAO_ENCONTRADA";
      }

      const inscricoes = await this.inscricaoRepositorio.listarPorUsuario(participacao.usuario_id);
      if (!inscricoes.some((inscricao) => (
        inscricao.evento_id === participacao.evento_id
        && inscricao.estado === EstadoInscricao.CONFIRMADA
      ))) {
        return "INSCRICAO_EVENTO_NAO_CONFIRMADA";
      }

      const doUsuario = await this.listarPorUsuario(participacao.usuario_id);
      if (doUsuario.some((existente) => existente.subsessao_id === participacao.subsessao_id)) {
        return "JA_INSCRITO";
      }

      for (const existente of doUsuario) {
        const outraSubsessao = await this.subsessaoRepositorio.buscarPorId(existente.subsessao_id);
        if (
          outraSubsessao
          && Date.parse(outraSubsessao.data_hora_inicio) < Date.parse(subsessao.data_hora_fim)
          && Date.parse(outraSubsessao.data_hora_fim) > Date.parse(subsessao.data_hora_inicio)
        ) {
          return "CONFLITO_HORARIO";
        }
      }

      this.participacoes.set(participacao.id, participacao);
      return "REGISTRADA";
    });
  }

  public async listarPorUsuario(usuario_id: string): Promise<ParticipacaoSubsessao[]> {
    return [...this.participacoes.values()]
      .filter((participacao) => participacao.usuario_id === usuario_id)
      .map((participacao) => ParticipacaoSubsessao.fromPersistence(participacao.toPersistence()));
  }

  private async serializarPorUsuario<T>(
    usuario_id: string,
    executar: () => Promise<T>,
  ): Promise<T> {
    const anterior = this.locks.get(usuario_id) ?? Promise.resolve();
    let liberar: () => void = () => {};
    const atual = new Promise<void>((resolve) => {
      liberar = resolve;
    });
    this.locks.set(usuario_id, atual);
    await anterior;

    try {
      return await executar();
    } finally {
      liberar();
      if (this.locks.get(usuario_id) === atual) {
        this.locks.delete(usuario_id);
      }
    }
  }
}
