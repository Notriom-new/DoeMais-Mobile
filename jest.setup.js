// Configurações globais de setup do Jest para React Native
import '@testing-library/jest-native/extend-expect';
import React from 'react';

// Mock de react-native-safe-area-context para renderizar children normalmente nos testes
jest.mock('react-native-safe-area-context', () => {
  const insets = { top: 0, right: 0, bottom: 0, left: 0 };
  return {
    SafeAreaProvider: ({ children }: any) => children,
    SafeAreaConsumer: ({ children }: any) => children(insets),
    SafeAreaView: ({ children }: any) => children,
    useSafeAreaInsets: () => insets,
    useSafeAreaFrame: () => ({ x: 0, y: 0, width: 390, height: 844 }),
  };
});

// Armazenamento local em memória
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

// Hash de senha com o crypto do Node (mesmo algoritmo do expo-crypto)
jest.mock('expo-crypto', () => {
  const nodeCrypto = require('crypto');
  return {
    CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    digestStringAsync: async (_algorithm: string, data: string) =>
      nodeCrypto.createHash('sha256').update(data).digest('hex'),
    getRandomBytes: (n: number) => new Uint8Array(nodeCrypto.randomBytes(n)),
  };
});

// Sistema de arquivos em memória (fotos do modo offline). global.__mockFiles permite inspecionar.
jest.mock('expo-file-system', () => {
  const files = new Map();
  global.__mockFiles = files;
  return {
    documentDirectory: 'file:///docs/',
    EncodingType: { Base64: 'base64', UTF8: 'utf8' },
    getInfoAsync: jest.fn(async (uri) => ({ exists: files.has(uri) || uri.endsWith('/') })),
    makeDirectoryAsync: jest.fn(async () => undefined),
    writeAsStringAsync: jest.fn(async (uri, content) => {
      files.set(uri, content);
    }),
    deleteAsync: jest.fn(async (uri) => {
      files.delete(uri);
    }),
  };
});

// Biometria: indisponível por padrão; testes podem sobrescrever com mockResolvedValue
jest.mock('expo-local-authentication', () => ({
  hasHardwareAsync: jest.fn(async () => false),
  isEnrolledAsync: jest.fn(async () => false),
  authenticateAsync: jest.fn(async () => ({ success: false })),
}));

// Vibração (haptics): sem efeito nos testes
jest.mock('expo-haptics', () => ({
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  notificationAsync: jest.fn(async () => undefined),
  selectionAsync: jest.fn(async () => undefined),
  impactAsync: jest.fn(async () => undefined),
}));

// Mock de @expo/vector-icons para testes unitários limpos e sem dependência de fontes nativas
jest.mock('@expo/vector-icons', () => {
  const { View } = require('react-native');
  return {
    MaterialCommunityIcons: (props: any) => <View testID={`icon-${props.name}`} {...props} />,
    MaterialIcons: (props: any) => <View testID={`icon-${props.name}`} {...props} />,
    Feather: (props: any) => <View testID={`icon-${props.name}`} {...props} />,
    Ionicons: (props: any) => <View testID={`icon-${props.name}`} {...props} />,
  };
});

// Silenciar warnings desnecessários durante os testes
const originalError = console.error;
console.error = (...args) => {
  if (
    typeof args[0] === 'string' &&
    (args[0].includes('Warning: An update to Animated') ||
     args[0].includes('useNativeDriver'))
  ) {
    return;
  }
  originalError(...args);
};

const originalWarn = console.warn;
console.warn = (...args) => {
  if (
    typeof args[0] === 'string' &&
    (args[0].includes('useNativeDriver') || args[0].includes('Animated: `useNativeDriver`'))
  ) {
    return;
  }
  originalWarn(...args);
};
