const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');

const sql = name => readFileSync(require.resolve(`../supabase/${name}`), 'utf8');
const schema = sql('schema.sql');
const migration = sql('update-appointment-capture-sources.sql');
const id = n => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const sources = ['Fijo', 'Finca Raíz', 'Proppit', 'Ciencuadras', 'Facebook', 'Instagram', 'Avisos', 'Pagina Web'];
let db;
let originalRows;
let originalPolicies;

before(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    create type public.app_role as enum ('admin', 'supervisor', 'advisor');
    create type public.team_type as enum ('rental', 'sales');
    create type public.appointment_status as enum ('pending', 'confirmed', 'completed', 'cancelled');
    create table public.profiles (
      id uuid primary key, role public.app_role, active boolean, must_change_password boolean,
      team public.team_type, can_manage_team_appointments boolean default false
    );
    create table public.advisors (
      id uuid primary key, full_name text, team public.team_type, active boolean, color text
    );
    create table public.appointments (
      id uuid primary key default gen_random_uuid(), appointment_date date not null, appointment_time time not null default '10:00',
      subject text not null, client text not null default 'Cliente', phone text not null default '',
      property text not null default '', notes text not null default '',
      status public.appointment_status not null default 'pending', capture_source text,
      advisor_id uuid not null references public.advisors(id), advisor_name text not null,
      advisor_team public.team_type not null, advisor_color text not null,
      created_by uuid, updated_by uuid, created_at timestamptz default now(), updated_at timestamptz default now()
    );
    insert into public.profiles values
      ('${id(1)}', 'admin', true, false, null, false), ('${id(2)}', 'supervisor', true, false, null, false),
      ('${id(3)}', 'advisor', true, false, 'sales', false), ('${id(4)}', 'advisor', true, false, 'sales', true),
      ('${id(5)}', 'admin', true, true, null, false), ('${id(6)}', 'admin', false, false, null, false);
    insert into public.advisors values
      ('${id(3)}', 'Asesor', 'sales', true, 'blue'), ('${id(4)}', 'Gestora', 'sales', true, 'violet'),
      ('${id(7)}', 'Arriendos', 'rental', true, 'teal'), ('${id(8)}', 'Sin acceso', 'sales', true, 'amber');
    insert into public.appointments (id, appointment_date, subject, capture_source, advisor_id, advisor_name, advisor_team, advisor_color) values
      ('${id(10)}', '2026-11-18', 'Visita comercial', 'WhatsApp', '${id(3)}', 'Asesor', 'sales', 'blue'),
      ('${id(11)}', '2026-12-01', 'Recepción Propietario', 'WhatsApp', '${id(3)}', 'Asesor', 'sales', 'blue'),
      ('${id(12)}', '2026-11-18', 'Visita comercial', null, '${id(3)}', 'Asesor', 'sales', 'blue');
  `);
  await db.exec(sql('add-appointment-capture-source.sql'));
  await db.exec(sql('require-capture-source-for-commercial-visits.sql'));
  for (const name of ['current_profile_role', 'is_active_user', 'can_manage_appointment_team', 'prepare_appointment']) {
    await db.exec(schema.match(new RegExp(`create or replace function public\\.${name}\\([\\s\\S]*?\\$\\$;`))[0]);
  }
  await db.exec(`
    create trigger appointments_prepare before insert or update on public.appointments
      for each row execute function public.prepare_appointment();
    alter table public.appointments enable row level security;
    grant select, insert, update, delete on public.appointments to authenticated;
  `);
  await db.exec(schema.slice(schema.indexOf('drop policy if exists appointments_read'), schema.indexOf('grant select on public.profiles')));
  await db.exec(sql('add-appointment-outcomes-dashboard.sql'));
  originalRows = (await db.query('select * from public.appointments order by id')).rows;
  originalPolicies = (await db.query("select * from pg_policies where tablename = 'appointments' order by policyname")).rows;
  await db.exec(migration);
});
after(async () => { if (db) await db.close(); });
async function signIn(user = 1, role = 'authenticated') {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user ? id(user) : '']);
  await db.exec(`set role ${role}`);
}
async function insert(source, { subject = 'Visita comercial', advisor = 3, date = '2031-01-01', status = 'pending' } = {}) {
  return (await db.query(`insert into public.appointments (subject, capture_source, advisor_id, appointment_date, status)
    values ($1, $2, $3, $4, $5) returning *`, [subject, source, id(advisor), date, status])).rows[0];
}

test('la migración coincide con el esquema y no modifica citas, resultados ni permisos', async () => {
  const body = migration.slice(migration.indexOf('alter table'), migration.lastIndexOf('commit;')).trim();
  assert.ok(schema.includes(body));
  assert.deepEqual((await db.query('select * from public.appointments order by id')).rows, originalRows);
  assert.deepEqual((await db.query("select * from pg_policies where tablename = 'appointments' order by policyname")).rows, originalPolicies);
  assert.doesNotMatch(migration.replace(/--[^\n]*/g, ''), /\b(update|delete from|insert into)\s+public\.appointments\b|\bpolicy\b|\bsimi\b/i);
});

test('acepta los ocho medios actuales, incluidos Avisos y Pagina Web, sin reclasificarlos', async () => {
  await signIn();
  for (const source of sources) {
    assert.equal((await insert(source)).capture_source, source);
    assert.equal((await insert(source, { subject: 'Recepción Propietario' })).capture_source, source);
  }
  for (const source of ['', ' ', 'avisos', 'Página Web', 'Pagina web', 'Otro']) {
    await assert.rejects(insert(source), error => error.code === '23514');
  }
});

test('no permite asignar WhatsApp en citas nuevas ni a citas que ya tienen otro medio', async () => {
  await signIn();
  for (const subject of ['Visita comercial', 'Recepción Propietario']) {
    await assert.rejects(insert('WhatsApp', { subject }), error => error.code === '23514' && error.message.includes('solo se conserva'));
  }
  const row = await insert('Avisos');
  await assert.rejects(db.query("update public.appointments set capture_source = 'WhatsApp' where id = $1", [row.id]),
    error => error.code === '23514' && error.message.includes('WhatsApp'));
  const empty = await insert(null, { subject: 'Recepción Propietario' });
  await assert.rejects(db.query("update public.appointments set capture_source = 'WhatsApp' where id = $1", [empty.id]), error => error.code === '23514');
});

test('WhatsApp histórico se conserva al editar otros datos o enviar otra vez su mismo valor', async () => {
  await signIn();
  for (const n of [10, 11]) {
    await db.query("update public.appointments set notes = 'Nota nueva', capture_source = 'WhatsApp' where id = $1", [id(n)]);
    const row = (await db.query('select capture_source, status from public.appointments where id = $1', [id(n)])).rows[0];
    assert.equal(row.capture_source, 'WhatsApp');
    assert.equal(row.status, 'pending');
  }
});

test('se puede reemplazar WhatsApp por un medio actual, pero no volver a asignarlo después', async () => {
  await signIn();
  await db.query("update public.appointments set capture_source = 'Pagina Web' where id = $1", [id(11)]);
  await assert.rejects(db.query("update public.appointments set capture_source = 'WhatsApp' where id = $1", [id(11)]),
    error => error.code === '23514');
  assert.equal((await db.query('select capture_source from public.appointments where id = $1', [id(11)])).rows[0].capture_source, 'Pagina Web');
});

test('mantiene Captado obligatorio solo para Visita comercial y la excepción histórica sin registrar', async () => {
  await signIn();
  await assert.rejects(insert(null), error => error.code === '23514');
  assert.equal((await insert(null, { subject: 'Previsita de inventario' })).capture_source, null);
  await db.query("update public.appointments set notes = 'Mantener vacío', capture_source = null where id = $1", [id(12)]);
  await assert.rejects(db.query('update public.appointments set capture_source = null where id = $1', [id(10)]), error => error.code === '23514');
  const row = await insert(null, { subject: 'Recepción Propietario' });
  await assert.rejects(db.query("update public.appointments set subject = 'Visita comercial' where id = $1", [row.id]), error => error.code === '23514');
  await db.query("update public.appointments set subject = 'Visita comercial', capture_source = 'Avisos' where id = $1", [row.id]);
});

test('los nuevos medios respetan los permisos reales de creación y gestión por equipo', async () => {
  for (const user of [1, 2]) {
    await signIn(user);
    assert.equal((await insert('Pagina Web', { advisor: 7 })).advisor_team, 'rental');
  }
  await signIn(3);
  assert.equal((await insert('Avisos')).advisor_id, id(3));
  await assert.rejects(insert('Avisos', { advisor: 8 }), error => error.code === '42501');
  await signIn(4);
  assert.equal((await insert('Pagina Web', { advisor: 8 })).advisor_id, id(8));
  await assert.rejects(insert('Pagina Web', { advisor: 7 }), error => error.code === '42501');
  for (const user of [5, 6]) {
    await signIn(user);
    await assert.rejects(insert('Avisos'), error => error.code === '42501');
  }
  await signIn(null, 'anon');
  await assert.rejects(insert('Avisos'), error => error.code === '42501');
});

test('el Dashboard distingue Avisos, Pagina Web, WhatsApp histórico y Sin registrar', async () => {
  await signIn();
  await insert('Avisos', { date: '2026-11-19', status: 'completed' });
  await insert('Pagina Web', { date: '2026-11-20', status: 'rented' });
  const data = (await db.query("select public.appointment_outcome_dashboard('2026-11-01', '2026-12-01') as data")).rows[0].data;
  assert.deepEqual(new Set(data.sources.map(row => row.label)), new Set(['Avisos', 'Pagina Web', 'WhatsApp', 'Sin registrar']));
  assert.equal(data.sources.find(row => row.label === 'Avisos').completed, 1);
  assert.equal(data.sources.find(row => row.label === 'Pagina Web').rented, 1);
  assert.equal(data.sources.find(row => row.label === 'WhatsApp').total, 1);
  assert.equal(data.advisors.reduce((sum, row) => sum + row.total, 0), 4);
});

test('repetir la migración conserva todo el historial y sigue bloqueando WhatsApp nuevo', async () => {
  await db.exec('reset role');
  const rows = (await db.query('select * from public.appointments order by id')).rows;
  await db.exec(migration);
  assert.deepEqual((await db.query('select * from public.appointments order by id')).rows, rows);
  await signIn();
  await assert.rejects(insert('WhatsApp'), error => error.code === '23514');
  assert.equal((await insert('Avisos')).capture_source, 'Avisos');
});
