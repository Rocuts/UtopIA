import 'server-only';
import { NextRequest, NextResponse } from 'next/server';
import { verifyUnsubscribeToken } from '@/lib/notifications/unsubscribe-token';
import * as repo from '@/lib/notifications/repository';

// ---------------------------------------------------------------------------
// /api/notifications/unsubscribe?token=X&id=subscriptionId
//
// Pública: autoriza la firma del enlace, que sólo llega al buzón del
// destinatario. GET muestra el botón y POST da la baja: los filtros de correo
// abren solos los enlaces de un mensaje y no deben dar de baja a nadie.
// ---------------------------------------------------------------------------

function htmlPage(title: string, body: string, success: boolean, action = ''): NextResponse {
  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}, 1+1</title>
  <style>
    body {
      margin: 0;
      padding: 48px 20px;
      background: #ffffff;
      color: #1a1a1a;
      font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
      line-height: 1.6;
    }
    main { max-width: 34rem; margin: 0 auto; }
    h1 { font-size: 24px; font-weight: 500; margin: 0 0 12px; }
    p { margin: 0; }
    button {
      margin-top: 24px;
      padding: 10px 16px;
      border: 0;
      background: #1a1a1a;
      color: #ffffff;
      font: inherit;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <main>
    <h1>${title}</h1>
    <p>${body}</p>
    ${action}
  </main>
</body>
</html>`;

  return new NextResponse(html, {
    status: success ? 200 : 400,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

/** Id de la suscripción si el enlace trae su firma; si no, la página que lo explica. */
function readLink(req: NextRequest): { id: string } | { page: NextResponse } {
  const token = req.nextUrl.searchParams.get('token');
  const id = req.nextUrl.searchParams.get('id');
  if (!token || !id) {
    return {
      page: htmlPage(
        'El enlace está incompleto',
        'Al enlace le falta una parte. Ábralo de nuevo desde el correo.',
        false,
      ),
    };
  }
  if (!verifyUnsubscribeToken(id, token)) {
    return {
      page: htmlPage(
        'El enlace no es válido',
        'Ábralo de nuevo desde el correo, o pida a la empresa que lo quite de su lista de avisos.',
        false,
      ),
    };
  }
  return { id };
}

export async function GET(req: NextRequest) {
  const link = readLink(req);
  if ('page' in link) return link.page;
  // Sin `action`: el formulario vuelve a esta misma dirección, con su firma.
  return htmlPage(
    'Dejar de recibir avisos',
    'Su correo saldrá de la lista de avisos de la empresa.',
    true,
    '<form method="post"><button type="submit">Dejar de recibirlos</button></form>',
  );
}

export async function POST(req: NextRequest) {
  const link = readLink(req);
  if ('page' in link) return link.page;

  try {
    // Si la suscripción ya no existe, el resultado que pidió la persona es el mismo.
    const sub = await repo.findSubscriptionById(link.id);
    if (sub) await repo.updateSubscriptionActive(link.id, sub.workspaceId, false);
    return htmlPage(
      'Ya no recibirá estos avisos',
      'Su correo se quitó de la lista de avisos de la empresa. Si cambia de opinión, pídale que lo agregue de nuevo.',
      true,
    );
  } catch (err) {
    console.error('[api/notifications/unsubscribe] error', err);
    return htmlPage('No se pudo procesar la baja', 'Vuelva a abrir el enlace en unos minutos.', false);
  }
}
