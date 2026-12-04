import { Subsessao, SubsessaoProps } from "../../../dominio/entidades/Subsessao";
import { SubsessaoRepositorio } from "../../../dominio/repositorios/SubsessaoRepositorio";

export class SubsessaoRepositorioMemoria implements SubsessaoRepositorio {
  private readonly subsessoes = new Map<string, SubsessaoProps>();

  public async buscarPorId(id: string): Promise<Subsessao | null> {
    const subsessao = this.subsessoes.get(id);
    return subsessao ? Subsessao.fromPersistence({ ...subsessao }) : null;
  }

  public async listarPorEvento(evento_id: string): Promise<Subsessao[]> {
    return [...this.subsessoes.values()]
      .filter((subsessao) => subsessao.evento_id === evento_id)
      .sort((a, b) => (
        Date.parse(a.data_hora_inicio) - Date.parse(b.data_hora_inicio)
        || a.id.localeCompare(b.id)
      ))
      .map((subsessao) => Subsessao.fromPersistence({ ...subsessao }));
  }

  public async salvar(subsessao: Subsessao): Promise<void> {
    if (this.subsessoes.has(subsessao.id)) {
      throw new Error(`Subsessão com ID ${subsessao.id} já existe`);
    }

    this.subsessoes.set(subsessao.id, subsessao.toPersistence());
  }
}
