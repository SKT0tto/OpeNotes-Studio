import { ProjectSchema, type Project } from '@shared/schema/project';
import demoJson from '../../tests/fixtures/demo-project.json';
import { loadProject } from '../projectsApi';

/** `demo` is the bundled example; any other id is read from the project store. */
export async function fetchProject(id: string): Promise<Project> {
  if (id === 'demo') return ProjectSchema.parse(demoJson);
  return (await loadProject(id)).project;
}
