import { roomIcon } from "./room-icons";
import type { RoomKind } from "./rooms";
import { roomAccentStyle, type RoomVisualData } from "./room-personalization";
export function RoomVisual({
  kind,
  visual = {},
}: {
  kind: RoomKind;
  visual?: RoomVisualData;
}) {
  const Icon = roomIcon(visual.icon ?? kind);
  return (
    <span className="of-room-icon" style={roomAccentStyle(visual)}>
      {visual.image ? (
        <img src={visual.image} alt="" draggable={false} />
      ) : (
        <Icon size={21} />
      )}
    </span>
  );
}
