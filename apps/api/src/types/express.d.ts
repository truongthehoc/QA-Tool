import type { UserRole } from '@it-tool/shared';

export interface AuthUser {
  id: number;
  username: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export {};
