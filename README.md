# Plantilla: asistente de WhatsApp con IA para un negocio (API oficial)

> **English:** WhatsApp assistant for a business, built on the official Meta WhatsApp Cloud API with Next.js and TypeScript. It answers with the business's own information (AI by Claude), books classes with seat limits and no double bookings (atomic operations in Redis), lets customers see and cancel their bookings, and hands the chat to a person when asked. It includes a web simulator that runs the same logic as the webhook, plus automated tests. The business is fictional (Forja Gym). The rest of this README is in Spanish.

> **Para un encargo nuevo:** copia la carpeta (sin `node_modules`, `.next` ni `.env.local`), cambia `lib/negocio.ts` con los datos del cliente (incluida `informacionExtra`, que es lo que la IA sabe contar) y adapta los pasos de `lib/bot.ts` a lo que reserve (citas, mesas, clases...); las pruebas de `tests/` te dicen si algo se rompe. Lo que el cliente tiene que hacer en Meta está en la checklist «Bot de WhatsApp: lo que necesito de tu parte». En producción configura siempre Upstash (abajo).

Asistente para el WhatsApp de **Forja Gym** (negocio de ejemplo). Usa la **API oficial de Meta (WhatsApp Cloud API)**, así que el número del negocio no corre riesgo de bloqueo como con las apps no oficiales. Incluye un **simulador web** para probarlo sin número de WhatsApp: ejecuta exactamente la misma lógica que el webhook.

## Qué hace
- **Menú con lista de WhatsApp:** planes y precios, horario de clases, reservar clase gratis, mis reservas y hablar con una persona.
- **IA para las preguntas libres (Claude):** «¿hay parking?», «¿puedo congelar la cuota?»… Contesta solo con la información del negocio, recuerda lo hablado en la conversación y, si no sabe algo, lo dice y ofrece hablar con una persona. Sin clave de IA, el bot sigue funcionando con el menú.
- **Reserva paso a paso:** día (ordenado por fecha, en hora de Madrid) → clase → nombre → confirmación con botones.
- **Sin duplicados y con aforo:** la misma persona no puede reservar dos veces la misma clase, y cada clase tiene sus plazas (operación atómica en Redis, así que dos clientes a la vez no se cuelan).
- **Mis reservas:** el cliente ve sus próximas reservas y las cancela con un toque; la plaza queda libre.
- **Google Calendar:** cada reserva se apunta en el calendario del negocio y se borra si se cancela.
- **Pasar a una persona de verdad:** el bot **se pausa** en ese chat (12 h o hasta que el equipo lo devuelva), el negocio recibe un email **con toda la conversación** y contesta desde el **panel** (`/panel`).
- **WhatsApp, Instagram y Messenger** en el mismo webhook y con la misma lógica (en Instagram y Messenger las opciones van como respuestas rápidas).
- **Conexión con el programa de gestión (opcional):** con Forja Gestión conectado, las plazas son las del programa del negocio, las mismas que ve la web de socios. Un socio que escribe por WhatsApp reserva con su cuenta, y quien no es socio reserva su clase de prueba.
- **Seguridad:** comprueba la firma de Meta en cada aviso, ignora avisos repetidos, valida todo lo que llega y el panel va con clave.

