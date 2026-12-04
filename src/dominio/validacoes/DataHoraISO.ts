const FORMATO_DATA_HORA_ISO = /^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

export function lerDataHoraISO(valor: string): number | null {
  const timestamp = typeof valor === "string" && FORMATO_DATA_HORA_ISO.test(valor)
    ? Date.parse(valor)
    : NaN;
  if (!Number.isFinite(timestamp)) {
    return null;
  }

  const dia = valor.slice(0, 10);
  if (dia.startsWith("0000") || new Date(dia).toISOString().slice(0, 10) !== dia) {
    return null;
  }

  return timestamp;
}
