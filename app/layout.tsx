import type { Metadata } from 'next';
import './globals.css';
import { ToastProvider } from '@/components/ui/Toast';
import DeviceInitializer from '@/components/DeviceInitializer';
import PWAInstallPrompt from '@/components/PWAInstallPrompt';
import PWAUpdateManager from '@/components/PWAUpdateManager';
import { SpeedInsights } from '@vercel/speed-insights/next';
import { Analytics } from '@vercel/analytics/next';
import { Analytics as VercelAnalytics } from '@vercel/analytics/react';
import { AuthProvider } from '@/contexts/AuthContext';
import ChatWidget from '@/components/ChatWidget';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Tabeza',
  applicationName: 'Tabeza',
  appleWebApp: {
    capable: true,
    title: 'Tabeza',
    statusBarStyle: 'default',
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '48x48' },
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [
      { url: '/apple-touch-icon.png', sizes: '180x180' },
    ],
  },
  manifest: '/manifest.json',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <link rel="icon" href="/favicon.ico" sizes="48x48" />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="mask-icon" href="/safari-pinned-tab.svg" color="#ff0000" />
        <meta name="theme-color" content="#FF0000" />
        <meta name="application-name" content="Tabeza" />
        <meta name="apple-mobile-web-app-title" content="Tabeza" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta property="og:image" content="https://app.tabeza.co.ke/og-image.png" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body>
        <DeviceInitializer>
          <AuthProvider>
            <ToastProvider>
              <PWAInstallPrompt />
              <PWAUpdateManager />
              {children}
              <ChatWidget app="customer" />
            </ToastProvider>
          </AuthProvider>
        </DeviceInitializer>
        <SpeedInsights />
        <Analytics />
      </body>
    </html>
  );
}