// Mide la búsqueda de normas sin base (src/lib/rag/normas-locales.ts) con las
// consultas de la calibración. Sólo lee archivos: no usa red, base ni IA.
//
//   npx tsx scripts/normas-locales-medir.ts [consulta suelta]

import { buscarNormas } from '@/lib/rag/normas-locales';
import { CONSULTAS_NORMATIVAS, CONSULTAS_RUIDO } from './lib-consultas-evaluacion';

async function medir(titulo: string, consultas: readonly string[]) {
  console.log(`\n${titulo}`);
  let con = 0;
  for (const c of consultas) {
    const t = performance.now();
    const r = await buscarNormas(c, 8);
    if (r.length > 0) con++;
    console.log(`\n· ${c}  (${r.length} fragmentos, ${Math.round(performance.now() - t)} ms)`);
    for (const f of r.slice(0, 3)) {
      console.log(`    ${f.cobertura.toFixed(2)} ${f.source}: ${f.content.replace(/\s+/g, ' ').slice(0, 110)}`);
    }
  }
  console.log(`\n${titulo}: ${con} de ${consultas.length} con fuente`);
}

async function main() {
  const suelta = process.argv.slice(2).join(' ');
  if (suelta) return medir('Consulta', [suelta]);
  await medir('Normativas', CONSULTAS_NORMATIVAS);
  await medir('Ruido', CONSULTAS_RUIDO);
}

void main();
