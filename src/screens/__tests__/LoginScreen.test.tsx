import React from 'react';
import { render, fireEvent, waitFor, act, screen } from '@testing-library/react-native';
import { LoginScreen, LOGIN_LOCK_SECONDS, MAX_LOGIN_ATTEMPTS } from '../LoginScreen';

const INVALID = 'Credenciais inválidas. Verifique seu e-mail e senha.';

describe('LoginScreen Component (TDD)', () => {
  const onSignIn = jest.fn();
  const onSignUp = jest.fn();

  const renderLogin = (props: Partial<React.ComponentProps<typeof LoginScreen>> = {}) =>
    render(<LoginScreen onSignIn={onSignIn} onSignUp={onSignUp} {...props} />);

  const fillLogin = (email = 'coordenador@esperancaviva.org', password = 'doemais2026') => {
    fireEvent.changeText(screen.getByPlaceholderText('coordenador@esperancaviva.org'), email);
    fireEvent.changeText(screen.getByPlaceholderText('••••••••••••'), password);
  };

  beforeEach(() => {
    jest.clearAllMocks();
    onSignIn.mockResolvedValue(undefined);
    onSignUp.mockResolvedValue({ user: {}, needsEmailConfirmation: false });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('deve renderizar os elementos da tela de login (logo, inputs, botões)', () => {
    renderLogin();

    expect(screen.getByText('Doe')).toBeTruthy();
    expect(screen.getByText('Mais')).toBeTruthy();
    expect(screen.getByText('Gestão de Estoque Social')).toBeTruthy();
    expect(screen.getByText('Acesse sua conta')).toBeTruthy();
    expect(screen.getByPlaceholderText('coordenador@esperancaviva.org')).toBeTruthy();
    expect(screen.getByPlaceholderText('••••••••••••')).toBeTruthy();
    expect(screen.getByText('Entrar no Sistema')).toBeTruthy();
  });

  it('deve exibir mensagem de erro se tentar submeter com campos vazios', async () => {
    renderLogin();
    fireEvent.press(screen.getByText('Entrar no Sistema'));

    expect(await screen.findByText('E-mail é obrigatório.')).toBeTruthy();
    expect(onSignIn).not.toHaveBeenCalled();
  });

  it('deve exibir o erro retornado quando as credenciais forem inválidas', async () => {
    onSignIn.mockRejectedValue(new Error(INVALID));
    renderLogin();
    fillLogin('usuario@inexistente.com', 'senha_errada');
    fireEvent.press(screen.getByText('Entrar no Sistema'));

    expect(await screen.findByText(INVALID)).toBeTruthy();
  });

  it('deve chamar onSignIn com "lembrar" marcado por padrão', async () => {
    renderLogin();
    fillLogin();
    fireEvent.press(screen.getByText('Entrar no Sistema'));

    await waitFor(() =>
      expect(onSignIn).toHaveBeenCalledWith('coordenador@esperancaviva.org', 'doemais2026', true)
    );
  });

  it('deve respeitar "Lembrar nesta unidade" desmarcado', async () => {
    renderLogin();
    fillLogin();
    fireEvent.press(screen.getByText('Lembrar nesta unidade'));
    fireEvent.press(screen.getByText('Entrar no Sistema'));

    await waitFor(() => expect(onSignIn).toHaveBeenCalledWith(expect.any(String), expect.any(String), false));
  });

  it(`deve bloquear o login por ${LOGIN_LOCK_SECONDS}s após ${MAX_LOGIN_ATTEMPTS} tentativas erradas`, async () => {
    jest.useFakeTimers();
    onSignIn.mockRejectedValue(new Error(INVALID));
    renderLogin();
    fillLogin('a@b.com', 'errada');

    for (let i = 0; i < MAX_LOGIN_ATTEMPTS; i++) {
      fireEvent.press(screen.getByTestId('login-submit'));
      await act(async () => {});
    }

    expect(screen.getByText(/Muitas tentativas sem sucesso/)).toBeTruthy();
    expect(screen.getByText(`Aguarde ${LOGIN_LOCK_SECONDS}s`)).toBeTruthy();

    fireEvent.press(screen.getByTestId('login-submit'));
    expect(onSignIn).toHaveBeenCalledTimes(MAX_LOGIN_ATTEMPTS); // bloqueado

    await act(async () => {
      jest.advanceTimersByTime(LOGIN_LOCK_SECONDS * 1000 + 1000);
    });
    expect(screen.getByText('Entrar no Sistema')).toBeTruthy();
  });

  it('deve cadastrar enviando a ONG escolhida', async () => {
    renderLogin({
      organizations: [
        { id: 'o1', name: 'ONG Esperança Viva' },
        { id: 'o2', name: 'Abrigo Bom Samaritano' },
      ],
    });

    fireEvent.press(screen.getByText('Cadastrar'));
    fireEvent.press(screen.getByText('Abrigo Bom Samaritano'));
    fireEvent.changeText(screen.getByPlaceholderText('Ex.: Maria Oliveira'), 'Maria Oliveira');
    fillLogin('maria@ong.org', 'segredo1');
    fireEvent.press(screen.getByText('Criar Minha Conta'));

    await waitFor(() =>
      expect(onSignUp).toHaveBeenCalledWith(
        { name: 'Maria Oliveira', email: 'maria@ong.org', password: 'segredo1', orgId: 'o2' },
        true
      )
    );
  });

  it('deve orientar a confirmar o e-mail quando o servidor exigir', async () => {
    onSignUp.mockResolvedValue({ user: null, needsEmailConfirmation: true });
    renderLogin();

    fireEvent.press(screen.getByText('Cadastrar'));
    fireEvent.changeText(screen.getByPlaceholderText('Ex.: Maria Oliveira'), 'Maria Oliveira');
    fillLogin('maria@ong.org', 'segredo1');
    fireEvent.press(screen.getByText('Criar Minha Conta'));

    expect(await screen.findByText(/Enviamos um link de confirmação para maria@ong.org/)).toBeTruthy();
    expect(screen.getByText('Acesse sua conta')).toBeTruthy(); // voltou para o login
  });

  it('não deve oferecer "Esqueceu a senha?" sem suporte do servidor', () => {
    renderLogin();
    expect(screen.queryByText('Esqueceu a senha?')).toBeNull();
  });

  it('deve recuperar a senha com código enviado por e-mail', async () => {
    const onRequestPasswordReset = jest.fn().mockResolvedValue(undefined);
    const onConfirmPasswordReset = jest.fn().mockResolvedValue(undefined);
    renderLogin({ onRequestPasswordReset, onConfirmPasswordReset });

    fireEvent.press(screen.getByText('Esqueceu a senha?'));
    expect(screen.getByText('Recuperar senha')).toBeTruthy();
    fireEvent.changeText(screen.getByPlaceholderText('coordenador@esperancaviva.org'), 'ana@ong.org');
    fireEvent.press(screen.getByText('Enviar código'));

    await screen.findByText('Criar nova senha');
    expect(onRequestPasswordReset).toHaveBeenCalledWith('ana@ong.org');

    fireEvent.changeText(screen.getByPlaceholderText('000000'), '12ab34');
    fireEvent.changeText(screen.getByPlaceholderText('••••••••••••'), 'novaSenha1');
    fireEvent.press(screen.getByText('Salvar nova senha'));
    expect(screen.getByText('Digite o código de 6 dígitos.')).toBeTruthy();

    fireEvent.changeText(screen.getByPlaceholderText('000000'), '123456');
    fireEvent.press(screen.getByText('Salvar nova senha'));
    await waitFor(() =>
      expect(onConfirmPasswordReset).toHaveBeenCalledWith('ana@ong.org', '123456', 'novaSenha1')
    );
  });

  it('deve mostrar as credenciais de teste no modo demonstração', () => {
    renderLogin({ demoMode: true });
    expect(screen.getByText('Modo demonstração (offline)')).toBeTruthy();
  });
});
