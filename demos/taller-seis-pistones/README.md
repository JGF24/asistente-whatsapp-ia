# Demo: Taller Seis Pistones (Ferrol)

Simulador del asistente de WhatsApp de un **taller mecánico ficticio**. Sirve para que Julián enseñe el producto a clientes de su consultoría y grabe un vídeo de unos dos minutos. **No hay número de WhatsApp**, ni teléfono, ni dirección real.

Forja Gym (Madrid) no se usa aquí. Sigue en la raíz del proyecto, con su propia ficha, su conversación y su simulador.

## Por qué está aparte

El taller no es un cambio de datos de `lib/negocio.ts`. Forja reserva clases con aforo; el taller anota citas de revisión, aceite, neumáticos, frenos, ITV previa y diagnosis. Meter un perfil por variable de entorno obligaría a bifurcar `lib/bot.ts` y el simulador, y cualquier despiste dejaría el gimnasio hablando como un taller.

Esta carpeta tiene su ficha, su conversación, su memoria (solo en el proceso, sin Redis) y su página. Forja Gym se abre en `/` y el taller en `/taller`, a la vez, en dos pestañas. Sin variable que acordarse de poner: si no entras en `/taller`, el programa es el de siempre.

## Cómo arrancarla

Desde la raíz del repositorio (hace falta Node):

```powershell
npm install
npm run dev
```

Abre [http://localhost:3000/taller](http://localhost:3000/taller).

La de Forja Gym, para compararla, sigue en [http://localhost:3000](http://localhost:3000).

Pruebas (las del gimnasio y las de esta demo):

```powershell
npm test
```

No hace falta clave de nada para el menú, las citas y las preguntas frecuentes. Si quieres que las preguntas raras las redacte la IA, pon `ANTHROPIC_API_KEY` en `.env.local` de la raíz (el mismo archivo de la plantilla, que no se sube a git). Sin esa clave el asistente no inventa: dice que no tiene el dato y ofrece pasar con una persona.

## Qué sabe el asistente

Todo es inventado.

- **Horario:** lunes a viernes de 8:30 a 13:30 y de 15:30 a 19:00. Sábados de 9:00 a 13:00. Domingos y festivos, cerrado.
- **Servicios:** revisión general, cambio de aceite, neumáticos, frenos, ITV previa y diagnosis. Cualquier precio es **orientativo, sujeto a revisión en taller**.
- **Citas:** día, hora y nombre. El mismo hueco no se anota dos veces, y hay un tope de coches por hueco. Se pueden consultar y anular.
- **Preguntas frecuentes:** cita previa, si se puede esperar, coche de cortesía, pago, eléctricos, coche averiado, garantía, documentación y aparcamiento.
- **Persona:** si el cliente pide hablar con el taller, el asistente se pausa. Se contesta en el panel de la derecha («Lo que recibe el taller») y luego se le devuelve el chat.

El primer mensaje de cada conversación avisa de que el interlocutor es una **IA** (transparencia del artículo 50 del Reglamento de IA de la UE) y enlaza la [política de privacidad de ejemplo](http://localhost:3000/taller/privacidad). Ese texto es didáctico: no es asesoramiento jurídico.

## Guion de unos dos minutos

1. Entra en `/taller` y di que el taller es ficticio y que no hay WhatsApp real. Forja Gym, si se quiere comparar, está en la portada.
2. Pulsa **Hola**. En el primer mensaje se ven el aviso de IA y el de privacidad. Abre el enlace un segundo.
3. Pregunta **¿Cuánto cuesta un cambio de aceite?** Señala que el precio es orientativo.
4. **Pedir cita** → cambio de aceite → un día → una hora → un nombre → confirmar. La cita aparece en el panel de la derecha.
5. Pregunta **¿Tenéis coche de cortesía?** (responde que no, sin inventar).
6. Escribe **Quiero hablar con una persona**. El asistente se pausa. Contesta como Nerea en el panel y pulsa «Devolver al asistente».

## Qué no hace esta demo

No envía WhatsApp, ni email, ni escribe en Google Calendar, ni usa la base de datos del gimnasio. Las citas viven en la memoria del `npm run dev`: al parar el servidor se borran. Así se puede enseñar el flujo sin credenciales y sin mezclar datos con Forja Gym.
