import { ImageResponse } from 'next/og';

/** Imagen que se ve al compartir el enlace (WhatsApp, LinkedIn, correo). */
export const alt = '1+1, contabilidad e impuestos para empresas colombianas';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: 72,
          background: '#1A1611',
          color: '#FCFBF8',
        }}
      >
        <div style={{ display: 'flex', fontSize: 56, letterSpacing: -1 }}>
          1<span style={{ color: '#E6D19A' }}>+</span>1
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', fontSize: 104, lineHeight: 1, letterSpacing: -5 }}>
          <span>Contabilidad</span>
          <span>e impuestos</span>
          <span>que cuadran</span>
        </div>
        <div style={{ display: 'flex', fontSize: 30, color: '#D1C9B8' }}>
          Informe NIIF, conciliación de renta y respuesta a la DIAN
        </div>
      </div>
    ),
    size,
  );
}
