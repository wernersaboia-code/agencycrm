import { handleAdminAssistantRequest } from "@/lib/ai/assistant/handler"

export async function POST(request: Request): Promise<Response> {
    return handleAdminAssistantRequest(request)
}
