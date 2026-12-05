import { Request, Response } from "express";
import { z } from "zod";
import { ReservarInscricao } from "../../../../aplicacao/usecase/inscricao/ReservarInscricao";
import { ReservaInscricaoError } from "../../../../aplicacao/erros/ReservaInscricaoError";
import { CancelarInscricao } from "../../../../aplicacao/usecase/inscricao/CancelarInscricao";
import { InscricaoNaoEncontradaError } from "../../../../aplicacao/erros/InscricaoNaoEncontradaError";
import { InscricaoInvalidaError } from "../../../../dominio/erros/InscricaoInvalidaError";
import {
  IniciarPagamentoReservaInputDTO,
  IniciarPagamentoReservaOutputDTO,
} from "../../../../aplicacao/dto/inscricao/IniciarPagamentoReservaDTO";
import { UseCase } from "../../../../aplicacao/usecase/UseCase";
import { CriarPagamentoError } from "../../../../aplicacao/erros/CriarPagamentoError";

const reservarInscricaoSchema = z.object({
  usuario_id: z.string().trim().min(1),
  cupom_codigo: z.string().trim().min(1).optional(),
});

const errosNaoEncontrados = new Set([
  "USUARIO_NAO_ENCONTRADO",
  "EVENTO_NAO_ENCONTRADO",
  "LOTE_NAO_ENCONTRADO",
]);

export class InscricaoControle {
  constructor(
    private readonly reservarInscricao: ReservarInscricao,
    private readonly cancelarInscricao: CancelarInscricao,
    private readonly pagamentoReserva: UseCase<IniciarPagamentoReservaInputDTO, IniciarPagamentoReservaOutputDTO>,
  ) {}

  public async reservar(req: Request, res: Response): Promise<void> {
    const { eventoId, loteId } = req.params;
    if (
      typeof eventoId !== "string" || !eventoId.trim()
      || typeof loteId !== "string" || !loteId.trim()
    ) {
      res.status(400).json({ error: "IDs do evento e do lote são obrigatórios" });
      return;
    }

    const parsedBody = reservarInscricaoSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: parsedBody.error.flatten() });
      return;
    }

    try {
      const reserva = await this.reservarInscricao.execute({
        usuario_id: parsedBody.data.usuario_id,
        evento_id: eventoId,
        lote_id: loteId,
        cupom_codigo: parsedBody.data.cupom_codigo,
      });

      const aguardandoFila = reserva.tipo === "FILA_ESPERA";
      const pagamento = aguardandoFila
        ? null
        : await this.pagamentoReserva.execute({ inscricao_id: reserva.id });
      const inscricao = {
        ...reserva,
        estado: pagamento?.inscricao_estado ?? reserva.estado,
        pagamento_id: pagamento?.pagamento?.id ?? null,
        pagamento: pagamento?.pagamento ?? null,
      };
      res.status(201).json({
        data: inscricao,
        message: aguardandoFila
          ? "Entrada adicionada à fila de espera."
          : pagamento?.pagamento
            ? "Reserva criada e pagamento iniciado com sucesso!"
            : pagamento?.inscricao_estado === "CONFIRMADA"
              ? "Inscrição gratuita confirmada com sucesso!"
              : "Reserva criada com sucesso!",
      });
    } catch (error) {
      if (error instanceof ReservaInscricaoError) {
        const status = error.codigo === "CUPOM_INVALIDO"
          ? 400
          : errosNaoEncontrados.has(error.codigo) ? 404 : 409;
        res.status(status).json({ error: error.message, code: error.codigo });
        return;
      }
      if (error instanceof CriarPagamentoError) {
        res.status(409).json({ error: error.message, code: error.codigo });
        return;
      }
      if (error instanceof InscricaoNaoEncontradaError || error instanceof InscricaoInvalidaError) {
        res.status(409).json({ error: error.message });
        return;
      }

      console.error(error);
      res.status(500).json({ error: "Internal server error" });
    }
  }

  public async cancelar(req: Request, res: Response): Promise<void> {
    const id = req.params.id;
    if (typeof id !== "string" || !id.trim()) {
      res.status(400).json({ error: "ID da inscrição inválido" });
      return;
    }

    try {
      const inscricao = await this.cancelarInscricao.execute({ id });
      res.status(200).json({
        data: inscricao,
        message: "Inscrição cancelada com sucesso!",
      });
    } catch (error) {
      if (error instanceof InscricaoNaoEncontradaError) {
        res.status(404).json({ error: error.message });
        return;
      }
      if (error instanceof InscricaoInvalidaError) {
        res.status(409).json({ error: error.message });
        return;
      }

      console.error(error);
      res.status(500).json({ error: "Internal server error" });
    }
  }
}
