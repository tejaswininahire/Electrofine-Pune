-- Migration: 007_drop_pickup_requests_qr_columns.sql
-- Purpose: Removes QR verification columns and index from pickup_requests
--          following removal of QR code functionality.
-- Note: Preserves 004_add_pickup_requests_qr_token_hash.sql as historical migration.

ALTER TABLE `pickup_requests`
  DROP INDEX `idx_pickup_requests_qr_token_hash`,
  DROP COLUMN `qr_token_expires`,
  DROP COLUMN `qr_token_hash`;
