-- Migration: 004_add_pickup_requests_qr_token_hash.sql
-- Target Database: Development greencycle_db ONLY
-- Purpose: Stores SHA-256 hash of collector QR tokens and expiry timestamp
--          on pickup_requests without storing raw tokens.

ALTER TABLE `pickup_requests`
  ADD COLUMN `qr_token_hash` CHAR(64) NULL DEFAULT NULL AFTER `assigned_collector_id`,
  ADD COLUMN `qr_token_expires` DATETIME NULL DEFAULT NULL AFTER `qr_token_hash`,
  ADD KEY `idx_pickup_requests_qr_token_hash` (`qr_token_hash`);
