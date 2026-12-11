import type { Database, Notification } from "../database/types.ts";
import { ApiError } from "./validation.ts";

type NotificationRow = Omit<Notification, "read"> & { read: number };

export function notificationsRepository(db: Database) {
  const all = (): Notification[] =>
    db
      .prepare(
        "SELECT id,category,title,text,href,action,created_at AS date,read FROM notifications ORDER BY created_at DESC,rowid DESC",
      )
      .all<NotificationRow>()
      .map((row) => ({ ...row, read: Boolean(row.read) }));
  return {
    all,
    setRead(id: string, read: unknown) {
      if (typeof read !== "boolean")
        throw new ApiError(400, "Le statut doit être un booléen.", "read");
      const { changes } = db
        .prepare("UPDATE notifications SET read=? WHERE id=?")
        .run(Number(read), id);
      if (!changes) throw new ApiError(404, "Notification introuvable.");
      return all().find((notification) => notification.id === id)!;
    },
    /**
     * Aligne les notifications d’un préfixe sur la liste donnée : les nouvelles sont
     * déposées une seule fois, celles qui ne sont plus d’actualité disparaissent.
     */
    sync(
      prefix: string,
      notices: (Pick<Notification, "id" | "title" | "text" | "href" | "action" | "date"> & {
        category: string;
      })[],
    ) {
      const kept = new Set(notices.map((notice) => notice.id));
      for (const { id } of db
        .prepare("SELECT id FROM notifications WHERE substr(id,1,?)=?")
        .all<{ id: string }>(prefix.length, prefix))
        if (!kept.has(id))
          db.prepare("DELETE FROM notifications WHERE id=?").run(id);
      for (const notice of notices)
        db.prepare(
          "INSERT INTO notifications(id,category,title,text,href,action,created_at,read) VALUES (?,?,?,?,?,?,?,0) ON CONFLICT(id) DO UPDATE SET title=excluded.title,text=excluded.text,href=excluded.href,action=excluded.action",
        ).run(
          notice.id,
          notice.category,
          notice.title,
          notice.text,
          notice.href,
          notice.action,
          notice.date,
        );
    },
    readAll() {
      db.prepare("UPDATE notifications SET read=1 WHERE read=0").run();
      return all();
    },
  };
}
