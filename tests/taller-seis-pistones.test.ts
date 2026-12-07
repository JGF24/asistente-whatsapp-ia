// Demo de Taller Seis Pistones. No toca la conversación de Forja Gym:
// al final se comprueba que el saludo del gimnasio sigue igual.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  estadoInicial,
  proximaFecha,
  responder,
  type Entrada,
  type Estado,
  type Respuesta,
} from "@/demos/taller-seis-pistones/bot";
import { FRASE_PRECIO, faqs, negocio, servicios } from "@/demos/taller-seis-pistones/negocio";
import { politicaEjemplo } from "@/demos/taller-seis-pistones/privacidad";
import { negocio as forja, informacionExtra as extraForja } from "@/lib/negocio";
import { estadoInicial as inicioForja, responder as responderForja } from "@/lib/bot";

// Miércoles 25 de noviembre de 2026, 22:00 en Madrid.
const AHORA = new Date("2026-11-25T21:00:00Z");
const texto = (t: string): Entrada => ({ tipo: "texto", texto: t });
const opcion = (id: string, titulo?: string): Entrada => ({ tipo: "opcion", id, titulo });

function conversar(pasos: Entrada[], desde: Estado = estadoInicial) {
  let estado = desde;
  let ultimo = responder(estado, pasos[0], AHORA);
  estado = ultimo.estado;
  for (const p of pasos.slice(1)) {
    ultimo = responder(estado, p, AHORA);
    estado = ultimo.estado;
  }
  return ultimo;
}

function limites(r: Respuesta) {
  if (r.tipo === "botones") {
    expect(r.botones.length).toBeLessThanOrEqual(3);
    for (const b of r.botones) expect(b.titulo.length, b.titulo).toBeLessThanOrEqual(20);
  }
  if (r.tipo === "lista") {
    expect(r.boton.length).toBeLessThanOrEqual(20);
    const filas = r.secciones.flatMap((s) => s.filas);
    expect(filas.length).toBeLessThanOrEqual(10);
    for (const f of filas) {
      expect(f.titulo.length, f.titulo).toBeLessThanOrEqual(24);
      expect((f.descripcion ?? "").length, f.descripcion).toBeLessThanOrEqual(72);
    }
  }
}

const llamadasIA: { system: string; messages: { role: string; content: string }[] }[] = [];
let respuestaIA: { stop_reason: string; content: { type: string; text?: string }[] } = {
  stop_reason: "end_turn",
  content: [{ type: "text", text: "Correa de distribución: no tengo ese dato en la ficha y no me lo invento." }],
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
  delete (globalThis as Record<string, unknown>).__almacenTallerSeisPistones;
  const atender = await import("@/demos/taller-seis-pistones/atender");
  const { almacen } = await import("@/demos/taller-seis-pistones/almacen");
  const { negocio: ficha } = await import("@/demos/taller-seis-pistones/negocio");
  return { ...atender, almacen, ficha };
}

const citaAceite = [
  opcion("m_cita"),
  opcion("srv_aceite"),
  opcion("dia_jueves"),
  opcion("hora_jueves_1030"),
  texto("Laura García"),
  opcion("conf_si"),
];

describe("primer mensaje: aviso de IA y privacidad", () => {
  it("lo enseña una sola vez, sea cual sea la primera frase", () => {
    for (const primero of ["Hola", "¿Cuánto cuesta un cambio de aceite?", "Quiero pedir cita"]) {
      const r = responder(estadoInicial, texto(primero), AHORA);
      expect(r.respuestas[0].tipo, primero).toBe("texto");
      expect(r.respuestas[0].texto, primero).toContain("inteligencia artificial");
      expect(r.respuestas[0].texto, primero).toContain("artículo 50 del Reglamento de IA");
      expect(r.respuestas[0].texto, primero).toContain("RGPD");
      expect(r.respuestas[0].texto, primero).toContain("/taller/privacidad");
      const sigue = responder(r.estado, texto("horario"), AHORA);
      expect(sigue.respuestas.some((x) => x.texto.includes("artículo 50"))).toBe(false);
    }
  });

  it("saluda en español de España y presenta el taller", () => {
    const r = responder(estadoInicial, texto("Buenas"), AHORA);
    expect(r.respuestas[1].texto).toContain("¡Hola!");
    expect(r.respuestas[1].texto).toContain("Taller Seis Pistones");
    expect(r.respuestas[1].texto).toContain("Ferrol");
    limites(r.respuestas[1]);
  });
});

describe("conversación: precios orientativos", () => {
  it("lista los servicios y marca el precio como orientativo", () => {
    const r = conversar([texto("Hola"), texto("¿Cuánto cuesta un cambio de aceite?")]);
    expect(r.respuestas[0].texto).toContain(FRASE_PRECIO);
    expect(r.respuestas[0].texto).toContain("sujeto a revisión en taller");
    for (const s of servicios) {
      expect(r.respuestas[0].texto).toContain(s.nombre);
      expect(r.respuestas[0].texto).toContain(s.precio);
    }
    limites(r.respuestas[0]);
  });
});

