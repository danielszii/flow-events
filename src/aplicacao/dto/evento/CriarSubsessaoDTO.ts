import { TipoSubsessao } from "../../../dominio/entidades/Subsessao";

export type CriarSubsessaoInputDTO = {
  evento_id: string;
  titulo: string;
  descricao: string;
  tipo: TipoSubsessao;
  data_hora_inicio: string;
  data_hora_fim: string;
}

export type SubsessaoDTO = {
  id: string;
  evento_id: string;
  titulo: string;
  descricao: string;
  tipo: TipoSubsessao;
  data_hora_inicio: string;
  data_hora_fim: string;
  criado_em: string;
}

export type CriarSubsessaoOutputDTO = SubsessaoDTO;
