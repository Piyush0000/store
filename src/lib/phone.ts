/**
 * Normalise a typed or pasted Indian mobile number to its 10 digits.
 * Strips non-digits, a leading "91" country code (e.g. "+91 98765 43210")
 * and any leading zeros (e.g. "09876543210"), then caps at 10 digits.
 */
export function normalizeMobileInput(value: string): string {
  let digits = value.replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) digits = digits.slice(2);
  digits = digits.replace(/^0+/, '');
  return digits.slice(0, 10);
}
