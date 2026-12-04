import { CupomInvalidoError } from "../erros/CupomInvalidoError";

export type CupomProps = {
  id: string;
  evento_id: string;
  codigo: string;
  percentual_desconto: number;
  limite_usos: number;
  criado_em: string;
}

export class Cupom {
  private constructor(private props: CupomProps) {}

  public static create(
    evento_id: string,
    codigo: string,
    percentual_desconto: number,
    limite_usos: number,
    criadoEm: Date = new Date(),
  ): Cupom {
    const eventoId = typeof evento_id === "string" ? evento_id.trim() : "";
    const codigoNormalizado = typeof codigo === "string" ? codigo.trim().toUpperCase() : "";
    if (!eventoId) {
      throw new CupomInvalidoError("ID do evento é obrigatório");
    }
    if (!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(codigoNormalizado)) {
      throw new CupomInvalidoError(
        "Código deve ter de 3 a 32 caracteres: letras, números, hífen ou sublinhado",
      );
    }
    if (
      !Number.isSafeInteger(percentual_desconto)
      || percentual_desconto < 1
      || percentual_desconto > 100
    ) {
      throw new CupomInvalidoError("Percentual de desconto deve ser um inteiro entre 1 e 100");
    }
    if (!Number.isSafeInteger(limite_usos) || limite_usos <= 0) {
      throw new CupomInvalidoError("Limite de usos deve ser um inteiro positivo");
    }
    if (Number.isNaN(criadoEm.getTime())) {
      throw new CupomInvalidoError("Data de criação inválida");
    }

    return new Cupom({
      id: crypto.randomUUID(),
      evento_id: eventoId,
      codigo: codigoNormalizado,
      percentual_desconto,
      limite_usos,
      criado_em: criadoEm.toISOString(),
    });
  }

  public static fromPersistence(props: CupomProps): Cupom {
    return new Cupom({ ...props });
  }

  public toPersistence(): CupomProps {
    return { ...this.props };
  }

  public get id() {
    return this.props.id;
  }

  public get evento_id() {
    return this.props.evento_id;
  }

  public get codigo() {
    return this.props.codigo;
  }

  public get percentual_desconto() {
    return this.props.percentual_desconto;
  }

  public get limite_usos() {
    return this.props.limite_usos;
  }

  public get criado_em() {
    return this.props.criado_em;
  }
}
