import { Request, Response } from "express";
import { z } from "zod";
import { EventoNaoEncontradoError } from "../../../../aplicacao/erros/EventoNaoEncontradoError";
import { CriarSubsessao } from "../../../../aplicacao/usecase/evento/CriarSubsessao";
import { TipoSubsessao } from "../../../../dominio/entidades/Subsessao";
import { SubsessaoInvalidaError } from "../../../../dominio/erros/SubsessaoInvalidaError";

const criarSubsessaoSchema = z.object({
  titulo: z.string(),
  descricao: z.string(),
  tipo: z.nativeEnum(TipoSubsessao),
  data_hora_inicio: z.string(),
  data_hora_fim: z.string(),
});

export class SubsessaoControle {
  constructor(private readonly criarSubsessao: CriarSubsessao) { }

  public async criar(req: Request, res: Response): Promise<void> {
    const eventoId = req.params.eventoId;
    if (typeof eventoId !== "string" || !eventoId.trim()) {
      res.status(400).json({ error: "ID do evento inválido" });
      return;
    }

    const dados = criarSubsessaoSchema.safeParse(req.body);
    if (!dados.success) {
      res.status(400).json({
        error: "Dados da subsessão inválidos",
        detalhes: dados.error.flatten().fieldErrors,
      });
      return;
    }

    try {
      const subsessao = await this.criarSubsessao.execute({
        evento_id: eventoId,
        ...dados.data,
      });
      res.status(201).json({ data: subsessao });
    } catch (error) {
      if (error instanceof EventoNaoEncontradoError) {
        res.status(404).json({ error: error.message });
        return;
      }
      if (error instanceof SubsessaoInvalidaError) {
        res.status(400).json({ error: error.message });
        return;
      }

      console.error(error);
      res.status(500).json({ error: "Internal server error" });
    }
  }
}
