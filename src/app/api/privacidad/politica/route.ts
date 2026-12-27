// GET → versión vigente de la política. Pública: la necesita el registro, antes
// de que exista una sesión. No lee ni devuelve datos personales.

import { leerResponsable } from '@/lib/privacy/responsable';
import { versionPolitica } from '@/lib/privacy/politica';
import { responder } from '@/lib/privacy/respuestas';

export const dynamic = 'force-dynamic';

export async function GET() {
  return responder({ version: versionPolitica(leerResponsable()) });
}
