import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import Script from 'next/script';
import { GeistMono } from 'geist/font/mono';
import { GeistSans } from 'geist/font/sans';
import { Zalando_Sans } from 'next/font/google';
import './globals.css';
import SmoothScroll from '@/components/layout/SmoothScroll';
import { LanguageProvider } from '@/context/LanguageContext';
import { ThemeProvider, THEME_INIT_SCRIPT } from '@/components/providers/ThemeProvider';
import { DensityProvider, DENSITY_INIT_SCRIPT } from '@/components/providers/DensityProvider';

const zalando = Zalando_Sans({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-zalando',
  adjustFontFallback: false,
  display: 'swap',
});

const SITE_URL = 'https://utopia-ai.co';
const SITE_NAME = '1+1';
const DESCRIPTION =
  'Suba el balance de prueba de su empresa y prepare el informe NIIF, la conciliación de renta y el borrador de respuesta a la DIAN.';

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: 'var(--n-0)' },
    { media: '(prefers-color-scheme: dark)', color: '#0A0907' },
  ],
  colorScheme: 'light dark',
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  title: {
    default: '1+1, contabilidad e impuestos para empresas colombianas',
    template: '%s · 1+1',
  },
  description: DESCRIPTION,
  metadataBase: new URL(SITE_URL),
  applicationName: SITE_NAME,
  generator: 'Next.js',
  referrer: 'origin-when-cross-origin',
  authors: [{ name: '1+1', url: SITE_URL }],
  creator: '1+1',
  publisher: '1+1',
  category: 'Business & Finance',
  classification: 'Programa de contabilidad, impuestos, auditoría y valoración',
  keywords: [
    '1+1',
    'contabilidad',
    'NIIF',
    'DIAN',
    'Colombia',
    'asesoría tributaria',
    'planeación fiscal',
    'valoración empresarial',
    'defensa DIAN',
    'devolución saldos a favor',
    'precios de transferencia',
    'due diligence',
    'revisoría fiscal',
    'conciliación fiscal',
    'Estatuto Tributario',
    'SuperSociedades',
    'CTCP',
    'UGPP',
  ],
  alternates: {
    canonical: '/',
    languages: {
      'es-CO': SITE_URL,
      'en-US': SITE_URL,
      'x-default': SITE_URL,
    },
  },
  openGraph: {
    title: '1+1, contabilidad e impuestos que cuadran',
    description: DESCRIPTION,
    url: SITE_URL,
    siteName: SITE_NAME,
    locale: 'es_CO',
    alternateLocale: 'en_US',
    type: 'website',
    countryName: 'Colombia',
  },
  twitter: {
    card: 'summary_large_image',
    title: '1+1, contabilidad e impuestos que cuadran',
    description: DESCRIPTION,
  },
  robots: {
    index: true,
    follow: true,
    nocache: false,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  other: {
    'DC.language': 'es-CO',
    'DC.coverage': 'Colombia',
  },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const nonce = (await headers()).get('x-nonce') ?? '';
  // Datos para buscadores: sólo lo que el producto es y hace. Sin precio, sede ni
  // servicios profesionales, que no están respaldados en ninguna parte.
  const structuredData = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SoftwareApplication',
        '@id': `${SITE_URL}#app`,
        name: SITE_NAME,
        alternateName: 'UnoMasUno',
        description: DESCRIPTION,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        url: SITE_URL,
        inLanguage: ['es-CO', 'en-US'],
        publisher: { '@id': `${SITE_URL}#organization` },
        audience: {
          '@type': 'Audience',
          audienceType: 'Contadores, tributaristas y empresas colombianas',
          geographicArea: { '@type': 'Country', name: 'Colombia' },
        },
        featureList: [
          'Informe NIIF a partir del balance de prueba',
          'Conciliación fiscal',
          'Borrador de respuesta a requerimientos de la DIAN',
          'Solicitudes de devolución de saldos a favor',
          'Planeación tributaria',
          'Precios de transferencia',
          'Valoración de empresas',
          'Debida diligencia contable',
        ],
      },
      {
        '@type': 'Organization',
        '@id': `${SITE_URL}#organization`,
        name: SITE_NAME,
        alternateName: 'UnoMasUno',
        url: SITE_URL,
        logo: { '@type': 'ImageObject', url: `${SITE_URL}/logo-modern.png` },
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}#website`,
        url: SITE_URL,
        name: SITE_NAME,
        inLanguage: 'es-CO',
        publisher: { '@id': `${SITE_URL}#organization` },
      },
    ],
  };

  return (
    <html
      lang="es-CO"
      className={`${GeistSans.variable} ${GeistMono.variable} ${zalando.variable} antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-screen font-sans">
        {/* Pre-hydration theme/density resolvers via next/script with
            `beforeInteractive` strategy: Next 16 + React 19 prohíben <script>
            inline en componentes (no ejecutan en client). `Script` con esa
            estrategia se inyecta antes del bundle cliente y previene FOUC. */}
        <Script
          id="theme-init"
          strategy="beforeInteractive"
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }}
        />
        <Script
          id="density-init"
          strategy="beforeInteractive"
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: DENSITY_INIT_SCRIPT }}
        />
        <script
          nonce={nonce}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
        <ThemeProvider>
          <DensityProvider>
            <LanguageProvider>
              <SmoothScroll>{children}</SmoothScroll>
            </LanguageProvider>
          </DensityProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
