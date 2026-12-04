import { InscricaoEstadoAlteradoError } from "../../../dominio/erros/InscricaoEstadoAlteradoError";
import { Inscricao } from "../../../dominio/entidades/Inscricao";
import { EstadoInscricao } from "../../../dominio/entidades/Inscricao";
import { InscricaoRepositorio } from "../../../dominio/repositorios/InscricaoRepositorio";
import { UsuarioRepositorio } from "../../../dominio/repositorios/UsuarioRepositorio";
import { Usuario } from "../../../dominio/entidades/Usuario";
import { CupomRepositorio } from "../../../dominio/repositorios/CupomRepositorio";

export class InscricaoRepositorioMemoria implements InscricaoRepositorio {
  private readonly inscricoes = new Map<string, Inscricao>();

  constructor(
    private readonly usuarioRepositorio: UsuarioRepositorio,
    private readonly cupomRepositorio?: CupomRepositorio,
  ) {}

  public async buscarPorId(id: string): Promise<Inscricao | null> {
    const inscricao = this.inscricoes.get(id);
    return inscricao ? Inscricao.fromPersistence(inscricao.toPersistence()) : null;
  }

  public async listarPorUsuario(usuario_id: string): Promise<Inscricao[]> {
    return [...this.inscricoes.values()]
      .filter((inscricao) => inscricao.usuario_id === usuario_id);
  }

  public async listarPorCpfEEvento(cpf: string, evento_id: string): Promise<Inscricao[]> {
    const usuarios = await this.usuarioRepositorio.listar();
    const cpfNormalizado = Usuario.normalizarCpf(cpf);
    const usuarioIds = new Set(
      usuarios.filter((usuario) => Usuario.normalizarCpf(usuario.cpf) === cpfNormalizado).map((usuario) => usuario.id),
    );

    return [...this.inscricoes.values()].filter((inscricao) => (
      inscricao.evento_id === evento_id && usuarioIds.has(inscricao.usuario_id)
    ));
  }

  public async listarPorLote(lote_id: string): Promise<Inscricao[]> {
    return [...this.inscricoes.values()]
      .filter((inscricao) => inscricao.lote_id === lote_id);
  }

  public async listarPendentesExpiradas(ate: Date): Promise<Inscricao[]> {
    if (Number.isNaN(ate.getTime())) {
      throw new Error("Data limite para expiração inválida");
    }

    return [...this.inscricoes.values()].filter((inscricao) => (
      inscricao.estado === EstadoInscricao.PENDENTE
      && new Date(inscricao.expira_em).getTime() <= ate.getTime()
    )).map((inscricao) => Inscricao.fromPersistence(inscricao.toPersistence()));
  }

  public async salvar(inscricao: Inscricao): Promise<void> {
    if (this.inscricoes.has(inscricao.id)) {
      throw new Error(`Inscrição com ID ${inscricao.id} já existe`);
    }

    this.inscricoes.set(inscricao.id, inscricao);
  }

  public async atualizar(inscricao: Inscricao, estadoAnterior?: EstadoInscricao): Promise<void> {
    const atual = this.inscricoes.get(inscricao.id);
    if (estadoAnterior !== undefined && atual?.estado !== estadoAnterior) {
      throw new InscricaoEstadoAlteradoError();
    }
    if (!atual) {
      throw new Error(`Inscrição com ID ${inscricao.id} não encontrada`);
    }

    if (
      atual.cupom_id
      && estadoAnterior === EstadoInscricao.PENDENTE
      && (
        inscricao.estado === EstadoInscricao.CONFIRMADA
        || inscricao.estado === EstadoInscricao.CANCELADA
        || inscricao.estado === EstadoInscricao.EXPIRADA
      )
    ) {
      if (!this.cupomRepositorio) {
        throw new Error("Repositório de cupons é obrigatório para alterar o uso do cupom");
      }
      if (inscricao.estado === EstadoInscricao.CONFIRMADA) {
        await this.cupomRepositorio.confirmarUso(inscricao.id);
      } else {
        await this.cupomRepositorio.liberarUso("INSCRICAO", inscricao.id);
      }
    }

    this.inscricoes.set(inscricao.id, inscricao);
  }
}
