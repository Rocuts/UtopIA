// ---------------------------------------------------------------------------
// Búsqueda en las normas sin base de datos.
//
// Lee los textos de `src/data/tax_docs`, los parte por artículo y ordena los
// fragmentos por palabras (BM25). Entrega el texto literal de la norma: el
// modelo cita lo que recibe, no lo que recuerda.
//
// No hay índice en disco ni embeddings. La primera consulta de cada instancia
// lee y parte los archivos; las siguientes sólo recorren el texto en memoria.
//
// Calibración: `npx tsx scripts/normas-locales-medir.ts`.
// ---------------------------------------------------------------------------

import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { getStaticPrefix, parseFrontmatter } from './corpus';

export interface FiltroNormas {
  docType?: string;
  entity?: string;
  year?: number | string;
}

export interface FragmentoNorma {
  source: string;
  docType: string | null;
  entity: string | null;
  year: string | null;
  prefijo: string;
  content: string;
  score: number;
  clase: Clase;
  /** Parte de la consulta (ponderada por rareza) que aparece en el fragmento. */
  cobertura: number;
}

interface Norma {
  source: string;
  metadata: Record<string, string>;
  prefijo: string;
  texto: string;
  /** Minúsculas y sin tildes, con el MISMO largo que `texto`. */
  plano: string;
  /** Inicio de cada fragmento; el fin es el inicio del siguiente. */
  inicios: number[];
  /** Encabezado del artículo de cada fragmento, y sus números separados por espacio. */
  titulos: string[];
  articulos: string[];
  clases: Clase[];
  /** Índice global del primer fragmento. */
  base: number;
}

interface Corpus {
  normas: Norma[];
  total: number;
  largoMedio: number;
}

const LARGO_MAXIMO = 3000;
/** Cuánto vale una coincidencia según de dónde salga. */
const PESO_CLASE: Record<Clase, number> = { vigente: 1, nota: 0.45, anterior: 0.3 };
const K1 = 1.2;
const B = 0.75;

/**
 * Cobertura mínima para que un fragmento cuente como fuente. Por debajo, la
 * coincidencia es de palabras sueltas y entregarla rotulada «Fuente:» invita a
 * citar una norma que no responde.
 */
export const COBERTURA_MINIMA = 0.6;

const SIN_TILDE: Record<string, string> = {
  á: 'a', à: 'a', ä: 'a', â: 'a', é: 'e', è: 'e', ë: 'e', ê: 'e', í: 'i', ì: 'i', ï: 'i', î: 'i',
  ó: 'o', ò: 'o', ö: 'o', ô: 'o', ú: 'u', ù: 'u', ü: 'u', û: 'u', ñ: 'n',
};

/** Minúsculas y sin tildes. Conserva el largo: las posiciones sirven en el original. */
export function aplanar(texto: string): string {
  return texto.replace(/[A-ZÀ-Ü]/g, (c) => c.toLowerCase()).replace(/[à-ü]/g, (c) => SIN_TILDE[c] ?? c);
}

// Los compilados oficiales traen, debajo del texto vigente de cada artículo, las
// notas y las redacciones que tuvo antes. Entregar una redacción derogada como si
// rigiera es el peor error posible aquí: cada fragmento sabe cuál de las tres es.
export type Clase = 'vigente' | 'nota' | 'anterior';

const ENCABEZADO = /^[^A-Za-z0-9\n]{0,6}A(?:RT[IÍ]CULO|rt[ií]culo|RT\.|rt\.)\s+(\d[\d.]*(?:-\d+)*)(.?)(.?)/;
const REDACCION_ANTERIOR =
  /^(?:Legislaci[oó]n Anterior\s*$|Texto (?:vigente antes|original|anterior|inicial|modificado|adicionado|sustituido|corregido|subrogado|vigente hasta|con (?:la|las|el|los))\b)/;
