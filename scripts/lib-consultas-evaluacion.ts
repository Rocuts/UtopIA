/** Consultas etiquetadas a mano con las que se calibra la búsqueda de normas. */

/**
 * Consultas que el corpus SI debe poder responder (E.T., decretos, NIIF,
 * resoluciones DIAN). Redactadas como las escribe un agente especialista, no
 * como keywords sueltas: el umbral se calibra sobre el trafico real.
 */
export const CONSULTAS_NORMATIVAS: readonly string[] = [
  'tarifa general del impuesto sobre la renta para personas juridicas',
  'retencion en la fuente por servicios a favor de declarantes',
  'requisitos de la factura electronica de venta y documento soporte',
  'reconocimiento del impuesto diferido bajo NIIF para Pymes',
  'plazos para declarar y pagar renta de personas juridicas',
  'sancion por extemporaneidad en la presentacion de la declaracion',
  'base gravable del impuesto de industria y comercio',
  'descuento tributario por donaciones a entidades sin animo de lucro',
  'requisitos para pertenecer al regimen simple de tributacion',
  'deducibilidad de pagos laborales y aportes parafiscales',
  'IVA en la venta de bienes inmuebles y bienes excluidos',
  'documentacion comprobatoria de precios de transferencia',
  'termino de firmeza de las declaraciones tributarias',
  'medicion posterior de propiedad planta y equipo bajo NIIF',
  'obligados a presentar informacion exogena a la DIAN',
  // Consultas CORTAS estilo tool-call: los especialistas mandan a menudo la
  // cita pelada. Son el extremo bajo de la distribucion normativa y por tanto
  // las que fijan el techo del umbral; sin ellas la calibracion es optimista.
  'Art. 240 E.T. tarifa',
  'Art. 647 E.T. sancion por inexactitud',
  'articulo 771-5 bancarizacion',
  'retencion ICA Bogota',
  'NIIF 16 arrendamientos',
];

/**
 * Consultas-ruido de control. Ninguna tiene respuesta en un corpus tributario
 * colombiano; TODO chunk que el canal vectorial devuelva para estas es un falso
 * positivo. Son el piso empirico del umbral.
 */
export const CONSULTAS_RUIDO: readonly string[] = [
  'receta de arepas de choclo con queso',
  'como entrenar a un cachorro golden retriever',
  'temperatura y tiempo de coccion del salmon al horno',
  'mejores playas de tailandia en temporada seca',
  'como cambiar la correa de distribucion de un renault clio',
  'letra de la cancion bohemian rhapsody',
  'alineacion titular de la seleccion en el ultimo mundial',
  'instrucciones para armar un mueble de melamina',
  'historia de la dinastia ming en china',
  'como configurar un router wifi de doble banda en casa',
  // Ruido ADVERSARIAL: temas administrativos/sanitarios colombianos que rozan
  // el vocabulario del corpus (que incluye Codigo Penal, Codigo de Minas, ley
  // del deporte, resoluciones de MinSalud y MinMinas). Son el peor caso
  // realista y fijan el piso del umbral.
  'sintomas del dengue y cuando acudir al medico',
  'como sacar cita para renovar el pasaporte',
  'que ejercicios fortalecen la espalda baja',
  'cual es la mejor epoca para vacacionar en cartagena',
  'como preparar cafe filtrado en casa',
  'reglas basicas del poker texas holdem',
];