## Cómo está hecho
```
WhatsApp / Instagram / Messenger ──► Meta ──► /api/webhook ──┐
Simulador web ─────────────────────────────► /api/simular ───┼──► lib/atender.ts ──► lib/bot.ts (menú y reservas)
Panel del negocio (/panel) ────────────────► /api/panel  ────┘          │             lib/ia.ts (preguntas libres)
                                                                       ├──► lib/almacen.ts (Redis: estado, historial, pausas, plazas)
                                                                       ├──► lib/agenda.ts (Google Calendar)
                                                                       ├──► lib/avisos.ts (email al negocio)
                                                                       └──► lib/forja.ts (opcional: API del programa de gestión)
```
| Archivo | Para qué sirve |
|---|---|
| `lib/negocio.ts` | Datos del negocio (planes, clases, aforo, información para la IA). Para otro cliente se cambia este archivo. |
| `lib/bot.ts` | La conversación. Función pura, sin nada de WhatsApp: fácil de probar. |
| `lib/atender.ts` | Atiende cada mensaje: pausa, plazas, calendario, mis reservas, IA y avisos. Lo usan el webhook y el simulador. |
| `lib/ia.ts` | Respuestas con Claude solo a partir de los datos del negocio. |
| `lib/almacen.ts` | Estado, historial, pausas, plazas y reservas: en Upstash Redis si está configurado, si no en memoria. |
| `lib/agenda.ts` | Google Calendar con una cuenta de servicio (sin librerías). |
| `lib/forja.ts` | Conexión opcional con Forja Gestión: reservar, listar y cancelar por su API. |
| `lib/whatsapp.ts` / `lib/messenger.ts` | Leer avisos de Meta, comprobar la firma y enviar mensajes en cada canal. |
| `app/api/webhook/route.ts` | El webhook que se configura en Meta (WhatsApp, Instagram y Messenger). |
| `app/panel` + `app/api/panel` | Panel del negocio: chats en pausa con su historial, responder y devolver al bot, últimas reservas. |
| `components/Simulador.tsx` | El chat de la web y el panel «lo que recibe el gimnasio», donde también puedes contestar como el equipo. |
| `tests/` | 75 pruebas: conversación, límites de WhatsApp, firma, almacén, plazas, pausa, IA, Calendar, Messenger, la conexión con Forja Gestión y el webhook de punta a punta. |

## Probarlo en local
```powershell
npm install
npm run dev
```
Abre http://localhost:3000 y chatea en el simulador. Prueba a reservar la misma clase dos veces, a pedir «mis reservas» y a «hablar con una persona» (luego contesta desde el panel de la derecha). Para ver la IA, pon `ANTHROPIC_API_KEY` en `.env.local` y pregunta «¿hay parking?». Para las pruebas: `npm test`.

## Conectarlo a un WhatsApp real (número de prueba gratuito de Meta)
1. Entra en developers.facebook.com, crea una app de tipo **Empresa** y añade el producto **WhatsApp**.
2. En **WhatsApp → Configuración de la API** Meta te da un **número de prueba**. Añade tu móvil como destinatario.
3. Copia `.env.example` como `.env.local` y rellena:
   - `WHATSAPP_TOKEN`: el token de acceso (el temporal dura 24 h; para un cliente se crea un *usuario del sistema* con token permanente).
   - `WHATSAPP_PHONE_NUMBER_ID`: el identificador del número.
   - `WHATSAPP_APP_SECRET`: en **Configuración de la app → Básica → Clave secreta**.
   - `WHATSAPP_VERIFY_TOKEN`: una palabra que te inventas.
4. Publica la app en Vercel (con esas variables) o, en local, expón el puerto con un túnel (por ejemplo `cloudflared tunnel --url http://localhost:3000`).
5. En **WhatsApp → Configuración → Webhook** pon `https://TU-DOMINIO/api/webhook` y el mismo `WHATSAPP_VERIFY_TOKEN`. Suscríbete al campo **messages**.
6. **Suscribe la app a la cuenta de WhatsApp.** Con el asistente nuevo de Meta a veces no se hace solo, y entonces los mensajes no llegan al webhook aunque esté verificado:
   ```powershell
   curl.exe -X POST "https://graph.facebook.com/v25.0/ID_CUENTA_WHATSAPP/subscribed_apps" -H "Authorization: Bearer TU_TOKEN"
   ```
   (`ID_CUENTA_WHATSAPP` es el «Identificador de la cuenta de WhatsApp Business» que sale junto al número de prueba.)
7. Escribe «hola» desde tu móvil al número de prueba.

## Instagram y Messenger
1. En la misma app de Meta añade el producto **Messenger** (y, para Instagram, **Instagram** con la cuenta profesional vinculada a la página de Facebook).
2. Genera el token de la página y ponlo en `META_PAGE_TOKEN`.
3. Configura el mismo webhook (`/api/webhook`, el mismo `WHATSAPP_VERIFY_TOKEN`) y suscríbete al campo **messages** en Messenger e Instagram.
4. Para usarlo con clientes que no sean testers de la app, Meta pide la revisión del permiso de mensajería (`pages_messaging` / `instagram_manage_messages`): cuéntalo en el presupuesto, tarda unos días.