const NOTAS =
  /^(?:\(por favor remitirse a la norma original.*|notas? de vigencia|notas? del editor|jurisprudencia(?: (?:vigencia|concordante|unificaci[oó]n))?|concordancias|doctrina concordante)\s*$/i;

/** «'ARTÍCULO 100. Modifíquese el artículo 240…»: transcripción del editor, no el artículo. */
const TRANSCRIPCION = /^['‘]|(?:modif[ií][qc]|adici[oó]n[ea]|sustit[uú]y|der[oó]g[au])\S*(?:se|nse)\b/i;

/** Número del artículo si la línea lo encabeza; una mención («artículo 3 del Decreto…») no cuenta. */
function articuloQueAbre(linea: string): string | null {
  const m = linea.match(ENCABEZADO);
  if (!m) return null;
  const [, numero, uno, dos] = m;
  const cierra = numero.endsWith('.') || /[.:\-–—*º°]/.test(uno) || (uno === 'o' && !/[a-z]/i.test(dos)) ||
    (/\s/.test(uno) && /[-–—<(.:]/.test(dos)) || uno === '';
  return cierra ? numero.replace(/\.$/, '') : null;
}

/**
 * Dentro de las notas de un artículo se transcriben otros. Sólo cierra las notas
 * el encabezado que continúa la secuencia o que aún no había salido.
 */
function continua(numero: string, actual: string, vistos: ReadonlySet<string>, compilado: boolean): boolean {
  if (numero === actual) return false;
  const a = Number(actual.split('-')[0]);
  const b = Number(numero.split('-')[0]);
  const enteros = Number.isInteger(a) && Number.isInteger(b) && actual !== '';
  if (enteros && b === a + 1) return true;
  // El Estatuto va en orden de principio a fin; antes del artículo 1 hay un preámbulo.
  if (compilado && enteros) return (b === 1 || (b >= a && b <= a + 25)) && !vistos.has(numero);
  return !vistos.has(numero);
}

function partir(texto: string, compilado: boolean) {
  const vistos = new Set<string>();
  const inicios: number[] = [];
  const titulos: string[] = [];
  const articulos: string[] = [];
  const clases: Clase[] = [];
  let titulo = '';
  let articulo = '';
  let clase: Clase = 'vigente';
  let abierto = 0;
  const abrir = (en: number) => {
    if (inicios.at(-1) === en) {
      titulos.pop();
      articulos.pop();
      clases.pop();
    } else {
      inicios.push(en);
    }
    titulos.push(titulo);
    articulos.push(articulo);
    clases.push(clase);
    abierto = en;
  };
  abrir(0);
  for (let i = 0; i < texto.length; ) {
    const salto = texto.indexOf('\n', i);
    const fin = salto === -1 ? texto.length : salto + 1;
    const linea = texto.slice(i, Math.min(fin, i + 200)).trimEnd();
    const numero = articuloQueAbre(linea);
    if (numero !== null) {
      const abre = compilado
        ? !TRANSCRIPCION.test(linea) && continua(numero, articulo, vistos, compilado)
        : clase === 'vigente' || (!/^['‘]/.test(linea) && continua(numero, articulo, vistos, compilado));
      // «ARTÍCULO 10. Modifíquese el artículo 240…, el cual quedará así:» y el texto
      // que sigue son una sola cosa: se encuentra por los dos números.
      const previo = texto.slice(Math.max(abierto, i - 600), i);
      const encabezaReforma = abre && clase === 'vigente' && !compilado && articulo !== '' &&
        i - abierto < 600 && /:\s*$/.test(previo) && TRANSCRIPCION.test(previo);
      if (encabezaReforma) {
        articulos[articulos.length - 1] += ` ${numero}`;
        titulos[titulos.length - 1] = titulo = `${titulo} ${linea}`;
        articulo = numero;
        vistos.add(numero);
      } else {
        if (abre) {
          clase = 'vigente';
          titulo = linea;
          articulo = numero;
          vistos.add(numero);
        }
        abrir(i);
      }
    } else if (/^#{1,4} /.test(linea)) {
      clase = 'vigente';
      titulo = linea.replace(/^#+ /, '');
      articulo = '';
      abrir(i);
    } else if (REDACCION_ANTERIOR.test(linea)) {
      clase = 'anterior';
      abrir(i);
    } else if (NOTAS.test(linea)) {
      if (clase === 'vigente') clase = 'nota';
      abrir(i);
    } else if (fin - abierto > LARGO_MAXIMO && i > abierto) {
      abrir(i);
    }
    // Un párrafo sin saltos de línea también se parte.
    for (let corte = abierto + LARGO_MAXIMO; corte < fin; corte = abierto + LARGO_MAXIMO) {
      const espacio = texto.lastIndexOf(' ', corte);
      abrir(espacio > abierto ? espacio + 1 : corte);
    }
    i = fin;
  }
  return { inicios, titulos, articulos, clases };
}

function carpetaDeNormas(): string {
  return path.join(process.cwd(), 'src', 'data', 'tax_docs');
}

async function leerCorpus(carpeta: string): Promise<Corpus> {
  const archivos = (await readdir(carpeta)).filter((f) => /^[^_].*\.(?:md|txt)$/.test(f)).sort();
  const normas: Norma[] = [];
  let total = 0;
  let largo = 0;
  for (const source of archivos) {
    const { metadata, content } = parseFrontmatter(await readFile(path.join(carpeta, source), 'utf8'));
    // Los saltos de página del compilado cortan frases a la mitad.
    const texto = content.normalize('NFC').replace(/\n*-- \d+ of \d+ --\n*/g, '\n');
    if (!texto.trim()) continue;
    const plano = aplanar(texto);
    const partes = partir(texto, metadata.type === 'estatuto');
    normas.push({ source, metadata, prefijo: getStaticPrefix(metadata, source), texto, plano, ...partes, base: total });
    total += partes.inicios.length;
    largo += texto.length;
  }
  return { normas, total, largoMedio: total ? largo / total : 1 };
}

let enMemoria: { carpeta: string; corpus: Promise<Corpus> } | null = null;

function corpusDe(carpeta: string): Promise<Corpus> {
  if (enMemoria?.carpeta !== carpeta) {
    const corpus = leerCorpus(carpeta);
    enMemoria = { carpeta, corpus };
    // Un fallo de lectura no se queda pegado: la próxima consulta reintenta.
    corpus.catch(() => {
      enMemoria = null;
    });
  }
  return enMemoria.corpus;
}

// ─── Consulta ────────────────────────────────────────────────────────────────

const VACIAS = new Set(
  ('a al ante aquel aquella asi aun bajo cada como con contra cual cuales cuando cuanto de del desde donde dos el ella ' +
    'ellos en entre era es esa ese eso esta este esto estos estas fue ha han hasta hay la las le les lo los mas me mi muy ni no ' +
    'nos o otro otra para pero por porque puede que quien se segun ser si sin sobre son su sus tambien tanto te tiene un una ' +
    'unas uno unos y ya colombia colombiano colombiana normativa norma normas favor aplica aplicable vigente cuales the of and ' +
    'in for site gov co www').split(' '),
);

/** Siglas con las que se pregunta y palabras con las que está escrita la norma. */
const SIGLAS: Record<string, readonly string[]> = {
  ica: ['industria', 'comercio'],
  gmf: ['gravamen', 'movimientos', 'financieros'],
  rst: ['regimen', 'simple'],
  bancarizacion: ['medios', 'pago'],
  autorretencion: ['autorretenedores'],
};

const SUFIJOS = /(?:aciones|iciones|uciones|amiento|imiento|mente|ciones|siones|cion|sion|idades|idad|ados|adas|idos|idas|ado|ada|ido|ida|ales|ares|ar|er|ir|es|os|as|al|a|e|o|s)$/;

function raiz(palabra: string): string {
  if (/\d/.test(palabra) || palabra.length <= 4) return palabra;
  const corta = palabra.replace(SUFIJOS, '');
  return corta.length >= 4 ? corta : palabra.slice(0, 4);
}

interface Consulta {
  terminos: string[];
  articulos: string[];
  /** Números de ley, decreto, resolución… citados en la consulta. */
  citadas: { tipo: string; numero: string }[];
  estatuto: boolean;
}

export function interpretar(consulta: string): Consulta {
  const plano = aplanar(consulta.normalize('NFC'));
  const estatuto = /\be\.?\s?t\b\.?|estatuto tributario/.test(plano);
  const citadas = [...plano.matchAll(/\b(ley|decreto|resolucion|circular|decision)\s+(?:dian\s+)?(?:n(?:o|ro)?\.?\s*)?0*(\d+)/g)]
    .map(([, tipo, numero]) => ({ tipo, numero }));
  const articulos = [...plano.matchAll(/\barts?(?:iculos?)?\.?\s+(\d[\d.]*(?:-\d+)*)/g)].map((m) => m[1].replace(/\.$/, ''));

  const terminos = new Set<string>();
  const resto = plano
    .replace(/\be\.?\s?t\b\.?|estatuto tributario/g, ' ')
    .replace(/\b(?:ley|decreto|resolucion|circular|decision)\s+(?:dian\s+)?(?:n(?:o|ro)?\.?\s*)?\d+(?:\s*(?:de|del|\/)\s*\d{4})?/g, ' ')
    .replace(/\barts?(?:iculos?)?\.?\s+\d[\d.]*(?:-\d+)*/g, ' ');
  for (const palabra of resto.match(/[a-z0-9]+(?:[.-][0-9]+)*/g) ?? []) {
    if (VACIAS.has(palabra) || (palabra.length < 3 && !/\d/.test(palabra))) continue;
    for (const p of SIGLAS[palabra] ?? [palabra]) terminos.add(raiz(p));
  }
  return { terminos: [...terminos].slice(0, 24), articulos, citadas, estatuto };
}

const esLetra = (c: number) => (c >= 97 && c <= 122) || (c >= 48 && c <= 57);

/** Veces que cada fragmento contiene una palabra que empieza por `raizBuscada`. */
function contar(corpus: Corpus, raizBuscada: string, admitidas: (n: Norma) => boolean): Map<number, number> {
  const veces = new Map<number, number>();
  const exacta = /\d/.test(raizBuscada) || raizBuscada.length <= 3;
  for (const n of corpus.normas) {
    if (!admitidas(n)) continue;
    let f = 0;
    for (let i = n.plano.indexOf(raizBuscada); i !== -1; i = n.plano.indexOf(raizBuscada, i + raizBuscada.length)) {
      if (i > 0 && esLetra(n.plano.charCodeAt(i - 1))) continue;
      if (exacta && esLetra(n.plano.charCodeAt(i + raizBuscada.length))) continue;
      while (f + 1 < n.inicios.length && n.inicios[f + 1] <= i) f++;
      veces.set(n.base + f, (veces.get(n.base + f) ?? 0) + 1);
    }
  }
  return veces;
}

function normaDe(corpus: Corpus, fragmento: number): Norma {
  let a = 0;
  let b = corpus.normas.length - 1;
  while (a < b) {
    const m = (a + b + 1) >> 1;
    if (corpus.normas[m].base <= fragmento) a = m;
    else b = m - 1;
  }
  return corpus.normas[a];
}

const mismo = (a: string | undefined, b: string | number) => (a ?? '').toLowerCase() === String(b).toLowerCase();

export async function buscarNormas(
  consulta: string,
  k: number,
  filtro: FiltroNormas = {},
  carpeta: string = carpetaDeNormas(),
): Promise<FragmentoNorma[]> {
  const corpus = await corpusDe(carpeta);
  const { terminos, articulos, citadas, estatuto } = interpretar(consulta);

  const admitida = (n: Norma) =>
    (!filtro.docType || mismo(n.metadata.type, filtro.docType)) &&
    (!filtro.entity || mismo(n.metadata.entity, filtro.entity)) &&
    (filtro.year === undefined || filtro.year === '' || mismo(n.metadata.year, filtro.year));
  const esCitada = (n: Norma) =>
    (estatuto && n.metadata.type === 'estatuto') ||
    citadas.some((c) => n.metadata.type === c.tipo && (n.metadata.number ?? '').replace(/^0+/, '') === c.numero);

  // Palabras: BM25 con la cobertura ponderada por rareza.
  const puntos = new Map<number, { score: number; cubierto: number }>();
  let peso = 0;
  for (const t of terminos) {
    const veces = contar(corpus, t, admitida);
    const idf = Math.log(1 + (corpus.total - veces.size + 0.5) / (veces.size + 0.5));
    peso += idf;
    for (const [f, tf] of veces) {
      const n = normaDe(corpus, f);
      const j = f - n.base;
      const largo = (n.inicios[j + 1] ?? n.texto.length) - n.inicios[j];
      const p = puntos.get(f) ?? { score: 0, cubierto: 0 };
      p.score += (idf * tf * (K1 + 1)) / (tf + K1 * (1 - B + (B * largo) / corpus.largoMedio));
      p.cubierto += idf;
      puntos.set(f, p);
    }
  }

  // Cita directa («art. 240 E.T.»): el artículo de la norma nombrada es la respuesta.
  const directos = new Set<number>();
  if (articulos.length > 0) {
    const hayCitada = estatuto || citadas.length > 0;
    for (const n of corpus.normas) {
      if (!admitida(n) || (hayCitada ? !esCitada(n) : n.metadata.type !== 'estatuto')) continue;
      n.articulos.forEach((a, j) => {
        if (!a.split(' ').some((x) => articulos.includes(x))) return;
        directos.add(n.base + j);
        if (!puntos.has(n.base + j)) puntos.set(n.base + j, { score: 0, cubierto: 0 });
      });
    }
  }

  // Primero el texto vigente del artículo pedido; sus notas y versiones viejas compiten como lo demás.
  const orden = (c: { directo: boolean; clase: Clase }) => Number(c.directo && c.clase === 'vigente');
  /** El encabezado dice de qué trata el artículo: vale hasta el doble. */
  const enTitulo = (titulo: string) => {
    if (terminos.length === 0) return 1;
    const t = aplanar(titulo);
    return 1 + terminos.filter((x) => t.includes(x)).length / terminos.length;
  };
  const mencionaCitada = (n: Norma, j: number) => {
    const t = n.plano.slice(n.inicios[j], n.inicios[j + 1]);
    return citadas.some((c) => new RegExp(`\\b0*${c.numero}\\b`).test(t));
  };
  const hoy = new Date().getFullYear();
  /** A igual coincidencia, el Estatuto y la norma más reciente. */
  const vigor = (n: Norma) => {
    if (n.metadata.type === 'estatuto') return 1.3;
    const anio = Number(n.metadata.year);
    return anio > 0 ? Math.max(0.6, 1 - (hoy - anio) * 0.015) : 1;
  };
  const candidatos = [...puntos]
    .map(([f, p]) => {
      const n = normaDe(corpus, f);
      const cobertura = peso > 0 ? p.cubierto / peso : 0;
      const directo = directos.has(f);
      const refuerzo = esCitada(n) ? 3 : vigor(n);
      const clase = n.clases[f - n.base];
      return { f, n, clase, cobertura, directo, score: p.score * cobertura * refuerzo * PESO_CLASE[clase] * enTitulo(n.titulos[f - n.base]) };
    })
    .filter((c) => c.directo || c.cobertura >= COBERTURA_MINIMA)
    // Si la norma citada no está en la biblioteca, sólo sirve lo que la menciona.
    .filter((c) => citadas.length === 0 || esCitada(c.n) || mencionaCitada(c.n, c.f - c.n.base))
    .sort((x, y) => orden(y) - orden(x) || y.score - x.score);

  const salida: FragmentoNorma[] = [];
  const vistos = new Set<string>();
  for (const { f, n, clase, cobertura, score } of candidatos) {
    if (salida.length >= k) break;
    const j = f - n.base;
    const cuerpo = n.texto.slice(n.inicios[j], n.inicios[j + 1]).trim();
    const huella = aplanar(cuerpo).replace(/\W+/g, '');
    if (huella.length < 40 || vistos.has(huella)) continue;
    vistos.add(huella);
    const titulo = n.titulos[j];
    salida.push({
      source: n.source,
      docType: n.metadata.type || null,
      entity: n.metadata.entity || null,
      year: n.metadata.year || null,
      prefijo: n.prefijo,
      content: rotular(cuerpo, titulo, clase),
      score,
      clase,
      cobertura,
    });
  }
  return salida;
}

/** Las partes de un artículo largo dicen de cuál vienen, y las que no rigen lo dicen primero. */
function rotular(cuerpo: string, titulo: string, clase: Clase): string {
  if (clase === 'anterior') return `(TEXTO ANTERIOR, NO VIGENTE, de: ${titulo})\n${cuerpo}`;
  if (clase === 'nota') return `(Notas y concordancias de: ${titulo})\n${cuerpo}`;
  return titulo && !cuerpo.replace(/^#+ /, '').startsWith(titulo.slice(0, 40)) ? `(Continúa ${titulo})\n${cuerpo}` : cuerpo;
}

/** Cuántas normas hay y de qué tipo, para el estado del buscador. */
export async function resumenNormas(carpeta: string = carpetaDeNormas()) {
  const { normas, total } = await corpusDe(carpeta);
  const byType: Record<string, number> = {};
  const byEntity: Record<string, number> = {};
  for (const n of normas) {
    const tipo = n.metadata.type || 'unknown';
    const entidad = n.metadata.entity || 'unknown';
    byType[tipo] = (byType[tipo] ?? 0) + n.inicios.length;
    byEntity[entidad] = (byEntity[entidad] ?? 0) + n.inicios.length;
  }
  return { totalDocs: total, byType, byEntity };
}
