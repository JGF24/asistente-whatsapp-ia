// Atiende un mensaje de la demo del taller, de principio a fin.
// Lo usa el simulador en /api/taller/simular. No llama al webhook de Forja Gym,
// ni a su almacén, ni a su calendario.

import { randomUUID } from "node:crypto";
import { almacen, type CitaGuardada } from "./almacen";
import { botonesTrasIA, esAvisoLegal, estadoInicial, menuPrincipal, responder, type Entrada, type Respuesta } from "./bot";
import type { Cita } from "./bot";
import { iaDisponible, responderConIA, type MensajeHistorial } from "./ia";
import { negocio } from "./negocio";

export interface Contacto {
  persona: string;
}

export interface Atendido {
  respuestas: Respuesta[];
  pausado: boolean;
}

export const claveDe = (c: Contacto) => `taller:${c.persona}`;

function textoDe(r: Respuesta): string {
  return r.texto;
}

function hoyMadrid(ahora: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(ahora);
}

const huecoDe = (c: Cita) => `${c.fecha}|${c.hora}`;

function conservarAviso(originales: Respuesta[], nuevas: Respuesta[]): Respuesta[] {
  const aviso = originales[0];
  if (aviso && esAvisoLegal(aviso) && !nuevas.some(esAvisoLegal)) return [aviso, ...nuevas];
  return nuevas;
}

async function misCitas(c: Contacto, ahora: Date): Promise<Respuesta> {
  const hoy = hoyMadrid(ahora);
  const activas = (await almacen.listarCitas()).filter((x) => x.persona === c.persona && !x.cancelada && x.fecha >= hoy).slice(0, 10);
  if (!activas.length) {
    return {
      tipo: "botones",
      texto: "No tienes citas próximas. ¿Quieres pedir una?",
      botones: [
        { id: "m_cita", titulo: "Pedir cita" },
        { id: "m_menu", titulo: "Ver menú" },
      ],
    };
  }
  return {
    tipo: "lista",
    texto: `Tienes ${activas.length === 1 ? "esta cita" : `${activas.length} citas`}. Si quieres anular una, elígela en la lista.`,
    boton: "Ver citas",
    secciones: [
      {
        titulo: "Tus citas",
        filas: activas.map((r) => ({
          id: `anular_${r.id}`,
          titulo: r.servicio,
          descripcion: `${r.dia} a las ${r.hora} · Pulsa para anular`,
        })),
      },
    ],
  };
}

async function anular(c: Contacto, id: string): Promise<Respuesta> {
  const cita = (await almacen.listarCitas()).find((x) => x.id === id && x.persona === c.persona);
  if (!cita || cita.cancelada) {
    return {
      tipo: "botones",
      texto: "Esa cita ya no está activa.",
      botones: [
        { id: "m_mis", titulo: "Mis citas" },
        { id: "m_menu", titulo: "Ver menú" },
      ],
    };
  }
  await almacen.cancelarCita(cita.id);
  await almacen.liberarHueco(huecoDe(cita), c.persona);
  return {
    tipo: "botones",
    texto: `Cita anulada: *${cita.servicio}* del ${cita.dia} a las ${cita.hora}. El hueco queda libre.\n\n¿Quieres pedir otra?`,
    botones: [
      { id: "m_cita", titulo: "Pedir otra" },
      { id: "m_menu", titulo: "Ver menú" },
    ],
  };
}

async function guardarYConfirmar(c: Contacto, cita: Cita, respuestas: Respuesta[], ahora: Date): Promise<Respuesta[]> {
  const plaza = await almacen.ocuparHueco(huecoDe(cita), c.persona, negocio.plazasPorHueco);
  if (plaza === "duplicada") {
    return [
      {
        tipo: "botones",
        texto: `Ya tienes una cita el ${cita.dia} a las ${cita.hora}, así que no te anoto otra en el mismo hueco.`,
        botones: [
          { id: "m_mis", titulo: "Mis citas" },
          { id: "m_cita", titulo: "Elegir otra hora" },
        ],
      },
    ];
  }
  if (plaza === "completa") {
    return [
      {
        tipo: "botones",
        texto: `Ese hueco del ${cita.dia} a las ${cita.hora} se acaba de llenar (${negocio.plazasPorHueco} coches). ¿Miramos otra hora?`,
        botones: [
          { id: "m_cita", titulo: "Elegir otra hora" },
          { id: "m_menu", titulo: "Ver menú" },
        ],
      },
    ];
  }
  const guardada: CitaGuardada = { ...cita, id: randomUUID(), persona: c.persona, creada: ahora.toISOString() };
  await almacen.guardarCita(guardada);
  return respuestas;
}

export async function atender(c: Contacto, entrada: Entrada, ahora: Date = new Date()): Promise<Atendido> {
  const clave = claveDe(c);
  const textoCliente = entrada.tipo === "texto" ? entrada.texto : (entrada.titulo ?? entrada.id);
  const anterior = await almacen.historial(clave, 10);
  await almacen.guardarMensaje(clave, { de: "cliente", texto: textoCliente.slice(0, 500), fecha: ahora.toISOString() });

  if (await almacen.leerPausa(clave)) return { respuestas: [], pausado: true };

  const antes = await almacen.leerEstado(clave);
  const resultado = responder(antes, entrada, ahora);
  let respuestas = resultado.respuestas;
  let estado = resultado.estado;

  if (resultado.accion?.tipo === "mis_citas") respuestas = conservarAviso(resultado.respuestas, [await misCitas(c, ahora)]);
  if (resultado.accion?.tipo === "anular") respuestas = conservarAviso(resultado.respuestas, [await anular(c, resultado.accion.id)]);
  if (resultado.cita) respuestas = conservarAviso(resultado.respuestas, await guardarYConfirmar(c, resultado.cita, respuestas, ahora));

  if (resultado.preguntaLibre && iaDisponible()) {
    const texto = await responderConIA(resultado.preguntaLibre, anterior);
    if (texto) {
      respuestas = conservarAviso(resultado.respuestas, [{ tipo: "botones", texto, botones: botonesTrasIA }]);
      estado = { ...estadoInicial, avisoLegal: true };
    }
  }

  if (resultado.derivar) {
    const hasta = new Date(ahora.getTime() + negocio.horasPausa * 3_600_000).toISOString();
    await almacen.pausar({ clave, persona: c.persona, desde: ahora.toISOString(), hasta });
  }

  await almacen.guardarEstado(clave, estado);
  for (const r of respuestas) await almacen.guardarMensaje(clave, { de: "bot", texto: textoDe(r), fecha: new Date().toISOString() });
  return { respuestas, pausado: false };
}

/** Mensaje escrito por alguien del taller desde el panel del simulador. */
export async function mensajeDelEquipo(clave: string, texto: string, ahora: Date = new Date()): Promise<Respuesta> {
  const limpio = texto.trim().slice(0, 1000);
  await almacen.guardarMensaje(clave, { de: "equipo", texto: limpio, fecha: ahora.toISOString() });
  return { tipo: "texto", texto: limpio };
}

/** Recepción termina: el asistente vuelve a contestar en ese chat, sin repetir el aviso legal. */
export async function reanudarBot(clave: string, ahora: Date = new Date()): Promise<Respuesta> {
  await almacen.reanudar(clave);
  const r = menuPrincipal(`El equipo de ${negocio.nombre} ha terminado de atenderte. Si necesitas algo más, aquí sigo.`);
  await almacen.guardarMensaje(clave, { de: "bot", texto: r.texto, fecha: ahora.toISOString() });
  return r;
}

export type { MensajeHistorial };
