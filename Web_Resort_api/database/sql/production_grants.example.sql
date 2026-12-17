-- Production least-privilege grants for Web_Resort_api
-- Matches .env.example production guidance:
--   DB_USERNAME=resort_app
--   DB_PASSWORD=<STRONG_PASSWORD>
--   DB_DATABASE=resort_api
--   DB_HOST=127.0.0.1 (or app private IP — grants must match the client host MySQL sees)
--
-- Run as a DBA on the production MariaDB/MySQL server.
-- Replace placeholders before executing. Do not commit real passwords.

CREATE DATABASE IF NOT EXISTS `resort_api`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

-- App on same host (PHP-FPM / Laravel on loopback)
CREATE USER IF NOT EXISTS 'resort_app'@'127.0.0.1' IDENTIFIED BY '<STRONG_PASSWORD>';

GRANT SELECT, INSERT, UPDATE, DELETE,
      CREATE, ALTER, INDEX, REFERENCES,
      LOCK TABLES, EXECUTE, SHOW VIEW, TRIGGER
  ON `resort_api`.*
  TO 'resort_app'@'127.0.0.1';

-- App on private network host (replace with your app server private IP, e.g. 10.0.1.42)
CREATE USER IF NOT EXISTS 'resort_app'@'<APP_PRIVATE_IP>' IDENTIFIED BY '<STRONG_PASSWORD>';

GRANT SELECT, INSERT, UPDATE, DELETE,
      CREATE, ALTER, INDEX, REFERENCES,
      LOCK TABLES, EXECUTE, SHOW VIEW, TRIGGER
  ON `resort_api`.*
  TO 'resort_app'@'<APP_PRIVATE_IP>';

-- Optional: only if the app truly connects with DB_HOST=localhost (not 127.0.0.1)
-- CREATE USER IF NOT EXISTS 'resort_app'@'localhost' IDENTIFIED BY '<STRONG_PASSWORD>';
-- GRANT SELECT, INSERT, UPDATE, DELETE,
--       CREATE, ALTER, INDEX, REFERENCES,
--       LOCK TABLES, EXECUTE, SHOW VIEW, TRIGGER
--   ON `resort_api`.*
--   TO 'resort_app'@'localhost';

FLUSH PRIVILEGES;

-- Verification (run as resort_app from app host):
--   mysql -h 127.0.0.1 -u resort_app -p resort_api -e "SELECT CURRENT_USER(), DATABASE();"