import { ApiError } from '@/services/http';

/**
 * `GET /organization-profiles/main` answers 404 when the singleton MAIN
 * profile has not been provisioned yet. That is a legitimate empty state,
 * not a load failure.
 */
export function isMissingMainProfileError(error: unknown): boolean {
  return error instanceof ApiError && error.statusCode === 404;
}

export interface MainProfileViewState {
  loading: boolean;
  error: string | null;
  hasProfile: boolean;
}

/**
 * Provisioning is offered only to an ADMIN and only for a confirmed missing
 * profile: never while loading, never on an error (500/network/403), and
 * never when a profile already exists.
 */
export function canCreateMainProfile(
  isAdmin: boolean,
  state: MainProfileViewState,
): boolean {
  return isAdmin && !state.loading && !state.error && !state.hasProfile;
}
