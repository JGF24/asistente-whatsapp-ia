// Lógica del bot. Es una función pura: recibe el estado de la conversación y lo que
// ha escrito o pulsado el cliente, y devuelve el nuevo estado y las respuestas.
// No sabe nada de WhatsApp: el mismo código sirve para el webhook y para el simulador.

import { clases, diasConClases, negocio, planes, type Dia } from "./negocio";

export type Entrada =
  | { tipo: "texto"; texto: string }
  | { tipo: "opcion"; id: string; titulo?: string };

export interface Boton {
  id: string;
  titulo: string; // WhatsApp: máximo 20 caracteres
}

export interface Fila {
  id: string;
  titulo: string; // WhatsApp: máximo 24 caracteres
  descripcion?: string; // WhatsApp: máximo 72 caracteres
}

export type Respuesta =
  | { tipo: "texto"; texto: string }
  | { tipo: "botones"; texto: string; botones: Boton[] } // máximo 3 botones
  | { tipo: "lista"; texto: string; boton: string; secciones: { titulo: string; filas: Fila[] }[] }; // máximo 10 filas

export interface Estado {
  paso: "inicio" | "elegir_dia" | "elegir_clase" | "pedir_nombre" | "confirmar";
  dia?: Dia;
  clase?: number;
  nombre?: string;
}

export interface Reserva {
  nombre: string;
  dia: string; // "lunes 30/11"
  fecha: string; // "2026-11-30"
  hora: string;
  clase: string;
  monitor: string;
}

export interface Resultado {
  estado: Estado;
  respuestas: Respuesta[];
  reserva?: Reserva;
  /** El cliente quiere hablar con una persona: hay que avisar al equipo y pausar el bot. */
  derivar?: boolean;
  /** Pregunta que el menú no entiende: si hay IA configurada, la contesta ella. */
  preguntaLibre?: string;
  /** Acciones que necesitan datos guardados (las resuelve lib/atender.ts). */
  accion?: { tipo: "mis_reservas" } | { tipo: "anular"; id: string };
}

export const estadoInicial: Estado = { paso: "inicio" };

const LIMITE_TEXTO = 500;

export function normalizar(texto: string): string {
  return texto
    .slice(0, LIMITE_TEXTO)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim();
}

// ---------- Mensajes ----------

function menu(saludo?: string): Respuesta {
  return {
    tipo: "lista",
    texto:
      (saludo ? saludo + "\n\n" : "") +
      `Soy el asistente de ${negocio.nombre}. ¿En qué te puedo ayudar? Elige una opción o escríbeme tu pregunta.`,
    boton: "Ver opciones",
    secciones: [
      {
        titulo: "Menú",
        filas: [
          { id: "m_planes", titulo: "Planes y precios", descripcion: "Sin matrícula y sin permanencia" },
          { id: "m_horario", titulo: "Horario de clases", descripcion: "Clases colectivas de lunes a sábado" },
          { id: "m_reservar", titulo: "Reservar clase gratis", descripcion: "Tu primera clase de prueba no se paga" },
          { id: "m_mis", titulo: "Mis reservas", descripcion: "Consulta o cancela tus reservas" },
          { id: "m_persona", titulo: "Hablar con una persona", descripcion: "Te atiende alguien del equipo" },
        ],
      },
    ],
  };
}

const botonesTrasInfo: Boton[] = [
  { id: "m_reservar", titulo: "Reservar gratis" },
  { id: "m_menu", titulo: "Ver menú" },
];

function infoPlanes(): Respuesta {
  const lineas = planes.map((p) => `*${p.nombre}* · ${p.precio}\n${p.detalle}`);
  return {
    tipo: "botones",
    texto: `💪 *Planes de ${negocio.nombre}*\nSin matrícula y sin permanencia.\n\n${lineas.join("\n\n")}\n\nLa primera clase es gratis.`,
    botones: botonesTrasInfo,
  };
}

function infoHorario(): Respuesta {
  const lineas = diasConClases.map(
    (d) => `*${d.nombre}:* ` + clases[d.id].map((c) => `${c.hora} ${c.nombre}`).join(" · "),
  );
  return {
    tipo: "botones",
    texto: `🗓️ *Horario de clases*\n\n${lineas.join("\n")}\n*Domingo:* sin clases (la sala está abierta).\n\n🕐 ${negocio.horario}.`,
    botones: botonesTrasInfo,
  };
}

