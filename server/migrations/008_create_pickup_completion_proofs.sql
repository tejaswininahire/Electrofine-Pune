-- Migration: 008_create_pickup_completion_proofs.sql
-- Target DB: greencycle_db
-- Purpose: Stores server-side collector completion proofs (collected weight, photo,
--          optional customer signature, GPS coordinates, remarks, and capture timestamp)
--          linked to pickup_requests for cross-device persistence and manager/admin visibility.

CREATE TABLE IF NOT EXISTS `pickup_completion_proofs` (
  `proof_id` INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  `request_id` INT(10) UNSIGNED NOT NULL,
  `collector_user_id` INT(11) NULL DEFAULT NULL,
  `collected_weight` DECIMAL(10,2) NOT NULL,
  `photo_data_url` MEDIUMTEXT NOT NULL,
  `signature_data_url` MEDIUMTEXT NULL DEFAULT NULL,
  `gps_lat` DECIMAL(10,6) NULL DEFAULT NULL,
  `gps_lng` DECIMAL(10,6) NULL DEFAULT NULL,
  `gps_accuracy` INT(11) NULL DEFAULT NULL,
  `remarks` TEXT NULL DEFAULT NULL,
  `captured_at` DATETIME NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`proof_id`),
  UNIQUE KEY `uniq_completion_proof_request` (`request_id`),
  KEY `idx_completion_proof_collector` (`collector_user_id`),
  CONSTRAINT `fk_completion_proof_request`
    FOREIGN KEY (`request_id`) REFERENCES `pickup_requests` (`request_id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_completion_proof_collector`
    FOREIGN KEY (`collector_user_id`) REFERENCES `users` (`user_id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