## Conectarlo con Forja Gestión (el programa del gimnasio)
Forja Gestión (`DesktopProyectosorja-gestion`) es la aplicación de gestión de Forja Gym: socios, clases, reservas y pagos. Conectados, el bot deja de llevar las plazas por su cuenta y se las pide a ella.

1. En Forja Gestión, pon una clave larga en `BOT_API_KEY` (`.env.local`).
2. En el bot, pon en `.env.local` la dirección en `FORJA_API_URL` (en local, `http://localhost:3000`) y esa misma clave en `FORJA_API_KEY`.
3. Arranca las dos: Forja Gestión en el puerto 3000 (`npm run dev`) y el bot en el 3001 (`npm run dev -- -p 3001`).

Qué cambia con la conexión:
- **Aforo real y compartido:** una plaza reservada por WhatsApp deja de estar libre en la web de socios, y al revés.
- **Socios:** si el teléfono de WhatsApp coincide con el de la ficha de un socio, la reserva va a su cuenta, con sus reglas (plan con clases, cuenta activa). En «Mis reservas» ve también las que hizo en la web.
- **Quien no es socio:** reserva su clase de prueba (una por persona). El gimnasio la ve en su panel como un contacto nuevo.
- **Si Forja Gestión no contesta:** el bot lo dice y no da la reserva por hecha.
- El simulador web también reserva en Forja Gestión, siempre como clase de prueba: desde una web pública nadie puede hacerse pasar por un socio.

El calendario, los avisos por email y el panel del bot siguen funcionando igual. El bot guarda una copia de cada reserva para su panel.

## Google Calendar
1. En console.cloud.google.com crea un proyecto, activa **Google Calendar API** y crea una **cuenta de servicio** con una clave JSON.
2. Pon `GOOGLE_CLIENT_EMAIL` y `GOOGLE_PRIVATE_KEY` del JSON en las variables del hosting.
3. En Google Calendar del negocio: **Configuración del calendario → Compartir con personas** → añade el correo de la cuenta de servicio con **Hacer cambios en eventos**. Copia el **ID del calendario** en `GOOGLE_CALENDAR_ID`.

## Para un cliente real
- **El número y la cuenta de Meta Business son del cliente.** Él verifica su empresa en Meta; tú te conectas como desarrollador.
- **Conversaciones:** responder a un cliente que escribe primero entra en la «ventana de 24 h» (también las respuestas del equipo desde el panel). Escribirle tú primero (recordatorios, promociones) requiere **plantillas aprobadas por Meta** y tiene coste por mensaje.
- **Token permanente:** crea en la cuenta del cliente un *usuario del sistema* (Configuración del negocio → Usuarios del sistema), asígnale la app y la cuenta de WhatsApp con control total y genera un token sin caducidad con `whatsapp_business_messaging` y `whatsapp_business_management`. Pégalo directamente en las variables del hosting.
- **Guardar datos (obligatorio):** en un hosting *serverless* la memoria se pierde entre peticiones y el bot olvidaría en qué paso va cada cliente, las pausas y las plazas. Crea una base de datos gratuita en upstash.com (Redis) y pon `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN`. Con `ALMACEN_PREFIJO` puedes usar la misma base de datos para varios clientes.
- **IA:** la clave de Anthropic es del cliente, con **límite de gasto mensual**. Cada pregunta libre cuesta céntimos; las del menú no usan IA.
- **Avisar al negocio:** con `RESEND_API_KEY` y `CORREO_NEGOCIO`, cada reserva, cancelación y «hablar con una persona» (con la conversación) llega por email al momento.
- **Panel:** pon una `PANEL_CLAVE` larga y dásela al cliente por un canal seguro.
- **Hosting:** Vercel en la cuenta del cliente (plan Pro: el gratuito no admite uso comercial) o Netlify.

## Tecnologías
NextJS 16 (App Router) · TypeScript · Vitest · Claude (SDK de Anthropic) · WhatsApp Cloud API y Messenger Platform (Graph API v25) · Google Calendar API · Upstash Redis
