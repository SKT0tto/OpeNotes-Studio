/**
 * Node side of the MP4 export plugin: the browser renders and encodes, then streams the MP4 bytes here (positioned chunks), so a long
 * film never has to fit in the page's memory. Files live in `data/plugins/mp4-export/exports/`.
 *
 *   POST   /jobs                 { title }        -> { id }
 *   PUT    /jobs/:id/chunk?pos=N  raw bytes       -> 204
 *   POST   /jobs/:id/finish                       -> { size, name }
 *   GET    /jobs/:id/file                         the MP4 (attachment)
 *   DELETE /jobs/:id                              -> 204 (cancel / remove)
 */
import path from 'node:path';
import express, { type Router } from 'express';
import type { PluginServerContext } from '../../../shared/plugins/api';
import { ExportError, ExportStore } from './store';

export function exportRoutes(router: Router, store: ExportStore): void {
  const wrap = (fn: (req: express.Request, res: express.Response) => Promise<void>) => (req: express.Request, res: express.Response) => {
    fn(req, res).catch((e: unknown) => {
      const status = e instanceof ExportError ? e.status : 500;
      if (!res.headersSent) res.status(status).json({ error: (e as Error).message });
    });
  };
  const id = (req: express.Request) => String(req.params.id);
  router.post('/jobs', wrap(async (req, res) => {
    const title = typeof (req.body as { title?: unknown } | undefined)?.title === 'string' ? (req.body as { title: string }).title : '';
    res.json({ id: await store.create(title) });
  }));
  router.put('/jobs/:id/chunk', express.raw({ type: () => true, limit: '64mb' }), wrap(async (req, res) => {
    const pos = Number(req.query.pos);
    const body = Buffer.isBuffer(req.body) ? new Uint8Array(req.body.buffer, req.body.byteOffset, req.body.length) : new Uint8Array();
    await store.write(id(req), pos, body);
    res.status(204).end();
  }));
  router.post('/jobs/:id/finish', wrap(async (req, res) => {
    res.json(await store.finish(id(req)));
  }));
  router.get('/jobs/:id/file', wrap(async (req, res) => {
    const f = await store.finished(id(req));
    res.setHeader('content-type', 'video/mp4');
    res.setHeader('content-disposition', `attachment; filename="export.mp4"; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    res.sendFile(f.file);
  }));
  router.delete('/jobs/:id', wrap(async (req, res) => {
    await store.remove(id(req));
    res.status(204).end();
  }));
}

export default async function register(ctx: PluginServerContext): Promise<void> {
  const store = new ExportStore(path.join(ctx.dataDir, 'exports'));
  const gone = await store.cleanup();
  if (gone > 0) ctx.log(`removed ${gone} export file(s) older than 7 days`);
  exportRoutes(ctx.router, store);
}
