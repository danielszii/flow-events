import { Request, Response } from "express";
import { z } from "zod";
import { CriarPagamentoError } from "../../../../aplicacao/erros/CriarPagamentoError";
import { InscricaoNaoEncontradaError } from "../../../../aplicacao/erros/InscricaoNaoEncontradaError";
import { PagamentoNaoEncontradoError } from "../../../../aplicacao/erros/PagamentoNaoEncontradoError";
import { CriarPagamento } from "../../../../aplicacao/usecase/inscricao/CriarPagamento";
import { ConsultarPagamentoStatus } from "../../../../aplicacao/usecase/inscricao/ConsultarPagamentoStatus";
import { PagamentoInvalidoError } from "../../../../dominio/erros/PagamentoInvalidoError";
import { InscricaoInvalidaError } from "../../../../dominio/erros/InscricaoInvalidaError";
import { ConfirmarPagamentoManual } from "../../../../aplicacao/usecase/inscricao/ConfirmarPagamentoManual";

const chaveIdempotenciaSchema = z.string().trim().min(1).max(255);

export class PagamentoControle {
  constructor(
    private readonly criarPagamento: CriarPagamento,
    private readonly consultarPagamentoStatus: ConsultarPagamentoStatus,
    private readonly confirmarPagamentoManual?: ConfirmarPagamentoManual,
  ) {}

  public async confirmarManual(req: Request, res: Response): Promise<void> {
    if (!this.confirmarPagamentoManual) {
      res.sendStatus(404);
      return;
    }
    const id = req.params.id;
    if (typeof id !== "string" || !id.trim()) {
      res.status(400).json({ error: "ID do pagamento inválido" });
      return;
    }
    try {
      const resultado = await this.confirmarPagamentoManual.execute({ pagamento_id: id.trim() });
      res.status(200).json({ data: resultado });
    } catch (error) {
      if (error instanceof PagamentoNaoEncontradoError || error instanceof InscricaoNaoEncontradaError) {
        res.status(404).json({ error: error.message });
        return;
      }
      if (error instanceof PagamentoInvalidoError || error instanceof InscricaoInvalidaError) {
        res.status(409).json({ error: error.message });
        return;
      }
      console.error(error);
      res.status(500).json({ error: "Internal server error" });
    }
  }

  public async criar(req: Request, res: Response): Promise<void> {
    const inscricaoId = req.params.id;
    if (typeof inscricaoId !== "string" || !inscricaoId.trim()) {
      res.status(400).json({ error: "ID da inscrição inválido" });
      return;
    }

    const chaveIdempotencia = chaveIdempotenciaSchema.safeParse(
      req.get("Idempotency-Key"),
    );
    if (!chaveIdempotencia.success) {
      res.status(400).json({
        error: "O cabeçalho Idempotency-Key é obrigatório e deve ter até 255 caracteres",
      });
      return;
    }

    try {
      const pagamento = await this.criarPagamento.execute({
        inscricao_id: inscricaoId,
        chave_idempotencia: chaveIdempotencia.data,
      });
      res.status(201).json({ data: pagamento });
    } catch (error) {
      if (error instanceof InscricaoNaoEncontradaError) {
        res.status(404).json({ error: error.message });
        return;
      }
      if (error instanceof CriarPagamentoError) {
        const status = error.codigo === "LOTE_NAO_ENCONTRADO" ? 404 : 409;
        res.status(status).json({ error: error.message, code: error.codigo });
        return;
      }
      if (error instanceof PagamentoInvalidoError) {
        res.status(409).json({ error: error.message });
        return;
      }

      console.error(error);
      res.status(500).json({ error: "Internal server error" });
    }
  }

  public async consultarStatus(req: Request, res: Response): Promise<void> {
    const pagamentoId = req.params.id;
    if (typeof pagamentoId !== "string" || !pagamentoId.trim()) {
      res.status(400).json({ error: "ID do pagamento inválido" });
      return;
    }

    try {
      const pagamento = await this.consultarPagamentoStatus.execute({
        pagamento_id: pagamentoId,
      });
      res.status(200).json({ data: pagamento });
    } catch (error) {
      if (error instanceof PagamentoNaoEncontradoError) {
        res.status(404).json({ error: error.message });
        return;
      }

      console.error(error);
      res.status(500).json({ error: "Internal server error" });
    }
  }
}
