import { Router } from "express";
import { SubsessaoControle } from "../controle/SubsessaoControle";

export function createSubsessaoRoutes(subsessaoControle: SubsessaoControle): Router {
  const router = Router();
  router.post(
    "/eventos/:eventoId/subsessoes",
    (req, res) => subsessaoControle.criar(req, res),
  );
  return router;
}
