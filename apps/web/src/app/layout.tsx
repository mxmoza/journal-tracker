import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = { title: 'LIFE OS', description: 'Gestion de vie personnelle' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr-CA">
      <body>{children}</body>
    </html>
  );
}
