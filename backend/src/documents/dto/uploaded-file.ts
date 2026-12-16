/**
 * Structural shape of a multer memory-storage upload.
 * Declared locally so the backend does not need @types/multer.
 */
export interface UploadedFile {
  originalname?: string;
  mimetype?: string;
  size?: number;
  buffer: Buffer;
}
