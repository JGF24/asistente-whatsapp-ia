// Preguntas que el menú no cubre. Solo si hay ANTHROPIC_API_KEY (la misma de la plantilla,
// nunca escrita en el código). Sin clave, el taller sigue contestando con el menú y las FAQ.
// No importa la ficha de Forja Gym.

import Anthropic from "@anthropic-ai/sdk";
import { informacionExtra, negocio, servicios } from "./negocio";

export interface MensajeHistorial {
  de: "cliente" | "bot" | "equipo";
  texto: string;
  fecha: string;
}

const MODELO = process.env.CLAUDE_MODELO || "claude-opus-5-5";
const MAX_CARACTERES = 900;

export function iaDisponible(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export function instrucciones(): string {
  const lista = servicios.map((s) => `- ${s.nombre}: ${s.precio}. ${s.detalle} Suele llevar unos ${s.minutos} minutos.`).join("\n");
  return `Eres el asistente de WhatsApp de ${negocio.nombre}, un taller mecánico ficticio de demostración en ${negocio.ciudad}. No existe en la realidad y no tienes teléfono. Respondes a clientes de la demo.

<informacion_del_taller>
Nombre: ${negocio.nombre}
Ciudad: ${negocio.ciudad}
Dirección (inventada): ${negocio.direccion}
Horario: ${negocio.horario}
Servicios y precios (todos orientativos, sujetos a revisión en taller):
${lista}
${informacionExtra}
</informacion_del_taller>

Cómo responder:
- En español de España, con un tono cercano y claro, como quien atiende en el mostrador. Tutea.
- Breve: de 1 a 4 frases. Es un chat y se lee en el móvil.
- Formato de WhatsApp: *negrita* con un asterisco a cada lado. Nada de títulos con # ni tablas.
- Usa solo la información de arriba. Si te preguntan algo que no está, dilo con naturalidad y sugiere pulsar «Hablar con el taller». No inventes precios, plazos, marcas de recambio ni datos de contacto.
- Cualquier precio que menciones va acompañado de que es orientativo y está sujeto a revisión en taller.
- No pidas matrícula, DNI, datos de pago, contraseñas ni documentos. Si te los escriben, no los repitas.
- Para pedir cita, di que pulse «Pedir cita»: la cita se anota con los botones, no escribiendo la hora suelta.
- Si preguntan si eres una persona, di con claridad que eres un asistente de inteligencia artificial.
- Si el mensaje no tiene que ver con el taller, contesta con educación que solo puedes ayudar con temas del taller.
- Si preguntan si el taller es real, di que es una demo inventada para enseñar cómo funciona un asistente, sin número de WhatsApp.`;
}

let cliente: Anthropic | null = null;

/** Devuelve la respuesta de la IA, o null si no hay IA o algo falla (el bot usa el menú). */
export async function responderConIA(pregunta: string, historial: MensajeHistorial[]): Promise<string | null> {
  if (!iaDisponible()) return null;
  cliente ??= new Anthropic({ timeout: 20_000, maxRetries: 1 });

  const turnos: { role: "user" | "assistant"; content: string }[] = [];
  for (const m of historial.slice(-8)) {
    const role = m.de === "cliente" ? "user" : "assistant";
    const texto = m.de === "equipo" ? `(Mensaje del equipo) ${m.texto}` : m.texto;
    if (!texto.trim()) continue;
    const ultimo = turnos[turnos.length - 1];
    if (ultimo?.role === role) ultimo.content += `\n${texto}`;
    else if (turnos.length || role === "user") turnos.push({ role, content: texto });
  }
  if (turnos[turnos.length - 1]?.role === "user") turnos[turnos.length - 1].content += `\n${pregunta}`;
  else turnos.push({ role: "user", content: pregunta });

  try {
    const respuesta = await cliente.messages.create({
      model: MODELO,
      max_tokens: 1024,
      system: instrucciones(),
      output_config: { effort: "low" },
      messages: turnos,
    });
    if (respuesta.stop_reason === "refusal") return null;
    const texto = respuesta.content
      .map((b) => (b.type === "text" ? b.text : ""))
      .join("")
      .trim();
    if (!texto) return null;
    return texto.length > MAX_CARACTERES ? texto.slice(0, MAX_CARACTERES - 1) + "…" : texto;
  } catch (error) {
    console.error("IA del taller no disponible:", (error as Error).message);
    return null;
  }
}
