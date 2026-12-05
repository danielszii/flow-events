import { Router } from "express";
import { CredenciamentoControle } from "../controle/CredenciamentoControle";

export function createCredenciamentoRoutes(controle: CredenciamentoControle): Router {
  const router = Router();
  router.get("/inscricoes/:id/qr-code", (req, res) => controle.qrCode(req, res));
  router.post("/credenciamento", (req, res) => controle.registrar(req, res));
  router.get("/inscricoes/:id/certificado", (req, res) => controle.certificado(req, res));
  return router;
}
