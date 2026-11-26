import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Reflector } from '@nestjs/core';
import { TenantOwnershipGuard, TENANT_RESOURCE_KEY } from './tenant-ownership.guard.js';
import { Role } from '../../auth/enums/role.enum.js';
import { ForbiddenException } from '@nestjs/common';

describe('TenantOwnershipGuard — Multi-Identity & IDOR Isolation', () => {
  let guard: TenantOwnershipGuard;
  let reflector: Reflector;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new TenantOwnershipGuard(reflector);
  });

  const createMockContext = (user: any, params: any = {}, body: any = {}, query: any = {}) => {
    return {
      switchToHttp: () => ({
        getRequest: () => ({
          user,
          params,
          body,
          query,
        }),
      }),
      getHandler: () => ({}),
      getClass: () => ({}),
    } as any;
  };

  it('should allow request when no ownership metadata is present', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);
    const context = createMockContext({ id: 'user-1' });
    expect(guard.canActivate(context)).toBe(true);
  });

  it('should throw ForbiddenException when user is unauthenticated', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue({ paramName: 'userId' });
    const context = createMockContext(null);
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('should allow access if user is SUPER_ADMIN', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue({ paramName: 'userId' });
    const context = createMockContext({ id: 'admin-1', role: Role.SUPER_ADMIN }, { userId: 'other-user' });
    expect(guard.canActivate(context)).toBe(true);
  });

  it('should allow access if user is ADMIN', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue({ paramName: 'userId' });
    const context = createMockContext({ id: 'admin-2', role: Role.ADMIN }, { userId: 'managed-tenant' });
    expect(guard.canActivate(context)).toBe(true);
  });

  it('should allow access when User A accesses their own resource', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue({ paramName: 'userId' });
    const context = createMockContext({ id: 'user-a-111', role: Role.TRAVELLER }, { userId: 'user-a-111' });
    expect(guard.canActivate(context)).toBe(true);
  });

  it('should block IDOR: User A attempting to access User B resource (URL param)', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue({ paramName: 'userId' });
    const context = createMockContext({ id: 'user-a-111', role: Role.TRAVELLER }, { userId: 'user-b-222' });
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('should block IDOR: User A attempting to modify User B resource (Request Body)', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue({ paramName: 'userId' });
    const context = createMockContext({ id: 'user-a-111', role: Role.TRAVELLER }, {}, { userId: 'user-b-222' });
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('should block IDOR: Business A (Hotel A) attempting to access Business B (Hotel B) data', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue({ paramName: 'ownerId' });
    const context = createMockContext({ id: 'business-a-owner', role: Role.HOTEL_OWNER }, { ownerId: 'business-b-owner' });
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('should block IDOR: Business A attempting to update Business B data via body tampering', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue({ paramName: 'ownerId' });
    const context = createMockContext({ id: 'business-a-owner', role: Role.HOTEL_OWNER }, {}, { ownerId: 'business-b-owner' });
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('should block IDOR: Staff member attempting to access unrelated business tenant', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue({ paramName: 'userId' });
    const context = createMockContext({ id: 'staff-1', role: Role.HOTEL_STAFF }, { userId: 'other-hotel-owner' });
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('should block IDOR: Attacker supplying target ownerId via query string', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue({ paramName: 'ownerId' });
    const context = createMockContext({ id: 'attacker-1', role: Role.TRAVELLER }, {}, {}, { ownerId: 'victim-owner' });
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });
});
