import { Router } from "express";
import { ParticipacaoSubsessaoControle } from "../controle/ParticipacaoSubsessaoControle";

export function createParticipacaoSubsessaoRoutes(
  controle: ParticipacaoSubsessaoControle,
): Router {
  const router = Router();
  router.post(
    "/eventos/:eventoId/subsessoes/:subsessaoId/inscricoes",
    (req, res) => controle.inscrever(req, res),
  );
  return router;
}
