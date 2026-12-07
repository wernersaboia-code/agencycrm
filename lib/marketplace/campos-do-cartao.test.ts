import { describe, expect, it } from "vitest"
import { CAMPOS_DO_CARTAO } from "./campos-do-cartao"

describe("CAMPOS_DO_CARTAO", () => {
    it("não traz coluna pesada nem coluna que só o admin pode ver", () => {
        const proibidas = [
            "introduction",
            "previewData",
            "metaTitle",
            "metaDescription",
            "companyCount",
            "companyCountManual",
            "studyPdfUrl",
            "studyPdfPreviousUrl",
        ]

        expect(Object.keys(CAMPOS_DO_CARTAO).filter((campo) => proibidas.includes(campo))).toEqual([])
    })
})
