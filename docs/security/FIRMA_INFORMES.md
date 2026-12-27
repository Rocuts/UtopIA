# Firma de integridad de los informes

Cada versión de un informe financiero que la plataforma persiste puede llevar una
firma electrónica del emisor. Un tercero (banco, revisor fiscal, autoridad) la
comprueba en `/verificar`, por API o sin conexión, sin cuenta y sin recibir datos
del cliente.

Hay dos declaraciones firmadas:

| Declaración | Cubre | Responde a |
|---|---|---|
| De versión | El informe guardado (Partes I a III) | ¿Emitió la plataforma esta versión? Se consulta con el código impreso |
| Recibo de archivo | Los bytes exactos del PDF o Excel descargado, con las Partes IV y V si las incluye | ¿Es este archivo el que se emitió? Se consulta con el archivo |

El código impreso no dice nada del archivo que lo lleva: se puede editar una cifra y
dejarlo intacto. **Quien reciba un informe debe comprobar el archivo.**

La firma es **híbrida**: Ed25519 y ML-DSA-65 (FIPS 204) sobre los mismos bytes, y
sólo es válida si lo son **las dos**. Los libros y papeles del comerciante se
conservan diez años (Ley 962 de 2005, art. 28), un plazo en el que no conviene
depender sólo de una firma de curva elíptica. Los soportes tributarios siguen otra
regla: el término de firmeza de la declaración (Ley 962 de 2005, art. 46, modificado
por la Ley 1819 de 2016, art. 304; E.T., art. 632).

## Qué acredita y qué no

La de versión acredita que la plataforma emitió una versión con ese identificador,
huella, periodo, fecha y estado, y que la declaración no ha cambiado. El recibo
acredita que entregó un archivo con esa huella, tamaño, formato, fecha y estado.

| No es | Por qué |
|---|---|
| Una firma digital certificada | No interviene una entidad de certificación (Ley 527 de 1999, arts. 28 y ss.). Es una firma electrónica (Ley 527, art. 7; Decreto 2364 de 2012) |
| La certificación de los estados financieros | La suscriben el representante legal y el contador público (Ley 222 de 1995, art. 37) |
| Un dictamen | Es la opinión del revisor fiscal o del contador independiente (Ley 222 de 1995, art. 38) |
| Un estampado cronológico | `issuedAt` es el reloj del servidor, no el de un tercero |

Las normas se contrastaron en fuentes secundarias y copias publicadas de los textos
(2026-12-27), sin acceso al portal oficial. Falta la revisión de un abogado.

### Límites

1. **"No coincide" no prueba una falsificación.** Un archivo cambia de huella con sólo
   abrirlo y guardarlo, o si un correo o gestor documental lo reescribe. Tampoco
   coinciden las descargas anteriores a este registro, las que no se pudieron guardar
   ni los archivos de un espacio de trabajo eliminado. En todos los casos la respuesta
   es pedir al emisor una descarga nueva.
2. **Quien tenga la semilla puede firmar cualquier declaración**, también con fecha
   anterior. La firma vale lo que valga la custodia de `UTOPIA_SIGNING_SEED`.
3. **"Sin firma" no indica por qué.** La versión pudo emitirse antes de activar la
   firma o pudo perderla en la base de datos.
4. **La fecha es la del servidor.** No hay estampado cronológico de un tercero: ni la
   declaración ni el recibo prueban la fecha frente a quien controle la clave.
5. **Sólo hay recibo del PDF y del Excel descargados de una versión persistida.** El
   HTML del Editor Jefe y las descargas con procedencia no verificada no lo tienen.
   Una copia impresa sólo permite comparar la huella de la versión. Las Partes IV y V
   quedan cubiertas por el recibo del archivo que las incluye, no por el código.
6. `@noble/post-quantum` es JavaScript puro, sin validación FIPS 140 ni garantía de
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

### Recibo de archivo

Al exportar por referencia con una clave activa, el servidor calcula el SHA-256 de los
bytes finales, firma el recibo y lo guarda antes de responder. Misma estructura, con
esta `declaration`, sin nombre, NIT ni cifras:

```json
{
  "format": "utopia.recibo-archivo.v1",
  "reportId": "uuid de la versión",
  "reportHash": "SHA-256 de la versión",
  "contractVersion": "contrato con que se produjo el archivo",
  "fileFormat": "pdf",
  "fileSize": 202983,
  "fileSha256": "SHA-256 del archivo",
  "issuedAt": "2026-12-27T12:00:00.000Z",
  "status": "borrador"
}
```

- `status` es `borrador` si el archivo salió marcado así por cualquier motivo, incluida
  la marca de agua del PDF, o si lo es la versión.
- No puede ir impreso en el archivo, porque cambiaría su huella. Se guarda en `reports`
  (`kind = 'financial_file_receipt'`, mismo workspace que el informe).
- El `id` de la fila es un UUID v8 derivado de la huella, así que la consulta pública
  lee una fila por clave primaria. Nadie elige la huella que registra: la calcula el
  servidor sobre lo que acaba de producir. Si la misma huella se emite otra vez, se
  conserva el primer recibo; si la fila es de otro workspace o informe, no se toca y
  el archivo queda sin registrar.
