/**
 * Traduce los errores de BetterAuth, que llegan en inglés, a una frase que dice
 * qué pasó y qué hacer. Sólo cambia lo que se lee: el flujo no depende de esto.
 */
export type AuthAction = 'login' | 'signup' | 'recover' | 'reset';

export interface AuthError {
  status?: number;
  code?: string;
  message?: string;
}

const T = {
  es: {
    credentials: 'El correo o la contraseña no coinciden. Revíselos o recupere su contraseña.',
    exists: 'Ya hay una cuenta con ese correo. Entre con ella o recupere su contraseña.',
    notAllowed: 'Ese correo no está habilitado para crear una cuenta. Pida acceso al administrador.',
    email: 'El correo no es válido. Revise que esté completo.',
    short: 'La contraseña es muy corta. Use al menos 8 caracteres.',
    long: 'La contraseña es demasiado larga. Use menos caracteres.',
    token: 'El enlace venció o ya se usó. Pida uno nuevo.',
    many: 'Hubo demasiados intentos. Espere unos minutos y vuelva a probar.',
    down: 'El servicio de cuentas no responde. Vuelva a intentarlo en unos minutos.',
    login: 'No se pudo entrar. Vuelva a intentarlo.',
    signup: 'No se pudo crear la cuenta. Vuelva a intentarlo.',
    recover: 'No se pudo pedir el enlace. Vuelva a intentarlo.',
    reset: 'No se pudo guardar la contraseña. Pida un enlace nuevo.',
  },
  en: {
    credentials: 'The email or password is not correct. Check them or reset your password.',
    exists: 'There is already an account with that email. Sign in or reset your password.',
    notAllowed: 'That email is not enabled to create an account. Ask the administrator for access.',
    email: 'The email is not valid. Check that it is complete.',
    short: 'The password is too short. Use at least 8 characters.',
    long: 'The password is too long. Use fewer characters.',
    token: 'The link has expired or was already used. Request a new one.',
    many: 'Too many attempts. Wait a few minutes and try again.',
    down: 'The account service is not responding. Try again in a few minutes.',
    login: 'You could not be signed in. Try again.',
    signup: 'The account could not be created. Try again.',
    recover: 'The link could not be requested. Try again.',
    reset: 'The password could not be saved. Request a new link.',
  },
} as const;

const BY_CODE: Record<string, keyof typeof T.es> = {
  INVALID_EMAIL_OR_PASSWORD: 'credentials',
  USER_ALREADY_EXISTS: 'exists',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'exists',
  INVALID_EMAIL: 'email',
  PASSWORD_TOO_SHORT: 'short',
  PASSWORD_TOO_LONG: 'long',
  INVALID_TOKEN: 'token',
  TOKEN_EXPIRED: 'token',
};

export function describeAuthError(err: AuthError, action: AuthAction, language: 'es' | 'en'): string {
  const t = T[language];
  const known = err.code ? BY_CODE[err.code] : undefined;
  if (known) return t[known];
  if (err.status === 429) return t.many;
  if (err.status === 401 && action === 'login') return t.credentials;
  if (err.status === 403 && action === 'signup') return t.notAllowed;
  if (!err.status || err.status === 404 || err.status >= 500) return t.down;
  return t[action];
}
