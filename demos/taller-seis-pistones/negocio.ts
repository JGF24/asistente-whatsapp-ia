// Ficha ficticia de Taller Seis Pistones (Ferrol).
// Todo es inventado para una demo de consultoría: no hay calle, teléfono ni taller real.
// Forja Gym vive en lib/negocio.ts y no se importa desde aquí.

export const RUTA_PRIVACIDAD = "/taller/privacidad";

/** Frase que debe acompañar a cualquier precio que vea el cliente. */
export const FRASE_PRECIO = "orientativos, sujeto a revisión en taller";

export const TEXTO_AVISO_IA =
  "*Asistente de IA.* Estás hablando con un asistente de inteligencia artificial, no con una persona del taller (transparencia del artículo 50 del Reglamento de IA de la UE).";

export const TEXTO_AVISO_PRIVACIDAD =
  "*Privacidad (RGPD).* Uso lo que escribes solo para responderte y anotar la cita en esta demo. No me envíes datos de pago ni documentos. Política de privacidad de ejemplo: " +
  RUTA_PRIVACIDAD;

export const negocio = {
  nombre: "Taller Seis Pistones",
  ciudad: "Ferrol",
  /** A propósito no es una dirección real: no hay calle ni número que existan. */
  direccion: "Polígono de demostración, nave 6, Ferrol (negocio inventado: esta dirección no existe)",
  horario:
    "Lunes a viernes de 8:30 a 13:30 y de 15:30 a 19:00. Sábados de 9:00 a 13:00. Domingos y festivos, cerrado.",
  horarioPersona: "lunes a viernes de 8:30 a 19:00 y sábados de 9:00 a 13:00",
  /** Coches que caben en cada hueco de cita. */
  plazasPorHueco: 2,
  /** Horas que el asistente se queda callado cuando responde una persona del taller. */
  horasPausa: 12,
};

export interface Servicio {
  id: string;
  nombre: string;
  /** Texto corto para la lista de WhatsApp (título ≤ 24, la descripción se arma aparte). */
  precio: string;
  detalle: string;
  minutos: number;
}

const marca = "Orientativo, sujeto a revisión en taller.";

export const servicios: Servicio[] = [
  {
    id: "revision",
    nombre: "Revisión general",
    precio: "49 €",
    minutos: 60,
    detalle: `Niveles, luces, frenos y diagnosis básica de un turismo. ${marca}`,
  },
  {
    id: "aceite",
    nombre: "Cambio de aceite",
    precio: "69 €",
    minutos: 45,
    detalle: `Aceite y filtro para un turismo habitual. Si el fabricante pide otro aceite, el importe cambia. ${marca}`,
  },
  {
    id: "neumaticos",
    nombre: "Neumáticos",
    precio: "desde 18 €/rueda",
    minutos: 60,
    detalle: `Montaje, equilibrado y válvula. El neumático se presupuesta aparte, al ver la medida. ${marca}`,
  },
  {
    id: "frenos",
    nombre: "Frenos",
    precio: "desde 89 € el eje",
    minutos: 90,
    detalle: `Pastillas de un eje en un turismo habitual. Los discos, solo si hicieran falta, van aparte. ${marca}`,
  },
  {
    id: "itv",
    nombre: "ITV previa",
    precio: "39 €",
    minutos: 45,
    detalle: `Repaso de los puntos habituales antes de ir a la estación. No es la inspección oficial. ${marca}`,
  },
  {
    id: "diagnosis",
    nombre: "Diagnosis",
    precio: "40 €",
    minutos: 45,
    detalle: `Lectura de averías con el equipo del taller. Si luego reparas aquí, estos 40 € se descuentan del presupuesto. ${marca}`,
  },
];

export type Dia = "lunes" | "martes" | "miercoles" | "jueves" | "viernes" | "sabado";

export const diasAbiertos: { id: Dia; nombre: string; numero: number }[] = [
  { id: "lunes", nombre: "Lunes", numero: 1 },
  { id: "martes", nombre: "Martes", numero: 2 },
  { id: "miercoles", nombre: "Miércoles", numero: 3 },
  { id: "jueves", nombre: "Jueves", numero: 4 },
  { id: "viernes", nombre: "Viernes", numero: 5 },
  { id: "sabado", nombre: "Sábado", numero: 6 },
];

export interface Hueco {
  id: string;
  hora: string;
}

/** Huecos de ejemplo entre semana (mañana y tarde). */
export const huecosLaborables: Hueco[] = [
  { id: "0900", hora: "09:00" },
  { id: "1030", hora: "10:30" },
  { id: "1200", hora: "12:00" },
  { id: "1600", hora: "16:00" },
  { id: "1730", hora: "17:30" },
];

/** El sábado solo hay mañana. */
export const huecosSabado: Hueco[] = [
  { id: "0930", hora: "09:30" },
  { id: "1100", hora: "11:00" },
  { id: "1215", hora: "12:15" },
];

export function huecosDe(dia: Dia): Hueco[] {
  return dia === "sabado" ? huecosSabado : huecosLaborables;
}

export function servicioPorId(id: string): Servicio | undefined {
  return servicios.find((s) => s.id === id);
}

export interface Faq {
  id: string;
  titulo: string;
  descripcion: string;
  respuesta: string;
  /** Se prueba contra el texto ya normalizado (minúsculas y sin tildes). */
  re: RegExp;
}

