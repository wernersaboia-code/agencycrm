import type { LegalDocument } from "./types"

const privacyDe: LegalDocument = {
    title: "Datenschutzerklärung",
    lastUpdated: "2026-12-12",
    sections: [
        {
            id: "responsavel",
            heading: "1. Wer ist verantwortlich",
            blocks: [
                { kind: "paragrafo", texto: "Easy Prospect wird von Werner Wild Saboia Carvalho Marinho als natürlicher Person mit Sitz in Fortaleza, Ceará, Brasilien betrieben, der über die Verarbeitung der in dieser Erklärung beschriebenen Daten entscheidet." },
                { kind: "paragrafo", texto: "Für alle Fragen zu personenbezogenen Daten, einschließlich der Ausübung der unten beschriebenen Rechte, schreiben Sie an contato@easyprospect.com.br." },
            ],
        },
        {
            id: "dados",
            heading: "2. Daten, die wir verarbeiten",
            blocks: [
                { kind: "paragrafo", texto: "Wir verarbeiten die Informationen, die für den Betrieb des Dienstes erforderlich sind:" },
                { kind: "lista", itens: [
                    "Kontodaten: Name, E-Mail-Adresse und Avatar, die Sie bei der Registrierung angeben und die in unserem eigenen Authentifizierungssystem gespeichert werden.",
                    "Herkunft der Registrierung, sofern Sie sie angeben: wie Sie auf Easy Prospect aufmerksam geworden sind, freiwillig bei der Registrierung beantwortet, sowie die Kampagnenkennung im Link, über den Sie auf die Registrierungsseite gelangt sind. Nichts davon wird in Ihrem Browser gespeichert.",
                    "Kaufdaten: erworbene Artikel, Betrag, Währung und Download-Verlauf.",
                    "Zahlungsdaten: Transaktionskennungen beim Zahlungsdienstleister. Wir erhalten und speichern keine Kartennummern.",
                    "Nutzungsdaten der Website: aufgerufene Seiten, Land, Gerätetyp und Browser, aggregiert und ohne Cookies gezählt. Die Messung identifiziert die Besucher nicht.",
                    "Kostenlose Studie: die im Formular angegebene E-Mail-Adresse mit dem Nachweis Ihrer Einwilligung oder, wenn der Download über Ihr Konto erfolgt, der Nachweis dieses Downloads.",
                    "Berufliche Kontaktdaten Dritter: die Unternehmen und Ansprechpersonen, aus denen die Studien des Katalogs bestehen. Siehe den eigenen Abschnitt weiter unten.",
                ] },
            ],
        },
        {
            id: "baseLegal",
            heading: "3. Rechtsgrundlage der einzelnen Verarbeitungen",
            blocks: [
                { kind: "lista", itens: [
                    "Ihr Konto anlegen und führen, den Kauf abwickeln und die erworbene Studie bereitstellen: Erfüllung des Vertrags zwischen uns.",
                    "Nachrichten zu Ihrem Kauf senden, etwa Bestätigung und Freigabe des Downloads: Erfüllung des Vertrags.",
                    "Verkaufsunterlagen für die vorgeschriebenen Fristen aufbewahren: Erfüllung einer rechtlichen Verpflichtung.",
                    "Die Nutzung der Website aggregiert messen und technische Fehler protokollieren, um sie zu beheben: berechtigtes Interesse daran, die Website funktionsfähig zu halten und zu verstehen, wie sie genutzt wird.",
                    "Die über das Formular angeforderte kostenlose Studie zusenden: Einwilligung, die Sie durch Ankreuzen des Kästchens im Formular erteilen. Wenn der Download über Ihr Konto erfolgt: Vertragserfüllung.",
                    "Erfahren, über welche Kanäle Menschen zu uns finden (Herkunft der Registrierung): berechtigtes Interesse an der Bewertung, welche Werbekanäle funktionieren. Die Angabe, wie Sie auf uns aufmerksam geworden sind, ist freiwillig.",
                ] },
            ],
        },
        {
            id: "uso",
            heading: "4. Wie wir die Daten verwenden",
            blocks: [
                { kind: "lista", itens: [
                    "Den Katalog, den Checkout und die Bereitstellung der erworbenen Studien betreiben.",
                    "Dauerhaften Zugang zu Ihren Käufen im Bereich Meine Käufe geben.",
                    "Transaktionsbenachrichtigungen zu Ihrem Konto und zu Ihren Käufen versenden.",
                ] },
                { kind: "paragrafo", texto: "Wir verkaufen keine personenbezogenen Daten von Nutzern und verwenden Ihre Kontodaten nicht zum Training von Modellen." },
            ],
        },
        {
            id: "compartilhamento",
            heading: "5. Mit wem wir Daten teilen",
            blocks: [
                { kind: "paragrafo", texto: "Wir setzen Dienstleister für einzelne Aufgaben ein, jeder mit Zugang nur zu dem, was dafür nötig ist:" },
                { kind: "lista", itens: [
                    "Mercado Pago — Zahlungsabwicklung.",
                    "Stripe — Zahlungsabwicklung.",
                    "Hetzner — Server in Finnland (Europäische Union) für das Hosting der Anwendung, der Datenbank, der Authentifizierung und der Dateien sowie für die aggregierte Nutzungsmessung mit einer auf diesem Server installierten Software, ohne Cookies.",
                    "Cloudflare — Speicherung der Sicherungskopien, die vor der Übertragung verschlüsselt werden, sodass Cloudflare keinen Zugriff auf den Inhalt hat.",
                    "Zoho — Postfach der Kontaktadresse und Versand der E-Mails der Website, etwa der Kaufbestätigung.",
                    "Sentry — Protokollierung technischer Fehler der Website.",
                ] },
            ],
        },
        {
            id: "transferencias",
            heading: "6. Internationale Übermittlungen",
            blocks: [
                { kind: "paragrafo", texto: "Datenbank, Authentifizierung und Dateien liegen auf dem Server von Hetzner in Finnland, innerhalb der Europäischen Union. Die übrigen oben genannten Dienstleister betreiben Infrastruktur in mehreren Ländern, darunter die Vereinigten Staaten und die Europäische Union." },
                { kind: "paragrafo", texto: "Wenn Sie sich in der Europäischen Union befinden, bedeutet das, dass ein Teil Ihrer Daten von diesen Dienstleistern außerhalb des Europäischen Wirtschaftsraums verarbeitet werden kann." },
            ],
        },
        {
            id: "listas",
            heading: "7. Kontaktdaten in den Studien des Katalogs",
            blocks: [
                { kind: "paragrafo", texto: "Die im Katalog verkauften Studien enthalten berufliche Kontaktdaten von Unternehmen: Firmenname, Land, Branche, Website, institutionelle E-Mail-Adressen und Telefonnummern. Einige Studien nennen außerdem Name und Funktion verantwortlicher Personen, wie sie in öffentlichen Handelsregistern stehen — ohne persönliche E-Mail-Adresse und ohne Durchwahl." },
                { kind: "paragrafo", texto: "Diese Daten stammen aus öffentlichen Quellen — Unternehmenswebsites, Handelsregistern und anderen öffentlich zugänglichen Informationen — und werden nicht bei der betroffenen Person selbst erhoben." },
                { kind: "paragrafo", texto: "Wenn Sie Daten zu Ihrer Person in einer unserer Studien gefunden haben und darauf zugreifen, sie berichtigen, der Verarbeitung widersprechen oder ihre Löschung verlangen möchten, schreiben Sie an contato@easyprospect.com.br. Solche Anfragen werden bearbeitet." },
            ],
        },
        {
            id: "direitos",
            heading: "8. Ihre Rechte",
            blocks: [
                { kind: "paragrafo", texto: "Sie können jederzeit verlangen:" },
                { kind: "lista", itens: [
                    "Auskunft über die Daten, die wir über Sie verarbeiten.",
                    "Berichtigung unvollständiger oder veralteter Daten.",
                    "Löschung Ihrer Daten, vorbehaltlich gesetzlicher Aufbewahrungspflichten.",
                    "Datenübertragbarkeit der Daten, die Sie uns bereitgestellt haben.",
                    "Widerspruch gegen eine Verarbeitung und Widerruf der Einwilligung, wenn diese die Grundlage ist.",
                ] },
                { kind: "paragrafo", texto: "Schreiben Sie dafür einfach an contato@easyprospect.com.br. Sie haben außerdem das Recht, Beschwerde bei einer Datenschutzbehörde einzulegen — bei der ANPD in Brasilien oder bei der Aufsichtsbehörde Ihres Landes in der Europäischen Union." },
            ],
        },
        {
            id: "cookies",
            heading: "9. Cookies und Messung",
            blocks: [
                { kind: "paragrafo", texto: "Wir verwenden ausschließlich unbedingt erforderliche Cookies und Browserspeicher: um Sie angemeldet zu halten, die gewählte Sprache und Währung zu speichern und Ihren Warenkorb zu bewahren. Sie sind für den Betrieb der Website notwendig und setzen keine Einwilligung voraus." },
                { kind: "paragrafo", texto: "Die Nutzungsmessung der Website verwendet keine Cookies und speichert keine Kennungen in Ihrem Browser: Besuche werden aggregiert gezählt, ohne die Besucher zu identifizieren. Deshalb zeigt die Website kein Einwilligungsbanner." },
            ],
        },
        {
            id: "retencao",
            heading: "10. Wie lange wir die Daten aufbewahren",
            blocks: [
                { kind: "paragrafo", texto: "Wir bewahren Ihre Kontodaten auf, solange das Konto besteht. Nach der Löschung des Kontos werden die personenbezogenen Daten innerhalb von 90 Tagen entfernt oder anonymisiert." },
                { kind: "paragrafo", texto: "Kaufunterlagen werden für die steuerrechtlich vorgeschriebenen Fristen aufbewahrt, auch nach der Löschung des Kontos." },
            ],
        },
        {
            id: "alteracoes",
            heading: "11. Änderungen und Kontakt",
            blocks: [
                { kind: "paragrafo", texto: "Diese Erklärung kann aktualisiert werden. Das Datum am Anfang gibt die letzte Überarbeitung an, und wesentliche Änderungen werden auf der Website angekündigt." },
                { kind: "paragrafo", texto: "Fragen zu dieser Erklärung: contato@easyprospect.com.br." },
            ],
        },
    ],
}

export default privacyDe
