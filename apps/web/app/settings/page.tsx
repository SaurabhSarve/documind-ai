'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, Cpu, Database, LogOut, ShieldCheck, User, XCircle } from 'lucide-react';
import { HealthResponseDto } from '@documind/shared';
import { AppShell } from '@/components/AppShell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

export default function SettingsPage() {
  const { user, logout } = useAuth();
  const [health, setHealth] = useState<HealthResponseDto | null>(null);

  useEffect(() => {
    void api.health().then(setHealth).catch(() => {});
  }, []);

  return (
    <AppShell>
      <div className="max-w-4xl mx-auto p-6 lg:p-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Settings</h1>
          <p className="text-sm text-slate-500">
            Manage your account session and inspect backend AI/database connectivity.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <User className="h-4 w-4 text-blue-600" /> Account Profile
            </CardTitle>
            <CardDescription>Authenticated via secure HTTP-only JWT cookie.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {user && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-xs text-slate-500">Name</p>
                  <p className="font-medium text-slate-900">{user.name}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Email</p>
                  <p className="font-medium text-slate-900">{user.email}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">User ID</p>
                  <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">{user.id}</code>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Account Created</p>
                  <p className="font-medium text-slate-900">{formatDateTime(user.createdAt)}</p>
                </div>
              </div>
            )}

            <div className="pt-2">
              <Button variant="outline" onClick={() => void logout()}>
                <LogOut className="h-4 w-4" /> Sign out of this session
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Database className="h-4 w-4 text-violet-600" /> System &amp; AI Configuration
            </CardTitle>
            <CardDescription>
              Live service health and configured Gemini models (API keys never leave the backend).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {!health ? (
              <p className="text-slate-500">Checking backend health...</p>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between py-2 border-b border-slate-100">
                  <span>MongoDB</span>
                  <Badge variant={health.services.mongodb === 'connected' ? 'success' : 'destructive'}>
                    {health.services.mongodb === 'connected' ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : (
                      <XCircle className="h-3 w-3" />
                    )}
                    {health.services.mongodb}
                  </Badge>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-slate-100">
                  <span>Qdrant Vector Database</span>
                  <Badge variant={health.services.qdrant === 'connected' ? 'success' : 'destructive'}>
                    {health.services.qdrant === 'connected' ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : (
                      <XCircle className="h-3 w-3" />
                    )}
                    {health.services.qdrant}
                  </Badge>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-slate-100">
                  <span>Gemini API Key</span>
                  <Badge variant={health.services.geminiConfigured ? 'success' : 'warning'}>
                    <ShieldCheck className="h-3 w-3" />
                    {health.services.geminiConfigured ? 'Configured' : 'Missing in .env'}
                  </Badge>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-slate-100">
                  <span className="flex items-center gap-1.5">
                    <Cpu className="h-3.5 w-3.5 text-slate-400" /> Embedding Model
                  </span>
                  <code className="text-xs bg-slate-100 px-2 py-0.5 rounded">
                    {health.models.embeddingModel}
                  </code>
                </div>
                <div className="flex items-center justify-between py-2">
                  <span className="flex items-center gap-1.5">
                    <Cpu className="h-3.5 w-3.5 text-slate-400" /> Generation Model
                  </span>
                  <code className="text-xs bg-slate-100 px-2 py-0.5 rounded">
                    {health.models.generationModel}
                  </code>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
