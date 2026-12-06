import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { aFormatoWhatsApp, extraerMensajes, firmaValida } from "@/lib/whatsapp";

// Formato de los avisos de la Cloud API (documentación de Meta, "messages" webhook)
function aviso(mensaje: Record<string, unknown>) {
  return {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "WABA_ID",
        changes: [
          {
            field: "messages",
            value: {
              messaging_product: "whatsapp",
              metadata: { display_phone_number: "15550000000", phone_number_id: "123" },
              contacts: [{ wa_id: "34600000000", profile: { name: "Ana" } }],
              messages: [{ from: "34600000000", id: "wamid.1", timestamp: "1764100000", ...mensaje }],
            },
          },
        ],
      },
    ],
  };
}

describe("firmaValida", () => {
  const secreto = "secreto-de-prueba";
  const cuerpo = JSON.stringify({ hola: "mundo" });
  const firma = "sha256=" + createHmac("sha256", secreto).update(cuerpo).digest("hex");

  it("acepta una firma correcta", () => {
    expect(firmaValida(cuerpo, firma, secreto)).toBe(true);
  });

  it("rechaza firmas incorrectas, ausentes o sin secreto", () => {
    expect(firmaValida(cuerpo + " ", firma, secreto)).toBe(false);
    expect(firmaValida(cuerpo, "sha256=abc", secreto)).toBe(false);
    expect(firmaValida(cuerpo, null, secreto)).toBe(false);
    expect(firmaValida(cuerpo, firma, "")).toBe(false);
  });
});

describe("extraerMensajes", () => {
  it("lee un mensaje de texto con el nombre del contacto", () => {
    expect(extraerMensajes(aviso({ type: "text", text: { body: "Hola" } }))).toEqual([
      { id: "wamid.1", de: "34600000000", nombre: "Ana", entrada: { tipo: "texto", texto: "Hola" } },
    ]);
  });

  it("lee las respuestas de botones y listas", () => {
    const boton = extraerMensajes(
      aviso({ type: "interactive", interactive: { type: "button_reply", button_reply: { id: "conf_si", title: "Confirmar" } } }),
    );
    const lista = extraerMensajes(
      aviso({ type: "interactive", interactive: { type: "list_reply", list_reply: { id: "dia_lunes", title: "Lunes" } } }),
    );
    expect(boton[0].entrada).toEqual({ tipo: "opcion", id: "conf_si", titulo: "Confirmar" });
    expect(lista[0].entrada).toEqual({ tipo: "opcion", id: "dia_lunes", titulo: "Lunes" });
  });

  it("trata audios e imágenes como texto vacío", () => {
    expect(extraerMensajes(aviso({ type: "audio", audio: { id: "x" } }))[0].entrada).toEqual({ tipo: "texto", texto: "" });
  });

  it("ignora avisos de estado y basura", () => {
    expect(extraerMensajes({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { statuses: [{}] } }] }] })).toEqual([]);
    expect(extraerMensajes({ object: "page" })).toEqual([]);
    expect(extraerMensajes(null)).toEqual([]);
  });
});

describe("aFormatoWhatsApp", () => {
  it("convierte botones al formato interactivo", () => {
    const json = aFormatoWhatsApp("34600000000", {
      tipo: "botones",
      texto: "¿Confirmo?",
      botones: [{ id: "conf_si", titulo: "Confirmar" }],
    });
    expect(json).toEqual({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: "34600000000",
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: "¿Confirmo?" },
        action: { buttons: [{ type: "reply", reply: { id: "conf_si", title: "Confirmar" } }] },
      },
    });
  });

  it("recorta los títulos demasiado largos en vez de que la API devuelva error", () => {
    const json = aFormatoWhatsApp("1", {
      tipo: "lista",
      texto: "x",
      boton: "Un texto de botón demasiado largo",
      secciones: [{ titulo: "S", filas: [{ id: "a", titulo: "Un título de fila larguísimo de verdad" }] }],
    }) as { interactive: { action: { button: string; sections: { rows: { title: string }[] }[] } } };
    expect(json.interactive.action.button.length).toBe(20);
    expect(json.interactive.action.sections[0].rows[0].title.length).toBe(24);
  });
});
