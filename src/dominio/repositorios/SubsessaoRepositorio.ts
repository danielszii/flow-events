import { Subsessao } from "../entidades/Subsessao";

export interface SubsessaoRepositorio {
  buscarPorId(id: string): Promise<Subsessao | null>;
  listarPorEvento(evento_id: string): Promise<Subsessao[]>;
  salvar(subsessao: Subsessao): Promise<void>;
}
