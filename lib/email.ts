// lib/email.ts

import nodemailer from "nodemailer"
import type SMTPTransport from "nodemailer/lib/smtp-transport"
import { SMTP_PROVIDERS, type SmtpProvider } from "./constants/smtp.constants"

// ============================================================
// TIPOS
// ============================================================

export interface SmtpConfig {
    provider: string | null
    host: string | null
    port: number | null
    user: string | null
    pass: string | null
    secure: boolean
    senderName: string | null
    senderEmail: string | null
}

export interface SendEmailParams {
    to: string
    subject: string
    html: string
    replyTo?: string
    headers?: Record<string, string>
    /**
     * Anexos, no formato do nodemailer. Existe para o comprovante de compra ir
     * junto da confirmação — o comprador que quer organizar as contas não
     * deveria precisar voltar ao site para pegar o documento do que já pagou.
     */
    attachments?: Array<{ filename: string; content: Buffer; contentType?: string }>
}

export interface SendEmailResult {
    success: boolean
    id?: string
    /** Message-ID do cabeçalho, quando o transporte fornece (SMTP). */
    messageId?: string
    error?: string
}

// ============================================================
// FUNÇÕES
// ============================================================

function createSmtpTransporter(config: SmtpConfig) {
    const host = config.host || SMTP_PROVIDERS[config.provider as SmtpProvider]?.host
    const port = config.port || SMTP_PROVIDERS[config.provider as SmtpProvider]?.port || 587

    const options: SMTPTransport.Options = {
        host,
        port,
        secure: config.secure,
        auth: {
            user: config.user || "",
            pass: config.pass || "",
        },
    }

    return nodemailer.createTransport(options)
}

/**
 * Envio por SMTP, o único transporte. Os e-mails da Easy Prospect usam o SMTP
 * do sistema (ver `getSystemSmtpConfig`). Sem credencial, não há envio — o
 * erro é devolvido para quem chamou decidir o que fazer.
 */
export async function sendEmail(
    params: SendEmailParams,
    smtpConfig?: SmtpConfig | null
): Promise<SendEmailResult> {
    if (!smtpConfig?.user || !smtpConfig?.pass) {
        console.warn("⚠️ Nenhuma configuração SMTP disponível — e-mail não enviado")
        return { success: false, error: "Nenhum método de envio configurado" }
    }

    try {
        const transporter = createSmtpTransporter(smtpConfig)

        const fromName = smtpConfig.senderName || smtpConfig.user.split("@")[0] || "Easy Prospect"
        const fromEmail = smtpConfig.senderEmail || smtpConfig.user
        const from = `${fromName} <${fromEmail}>`

        const info = await transporter.sendMail({
            from,
            to: params.to,
            subject: params.subject,
            html: params.html,
            replyTo: params.replyTo || fromEmail,
            headers: params.headers,
            attachments: params.attachments,
        })

        return { success: true, id: info.messageId, messageId: info.messageId }
    } catch (error) {
        console.error("❌ Erro ao enviar email via SMTP:", error)
        return {
            success: false,
            error: error instanceof Error ? error.message : "Erro ao enviar email",
        }
    }
}
