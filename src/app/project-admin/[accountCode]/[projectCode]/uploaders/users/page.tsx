"use client";

import { Allow } from "@/components/auth/allow";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatApiError } from "@/lib/api";
import { designationService } from "@/lib/api/designation-service";
import { DEFAULT_LIST_PAGE_SIZE, type ListMeta } from "@/lib/api/pagination";
import { projectUsersService, type BulkUploadResult, type UserListStatus } from "@/lib/api/project-users-service";
import { useProjectContext } from "@/lib/project-admin/project-context";
import { projectAdminBase } from "@/lib/nav/nav";
import { DesignationsRequiredBanner } from "@/components/project-admin/uploaders/designations-required-banner";
import { MasterExportBanners } from "@/components/project-admin/uploaders/master-export-banners";
import {
  UploadAuditHistoryButton,
  UploadErrorLogButton,
} from "@/components/project-admin/uploaders/upload-audit-history";
import { UserTable } from "@/components/project-admin/uploaders/users/user-table";
import { useMasterExport } from "@/hooks/use-master-export";
import { AddUserModal } from "@/components/project-admin/uploaders/users/add-user-modal";
import { UDFConfigModal } from "@/components/project-admin/udf/udf-config-modal";
import type {
  ProjectUser,
  UDFField,
  UserStaticFields,
} from "@/types/project-admin";

