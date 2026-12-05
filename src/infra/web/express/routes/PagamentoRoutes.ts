import { Router } from "express";
import { PagamentoControle } from "../controle/PagamentoControle";

export function createPagamentoRoutes(pagamentoControle: PagamentoControle): Router {
  const router = Router();
  router.get(
    "/pagamentos/:id",
    (req, res) => pagamentoControle.consultarStatus(req, res),
  );
  router.post(
    "/pagamentos/:id/simular-confirmacao",
    (req, res) => pagamentoControle.confirmarManual(req, res),
  );
  return router;
}
