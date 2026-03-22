-- Taxi app core tables (API uses service role — bypasses RLS).
-- Run via Supabase SQL editor or: supabase db push / link CLI

create table if not exists public.riders (
  id text primary key,
  name text not null,
  rating double precision not null default 5,
  vehicle text not null,
  license_plate text not null,
  phone text,
  created_at timestamptz not null default now()
);

create table if not exists public.rider_registrations (
  id text primary key,
  name text not null,
  phone text not null,
  vehicle text not null,
  license_plate text not null,
  created_at timestamptz not null default now()
);

create index if not exists rider_registrations_phone_idx on public.rider_registrations (phone);

create table if not exists public.rides (
  id text primary key,
  pickup jsonb not null,
  dropoff jsonb not null,
  ride_type text not null,
  status text not null,
  estimated_fare double precision,
  estimated_duration integer,
  final_fare double precision,
  currency text,
  customer_name text,
  customer_phone text,
  driver_id text references public.riders (id) on delete set null,
  driver_name text,
  vehicle_plate text,
  vehicle_model text,
  driver_phone text,
  driver_latitude double precision,
  driver_longitude double precision,
  scheduled_at timestamptz,
  created_at timestamptz not null,
  updated_at timestamptz not null
);

create index if not exists rides_status_idx on public.rides (status);
create index if not exists rides_customer_phone_idx on public.rides (customer_phone);
create index if not exists rides_scheduled_at_idx on public.rides (scheduled_at);

comment on table public.riders is 'Approved drivers / riders';
comment on table public.rider_registrations is 'Pending driver applications (row deleted on approve/reject)';
comment on table public.rides is 'Bookings and trip state';

-- Seed demo riders (ids match historical in-memory demo for existing docs)
insert into public.riders (id, name, rating, vehicle, license_plate, phone)
values
  ('rider-1', 'Nimal Perera', 4.8, 'Toyota Prius', 'CAB-1023', '+94 77 111 2222'),
  ('rider-2', 'Sanduni Silva', 4.9, 'Honda Fit', 'CAB-8891', '+94 76 333 4444'),
  ('rider-3', 'Kasun Fernando', 4.7, 'Suzuki Wagon R', 'CAB-4450', '+94 71 555 6666')
on conflict (id) do nothing;
