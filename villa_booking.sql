-- Cau truc duoc dung lai tu cac truy van cua Villa Booking.
-- Cac villa ben duoi la du lieu mau dung anh co san trong du an.
SET NAMES utf8mb4;
CREATE DATABASE IF NOT EXISTS villa_booking
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE villa_booking;

CREATE TABLE IF NOT EXISTS villa_types (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(150) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  password VARCHAR(255),
  phone VARCHAR(30),
  avatar VARCHAR(512),
  google_id VARCHAR(191) UNIQUE,
  provider VARCHAR(30) NOT NULL DEFAULT 'local',
  role VARCHAR(30) NOT NULL DEFAULT 'customer',
  status VARCHAR(30) NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS villas (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  type_id INT UNSIGNED,
  name VARCHAR(160) NOT NULL,
  slug VARCHAR(190) UNIQUE,
  location VARCHAR(150),
  address VARCHAR(255),
  price_per_night DECIMAL(14,2) UNSIGNED NOT NULL,
  weekend_price DECIMAL(14,2) UNSIGNED,
  max_guests SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  bedrooms SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  bathrooms SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  area DECIMAL(10,2) UNSIGNED,
  description TEXT,
  rules TEXT,
  status VARCHAR(30) NOT NULL DEFAULT 'available',
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at DATETIME,
  FOREIGN KEY (type_id) REFERENCES villa_types (id) ON DELETE SET NULL,
  INDEX villa_status_featured (status, is_featured, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS villa_images (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  villa_id INT UNSIGNED NOT NULL,
  image_url VARCHAR(512) NOT NULL,
  is_main BOOLEAN NOT NULL DEFAULT FALSE,
  FOREIGN KEY (villa_id) REFERENCES villas (id) ON DELETE CASCADE,
  INDEX villa_image_order (villa_id, is_main, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS bookings (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  booking_code VARCHAR(50) NOT NULL,
  user_id INT UNSIGNED,
  villa_id INT UNSIGNED,
  customer_name VARCHAR(150) NOT NULL,
  customer_email VARCHAR(254) NOT NULL,
  customer_phone VARCHAR(30) NOT NULL,
  check_in DATE NOT NULL,
  check_out DATE NOT NULL,
  guests SMALLINT UNSIGNED NOT NULL,
  total_price DECIMAL(14,2) UNSIGNED NOT NULL DEFAULT 0,
  status VARCHAR(30) NOT NULL DEFAULT 'pending',
  payment_status VARCHAR(30) NOT NULL DEFAULT 'unpaid',
  payment_method VARCHAR(30) NOT NULL DEFAULT 'cash',
  note TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL,
  FOREIGN KEY (villa_id) REFERENCES villas (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS booking_villa_history (
  booking_id INT UNSIGNED PRIMARY KEY, villa_name VARCHAR(160), villa_location VARCHAR(150),
  villa_address VARCHAR(255), price_per_night DECIMAL(14,2), weekend_price DECIMAL(14,2),
  max_guests SMALLINT UNSIGNED, bedrooms SMALLINT UNSIGNED, bathrooms SMALLINT UNSIGNED,
  area DECIMAL(10,2), villa_description TEXT, villa_rules TEXT, villa_status VARCHAR(30),
  villa_type_name VARCHAR(100), villa_image VARCHAR(512),
  FOREIGN KEY (booking_id) REFERENCES bookings(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payments (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  booking_id INT UNSIGNED,
  amount DECIMAL(14,2) UNSIGNED NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'unpaid',
  paid_at DATETIME,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (booking_id) REFERENCES bookings (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS contacts (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED,
  full_name VARCHAR(150) NOT NULL,
  email VARCHAR(254) NOT NULL,
  phone VARCHAR(30),
  subject VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'new',
  user_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS conversations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED,
  guest_name VARCHAR(150) NOT NULL,
  guest_email VARCHAR(254),
  guest_phone VARCHAR(30),
  status VARCHAR(30) NOT NULL DEFAULT 'open',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL,
  INDEX conversation_user_status (user_id, status, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS conversation_messages (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  conversation_id INT UNSIGNED NOT NULL,
  sender_type VARCHAR(30) NOT NULL,
  message TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (conversation_id) REFERENCES conversations (id) ON DELETE CASCADE,
  INDEX conversation_message_order (conversation_id, created_at, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS web_sessions (
  id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  payload MEDIUMTEXT NOT NULL,
  expires_at DATETIME NOT NULL,
  INDEX session_expiry (expires_at)
) ENGINE=InnoDB;

START TRANSACTION;

INSERT INTO villa_types (name)
VALUES ('Villa biển'), ('Villa hồ bơi'), ('Villa nghỉ dưỡng')
ON DUPLICATE KEY UPDATE id = id;

INSERT INTO villas (
  type_id, name, slug, location, address, price_per_night, weekend_price,
  max_guests, bedrooms, bathrooms, area, description, is_featured
)
SELECT
  vt.id, demo.name, demo.slug, demo.location, demo.address, demo.price, demo.weekend_price,
  demo.guests, demo.bedrooms, demo.bathrooms, demo.area, demo.description, demo.featured
FROM (
  SELECT 'Villa biển' AS type_name, 'Villa Bình Minh' AS name, 'demo-villa-binh-minh' AS slug,
    'Đà Nẵng' AS location, 'Khu vực Mỹ Khê, Đà Nẵng' AS address,
    2900000 AS price, 3500000 AS weekend_price, 8 AS guests, 4 AS bedrooms,
    3 AS bathrooms, 220 AS area, 'Villa gần biển với sân vườn và phòng khách rộng.' AS description,
    1 AS featured
  UNION ALL SELECT 'Villa hồ bơi', 'Villa Nắng Mai', 'demo-villa-nang-mai',
    'Phú Quốc', 'Khu vực Dương Đông, Phú Quốc', 3400000, 4200000, 10, 5, 4, 270,
    'Villa có hồ bơi riêng và khu sinh hoạt ngoài trời.', 1
  UNION ALL SELECT 'Villa nghỉ dưỡng', 'Villa Thông Xanh', 'demo-villa-thong-xanh',
    'Đà Lạt', 'Khu vực hồ Tuyền Lâm, Đà Lạt', 2500000, 3100000, 8, 4, 3, 200,
    'Villa nghỉ dưỡng với không gian sinh hoạt hướng ra vườn.', 1
  UNION ALL SELECT 'Villa biển', 'Villa Gió Biển', 'demo-villa-gio-bien',
    'Vũng Tàu', 'Khu vực Bãi Sau, Vũng Tàu', 2800000, 3500000, 10, 4, 4, 245,
    'Villa gần bãi biển, có bếp và sân ăn uống ngoài trời.', 0
  UNION ALL SELECT 'Villa hồ bơi', 'Villa Hiên Nắng', 'demo-villa-hien-nang',
    'Hội An', 'Khu vực An Bàng, Hội An', 3100000, 3700000, 8, 4, 3, 230,
    'Villa có hồ bơi, hiên rộng và khu sinh hoạt cho gia đình.', 0
  UNION ALL SELECT 'Villa nghỉ dưỡng', 'Villa Vườn Dừa', 'demo-villa-vuon-dua',
    'Hội An', 'Khu vực Cẩm Thanh, Hội An', 2200000, 2800000, 6, 3, 2, 170,
    'Villa có sân vườn, phù hợp cho nhóm nhỏ và gia đình.', 0
) demo
JOIN villa_types vt ON vt.name = demo.type_name
WHERE NOT EXISTS (SELECT 1 FROM villas v WHERE v.slug = demo.slug);

INSERT INTO villa_images (villa_id, image_url, is_main)
SELECT v.id, CONCAT('/assets/images/property-', demo.image_number, '.jpg'), TRUE
FROM (
  SELECT 'demo-villa-binh-minh' AS slug, '01' AS image_number
  UNION ALL SELECT 'demo-villa-nang-mai', '02'
  UNION ALL SELECT 'demo-villa-thong-xanh', '03'
  UNION ALL SELECT 'demo-villa-gio-bien', '04'
  UNION ALL SELECT 'demo-villa-hien-nang', '05'
  UNION ALL SELECT 'demo-villa-vuon-dua', '06'
) demo
JOIN villas v ON v.slug = demo.slug
WHERE NOT EXISTS (
  SELECT 1 FROM villa_images vi WHERE vi.villa_id = v.id AND vi.is_main = TRUE
);

COMMIT;
