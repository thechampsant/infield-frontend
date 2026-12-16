"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, ImageIcon, MapPin, X } from "lucide-react";
import type { ReportSelectedColumn } from "@/lib/api/report-config-service";

interface ReportDataTableProps {
  columns: ReportSelectedColumn[];
  data: Record<string, unknown>[];
  totalCount: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
}

interface ImagePreviewState {
  images: string[];
  index: number;
  title: string;
}

function toFileUrl(value: string): string {
  if (/^https?:\/\//i.test(value) || value.startsWith("/api/")) return value;
  return `/api/v1/gcs/file?path=${encodeURIComponent(value)}`;
}

function attachmentPath(value: unknown): string | null {
  if (typeof value === "string" && value.trim() && value.trim() !== "-") return value.trim();
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    for (const key of ["path", "url", "gcsPath", "filePath"]) {
      const raw = obj[key];
      if (typeof raw === "string" && raw.trim()) return raw.trim();
    }
  }
  return null;
}

function resolveLocationHref(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed || trimmed === "-") return null;
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return `https://maps.google.com/?q=${encodeURIComponent(trimmed)}`;
  }

  if (value && typeof value === "object" && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    if (typeof obj.url === "string" && /^https?:\/\//i.test(obj.url.trim())) {
      return obj.url.trim();
    }
    const lat = obj.lat ?? obj.latitude;
    const lng = obj.lng ?? obj.lon ?? obj.longitude;
    if (
      typeof lat === "number" &&
      typeof lng === "number" &&
      Number.isFinite(lat) &&
      Number.isFinite(lng)
    ) {
      return `https://maps.google.com/?q=${encodeURIComponent(`${lat},${lng}`)}`;
    }
    if (Array.isArray(obj.coordinates) && obj.coordinates.length >= 2) {
      const [coordLng, coordLat] = obj.coordinates;
      if (
        typeof coordLat === "number" &&
        typeof coordLng === "number" &&
        Number.isFinite(coordLat) &&
        Number.isFinite(coordLng)
      ) {
        return `https://maps.google.com/?q=${encodeURIComponent(`${coordLat},${coordLng}`)}`;
      }
    }
    if (typeof obj.address === "string" && obj.address.trim()) {
      return `https://maps.google.com/?q=${encodeURIComponent(obj.address.trim())}`;
    }
  }

  return null;
}

const MISSING_CELL = <span className="text-[#7a95b5]">-</span>;

function renderImageButton(
  href: string,
  allImages: string[],
  imageIndex: number,
  columnTitle: string,
  onPreview: (state: ImagePreviewState) => void,
  key?: string,
): React.ReactNode {
  return (
    <button
      key={key}
      type="button"
      onClick={() =>
        onPreview({
          images: allImages,
          index: imageIndex,
          title: columnTitle,
        })
      }
      className="group/img inline-flex items-center gap-1.5 rounded-md text-left text-[#1e5fa8] underline-offset-2 hover:underline focus:outline-none focus:ring-2 focus:ring-[#ddeeff]"
      title="Preview image"
      aria-label={`Preview ${columnTitle}`}
    >
      <img
        src={href}
        alt={columnTitle}
        className="h-12 w-12 rounded-md border border-[#dde6f0] object-cover transition group-hover/img:border-[#1e5fa8]"
        onError={(e) => {
          const target = e.target as HTMLImageElement;
          target.style.display = "none";
          target.parentElement?.querySelector(".fallback-icon")?.classList.remove("hidden");
        }}
      />
      <ImageIcon className="fallback-icon hidden h-12 w-12 rounded-md border border-[#dde6f0] p-2 text-[#7a95b5]" />
    </button>
  );
}

