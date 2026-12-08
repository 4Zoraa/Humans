import { UserRole } from '@prisma/client';

export interface AuthUser {
  id: string;
  username: string;
  role: UserRole;
  sessionId: string;
}

export interface SafeUser {
  id: string;
  username: string;
  role: UserRole;
  accountStatus: string;
  createdAt: Date;
}
