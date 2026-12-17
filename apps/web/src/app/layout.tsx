import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import { tokensToCss } from '@lifeos/ui';
import { parseTheme, THEME_COOKIE } from '@/lib/theme';
import './globals.css';

export const metadata: Metadata = { title: 'LIFE OS', description: 'Gestion de vie personnelle' };
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F7F7F5' },
    { media: '(prefers-color-scheme: dark)', color: '#121211' },
  ],
};

const TOKENS_CSS = tokensToCss();

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="fr-CA" data-theme={theme}>
      <head>
        <style dangerouslySetInnerHTML={{ __html: TOKENS_CSS }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
