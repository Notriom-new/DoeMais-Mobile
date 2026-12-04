import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  validateLoginForm,
  authenticateUser,
  validateRegisterForm,
  registerUser,
  __resetAuthCacheForTests,
} from './auth';
import { STORAGE_KEYS } from '../services/storage';

describe('Auth Domain - Regras de Negócio de Autenticação (TDD)', () => {
  describe('validateLoginForm', () => {
    it('deve retornar erro quando e-mail e senha estiverem vazios', () => {
      const result = validateLoginForm('', '');
      expect(result.isValid).toBe(false);
      expect(result.errors.email).toBe('E-mail é obrigatório.');
      expect(result.errors.password).toBe('Senha é obrigatória.');
    });

    it('deve retornar erro quando o e-mail não tiver formato válido', () => {
      const result = validateLoginForm('email-invalido', '123456');
      expect(result.isValid).toBe(false);
      expect(result.errors.email).toBe('Informe um e-mail válido.');
    });

    it('deve retornar erro quando a senha tiver menos de 4 caracteres', () => {
      const result = validateLoginForm('coordenador@esperanca.org', '123');
      expect(result.isValid).toBe(false);
      expect(result.errors.password).toBe('A senha deve ter pelo menos 4 caracteres.');
    });

    it('deve validar com sucesso quando credenciais forem fornecidas corretamente', () => {
      const result = validateLoginForm('voluntario@doemais.org', 'senha123');
      expect(result.isValid).toBe(true);
      expect(result.errors.email).toBeUndefined();
      expect(result.errors.password).toBeUndefined();
    });
  });

  describe('validateRegisterForm', () => {
    it('deve retornar erro se o nome tiver menos de 3 caracteres', () => {
      const result = validateRegisterForm('Jo', 'joao@email.com', '123456');
      expect(result.isValid).toBe(false);
      expect(result.errors.name).toBe('O nome deve ter pelo menos 3 caracteres.');
    });

    it('deve retornar erro se o e-mail for inválido', () => {
      const result = validateRegisterForm('João Silva', 'email_ruim', '123456');
      expect(result.isValid).toBe(false);
      expect(result.errors.email).toBe('Informe um e-mail válido.');
    });
  });

  describe('registerUser & authenticateUser', () => {
    it('deve cadastrar um novo usuário com sucesso e permitir login com a senha cadastrada', async () => {
      const novoEmail = 'maria.voluntaria@gmail.com';
      const novaSenha = 'senhaSecreta123';

      const user = await registerUser('Maria Oliveira', novoEmail, novaSenha);
      expect(user).toBeDefined();
      expect(user.name).toBe('Maria Oliveira');
      expect(user.email).toBe(novoEmail);

      // Agora autentica com as credenciais criadas
      const loggedUser = await authenticateUser(novoEmail, novaSenha);
      expect(loggedUser.id).toBe(user.id);
      expect(loggedUser.email).toBe(novoEmail);
    });

    it('deve lançar erro se tentar cadastrar e-mail duplicado', async () => {
      await expect(
        registerUser('Outro Usuário', 'coordenador@esperancaviva.org', 'outraSenha')
      ).rejects.toThrow('Este e-mail já está cadastrado no sistema.');
    });

    it('deve lançar erro se a senha digitada for diferente da cadastrada', async () => {
      await expect(
        authenticateUser('maria.voluntaria@gmail.com', 'senha_errada')
      ).rejects.toThrow('Credenciais inválidas. Verifique seu e-mail e senha.');
    });
  });

  describe('Segurança', () => {
    it('NÃO deve aceitar a senha de demonstração como senha-mestre de outros usuários', async () => {
      // Antes, "doemais2026" autenticava qualquer e-mail, inclusive contas reais.
      await expect(authenticateUser('maria.voluntaria@gmail.com', 'doemais2026')).rejects.toThrow(
        'Credenciais inválidas'
      );
      await expect(authenticateUser('desconhecido@qualquer.com', 'doemais2026')).rejects.toThrow(
        'Credenciais inválidas'
      );
    });

    it('deve continuar aceitando as contas de demonstração', async () => {
      const user = await authenticateUser('Coordenador@EsperancaViva.org ', 'doemais2026');
      expect(user.role).toBe('COORDINATOR');
    });

    it('não deve gravar a senha em texto puro nem expô-la no perfil retornado', async () => {
      const user = await registerUser('Ana Costa', 'ana@ong.org', 'minhaSenha!');
      expect(JSON.stringify(user)).not.toContain('minhaSenha!');
      expect(user).not.toHaveProperty('passwordHash');

      const raw = await AsyncStorage.getItem(STORAGE_KEYS.users);
      expect(raw).toBeTruthy();
      expect(raw).not.toContain('minhaSenha!');
    });

    it('deve persistir usuários cadastrados entre reinícios do app', async () => {
      await registerUser('Bruno Lima', 'bruno@ong.org', 'senha123');
      __resetAuthCacheForTests(); // simula reabrir o app
      const user = await authenticateUser('bruno@ong.org', 'senha123');
      expect(user.name).toBe('Bruno Lima');
    });

    it('deve exigir senha de pelo menos 6 caracteres no cadastro', () => {
      const result = validateRegisterForm('João Silva', 'joao@email.com', '12345');
      expect(result.errors.password).toBe('A senha deve ter pelo menos 6 caracteres.');
    });
  });
});
