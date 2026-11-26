import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { PrismaService } from './prisma.service.js';

describe('PrismaService', () => {
  let service: PrismaService;
  const originalEnv = process.env.NODE_ENV;

  beforeEach(() => {
    service = new PrismaService();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
  });

  it('should successfully connect in onModuleInit', async () => {
    const connectSpy = vi.spyOn(service, '$connect').mockResolvedValue(undefined);

    await expect(service.onModuleInit()).resolves.toBeUndefined();
    expect(connectSpy).toHaveBeenCalledTimes(1);
  });

  it('should not throw in development when $connect fails', async () => {
    process.env.NODE_ENV = 'development';
    vi.spyOn(service, '$connect').mockRejectedValue(new Error('Connection refused'));

    await expect(service.onModuleInit()).resolves.toBeUndefined();
  });

  it('should fail fast and throw in production when $connect fails', async () => {
    process.env.NODE_ENV = 'production';
    vi.spyOn(service, '$connect').mockRejectedValue(new Error('PostgreSQL timeout'));

    await expect(service.onModuleInit()).rejects.toThrow(/FAIL-FAST/);
  });

  it('should call $disconnect on onModuleDestroy', async () => {
    const disconnectSpy = vi.spyOn(service, '$disconnect').mockResolvedValue(undefined);

    await service.onModuleDestroy();
    expect(disconnectSpy).toHaveBeenCalledTimes(1);
  });

  it('should return true when isHealthy query succeeds', async () => {
    vi.spyOn(service, '$queryRaw').mockResolvedValue([{ '?column?': 1 }] as any);

    const healthy = await service.isHealthy();
    expect(healthy).toBe(true);
  });

  it('should return false when isHealthy query fails', async () => {
    vi.spyOn(service, '$queryRaw').mockRejectedValue(new Error('DB unreachable'));

    const healthy = await service.isHealthy();
    expect(healthy).toBe(false);
  });
});
