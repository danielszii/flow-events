import { Request, Response } from "express";
import { CreateEvento } from "../../../../aplicacao/usecase/evento/CreateEvento";
import { ListEvento } from "../../../../aplicacao/usecase/evento/ListEvento";
import { DeleteEvento } from "../../../../aplicacao/usecase/evento/DeleteEvento";
import { GetEvento } from "../../../../aplicacao/usecase/evento/GetEvento";
import { UpdateEvento } from "../../../../aplicacao/usecase/evento/UpdateEvento";
import { PublicarEvento } from "../../../../aplicacao/usecase/evento/PublicarEvento";
import { EventoNaoEncontradoError } from "../../../../aplicacao/erros/EventoNaoEncontradoError";
import { EventoEstadoInvalidoError } from "../../../../dominio/erros/EventoEstadoInvalidoError";
import { EventoInvalidoError } from "../../../../dominio/erros/EventoInvalidoError";
import { z } from "zod";

const eventoSchema = z.object({
  titulo: z.string(),
  descricao: z.string(),
  data_hora_inicio: z.string(),
  data_hora_fim: z.string(),
  limite_ingressos_cpf: z.number(),
});

const atualizarEventoSchema = eventoSchema.partial()
  .refine((dados) => Object.keys(dados).length > 0, "Informe algum campo do evento para atualizar");

export class EventoControle {
  constructor(
    private createEvento: CreateEvento,
    private listEvento: ListEvento,
    private deleteEvento: DeleteEvento,
    private getEvento: GetEvento,
    private updateEvento: UpdateEvento,
    private publicarEvento: PublicarEvento,
  ) { }

  public async criarEvento(req: Request, res: Response) {
    const dados = eventoSchema.safeParse(req.body);
    if (!dados.success) {
      res.status(400).json({ error: "Dados do evento inválidos", detalhes: dados.error.flatten().fieldErrors });
      return;
    }
    try {
      const evento = await this.createEvento.execute(dados.data);
      res.status(201).json({ data: evento.id, message: "Evento criado com sucesso!" });
    } catch (error) {
      if (error instanceof EventoInvalidoError) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  public async listar(req: Request, res: Response) {
    try {
      const eventos = await this.listEvento.execute();
      res.status(200).json(eventos);
    } catch (error) {
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  public async removerEvento(req: Request, res: Response) {
    try {
      const id = req.params.id;
      if (typeof id !== "string") {
        res.status(400).json({ error: "ID inválido" });
        return;
      }
      const result = await this.deleteEvento.execute({ id });
      res.status(200).json(result);
    } catch (error) {
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  public async buscarEventoPorId(req: Request, res: Response) {
    try {
      const id = req.params.id;
      if (typeof id !== "string") {
        res.status(400).json({ error: "ID inválido" });
        return;
      }
      const evento = await this.getEvento.execute({ id });
      if (!evento) {
        res.status(404).json({ error: 'Evento não encontrado' });
        return;
      }
      res.status(200).json(evento);
    } catch (error) {
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  public async atualizarEvento(req: Request, res: Response) {
    const id = req.params.id;
    if (typeof id !== "string" || !id.trim()) {
      res.status(400).json({ error: "ID inválido" });
      return;
    }
    const dados = atualizarEventoSchema.safeParse(req.body);
    if (!dados.success) {
      res.status(400).json({ error: "Dados do evento inválidos", detalhes: dados.error.flatten() });
      return;
    }
    try {
      const result = await this.updateEvento.execute({ id, ...dados.data });
      res.status(200).json(result);
    } catch (error) {
      if (error instanceof EventoInvalidoError) {
        res.status(400).json({ error: error.message });
        return;
      }
      if (error instanceof EventoNaoEncontradoError) {
        res.status(404).json({ error: error.message });
        return;
      }
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  public async publicar(req: Request, res: Response) {
    const id = req.params.id;
    if (typeof id !== "string" || !id.trim()) {
      res.status(400).json({ error: "ID inválido" });
      return;
    }

    try {
      const evento = await this.publicarEvento.execute({ id });
      res.status(200).json({ data: evento, message: "Evento publicado com sucesso!" });
    } catch (error) {
      if (error instanceof EventoNaoEncontradoError) {
        res.status(404).json({ error: error.message });
        return;
      }
      if (error instanceof EventoEstadoInvalidoError) {
        res.status(409).json({ error: error.message });
        return;
      }

      console.error(error);
      res.status(500).json({ error: "Internal server error" });
    }
  }
}