export const faqs: Faq[] = [
  {
    id: "hace_falta",
    titulo: "¿Hace falta cita?",
    descripcion: "Se puede venir sin cita si queda hueco",
    re: /\b(sin cita|hace falta( una)? cita|cita previa|puedo ir sin)\b/,
    respuesta:
      "Con cita va todo más ordenado y es lo que recomendamos. Si te acercas sin cita, te atendemos solo cuando queda un hueco libre, sin poder prometértelo. La pides aquí, en «Pedir cita».",
  },
  {
    id: "esperar",
    titulo: "¿Puedo esperar?",
    descripcion: "Depende del trabajo",
    re: /\b(puedo esperar|me espero|mientras espero|sala de espera)\b/,
    respuesta:
      "En un cambio de aceite o una diagnosis a veces puedes esperar, si el hueco lo permite. En una revisión, los frenos, los neumáticos o la ITV previa lo normal es dejar el coche y pasar a recogerlo.",
  },
  {
    id: "cortesia",
    titulo: "Coche de cortesía",
    descripcion: "No hay vehículo de sustitución",
    re: /\b(cortesia|coche de sustitucion|coche sustituto|de sustitucion)\b/,
    respuesta:
      "No tenemos coche de cortesía ni vehículo de sustitución. Si ese día lo necesitas sí o sí, dímelo y te paso con una persona del taller por si pueden dejarte el trabajo a primera hora.",
  },
  {
    id: "pago",
    titulo: "Cómo se paga",
    descripcion: "En el taller, al recoger el coche",
    re: /\b(como se paga|forma de pago|efectivo|tarjeta|bizum|pagar)\b/,
    respuesta:
      "Se paga en el taller al recoger el coche, con tarjeta o en efectivo. Por este chat no se cobra y no hace falta que mandes el número de la tarjeta. Cualquier importe que te diga es orientativo, sujeto a revisión en taller.",
  },
  {
    id: "electricos",
    titulo: "Coches eléctricos",
    descripcion: "Qué sí hacemos y qué no",
    re: /\b(electricos?|hibridos?|alta tension)\b/,
    respuesta:
      "En un eléctrico o un híbrido hacemos neumáticos, revisión visual y lectura de avisos básicos. La batería de alta tensión no la tocamos: si la consulta va de eso, te paso con una persona del taller.",
  },
  {
    id: "grua",
    titulo: "Coche averiado",
    descripcion: "No hacemos grúa",
    re: /\b(grua|averiado|no arranca|en la calle|asistencia en carretera)\b/,
    respuesta:
      "No hacemos grúa ni asistencia en carretera. Esta demo no tiene teléfono, porque el taller es inventado. Si el coche no arranca, pulsa «Hablar con el taller» y una persona te dice cómo seguir.",
  },
  {
    id: "garantia",
    titulo: "Garantía",
    descripcion: "Condición de ejemplo, no es un contrato",
    re: /\b(garantia)\b/,
    respuesta:
      "En este ejemplo, la mano de obra hecha en el taller tiene 12 meses de garantía y las piezas, la que indique el fabricante. Es una condición inventada para la demo, no un contrato.",
  },
  {
    id: "llevar",
    titulo: "Qué hay que llevar",
    descripcion: "Documentación del coche",
    re: /\b(que llevo|que hay que llevar|documentacion|permiso de circulacion|ficha tecnica)\b/,
    respuesta:
      "Trae el permiso de circulación. Si vienes a la ITV previa y conservas la ficha de la última ITV, mejor. No mandes por el chat fotos del DNI ni de la documentación.",
  },
  {
    id: "parking",
    titulo: "Dónde se aparca",
    descripcion: "Aparcamiento de la nave, de ejemplo",
    re: /\b(parking|aparcamiento|aparcar|donde dejo el coche)\b/,
    respuesta:
      "Mientras el coche está dentro puedes dejarlo en el aparcamiento de la nave, en el polígono de demostración. Es gratuito para quien tiene el coche en el taller. No hay otra dirección: el taller es inventado.",
  },
];

export function faqPorId(id: string): Faq | undefined {
  return faqs.find((f) => f.id === id);
}

/**
 * Lo que la IA puede contar además del menú. Si no está aquí, debe decir que no lo sabe
 * y ofrecer hablar con una persona. Nada de esto es un dato real.
 */
export const informacionExtra = `
- Taller ficticio de demostración en Ferrol (A Coruña). No existe, no tiene teléfono y la dirección («${negocio.direccion}») es inventada. Si preguntan si es real, hay que decir que es una demo.
- No se atienden camiones ni maquinaria agrícola: solo turismos y furgonetas pequeñas. Si piden otra cosa, se ofrece hablar con una persona.
- Festivos: cerrado, igual que el domingo.
- La ITV previa no sustituye a la inspección de la estación oficial. No se nombra ninguna estación real.
- No se pide matrícula, DNI, datos de pago ni documentos por el chat. Si el cliente los escribe, no se repiten y se le dice que no hace falta mandarlos.
- No es un servicio dirigido a menores: no se anota una cita a nombre de un menor.
- Citas: se anotan por este chat y se pueden cancelar en «Mis citas». Cada hueco es de ejemplo.
${faqs.map((f) => `- ${f.titulo}: ${f.respuesta}`).join("\n")}
`.trim();