describe("conversación: pedir cita", () => {
  it("anota el cambio de aceite del jueves y no deja el mismo hueco dos veces", async () => {
    const { atender, almacen } = await cargar();
    const c = { persona: "sesion-laura" };
    const hecha = await seguir(atender, c, citaAceite);
    expect(hecha.respuestas.at(-1)!.texto).toContain("Cita anotada");
    expect(hecha.respuestas.at(-1)!.texto).toContain("orientativo, sujeto a revisión en taller");
    const citas = await almacen.listarCitas();
    expect(citas).toHaveLength(1);
    expect(citas[0]).toMatchObject({
      nombre: "Laura García",
      servicio: "Cambio de aceite",
      fecha: "2026-11-26",
      hora: "10:30",
      dia: "jueves 26/11",
    });

    const otra = await seguir(atender, c, citaAceite);
    expect(otra.respuestas.at(-1)!.texto).toContain("Ya tienes una cita");
    expect(await almacen.listarCitas()).toHaveLength(1);
  });

  it("el sábado solo ofrece la mañana", () => {
    const r = conversar([opcion("m_cita"), opcion("srv_itv"), opcion("dia_sabado")]);
    const lista = r.respuestas.at(-1)!;
    if (lista.tipo !== "lista") throw new Error("esperaba la lista de horas");
    expect(lista.secciones[0].filas.map((f) => f.titulo)).toEqual(["09:30", "11:00", "12:15"]);
    limites(lista);
  });

  it("anula la cita y libera el hueco", async () => {
    const { atender, almacen } = await cargar();
    const c = { persona: "sesion-anular" };
    await seguir(atender, c, citaAceite);
    const lista = (await atender(c, texto("mis citas"), AHORA)).respuestas[0];
    if (lista.tipo !== "lista") throw new Error("esperaba las citas");
    expect(lista.secciones[0].filas[0].titulo).toBe("Cambio de aceite");
    limites(lista);

    const anulada = await atender(c, opcion(lista.secciones[0].filas[0].id), AHORA);
    expect(anulada.respuestas[0].texto).toContain("Cita anulada");
    expect((await almacen.listarCitas())[0].cancelada).toBe(true);
    expect((await atender(c, opcion("m_mis"), AHORA)).respuestas[0].texto).toContain("No tienes citas");

    await seguir(atender, c, citaAceite);
    expect((await almacen.listarCitas()).filter((x) => !x.cancelada)).toHaveLength(1);
  });

  it("no admite un tercer coche si el hueco está lleno", async () => {
    const { atender, almacen, ficha } = await cargar();
    ficha.plazasPorHueco = 1;
    try {
      await seguir(atender, { persona: "coche-1" }, citaAceite);
      const segunda = await seguir(atender, { persona: "coche-2" }, citaAceite);
      expect(segunda.respuestas.at(-1)!.texto).toContain("se acaba de llenar");
      expect(await almacen.listarCitas()).toHaveLength(1);
    } finally {
      ficha.plazasPorHueco = 2;
    }
  });
});

describe("conversación: preguntas frecuentes, sin inventar", () => {
  it("el coche de cortesía y los eléctricos salen de la ficha, no de la IA", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "clave-de-prueba");
    const { atender } = await cargar();
    const c = { persona: "sesion-faq" };
    const cortesia = await atender(c, texto("¿Tenéis coche de cortesía?"), AHORA);
    expect(cortesia.respuestas[0].texto).toContain("artículo 50");
    expect(cortesia.respuestas[1].texto).toContain("No tenemos coche de cortesía");
    const electrico = await atender(c, texto("¿Hacéis coches eléctricos?"), AHORA);
    expect(electrico.respuestas[0].texto).toContain("alta tensión");
    expect(electrico.respuestas[0].texto).not.toContain("artículo 50");
    expect(llamadasIA).toHaveLength(0);
  });

  it("si no está en la ficha, no inventa y, con IA, usa solo los datos del taller", async () => {
    const { atender } = await cargar();
    const sin = await atender({ persona: "sesion-sin" }, texto("¿Hacéis la correa de distribución?"), AHORA);
    expect(sin.respuestas.at(-1)!.texto).toContain("no me lo invento");
    expect(sin.respuestas.at(-1)!.texto).not.toMatch(/\d+\s*€/);
    expect(llamadasIA).toHaveLength(0);

    vi.stubEnv("ANTHROPIC_API_KEY", "clave-de-prueba");
    const { atender: conIa } = await cargar();
    const r = await conIa({ persona: "sesion-ia" }, texto("¿Hacéis la correa de distribución?"), AHORA);
    expect(r.respuestas[0].texto).toContain("artículo 50");
    expect(r.respuestas[1].texto).toContain("Correa de distribución");
    expect(r.respuestas[1].tipo).toBe("botones");
    expect(llamadasIA).toHaveLength(1);
    expect(llamadasIA[0].system).toContain("Taller Seis Pistones");
    expect(llamadasIA[0].system).toContain("orientativ");
    expect(llamadasIA[0].system).not.toContain("Forja Gym");
    expect(llamadasIA[0].system).not.toContain("Plaza Mayor");
  });
});

