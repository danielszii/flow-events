import { Router } from "express";
import { EventoControle } from "../controle/EventoControle";
import { InscricaoControle } from "../controle/InscricaoControle";
import { LoteControle } from "../controle/LoteControle";
import { UsuarioControle } from "../controle/UsuarioControle";
import { PagamentoWebhookControle } from "../controle/PagamentoWebhookControle";
import { PagamentoControle } from "../controle/PagamentoControle";
import { createEventoRoutes } from "./EventoRoutes";
import { createInscricaoRoutes } from "./InscricaoRoutes";
import { createLoteRoutes } from "./LoteRoutes";
import { createUsuarioRoutes } from "./UsuarioRoutes";
import { createPagamentoWebhookRoutes } from "./PagamentoWebhookRoutes";
import { createPagamentoRoutes } from "./PagamentoRoutes";

type RouteControllers = {
  eventoControle: EventoControle;
  inscricaoControle: InscricaoControle;
  pagamentoControle: PagamentoControle;
  loteControle: LoteControle;
  usuarioControle: UsuarioControle;
  pagamentoWebhookControle?: PagamentoWebhookControle;
};

export function createRoutes(controllers: RouteControllers): Router {
  const router = Router();

  router.use(createEventoRoutes(controllers.eventoControle));
  router.use(createInscricaoRoutes(controllers.inscricaoControle));
  router.use(createPagamentoRoutes(controllers.pagamentoControle));
  router.use(createLoteRoutes(controllers.loteControle));
  router.use(createUsuarioRoutes(controllers.usuarioControle));
  if (controllers.pagamentoWebhookControle) {
    router.use(createPagamentoWebhookRoutes(controllers.pagamentoWebhookControle));
  }

  return router;
}