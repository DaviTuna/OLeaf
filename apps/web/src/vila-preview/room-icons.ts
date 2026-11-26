import { Coffee, Film, MonitorPlay } from "lucide-react";
import type { RoomKind } from "./rooms";
export const roomIcon = (kind: RoomKind) => kind === "cinema" ? Film : kind === "focus" ? Coffee : MonitorPlay;
