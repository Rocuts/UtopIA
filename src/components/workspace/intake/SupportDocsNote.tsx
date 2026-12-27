/**
 * Dónde se adjuntan los documentos de soporte. Este formulario no los sube:
 * abre una consulta y es la consulta la que recibe los archivos.
 */
export function SupportDocsNote({
  title,
  documents,
  children,
}: {
  title: string;
  documents: string;
  children: string;
}) {
  return (
    <div className="border-t border-n-200 pt-5">
      <h4 className="text-md font-semibold text-n-1000">{title}</h4>
      <p className="mt-1 text-sm leading-body text-n-700">
        {documents}. {children}
      </p>
    </div>
  );
}
