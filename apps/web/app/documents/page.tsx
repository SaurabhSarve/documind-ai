'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  History,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { DocumentDto } from '@documind/shared';
import { AppShell } from '@/components/AppShell';
import { DocumentUploadZone } from '@/components/DocumentUploadZone';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api, ApiClientError } from '@/lib/api';
import { formatBytes, formatDateTime } from '@/lib/utils';

export default function DocumentsPage() {
  const [documents, setDocuments] = useState<DocumentDto[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDoc, setSelectedDoc] = useState<DocumentDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DocumentDto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [versionUploadingId, setVersionUploadingId] = useState<string | null>(null);
  const versionInputRef = useRef<HTMLInputElement | null>(null);
  const [versionTargetId, setVersionTargetId] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<DocumentDto | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const fetchDocuments = useCallback(async (searchTerm = search) => {
    try {
      setError(null);
      const res = await api.listDocuments(searchTerm ? { search: searchTerm } : undefined);
      setDocuments(res.documents);
      setSelectedDoc((prev) =>
        prev ? (res.documents.find((d) => d.id === prev.id) ?? null) : null
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load documents.');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchDocuments(search);
    }, 200);
    return () => clearTimeout(timer);
  }, [search, fetchDocuments]);

  // Poll automatically while any document or version is processing
  useEffect(() => {
    const hasProcessing = documents.some(
      (d) =>
        d.processingStatus === 'processing' ||
        d.processingStatus === 'pending' ||
        d.versionHistory.some((v) => v.status === 'processing')
    );
    if (!hasProcessing) return;
    const timer = setInterval(() => {
      void fetchDocuments(search);
    }, 2000);
    return () => clearInterval(timer);
  }, [documents, search, fetchDocuments]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      await api.deleteDocument(deleteTarget.id);
      if (selectedDoc?.id === deleteTarget.id) {
        setSelectedDoc(null);
      }
      setDeleteTarget(null);
      await fetchDocuments(search);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to delete document.');
    } finally {
      setDeleting(false);
    }
  };

  const closePreview = () => {
    if (previewBlobUrl) {
      URL.revokeObjectURL(previewBlobUrl);
    }
    setPreviewBlobUrl(null);
    setPreviewDoc(null);
  };

  const openPreview = async (doc: DocumentDto) => {
    if (previewBlobUrl) {
      URL.revokeObjectURL(previewBlobUrl);
      setPreviewBlobUrl(null);
    }
    setPreviewDoc(doc);
    setPreviewLoading(true);
    setError(null);
    try {
      const url = await api.fetchDocumentBlobUrl(doc.id);
      setPreviewBlobUrl(url);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load PDF preview.');
      setPreviewDoc(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleVersionFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !versionTargetId) return;
    setVersionUploadingId(versionTargetId);
    setError(null);
    try {
      const { document } = await api.uploadNewVersion(versionTargetId, file);
      setSelectedDoc(document);
      await fetchDocuments(search);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to upload new version.');
    } finally {
      setVersionUploadingId(null);
      setVersionTargetId(null);
      if (versionInputRef.current) versionInputRef.current.value = '';
    }
  };

  return (
    <AppShell>
      <div className="max-w-6xl mx-auto p-6 lg:p-8 space-y-6">
        <input
          ref={versionInputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => void handleVersionFileChange(e)}
        />

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Document Library</h1>
            <p className="text-sm text-slate-500">
              Manage PDFs, inspect extraction metadata, upload new versions, or delete documents.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void fetchDocuments(search)}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Upload PDF Documents</CardTitle>
            <CardDescription>
              Files are validated, parsed page-by-page, chunked, embedded with Gemini, and stored in Qdrant.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DocumentUploadZone onUploaded={() => void fetchDocuments(search)} />
          </CardContent>
        </Card>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
              <Input
                placeholder="Search documents by filename..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>

            {loading ? (
              <Card className="p-8 text-center text-sm text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2" />
                Loading your document library...
              </Card>
            ) : documents.length === 0 ? (
              <Card className="p-10 text-center space-y-2">
                <FileText className="h-8 w-8 text-slate-400 mx-auto" />
                <p className="text-sm font-medium text-slate-900">No matching documents</p>
                <p className="text-xs text-slate-500">
                  {search
                    ? 'Try clearing your search query.'
                    : 'Upload your first PDF above to start building your knowledge base.'}
                </p>
              </Card>
            ) : (
              <div className="space-y-3">
                {documents.map((doc) => {
                  const isSelected = selectedDoc?.id === doc.id;
                  const isUploadingVer = versionUploadingId === doc.id;
                  return (
                    <Card
                      key={doc.id}
                      className={`p-4 transition-all cursor-pointer ${
                        isSelected ? 'ring-2 ring-blue-500 border-blue-200' : 'hover:border-slate-300'
                      }`}
                      onClick={() => setSelectedDoc(doc)}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="h-10 w-10 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                            <FileText className="h-5 w-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 truncate">
                              {doc.fileName}
                            </p>
                            <p className="text-xs text-slate-500">
                              {formatBytes(doc.fileSize)} · {doc.pageCount} pages · {doc.chunkCount} chunks · v
                              {doc.versionHistory.length}
                            </p>
                            {doc.errorMessage && (
                              <p className="text-xs text-red-600 mt-1">{doc.errorMessage}</p>
                            )}
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-2 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {doc.processingStatus === 'ready' && (
                            <Badge variant="success">
                              <CheckCircle2 className="h-3 w-3" /> Ready
                            </Badge>
                          )}
                          {(doc.processingStatus === 'processing' ||
                            doc.processingStatus === 'pending') && (
                            <Badge variant="warning">
                              <Clock className="h-3 w-3 animate-spin" /> Processing
                            </Badge>
                          )}
                          {doc.processingStatus === 'failed' && (
                            <Badge variant="destructive">
                              <XCircle className="h-3 w-3" /> Failed
                            </Badge>
                          )}

                          <Button
                            size="sm"
                            variant="outline"
                            title="Preview PDF"
                            onClick={() => void openPreview(doc)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Preview</span>
                          </Button>

                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isUploadingVer}
                            title="Upload new version"
                            onClick={() => {
                              setVersionTargetId(doc.id);
                              versionInputRef.current?.click();
                            }}
                          >
                            {isUploadingVer ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Upload className="h-3.5 w-3.5" />
                            )}
                            <span className="hidden sm:inline">New Version</span>
                          </Button>

                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Delete ${doc.fileName}`}
                            className="text-slate-500 hover:text-red-600 hover:bg-red-50"
                            onClick={() => setDeleteTarget(doc)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>

          {/* Document Details & Version History Panel */}
          <div>
            <Card className="sticky top-6">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <History className="h-4 w-4 text-blue-600" />
                  Document Details &amp; Versions
                </CardTitle>
                <CardDescription>
                  Select a document to inspect metadata and version history.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {!selectedDoc ? (
                  <p className="text-xs text-slate-500 py-6 text-center">
                    Click any document card on the left to view its active version ID and history.
                  </p>
                ) : (
                  <div className="space-y-4">
                    <div className="space-y-1.5 text-xs">
                      <p className="font-semibold text-sm text-slate-900 break-all">
                        {selectedDoc.fileName}
                      </p>
                      <p className="text-slate-500">
                        <span className="font-medium text-slate-700">Document ID:</span>{' '}
                        <code className="bg-slate-100 px-1 py-0.5 rounded">{selectedDoc.id}</code>
                      </p>
                      <p className="text-slate-500">
                        <span className="font-medium text-slate-700">Active Version:</span>{' '}
                        <code className="bg-slate-100 px-1 py-0.5 rounded">
                          {selectedDoc.activeVersionId.slice(0, 12)}...
                        </code>
                      </p>
                      <p className="text-slate-500">
                        <span className="font-medium text-slate-700">Uploaded:</span>{' '}
                        {formatDateTime(selectedDoc.uploadDate)}
                      </p>
                    </div>

                    <div className="space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Version History
                      </p>
                      <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                        {[...selectedDoc.versionHistory]
                          .sort((a, b) => b.versionNumber - a.versionNumber)
                          .map((ver) => (
                            <div
                              key={ver.versionId}
                              className="rounded-lg border border-slate-200 p-2.5 text-xs space-y-1 bg-slate-50/70"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-slate-900">
                                  v{ver.versionNumber} · {ver.fileName}
                                </span>
                                <Badge
                                  variant={
                                    ver.status === 'ready'
                                      ? 'success'
                                      : ver.status === 'superseded'
                                        ? 'muted'
                                        : ver.status === 'processing'
                                          ? 'warning'
                                          : 'destructive'
                                  }
                                >
                                  {ver.versionId === selectedDoc.activeVersionId
                                    ? 'Active'
                                    : ver.status}
                                </Badge>
                              </div>
                              <p className="text-slate-500">
                                {ver.pageCount} pages · {ver.chunkCount} chunks ·{' '}
                                {formatBytes(ver.fileSize)}
                              </p>
                              {ver.ocrPagesCount > 0 && (
                                <p className="text-blue-700">
                                  OCR applied to {ver.ocrPagesCount} page(s)
                                </p>
                              )}
                              {ver.errorMessage && (
                                <p className="text-red-600">{ver.errorMessage}</p>
                              )}
                            </div>
                          ))}
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>

        {/* PDF Preview Modal */}
        {previewDoc && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="preview-modal-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          >
            <Card className="w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden">
              <CardHeader className="flex flex-row items-center justify-between py-3 px-5 border-b border-slate-100 shrink-0">
                <div className="min-w-0">
                  <CardTitle id="preview-modal-title" className="truncate">
                    {previewDoc.fileName}
                  </CardTitle>
                  <CardDescription className="text-xs">
                    {previewDoc.pageCount} pages · {formatBytes(previewDoc.fileSize)}
                  </CardDescription>
                </div>
                <button
                  type="button"
                  aria-label="Close PDF preview"
                  onClick={closePreview}
                  className="p-1.5 rounded-md hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </CardHeader>
              <div className="flex-1 bg-slate-100 flex items-center justify-center overflow-hidden">
                {previewLoading ? (
                  <div className="flex items-center gap-2 text-sm text-slate-600">
                    <Loader2 className="h-4 w-4 animate-spin" /> Loading PDF preview...
                  </div>
                ) : previewBlobUrl ? (
                  <iframe
                    src={previewBlobUrl}
                    title={`Preview of ${previewDoc.fileName}`}
                    className="w-full h-full border-0"
                  />
                ) : null}
              </div>
            </Card>
          </div>
        )}

        {/* Delete Confirmation Modal */}
        {deleteTarget && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-modal-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          >
            <Card className="w-full max-w-md">
              <CardHeader className="flex flex-row items-start justify-between">
                <div>
                  <CardTitle id="delete-modal-title">Delete Document?</CardTitle>
                  <CardDescription className="mt-1">
                    This permanently deletes <strong>{deleteTarget.fileName}</strong>, all version
                    files, metadata, and associated Qdrant vectors.
                  </CardDescription>
                </div>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="p-1 rounded-md hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </CardHeader>
              <CardContent className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={deleting}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => void handleConfirmDelete()}
                  disabled={deleting}
                >
                  {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
                  Delete Permanently
                </Button>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}
