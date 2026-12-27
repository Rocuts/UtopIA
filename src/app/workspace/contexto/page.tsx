// /workspace/contexto — datos de la empresa que usan los informes (hechos del
// negocio). Server Component: resuelve el workspace del cookie, lee los hechos y
// los pasa como DTO al panel cliente. Si la lectura falla, el panel lo dice en
// vez de mostrar una lista vacía.

import { getOrCreateWorkspace } from '@/lib/db/workspace';
import { listFacts } from '@/lib/db/facts';
import { toFactDTO, type FactDTO } from '@/lib/facts/dto';
import { ContextoPanel } from '@/components/workspace/contexto/ContextoPanel';

export const dynamic = 'force-dynamic'; // el cookie de workspace obliga SSR per request

export default async function ContextoPage() {
  let facts: FactDTO[] = [];
  let loadFailed = false;
  try {
    const ws = await getOrCreateWorkspace();
    facts = (await listFacts(ws.id)).map(toFactDTO);
  } catch (err) {
    console.warn('[/workspace/contexto] no se pudieron leer los hechos:', err);
    loadFailed = true;
  }
  return <ContextoPanel facts={facts} loadFailed={loadFailed} />;
}
