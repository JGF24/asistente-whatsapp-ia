// Conversación del taller. Función pura: no sabe nada de WhatsApp ni del simulador.
// El primer mensaje de cada conversación lleva el aviso de IA (art. 50) y el de privacidad.

import {
  FRASE_PRECIO,
  TEXTO_AVISO_IA,
  TEXTO_AVISO_PRIVACIDAD,
  diasAbiertos,
  faqPorId,
  faqs,
  huecosDe,
  negocio,
  servicioPorId,
  servicios,
  type Dia,
  type Hueco,
} from "./negocio";

export type Entrada = { tipo: "texto"; texto: string } | { tipo: "opcion"; id: string; titulo?: string };

export interface Boton {
  id: string;
  titulo: string;
}

export interface Fila {
  id: string;
  titulo: string;
  descripcion?: string;
}

export type Respuesta =
  | { tipo: "texto"; texto: string }
  | { tipo: "botones"; texto: string; botones: Boton[] }
  | { tipo: "lista"; texto: string; boton: string; secciones: { titulo: string; filas: Fila[] }[] };

export interface Estado {
  paso: "inicio" | "elegir_servicio" | "elegir_dia" | "elegir_hora" | "pedir_nombre" | "confirmar";
  /** true cuando ya se envió el aviso de IA y el de privacidad en esta conversación. */
  avisoLegal?: boolean;
  servicio?: string;
  dia?: Dia;
  hora?: string;
  nombre?: string;
}

export interface Cita {
  nombre: string;
  servicio: string;
  servicioId: string;
  dia: string;
  fecha: string;
  hora: string;
  precioOrientativo: string;
}

export interface Resultado {
  estado: Estado;
  respuestas: Respuesta[];
  cita?: Cita;
  derivar?: boolean;
  preguntaLibre?: string;
  accion?: { tipo: "mis_citas" } | { tipo: "anular"; id: string };
}

export const estadoInicial: Estado = { paso: "inicio" };

const LIMITE_TEXTO = 500;

