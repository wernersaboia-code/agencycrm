import { beforeEach, describe, expect, it, vi } from "vitest"

const prismaMock = vi.hoisted(() => ({ rateLimit: { upsert: vi.fn() } }))
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }))

import { ASSISTANT_MESSAGE_LIMIT, ASSISTANT_WINDOW_MS, checkAssistantRateLimit } from "./rate-limit"

beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, "error").mockImplementation(() => {})
})

describe("checkAssistantRateLimit", () => {
    it("libera até o limite e conta por admin e janela", async () => {
        prismaMock.rateLimit.upsert.mockResolvedValue({ count: ASSISTANT_MESSAGE_LIMIT })
        const agora = 5 * ASSISTANT_WINDOW_MS + 1

        expect(await checkAssistantRateLimit("u1", agora)).toBe("allowed")
        expect(prismaMock.rateLimit.upsert).toHaveBeenCalledWith(
            expect.objectContaining({ where: { key: "ai-assistant:u1:5" } })
        )
    })

    it("recusa acima do limite", async () => {
        prismaMock.rateLimit.upsert.mockResolvedValue({ count: ASSISTANT_MESSAGE_LIMIT + 1 })
        expect(await checkAssistantRateLimit("u1")).toBe("limited")
    })

    it("falha fechado quando o banco falha", async () => {
        prismaMock.rateLimit.upsert.mockRejectedValue(new Error("banco fora"))
        expect(await checkAssistantRateLimit("u1")).toBe("unavailable")
    })
})
