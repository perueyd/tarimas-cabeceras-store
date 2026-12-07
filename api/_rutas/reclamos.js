import { hasDB, redisCmd, reemplazarEnLista } from '../_store.js';
import { avisarError } from '../_alertas.js';
import { s } from '../_pricing.js';
import { checkAdminAuth } from '../_auth.js';
import { clientIp, rateLimitRequest } from '../_ratelimit.js';

// Libro de Reclamaciones Virtual — exigido por el Código de Protección y
// Defensa del Consumidor (Ley 29571) y su reglamento (D.S. 011-2011-PCM y
// modificatorias) para todo establecimiento comercial, incluidas las tiendas
// online. Debe estar accesible sin necesidad de comprar ni iniciar sesión.
//
// POST  -> registra un reclamo o queja (público, cualquier visitante, sin clave).
// GET   -> Authorization: Bearer <admin>  lista todos los reclamos (panel del negocio).
// PATCH -> Authorization: Bearer <admin>  el dueño registra su respuesta a un reclamo (por folio).
// No hay DELETE a propósito: los reclamos son un registro legal, no se borran.
//
// El límite de intentos del POST es generoso a propósito: por ley el libro
// debe quedar accesible sin fricción para cualquier visitante.

const TIPOS_DOC = ['DNI', 'CE', 'Pasaporte'];
const TIPOS_RECLAMO = ['Reclamo', 'Queja'];
const TIPOS_BIEN = ['Producto', 'Servicio'];

async function nextFolio() {
  // El año de LIMA: Vercel corre en UTC y desde las 7 p. m. del 31 de
  // diciembre el folio salía con el año siguiente.
  const year = Number(new Intl.DateTimeFormat('en', { timeZone: 'America/Lima', year: 'numeric' }).format(new Date()));
  if (hasDB) {
    try {
      const data = await redisCmd(['INCR', `reclamos:contador:${year}`]);
      return `RC-${year}-${String(data.result).padStart(4, '0')}`;
    } catch { /* usa el respaldo de abajo */ }
  }
  return `RC-${year}-${Date.now().toString(36).toUpperCase()}`;
}

