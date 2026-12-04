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

  it('voluntário se cadastra com o código de convite e vê o nome da ONG', async () => {
    const onFindOrganization = jest.fn().mockResolvedValue({
      id: 'o2',
      name: 'Abrigo Bom Samaritano',
      city: 'Itajaí',
      state: 'SC',
    });
    renderLogin({ onFindOrganization });

    fireEvent.press(screen.getByText('Cadastrar'));
    fireEvent.changeText(screen.getByTestId('invite-code'), 'ab-c 2x9');
    expect(await screen.findByText('✓ Abrigo Bom Samaritano — Itajaí/SC')).toBeTruthy();
    expect(onFindOrganization).toHaveBeenCalledWith('ABC2X9');

    fireEvent.changeText(screen.getByPlaceholderText('Ex.: Maria Oliveira'), 'Maria Oliveira');
    fillLogin('maria@ong.org', 'segredo1');
    fireEvent.press(screen.getByText('Criar Minha Conta'));

    await waitFor(() =>
      expect(onSignUp).toHaveBeenCalledWith(
        { name: 'Maria Oliveira', email: 'maria@ong.org', password: 'segredo1', inviteCode: 'ABC2X9' },
        true
      )
    );
  });

  it('avisa quando o convite não existe e exige o código', async () => {
    renderLogin({ onFindOrganization: jest.fn().mockResolvedValue(null) });

    fireEvent.press(screen.getByText('Cadastrar'));
    fireEvent.changeText(screen.getByPlaceholderText('Ex.: Maria Oliveira'), 'Maria Oliveira');
    fillLogin('maria@ong.org', 'segredo1');
    fireEvent.press(screen.getByText('Criar Minha Conta'));
    expect(screen.getByText(/Digite o código de 6 caracteres/)).toBeTruthy();

    fireEvent.changeText(screen.getByTestId('invite-code'), 'ZZZZZZ');
    expect(await screen.findByText(/Código não encontrado/)).toBeTruthy();
    expect(onSignUp).not.toHaveBeenCalled();
  });

  it('cadastra uma ONG com CNPJ em duas etapas', async () => {
    const onSignUpOrganization = jest
      .fn()
      .mockResolvedValue({ user: {}, needsEmailConfirmation: false });
    const onCheckCnpj = jest.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    renderLogin({ onSignUpOrganization, onCheckCnpj });

    fireEvent.press(screen.getByText('Cadastrar'));
    fireEvent.press(screen.getByTestId('register-kind-organization'));

    // CNPJ com dígito errado é barrado antes de consultar o servidor
    fireEvent.changeText(screen.getByTestId('org-cnpj'), '11222333000100');
    fireEvent.press(screen.getByTestId('org-next'));
    expect(await screen.findByText('CNPJ inválido. Confira os dígitos.')).toBeTruthy();
    expect(onCheckCnpj).not.toHaveBeenCalled();

    fireEvent.changeText(screen.getByTestId('org-cnpj'), '11222333000181');
    expect(screen.getByDisplayValue('11.222.333/0001-81')).toBeTruthy(); // máscara
    fireEvent.changeText(screen.getByTestId('org-name'), 'Abrigo Bom Samaritano');
    fireEvent.changeText(screen.getByTestId('org-legal-name'), 'Associação Bom Samaritano');
    fireEvent.changeText(screen.getByTestId('org-phone'), '47999998888');
    fireEvent.changeText(screen.getByTestId('org-state'), 'sc');
    fireEvent.changeText(screen.getByTestId('org-city'), 'Itajaí');

    // primeiro: CNPJ já cadastrado
    fireEvent.press(screen.getByTestId('org-next'));
    expect(await screen.findByText(/Já existe uma ONG cadastrada com este CNPJ/)).toBeTruthy();

    fireEvent.press(screen.getByTestId('org-next'));
    await screen.findByText('Seu nome completo');

    fireEvent.changeText(screen.getByTestId('org-resp-name'), 'Maria Oliveira');
    fireEvent.changeText(screen.getByTestId('org-resp-email'), 'maria@ong.org');
    fireEvent.changeText(screen.getByTestId('org-resp-password'), 'segredo1');
    fireEvent.press(screen.getByTestId('org-submit'));
    expect(screen.getByText('Confirme que você representa a ONG.')).toBeTruthy();

    fireEvent.press(screen.getByTestId('org-declare'));
    fireEvent.press(screen.getByTestId('org-submit'));

    await waitFor(() =>
      expect(onSignUpOrganization).toHaveBeenCalledWith(
        {
          organization: expect.objectContaining({
            cnpj: '11.222.333/0001-81',
            name: 'Abrigo Bom Samaritano',
            phone: '(47) 99999-8888',
            state: 'SC',
            city: 'Itajaí',
          }),
          responsible: { name: 'Maria Oliveira', email: 'maria@ong.org', password: 'segredo1' },
        },
        true
      )
    );
  });

  it('preenche os dados da ONG pela consulta do CNPJ', async () => {
    const onLookupCnpj = jest.fn().mockResolvedValue({
      legalName: 'Associação Bom Samaritano',
      name: 'Bom Samaritano',
      phone: '4733334444',
      city: 'Itajaí',
      state: 'SC',
      active: true,
    });
    renderLogin({ onSignUpOrganization: jest.fn(), onCheckCnpj: jest.fn(), onLookupCnpj });

    fireEvent.press(screen.getByText('Cadastrar'));
    fireEvent.press(screen.getByTestId('register-kind-organization'));
    fireEvent.changeText(screen.getByTestId('org-cnpj'), '11222333000181');
    fireEvent.press(screen.getByTestId('org-lookup'));

    expect(await screen.findByText(/Dados preenchidos com o cadastro da Receita/)).toBeTruthy();
    expect(screen.getByDisplayValue('Bom Samaritano')).toBeTruthy();
    expect(screen.getByDisplayValue('(47) 3333-4444')).toBeTruthy();
  });

  it('oferece reenviar a confirmação quando o e-mail não foi confirmado', async () => {
    onSignIn.mockRejectedValue(
      new Error('Confirme seu e-mail antes de entrar (verifique sua caixa de entrada e o spam).')
    );
    const onResendConfirmation = jest.fn().mockResolvedValue(undefined);
    renderLogin({ onResendConfirmation });
    fillLogin('maria@ong.org', 'segredo1');
    fireEvent.press(screen.getByTestId('login-submit'));

    fireEvent.press(await screen.findByTestId('resend-confirmation'));
    expect(await screen.findByText(/Enviamos um novo link de confirmação/)).toBeTruthy();
    expect(onResendConfirmation).toHaveBeenCalledWith('maria@ong.org');
  });

  it('mostra o aviso de sessão expirada', () => {
    renderLogin({ notice: 'Sua sessão expirou. Entre novamente.' });
    expect(screen.getByText('Sua sessão expirou. Entre novamente.')).toBeTruthy();
  });

  it('deve orientar a confirmar o e-mail quando o servidor exigir', async () => {
    onSignUp.mockResolvedValue({ user: null, needsEmailConfirmation: true });
    renderLogin();

    fireEvent.press(screen.getByText('Cadastrar'));
    fireEvent.changeText(screen.getByTestId('invite-code'), 'ESPV26');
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
