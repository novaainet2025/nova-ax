export interface ProcessManagerReadyChannel {
  connected?: boolean;
  send?: (message: string) => unknown;
}

/**
 * Notify an IPC-aware process manager only after the HTTP listener is ready.
 * Direct `node` execution has no IPC channel and remains a supported no-op.
 */
export function notifyProcessManagerReady(
  channel: ProcessManagerReadyChannel = process,
): boolean {
  if (channel.connected !== true || typeof channel.send !== "function") {
    return false;
  }

  channel.send("ready");
  return true;
}
