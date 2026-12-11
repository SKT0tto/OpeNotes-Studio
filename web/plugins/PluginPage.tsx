/** `/plugin/<pluginId>/<pageId>?…`: a page a plugin registered (`host.registerPage`), e.g. a long-running export in a tab of its own. */
import { useEffect, useMemo } from 'react';
import { usePlugins } from './registry';

export function PluginPage({ pluginId, pageId }: { pluginId: string; pageId: string }) {
  const loaded = usePlugins((s) => s.loaded);
  const page = usePlugins((s) => s.pages.find((p) => p.pluginId === pluginId && p.id === pageId));
  const info = usePlugins((s) => s.info.find((p) => p.id === pluginId));
  const params = useMemo(() => new URLSearchParams(location.search), []);
  useEffect(() => {
    if (page) document.title = `${page.title} · OpeNotes Studio`;
  }, [page]);
  if (page) return <page.component params={params} />;
  if (!loaded) return <p className="empty" data-testid="plugin-page-loading">加载插件…</p>;
  return (
    <p className="empty" data-testid="plugin-page-missing">
      {info ? (info.error ? `插件「${info.name}」加载失败：${info.error}` : `插件「${info.name}」没有页面「${pageId}」。`) : `没有安装插件「${pluginId}」。`}
    </p>
  );
}