describe("conversación: pasar a una persona del taller", () => {
  it("se pausa, recepción contesta y el asistente vuelve sin repetir el aviso", async () => {
    const { atender, almacen, mensajeDelEquipo, reanudarBot, claveDe } = await cargar();
    const c = { persona: "sesion-pausa" };
    const clave = claveDe(c);

    await atender(c, texto("Hola"));
    const derivado = await atender(c, texto("Quiero hablar con una persona"));
    expect(derivado.respuestas[0].texto).toContain("pausa");
    expect(derivado.respuestas[0].texto).not.toContain("artículo 50");
    expect(await almacen.leerPausa(clave)).not.toBeNull();

    const callado = await atender(c, texto("¿Hola? ¿Hay alguien?"));
    expect(callado).toEqual({ respuestas: [], pausado: true });

    await mensajeDelEquipo(clave, "Hola, soy Nerea, de recepción. ¿Qué le pasa al coche?");
    expect((await almacen.historial(clave)).map((m) => m.de)).toContain("equipo");

    const vuelta = await reanudarBot(clave);
    expect(vuelta.texto).not.toContain("artículo 50");
    expect(vuelta.texto).toContain("Taller Seis Pistones");

    const otra = await atender(c, texto("Hola"));
    expect(otra.pausado).toBe(false);
    expect(otra.respuestas.some((x) => x.texto.includes("artículo 50"))).toBe(false);
    expect(otra.respuestas[0].texto).toContain("¡Hola!");
  });
});

describe("la ficha es ficticia y cabe en WhatsApp", () => {
  it("no hay teléfono ni dirección real, y los textos del menú caben en los límites", () => {
    const blob = JSON.stringify({ negocio, servicios, faqs, politicaEjemplo });
    expect(blob).not.toMatch(/\b(?:\+34|0034)?\s?[6-9]\d{2}[\s.-]?\d{3}[\s.-]?\d{3}\b/);
    expect(blob).not.toMatch(/\b\d{9}\b/);
    expect(negocio.direccion).toContain("inventad");
    expect(politicaEjemplo.aviso).toContain("no es asesoramiento jurídico");

    const muestras = [
      responder(estadoInicial, opcion("m_horario"), AHORA),
      responder(estadoInicial, opcion("m_precios"), AHORA),
      responder(estadoInicial, opcion("m_faq"), AHORA),
      responder(estadoInicial, opcion("m_cita"), AHORA),
      conversar(citaAceite.slice(0, 5)),
    ];
    for (const r of muestras) for (const respuesta of r.respuestas) limites(respuesta);
    expect(faqs.length).toBeLessThanOrEqual(10);
    expect(servicios.map((s) => s.nombre)).toEqual([
      "Revisión general",
      "Cambio de aceite",
      "Neumáticos",
      "Frenos",
      "ITV previa",
      "Diagnosis",
    ]);
  });

  it("calcula el jueves y el sábado de la semana de ejemplo", () => {
    expect(proximaFecha(4, AHORA)).toEqual({ iso: "2026-11-26", corta: "26/11" });
    expect(proximaFecha(6, AHORA)).toEqual({ iso: "2026-11-28", corta: "28/11" });
  });
});

describe("Forja Gym no cambia", () => {
  it("el saludo del gimnasio sigue siendo el de Madrid y no lleva el aviso del taller", () => {
    expect(forja.nombre).toBe("Forja Gym");
    expect(forja.direccion).toContain("Madrid");
    expect(extraForja).toContain("Parking");
    const r = responderForja(inicioForja, texto("Hola!"), AHORA);
    expect(r.respuestas).toHaveLength(1);
    expect(r.respuestas[0].texto).toContain("Forja Gym");
    expect(r.respuestas[0].texto).not.toContain("artículo 50");
    expect(r.respuestas[0].texto).not.toContain("Taller Seis Pistones");
  });
});

beforeEach(() => {
  llamadasIA.length = 0;
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  respuestaIA = {
    stop_reason: "end_turn",
    content: [{ type: "text", text: "Correa de distribución: no tengo ese dato en la ficha y no me lo invento." }],
  };
});

afterEach(() => {
  vi.unstubAllEnvs();
});

async function seguir(
  atender: (c: { persona: string }, entrada: Entrada, ahora?: Date) => Promise<{ respuestas: Respuesta[] }>,
  c: { persona: string },
  pasos: Entrada[],
) {
  let ultima: { respuestas: Respuesta[] } | undefined;
  for (const p of pasos) ultima = await atender(c, p, AHORA);
  return ultima!;
}
