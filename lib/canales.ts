// Envía respuestas por el canal correcto: WhatsApp, Messenger o Instagram.

import type { Canal } from "./almacen";
import type { Respuesta } from "./bot";
import { enviarMeta } from "./messenger";
import { enviar as enviarWhatsApp, leerConfig } from "./whatsapp";

export async function enviarPorCanal(canal: Canal, persona: string, respuestas: Respuesta[]): Promise<void> {
  if (!respuestas.length || canal === "simulador") return;
  if (canal === "whatsapp") {
    const config = leerConfig();
    if (!config) throw new Error("Faltan WHATSAPP_TOKEN o WHATSAPP_PHONE_NUMBER_ID");
    return enviarWhatsApp(config, persona, respuestas);
  }
  return enviarMeta(persona, respuestas);
}
