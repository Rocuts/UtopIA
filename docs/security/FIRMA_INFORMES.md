# Firma de integridad de los informes

Cada versión de un informe financiero que la plataforma persiste puede llevar una
firma electrónica del emisor. Un tercero (banco, revisor fiscal, autoridad) la
comprueba en `/verificar`, por API o sin conexión, sin cuenta y sin recibir datos
del cliente.

La firma es **híbrida**: Ed25519 y ML-DSA-65 (FIPS 204) sobre los mismos bytes, y
sólo es válida si lo son **las dos**. Los libros y papeles del comerciante se
conservan diez años (Ley 962 de 2005, art. 28), un plazo en el que no conviene
depender sólo de una firma de curva elíptica. Los soportes tributarios siguen otra
regla: el término de firmeza de la declaración (Ley 962 de 2005, art. 46, modificado
por la Ley 1819 de 2016, art. 304; E.T., art. 632).

## Qué acredita y qué no

Acredita que la plataforma emitió una versión con ese identificador, huella,
periodo, fecha y estado, y que la declaración no ha cambiado.

| No es | Por qué |
|---|---|
| Una firma digital certificada | No interviene una entidad de certificación (Ley 527 de 1999, arts. 28 y ss.). Es una firma electrónica (Ley 527, art. 7; Decreto 2364 de 2012) |
| La certificación de los estados financieros | La suscriben el representante legal y el contador público (Ley 222 de 1995, art. 37) |
| Un dictamen | Es la opinión del revisor fiscal o del contador independiente (Ley 222 de 1995, art. 38) |
| Un estampado cronológico | `issuedAt` es el reloj del servidor, no el de un tercero |
| Una garantía sobre el archivo recibido | Ver el primer límite |

Las normas se contrastaron en fuentes secundarias y copias publicadas de los textos
(2026-12-27), sin acceso al portal oficial. Falta la revisión de un abogado.

### Límites

1. **La firma cubre la versión guardada, no los bytes del PDF o del Excel.** Alguien
   puede editar las cifras de un archivo y dejar intactos el código y la huella. La
   página lo advierte. Ante la duda, el tercero debe pedir al emisor una descarga
   nueva.
2. **Quien tenga la semilla puede firmar cualquier declaración**, también con fecha
   anterior. La firma vale lo que valga la custodia de `UTOPIA_SIGNING_SEED`.
3. **"Sin firma" no indica por qué.** La versión pudo emitirse antes de activar la
   firma o pudo perderla en la base de datos.
4. **Las Partes IV y V no se firman.** La declaración cubre las Partes I a III; el
   sello de procedencia imprime la huella de las otras dos.
5. `@noble/post-quantum` es JavaScript puro, sin validación FIPS 140 ni garantía de
   tiempo constante.

## Formato

Se guarda en `reports.data.signature`, fuera del sobre que cubre `reportHash`: la
huella no cambia, no hace falta migración y las versiones sin firma se leen igual.
Es también el JSON que descarga `/verificar`:

```json
{
  "declaration": {
    "format": "utopia.firma-informe.v1",
    "reportId": "uuid en minúsculas",
    "reportHash": "SHA-256 hexadecimal de la versión",
    "contractVersion": "informe-niif-2026-09-24.4",
    "period": "2025",
    "issuedAt": "2026-12-27T12:00:00.000Z",
    "status": "sellado"
  },
  "signature": {
    "alg": "Ed25519+ML-DSA-65",
    "kid": "32 caracteres hexadecimales",
    "ed25519": "base64url sin relleno, 64 bytes",
    "mlDsa65": "base64url sin relleno, 3309 bytes"
  }
}
```

- `period` sólo contiene fechas reconocibles tomadas del encabezado; si no hay
  ninguna, es `null`. El encabezado es texto libre y no se copia.
