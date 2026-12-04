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
- ✅ **Bloqueio por biometria**: sessão lembrada + biometria cadastrada no aparelho ⇒ o app pede digital/rosto ao abrir (`UnlockScreen`), com opção "Usar outra conta".
- ✅ Após 5 tentativas erradas o login fica bloqueado por 30 s.
- ✅ Com Supabase: cadastro escolhendo a ONG, confirmação de e-mail e **recuperação de senha por código** (6 dígitos enviado por e-mail).

> A autenticação funciona em dois modos — veja [Modos de operação](#-modos-de-operação).

### 3. Cadastro de Item e Entradas (`src/screens/AddDonationScreen.tsx`)
- ✅ Cadastro de doações com Nome, Categoria (Alimentos, Higiene, Vestuário, Medicamentos), Quantidade (stepper ou digitação), Unidade (Unidades, Kg, Litros, Fardos), Origem e Local no galpão.
- ✅ Validade digitada como **DD/MM/AAAA** (com máscara), validada (datas inexistentes e itens já vencidos são recusados) ou opção "não perecível".
- ✅ Entradas do mesmo lote (nome + categoria + unidade + validade) somam ao saldo; validades diferentes viram lotes separados (FIFO).

### 4. Saídas / Distribuição (`src/screens/ExitDonationScreen.tsx`)
- ✅ Itens listados em ordem **FIFO/FEFO** (vence primeiro, sai primeiro); itens zerados não aparecem.
- ✅ Controle numérico touch com presets rápidos (1, 5, 10, Tudo).
- ✅ Bloqueio de baixa acima do estoque disponível com feedback em tempo real.
- ✅ Motivo da saída (Família direta, Cesta emergencial, Repasse institucional, Descarte) e beneficiário obrigatório (exceto descarte).

### 5. Inventário Central (`src/screens/InventoryScreen.tsx`)
- ✅ Bento Grid de métricas: total em estoque, itens críticos, vencendo em 7 dias (e vencidos).
- ✅ Filtros por categoria e busca por nome/local/origem que ignora acentos e maiúsculas.
- ✅ Ordenação por validade, nome ou quantidade.
- ✅ Badges de triagem: "Normal", "Estoque Baixo", "Vencendo", "Vencido" e "Sem estoque".

### 6. Persistência e histórico (`src/context/InventoryContext.tsx`)
- ✅ Estoque e movimentações salvos no aparelho (`AsyncStorage`) — nada se perde ao fechar o app.
- ✅ Cada movimentação registra item, quantidade, unidade, motivo, beneficiário, responsável e data/hora (aba Perfil).
- ✅ Regras de entrada/saída são funções puras (`applyEntry` / `applyExit`) testadas isoladamente.
- ✅ No modo Supabase, o estoque é compartilhado entre os aparelhos da ONG e atualiza em tempo real; sem rede, mostra a última cópia baixada (somente leitura, com aviso "offline").

### 7. Interações: desfazer, confirmações e feedback
- ✅ **Desfazer**: toda entrada/saída mostra um aviso (snackbar) com o botão "Desfazer"; o histórico da aba Perfil também permite desfazer.
  - É um **estorno auditável**: cria a movimentação inversa ("Estorno") e marca a original como "Desfeita" — nada é apagado.
  - Só quem registrou pode desfazer, uma vez, em até **15 minutos**. Entrada cujo saldo já foi distribuído não pode ser desfeita; entrada que criou o item (ex.: nome digitado errado) remove o item.
  - As mesmas regras existem no app (`applyUndo`) e no banco (`undo_movement`), testadas nos dois lados.
- ✅ **Confirmações** (`needsExitConfirmation`): descarte sempre pede confirmação; saídas que zeram o item ou que são grandes (≥ 10 unidades e ≥ 50% do saldo) também. Sair da conta pede confirmação.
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
2. Rode a migração `supabase/migrations/20261204000000_init.sql` — cole no **SQL Editor** ou use `supabase db push` com a CLI. Ela cria tabelas, políticas RLS por ONG, as funções de estoque e uma ONG inicial.
3. Copie `.env.example` para `.env` e preencha URL e *anon key* (Project Settings → API). Reinicie o `expo start`.
4. **Recuperação de senha por código:** em Authentication → Email Templates → *Reset Password*, inclua `{{ .Token }}` no corpo do e-mail (ex.: `Seu código: {{ .Token }}`). Sem isso o e-mail só traz um link, que o app não usa.
5. Cadastre mais ONGs na tabela `organizations` se precisar.
6. Todo cadastro novo entra como `VOLUNTEER`. Para promover alguém: `update public.profiles set role = 'COORDINATOR' where email = '...';`
7. Opcional: em Authentication → Providers → Email, ligue/desligue "Confirm email" (o app trata os dois casos).

**Segurança:** o cliente não escreve direto nas tabelas. Toda alteração de saldo passa pelas funções `register_entry`, `register_exit` e `undo_movement` (SECURITY DEFINER, com trava de linha), que validam ONG, saldo e regras de estorno. A *anon key* é pública por design.

> Limitação atual: no modo Supabase, registrar entradas/saídas exige conexão (não há fila de envio offline).

---

## 📁 Estrutura de Pastas

```text
assets/                  # Ícone, splash e logo (gerados por scripts/build-logo.js)
scripts/build-logo.js    # Gera os PNGs/SVGs do logo (npm run logo)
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
│   ├── Header.tsx       # Barra superior com logo DoeMais
│   ├── Input.tsx        # Campo de entrada com rótulo, ícones e validação
│   └── Snackbar.tsx     # Aviso inferior com ação "Desfazer"
├── context/
│   ├── AuthContext.tsx      # Sessão, "lembrar", bloqueio por biometria, recuperação de senha
│   ├── FeedbackContext.tsx  # showSnackbar() e confirm() para qualquer tela
│   └── InventoryContext.tsx # Estoque, desfazer, tempo real e cache offline
├── domain/              # Regras de negócio puras (sem dependências visuais)
│   ├── auth.ts          # Regras e validações de autenticação
│   ├── date.ts          # Datas DD/MM/AAAA <-> ISO, máscara e validação
│   ├── ids.ts           # Geração de IDs únicos
│   ├── inventory.ts     # Saldo, validade, status, ordenação, entrada/saída/estorno, confirmações
│   └── *.test.ts        # Testes TDD das regras
├── screens/             # Telas do aplicativo (+ __tests__/)
│   ├── AddDonationScreen.tsx
│   ├── ExitDonationScreen.tsx
│   ├── InventoryScreen.tsx
│   ├── LoginScreen.tsx  # Entrar, cadastrar, recuperar senha
│   ├── ProfileScreen.tsx # Perfil e histórico com "Desfazer"
│   └── UnlockScreen.tsx  # Desbloqueio por biometria
├── services/
│   ├── backend/         # Backend plugável: local.ts (offline) e supabase.ts, escolhido em index.ts
│   ├── haptics.ts       # Vibração de feedback
│   └── storage.ts       # Persistência local (AsyncStorage)
├── theme/               # Tokens de design baseados no DESIGN.md
└── types/               # Tipagens e interfaces TypeScript
App.tsx                  # Componente raiz integrado
index.js                 # Ponto de entrada do Expo
```

---

## 🚀 Como Executar o Projeto

### Pré-requisitos
- Node.js (v18+)
- npm ou yarn

### 1. Instalação das Dependências
```bash
npm install
```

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
- Pressione `w` no terminal para abrir no navegador web.
- Pressione `a` para rodar no emulador Android ou leia o QR Code com o aplicativo Expo Go no celular.

---

## 👤 Credenciais de Acesso de Demonstração (MVP)

- **E-mail:** `coordenador@esperancaviva.org` (ou `voluntario@doemais.org`)
- **Senha:** `doemais2026`

A senha de demonstração vale **apenas** para essas duas contas e **só no modo demonstração**. Novos voluntários usam a aba "Cadastrar". No modo Supabase, crie as contas pelo próprio app.

---

## 📦 Builds

Os arquivos `.aab`/`.apk` são gerados pelo EAS (`eas build -p android --profile production`) e **não** devem ser versionados — veja `MANUAL_PUBLICACAO_PLAYSTORE.md`.
