export function getKenyaWhatsAppUrl(value: string | null | undefined): string | null {
  const digits = (value ?? "").replace(/\D/g, "");
  if (!digits) return null;

  const nationalNumber = digits.startsWith("254") ? digits.slice(3) : digits;
  const normalizedNationalNumber = nationalNumber.replace(/^0/, "");
  if (normalizedNationalNumber.length !== 9) return null;

  return `https://wa.me/254${normalizedNationalNumber}`;
}
