import React from 'react';
import { Alert } from 'react-native';
import { render, fireEvent, screen } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import App from './App';
import { __resetAuthCacheForTests } from './src/domain/auth';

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

describe('App Integration (TDD)', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    __resetAuthCacheForTests();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('deve renderizar a tela de login inicialmente quando o usuário não estiver autenticado', async () => {
    render(<App />);

    expect(await screen.findByText('Acesse sua conta')).toBeTruthy();
    expect(screen.getByText('Doe')).toBeTruthy();
    expect(screen.getByText('Mais')).toBeTruthy();
    expect(screen.getByPlaceholderText('coordenador@esperancaviva.org')).toBeTruthy();
  });

  it('deve autenticar o usuário e exibir o Dashboard de Estoque e a navegação por abas', async () => {
    render(<App />);
    await login();

    expect(screen.getByText('Estoque')).toBeTruthy();
    expect(screen.getByText('Entrada')).toBeTruthy();
    expect(screen.getByText('Saída')).toBeTruthy();
  });

  it('não deve aceitar a antiga senha-mestre para e-mails não cadastrados', async () => {
    render(<App />);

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

  it('deve manter a sessão e o estoque após reiniciar o app', async () => {
    const first = render(<App />);
    await login(true);

    // Registra uma saída de 5 unidades do Arroz
    fireEvent.press(screen.getByTestId('tab-exit'));
    fireEvent.press(await screen.findByTestId('exit-item-item-1'));
    fireEvent.press(screen.getByText('5'));
    fireEvent.changeText(screen.getByPlaceholderText(/Nome, família ou instituição/), 'Família Lima');
    fireEvent.press(screen.getByText('Confirmar Distribuição'));
    expect(await screen.findByText('Inventário Central')).toBeTruthy();
    expect(screen.getByText('140')).toBeTruthy();

    first.unmount();

    // "Reabre" o app: deve voltar logado e com o saldo atualizado
    render(<App />);
    expect(await screen.findByText('Inventário Central')).toBeTruthy();
    expect(screen.getByText('140')).toBeTruthy();
  });

  it('não deve restaurar a sessão quando "Lembrar nesta unidade" estiver desmarcado', async () => {
    const first = render(<App />);
    await login(false);
    first.unmount();

    render(<App />);
    expect(await screen.findByText('Acesse sua conta')).toBeTruthy();
  });
});
