-- Migration: 010_add_individual_mobile_verification.sql
-- Target DB: greencycle_db
-- Purpose: Adds mobile verification columns on `users` (`phone_verified`,
--          `phone_verified_at`, `phone_e164`, `phone_verification_required`)
--          and creates `phone_verification_challenges` for tracking Firebase
--          OTP challenge tokens, resend cooldowns, and brute-force lockouts
--          without storing any plaintext OTPs.

ALTER TABLE `users`
  ADD COLUMN IF NOT EXISTS `phone_verified` TINYINT(1) NOT NULL DEFAULT 0 AFTER `phone`,
  ADD COLUMN IF NOT EXISTS `phone_verified_at` DATETIME NULL DEFAULT NULL AFTER `phone_verified`,
  ADD COLUMN IF NOT EXISTS `phone_e164` VARCHAR(20) NULL DEFAULT NULL AFTER `phone_verified_at`,
  ADD COLUMN IF NOT EXISTS `phone_verification_required` TINYINT(1) NOT NULL DEFAULT 0 AFTER `phone_e164`;

ALTER TABLE `users`
  ADD INDEX IF NOT EXISTS `idx_users_phone_e164_verified` (`phone_e164`, `phone_verified`);

CREATE TABLE IF NOT EXISTS `phone_verification_challenges` (
  `challenge_id` INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT(11) NOT NULL,
  `token_hash` CHAR(64) NOT NULL,
  `phone_e164` VARCHAR(20) NOT NULL,
  `otp_sent_at` DATETIME NULL DEFAULT NULL,
  `otp_expires_at` DATETIME NULL DEFAULT NULL,
  `resend_count` INT(11) NOT NULL DEFAULT 0,
  `failed_attempts` INT(11) NOT NULL DEFAULT 0,
  `locked_until` DATETIME NULL DEFAULT NULL,
  `used_at` DATETIME NULL DEFAULT NULL,
  `expires_at` DATETIME NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`challenge_id`),
  UNIQUE KEY `uniq_phone_challenge_token_hash` (`token_hash`),
  KEY `idx_phone_challenge_user` (`user_id`, `used_at`),
  CONSTRAINT `fk_phone_challenge_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
