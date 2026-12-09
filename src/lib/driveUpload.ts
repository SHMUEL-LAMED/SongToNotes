import { getSupabase } from "./supabase";

export type PendingDriveFile = { file: File; owner: string | null };
const eventName = "song-to-notes:drive-upload";
let pending: PendingDriveFile | null = null;

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("song-to-notes-drive", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("pending");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function persist(value: PendingDriveFile | null) {
  const db = await database();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("pending", "readwrite");
      if (value) tx.objectStore("pending").put(value, "file");
      else tx.objectStore("pending").delete("file");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export async function readDrivePending(): Promise<PendingDriveFile | null> {
  if (pending) return pending;
  const db = await database();
  try {
    const saved = await new Promise<PendingDriveFile | null>((resolve, reject) => {
      const request = db.transaction("pending").objectStore("pending").get("file");
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => reject(request.error);
    });
    if (!pending) pending = saved;
    return pending;
  } finally { db.close(); }
}

export function onDrivePending(listener: (value: PendingDriveFile | null) => void) {
  const handle = () => listener(pending);
  window.addEventListener(eventName, handle);
  return () => window.removeEventListener(eventName, handle);
}

export function uploadToDrive(data: BlobPart, filename: string, type: string) {
  if (pending) { window.dispatchEvent(new Event(eventName)); return; }
  pending = { file: new File([data], filename, { type: type || "application/octet-stream" }), owner: null };
  window.dispatchEvent(new Event(eventName));
}

export async function clearDrivePending() {
  pending = null;
  await persist(null).catch(() => undefined);
  window.dispatchEvent(new Event(eventName));
}

export async function connectDrive(value: PendingDriveFile, owner: string | null) {
  await persist({ ...value, owner });
  const { error } = await (await getSupabase()).auth.signInWithOAuth({
    provider: "google",
    options: {
      scopes: "https://www.googleapis.com/auth/drive.file",
      redirectTo: new URL(import.meta.env.BASE_URL, window.location.origin).toString(),
      queryParams: { prompt: "consent", include_granted_scopes: "true" },
    },
  });
  if (error) throw error;
}

export class DriveAuthError extends Error {}

export async function sendDriveFile(value: PendingDriveFile, progress: (percent: number) => void) {
  const { data: { session }, error } = await (await getSupabase()).auth.getSession();
  if (error || !session?.provider_token) throw new DriveAuthError("יש לחבר את Google Drive.");
  if (value.owner && session.user.id !== value.owner) throw new Error("החשבון השתנה. יש לחזור לחשבון המקורי או לבטל את ההעלאה.");
  const file = value.file;
  const endpoint = "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,webViewLink";
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${session.provider_token}`, "Content-Type": "application/json", "X-Upload-Content-Type": file.type || "application/octet-stream", "X-Upload-Content-Length": String(file.size) },
    body: JSON.stringify({ name: file.name, mimeType: file.type || "application/octet-stream" }),
  });
  if (response.status === 401 || response.status === 403) {
    const detail = await response.text();
    if (/accessNotConfigured|SERVICE_DISABLED/i.test(detail)) throw new Error("Google Drive API אינו פעיל בפרויקט Google Cloud של האתר.");
    throw new DriveAuthError("נדרשת הרשאה לדרייב.");
  }
  if (!response.ok) throw new Error(`לא ניתן להתחיל העלאה (${response.status}).`);
  const url = response.headers.get("Location");
  if (!url || new URL(url).origin !== "https://www.googleapis.com") throw new Error("לא התקבלה כתובת העלאה תקינה.");
  return await new Promise<{ id: string; name: string; webViewLink?: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = e => { if (e.lengthComputable) progress(Math.round(100 * e.loaded / e.total)); };
    xhr.onerror = () => reject(new Error("החיבור לדרייב נכשל."));
    xhr.onload = () => {
      if (xhr.status === 401 || xhr.status === 403) { reject(new DriveAuthError("נדרשת הרשאה חדשה.")); return; }
      if (xhr.status < 200 || xhr.status >= 300) { reject(new Error(`ההעלאה נכשלה (${xhr.status}).`)); return; }
      try { const result = JSON.parse(xhr.responseText); if (!result.id) throw new Error(); resolve(result); } catch { reject(new Error("התקבלה תשובה לא תקינה מדרייב.")); }
    };
    xhr.send(file);
  });
}
