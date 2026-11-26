import { RoomError } from "./rooms";

export const invitationFileExtension = ".oleaf-invite";
const fileVersion = 1;
const maxFileBytes = 8 * 1024;
const maxInvitationLength = 4096;
const maxEndpoints = 8;

function invalidInvitation() {
  return new RoomError("INVALID_CODE", "O arquivo precisa conter um convite direto OLeaf válido.");
}

function isIpLiteral(host: unknown): boolean {
  if (typeof host !== "string" || host.length > 45) return false;
  if (!host.includes(":")) {
    return host !== "0.0.0.0"
      && /^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(host)
      && host.split(".").every((octet) => Number(octet) <= 255);
  }
  if (!/^[\da-f:.]+$/i.test(host)) return false;
  try {
    // URL parses bracketed IPv6 locally and normalizes all spellings of the unspecified address.
    return new URL(`http://[${host}]`).hostname !== "[::]";
  } catch {
    return false;
  }
}

function validEndpoint(value: unknown): boolean {
  if (!value || typeof value !== "object" || !("host" in value) || !("port" in value)) return false;
  return isIpLiteral(value.host) && typeof value.port === "number"
    && Number.isInteger(value.port) && value.port >= 1 && value.port <= 65535;
}

function decodeInvitation(invitation: string): Record<string, unknown> | null {
  if (invitation.length > maxInvitationLength) throw invalidInvitation();
  const encoded = /^OLEAF1\.([A-Za-z0-9_-]+)$/.exec(invitation)?.[1];
  if (!encoded) throw invalidInvitation();
  try {
    const bytes = atob(encoded.replace(/-/g, "+").replace(/_/g, "/"));
    const canonical = btoa(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    if (`OLEAF1.${canonical}` !== invitation) return null;
    const json = new TextDecoder("utf-8", { ignoreBOM: true }).decode(
      Uint8Array.from(bytes, (byte) => byte.charCodeAt(0)),
    );
    return JSON.parse(json) as Record<string, unknown> | null;
  } catch {
    throw invalidInvitation();
  }
}

function validateInvitation(invitation: string): string {
  const value = decodeInvitation(invitation);
  if (!value || value.v !== 1
    || typeof value.fingerprint !== "string" || !/^[a-f0-9]{64}$/.test(value.fingerprint)
    || typeof value.roomId !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value.roomId)
    || typeof value.code !== "string" || !/^[A-HJ-NP-Z2-9]{8}$/.test(value.code)
    || typeof value.token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(value.token)
    || typeof value.expiresAt !== "number" || !Number.isSafeInteger(value.expiresAt)
    || !Array.isArray(value.endpoints) || value.endpoints.length < 1 || value.endpoints.length > maxEndpoints) {
    throw invalidInvitation();
  }
  if (value.expiresAt <= Date.now()) {
    throw new RoomError("INVALID_CODE", "O convite expirou. Peça um novo convite a quem criou a sala.");
  }
  if (!value.endpoints.every(validEndpoint)) throw invalidInvitation();
  return invitation;
}

export function makeInvitationFile(invitation: string): Blob {
  const value = { version: fileVersion, invitation: validateInvitation(invitation) };
  return new Blob([JSON.stringify(value)], { type: "application/json" });
}

export async function readInvitationFile(file: Pick<Blob, "size" | "text">): Promise<string> {
  if (file.size > maxFileBytes) {
    throw new RoomError("INVALID_CODE", "O arquivo de convite pode ter até 8 KB.");
  }
  const text = await file.text().catch(() => {
    throw new RoomError("INVALID_CODE", "Não foi possível ler o arquivo de convite.");
  });
  const invalidFile = () => new RoomError("INVALID_CODE", "Arquivo de convite inválido.");
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw invalidFile();
  }
  if (!value || typeof value !== "object" || !("version" in value)
    || !("invitation" in value) || typeof value.invitation !== "string") {
    throw invalidFile();
  }
  if (value.version !== fileVersion) {
    throw new RoomError("INVALID_CODE", "Esta versão do arquivo de convite não é compatível.");
  }
  return validateInvitation(value.invitation);
}
