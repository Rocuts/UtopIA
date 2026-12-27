# Normativa 2027 — Ley 2646 de 2026 y parámetros anuales

Corte de la investigación: 27 de diciembre de 2026.

## Estado de las fuentes

La Ley 2646 de 2026 fue sancionada el 24 de diciembre de 2026 (proyecto 477 de 2026 Cámara, 328 de 2026 Senado). Las fuentes secundarias la ubican en el Diario Oficial 53.733.

**Ninguna medida de este documento se cotejó con el Diario Oficial.** La consulta se hizo con un buscador; no fue posible abrir las páginas oficiales. Existe una copia escaneada del texto firmado en un sitio de tercero, [estatuto.co](https://estatuto.co/descargas/ley-2646-de-2026.pdf), leída sólo a través de extractos del buscador.

| Grado | Significado |
|---|---|
| Coincidente | Dos o más fuentes secundarias dicen lo mismo. |
| Contradictoria | Las fuentes difieren en un dato que cambia el cálculo. |
| No confirmada | Una sola fuente, o falta un dato esencial como la fecha de inicio. |

El texto final no es el proyecto radicado ni el de primer debate. Siguen circulando notas basadas en ellos: tarifa de sociedades del 33 % o 31 %, eliminación del IVA del 5 % (radicado); 39 % desde 8.670 UVT, loterías al 30 % y tiendas del SIMPLE entre 2 % y 14,8 % (primer debate). No deben usarse.

## Qué regla rige cada año

Los impuestos de periodo se rigen por la ley vigente antes de iniciar el periodo (Arts. 338 y 363 de la Constitución).

- **Año gravable 2026**, que se declara en 2027: conserva las reglas de 2026. Las cifras de la plataforma no cambian.
- **Año gravable 2027 en adelante**: aplica la Ley 2646 en lo que modificó.
- **Impuestos instantáneos** (IVA, GMF, retención): cuenta la fecha de la operación.
- **Cierre contable a 31 de diciembre de 2026**: la ley ya estaba aprobada. El impuesto diferido que se revierte desde 2027 se mide con las tarifas aprobadas a la fecha de cierre (NIC 12, párrafo 47).

## Medidas

La fuente de datos es `src/lib/normativa/reformas/ley-2646-2026.ts`. «Bloquea» significa que el cálculo da N/D para el periodo; «avisa», que se muestra un aviso sin impedirlo.

| Medida | Artículos | Regla nueva según las fuentes | Desde | Verificación | Efecto en el código | Fuentes |
|---|---|---|---|---|---|---|
| Renta, personas naturales | 241 | Tramo nuevo del 9 % entre 720 y 1.090 UVT. Los tramos altos difieren entre fuentes. | AG 2027 | Contradictoria | `renta_pn_tarifa`: bloquea | [[1]][f1], [[2]][f2], [[4]][f4], [[6]][f6] |
| Depuración, personas naturales | 206 num. 10, 336 | Renta exenta laboral de 790 a 630 UVT; límite global del 40 % y de 1.340 a 1.180 UVT; dependientes de 72 a 40 UVT | AG 2027 | Coincidente (una fuente dice que dependientes se elimina) | `renta_pn_depuracion`: bloquea | [[1]][f1], [[7]][f7], [[8]][f8] |
| Obligados a declarar | 592 | Ingresos de 1.400 a 1.040 UVT; renta líquida hasta 720 UVT; patrimonio 4.500 UVT | AG 2027 | Coincidente | `renta_pn_obligacion_declarar`: bloquea | [[3]][f3], [[7]][f7] |
| Tarifa de sociedades | 240 | La general del 35 % se mantiene | — | Coincidente | Sin cambio | [[5]][f5], [[6]][f6] |
| Sobretasa de sociedades | 240 par. 8 | 5 puntos con renta gravable de 38.000 UVT o más; anticipo del 100 %; en 2029 y 2030 baja según el PIB | AG 2027 a 2030 | Contradictoria en los años (algunas dicen 2027 y 2028) | `renta_pj_tarifa`: bloquea; la provisión mensual se omite si el mes anualizado llega a 38.000 UVT con tarifa del 35 % | [[1]][f1], [[5]][f5], [[6]][f6], [[9]][f9] |
| Tasa mínima del 15 % | 240 par. 6 | Sólo grupos multinacionales con ingresos consolidados de EUR 750 millones o más | AG 2027 (inferido) | Coincidente en el alcance | `tasa_minima_tributacion`: bloquea | [[5]][f5], [[6]][f6], [[7]][f7] |
| Descuento de ICA y GMF | 115 | Descuento optativo del 50 % en lugar de la deducción; no aplica al sector financiero | Fecha no hallada | No confirmada | `descuento_ica_gmf`: avisa | [[10]][f10] |
| Dividendos, personas naturales | 242, 254-1 | 0 % hasta 300 UVT y 10 % sobre el exceso, en cédula aparte; se deroga el descuento del 254-1 | AG 2027 | Coincidente | `dividendos_pn`: bloquea | [[1]][f1], [[6]][f6], [[11]][f11] |
| Impuesto al patrimonio | 292-3 a 298-8 | Derogado; subsisten las obligaciones causadas antes | 01-ene-2027 | Coincidente | `patrimonio_pn`: bloquea | [[6]][f6], [[11]][f11], [[12]][f12] |
| IVA, excluidos | 424, 428 | Al 19 %: celulares, tabletas, computadores y envíos de hasta USD 200. Entran bicicletas y eléctricos livianos | 01-ene-2027 | Contradictoria (una fuente repite el proyecto) | `iva_excluidos`: bloquea | [[11]][f11], [[12]][f12], [[13]][f13], [[14]][f14] |
| IVA, bienes al 5 % | 468-1 | Neveras de reposición al 19 %; licores al 19 % desde el 01-may-2027; vehículos eléctricos e híbridos desde 2028 | 01-ene-2027 | Coincidente | `iva_bienes_5`: bloquea | [[12]][f12], [[13]][f13] |
| IVA, servicios al 5 % | 468-3 | Entran servicios turísticos a no residentes (2027 y 2028) y servicios digitales desde 2028 | 01-ene-2027 | Coincidente | `iva_servicios_5`: bloquea | [[12]][f12], [[13]][f13] |
| IVA, exentos | 477 | Paneles e inversores solares al 19 % | 01-ene-2029 | Coincidente | `iva_exentos`: bloquea desde 2029 | [[12]][f12], [[13]][f13] |
| GMF | 879 | Exención entre productos del mismo titular | 01-ene-2027 | Coincidente | `gmf`: avisa | [[7]][f7], [[15]][f15] |
| SIMPLE, tope | 905 | De 100.000 a 130.000 UVT; condiciones sobre rentas pasivas | 01-ene-2027 | Coincidente | `simple_tope`: bloquea | [[7]][f7], [[16]][f16], [[17]][f17] |
| SIMPLE, tarifas | 908 | Tabla nueva con un quinto tramo | 01-ene-2027 | Contradictoria | `simple_tarifa`: bloquea | [[4]][f4], [[16]][f16], [[17]][f17] |
| Retención laboral | 383 | Primer umbral de 95 a 65 UVT con tramo del 9 %; tramos altos distintos entre fuentes | 01-ene-2027 | Contradictoria | `retencion_laboral`: bloquea | [[4]][f4], [[8]][f8], [[18]][f18] |
| Exoneración de aportes | 114-1 | De menos de 10 a hasta 3 SMLMV; sobre el exceso 15 % salud, 5 % ICBF y 3 % SENA. Personas naturales: de 2 a 5 trabajadores | 01-ene-2027 | Coincidente | `exoneracion_114_1`: la nómina liquida y avisa; las provisiones con tarifa marginal se omiten | [[8]][f8], [[19]][f19], [[20]][f20] |
| Salud del trabajador | No confirmado | 4 % hasta 3 SMLMV; de 4,5 % a 6,5 % por encima | 01-ene-2027 | Coincidente | `aportes_salud`: la nómina liquida y avisa | [[8]][f8], [[20]][f20] |
| Sanciones de facturación | No confirmado | Multa sobre ingresos del mes anterior por no facturar | 01-ene-2027 | No confirmada | `sancion_facturacion`: bloquea | [[7]][f7] |
| Alivio de sanciones e intereses | Arts. 145 a 150 de la ley | Mora al 30-sep-2026: 100 % del impuesto, 5 % de las sanciones e intereses reducidos | 24-dic-2026 a 30-jun-2027 | Coincidente | `alivio_sanciones_intereses`: avisa | [[14]][f14], [[21]][f21] |
| Normalización | Capítulo propio de la ley | 15 % sobre activos omitidos y pasivos inexistentes; 5 % en criptoactivos | Hasta el 30-jun-2027 | Coincidente | `normalizacion`: avisa | [[14]][f14], [[22]][f22] |

### Sin cambio encontrado

No se encontró modificación en estos puntos. Eso no equivale a una confirmación: hay que revisarlos en el texto oficial.

- Sanciones de los Arts. 639, 641, 642, 644 y 647, e intereses de los Arts. 634 y 635.
- Tarifa general del IVA (19 %) y existencia de la tarifa del 5 %.
- Ganancias ocasionales, zonas francas (240-1), hoteles, cooperativas y dividendos de no residentes.
- Descuento por donaciones (257). La regla `descuento_donaciones_257` de `rules-registry.ts` está revisada sólo para 2026.
- Bases mínimas de retención: 10 UVT en compras y 2 UVT en servicios.

## Parámetros anuales

Viven en `src/lib/normativa/parametros-anuales.ts`.

| Parámetro | 2026 | 2027 | Estado de 2027 |
|---|---|---|---|
| UVT | $52.374 | $55.673 | Proyecto de resolución. No se usa para liquidar. |
| SMMLV | $1.750.905 | $1.927.746 | Expedido (Decreto 1985 de 2026), fuentes secundarias |
| Auxilio de transporte | $249.095 | $294.254 | Expedido (Decreto 1986 de 2026), fuentes secundarias |

### Usura para intereses de mora (Art. 635)

Modalidad consumo y ordinario, efectiva anual. La tasa de mora es la usura menos 2 puntos.

| Mes | Usura | Resolución de la Superfinanciera |
|---|---|---|
| 2026-09 | 29,24 % | 1260 de 2026 |
| 2026-10 | 28,59 % | 1472 del 30-sep-2026 |
| 2026-11 | 28,34 % | 1707 de 2026 |
| 2026-12 | 29,27 % | 1908 de 2026 |

Para diciembre dos blogs publican 25,02 %; se descartó frente a varias fuentes de prensa que coinciden en 29,27 %. La tasa de enero de 2027 no estaba certificada en la fecha de corte: los intereses de ese mes dan N/D.

## Comportamiento desde el 1 de enero de 2027

- **Motor de reglas:** la evaluación no se detiene por falta de UVT. Una regla con base mínima en UVT queda en revisión manual.
- **IVA del 5 % y excluidos:** quedan en revisión manual hasta declarar `lista_iva_ley_2646_confirmada`. El 19 % sigue igual.
- **SIMPLE frente a ordinario:** `compararRegimenes({ anioGravable: 2027 })` devuelve N/D con motivo.
- **Sanciones:** usan la UVT del año de liquidación. Sin UVT oficial dan N/D. Los intereses no dependen de la UVT.

## Pasos pendientes del operador

1. Cuando salga la resolución de la UVT 2027, definir `UTOPIA_UVT_OFICIAL` con el valor y la norma, y luego actualizar el registro.
2. Volver a ejecutar `scripts/seed-tax-rules.ts` para cerrar en la base de datos las reglas de 2026. El motor ya protege por fecha aunque no se ejecute.
3. Registrar la usura de enero de 2027 cuando se certifique.
4. Cotejar cada medida con el Diario Oficial. Al hacerlo, tabular la regla nueva en su calculador y pasar `verificacion` a `primaria` en el mismo cambio.

## Fuentes

1. <https://estatuto.co/reforma>
2. <https://www.siemprealdia.co/colombia/impuestos/tarifas-del-impuesto-de-renta-para-personas-naturales/>
3. <https://www.siemprealdia.co/colombia/impuestos/personas-naturales-obligadas-a-declarar-renta/>
4. <https://www.gerencie.com/reforma-tributaria-2026.html>
5. <https://bu.com.co/sites/default/files/2026-12/Newsflash_Reforma_tributaria_Ley_Rescate_Fiscal_vfinal.pdf>
6. <https://chapmanwilches.com/ley-de-rescate-economico-supera-su-tramite-en-el-congreso-principales-cambios-tributarios-tras-la-conciliacion/>
7. <https://actualicese.com/ley-rescate-economico-principales-cambios-2/>
8. <https://bitakora.co/ley-de-rescate-economico-nomina/>
9. <https://blog.alegra.com/colombia/sobretasa-renta-empresas-2027/>
10. <https://actualicese.com/descuento-ica-gmf-ley-rescate-economico/>
11. <https://actualicese.com/derogatorias-ley-rescate-economico/>
12. <https://www.infobae.com/colombia/2026/12/25/el-calendario-de-la-ley-de-rescate-fiscal-sancionada-por-el-presidente-abelardo-de-la-espriella-asi-quedaron-las-fechas-de-los-cambios-tributarios/>
13. <https://www.elcolombiano.com/negocios/impuestos-entran-vigor-en-2027-calendario-colombia-LE45273769>
14. <https://goyenlegal.com/ley-de-rescate>
15. <https://www.infobae.com/colombia/2026/12/22/transferencias-entre-cuentas-propias-de-bancos-cambiaran-desde-enero-de-2027-por-nuevas-medidas-que-tendra-el-cobro-del-impuesto-del-4x1000/>
16. <https://laboraldia.com/2026/12/reformatributaria-cambios-en-el-regimen.html>
17. <https://nexo.legal/es/tarifas-regimen-simple/>
18. <https://www.siemprealdia.co/colombia/impuestos/retencion-en-la-fuente-por-salarios/>
19. <https://laboraldia.com/2026/12/reformatributaria-exoneracion-de.html>
20. <https://www.siemprealdia.co/colombia/impuestos/aportes-a-salud-2027-reforma-tributaria/>
21. <https://actualicese.com/alivios-en-sanciones-e-intereses-de-la-ley-de-rescate/>
22. <https://actualicese.com/normalizacion-tributaria-ley-de-rescate-economico/>

Sanción de la ley: <https://actualicese.com/presidente-abelardo-de-la-espriella-sanciono-la-ley-2646-de-2026-la-reforma-tributaria-y-de-ajuste-fiscal/>. Usura: <https://www.superfinanciera.gov.co/publicaciones/10116267>.

[f1]: https://estatuto.co/reforma
[f2]: https://www.siemprealdia.co/colombia/impuestos/tarifas-del-impuesto-de-renta-para-personas-naturales/
[f3]: https://www.siemprealdia.co/colombia/impuestos/personas-naturales-obligadas-a-declarar-renta/
[f4]: https://www.gerencie.com/reforma-tributaria-2026.html
[f5]: https://bu.com.co/sites/default/files/2026-12/Newsflash_Reforma_tributaria_Ley_Rescate_Fiscal_vfinal.pdf
[f6]: https://chapmanwilches.com/ley-de-rescate-economico-supera-su-tramite-en-el-congreso-principales-cambios-tributarios-tras-la-conciliacion/
[f7]: https://actualicese.com/ley-rescate-economico-principales-cambios-2/
[f8]: https://bitakora.co/ley-de-rescate-economico-nomina/
[f9]: https://blog.alegra.com/colombia/sobretasa-renta-empresas-2027/
[f10]: https://actualicese.com/descuento-ica-gmf-ley-rescate-economico/
[f11]: https://actualicese.com/derogatorias-ley-rescate-economico/
[f12]: https://www.infobae.com/colombia/2026/12/25/el-calendario-de-la-ley-de-rescate-fiscal-sancionada-por-el-presidente-abelardo-de-la-espriella-asi-quedaron-las-fechas-de-los-cambios-tributarios/
[f13]: https://www.elcolombiano.com/negocios/impuestos-entran-vigor-en-2027-calendario-colombia-LE45273769
[f14]: https://goyenlegal.com/ley-de-rescate
[f15]: https://www.infobae.com/colombia/2026/12/22/transferencias-entre-cuentas-propias-de-bancos-cambiaran-desde-enero-de-2027-por-nuevas-medidas-que-tendra-el-cobro-del-impuesto-del-4x1000/
[f16]: https://laboraldia.com/2026/12/reformatributaria-cambios-en-el-regimen.html
[f17]: https://nexo.legal/es/tarifas-regimen-simple/
[f18]: https://www.siemprealdia.co/colombia/impuestos/retencion-en-la-fuente-por-salarios/
[f19]: https://laboraldia.com/2026/12/reformatributaria-exoneracion-de.html
[f20]: https://www.siemprealdia.co/colombia/impuestos/aportes-a-salud-2027-reforma-tributaria/
[f21]: https://actualicese.com/alivios-en-sanciones-e-intereses-de-la-ley-de-rescate/
[f22]: https://actualicese.com/normalizacion-tributaria-ley-de-rescate-economico/
