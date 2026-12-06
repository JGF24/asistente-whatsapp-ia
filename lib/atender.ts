// Atiende un mensaje de principio a fin. Lo usan el webhook (WhatsApp, Messenger, Instagram)
// y el simulador web, así que la demo funciona exactamente igual que el bot real.
//
// 1. Si una persona del equipo está atendiendo el chat, el bot se calla (pausa).
// 2. lib/bot.ts decide la respuesta (menú, reservas…).
// 3. Aquí se resuelve lo que necesita datos guardados o servicios externos:
//    plazas sin duplicados, Google Calendar, "mis reservas", IA y avisos al negocio.

import { randomUUID } from "node:crypto";
import { borrarEvento, crearEvento } from "./agenda";
import { almacen, type Canal, type ReservaGuardada } from "./almacen";
import { avisarNegocio } from "./avisos";
import { botonesTrasIA, estadoInicial, menuPrincipal, responder, type Boton, type Entrada, type Reserva, type Respuesta } from "./bot";
import { conexionForja, type CodigoForja, type ConexionForja } from "./forja";
import { iaDisponible, responderConIA, type MensajeHistorial } from "./ia";
import { negocio } from "./negocio";

export interface Contacto {
  canal: Canal;
  persona: string;
  nombre?: string;
}

export interface Atendido {
  respuestas: Respuesta[];
  /** true si el chat lo está atendiendo una persona y el bot no ha contestado. */
  pausado: boolean;
}

const NOMBRE_CANAL: Record<Canal, string> = {
  whatsapp: "WhatsApp",
  messenger: "Messenger",
  instagram: "Instagram",
  simulador: "la demo web",
};

export const claveDe = (c: Pick<Contacto, "canal" | "persona">) => `${c.canal}:${c.persona}`;

export function contactoDeClave(clave: string): Pick<Contacto, "canal" | "persona"> | null {
  const m = /^(whatsapp|messenger|instagram|simulador):(.{1,80})$/.exec(clave);
  return m ? { canal: m[1] as Canal, persona: m[2] } : null;
}

const claseDe = (r: Reserva) => `${r.fecha}|${r.hora}|${r.clase}`;
const quien = (c: Contacto) =>
  c.canal === "whatsapp" ? `${c.nombre ?? "Cliente"} (+${c.persona})` : `${c.nombre ?? "Cliente"} (${NOMBRE_CANAL[c.canal]})`;

function textoDe(r: Respuesta): string {
  return r.texto;
}

function hoyMadrid(ahora: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(ahora);
}

function resumenHistorial(historial: MensajeHistorial[]): string {
  const nombres = { cliente: "Cliente", bot: "Bot", equipo: "Equipo" };
  return historial.map((m) => `${nombres[m.de]}: ${m.texto.replace(/\s+/g, " ").slice(0, 300)}`).join("\n");
}

const SIN_CONEXION: Respuesta = {
  tipo: "botones",
  texto: "Ahora mismo no puedo consultar el sistema de reservas. 😕 Inténtalo de nuevo en unos minutos o habla con una persona del equipo.",
  botones: [
    { id: "m_persona", titulo: "Hablar con persona" },
    { id: "m_menu", titulo: "Ver menú" },
  ],
};

/** Reservas próximas de quien escribe. Con Forja Gestión conectado salen las del programa (también las hechas en la web). */
async function reservasActivas(
  c: Contacto,
  ahora: Date,
  forja: ConexionForja | null,
): Promise<{ id: string; clase: string; dia: string; hora: string }[] | null> {
  if (forja) return forja.listar(c.canal, c.persona);
  const hoy = hoyMadrid(ahora);
  return (await almacen.listarReservas(MAX_RESERVAS))
    .filter((r) => r.canal === c.canal && r.persona === c.persona && !r.cancelada && r.fecha >= hoy)
    .slice(0, 10);
}

