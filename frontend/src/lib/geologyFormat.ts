export function formatTonnes(value: number, digits = 0): string {
  return `${value.toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: digits })} t`;
}

export function formatGrade(value: number, field: "cu" | "au" | "fe" = "cu"): string {
  const unit = field === "au" ? "g/t" : "%";
  return `${value.toFixed(field === "fe" ? 2 : 3)} ${unit}`;
}

export function formatNsr(value: number): string {
  return `$${value.toFixed(2)}/t`;
}

export function strippingRatio(waste: number, ore: number): number {
  return ore > 0 ? waste / ore : 0;
}
