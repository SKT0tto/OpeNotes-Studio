/** Browser side of the MP4 export plugin: buttons in the editor's top bar and the play page, and the export page itself. */
import type { HostApi, PluginWebModule } from '../../../shared/plugins/api';
import { EditorExportDialog, ExportDialog } from './web/Dialog';
import { ExportPage } from './web/ExportPage';
import { setHost } from './web/host';
import { CSS } from './web/style';

const plugin: PluginWebModule = {
  activate(host: HostApi) {
    setHost(host);
    if (!document.getElementById('mp4-export-style')) {
      const el = document.createElement('style');
      el.id = 'mp4-export-style';
      el.textContent = CSS;
      document.head.appendChild(el);
    }
    // these interfaces arrived with studio 1.4.0: an older studio simply shows no export button
    if (typeof host.registerPage !== 'function' || typeof host.render?.openOffline !== 'function') return;
    host.registerTopBarButton({ id: 'export', label: '导出 MP4', title: '把项目渲染成 MP4 视频（插件）', dialog: EditorExportDialog });
    host.registerPlayButton({ id: 'export', label: '导出 MP4', title: '把项目渲染成 MP4 视频（插件）', dialog: ExportDialog });
    host.registerPage({ id: 'export', title: '导出 MP4', component: ExportPage });
  },
};
export default plugin;
