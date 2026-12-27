# Criptografía poscuántica

Estado al 27 de diciembre de 2026. El detalle por archivo está, como dato, en
[`src/lib/security/crypto-inventory.ts`](../../src/lib/security/crypto-inventory.ts);
una prueba falla si aparece código criptográfico sin inventariar.

## Resumen

- **Datos en reposo.** El vault ya usaba AES-256, que resiste a un computador
  cuántico: incluso con el algoritmo de Grover queda un margen del orden de
  2^128. No había un cifrado roto que reemplazar.
- **Qué añade el sobre v2.** Una clave por registro, un contexto que ata cada
  secreto a su fila, una segunda clave independiente y un formato que permite
  cambiar de algoritmo sin tocar las tablas.
- **Dónde está el riesgo cuántico real.** En el tránsito: lo que dependa sólo de
  X25519 o RSA puede capturarse hoy y descifrarse cuando exista un computador
  cuántico suficiente. Lo resuelve TLS con X25519MLKEM768, no el vault.
- **Estado.** v2 está implementado e inactivo: sin `UTOPIA_VAULT_PQ_SEED` la
  aplicación escribe v1, igual que antes.

## Modelo de amenaza: capturar ahora, descifrar después

Un adversario guarda tráfico o copias de la base hoy y espera. Importa para lo
que siga siendo sensible dentro de diez años o más: balances, datos personales y
credenciales de larga vida.

| Qué captura | ¿Lo descifra un computador cuántico futuro? |
|---|---|
| Copia de la base, columnas del vault (v1 o v2) | No, sin las claves del entorno |
| Tráfico TLS con intercambio sólo clásico | Sí |
| Tráfico TLS con X25519MLKEM768 | No, mientras ML-KEM-768 resista |
| Cookies, firmas HMAC, huellas SHA-256 | No aplica: no ocultan datos; falsificarlas exige la clave |
| Certificados ECDSA o RSA de los servidores | Tampoco sirve capturarlos; habría que falsificarlos durante una conexión |

Las columnas fuera del vault están protegidas por el cifrado de disco del
proveedor y el control de acceso, no por este mecanismo.

## Sobre v2

```
v2:xwing-a256gcm:<kid>:<encap>:<iv>:<tag>:<ct>

ss   = X-Wing.Encapsular(clave pública)            ML-KEM-768 + X25519, nuevo por registro
DEK  = HKDF-SHA-512(ikm  = ss ‖ UTOPIA_VAULT_KEY,
                    info = "utopia/vault/v2/xwing-a256gcm/dek" ‖ kid ‖ encap)
ct   = AES-256-GCM(DEK, iv, AAD = v2, xwing-a256gcm, kid [, tabla, workspace, registro])
```

- **Hacen falta las dos claves.** Con un defecto en ML-KEM, en X25519 o en la
  librería, la DEK sigue dependiendo de `UTOPIA_VAULT_KEY`, la misma clave que
  protege v1. Por eso se rechaza una semilla igual a `UTOPIA_VAULT_KEY`.
- **Contexto.** Un sobre copiado a otra fila, tabla o espacio de trabajo no
  descifra. Cada campo lleva su longitud delante, así que no hay dos contextos
  distintos con la misma codificación. No se guarda en el sobre: se reconstruye
  con las columnas de la fila (`vault-context.ts`).
- **`kid`.** Son 72 bits de SHA-256 sobre la clave pública. Permite elegir la
  semilla sin probar todas. La clave simétrica no está identificada: durante una
  rotación se intenta la vigente y después la anterior.
- **Base normativa.** ML-KEM es FIPS 203 (13 de agosto de 2024) y ML-KEM-768
  apunta a la categoría de seguridad 3 del NIST. X-Wing es un borrador de la IETF
  (`draft-connolly-cfrg-xwing-kem`, revisión 11 de septiembre de 2026), no un RFC.
  El identificador de algoritmo del sobre permite añadir otro si cambiara.
- **Tamaño y costo.** Unos 1,5 KB más por registro y unos 3 ms por operación en
  la máquina de desarrollo. Las tres columnas son `text`; no hay migración.

Pruebas: los tres vectores del borrador, el combinador rehecho con `node:crypto`,
la DEK rehecha con `createHmac` y, en Node ≥ 24.7, ML-KEM-768 contra OpenSSL.

## Firmas (FIPS 204)

La aplicación no emite firmas asimétricas: sesiones, webhooks, llaves del API y
tokens de baja usan HMAC-SHA-256, que resiste. ML-DSA (FIPS 204) sólo haría falta
para firmar documentos que un tercero deba verificar sin compartir un secreto.
Las huellas SHA-256 de los informes prueban integridad, no autoría.

## TLS

