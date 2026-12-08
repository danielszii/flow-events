import { Request, Response } from "express";
import { z } from "zod";
import { InscreverParticipanteSubsessao } from "../../../../aplicacao/usecase/evento/InscreverParticipanteSubsessao";
import { ParticipacaoSubsessaoError } from "../../../../aplicacao/erros/ParticipacaoSubsessaoError";

const inscreverParticipanteSchema = z.object({
  usuario_id: z.string().trim().min(1),
});

export class ParticipacaoSubsessaoControle {
  constructor(
    private readonly inscreverParticipante: InscreverParticipanteSubsessao,
  ) { }

  public async inscrever(req: Request, res: Response): Promise<void> {
    const eventoId = req.params.eventoId;
    const subsessaoId = req.params.subsessaoId;
    if (
      typeof eventoId !== "string"
      || !eventoId.trim()
      || typeof subsessaoId !== "string"
      || !subsessaoId.trim()
    ) {
      res.status(400).json({ error: "IDs do evento e da subsessão são obrigatórios" });
      return;
    }

    const dados = inscreverParticipanteSchema.safeParse(req.body);
    if (!dados.success) {
      res.status(400).json({
        error: "Dados de inscrição inválidos",
        detalhes: dados.error.flatten().fieldErrors,
      });
      return;
    }

    try {
      const participacao = await this.inscreverParticipante.execute({
        evento_id: eventoId,
        subsessao_id: subsessaoId,
        usuario_id: dados.data.usuario_id,
      });
      res.status(201).json({ data: participacao });
    } catch (error) {
      if (error instanceof ParticipacaoSubsessaoError) {
        if (
          error.codigo === "USUARIO_NAO_ENCONTRADO"
          || error.codigo === "SUBSESSAO_NAO_ENCONTRADA"
        ) {
          res.status(404).json({ error: error.message });
          return;
        }
        if (error.codigo === "INSCRICAO_EVENTO_NAO_CONFIRMADA") {
          res.status(403).json({ error: error.message });
          return;
        }
        res.status(409).json({ error: error.message, code: error.codigo });
        return;
      }

      console.error(error);
      res.status(500).json({ error: "Internal server error" });
    }
  }
}
