import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { NumberInputGuard } from '@/components/ui/NumberInputGuard';
import { THEME_SCRIPT } from '@/lib/theme-script';
import './globals.css';

const inter = localFont({
  src: './fonts/inter-latin-wght.woff2',
  weight: '100 900',
  variable: '--font-inter',
  display: 'swap',
});

const jetBrainsMono = localFont({
  src: './fonts/jetbrains-mono-latin.woff2',
  weight: '400 600',
  variable: '--font-jetbrains',
  display: 'swap',
  adjustFontFallback: false,
});

export const metadata: Metadata = {
  title: 'GMS Fans ERP — Ceiling Fan Manufacturing & Accounting',
  description:
    'Desktop-first manufacturing ERP for GMS Fans covering item catalog, multi-level BOMs, copper purchasing, motor winding, fan assembly, attendance, Thursday theka payroll, dealer sales, and profit & loss accounting.',
  openGraph: {
    title: 'GMS Fans ERP — Ceiling Fan Manufacturing & Accounting',
    description:
      'Complete manufacturing, Thursday theka payroll, inventory, dealer sales, and P&L accounting system for GMS Fans.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'GMS Fans ERP',
    description:
      'Complete manufacturing, Thursday theka payroll, inventory, dealer sales, and P&L accounting system for GMS Fans.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetBrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body
        className="bg-canvas font-sans text-[14px] text-fg antialiased"
        suppressHydrationWarning
      >
        {children}
        <NumberInputGuard />
      </body>
    </html>
  );
}
