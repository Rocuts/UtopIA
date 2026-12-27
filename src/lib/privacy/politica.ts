// ---------------------------------------------------------------------------
// Política de tratamiento de datos personales — contenido y versión.
//
// Fuente única del texto de /privacidad y de la versión que se guarda como
// prueba de la autorización. Todo cambio SUSTANCIAL (identidad del responsable,
// finalidades, encargados) obliga a subir VERSION_BASE: la autorización previa
// deja de estar al día y se vuelve a pedir (Decreto 1377/2013, art. 5).
//
// Este texto describe lo que HACE el código. Al integrar un proveedor nuevo o
// cambiar una finalidad, se actualiza aquí en el mismo cambio.
// ---------------------------------------------------------------------------

import type { ResponsableTratamiento } from './responsable';
import { responsableCompleto } from './responsable';

export type Idioma = 'es' | 'en';

const VERSION_BASE = '2026-12-27';
/** Entrada en vigencia del texto (Decreto 1377/2013, art. 13). */
export const POLITICA_VIGENTE_DESDE = '2026-12-27';

/**
 * Sin los datos del responsable la versión lleva el sufijo «provisional»: al
 * configurarlos cambia la versión y la autorización se vuelve a pedir, porque
 * autorizar a un responsable no identificado no informa lo que exige el art. 12
 * de la Ley 1581.
 */
export function versionPolitica(r: ResponsableTratamiento): string {
  return responsableCompleto(r) ? VERSION_BASE : `${VERSION_BASE}-provisional`;
}

export interface Finalidad {
  id: string;
  es: string;
  en: string;
}

export const FINALIDADES: readonly Finalidad[] = [
  {
    id: 'cuenta',
    es: 'Crear y administrar su cuenta, autenticar el acceso y mantener la sesión.',
    en: 'Create and manage your account, authenticate access and keep your session.',
  },
  {
    id: 'servicio_contable',
    es: 'Prestar el servicio: procesar balances, soportes, extractos, nómina y terceros que usted carga o conecta desde su ERP, y generar informes contables, tributarios y financieros.',
    en: 'Provide the service: process trial balances, supporting documents, bank statements, payroll and third-party data that you upload or connect from your ERP, and produce accounting, tax and financial reports.',
  },
  {
    id: 'analisis_ia',
    es: 'Analizar con inteligencia artificial el contenido que usted envía (texto, archivos, imágenes y voz) para responder consultas y redactar borradores.',
    en: 'Analyse with artificial intelligence the content you submit (text, files, images and voice) to answer questions and draft documents.',
  },
  {
    id: 'notificaciones',
    es: 'Enviar correos del servicio: restablecimiento de contraseña y los avisos que usted active.',
    en: 'Send service emails: password reset and the alerts you turn on.',
  },
  {
    id: 'facturacion',
    es: 'Gestionar la suscripción y los pagos, si contrata un plan.',
    en: 'Manage your subscription and payments, if you purchase a plan.',
  },
  {
    id: 'seguridad',
    es: 'Proteger la plataforma: registro de actividad, límites de uso y detección de errores.',
    en: 'Protect the platform: activity log, usage limits and error detection.',
  },
  {
    id: 'cumplimiento',
    es: 'Atender consultas y reclamos de los titulares, y cumplir deberes legales de conservación y requerimientos de autoridad.',
    en: 'Handle data subject queries and claims, and comply with statutory retention duties and requests from authorities.',
  },
];

interface Bilingue {
  es: string;
  en: string;
}

export interface Encargado {
  nombre: string;
  pais: Bilingue;
  uso: Bilingue;
  /** false = sólo recibe datos si la función está activa o el titular la usa. */
  siempre: boolean;
}

const EEUU: Bilingue = { es: 'Estados Unidos', en: 'United States' };
const POR_CONFIRMAR: Bilingue = {
  es: 'Según la región contratada (pendiente de confirmar)',
  en: 'Depends on the contracted region (to be confirmed)',
};

