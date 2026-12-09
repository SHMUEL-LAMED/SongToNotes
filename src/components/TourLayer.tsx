import type { ToolDefinition } from "../lib/tools";
import { tourFor } from "../lib/tours";
import { Tour } from "./Tour";

/** The guided tour of a page, loaded only when someone asks for one. */
export default function TourLayer({ route, tool, onClose }: { route: string; tool: ToolDefinition | null; onClose: () => void }) {
  return <Tour steps={tourFor(route, tool)} onClose={onClose} />;
}
