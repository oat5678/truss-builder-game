-- =========================================================================
-- supabase/leaderboard_schema.sql
-- รันสคริปต์นี้ใน Supabase Dashboard → SQL Editor เพื่อเปิดใช้งาน Top 10 Leaderboard
-- (ไม่ต้องใช้ระบบ Login / Auth — อนุญาต anon SELECT & INSERT พร้อมเงื่อนไขตรวจสอบข้อมูล)
-- =========================================================================

create table if not exists public.truss_leaderboard (
  id uuid primary key default gen_random_uuid(),
  player_name text not null check (char_length(trim(player_name)) between 1 and 32),
  total_cost integer not null check (total_cost > 0 and total_cost <= 30000),
  level_costs jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Index สำหรับเรียงอันดับงบประมาณรวมที่ถูกที่สุด (Top 10)
create index if not exists idx_truss_leaderboard_rank
  on public.truss_leaderboard (total_cost asc, created_at asc);

-- เปิดใช้งาน Row Level Security (RLS)
alter table public.truss_leaderboard enable row level security;

-- อนุญาตให้ทุกคนอ่านตารางอันดับได้
drop policy if exists "Public read truss_leaderboard" on public.truss_leaderboard;
create policy "Public read truss_leaderboard"
  on public.truss_leaderboard
  for select
  to anon, authenticated
  using (true);

-- อนุญาตให้ทุกคนบันทึกคะแนน (ไม่ต้อง Login) ภายใต้เงื่อนไขความปลอดภัยพื้นฐาน
drop policy if exists "Public insert truss_leaderboard" on public.truss_leaderboard;
create policy "Public insert truss_leaderboard"
  on public.truss_leaderboard
  for insert
  to anon, authenticated
  with check (
    char_length(trim(player_name)) between 1 and 32
    and total_cost > 0
    and total_cost <= 30000
  );
