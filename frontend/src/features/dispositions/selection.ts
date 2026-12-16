import { CreateDispositionInput, DocumentSummary, UserDirectoryItem } from '@/types';

export interface DispositionSelectionInput {
  documentId: string;
  recipients: UserDirectoryItem[];
  dispositionType: 'FORWARD' | 'NOTE';
  instruction: string;
}

/**
 * Only documents owned by the caller can be disposed: the backend requires
 * ownership even for documents the caller can merely read (e.g. forwarded).
 */
export function selectableDocuments(
  items: DocumentSummary[],
  userId: string | undefined,
): DocumentSummary[] {
  if (!userId) return [];
  return items.filter((item) => item.ownerId === userId);
}

/** Adds a recipient once; the sender can never be added to themselves. */
export function addRecipient(
  current: UserDirectoryItem[],
  candidate: UserDirectoryItem,
  senderId?: string,
): UserDirectoryItem[] {
  if (senderId && candidate.id === senderId) return current;
  if (current.some((recipient) => recipient.id === candidate.id)) return current;
  return [...current, candidate];
}

export function removeRecipient(
  current: UserDirectoryItem[],
  recipientId: string,
): UserDirectoryItem[] {
  return current.filter((recipient) => recipient.id !== recipientId);
}

export function validateDispositionSelection(
  input: DispositionSelectionInput,
): string | null {
  if (!input.documentId) return 'Pilih dokumen terlebih dahulu.';
  if (!input.instruction.trim()) return 'Instruksi wajib diisi.';
  if (input.dispositionType === 'FORWARD' && input.recipients.length === 0) {
    return 'Penerima wajib diisi untuk FORWARD.';
  }
  return null;
}

/** Builds the existing API contract: UUIDs internally, NOTE stays recipient-optional. */
export function buildDispositionPayload(
  input: DispositionSelectionInput,
): CreateDispositionInput {
  const recipientUserIds = input.recipients.map((recipient) => recipient.id);
  return {
    documentId: input.documentId,
    dispositionType: input.dispositionType,
    instruction: input.instruction.trim(),
    ...(recipientUserIds.length > 0 ? { recipientUserIds } : {}),
  };
}