/** Proveedores que el código invoca de verdad (ver docs/PROTECCION_DE_DATOS.md). */
export const ENCARGADOS: readonly Encargado[] = [
  {
    nombre: 'OpenAI',
    pais: EEUU,
    uso: {
      es: 'Modelos de lenguaje, lectura de documentos e imágenes, voz e índices de búsqueda. Recibe el contenido que usted envía a análisis. En el chat de texto se intenta ocultar antes identificadores reconocibles (NIT, cédula, correo, teléfono); los informes, archivos, imágenes y voz se envían sin esa máscara.',
      en: 'Language models, document and image reading, voice and search indexes. Receives the content you submit for analysis. In text chat we try to mask recognisable identifiers first (NIT, ID number, email, phone); reports, files, images and voice are sent without that mask.',
    },
    siempre: true,
  },
  {
    nombre: 'Vercel',
    pais: EEUU,
    uso: {
      es: 'Alojamiento de la aplicación, registros técnicos y almacenamiento de archivos grandes y fotos de soportes.',
      en: 'Application hosting, technical logs and storage of large files and photos of supporting documents.',
    },
    siempre: true,
  },
  {
    nombre: 'Neon',
    pais: POR_CONFIRMAR,
    uso: {
      es: 'Base de datos: cuentas, libros, terceros, informes y registros de actividad.',
      en: 'Database: accounts, ledgers, third parties, reports and activity logs.',
    },
    siempre: true,
  },
  {
    nombre: 'Tavily',
    pais: POR_CONFIRMAR,
    uso: {
      es: 'Búsqueda web de normativa. Recibe el texto de la búsqueda.',
      en: 'Web search for regulations. Receives the search text.',
    },
    siempre: false,
  },
  {
    nombre: 'Cohere',
    pais: POR_CONFIRMAR,
    uso: {
      es: 'Ordena los resultados de la búsqueda normativa. Recibe el texto de la consulta.',
      en: 'Ranks regulatory search results. Receives the query text.',
    },
    siempre: false,
  },
  {
    nombre: 'Resend',
    pais: POR_CONFIRMAR,
    uso: {
      es: 'Envío de correos del servicio. Recibe su nombre, su correo y el contenido del aviso.',
      en: 'Delivers service emails. Receives your name, email address and the message content.',
    },
    siempre: false,
  },
  {
    nombre: 'Stripe',
    pais: POR_CONFIRMAR,
    uso: {
      es: 'Suscripciones y pagos. Los datos de la tarjeta se entregan a Stripe; la plataforma no los guarda.',
      en: 'Subscriptions and payments. Card details go to Stripe; the platform does not store them.',
    },
    siempre: false,
  },
  {
    nombre: 'Upstash',
    pais: POR_CONFIRMAR,
    uso: {
      es: 'Control de límites de uso. Recibe la dirección IP.',
      en: 'Usage limit control. Receives the IP address.',
    },
    siempre: false,
  },
];

export interface SeccionPolitica {
  id: string;
  titulo: string;
  parrafos: string[];
  lista?: string[];
}

/** Secciones de texto. Responsable, finalidades y encargados se pintan aparte. */
export function seccionesPolitica(idioma: Idioma): SeccionPolitica[] {
  return idioma === 'es' ? ES : EN;
}

