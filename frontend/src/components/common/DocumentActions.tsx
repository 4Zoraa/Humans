import React from 'react';
import { Button } from './Button';

export interface DocumentActionsProps {
  isOwner: boolean;
  editing: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onSaveTemplate: () => void;
  onPrint: () => void;
  onBack: () => void;
}

/**
 * Document header actions. Owner-only mutations are never rendered for other
 * readers (including admins); the backend remains the security boundary.
 */
export const DocumentActions: React.FC<DocumentActionsProps> = ({
  isOwner,
  editing,
  onEdit,
  onDelete,
  onSaveTemplate,
  onPrint,
  onBack,
}) => {
  return (
    <div className="flex gap-2 flex-wrap">
      {!editing && (
        <>
          {isOwner && (
            <Button variant="outline" onClick={onEdit}>
              Edit
            </Button>
          )}
          {isOwner && (
            <Button variant="outline" onClick={onSaveTemplate}>
              Simpan sebagai Template
            </Button>
          )}
          {isOwner && (
            <Button variant="secondary" onClick={onDelete}>
              Hapus
            </Button>
          )}
          <Button variant="outline" onClick={onPrint}>
            Cetak / PDF
          </Button>
        </>
      )}
      <Button variant="ghost" onClick={onBack}>
        Kembali
      </Button>
    </div>
  );
};
