// Traduz os níveis gravados no histórico do painel. A API e o painel continuam
// falando `info`/`aviso`/`erro`; a conversão fica na borda da persistência.
export const migracaoEnglishLevels = {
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
