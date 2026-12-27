/** Dominio público de la aplicación para los enlaces de los correos, sin barra final. */
export function publicBaseUrl(): string {
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  const base =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.NEXTAUTH_URL?.trim() ||
    process.env.NEXT_PUBLIC_BASE_URL?.trim() ||
    (vercel ? `https://${vercel}` : 'https://utopia-ai.co');
  return base.replace(/\/+$/, '');
}
