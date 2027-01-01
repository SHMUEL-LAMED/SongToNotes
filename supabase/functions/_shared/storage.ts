/**
 * Reading everything, for the jobs that delete: every row of a query and
 * every file under a folder, page after page. A read that fails throws —
 * a clean-up that works from half a list deletes what it should have kept.
 */
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

const PAGE = 1000;
const REMOVE_BATCH = 500;

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/** Every row. `page` must order its rows, or a row can slip between two pages. */
export async function allRows<T>(page: (from: number, to: number) => Page<T>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1);
    if (error) throw new Error(`rows could not be read: ${error.message}`);
    // The project may cap a page below what was asked for, so only an empty one is the end.
    if (!data?.length) return rows;
    rows.push(...data);
  }
}

export type StoredObject = { path: string; bytes: number; createdAt: string | null; updatedAt: string | null };

/** Every file under `folder`, the folders inside it included. */
export async function allFiles(admin: SupabaseClient, bucket: string, folder: string): Promise<StoredObject[]> {
  const files: StoredObject[] = [];
  const inside: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await admin.storage
      .from(bucket)
      .list(folder, { limit: PAGE, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw new Error(`files could not be listed: ${error.message}`);
    for (const item of data ?? []) {
      const path = folder ? `${folder}/${item.name}` : item.name;
      // A folder is listed like a file, without an id.
      if (!item.id) inside.push(path);
      else {
        files.push({
          path,
          bytes: (item.metadata as { size?: number } | null)?.size ?? 0,
          createdAt: item.created_at ?? null,
          updatedAt: item.updated_at ?? null,
        });
      }
    }
    if ((data ?? []).length < PAGE) break;
  }
  for (const path of inside) files.push(...(await allFiles(admin, bucket, path)));
  return files;
}

export async function removeFiles(admin: SupabaseClient, bucket: string, paths: string[]) {
  for (let at = 0; at < paths.length; at += REMOVE_BATCH) {
    const { error } = await admin.storage.from(bucket).remove(paths.slice(at, at + REMOVE_BATCH));
    if (error) throw new Error(`files could not be removed: ${error.message}`);
  }
}
