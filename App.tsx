import React, { useCallback, useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Keyboard, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { colors } from './src/theme/colors';
import { Header } from './src/components/Header';
import { BrandLogo } from './src/components/BrandLogo';
import { BottomNavigation, TabKey } from './src/components/BottomNavigation';
import { ItemDetailSheet } from './src/components/ItemDetailSheet';
import { LoginScreen } from './src/screens/LoginScreen';
import { UnlockScreen } from './src/screens/UnlockScreen';
import { InventoryScreen } from './src/screens/InventoryScreen';
import { AddDonationScreen } from './src/screens/AddDonationScreen';
import { ExitDonationScreen } from './src/screens/ExitDonationScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { InventoryProvider, useInventory } from './src/context/InventoryContext';
import { FeedbackProvider, useFeedback } from './src/context/FeedbackContext';
import { Backend } from './src/services/backend';
import { lookupCnpj } from './src/services/cnpjLookup';
import { pickItemPhoto, PhotoSource } from './src/services/photo';
import { haptics } from './src/services/haptics';
import { Organization } from './src/types/auth';
import {
  DonationItem,
  NewDonationInput,
  NewExitInput,
  StockMovement,
} from './src/types/inventory';

const LoadingView: React.FC = () => (
  <View style={styles.loading} testID="app-loading">
    <BrandLogo size={72} direction="column" />
    <ActivityIndicator size="large" color={colors.primaryContainer} style={styles.spinner} />
  </View>
);

/** Esconde a barra de abas com o teclado aberto (no Android ela "sobe" junto e rouba espaço). */
function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => setVisible(true)
    );
    const hide = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setVisible(false)
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return visible;
}

