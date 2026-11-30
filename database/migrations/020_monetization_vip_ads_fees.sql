-- Monetization schema: VIP listing packages, 5-10% platform commission transactions,
-- external partner ads, and configurable platform settings.

CREATE TABLE IF NOT EXISTS vip_packages (
  id text PRIMARY KEY,
  name text NOT NULL,
  duration_days integer NOT NULL CHECK (duration_days > 0),
  price_vnd bigint NOT NULL CHECK (price_vnd >= 0),
  priority_weight integer NOT NULL DEFAULT 10 CHECK (priority_weight >= 0),
  badge_label text NOT NULL DEFAULT 'VIP Đề xuất',
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'hidden')),
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO vip_packages (id, name, duration_days, price_vnd, priority_weight, badge_label, description, status)
VALUES
  ('vip-7d',  'VIP Cơ bản (7 ngày)',   7,  49000,  10, 'VIP Đề xuất', 'Đẩy tin lên đầu danh sách đề xuất và gắn huy hiệu VIP trong 7 ngày.', 'active'),
  ('vip-15d', 'VIP Nâng cao (15 ngày)', 15, 89000,  20, 'VIP Nổi bật', 'Ưu tiên hiển thị cao hơn gói cơ bản trên trang chủ và tìm kiếm trong 15 ngày.', 'active'),
  ('vip-30d', 'VIP Toàn diện (30 ngày)', 30, 149000, 30, 'VIP Top 1', 'Ưu tiên vị trí cao nhất ở mục đề xuất, tăng tối đa lượt xem suốt 30 ngày.', 'active')
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  duration_days = EXCLUDED.duration_days,
  price_vnd = EXCLUDED.price_vnd,
  priority_weight = EXCLUDED.priority_weight,
  badge_label = EXCLUDED.badge_label,
  description = EXCLUDED.description,
  status = EXCLUDED.status;

CREATE TABLE IF NOT EXISTS platform_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO platform_settings (key, value)
VALUES
  ('commission_rate_percent', '8'::jsonb),
  ('platform_bank', '{"bank":"MB","accountNumber":"0909000001","accountName":"TRO OI PLATFORM"}'::jsonb)
ON CONFLICT (key) DO NOTHING;

ALTER TABLE listings ADD COLUMN IF NOT EXISTS is_vip boolean NOT NULL DEFAULT false;
ALTER TABLE listings ADD COLUMN IF NOT EXISTS vip_package_id text REFERENCES vip_packages(id) ON DELETE SET NULL;
ALTER TABLE listings ADD COLUMN IF NOT EXISTS vip_priority integer NOT NULL DEFAULT 0;
ALTER TABLE listings ADD COLUMN IF NOT EXISTS vip_expires_at timestamptz;
CREATE INDEX IF NOT EXISTS listings_vip_sort_idx ON listings (is_vip DESC, vip_priority DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS revenue_transactions (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  tx_type text NOT NULL CHECK (tx_type IN ('vip_upgrade', 'booking_commission', 'partner_ad')),
  listing_id text REFERENCES listings(id) ON DELETE SET NULL,
  user_id text REFERENCES users(id) ON DELETE SET NULL,
  package_id text REFERENCES vip_packages(id) ON DELETE SET NULL,
  gross_amount_vnd bigint NOT NULL DEFAULT 0 CHECK (gross_amount_vnd >= 0),
  fee_rate_percent numeric(5,2) NOT NULL DEFAULT 0 CHECK (fee_rate_percent >= 0 AND fee_rate_percent <= 100),
  fee_amount_vnd bigint NOT NULL DEFAULT 0 CHECK (fee_amount_vnd >= 0),
  payment_method text NOT NULL DEFAULT 'vietqr',
  payment_ref text NOT NULL,
  note text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  approved_by text REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS revenue_transactions_status_idx ON revenue_transactions (status, created_at DESC);
CREATE INDEX IF NOT EXISTS revenue_transactions_user_idx ON revenue_transactions (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS partner_ads (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  sponsor_name text NOT NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  image_url text NOT NULL DEFAULT '',
  target_url text NOT NULL,
  placement text NOT NULL DEFAULT 'home_banner' CHECK (placement IN ('home_banner', 'search_sidebar')),
  monthly_fee_vnd bigint NOT NULL DEFAULT 0 CHECK (monthly_fee_vnd >= 0),
  clicks integer NOT NULL DEFAULT 0 CHECK (clicks >= 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO partner_ads (id, sponsor_name, title, description, image_url, target_url, placement, monthly_fee_vnd, clicks, status)
VALUES
  (
    'ad-cellphones-sv',
    'CellphoneS',
    'Ưu đãi Laptop & Phụ kiện Sinh viên giảm đến 15%',
    'Trợ giá thiết bị học tập, Wi-Fi và đồ công nghệ cho tân sinh viên vừa nhận phòng.',
    '/images/ads/ad-cellphones.png',
    'https://cellphones.com.vn',
    'home_banner',
    1500000,
    18,
    'active'
  ),
  (
    'ad-shopee-decor',
    'Shopee Home',
    'Combo Decor & Đồ gia dụng phòng trọ giá sinh viên',
    'Sắm bàn học, kệ bếp, rèm cửa và vật dụng dọn vào trọ mới giao nhanh trong ngày.',
    '/images/ads/ad-shopee.png',
    'https://shopee.vn',
    'search_sidebar',
    1200000,
    24,
    'active'
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO revenue_transactions (id, tx_type, gross_amount_vnd, fee_rate_percent, fee_amount_vnd, payment_method, payment_ref, note, status, paid_at)
VALUES
  ('tx-seed-ad-01', 'partner_ad', 1500000, 100, 1500000, 'bank_transfer', 'TROOIAD-CPS-01', 'Hợp đồng banner quảng cáo đối tác CellphoneS (tháng 1)', 'paid', now() - interval '3 days'),
  ('tx-seed-ad-02', 'partner_ad', 1200000, 100, 1200000, 'bank_transfer', 'TROOIAD-SHP-02', 'Hợp đồng quảng cáo đối tác Shopee Home (tháng 1)', 'paid', now() - interval '2 days')
ON CONFLICT (id) DO NOTHING;
