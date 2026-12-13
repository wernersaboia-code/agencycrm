import type { LegalDocument } from "./types"

const privacyPt: LegalDocument = {
    title: "Política de Privacidade",
    lastUpdated: "2026-12-12",
    sections: [
        {
            id: "responsavel",
            heading: "1. Quem é o responsável",
            blocks: [
                { kind: "paragrafo", texto: "O Easy Prospect é operado por Werner Wild Saboia Carvalho Marinho, pessoa física, estabelecida em Fortaleza, Ceará, Brasil, responsável pelas decisões sobre o tratamento dos dados descritos nesta política." },
                { kind: "paragrafo", texto: "Para qualquer assunto relativo a dados pessoais, incluindo o exercício dos direitos descritos abaixo, escreva para contato@easyprospect.com.br." },
            ],
        },
        {
            id: "dados",
            heading: "2. Dados que tratamos",
            blocks: [
                { kind: "paragrafo", texto: "Tratamos as informações necessárias para operar o serviço:" },
                { kind: "lista", itens: [
                    "Dados de conta: nome, e-mail e avatar, fornecidos por você no cadastro e guardados no nosso próprio sistema de autenticação.",
                    "Origem do cadastro, se você informar: como conheceu o Easy Prospect, respondido de forma opcional no cadastro, e o identificador da campanha presente no link pelo qual chegou à página de cadastro. Nada disso é gravado no seu navegador.",
                    "Dados de compra: itens adquiridos, valor, moeda e histórico de download.",
                    "Dados de pagamento: identificadores da transação no provedor de pagamento. Não recebemos nem armazenamos números de cartão.",
                    "Dados de uso do site: páginas acessadas, país, tipo de dispositivo e navegador, contados de forma agregada e sem cookies. A medição não identifica quem visita.",
                    "Estudo gratuito: o e-mail informado no formulário, com o registro do seu consentimento, ou, quando o download é feito pela conta, o registro desse download.",
                    "Dados de contato profissional de terceiros: as empresas e pessoas de contato que compõem os estudos do catálogo. Ver a seção específica abaixo.",
                ] },
            ],
        },
        {
            id: "baseLegal",
            heading: "3. Base legal de cada tratamento",
            blocks: [
                { kind: "lista", itens: [
                    "Criar e manter a sua conta, processar a compra e entregar o estudo adquirido: execução do contrato entre nós.",
                    "Enviar mensagens sobre a sua compra, como confirmação e liberação do download: execução do contrato.",
                    "Guardar registros de venda pelos prazos exigidos: cumprimento de obrigação legal.",
                    "Medir o uso do site de forma agregada e registrar erros técnicos para corrigi-los: interesse legítimo em manter o site funcionando e entender como ele é usado.",
                    "Enviar o estudo gratuito pedido pelo formulário: consentimento, dado ao marcar a caixa do formulário. Quando o download é feito pela conta: execução do contrato.",
                    "Saber por quais canais as pessoas chegam até nós (origem do cadastro): interesse legítimo em avaliar quais canais de divulgação funcionam. A resposta sobre como nos conheceu é opcional.",
                ] },
            ],
        },
        {
            id: "uso",
            heading: "4. Como usamos os dados",
            blocks: [
                { kind: "lista", itens: [
                    "Operar o catálogo, o checkout e a entrega dos estudos adquiridos.",
                    "Dar acesso permanente às suas compras na área Minhas compras.",
                    "Enviar notificações transacionais relacionadas à sua conta e às suas compras.",
                ] },
                { kind: "paragrafo", texto: "Não vendemos dados pessoais de usuários e não usamos os seus dados de conta para treinar modelos." },
            ],
        },
        {
            id: "compartilhamento",
            heading: "5. Com quem compartilhamos",
            blocks: [
                { kind: "paragrafo", texto: "Utilizamos prestadores de serviço para operações específicas, cada um com acesso apenas ao necessário:" },
                { kind: "lista", itens: [
                    "Mercado Pago — processamento de pagamentos.",
                    "Stripe — processamento de pagamentos.",
                    "Hetzner — servidor na Finlândia (União Europeia) para hospedagem da aplicação, do banco de dados, da autenticação e dos arquivos, e para medição agregada de uso, feita por software instalado no próprio servidor, sem cookies.",
                    "Cloudflare — armazenamento das cópias de segurança, cifradas antes do envio, de modo que a Cloudflare não tem acesso ao conteúdo.",
                    "Zoho — caixa do endereço de contato e envio dos e-mails do site, como a confirmação de compra.",
                    "Sentry — registro de erros técnicos do site.",
                ] },
            ],
        },
        {
            id: "transferencias",
            heading: "6. Transferências internacionais",
            blocks: [
                { kind: "paragrafo", texto: "O banco de dados, a autenticação e os arquivos ficam no servidor da Hetzner na Finlândia, dentro da União Europeia. Os demais prestadores listados acima operam infraestrutura em vários países, incluindo Estados Unidos e União Europeia." },
                { kind: "paragrafo", texto: "Se você está na União Europeia, isso significa que parte dos seus dados pode ser tratada por esses prestadores fora do Espaço Econômico Europeu." },
            ],
        },
        {
            id: "listas",
            heading: "7. Dados de contato nos estudos do catálogo",
            blocks: [
                { kind: "paragrafo", texto: "Os estudos vendidos no catálogo reúnem dados de contato profissional de empresas: nome da empresa, país, setor, site, e-mails e telefones institucionais. Alguns estudos citam também o nome e o cargo de responsáveis, conforme constam de registros comerciais públicos — sem e-mail pessoal e sem telefone direto." },
                { kind: "paragrafo", texto: "Esses dados são obtidos de fontes públicas — sites institucionais, registros empresariais e outras informações de acesso público — e não são coletados junto à própria pessoa." },
                { kind: "paragrafo", texto: "Se você identificou dados seus em um dos nossos estudos e quer acessá-los, corrigi-los, se opor ao tratamento ou solicitar a remoção, escreva para contato@easyprospect.com.br. Solicitações desse tipo são atendidas." },
            ],
        },
        {
            id: "direitos",
            heading: "8. Seus direitos",
            blocks: [
                { kind: "paragrafo", texto: "Você pode solicitar, a qualquer momento:" },
                { kind: "lista", itens: [
                    "Acesso aos dados que tratamos sobre você.",
                    "Correção de dados incompletos ou desatualizados.",
                    "Exclusão dos seus dados, ressalvadas as obrigações legais de guarda.",
                    "Portabilidade dos dados que você nos forneceu.",
                    "Oposição a um tratamento e retirada do consentimento, quando for essa a base.",
                ] },
                { kind: "paragrafo", texto: "Basta escrever para contato@easyprospect.com.br. Você também tem o direito de apresentar reclamação a uma autoridade de proteção de dados — a ANPD, no Brasil, ou a autoridade de controle do seu país, na União Europeia." },
            ],
        },
        {
            id: "cookies",
            heading: "9. Cookies e medição",
            blocks: [
                { kind: "paragrafo", texto: "Usamos apenas cookies e armazenamento do navegador essenciais: para manter você conectado, lembrar o idioma e a moeda escolhidos e guardar o carrinho. Eles são necessários para o site funcionar e não dependem de consentimento." },
                { kind: "paragrafo", texto: "A medição de uso do site não usa cookies nem grava identificadores no seu navegador: as visitas são contadas de forma agregada, sem identificar quem visita. Por isso o site não exibe banner de consentimento." },
            ],
        },
        {
            id: "retencao",
            heading: "10. Por quanto tempo guardamos",
            blocks: [
                { kind: "paragrafo", texto: "Mantemos seus dados de conta enquanto ela existir. Após a exclusão da conta, os dados pessoais são removidos ou anonimizados em até 90 dias." },
                { kind: "paragrafo", texto: "Registros de compra são mantidos pelos prazos exigidos pela legislação fiscal, mesmo após a exclusão da conta." },
            ],
        },
        {
            id: "alteracoes",
            heading: "11. Alterações e contato",
            blocks: [
                { kind: "paragrafo", texto: "Esta política pode ser atualizada. A data no topo indica a última revisão, e alterações relevantes são anunciadas no site." },
                { kind: "paragrafo", texto: "Dúvidas sobre esta política: contato@easyprospect.com.br." },
            ],
        },
    ],
}

export default privacyPt
