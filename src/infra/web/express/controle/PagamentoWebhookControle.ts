import { Request, Response } from "express";
import { z } from "zod";
import { ProcessarNotificacaoPagamentoError } from "../../../../aplicacao/erros/ProcessarNotificacaoPagamentoError";
import { ProcessarNotificacaoPagamento } from "../../../../aplicacao/usecase/inscricao/ProcessarNotificacaoPagamento";
import { VerificadorWebhookPagamento } from "../../../../aplicacao/portas/VerificadorWebhookPagamento";
import { InscricaoInvalidaError } from "../../../../dominio/erros/InscricaoInvalidaError";
import { PagamentoInvalidoError } from "../../../../dominio/erros/PagamentoInvalidoError";

const notificacaoSchema = z.object({
  referencia_provedor: z.string().trim().min(1),
  status: z.enum(["APROVADO", "RECUSADO"]),
  ocorrido_em: z.string().datetime(),
});

export class PagamentoWebhookControle {
  constructor(
    private readonly processarNotificacao: ProcessarNotificacaoPagamento,
    private readonly verificador: VerificadorWebhookPagamento,
  ) {}

  public async processar(req: Request, res: Response): Promise<void> {
    const parsedBody = notificacaoSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: parsedBody.error.flatten() });
      return;
    }

    const notificacao = parsedBody.data;
    const conteudoAssinado = JSON.stringify({
      referencia_provedor: notificacao.referencia_provedor,
      status: notificacao.status,
      ocorrido_em: notificacao.ocorrido_em,
    });
    if (!this.verificador.verificarAssinatura(
      conteudoAssinado,
      req.get("x-payment-signature"),
    )) {
      res.status(401).json({ error: "Assinatura do webhook inválida" });
      return;
    }

    try {
      const resultado = await this.processarNotificacao.execute(notificacao);
      res.status(200).json({ data: resultado });
    } catch (error) {
      if (error instanceof ProcessarNotificacaoPagamentoError) {
        const status = error.codigo === "PAGAMENTO_NAO_ENCONTRADO"
          || error.codigo === "INSCRICAO_NAO_ENCONTRADA"
          ? 404
          : 409;
        res.status(status).json({ error: error.message, code: error.codigo });
        return;
      }
      if (error instanceof InscricaoInvalidaError || error instanceof PagamentoInvalidoError) {
        res.status(409).json({ error: error.message });
        return;
      }

      console.error(error);
      res.status(500).json({ error: "Internal server error" });
    }
  }
}
