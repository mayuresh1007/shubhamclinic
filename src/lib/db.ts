import dns, { Resolver } from "node:dns";
import net from "node:net";
import type { Duplex } from "node:stream";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

// Windows/home Wi-Fi often returns unreachable IPv6 AAAA records ahead of IPv4,
// and some router DNS servers intermittently drop queries for *.aws.neon.tech.
// Force IPv4-first DNS + fallback to c-ares public DNS resolvers (8.8.8.8, 1.1.1.1).
dns.setDefaultResultOrder("ipv4first");
net.setDefaultAutoSelectFamily(true);
net.setDefaultAutoSelectFamilyAttemptTimeout(300);

const publicIpv4Resolver = new Resolver();
publicIpv4Resolver.setServers(["8.8.8.8", "1.1.1.1"]);

type LookupCallback = (
  err: NodeJS.ErrnoException | null,
  address: string | dns.LookupAddress[],
  family?: number,
) => void;

function ipv4FallbackLookup(
  hostname: string,
  options: dns.LookupOptions,
  callback: LookupCallback,
): void {
  const opts: dns.LookupOptions = { ...options, family: 4 };
  dns.lookup(hostname, opts, (osErr, osAddr, osFamily) => {
    if (!osErr && osAddr && (!Array.isArray(osAddr) || osAddr.length > 0)) {
      callback(null, osAddr, osFamily ?? 4);
      return;
    }

    publicIpv4Resolver.resolve4(hostname, (resErr, addresses) => {
      if (resErr || !addresses || addresses.length === 0) {
        callback(osErr ?? (resErr as NodeJS.ErrnoException), "", 4);
        return;
      }
      if (options.all) {
        callback(
          null,
          addresses.map((address) => ({ address, family: 4 })),
        );
      } else {
        callback(null, addresses[0]!, 4);
      }
    });
  });
}

function createPgSocket(): Duplex {
  const socket = new net.Socket();
  const rawConnect = socket.connect.bind(socket);

  socket.connect = ((...args: unknown[]) => {
    if (typeof args[0] === "number" && typeof args[1] === "string") {
      const [port, host, cb] = args as [number, string, (() => void) | undefined];
      const connectOpts: net.TcpSocketConnectOpts = {
        port,
        host,
        family: 4,
        lookup: ipv4FallbackLookup as net.LookupFunction,
      };
      return cb ? rawConnect(connectOpts, cb) : rawConnect(connectOpts);
    }
    return (rawConnect as (...params: unknown[]) => net.Socket)(...args);
  }) as net.Socket["connect"];

  return socket;
}

function normalizeConnectionString(rawUrl: string): string {
  const cleaned = rawUrl.trim().replace(/^(['"])(.*)\1$/, "$2").trim();
  try {
    const parsed = new URL(cleaned);
    if (parsed.searchParams.get("sslmode") === "require") {
      parsed.searchParams.set("sslmode", "verify-full");
    }
    return parsed.toString();
  } catch {
    return cleaned;
  }
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient(): PrismaClient {
  const rawConnectionString = process.env.DATABASE_URL;
  const log =
    process.env.NODE_ENV === "development"
      ? (["error", "warn"] as const)
      : (["error"] as const);

  if (!rawConnectionString) {
    return new PrismaClient({ log: [...log] });
  }

  const adapter = new PrismaPg({
    connectionString: normalizeConnectionString(rawConnectionString),
    connectionTimeoutMillis: 20_000,
    idleTimeoutMillis: 20_000,
    max: 5,
    stream: createPgSocket,
  });

  return new PrismaClient({
    adapter,
    log: [...log],
  });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

globalForPrisma.prisma = prisma;
