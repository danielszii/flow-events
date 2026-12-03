export class EventoInvalidoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EventoInvalidoError";
  }
}
