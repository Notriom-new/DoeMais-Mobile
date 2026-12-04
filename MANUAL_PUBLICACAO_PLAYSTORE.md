# 📱 Manual Completo: Como Publicar o DoeMais Mobile na Google Play Store

Este manual reúne o passo a passo técnico e operacional para gerar o pacote de produção Android (`.aab`) do **DoeMais Mobile** usando **Expo Application Services (EAS)** e realizar a publicação oficial no **Google Play Console**.

---

## 📑 Sumário
1. [Pré-requisitos e Contas](#1-pré-requisitos-e-contas)
2. [Configuração do Aplicativo (`app.json` e `eas.json`)](#2-configuração-do-aplicativo)
3. [Instalação e Configuração do EAS CLI](#3-instalação-e-configuração-do-eas-cli)
4. [Geração do Pacote de Produção (`.aab`)](#4-geração-do-pacote-de-produção-aab)
5. [Criação do App no Google Play Console](#5-criação-do-app-no-google-play-console)
6. [Preenchimento das Declarações Obrigatórias](#6-preenchimento-das-declarações-obrigatórias)
7. [Ativos Gráficos (Screenshots e Banners)](#7-ativos-gráficos-screenshots-e-banners)
8. [Testes Internos e Publicação Oficial](#8-testes-internos-e-publicação-oficial)

---

## 1. Pré-requisitos e Contas

1. **Conta de Desenvolvedor no Google Play Console:**
   - Acesse [play.google.com/console](https://play.google.com/console).
   - Requer pagamento de taxa única de registro de **US$ 25**.
   - Conclua a verificação de identidade exigida pelo Google.

2. **Conta na Expo (Gratuita):**
   - Crie uma conta em [expo.dev](https://expo.dev) para compilar os pacotes na nuvem sem precisar do Android Studio instalado localmente.

---

## 2. Configuração do Aplicativo

O `app.json` do projeto **já está configurado** para publicação: `package` (`br.org.doemais.mobile`), `versionCode`, ícone adaptativo, permissões (câmera e biometria) e os plugins de foto e biometria. Não é preciso adicionar nada; antes de cada envio, só confira:

> ⚠️ **Atenção:**
> - O `package` é definitivo depois da primeira publicação — não mude.
> - A cada nova atualização enviada à Play Store, incremente o `android.versionCode` (1, 2, 3...) e atualize o `version` ("1.0.1", "1.1.0").
> - **Nível de API (target SDK):** a Play exige que apps novos e atualizações mirem uma versão recente do Android (consulte a regra vigente em *Play Console → Política → Requisitos de nível de API*). O Expo SDK 52, usado hoje, gera o app para a API 34; se a Play exigir 35 ou mais, atualize o Expo (`npx expo install expo@latest --fix`) ou defina `targetSdkVersion` com o plugin `expo-build-properties`. A Play recusa o envio se o nível estiver abaixo do exigido.

---

## 3. Instalação e Configuração do EAS CLI

O **EAS (Expo Application Services)** é a ferramenta oficial recomendada pela equipe do Expo para compilar e assinar binários nativos.

### Passo 1: Instale o EAS CLI globalmente
```bash
npm install -g eas-cli
```

### Passo 2: Faça login na conta Expo dona do projeto
```bash
eas login
```
O projeto já está vinculado ao EAS (`extra.eas.projectId` e `owner` no `app.json`) e o `eas.json` já existe na raiz do repositório, com os perfis `development`, `preview` (gera `.apk` para instalar direto no celular) e `production` (gera `.aab` para a loja). **Não rode `eas build:configure`** — ele só é necessário em projetos novos.

### Passo 3: Configure o servidor (Supabase) no EAS
O arquivo `.env` está no `.gitignore` e **não é enviado para o build na nuvem**. Sem as variáveis abaixo, o app publicado abre no **modo demonstração** (dados só no aparelho, contas de teste).

```bash
eas env:create --environment production --name EXPO_PUBLIC_SUPABASE_URL --value "https://SEU-PROJETO.supabase.co" --visibility plaintext
eas env:create --environment production --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value "SUA-ANON-KEY" --visibility plaintext
```
(Também dá para cadastrar em *expo.dev → projeto → Environment variables*.) A *anon key* é pública por design; a segurança vem das políticas RLS do banco. Confirme que as migrações de `supabase/migrations/` já foram aplicadas no projeto Supabase de produção.

Se o build não pegar as variáveis, acrescente `"environment": "production"` ao perfil `production` do `eas.json` (recurso das versões recentes do EAS CLI).

---

## 4. Geração do Pacote de Produção (`.aab`)

A Google Play Store exige o formato **Android App Bundle (`.aab`)** para novas publicações (e não mais o `.apk` comum).

### Execute a compilação:
```bash
npm run validate      # typecheck + testes: não gere build com teste quebrado
eas build --platform android --profile production
```
Para testar antes no celular, gere um `.apk` com `eas build -p android --profile preview` (também precisa das variáveis do passo 3, no ambiente `preview`).

### O que o EAS fará:
1. **Keystore (Chave Criptográfica):** Quando perguntado:
   `Generate a new Android Keystore?` -> Escolha **Yes**.  
   *A Expo guardará com segurança a chave de assinatura na sua conta.*
2. **Compilação na Nuvem:** O código será enviado para os servidores da Expo e compilado.
3. **Download:** Ao término (leva de 5 a 10 minutos), o terminal fornecerá um link direto para baixar o arquivo `doemais-mobile.aab`.

---

## 5. Criação do App no Google Play Console

1. No painel do [Google Play Console](https://play.google.com/console), clique em **Criar app**.
2. Preencha os detalhes básicos:
   - **Nome do app:** `DoeMais Mobile - Gestão de Doações`
   - **Idioma padrão:** Português (Brasil) - pt-BR
   - **App ou jogo:** App
   - **Gratuito ou pago:** Gratuito
3. Aceite os termos de conformidade e clique em **Criar app**.

---

## 6. Preenchimento das Declarações Obrigatórias

Na barra lateral, navegue até **Conteúdo do app** e complete os itens obrigatórios:

1. **Acesso a apps:**
   - Selecione *"Todas as funcionalidades ou algumas estão restritas"*.
   - Adicione instruções de login para a equipe de revisão do Google.
   - ⚠️ As contas `coordenador@esperancaviva.org` / `doemais2026` **só existem no modo demonstração**. O build de produção usa o Supabase (passo 3), então crie pelo app uma **conta real de revisão** numa ONG de teste (ex.: `revisao.play@...`, com senha própria) e informe esses dados aqui. Não reaproveite a conta de ninguém da equipe.
2. **Anúncios:** Selecione *"Não, meu app não contém anúncios"*.
3. **Classificação de conteúdo:** Responda ao questionário do IARC (classificação livre / aplicativo de utilidade social).
4. **Público-alvo:** Selecione maiores de 18 anos (voluntários e operadores de ONGs).
5. **Segurança dos dados (Data Safety)** — declare tudo o que o app guarda no servidor:
   - **Informações pessoais:** nome e e-mail de quem usa o app (conta e autenticação).
   - **Dados de terceiros:** nome do beneficiário de cada saída (pessoa, família ou instituição atendida) — finalidade: funcionalidade do app / auditoria do estoque.
   - **Fotos:** fotos dos itens doados, tiradas pela câmera ou escolhidas na galeria (opcionais).
   - **Dados da ONG:** CNPJ, razão social, telefone, e-mail e endereço informados no cadastro.
   - A biometria é verificada **pelo próprio Android** e não é coletada nem enviada.
   - Os dados trafegam criptografados (HTTPS) e não são compartilhados com terceiros. A consulta de CNPJ envia apenas o número do CNPJ à BrasilAPI.
6. **Política de Privacidade:**
   - É obrigatório fornecer uma URL pública contendo a política de privacidade (pode ser uma página no GitHub Pages ou Notion). Ela deve cobrir os itens acima — inclusive os dados de beneficiários (LGPD) — e explicar como pedir a exclusão.
7. **Exclusão de conta (obrigatório para apps com cadastro):**
   - A Play exige que o usuário consiga pedir a exclusão da conta **dentro do app** e também por um **link na web** informado no formulário de Segurança dos dados.
   - **No app:** Perfil → "Excluir minha conta" (pede a senha). Requer a migração `20261206000000_excluir_conta.sql` aplicada no Supabase de produção.
   - **Na web:** ainda falta publicar uma página (pode ficar junto da política de privacidade) explicando como excluir pelo app e como pedir a exclusão sem o app — por exemplo, por um e-mail de contato da equipe, que então exclui o usuário em *Supabase → Authentication → Users*. Informe a URL dessa página no formulário de Segurança dos dados.
   - O que é apagado: login, nome e e-mail. O histórico do estoque da ONG é mantido para auditoria, como "Conta excluída". Se a pessoa era a única da ONG, a ONG e o estoque também são apagados. Declare isso na página.

---

## 7. Ativos Gráficos (Screenshots e Banners)

Na aba **Presença na loja** -> **Ficha principal da loja**:

1. **Textos de Divulgação:**
   - **Descrição curta (até 80 caracteres):**  
     `Gestão ágil e transparente de estoque e doações para ONGs e projetos sociais.`
   - **Descrição completa (até 4000 caracteres):**  
     Apresente o DoeMais Mobile, destacando controle de validade FIFO, registro de entradas, baixas e auditoria comunitária.
2. **Ícone do App:**
   - Imagem PNG 32 bits, resolução de **512 x 512 px** (máx. 1 MB).
3. **Gráfico de Recursos (Banner Promocional):**
   - Imagem JPG ou PNG, resolução de **1024 x 500 px** (máx. 15 MB).
4. **Capturas de Tela (Screenshots):**
   - Mínimo de 2 capturas de tela para celulares (recomendado: 4 a 6 telas).
   - Use **capturas do app de verdade**, tiradas no celular ou no emulador com o build `preview` (a Play pede que as imagens representem o app real). Sugestão: Login, Inventário, Nova entrada, Saída e Ficha do item.
   - As imagens em `doemais_*/screen.png` são **protótipos do design** (antes da implementação) e diferem do app atual — servem só de referência visual, não como screenshots da loja.

---

## 8. Testes Internos e Publicação Oficial

Recomenda-se iniciar pela **Trilha de Teste Interno** antes de ir para Produção.

1. No menu lateral, acesse **Teste** -> **Teste interno**.
2. Clique em **Criar nova versão**.
3. Faça upload do arquivo `.aab` que você baixou do EAS.
4. Adicione as notas da versão (ex.: `Versão inicial do MVP DoeMais Mobile - Gestão de Estoque Social`).
5. Clique em **Salvar** e depois em **Revisar versão**.
6. Cadastre a lista de e-mails dos testadores (sua equipe do Projeto Integrador UNIVALI e professores avaliadores).
7. Copie o link do teste interno e abra no celular Android para instalar e testar o app real!

### Indo para Produção:
Após validar a versão de teste interno, clique em **Promover versão** para **Produção**, envie para a revisão do Google. Em geral, a aprovação ocorre entre 24h e 72h úteis.

---

## 💡 Dica Bônus: Envio Automático com `eas submit`
Depois de configurada a chave de API do Google Cloud, você pode enviar futuras atualizações com um único comando direto do terminal:

```bash
eas submit --platform android
```
Isso faz o upload automático do `.aab` para a sua ficha no Google Play Console sem necessidade de download e upload manual!
