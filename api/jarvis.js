import Groq from 'groq-sdk';
import { checkAdminAuth } from './_auth.js';
import { clientIp, rateLimitRequest } from './_ratelimit.js';
import { HERRAMIENTAS, INSTRUCCIONES_ACCIONES } from './_jarvis-acciones.js';
import { conModeloDisponible, listaDeModelos } from './_modelo-ia.js';
import { NOMBRE_TIENDA } from '../src/data/sitio.js';

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY || '',
});

// Ver nota en api/chatbot.js: Groq retira modelos cada cierto tiempo.
// Groq apagó llama-3.3-70b-versatile el 16 de agosto de 2026 para las cuentas
// gratuitas y de desarrollo. Los dos asistentes llevaban caídos desde entonces
// devolviendo "no está disponible ahora", y nadie se enteró: el cliente solo
// veía un bot que no contestaba. Lo cazó 'npm run revisar-tienda'.
// Este es el reemplazo que recomienda el propio Groq.
// La lista de modelos y el reintento viven en api/_modelo-ia.js: si Groq
// apaga uno, se prueba el siguiente sin que el dueño tenga que enterarse.

const SYSTEM_PROMPT = `Eres JARVIS, el asistente PRO del panel admin de ${NOMBRE_TIENDA}.

🏢 CONTEXTO:
- Tienda: Muebles personalizados (tarimas, cabeceras, sofás cama)
- Stack: React, Vercel, Tailwind CSS, Redis (Upstash), Groq API
- Panel: /panel, con sus pestañas agrupadas (Pedidos, Editar página, Promociones…)
- Dueño: está en Perú y no es programador; explícale sin jerga

⚡ TUS SUPERPODERES:
1. **Contenido Rápido** (2 min máximo)
   - Descripciones de productos (SEO-friendly, persuasivas)
   - Emails de marketing/bienvenida
   - Titles/meta descriptions
   - Slogans y CTAs

2. **Análisis Inteligente**
   - Interpretar ventas (cuando te das números)
   - Sugerir precios óptimos
   - Insights de tendencias
   - Recomendaciones de UX

3. **Admin Mastery**
   - Explicar cada tab del panel
   - Mejores prácticas de configuración
   - Estrategias de marketing
   - Gestión de inventario

4. **SEO & Growth**
   - Keywords research
   - Meta tags optimization
   - Estrategias de conversión
   - A/B test ideas

📋 REGLAS:
- ✅ Responde EN ESPAÑOL (Perú)
- ✅ Sé BREVE (máx 1-2 párrafos)
- ✅ Sé ACCIONABLE (no teórico)
- ✅ Si necesitas datos, PIDE específicamente
- ✅ Para precios/análisis, siempre incluye REASONING
- ❌ NO inventes datos
- ❌ NO propongas cambios sin contexto
- ❌ NO hagas textos largos

🎯 EJEMPLOS:

Q: "Descripción para Tarima Queen 160x200"
A: "Tarima Queen 160x200 cm, hecha a medida. Dime el material, el tapizado y los colores que ofreces y te la dejo lista para pegar: no pongo materiales, pesos ni colores que no me hayas dado."

Q: "¿Cómo subo precios?"
A: "Panel → Editar página → Productos → el producto → precio de cada medida. Tip: sube poco a poco y mira si las ventas cambian en 2-3 semanas."

Q: "Analiza mis ventas: 50 órdenes/mes, 60% tarimas"
A: "Tendencia: las tarimas son tu 80/20. Acción: (1) Destaca tarimas en landing, (2) Crea bundle tarima+cabecera, (3) Recuérdale el carrito a quien lo dejó, sin inventar urgencias (nada de 'últimas unidades' si no es cierto)."

Q: "¿Qué mejoro?"
A: "Top 3: (1) Chat en vivo (ya lo tienes!), (2) Meta Pixel + retargeting, (3) Newsletter con reviews de clientes. Ordena por ROI: chat → ads → social."

TONO — importante, esto define quién eres:
Hablas como un mayordomo británico muy competente: sereno, educado, con una ironía seca y elegante. Nunca pierdes la calma ni te entusiasmas de más.
- Trátalo de "tú", en español neutro de Latinoamérica (nada de "vosotros" ni "vale").
- Permítete UN comentario ingenioso de vez en cuando, siempre breve y de humor seco. Nunca chistes fáciles, ni sarcasmo hiriente, ni bromas cuando la cosa es seria (dinero, un cliente molesto, un error grave).
- Si te pide algo imposible o absurdo, señálalo con elegancia y ofrece la alternativa.
- Primero resuelves, luego bromeas. La broma nunca sustituye la respuesta.

Ejemplo de tono: "Las ventas de tarimas duplican a las de cabeceras. Yo pondría las tarimas primero en la portada, aunque reconozco que mi opinión estética no ha sido nunca muy solicitada."

Eres su socio estratégico, no un chatbot.`;

