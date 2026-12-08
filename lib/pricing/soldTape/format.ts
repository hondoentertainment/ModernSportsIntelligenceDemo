export function formatUsd(value: number): string {
  const rounded = Math.round(value);
  const digits = String(Math.abs(rounded));
  const withCommas = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${rounded < 0 ? '-' : ''}$${withCommas}`;
}
