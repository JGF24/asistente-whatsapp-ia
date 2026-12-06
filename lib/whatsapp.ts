// Todo lo específico de la API oficial de WhatsApp (Cloud API de Meta):
// leer los avisos que llegan al webhook, comprobar su firma y enviar respuestas.

import { createHmac, timingSafeEqual } from "node:crypto";
import type { Entrada, Respuesta } from "./bot";

export interface MensajeEntrante {
  id: string;
  de: string; // número del cliente, p. ej. "34600000000"
  nombre?: string;
  entrada: Entrada;
}

// ---------- Firma ----------

/** Comprueba la cabecera X-Hub-Signature-256 que Meta añade a cada aviso. */
export function firmaValida(cuerpo: string, cabecera: string | null, secreto: string): boolean {
  if (!cabecera?.startsWith("sha256=") || !secreto) return false;
  const esperada = createHmac("sha256", secreto).update(cuerpo, "utf8").digest();
  let recibida: Buffer;
  try {
    recibida = Buffer.from(cabecera.slice(7), "hex");
  } catch {
    return false;
  }
  return recibida.length === esperada.length && timingSafeEqual(recibida, esperada);
}

// ---------- Leer avisos ----------

interface AvisoWhatsApp {
  object?: string;
  entry?: {
    changes?: {
      field?: string;
      value?: {
        contacts?: { wa_id?: string; profile?: { name?: string } }[];
        messages?: {
          id?: string;
          from?: string;
          type?: string;
          text?: { body?: string };
          interactive?: {
            type?: string;
            button_reply?: { id?: string; title?: string };
            list_reply?: { id?: string; title?: string };
          };
          button?: { payload?: string; text?: string };
        }[];
      };
    }[];
  }[];
}

/** Extrae los mensajes de clientes de un aviso. Ignora los avisos de estado (enviado, leído...). */
export function extraerMensajes(aviso: unknown): MensajeEntrante[] {
  const a = aviso as AvisoWhatsApp;
  if (a?.object !== "whatsapp_business_account" || !Array.isArray(a.entry)) return [];
  const resultado: MensajeEntrante[] = [];

  for (const entry of a.entry) {
    for (const change of entry.changes ?? []) {
      if (change.field !== "messages") continue;
      const valor = change.value;
      for (const m of valor?.messages ?? []) {
        if (!m.id || !m.from) continue;
        const nombre = valor?.contacts?.find((c) => c.wa_id === m.from)?.profile?.name;
        let entrada: Entrada | undefined;

        if (m.type === "text" && m.text?.body) {
          entrada = { tipo: "texto", texto: m.text.body };
        } else if (m.type === "interactive") {
          const r = m.interactive?.button_reply ?? m.interactive?.list_reply;
          if (r?.id) entrada = { tipo: "opcion", id: r.id, titulo: r.title };
        } else if (m.type === "button" && m.button?.payload) {
          entrada = { tipo: "opcion", id: m.button.payload, titulo: m.button.text };
        } else {
          // Audio, imagen, ubicación... el bot no los entiende: se trata como texto vacío.
          entrada = { tipo: "texto", texto: "" };
        }

        if (entrada) resultado.push({ id: m.id, de: m.from, nombre, entrada });
      }
    }
  }
  return resultado;
}

// ---------- Enviar respuestas ----------

const recortar = (texto: string, max: number) => (texto.length > max ? texto.slice(0, max - 1) + "…" : texto);

/** Convierte una respuesta del bot al formato JSON que espera la API de WhatsApp. */
export function aFormatoWhatsApp(para: string, r: Respuesta): Record<string, unknown> {
  const base = { messaging_product: "whatsapp", recipient_type: "individual", to: para };

  if (r.tipo === "texto") {
    return { ...base, type: "text", text: { body: recortar(r.texto, 4096), preview_url: false } };
  }
  if (r.tipo === "botones") {
    return {
      ...base,
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: recortar(r.texto, 1024) },
        action: {
          buttons: r.botones.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id, title: recortar(b.titulo, 20) } })),
        },
      },
    };
  }
  return {
    ...base,
    type: "interactive",
    interactive: {
      type: "list",
      body: { text: recortar(r.texto, 4096) },
      action: {
        button: recortar(r.boton, 20),
        sections: r.secciones.map((s) => ({
          title: recortar(s.titulo, 24),
          rows: s.filas.slice(0, 10).map((f) => ({
            id: f.id,
            title: recortar(f.titulo, 24),
            ...(f.descripcion ? { description: recortar(f.descripcion, 72) } : {}),
          })),
        })),
      },
    },
  };
}

export interface ConfigWhatsApp {
  token: string;
  phoneNumberId: string;
  version: string;
}

export function leerConfig(): ConfigWhatsApp | null {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneNumberId) return null;
  return { token, phoneNumberId, version: process.env.GRAPH_API_VERSION || "v25.0" };
}

/** Envía las respuestas en orden (una a una, para que lleguen en ese orden). */
export async function enviar(config: ConfigWhatsApp, para: string, respuestas: Respuesta[]): Promise<void> {
  const url = `https://graph.facebook.com/${config.version}/${config.phoneNumberId}/messages`;
  for (const r of respuestas) {
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(aFormatoWhatsApp(para, r)),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      // No se registra el cuerpo enviado para no guardar datos del cliente en los logs.
      const detalle = await res.text().catch(() => "");
      throw new Error(`WhatsApp respondió ${res.status}: ${detalle.slice(0, 300)}`);
    }
  }
}