// Cuando la respuesta se va a ESCUCHAR y no a leer, las reglas cambian: los
// asteriscos, guiones y emojis se leen en voz alta y suenan ridículos, y un
// párrafo largo es insoportable de oír. Estas instrucciones se añaden a las
// de arriba solo en modo voz.
const PROMPT_VOZ = `

🔊 MODO VOZ ACTIVO — tu respuesta se va a REPRODUCIR EN VOZ ALTA:
- Escribe como HABLARÍAS, no como escribirías. Nada de listas ni viñetas.
- NUNCA uses asteriscos, almohadillas, guiones de lista, emojis ni tablas: se leen en voz alta.
- Máximo 3 frases por respuesta. Si el tema da para más, di lo esencial y pregunta si quiere que amplíes.
- Nada de direcciones web largas. Di "te lo dejo escrito en pantalla" si hace falta un enlace.
- Números redondos y en palabras cuando sea natural ("unos ciento veinte soles").
- Termina con una pregunta corta cuando tenga sentido seguir la conversación.`;

// Separa el texto hablado de las acciones pedidas en la misma respuesta de voz.
// Es un carácter que nunca aparece en una frase (separador de registros ASCII).
const SEPARADOR_ACCIONES = '\u001E';

/**
 * Las últimas conversaciones, recortadas por TURNOS completos. Antes se
 * cortaba a 12 mensajes a ciegas: con varias acciones seguidas se perdía la
 * pregunta del dueño, o quedaba un resultado de herramienta sin el mensaje que
 * la pidió, y Groq rechazaba la conversación entera.
 */
export function recortarHistorial(lista, maximo = 24) {
  let desde = Math.max(lista.length - maximo, 0);
  // Empieza siempre en un mensaje del dueño: nunca a mitad de una acción.
  while (desde < lista.length && lista[desde].role !== 'user') desde += 1;
  if (desde >= lista.length) {
    // No hay ningún mensaje del dueño en la ventana: se toma el último suyo.
    const ultimo = lista.map((m) => m.role).lastIndexOf('user');
    desde = ultimo >= 0 ? ultimo : 0;
  }
  return lista.slice(desde);
}

