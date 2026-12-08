import { FilaEsperaInvalidaError } from "../erros/FilaEsperaInvalidaError";
import { PrecoInscricao } from "./Inscricao";

export type FilaEsperaProps = {
  id: string;
  usuario_id: string;
  evento_id: string;
  lote_id: string;
  criado_em: string;
  cupom_id?: string | null;
  valor_original_centavos?: number | null;
  valor_desconto_centavos?: number | null;
  valor_final_centavos?: number | null;
}

export class FilaEspera {
  private constructor(private props: FilaEsperaProps) { }

  public static create(
    usuario_id: string,
    evento_id: string,
    lote_id: string,
    criadoEm: Date = new Date(),
    preco?: PrecoInscricao,
  ): FilaEspera {
    if (!usuario_id || !usuario_id.trim()) {
      throw new FilaEsperaInvalidaError("ID do usuário é obrigatório");
    }
    if (!evento_id || !evento_id.trim()) {
      throw new FilaEsperaInvalidaError("ID do evento é obrigatório");
    }
    if (!lote_id || !lote_id.trim()) {
      throw new FilaEsperaInvalidaError("ID do lote é obrigatório");
    }
    if (Number.isNaN(criadoEm.getTime())) {
      throw new FilaEsperaInvalidaError("Data de entrada na fila inválida");
    }
    if (preco && (
      !Number.isSafeInteger(preco.valor_original_centavos)
      || preco.valor_original_centavos < 0
      || !Number.isSafeInteger(preco.valor_desconto_centavos)
      || preco.valor_desconto_centavos < 0
      || !Number.isSafeInteger(preco.valor_final_centavos)
      || preco.valor_final_centavos < 0
      || preco.valor_desconto_centavos > preco.valor_original_centavos
      || preco.valor_final_centavos
        !== preco.valor_original_centavos - preco.valor_desconto_centavos
      || (preco.cupom_id !== null && !preco.cupom_id.trim())
    )) {
      throw new FilaEsperaInvalidaError("Valores de preço da fila inválidos");
    }

    return new FilaEspera({
      id: crypto.randomUUID(),
      usuario_id: usuario_id.trim(),
      evento_id: evento_id.trim(),
      lote_id: lote_id.trim(),
      criado_em: criadoEm.toISOString(),
      cupom_id: preco?.cupom_id ?? null,
      valor_original_centavos: preco?.valor_original_centavos ?? null,
      valor_desconto_centavos: preco?.valor_desconto_centavos ?? null,
      valor_final_centavos: preco?.valor_final_centavos ?? null,
    });
  }

  public static fromPersistence(props: FilaEsperaProps): FilaEspera {
    return new FilaEspera({ ...props });
  }

  public toPersistence(): FilaEsperaProps {
    return { ...this.props };
  }

  public get id() {
    return this.props.id;
  }

  public get usuario_id() {
    return this.props.usuario_id;
  }

  public get evento_id() {
    return this.props.evento_id;
  }

  public get lote_id() {
    return this.props.lote_id;
  }

  public get criado_em() {
    return this.props.criado_em;
  }

  public get cupom_id() {
    return this.props.cupom_id ?? null;
  }

  public get valor_original_centavos() {
    return this.props.valor_original_centavos ?? null;
  }

  public get valor_desconto_centavos() {
    return this.props.valor_desconto_centavos ?? null;
  }

  public get valor_final_centavos() {
    return this.props.valor_final_centavos ?? null;
  }
}
