# Diseño de la interfaz

Contrato visual de 1+1. Rige toda pantalla nueva o que se toque. Los colores son los de siempre; lo demás (tipografía, estructura, densidad, tono) sigue este documento.

## Idea

Una herramienta de trabajo para contadores: papel, tinta y cifras que cuadran. El único elemento memorable es la **franja de la ecuación patrimonial** (`Activo = Pasivo + Patrimonio`, con su comprobación), siempre arriba. Todo lo demás es callado y preciso.

## Estructura

- `EliteHeader`: franja oscura. `SideNav`: menú de texto; sus nombres viven en `shell/nav-map.ts`. `ChatSidebar`: asistente a la derecha, sólo cuando se pide.
- Una pantalla: `h1` (`SectionHeader titleAs="h1"`), una frase que dice qué hay o qué falta, y el contenido. Alineado a la izquierda, ancho máximo 1240px, márgenes `px-5 md:px-9 pt-8 pb-20`.
- Un solo foco por pantalla: lo primero que se ve es la cifra, la tabla o el formulario que la persona vino a usar. Nada de portada dentro de la aplicación.
- Una página de área **no** repite el menú en tarjetas. Muestra sus datos; si no hay, dice qué falta y enlaza a donde se carga.

## Componentes

| Necesidad | Qué usar |
|---|---|
| Lista de datos, cifras, módulos, hallazgos | Tabla: clase `.tabla`, cifras con `.cifra`, totales con `.total`, fila elegida con `.activa` |
| Bloque aparte de verdad | `Card variant="bordered"` (borde de 1px, sin sombra). Nunca una tarjeta dentro de otra |
| Acción | `Button`: `primary` (tinta) una por pantalla, `secondary`, `ghost`, `danger` |
| Estado | Texto con su palabra (`Cuadra`, `Vencido`); `Badge` si va en tabla. El color nunca es la única señal |
| Aviso que hay que atender | `bg-notice` con texto en `n-1000` y la acción para resolverlo |
| Selección | `bg-selected` |
| Pares dato/valor | `<dl>` en dos columnas con renglones de 1px |

## Tipografía

La letra es la de orbexs.co, por decisión de la persona dueña del producto: **Zalando Sans** en títulos (peso 500, espaciado −0.035em, con la clase `font-heading`; no agregar `font-bold` ni `font-semibold` encima) y **Geist** en todo lo demás, cifras incluidas. `h1` 34px, `h2` 20px, `h3` 16–18px, cuerpo 14–15px, mínimo 12px. Mayúscula sólo inicial. Cifras tabulares, alineadas a la derecha, negativos con el formato del repositorio. `font-code` sólo para código o llaves técnicas.

## Color

Escala `n-*` y acentos de `globals.css`, con las reglas de polaridad de `CLAUDE.md`. El fondo es liso: `n-0` contenido, `n-50` paneles, `n-100` menú. El dorado marca selección y foco; el vino, error o peligro; el verde, que algo cuadra. Un área no tiñe su pantalla con su color. En gráficos, el color distingue series y siempre hay leyenda o rótulo.

## Iconos

Phosphor (abierta, MIT), siempre desde `@/components/ui/icons`; nunca `lucide-react`. Peso `regular`, 16–20px, en el color del texto que acompañan. Van sólo donde ahorran lectura: cerrar, buscar, adjuntar, descargar, desplegar, borrar, estado de una comprobación. Un botón con texto no necesita icono; un título, una fila o una sección tampoco. `weight="fill"` sólo para un estado activo o grave. Cargando: `CircleNotchIcon` con `animate-spin`.

## Lo que no va

Antetítulos encima del título. Mayúsculas espaciadas. Numeración decorativa («I. Resiliencia»). Una palabra del título en otro color o cursiva. Degradados, vidrio, brillos, partículas, círculos o formas de fondo. Cuadrícula de tarjetas con icono, título y descripción. Franja de cifras gigantes. Barra de color al costado de una caja. Iconos sin función o dentro de cuadritos teñidos. Flechas de adorno en botones y enlaces. Datos unidos con « · » (usar coma, columnas o dos renglones). Pastillas (`rounded-full`) salvo avatar, interruptor o punto de estado. Esquinas de más de 6px. Sombras en lo que no flota. Entradas animadas de cada bloque, elementos que suben o crecen al pasar el cursor.

## Movimiento

Sólo para explicar un cambio (abrir un panel, progreso real). 150–200 ms y respeta `prefers-reduced-motion`.

## Texto

Español claro, de usted, y su versión en inglés. Nombrar las cosas como un contador: «Impuestos», no «El Escudo»; «Análisis fiscal», no «Agente». Sin «élite», «inteligente», «potente», «IA» como adorno, ni metáforas de guerra. Los botones dicen lo que hacen («Subir balance», «Descargar PDF»). Un vacío dice qué falta y cómo resolverlo; un error, qué pasó y qué hacer. No se muestra ninguna cifra inventada: `null` es «N/D» y se explica por qué.

## Accesibilidad

Contraste de 4.5:1 en texto y 3:1 en controles, en claro y oscuro. Foco visible. Todo campo con etiqueta visible. Áreas táctiles de 40px en móvil. A 390px no hay desplazamiento horizontal de la página; una tabla ancha se desplaza dentro de su contenedor (`overflow-x-auto`).
