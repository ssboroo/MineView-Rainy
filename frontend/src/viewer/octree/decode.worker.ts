/// <reference lib="webworker" />
import { tableFromIPC } from "apache-arrow";

self.onmessage = (event: MessageEvent<{ id: string; buffer: ArrayBuffer }>) => {
  try {
    const table = tableFromIPC(new Uint8Array(event.data.buffer));
    const rows = table.toArray().map((row) => row.toJSON() as Record<string, number | string>);
    (self as unknown as Worker).postMessage({ id: event.data.id, rows });
  } catch (error) {
    (self as unknown as Worker).postMessage({ id: event.data.id, error: String(error) });
  }
};
