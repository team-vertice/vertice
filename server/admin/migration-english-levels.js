// Translates the levels recorded in the panel history. A API and the panel continues
// speaking `info`/`aviso`/`erro`; the conversion sits on the edge of persistence.
export const englishLevelsMigration = {
  async up(db) {
    await db
      .updateTable("admin_events")
      .set({ level: "warning" })
      .where("level", "=", "aviso")
      .execute();
    await db
      .updateTable("admin_events")
      .set({ level: "error" })
      .where("level", "=", "erro")
      .execute();
  },

  async down(db) {
    await db
      .updateTable("admin_events")
      .set({ level: "aviso" })
      .where("level", "=", "warning")
      .execute();
    await db
      .updateTable("admin_events")
      .set({ level: "erro" })
      .where("level", "=", "error")
      .execute();
  },
};
