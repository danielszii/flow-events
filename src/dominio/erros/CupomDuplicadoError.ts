export class CupomDuplicadoError extends Error {
  constructor(codigo: string) {
    super(`Cupom ${codigo} já existe para este evento`);
    this.name = "CupomDuplicadoError";
  }
}