export function normalizar(texto: string): string {
  return texto
    .slice(0, LIMITE_TEXTO)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

type Tema =
  | { tipo: "menu" }
  | { tipo: "precios" }
  | { tipo: "horario" }
  | { tipo: "cita" }
  | { tipo: "mis_citas" }
  | { tipo: "persona" }
  | { tipo: "cancelar" }
  | { tipo: "gracias" }
  | { tipo: "faq"; id: string }
  | null;

const botonesTrasInfo: Boton[] = [
  { id: "m_cita", titulo: "Pedir cita" },
  { id: "m_menu", titulo: "Ver menú" },
];

export const botonesTrasIA: Boton[] = [
  { id: "m_cita", titulo: "Pedir cita" },
  { id: "m_menu", titulo: "Ver menú" },
  { id: "m_persona", titulo: "Hablar con taller" },
];

export function esAvisoLegal(r: Respuesta): boolean {
  return r.tipo === "texto" && r.texto.includes("artículo 50 del Reglamento de IA");
}

function mensajeAviso(): Respuesta {
  return { tipo: "texto", texto: `${TEXTO_AVISO_IA}\n\n${TEXTO_AVISO_PRIVACIDAD}` };
}

function base(estado: Estado): Estado {
  return { paso: "inicio", avisoLegal: estado.avisoLegal };
}

function menu(saludo?: string): Respuesta {
  return {
    tipo: "lista",
    texto:
      (saludo ? saludo + "\n\n" : "") +
      `Soy el asistente de ${negocio.nombre}, un taller mecánico de demostración en ${negocio.ciudad}. ¿En qué te ayudo? Elige una opción o escríbeme.`,
    boton: "Ver opciones",
    secciones: [
      {
        titulo: "Menú",
        filas: [
          { id: "m_horario", titulo: "Horario", descripcion: "De lunes a sábado, en Ferrol" },
          { id: "m_precios", titulo: "Servicios y precios", descripcion: "Orientativos, se confirman al ver el coche" },
          { id: "m_cita", titulo: "Pedir cita", descripcion: "Revisión, aceite, neumáticos, frenos…" },
          { id: "m_mis", titulo: "Mis citas", descripcion: "Consulta o cancela una cita" },
          { id: "m_faq", titulo: "Preguntas frecuentes", descripcion: "Cita previa, espera, pago, eléctricos" },
          { id: "m_persona", titulo: "Hablar con el taller", descripcion: "Te atiende una persona del equipo" },
        ],
      },
    ],
  };
}

export function menuPrincipal(saludo?: string): Respuesta {
  return menu(saludo);
}

function infoPrecios(): Respuesta {
  const lineas = servicios.map((s) => `*${s.nombre}* · ${s.precio}\n${s.detalle}`);
  return {
    tipo: "botones",
    texto:
      `*Servicios de ${negocio.nombre}*\n` +
      `Los precios son ${FRASE_PRECIO}. El presupuesto cerrado se da al ver el coche, nunca por este chat.\n\n` +
      lineas.join("\n\n"),
    botones: botonesTrasInfo,
  };
}

function infoHorario(): Respuesta {
  return {
    tipo: "botones",
    texto:
      `*Horario de ${negocio.nombre}*\n\n` +
      "Lunes a viernes: 8:30 a 13:30 y 15:30 a 19:00.\n" +
      "Sábados: 9:00 a 13:00.\n" +
      "Domingos y festivos: cerrado.\n\n" +
      `Estamos en ${negocio.ciudad}, en un polígono de demostración. El taller es inventado: no tiene dirección ni teléfono reales.`,
    botones: botonesTrasInfo,
  };
}

function listaServicios(): Respuesta {
  return {
    tipo: "lista",
    texto: "¿Qué le hacemos al coche? Luego eliges día y hora. El precio que ves es orientativo, sujeto a revisión en taller.",
    boton: "Elegir servicio",
    secciones: [
      {
        titulo: "Servicios",
        filas: servicios.map((s) => ({
          id: `srv_${s.id}`,
          titulo: s.nombre,
          descripcion: `${s.precio} · orientativo, sujeto a revisión en taller`.slice(0, 72),
        })),
      },
    ],
  };
}

function fichaServicio(id: string): Respuesta {
  const s = servicioPorId(id)!;
  return {
    tipo: "botones",
    texto: `*${s.nombre}* · ${s.precio}\n${s.detalle}\n\nSi quieres, te busco un hueco.`,
    botones: [
      { id: `srv_${s.id}`, titulo: "Pedir cita" },
      { id: "m_precios", titulo: "Ver precios" },
      { id: "m_menu", titulo: "Ver menú" },
    ],
  };
}

/** Próximo día de la semana (1 = lunes … 6 = sábado) a partir de mañana, en hora de Madrid. */
export function proximaFecha(numeroDia: number, ahora: Date): { iso: string; corta: string } {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(ahora);
  const hoy = new Date(partes + "T00:00:00Z");
  const diaHoy = hoy.getUTCDay();
  let diferencia = (numeroDia - diaHoy + 7) % 7;
  if (diferencia === 0) diferencia = 7;
  const fecha = new Date(hoy.getTime() + diferencia * 86_400_000);
  const iso = fecha.toISOString().slice(0, 10);
  const corta = `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  return { iso, corta };
}

function listaDias(servicioId: string, ahora: Date): Respuesta {
  const s = servicioPorId(servicioId)!;
  return {
    tipo: "lista",
    texto: `*${s.nombre}*. ¿Qué día te viene bien? (A partir de mañana; el domingo cerramos.)`,
    boton: "Elegir día",
    secciones: [
      {
        titulo: "Próximos días",
        filas: diasAbiertos
          .map((d) => ({ d, fecha: proximaFecha(d.numero, ahora) }))
          .sort((a, b) => a.fecha.iso.localeCompare(b.fecha.iso))
          .map(({ d, fecha }) => ({
            id: `dia_${d.id}`,
            titulo: `${d.nombre} ${fecha.corta}`,
            descripcion: d.id === "sabado" ? "Solo mañana, hasta las 13:00" : `${huecosDe(d.id).length} huecos, mañana y tarde`,
          })),
      },
    ],
  };
}

function listaHoras(dia: Dia, ahora: Date): Respuesta {
  const info = diasAbiertos.find((d) => d.id === dia)!;
  const fecha = proximaFecha(info.numero, ahora);
  return {
    tipo: "lista",
    texto: `Huecos del ${info.nombre.toLowerCase()} ${fecha.corta}. Elige uno.`,
    boton: "Elegir hora",
    secciones: [
      {
        titulo: info.nombre,
        filas: huecosDe(dia).map((h) => ({
          id: `hora_${dia}_${h.id}`,
          titulo: h.hora,
          descripcion: dia === "sabado" ? "Sábado por la mañana" : h.hora < "14:00" ? "Por la mañana" : "Por la tarde",
        })),
      },
    ],
  };
}

function resumen(estado: Estado, ahora: Date): string {
  const info = diasAbiertos.find((d) => d.id === estado.dia)!;
  const s = servicioPorId(estado.servicio!)!;
  const fecha = proximaFecha(info.numero, ahora);
  return `*${s.nombre}*\n${info.nombre} ${fecha.corta} a las ${estado.hora}\nA nombre de ${estado.nombre}\n${s.precio} · orientativo, sujeto a revisión en taller.`;
}

function listaFaqs(): Respuesta {
  return {
    tipo: "lista",
    texto: "Estas son las dudas de siempre. Elige una o escríbela con tus palabras.",
    boton: "Ver preguntas",
    secciones: [
      {
        titulo: "Preguntas frecuentes",
        filas: faqs.map((f) => ({ id: `faq_${f.id}`, titulo: f.titulo, descripcion: f.descripcion })),
      },
    ],
  };
}

function respuestaFaq(id: string): Respuesta {
  const f = faqPorId(id)!;
  return {
    tipo: "botones",
    texto: f.respuesta,
    botones: botonesTrasIA,
  };
}

function avisoPersona(): Respuesta {
  return {
    tipo: "texto",
    texto:
      `De acuerdo. Le he pasado la conversación al equipo de ${negocio.nombre}. ` +
      `Una persona del taller te contestará por aquí en horario de apertura (${negocio.horarioPersona}). ` +
      "Mientras, el asistente automático se queda en pausa.",
  };
}

function fallback(pregunta: string): Resultado {
  return {
    estado: { paso: "inicio" },
    respuestas: [
      {
        tipo: "botones",
        texto: "De eso no tengo el dato en la ficha del taller, así que no me lo invento. Puedes hablar con una persona del equipo o volver al menú.",
        botones: [
          { id: "m_persona", titulo: "Hablar con taller" },
          { id: "m_menu", titulo: "Ver menú" },
        ],
      },
    ],
    ...(pregunta.length >= 3 ? { preguntaLibre: pregunta } : {}),
  };
}

const detectoresServicio: { id: string; re: RegExp }[] = [
  { id: "itv", re: /\bitv\b/ },
  { id: "neumaticos", re: /\b(neumaticos|ruedas|rueda)\b/ },
  { id: "aceite", re: /\baceite\b/ },
  { id: "frenos", re: /\bfrenos?\b/ },
  { id: "diagnosis", re: /\b(diagnosis|diagnostico)\b/ },
  { id: "revision", re: /\b(revision|revisar)\b/ },
];

function servicioDeTexto(texto: string): string | undefined {
  const t = normalizar(texto);
  return detectoresServicio.find((d) => d.re.test(t))?.id;
}

function temaDeTexto(texto: string): Tema {
  const t = normalizar(texto);
  if (/\b(mis citas|mi cita|anular (mi|la) cita|cancelar (mi|la) cita)\b/.test(t)) return { tipo: "mis_citas" };
  if (/^(cancelar|salir|anular)\b/.test(t)) return { tipo: "cancelar" };
  const faq = faqs.find((f) => f.re.test(t));
  if (faq) return { tipo: "faq", id: faq.id };
  if (/\b(precio|precios|cuesta|cuanto|tarifa|presupuesto)\b/.test(t)) return { tipo: "precios" };
  const servicio = servicioDeTexto(texto);
  if (/\b(cita|citas|reserv|hueco)\b/.test(t) || (servicio && /\b(quiero|necesito|pedir)\b/.test(t))) return { tipo: "cita" };
  if (/\b(horario|horarios|abris|abreis|abierto|cerrado)\b/.test(t)) return { tipo: "horario" };
  if (/\b(persona|humano|mecanico|mecanica|recepcion|agente)\b/.test(t)) return { tipo: "persona" };
  if (/\b(gracias|genial|perfecto)\b/.test(t)) return { tipo: "gracias" };
  const sinRepetir = t.replace(/([a-z])\1+/g, "$1");
  if (/\b(hola|ola|buenas|buenos dias|hey|ey|hi|hello|saludos|menu|opciones|ayuda|empezar|inicio)\b/.test(sinRepetir))
    return { tipo: "menu" };
  return null;
}

const temaDeOpcion: Record<string, Tema> = {
  m_menu: { tipo: "menu" },
  m_precios: { tipo: "precios" },
  m_horario: { tipo: "horario" },
  m_cita: { tipo: "cita" },
  m_mis: { tipo: "mis_citas" },
  m_faq: { tipo: "faq", id: "" },
  m_persona: { tipo: "persona" },
  cancelar: { tipo: "cancelar" },
};

function temaDe(entrada: Entrada): Tema {
  if (entrada.tipo === "opcion") {
    if (entrada.id.startsWith("faq_")) return { tipo: "faq", id: entrada.id.slice(4) };
    const conocido = temaDeOpcion[entrada.id];
    if (conocido?.tipo === "faq" && conocido.id === "") return { tipo: "faq", id: "" };
    return conocido ?? null;
  }
  return temaDeTexto(entrada.texto);
}

function diaDeTexto(texto: string): Dia | undefined {
  const t = normalizar(texto);
  return diasAbiertos.find((d) => t.includes(d.id))?.id;
}

function horaDeTexto(dia: Dia, texto: string): Hueco | undefined {
  const t = normalizar(texto);
  const ordenados = [...huecosDe(dia)].sort((a, b) => b.hora.length - a.hora.length);
  return ordenados.find((h) => t.includes(h.hora) || t.includes(h.hora.replace(/^0/, "")));
}

function nombreValido(texto: string): string | undefined {
  const limpio = texto.trim().replace(/\s+/g, " ");
  if (limpio.length < 2 || limpio.length > 40) return undefined;
  if (!/^[\p{L}][\p{L} '.-]*$/u.test(limpio)) return undefined;
  return limpio;
}

function cambiaDeTema(tema: Tema): boolean {
  return tema !== null && tema.tipo !== "cita";
}

function resolverTema(estado: Estado, tema: Tema, texto: string, ahora: Date): Resultado {
  const servicio = texto ? servicioDeTexto(texto) : undefined;
  switch (tema?.tipo) {
    case "precios":
      return { estado: base(estado), respuestas: [infoPrecios()] };
    case "horario":
      return { estado: base(estado), respuestas: [infoHorario()] };
    case "cita":
      if (servicio) return { estado: { paso: "elegir_dia", servicio }, respuestas: [listaDias(servicio, ahora)] };
      return { estado: { paso: "elegir_servicio" }, respuestas: [listaServicios()] };
    case "faq":
      if (!tema.id) return { estado: base(estado), respuestas: [listaFaqs()] };
      if (!faqPorId(tema.id)) return fallback(texto);
      return { estado: base(estado), respuestas: [respuestaFaq(tema.id)] };
    case "persona":
      return { estado: base(estado), derivar: true, respuestas: [avisoPersona()] };
    case "gracias":
      return { estado: base(estado), respuestas: [{ tipo: "texto", texto: "¡A ti! Si necesitas algo más, escribe «menú»." }] };
    default: {
      if (servicio) return { estado: base(estado), respuestas: [fichaServicio(servicio)] };
      return { ...fallback(texto.trim().slice(0, LIMITE_TEXTO)), estado: base(estado) };
    }
  }
}

function responderSinAviso(estado: Estado, entrada: Entrada, ahora: Date): Resultado {
  const tema = temaDe(entrada);
  const texto = entrada.tipo === "texto" ? entrada.texto : "";

  if (tema?.tipo === "cancelar") return { estado: base(estado), respuestas: [menu("De acuerdo, lo dejamos aquí.")] };
  if (tema?.tipo === "menu") {
    return { estado: base(estado), respuestas: [menu(estado.paso === "inicio" ? "¡Hola! 👋" : undefined)] };
  }
  if (tema?.tipo === "mis_citas") return { estado: base(estado), respuestas: [], accion: { tipo: "mis_citas" } };
  if (entrada.tipo === "opcion" && /^anular_[a-z0-9-]{4,40}$/.test(entrada.id)) {
    return { estado: base(estado), respuestas: [], accion: { tipo: "anular", id: entrada.id.slice(7) } };
  }
  if (entrada.tipo === "opcion" && entrada.id.startsWith("srv_")) {
    const id = entrada.id.slice(4);
    if (servicioPorId(id)) return { estado: { paso: "elegir_dia", servicio: id }, respuestas: [listaDias(id, ahora)] };
  }
  if (tema?.tipo === "faq" && tema.id && faqPorId(tema.id)) {
    return { estado: base(estado), respuestas: [respuestaFaq(tema.id)] };
  }

  switch (estado.paso) {
    case "elegir_servicio": {
      const id = texto ? servicioDeTexto(texto) : undefined;
      if (id) return { estado: { paso: "elegir_dia", servicio: id }, respuestas: [listaDias(id, ahora)] };
      if (cambiaDeTema(tema)) break;
      return { estado, respuestas: [{ tipo: "texto", texto: "Elige un servicio de la lista, por favor." }, listaServicios()] };
    }

    case "elegir_dia": {
      const dia =
        entrada.tipo === "opcion" && entrada.id.startsWith("dia_")
          ? diasAbiertos.find((d) => `dia_${d.id}` === entrada.id)?.id
          : texto
            ? diaDeTexto(texto)
            : undefined;
      if (dia && estado.servicio) return { estado: { paso: "elegir_hora", servicio: estado.servicio, dia }, respuestas: [listaHoras(dia, ahora)] };
      if (cambiaDeTema(tema)) break;
      return {
        estado,
        respuestas: [
          { tipo: "texto", texto: "Elige un día de la lista, por favor." },
          listaDias(estado.servicio ?? servicios[0].id, ahora),
        ],
      };
    }

    case "elegir_hora": {
      const dia = estado.dia!;
      let hueco: Hueco | undefined;
      if (entrada.tipo === "opcion") {
        const m = /^hora_([a-z]+)_(\d{4})$/.exec(entrada.id);
        if (m && m[1] === dia) hueco = huecosDe(dia).find((h) => h.id === m[2]);
      } else {
        const otroDia = diaDeTexto(texto);
        if (otroDia && otroDia !== dia && estado.servicio) {
          return { estado: { paso: "elegir_hora", servicio: estado.servicio, dia: otroDia }, respuestas: [listaHoras(otroDia, ahora)] };
        }
        hueco = horaDeTexto(dia, texto);
      }
      if (hueco && estado.servicio) {
        return {
          estado: { paso: "pedir_nombre", servicio: estado.servicio, dia, hora: hueco.hora },
          respuestas: [{ tipo: "texto", texto: "¿A nombre de quién anoto la cita? Nombre y apellido, por ejemplo: Laura García." }],
        };
      }
      if (cambiaDeTema(tema)) break;
      return { estado, respuestas: [{ tipo: "texto", texto: "Elige una hora de la lista, por favor." }, listaHoras(dia, ahora)] };
    }

    case "pedir_nombre": {
      if (tema) break;
      if (entrada.tipo === "texto") {
        const nombre = nombreValido(entrada.texto);
        if (nombre) {
          const nuevo: Estado = { ...estado, paso: "confirmar", nombre };
          return {
            estado: nuevo,
            respuestas: [
              {
                tipo: "botones",
                texto: `¿Confirmo esta cita?\n\n${resumen(nuevo, ahora)}`,
                botones: [
                  { id: "conf_si", titulo: "Confirmar cita" },
                  { id: "conf_otra", titulo: "Cambiar hora" },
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
      const confirma =
        (entrada.tipo === "opcion" && entrada.id === "conf_si") ||
        (entrada.tipo === "texto" && /^(si|confirmo|confirmar|vale|adelante|ok)\b/.test(normalizar(entrada.texto)));
      if (confirma && estado.servicio && estado.dia && estado.hora && estado.nombre) {
        const info = diasAbiertos.find((d) => d.id === estado.dia)!;
        const s = servicioPorId(estado.servicio)!;
        const fecha = proximaFecha(info.numero, ahora);
        return {
          estado: base(estado),
          cita: {
            nombre: estado.nombre,
            servicio: s.nombre,
            servicioId: s.id,
            dia: `${info.nombre.toLowerCase()} ${fecha.corta}`,
            fecha: fecha.iso,
            hora: estado.hora,
            precioOrientativo: `${s.precio} · orientativo, sujeto a revisión en taller`,
          },
          respuestas: [
            {
              tipo: "botones",
              texto:
                `Cita anotada.\n\n${resumen(estado, ahora)}\n\n` +
                `Te esperamos en el polígono de demostración de ${negocio.ciudad} (el taller es inventado). ` +
                "Ven unos minutos antes con el permiso de circulación. Por este chat no se paga.",
              botones: [{ id: "m_menu", titulo: "Ver menú" }],
            },
          ],
        };
      }
      if (entrada.tipo === "opcion" && entrada.id === "conf_otra" && estado.dia && estado.servicio) {
        return { estado: { paso: "elegir_hora", servicio: estado.servicio, dia: estado.dia }, respuestas: [listaHoras(estado.dia, ahora)] };
      }
      if (tema) break;
      return {
        estado,
        respuestas: [
          {
            tipo: "botones",
            texto: `Pulsa un botón para terminar:\n\n${resumen(estado, ahora)}`,
            botones: [
              { id: "conf_si", titulo: "Confirmar cita" },
              { id: "conf_otra", titulo: "Cambiar hora" },
              { id: "cancelar", titulo: "Cancelar" },
            ],
          },
        ],
      };
    }
  }

  return resolverTema(estado, tema, texto, ahora);
}

function aplicarAviso(antes: Estado, resultado: Resultado): Resultado {
  const estado = { ...resultado.estado, avisoLegal: true as const };
  if (antes.avisoLegal) return { ...resultado, estado };
  return { ...resultado, estado, respuestas: [mensajeAviso(), ...resultado.respuestas] };
}

export function responder(estado: Estado, entrada: Entrada, ahora: Date = new Date()): Resultado {
  return aplicarAviso(estado, responderSinAviso(estado, entrada, ahora));
}
