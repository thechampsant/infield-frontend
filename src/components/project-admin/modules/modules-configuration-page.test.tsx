import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectModuleState } from "@/lib/api/feature-config-service";
import { PROJECT_MODULE_CATALOG } from "@/lib/project-admin/module-catalog";
import { ModulesConfigurationPage } from "./modules-configuration-page";

const api = vi.hoisted(() => ({
  moduleStates: vi.fn(),
  rawConfig: vi.fn(),
  stockConfigs: vi.fn(),
  setState: vi.fn(),
}));

// The repository has no DOM test environment, so run the page's load effect directly.
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof React>();
  return {
    ...actual,
    useState: (initial: unknown) => [initial, api.setState],
    useCallback: (fn: unknown) => fn,
    useEffect: (effect: () => void) => effect(),
  };
});
vi.mock("@/lib/project-admin/project-context", () => ({
  useProjectContext: () => ({ projectId: "p1", accountCode: "A", projectCode: "P", loading: false }),
}));
vi.mock("@/lib/auth/auth-context", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@/lib/api/feature-config-service", () => ({
  featureConfigService: { getByProject: api.moduleStates, getRawByProject: api.rawConfig },
}));
vi.mock("@/lib/api/stock-config-service", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  stockConfigService: { list: api.stockConfigs },
}));
vi.mock("@/lib/api/sales-config-service", () => ({
  salesConfigModuleKey: (id: string) => id,
  salesConfigService: { list: async () => [] },
}));
vi.mock("@/lib/api/target-vs-achievement-service", () => ({
  targetVsAchievementConfigModuleKey: (id: string) => id,
  targetVsAchievementService: { list: async () => [] },
}));
vi.mock("@/lib/api/store-profile-config-service", () => ({
  storeProfileConfigModuleKey: (id: string) => id,
  storeProfileConfigService: { list: async () => [] },
}));
vi.mock("@/lib/api/documents-config-service", () => ({
  documentsConfigModuleKey: (id: string) => id,
  documentsConfigService: { list: async () => [] },
}));

vi.stubGlobal("React", React);

async function loadedStockSwitch(): Promise<boolean | undefined> {
  ModulesConfigurationPage();
  let modules: ProjectModuleState[] | undefined;
  await vi.waitFor(() => {
    modules = api.setState.mock.calls.map(([value]) => value).find(Array.isArray);
    expect(modules).toBeDefined();
  });
  return modules?.find((module) => module.definition.id === "stock")?.enabled;
}

describe("Stock switch on the Modules page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const definition = PROJECT_MODULE_CATALOG.find((module) => module.id === "stock")!;
    api.moduleStates.mockResolvedValue([{ definition, enabled: false }]);
    // isActive on the record only means it is not deleted.
    api.stockConfigs.mockResolvedValue([{ id: "s1", isActive: true }]);
  });

  it.each([
    ["is off when the saved configuration is disabled", [{ key: "stock_config_s1", isActive: false }], false],
    ["is off when the configuration was never enabled", [], false],
    ["is on when the configuration is enabled", [{ key: "stock_config_s1", isActive: true }], true],
  ])("%s", async (_name, modules, expected) => {
    api.rawConfig.mockResolvedValue({ modules });
    expect(await loadedStockSwitch()).toBe(expected);
  });
});
