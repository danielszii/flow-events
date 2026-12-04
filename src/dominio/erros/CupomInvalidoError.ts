export class CupomInvalidoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CupomInvalidoError";
  }
}
