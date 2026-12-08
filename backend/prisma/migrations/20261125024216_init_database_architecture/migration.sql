-- CreateTable
CREATE TABLE `users` (
    `id` CHAR(36) NOT NULL,
    `username` VARCHAR(191) NOT NULL,
    `password_hash` VARCHAR(255) NOT NULL,
    `role` ENUM('ADMIN', 'USER') NOT NULL DEFAULT 'USER',
    `account_status` ENUM('ACTIVE', 'DISABLED', 'DELETED') NOT NULL DEFAULT 'ACTIVE',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,

    UNIQUE INDEX `users_username_key`(`username`),
    INDEX `users_role_idx`(`role`),
    INDEX `users_account_status_idx`(`account_status`),
    INDEX `users_created_at_idx`(`created_at`),
    INDEX `users_deleted_at_idx`(`deleted_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sessions` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `token_hash` VARCHAR(255) NOT NULL,
    `token_family` CHAR(36) NOT NULL,
    `remember_me` BOOLEAN NOT NULL DEFAULT false,
    `user_agent` VARCHAR(512) NULL,
    `ip_address` VARCHAR(45) NULL,
    `device_name` VARCHAR(191) NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `revoked_at` DATETIME(3) NULL,
    `replaced_by_token_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `sessions_token_hash_key`(`token_hash`),
    INDEX `sessions_user_id_idx`(`user_id`),
    INDEX `sessions_token_family_idx`(`token_family`),
    INDEX `sessions_expires_at_idx`(`expires_at`),
    INDEX `sessions_revoked_at_idx`(`revoked_at`),
    INDEX `sessions_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `documents` (
    `id` CHAR(36) NOT NULL,
    `owner_id` CHAR(36) NOT NULL,
    `document_type` ENUM('INCOMING_LETTER', 'OUTGOING_LETTER', 'INTERNAL_LETTER', 'OTHER', 'REPORT', 'ADMINISTRATIVE_DATA') NOT NULL,
    `document_number` VARCHAR(128) NULL,
    `title` VARCHAR(255) NOT NULL,
    `subject` VARCHAR(500) NULL,
    `description` TEXT NULL,
    `content` LONGTEXT NULL,
    `sender_name` VARCHAR(191) NULL,
    `recipient_name` VARCHAR(191) NULL,
    `document_date` DATETIME(3) NULL,
    `received_date` DATETIME(3) NULL,
    `status` ENUM('DRAFT', 'ACTIVE', 'ARCHIVED', 'DELETED') NOT NULL DEFAULT 'DRAFT',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,

    INDEX `documents_owner_id_idx`(`owner_id`),
    INDEX `documents_document_type_idx`(`document_type`),
    INDEX `documents_document_number_idx`(`document_number`),
    INDEX `documents_document_date_idx`(`document_date`),
    INDEX `documents_received_date_idx`(`received_date`),
    INDEX `documents_status_idx`(`status`),
    INDEX `documents_created_at_idx`(`created_at`),
    INDEX `documents_deleted_at_idx`(`deleted_at`),
    INDEX `documents_owner_id_status_deleted_at_idx`(`owner_id`, `status`, `deleted_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `document_files` (
    `id` CHAR(36) NOT NULL,
    `document_id` CHAR(36) NOT NULL,
    `owner_id` CHAR(36) NOT NULL,
    `original_filename` VARCHAR(255) NOT NULL,
    `mime_type` VARCHAR(128) NOT NULL,
    `file_size` BIGINT NOT NULL,
    `storage_provider` ENUM('GOOGLE_DRIVE') NOT NULL DEFAULT 'GOOGLE_DRIVE',
    `external_file_id` VARCHAR(255) NULL,
    `upload_status` ENUM('PENDING', 'UPLOADED', 'FAILED', 'DELETED') NOT NULL DEFAULT 'PENDING',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,

    INDEX `document_files_document_id_idx`(`document_id`),
    INDEX `document_files_owner_id_idx`(`owner_id`),
    INDEX `document_files_external_file_id_idx`(`external_file_id`),
    INDEX `document_files_upload_status_idx`(`upload_status`),
    INDEX `document_files_created_at_idx`(`created_at`),
    INDEX `document_files_deleted_at_idx`(`deleted_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `document_revisions` (
    `id` CHAR(36) NOT NULL,
    `document_id` CHAR(36) NOT NULL,
    `editor_id` CHAR(36) NOT NULL,
    `revision_number` INTEGER NOT NULL,
    `content_snapshot` LONGTEXT NOT NULL,
    `change_summary` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `document_revisions_document_id_idx`(`document_id`),
    INDEX `document_revisions_editor_id_idx`(`editor_id`),
    INDEX `document_revisions_created_at_idx`(`created_at`),
    UNIQUE INDEX `document_revisions_document_id_revision_number_key`(`document_id`, `revision_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `dispositions` (
    `id` CHAR(36) NOT NULL,
    `document_id` CHAR(36) NOT NULL,
    `sender_id` CHAR(36) NOT NULL,
    `recipient_id` CHAR(36) NULL,
    `instruction` TEXT NOT NULL,
    `disposition_type` ENUM('NOTE', 'FORWARD') NOT NULL,
    `status` ENUM('PENDING', 'IN_PROGRESS', 'COMPLETED') NOT NULL DEFAULT 'PENDING',
    `expires_at` DATETIME(3) NULL,
    `revoked_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `dispositions_document_id_idx`(`document_id`),
    INDEX `dispositions_sender_id_idx`(`sender_id`),
    INDEX `dispositions_recipient_id_idx`(`recipient_id`),
    INDEX `dispositions_disposition_type_idx`(`disposition_type`),
    INDEX `dispositions_status_idx`(`status`),
    INDEX `dispositions_created_at_idx`(`created_at`),
    INDEX `dispositions_document_id_recipient_id_revoked_at_idx`(`document_id`, `recipient_id`, `revoked_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `organization_profiles` (
    `id` CHAR(36) NOT NULL,
    `owner_id` CHAR(36) NULL,
    `profile_type` ENUM('MAIN', 'PERSONAL') NOT NULL DEFAULT 'PERSONAL',
    `main_profile_key` VARCHAR(16) NULL,
    `organization_name` VARCHAR(255) NOT NULL,
    `logo_reference` VARCHAR(512) NULL,
    `address` TEXT NULL,
    `phone` VARCHAR(64) NULL,
    `email` VARCHAR(191) NULL,
    `responsible_person` VARCHAR(191) NULL,
    `letterhead_info` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `organization_profiles_main_profile_key_key`(`main_profile_key`),
    INDEX `organization_profiles_owner_id_idx`(`owner_id`),
    INDEX `organization_profiles_profile_type_idx`(`profile_type`),
    INDEX `organization_profiles_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `document_templates` (
    `id` CHAR(36) NOT NULL,
    `owner_id` CHAR(36) NULL,
    `name` VARCHAR(191) NOT NULL,
    `description` TEXT NULL,
    `content` LONGTEXT NOT NULL,
    `is_system_template` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `document_templates_owner_id_idx`(`owner_id`),
    INDEX `document_templates_is_system_template_idx`(`is_system_template`),
    INDEX `document_templates_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notifications` (
    `id` CHAR(36) NOT NULL,
    `recipient_id` CHAR(36) NOT NULL,
    `title` VARCHAR(255) NOT NULL,
    `message` TEXT NOT NULL,
    `notification_type` ENUM('DISPOSITION_RECEIVED', 'DISPOSITION_UPDATED', 'DOCUMENT_SHARED', 'SYSTEM_NOTICE', 'ACCOUNT_NOTICE') NOT NULL,
    `related_document_id` CHAR(36) NULL,
    `read_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `notifications_recipient_id_idx`(`recipient_id`),
    INDEX `notifications_related_document_id_idx`(`related_document_id`),
    INDEX `notifications_notification_type_idx`(`notification_type`),
    INDEX `notifications_read_at_idx`(`read_at`),
    INDEX `notifications_created_at_idx`(`created_at`),
    INDEX `notifications_recipient_id_read_at_idx`(`recipient_id`, `read_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `activity_logs` (
    `id` CHAR(36) NOT NULL,
    `actor_id` CHAR(36) NULL,
    `action` VARCHAR(128) NOT NULL,
    `entity_type` VARCHAR(128) NOT NULL,
    `entity_id` CHAR(36) NULL,
    `metadata` JSON NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `activity_logs_actor_id_idx`(`actor_id`),
    INDEX `activity_logs_action_idx`(`action`),
    INDEX `activity_logs_entity_type_entity_id_idx`(`entity_type`, `entity_id`),
    INDEX `activity_logs_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `login_histories` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NULL,
    `attempted_username` VARCHAR(191) NULL,
    `event_type` ENUM('LOGIN_SUCCESS', 'LOGIN_FAILED', 'LOGOUT', 'LOGOUT_ALL', 'TOKEN_REFRESH', 'PASSWORD_CHANGED') NOT NULL,
    `user_agent` VARCHAR(512) NULL,
    `ip_address` VARCHAR(45) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `login_histories_user_id_idx`(`user_id`),
    INDEX `login_histories_event_type_idx`(`event_type`),
    INDEX `login_histories_attempted_username_created_at_idx`(`attempted_username`, `created_at`),
    INDEX `login_histories_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `import_jobs` (
    `id` CHAR(36) NOT NULL,
    `owner_id` CHAR(36) NOT NULL,
    `status` ENUM('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED') NOT NULL DEFAULT 'PENDING',
    `filename` VARCHAR(255) NOT NULL,
    `result_metadata` JSON NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `completed_at` DATETIME(3) NULL,

    INDEX `import_jobs_owner_id_idx`(`owner_id`),
    INDEX `import_jobs_status_idx`(`status`),
    INDEX `import_jobs_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `export_jobs` (
    `id` CHAR(36) NOT NULL,
    `owner_id` CHAR(36) NOT NULL,
    `status` ENUM('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED') NOT NULL DEFAULT 'PENDING',
    `filename` VARCHAR(255) NULL,
    `result_metadata` JSON NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `completed_at` DATETIME(3) NULL,

    INDEX `export_jobs_owner_id_idx`(`owner_id`),
    INDEX `export_jobs_status_idx`(`status`),
    INDEX `export_jobs_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `sessions` ADD CONSTRAINT `sessions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `documents` ADD CONSTRAINT `documents_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `document_files` ADD CONSTRAINT `document_files_document_id_fkey` FOREIGN KEY (`document_id`) REFERENCES `documents`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `document_files` ADD CONSTRAINT `document_files_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `document_revisions` ADD CONSTRAINT `document_revisions_document_id_fkey` FOREIGN KEY (`document_id`) REFERENCES `documents`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `document_revisions` ADD CONSTRAINT `document_revisions_editor_id_fkey` FOREIGN KEY (`editor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dispositions` ADD CONSTRAINT `dispositions_document_id_fkey` FOREIGN KEY (`document_id`) REFERENCES `documents`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dispositions` ADD CONSTRAINT `dispositions_sender_id_fkey` FOREIGN KEY (`sender_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dispositions` ADD CONSTRAINT `dispositions_recipient_id_fkey` FOREIGN KEY (`recipient_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `organization_profiles` ADD CONSTRAINT `organization_profiles_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `document_templates` ADD CONSTRAINT `document_templates_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_recipient_id_fkey` FOREIGN KEY (`recipient_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_related_document_id_fkey` FOREIGN KEY (`related_document_id`) REFERENCES `documents`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `activity_logs` ADD CONSTRAINT `activity_logs_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `login_histories` ADD CONSTRAINT `login_histories_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `import_jobs` ADD CONSTRAINT `import_jobs_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `export_jobs` ADD CONSTRAINT `export_jobs_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
