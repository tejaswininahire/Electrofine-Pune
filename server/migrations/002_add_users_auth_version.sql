-- Proposed Migration: 002_add_users_auth_version.sql
-- Status: PENDING APPROVAL (NOT EXECUTED)
-- Purpose: Enables reliable O(1) session invalidation across all active sessions
--          on password reset, password change, or account suspension without
--          performing unsafe LIKE queries on serialized sessions.data.

ALTER TABLE `users`
  ADD COLUMN IF NOT EXISTS `auth_version` INT(11) UNSIGNED NOT NULL DEFAULT 1
  AFTER `status`;
