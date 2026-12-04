import React, { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { colors } from './src/theme/colors';
import { Header } from './src/components/Header';
import { BrandLogo } from './src/components/BrandLogo';
import { BottomNavigation, TabKey } from './src/components/BottomNavigation';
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
import { NewDonationInput, NewExitInput, StockMovement } from './src/types/inventory';

const LoadingView: React.FC = () => (
  <View style={styles.loading} testID="app-loading">
    <BrandLogo size={72} direction="column" />
    <ActivityIndicator size="large" color={colors.primaryContainer} style={styles.spinner} />
  </View>
);

const MainNavigator: React.FC = () => {
  const auth = useAuth();
  const inventory = useInventory();
  const { showSnackbar } = useFeedback();
  const [currentTab, setCurrentTab] = useState<TabKey>('inventory');

  if (!auth.ready) return <LoadingView />;

  if (!auth.currentUser) {
    return (
      <LoginScreen
        onSignIn={auth.signIn}
        onSignUp={auth.signUp}
        organizations={auth.organizations}
        onRequestPasswordReset={auth.supportsPasswordReset ? auth.requestPasswordReset : undefined}
        onConfirmPasswordReset={auth.supportsPasswordReset ? auth.confirmPasswordReset : undefined}
        demoMode={auth.mode === 'local'}
      />
    );
  }

  if (auth.locked) {
    return (
      <UnlockScreen
        userName={auth.currentUser.name}
        onUnlock={auth.unlock}
        onUseAnotherAccount={auth.logout}
      />
    );
  }

  if (!inventory.ready) return <LoadingView />;

  const showError = (err: unknown) =>
    showSnackbar({ variant: 'error', message: (err as Error).message || 'Algo deu errado.' });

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

  return (
    <View style={styles.container}>
      <Header subtitle={auth.currentUser.ongName} onProfilePress={() => setCurrentTab('profile')} />

      <View style={styles.content}>
        {currentTab === 'inventory' && (
          <InventoryScreen
            items={inventory.items}
            onNavigateEntry={() => setCurrentTab('entry')}
            onNavigateExit={() => setCurrentTab('exit')}
            onRefresh={inventory.refresh}
            refreshing={inventory.refreshing}
            offline={inventory.offline}
          />
        )}

        {currentTab === 'entry' && (
          <AddDonationScreen
            onAddDonation={handleAddDonation}
            onCancel={() => setCurrentTab('inventory')}
          />
        )}

        {currentTab === 'exit' && (
          <ExitDonationScreen
            items={inventory.items}
            onConfirmExit={handleConfirmExit}
            onCancel={() => setCurrentTab('inventory')}
          />
        )}

        {currentTab === 'profile' && (
          <ProfileScreen
            user={auth.currentUser}
            movements={inventory.movements}
            syncMode={auth.mode}
            canUndo={inventory.canUndo}
            onUndo={undo}
            onLogout={() => {
              setCurrentTab('inventory');
              auth.logout();
            }}
          />
        )}
      </View>

      <BottomNavigation currentTab={currentTab} onTabChange={setCurrentTab} />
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
