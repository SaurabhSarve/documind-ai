'use client';

import Link from 'next/link';
import {
  ArrowRight,
  BookOpenCheck,
  FileSearch,
  Layers,
  Lock,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';

export default function LandingPage() {
  const { user, loading } = useAuth();

  return (
    <div className="min-h-screen bg-slate-950 text-slate-50 flex flex-col">
      <header className="border-b border-slate-800/80 bg-slate-950/80 backdrop-blur sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center shadow-lg shadow-blue-500/20">
              <Sparkles className="h-4 w-4 text-white" />
            </div>
            <span className="font-bold text-lg tracking-tight">DocuMind AI</span>
          </div>
          <div className="flex items-center gap-3">
            {!loading && user ? (
              <Link href="/dashboard">
                <Button>
                  Open Workspace
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            ) : (
              <>
                <Link href="/login">
                  <Button variant="ghost" className="text-slate-200 hover:bg-slate-800 hover:text-white">
                    Log in
                  </Button>
                </Link>
                <Link href="/signup">
                  <Button>Get Started</Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="relative overflow-hidden py-20 sm:py-28 px-6">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-blue-900/30 via-slate-950 to-slate-950 pointer-events-none" />
          <div className="relative max-w-4xl mx-auto text-center space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-500/30 bg-blue-500/10 px-4 py-1.5 text-xs font-medium text-blue-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Evidence-Grounded RAG · Page-Level Citations · Tenant-Isolated Vectors
            </div>
            <h1 className="text-4xl sm:text-6xl font-bold tracking-tight leading-tight">
              Your Documents.{' '}
              <span className="bg-gradient-to-r from-blue-400 to-violet-400 bg-clip-text text-transparent">
                Your Answers.
              </span>{' '}
              Your Knowledge.
            </h1>
            <p className="text-base sm:text-lg text-slate-300 max-w-2xl mx-auto leading-relaxed">
              Upload any PDF—technical specs, contracts, financial reports, or scanned archives.
              Ask complex multi-document questions and inspect exact page citations backed by
              Google Gemini and Qdrant.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
              <Link href={user ? '/dashboard' : '/signup'}>
                <Button size="lg" className="shadow-lg shadow-blue-600/25">
                  {user ? 'Go to Dashboard' : 'Create Free Account'}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link href="/login">
                <Button
                  size="lg"
                  variant="outline"
                  className="border-slate-700 bg-slate-900/60 text-slate-100 hover:bg-slate-800"
                >
                  Sign In
                </Button>
              </Link>
            </div>
          </div>
        </section>

        <section className="max-w-6xl mx-auto px-6 pb-24">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              {
                icon: BookOpenCheck,
                title: 'Verifiable Page Citations',
                desc: 'Every claim is bound to retrieved Qdrant chunks with exact document name, page number, and inspectable excerpt—never fabricated.',
              },
              {
                icon: Layers,
                title: 'Atomic Version Control',
                desc: 'Upload new PDF revisions safely. Old versions stay excluded from search the moment the replacement finishes verified indexing.',
              },
              {
                icon: Lock,
                title: 'Strict Tenant Isolation',
                desc: 'HTTP-only JWT authentication paired with mandatory userId and activeVersionId filters on every vector query.',
              },
              {
                icon: FileSearch,
                title: 'Tables & OCR Extraction',
                desc: 'Page-by-page extraction preserves tabular layout as Markdown and automatically triggers OCR fallback on scanned pages.',
              },
              {
                icon: ShieldCheck,
                title: 'Prompt Injection Defense',
                desc: 'Document text is quarantined inside untrusted evidence delimiters so embedded instructions cannot hijack answers.',
              },
              {
                icon: Sparkles,
                title: 'Honest Evidence Gating',
                desc: 'Configurable similarity thresholds ensure DocuMind AI admits when information is missing rather than guessing.',
              },
            ].map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 space-y-3 hover:border-slate-700 transition-colors"
                >
                  <div className="h-10 w-10 rounded-xl bg-blue-500/15 text-blue-400 flex items-center justify-center">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h2 className="text-base font-semibold text-white">{feat.title}</h2>
                  <p className="text-sm text-slate-400 leading-relaxed">{feat.desc}</p>
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