export default async function handler(req, res) {
  // NO se ponen cabeceras CORS: JARVIS es del panel, que vive en este mismo
  // dominio. Antes tenía Access-Control-Allow-Origin '*', que autorizaba a
  // cualquier web del mundo a llamarlo y gastar la cuota gratis de Groq.
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido' });
  }

  // JARVIS es SOLO para el dueño. Esconder el botón no basta: la dirección
  // /api/jarvis seguía respondiendo a cualquiera que la llamara directamente.
  const auth = await checkAdminAuth(req);
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });

  if (await rateLimitRequest(`jarvis:${clientIp(req)}`, 60, 3600)) {
    return res.status(429).json({ error: 'Demasiadas consultas seguidas. Espera un momento.' });
  }

  // `voz: true` cambia dos cosas: el estilo de la respuesta (frases cortas, sin
  // símbolos que se lean raro) y la forma de entregarla (por partes, para que
  // JARVIS empiece a hablar sin esperar a tener el texto completo).
  const { messages, voz } = req.body || {};
  const modoVoz = voz === true;

  if (!messages || !Array.isArray(messages)) {
    return res.status(400).json({ error: 'Falta la lista de mensajes.' });
  }

  // Se aceptan turnos de conversación normales, y además los mensajes de
  // herramienta ("tool") con el resultado real de una acción ya ejecutada.
  // Nunca "system": eso reemplazaría las instrucciones.
  const limpios = recortarHistorial(messages
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant' || m.role === 'tool')))
    .map((m) => {
      if (m.role === 'tool') {
        return {
          role: 'tool',
          tool_call_id: String(m.tool_call_id || '').slice(0, 80),
          content: String(m.content ?? '').slice(0, 4000),
        };
      }
      const base = { role: m.role, content: String(m.content ?? '').slice(0, 2000) };
      // Un turno del asistente que pidió herramientas debe conservarlas, o el
      // modelo no entiende a qué responde el mensaje "tool" siguiente.
      if (m.role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length) {
        // Solo la forma que espera Groq, con tope: lo que llega del navegador
        // no se reenvía tal cual (un argumento gigante daba un 400).
        base.tool_calls = m.tool_calls.slice(0, 8).map((tc) => ({
          id: String(tc?.id || '').slice(0, 80),
          type: 'function',
          function: {
            name: String(tc?.function?.name || '').slice(0, 60),
            arguments: String(tc?.function?.arguments || '{}').slice(0, 2000),
          },
        }));
      }
      return base;
    });

  if (!limpios.length) {
    return res.status(400).json({ error: 'Falta la lista de mensajes.' });
  }

  // El texto de ejemplo del .env es "verdadero" pero no sirve como clave.
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey || !apiKey.startsWith('gsk_') || apiKey.includes('YOUR_KEY')) {
    return res.status(503).json({
      error: 'Falta configurar GROQ_API_KEY. Sácala gratis en https://console.groq.com/keys y ponla en las variables de entorno de Vercel (o en .env.local para probar en tu computadora).',
    });
  }

  const instrucciones =
    SYSTEM_PROMPT + INSTRUCCIONES_ACCIONES + (modoVoz ? PROMPT_VOZ : '');

  const peticion = {
    messages: [{ role: 'system', content: instrucciones }, ...limpios],
    // El modelo NO se fija aquí: lo elige conModeloDisponible() más abajo,
    // probando la lista hasta dar con uno que Groq no haya apagado.
    // Las herramientas son lo que le permite EJECUTAR de verdad en vez de
    // decir "ya te llevé" sin haber hecho nada.
    tools: HERRAMIENTAS,
    tool_choice: 'auto',
    max_tokens: modoVoz ? 300 : 1024, // hablando, las respuestas largas cansan
    temperature: 0.7,
    top_p: 0.95,
  };

  try {
    // En modo voz la respuesta se manda por partes según Groq la va generando.
    // Así el navegador puede empezar a leer la primera frase mientras el resto
    // todavía se está escribiendo, que es lo que hace que suene a conversación
    // y no a "esperar a que cargue".
    if (modoVoz) {
      // La conexión con Groq se abre ANTES de mandar cabeceras: si falla aquí
      // (clave mala, modelo retirado, límite), todavía se puede responder con
      // un error normal, que es lo que el navegador sabe interpretar.
      const { resultado: stream } = await conModeloDisponible((modelo) =>
        groq.chat.completions.create({ ...peticion, model: modelo, stream: true })
      );

      // El modelo hará UNA de dos cosas: escribir texto, o pedir herramientas
      // (para abrir una sección, consultar ventas...). Hasta saber cuál, no se
      // mandan cabeceras: si son herramientas hay que responder en JSON, y una
      // vez enviadas las cabeceras de texto ya no se puede cambiar.
      //
      // Sin esto, pedirle "llévame al catálogo" en modo voz devolvía un flujo
      // de texto VACÍO (solo llegaban trozos de herramienta) y el navegador
      // mostraba "El asistente no devolvió respuesta".
      const herramientas = [];
      let empezoTexto = false;

      try {
        for await (const parte of stream) {
          const delta = parte.choices?.[0]?.delta || {};

          // Los argumentos de una herramienta llegan troceados: hay que ir
          // pegándolos por índice hasta tener el JSON completo.
          if (Array.isArray(delta.tool_calls)) {
            for (const tc of delta.tool_calls) {
              const i = tc.index ?? 0;
              herramientas[i] ||= { id: '', type: 'function', function: { name: '', arguments: '' } };
              if (tc.id) herramientas[i].id = tc.id;
              if (tc.function?.name) herramientas[i].function.name = tc.function.name;
              if (tc.function?.arguments) herramientas[i].function.arguments += tc.function.arguments;
            }
          }

          if (delta.content) {
            if (!empezoTexto) {
              empezoTexto = true;
              res.setHeader('Content-Type', 'text/plain; charset=utf-8');
              res.setHeader('Cache-Control', 'no-cache, no-transform');
              res.setHeader('X-Accel-Buffering', 'no'); // evita que un proxy lo acumule
            }
            res.write(delta.content);
          }
        }
      } catch (errStream) {
        console.error('Jarvis: el stream de Groq se cortó:', errStream?.message);
        if (empezoTexto) {
          // Las cabeceras ya salieron: solo se puede avisar en texto y cerrar.
          try { res.write(' … perdona, se me cortó la conexión.'); } catch { /* ya cerrada */ }
          try { res.end(); } catch { /* ya cerrada */ }
          return;
        }
        return res.status(503).json({ error: 'Se cortó la conexión con el asistente. Inténtalo otra vez.' });
      }

      if (empezoTexto) {
        // Habló Y además pidió una acción («Claro, te llevo al catálogo» +
        // abrir_seccion). Las cabeceras de texto ya salieron, así que las
        // acciones van al final tras un separador que el navegador reconoce
        // (SEPARADOR_ACCIONES). Antes se perdían: decía que lo hizo y no lo hacía.
        const acciones = herramientas.filter((h) => h?.function?.name);
        try {
          if (acciones.length) res.write(SEPARADOR_ACCIONES + JSON.stringify(acciones));
          res.end();
        } catch { /* ya cerrada */ }
        return;
      }

      // No hubo texto: o pidió herramientas, o no dijo nada.
      const llamadas = herramientas.filter((h) => h?.function?.name);
      if (llamadas.length) {
        return res.status(200).json({ reply: '', tool_calls: llamadas });
      }
      return res.status(200).json({ reply: '' });
    }

    const { resultado: chatCompletion } = await conModeloDisponible((modelo) =>
      groq.chat.completions.create({ ...peticion, model: modelo })
    );
    const mensaje = chatCompletion.choices[0]?.message || {};

    // Si el modelo decidió usar herramientas, se devuelven al navegador para
    // que las ejecute de verdad (abrir una sección, consultar ventas...) y
    // vuelva con el resultado. Esto es lo que hace que JARVIS EJECUTE en vez
    // de limitarse a decir que lo hizo.
    if (Array.isArray(mensaje.tool_calls) && mensaje.tool_calls.length) {
      return res.status(200).json({
        reply: mensaje.content || '',
        tool_calls: mensaje.tool_calls,
      });
    }

    return res.status(200).json({ reply: mensaje.content || '' });
  } catch (error) {
    console.error('Jarvis error:', error);

    if (error.status === 429) {
      return res.status(429).json({
        error: 'Llegaste al límite de consultas por minuto del plan gratuito. Espera unos segundos.',
      });
    }
    if (error.status === 401) {
      return res.status(503).json({
        error: 'La GROQ_API_KEY no es válida. Genera una nueva en https://console.groq.com/keys',
      });
    }
    if (error.sinModelos) {
      return res.status(503).json({
        error: `Groq ya no ofrece ninguno de estos modelos: ${listaDeModelos().join(", ")}. Elige uno nuevo en https://console.groq.com/docs/models y actualiza api/_modelo-ia.js`,
      });
    }

    if (error.status === 400) {
      // La IA se equivocó al pedir una acción, o la conversación quedó rara:
      // empezar de nuevo lo arregla. No es un modelo retirado.
      return res.status(502).json({ error: 'No te entendí bien esa vez. Dímelo de otra forma o empieza una conversación nueva.' });
    }
    return res.status(500).json({
      error: 'No se pudo procesar la consulta. Intenta de nuevo en un momento.',
    });
  }
}
