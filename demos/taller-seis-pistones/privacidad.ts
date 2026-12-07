// Política de privacidad de ejemplo para la demo. No es asesoramiento jurídico
// ni la política de un taller real: sirve para enseñar el aviso del RGPD en el chat.

export interface SeccionPrivacidad {
  titulo: string;
  parrafos: string[];
}

export const politicaEjemplo = {
  titulo: "Política de privacidad de ejemplo",
  entidad: "Taller Seis Pistones",
  actualizacion: "Diciembre de 2026",
  aviso:
    "Documento de demostración. Taller Seis Pistones es un negocio inventado, de Ferrol, para enseñar un asistente de WhatsApp. Esta página no es asesoramiento jurídico, no corresponde a un taller real y la dirección de contacto no recibe correo.",
  secciones: [
    {
      titulo: "Quién es el responsable",
      parrafos: [
        "En esta demo el responsable del tratamiento es Taller Seis Pistones, taller mecánico ficticio de Ferrol. No tiene local, teléfono ni razón social reales.",
        "Contacto de ejemplo para derechos de privacidad: privacidad@taller-seis-pistones.example. El dominio .example está reservado y ese buzón no existe: no envíes datos personales ahí.",
      ],
    },
    {
      titulo: "Para qué se usan los mensajes",
      parrafos: [
        "Los mensajes del simulador se usan solo para contestar dudas del taller de ejemplo y, si lo pides, anotar o anular una cita de demostración.",
        "No se pide el pago por el chat, ni la matrícula, ni el DNI, ni documentos. Si los escribes, no hace falta: el asistente está instruido para no repetirlos.",
      ],
    },
    {
      titulo: "Qué datos hay en la demo",
      parrafos: [
        "El texto que escribes, el nombre si confirmas una cita, la cita (servicio, día y hora) y un identificador de la sesión del navegador. No hay número de WhatsApp: esta demo no está conectada a un teléfono real.",
        "No se crean perfiles para publicidad y el asistente no toma decisiones con efectos jurídicos. La cita solo queda anotada si pulsas confirmar, y una persona del taller puede retomar el chat desde el panel.",
      ],
    },
    {
      titulo: "Base jurídica, de ejemplo",
      parrafos: [
        "En un taller real, gestionar la cita encajaría en los pasos previos a un contrato (artículo 6.1.b del RGPD) y el aviso de transparencia del chat, en el deber de informar. Aquí es un ejemplo didáctico, no una base aplicable a un cliente de verdad.",
      ],
    },
    {
      titulo: "Durante cuánto tiempo",
      parrafos: [
        "En esta demo los datos viven en la memoria del servidor y se borran al reiniciar el programa, o a las 24 horas sin mensajes en esa conversación. No se guardan en la base de datos de Forja Gym ni en un Redis compartido.",
        "En un despliegue real habría que fijar un plazo: el tiempo necesario para prestar el servicio y, si procede, las obligaciones legales de conservar facturas.",
      ],
    },
    {
      titulo: "Quién más puede verlos",
      parrafos: [
        "El menú, los precios y las citas los resuelve el propio programa, sin enviarlos a un modelo de IA.",
        "Si quien arranca la demo ha configurado una clave de Anthropic en el servidor, las preguntas que el menú no entiende se envían a Anthropic solo para redactar la respuesta, junto con el contexto reciente del chat. Conviene decirlo en la política real y firmar el contrato de encargado. Sin esa clave, no se envía nada.",
        "No se venden datos ni se ceden a un taller de verdad, porque este taller no existe.",
      ],
    },
    {
      titulo: "El asistente es una IA",
      parrafos: [
        "El primer mensaje de cada conversación informa de que el interlocutor es un asistente de inteligencia artificial, no una persona del taller, para cumplir el deber de transparencia del artículo 50 del Reglamento de IA de la UE. Si pides hablar con una persona, el asistente se pausa y el equipo contesta desde el panel.",
      ],
    },
    {
      titulo: "Tus derechos",
      parrafos: [
        "En un tratamiento real podrías acceder, rectificar, suprimir, limitar, oponerte y pedir la portabilidad, y reclamar ante la Agencia Española de Protección de Datos (aepd.es).",
        "En esta demo, «Reiniciar» abre una conversación nueva en el navegador. Borrar el proceso del servidor borra lo que quedara en memoria. No hay un buzón real detrás de la dirección de ejemplo.",
      ],
    },
    {
      titulo: "Menores",
      parrafos: [
        "La demo no va dirigida a menores. No anotes una cita a nombre de un menor ni escribas sus datos en el chat.",
      ],
    },
  ] satisfies SeccionPrivacidad[],
};