async function misReservas(c: Contacto, ahora: Date): Promise<Respuesta> {
  const activas = await reservasActivas(c, ahora, conexionForja());
  if (!activas) return SIN_CONEXION;
  if (!activas.length) {
    return {
      tipo: "botones",
      texto: "No tienes reservas próximas. ¿Quieres reservar tu clase de prueba?",
      botones: [
        { id: "m_reservar", titulo: "Reservar gratis" },
        { id: "m_menu", titulo: "Ver menú" },
      ],
    };
  }
  return {
    tipo: "lista",
    texto: `Tienes ${activas.length === 1 ? "esta reserva" : `${activas.length} reservas`}. Si quieres cancelar una, elígela en la lista; para cambiarla, cancélala y reserva otra.`,
    boton: "Ver reservas",
    secciones: [
      {
        titulo: "Tus reservas",
        filas: activas.map((r) => ({
          id: `anular_${r.id}`,
          titulo: `${r.clase}`,
          descripcion: `${r.dia} a las ${r.hora} · Pulsa para cancelar`,
        })),
      },
    ],
  };
}

const MAX_RESERVAS = 1000;

const YA_NO_ACTIVA: Respuesta = {
  tipo: "botones",
  texto: "Esa reserva ya no está activa.",
  botones: [
    { id: "m_mis", titulo: "Mis reservas" },
    { id: "m_menu", titulo: "Ver menú" },
  ],
};

/** Cancelar cuando las plazas las lleva Forja Gestión: se cancela allí y se pone al día la copia del bot. */
async function anularEnForja(forja: ConexionForja, c: Contacto, id: string): Promise<Respuesta> {
  const lista = await forja.listar(c.canal, c.persona);
  if (!lista) return SIN_CONEXION;
  const r = lista.find((x) => x.id === id);
  if (!r) return YA_NO_ACTIVA;

  const codigo = await forja.cancelar(c.canal, c.persona, r.sesion);
  if (codigo === "error") return SIN_CONEXION;
  if (codigo !== "ok") return YA_NO_ACTIVA;

  const copia = (await almacen.listarReservas(MAX_RESERVAS)).find(
    (x) => x.canal === c.canal && x.persona === c.persona && !x.cancelada && x.fecha === r.fecha && x.hora === r.hora && x.clase === r.clase,
  );
  if (copia) {
    await almacen.cancelarReserva(copia.id);
    if (copia.eventoCalendario) await borrarEvento(copia.eventoCalendario);
  }
  if (c.canal !== "simulador") {
    await avisarNegocio(`Reserva cancelada: ${copia?.nombre ?? c.nombre ?? "cliente"}`, `${quien(c)} ha cancelado ${r.clase} del ${r.dia} a las ${r.hora}.`);
  }
  return {
    tipo: "botones",
    texto: `❌ Reserva cancelada: *${r.clase}* del ${r.dia} a las ${r.hora}. La plaza queda libre para otra persona.\n\n¿Quieres reservar otro día?`,
    botones: [
      { id: "m_reservar", titulo: "Reservar otra" },
      { id: "m_menu", titulo: "Ver menú" },
    ],
  };
}

async function anular(c: Contacto, id: string): Promise<Respuesta> {
  const forja = conexionForja();
  if (forja) return anularEnForja(forja, c, id);

  const r = (await almacen.listarReservas(MAX_RESERVAS)).find((x) => x.id === id && x.persona === c.persona && x.canal === c.canal);
  if (!r || r.cancelada) return YA_NO_ACTIVA;
  await almacen.cancelarReserva(r.id);
  await almacen.liberarPlaza(claseDe(r), c.persona);
  if (r.eventoCalendario) await borrarEvento(r.eventoCalendario);
  await avisarNegocio(`Reserva cancelada: ${r.nombre}`, `${quien(c)} ha cancelado ${r.clase} del ${r.dia} a las ${r.hora}.`);
  return {
    tipo: "botones",
    texto: `❌ Reserva cancelada: *${r.clase}* del ${r.dia} a las ${r.hora}. La plaza queda libre para otra persona.\n\n¿Quieres reservar otro día?`,
    botones: [
      { id: "m_reservar", titulo: "Reservar otra" },
      { id: "m_menu", titulo: "Ver menú" },
    ],
  };
}

