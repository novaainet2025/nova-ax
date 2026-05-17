/**
 * B11: Multi-Backend — Docker/SSH/Modal 실행 환경
 */
import { execFile, spawn, ChildProcess } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

export type BackendType = "local" | "docker" | "ssh" | "modal";

export interface BackendSession {
  id: string;
  type: BackendType;
  status: "active" | "hibernating" | "terminated";
  createdAt: string;
  process?: ChildProcess;
  metadata: Record<string, string>;
}

// 허용된 로컬 명령어 (Command Injection 방지)
const ALLOWED_COMMANDS = new Set(["ls", "cat", "head", "tail", "wc", "grep", "find", "echo", "pwd", "date", "node", "npm", "npx", "git", "tsc"]);

export class MultiBackend {
  private sessions: Map<string, BackendSession> = new Map();

  async spawn(type: BackendType, config: Record<string, string> = {}): Promise<BackendSession> {
    const id = `session_${Date.now().toString(36)}`;
    let session: BackendSession = { id, type, status: "active", createdAt: new Date().toISOString(), metadata: config };

    switch (type) {
      case "docker": {
        const image = config.image || "node:22-alpine";
        // Docker image 이름 검증
        if (!/^[a-zA-Z0-9._\/-]+(:[a-zA-Z0-9._-]+)?$/.test(image)) {
          throw new Error(`Invalid docker image name: ${image}`);
        }
        const proc = spawn("docker", ["run", "-i", "--rm", "--name", id, image, "sh"], { stdio: ["pipe", "pipe", "pipe"] });
        session.process = proc;
        break;
      }
      case "ssh": {
        const host = config.host || "localhost";
        // 호스트명 검증 (injection 방지)
        if (!/^[a-zA-Z0-9._-]+$/.test(host)) {
          throw new Error(`Invalid SSH host: ${host}`);
        }
        const sshProc = spawn("ssh", ["-o", "StrictHostKeyChecking=yes", host], { stdio: ["pipe", "pipe", "pipe"] });
        session.process = sshProc;
        break;
      }
      case "local":
        // 로컬은 직접 실행
        break;
    }

    this.sessions.set(id, session);
    return session;
  }

  async execute(sessionId: string, command: string): Promise<string> {
    const session = this.sessions.get(sessionId);
    if (!session) throw new Error(`Session ${sessionId} not found`);

    if (session.type === "local") {
      // Command Injection 방지: execFile + allowlist
      const parts = command.split(/\s+/);
      const cmd = parts[0];
      const args = parts.slice(1);
      if (!ALLOWED_COMMANDS.has(cmd)) {
        return `[BLOCKED] Command not allowed: ${cmd}. Allowed: ${[...ALLOWED_COMMANDS].join(", ")}`;
      }
      try {
        const { stdout } = await execFileAsync(cmd, args, { timeout: 30000 });
        return stdout;
      } catch (e: any) { return e.message; }
    }

    if (session.process?.stdin) {
      session.process.stdin.write(command + "\n");
      return new Promise((resolve) => {
        const timeout = setTimeout(() => resolve("[timeout]"), 10000);
        session.process!.stdout!.once("data", (data) => {
          clearTimeout(timeout);
          resolve(data.toString());
        });
      });
    }
    return "No process";
  }

  terminate(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (session?.process) session.process.kill();
    if (session) session.status = "terminated";
  }

  listSessions(): BackendSession[] {
    return Array.from(this.sessions.values()).map(s => ({ ...s, process: undefined })) as any;
  }
}
