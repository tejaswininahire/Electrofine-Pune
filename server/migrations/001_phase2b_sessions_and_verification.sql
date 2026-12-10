-- Migration: 001_phase2b_sessions_and_verification.sql
-- Target DB: greencycle_db (DEVELOPMENT ONLY)
-- Safe / Idempotent for MariaDB 10.4.32+
-- Matches express-mysql-session v3.0.3 schema.sql

CREATE TABLE IF NOT EXISTS `sessions` (
  `session_id` varchar(128) COLLATE utf8mb4_bin NOT NULL,
  `expires` int(11) unsigned NOT NULL,
  `data` mediumtext COLLATE utf8mb4_bin,
  PRIMARY KEY (`session_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

ALTER TABLE `users`
  ADD COLUMN IF NOT EXISTS `verification_token_expires` DATETIME NULL DEFAULT NULL
  AFTER `verification_token`;
