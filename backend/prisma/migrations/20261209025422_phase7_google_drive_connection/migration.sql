-- CreateTable
CREATE TABLE `google_drive_connections` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `connected_email` VARCHAR(255) NULL,
    `folder_id` VARCHAR(255) NULL,
    `encrypted_refresh_token` TEXT NULL,
    `encrypted_access_token` TEXT NULL,
    `access_token_expires_at` DATETIME(3) NULL,
    `scopes` VARCHAR(512) NULL,
    `oauth_state` VARCHAR(128) NULL,
    `oauth_state_expires_at` DATETIME(3) NULL,
    `oauth_state_user_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `google_drive_connections_user_id_key`(`user_id`),
    INDEX `google_drive_connections_user_id_idx`(`user_id`),
    INDEX `google_drive_connections_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `google_drive_connections` ADD CONSTRAINT `google_drive_connections_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
