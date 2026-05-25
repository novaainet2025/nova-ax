/**
 * Communications Engine — 내부 공지, 팀 알림, 미팅 스케줄러, 뉴스레터 발행
 * Tables: announcements, meetings, newsletters
 */
import Database from "better-sqlite3";
import crypto from "crypto";

export interface Announcement {
  id: string;
  title: string;
  content: string;
  author: string;
  priority: "low" | "normal" | "high" | "urgent";
  audience: string;        // "all" | department name
  pinned: boolean;
  readBy: string[];
  expiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Meeting {
  id: string;
  title: string;
  description?: string;
  organizer: string;
  participants: string[];  // agentId[]
  scheduledAt: string;
  durationMin: number;
  location?: string;       // "zoom" | "slack" | "teams" | room name
  status: "scheduled" | "ongoing" | "completed" | "cancelled";
  agenda?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Newsletter {
  id: string;
  title: string;
  content: string;
  edition: number;
  audience: string;
  author: string;
  status: "draft" | "review" | "sent" | "archived";
  sentAt?: string;
  openCount: number;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export class CommsEngine {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS announcements (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        author TEXT NOT NULL,
        priority TEXT DEFAULT 'normal',
        audience TEXT DEFAULT 'all',
        pinned INTEGER DEFAULT 0,
        read_by TEXT DEFAULT '[]',
        expires_at TEXT,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_ann_priority ON announcements(priority);
      CREATE INDEX IF NOT EXISTS idx_ann_audience ON announcements(audience);
      CREATE INDEX IF NOT EXISTS idx_ann_date ON announcements(created_at DESC);

      CREATE TABLE IF NOT EXISTS meetings (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT,
        organizer TEXT NOT NULL,
        participants TEXT NOT NULL DEFAULT '[]',
        scheduled_at TEXT NOT NULL,
        duration_min INTEGER DEFAULT 30,
        location TEXT,
        status TEXT DEFAULT 'scheduled',
        agenda TEXT,
        notes TEXT,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_meetings_status ON meetings(status);
      CREATE INDEX IF NOT EXISTS idx_meetings_scheduled ON meetings(scheduled_at);

      CREATE TABLE IF NOT EXISTS newsletters (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        edition INTEGER DEFAULT 1,
        audience TEXT DEFAULT 'all',
        author TEXT NOT NULL,
        status TEXT DEFAULT 'draft',
        sent_at TEXT,
        open_count INTEGER DEFAULT 0,
        tags TEXT DEFAULT '[]',
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_nl_status ON newsletters(status);
      CREATE INDEX IF NOT EXISTS idx_nl_edition ON newsletters(edition DESC);
    `);
  }

  // ── Announcements ──────────────────────────────────────────────

  createAnnouncement(
    title: string,
    content: string,
    author: string,
    opts: { priority?: Announcement["priority"]; audience?: string; pinned?: boolean; expiresAt?: string } = {}
  ): string {
    const id = `ann_${crypto.randomUUID().slice(0, 8)}`;
    this.db.prepare(`
      INSERT INTO announcements (id, title, content, author, priority, audience, pinned, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, title, content, author,
      opts.priority || "normal",
      opts.audience || "all",
      opts.pinned ? 1 : 0,
      opts.expiresAt || null
    );
    return id;
  }

  /** 브로드캐스트 — high 우선순위 공지 단축 */
  broadcast(message: string, author: string): string {
    return this.createAnnouncement(`[Broadcast] ${message.slice(0, 60)}`, message, author, { priority: "high" });
  }

  getAnnouncements(opts: {
    audience?: string; priority?: string; pinned?: boolean; activeOnly?: boolean; limit?: number;
  } = {}): Announcement[] {
    let sql = "SELECT * FROM announcements WHERE 1=1";
    const params: (string | number)[] = [];
    if (opts.audience) { sql += " AND (audience=? OR audience='all')"; params.push(opts.audience); }
    if (opts.priority) { sql += " AND priority=?"; params.push(opts.priority); }
    if (opts.pinned !== undefined) { sql += " AND pinned=?"; params.push(opts.pinned ? 1 : 0); }
    if (opts.activeOnly) { sql += " AND (expires_at IS NULL OR expires_at > datetime('now'))"; }
    sql += " ORDER BY pinned DESC, created_at DESC LIMIT ?";
    params.push(opts.limit || 50);
    return (this.db.prepare(sql).all(...params) as any[]).map(r => this.rowToAnn(r));
  }

  markRead(announcementId: string, agentId: string): boolean {
    const row = this.db.prepare("SELECT read_by FROM announcements WHERE id=?").get(announcementId) as any;
    if (!row) return false;
    const readBy: string[] = JSON.parse(row.read_by);
    if (readBy.includes(agentId)) return true;
    readBy.push(agentId);
    this.db.prepare("UPDATE announcements SET read_by=?, updated_at=datetime('now') WHERE id=?").run(JSON.stringify(readBy), announcementId);
    return true;
  }

  pinAnnouncement(id: string, pinned: boolean): boolean {
    return this.db.prepare("UPDATE announcements SET pinned=?, updated_at=datetime('now') WHERE id=?").run(pinned ? 1 : 0, id).changes > 0;
  }

  deleteAnnouncement(id: string): boolean {
    return this.db.prepare("DELETE FROM announcements WHERE id=?").run(id).changes > 0;
  }

  // ── Meetings ───────────────────────────────────────────────────

  scheduleMeeting(
    title: string,
    organizer: string,
    scheduledAt: string,
    opts: {
      description?: string; participants?: string[]; durationMin?: number;
      location?: string; agenda?: string;
    } = {}
  ): string {
    const id = `mtg_${crypto.randomUUID().slice(0, 8)}`;
    this.db.prepare(`
      INSERT INTO meetings (id, title, description, organizer, participants, scheduled_at, duration_min, location, agenda)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, title,
      opts.description || null,
      organizer,
      JSON.stringify(opts.participants || []),
      scheduledAt,
      opts.durationMin || 30,
      opts.location || null,
      opts.agenda || null
    );
    return id;
  }

  getMeetings(opts: {
    status?: string; organizer?: string; from?: string; to?: string; limit?: number;
  } = {}): Meeting[] {
    let sql = "SELECT * FROM meetings WHERE 1=1";
    const params: (string | number)[] = [];
    if (opts.status) { sql += " AND status=?"; params.push(opts.status); }
    if (opts.organizer) { sql += " AND organizer=?"; params.push(opts.organizer); }
    if (opts.from) { sql += " AND scheduled_at>=?"; params.push(opts.from); }
    if (opts.to) { sql += " AND scheduled_at<=?"; params.push(opts.to); }
    sql += " ORDER BY scheduled_at ASC LIMIT ?";
    params.push(opts.limit || 50);
    return (this.db.prepare(sql).all(...params) as any[]).map(r => this.rowToMeeting(r));
  }

  getUpcomingMeetings(withinHours = 24): Meeting[] {
    const from = new Date().toISOString();
    const to = new Date(Date.now() + withinHours * 3_600_000).toISOString();
    return this.getMeetings({ status: "scheduled", from, to, limit: 20 });
  }

  addParticipant(meetingId: string, agentId: string): boolean {
    const row = this.db.prepare("SELECT participants FROM meetings WHERE id=?").get(meetingId) as any;
    if (!row) return false;
    const list: string[] = JSON.parse(row.participants);
    if (!list.includes(agentId)) list.push(agentId);
    return this.db.prepare("UPDATE meetings SET participants=?, updated_at=datetime('now') WHERE id=?").run(JSON.stringify(list), meetingId).changes > 0;
  }

  completeMeeting(meetingId: string, notes: string): boolean {
    return this.db.prepare(
      "UPDATE meetings SET status='completed', notes=?, updated_at=datetime('now') WHERE id=?"
    ).run(notes, meetingId).changes > 0;
  }

  cancelMeeting(id: string): boolean {
    return this.db.prepare(
      "UPDATE meetings SET status='cancelled', updated_at=datetime('now') WHERE id=?"
    ).run(id).changes > 0;
  }

  startMeeting(id: string): boolean {
    return this.db.prepare(
      "UPDATE meetings SET status='ongoing', updated_at=datetime('now') WHERE id=? AND status='scheduled'"
    ).run(id).changes > 0;
  }

  // ── Newsletters ────────────────────────────────────────────────

  createNewsletter(
    title: string,
    content: string,
    author: string,
    opts: { audience?: string; tags?: string[]; draft?: boolean } = {}
  ): string {
    const id = `nl_${crypto.randomUUID().slice(0, 8)}`;
    const edition = ((this.db.prepare("SELECT MAX(edition) as e FROM newsletters").get() as any)?.e || 0) + 1;
    this.db.prepare(`
      INSERT INTO newsletters (id, title, content, edition, audience, author, status, tags)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, title, content, edition,
      opts.audience || "all",
      author,
      opts.draft === false ? "review" : "draft",
      JSON.stringify(opts.tags || [])
    );
    return id;
  }

  sendNewsletter(id: string): boolean {
    const sentAt = new Date().toISOString();
    return this.db.prepare(
      "UPDATE newsletters SET status='sent', sent_at=?, updated_at=datetime('now') WHERE id=? AND status IN ('draft','review')"
    ).run(sentAt, id).changes > 0;
  }

  archiveNewsletter(id: string): boolean {
    return this.db.prepare(
      "UPDATE newsletters SET status='archived', updated_at=datetime('now') WHERE id=?"
    ).run(id).changes > 0;
  }

  recordOpen(id: string): void {
    this.db.prepare("UPDATE newsletters SET open_count=open_count+1 WHERE id=?").run(id);
  }

  getNewsletters(opts: { status?: string; audience?: string; limit?: number } = {}): Newsletter[] {
    let sql = "SELECT * FROM newsletters WHERE 1=1";
    const params: (string | number)[] = [];
    if (opts.status) { sql += " AND status=?"; params.push(opts.status); }
    if (opts.audience) { sql += " AND (audience=? OR audience='all')"; params.push(opts.audience); }
    sql += " ORDER BY edition DESC LIMIT ?";
    params.push(opts.limit || 50);
    return (this.db.prepare(sql).all(...params) as any[]).map(r => this.rowToNewsletter(r));
  }

  // ── Team Notifications (경량 알림 — announcement 래퍼) ──────────

  notify(targetAgentId: string, message: string, fromAgent: string): string {
    return this.createAnnouncement(
      `알림 → ${targetAgentId}`,
      message, fromAgent,
      { audience: targetAgentId, priority: "normal" }
    );
  }

  getUnread(agentId: string): Announcement[] {
    const rows = this.db.prepare(
      "SELECT * FROM announcements WHERE (audience='all' OR audience=?) AND json_extract(read_by,'$') NOT LIKE ? ORDER BY created_at DESC LIMIT 30"
    ).all(agentId, `%"${agentId}"%`) as any[];
    return rows.map(r => this.rowToAnn(r));
  }

  // ── Stats ──────────────────────────────────────────────────────

  getStats() {
    const a = (this.db.prepare("SELECT COUNT(*) as c FROM announcements").get() as any).c;
    const aUrgent = (this.db.prepare("SELECT COUNT(*) as c FROM announcements WHERE priority='urgent'").get() as any).c;
    const aPinned = (this.db.prepare("SELECT COUNT(*) as c FROM announcements WHERE pinned=1").get() as any).c;
    const m = (this.db.prepare("SELECT COUNT(*) as c FROM meetings").get() as any).c;
    const mScheduled = (this.db.prepare("SELECT COUNT(*) as c FROM meetings WHERE status='scheduled'").get() as any).c;
    const mCompleted = (this.db.prepare("SELECT COUNT(*) as c FROM meetings WHERE status='completed'").get() as any).c;
    const n = (this.db.prepare("SELECT COUNT(*) as c FROM newsletters").get() as any).c;
    const nSent = (this.db.prepare("SELECT COUNT(*) as c FROM newsletters WHERE status='sent'").get() as any).c;
    const nDraft = (this.db.prepare("SELECT COUNT(*) as c FROM newsletters WHERE status='draft'").get() as any).c;
    const totalOpens = (this.db.prepare("SELECT COALESCE(SUM(open_count),0) as s FROM newsletters").get() as any).s;

    return {
      announcements: { total: a, urgent: aUrgent, pinned: aPinned },
      meetings: { total: m, scheduled: mScheduled, completed: mCompleted },
      newsletters: { total: n, sent: nSent, draft: nDraft, totalOpens },
    };
  }

  // ── Row mappers ────────────────────────────────────────────────

  private rowToAnn(r: any): Announcement {
    return {
      id: r.id, title: r.title, content: r.content, author: r.author,
      priority: r.priority, audience: r.audience, pinned: r.pinned === 1,
      readBy: JSON.parse(r.read_by || "[]"),
      expiresAt: r.expires_at ?? undefined,
      createdAt: r.created_at, updatedAt: r.updated_at,
    };
  }

  private rowToMeeting(r: any): Meeting {
    return {
      id: r.id, title: r.title, description: r.description ?? undefined,
      organizer: r.organizer, participants: JSON.parse(r.participants || "[]"),
      scheduledAt: r.scheduled_at, durationMin: r.duration_min,
      location: r.location ?? undefined, status: r.status,
      agenda: r.agenda ?? undefined, notes: r.notes ?? undefined,
      createdAt: r.created_at, updatedAt: r.updated_at,
    };
  }

  private rowToNewsletter(r: any): Newsletter {
    return {
      id: r.id, title: r.title, content: r.content,
      edition: r.edition, audience: r.audience, author: r.author,
      status: r.status, sentAt: r.sent_at ?? undefined,
      openCount: r.open_count, tags: JSON.parse(r.tags || "[]"),
      createdAt: r.created_at, updatedAt: r.updated_at,
    };
  }
}
