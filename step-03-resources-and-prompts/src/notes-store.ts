import { z } from "zod";

/** The tag values a sales rep can put on an account note. */
export const NOTE_TAGS = [
  "customer",
  "follow_up",
  "sales",
  "inventory",
  "other",
] as const;

export type NoteTag = (typeof NOTE_TAGS)[number];

export const noteSchema = z.object({
  id: z.string(),
  title: z.string(),
  body: z.string(),
  tag: z.enum([...NOTE_TAGS]),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type Note = z.infer<typeof noteSchema>;

const KEY_PREFIX = "note:";

// A tight ID format lets tools reject guessed or malformed IDs before any
// storage call, and stops one note from being addressed as another.
export const NOTE_ID_PATTERN =
  /^note_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function noteKey(id: string): string {
  return `${KEY_PREFIX}${id}`;
}

export function newNoteId(): string {
  return `note_${crypto.randomUUID()}`;
}

/** Never trust stored JSON as a Note without checking it. */
function isNote(value: unknown): value is Note {
  return noteSchema.safeParse(value).success;
}

export async function readNote(
  kv: KVNamespace,
  id: string,
): Promise<Note | null> {
  const raw = await kv.get(noteKey(id));
  if (raw === null) return null;
  const parsed: unknown = JSON.parse(raw);
  return isNote(parsed) ? parsed : null;
}

export async function writeNote(kv: KVNamespace, note: Note): Promise<void> {
  await kv.put(noteKey(note.id), JSON.stringify(note));
}

export async function deleteNote(kv: KVNamespace, id: string): Promise<void> {
  await kv.delete(noteKey(id));
}

export interface NoteList {
  notes: Note[];
  truncated: boolean;
}

/**
 * List notes newest first. `limit` is applied after filtering so the caller
 * always gets the most recent matching notes, and KV pages are followed until
 * enough notes are found or the namespace is exhausted.
 */
export async function listNotes(
  kv: KVNamespace,
  tag: NoteTag | undefined,
  limit: number,
): Promise<NoteList> {
  const matches: Note[] = [];
  let cursor: string | undefined;

  do {
    const page = await kv.list({ prefix: KEY_PREFIX, cursor, limit: 100 });
    for (const key of page.keys) {
      const note = await readNote(kv, key.name.slice(KEY_PREFIX.length));
      if (note !== null && (tag === undefined || note.tag === tag)) {
        matches.push(note);
      }
      if (matches.length >= limit) {
        return { notes: newestFirst(matches).slice(0, limit), truncated: true };
      }
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor !== undefined);

  return { notes: newestFirst(matches), truncated: false };
}

function newestFirst(notes: Note[]): Note[] {
  return [...notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