/** Lo que se le dice al cliente cuando Forja Gestión no deja reservar. */
function motivoDeForja(codigo: CodigoForja, reserva: Reserva): Respuesta {
  const cuando = `*${reserva.clase}* del ${reserva.dia} a las ${reserva.hora}`;
  const otraClase: Boton[] = [
    { id: "m_reservar", titulo: "Elegir otra" },
    { id: "m_menu", titulo: "Ver menú" },
  ];
  switch (codigo) {
    case "completa":
      return { tipo: "botones", texto: `Vaya, ${cuando} se acaba de llenar. ¿Miramos otra clase?`, botones: otraClase };
    case "prueba_usada":
      return {
        tipo: "botones",
        texto: "Ya tienes reservada tu clase de prueba gratuita (es una por persona). Si quieres cambiarla, cancélala en «Mis reservas» y elige otra. Y si te animas a venir más, te cuento los planes. 💪",
        botones: [
          { id: "m_mis", titulo: "Mis reservas" },
          { id: "m_planes", titulo: "Ver planes" },
        ],
      };
    case "plan_sin_clases":
      return {
        tipo: "botones",
        texto: "Te he reconocido como socio, pero tu plan no incluye clases colectivas. Con el Premium o el Élite puedes reservar las que quieras; lo cambias en un momento desde tu área de socios.",
        botones: [
          { id: "m_planes", titulo: "Ver planes" },
          { id: "m_persona", titulo: "Hablar con persona" },
        ],
      };
    case "no_activo":
      return {
        tipo: "botones",
        texto: "Te he reconocido como socio, pero tu cuenta no está activa ahora mismo, así que no puedo reservarte la clase. En recepción te lo arreglan enseguida.",
        botones: [
          { id: "m_persona", titulo: "Hablar con persona" },
          { id: "m_menu", titulo: "Ver menú" },
        ],
      };
    case "error":
      return SIN_CONEXION;
    default:
      // no_existe, cancelada, pasada...
      return { tipo: "botones", texto: `${cuando} no está disponible. ¿Miramos otra clase?`, botones: otraClase };
  }
}

async function guardarYConfirmar(c: Contacto, reserva: Reserva, respuestas: Respuesta[], ahora: Date): Promise<Respuesta[]> {
  const forja = conexionForja();
  // Con Forja Gestión conectado, la plaza la da el programa del negocio (aforo real,
  // compartido con la web de socios). Sin él, la lleva el propio bot.
  const enForja = forja ? await forja.reservar(c.canal, c.persona, reserva) : null;
  const plaza = enForja
    ? enForja.codigo === "ok"
      ? "ok"
      : enForja.codigo === "ya_reservada"
        ? "duplicada"
        : "otro"
    : await almacen.ocuparPlaza(claseDe(reserva), c.persona, negocio.plazasPorClase);

  if (enForja && plaza === "otro") return [motivoDeForja(enForja.codigo, reserva)];
  if (enForja?.tipo === "socio" && plaza === "ok") {
    // Un socio no gasta clase de prueba: la reserva va a su cuenta.
    respuestas = respuestas.map((r, i) =>
      i === 0 ? { ...r, texto: `${r.texto}\n\n✅ Te he reconocido como socio: la reserva ya está en tu cuenta y la verás también en tu área de socios.` } : r,
    );
  }
  if (plaza === "duplicada") {
    return [
      {
        tipo: "botones",
        texto: `Ya tienes una plaza en *${reserva.clase}* del ${reserva.dia} a las ${reserva.hora}, así que no la duplico. 😉`,
        botones: [
          { id: "m_mis", titulo: "Mis reservas" },
          { id: "m_reservar", titulo: "Reservar otra" },
        ],
      },
    ];
  }
  if (plaza === "completa") {
    return [
      {
        tipo: "botones",
        texto: `Vaya, *${reserva.clase}* del ${reserva.dia} a las ${reserva.hora} se acaba de llenar (${negocio.plazasPorClase} plazas). ¿Miramos otra clase?`,
        botones: [
          { id: "m_reservar", titulo: "Elegir otra" },
          { id: "m_menu", titulo: "Ver menú" },
        ],
      },
    ];
  }

  const contacto = c.canal === "whatsapp" ? `+${c.persona}` : `${NOMBRE_CANAL[c.canal]} (${c.nombre ?? c.persona})`;
  const eventoCalendario = (await crearEvento(reserva, contacto)) ?? undefined;
  const guardada: ReservaGuardada = {
    ...reserva,
    id: randomUUID(),
    canal: c.canal,
    persona: c.persona,
    creada: ahora.toISOString(),
    ...(eventoCalendario ? { eventoCalendario } : {}),
  };
  await almacen.guardarReserva(guardada);
  if (c.canal !== "simulador") {
    await avisarNegocio(
      `Nueva reserva por ${NOMBRE_CANAL[c.canal]}: ${reserva.nombre}`,
      `Nombre: ${reserva.nombre}\nContacto: ${contacto}\nClase: ${reserva.clase} con ${reserva.monitor} (${reserva.dia} a las ${reserva.hora})` +
        (eventoCalendario ? "\nYa está en el calendario." : ""),
    );
  }
  return respuestas;
}

