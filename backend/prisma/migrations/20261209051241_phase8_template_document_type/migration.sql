-- AlterTable
ALTER TABLE `document_templates` ADD COLUMN `document_type` ENUM('INCOMING_LETTER', 'OUTGOING_LETTER', 'INTERNAL_LETTER', 'OTHER', 'REPORT', 'ADMINISTRATIVE_DATA') NULL;

-- CreateIndex
CREATE INDEX `document_templates_document_type_idx` ON `document_templates`(`document_type`);
