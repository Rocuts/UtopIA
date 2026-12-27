/**
 * Inventario criptográfico (CBOM) del repositorio, como dato.
 *
 * Una prueba (`__tests__/crypto-inventory.test.ts`) falla si un archivo de
 * `src` usa criptografía y no aparece aquí, o si aquí queda un archivo que ya
 * no existe. Lectura en prosa: docs/security/CRIPTOGRAFIA_POSCUANTICA.md.
 *
 * No incluye secretos ni nombres de clientes; sí los nombres de las variables,
 * que ya son públicos en `.env.example`.
 */

export type QuantumPosture =
  /** Simétrica o hash con margen suficiente frente a Grover. */
  | 'resistente'
  /** Combina un algoritmo clásico y uno poscuántico. */
  | 'hibrida'
  /** Basada en RSA/ECC: la rompería Shor en un computador cuántico relevante. */
  | 'vulnerable'
  /** No es una garantía de seguridad (identificadores, deduplicación). */
  | 'no_aplica';

export type CryptoPurpose =
  | 'confidencialidad'
  | 'autenticidad'
  | 'integridad'
  | 'contrasenas'
  | 'aleatoriedad'
  | 'identificador';

export interface CryptoAsset {
  id: string;
  use: string;
  purpose: CryptoPurpose;
  algorithm: string;
  /** Archivos del repositorio que lo aplican o lo configuran. */
  files: readonly string[];
  /** Quién ejecuta la criptografía si no es código propio. */
  provider?: string;
  quantum: QuantumPosture;
  /** ¿Lo capturado hoy podría descifrarse mañana? Sólo afecta a confidencialidad. */
  harvestNowDecryptLater: boolean;
  action: string;
}

const VAULT_FILES = [
  'src/lib/security/vault.ts',
  'src/lib/security/pqc/envelope-v2.ts',
  'src/lib/security/pqc/hybrid-kem.ts',
] as const;