const MainNavigator: React.FC = () => {
  const auth = useAuth();
  const inventory = useInventory();
  const { showSnackbar, confirm } = useFeedback();
  const keyboardVisible = useKeyboardVisible();

  const [currentTab, setCurrentTab] = useState<TabKey>('inventory');
  const [selectedItem, setSelectedItem] = useState<DonationItem | null>(null);
  /** Item a pré-selecionar na saída / pré-preencher na entrada. */
  const [exitItemId, setExitItemId] = useState<string | undefined>();
  const [entryTemplate, setEntryTemplate] = useState<Partial<NewDonationInput> | undefined>();
  /** Muda a cada abertura para o formulário começar limpo. */
  const [formKey, setFormKey] = useState(0);
  const [organization, setOrganization] = useState<Organization | null>(null);

  const user = auth.currentUser;

  // Volta para o estoque a cada novo login.
  useEffect(() => {
    if (!user) {
      setCurrentTab('inventory');
      setSelectedItem(null);
      setOrganization(null);
    }
  }, [user]);

  // Logo após o login: oferece o desbloqueio por biometria (uma vez).
  const { shouldOfferBiometric, setBiometricEnabled } = auth;
  useEffect(() => {
    if (!shouldOfferBiometric) return;
    confirm({
      title: 'Entrar com biometria?',
      message:
        'Da próxima vez, o DoeMais abre com sua digital ou rosto, sem digitar a senha. ' +
        'Você pode mudar isso no Perfil.',
      confirmLabel: 'Ativar',
      cancelLabel: 'Agora não',
    }).then(setBiometricEnabled);
  }, [shouldOfferBiometric, confirm, setBiometricEnabled]);

  // Dados da ONG ao abrir o perfil.
  const { getOrganization } = auth;
  useEffect(() => {
    if (currentTab !== 'profile' || !user) return;
    let cancelled = false;
    getOrganization()
      .then((org) => !cancelled && setOrganization(org))
      .catch(() => !cancelled && setOrganization({ id: user.ongId, name: user.ongName }));
    return () => {
      cancelled = true;
    };
  }, [currentTab, user, getOrganization]);

  const goTo = useCallback((tab: TabKey) => {
    if (tab === 'entry') setEntryTemplate(undefined);
    if (tab === 'exit') setExitItemId(undefined);
    if (tab === 'entry' || tab === 'exit') setFormKey((k) => k + 1);
    setCurrentTab(tab);
  }, []);

  if (!auth.ready) return <LoadingView />;

  if (!user) {
    return (
      <LoginScreen
        onSignIn={auth.signIn}
        onSignUp={auth.signUp}
        onFindOrganization={auth.findOrganizationByInvite}
        onSignUpOrganization={auth.signUpOrganization}
        onCheckCnpj={auth.isCnpjAvailable}
        onLookupCnpj={lookupCnpj}
        onRequestPasswordReset={auth.supportsPasswordReset ? auth.requestPasswordReset : undefined}
        onConfirmPasswordReset={auth.supportsPasswordReset ? auth.confirmPasswordReset : undefined}
        onResendConfirmation={auth.supportsPasswordReset ? auth.resendConfirmation : undefined}
        notice={auth.notice}
        demoMode={auth.mode === 'local'}
      />
    );
  }

  if (auth.locked) {
    return (
      <UnlockScreen userName={user.name} onUnlock={auth.unlock} onUseAnotherAccount={auth.logout} />
    );
  }

  if (!inventory.ready) return <LoadingView />;

  const showError = (err: unknown) => {
    haptics.error();
    showSnackbar({ variant: 'error', message: (err as Error).message || 'Algo deu errado.' });
  };

  const undo = async (movement: StockMovement) => {
    try {
      const result = await inventory.undoMovement(movement.id);
      showSnackbar({
        variant: 'info',
        message: result.itemDeleted
          ? `Desfeito. "${movement.itemName}" foi removido do estoque.`
          : `Desfeito. Saldo de "${movement.itemName}" restaurado.`,
      });
    } catch (err) {
      showError(err);
    }
  };

  const handleAddDonation = async (data: NewDonationInput) => {
    try {
      const { item, movement } = await inventory.addItem(data);
      haptics.success();
      setCurrentTab('inventory');
      showSnackbar({
        variant: 'success',
        message: `Entrada registrada: +${movement.quantity} ${item.unit.toLowerCase()} de ${item.name}.`,
        actionLabel: 'Desfazer',
        onAction: () => undo(movement),
      });
    } catch (err) {
      showError(err);
    }
  };

  const handleConfirmExit = async (data: NewExitInput) => {
    try {
      const { item, movement } = await inventory.dispatchItem(data);
      haptics.success();
      setCurrentTab('inventory');
      showSnackbar({
        variant: 'success',
        message: `Saída registrada: −${movement.quantity} ${item.unit.toLowerCase()} de ${item.name}. Restam ${item.quantity}.`,
        actionLabel: 'Desfazer',
        onAction: () => undo(movement),
      });
    } catch (err) {
      showError(err);
    }
  };

  const changePhoto = async (item: DonationItem, source: PhotoSource | null) => {
    try {
      const image = source ? await pickItemPhoto(source) : null;
      if (source && !image) return; // cancelou
      const updated = await inventory.setItemImage(item.id, image);
      setSelectedItem(updated);
      showSnackbar({ variant: 'success', message: image ? 'Foto atualizada.' : 'Foto removida.' });
    } catch (err) {
      showError(err);
    }
  };

  // Mantém a ficha aberta em dia (ex.: saldo mudou em outro aparelho).
  const liveSelected = selectedItem
    ? inventory.items.find((it) => it.id === selectedItem.id) ?? null
    : null;

  return (
    <View style={styles.container}>
      <Header subtitle={user.ongName} onProfilePress={() => goTo('profile')} />

      <View style={styles.content}>
        {currentTab === 'inventory' && (
          <InventoryScreen
            items={inventory.items}
            onNavigateEntry={() => goTo('entry')}
            onNavigateExit={() => goTo('exit')}
            onSelectItem={setSelectedItem}
            onRefresh={inventory.refresh}
            refreshing={inventory.refreshing}
            offline={inventory.offline}
            loadError={inventory.loadError}
          />
        )}

        {currentTab === 'entry' && (
          <AddDonationScreen
            key={`entry-${formKey}`}
            initialValues={entryTemplate}
            onAddDonation={handleAddDonation}
            onPickPhoto={pickItemPhoto}
            onCancel={() => setCurrentTab('inventory')}
          />
        )}

        {currentTab === 'exit' && (
          <ExitDonationScreen
            key={`exit-${formKey}`}
            items={inventory.items}
            initialItemId={exitItemId}
            onConfirmExit={handleConfirmExit}
            onCancel={() => setCurrentTab('inventory')}
          />
        )}

        {currentTab === 'profile' && (
          <ProfileScreen
            user={user}
            movements={inventory.movements}
            syncMode={auth.mode}
            canUndo={inventory.canUndo}
            onUndo={undo}
            organization={organization}
            onRegenerateInvite={async () => {
              const ok = await confirm({
                title: 'Gerar novo código?',
                message: 'O código atual deixa de funcionar. Quem já entrou na equipe não é afetado.',
                confirmLabel: 'Gerar novo',
              });
              if (!ok) return;
              try {
                const inviteCode = await auth.regenerateInviteCode();
                setOrganization((org) => (org ? { ...org, inviteCode } : org));
                showSnackbar({ variant: 'success', message: `Novo código de convite: ${inviteCode}` });
              } catch (err) {
                showError(err);
              }
            }}
            biometric={
              auth.biometricAvailable
                ? { enabled: auth.biometricEnabled, onChange: auth.setBiometricEnabled }
                : undefined
            }
            onLogout={auth.logout}
            onDeleteAccount={async (password) => {
              await auth.deleteAccount(password);
            }}
          />
        )}
      </View>

      {!keyboardVisible && <BottomNavigation currentTab={currentTab} onTabChange={goTo} />}

      {liveSelected && (
        <ItemDetailSheet
          item={liveSelected}
          movements={inventory.movements}
          onClose={() => setSelectedItem(null)}
          onExit={(item) => {
            setSelectedItem(null);
            setExitItemId(item.id);
            setFormKey((k) => k + 1);
            setCurrentTab('exit');
          }}
          onEntry={(item) => {
            setSelectedItem(null);
            setEntryTemplate({
              name: item.name,
              category: item.category,
              unit: item.unit,
              isNonPerishable: item.isNonPerishable,
              location: item.location,
              image: item.image,
            });
            setFormKey((k) => k + 1);
            setCurrentTab('entry');
          }}
          onChangePhoto={inventory.offline ? undefined : changePhoto}
        />
      )}
    </View>
  );
};

export interface AppProps {
  /** Permite injetar um backend (testes). Padrão: Supabase se configurado, senão local. */
  backend?: Backend;
}

export default function App({ backend }: AppProps = {}) {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <AuthProvider backend={backend}>
          <InventoryProvider backend={backend}>
            <FeedbackProvider>
              <MainNavigator />
            </FeedbackProvider>
          </InventoryProvider>
        </AuthProvider>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.surfaceContainerLowest,
  },
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flex: 1,
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  spinner: {
    marginTop: 24,
  },
});
