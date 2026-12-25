import { SetMetadata } from '@nestjs/common';
import type { Permission } from '@growwvia/types';

export const PERMISSIONS_KEY = 'required_permissions';
export const RequirePermission = (...permissions: Permission[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
