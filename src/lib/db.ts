import { PrismaClient, Prisma } from "@prisma/client";

const g = globalThis as unknown as { __rihlaPrisma?: PrismaClient };

export const db: PrismaClient = g.__rihlaPrisma ?? new PrismaClient({ log: ["warn", "error"] });
if (process.env.NODE_ENV !== "production") g.__rihlaPrisma = db;

/** A Prisma client or an interactive-transaction client. Services accept this so callers can compose transactions. */
export type Db = PrismaClient | Prisma.TransactionClient;
