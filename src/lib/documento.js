// Validar el DNI o el RUC que el cliente escribe al comprar.
//
// POR QUÉ IMPORTA: con estos datos se emite la boleta o la factura. Un dígito
// mal y el comprobante sale a nombre de otra persona o directamente lo rechaza
// la SUNAT — y para entonces el mueble ya se entregó. Es mucho más barato
// cazar el error mientras el cliente todavía está en la pantalla.
//
// Vive en src/lib para que lo usen los dos lados: el navegador avisa al
// instante, y el servidor vuelve a comprobarlo porque nada que venga del
// navegador se cree sin revisar.

/** DNI peruano: 8 dígitos. No tiene dígito verificador que se pueda comprobar. */
export function dniValido(valor) {
  return /^\d{8}$/.test(String(valor || '').trim());
}

// Documento de quien pide BOLETA. SUNAT pide «tipo y número de documento» del
// cliente (R.S. 007-99/SUNAT, art. 8) y su lista oficial de documentos
// (catálogo 06) incluye el carné de extranjería y el pasaporte: sin ellos, un
// extranjero sin DNI que compra más de S/ 700 no podía recibir una boleta
// correcta (pedido del dueño, 08/12/2026). La factura siempre exige RUC.
export const DOCUMENTOS_BOLETA = {
  DNI: 'DNI',
  CE: 'Carné de extranjería',
  PASAPORTE: 'Pasaporte',
};

/** El tipo de documento de la boleta; cualquier valor desconocido (o pedidos antiguos) es DNI. */
export function identidadDe(valor) {
  return Object.hasOwn(DOCUMENTOS_BOLETA, valor) ? valor : 'DNI';
}

/**
 * Carné de extranjería o pasaporte: letras y números, de 4 a 15. No tienen
 * dígito verificador; el facturador acepta hasta 15, así que nada de lo que
 * pase aquí lo rechaza allá.
 */
export function docExtranjeroValido(valor) {
  return /^[A-Z0-9]{4,15}$/i.test(String(valor || '').trim());
}

// Los dos primeros dígitos del RUC dicen qué tipo de contribuyente es:
//   10 = persona natural con negocio   ·   15 y 17 = casos especiales
//   20 = persona jurídica (empresa)
// Cualquier otro inicio es un número inventado.
const INICIOS_RUC = ['10', '15', '17', '20'];

/**
 * RUC peruano: 11 dígitos, y el último es un dígito verificador que se calcula
 * a partir de los otros diez. Comprobarlo detecta la mayoría de los errores de
 * tecleo sin preguntarle nada a nadie.
 */
export function rucValido(valor) {
  const ruc = String(valor || '').trim();
  if (!/^\d{11}$/.test(ruc)) return false;
  if (!INICIOS_RUC.includes(ruc.slice(0, 2))) return false;

  // Cada posición pesa distinto; se suman los productos y el verificador es
  // lo que falta para llegar al siguiente múltiplo de 11.
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((total, peso, i) => total + peso * Number(ruc[i]), 0);
  const resto = 11 - (suma % 11);
  const esperado = resto === 10 ? 0 : resto === 11 ? 1 : resto;
  return esperado === Number(ruc[10]);
}

/**
 * Revisa los datos del comprobante y devuelve el primer problema encontrado,
 * o null si está todo bien. El mensaje se le enseña tal cual al cliente, así
 * que dice qué hacer, no qué falló.
 */
export function revisarComprobante({ tipo, numero, razonSocial, identidad } = {}) {
  if (tipo === 'factura') {
    if (!rucValido(numero)) {
      return 'El RUC debe tener 11 dígitos y empezar en 10, 15, 17 o 20. Revisa que no falte ninguno.';
    }
    if (!String(razonSocial || '').trim()) {
      return 'Escribe la razón social o el nombre de la empresa, tal como figura en la SUNAT.';
    }
    return null;
  }
  // Por defecto, boleta.
  const doc = identidadDe(identidad);
  if (doc === 'DNI') return dniValido(numero) ? null : 'El DNI debe tener 8 dígitos.';
  return docExtranjeroValido(numero)
    ? null
    : `El número de tu ${DOCUMENTOS_BOLETA[doc].toLowerCase()} lleva solo letras y números (de 4 a 15), sin espacios ni guiones.`;
}

/** Texto corto para enseñar el documento en el panel y en los correos. */
export function etiquetaComprobante({ tipo, numero, razonSocial, identidad } = {}) {
  if (!numero) return '';
  return tipo === 'factura'
    ? `Factura · RUC ${numero}${razonSocial ? ` · ${razonSocial}` : ''}`
    : `Boleta · ${DOCUMENTOS_BOLETA[identidadDe(identidad)]} ${numero}`;
}

/**
 * Datos del comprobante tal como llegan del checkout, ya revisados. Lo usan los
 * dos caminos de compra (pago manual y Culqi): antes solo el manual los
 * guardaba, así que los pedidos pagados con tarjeta llegaban sin DNI ni RUC.
 * Si no cuadran, el pedido NO se bloquea: se guarda sin ellos y el dueño los
 * pide por WhatsApp. Perder una venta por un DNI mal tecleado sería peor.
 */
export function leerDatosComprobante(body = {}) {
  const tipo = String(body.docTipo ?? '').slice(0, 10) === 'factura' ? 'factura' : 'boleta';
  const identidad = tipo === 'boleta' ? identidadDe(body.docIdentidad) : 'DNI';
  const numero = String(body.docNumero ?? '').slice(0, 15).trim();
  const razonSocial = String(body.razonSocial ?? '').slice(0, 150).trim();
  if (!numero || revisarComprobante({ tipo, numero, razonSocial, identidad })) return {};
  return {
    docTipo: tipo,
    // El carné y el pasaporte se guardan en mayúsculas, como los escribe SUNAT.
    docNumero: identidad === 'DNI' ? numero : numero.toUpperCase(),
    ...(tipo === 'factura' ? { razonSocial } : {}),
    // Solo se anota si NO es DNI: así los pedidos de siempre quedan igual.
    ...(identidad !== 'DNI' ? { docIdentidad: identidad } : {}),
  };
}
