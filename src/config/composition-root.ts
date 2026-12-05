import {
  cupomControle,
  eventoControle,
  participacaoSubsessaoControle,
  subsessaoControle,
} from "./modules/evento-module";
import {
  credenciamentoControle,
  inscricaoControle,
  pagamentoControle,
} from "./modules/inscricao-module";
import { loteControle } from "./modules/lote-module";
import { usuarioControle } from "./modules/usuario-module";

export const controllers = {
  credenciamentoControle,
  eventoControle,
  cupomControle,
  subsessaoControle,
  participacaoSubsessaoControle,
  inscricaoControle,
  pagamentoControle,
  loteControle,
  usuarioControle,
};
