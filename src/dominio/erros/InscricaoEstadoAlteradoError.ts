import { InscricaoInvalidaError } from "./InscricaoInvalidaError";

export class InscricaoEstadoAlteradoError extends InscricaoInvalidaError {
  constructor() {
    super("O estado da inscrição mudou durante a operação. Consulte a inscrição e tente novamente.");
    this.name = "InscricaoEstadoAlteradoError";
  }
}
