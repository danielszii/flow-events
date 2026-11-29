import { Router } from "express";
import { PagamentoWebhookControle } from "../controle/PagamentoWebhookControle";

export function createPagamentoWebhookRoutes(
  pagamentoWebhookControle: PagamentoWebhookControle,
): Router {
  const router = Router();
  router.post(
    "/webhooks/pagamentos/simulado",
    (req, res) => pagamentoWebhookControle.processar(req, res),
  );
  return router;
}
