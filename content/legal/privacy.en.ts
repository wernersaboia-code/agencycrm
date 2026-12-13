import type { LegalDocument } from "./types"

const privacyEn: LegalDocument = {
    title: "Privacy Policy",
    lastUpdated: "2026-12-12",
    sections: [
        {
            id: "responsavel",
            heading: "1. Who is responsible",
            blocks: [
                { kind: "paragrafo", texto: "Easy Prospect is operated by Werner Wild Saboia Carvalho Marinho, an individual based in Fortaleza, Ceará, Brazil, who decides on the processing of the data described in this policy." },
                { kind: "paragrafo", texto: "For any matter concerning personal data, including exercising the rights described below, write to contato@easyprospect.com.br." },
            ],
        },
        {
            id: "dados",
            heading: "2. Data we process",
            blocks: [
                { kind: "paragrafo", texto: "We process the information needed to operate the service:" },
                { kind: "lista", itens: [
                    "Account data: name, email and avatar, provided by you at sign-up and stored in our own authentication system.",
                    "Sign-up origin, if you provide it: how you heard about Easy Prospect, answered optionally at sign-up, and the campaign identifier in the link that brought you to the sign-up page. None of this is stored in your browser.",
                    "Purchase data: items bought, amount, currency and download history.",
                    "Payment data: transaction identifiers at the payment provider. We neither receive nor store card numbers.",
                    "Site usage data: pages visited, country, device type and browser, counted in aggregate and without cookies. The measurement does not identify who visits.",
                    "Free study: the email address entered in the form, with a record of your consent, or, when the download is made from your account, a record of that download.",
                    "Third-party professional contact data: the companies and contact people that make up the catalogue studies. See the dedicated section below.",
                ] },
            ],
        },
        {
            id: "baseLegal",
            heading: "3. Legal basis for each processing activity",
            blocks: [
                { kind: "lista", itens: [
                    "Creating and maintaining your account, processing the purchase and delivering the study bought: performance of the contract between us.",
                    "Sending messages about your purchase, such as confirmation and download release: performance of the contract.",
                    "Keeping sales records for the periods required: compliance with a legal obligation.",
                    "Measuring site usage in aggregate and logging technical errors to fix them: legitimate interest in keeping the site working and understanding how it is used.",
                    "Sending the free study requested through the form: consent, given by ticking the box in the form. When the download is made from your account: performance of the contract.",
                    "Knowing which channels bring people to us (sign-up origin): legitimate interest in assessing which promotion channels work. The answer on how you heard about us is optional.",
                ] },
            ],
        },
        {
            id: "uso",
            heading: "4. How we use the data",
            blocks: [
                { kind: "lista", itens: [
                    "Operating the catalogue, the checkout and the delivery of the studies bought.",
                    "Giving permanent access to your purchases in the My purchases area.",
                    "Sending transactional notifications related to your account and your purchases.",
                ] },
                { kind: "paragrafo", texto: "We do not sell users' personal data and we do not use your account data to train models." },
            ],
        },
        {
            id: "compartilhamento",
            heading: "5. Who we share data with",
            blocks: [
                { kind: "paragrafo", texto: "We use service providers for specific operations, each with access only to what is necessary:" },
                { kind: "lista", itens: [
                    "Mercado Pago — payment processing.",
                    "Stripe — payment processing.",
                    "Hetzner — server in Finland (European Union) for hosting the application, database, authentication and files, and for aggregate usage measurement, run by software installed on that server, without cookies.",
                    "Cloudflare — storage of backup copies, encrypted before upload, so Cloudflare has no access to their content.",
                    "Zoho — mailbox for the contact address and sending of the site's emails, such as the purchase confirmation.",
                    "Sentry — logging of technical errors on the site.",
                ] },
            ],
        },
        {
            id: "transferencias",
            heading: "6. International transfers",
            blocks: [
                { kind: "paragrafo", texto: "The database, authentication and files are on Hetzner's server in Finland, within the European Union. The other providers listed above run infrastructure in several countries, including the United States and the European Union." },
                { kind: "paragrafo", texto: "If you are in the European Union, this means some of your data may be processed by those providers outside the European Economic Area." },
            ],
        },
        {
            id: "listas",
            heading: "7. Contact data in the catalogue studies",
            blocks: [
                { kind: "paragrafo", texto: "The studies sold in the catalogue bring together professional contact data of companies: company name, country, sector, website, institutional emails and phone numbers. Some studies also name the person in charge and their job title, as recorded in public business registers — with no personal email address and no direct phone line." },
                { kind: "paragrafo", texto: "This data is obtained from public sources — company websites, business registers and other publicly accessible information — and is not collected from the person themselves." },
                { kind: "paragrafo", texto: "If you have found data about yourself in one of our studies and want to access it, correct it, object to the processing or request its removal, write to contato@easyprospect.com.br. Requests of this kind are acted on." },
            ],
        },
        {
            id: "direitos",
            heading: "8. Your rights",
            blocks: [
                { kind: "paragrafo", texto: "You can request at any time:" },
                { kind: "lista", itens: [
                    "Access to the data we process about you.",
                    "Rectification of incomplete or outdated data.",
                    "Erasure of your data, subject to legal retention obligations.",
                    "Portability of the data you provided to us.",
                    "Objection to a processing activity and withdrawal of consent, where consent is the basis.",
                ] },
                { kind: "paragrafo", texto: "Just write to contato@easyprospect.com.br. You also have the right to lodge a complaint with a data protection authority — the ANPD, in Brazil, or the supervisory authority of your country, in the European Union." },
            ],
        },
        {
            id: "cookies",
            heading: "9. Cookies and measurement",
            blocks: [
                { kind: "paragrafo", texto: "We only use essential cookies and browser storage: to keep you signed in, remember the language and currency you chose and keep your cart. They are needed for the site to work and do not depend on consent." },
                { kind: "paragrafo", texto: "Site usage measurement does not use cookies or store identifiers in your browser: visits are counted in aggregate, without identifying who visits. That is why the site does not show a consent banner." },
            ],
        },
        {
            id: "retencao",
            heading: "10. How long we keep the data",
            blocks: [
                { kind: "paragrafo", texto: "We keep your account data for as long as the account exists. After the account is deleted, personal data is removed or anonymised within 90 days." },
                { kind: "paragrafo", texto: "Purchase records are kept for the periods required by tax law, even after the account is deleted." },
            ],
        },
        {
            id: "alteracoes",
            heading: "11. Changes and contact",
            blocks: [
                { kind: "paragrafo", texto: "This policy may be updated. The date at the top indicates the latest revision, and material changes are announced on the site." },
                { kind: "paragrafo", texto: "Questions about this policy: contato@easyprospect.com.br." },
            ],
        },
    ],
}

export default privacyEn
