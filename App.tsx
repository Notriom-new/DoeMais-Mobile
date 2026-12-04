import React, { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { colors } from './src/theme/colors';
import { Header } from './src/components/Header';
import { BottomNavigation, TabKey } from './src/components/BottomNavigation';
import { LoginScreen } from './src/screens/LoginScreen';
import { InventoryScreen } from './src/screens/InventoryScreen';
import { AddDonationScreen } from './src/screens/AddDonationScreen';
import { ExitDonationScreen } from './src/screens/ExitDonationScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { InventoryProvider, useInventory } from './src/context/InventoryContext';
import { NewDonationInput, NewExitInput } from './src/types/inventory';

const LoadingView: React.FC = () => (
  <View style={styles.loading} testID="app-loading">
    <ActivityIndicator size="large" color={colors.primaryContainer} />
  </View>
);

const MainNavigator: React.FC = () => {
  const auth = useAuth();
  const inventory = useInventory();
  const [currentTab, setCurrentTab] = useState<TabKey>('inventory');

  if (!auth.ready || !inventory.ready) {
    return <LoadingView />;
  }

  if (!auth.currentUser) {
    return (
      <LoginScreen
        onLoginSuccess={(user, options) => auth.signIn(user, options?.rememberMe ?? false)}
        rememberedUser={auth.biometricsAvailable ? auth.rememberedUser : null}
        onBiometricLogin={auth.signInWithBiometrics}
      />
    );
  }

  const handleAddDonation = (data: NewDonationInput) => {
    try {
      inventory.addItem(data);
      Alert.alert('Sucesso!', 'Entrada de doação cadastrada no estoque.');
      setCurrentTab('inventory');
    } catch (err) {
      Alert.alert('Não foi possível registrar', (err as Error).message);
    }
  };

  const handleConfirmExit = (movement: NewExitInput) => {
    try {
      inventory.dispatchItem(movement);
      Alert.alert('Baixa concluída!', 'Distribuição registrada e contabilizada no estoque.');
      setCurrentTab('inventory');
    } catch (err) {
      Alert.alert('Não foi possível registrar', (err as Error).message);
    }
  };

  return (
    <View style={styles.container}>
      <Header
        subtitle={auth.currentUser.ongName}
        onProfilePress={() => setCurrentTab('profile')}
      />

      <View style={styles.content}>
        {currentTab === 'inventory' && (
          <InventoryScreen
            items={inventory.items}
            onNavigateEntry={() => setCurrentTab('entry')}
            onNavigateExit={() => setCurrentTab('exit')}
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

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <AuthProvider>
          <InventoryProvider>
            <MainNavigator />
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
});
