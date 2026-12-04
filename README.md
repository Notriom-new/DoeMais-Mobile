# DoeMais Mobile — Sistema de Gestão de Estoque Social
**Projeto Integrador 8 — UNIVALI (Itajaí/SC)**  
*Metodologia TDD (Test-Driven Development) com React Native, Expo, TypeScript, Jest e React Native Testing Library.*

---

## 📋 Sobre o Projeto

O **DoeMais Mobile** é uma aplicação voltada para a gestão ágil, transparente e humanizada do estoque de doações em ONGs comunitárias e pontos de triagem de Itajaí e região. O sistema foi desenvolvido a partir dos protótipos de alta fidelidade do design system *DoeMais*, implementando regras de negócio rigorosas através do ciclo TDD (Red -> Green -> Refactor).

---

## 🛠️ Stack Tecnológica

- **Framework Mobile:** React Native com Expo (TypeScript)
- **Framework de Testes:** Jest + React Native Testing Library (`@testing-library/react-native`)
- **Gerenciamento de Estado:** Context API (`AuthContext`, `InventoryContext`, `FeedbackContext`) + Hooks Nativos
- **Backend (opcional):** Supabase — Auth, Postgres com RLS, funções SQL e Realtime; sem ele o app roda offline
- **Design System & Estilização:** StyleSheet nativo seguindo os tokens de `DESIGN.md` (Paleta Emerald `#10B981` e Slate `#0F172A`)
- **Ícones:** Expo Vector Icons (`MaterialCommunityIcons`)

---

## 🧪 Metodologia TDD & Regras de Negócio

Cada módulo e regra foi desenvolvido estritamente seguindo o ciclo:
1. **RED:** Escrita do teste unitário (`*.test.ts` / `*.test.tsx`) descrevendo o comportamento esperado e validação da falha.
2. **GREEN:** Implementação do código necessário para o teste passar.
3. **REFACTOR:** Aprimoramento da tipagem TypeScript e limpeza de código.

### 1. Gestão de Estoque (`src/domain/inventory.ts`)
- **`calculateBalance(currentStock, quantity, type: 'ENTRY' | 'EXIT')`:**
  - ✅ Incrementa saldo em caso de `ENTRY`.
  - ✅ Decrementa saldo em caso de `EXIT`.
  - ✅ Impede saldo negativo: Lança exceção caso a quantidade de `EXIT` exceda o saldo atual disponível.
  - ✅ Valida que a quantidade movimentada seja estritamente maior que zero.
- **`checkExpirationAlert(expirationDate, referenceDate)`:**
  - ✅ Sinaliza alerta crítico caso o item esteja vencido ou vá vencer nos próximos 7 dias.
  - ✅ Retorna status `NORMAL` para itens com mais de 7 dias de validade ou não perecíveis.

### 2. Autenticação (`src/domain/auth.ts` & `src/screens/LoginScreen.tsx`)
- ✅ Validação de campos obrigatórios (E-mail e Senha).
- ✅ Validação de formato de e-mail e tamanho mínimo de senha.
- ✅ Autenticação com credenciais válidas e a mesma mensagem de erro para e-mail inexistente e senha errada.
- ✅ Senhas guardadas com hash SHA-256 + salt por usuário (`expo-crypto`), nunca em texto puro.
- ✅ Cadastro de voluntários persistido no aparelho; senha mínima de 6 caracteres no cadastro.
- ✅ "Lembrar nesta unidade" mantém a sessão entre aberturas do app; desmarcado, a sessão acaba ao fechar.
- ✅ **Biometria opcional**: depois do login (com "lembrar" ligado) o app pergunta se quer entrar com digital/rosto; a escolha pode ser mudada no Perfil. Ativada, o app pede a biometria ao abrir e ao voltar depois de **5 minutos** em segundo plano (`UnlockScreen`, com "Usar outra conta").
- ✅ Após 5 tentativas erradas o login fica bloqueado por 30 s.
- ✅ Sair da conta apaga do aparelho a cópia offline do estoque (que tem nomes de beneficiários).
- ✅ **Excluir minha conta** (Perfil), pedindo a senha: apaga login e perfil; as movimentações continuam no histórico da ONG como "Conta excluída". Se era a última pessoa da ONG, a ONG e o estoque também são apagados. A única pessoa da coordenação não pode sair enquanto houver outros membros (alguém precisa assumir antes). Exigência da Play Store e direito do titular na LGPD; mesmas regras no app (`local.ts`) e no banco (`delete_my_account`).
- ✅ Com Supabase: confirmação de e-mail com botão **"Reenviar e-mail de confirmação"**, **recuperação de senha por código** (6 dígitos por e-mail), aviso "Sua sessão expirou" quando o servidor encerra a sessão, e **abertura sem internet** usando o perfil salvo no último login.