export default async function handler(req, res) {
  if (req.method === 'POST') {
    if (await rateLimitRequest(`reclamos-post:${clientIp(req)}`, 8, 3600)) {
      return res.status(429).json({ error: 'Ya registraste varios reclamos seguidos. Si necesitas enviar más, escríbenos por WhatsApp.' });
    }
    const body = req.body || {};
    const tipo = TIPOS_RECLAMO.includes(body.tipo) ? body.tipo : null;
    const nombre = s(body.nombre, 150).trim();
    const tipoDocumento = TIPOS_DOC.includes(body.tipoDocumento) ? body.tipoDocumento : null;
    const numeroDocumento = s(body.numeroDocumento, 20).trim();
    const domicilio = s(body.domicilio, 300).trim();
    const telefono = s(body.telefono, 30).trim();
    const email = s(body.email, 120).trim();
    const bienTipo = TIPOS_BIEN.includes(body.bienTipo) ? body.bienTipo : 'Producto';
    const bienDescripcion = s(body.bienDescripcion, 300).trim();
    const detalle = s(body.detalle, 2000).trim();
    const pedido = s(body.pedido, 1000).trim();
    // Del formato oficial (Anexo I): monto reclamado, padre o madre si quien
    // reclama es menor de edad, y por dónde quiere la respuesta.
    const montoReclamado = s(body.montoReclamado, 12).replace(/[^\d.,]/g, '');
    const menorDeEdad = body.menorDeEdad === true;
    const padreMadre = menorDeEdad ? s(body.padreMadre, 150).trim() : '';
    const respuestaPor = body.respuestaPor === 'Carta a mi domicilio' ? 'Carta a mi domicilio' : 'Correo electrónico';

    if (!tipo || !nombre || !tipoDocumento || !numeroDocumento || !domicilio || !telefono || !email || !detalle || (menorDeEdad && !padreMadre)) {
      return res.status(400).json({ error: 'Completa todos los campos obligatorios.' });
    }

    const reclamo = {
      folio: await nextFolio(),
      fecha: new Date().toISOString(),
      tipo,
      consumidor: { nombre, tipoDocumento, numeroDocumento, domicilio, telefono, email, ...(menorDeEdad && { padreMadre }) },
      bien: { tipo: bienTipo, descripcion: bienDescripcion, ...(montoReclamado && { montoReclamado }) },
      respuestaPor,
      detalle,
      pedido,
      estado: 'Pendiente',
      respuesta: '',
      fechaRespuesta: null,
    };

    if (hasDB) {
      try {
        await redisCmd(['LPUSH', 'reclamos', JSON.stringify(reclamo)]);
      } catch {
        console.log('RECLAMO (error Redis, respaldo en logs):', JSON.stringify(reclamo));
        // Antes se le daba el folio como si estuviera registrado y nadie se
        // enteraba: el plazo legal corría sin que el dueño viera el reclamo.
        // El aviso lleva solo el folio (nada personal); el texto está en los registros.
        await avisarError('libro de reclamaciones', `No se guardó el reclamo ${reclamo.folio}: está en los registros de Vercel.`).catch(() => {});
        return res.status(503).json({ error: 'No pudimos registrar tu reclamo en este momento. Inténtalo de nuevo en unos minutos.' });
      }
    } else {
      console.log('RECLAMO (BD no configurada):', JSON.stringify(reclamo));
    }

    return res.status(200).json({ ok: true, folio: reclamo.folio, fecha: reclamo.fecha });
  }

  if (req.method === 'GET') {
    const auth = await checkAdminAuth(req);
    if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
    if (!hasDB) return res.status(200).json({ reclamos: [] });
    // Todos (la ley obliga a conservarlos y responderlos), del más nuevo al más
    // antiguo: responder uno lo mueve al principio de la lista de Redis.
    const data = await redisCmd(['LRANGE', 'reclamos', '0', '-1']);
    const reclamos = (data.result || [])
      .map((r) => {
        try { return JSON.parse(r); } catch { return null; }
      })
      .filter(Boolean)
      .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
    return res.status(200).json({ reclamos });
  }

  if (req.method === 'PATCH') {
    const auth = await checkAdminAuth(req);
    if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
    if (!hasDB) return res.status(501).json({ error: 'Base de datos no conectada.' });
    const folio = s(req.body?.folio, 30);
    const respuesta = s(req.body?.respuesta, 2000).trim();
    if (!folio || !respuesta) return res.status(400).json({ error: 'Falta el folio o la respuesta.' });

    const data = await redisCmd(['LRANGE', 'reclamos', '0', '-1']);
    const list = data.result || [];
    for (let i = 0; i < list.length; i++) {
      let r;
      try { r = JSON.parse(list[i]); } catch { continue; }
      if (r.folio !== folio) continue;
      // Una respuesta ya dada es parte del registro legal: no se reescribe
      // (ni su texto ni su fecha). Antes un segundo envío la pisaba.
      if (r.estado === 'Respondido') {
        return res.status(409).json({ error: 'Este reclamo ya tiene respuesta registrada y no se puede cambiar.', reclamo: r });
      }
      r.respuesta = respuesta;
      r.estado = 'Respondido';
      r.fechaRespuesta = new Date().toISOString();
      // Por VALOR, no por posición: perder un asiento del Libro de
      // Reclamaciones incumple la Ley 29571. Sin try: si Redis falla, que se
      // vea el error y no un «reclamo no encontrado».
      await reemplazarEnLista('reclamos', list[i], JSON.stringify(r));
      return res.status(200).json({ ok: true, reclamo: r });
    }
    return res.status(404).json({ error: 'Reclamo no encontrado.' });
  }

  return res.status(405).json({ error: 'Método no permitido' });
}
