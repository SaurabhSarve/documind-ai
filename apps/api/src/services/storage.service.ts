import fs from 'fs/promises';
import path from 'path';
import { env } from '../config/env';
import { AppError } from '../utils/AppError';

export interface StorageProvider {
  save(key: string, data: Buffer): Promise<string>;
  read(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
  deletePrefix(prefix: string): Promise<void>;
}

export function sanitizeFileName(fileName: string): string {
  const base = path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.length > 0 ? base.slice(0, 180) : 'document.pdf';
}

export class LocalStorageProvider implements StorageProvider {
  private readonly baseDir: string;

  constructor(baseDir: string = env.UPLOAD_DIRECTORY) {
    this.baseDir = path.resolve(baseDir);
  }

  private resolveSafePath(key: string): string {
    const normalizedKey = key.replace(/^[/\\]+/, '');
    const resolved = path.resolve(this.baseDir, normalizedKey);
    const baseWithSep = this.baseDir.endsWith(path.sep) ? this.baseDir : `${this.baseDir}${path.sep}`;
    if (!resolved.startsWith(baseWithSep) && resolved !== this.baseDir) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid storage path.');
    }
    return resolved;
  }

  async save(key: string, data: Buffer): Promise<string> {
    const targetPath = this.resolveSafePath(key);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, data);
    return key.replace(/\\/g, '/');
  }

  async read(key: string): Promise<Buffer> {
    const targetPath = this.resolveSafePath(key);
    return fs.readFile(targetPath);
  }

  async delete(key: string): Promise<void> {
    const targetPath = this.resolveSafePath(key);
    try {
      await fs.unlink(targetPath);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw err;
      }
    }
  }

  async exists(key: string): Promise<boolean> {
    const targetPath = this.resolveSafePath(key);
    try {
      await fs.access(targetPath);
      return true;
    } catch {
      return false;
    }
  }

  async deletePrefix(prefix: string): Promise<void> {
    const targetDir = this.resolveSafePath(prefix);
    try {
      await fs.rm(targetDir, { recursive: true, force: true });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw err;
      }
    }
  }
}

export class S3StorageProvider implements StorageProvider {
  async save(): Promise<string> {
    throw new AppError(500, 'INTERNAL_ERROR', 'S3 storage provider is not configured in this environment.');
  }
  async read(): Promise<Buffer> {
    throw new AppError(500, 'INTERNAL_ERROR', 'S3 storage provider is not configured in this environment.');
  }
  async delete(): Promise<void> {
    throw new AppError(500, 'INTERNAL_ERROR', 'S3 storage provider is not configured in this environment.');
  }
  async exists(): Promise<boolean> {
    return false;
  }
  async deletePrefix(): Promise<void> {
    throw new AppError(500, 'INTERNAL_ERROR', 'S3 storage provider is not configured in this environment.');
  }
}

let storageInstance: StorageProvider =
  env.STORAGE_PROVIDER === 's3' ? new S3StorageProvider() : new LocalStorageProvider();

export function getStorageProvider(): StorageProvider {
  return storageInstance;
}

export function setStorageProvider(provider: StorageProvider): void {
  storageInstance = provider;
}
