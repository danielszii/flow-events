import { Router } from "express";
import { CupomControle } from "../controle/CupomControle";

export function createCupomRoutes(cupomControle: CupomControle): Router {
  const router = Router();
  router.post(
    "/eventos/:eventoId/cupons",
    (req, res) => cupomControle.criar(req, res),
  );
  return router;
}
