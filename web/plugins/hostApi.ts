import { useSyncExternalStore } from 'react';
import { PLUGIN_API_VERSION, type HostApi, type OfflineRenderSession, type StudioSnapshot } from '@shared/plugins/api';
import pkg from '../../package.json';
import { Modal, Row, Section } from '../editor/ui';
import { useProject } from '../store/projectStore';
import { notify } from '../store/uiStore';
import { useVoicePrefs } from '../store/voicePrefs';
import { fetchHealth } from '../api';
import { fetchProject } from '../play/fetchProject';
import { applyBeatVoice } from './patches';
import brandIconUrl from '../editor/brand/icon.svg?url';
import brandWordmarkUrl from '../editor/brand/wordmark.svg?url';
import { addButton, addPage, addPlayButton, addSection, pluginPageUrl } from './registry';

const snapshot = (): StudioSnapshot => {
  const s = useProject.getState();
  return { project: s.project, selection: s.selection };
};
let cache = snapshot();
const current = (): StudioSnapshot => {
  const s = useProject.getState();
  if (cache.project !== s.project || cache.selection !== s.selection) cache = snapshot();
  return cache;
};

/** The API object one plugin gets. */
export function createHostApi(pluginId: string): HostApi {
  return {
    apiVersion: PLUGIN_API_VERSION,
    studioVersion: pkg.version,
    brand: { wordmarkUrl: brandWordmarkUrl, iconUrl: brandIconUrl },
    registerTopBarButton: (b) => addButton({ pluginId, ...b }),
    registerInspectorSection: (s) => addSection({ pluginId, ...s }),
    registerPlayButton: (b) => addPlayButton({ pluginId, ...b }),
    registerPage: (p) => addPage({ pluginId, ...p }),
    pageUrl: (id, params) => pluginPageUrl(pluginId, id, params),
    loadProject: fetchProject,
    render: {
      openOffline: async (opts): Promise<OfflineRenderSession> => {
        const [health, project, mod] = await Promise.all([fetchHealth(), fetchProject(opts.projectId), import('../engine/offline/OfflineRenderer')]);
        const r = await mod.OfflineRenderer.open({
          project, cubismCoreUrl: health.cubismCoreUrl, cubismMemoryMB: health.cubismMemoryMB, sceneIds: opts.sceneIds ?? null,
          height: opts.height, fps: opts.fps, wide: opts.wide === true, hud: opts.hud === true, voiceVolume: useVoicePrefs.getState().volume, seed: opts.seed ?? 1,
        });
        return {
          width: r.width, height: r.height, fps: r.fps, frameCount: r.frameCount, duration: r.duration, hasAudio: r.hasAudio, audioRate: mod.AUDIO_RATE,
          unavailableModels: () => r.unavailableModels(),
          next: () => r.next(),
          renderAudioChunk: (start, seconds) => r.renderAudioChunk(start, seconds),
          dispose: () => r.dispose(),
        };
      },
    },
    useStudio: () => useSyncExternalStore((fn) => useProject.subscribe(fn), current, current),
    getStudio: current,
    applyBeatVoice,
    sealEdit: () => useProject.getState().seal(),
    notify: (text, tone = 'info') => notify(text, tone),
    fetchPlugin: (id, path, init) => fetch(`/api/plugins/${encodeURIComponent(id)}/${path.replace(/^\//, '')}`, init),
    voice: {
      fileUrl: (projectId, file) => `/api/projects/${encodeURIComponent(projectId)}/voice/${encodeURIComponent(file)}`,
      getVolume: () => useVoicePrefs.getState().volume,
      setVolume: (v) => useVoicePrefs.getState().setVolume(v),
    },
    ui: { Modal, Section, Row } as HostApi['ui'],
  };
}
