import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CallView } from "./CallView";
import type { Room } from "./rooms";
import type { RemoteShare } from "./peer-session";

const stream = {} as MediaStream;
const room: Room = {
  id: "owner-caption-room", name: "Sala", description: "", kind: "screen",
  capacity: 4, code: "ABCDEFGH", ownerId: "me", createdAt: 1, updatedAt: 1,
  canManage: true, label: "Sala", people: [
    { id: "me", name: "Davi", initials: "DA", color: "gold", avatarUrl: "data:image/png;base64,AA==" },
    { id: "bernardo", name: "Bernardo · Silva", initials: "BS", color: "blue", avatarUrl: "data:image/png;base64,AQ==" },
    { id: "noyoko", name: "Noyoko", initials: "NO", color: "mint" },
  ],
};
const share = (peerId: string, overrides: Partial<RemoteShare> = {}): RemoteShare => ({
  id: `${peerId}:screen`, peerId, name: "Nome antigo", sourceName: "Tela 1", stream, roomId: room.id, ...overrides,
});
function markup({ shares = [share("bernardo"), share("noyoko")], local = true, camera = false,
  people = room.people, miniId, stoppedIds = [], selfId = "me" }: {
    shares?: RemoteShare[]; local?: boolean; camera?: boolean; people?: Room["people"];
    miniId?: string; stoppedIds?: string[]; selfId?: string;
  } = {}) {
  return renderToStaticMarkup(<CallView room={{ ...room, people }} selfId={selfId}
    capture={{ stream: local ? stream : null, source: null, pending: false, error: "", route: null }}
    cameraStream={camera ? stream : null}
    media={{ shares, peers: [], diagnostics: [], error: "", stoppedIds }} miniId={miniId}
    onLeave={() => {}} onRooms={() => {}} onShare={() => {}} onStop={() => {}}
    onInvite={() => {}} onEdit={() => {}} roomBusy={false} />);
}
function captions(html: string) {
  return [...html.matchAll(/<div class="o-source-owner"[^>]*>(.*?)<\/div>/g)].map(match => match[0]);
}

describe("shared screen owner captions", () => {
  it("identifica a fonte própria como Você e as fontes remotas por dono e avatar reais", () => {
    const html = markup();
    const owners = captions(html);
    expect(owners).toHaveLength(3);
    expect(owners[0]).toContain('data-owner-id="me"');
    expect(owners[0]).toContain("Davi");
    expect(owners[0]).toContain('class="o-source-owner-name" title="Você">Você</span>');
    expect(owners[0]).toContain('src="data:image/png;base64,AA=="');
    expect(owners[1]).toContain('data-owner-id="bernardo"');
    expect(owners[1]).toContain("Bernardo · Silva");
    expect(owners[1]).toContain('src="data:image/png;base64,AQ=="');
    expect(owners[1]).not.toContain("Nome antigo");
    expect(owners[1]).not.toContain("Tela 1");
    expect(owners[2]).toContain("Noyoko");
    expect(html).toMatch(/<\/video><\/div><div class="o-source-owner"/);
    expect(html.match(/<video /g)).toHaveLength(3);
    expect(html).not.toContain('class="o-video-label"');
  });

  it("keeps distinct sources owned by the same person identifiable, including the local camera", () => {
    const owners = captions(markup({ camera: true, shares: [share("bernardo"), share("bernardo", { id: "bernardo:camera", kind: "camera" })] }));
    expect(owners).toHaveLength(4);
    expect(owners.filter(owner => owner.includes('data-owner-id="me"'))).toHaveLength(2);
    expect(owners.filter(owner => owner.includes("Bernardo · Silva"))).toHaveLength(2);
  });

  it("uses safe initials and the share owner name while participant metadata is pending", () => {
    const owners = captions(markup({ people: [], shares: [share("pending", { name: "Ana Maria" }), share("unknown", { name: "  " })] }));
    expect(owners).toHaveLength(3);
    expect(owners[0]).toContain("Você");
    expect(owners[1]).toContain("Ana Maria");
    expect(owners[1]).toContain(">AM</span>");
    expect(owners[2]).toContain("Participante");
    expect(owners.join("")).not.toContain("undefined");
  });

  it("keeps owner captions and source controls when a focused source moves to mini player or stops", () => {
    for (const mode of ["live", "mini", "stopped"]) {
      const html = markup({ local: false, people: [], shares: [share("bernardo", { name: "Bernardo" })],
        miniId: mode === "mini" ? "bernardo:screen" : undefined,
        stoppedIds: mode === "stopped" ? ["bernardo:screen"] : [] });
      expect(html).toContain('class="o-videos focus"');
      expect(captions(html)).toHaveLength(1);
      expect(captions(html)[0]).toContain("Bernardo");
      expect(html).toContain('aria-label="Tela cheia"');
      expect(html).toContain('aria-label="Abrir mini player"');
      expect(html).toContain('aria-keyshortcuts="Enter Space"');
      if (mode === "mini") expect(html).toContain("Trazer de volta");
      if (mode === "stopped") expect(html).toContain("Assistir novamente");
      expect(html.match(/<video /g) ?? []).toHaveLength(mode === "live" ? 1 : 0);
    }
  });
});
