import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';

const ibmPlexSans = localFont({
  src: './fonts/ibm-plex-sans-latin.woff2',
  weight: '400 700',
  variable: '--font-plex',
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
      className={`${ibmPlexSans.variable} ${jetBrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body
        className="bg-[var(--erp-workspace)] font-sans antialiased text-[#111114] dark:text-[#F4F4F6] selection:bg-[var(--accent-soft)] selection:text-[#111114] dark:selection:text-white"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
