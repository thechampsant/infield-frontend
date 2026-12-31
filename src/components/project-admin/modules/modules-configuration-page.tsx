"use client";

import { useCallback, useEffect, useState } from "react";
import { If2Toast, type ToastState } from "@/components/accounts/if2-toast";
import { ModuleCard } from "@/components/project-admin/modules/module-card";
import { formatApiError } from "@/lib/api";
import {
  featureConfigService,
  type ProjectModuleState,
} from "@/lib/api/feature-config-service";
import { connectConfigService } from "@/lib/api/connect-config-service";
import { documentsConfigModuleKey, documentsConfigService } from "@/lib/api/documents-config-service";
import { leaveConfigService } from "@/lib/api/leave-config-service";
import { odConfigService } from "@/lib/api/od-config-service";
import {
  salesConfigModuleKey,
  salesConfigService,
} from "@/lib/api/sales-config-service";
import {
  stockConfigModuleKey,
  stockConfigService,
} from "@/lib/api/stock-config-service";
import {
  storeProfileConfigModuleKey,
  storeProfileConfigService,
} from "@/lib/api/store-profile-config-service";
import {
  targetVsAchievementConfigModuleKey,
  targetVsAchievementService,
} from "@/lib/api/target-vs-achievement-service";
import { projectAdminBase } from "@/lib/nav/nav";
import { useProjectContext } from "@/lib/project-admin/project-context";
import { useAuth } from "@/lib/auth/auth-context";
import { canManageModules } from "@/lib/auth/permissions";
import { isSubAdmin, subAdminSeesModuleCard } from "@/lib/auth/sub-admin";

