'use client';

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  BookOpen,
  CheckSquare,
  FileText,
  Loader2,
  MessageSquarePlus,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import {
  CitationDto,
  ConversationDto,
  ConversationSummaryDto,
  DocumentDto,
} from '@documind/shared';
import { AppShell } from '@/components/AppShell';
import { FormattedAnswer } from '@/components/FormattedAnswer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, ApiClientError } from '@/lib/api';
import { cn, formatDateTime } from '@/lib/utils';

function ChatWorkspaceInner() {
  const searchParams = useSearchParams();
  const initialConvId = searchParams.get('conversationId');

  const [conversations, setConversations] = useState<ConversationSummaryDto[]>([]);
  const [activeConversation, setActiveConversation] = useState<ConversationDto | null>(null);
  const [documents, setDocuments] = useState<DocumentDto[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [docPickerOpen, setDocPickerOpen] = useState(false);

  const [question, setQuestion] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedQuestion, setFailedQuestion] = useState<string | null>(null);
  const [activeCitations, setActiveCitations] = useState<CitationDto[]>([]);
  const [highlightedChunkId, setHighlightedChunkId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const citationRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const focusCitation = (citations: CitationDto[], chunkId: string) => {
    setActiveCitations(citations);
    setHighlightedChunkId(chunkId);
    setTimeout(() => {
      citationRefs.current[chunkId]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 50);
  };

  const loadSidebarData = useCallback(async () => {
    const [convRes, docRes] = await Promise.all([
      api.listConversations(),
      api.listDocuments({ status: 'ready' }),
    ]);
    setConversations(convRes.conversations);
    setDocuments(docRes.documents);
  }, []);

  const loadConversation = useCallback(async (id: string) => {
    try {
      setError(null);
      const { conversation } = await api.getConversation(id);
      setActiveConversation(conversation);
      setSelectedDocIds(conversation.selectedDocumentIds);
      const lastAssistant = [...conversation.messages]
        .reverse()
        .find((m) => m.role === 'assistant' && m.citations.length > 0);
      setActiveCitations(lastAssistant?.citations ?? []);
      setHighlightedChunkId(lastAssistant?.citations[0]?.chunkId ?? null);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load conversation.');
    }
  }, []);

  useEffect(() => {
    void loadSidebarData().then(() => {
      if (initialConvId) {
        void loadConversation(initialConvId);
      }
    });
  }, [initialConvId, loadSidebarData, loadConversation]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConversation?.messages.length, sending]);

  const startNewChat = () => {
    setActiveConversation(null);
    setActiveCitations([]);
    setHighlightedChunkId(null);
    setError(null);
    setFailedQuestion(null);
  };

  const toggleDocSelection = (docId: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  const sendQuestion = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || sending) return;

    setSending(true);
    setError(null);
    setFailedQuestion(null);

    try {
      const res = await api.sendChat({
        question: trimmed,
        ...(activeConversation ? { conversationId: activeConversation.id } : {}),
        ...(selectedDocIds.length > 0 ? { documentIds: selectedDocIds } : {}),
      });

      setQuestion('');
      await Promise.all([loadSidebarData(), loadConversation(res.conversationId)]);
      setActiveCitations(res.assistantMessage.citations);
      setHighlightedChunkId(res.assistantMessage.citations[0]?.chunkId ?? null);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to generate answer.');
      setFailedQuestion(trimmed);
    } finally {
      setSending(false);
    }
  };

  const handleDeleteConversation = async (id: string) => {
    try {
      await api.deleteConversation(id);
      if (activeConversation?.id === id) {
        startNewChat();
      }
      await loadSidebarData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to delete conversation.');
    }
  };

  return (
    <AppShell>
      <div className="h-[calc(100vh-3.5rem)] lg:h-screen flex flex-col lg:flex-row overflow-hidden bg-slate-50">
        {/* Left Conversation Sidebar */}
        <aside className="w-full lg:w-64 border-b lg:border-b-0 lg:border-r border-slate-200 bg-white flex flex-col max-h-52 lg:max-h-none shrink-0">
          <div className="p-3 border-b border-slate-100">
            <Button onClick={startNewChat} className="w-full justify-start" size="sm">
              <MessageSquarePlus className="h-4 w-4" />
              New Conversation
            </Button>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {conversations.length === 0 ? (
              <p className="text-xs text-slate-500 p-3 text-center">No saved conversations yet.</p>
            ) : (
              conversations.map((conv) => {
                const isActive = activeConversation?.id === conv.id;
                return (
                  <div
                    key={conv.id}
                    className={cn(
                      'group flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs cursor-pointer transition-colors',
                      isActive ? 'bg-blue-50 text-blue-800 font-medium' : 'hover:bg-slate-100 text-slate-700'
                    )}
                    onClick={() => void loadConversation(conv.id)}
                  >
                    <div className="min-w-0">
                      <p className="truncate">{conv.title}</p>
                      <p className="text-[11px] text-slate-400">{conv.messageCount} msgs</p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete conversation ${conv.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteConversation(conv.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-red-100 hover:text-red-600 transition-opacity"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Center Chat Area */}
        <section className="flex-1 flex flex-col min-w-0 min-h-0">
          {/* Top Document Scope Bar */}
          <div className="px-4 py-3 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-semibold text-slate-600">Document Scope:</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDocPickerOpen((prev) => !prev)}
              >
                <FileText className="h-3.5 w-3.5" />
                {selectedDocIds.length === 0
                  ? `All Ready PDFs (${documents.length})`
                  : `${selectedDocIds.length} Document(s) Selected`}
              </Button>
              {selectedDocIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedDocIds([])}
                  className="text-xs text-blue-600 hover:underline"
                >
                  Clear filter
                </button>
              )}
            </div>
            <Badge variant="violet">
              <Sparkles className="h-3 w-3" /> Grounded RAG
            </Badge>
          </div>

          {docPickerOpen && (
            <div className="px-4 py-3 bg-slate-100/80 border-b border-slate-200 flex flex-wrap gap-2">
              {documents.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No ready documents available. Upload a PDF on the Documents page first.
                </p>
              ) : (
                documents.map((doc) => {
                  const checked = selectedDocIds.includes(doc.id);
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => toggleDocSelection(doc.id)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors',
                        checked
                          ? 'border-blue-500 bg-blue-50 text-blue-800 font-medium'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      )}
                    >
                      {checked ? (
                        <CheckSquare className="h-3.5 w-3.5 text-blue-600" />
                      ) : (
                        <Square className="h-3.5 w-3.5 text-slate-400" />
                      )}
                      <span className="max-w-[180px] truncate">{doc.fileName}</span>
                    </button>
                  );
                })
              )}
            </div>
          )}

          {/* Message Stream */}
          <div className="flex-1 overflow-y-auto p-4 lg:p-6 space-y-4">
            {!activeConversation || activeConversation.messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-3 py-12">
                <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-blue-600 to-violet-600 text-white flex items-center justify-center shadow-md">
                  <Sparkles className="h-6 w-6" />
                </div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Ask anything across your PDFs
                </h2>
                <p className="text-sm text-slate-500">
                  Answers are generated strictly from your active, authorized document versions with
                  verifiable page citations.
                </p>
              </div>
            ) : (
              activeConversation.messages.map((msg) => (
                <div
                  key={msg.id}
                  className={cn(
                    'flex flex-col max-w-3xl',
                    msg.role === 'user' ? 'ml-auto items-end' : 'mr-auto items-start'
                  )}
                >
                  <div
                    className={cn(
                      'rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm whitespace-pre-wrap',
                      msg.role === 'user'
                        ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white'
                        : 'bg-white border border-slate-200 text-slate-800'
                    )}
                  >
                    {msg.evidenceStatus === 'insufficient_evidence' && (
                      <div className="mb-2 inline-flex items-center gap-1.5 rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                        <ShieldAlert className="h-3 w-3" />
                        Insufficient Document Evidence
                      </div>
                    )}
                    {msg.role === 'assistant' ? (
                      <FormattedAnswer content={msg.content} />
                    ) : (
                      <p>{msg.content}</p>
                    )}

                    {msg.role === 'assistant' && msg.citations.length > 0 && (
                      <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap gap-1.5">
                        {msg.citations.map((cit, idx) => (
                          <button
                            key={cit.chunkId}
                            type="button"
                            onClick={() => focusCitation(msg.citations, cit.chunkId)}
                            className={cn(
                              'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors',
                              highlightedChunkId === cit.chunkId
                                ? 'border-blue-500 bg-blue-50 text-blue-700'
                                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                            )}
                          >
                            <span>[{idx + 1}]</span>
                            <span className="max-w-[140px] truncate">{cit.documentName}</span>
                            <span className="text-slate-400">p.{cit.pageNumber}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-400 mt-1 px-1">
                    {formatDateTime(msg.createdAt)}
                  </span>
                </div>
              ))
            )}

            {sending && (
              <div className="flex items-center gap-2 text-sm text-slate-500 bg-white border border-slate-200 rounded-xl px-4 py-3 max-w-xs">
                <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                <span>Searching vectors &amp; grounding answer...</span>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 max-w-2xl min-w-0"
              >
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span className="break-words min-w-0">{error}</span>
                </div>
                {failedQuestion && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void sendQuestion(failedQuestion)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Retry
                  </Button>
                )}
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendQuestion(question);
            }}
            className="p-4 border-t border-slate-200 bg-white flex items-center gap-2"
          >
            <Input
              placeholder="Ask a question grounded in your selected PDFs..."
              value={question}
              disabled={sending}
              onChange={(e) => setQuestion(e.target.value)}
            />
            <Button type="submit" disabled={sending || !question.trim()}>
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              <span className="hidden sm:inline">Send</span>
            </Button>
          </form>
        </section>

        {/* Right Source Inspection Panel */}
        <aside className="w-full lg:w-80 border-t lg:border-t-0 lg:border-l border-slate-200 bg-white flex flex-col max-h-64 lg:max-h-none shrink-0">
          <div className="p-4 border-b border-slate-100 flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-blue-600" />
            <h2 className="text-sm font-semibold text-slate-900">Source Citations</h2>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {activeCitations.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-8">
                Citations and verbatim source excerpts from retrieved document pages will appear
                here.
              </p>
            ) : (
              activeCitations.map((cit, idx) => {
                const highlighted = highlightedChunkId === cit.chunkId;
                return (
                  <div
                    key={cit.chunkId}
                    ref={(el) => {
                      citationRefs.current[cit.chunkId] = el;
                    }}
                    onClick={() => setHighlightedChunkId(cit.chunkId)}
                    className={cn(
                      'rounded-xl border p-3 text-xs space-y-2 cursor-pointer transition-all',
                      highlighted
                        ? 'border-blue-500 bg-blue-50/50 shadow-sm'
                        : 'border-slate-200 bg-slate-50/60 hover:border-slate-300'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 truncate">
                        [{idx + 1}] {cit.documentName}
                      </span>
                      <Badge variant="default">Page {cit.pageNumber}</Badge>
                    </div>
                    <p className="text-slate-700 leading-relaxed bg-white rounded-lg border border-slate-100 p-2.5">
                      &ldquo;{cit.excerpt}&rdquo;
                    </p>
                    <p className="text-[10px] text-slate-400 truncate">
                      Doc ID: {cit.documentId} · Chunk #{cit.chunkIndex}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </aside>
      </div>
    </AppShell>
  );
}

export default function ChatPage() {
  return (
    <Suspense
      fallback={
        <AppShell>
          <div className="p-8 text-sm text-slate-500">Loading chat workspace...</div>
        </AppShell>
      }
    >
      <ChatWorkspaceInner />
    </Suspense>
  );
}
