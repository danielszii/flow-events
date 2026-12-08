import { Request, Response } from "express";
import { InscricaoNaoEncontradaError } from "../../../../aplicacao/erros/InscricaoNaoEncontradaError";
import { PagamentoNaoEncontradoError } from "../../../../aplicacao/erros/PagamentoNaoEncontradoError";
import { ConsultarPagamentoStatus } from "../../../../aplicacao/usecase/inscricao/ConsultarPagamentoStatus";
import { PagamentoInvalidoError } from "../../../../dominio/erros/PagamentoInvalidoError";
import { InscricaoInvalidaError } from "../../../../dominio/erros/InscricaoInvalidaError";
import { ConfirmarPagamentoManual } from "../../../../aplicacao/usecase/inscricao/ConfirmarPagamentoManual";


export class PagamentoControle {
  constructor(
    private readonly consultarPagamentoStatus: ConsultarPagamentoStatus,
    private readonly confirmarPagamentoManual?: ConfirmarPagamentoManual,
  ) { }

  public async confirmarManual(req: Request, res: Response): Promise<void> {
    if (!this.confirmarPagamentoManual) {
      res.status(404).json({ error: "A confirmação manual está desabilitada neste ambiente." });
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
