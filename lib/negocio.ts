// Datos del negocio. Para otro cliente basta con cambiar este archivo.

export const negocio = {
  nombre: "Forja Gym",
  direccion: "Calle Ejemplo 123, Madrid Centro",
  horario: "Abierto 24 horas, 7 días a la semana (plan Básico: de 6:00 a 23:00)",
  /** Plazas de cada clase colectiva: el bot no deja reservar más. */
  plazasPorClase: 12,
  /** Horas que el bot se queda callado en un chat cuando lo atiende una persona. */
  horasPausa: 12,
  /** Duración de cada clase en el calendario (minutos). */
  duracionClase: 60,
};

/**
 * Lo que la IA puede contar además de planes y horarios. Solo responde con esto:
 * si algo no está aquí, dice que no lo sabe y ofrece hablar con una persona.
 */
export const informacionExtra = `
- Parking: no hay parking propio; hay un parking público a 100 metros (Plaza Mayor, 1,80 €/hora).
- Vestuarios con duchas, taquillas con candado (trae el tuyo) y secadores.
- Edad mínima: 16 años (de 16 a 17 con autorización firmada de madre, padre o tutor).
- Clase de prueba: gratis, una por persona. Trae ropa deportiva, calzado limpio y toalla.
- Pago: tarjeta o domiciliación bancaria. Sin matrícula y sin permanencia: se da de baja avisando antes del día 25.
- Congelar la cuota: hasta 2 meses al año por lesión o viaje, sin coste.
- Entrenador personal: incluido en Élite; para otros planes, 35 € la sesión.
- Accesibilidad: entrada sin escalones y ascensor a la sala de clases.
`.trim();

export const planes = [
  { nombre: "Básico", precio: "29 €/mes", detalle: "Sala de musculación de 6:00 a 23:00 y app de socio." },
  { nombre: "Premium", precio: "45 €/mes", detalle: "Acceso 24/7, clases colectivas ilimitadas, sauna y baño turco." },
  { nombre: "Élite", precio: "79 €/mes", detalle: "Todo lo del Premium + 4 sesiones de entrenador personal al mes y plan de nutrición." },
];

export type Dia = "lunes" | "martes" | "miercoles" | "jueves" | "viernes" | "sabado";

export interface Clase {
  hora: string;
  nombre: string;
  monitor: string;
}

export const diasConClases: { id: Dia; nombre: string; numero: number }[] = [
  { id: "lunes", nombre: "Lunes", numero: 1 },
  { id: "martes", nombre: "Martes", numero: 2 },
  { id: "miercoles", nombre: "Miércoles", numero: 3 },
  { id: "jueves", nombre: "Jueves", numero: 4 },
  { id: "viernes", nombre: "Viernes", numero: 5 },
  { id: "sabado", nombre: "Sábado", numero: 6 },
];

export const clases: Record<Dia, Clase[]> = {
  lunes: [
    { hora: "07:00", nombre: "HIIT Express", monitor: "David" },
    { hora: "10:00", nombre: "Yoga Flow", monitor: "Sara" },
    { hora: "18:30", nombre: "Spinning", monitor: "David" },
    { hora: "20:00", nombre: "Boxeo", monitor: "Álex" },
  ],
  martes: [
    { hora: "07:30", nombre: "Fuerza total", monitor: "Laura" },
    { hora: "12:00", nombre: "Movilidad", monitor: "Sara" },
    { hora: "19:00", nombre: "Cross Training", monitor: "David" },
  ],
  miercoles: [
    { hora: "07:00", nombre: "HIIT Express", monitor: "David" },
    { hora: "10:00", nombre: "Pilates", monitor: "Sara" },
    { hora: "18:30", nombre: "Powerlifting", monitor: "Laura" },
    { hora: "20:00", nombre: "Boxeo", monitor: "Álex" },
  ],
  jueves: [
    { hora: "07:30", nombre: "Fuerza total", monitor: "Laura" },
    { hora: "18:00", nombre: "Spinning", monitor: "David" },
    { hora: "19:30", nombre: "Yoga Flow", monitor: "Sara" },
  ],
  viernes: [
    { hora: "07:00", nombre: "HIIT Express", monitor: "David" },
    { hora: "17:00", nombre: "Boxeo", monitor: "Álex" },
    { hora: "19:00", nombre: "Cross Training", monitor: "David" },
  ],
  sabado: [
    { hora: "10:00", nombre: "Entreno funcional", monitor: "Laura" },
    { hora: "11:30", nombre: "Yoga Flow", monitor: "Sara" },
  ],
};