- La respuesta de `/export` lleva `X-Report-File-Receipt: registered` o `unavailable`.
  Con `unavailable` la descarga se entrega igual y la interfaz avisa de que un tercero
  no podrá comprobarla. Sin clave de firma no hay cabecera.

### Bytes firmados

```
M  = JSON de {alg, declaration, kid}: claves ordenadas en todos los niveles,
     sin espacios, UTF-8
C  = "utopia.firma-informe.v1" (versión) o "utopia.recibo-archivo.v1" (recibo)
M' = "utopia.hybrid-sig.ed25519+ml-dsa-65.v1" ‖ 0x00 ‖ len(C) (1 byte) ‖ C ‖ M

ed25519 = Ed25519(M')                 RFC 8032, puro
mlDsa65 = ML-DSA-65(M', ctx = C)      FIPS 204, puro
```

`kid` son los primeros 32 caracteres hexadecimales de
`SHA-256("utopia.hybrid-sig.kid.v1" ‖ 0x00 ‖ clave Ed25519 ‖ clave ML-DSA-65)`.

### Código impreso

40 caracteres base32 de Crockford en 8 grupos: los 16 bytes de `reportId` y los
primeros 9 de `reportHash`. Sirve para localizar la versión, no para acreditar el
archivo.

## Verificar

**En la web.** En `/verificar` se suelta el PDF o el Excel. El archivo no se sube: el
navegador calcula la huella (WebCrypto) y sólo envía ese número. También se puede pegar
el código, el identificador con la huella o el JSON.

**Por API.** Sin autenticación, 20 consultas por minuto e IP:

```bash
curl -X POST https://<dominio>/api/verificar \
  -H 'content-type: application/json' \
  -d "{\"fileSha256\":\"$(sha256sum informe.pdf | cut -d' ' -f1)\"}"
```

Acepta `{fileSha256}`, `{code}`, `{reportId, reportHash}` o el JSON firmado, y responde
`result`. Sólo `{fileSha256}` dice algo del archivo:

| `result` | Significado |
|---|---|
| `valid` | Las dos firmas verifican. Incluye `document` (el JSON) y `keyStatus` |
| `invalid` | No corresponde a una versión ni a un archivo registrado, o la firma no coincide. No distingue los casos: así no se puede averiguar qué identificadores existen |
| `unsigned` | La versión existe y no tiene firma |
| `unknown_key` | La clave no está publicada. No debe tomarse como válida |

Un `503` significa que no se pudo consultar; no dice nada sobre el informe.

**Sin conexión.** Guarde el JSON y una copia de
`/.well-known/utopia-signing-keys.json`:

```bash
# recibo de archivo
npx tsx scripts/verify-report-signature.ts recibo.json --keys claves.json --file informe.pdf
# declaración de versión
npx tsx scripts/verify-report-signature.ts verificacion.json --keys claves.json --hash <huella impresa>
```

**Con otra herramienta.** Este programa no usa código de la plataforma (Python con
`cryptography`, en una versión compilada con soporte de ML-DSA; probado con 50.0.1):

```python
import base64, hashlib, json, sys
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from cryptography.hazmat.primitives.asymmetric.mldsa import MLDSA65PublicKey

doc = json.load(open(sys.argv[1]))
keys = json.load(open(sys.argv[2]))["keys"]
b64 = lambda s: base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))

sig = doc["signature"]
key = next(k for k in keys if k["kid"] == sig["kid"])
ctx = doc["declaration"]["format"].encode()
assert ctx in (b"utopia.firma-informe.v1", b"utopia.recibo-archivo.v1")
msg = json.dumps({"alg": sig["alg"], "declaration": doc["declaration"], "kid": sig["kid"]},
                 sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()
framed = b"utopia.hybrid-sig.ed25519+ml-dsa-65.v1\0" + bytes([len(ctx)]) + ctx + msg

# Cada verify() lanza InvalidSignature si no coincide.
Ed25519PublicKey.from_public_bytes(b64(key["ed25519"])).verify(b64(sig["ed25519"]), framed)
MLDSA65PublicKey.from_public_bytes(b64(key["mlDsa65"])).verify(b64(sig["mlDsa65"]), framed, ctx)
if ctx == b"utopia.recibo-archivo.v1":  # tercer argumento: el archivo recibido
    assert hashlib.sha256(open(sys.argv[3], "rb").read()).hexdigest() == doc["declaration"]["fileSha256"]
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
| Recibo de archivo | `src/lib/reports/file-receipt.ts`, `file-receipt-store.ts`, `src/app/api/financial-report/export/route.ts` |
| Firma al persistir y estado al leer | `src/lib/reports/report-signature.ts`, `financial-report-store.ts` |
| Consulta pública | `src/lib/reports/report-signature-lookup.ts`, `src/app/api/verificar/route.ts` |
| Sello impreso | `src/lib/reports/provenance-stamp.ts`, `signature-texts.ts` |
| Página | `src/app/verificar/` |