function listaDias(ahora: Date): Respuesta {
  return {
    tipo: "lista",
    texto: "¡Genial! Tu primera clase es gratis. ¿Qué día te viene bien?",
    boton: "Elegir día",
    secciones: [
      {
        titulo: "Próximos días",
        // Ordenados por fecha: si hoy es miércoles, primero jueves, viernes, sábado...
        filas: diasConClases
          .map((d) => ({ d, fecha: proximaFecha(d.numero, ahora) }))
          .sort((a, b) => a.fecha.iso.localeCompare(b.fecha.iso))
          .map(({ d, fecha }) => ({
            id: `dia_${d.id}`,
            titulo: `${d.nombre} ${fecha.corta}`,
            descripcion: `${clases[d.id].length} clases`,
          })),
      },
    ],
  };
}

function listaClases(dia: Dia, ahora: Date): Respuesta {
  const info = diasConClases.find((d) => d.id === dia)!;
  return {
    tipo: "lista",
    texto: `Estas son las clases del ${info.nombre.toLowerCase()} ${proximaFecha(info.numero, ahora).corta}. ¿Cuál quieres probar?`,
    boton: "Elegir clase",
    secciones: [
      {
        titulo: info.nombre,
        filas: clases[dia].map((c, i) => ({
          id: `clase_${dia}_${i}`,
          titulo: `${c.hora} ${c.nombre}`,
          descripcion: `Con ${c.monitor}`,
        })),
      },
    ],
  };
}

function resumen(estado: Estado, ahora: Date): string {
  const info = diasConClases.find((d) => d.id === estado.dia)!;
  const c = clases[estado.dia!][estado.clase!];
  return `*${c.nombre}* con ${c.monitor}\n📅 ${info.nombre} ${proximaFecha(info.numero, ahora).corta} a las ${c.hora}\n👤 ${estado.nombre}`;
}

// ---------- Fechas ----------

