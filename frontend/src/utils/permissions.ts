export interface OwnedResource {
  ownerId: string;
}

export interface SessionUser {
  id: string;
}

/**
 * Ownership is the only frontend criterion for document management actions.
 * The role is intentionally not considered: an ADMIN who does not own the
 * document gets the same read-only view as any other non-owner, matching the
 * backend ownership policy.
 */
export function isResourceOwner(
  resource: OwnedResource | null | undefined,
  user: SessionUser | null | undefined,
): boolean {
  if (!resource || !user) return false;
  return resource.ownerId === user.id;
}

/** Revision history is owner-only on the backend, so never load it otherwise. */
export function shouldLoadRevisionHistory(isOwner: boolean, editing: boolean): boolean {
  return isOwner && !editing;
}
