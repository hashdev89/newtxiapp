import { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { BlurView } from 'expo-blur';
import { MD3DarkTheme, PaperProvider } from 'react-native-paper';
import { setTaxiApiBaseUrl, brandTokens } from '@taxi/shared';

const paperTheme = {
  ...MD3DarkTheme,
  colors: {
    ...MD3DarkTheme.colors,
    primary: brandTokens.colors.primary,
    background: brandTokens.colors.background,
    surface: brandTokens.colors.surface,
    onSurface: brandTokens.colors.text,
    onBackground: brandTokens.colors.text,
    outline: brandTokens.colors.border,
  },
};

export default function RootLayout() {
  useEffect(() => {
    const base =
      process.env.EXPO_PUBLIC_API_URL?.trim() ||
      (Platform.OS === 'android' ? 'http://10.0.2.2:4000' : 'http://127.0.0.1:4000');
    setTaxiApiBaseUrl(base);
  }, []);

  return (
    <PaperProvider theme={paperTheme}>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerTransparent: true,
          headerShadowVisible: false,
          headerTintColor: brandTokens.colors.text,
          headerTitleStyle: { fontWeight: '700' },
          headerBackground: () => (
            <View style={StyleSheet.absoluteFill}>
              <BlurView
                intensity={Platform.OS === 'ios' ? 85 : 60}
                tint="dark"
                style={StyleSheet.absoluteFill}
              />
              <View
                style={[
                  StyleSheet.absoluteFill,
                  {
                    backgroundColor:
                      Platform.OS === 'android' ? 'rgba(20, 20, 22, 0.72)' : 'rgba(20, 20, 22, 0.35)',
                  },
                ]}
              />
            </View>
          ),
          contentStyle: { backgroundColor: brandTokens.colors.background },
        }}
      >
        <Stack.Screen name="index" options={{ title: 'TaxiGo' }} />
        <Stack.Screen name="book" options={{ title: 'Book a Ride' }} />
      </Stack>
    </PaperProvider>
  );
}
