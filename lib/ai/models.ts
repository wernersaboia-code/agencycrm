/**
 * Modelos de IA do assistente do admin.
 *
 * Mesma lista do Orbit (orbit-crm, `src/lib/ai/models.ts`), por decisão do
 * Werner em 02.12.2026: os dois projetos usam as mesmas IAs. Quando o Orbit
 * mudar a lista, este arquivo muda igual.
 *
 * Arquivo sem dependência de servidor: o seletor de modelo da tela importa
 * daqui.
 */
export const ASSISTANT_MODELS = [
    { id: "deepseek/deepseek-v4.1-flash-1017", label: "DeepSeek V4.1 Flash" },
    { id: "anthropic/claude-sonnet-5.5", label: "Claude Sonnet 5.5" },
    { id: "anthropic/claude-opus-5.5", label: "Claude Opus 5.5" },
] as const

export type AssistantModelId = (typeof ASSISTANT_MODELS)[number]["id"]

export const ASSISTANT_MODEL_IDS = ASSISTANT_MODELS.map((model) => model.id) as [
    AssistantModelId,
    ...AssistantModelId[],
]

export const DEFAULT_ASSISTANT_MODEL: AssistantModelId = "anthropic/claude-opus-5.5"

export function isAssistantModelId(value: string | undefined | null): value is AssistantModelId {
    return Boolean(value) && (ASSISTANT_MODEL_IDS as readonly string[]).includes(value as string)
}