const ES: SeccionPolitica[] = [
  {
    id: 'papel',
    titulo: 'Qué papel cumplimos',
    parrafos: [
      'Sobre los datos de su cuenta (nombre, correo, sesiones, preferencias) actuamos como responsables del tratamiento.',
      'Sobre los datos de otras personas que usted incluye en su contabilidad (clientes, proveedores, empleados, socios) el responsable es usted o su empresa, y nosotros actuamos como encargados: los tratamos por cuenta suya para prestar el servicio. Le corresponde a usted contar con la autorización de esas personas o con otra base legal.',
    ],
  },
  {
    id: 'datos',
    titulo: 'Qué datos tratamos',
    parrafos: ['Según lo que use de la plataforma:'],
    lista: [
      'Cuenta: nombre, correo, contraseña (guardada como resumen criptográfico) y sesiones con dirección IP y navegador.',
      'Empresa: razón social, NIT, y nombres y tarjeta profesional de quienes firman los informes.',
      'Contabilidad: asientos, terceros con identificación, dirección, correo y teléfono, cuentas y extractos bancarios, activos y cierres.',
      'Contabilidad pyme: fotos de cuadernos y soportes, renglones extraídos, y personas del negocio con su salario, EPS, AFP y ARL.',
      'Informes generados, y archivos que usted adjunta a una reparación o remite por la API.',
      'Integraciones: credenciales de su ERP, guardadas cifradas en el servidor. El navegador también conserva una copia local de sus conexiones.',
      'Conversaciones del chat: se guardan en su navegador, no en nuestra base de datos.',
      'Registros técnicos: actividad, dirección IP, navegador y consumo de los modelos.',
    ],
  },
  {
    id: 'sensibles',
    titulo: 'Datos sensibles y de menores',
    parrafos: [
      'No pedimos datos sensibles ni datos de niños, niñas o adolescentes. La afiliación a seguridad social de un trabajador puede relacionarse con su salud: inclúyala sólo si la necesita para la nómina. Nadie está obligado a autorizar el tratamiento de datos sensibles.',
      'Si usa la función de voz, el audio se envía a OpenAI para procesarlo en tiempo real. No la usamos para identificar a la persona por su voz.',
    ],
  },
  {
    id: 'ia',
    titulo: 'Inteligencia artificial y decisiones automatizadas',
    parrafos: [
      'Los análisis, borradores, alertas, clasificaciones e informes se producen con modelos de inteligencia artificial y reglas automáticas. Pueden contener errores: un contador público debe revisarlos antes de usarlos o presentarlos.',
      'La plataforma no toma decisiones sobre usted que produzcan efectos jurídicos, ni concede o niega servicios a partir de un perfil automatizado. Puede pedir que una persona revise un resultado o le explique cómo se obtuvo.',
      'La plataforma no usa su información para entrenar modelos propios. El uso que haga cada proveedor se rige por su contrato y sus condiciones.',
    ],
  },
  {
    id: 'derechos',
    titulo: 'Sus derechos',
    parrafos: ['El artículo 8 de la Ley 1581 de 2012 le reconoce el derecho a:'],
    lista: [
      'Conocer, actualizar y rectificar sus datos.',
      'Pedir prueba de la autorización que otorgó.',
      'Saber qué uso se ha dado a sus datos.',
      'Presentar quejas ante la Superintendencia de Industria y Comercio, después de agotar la consulta o el reclamo ante nosotros.',
      'Revocar la autorización o pedir la supresión de sus datos, salvo que exista un deber legal o contractual de conservarlos.',
      'Acceder gratis a los datos que hayan sido objeto de tratamiento.',
    ],
  },
  {
    id: 'procedimiento',
    titulo: 'Cómo ejercerlos',
    parrafos: [
      'Con su cuenta abierta, entre a Ajustes, «Privacidad y datos»: puede descargar sus datos, radicar una consulta o un reclamo, revocar la autorización y pedir la supresión. También puede escribir al correo del responsable, si aparece arriba.',
      'Consultas: respondemos en máximo diez (10) días hábiles. Si no alcanzamos, le informamos el motivo y la nueva fecha, que no pasa de cinco (5) días hábiles después del primer vencimiento (Ley 1581 de 2012, art. 14).',
      'Reclamos, revocatorias y supresiones: respondemos en máximo quince (15) días hábiles desde el día siguiente al recibo. Si no alcanzamos, le informamos el motivo y la nueva fecha, que no pasa de ocho (8) días hábiles después del primer vencimiento (Ley 1581 de 2012, art. 15).',
    ],
  },
  {
    id: 'conservacion',
    titulo: 'Cuánto tiempo conservamos los datos',
    parrafos: [
      'Los datos de la cuenta se conservan mientras la cuenta esté abierta.',
      'Los libros, comprobantes, soportes, extractos, nómina e informes no se borran dentro del plazo legal, aunque pida la supresión: el artículo 28 de la Ley 962 de 2005 exige conservar los libros y papeles del comerciante diez años desde el último asiento, documento o comprobante, y el artículo 632 del Estatuto Tributario (con el artículo 46 de la Ley 962 de 2005) exige conservar los soportes tributarios. Antes de ejecutar la supresión le mostramos qué se conserva y por qué.',
      'La prueba de su autorización y de los trámites que radique también se conserva.',
    ],
  },
  {
    id: 'transferencia',
    titulo: 'Tratamiento fuera de Colombia',
    parrafos: [
      'Los proveedores de la lista tratan datos fuera de Colombia, entre otros países en Estados Unidos, que la Superintendencia de Industria y Comercio incluye entre los que ofrecen un nivel adecuado de protección (Circular Externa 005 de 2017). Tratan los datos por cuenta nuestra y para las finalidades de esta política.',
    ],
  },
  {
    id: 'seguridad',
    titulo: 'Seguridad',
    parrafos: [
      'Los datos viajan cifrados (HTTPS). Las credenciales de ERP y los secretos de integraciones se guardan cifrados en el servidor. El acceso se separa por empresa.',
      'El servicio no ofrece cifrado de extremo a extremo: el servidor y los proveedores de la lista leen el contenido para poder procesarlo.',
      'Si ocurre un incidente que ponga en riesgo sus datos, lo reportamos a la Superintendencia de Industria y Comercio.',
    ],
  },
];

