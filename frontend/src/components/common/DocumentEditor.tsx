import React, { useEffect } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import {
  Bold,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Undo2,
} from 'lucide-react';
import { cn } from '@/utils';
import { toEditorContent } from '@/utils/content';

export interface DocumentEditorProps {
  value: string;
  onChange?: (html: string) => void;
  placeholder?: string;
  editable?: boolean;
  className?: string;
}

interface ToolbarButtonProps {
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  label: string;
  children: React.ReactNode;
}

const ToolbarButton: React.FC<ToolbarButtonProps> = ({
  onClick,
  active = false,
  disabled = false,
  label,
  children,
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-label={label}
    title={label}
    className={cn(
      'inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-40',
      active && 'bg-slate-200 text-slate-900',
    )}
  >
    {children}
  </button>
);

const Toolbar: React.FC<{ editor: Editor }> = ({ editor }) => (
  <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50 px-2 py-1.5 rounded-t-md">
    <ToolbarButton
      label="Tebal"
      active={editor.isActive('bold')}
      onClick={() => editor.chain().focus().toggleBold().run()}
    >
      <Bold className="h-4 w-4" />
    </ToolbarButton>
    <ToolbarButton
      label="Miring"
      active={editor.isActive('italic')}
      onClick={() => editor.chain().focus().toggleItalic().run()}
    >
      <Italic className="h-4 w-4" />
    </ToolbarButton>
    <ToolbarButton
      label="Coret"
      active={editor.isActive('strike')}
      onClick={() => editor.chain().focus().toggleStrike().run()}
    >
      <Strikethrough className="h-4 w-4" />
    </ToolbarButton>
    <span className="mx-1 h-5 w-px bg-slate-200" />
    <ToolbarButton
      label="Judul 1"
      active={editor.isActive('heading', { level: 1 })}
      onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
    >
      <Heading1 className="h-4 w-4" />
    </ToolbarButton>
    <ToolbarButton
      label="Judul 2"
      active={editor.isActive('heading', { level: 2 })}
      onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
    >
      <Heading2 className="h-4 w-4" />
    </ToolbarButton>
    <ToolbarButton
      label="Judul 3"
      active={editor.isActive('heading', { level: 3 })}
      onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
    >
      <Heading3 className="h-4 w-4" />
    </ToolbarButton>
    <span className="mx-1 h-5 w-px bg-slate-200" />
    <ToolbarButton
      label="Daftar berpoin"
      active={editor.isActive('bulletList')}
      onClick={() => editor.chain().focus().toggleBulletList().run()}
    >
      <List className="h-4 w-4" />
    </ToolbarButton>
    <ToolbarButton
      label="Daftar bernomor"
      active={editor.isActive('orderedList')}
      onClick={() => editor.chain().focus().toggleOrderedList().run()}
    >
      <ListOrdered className="h-4 w-4" />
    </ToolbarButton>
    <ToolbarButton
      label="Kutipan"
      active={editor.isActive('blockquote')}
      onClick={() => editor.chain().focus().toggleBlockquote().run()}
    >
      <Quote className="h-4 w-4" />
    </ToolbarButton>
    <ToolbarButton
      label="Garis pemisah"
      onClick={() => editor.chain().focus().setHorizontalRule().run()}
    >
      <Minus className="h-4 w-4" />
    </ToolbarButton>
    <span className="mx-1 h-5 w-px bg-slate-200" />
    <ToolbarButton
      label="Hapus format"
      onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
    >
      <RemoveFormatting className="h-4 w-4" />
    </ToolbarButton>
    <ToolbarButton
      label="Urungkan"
      disabled={!editor.can().undo()}
      onClick={() => editor.chain().focus().undo().run()}
    >
      <Undo2 className="h-4 w-4" />
    </ToolbarButton>
    <ToolbarButton
      label="Ulangi"
      disabled={!editor.can().redo()}
      onClick={() => editor.chain().focus().redo().run()}
    >
      <Redo2 className="h-4 w-4" />
    </ToolbarButton>
  </div>
);

export const DocumentEditor: React.FC<DocumentEditorProps> = ({
  value,
  onChange,
  placeholder = 'Tulis isi dokumen...',
  editable = true,
  className,
}) => {
  const editor = useEditor({
    extensions: [
      StarterKit,
      Placeholder.configure({ placeholder }),
    ],
    content: toEditorContent(value),
    editable,
    onUpdate: ({ editor: current }) => {
      onChange?.(current.getHTML());
    },
  });

  useEffect(() => {
    editor?.setEditable(editable);
  }, [editor, editable]);

  useEffect(() => {
    if (!editor) return;
    const current = editor.getHTML();
    const next = toEditorContent(value);
    if (next !== current) {
      editor.commands.setContent(next, { emitUpdate: false });
    }
  }, [editor, value]);

  if (!editor) {
    return (
      <div
        className={cn(
          'min-h-[16rem] rounded-md border border-slate-300 bg-white',
          className,
        )}
      />
    );
  }

  return (
    <div
      className={cn(
        'rounded-md border border-slate-300 bg-white overflow-hidden',
        className,
      )}
    >
      {editable && <Toolbar editor={editor} />}
      <EditorContent
        editor={editor}
        className="document-editor px-3 py-2 min-h-[14rem] focus:outline-none"
      />
    </div>
  );
};
