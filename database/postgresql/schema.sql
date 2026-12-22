create extension if not exists pgcrypto;

create table if not exists campuses (
    id uuid primary key default gen_random_uuid(),
    name text not null unique,
    location text
);

create table if not exists buildings (
    id uuid primary key default gen_random_uuid(),
    campus_id uuid not null references campuses(id),
    name text not null,
    unique (campus_id, name)
);

create table if not exists users (
    id uuid primary key default gen_random_uuid(),
    email text not null unique,
    password_hash text not null,
    role text not null
        check (role in ('student', 'staff', 'admin', 'administrator')),
    name text not null
);

create table if not exists rooms (
    id uuid primary key default gen_random_uuid(),
    building_id uuid not null references buildings(id),
    name text not null,
    capacity integer not null
        check (capacity > 0),
    status text not null
        check (status in ('available', 'maintenance')),
    unique (building_id, name)
);

create table if not exists reservations (
    id uuid primary key default gen_random_uuid(),
    room_id uuid not null references rooms(id),
    user_id uuid not null references users(id),
    reservation_date date not null,
    time_slot text not null
        check (time_slot in (
            '08:00-10:00',
            '10:00-12:00',
            '13:00-15:00',
            '15:00-17:00'
        )),
    status text not null
        check (status in ('active', 'cancelled')),
    created_at timestamptz not null default now()
);

create unique index if not exists reservations_active_slot_unique
    on reservations (room_id, reservation_date, time_slot)
    where status = 'active';
