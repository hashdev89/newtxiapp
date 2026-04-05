import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import AppProviders from './providers';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'TaxiGo', template: '%s | TaxiGo' },
  description: 'Fast, reliable taxi service. Book in seconds, ride in minutes.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
