// Prueba de lib/atender.ts: reservas sin duplicados, aforo, cancelar, pausa del bot e IA.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Entrada } from "@/lib/bot";

// Miércoles 25 de noviembre de 2026, 22:00 en Madrid
const AHORA = new Date("2026-11-25T21:00:00Z");
const texto = (t: string): Entrada => ({ tipo: "texto", texto: t });
const opcion = (id: string, titulo?: string): Entrada => ({ tipo: "opcion", id, titulo });

const llamadasIA: { system: string; messages: { role: string; content: string }[] }[] = [];
let respuestaIA: { stop_reason: string; content: { type: string; text?: string }[] } = {
  stop_reason: "end_turn",
  content: [{ type: "text", text: "Sí: hay un parking público a 100 metros, en Plaza Mayor (1,80 €/hora)." }],
};

vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = {
      create: async (p: { system: string; messages: { role: string; content: string }[] }) => {
        llamadasIA.push(p);
        return respuestaIA;
      },
    };
  },
}));

async function cargar() {
  vi.resetModules();
  delete (globalThis as Record<string, unknown>).__almacenBot;
  const atender = await import("@/lib/atender");
  const { almacen } = await import("@/lib/almacen");
  const { negocio } = await import("@/lib/negocio");
  return { ...atender, almacen, negocio };
}

const reservarSabado = [opcion("m_reservar"), opcion("dia_sabado"), opcion("clase_sabado_0"), texto("Ana López"), opcion("conf_si")];

describe("atender", () => {
  beforeEach(() => {
    llamadasIA.length = 0;
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("GOOGLE_CLIENT_EMAIL", "");
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("guarda la reserva y no deja reservar dos veces la misma clase", async () => {
    const { atender, almacen } = await cargar();
    const c = { canal: "simulador" as const, persona: "sesion-ana" };
    for (const p of reservarSabado) await atender(c, p, AHORA);
    expect(await almacen.listarReservas()).toHaveLength(1);

    let ultima;
    for (const p of reservarSabado) ultima = await atender(c, p, AHORA);
    expect(ultima!.respuestas[0].texto).toContain("Ya tienes una plaza");
    expect(await almacen.listarReservas()).toHaveLength(1);
  });

  it("respeta el aforo de cada clase", async () => {
    const { atender, almacen, negocio } = await cargar();
    negocio.plazasPorClase = 1;
    try {
      for (const p of reservarSabado) await atender({ canal: "simulador", persona: "sesion-uno" }, p, AHORA);
      let ultima;
      for (const p of reservarSabado) ultima = await atender({ canal: "simulador", persona: "sesion-dos" }, p, AHORA);
      expect(ultima!.respuestas[0].texto).toContain("se acaba de llenar");
      expect(await almacen.listarReservas()).toHaveLength(1);
    } finally {
      negocio.plazasPorClase = 12;
    }
  });

  it("muestra «mis reservas» y cancela una, liberando la plaza", async () => {
    const { atender, almacen } = await cargar();
    const c = { canal: "whatsapp" as const, persona: "34600000000", nombre: "Ana" };
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}"))); // por si algo intentara salir a internet
    for (const p of reservarSabado) await atender(c, p, AHORA);

    const lista = (await atender(c, texto("mis reservas"), AHORA)).respuestas[0];
    if (lista.tipo !== "lista") throw new Error("esperaba una lista");
    const fila = lista.secciones[0].filas[0];
    expect(fila.titulo).toBe("Entreno funcional");

    const r = await atender(c, opcion(fila.id), AHORA);
    expect(r.respuestas[0].texto).toContain("Reserva cancelada");
    expect((await almacen.listarReservas())[0].cancelada).toBe(true);

    // Ya no aparece, y la plaza vuelve a estar libre para la misma persona.
    expect((await atender(c, opcion("m_mis"), AHORA)).respuestas[0].texto).toContain("No tienes reservas");
    for (const p of reservarSabado) await atender(c, p, AHORA);
    expect((await almacen.listarReservas()).filter((x) => !x.cancelada)).toHaveLength(1);
    vi.unstubAllGlobals();
  });

  it("al pedir una persona se pausa: el bot se calla, el equipo contesta y luego lo reanuda", async () => {
    const { atender, almacen, mensajeDelEquipo, reanudarBot, claveDe } = await cargar();
    const c = { canal: "simulador" as const, persona: "sesion-pausa" };
    const clave = claveDe(c);

    // La pausa caduca respecto a la hora real, así que aquí se usa la hora actual.
    await atender(c, texto("hola"));
    const derivado = await atender(c, opcion("m_persona", "Hablar con una persona"));
    expect(derivado.respuestas[0].texto).toContain("pausa");
    expect(await almacen.leerPausa(clave)).not.toBeNull();
    expect(await almacen.listarAvisos()).toHaveLength(1);

    const callado = await atender(c, texto("¿Hola? ¿Hay alguien?"));
    expect(callado).toEqual({ respuestas: [], pausado: true });

    await mensajeDelEquipo(clave, "Hola, soy Laura del gimnasio. ¿En qué te ayudo?");
    const historial = await almacen.historial(clave);
    expect(historial.map((m) => m.de)).toEqual(["cliente", "bot", "cliente", "bot", "cliente", "equipo"]);

    await reanudarBot(clave);
    const otraVez = await atender(c, texto("hola"));
    expect(otraVez.pausado).toBe(false);
    expect(otraVez.respuestas[0].tipo).toBe("lista");
  });

  it("sin clave de IA, las preguntas libres muestran el menú", async () => {
    const { atender } = await cargar();
    const r = await atender({ canal: "simulador", persona: "sesion-sin-ia" }, texto("¿Hay parking?"), AHORA);
    expect(r.respuestas[0].tipo).toBe("lista");
    expect(llamadasIA).toHaveLength(0);
  });

  it("con IA contesta las preguntas libres con los datos del negocio y el historial", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "clave-de-prueba");
    const { atender } = await cargar();
    const c = { canal: "simulador" as const, persona: "sesion-ia" };
    await atender(c, texto("¿Cuánto cuesta?"), AHORA);
    const r = await atender(c, texto("¿Y hay parking cerca?"), AHORA);

    expect(r.respuestas[0].texto).toContain("parking público");
    expect(r.respuestas[0].tipo).toBe("botones");
    expect(llamadasIA).toHaveLength(1);
    expect(llamadasIA[0].system).toContain("Forja Gym");
    expect(llamadasIA[0].system).toContain("Plaza Mayor");
    // El historial va antes y la pregunta actual al final.
    expect(llamadasIA[0].messages[0]).toMatchObject({ role: "user", content: "¿Cuánto cuesta?" });
    expect(llamadasIA[0].messages.at(-1)).toMatchObject({ role: "user", content: "¿Y hay parking cerca?" });
  });

  it("si la IA se niega o falla, vuelve al menú", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "clave-de-prueba");
    respuestaIA = { stop_reason: "refusal", content: [] };
    try {
      const { atender } = await cargar();
      const r = await atender({ canal: "simulador", persona: "sesion-rechazo" }, texto("algo raro"), AHORA);
      expect(r.respuestas[0].tipo).toBe("lista");
    } finally {
      respuestaIA = { stop_reason: "end_turn", content: [{ type: "text", text: "ok" }] };
    }
  });
});
