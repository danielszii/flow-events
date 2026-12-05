import { Inscricao } from "../../../dominio/entidades/Inscricao";

export type PromoverFilaEsperaInputDTO = {
  lote_id: string;
};

export type PromoverFilaEsperaOutputDTO = Inscricao | null;
