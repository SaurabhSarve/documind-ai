'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  Layers,
  MessageSquareText,
  XCircle,
} from 'lucide-react';
import {
  ConversationSummaryDto,
  DocumentDto,
  HealthResponseDto,
} from '@documind/shared';
import { AppShell } from '@/components/AppShell';
import { DocumentUploadZone } from '@/components/DocumentUploadZone';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { api } from '@/lib/api';
import { formatBytes, formatDate } from '@/lib/utils';

function StatusBadge({ status }: { status: DocumentDto['processingStatus'] }) {
  if (status === 'ready') {
    return (
      <Badge variant="success">
        <CheckCircle2 className="h-3 w-3" /> Ready
      </Badge>
    );
  }
  if (status === 'processing' || status === 'pending') {
    return (
      <Badge variant="warning">
        <Clock className="h-3 w-3 animate-spin" /> Processing
      </Badge>
    );
  }
  return (
    <Badge variant="destructive">
      <XCircle className="h-3 w-3" /> {status}
    </Badge>
  );
}

export default function DashboardPage() {
  const [documents, setDocuments] = useState<DocumentDto[]>([]);
  const [conversations, setConversations] = useState<ConversationSummaryDto[]>([]);
  const [health, setHealth] = useState<HealthResponseDto | null>(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    try {
      const [docRes, convRes, healthRes] = await Promise.all([
        api.listDocuments(),
        api.listConversations(),
        api.health().catch(() => null),
      ]);
      setDocuments(docRes.documents);
      setConversations(convRes.conversations);
      setHealth(healthRes);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Poll while any document is processing
  useEffect(() => {
    const hasProcessing = documents.some(
      (d) => d.processingStatus === 'processing' || d.processingStatus === 'pending'
    );
    if (!hasProcessing) return;
    const timer = setInterval(() => {
      void api.listDocuments().then((r) => setDocuments(r.documents)).catch(() => {});
    }, 2500);
    return () => clearInterval(timer);
  }, [documents]);

  const readyDocs = documents.filter((d) => d.processingStatus === 'ready');
  const totalPages = readyDocs.reduce((sum, d) => sum + d.pageCount, 0);

  return (
    <AppShell>
      <div className="max-w-6xl mx-auto p-6 lg:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Dashboard</h1>
            <p className="text-sm text-slate-500">
              Upload PDFs, monitor indexing status, and launch cited AI conversations.
            </p>
          </div>
          <Link href="/chat">
            <Button>
              <MessageSquareText className="h-4 w-4" />
              Open Chat Workspace
            </Button>
          </Link>
        </div>

        {health && (!health.services.geminiConfigured || health.services.qdrant !== 'connected') && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3 text-sm text-amber-900">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">Configuration Attention Needed</p>
              <p className="text-xs text-amber-800">
                {!health.services.geminiConfigured &&
                  'GEMINI_API_KEY is not configured in .env—document embeddings and AI answers require a valid Gemini API key. '}
                {health.services.qdrant !== 'connected' &&
                  'Qdrant vector database is unreachable—ensure Docker Compose or Qdrant is running on port 6333.'}
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Total Documents</CardDescription>
              <CardTitle className="text-2xl">{documents.length}</CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-slate-500 flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5 text-blue-600" />
              {readyDocs.length} ready for RAG search
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Indexed Pages</CardDescription>
              <CardTitle className="text-2xl">{totalPages}</CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-slate-500 flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-violet-600" />
              Page-level metadata preserved
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Conversations</CardDescription>
              <CardTitle className="text-2xl">{conversations.length}</CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-slate-500 flex items-center gap-1.5">
              <MessageSquareText className="h-3.5 w-3.5 text-emerald-600" />
              Persistent multi-doc threads
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription>AI Engine</CardDescription>
              <CardTitle className="text-base truncate">
                {health?.models.generationModel ?? 'gemini-3.5-flash-lite'}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-slate-500">
              {health?.services.geminiConfigured ? 'Gemini API configured' : 'API key required'}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Quick PDF Upload</CardTitle>
            <CardDescription>
              Drop one or more PDF files to extract text, tables, and Gemini embeddings.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DocumentUploadZone compact onUploaded={() => void loadData()} />
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Recent Documents</CardTitle>
                <CardDescription>Your latest uploaded PDFs and processing states</CardDescription>
              </div>
              <Link href="/documents" className="text-xs font-medium text-blue-600 hover:underline">
                View all
              </Link>
            </CardHeader>
            <CardContent>
              {loading ? (
                <p className="text-sm text-slate-500">Loading documents...</p>
              ) : documents.length === 0 ? (
                <p className="text-sm text-slate-500 py-4 text-center">
                  No documents uploaded yet. Drop a PDF above to begin.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {documents.slice(0, 5).map((doc) => (
                    <div key={doc.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate text-slate-900">{doc.fileName}</p>
                        <p className="text-xs text-slate-500">
                          {formatBytes(doc.fileSize)} · {doc.pageCount} pages · {formatDate(doc.uploadDate)}
                        </p>
                      </div>
                      <StatusBadge status={doc.processingStatus} />
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Recent Conversations</CardTitle>
                <CardDescription>Resume an existing cited Q&amp;A session</CardDescription>
              </div>
              <Link href="/chat" className="text-xs font-medium text-blue-600 hover:underline">
                Open chat
              </Link>
            </CardHeader>
            <CardContent>
              {loading ? (
                <p className="text-sm text-slate-500">Loading conversations...</p>
              ) : conversations.length === 0 ? (
                <div className="py-4 text-center space-y-2">
                  <p className="text-sm text-slate-500">No conversations yet.</p>
                  <Link href="/chat">
                    <Button variant="outline" size="sm">
                      Ask your first question <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {conversations.slice(0, 5).map((conv) => (
                    <Link
                      key={conv.id}
                      href={`/chat?conversationId=${conv.id}`}
                      className="py-3 flex items-center justify-between gap-3 hover:bg-slate-50 -mx-2 px-2 rounded-lg transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate text-slate-900">{conv.title}</p>
                        <p className="text-xs text-slate-500 truncate">
                          {conv.messageCount} messages · {formatDate(conv.updatedAt)}
                        </p>
                      </div>
                      <ArrowRight className="h-4 w-4 text-slate-400 shrink-0" />
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
