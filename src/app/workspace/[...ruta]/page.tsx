import { notFound } from 'next/navigation';

/** Una URL inexistente de /workspace usa el 404 del workspace, dentro del shell. */
export default function RutaInexistente() {
  notFound();
}
