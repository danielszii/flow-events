export class SubsessaoInvalidaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SubsessaoInvalidaError";
  }
}
