import type { LegalDocument } from "./types"

const privacyIt: LegalDocument = {
    title: "Informativa sulla privacy",
    lastUpdated: "2026-12-12",
    sections: [
        {
            id: "responsavel",
            heading: "1. Chi è il titolare",
            blocks: [
                { kind: "paragrafo", texto: "Easy Prospect è gestito da Werner Wild Saboia Carvalho Marinho, persona fisica, con sede a Fortaleza, Ceará, Brasile, che decide sul trattamento dei dati descritti in questa informativa." },
                { kind: "paragrafo", texto: "Per qualsiasi questione relativa ai dati personali, compreso l'esercizio dei diritti descritti più avanti, scrivi a contato@easyprospect.com.br." },
            ],
        },
        {
            id: "dados",
            heading: "2. Dati che trattiamo",
            blocks: [
                { kind: "paragrafo", texto: "Trattiamo le informazioni necessarie per far funzionare il servizio:" },
                { kind: "lista", itens: [
                    "Dati dell'account: nome, e-mail e avatar, forniti da te in fase di registrazione e conservati nel nostro sistema di autenticazione.",
                    "Origine della registrazione, se la indichi: come hai conosciuto Easy Prospect, risposta facoltativa in fase di registrazione, e l'identificativo della campagna presente nel link con cui sei arrivato alla pagina di registrazione. Nulla di tutto ciò viene salvato nel tuo browser.",
                    "Dati di acquisto: articoli acquistati, importo, valuta e cronologia dei download.",
                    "Dati di pagamento: identificativi della transazione presso il fornitore di pagamento. Non riceviamo né conserviamo numeri di carta.",
                    "Dati di utilizzo del sito: pagine visitate, paese, tipo di dispositivo e browser, conteggiati in forma aggregata e senza cookie. La misurazione non identifica chi visita.",
                    "Studio gratuito: l'indirizzo e-mail indicato nel modulo, con la registrazione del tuo consenso, oppure, quando il download avviene dall'account, la registrazione di quel download.",
                    "Dati di contatto professionale di terzi: le aziende e le persone di contatto che compongono gli studi del catalogo. Vedi la sezione dedicata più avanti.",
                ] },
            ],
        },
        {
            id: "baseLegal",
            heading: "3. Base giuridica di ciascun trattamento",
            blocks: [
                { kind: "lista", itens: [
                    "Creare e mantenere il tuo account, gestire l'acquisto e consegnare lo studio acquistato: esecuzione del contratto tra noi.",
                    "Inviare messaggi relativi al tuo acquisto, come la conferma e l'abilitazione del download: esecuzione del contratto.",
                    "Conservare le registrazioni di vendita per i termini richiesti: adempimento di un obbligo legale.",
                    "Misurare l'uso del sito in forma aggregata e registrare gli errori tecnici per correggerli: legittimo interesse a mantenere il sito funzionante e a capire come viene usato.",
                    "Inviare lo studio gratuito richiesto tramite il modulo: consenso, dato spuntando la casella del modulo. Quando il download avviene dall'account: esecuzione del contratto.",
                    "Sapere da quali canali arrivano le persone (origine della registrazione): legittimo interesse a valutare quali canali di promozione funzionano. La risposta su come ci hai conosciuto è facoltativa.",
                ] },
            ],
        },
        {
            id: "uso",
            heading: "4. Come usiamo i dati",
            blocks: [
                { kind: "lista", itens: [
                    "Far funzionare il catalogo, il checkout e la consegna degli studi acquistati.",
                    "Dare accesso permanente ai tuoi acquisti nell'area I miei acquisti.",
                    "Inviare notifiche transazionali relative al tuo account e ai tuoi acquisti.",
                ] },
                { kind: "paragrafo", texto: "Non vendiamo dati personali degli utenti e non usiamo i dati del tuo account per addestrare modelli." },
            ],
        },
        {
            id: "compartilhamento",
            heading: "5. Con chi condividiamo",
            blocks: [
                { kind: "paragrafo", texto: "Ci avvaliamo di fornitori per operazioni specifiche, ciascuno con accesso solo a quanto necessario:" },
                { kind: "lista", itens: [
                    "Mercado Pago — elaborazione dei pagamenti.",
                    "Stripe — elaborazione dei pagamenti.",
                    "Hetzner — server in Finlandia (Unione europea) per l'hosting dell'applicazione, del database, dell'autenticazione e dei file, e per la misurazione aggregata dell'uso, svolta da un software installato sullo stesso server, senza cookie.",
                    "Cloudflare — archiviazione delle copie di backup, cifrate prima dell'invio, in modo che Cloudflare non abbia accesso al loro contenuto.",
                    "Zoho — casella dell'indirizzo di contatto e invio delle e-mail del sito, come la conferma d'acquisto.",
                    "Sentry — registrazione degli errori tecnici del sito.",
                ] },
            ],
        },
        {
            id: "transferencias",
            heading: "6. Trasferimenti internazionali",
            blocks: [
                { kind: "paragrafo", texto: "Il database, l'autenticazione e i file si trovano sul server di Hetzner in Finlandia, all'interno dell'Unione Europea. Gli altri fornitori elencati sopra gestiscono infrastrutture in vari paesi, tra cui Stati Uniti e Unione Europea." },
                { kind: "paragrafo", texto: "Se ti trovi nell'Unione Europea, questo significa che una parte dei tuoi dati può essere trattata da questi fornitori fuori dallo Spazio economico europeo." },
            ],
        },
        {
            id: "listas",
            heading: "7. Dati di contatto negli studi del catalogo",
            blocks: [
                { kind: "paragrafo", texto: "Gli studi venduti nel catalogo raccolgono dati di contatto professionale di aziende: ragione sociale, paese, settore, sito web, e-mail e numeri di telefono istituzionali. Alcuni studi citano anche il nome e il ruolo dei responsabili, così come risultano dai registri delle imprese pubblici — senza e-mail personale e senza numero diretto." },
                { kind: "paragrafo", texto: "Questi dati provengono da fonti pubbliche — siti istituzionali, registri delle imprese e altre informazioni di pubblico accesso — e non sono raccolti presso la persona stessa." },
                { kind: "paragrafo", texto: "Se hai trovato dati che ti riguardano in uno dei nostri studi e vuoi accedervi, farli rettificare, opporti al trattamento o chiederne la cancellazione, scrivi a contato@easyprospect.com.br. Le richieste di questo tipo vengono evase." },
            ],
        },
        {
            id: "direitos",
            heading: "8. I tuoi diritti",
            blocks: [
                { kind: "paragrafo", texto: "Puoi chiedere in qualsiasi momento:" },
                { kind: "lista", itens: [
                    "Accesso ai dati che trattiamo su di te.",
                    "Rettifica di dati incompleti o non aggiornati.",
                    "Cancellazione dei tuoi dati, fatti salvi gli obblighi legali di conservazione.",
                    "Portabilità dei dati che ci hai fornito.",
                    "Opposizione a un trattamento e revoca del consenso, quando è questa la base.",
                ] },
                { kind: "paragrafo", texto: "Basta scrivere a contato@easyprospect.com.br. Hai inoltre il diritto di proporre reclamo a un'autorità di protezione dei dati — l'ANPD, in Brasile, o l'autorità di controllo del tuo paese, nell'Unione Europea." },
            ],
        },
        {
            id: "cookies",
            heading: "9. Cookie e misurazione",
            blocks: [
                { kind: "paragrafo", texto: "Usiamo solo cookie e memoria del browser essenziali: per mantenerti connesso, ricordare la lingua e la valuta scelte e conservare il carrello. Sono necessari al funzionamento del sito e non dipendono dal consenso." },
                { kind: "paragrafo", texto: "La misurazione dell'uso del sito non usa cookie né salva identificatori nel tuo browser: le visite vengono contate in forma aggregata, senza identificare chi visita. Per questo il sito non mostra un banner di consenso." },
            ],
        },
        {
            id: "retencao",
            heading: "10. Per quanto tempo conserviamo i dati",
            blocks: [
                { kind: "paragrafo", texto: "Conserviamo i dati del tuo account finché esiste. Dopo l'eliminazione dell'account, i dati personali vengono rimossi o anonimizzati entro 90 giorni." },
                { kind: "paragrafo", texto: "Le registrazioni di acquisto sono conservate per i termini richiesti dalla normativa fiscale, anche dopo l'eliminazione dell'account." },
            ],
        },
        {
            id: "alteracoes",
            heading: "11. Modifiche e contatti",
            blocks: [
                { kind: "paragrafo", texto: "Questa informativa può essere aggiornata. La data in alto indica l'ultima revisione e le modifiche rilevanti sono annunciate sul sito." },
                { kind: "paragrafo", texto: "Domande su questa informativa: contato@easyprospect.com.br." },
            ],
        },
    ],
}

export default privacyIt
