import { apiClient } from './api-client';

const BASE = '/api/v1/documents/configurations';
export const documentsConfigModuleKey = (id: string): string => `documents_config_${id}`;

export interface DocumentsConfiguration {
  id: string;
  projectId: string;
  name: string;
  applicableDesignations: string[];
  isEnabled: boolean;
  isActive: boolean;
}

interface SaveDocumentsInput { name: string; applicableDesignations: string[] }

export function normalizeDocumentsConfiguration(value: unknown): DocumentsConfiguration {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  return {
    id: String(raw._id ?? raw.id ?? ''), projectId: String(raw.projectId ?? ''), name: String(raw.name ?? ''),
    applicableDesignations: Array.isArray(raw.applicableDesignations)
      ? raw.applicableDesignations.filter((id) => typeof id === 'string' && id.length > 0) : [],
    isEnabled: raw.isEnabled === true, isActive: raw.isActive !== false,
  };
}

const withProject = (path: string, projectId: string) => `${path}?projectId=${encodeURIComponent(projectId)}`;
const configPath = (id: string) => `${BASE}/${encodeURIComponent(id)}`;

export const documentsConfigService = {
  async list(projectId: string): Promise<DocumentsConfiguration[]> {
    const result = await apiClient.get<unknown>(withProject(BASE, projectId));
    return Array.isArray(result) ? result.map(normalizeDocumentsConfiguration) : [];
  },
  async create(input: SaveDocumentsInput & { projectId: string }): Promise<DocumentsConfiguration> {
    return normalizeDocumentsConfiguration(await apiClient.post(BASE, { ...input, name: input.name.trim() }));
  },
  async update(id: string, projectId: string, input: SaveDocumentsInput): Promise<DocumentsConfiguration> {
    return normalizeDocumentsConfiguration(await apiClient.patch(withProject(configPath(id), projectId), { ...input, name: input.name.trim() }));
  },
  async clone(id: string, projectId: string): Promise<DocumentsConfiguration> {
    return normalizeDocumentsConfiguration(await apiClient.post(withProject(`${configPath(id)}/clone`, projectId), {}));
  },
  async remove(id: string, projectId: string): Promise<void> {
    await apiClient.delete(withProject(configPath(id), projectId));
  },
  async activateConfiguration(id: string, projectId: string): Promise<void> {
    await apiClient.put(withProject(`${configPath(id)}/activate`, projectId), {});
  },
  async deactivateConfiguration(id: string, projectId: string): Promise<void> {
    await apiClient.put(`/api/v1/feature-config/${encodeURIComponent(projectId)}/module/${encodeURIComponent(documentsConfigModuleKey(id))}`, { isActive: false });
  },
};
