/**
 * B9: LSP Bridge — Language Server Protocol 코드 진단
 */
import { spawn, execFile, ChildProcess } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

export interface Diagnostic {
  file: string;
  line: number;
  column: number;
  severity: "error" | "warning" | "info" | "hint";
  message: string;
  source: string;
}

export class LSPBridge {
  private servers: Map<string, ChildProcess> = new Map();

  async startServer(language: string, command: string, args: string[] = []): Promise<void> {
    const proc = spawn(command, args, { stdio: ["pipe", "pipe", "pipe"] });
    proc.on("error", (err) => {
      console.error(`[LSP] Failed to start ${language} server:`, err.message);
      this.servers.delete(language);
    });
    this.servers.set(language, proc);
    // LSP initialize
    const init = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { capabilities: {} } });
    proc.stdin!.write(`Content-Length: ${Buffer.byteLength(init)}\r\n\r\n${init}`);
  }

  async diagnose(file: string, content: string): Promise<Diagnostic[]> {
    // TypeScript: tsc --noEmit 간이 진단 (execFile로 injection 방지)
    try {
      const cwd = file.replace(/\/[^/]+$/, "");
      const { stdout } = await execFileAsync("npx", ["tsc", "--noEmit", "--pretty", "false"], {
        encoding: "utf-8",
        cwd,
        timeout: 30000,
      });
      return [];
    } catch (e: any) {
      const output = e.stdout || e.message || "";
      return output.split("\n").filter((l: string) => l.includes("error TS")).map((l: string) => {
        const match = l.match(/(.+)\((\d+),(\d+)\): error (TS\d+): (.+)/);
        if (!match) return null;
        return { file: match[1], line: parseInt(match[2]), column: parseInt(match[3]), severity: "error" as const, message: match[5], source: match[4] };
      }).filter(Boolean) as Diagnostic[];
    }
  }

  stop(language: string): void {
    const proc = this.servers.get(language);
    if (proc) { proc.kill(); this.servers.delete(language); }
  }

  stopAll(): void { for (const [lang] of this.servers) this.stop(lang); }
}