### 2.1 Cadastro de ONG com CNPJ e convite de voluntários (`src/domain/organization.ts`)
- ✅ Na aba "Cadastrar", a pessoa escolhe **"Sou uma ONG"** ou **"Sou voluntário(a)"**.
- ✅ **ONG** (2 passos): CNPJ com máscara e validação dos dígitos verificadores — inclusive o **CNPJ alfanumérico** (formato que a Receita adota a partir de 2026) —, nome, razão social, telefone, e-mail, CEP, cidade/UF e endereço; depois os dados do responsável e a declaração de que representa a ONG. O responsável entra como **coordenação**.
- ✅ Botão "Preencher com os dados da Receita" consulta a [BrasilAPI](https://brasilapi.com.br) e completa o formulário (avisa se o CNPJ não está ATIVO). CNPJ já cadastrado é recusado.
- ✅ ONG nova fica **"Em verificação"** (`verified = false`) até um administrador conferir os dados.
- ✅ Cada ONG tem um **código de convite** de 6 caracteres (no Perfil, com botões "Compartilhar" e "Gerar novo"). **Voluntários** se cadastram digitando o código; o app mostra o nome da ONG antes de concluir. A lista pública de ONGs deixou de existir.
- ✅ Cada ONG tem seu próprio estoque (no modo demonstração também).

> A autenticação funciona em dois modos — veja [Modos de operação](#-modos-de-operação).

### 3. Cadastro de Item e Entradas (`src/screens/AddDonationScreen.tsx`)
- ✅ Cadastro de doações com Nome, Categoria (Alimentos, Higiene, Vestuário, Medicamentos), Quantidade (stepper ou digitação; começa em 1 e é sempre um número inteiro), Unidade (Unidades, Kg, Litros, Fardos), Origem e Local no galpão.
- ✅ Validade digitada como **DD/MM/AAAA** (com máscara), validada (datas inexistentes e itens já vencidos são recusados) ou opção "não perecível".
- ✅ Entradas do mesmo lote (nome + categoria + unidade + validade) somam ao saldo; validades diferentes viram lotes separados (FIFO).
- ✅ **Foto do item** opcional (câmera ou galeria), recortada e reduzida para 320 px. Sem foto, o app mostra uma ilustração da categoria; os itens de demonstração já vêm ilustrados (`assets/items/`, gerados por `npm run illustrations`).

### 4. Saídas / Distribuição (`src/screens/ExitDonationScreen.tsx`)
- ✅ Itens listados em ordem **FIFO/FEFO** (vence primeiro, sai primeiro); itens zerados não aparecem.
- ✅ Quantidade digitável (limitada ao saldo) ou por toque: +/− e atalhos rápidos (1, 5, 10, Tudo).
- ✅ Bloqueio de baixa acima do estoque disponível com feedback em tempo real.
- ✅ Motivo da saída (Família direta, Cesta emergencial, Repasse institucional, Descarte) e beneficiário obrigatório (exceto descarte).

### 5. Inventário Central (`src/screens/InventoryScreen.tsx`)
- ✅ Bento Grid de métricas: itens com saldo (contagem de lotes — somar quantidades misturaria unidades, kg, litros e fardos), itens críticos, vencendo em 7 dias (e vencidos).
- ✅ Filtros por categoria e busca por nome/local/origem que ignora acentos e maiúsculas.
- ✅ Ordenação por validade, nome ou quantidade.
- ✅ Badges de triagem: "Normal", "Estoque Baixo", "Vencendo", "Vencido" e "Sem estoque".
- ✅ Tocar nos quadros "Estoque baixo" / "Vencendo" filtra a lista (o chip "Filtro: …" limpa).
- ✅ Tocar num item abre a **ficha** (`ItemDetailSheet`): foto, saldo, detalhes, últimas movimentações e atalhos "Registrar saída" (já com o item escolhido) e "Nova entrada" (já preenchida).
- ✅ Alvos de toque de pelo menos 44 px; a barra de abas some com o teclado aberto.

### 6. Persistência e histórico (`src/context/InventoryContext.tsx`)
- ✅ Estoque e movimentações salvos no aparelho (`AsyncStorage`) — nada se perde ao fechar o app.
  - As fotos ficam como arquivos na pasta do app (`src/services/photoStore.ts`); o estoque guarda só o caminho, para o JSON não crescer além do que o Android consegue ler. Estoques antigos com a foto embutida são migrados sozinhos.
  - Falha ao ler o armazenamento **não recria os dados de exemplo por cima** do que está salvo: o app mostra um aviso e pede para tentar de novo. Falha ao gravar cancela a operação (o saldo não muda).
  - As operações são feitas uma por vez, e os botões de salvar ignoram o segundo toque: toques rápidos não duplicam registros.
- ✅ Cada movimentação registra item, quantidade, unidade, motivo, beneficiário, responsável e data/hora (aba Perfil).
- ✅ Regras de entrada/saída são funções puras (`applyEntry` / `applyExit`) testadas isoladamente.
- ✅ No modo Supabase, o estoque é compartilhado entre os aparelhos da ONG e atualiza em tempo real; sem rede, mostra a última cópia baixada (somente leitura, com aviso "offline").

### 7. Interações: desfazer, confirmações e feedback
- ✅ **Desfazer**: toda entrada/saída mostra um aviso (snackbar) com o botão "Desfazer"; o histórico da aba Perfil também permite desfazer.
  - É um **estorno auditável**: cria a movimentação inversa ("Estorno") e marca a original como "Desfeita" — nada é apagado.
  - Só quem registrou pode desfazer, uma vez, em até **15 minutos**. Entrada cujo saldo já foi distribuído não pode ser desfeita; entrada que criou o item (ex.: nome digitado errado) remove o item.
  - As mesmas regras existem no app (`applyUndo`) e no banco (`undo_movement`), testadas nos dois lados.
- ✅ **Confirmações** (`needsExitConfirmation`): descarte sempre pede confirmação; saídas que zeram o item (com mais de 1 unidade) ou que são grandes (≥ 10 unidades e ≥ 50% do saldo) também. Sair da conta pede confirmação.
- ✅ **Feedback visual**: snackbars no lugar de `Alert`, vibração leve (`expo-haptics`) em sucesso/erro, botões com animação ao toque e estados de carregamento, "puxar para atualizar" no inventário.

---

## 🔌 Modos de operação

O app escolhe o backend sozinho (`src/services/backend/index.ts`):

| Modo | Quando | Dados |
|---|---|---|
| **Demonstração (offline)** | `.env` sem as variáveis do Supabase | Só no aparelho (AsyncStorage). Contas de teste abaixo. |
| **Supabase** | `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_ANON_KEY` preenchidas | Compartilhados entre aparelhos da mesma ONG, em tempo real. |

### Configurar o Supabase (uma vez)
1. Crie um projeto em [supabase.com](https://supabase.com).
2. Rode as migrações **em ordem** — cole no **SQL Editor** ou use `supabase db push` com a CLI:
   - `supabase/migrations/20261204000000_init.sql`: tabelas, políticas RLS por ONG, funções de estoque e uma ONG inicial;
   - `supabase/migrations/20261205000000_ong_cnpj_convites.sql`: CNPJ e dados da ONG, códigos de convite, cadastro de ONG pelo app, fotos dos itens. Também tira a leitura anônima da tabela `organizations` (voluntários entram por convite).
   - `supabase/migrations/20261206000000_excluir_conta.sql`: função `delete_my_account` (exclusão de conta pelo app).
   - Veja o código de convite da ONG inicial com `select name, invite_code from public.organizations;`.
3. Copie `.env.example` para `.env` e preencha URL e *anon key* (Project Settings → API). Reinicie o `expo start`.
4. **Recuperação de senha por código:** em Authentication → Email Templates → *Reset Password*, inclua `{{ .Token }}` no corpo do e-mail (ex.: `Seu código: {{ .Token }}`). Sem isso o e-mail só traz um link, que o app não usa.
5. ONGs se cadastram pelo próprio app (com CNPJ) e entram com `verified = false`. Depois de conferir: `update public.organizations set verified = true where cnpj = '...';`
6. Quem cadastra a ONG vira `COORDINATOR`; quem entra por convite vira `VOLUNTEER`. Para promover alguém: `update public.profiles set role = 'COORDINATOR' where email = '...';`
7. Opcional: em Authentication → Providers → Email, ligue/desligue "Confirm email" (o app trata os dois casos).

**Segurança:** o cliente não escreve direto nas tabelas. Toda alteração de saldo passa pelas funções `register_entry`, `register_exit` e `undo_movement` (SECURITY DEFINER, com trava de linha), que validam ONG, saldo e regras de estorno. A *anon key* é pública por design.

> Limitações atuais: no modo Supabase, registrar entradas/saídas exige conexão (não há fila de envio offline). No Supabase, as fotos ficam no próprio registro do item (data URI, ~20–40 KB) e vêm junto em cada recarga do estoque; para muitas fotos, vale migrar para o Supabase Storage. Quantidades são inteiras (também para Kg e Litros). A consulta automática de CNPJ ainda não cobre o formato alfanumérico.

---

## 📁 Estrutura de Pastas

```text
assets/                  # Ícone, splash e logo (gerados por scripts/build-logo.js)
└── items/               # Ilustrações dos itens/categorias (scripts/build-illustrations.js)
scripts/build-logo.js    # Gera os PNGs/SVGs do logo (npm run logo)
scripts/build-illustrations.js # Gera as ilustrações (npm run illustrations)
supabase/
├── migrations/          # Esquema, RLS e funções de estoque (rodar no projeto Supabase)
└── tests/               # Testes do banco em Postgres via Docker (npm run test:db)
src/
├── components/          # Componentes visuais reutilizáveis
│   ├── Badge.tsx        # Pílulas de status (Normal, Baixo, Vencendo, Ao vivo)
│   ├── BottomNavigation.tsx # Abas de navegação persistentes
│   ├── BrandLogo.tsx    # Logo DoeMais (marca + nome)
│   ├── Button.tsx       # Botão padrão com animação ao toque e estado de carregamento
│   ├── Card.tsx         # Cartão com elevação e bordas Slate 200
│   ├── ConfirmDialog.tsx # Diálogo de confirmação (variante destrutiva)
│   ├── DeleteAccountDialog.tsx # Exclusão de conta (pede a senha)
│   ├── Header.tsx       # Barra superior com logo DoeMais
│   ├── Input.tsx        # Campo de entrada com rótulo, ícones e validação
│   ├── ItemDetailSheet.tsx # Ficha do item (foto, saldo, movimentações, atalhos)
│   ├── ItemImage.tsx    # Foto do item ou ilustração da categoria
│   ├── OrganizationCard.tsx # Dados da ONG e código de convite (Perfil)
│   ├── Snackbar.tsx     # Aviso inferior com ação "Desfazer"
│   └── statusBadges.ts  # Status do item -> rótulo/cor do badge
├── context/
│   ├── AuthContext.tsx      # Sessão, "lembrar", bloqueio por biometria, recuperação de senha
│   ├── FeedbackContext.tsx  # showSnackbar() e confirm() para qualquer tela
│   └── InventoryContext.tsx # Estoque, desfazer, tempo real e cache offline
├── domain/              # Regras de negócio puras (sem dependências visuais)
│   ├── auth.ts          # Regras e validações de autenticação
│   ├── date.ts          # Datas DD/MM/AAAA <-> ISO, máscara e validação
│   ├── ids.ts           # Geração de IDs únicos
│   ├── inventory.ts     # Saldo, validade, status, ordenação, entrada/saída/estorno, confirmações
│   ├── organization.ts  # CNPJ (inclusive alfanumérico), máscaras, formulário da ONG, convites
│   └── *.test.ts        # Testes TDD das regras
├── screens/             # Telas do aplicativo (+ __tests__/)
│   ├── AddDonationScreen.tsx
│   ├── ExitDonationScreen.tsx
│   ├── InventoryScreen.tsx
│   ├── LoginScreen.tsx  # Entrar, cadastrar (voluntário por convite ou ONG), recuperar senha
│   ├── OrganizationSignUpForm.tsx # Cadastro da ONG em 2 passos
│   ├── ProfileScreen.tsx # Perfil e histórico com "Desfazer"
│   └── UnlockScreen.tsx  # Desbloqueio por biometria
├── services/
│   ├── backend/         # Backend plugável: local.ts (offline) e supabase.ts, escolhido em index.ts
│   ├── cnpjLookup.ts    # Consulta de CNPJ na BrasilAPI
│   ├── haptics.ts       # Vibração de feedback
│   ├── photo.ts         # Foto do item (câmera/galeria, recorte e compressão)
│   ├── photoStore.ts    # Fotos do modo offline salvas como arquivos
│   └── storage.ts       # Persistência local (AsyncStorage)
├── theme/               # Tokens de design baseados no DESIGN.md
└── types/               # Tipagens e interfaces TypeScript
App.tsx                  # Componente raiz integrado
index.js                 # Ponto de entrada do Expo
```

---

## 🚀 Como Executar o Projeto

### Pré-requisitos
- Node.js 20 LTS (o mesmo do CI)
- npm ou yarn

### 1. Instalação das Dependências
```bash
npm install
```

Para usar o servidor compartilhado, copie `.env.example` para `.env` e preencha as variáveis do Supabase (veja [Modos de operação](#-modos-de-operação)). Sem `.env`, o app abre no modo demonstração.

### 2. Executar a Suíte de Testes (TDD)
```bash
# Executar todos os testes
npm test

# Executar testes em modo watch
npm run test:watch

# Gerar relatório de cobertura de código
npm run test:coverage

# Checagem de tipos (TypeScript) + testes — o mesmo que roda no CI
npm run validate

# Testes do banco (funções e RLS do Supabase) num Postgres descartável — requer Docker
npm run test:db

# Regerar ícone, splash e logo a partir de scripts/build-logo.js
npm run logo
```

### 3. Iniciar o Aplicativo no Expo
```bash
npm start
# ou
npx expo start
```
- Pressione `w` no terminal (ou rode `npm run web`) para abrir no navegador.
- Pressione `a` para rodar no emulador Android ou leia o QR Code com o aplicativo Expo Go no celular.

---

## 👤 Credenciais de Acesso de Demonstração (MVP)

- **E-mail:** `coordenador@esperancaviva.org` (ou `voluntario@doemais.org`)
- **Senha:** `doemais2026`

A senha de demonstração vale **apenas** para essas duas contas e **só no modo demonstração**. Novos voluntários usam a aba "Cadastrar" com o código de convite **`ESPV26`** (ONG Esperança Viva, CNPJ de teste `11.222.333/0001-81`). Para testar o cadastro de uma ONG, use um CNPJ válido ainda livre, ex.: `12.ABC.345/01DE-35`. No modo Supabase, crie as contas pelo próprio app.

---

## 📦 Builds

Os arquivos `.aab`/`.apk` são gerados pelo EAS (`eas build -p android --profile production`) e **não** devem ser versionados — veja `MANUAL_PUBLICACAO_PLAYSTORE.md`.

> ⚠️ O `.env` está no `.gitignore` e **não vai para o build do EAS**. Sem configurar `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_ANON_KEY` no EAS (passo 4 do manual), o app publicado abre no modo demonstração.
