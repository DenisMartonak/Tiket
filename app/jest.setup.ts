process.env.EXPO_PUBLIC_SUPABASE_URL = 'http://localhost:54321'
process.env.EXPO_PUBLIC_SUPABASE_KEY = 'test-key'
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
)
// jest-expo's stand-in always returns the same value.
jest.mock('expo-crypto', () => ({ randomUUID: () => require('crypto').randomUUID() }))
