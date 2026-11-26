import { createRequire } from "node:module";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { RoomDialogs } from "./RoomDialogs";
import {
  invitationFileExtension,
  makeInvitationFile,
  readInvitationFile,
} from "./invitation-file";
import type { Room } from "./rooms";

const { encodeInvite, decodeInvite } = createRequire(import.meta.url)("../../../../pilot/direct-invite.cjs") as {
  encodeInvite(value: unknown): string;
  decodeInvite(value: string): unknown;
};
const sample = {
  v: 1,
  roomId: "00000000-0000-4000-8000-000000000001",
  code: "ABCDEFGH",
  token: "a".repeat(43),
  fingerprint: "b".repeat(64),
  endpoints: [{ host: "127.0.0.1", port: 4321 }],
  expiresAt: Date.now() + 60_000,
};
const encodeText = (text: string) => "OLEAF1." + btoa(text)
  .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const invite = (value: unknown = sample) => encodeText(JSON.stringify(value));
const fileContaining = (invitation: unknown, version = 1) =>
  new Blob([JSON.stringify({ version, invitation })]);

describe("direct invitation files", () => {
  it("round-trips the original invitation in a small, versioned JSON file", async () => {
    const code = invite();
    const file = makeInvitationFile(code);
    expect(invitationFileExtension).toBe(".oleaf-invite");
    expect(file.type).toBe("application/json");
    expect(file.size).toBeLessThan(8192);
    expect(JSON.parse(await file.text())).toEqual({ version: 1, invitation: code });
    await expect(readInvitationFile(file)).resolves.toBe(code);
  });

  it("rejects oversized envelopes before reading their content", async () => {
    const text = vi.fn(async () => "");
    await expect(readInvitationFile({ size: 8193, text })).rejects.toThrow(/8 KB/);
    expect(text).not.toHaveBeenCalled();
  });

  it("accepts a file containing exactly 8 KiB", async () => {
    const code = invite();
    const json = await fileContaining(code).text();
    const file = new Blob([json.padEnd(8192)]);
    expect(file.size).toBe(8192);
    await expect(readInvitationFile(file)).resolves.toBe(code);
  });

  it("reports unreadable files, unsupported versions and malformed envelopes", async () => {
    await expect(readInvitationFile({
      size: 100,
      text: async () => { throw new Error("unreadable"); },
    })).rejects.toThrow(/ler o arquivo/);
    await expect(readInvitationFile(fileContaining(invite(), 2))).rejects.toThrow(/versão/);
    for (const file of [new Blob(["{"]), new Blob(["null"]), fileContaining(1)]) {
      await expect(readInvitationFile(file)).rejects.toThrow(/arquivo de convite/i);
    }
  });

  it("rejects non-OLeaf codes and malformed direct invitations", async () => {
    for (const code of ["ABCD-EFGH", "OLEAF1.decoded-but-invalid", invite({ ...sample, endpoints: [] })]) {
      await expect(readInvitationFile(fileContaining(code))).rejects.toThrow(/convite direto/i);
      expect(() => makeInvitationFile(code)).toThrow(/convite direto/i);
    }
  });

  it("opens native invites containing IPv4, IPv6 and IPv4-mapped IPv6 literals", async () => {
    const code = encodeInvite({
      ...sample,
      endpoints: [
        { host: "192.0.2.1", port: 1 },
        { host: "2001:DB8:0:1::5", port: 65535 },
        { host: "::ffff:192.0.2.10", port: 4321 },
      ],
    });
    await expect(readInvitationFile(makeInvitationFile(code))).resolves.toBe(code);
  });

  it.each([
    { v: 2 },
    { roomId: "not-a-uuid" },
    { code: "IIIIIIII" },
    { token: "a".repeat(42) },
    { token: "a".repeat(42) + "=" },
    { fingerprint: "A".repeat(64) },
    { fingerprint: "b".repeat(63) },
    { expiresAt: Number.MAX_SAFE_INTEGER + 1 },
    { endpoints: Array.from({ length: 9 }, () => sample.endpoints[0]) },
  ])("rejects malformed native payload fields %#", async (fields) => {
    const code = invite({ ...sample, ...fields });
    expect(() => decodeInvite(code)).toThrow();
    await expect(readInvitationFile(fileContaining(code))).rejects.toThrow(/convite direto/i);
  });

  it.each([
    { host: "example.test", port: 4321 },
    { host: "127.0.0.01", port: 4321 },
    { host: "127.1", port: 4321 },
    { host: "256.0.0.1", port: 4321 },
    { host: "0.0.0.0", port: 4321 },
    { host: "::", port: 4321 },
    { host: "fe80::1%eth0", port: 4321 },
    { host: "[2001:db8::1]", port: 4321 },
    { host: "2001:::1", port: 4321 },
    { host: "127.0.0.1", port: 0 },
    { host: "::1", port: 65536 },
    { host: "::1", port: 1.5 },
  ])("rejects invalid native endpoint %#", async (endpoint) => {
    const code = invite({ ...sample, endpoints: [endpoint] });
    expect(() => decodeInvite(code)).toThrow();
    await expect(readInvitationFile(fileContaining(code))).rejects.toThrow(/convite direto/i);
  });

  it.each(["::0", "0:0:0:0:0:0:0:0"])("rejects the unspecified IPv6 address spelled %s", async (host) => {
    const code = invite({ ...sample, endpoints: [{ host, port: 4321 }] });
    await expect(readInvitationFile(fileContaining(code))).rejects.toThrow(/convite direto/i);
  });

  it("rejects alternate encodings of the same bytes and invitations above 4096 characters", async () => {
    const json = JSON.stringify(sample);
    const canonical = encodeText(json.length % 3 === 0 ? json + " " : json);
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const last = alphabet.indexOf(canonical.at(-1)!);
    const alternate = canonical.slice(0, -1) + alphabet[last + 1];
    expect(atob(alternate.slice(7).replace(/-/g, "+").replace(/_/g, "/")))
      .toBe(atob(canonical.slice(7).replace(/-/g, "+").replace(/_/g, "/")));
    for (const code of [alternate, canonical + "=", canonical + "\n", encodeText(json.padEnd(4096))]) {
      expect(() => decodeInvite(code)).toThrow();
      await expect(readInvitationFile(fileContaining(code))).rejects.toThrow(/convite direto/i);
    }
  });

  it("reports an expired admission invitation", async () => {
    const file = fileContaining(invite({ ...sample, expiresAt: 1 }));
    await expect(readInvitationFile(file)).rejects.toThrow(/expirou/i);
  });

  it("offers open and save actions in the direct dialogs and preserves text entry", () => {
    const origin = { left: 0, top: 0, width: 100, height: 30 } as DOMRect;
    const opener = {} as HTMLButtonElement;
    const actions = {
      motion: false, busy: false, sharing: false,
      onSave: async () => {}, onJoin: async () => {}, onDelete: async () => {},
      onSwitch: async () => {}, onClose: () => {},
    };
    const room: Room = {
      id: sample.roomId, name: "Minha sala", description: "", kind: "screen",
      capacity: 4, code: sample.code, ownerId: "local-user",
      createdAt: 1, updatedAt: 1, canManage: true, people: [], label: "",
    };
    const join = { kind: "join" as const, origin, opener };
    const directJoin = renderToStaticMarkup(createElement(RoomDialogs, { ...actions, direct: true, panel: join }));
    expect(directJoin).toContain("Entrar com convite");
    expect(directJoin).toContain("Abrir arquivo de convite");
    expect(directJoin).toContain('accept=".oleaf-invite"');
    expect(directJoin).toContain("OLEAF1.");
    expect(directJoin).toContain("online e acessível pela rede");
    const legacyJoin = renderToStaticMarkup(createElement(RoomDialogs, { ...actions, panel: join }));
    expect(legacyJoin).not.toContain("Abrir arquivo de convite");
    const directInvite = renderToStaticMarkup(createElement(RoomDialogs, {
      ...actions, direct: true, room,
      panel: { kind: "invite", origin, opener, roomId: room.id },
    }));
    expect(directInvite).toContain("Salvar convite");
    expect(directInvite).toContain("Copiar convite");
    expect(directInvite).toContain("sala fica salva no OLeaf");
  });
});