- `status` es `borrador` si la versión lleva el aviso BORRADOR ("Continuar de todas
  formas") o si tiene algún bloqueante de exportación; si no, `sellado`. Un PDF puede
  salir además con marca de agua BORRADOR por reglas que sólo aplica el composer: en
  ese caso prevalece la marca del documento.
- Un campo de más o de menos invalida el JSON.

### Bytes firmados

```
M  = JSON de {alg, declaration, kid}: claves ordenadas en todos los niveles,
     sin espacios, UTF-8
C  = "utopia.firma-informe.v1"
M' = "utopia.hybrid-sig.ed25519+ml-dsa-65.v1" ‖ 0x00 ‖ len(C) (1 byte) ‖ C ‖ M

ed25519 = Ed25519(M')                 RFC 8032, puro
mlDsa65 = ML-DSA-65(M', ctx = C)      FIPS 204, puro
```

`kid` son los primeros 32 caracteres hexadecimales de
`SHA-256("utopia.hybrid-sig.kid.v1" ‖ 0x00 ‖ clave Ed25519 ‖ clave ML-DSA-65)`.

### Código impreso

40 caracteres base32 de Crockford en 8 grupos: los 16 bytes de `reportId` y los
primeros 9 de `reportHash`. Sirve para localizar la versión; la comprobación
completa es la de la huella.

## Verificar

**En la web.** `/verificar`: se pega el código, el identificador con la huella o el
JSON, o se sube el archivo JSON.

**Por API.** Sin autenticación, 20 consultas por minuto e IP:

```bash
curl -X POST https://<dominio>/api/verificar \
  -H 'content-type: application/json' -d '{"code":"XXXXX-…"}'
```

Acepta `{code}`, `{reportId, reportHash}` o el JSON firmado, y responde `result`:

| `result` | Significado |
|---|---|
| `valid` | Las dos firmas verifican. Incluye `document` (el JSON) y `keyStatus` |
| `invalid` | No corresponde a una versión emitida o la firma no coincide. No distingue los casos: así no se puede averiguar qué identificadores existen |
| `unsigned` | La versión existe y no tiene firma |
| `unknown_key` | La clave no está publicada. No debe tomarse como válida |

Un `503` significa que no se pudo consultar; no dice nada sobre el informe.

**Sin conexión.** Guarde el JSON y una copia de
`/.well-known/utopia-signing-keys.json`:

```bash
npx tsx scripts/verify-report-signature.ts verificacion.json --keys claves.json --hash <huella impresa>
```

**Con otra herramienta.** Este programa no usa código de la plataforma (Python con
`cryptography`, en una versión compilada con soporte de ML-DSA; probado con 50.0.1):

```python
import base64, json, sys
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from cryptography.hazmat.primitives.asymmetric.mldsa import MLDSA65PublicKey

doc = json.load(open(sys.argv[1]))
keys = json.load(open(sys.argv[2]))["keys"]
b64 = lambda s: base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))

sig = doc["signature"]
key = next(k for k in keys if k["kid"] == sig["kid"])
ctx = b"utopia.firma-informe.v1"
msg = json.dumps({"alg": sig["alg"], "declaration": doc["declaration"], "kid": sig["kid"]},
                 sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()
framed = b"utopia.hybrid-sig.ed25519+ml-dsa-65.v1\0" + bytes([len(ctx)]) + ctx + msg

# Cada verify() lanza InvalidSignature si no coincide.
Ed25519PublicKey.from_public_bytes(b64(key["ed25519"])).verify(b64(sig["ed25519"]), framed)
MLDSA65PublicKey.from_public_bytes(b64(key["mlDsa65"])).verify(b64(sig["mlDsa65"]), framed, ctx)
print("válida")
```

## Operación

| Variable | Contenido |
|---|---|
| `UTOPIA_SIGNING_SEED` | 32 bytes en base64. Secreta. De ella salen, por HKDF-SHA-256 con etiquetas distintas, las dos claves privadas |
| `UTOPIA_SIGNING_PUBLIC_KEYS_PREV` | Claves públicas retiradas, separadas por comas o espacios, cada una como `<ed25519>.<mlDsa65>` en base64url. No es secreta |
| `NEXT_PUBLIC_APP_URL` | Dominio que se imprime en los documentos. Si falta, se usa `VERCEL_PROJECT_PRODUCTION_URL` y después `https://utopia-ai.co` |

**Activar.** Genere la semilla, guárdela como secreto sólo en producción y despliegue:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Compruebe que `/.well-known/utopia-signing-keys.json` muestra una clave `active`.
Desde entonces se firman las versiones nuevas; las anteriores siguen sin firma. No
comparta la semilla entre entornos: un informe de pruebas verificaría como emitido.

Sin semilla, o con una mal formada (se avisa en el log), la plataforma funciona igual
y los documentos declaran "SIN FIRMA ELECTRÓNICA DE INTEGRIDAD".

**Rotar.** Antes de cambiar la semilla, copie `ed25519` y `mlDsa65` de la clave activa
publicada, únalos con un punto y añádalos a `UTOPIA_SIGNING_PUBLIC_KEYS_PREV`. Cambie
las dos variables en el mismo despliegue. Si olvida la clave anterior, los informes
firmados con ella responden `unknown_key` hasta que la añada; no se pierde nada.
Mantenga cada clave retirada mientras deban poder verificarse sus informes.

**Si la semilla se filtra.** Rote y **no** publique la clave comprometida como
retirada: lo firmado con ella no se distingue de una falsificación. Los informes
afectados responderán `unknown_key` y hay que volver a emitirlos.

## Código

| Pieza | Archivo |
|---|---|
| Firma híbrida y claves | `src/lib/security/pqc/hybrid-signature.ts` |
| Declaración, código, verificación | `src/lib/reports/signed-declaration.ts` |
| Firma al persistir y estado al leer | `src/lib/reports/report-signature.ts`, `financial-report-store.ts` |
| Consulta pública | `src/lib/reports/report-signature-lookup.ts`, `src/app/api/verificar/route.ts` |
| Sello impreso | `src/lib/reports/provenance-stamp.ts`, `signature-texts.ts` |
| Página | `src/app/verificar/` |
