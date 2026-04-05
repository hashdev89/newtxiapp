'use client';

import type { ReactNode } from 'react';
import { CssBaseline, ThemeProvider } from '@mui/material';
import { createTheme, responsiveFontSizes } from '@mui/material/styles';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { brandTokens, setTaxiApiBaseUrl } from '@taxi/shared';
import Layout from '@/components/Layout';

setTaxiApiBaseUrl(process.env.NEXT_PUBLIC_API_URL ?? '');

let theme = createTheme({
  palette: {
    mode: 'dark',
    background: {
      default: brandTokens.colors.background,
      paper: brandTokens.colors.surface,
    },
    primary: {
      main: brandTokens.colors.primary,
    },
    text: {
      primary: brandTokens.colors.text,
      secondary: brandTokens.colors.mutedText,
    },
  },
  shape: {
    borderRadius: brandTokens.radius.md,
  },
  breakpoints: {
    values: { xs: 0, sm: 600, md: 900, lg: 1200, xl: 1536 },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: {
          WebkitTapHighlightColor: 'transparent',
        },
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: false },
      styleOverrides: {
        root: {
          textTransform: 'none',
          borderRadius: 12,
          fontWeight: 600,
        },
        sizeLarge: {
          minHeight: 48,
          paddingInline: 22,
        },
        sizeMedium: {
          minHeight: 42,
        },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: {
          padding: 10,
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: 12,
        },
      },
    },
    MuiTabs: {
      styleOverrides: {
        root: {
          minHeight: 44,
        },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          minHeight: 44,
          textTransform: 'none',
          fontWeight: 600,
        },
      },
    },
  },
});

theme = responsiveFontSizes(theme);

export default function AppProviders({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <LocalizationProvider dateAdapter={AdapterDayjs}>
        <Layout>{children}</Layout>
      </LocalizationProvider>
    </ThemeProvider>
  );
}
