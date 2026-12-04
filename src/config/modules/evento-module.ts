import { CreateEvento } from "../../aplicacao/usecase/evento/CreateEvento";
import { ListEvento } from "../../aplicacao/usecase/evento/ListEvento";
import { DeleteEvento } from "../../aplicacao/usecase/evento/DeleteEvento";
import { GetEvento } from "../../aplicacao/usecase/evento/GetEvento";
import { UpdateEvento } from "../../aplicacao/usecase/evento/UpdateEvento";
import { PublicarEvento } from "../../aplicacao/usecase/evento/PublicarEvento";
import { EventoRepositorioPostgres } from "../../infra/bd/postgres/EventoRepositorioPostgres";
import { EventoControle } from "../../infra/web/express/controle/EventoControle";
import { CriarCupom } from "../../aplicacao/usecase/evento/CriarCupom";
import { CupomRepositorioPostgres } from "../../infra/bd/postgres/CupomRepositorioPostgres";
import { CupomControle } from "../../infra/web/express/controle/CupomControle";
import { SubsessaoRepositorioPostgres } from "../../infra/bd/postgres/SubsessaoRepositorioPostgres";
import { CriarSubsessao } from "../../aplicacao/usecase/evento/CriarSubsessao";
import { SubsessaoControle } from "../../infra/web/express/controle/SubsessaoControle";
import { ParticipacaoSubsessaoRepositorioPostgres } from "../../infra/bd/postgres/ParticipacaoSubsessaoRepositorioPostgres";
import { InscreverParticipanteSubsessao } from "../../aplicacao/usecase/evento/InscreverParticipanteSubsessao";
import { ParticipacaoSubsessaoControle } from "../../infra/web/express/controle/ParticipacaoSubsessaoControle";

const eventoRepositorio = new EventoRepositorioPostgres();
const cupomRepositorio = new CupomRepositorioPostgres();
const subsessaoRepositorio = new SubsessaoRepositorioPostgres();
const participacaoSubsessaoRepositorio = new ParticipacaoSubsessaoRepositorioPostgres();

const createEvento = new CreateEvento(eventoRepositorio);
const listEvento = new ListEvento(eventoRepositorio);
const deleteEvento = new DeleteEvento(eventoRepositorio);
const getEvento = new GetEvento(eventoRepositorio, subsessaoRepositorio);
const updateEvento = new UpdateEvento(eventoRepositorio, subsessaoRepositorio);
const publicarEvento = new PublicarEvento(eventoRepositorio);
const criarCupom = new CriarCupom(eventoRepositorio, cupomRepositorio);
const criarSubsessao = new CriarSubsessao(eventoRepositorio, subsessaoRepositorio);
const inscreverParticipanteSubsessao = new InscreverParticipanteSubsessao(
  participacaoSubsessaoRepositorio,
);

export const eventoControle = new EventoControle(
  createEvento,
  listEvento,
  deleteEvento,
  getEvento,
  updateEvento,
  publicarEvento,
);
export const cupomControle = new CupomControle(criarCupom);
export const subsessaoControle = new SubsessaoControle(criarSubsessao);
export const participacaoSubsessaoControle = new ParticipacaoSubsessaoControle(
  inscreverParticipanteSubsessao,
);
