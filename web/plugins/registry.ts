/** What loaded plugins registered: top-bar buttons and inspector sections. Empty without plugins. */
import type { ComponentType } from 'react';
import { create } from 'zustand';
import type { PluginInfo } from '@shared/plugins/api';
import type { Beat, Project, Scene } from '@shared/schema/project';

export interface TopBarButton { pluginId: string; id: string; label: string; title?: string | undefined; dialog: ComponentType<{ onClose(): void }> }
export interface InspectorSectionReg { pluginId: string; id: string; component: ComponentType<{ project: Project; scene: Scene; beat: Beat }> }

export interface PlayButtonReg { pluginId: string; id: string; label: string; title?: string | undefined; dialog: ComponentType<{ onClose(): void; projectId: string }> }
export interface PageReg { pluginId: string; id: string; title: string; component: ComponentType<{ params: URLSearchParams }> }

export const usePlugins = create<{
  info: PluginInfo[];
  /** True once every plugin listed by the server was tried (a plugin page waits for it before saying "not found"). */
  loaded: boolean;
  buttons: TopBarButton[];
  sections: InspectorSectionReg[];
  playButtons: PlayButtonReg[];
  pages: PageReg[];
}>(() => ({ info: [], loaded: false, buttons: [], sections: [], playButtons: [], pages: [] }));

export const addButton = (b: TopBarButton) => usePlugins.setState((s) => ({ buttons: [...s.buttons.filter((x) => !(x.pluginId === b.pluginId && x.id === b.id)), b] }));
export const addSection = (r: InspectorSectionReg) => usePlugins.setState((s) => ({ sections: [...s.sections.filter((x) => !(x.pluginId === r.pluginId && x.id === r.id)), r] }));
export const addPlayButton = (b: PlayButtonReg) => usePlugins.setState((s) => ({ playButtons: [...s.playButtons.filter((x) => !(x.pluginId === b.pluginId && x.id === b.id)), b] }));
export const addPage = (p: PageReg) => usePlugins.setState((s) => ({ pages: [...s.pages.filter((x) => !(x.pluginId === p.pluginId && x.id === p.id)), p] }));

/** Address of a plugin page. */
export const pluginPageUrl = (pluginId: string, id: string, params?: Record<string, string>): string => {
  const q = params && Object.keys(params).length > 0 ? `?${new URLSearchParams(params).toString()}` : '';
  return `/plugin/${encodeURIComponent(pluginId)}/${encodeURIComponent(id)}${q}`;
};
