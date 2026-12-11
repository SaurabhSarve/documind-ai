'use client';

import React, { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, FileUp, Loader2 } from 'lucide-react';
import { DocumentDto } from '@documind/shared';
import { Button } from '@/components/ui/button';
import { api, ApiClientError } from '@/lib/api';
import { cn } from '@/lib/utils';

interface DocumentUploadZoneProps {
  onUploaded?: (docs: DocumentDto[]) => void;
  compact?: boolean;
}

export function DocumentUploadZone({ onUploaded, compact = false }: DocumentUploadZoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);

    const invalid = files.find((f) => !f.name.toLowerCase().endsWith('.pdf'));
    if (invalid) {
      setError(`"${invalid.name}" is not a PDF file. Only .pdf documents are supported.`);
      return;
    }

    setError(null);
    setSuccessMsg(null);
    setUploading(true);
    setProgress(0);

    try {
      const res = await api.uploadDocuments(files, setProgress);
      setSuccessMsg(
        files.length === 1
          ? `Uploaded "${files[0]!.name}" — indexing in progress.`
          : `Uploaded ${files.length} PDF documents — indexing in progress.`
      );
      if (inputRef.current) inputRef.current.value = '';
      onUploaded?.(res.documents);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to upload PDF.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-3">
      <div
        role="button"
        tabIndex={0}
        aria-label="Upload PDF documents by clicking or dragging files"
        onClick={() => !uploading && inputRef.current?.click()}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !uploading) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void handleFiles(e.dataTransfer.files);
        }}
        className={cn(
          'rounded-xl border-2 border-dashed transition-all cursor-pointer text-center',
          compact ? 'p-5' : 'p-8',
          dragging
            ? 'border-blue-500 bg-blue-50/70'
            : 'border-slate-300 bg-slate-50/60 hover:border-blue-400 hover:bg-blue-50/30',
          uploading && 'pointer-events-none opacity-75'
        )}
      >
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          className="hidden"
          onChange={(e) => void handleFiles(e.target.files)}
        />

        <div className="flex flex-col items-center gap-2.5">
          <div className="h-11 w-11 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
            {uploading ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <FileUp className="h-5 w-5" />
            )}
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900">
              {uploading
                ? `Uploading PDF... ${progress}%`
                : 'Drag & drop PDFs here, or click to browse'}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              Supports multi-file upload, tables, multi-page PDFs, and OCR fallback (max 25 MB each)
            </p>
          </div>
          {!uploading && (
            <Button type="button" variant="outline" size="sm" className="mt-1">
              Select PDF files
            </Button>
          )}
        </div>

        {uploading && (
          <div className="mt-4 max-w-xs mx-auto h-2 rounded-full bg-slate-200 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-blue-600 to-violet-600 transition-all duration-150"
              style={{ width: `${progress}%` }}
            />
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}
    </div>
  );
}