function formatCellValue(
  value: unknown,
  column: ReportSelectedColumn,
  onPreviewImage: (state: ImagePreviewState) => void,
): React.ReactNode {
  const fieldType = column.fieldType;
  const formatterType = column.formatter?.type;
  const columnTitle = column.headerName || column.fieldKey;
  const isImageCol =
    fieldType === "IMAGE" ||
    formatterType === "image" ||
    column.fieldKey === "attachments" ||
    /\battachments?\b/i.test(column.headerName || "");
  const isNumericCol =
    fieldType === "NUM" ||
    fieldType === "number" ||
    formatterType === "number";
  const isLocationCol =
    fieldType === "LOCATION" || formatterType === "location";

  // Preserve the API's missing-value placeholder before applying column formatting.
  if (value === null || value === undefined) {
    return MISSING_CELL;
  }
  if (typeof value === "string" && ["", "-"].includes(value.trim())) {
    return MISSING_CELL;
  }
  if (Array.isArray(value) && value.length === 0) {
    return MISSING_CELL;
  }

  if (isNumericCol) {
    const isRegularizationCount =
      column.sourceKey === "HAVELLS_REGULARIZATION_SUMMARY" &&
      (column.fieldKey === "requests" || column.fieldKey === "approved");
    const decimalPlaces = isRegularizationCount ? 0 : 2;
    if (typeof value === "number" && Number.isFinite(value)) {
      return value.toFixed(decimalPlaces);
    }
    if (typeof value === "string" && value.trim()) {
      const parsed = Number(value.trim());
      if (Number.isFinite(parsed)) {
        return parsed.toFixed(decimalPlaces);
      }
    }
  }

  // Image/file → clickable thumbnail opening image preview modal
  if (isImageCol) {
    if (typeof value === "string") {
      // Backend may return one URL or comma-separated preview URLs
      const parts =
        value.includes("/api/v1/gcs/file") || value.includes(",")
          ? value.split(",").map((s) => s.trim()).filter(Boolean)
          : [value.trim()];
      const urls = parts.map(toFileUrl);
      if (!urls.length) return MISSING_CELL;
      if (urls.length === 1) {
        return renderImageButton(urls[0], urls, 0, columnTitle, onPreviewImage);
      }
      return (
        <div className="flex flex-wrap gap-2">
          {urls.map((url, index) =>
            renderImageButton(url, urls, index, columnTitle, onPreviewImage, `${url}-${index}`),
          )}
        </div>
      );
    }
    if (Array.isArray(value)) {
      const hrefs = value
        .map((entry) => attachmentPath(entry))
        .filter((p): p is string => !!p)
        .map((p) => toFileUrl(p));
      if (!hrefs.length) return MISSING_CELL;
      return (
        <div className="flex flex-wrap gap-2">
          {hrefs.map((href, index) =>
            renderImageButton(href, hrefs, index, columnTitle, onPreviewImage, `${href}-${index}`),
          )}
        </div>
      );
    }
    const single = attachmentPath(value);
    if (single) {
      const url = toFileUrl(single);
      return renderImageButton(url, [url], 0, columnTitle, onPreviewImage);
    }
  }

  // Google Maps links from Orient location columns
  if (
    typeof value === "string" &&
    /^https?:\/\/(www\.)?(google\.com\/maps|maps\.google\.com)/i.test(value.trim())
  ) {
    return (
      <a
        href={value.trim()}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 font-semibold text-[#1e5fa8] underline-offset-2 hover:text-[#174d88] hover:underline"
      >
        <MapPin className="h-3.5 w-3.5" />
        <span className="text-sm">View Map</span>
      </a>
    );
  }

  // Location (string or coordinates object) → clickable map link
  if (isLocationCol) {
    const href = resolveLocationHref(value);
    if (!href) return MISSING_CELL;
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 font-semibold text-[#1e5fa8] underline-offset-2 hover:text-[#174d88] hover:underline"
      >
        <MapPin className="h-3.5 w-3.5" />
        <span className="text-sm">View Map</span>
      </a>
    );
  }

  // Boolean
  if (fieldType === "BOOL" || fieldType === "boolean") {
    return value ? "Yes" : "No";
  }

  // Object type — attachment, location coordinates, dates, or named objects
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    if (Object.keys(obj).length === 0) {
      return MISSING_CELL;
    }

    const filePath = attachmentPath(obj);
    if (filePath && (obj.fileName || obj.mimeType || obj.path)) {
      const url = toFileUrl(filePath);
      return renderImageButton(url, [url], 0, columnTitle, onPreviewImage);
    }

    if (
      (typeof obj.lat === "number" && typeof obj.lng === "number") ||
      (typeof obj.latitude === "number" && typeof obj.longitude === "number")
    ) {
      const href = resolveLocationHref(obj);
      if (href) {
        return (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-[#1e5fa8] underline-offset-2 hover:text-[#174d88] hover:underline"
          >
            <MapPin className="h-3.5 w-3.5" />
            <span className="text-sm">View Map</span>
          </a>
        );
      }
    }

    // ISTDateInfo: show full_iso as-is (e.g. Claim Date)
    if (typeof obj.full_iso === "string") {
      return obj.full_iso.trim() || MISSING_CELL;
    }

    // Has a datejs ISO string (UTC date)
    if (typeof obj.datejs === "string") {
      try {
        return new Date(obj.datejs).toLocaleDateString("en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        });
      } catch {
        return obj.datejs;
      }
    }

    // Has a datetime timestamp
    if (typeof obj.datetime === "number") {
      try {
        return new Date(obj.datetime).toLocaleDateString("en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        });
      } catch {
        return String(obj.datetime);
      }
    }

    // Has a name field (generic named object)
    if (typeof obj.name === "string") return obj.name.trim() || MISSING_CELL;

    // Fallback: join key-value pairs
    const entries = Object.entries(obj)
      .filter(([, v]) => v !== null && v !== undefined && typeof v !== "object")
      .slice(0, 3)
      .map(([k, v]) => `${k}: ${v}`)
      .join(", ");
    return entries || JSON.stringify(obj);
  }

  // Date (string / Date only — objects handled above)
  if ((fieldType === "DATE" || fieldType === "date") && value) {
    try {
      return new Date(value as string).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    } catch {
      return String(value);
    }
  }

  return String(value);
}

export function ReportDataTable({
  columns,
  data,
  totalCount,
  page,
  pageSize,
  onPageChange,
}: ReportDataTableProps) {
  const [previewState, setPreviewState] = useState<ImagePreviewState | null>(null);
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  useEffect(() => {
    if (!previewState) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setPreviewState(null);
      } else if (e.key === "ArrowRight" && previewState && previewState.images.length > 1) {
        setPreviewState((prev) =>
          prev ? { ...prev, index: (prev.index + 1) % prev.images.length } : null,
        );
      } else if (e.key === "ArrowLeft" && previewState && previewState.images.length > 1) {
        setPreviewState((prev) =>
          prev
            ? {
                ...prev,
                index: (prev.index - 1 + prev.images.length) % prev.images.length,
              }
            : null,
        );
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [previewState]);

  // Generate page numbers to show
  const pageNumbers = useMemo(() => {
    const pages: number[] = [];
    const maxVisible = 5;
    let start = Math.max(1, page - Math.floor(maxVisible / 2));
    const end = Math.min(totalPages, start + maxVisible - 1);
    start = Math.max(1, end - maxVisible + 1);

    for (let i = start; i <= end; i++) {
      pages.push(i);
    }
    return pages;
  }, [page, totalPages]);

  if (data.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-[#c8d8eb] bg-white py-12 text-center">
        <p className="text-sm text-[#3a5272]">No data available for the selected filters.</p>
      </div>
    );
  }

  const rangeStart = (page - 1) * pageSize + 1;
  const rangeEnd = Math.min(page * pageSize, totalCount || data.length);
  const displayTotal = totalCount || data.length;
  const activePreviewUrl = previewState
    ? previewState.images[previewState.index]
    : null;

  return (
    <section className="rounded-lg border border-[#dde6f0] bg-white p-4 shadow-[0_2px_8px_rgba(30,95,168,0.08)]">
      {/* Table */}
      <div className="overflow-x-auto rounded-lg border border-[#dde6f0]">
        <table className="min-w-full divide-y divide-[#dde6f0]">
          <thead className="bg-[#f7fafd]">
            <tr>
              {columns.map((col, colIndex) => (
                <th
                  key={`${col.fieldKey}-${colIndex}`}
                  className="whitespace-nowrap px-4 py-3 text-left text-xs font-bold uppercase tracking-[0.08em] text-[#3a5272]"
                >
                  {col.headerName}
                  {col.sourceKey === "calculated" && (
                    <span className="ml-1 font-normal normal-case text-[#7c3aed]" title="Calculated field">
                      ƒ
                    </span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#dde6f0] bg-white">
            {data.map((row, rowIndex) => (
              <tr key={rowIndex} className="hover:bg-[#f7fafd]">
                {columns.map((col, colIndex) => (
                  <td
                    key={`${col.fieldKey}-${colIndex}`}
                    className="whitespace-nowrap px-4 py-3 text-sm text-[#3a5272]"
                  >
                    {formatCellValue(row[col.headerName], col, setPreviewState)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {displayTotal > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-medium text-[#3a5272]">
            Showing {rangeStart}–{rangeEnd} of {displayTotal.toLocaleString()} records
          </p>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onPageChange(page - 1)}
              disabled={page <= 1}
              aria-label="Previous page"
              className="inline-flex items-center gap-1 rounded-md border border-[#dde6f0] px-2.5 py-1.5 text-xs font-semibold text-[#3a5272] hover:bg-[#f7fafd] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Previous</span>
            </button>
            {pageNumbers.map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => onPageChange(num)}
                aria-current={num === page ? "page" : undefined}
                className={`h-8 min-w-8 rounded-md px-2 text-sm font-bold ${
                  num === page
                    ? "bg-[#1e5fa8] text-white"
                    : "text-[#3a5272] hover:bg-[#f7fafd]"
                }`}
              >
                {num}
              </button>
            ))}
            <button
              type="button"
              onClick={() => onPageChange(page + 1)}
              disabled={page >= totalPages}
              aria-label="Next page"
              className="inline-flex items-center gap-1 rounded-md border border-[#dde6f0] px-2.5 py-1.5 text-xs font-semibold text-[#3a5272] hover:bg-[#f7fafd] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Image Preview Modal */}
      {previewState && activePreviewUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Image preview: ${previewState.title}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewState(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <div className="relative flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[#dde6f0] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#eef3f9] px-4 py-3">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-[#0c1929]">
                  {previewState.title}
                </h3>
                {previewState.images.length > 1 && (
                  <span className="rounded-full bg-[#f0f6ff] px-2 py-0.5 text-xs font-semibold text-[#1e5fa8]">
                    {previewState.index + 1} / {previewState.images.length}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={activePreviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border border-[#c8d8eb] px-2.5 py-1 text-xs font-semibold text-[#3a5272] hover:bg-[#f7fafd] hover:text-[#1e5fa8]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Open in new tab</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewState(null)}
                  aria-label="Close image preview"
                  className="rounded-md p-1.5 text-[#7a95b5] hover:bg-[#f7fafd] hover:text-[#0c1929]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="relative flex min-h-[280px] flex-1 items-center justify-center bg-[#0c1929]/5 p-4">
              {previewState.images.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setPreviewState((prev) =>
                      prev
                        ? {
                            ...prev,
                            index:
                              (prev.index - 1 + prev.images.length) %
                              prev.images.length,
                          }
                        : null,
                    )
                  }
                  aria-label="Previous image"
                  className="absolute left-3 rounded-full bg-white/90 p-2 text-[#0c1929] shadow-md hover:bg-white"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
              )}

              <img
                src={activePreviewUrl}
                alt={previewState.title}
                className="max-h-[70vh] max-w-full rounded-lg object-contain"
              />

              {previewState.images.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setPreviewState((prev) =>
                      prev
                        ? { ...prev, index: (prev.index + 1) % prev.images.length }
                        : null,
                    )
                  }
                  aria-label="Next image"
                  className="absolute right-3 rounded-full bg-white/90 p-2 text-[#0c1929] shadow-md hover:bg-white"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
