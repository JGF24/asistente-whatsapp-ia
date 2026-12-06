// Respuestas con IA (Claude) para las preguntas que el menú no entiende.
//
// - Solo se usa si hay ANTHROPIC_API_KEY. Sin clave, el bot sigue funcionando con el menú.
// - Solo responde con la información del negocio (lib/negocio.ts): si algo no está ahí,
//   lo dice y ofrece hablar con una persona. Nunca inventa precios ni horarios.
// - Recuerda los últimos mensajes de la conversación para entender "¿y el sábado?".

import Anthropic from "@anthropic-ai/sdk";
import { clases, diasConClases, informacionExtra, negocio, planes } from "./negocio";

export interface MensajeHistorial {
  de: "cliente" | "bot" | "equipo";
  texto: string;
  fecha: string;
}

const MODELO = process.env.CLAUDE_MODELO || "claude-opus-5-5";
const MAX_CARACTERES = 900; // WhatsApp admite 4096, pero en el móvil se lee mejor corto

export function iaDisponible(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export function instrucciones(): string {
  const horario = diasConClases
    .map((d) => `${d.nombre}: ` + clases[d.id].map((c) => `${c.hora} ${c.nombre} (${c.monitor})`).join(", "))
    .join("\n");
  return `Eres el asistente de WhatsApp de ${negocio.nombre}. Respondes a clientes y posibles clientes.

<informacion_del_negocio>
Dirección: ${negocio.direccion}
Horario: ${negocio.horario}
Planes:
${planes.map((p) => `- ${p.nombre}: ${p.precio}. ${p.detalle}`).join("\n")}
Clases colectivas:
${horario}
Domingo: sin clases (la sala está abierta).
${informacionExtra}
</informacion_del_negocio>

Cómo responder:
- En español de España, con un tono cercano y natural, como una persona de recepción amable.
- Breve: de 1 a 4 frases. Es WhatsApp y se lee en el móvil.
- Formato de WhatsApp: *negrita* con un asterisco a cada lado. Nada de títulos con # ni tablas.
- Usa solo la información de arriba. Si te preguntan algo que no está, dilo con naturalidad y sugiere pulsar «Hablar con persona». No inventes precios, horarios, ofertas ni datos.
- No pidas datos personales, ni de pago, ni contraseñas.
- Para reservar la clase de prueba, di que pulse «Reservar gratis»: la reserva se hace con los botones, no por texto.
- Si el mensaje no tiene que ver con el gimnasio, contesta amablemente que solo puedes ayudar con temas del gimnasio.`;
}

let cliente: Anthropic | null = null;

/** Devuelve la respuesta de la IA, o null si no hay IA o algo falla (el bot usará el menú). */
export async function responderConIA(pregunta: string, historial: MensajeHistorial[]): Promise<string | null> {
  if (!iaDisponible()) return null;
  cliente ??= new Anthropic({ timeout: 20_000, maxRetries: 1 });

  // La API necesita turnos alternos y que el primero sea del usuario.
  const turnos: { role: "user" | "assistant"; content: string }[] = [];
  for (const m of historial.slice(-8)) {
    const role = m.de === "cliente" ? "user" : "assistant";
    const texto = m.de === "equipo" ? `(Mensaje del equipo) ${m.texto}` : m.texto;
    if (!texto.trim()) continue;
    const ultimo = turnos[turnos.length - 1];
    if (ultimo?.role === role) ultimo.content += `\n${texto}`;
    else if (turnos.length || role === "user") turnos.push({ role, content: texto });
  }
  // La pregunta actual va al final, como turno del cliente.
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
    console.error("IA no disponible:", (error as Error).message);
    return null;
  }
}