export async function atender(c: Contacto, entrada: Entrada, ahora: Date = new Date()): Promise<Atendido> {
  const clave = claveDe(c);
  const textoCliente = entrada.tipo === "texto" ? entrada.texto : (entrada.titulo ?? entrada.id);
  const anterior = await almacen.historial(clave, 10);
  await almacen.guardarMensaje(clave, { de: "cliente", texto: textoCliente.slice(0, 500), fecha: ahora.toISOString() });

  // 1. Lo está atendiendo una persona: el bot no interrumpe.
  if (await almacen.leerPausa(clave)) return { respuestas: [], pausado: true };

  // 2. La lógica del bot.
  const resultado = responder(await almacen.leerEstado(clave), entrada, ahora);
  let respuestas = resultado.respuestas;
  let estado = resultado.estado;

  // 3. Lo que necesita datos o servicios externos.
  if (resultado.accion?.tipo === "mis_reservas") respuestas = [await misReservas(c, ahora)];
  if (resultado.accion?.tipo === "anular") respuestas = [await anular(c, resultado.accion.id)];
  if (resultado.reserva) respuestas = await guardarYConfirmar(c, resultado.reserva, respuestas, ahora);

  if (resultado.preguntaLibre && iaDisponible()) {
    const texto = await responderConIA(resultado.preguntaLibre, anterior);
    if (texto) {
      respuestas = [{ tipo: "botones", texto, botones: botonesTrasIA }];
      estado = estadoInicial;
    }
  }

  if (resultado.derivar) {
    const hasta = new Date(ahora.getTime() + negocio.horasPausa * 3_600_000).toISOString();
    await almacen.pausar({ clave, canal: c.canal, persona: c.persona, nombre: c.nombre, desde: ahora.toISOString(), hasta });
    await almacen.guardarAviso({ canal: c.canal, persona: c.persona, nombre: c.nombre, creada: ahora.toISOString() });
    if (c.canal !== "simulador") {
      await avisarNegocio(
        `${c.nombre ?? "Un cliente"} quiere hablar con una persona (${NOMBRE_CANAL[c.canal]})`,
        `${quien(c)} ha pedido hablar con alguien del equipo. El bot queda en pausa en ese chat ${negocio.horasPausa} h ` +
          `o hasta que lo reanudes desde el panel.\n\nConversación:\n${resumenHistorial([...anterior, { de: "cliente", texto: textoCliente, fecha: ahora.toISOString() }])}`,
      );
    }
  }

  await almacen.guardarEstado(clave, estado);
  for (const r of respuestas) await almacen.guardarMensaje(clave, { de: "bot", texto: textoDe(r), fecha: new Date().toISOString() });
  return { respuestas, pausado: false };
}

/** Mensaje escrito por alguien del equipo desde el panel (el canal lo envía quien llama). */
export async function mensajeDelEquipo(clave: string, texto: string, ahora: Date = new Date()): Promise<Respuesta> {
  const limpio = texto.trim().slice(0, 1000);
  await almacen.guardarMensaje(clave, { de: "equipo", texto: limpio, fecha: ahora.toISOString() });
  return { tipo: "texto", texto: limpio };
}

/** El equipo termina de atender: el bot vuelve a contestar en ese chat. */
export async function reanudarBot(clave: string, ahora: Date = new Date()): Promise<Respuesta> {
  await almacen.reanudar(clave);
  const r = menuPrincipal(`El equipo de ${negocio.nombre} ha terminado de atenderte. Si necesitas algo más, aquí sigo. 🙂`);
  await almacen.guardarMensaje(clave, { de: "bot", texto: r.texto, fecha: ahora.toISOString() });
  return r;
}
