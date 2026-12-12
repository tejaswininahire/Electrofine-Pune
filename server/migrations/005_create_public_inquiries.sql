-- Migration: 005_create_public_inquiries.sql
-- Purpose: Creates the public_inquiries table for unauthenticated contact / pickup inquiries.
--          Keeps public visitor inquiries separate from authenticated pickup_requests.

CREATE TABLE IF NOT EXISTS `public_inquiries` (
  `inquiry_id` INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  `full_name` VARCHAR(120) NOT NULL,
  `phone` VARCHAR(20) NOT NULL,
  `email` VARCHAR(255) NULL DEFAULT NULL,
  `address` TEXT NOT NULL,
  `waste_type` VARCHAR(100) NOT NULL,
  `message` TEXT NOT NULL,
  `status` ENUM('new', 'contacted', 'closed') NOT NULL DEFAULT 'new',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`inquiry_id`),
  KEY `idx_public_inquiries_status_created` (`status`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
