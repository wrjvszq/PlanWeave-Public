import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const boards = sqliteTable("boards", {
  id: text("id").primaryKey(),
  ownerEmail: text("owner_email").notNull(),
  data: text("data").notNull(),
  revision: integer("revision").notNull().default(1),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedBy: text("updated_by").notNull(),
});

export const boardVersions = sqliteTable("board_versions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  boardId: text("board_id").notNull(),
  revision: integer("revision").notNull(),
  data: text("data").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  createdBy: text("created_by").notNull(),
}, (table) => [
  uniqueIndex("board_versions_board_revision_unique").on(table.boardId, table.revision),
  index("board_versions_board_created_at_idx").on(table.boardId, table.createdAt),
]);
