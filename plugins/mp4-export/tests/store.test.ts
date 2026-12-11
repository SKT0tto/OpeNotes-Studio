import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { exportRoutes } from '../src/server';
import { ExportStore, KEEP_MS } from '../src/store';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mp4x-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('ExportStore', () => {
  it('writes chunks at their offsets (out of order), then finishes', async () => {
    const s = new ExportStore(dir);
    const id = await s.create('排练');
    await s.write(id, 4, new Uint8Array([5, 6, 7]));
    await s.write(id, 0, new Uint8Array([1, 2, 3, 4]));
    await s.write(id, 1, new Uint8Array([9])); // the muxer goes back to patch a size
    const info = await s.finish(id);
    expect(info).toEqual({ size: 7, name: '排练.mp4' });
    const f = await s.finished(id);
    expect([...fs.readFileSync(f.file)]).toEqual([1, 9, 3, 4, 5, 6, 7]);
    await expect(s.write(id, 0, new Uint8Array([1]))).rejects.toMatchObject({ status: 404 });
  });

  it('refuses bad ids and positions', async () => {
    const s = new ExportStore(dir);
    await expect(s.write('../x', 0, new Uint8Array())).rejects.toMatchObject({ status: 400 });
    const id = await s.create('a');
    await expect(s.write(id, -1, new Uint8Array([1]))).rejects.toMatchObject({ status: 400 });
    await expect(s.finished(id)).rejects.toMatchObject({ status: 404 });
  });

  it('removes an export and cleans up old files only', async () => {
    const s = new ExportStore(dir);
    const a = await s.create('a');
    const b = await s.create('b');
    await s.remove(a);
    expect(fs.readdirSync(dir).filter((n) => n.startsWith(a))).toEqual([]);
    fs.writeFileSync(path.join(dir, 'keep-me.txt'), 'x');
    expect(await s.cleanup(KEEP_MS, Date.now() + KEEP_MS + 1000)).toBe(2); // b.part + b.json
    expect(fs.readdirSync(dir)).toEqual(['keep-me.txt']);
    void b;
  });
});

describe('export routes', () => {
  it('create -> chunks -> finish -> download, and cancel deletes', async () => {
    const app = express();
    const router = express.Router();
    router.use(express.json());
    exportRoutes(router, new ExportStore(dir));
    app.use('/x', router);
    const server = app.listen(0);
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/x`;
    try {
      const { id } = (await (await fetch(`${base}/jobs`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Demo' }) })).json()) as { id: string };
      expect((await fetch(`${base}/jobs/${id}/chunk?pos=2`, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: new Uint8Array([3, 4]) })).status).toBe(204);
      expect((await fetch(`${base}/jobs/${id}/chunk?pos=0`, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: new Uint8Array([1, 2]) })).status).toBe(204);
      expect(await (await fetch(`${base}/jobs/${id}/finish`, { method: 'POST' })).json()).toEqual({ size: 4, name: 'Demo.mp4' });
      const file = await fetch(`${base}/jobs/${id}/file`);
      expect(file.headers.get('content-type')).toBe('video/mp4');
      expect(file.headers.get('content-disposition')).toContain("filename*=UTF-8''Demo.mp4");
      expect([...new Uint8Array(await file.arrayBuffer())]).toEqual([1, 2, 3, 4]);
      expect((await fetch(`${base}/jobs/${id}`, { method: 'DELETE' })).status).toBe(204);
      expect((await fetch(`${base}/jobs/${id}/file`)).status).toBe(404);
      expect((await fetch(`${base}/jobs/BAD!/finish`, { method: 'POST' })).status).toBe(400);
    } finally {
      server.close();
    }
  });
});
