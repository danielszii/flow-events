import { Request, Response } from "express";
import { z } from "zod";
import { CriarCupom } from "../../../../aplicacao/usecase/evento/CriarCupom";
import { CupomDuplicadoError } from "../../../../dominio/erros/CupomDuplicadoError";
import { CupomInvalidoError } from "../../../../dominio/erros/CupomInvalidoError";
import { EventoNaoEncontradoError } from "../../../../aplicacao/erros/EventoNaoEncontradoError";

const criarCupomSchema = z.object({
  codigo: z.string(),
  percentual_desconto: z.number().int(),
  limite_usos: z.number().int(),
  expira_em: z.string().optional(),
  ativo: z.boolean().optional(),
});

export class CupomControle {
  constructor(private readonly criarCupom: CriarCupom) { }

  public async criar(req: Request, res: Response): Promise<void> {
    const eventoId = req.params.eventoId;
    if (typeof eventoId !== "string" || !eventoId.trim()) {
      res.status(400).json({ error: "ID do evento inválido" });
      return;
    }

    const dados = criarCupomSchema.safeParse(req.body);
    if (!dados.success) {
      res.status(400).json({
        error: "Dados do cupom inválidos",
        detalhes: dados.error.flatten().fieldErrors,
      });
      return;
    }

    try {
      const cupom = await this.criarCupom.execute({
        evento_id: eventoId,
        ...dados.data,
      });
      res.status(201).json({ data: cupom });
    } catch (error) {
      if (error instanceof EventoNaoEncontradoError) {
        res.status(404).json({ error: error.message });
        return;
      }
      if (error instanceof CupomInvalidoError) {
        res.status(400).json({ error: error.message });
        return;
      }
      if (error instanceof CupomDuplicadoError) {
        res.status(409).json({ error: error.message });
        return;
      }

      console.error(error);
      res.status(500).json({ error: "Internal server error" });
    }
  }
}
