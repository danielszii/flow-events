import { Router } from "express";
import { EventoControle } from "../controle/EventoControle";
import { InscricaoControle } from "../controle/InscricaoControle";
import { LoteControle } from "../controle/LoteControle";
import { UsuarioControle } from "../controle/UsuarioControle";
import { PagamentoControle } from "../controle/PagamentoControle";
import { createEventoRoutes } from "./EventoRoutes";
import { createInscricaoRoutes } from "./InscricaoRoutes";
import { createLoteRoutes } from "./LoteRoutes";
import { createUsuarioRoutes } from "./UsuarioRoutes";
import { createPagamentoRoutes } from "./PagamentoRoutes";
import { CupomControle } from "../controle/CupomControle";
import { createCupomRoutes } from "./CupomRoutes";
import { SubsessaoControle } from "../controle/SubsessaoControle";
import { createSubsessaoRoutes } from "./SubsessaoRoutes";
import { ParticipacaoSubsessaoControle } from "../controle/ParticipacaoSubsessaoControle";
import { createParticipacaoSubsessaoRoutes } from "./ParticipacaoSubsessaoRoutes";
import { CredenciamentoControle } from "../controle/CredenciamentoControle";
import { createCredenciamentoRoutes } from "./CredenciamentoRoutes";

type RouteControllers = {
  credenciamentoControle: CredenciamentoControle;
  eventoControle: EventoControle;
  cupomControle: CupomControle;
  subsessaoControle: SubsessaoControle;
  participacaoSubsessaoControle: ParticipacaoSubsessaoControle;
  inscricaoControle: InscricaoControle;
  pagamentoControle: PagamentoControle;
  loteControle: LoteControle;
  usuarioControle: UsuarioControle;
};

export function createRoutes(controllers: RouteControllers): Router {
  const router = Router();

  router.use(createEventoRoutes(controllers.eventoControle));
  router.use(createCupomRoutes(controllers.cupomControle));
  router.use(createSubsessaoRoutes(controllers.subsessaoControle));
  router.use(createParticipacaoSubsessaoRoutes(
    controllers.participacaoSubsessaoControle,
  ));
  router.use(createInscricaoRoutes(controllers.inscricaoControle));
  router.use(createPagamentoRoutes(controllers.pagamentoControle));
  router.use(createCredenciamentoRoutes(controllers.credenciamentoControle));
  router.use(createLoteRoutes(controllers.loteControle));
  router.use(createUsuarioRoutes(controllers.usuarioControle));

  return router;
}
