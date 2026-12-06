// Avisa al negocio por email cuando alguien reserva o pide hablar con una persona.
// Usa Resend (resend.com, plan gratuito). Sin RESEND_API_KEY o CORREO_NEGOCIO, solo lo escribe en el log.

export async function avisarNegocio(asunto: string, texto: string): Promise<void> {
  const clave = process.env.RESEND_API_KEY;
  const destino = process.env.CORREO_NEGOCIO;
  if (!clave || !destino) {
    console.log(`🔔 ${asunto}\n${texto}`);
    return;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${clave}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: `Bot de WhatsApp <${process.env.CORREO_REMITENTE || "onboarding@resend.dev"}>`,
        to: [destino],
        subject: asunto,
        text: texto,
      }),
    });
    if (!res.ok) console.error("No se pudo enviar el aviso por email:", res.status, await res.text());
  } catch (error) {
    console.error("No se pudo enviar el aviso por email:", (error as Error).message);
  }
}