const EN: SeccionPolitica[] = [
  {
    id: 'papel',
    titulo: 'Our role',
    parrafos: [
      'For your account data (name, email, sessions, preferences) we act as the data controller.',
      'For data about other people that you include in your books (customers, suppliers, employees, partners), you or your company are the controller and we act as processor: we handle it on your behalf to provide the service. You are responsible for having those people’s authorisation or another legal basis.',
    ],
  },
  {
    id: 'datos',
    titulo: 'Data we process',
    parrafos: ['Depending on what you use:'],
    lista: [
      'Account: name, email, password (stored as a cryptographic hash) and sessions with IP address and browser.',
      'Company: legal name, NIT, and names and professional licence of the people who sign reports.',
      'Accounting: journal entries, third parties with ID, address, email and phone, bank accounts and statements, assets and closings.',
      'Small-business books: photos of notebooks and receipts, extracted lines, and people in the business with their salary, EPS, AFP and ARL.',
      'Generated reports, and files you attach to a repair session or send through the API.',
      'Integrations: your ERP credentials, stored encrypted on the server. Your browser also keeps a local copy of your connections.',
      'Chat conversations: stored in your browser, not in our database.',
      'Technical logs: activity, IP address, browser and model usage.',
    ],
  },
  {
    id: 'sensibles',
    titulo: 'Sensitive data and minors',
    parrafos: [
      'We do not ask for sensitive data or data about minors. A worker’s social security affiliation may relate to health: include it only if you need it for payroll. No one is required to authorise the processing of sensitive data.',
      'If you use voice, the audio is sent to OpenAI for real-time processing. We do not use it to identify a person by their voice.',
    ],
  },
  {
    id: 'ia',
    titulo: 'Artificial intelligence and automated decisions',
    parrafos: [
      'Analyses, drafts, alerts, classifications and reports are produced with artificial intelligence models and automatic rules. They may contain errors: a certified public accountant must review them before they are used or filed.',
      'The platform does not make decisions about you that have legal effects, nor does it grant or deny services based on an automated profile. You may ask for a person to review a result or explain how it was obtained.',
      'The platform does not use your information to train its own models. Each provider’s use is governed by its contract and terms.',
    ],
  },
  {
    id: 'derechos',
    titulo: 'Your rights',
    parrafos: ['Article 8 of Law 1581 of 2012 gives you the right to:'],
    lista: [
      'Know, update and correct your data.',
      'Request proof of the authorisation you gave.',
      'Know how your data has been used.',
      'File complaints with the Superintendence of Industry and Commerce, after first submitting the query or claim to us.',
      'Withdraw your authorisation or request erasure, unless there is a legal or contractual duty to keep the data.',
      'Access, free of charge, the data that has been processed.',
    ],
  },
  {
    id: 'procedimiento',
    titulo: 'How to exercise them',
    parrafos: [
      'While signed in, open Settings, “Privacy and data”: you can download your data, submit a query or claim, withdraw your authorisation and request erasure. You can also write to the controller’s email address, if shown above.',
      'Queries: we answer within ten (10) business days. If we cannot, we tell you why and the new date, no later than five (5) business days after the first deadline (Law 1581 of 2012, art. 14).',
      'Claims, withdrawals and erasures: we answer within fifteen (15) business days from the day after receipt. If we cannot, we tell you why and the new date, no later than eight (8) business days after the first deadline (Law 1581 of 2012, art. 15).',
    ],
  },
  {
    id: 'conservacion',
    titulo: 'How long we keep data',
    parrafos: [
      'Account data is kept while the account is open.',
      'Ledgers, vouchers, supporting documents, bank statements, payroll and reports are not deleted within the statutory period, even if you request erasure: article 28 of Law 962 of 2005 requires merchants’ books and papers to be kept for ten years from the last entry, document or voucher, and article 632 of the Tax Code (with article 46 of Law 962 of 2005) requires tax support to be kept. Before you carry out the erasure we show you what is kept and why.',
      'Proof of your authorisation and of the requests you submit is also kept.',
    ],
  },
  {
    id: 'transferencia',
    titulo: 'Processing outside Colombia',
    parrafos: [
      'The listed providers process data outside Colombia, in the United States among other countries. The Superintendence of Industry and Commerce lists the United States as offering an adequate level of protection (External Circular 005 of 2017). They process the data on our behalf and for the purposes in this policy.',
    ],
  },
  {
    id: 'seguridad',
    titulo: 'Security',
    parrafos: [
      'Data travels encrypted (HTTPS). ERP credentials and integration secrets are stored encrypted on the server. Access is separated by company.',
      'The service does not offer end-to-end encryption: the server and the listed providers read the content in order to process it.',
      'If an incident puts your data at risk, we report it to the Superintendence of Industry and Commerce.',
    ],
  },
];
