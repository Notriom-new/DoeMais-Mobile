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
});