export function ModulesConfigurationPage() {
  const { projectId, accountCode, projectCode, loading: ctxLoading } =
    useProjectContext();
  const { user } = useAuth();
  const manageModules = canManageModules(user);

    
  const base = projectAdminBase(accountCode, projectCode);

  const [modules, setModules] = useState<ProjectModuleState[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [savingModuleId, setSavingModuleId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const [list, rawConfig, salesConfigs, stockConfigs, targetConfigs, storeProfileConfigs, documentsConfigs] =
        await Promise.all([
          featureConfigService.getByProject(projectId),
          featureConfigService.getRawByProject(projectId),
          salesConfigService.list(projectId).catch(() => []),
          stockConfigService.list(projectId).catch(() => []),
          targetVsAchievementService.list(projectId).catch(() => []),
          storeProfileConfigService.list(projectId).catch(() => []),
          documentsConfigService.list(projectId).catch(() => []),
        ]);
      const activeKeys = new Set(
        rawConfig.modules
          .filter((module) => module.isActive)
          .map((module) => module.key),
      );
      const hasActiveSalesConfig = salesConfigs.some((config) =>
        activeKeys.has(salesConfigModuleKey(config.id)),
      );
      const hasActiveStockConfig = stockConfigs.some((config) =>
        activeKeys.has(stockConfigModuleKey(config.id)),
      );
      const hasActiveTargetConfig = targetConfigs.some((config) =>
        activeKeys.has(targetVsAchievementConfigModuleKey(config.id)),
      );
      const hasActiveStoreProfileConfig = storeProfileConfigs.some((config) =>
        activeKeys.has(storeProfileConfigModuleKey(config.id)),
      );
      const hasActiveDocumentsConfig = documentsConfigs.some((config) =>
        activeKeys.has(documentsConfigModuleKey(config.id)),
      );
      const hasLiveFormBuilderModule = rawConfig.modules.some(
        (module) => module.isActive && module.key.startsWith("form_builder_"),
      );
      setModules(
        list.map((module) => {
          if (module.definition.id === "sales") {
            return { ...module, enabled: hasActiveSalesConfig };
          }
          if (module.definition.id === "stock") {
            return { ...module, enabled: hasActiveStockConfig };
          }
          if (module.definition.id === "target-vs-achievement") {
            return { ...module, enabled: hasActiveTargetConfig };
          }
          if (module.definition.id === "store-profile") {
            return { ...module, enabled: hasActiveStoreProfileConfig };
          }
          if (module.definition.id === "profile-documents") {
            return { ...module, enabled: hasActiveDocumentsConfig };
          }
          if (module.definition.id === "form-builder") {
            return { ...module, enabled: hasLiveFormBuilderModule };
          }
          if (module.definition.id === "connect") {
            const connectSettings = connectConfigService.getSettingsSync(projectId);
            return { ...module, enabled: connectSettings.connect };
          }
          return module;
        }),
      );
    } catch (err) {
      setError(formatApiError(err, "Failed to load module configuration"));
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (ctxLoading || !projectId) return;
    void Promise.resolve().then(load);
  }, [ctxLoading, projectId, load]);

  async function handleToggle(moduleId: string, enabled: boolean) {
    if (!manageModules) {
      setToast({
        type: "error",
        message: "You do not have permission to change module configuration.",
      });
      return;
    }
    let moduleName = "Module";
    const previous = modules.find((m) => m.definition.id === moduleId)?.enabled;

    if (moduleId === "sales") {
      setToast({
        type: "success",
        message:
          "Enable or disable individual Sales configurations from Sales Configurations.",
      });
      return;
    }

    if (moduleId === "store-profile" || moduleId === "profile-documents") {
      // Like Sales/Stock/TvA, the real switch is per configuration — the AC ties
      // the toggle to a designation, which is per-config by definition.
      setToast({
        type: "success",
        message:
          moduleId === "profile-documents"
            ? "Enable or disable individual Documents configurations from Documents."
            : "Enable or disable individual Store Profile configurations from Store Profile.",
      });
      return;
    }

    if (moduleId === "stock") {
      setToast({
        type: "success",
        message:
          "Activate individual Stock configurations from Stock Configurations so setup requirements can be checked.",
      });
      return;
    }

    if (moduleId === "target-vs-achievement") {
      setToast({
        type: "success",
        message:
          "Activate individual Target vs Achievement widgets from Target vs Achievement Configurations.",
      });
      return;
    }

    if (moduleId === "form-builder") {
      setToast({
        type: "success",
        message:
          "Publish each form in Form Builder to show it on mobile. There is no separate Form Builder enable switch.",
      });
      return;
    }

    setModules((prev) =>
      prev.map((m) => {
        if (m.definition.id === moduleId) {
          moduleName = m.definition.name;
          return { ...m, enabled };
        }
        return m;
      }),
    );

    try {
      if (!projectId) throw new Error("Project not found");
      setSavingModuleId(moduleId);

      if (moduleId === "leave") {
        if (enabled) {
          await leaveConfigService.activate(projectId);
        } else {
          await leaveConfigService.deactivate(projectId);
        }
      } else if (moduleId === "od") {
        await odConfigService.activate(projectId, enabled);
      } else if (moduleId === "connect") {
        const adminName = user
          ? [user.firstName, user.lastName].filter(Boolean).join(" ") ||
            user.email ||
            "Project Admin"
          : "Project Admin";
        await connectConfigService.updateSetting(
          projectId,
          "connect",
          enabled,
          adminName,
        );
      } else {
        // All other modules (resources, notifications, custom-view, etc.)
        // use the generic feature-config toggle endpoint.
        await featureConfigService.updateModuleStatus(projectId, moduleId, enabled);
      }

      const name = moduleName;
      setToast({
        type: "success",
        message: enabled
          ? `${name} enabled. Changes take effect immediately.`
          : `${name} disabled. Changes take effect immediately.`,
      });
    } catch (err) {
      if (typeof previous === "boolean") {
        setModules((prev) =>
          prev.map((m) =>
            m.definition.id === moduleId ? { ...m, enabled: previous } : m,
          ),
        );
      }
      setToast({
        type: "error",
        message: formatApiError(
          err,
          enabled
            ? `${moduleName} could not be activated. Complete configuration first.`
            : `${moduleName} could not be deactivated.`,
        ),
      });
    } finally {
      setSavingModuleId(null);
    }
  }

  function handleConfigUnavailable(name: string) {
    setToast({
      type: "success",
      message: `${name} configuration is coming soon.`,
    });
  }

  if (ctxLoading || (loading && !modules.length)) {
    return <div className="pa-loading">Loading modules…</div>;
  }

  if (error) {
    return (
      <div
        className="pa-info-banner"
        style={{
          color: "var(--red)",
          background: "var(--red-light)",
          borderColor: "var(--red-mid)",
        }}
      >
        {error}
      </div>
    );
  }

  return (
    <>
      <div className="pa-page-header">
        <div>
          <div className="pa-eyebrow">Setup</div>
          <div className="pa-page-title">Module Configuration</div>
          <div className="pa-page-desc">
            Configure each module first, then activate it for this project
          </div>
        </div>
      </div>

      <div className="pa-info-banner">
        {manageModules
          ? "Modules stay disabled until their required configuration is complete."
          : isSubAdmin(user)
            ? "Only a Project Admin can turn a module on or off."
            : "You do not have permission to change module configuration. Ask an admin for module-config:update."}
      </div>

      <div className="pa-mod-grid">
        {modules.filter((mod) => subAdminSeesModuleCard(user, mod.definition.id)).map((mod) => {
          const path =
            mod.definition.id === "visits"
              ? "modules/visit"
              : mod.definition.configPath;
          const alwaysShowConfig = Boolean(path);
          const configHref =
            path && (mod.enabled || alwaysShowConfig)
              ? `${base}/${path}`
              : undefined;
          return (
            <ModuleCard
              key={mod.definition.id}
              module={mod}
              configHref={configHref}
              alwaysShowConfig={alwaysShowConfig}
              readOnly={!manageModules}
              onToggle={(enabled) =>
                handleToggle(mod.definition.id, enabled)
              }
              onConfigUnavailable={() =>
                handleConfigUnavailable(mod.definition.name)
              }
            />
          );
        })}
      </div>

      {savingModuleId && (
        <div className="pa-info-banner" style={{ marginTop: 14 }}>
          Updating module status…
        </div>
      )}

      <If2Toast toast={toast} onDismiss={() => setToast(null)} />
    </>
  );
}
