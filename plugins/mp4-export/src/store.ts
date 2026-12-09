/**
 * Export files on disk: `<dir>/<id>.part` while the browser streams the MP4 in (chunks written at their byte offset: the muxer goes back to
 * patch sizes), renamed to `<id>.mp4` when finished, with `<id>.json` holding the download name. Files older than a week are removed.
 */
import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileNameFor } from './settings';

const ID = /^[a-z0-9]{6,40}$/;
export const KEEP_MS = 7 * 24 * 3600 * 1000;

export class ExportError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export class ExportStore {
  constructor(readonly dir: string) {}

  private file(id: string, ext: 'part' | 'mp4' | 'json'): string {
    if (!ID.test(id)) throw new ExportError(400, `bad export id "${id}"`);
    return path.join(this.dir, `${id}.${ext}`);
  }

  /** A new, empty export; returns its id. */
  async create(title: string): Promise<string> {
    await fs.mkdir(this.dir, { recursive: true });
    const id = `${Date.now().toString(36)}${randomBytes(4).toString('hex')}`;
    await fs.writeFile(this.file(id, 'part'), new Uint8Array());
    await fs.writeFile(this.file(id, 'json'), JSON.stringify({ name: fileNameFor(title) }));
    return id;
  }

  /** Write `bytes` at byte `position` of an unfinished export. */
  async write(id: string, position: number, bytes: Uint8Array): Promise<void> {
    if (!Number.isSafeInteger(position) || position < 0) throw new ExportError(400, `bad position ${position}`);
    const f = this.file(id, 'part');
    let h: fs.FileHandle;
    try {
      h = await fs.open(f, 'r+');
    } catch {
      throw new ExportError(404, `no unfinished export "${id}"`);
    }
    try {
      let done = 0;
      while (done < bytes.length) {
        const { bytesWritten } = await h.write(bytes, done, bytes.length - done, position + done);
        done += bytesWritten;
      }
    } finally {
      await h.close();
    }
  }

  /** Mark an export finished; returns its size and download name. */
  async finish(id: string): Promise<{ size: number; name: string }> {
    const part = this.file(id, 'part');
    try {
      await fs.rename(part, this.file(id, 'mp4'));
    } catch {
      throw new ExportError(404, `no unfinished export "${id}"`);
    }
    return this.info(id);
  }

  async info(id: string): Promise<{ size: number; name: string }> {
    let size: number;
    try {
      size = (await fs.stat(this.file(id, 'mp4'))).size;
    } catch {
      throw new ExportError(404, `no finished export "${id}"`);
    }
    let name = 'OpeNotes.mp4';
    try {
      name = (JSON.parse(await fs.readFile(this.file(id, 'json'), 'utf8')) as { name?: string }).name ?? name;
    } catch { /* keep the default */ }
    return { size, name };
  }

  /** Path of a finished export (for download). */
  async finished(id: string): Promise<{ file: string; name: string }> {
    const { name } = await this.info(id);
    return { file: this.file(id, 'mp4'), name };
  }

  /** Delete an export, finished or not (cancel). */
  async remove(id: string): Promise<void> {
    await Promise.all((['part', 'mp4', 'json'] as const).map((e) => fs.rm(this.file(id, e), { force: true })));
  }

  /** Remove exports last written more than `maxAgeMs` ago; returns how many files went. */
  async cleanup(maxAgeMs = KEEP_MS, now = Date.now()): Promise<number> {
    let names: string[];
    try {
      names = await fs.readdir(this.dir);
    } catch {
      return 0;
    }
    let n = 0;
    for (const name of names) {
      if (!/^[a-z0-9]{6,40}\.(part|mp4|json)$/.test(name)) continue;
      const full = path.join(this.dir, name);
      try {
        if (now - (await fs.stat(full)).mtimeMs > maxAgeMs) {
          await fs.rm(full, { force: true });
          n++;
        }
      } catch { /* gone meanwhile */ }
    }
    return n;
  }
}
