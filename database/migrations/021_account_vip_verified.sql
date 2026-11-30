-- Account VIP packages: Facebook-style blue verified tick, elevated role title, and premium avatar frame.

ALTER TABLE users ADD COLUMN IF NOT EXISTS vip_tier text NOT NULL DEFAULT 'free' CHECK (vip_tier IN ('free', 'verified', 'vip_pro'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS vip_title text NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS vip_expires_at timestamptz;

ALTER TABLE vip_packages ADD COLUMN IF NOT EXISTS scope text NOT NULL DEFAULT 'listing' CHECK (scope IN ('listing', 'account'));
ALTER TABLE vip_packages ADD COLUMN IF NOT EXISTS tier_code text NOT NULL DEFAULT '';
ALTER TABLE vip_packages ADD COLUMN IF NOT EXISTS perks jsonb NOT NULL DEFAULT '[]'::jsonb;

INSERT INTO vip_packages (id, name, duration_days, price_vnd, priority_weight, badge_label, description, status, scope, tier_code, perks)
VALUES
  (
    'acc-verified-30d',
    'Gói Tick Xanh Xác Thực (30 ngày)',
    30,
    79000,
    10,
    'Tick Xanh Xác Thực',
    'Gắn tick xanh xác thực bên cạnh tên, viền avatar xanh nổi bật và role xác thực uy tín.',
    'active',
    'account',
    'verified',
    '["Tick xanh xác thực giống Facebook cạnh tên hiển thị", "Viền avatar xanh dương nổi bật trên toàn hệ thống", "Role nâng cấp: Chủ trọ Xác thực / Thành viên Xác thực", "Tăng độ tin cậy khi giao dịch và bình luận"]'::jsonb
  ),
  (
    'acc-vip-pro-30d',
    'Gói Thành Viên VIP Pro (30 ngày)',
    30,
    159000,
    30,
    'VIP Pro',
    'Sở hữu tick xanh + huy hiệu VIP Pro, viền avatar vàng kim sang trọng và giảm 2% phí chiết khấu.',
    'active',
    'account',
    'vip_pro',
    '["Tick xanh xác thực + huy hiệu vương miện VIP Pro", "Viền avatar vàng kim phát sáng ở mọi màn hình", "Role cao cấp: Chủ trọ VIP Pro / Thành viên VIP Pro", "Giảm ngay 2% phí chiết khấu nền tảng (tối thiểu 5%)", "Ưu tiên nổi bật hồ sơ và tin cộng đồng"]'::jsonb
  )
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  duration_days = EXCLUDED.duration_days,
  price_vnd = EXCLUDED.price_vnd,
  priority_weight = EXCLUDED.priority_weight,
  badge_label = EXCLUDED.badge_label,
  description = EXCLUDED.description,
  status = EXCLUDED.status,
  scope = EXCLUDED.scope,
  tier_code = EXCLUDED.tier_code,
  perks = EXCLUDED.perks;

ALTER TABLE revenue_transactions DROP CONSTRAINT IF EXISTS revenue_transactions_tx_type_check;
ALTER TABLE revenue_transactions ADD CONSTRAINT revenue_transactions_tx_type_check
  CHECK (tx_type IN ('vip_upgrade', 'account_vip', 'booking_commission', 'partner_ad'));
