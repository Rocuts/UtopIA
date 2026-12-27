import * as React from 'react';

export interface ConfirmSubscriptionEmailProps {
  /** Nombre de la empresa, ya depurado; `null` si no lo ha registrado. */
  companyName: string | null;
  confirmUrl: string;
}

/** Pide al destinatario que acepte los avisos. Sin su clic no se le envía ninguno. */
export function ConfirmSubscriptionEmail({
  companyName,
  confirmUrl,
}: ConfirmSubscriptionEmailProps): React.ReactElement {
  const company = companyName ? `La empresa ${companyName}` : 'Una empresa que usa 1+1';
  const text = { margin: '0 0 16px', fontSize: '15px', lineHeight: 1.6 };
  return (
    <html lang="es">
      <head>
        <meta charSet="utf-8" />
        <title>Confirme que quiere recibir estos avisos</title>
      </head>
      <body style={{ margin: 0, padding: '32px 16px', background: '#ffffff', color: '#1a1a1a', fontFamily: 'Arial, sans-serif' }}>
        <div style={{ maxWidth: '520px' }}>
          <h1 style={{ margin: '0 0 16px', fontSize: '20px' }}>Confirme que quiere recibir estos avisos</h1>
          <p style={text}>
            {company} registró este correo para recibir avisos de su contabilidad: cierres de período y
            hallazgos en los asientos.
          </p>
          <p style={text}>
            <a
              href={confirmUrl}
              style={{ display: 'inline-block', padding: '10px 20px', background: '#1a1a1a', color: '#ffffff', textDecoration: 'none', borderRadius: '6px', fontWeight: 700, fontSize: '14px' }}
            >
              Revisar y confirmar
            </a>
          </p>
          <p style={{ ...text, margin: 0, fontSize: '13px', color: '#555555' }}>
            El enlace vence en 7 días. Si no espera estos avisos, no haga nada: sin su confirmación no se envía
            ninguno.
          </p>
        </div>
      </body>
    </html>
  );
}
