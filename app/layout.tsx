import './globals.css';

import { GeistSans } from 'geist/font/sans';
import { AuthProvider } from 'app/_lib/auth';

let title = 'Bitelog';
let description =
  'Understand how food makes you feel with photo analysis, meal logs, and personal insights.';

export const metadata = {
  title,
  description,
  twitter: {
    card: 'summary_large_image',
    title,
    description,
  },
  metadataBase: new URL('https://bitelog.local'),
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className={`${GeistSans.variable} font-sans`}>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
