import type { Metadata } from 'next';
import { AuthProvider } from '@/hooks/useAuth';
import './globals.css';

export const metadata: Metadata = {
  title: 'DocuMind AI — Your Documents. Your Answers. Your Knowledge.',
  description:
    'Multi-tenant AI document intelligence platform powered by Gemini RAG and Qdrant with page-level citations.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