/** Próximo día de la semana (1 = lunes … 6 = sábado) a partir de mañana, en hora de Madrid. */
export function proximaFecha(numeroDia: number, ahora: Date): { iso: string; corta: string } {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(ahora); // "2026-11-25"
  const hoy = new Date(partes + "T00:00:00Z");
  const diaHoy = hoy.getUTCDay(); // 0 = domingo
  let diferencia = (numeroDia - diaHoy + 7) % 7;
  if (diferencia === 0) diferencia = 7;
  const fecha = new Date(hoy.getTime() + diferencia * 86_400_000);
  const iso = fecha.toISOString().slice(0, 10);
  const corta = `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  return { iso, corta };
}

// ---------- Interpretar lo que escribe el cliente ----------

type Intencion = "menu" | "planes" | "horario" | "reservar" | "mis_reservas" | "persona" | "cancelar" | "gracias" | null;

function intencionDeTexto(texto: string): Intencion {
  const t = normalizar(texto);
  if (/\b(mis reservas|mi reserva|anular (mi|la) reserva|cancelar (mi|la) reserva|cambiar (mi|la) reserva)\b/.test(t))
    return "mis_reservas";
  if (/^(cancelar|salir|anular)\b/.test(t)) return "cancelar";
  if (/\b(reserv|prueba|probar|apuntar|apuntarme)/.test(t)) return "reservar";
  if (/\b(precio|precios|plan|planes|cuota|cuesta|tarifa|mensualidad)\b/.test(t)) return "planes";
  if (/\b(horario|horarios|clase|clases|abr[ei]|hora)\b/.test(t)) return "horario";
  if (/\b(persona|humano|agente|llamar|llamada|telefono)\b/.test(t)) return "persona";
  if (/\b(gracias|genial|perfecto)\b/.test(t)) return "gracias";
  // Los saludos se escriben de mil formas ("holaa", "buenasss", "ola k ase"): quitamos letras repetidas solo para esto.
  const sinRepetir = t.replace(/([a-z])\1+/g, "$1");
  if (/\b(hola|ola|buenas|buenos dias|hey|ey|hi|hello|saludos|menu|opciones|ayuda|empezar|inicio)\b/.test(sinRepetir))
    return "menu";
  return null;
}

const intencionDeOpcion: Record<string, Intencion> = {
  m_menu: "menu",
  m_planes: "planes",
  m_horario: "horario",
  m_reservar: "reservar",
  m_mis: "mis_reservas",
  m_persona: "persona",
  cancelar: "cancelar",
};

function diaDeTexto(texto: string): Dia | undefined {
  const t = normalizar(texto);
  return diasConClases.find((d) => t.includes(d.id))?.id;
}

function claseDeTexto(dia: Dia, texto: string): number | undefined {
  const t = normalizar(texto);
  const i = clases[dia].findIndex((c) => {
    const nombre = normalizar(c.nombre);
    // "yoga", "el de yoga flow", "la de las 19:30"...
    return t.includes(nombre) || t.includes(c.hora) || nombre.split(" ").some((p) => p.length >= 4 && t.includes(p));
  });
  return i >= 0 ? i : undefined;
}

function nombreValido(texto: string): string | undefined {
  const limpio = texto.trim().replace(/\s+/g, " ");
  if (limpio.length < 2 || limpio.length > 40) return undefined;
  if (!/^[\p{L}][\p{L} '.-]*$/u.test(limpio)) return undefined;
  return limpio;
}

// ---------- Función principal ----------

export function responder(estado: Estado, entrada: Entrada, ahora: Date = new Date()): Resultado {
  const intencion =
    entrada.tipo === "texto" ? intencionDeTexto(entrada.texto) : (intencionDeOpcion[entrada.id] ?? null);

  // Estas opciones funcionan en cualquier momento de la conversación.
  if (intencion === "cancelar") {
    return { estado: estadoInicial, respuestas: [menu("De acuerdo, lo dejamos aquí.")] };
  }
  if (intencion === "menu") {
    return { estado: estadoInicial, respuestas: [menu(estado.paso === "inicio" ? "¡Hola! 👋" : undefined)] };
  }
  if (intencion === "mis_reservas") {
    return { estado: estadoInicial, respuestas: [], accion: { tipo: "mis_reservas" } };
  }
  if (entrada.tipo === "opcion" && /^anular_[a-z0-9-]{4,40}$/.test(entrada.id)) {
    return { estado: estadoInicial, respuestas: [], accion: { tipo: "anular", id: entrada.id.slice(7) } };
  }

  switch (estado.paso) {
    case "elegir_dia": {
      const dia =
        entrada.tipo === "opcion" && entrada.id.startsWith("dia_")
          ? diasConClases.find((d) => `dia_${d.id}` === entrada.id)?.id
          : entrada.tipo === "texto"
            ? diaDeTexto(entrada.texto)
            : undefined;
      if (dia) return { estado: { paso: "elegir_clase", dia }, respuestas: [listaClases(dia, ahora)] };
      if (intencion && intencion !== "reservar") break; // ha cambiado de tema
      return { estado, respuestas: [{ tipo: "texto", texto: "Elige un día de la lista, por favor 👇" }, listaDias(ahora)] };
    }

    case "elegir_clase": {
      const dia = estado.dia!;
      let clase: number | undefined;
      if (entrada.tipo === "opcion") {
        const m = /^clase_([a-z]+)_(\d+)$/.exec(entrada.id);
        if (m && m[1] === dia && clases[dia][Number(m[2])]) clase = Number(m[2]);
      } else {
        clase = claseDeTexto(dia, entrada.texto);
        const otroDia = diaDeTexto(entrada.texto);
        if (clase === undefined && otroDia) {
          return { estado: { paso: "elegir_clase", dia: otroDia }, respuestas: [listaClases(otroDia, ahora)] };
        }
      }
      if (clase !== undefined) {
        return {
          estado: { paso: "pedir_nombre", dia, clase },
          respuestas: [{ tipo: "texto", texto: "¡Buena elección! ¿A nombre de quién hago la reserva?" }],
        };
      }
      if (intencion && intencion !== "reservar") break;
      return { estado, respuestas: [{ tipo: "texto", texto: "Elige una clase de la lista, por favor 👇" }, listaClases(dia, ahora)] };
    }

    case "pedir_nombre": {
      if (intencion) break; // ha cambiado de tema (pregunta precios, horario...)
      if (entrada.tipo === "texto") {
        const nombre = nombreValido(entrada.texto);
        if (nombre) {
          const nuevo: Estado = { ...estado, paso: "confirmar", nombre };
          return {
            estado: nuevo,
            respuestas: [
              {
                tipo: "botones",
                texto: `¿Confirmo esta reserva?\n\n${resumen(nuevo, ahora)}`,
                botones: [
                  { id: "conf_si", titulo: "✅ Confirmar" },
                  { id: "conf_otra", titulo: "Cambiar clase" },
                  { id: "cancelar", titulo: "Cancelar" },
                ],
              },
            ],
          };
        }
      }
      return {
        estado,
        respuestas: [{ tipo: "texto", texto: "Escríbeme solo tu nombre (por ejemplo: Laura García), o «cancelar» para salir." }],
      };
    }

    case "confirmar": {
      if (entrada.tipo === "opcion" && entrada.id === "conf_si") {
        const info = diasConClases.find((d) => d.id === estado.dia)!;
        const c = clases[estado.dia!][estado.clase!];
        const fecha = proximaFecha(info.numero, ahora);
        return {
          estado: estadoInicial,
          reserva: {
            nombre: estado.nombre!,
            dia: `${info.nombre.toLowerCase()} ${fecha.corta}`,
            fecha: fecha.iso,
            hora: c.hora,
            clase: c.nombre,
            monitor: c.monitor,
          },
          respuestas: [
            {
              tipo: "botones",
              texto: `🎉 ¡Reserva hecha!\n\n${resumen(estado, ahora)}\n\nVen 10 minutos antes con ropa deportiva y una toalla. Te esperamos en ${negocio.direccion}.`,
              botones: [{ id: "m_menu", titulo: "Ver menú" }],
            },
          ],
        };
      }
      if (entrada.tipo === "opcion" && entrada.id === "conf_otra") {
        return { estado: { paso: "elegir_dia" }, respuestas: [listaDias(ahora)] };
      }
      if (intencion) break;
      return {
        estado,
        respuestas: [
          {
            tipo: "botones",
            texto: `Pulsa un botón para terminar:\n\n${resumen(estado, ahora)}`,
            botones: [
              { id: "conf_si", titulo: "✅ Confirmar" },
              { id: "conf_otra", titulo: "Cambiar clase" },
              { id: "cancelar", titulo: "Cancelar" },
            ],
          },
        ],
      };
    }
  }

  // Paso "inicio", o el cliente ha cambiado de tema en mitad de una reserva.
  switch (intencion) {
    case "planes":
      return { estado: estadoInicial, respuestas: [infoPlanes()] };
    case "horario":
      return { estado: estadoInicial, respuestas: [infoHorario()] };
    case "reservar":
      return { estado: { paso: "elegir_dia" }, respuestas: [listaDias(ahora)] };
    case "persona":
      return {
        estado: estadoInicial,
        derivar: true,
        respuestas: [
          {
            tipo: "texto",
            texto:
              "👍 Le he pasado tu conversación al equipo con todo lo que hemos hablado. Una persona te contestará por aquí en horario de recepción (9:00 a 21:00); mientras tanto, el asistente automático se queda en pausa.",
          },
        ],
      };
    case "gracias":
      return { estado: estadoInicial, respuestas: [{ tipo: "texto", texto: "¡A ti! Si necesitas algo más, escribe «menú». 💪" }] };
    default: {
      const pregunta = entrada.tipo === "texto" ? entrada.texto.trim().slice(0, LIMITE_TEXTO) : "";
      return {
        estado: estadoInicial,
        respuestas: [menu("Perdona, no te he entendido. 🤔")],
        // Si hay IA configurada, lib/atender.ts cambia el menú por una respuesta escrita.
        ...(pregunta.length >= 3 ? { preguntaLibre: pregunta } : {}),
      };
    }
  }
}

// ---------- Mensajes que usa lib/atender.ts ----------

export function menuPrincipal(saludo?: string): Respuesta {
  return menu(saludo);
}

export const botonesTrasIA: Boton[] = [
  { id: "m_reservar", titulo: "Reservar gratis" },
  { id: "m_menu", titulo: "Ver menú" },
  { id: "m_persona", titulo: "Hablar con persona" },
];
