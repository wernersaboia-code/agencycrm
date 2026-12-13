import type { LegalDocument } from "./types"

const privacyFr: LegalDocument = {
    title: "Politique de confidentialité",
    lastUpdated: "2026-12-12",
    sections: [
        {
            id: "responsavel",
            heading: "1. Qui est le responsable",
            blocks: [
                { kind: "paragrafo", texto: "Easy Prospect est exploité par Werner Wild Saboia Carvalho Marinho, personne physique établie à Fortaleza, Ceará, Brésil, responsable des décisions relatives au traitement des données décrites dans la présente politique." },
                { kind: "paragrafo", texto: "Pour toute question relative aux données personnelles, y compris l'exercice des droits décrits ci-dessous, écrivez à contato@easyprospect.com.br." },
            ],
        },
        {
            id: "dados",
            heading: "2. Données que nous traitons",
            blocks: [
                { kind: "paragrafo", texto: "Nous traitons les informations nécessaires au fonctionnement du service :" },
                { kind: "lista", itens: [
                    "Données de compte : nom, adresse e-mail et avatar, fournis par vous lors de l'inscription et conservés dans notre propre système d'authentification.",
                    "Origine de l'inscription, si vous l'indiquez : comment vous avez connu Easy Prospect, réponse facultative lors de l'inscription, et l'identifiant de campagne présent dans le lien qui vous a mené à la page d'inscription. Rien de tout cela n'est enregistré dans votre navigateur.",
                    "Données d'achat : articles acquis, montant, devise et historique de téléchargement.",
                    "Données de paiement : identifiants de la transaction chez le prestataire de paiement. Nous ne recevons ni ne conservons de numéros de carte.",
                    "Données d'utilisation du site : pages consultées, pays, type d'appareil et navigateur, comptabilisés de manière agrégée et sans cookies. La mesure n'identifie pas les visiteurs.",
                    "Étude gratuite : l'adresse e-mail indiquée dans le formulaire, avec la preuve de votre consentement, ou, lorsque le téléchargement se fait depuis votre compte, l'enregistrement de ce téléchargement.",
                    "Données de contact professionnel de tiers : les entreprises et les personnes de contact qui composent les études du catalogue. Voir la section dédiée ci-dessous.",
                ] },
            ],
        },
        {
            id: "baseLegal",
            heading: "3. Base légale de chaque traitement",
            blocks: [
                { kind: "lista", itens: [
                    "Créer et maintenir votre compte, traiter l'achat et livrer l'étude acquise : exécution du contrat qui nous lie.",
                    "Envoyer des messages relatifs à votre achat, comme la confirmation et la mise à disposition du téléchargement : exécution du contrat.",
                    "Conserver les registres de vente pendant les durées exigées : respect d'une obligation légale.",
                    "Mesurer l'utilisation du site de manière agrégée et enregistrer les erreurs techniques pour les corriger : intérêt légitime à maintenir le site en fonctionnement et à comprendre comment il est utilisé.",
                    "Envoyer l'étude gratuite demandée via le formulaire : consentement, donné en cochant la case du formulaire. Lorsque le téléchargement se fait depuis votre compte : exécution du contrat.",
                    "Savoir par quels canaux les personnes arrivent jusqu'à nous (origine de l'inscription) : intérêt légitime à évaluer quels canaux de promotion fonctionnent. La réponse sur la manière dont vous nous avez connus est facultative.",
                ] },
            ],
        },
        {
            id: "uso",
            heading: "4. Comment nous utilisons les données",
            blocks: [
                { kind: "lista", itens: [
                    "Faire fonctionner le catalogue, le paiement et la livraison des études acquises.",
                    "Donner un accès permanent à vos achats dans l'espace Mes achats.",
                    "Envoyer les notifications transactionnelles liées à votre compte et à vos achats.",
                ] },
                { kind: "paragrafo", texto: "Nous ne vendons pas de données personnelles d'utilisateurs et nous n'utilisons pas vos données de compte pour entraîner des modèles." },
            ],
        },
        {
            id: "compartilhamento",
            heading: "5. Avec qui nous partageons",
            blocks: [
                { kind: "paragrafo", texto: "Nous faisons appel à des prestataires pour des opérations précises, chacun n'ayant accès qu'à ce qui est nécessaire :" },
                { kind: "lista", itens: [
                    "Mercado Pago — traitement des paiements.",
                    "Stripe — traitement des paiements.",
                    "Hetzner — serveur en Finlande (Union européenne) pour l'hébergement de l'application, de la base de données, de l'authentification et des fichiers, et pour la mesure agrégée de l'utilisation, assurée par un logiciel installé sur ce serveur, sans cookies.",
                    "Cloudflare — stockage des copies de sauvegarde, chiffrées avant l'envoi, de sorte que Cloudflare n'a pas accès à leur contenu.",
                    "Zoho — boîte de l'adresse de contact et envoi des e-mails du site, comme la confirmation d'achat.",
                    "Sentry — enregistrement des erreurs techniques du site.",
                ] },
            ],
        },
        {
            id: "transferencias",
            heading: "6. Transferts internationaux",
            blocks: [
                { kind: "paragrafo", texto: "La base de données, l'authentification et les fichiers se trouvent sur le serveur de Hetzner en Finlande, au sein de l'Union européenne. Les autres prestataires listés ci-dessus exploitent une infrastructure dans plusieurs pays, dont les États-Unis et l'Union européenne." },
                { kind: "paragrafo", texto: "Si vous vous trouvez dans l'Union européenne, cela signifie qu'une partie de vos données peut être traitée par ces prestataires en dehors de l'Espace économique européen." },
            ],
        },
        {
            id: "listas",
            heading: "7. Données de contact dans les études du catalogue",
            blocks: [
                { kind: "paragrafo", texto: "Les études vendues dans le catalogue rassemblent des données de contact professionnel d'entreprises : raison sociale, pays, secteur, site web, adresses e-mail et numéros de téléphone institutionnels. Certaines études mentionnent aussi le nom et la fonction de responsables, tels qu'ils figurent dans les registres d'entreprises publics — sans adresse e-mail personnelle ni ligne directe." },
                { kind: "paragrafo", texto: "Ces données proviennent de sources publiques — sites institutionnels, registres d'entreprises et autres informations accessibles au public — et ne sont pas collectées auprès de la personne elle-même." },
                { kind: "paragrafo", texto: "Si vous avez repéré des données vous concernant dans l'une de nos études et souhaitez y accéder, les faire rectifier, vous opposer au traitement ou en demander l'effacement, écrivez à contato@easyprospect.com.br. Les demandes de ce type sont traitées." },
            ],
        },
        {
            id: "direitos",
            heading: "8. Vos droits",
            blocks: [
                { kind: "paragrafo", texto: "Vous pouvez demander à tout moment :" },
                { kind: "lista", itens: [
                    "L'accès aux données que nous traitons à votre sujet.",
                    "La rectification de données incomplètes ou obsolètes.",
                    "L'effacement de vos données, sous réserve des obligations légales de conservation.",
                    "La portabilité des données que vous nous avez fournies.",
                    "L'opposition à un traitement et le retrait du consentement, lorsque celui-ci en est la base.",
                ] },
                { kind: "paragrafo", texto: "Il suffit d'écrire à contato@easyprospect.com.br. Vous avez également le droit d'introduire une réclamation auprès d'une autorité de protection des données — l'ANPD, au Brésil, ou l'autorité de contrôle de votre pays, dans l'Union européenne." },
            ],
        },
        {
            id: "cookies",
            heading: "9. Cookies et mesure",
            blocks: [
                { kind: "paragrafo", texto: "Nous utilisons uniquement des cookies et un stockage du navigateur essentiels : pour vous garder connecté, mémoriser la langue et la devise choisies et conserver votre panier. Ils sont nécessaires au fonctionnement du site et ne dépendent pas du consentement." },
                { kind: "paragrafo", texto: "La mesure d'audience du site n'utilise pas de cookies et n'enregistre aucun identifiant dans votre navigateur : les visites sont comptées de manière agrégée, sans identifier les visiteurs. C'est pourquoi le site n'affiche pas de bannière de consentement." },
            ],
        },
        {
            id: "retencao",
            heading: "10. Combien de temps nous conservons les données",
            blocks: [
                { kind: "paragrafo", texto: "Nous conservons vos données de compte tant que celui-ci existe. Après la suppression du compte, les données personnelles sont effacées ou anonymisées sous 90 jours." },
                { kind: "paragrafo", texto: "Les registres d'achat sont conservés pendant les durées exigées par la législation fiscale, même après la suppression du compte." },
            ],
        },
        {
            id: "alteracoes",
            heading: "11. Modifications et contact",
            blocks: [
                { kind: "paragrafo", texto: "La présente politique peut être mise à jour. La date indiquée en haut correspond à la dernière révision, et les modifications importantes sont annoncées sur le site." },
                { kind: "paragrafo", texto: "Questions sur cette politique : contato@easyprospect.com.br." },
            ],
        },
    ],
}

export default privacyFr
