USE restaurant_rms;

-- Note: Run `node backend/scripts/seedUsers.js` once if you want freshly hashed passwords,
-- or use the pre-seeded accounts below (Password for all: Admin@1234).
INSERT IGNORE INTO users (name, email, password_hash, role) VALUES
('Executive Admin', 'admin@bistropulse.local', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'admin'),
('Floor Manager', 'staff@bistropulse.local', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'staff'),
('Alex Rivera', 'customer@bistropulse.local', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'customer');

INSERT INTO menu_items (name, category, description, price, is_available, created_by)
SELECT 'Truffle Burrata Bruschetta', 'Appetizers', 'Toasted sourdough, creamy burrata, black truffle oil, heirloom tomatoes.', 12.50, 1, 1
WHERE NOT EXISTS (SELECT 1 FROM menu_items WHERE name = 'Truffle Burrata Bruschetta');

INSERT INTO menu_items (name, category, description, price, is_available, created_by)
SELECT 'Crispy Calamari Rings', 'Appetizers', 'Lightly dusted squid rings served with lemon aioli and marinara.', 13.00, 1, 1
WHERE NOT EXISTS (SELECT 1 FROM menu_items WHERE name = 'Crispy Calamari Rings');

INSERT INTO menu_items (name, category, description, price, is_available, created_by)
SELECT 'Herb-Crusted Salmon', 'Mains', 'Pan-seared Atlantic salmon, garlic asparagus, lemon butter reduction.', 24.90, 1, 1
WHERE NOT EXISTS (SELECT 1 FROM menu_items WHERE name = 'Herb-Crusted Salmon');

INSERT INTO menu_items (name, category, description, price, is_available, created_by)
SELECT 'Wood-Fired Margherita Pizza', 'Mains', 'San Marzano tomato sauce, fresh mozzarella, basil, olive oil.', 17.50, 1, 1
WHERE NOT EXISTS (SELECT 1 FROM menu_items WHERE name = 'Wood-Fired Margherita Pizza');

INSERT INTO menu_items (name, category, description, price, is_available, created_by)
SELECT 'Wagyu Smash Burger', 'Mains', 'Double wagyu patties, aged cheddar, caramelized onions, brioche bun.', 19.75, 1, 1
WHERE NOT EXISTS (SELECT 1 FROM menu_items WHERE name = 'Wagyu Smash Burger');

INSERT INTO menu_items (name, category, description, price, is_available, created_by)
SELECT 'Classic Tiramisu', 'Desserts', 'Espresso-soaked ladyfingers, mascarpone cream, Dutch cocoa.', 9.50, 1, 1
WHERE NOT EXISTS (SELECT 1 FROM menu_items WHERE name = 'Classic Tiramisu');

INSERT INTO menu_items (name, category, description, price, is_available, created_by)
SELECT 'Hibiscus Sparkler', 'Beverages', 'Chilled hibiscus infusion, lime zest, sparkling mineral water.', 6.25, 1, 1
WHERE NOT EXISTS (SELECT 1 FROM menu_items WHERE name = 'Hibiscus Sparkler');

INSERT INTO menu_items (name, category, description, price, is_available, created_by)
SELECT 'Chef Saffron Risotto', 'Specials', 'Arborio rice slow-simmered with saffron broth and parmesan.', 22.00, 1, 1
WHERE NOT EXISTS (SELECT 1 FROM menu_items WHERE name = 'Chef Saffron Risotto');

INSERT INTO activity_logs (user_id, actor_name, action, entity_type, entity_id, details)
SELECT 1, 'Executive Admin', 'SEED', 'SYSTEM', 'INIT', 'Initial menu and RBAC accounts seeded.'
WHERE NOT EXISTS (SELECT 1 FROM activity_logs LIMIT 1);
