-- CreateTable
CREATE TABLE `user_preferences` (
    `user_id` CHAR(36) NOT NULL,
    `theme` VARCHAR(16) NOT NULL DEFAULT 'light',
    `locale` VARCHAR(8) NOT NULL DEFAULT 'id',
    `density` VARCHAR(16) NOT NULL DEFAULT 'comfortable',
    `in_app_notifications` BOOLEAN NOT NULL DEFAULT true,
    `notify_disposition_received` BOOLEAN NOT NULL DEFAULT true,
    `notify_disposition_updated` BOOLEAN NOT NULL DEFAULT true,
    `notify_document_shared` BOOLEAN NOT NULL DEFAULT true,
    `notify_system_notice` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `user_preferences` ADD CONSTRAINT `user_preferences_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
