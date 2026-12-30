import nodemailer from 'nodemailer'

const DEFAULT_FROM = 'noresponder@puntoindigo.com'

export type MailInput = {
  /** Nombre visible del remitente. */
  fromName: string
  to: string
  subject: string
  html: string
}

type Channel = 'resend' | 'gmail'

/** Canales configurados, en orden de intento: Resend y, si falla, Gmail (puntoindigo3@gmail.com). */
function channels(): Channel[] {
  const list: Channel[] = []
  if (process.env.RESEND_API_KEY?.trim()) list.push('resend')
  if (process.env.EMAIL_USER?.trim() && process.env.EMAIL_PASSWORD?.trim()) list.push('gmail')
  return list
}

async function sendByResend({ fromName, to, subject, html }: MailInput): Promise<void> {
  const from = process.env.EMAIL_FROM?.trim() || DEFAULT_FROM
  // El destino configurado puede ser una lista separada por comas.
  const recipients = to.split(',').map((e) => e.trim()).filter(Boolean)
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from: `"${fromName}" <${from}>`, to: recipients, subject, html }),
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    throw new Error(`respondió ${res.status}: ${detail.slice(0, 300)}`)
  }
}

async function sendByGmail({ fromName, to, subject, html }: MailInput): Promise<void> {
  const user = process.env.EMAIL_USER!.trim()
  await nodemailer
    .createTransport({ service: 'gmail', auth: { user, pass: process.env.EMAIL_PASSWORD!.trim() } })
    .sendMail({ from: `"${fromName}" <${user}>`, to, subject, html })
}

export async function sendMail(mail: MailInput): Promise<void> {
  const errors: string[] = []
  for (const channel of channels()) {
    try {
      await (channel === 'resend' ? sendByResend(mail) : sendByGmail(mail))
      return
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      console.error(`[mail] falló ${channel}:`, msg)
      errors.push(`${channel} ${msg}`)
    }
  }
  throw new Error(errors.length ? errors.join(' | ') : 'Correo sin configurar: falta RESEND_API_KEY')
}

/** Informa qué canales están configurados, sin mandar ningún mail. */
export async function verifyMail(): Promise<{ ok: boolean; channels: Channel[]; error?: string }> {
  const list = channels()
  return list.length
    ? { ok: true, channels: list }
    : { ok: false, channels: list, error: 'Falta RESEND_API_KEY' }
}