export const CRYPTO_INVENTORY: readonly CryptoAsset[] = [
  // ── Datos en reposo ───────────────────────────────────────────────────────
  {
    id: 'vault-v1',
    use: 'Credenciales ERP, secretos de webhook y balances del API sin semilla configurada',
    purpose: 'confidencialidad',
    algorithm: 'AES-256-GCM, clave única UTOPIA_VAULT_KEY',
    files: ['src/lib/security/vault.ts'],
    quantum: 'resistente',
    harvestNowDecryptLater: false,
    action: 'Migrar a v2 al configurar UTOPIA_VAULT_PQ_SEED; v1 se sigue leyendo.',
  },
  {
    id: 'vault-v2',
    use: 'Las mismas columnas con UTOPIA_VAULT_PQ_SEED configurada',
    purpose: 'confidencialidad',
    algorithm:
      'X-Wing (ML-KEM-768 + X25519) + UTOPIA_VAULT_KEY → HKDF-SHA-512 → AES-256-GCM con contexto autenticado',
    files: VAULT_FILES,
    provider: '@noble/post-quantum, @noble/hashes y node:crypto',
    quantum: 'hibrida',
    harvestNowDecryptLater: false,
    action: 'Activar según el runbook; revisar si X-Wing se publica como RFC con cambios.',
  },
  {
    id: 'pgcrypto-columnas',
    use: 'Receta de cifrado por columna, sin importadores de producción',
    purpose: 'confidencialidad',
    algorithm: 'pgcrypto pgp_sym_encrypt y HMAC-SHA-256 para búsqueda',
    files: ['src/lib/security/encryption.ts'],
    provider: 'PostgreSQL pgcrypto',
    quantum: 'resistente',
    harvestNowDecryptLater: false,
    action: 'No usar en código nuevo; si se cifran columnas, usar el vault.',
  },
  {
    id: 'almacenamiento-plataforma',
    use: 'Cifrado de disco de la base de datos y de Vercel Blob',
    purpose: 'confidencialidad',
    algorithm: 'Definido por el proveedor (no verificado en este repositorio)',
    files: ['src/lib/db/client.ts', 'src/app/api/upload/route.ts'],
    provider: 'Neon y Vercel Blob',
    quantum: 'resistente',
    harvestNowDecryptLater: false,
    action: 'Confirmar algoritmo y gestión de claves en la documentación contractual.',
  },

  // ── Datos en tránsito ─────────────────────────────────────────────────────
  {
    id: 'tls-borde',
    use: 'Navegadores y clientes del API hacia la plataforma (intercambio de claves)',
    purpose: 'confidencialidad',
    algorithm: 'TLS 1.3 con X25519MLKEM768 si el cliente lo ofrece; si no, ECDHE clásico',
    files: ['src/proxy.ts', 'next.config.ts'],
    provider: 'Borde de Vercel',
    quantum: 'hibrida',
    harvestNowDecryptLater: true,
    action:
      'Comprobar con scripts/check-pq-tls.ts. Lo capturado de clientes sin soporte híbrido sigue expuesto.',
  },
  {
    id: 'tls-saliente',
    use: 'Llamadas a OpenAI, Tavily, Cohere, Stripe, Resend, ERP, DIAN y webhooks de clientes',
    purpose: 'confidencialidad',
    algorithm: 'TLS de Node (OpenSSL ≥ 3.5 ofrece X25519MLKEM768); decide el servidor remoto',
    files: [
      'src/lib/config/models.ts',
      'src/lib/search/web-search.ts',
      'src/lib/erp/registry.ts',
      'src/lib/scrapers/dian-scraper.ts',
      'src/lib/workflows/webhook-delivery/steps/attempt.ts',
    ],
    provider: 'node:tls y cada servidor remoto',
    quantum: 'vulnerable',
    harvestNowDecryptLater: true,
    action: 'Medir cada host con scripts/check-pq-tls.ts y pedir soporte híbrido a quien falte.',
  },
  {
    id: 'tls-postgres',
    use: 'Conexión a PostgreSQL',
    purpose: 'confidencialidad',
    algorithm: 'TLS 1.3; grupo híbrido si lo admiten Node y el proxy de la base',
    files: ['src/lib/db/client.ts'],
    provider: 'Neon',
    quantum: 'vulnerable',
    harvestNowDecryptLater: true,
    action: 'Medir con scripts/check-pq-tls.ts --postgres y registrar el resultado.',
  },
  {
    id: 'webrtc-voz',
    use: 'Voz en tiempo real del navegador a OpenAI',
    purpose: 'confidencialidad',
    algorithm: 'TLS/DTLS-SRTP negociado por el navegador',
    files: ['src/hooks/useRealtimeAPI.ts', 'src/app/api/realtime/route.ts'],
    provider: 'Navegador y OpenAI',
    quantum: 'vulnerable',
    harvestNowDecryptLater: true,
    action: 'Fuera de nuestro control; tenerlo en cuenta al dictar datos sensibles.',
  },
  {
    id: 'certificados-tls',
    use: 'Identidad de los servidores en TLS',
    purpose: 'autenticidad',
    algorithm: 'ECDSA o RSA de autoridades públicas',
    files: ['next.config.ts'],
    provider: 'Vercel y autoridades de certificación',
    quantum: 'vulnerable',
    harvestNowDecryptLater: false,
    action:
      'Esperar certificados públicos con ML-DSA (FIPS 204). Falsificarlos exige el computador cuántico durante la conexión.',
  },

  // ── Sesiones y contraseñas ────────────────────────────────────────────────
  {
    id: 'contrasenas',
    use: 'Contraseñas de usuarios',
    purpose: 'contrasenas',
    algorithm: 'scrypt (N=16384, r=16, p=1, 64 bytes)',
    files: ['src/lib/auth/config.ts'],
    provider: 'better-auth',
    quantum: 'resistente',
    harvestNowDecryptLater: false,
    action: 'Ninguna. La fortaleza la limita la contraseña, no el algoritmo.',
  },
  {
    id: 'cookies-sesion',
    use: 'Firma de las cookies de sesión',
    purpose: 'autenticidad',
    algorithm: 'HMAC-SHA-256 con BETTER_AUTH_SECRET',
    files: ['src/lib/auth/config.ts'],
    provider: 'better-auth',
    quantum: 'resistente',
    harvestNowDecryptLater: false,
    action: 'Ninguna.',
  },

  // ── Tokens y firmas simétricas ────────────────────────────────────────────
  {
    id: 'llaves-api',
    use: 'Llaves del API: sólo se guarda su HMAC',
    purpose: 'autenticidad',
    algorithm: 'HMAC-SHA-256 con UTOPIA_API_KEY_PEPPER',
    files: ['src/lib/api/keys.ts'],
    quantum: 'resistente',
    harvestNowDecryptLater: false,
    action: 'Ninguna.',
  },
  {
    id: 'webhooks-salientes',
    use: 'Firma de los webhooks a clientes (Standard Webhooks v1) y generación de su secreto',
    purpose: 'autenticidad',
    algorithm: 'HMAC-SHA-256, secreto aleatorio por endpoint',
    files: ['src/lib/api/webhooks.ts'],
    quantum: 'resistente',
    harvestNowDecryptLater: false,
    action: 'Ninguna. No migrar a firmas asimétricas sin una variante poscuántica estándar.',
  },
  {
    id: 'webhooks-stripe',
    use: 'Verificación de los webhooks de Stripe',
    purpose: 'autenticidad',
    algorithm: 'HMAC-SHA-256 con STRIPE_WEBHOOK_SECRET',
    files: ['src/lib/auth/config.ts'],
    provider: '@better-auth/stripe',
    quantum: 'resistente',
    harvestNowDecryptLater: false,
    action: 'Ninguna.',
  },
  {
    id: 'helisa',
    use: 'Firma de solicitudes exigida por el ERP Helisa',
    purpose: 'autenticidad',
    algorithm: 'HMAC-SHA-256 (WebCrypto)',
    files: ['src/lib/erp/providers/helisa.ts'],
    quantum: 'resistente',
    harvestNowDecryptLater: false,
    action: 'Ninguna; la fija el proveedor.',
  },
  {
    id: 'pase-sin-base',
    use: 'Pase de entrada con clave cuando la aplicación trabaja sin base de datos',
    purpose: 'autenticidad',
    algorithm: 'HMAC-SHA-256 con UTOPIA_CLAVE_ACCESO o SHA-256 de una clave aleatoria',
    files: ['src/lib/acceso/pase.ts'],
    quantum: 'resistente',
    harvestNowDecryptLater: false,
    action: 'Usar una clave larga y aleatoria; cambiarla invalida todos los pases.',
  },
  {
    id: 'baja-notificaciones',
    use: 'Enlaces de confirmación y de baja en los correos de notificación',
    purpose: 'autenticidad',
    algorithm: 'HMAC-SHA-256 con UTOPIA_INTERNAL_SECRET',
    files: ['src/lib/notifications/unsubscribe-token.ts'],
    quantum: 'resistente',
    harvestNowDecryptLater: false,
    action: 'Ninguna.',
  },
  {
    id: 'cursores-api',
    use: 'Integridad de los cursores de paginación (no autorizan acceso)',
    purpose: 'integridad',
    algorithm: 'HMAC-SHA-256 truncado a 64 bits con DB_HMAC_KEY',
    files: ['src/lib/api/pagination.ts'],
    quantum: 'resistente',
    harvestNowDecryptLater: false,
    action: 'Ninguna: la autorización depende de la llave, no del cursor.',
  },
  {
    id: 'comparacion-secretos',
    use: 'Comparación en tiempo constante de tokens internos, de cron, admin y webhooks ERP',
    purpose: 'autenticidad',
    algorithm: 'timingSafeEqual sobre secretos compartidos',
    files: [
      'src/lib/security/admin-auth.ts',
      'src/lib/security/cron-auth.ts',
      'src/app/api/notifications/dispatch/route.ts',
      'src/app/api/erp/webhook/[provider]/route.ts',
    ],
    quantum: 'resistente',
    harvestNowDecryptLater: false,
    action: 'Ninguna; usar secretos aleatorios de 256 bits.',
  },

  // ── Firmas ────────────────────────────────────────────────────────────────
  {
    id: 'firma-informes',
    use: 'Firma híbrida de las versiones emitidas de un informe',
    purpose: 'autenticidad',
    algorithm: 'Ed25519 + ML-DSA-65 (FIPS 204); subclaves con HKDF-SHA-256',
    files: ['src/lib/security/pqc/hybrid-signature.ts', 'src/lib/reports/financial-report-store.ts'],
    quantum: 'resistente',
    harvestNowDecryptLater: false,
    action: 'Configurar UTOPIA_SIGNING_SEED en producción; ver docs/security/FIRMA_INFORMES.md.',
  },
  {
    id: 'recibo-archivos',
    use: 'Huella y recibo firmado de cada PDF o Excel descargado, y su comprobación en /verificar',
    purpose: 'autenticidad',
    algorithm: 'SHA-256 de los bytes (WebCrypto en el navegador) y la firma híbrida de firma-informes',
    files: ['src/lib/reports/file-receipt-store.ts', 'src/app/verificar/file-hash.ts'],
    quantum: 'resistente',
    harvestNowDecryptLater: false,
    action: 'Ninguna.',
  },

  // ── Huellas de integridad ─────────────────────────────────────────────────
  {
    id: 'huella-informes',
    use: 'Huella de informes y versiones',
    purpose: 'integridad',
    algorithm: 'SHA-256',
    files: ['src/lib/reports/canonical.ts', 'src/lib/preprocessing/v8-helpers.ts'],
    quantum: 'resistente',
    harvestNowDecryptLater: false,
    action: 'Ninguna. Es una huella: la autoría la acredita la firma híbrida (firma-informes).',
  },
  {
    id: 'constancia-privacidad',
    use: 'Huella del texto de la política autorizada y radicado de las solicitudes',
    purpose: 'identificador',
    algorithm: 'SHA-256 y crypto.randomInt',
    files: ['src/lib/privacy/consentimiento.ts', 'src/lib/privacy/solicitudes.ts'],
    quantum: 'resistente',
    harvestNowDecryptLater: false,
    action: 'Ninguna.',
  },
  {
    id: 'reserva-auditoria',
    use: 'Identificador determinista y token de la reserva de las Partes IV/V',
    purpose: 'identificador',
    algorithm: 'SHA-256 y UUID v4',
    files: ['src/lib/reports/audit-result-slot.ts'],
    quantum: 'resistente',
    harvestNowDecryptLater: false,
    action: 'Ninguna.',
  },
  {
    id: 'cadena-cierres',
    use: 'Huella encadenada de los cierres mensuales',
    purpose: 'integridad',
    algorithm: 'SHA-256 encadenado',
    files: ['src/lib/workflows/monthly-close/steps/period-hash.ts'],
    quantum: 'resistente',
    harvestNowDecryptLater: false,
    action: 'Ninguna.',
  },
  {
    id: 'huella-dian',
    use: 'Detección de cambios en las fuentes de la DIAN',
    purpose: 'integridad',
    algorithm: 'SHA-256',
    files: ['src/lib/scrapers/dian-scraper.ts'],
    quantum: 'resistente',
    harvestNowDecryptLater: false,
    action: 'Ninguna.',
  },

  // ── Identificadores y deduplicación ───────────────────────────────────────
  {
    id: 'deduplicacion',
    use: 'Idempotencia, ETag, movimientos bancarios, caché de sesiones ERP y ancla fiscal',
    purpose: 'identificador',
    algorithm: 'SHA-256, a veces truncado',
    files: [
      'src/lib/api/idempotency.ts',
      'src/lib/api/webhook-endpoints.ts',
      'src/lib/accounting/banking/fingerprint.ts',
      'src/lib/erp/session-store.ts',
      'src/lib/agents/financial/escudo-survival/fiscal-anchor/index.ts',
      'src/components/workspace/PipelineWorkspace.tsx',
    ],
    quantum: 'no_aplica',
    harvestNowDecryptLater: false,
    action: 'Ninguna.',
  },
  {
    id: 'md5-snapshot',
    use: 'Identificador del balance procesado en la bitácora',
    purpose: 'identificador',
    algorithm: 'MD5 (no resiste colisiones ni en computación clásica)',
    files: ['src/lib/pillars/single-source-validator.ts'],
    quantum: 'no_aplica',
    harvestNowDecryptLater: false,
    action: 'No usarlo como prueba de integridad; pasar a SHA-256 cuando se versione el identificador.',
  },
  {
    id: 'aleatorios',
    use: 'Llaves, identificadores públicos, nonce de CSP y rutas de archivos',
    purpose: 'aleatoriedad',
    algorithm: 'Generador criptográfico del sistema (randomBytes, randomUUID)',
    files: [
      'src/lib/api/ids.ts',
      'src/lib/api/encoding.ts',
      'src/lib/workflows/monthly-close/steps/generate-pdf.ts',
      'src/proxy.ts',
    ],
    quantum: 'resistente',
    harvestNowDecryptLater: false,
    action: 'Ninguna.',
  },
];
