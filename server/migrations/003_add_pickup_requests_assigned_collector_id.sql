-- Proposed Migration: 003_add_pickup_requests_assigned_collector_id.sql
-- Status: PENDING APPROVAL (NOT EXECUTED)
-- Target Database: Development greencycle_db ONLY
-- Purpose: Adds a foreign-key-backed collector user assignment column
--          (assigned_collector_id -> users.user_id) to pickup_requests while
--          preserving the legacy assigned_to column for PHP compatibility.

ALTER TABLE `pickup_requests`
  ADD COLUMN `assigned_collector_id` INT(11) NULL DEFAULT NULL AFTER `assigned_to`,
  ADD KEY `idx_pickup_requests_assigned_collector_id` (`assigned_collector_id`),
  ADD CONSTRAINT `fk_pickup_requests_assigned_collector`
    FOREIGN KEY (`assigned_collector_id`) REFERENCES `users` (`user_id`)
    ON DELETE SET NULL
    ON UPDATE CASCADE;