| Tramo | Situación | Fuente |
|---|---|---|
| Cliente → plataforma | Vercel declara X25519MLKEM768 por defecto desde el 7 de noviembre de 2025. Depende también del navegador o cliente | [Documentación de Vercel](https://vercel.com/docs/cdn-security/encryption) |
| Plataforma → base de datos | Neon declara que sus extremos públicos lo negocian en TLS 1.3 | [Blog de Neon](https://neon.com/blog/post-quantum-tls-for-postgres) |
| Plataforma → OpenAI, Tavily, Cohere, Stripe, Resend, ERP y webhooks | Sin verificar. Node con OpenSSL ≥ 3.5 lo ofrece; decide cada servidor | Medir con el script |
| Certificados | ECDSA o RSA; aún no hay certificados públicos poscuánticos | — |

Son declaraciones de los proveedores consultadas mediante búsqueda web, no
mediciones propias. Para medir:

```bash
npx tsx scripts/check-pq-tls.ts <dominio-de-la-plataforma> api.openai.com
npx tsx scripts/check-pq-tls.ts --postgres <host-de-neon>
```

El script sólo hace el saludo TLS. Detrás de un proxy corporativo que intercepta
TLS mide al proxy, y no indica qué porcentaje de clientes negocia el híbrido.

## Runbook

### Activar v2

1. **Despliegue primero este código, sin la semilla,** en todos los entornos que
   compartan base de datos. Una versión anterior no sabe leer v2.
2. Genere una semilla por entorno con `npx tsx scripts/generate-pqc-keys.ts`.
3. **Respáldela** en el gestor de secretos, aparte de la base. Si se pierde, los
   sobres v2 son irrecuperables. Anote su `kid`.
4. Configure `UTOPIA_VAULT_PQ_SEED` y redespliegue. Lo nuevo se escribe en v2.
   Todo proceso que lea esa base, incluidos los previews, necesita la semilla.
5. Pruebe una lectura y una escritura reales: conectar un ERP, ver el detalle de
   un webhook.
6. **Espere al menos 30 horas** desde el redespliegue del paso 4. Los reintentos
   de un webhook duran unas 28 horas y corren en el despliegue donde empezaron,
   que no tiene la semilla: si el secreto se recifra antes, esa entrega se pierde.
7. Migre lo existente:
   ```bash
   npx dotenv -e .env.local -- tsx scripts/reencrypt-vault.ts --dry-run
   npx dotenv -e .env.local -- tsx scripts/reencrypt-vault.ts
   ```
   `sin_cifrar` distinto de cero en `erp_credentials` indica filas antiguas:
   ejecute antes `npm run db:encrypt-erp`.
8. Repita hasta `reescritas=0` y `pendientes=0`.

Las copias de seguridad anteriores conservan sobres v1. Mantenga archivadas las
claves de cada época mientras existan copias que las necesiten.

### Rotar la semilla

1. Pase el valor actual a `UTOPIA_VAULT_PQ_SEED_PREV` y ponga el nuevo en
   `UTOPIA_VAULT_PQ_SEED`. Redespliegue.
2. Espere al menos 30 horas (mismo motivo que en «Activar v2») y ejecute
   `scripts/reencrypt-vault.ts` hasta `reescritas=0` y `pendientes=0`.
3. Retire `UTOPIA_VAULT_PQ_SEED_PREV` y redespliegue.

`UTOPIA_VAULT_KEY` rota igual con `UTOPIA_VAULT_KEY_PREV`, y pueden rotarse a la
vez. Si se filtró una clave, rote además los secretos que protegía: volver a
cifrarlos no invalida lo que ya se haya leído.

### Volver a v1

1. Mueva la semilla a `UTOPIA_VAULT_PQ_SEED_PREV` y deje `UTOPIA_VAULT_PQ_SEED`
   vacía. Redespliegue: se lee v2 y se escribe v1.
2. Ejecute `scripts/reencrypt-vault.ts` hasta `reescritas=0` y `pendientes=0`.
3. Ya puede retirar la semilla o volver a una versión anterior del código.

### Diagnóstico

| Mensaje | Causa |
|---|---|
| `UTOPIA_VAULT_PQ_SEED is malformed` | No son 32 bytes en base64 estándar. Se detiene la escritura; v1 se sigue leyendo |
| `kid '…' is unknown` | Falta la semilla con la que se cifró. Compare con `npx dotenv -e .env.local -- tsx scripts/generate-pqc-keys.ts --kid` |
| `authentication failed` | Clave simétrica o contexto distintos, o dato alterado |

## Límites

- **Sin validación FIPS 140-3.** `@noble/post-quantum` implementa FIPS 203 pero
  no es un módulo validado. No afirme «cumplimiento FIPS» ante terceros.
- **Sin garantía de tiempo constante.** JavaScript no la ofrece (compilación en
  caliente, recolector de memoria). Tampoco garantiza borrar claves de memoria;
  el código las sobrescribe como mejor esfuerzo.
- **Las dos claves viven en el mismo sitio.** Quien lea las variables de entorno
  de producción obtiene ambas. v2 no sustituye a un KMS o HSM.
- **v1 no lleva contexto** y se sigue aceptando después de migrar, por
  compatibilidad. El atado a la fila protege los sobres v2.
- **Quien puede cifrar puede descifrar.** Aunque X-Wing separa clave pública y
  privada, la DEK exige también `UTOPIA_VAULT_KEY`.

## Referencias

- [FIPS 203, ML-KEM](https://csrc.nist.gov/pubs/fips/203/final) ·
  [FIPS 204, ML-DSA](https://csrc.nist.gov/pubs/fips/204/final)
- [NIST SP 800-227, mecanismos de encapsulación](https://csrc.nist.gov/pubs/sp/800/227/final) (18 de septiembre de 2025)
- [NIST IR 8547, transición poscuántica](https://csrc.nist.gov/pubs/ir/8547/final) (octubre de 2026)
- [X-Wing, borrador IETF](https://datatracker.ietf.org/doc/draft-connolly-cfrg-xwing-kem/)
- [RFC 5869, HKDF](https://www.rfc-editor.org/rfc/rfc5869)