const SEARCH_DEBOUNCE_MS = 300;

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function UsersMasterPage() {
  const { projectId, accountCode, projectCode } = useProjectContext();
  const masterExport = useMasterExport(projectId, "users");
  const [addOpen, setAddOpen] = useState(false);
  const [udfOpen, setUdfOpen] = useState(false);
  const [users, setUsers] = useState<ProjectUser[]>([]);
  const [udfFields, setUdfFields] = useState<UDFField[]>([]);
  const [staticFields, setStaticFields] = useState<UserStaticFields>({
    create: [],
    update: [],
  });
  const [designationCount, setDesignationCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uploadResult, setUploadResult] = useState<BulkUploadResult | null>(null);
  const [uploading, setUploading] = useState(false);
  const [historyRefresh, setHistoryRefresh] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_LIST_PAGE_SIZE);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<UserListStatus>("all");
  const [meta, setMeta] = useState<ListMeta>({
    page: 1,
    pageSize: DEFAULT_LIST_PAGE_SIZE,
    totalCount: 0,
    totalPages: 1,
  });
  const fileInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const [userList, formConfig, designations] = await Promise.all([
        projectUsersService.listByProject(projectId, page, pageSize, debouncedSearch, statusFilter),
        projectUsersService.getFormFieldsConfig(projectId),
        designationService.listByProject(projectId).catch(() => []),
      ]);
      setUsers(userList.data);
      setMeta(userList.meta);
      // Deleting the last row of the final page can leave us past the end.
      if (page > userList.meta.totalPages) {
        setPage(Math.max(1, userList.meta.totalPages));
      }
      if (formConfig) {
        setUdfFields(formConfig.runtimeUdfFields);
        setStaticFields(formConfig.runtimeStaticFields);
      } else {
        setUdfFields(await projectUsersService.getFormFields(projectId));
        setStaticFields({ create: [], update: [] });
      }
      setDesignationCount(designations.length);
    } catch (err) {
      setError(formatApiError(err, "Failed to load users"));
      setUsers([]);
    } finally {
      setLoading(false);
    }
  }, [projectId, page, pageSize, debouncedSearch, statusFilter]);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      const next = search.trim();
      setDebouncedSearch((prev) => {
        if (prev !== next) {
          setPage(1);
        }
        return next;
      });
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [search]);

  useEffect(() => {
    load();
  }, [load]);

  const handleTemplate = async () => {
    if (!projectId) return;
    try {
      const blob = await projectUsersService.downloadTemplate(projectId);
      downloadBlob(blob, "User_Bulk_Upload_Template.xlsx");
    } catch {
      setError("Template download failed. Please try again.");
    }
  };

  const handleExport = () => {
    void masterExport.startExport(statusFilter);
  };

  const handleBulkUpload = async (file: File) => {
    if (!projectId) return;
    setUploading(true);
    setError(null);
    setUploadResult(null);
    try {
      const result = await projectUsersService.bulkUpload(projectId, file);
      setUploadResult(result);
      setHistoryRefresh((n) => n + 1);
      if (result.successCount > 0) {
        // Newest rows sort first, so jump back to page 1 to show them.
        if (page === 1) load();
        else setPage(1);
      }
      if (result.invalidCount > 0) {
        setError(
          `Upload completed: ${result.createdCount ?? 0} created, ${result.updatedCount ?? 0} updated, ${result.invalidCount} rows had errors.`,
        );
      }
    } catch (err) {
      setError(formatApiError(err, "Bulk upload failed"));
    } finally {
      setUploading(false);
      // Reset file input so same file can be re-uploaded if needed
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const validTypes = [
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.ms-excel",
    ];
    if (!validTypes.includes(file.type) && !file.name.endsWith(".xlsx") && !file.name.endsWith(".xls")) {
      setError("Please upload an Excel file (.xlsx or .xls)");
      return;
    }
    handleBulkUpload(file);
  };

  return (
    <>
      <div className="pa-page-header">
        <div>
          <div className="pa-page-title">Users Master</div>
          <div className="pa-page-desc">
            Deactivation is checked against claims: employees with open claims can&apos;t be deactivated, and an approver&apos;s waiting claims move on as each level&apos;s rule sets.
          </div>
        </div>
        <div className="pa-actions">
          <button type="button" className="btn btn-secondary" onClick={handleTemplate}>
            ↓ Template
          </button>
          <Allow edit="uploaders" action="BULK_UPLOAD" uploader="users" everyone>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              {uploading ? "Uploading..." : "↑ Bulk Upload"}
            </button>
          </Allow>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls"
            style={{ display: "none" }}
            onChange={handleFileChange}
            aria-label="Upload Excel file for bulk user import"
          />
          <UploadAuditHistoryButton
            projectId={projectId}
            kinds={["users"]}
            refreshToken={historyRefresh}
          />
          <Allow action="EXPORT" everyone>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleExport}
              disabled={masterExport.preparing}
            >
              {masterExport.preparing ? "Preparing Excel…" : "↓ Export"}
            </button>
          </Allow>
          <Allow edit="uploaders">
            <button type="button" className="btn btn-primary" onClick={() => setAddOpen(true)}>
              + Add User
            </button>
          </Allow>
        </div>
      </div>

      <MasterExportBanners
        preparing={masterExport.preparing}
        job={masterExport.job}
        error={masterExport.error}
        onDownload={masterExport.downloadReady}
        onRetry={handleExport}
      />

      {designationCount === 0 && (
        <DesignationsRequiredBanner
          accountCode={accountCode}
          projectCode={projectCode}
        />
      )}

      {error && (
        <div
          className="pa-info-banner"
          style={{
            color: "var(--red)",
            background: "var(--red-light)",
            borderColor: "var(--red-mid)",
            marginBottom: 16,
          }}
        >
          {error}
        </div>
      )}

      {uploadResult && uploadResult.successCount > 0 && !error && (
        <div
          className="pa-info-banner"
          style={{
            color: "var(--green, #16a34a)",
            background: "var(--green-light, #f0fdf4)",
            borderColor: "var(--green-mid, #86efac)",
            marginBottom: 16,
          }}
        >
          Successfully upserted {uploadResult.successCount} of {uploadResult.total} users
          {` (${uploadResult.createdCount ?? 0} created, ${uploadResult.updatedCount ?? 0} updated)`}.
          Existing employee IDs are updated; new IDs are created.
        </div>
      )}

      {uploadResult && uploadResult.errors.length > 0 && (
        <div
          className="pa-info-banner"
          style={{
            color: "var(--orange, #d97706)",
            background: "var(--orange-light, #fffbeb)",
            borderColor: "var(--orange-mid, #fcd34d)",
            marginBottom: 16,
            maxHeight: 200,
            overflow: "auto",
          }}
        >
          <strong>Upload Errors ({uploadResult.errors.length} rows):</strong>
          <ul style={{ margin: "8px 0 0", paddingLeft: 20 }}>
            {uploadResult.errors.slice(0, 10).map((err, i) => (
              <li key={i}>
                Row {err.row ?? i + 1}: {err.errors.join(", ")}
              </li>
            ))}
            {uploadResult.errors.length > 10 && (
              <li>...and {uploadResult.errors.length - 10} more errors</li>
            )}
          </ul>
          <div style={{ marginTop: 8 }}>
            <UploadErrorLogButton
              projectId={projectId}
              auditId={uploadResult.auditId}
              hasErrorLog={uploadResult.hasErrorLog}
            />
          </div>
        </div>
      )}

      <UserTable
        users={users}
        udfFields={udfFields}
        updateStaticFields={staticFields.update}
        loading={loading}
        projectId={projectId}
        searchValue={search}
        onSearchChange={setSearch}
        statusFilter={statusFilter}
        onStatusFilterChange={(next) => {
          setStatusFilter(next);
          setPage(1);
        }}
        activeCount={meta.activeCount ?? 0}
        inactiveCount={meta.inactiveCount ?? 0}
        pagination={{
          page: meta.page,
          pageSize,
          totalCount: meta.totalCount,
          totalPages: meta.totalPages,
          onPageChange: setPage,
          onPageSizeChange: (size) => {
            setPageSize(size);
            setPage(1);
          },
        }}
        onOpenUDFConfig={() => setUdfOpen(true)}
        onRefresh={load}
        onExport={handleExport}
        claimsHref={`${projectAdminBase(accountCode, projectCode)}/reports?source=claims`}
        exportPreparing={masterExport.preparing}
      />

      <AddUserModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        udfFields={udfFields}
        staticFields={staticFields.create}
        projectId={projectId}
        onSuccess={() => {
          setAddOpen(false);
          load();
        }}
      />

      <UDFConfigModal
        open={udfOpen}
        onClose={() => setUdfOpen(false)}
        scope="user"
        projectId={projectId}
        onSuccess={load}
      />

    </>
  );
}
