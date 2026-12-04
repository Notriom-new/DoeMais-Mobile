import React from 'react';
import { render, fireEvent, screen, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LocalAuthentication from 'expo-local-authentication';
import App from './App';
import { __resetAuthCacheForTests } from './src/domain/auth';
import { createLocalBackend } from './src/services/backend/local';

/** Cada render = um "processo" novo do app, lendo o que ficou salvo no aparelho. */
const renderApp = () => render(<App backend={createLocalBackend()} />);

async function login(rememberMe = true) {
  fireEvent.changeText(
    await screen.findByPlaceholderText('coordenador@esperancaviva.org'),
    'coordenador@esperancaviva.org'
  );
  fireEvent.changeText(screen.getByPlaceholderText('••••••••••••'), 'doemais2026');
  if (!rememberMe) fireEvent.press(screen.getByText('Lembrar nesta unidade'));
  fireEvent.press(screen.getByText('Entrar no Sistema'));
  await screen.findByText('Inventário Central');
}

async function exitFromRice(quantity: string, beneficiary = 'Família Lima') {
  fireEvent.press(screen.getByTestId('tab-exit'));
  fireEvent.press(await screen.findByTestId('exit-item-item-1'));
  fireEvent.press(screen.getByText(quantity));
  fireEvent.changeText(screen.getByPlaceholderText(/Nome, família ou instituição/), beneficiary);
  fireEvent.press(screen.getByText('Confirmar Distribuição'));
}

describe('App Integration (TDD)', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    __resetAuthCacheForTests();
    jest.mocked(LocalAuthentication.hasHardwareAsync).mockResolvedValue(false);
    jest.mocked(LocalAuthentication.isEnrolledAsync).mockResolvedValue(false);
  });

  it('deve renderizar a tela de login inicialmente, com a dica do modo demonstração', async () => {
    renderApp();

    expect(await screen.findByText('Acesse sua conta')).toBeTruthy();
    expect(screen.getByText('Modo demonstração (offline)')).toBeTruthy();
  });

  it('deve autenticar o usuário e exibir o Dashboard de Estoque e a navegação por abas', async () => {
    renderApp();
    await login();

    expect(screen.getByText('Estoque')).toBeTruthy();
    expect(screen.getByText('Entrada')).toBeTruthy();
    expect(screen.getByText('Saída')).toBeTruthy();
  });

  it('não deve aceitar a antiga senha-mestre para e-mails não cadastrados', async () => {
    renderApp();

    fireEvent.changeText(
      await screen.findByPlaceholderText('coordenador@esperancaviva.org'),
      'qualquer@pessoa.com'
    );
    fireEvent.changeText(screen.getByPlaceholderText('••••••••••••'), 'doemais2026');
    fireEvent.press(screen.getByText('Entrar no Sistema'));

    expect(
      await screen.findByText('Credenciais inválidas. Verifique seu e-mail e senha.')
    ).toBeTruthy();
  });

  it('deve registrar saída, avisar com snackbar e manter os dados após reiniciar', async () => {
    const first = renderApp();
    await login(true);

    await exitFromRice('5');
    expect(await screen.findByText(/Saída registrada: −5 unidades de Arroz/)).toBeTruthy();
    expect(screen.getByText('140')).toBeTruthy();

    first.unmount();

    renderApp();
    expect(await screen.findByText('Inventário Central')).toBeTruthy();
    expect(screen.getByText('140')).toBeTruthy();
  });

  it('deve desfazer a saída pelo botão do snackbar', async () => {
    renderApp();
    await login();

    await exitFromRice('5');
    fireEvent.press(await screen.findByTestId('snackbar-action'));

    expect(await screen.findByText(/Desfeito\. Saldo de "Arroz/)).toBeTruthy();
    expect(screen.getByText('145')).toBeTruthy();
  });

  it('deve desfazer pela aba Perfil e marcar a movimentação como desfeita', async () => {
    renderApp();
    await login();
    await exitFromRice('5');
    await screen.findByText('140');

    fireEvent.press(screen.getByTestId('header-profile-button'));
    const undoButtons = await screen.findAllByText('Desfazer');
    fireEvent.press(undoButtons[undoButtons.length - 1]); // o do histórico (o outro é do snackbar)

    expect(await screen.findByText('Desfeita')).toBeTruthy();
    expect(screen.getByText(/Estorno \(desfeito\)/)).toBeTruthy();
  });

  it('deve pedir confirmação antes de um descarte e respeitar o cancelamento', async () => {
    renderApp();
    await login();

    fireEvent.press(screen.getByTestId('tab-exit'));
    fireEvent.press(await screen.findByTestId('exit-item-item-1'));
    fireEvent.press(screen.getByText('Descarte / Item Danificado'));
    fireEvent.press(screen.getByText('Confirmar Distribuição'));

    expect(await screen.findByText('Confirmar descarte?')).toBeTruthy();
    fireEvent.press(screen.getByTestId('confirm-cancel'));
    await waitFor(() => expect(screen.queryByText('Confirmar descarte?')).toBeNull());
    expect(screen.getByText('Registrar Saída / Distribuição')).toBeTruthy(); // continua na tela

    fireEvent.press(screen.getByText('Confirmar Distribuição'));
    fireEvent.press(await screen.findByTestId('confirm-ok'));
    expect(await screen.findByText('144')).toBeTruthy();
  });

  it('não deve restaurar a sessão quando "Lembrar nesta unidade" estiver desmarcado', async () => {
    const first = renderApp();
    await login(false);
    first.unmount();

    renderApp();
    expect(await screen.findByText('Acesse sua conta')).toBeTruthy();
  });

  it('com biometria disponível, deve pedir desbloqueio ao reabrir uma sessão lembrada', async () => {
    const first = renderApp();
    await login(true);
    first.unmount();

    jest.mocked(LocalAuthentication.hasHardwareAsync).mockResolvedValue(true);
    jest.mocked(LocalAuthentication.isEnrolledAsync).mockResolvedValue(true);
    jest.mocked(LocalAuthentication.authenticateAsync).mockResolvedValueOnce({
      success: false,
      error: 'user_cancel',
    });
    await AsyncStorage.setItem('@doemais/biometric/v1', 'true'); // usuário ativou

    renderApp();
    expect(await screen.findByText('Olá, Helena!')).toBeTruthy();
    expect(await screen.findByText('Não foi possível confirmar. Tente novamente.')).toBeTruthy();

    jest.mocked(LocalAuthentication.authenticateAsync).mockResolvedValueOnce({ success: true });
    fireEvent.press(screen.getByTestId('unlock-btn'));
    expect(await screen.findByText('Inventário Central')).toBeTruthy();
  });

  it('deve encerrar a sessão após confirmação', async () => {
    renderApp();
    await login();

    fireEvent.press(screen.getByTestId('header-profile-button'));
    fireEvent.press(await screen.findByTestId('logout-btn'));
    fireEvent.press(await screen.findByTestId('confirm-ok'));

    expect(await screen.findByText('Acesse sua conta')).toBeTruthy();
  });
it('ficha do item leva à saída já com o item escolhido', async () => {
    renderApp();
    await login();

    fireEvent.press(screen.getByTestId('item-card-item-2'));
    expect(await screen.findByTestId('item-detail')).toBeTruthy();
    fireEvent.press(screen.getByTestId('item-detail-exit'));

    expect(await screen.findByText('Registrar Saída / Distribuição')).toBeTruthy();
    fireEvent.press(screen.getByText('5'));
    fireEvent.changeText(screen.getByPlaceholderText(/Nome, família ou instituição/), 'Família Lima');
    fireEvent.press(screen.getByText('Confirmar Distribuição'));

    expect(await screen.findByText(/Saída registrada: −5 .* de Leite Integral/)).toBeTruthy();
  });

  it('tocar no quadro "vencendo" filtra a lista e o chip limpa o filtro', async () => {
    renderApp();
    await login();

    fireEvent.press(screen.getByTestId('metric-expiring-btn'));
    expect(await screen.findByText(/^Filtro:/)).toBeTruthy();
    expect(screen.queryByTestId('item-card-item-1')).toBeNull(); // arroz vence em 60 dias
    expect(screen.getByTestId('item-card-item-2')).toBeTruthy(); // leite vence em 4 dias

    fireEvent.press(screen.getByTestId('status-filter-clear'));
    expect(await screen.findByTestId('item-card-item-1')).toBeTruthy();
  });

  it('oferece a biometria após o login quando o aparelho tem suporte', async () => {
    jest.mocked(LocalAuthentication.hasHardwareAsync).mockResolvedValue(true);
    jest.mocked(LocalAuthentication.isEnrolledAsync).mockResolvedValue(true);
    renderApp();
    await login(true);

    expect(await screen.findByText('Entrar com biometria?')).toBeTruthy();
    fireEvent.press(screen.getByTestId('confirm-ok'));
    await waitFor(async () =>
      expect(await AsyncStorage.getItem('@doemais/biometric/v1')).toBe('true')
    );
  });

  it('exclui a conta pelo perfil depois de conferir a senha', async () => {
    renderApp();
    fireEvent.changeText(
      await screen.findByPlaceholderText('coordenador@esperancaviva.org'),
      'voluntario@doemais.org'
    );
    fireEvent.changeText(screen.getByPlaceholderText('••••••••••••'), 'doemais2026');
    fireEvent.press(screen.getByText('Entrar no Sistema'));
    await screen.findByText('Inventário Central');

    fireEvent.press(screen.getByTestId('header-profile-button'));
    fireEvent.press(await screen.findByTestId('delete-account-btn'));
    fireEvent.changeText(screen.getByTestId('delete-account-password'), 'errada');
    fireEvent.press(screen.getByTestId('delete-account-confirm'));
    expect(await screen.findByText('Senha incorreta.')).toBeTruthy();

    fireEvent.changeText(screen.getByTestId('delete-account-password'), 'doemais2026');
    fireEvent.press(screen.getByTestId('delete-account-confirm'));

    expect(await screen.findByText('Acesse sua conta')).toBeTruthy();
    expect(screen.getByText('Sua conta foi excluída.')).toBeTruthy();

    fireEvent.changeText(
      screen.getByPlaceholderText('coordenador@esperancaviva.org'),
      'voluntario@doemais.org'
    );
    fireEvent.changeText(screen.getByPlaceholderText('••••••••••••'), 'doemais2026');
    fireEvent.press(screen.getByText('Entrar no Sistema'));
    expect(await screen.findByText(/Credenciais inválidas/)).toBeTruthy();
  });

  it('coordenação vê o código de convite da ONG no perfil', async () => {
    renderApp();
    await login();

    fireEvent.press(screen.getByTestId('header-profile-button'));
    expect(await screen.findByTestId('org-invite-code')).toBeTruthy();
    expect(screen.getByTestId('org-invite-code')).toHaveTextContent('ESPV26');
    expect(screen.getByText('CNPJ 11.222.333/0001-81')).toBeTruthy();
  });

  it('cadastra uma ONG nova com CNPJ e entra como coordenação com estoque vazio', async () => {
    renderApp();
    fireEvent.press(await screen.findByText('Cadastrar'));
    fireEvent.press(screen.getByTestId('register-kind-organization'));

    fireEvent.changeText(screen.getByTestId('org-cnpj'), '12ABC34501DE35');
    fireEvent.changeText(screen.getByTestId('org-name'), 'Abrigo Bom Samaritano');
    fireEvent.changeText(screen.getByTestId('org-legal-name'), 'Associação Bom Samaritano');
    fireEvent.changeText(screen.getByTestId('org-phone'), '47999998888');
    fireEvent.changeText(screen.getByTestId('org-state'), 'SC');
    fireEvent.changeText(screen.getByTestId('org-city'), 'Itajaí');
    fireEvent.press(screen.getByTestId('org-next'));

    fireEvent.changeText(await screen.findByTestId('org-resp-name'), 'Maria Oliveira');
    fireEvent.changeText(screen.getByTestId('org-resp-email'), 'maria@bomsamaritano.org');
    fireEvent.changeText(screen.getByTestId('org-resp-password'), 'segredo123');
    fireEvent.press(screen.getByTestId('org-declare'));
    fireEvent.press(screen.getByTestId('org-submit'));

    expect(await screen.findByText('Inventário Central')).toBeTruthy();
    expect(screen.getAllByText('Abrigo Bom Samaritano').length).toBeGreaterThan(0);
    expect(screen.queryByTestId('item-card-item-1')).toBeNull();
    expect(screen.getByTestId('metric-total')).toHaveTextContent('0');
  });

  it('voluntário entra na ONG demo com o código de convite', async () => {
    renderApp();
    fireEvent.press(await screen.findByText('Cadastrar'));

    fireEvent.changeText(screen.getByTestId('invite-code'), 'espv26');
    expect(await screen.findByText(/✓ ONG Esperança Viva/)).toBeTruthy();
    fireEvent.changeText(screen.getByPlaceholderText('Ex.: Maria Oliveira'), 'João Voluntário');
    fireEvent.changeText(screen.getByPlaceholderText('coordenador@esperancaviva.org'), 'joao@gmail.com');
    fireEvent.changeText(screen.getByPlaceholderText('••••••••••••'), 'segredo123');
    fireEvent.press(screen.getByTestId('login-submit'));

    expect(await screen.findByText('Inventário Central')).toBeTruthy();
    expect(screen.getByTestId('item-card-item-1')).toBeTruthy(); // vê o estoque da ONG
  });
});

