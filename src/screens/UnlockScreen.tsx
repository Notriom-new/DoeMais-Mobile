import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { spacing } from '../theme/spacing';
import { BrandLogo } from '../components/BrandLogo';
import { Button } from '../components/Button';

export interface UnlockScreenProps {
  userName: string;
  onUnlock: () => Promise<boolean>;
  onUseAnotherAccount: () => void;
}

/** Sessão lembrada: pede a biometria do aparelho antes de abrir o estoque. */
export const UnlockScreen: React.FC<UnlockScreenProps> = ({
  userName,
  onUnlock,
  onUseAnotherAccount,
}) => {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const tryUnlock = useCallback(async () => {
    setBusy(true);
    setFailed(false);
    try {
      const ok = await onUnlock();
      if (!ok) setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }, [onUnlock]);

  useEffect(() => {
    tryUnlock(); // abre o prompt automaticamente
  }, [tryUnlock]);

  const firstName = userName.split(' ')[0];

  return (
    <View style={styles.container}>
      <BrandLogo size={88} direction="column" />
      <Text style={styles.greeting}>Olá, {firstName}!</Text>
      <Text style={styles.subtitle}>Confirme sua identidade para abrir o estoque.</Text>

      <MaterialCommunityIcons
        name="fingerprint"
        size={72}
        color={failed ? colors.error : colors.primary}
        style={styles.icon}
      />
      {failed && (
        <Text style={styles.error}>Não foi possível confirmar. Tente novamente.</Text>
      )}

      <Button
        title="Desbloquear"
        onPress={tryUnlock}
        loading={busy}
        style={styles.button}
        testID="unlock-btn"
      />
      <Button
        title="Entrar com outra conta"
        variant="ghost"
        onPress={onUseAnotherAccount}
        style={styles.button}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: colors.background,
  },
  greeting: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.onSurface,
    marginTop: spacing.lg,
  },
  subtitle: {
    fontSize: 14,
    color: colors.onSurfaceVariant,
    marginTop: spacing.xs,
    textAlign: 'center',
  },
  icon: {
    marginVertical: spacing.xl,
  },
  error: {
    fontSize: 13,
    color: colors.error,
    marginBottom: spacing.md,
  },
  button: {
    alignSelf: 'stretch',
    marginTop: spacing.sm,
  },
});
