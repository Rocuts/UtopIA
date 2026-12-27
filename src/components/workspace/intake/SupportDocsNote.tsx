import { Info } from 'lucide-react';

/**
 * Dónde se adjuntan los documentos de soporte. Este paso no los sube: el
 * asistente abre un chat y es el chat el que procesa los archivos.
 */
export function SupportDocsNote({ documents, children }: { documents: string; children: string }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-n-200 bg-n-50 p-4">
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-gold-600" aria-hidden="true" />
      <div>
        <p className="text-sm font-medium text-n-900">{documents}</p>
        <p className="mt-1 text-xs leading-relaxed text-n-700">{children}</p>
      </div>
    </div>
  );
}
