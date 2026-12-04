import React, { useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { borderRadius, spacing } from '../theme/spacing';
import { Button } from './Button';
import { Input } from './Input';

export interface DeleteAccountDialogProps {
  visible: boolean;
  ongName: string;
  /** Rejeita com Error amigável se não conseguir (senha errada, última coordenação...). */
  onConfirm: (password: string) => Promise<void>;
  onCancel: () => void;
}

/**
 * Exclusão de conta: explica o que acontece com os dados e pede a senha,
 * para que ninguém exclua a conta de outra pessoa com o celular desbloqueado.
 */
export const DeleteAccountDialog: React.FC<DeleteAccountDialogProps> = ({
  visible,
  ongName,
  onConfirm,
  onCancel,
}) => {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const close = () => {
    if (busyRef.current) return;
    setPassword('');
    setError(undefined);
    onCancel();
  };

  const submit = async () => {
    if (busyRef.current) return;
    if (!password.trim()) {
      setError('Digite sua senha para confirmar.');
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await onConfirm(password);
      setPassword('');
    } catch (err) {
      setError((err as Error).message || 'Não foi possível excluir a conta.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Fechar">
        <Pressable style={styles.dialog} testID="delete-account-dialog" accessibilityViewIsModal>
          <View style={styles.iconCircle}>
            <MaterialCommunityIcons name="account-remove-outline" size={26} color={colors.error} />
          </View>
          <Text style={styles.title} accessibilityRole="header">
            Excluir sua conta?
          </Text>
          <Text style={styles.message}>
            Seu login e seu perfil serão apagados e não dá para desfazer. As movimentações que você
            registrou continuam no histórico de {ongName}, mas sem o seu nome.
          </Text>
          <Text style={styles.message}>
            Se você for a única pessoa da ONG, a ONG e todo o estoque dela também serão apagados.
          </Text>

          <View style={styles.field}>
            <Input
              label="Sua senha"
              value={password}
              onChangeText={(t) => {
                setPassword(t);
                setError(undefined);
              }}
              secureTextEntry
              autoCapitalize="none"
              autoComplete="current-password"
              error={error}
              testID="delete-account-password"
              onSubmitEditing={submit}
              returnKeyType="done"
            />
          </View>

          <View style={styles.actions}>
            <Button
              title="Cancelar"
              variant="outline"
              onPress={close}
              disabled={busy}
              style={styles.actionBtn}
              testID="delete-account-cancel"
            />
            <Button
              title="Excluir conta"
              onPress={submit}
              loading={busy}
              style={[styles.actionBtn, styles.dangerBtn]}
              testID="delete-account-confirm"
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  dialog: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
    alignItems: 'center',
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.errorContainer,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.onSurface,
    textAlign: 'center',
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  field: {
    alignSelf: 'stretch',
    marginTop: spacing.md,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
    alignSelf: 'stretch',
  },
  actionBtn: {
    flex: 1,
  },
  dangerBtn: {
    backgroundColor: colors.error,
  },
});
