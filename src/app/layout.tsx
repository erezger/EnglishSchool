import type { Metadata, Viewport } from 'next';
import { getCurrentUser } from '@/lib/session';
import './globals.css';

export const metadata: Metadata = {
  title: 'אנגלית בקליק PRO | לומדים לקרוא, להבין ולהרוויח',
  description: 'לומדים לקרוא באנגלית: אותיות, צלילים, מילים ומשפטים',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // data-uid: who this page belongs to, see src/lib/page-user.ts
  const user = await getCurrentUser().catch(() => null);
  return (
    <html lang="he" dir="rtl" data-uid={user?.id ?? ''}>
      <head>
        {/* Rubik (Hebrew) & Nunito (clear English lowercase a, g, b, d, p, q).
            Noto Color Emoji is only a fallback for emoji the computer's own font lacks (e.g. 🪙 or 🪑 on
            older Windows show as a box). Google serves it in small unicode-range pieces, so only pieces
            with a missing emoji are downloaded. */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Nunito:wght@600;700;800;900&family=Rubik:wght@400;500;600;700;800;900&family=Noto+Color+Emoji&display=swap"
        />
      </head>
      {/* The app script switches theme-* classes on <body> at runtime */}
      <body
        className="theme-classic text-slate-800 selection:bg-indigo-200 selection:text-indigo-900"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
