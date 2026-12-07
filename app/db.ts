import { drizzle } from 'drizzle-orm/postgres-js';
import { pgTable, serial, timestamp, varchar } from 'drizzle-orm/pg-core';
import { eq } from 'drizzle-orm';
import postgres from 'postgres';
import { genSaltSync, hashSync } from 'bcrypt-ts';

// Optionally, if not using email/pass login, you can
// use the Drizzle adapter for Auth.js / NextAuth
// https://authjs.dev/reference/adapter/drizzle
/** Adds sslmode=require unless the URL already sets an sslmode. */
function connectionUrl() {
  const raw = process.env.POSTGRES_URL;
  if (!raw) {
    throw new Error('POSTGRES_URL is not set. Add it to .env.local (see .env.example).');
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('POSTGRES_URL is not a valid URL. Expected postgres://user:password@host:5432/database');
  }
  if (!url.searchParams.has('sslmode')) url.searchParams.set('sslmode', 'require');
  return url.toString();
}

// Created on first use so pages that only read the session (e.g. the nav)
// still render when the database isn't configured.
let connection: { client: postgres.Sql; db: ReturnType<typeof drizzle> } | null = null;

function getConnection() {
  if (!connection) {
    const client = postgres(connectionUrl());
    connection = { client, db: drizzle(client) };
  }
  return connection;
}

const db = new Proxy({} as ReturnType<typeof drizzle>, {
  get: (_, prop) => Reflect.get(getConnection().db, prop),
});

const users = pgTable('User', {
  id: serial('id').primaryKey(),
  email: varchar('email', { length: 64 }),
  password: varchar('password', { length: 64 }),
  name: varchar('name', { length: 64 }),
  createdAt: timestamp('created_at', { withTimezone: true }),
});

export type User = typeof users.$inferSelect;

function hashPassword(password: string) {
  return hashSync(password, genSaltSync(10));
}

export async function getUser(email: string) {
  await ensureTableExists();
  return await db.select().from(users).where(eq(users.email, email));
}

export async function createUser(email: string, password: string, name: string) {
  await ensureTableExists();
  return await db.insert(users).values({ email, password: hashPassword(password), name });
}

export async function updateUserName(email: string, name: string) {
  await ensureTableExists();
  return await db.update(users).set({ name }).where(eq(users.email, email));
}

export async function updateUserPassword(email: string, password: string) {
  await ensureTableExists();
  return await db.update(users).set({ password: hashPassword(password) }).where(eq(users.email, email));
}

export async function deleteUser(email: string) {
  await ensureTableExists();
  return await db.delete(users).where(eq(users.email, email));
}

let tableReady: Promise<void> | null = null;

// No migrations yet: create the table, and add columns introduced after the
// starter kit. Runs once per server process.
function ensureTableExists() {
  tableReady ??= (async () => {
    const { client } = getConnection();
    await client`
      CREATE TABLE IF NOT EXISTS "User" (
        id SERIAL PRIMARY KEY,
        email VARCHAR(64),
        password VARCHAR(64)
      );`;
    await client`ALTER TABLE "User" ADD COLUMN IF NOT EXISTS name VARCHAR(64);`;
    await client`ALTER TABLE "User" ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();`;
  })().catch((error) => {
    tableReady = null; // retry on the next call
    throw error;
  });
  return tableReady;
}
