-- Migration: 009_create_notification_reads.sql
-- Target DB: greencycle_db
-- Purpose: Tracks per-user read status for shared staff/admin notifications
--          (recipient_user_id IS NULL AND is_for_admin = 1) so reading a notification
--          by one manager/admin/collector does not mark it read for other users.

CREATE TABLE IF NOT EXISTS `notification_reads` (
  `id` INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  `notification_id` INT(10) UNSIGNED NOT NULL,
  `user_id` INT(11) NOT NULL,
  `read_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_notif_read_user` (`notification_id`, `user_id`),
  KEY `idx_notif_read_user` (`user_id`),
  CONSTRAINT `fk_notif_reads_notification`
    FOREIGN KEY (`notification_id`) REFERENCES `notifications` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_notif_reads_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
