-- Migration: 006_add_public_inquiries_audit_fields.sql
-- Purpose: Adds updated_by and updated_at audit columns to public_inquiries
--          so management status updates record who updated an inquiry and when.

ALTER TABLE `public_inquiries`
  ADD COLUMN `updated_by` INT(11) NULL DEFAULT NULL AFTER `status`,
  ADD COLUMN `updated_at` TIMESTAMP NULL DEFAULT NULL AFTER `updated_by`,
  ADD KEY `idx_public_inquiries_updated_by` (`updated_by`),
  ADD CONSTRAINT `fk_public_inquiries_updated_by`
    FOREIGN KEY (`updated_by`) REFERENCES `users` (`user_id`) ON DELETE SET NULL;
