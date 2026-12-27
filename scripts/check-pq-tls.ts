// ─── CLI: ¿negocia un host X25519MLKEM768 en TLS 1.3? ───────────────────────
//
//   npx tsx scripts/check-pq-tls.ts utopia.example.com api.openai.com
//   npx tsx scripts/check-pq-tls.ts --postgres ep-xxx-pooler.region.aws.neon.tech
//
// Sólo diagnóstico: abre el saludo TLS y cierra; no envía datos de aplicación
// ni credenciales. Ofrece ÚNICAMENTE el grupo híbrido: si el saludo avanza, el
// host lo admite. Si no, repite con los grupos clásicos para distinguir «sin
// híbrido» de «inaccesible». Requiere un Node con OpenSSL ≥ 3.5.
//
// Mide la conexión desde ESTA máquina: detrás de un proxy que intercepta TLS el
// resultado es el del proxy. Que el host lo admita tampoco prueba que todos sus
// clientes lo usen.
//
// Salida: 0 todos híbridos · 1 alguno sólo clásico · 2 alguno sin conclusión.

import net from 'node:net';
import tls from 'node:tls';

const HYBRID_GROUP = 'X25519MLKEM768';
const CLASSIC_GROUPS = 'X25519:P-256:P-384';
const TIMEOUT_MS = 10_000;
const POSTGRES_PORT = 5432;

/** Mensaje SSLRequest del protocolo de PostgreSQL (longitud 8, código 80877103). */
const PG_SSL_REQUEST = Buffer.from([0, 0, 0, 8, 0x04, 0xd2, 0x16, 0x2f]);

type Handshake =
  | { kind: 'completed'; protocol: string | null; note?: string }
  | { kind: 'rejected'; detail: string }
  | { kind: 'unreachable'; detail: string };

function openSocket(host: string, port: number, postgres: boolean): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host, port });
    const fail = (err: Error) => {
      socket.destroy();
      reject(err);
    };
    socket.setTimeout(TIMEOUT_MS, () => fail(new Error('tiempo de espera agotado')));
    socket.once('error', fail);
    socket.once('connect', () => {
      if (!postgres) return resolve(socket);
      socket.once('data', (reply) => {
        if (reply.toString('latin1') === 'S') resolve(socket);
        else fail(new Error('el servidor PostgreSQL no ofrece TLS'));
      });
      socket.write(PG_SSL_REQUEST);
    });
  });
}

/** Errores de confianza en el certificado: llegan DESPUÉS de acordar el grupo. */
function isCertificateError(code: string | undefined): boolean {
  return /CERT|SIGNATURE|ISSUER|ALTNAME/.test(code ?? '');
}

async function handshake(
  host: string,
  port: number,
  groups: string,
  postgres: boolean,
): Promise<Handshake> {
  let socket: net.Socket;
  try {
    socket = await openSocket(host, port, postgres);
  } catch (err) {
    return { kind: 'unreachable', detail: (err as Error).message };
  }
  return new Promise((resolve) => {
    const done = (result: Handshake) => {
      socket.destroy();
      resolve(result);
    };
    try {
      const secure = tls.connect({
        socket,
        servername: net.isIP(host) ? undefined : host,
        minVersion: 'TLSv1.3',
        ecdhCurve: groups,
      });
      secure.setTimeout(TIMEOUT_MS, () =>
        done({ kind: 'unreachable', detail: 'tiempo de espera agotado' }),
      );
      secure.once('secureConnect', () =>
        done({ kind: 'completed', protocol: secure.getProtocol() }),
      );
      secure.once('error', (err: NodeJS.ErrnoException) => {
        if (isCertificateError(err.code)) {
          done({ kind: 'completed', protocol: 'TLSv1.3', note: `certificado: ${err.code}` });
        } else if (err.code?.startsWith('ERR_SSL')) {
          done({ kind: 'rejected', detail: err.code });
        } else {
          done({ kind: 'unreachable', detail: err.code ?? err.message });
        }
      });
    } catch (err) {
      // OpenSSL local sin el grupo: no dice nada del host.
      done({ kind: 'unreachable', detail: `este Node no admite el grupo: ${(err as Error).message}` });
    }
  });
}

async function check(target: string, postgres: boolean): Promise<0 | 1 | 2> {
  const [host, portText] = target.split(':');
  const port = Number(portText ?? (postgres ? POSTGRES_PORT : 443));
  const label = `${host}:${port}`;

  const hybrid = await handshake(host, port, HYBRID_GROUP, postgres);
  if (hybrid.kind === 'completed') {
    console.log(`✔ ${label} negocia ${HYBRID_GROUP}${hybrid.note ? ` (${hybrid.note})` : ''}`);
    return 0;
  }
  const classic = await handshake(host, port, CLASSIC_GROUPS, postgres);
  if (hybrid.kind === 'rejected' && classic.kind === 'completed') {
    console.log(`✖ ${label} responde en TLS 1.3 sólo con intercambio clásico`);
    return 1;
  }
  const detail = classic.kind === 'completed' ? hybrid.detail : classic.detail;
  console.log(`? ${label} sin conclusión: ${detail}`);
  return 2;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const postgres = args.includes('--postgres');
  const targets = args.filter((a) => !a.startsWith('--'));
  if (targets.length === 0) {
    console.error('Uso: npx tsx scripts/check-pq-tls.ts [--postgres] <host[:puerto]> …');
    process.exitCode = 2;
    return;
  }
  console.log(`Node ${process.version}, OpenSSL ${process.versions.openssl}`);
  let worst = 0;
  for (const target of targets) worst = Math.max(worst, await check(target, postgres));
  process.exitCode = worst;
}

void main();
