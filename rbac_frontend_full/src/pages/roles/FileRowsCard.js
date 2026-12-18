import React, { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Loader2, Upload } from "lucide-react";
import {
  AddButton,
  CloseButton,
  DeleteButton,
  EditButton,
  SaveButton,
} from "@/components/ui/action-buttons";
import API from "../../api/axios";
import { useToast } from "../../components/ToastContainer";

// Same YYYY-MM-DD convention as DatePicker (UTC), so the picker shows the
// date that is saved.
const todayStr = () => new Date().toISOString().split("T")[0];

const fileLabel = (row) =>
  row.file instanceof File
    ? row.file.name
    : row.original_name ||
      (typeof row.file === "string" ? row.file.split("/").pop() : "");

const toRow = (item) => ({
  ...item,
  editable: false,
  isNew: false,
  isLatest: item.is_latest === true,
});

/**
 * A list of uploaded files laid out like the BIM / Point Cloud rows:
 * "+ Add" opens a new row; each row has file, date, Latest, Save, Edit and
 * Delete.
 *
 * - listUrl / listParams: GET the saved files
 * - createUrl + createFields: POST a new file (extra form fields, e.g. batch)
 * - updateUrl(id) / deleteUrl(id): PUT / DELETE one saved file
 * - supportsLatest: the backend stores an is_latest flag that can be set per
 *   row. Without it the newest-dated file is shown as LATEST automatically.
 */
export default function FileRowsCard({
  title,
  description,
  accept,
  addLabel,
  projectId,
  listUrl,
  listParams,
  createUrl,
  createFields,
  updateUrl,
  deleteUrl,
  supportsLatest = true,
  disabled = false,
}) {
  const { error, success } = useToast();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState(null);
  const [progress, setProgress] = useState(0);

  const paramsKey = JSON.stringify(listParams || {});
  const allowed = accept.split(",").map((e) => e.trim().toLowerCase());

  const fetchRows = useCallback(async () => {
    if (!projectId || disabled) {
      setRows([]);
      return;
    }
    const res = await API.get(listUrl, { params: JSON.parse(paramsKey) });
    setRows((Array.isArray(res.data) ? res.data : []).map(toRow));
  }, [projectId, disabled, listUrl, paramsKey]);

  useEffect(() => {
    setLoading(true);
    fetchRows()
      .catch((err) => {
        console.error(`Failed to load ${title}:`, err);
        setRows([]);
      })
      .finally(() => setLoading(false));
  }, [fetchRows, title]);

  const savedRows = rows.filter((r) => !r.isNew);
  // Without a stored flag, the newest date is the one in use.
  const autoLatestId = supportsLatest
    ? null
    : [...savedRows].sort(
        (a, b) => (b.date || "").localeCompare(a.date || "") || b.id - a.id,
      )[0]?.id;
  const isLatestRow = (row) =>
    supportsLatest ? row.isLatest : row.id === autoLatestId;

  const patch = (id, changes) =>
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...changes } : r)));

  const addRow = () =>
    setRows((prev) => [
      ...prev,
      {
        id: `new-${Date.now()}`,
        file: null,
        date: todayStr(),
        editable: true,
        isNew: true,
        isLatest: supportsLatest,
      },
    ]);

  const pickFile = (row, e) => {
    const picked = e.target.files?.[0] || null;
    const ext = `.${picked?.name.split(".").pop()?.toLowerCase()}`;
    if (picked && !allowed.includes(ext)) {
      error(`Please choose a ${accept} file.`);
      e.target.value = "";
      return;
    }
    patch(row.id, { file: picked });
  };

  const markLatest = (row) =>
    setRows((prev) =>
      prev.map((r) => ({
        ...r,
        isLatest: r.id === row.id,
        editable: r.id === row.id ? true : r.editable,
      })),
    );

  const cancelEdit = (row) => {
    if (row.isNew) {
      setRows((prev) => prev.filter((r) => r.id !== row.id));
      return;
    }
    // Drop unsaved changes by reloading the saved state.
    fetchRows().catch(() => patch(row.id, { editable: false }));
  };

  const save = async (row) => {
    if (row.isNew && !(row.file instanceof File)) {
      error(`Choose a ${accept} file first.`);
      return;
    }
    if (!row.date || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) {
      error("Please select a valid date.");
      return;
    }
    const form = new FormData();
    if (row.isNew) {
      Object.entries(createFields || {}).forEach(([k, v]) => form.append(k, v));
    }
    form.append("date", row.date);
    if (row.file instanceof File) form.append("file", row.file);
    if (supportsLatest) form.append("is_latest", row.isLatest ? "true" : "false");

    setSavingId(row.id);
    setProgress(0);
    try {
      await API({
        method: row.isNew ? "post" : "put",
        url: row.isNew ? createUrl : updateUrl(row.id),
        data: form,
        timeout: 0,
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress: (e) =>
          e.total && setProgress(Math.round((e.loaded / e.total) * 100)),
      });
      await fetchRows();
      success(`${title} saved.`);
    } catch (err) {
      const data = err.response?.data;
      error(
        data?.error ||
          (Array.isArray(data?.file) ? data.file[0] : data?.file) ||
          `Failed to save ${title}.`,
      );
    } finally {
      setSavingId(null);
      setProgress(0);
    }
  };

  const remove = async (row) => {
    if (row.isNew) {
      setRows((prev) => prev.filter((r) => r.id !== row.id));
      return;
    }
    if (!window.confirm(`Delete ${fileLabel(row) || title} (${row.date})?`))
      return;
    try {
      await API.delete(deleteUrl(row.id));
      await fetchRows();
      success(`${title} deleted.`);
    } catch (err) {
      error(err.response?.data?.error || `Failed to delete ${title}.`);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2 bg-slate-50/50 rounded-t-xl border-b mb-4">
        <div>
          <CardTitle className="text-lg font-bold text-black">{title}</CardTitle>
          <p className="text-xs text-gray-600 mt-1 font-medium">
            {description}
          </p>
        </div>
        <AddButton onClick={addRow} disabled={!projectId || disabled}>
          {addLabel}
        </AddButton>
      </CardHeader>

      <CardContent className="pt-2">
        {loading && rows.length === 0 ? (
          <div className="flex justify-center py-4">
            <Loader2 className="w-5 h-5 animate-spin text-gray-400" />
          </div>
        ) : rows.length === 0 ? (
          <div className="py-6 text-center border-2 border-dashed border-gray-300 rounded-lg bg-gray-50/50">
            <p className="text-sm font-medium text-gray-700">
              No {title} uploaded yet
            </p>
            <p className="text-xs text-gray-600 mt-1">
              Click "{addLabel}" to upload one
            </p>
          </div>
        ) : (
          rows.map((row, i) => {
            const latest = isLatestRow(row);
            const saving = savingId === row.id;
            return (
              <div
                key={row.id}
                data-testid="file-row"
                className="flex flex-col md:flex-row gap-4 items-center p-4 mb-4 rounded-lg border border-gray-200 bg-white hover:shadow-md transition-all"
              >
                <div className="font-bold text-black text-sm w-8 h-8 text-center bg-gray-200 rounded-full flex items-center justify-center shrink-0">
                  {i + 1}
                </div>

                <div className="flex-1 min-w-[200px] w-full">
                  <Button
                    variant="outline"
                    className="w-full justify-start whitespace-nowrap overflow-hidden text-ellipsis px-4"
                    disabled={!row.editable}
                    asChild
                  >
                    <label className="cursor-pointer font-normal flex items-center">
                      <Upload className="w-4 h-4 mr-2 shrink-0 text-muted-foreground" />
                      <span className="truncate">
                        {fileLabel(row) || `Choose ${accept} file`}
                      </span>
                      <input
                        className="hidden"
                        type="file"
                        accept={accept}
                        aria-label={`${title} file`}
                        disabled={!row.editable}
                        onChange={(e) => pickFile(row, e)}
                      />
                    </label>
                  </Button>
                </div>

                <DatePicker
                  date={row.date ? new Date(row.date) : undefined}
                  onDateChange={(d) =>
                    patch(row.id, {
                      date: d ? d.toISOString().split("T")[0] : "",
                    })
                  }
                  disabled={!row.editable}
                  className="w-full md:w-40 shrink-0"
                />

                <div className="flex gap-2 shrink-0 items-center flex-wrap">
                  {supportsLatest ? (
                    <button
                      type="button"
                      onClick={() => markLatest(row)}
                      className={`text-xs font-semibold rounded-full px-3 py-1.5 transition-all ${
                        latest
                          ? "bg-green-100 text-green-700 border border-green-300"
                          : "bg-gray-100 text-gray-700 hover:bg-gray-200 border border-gray-300"
                      }`}
                      title="Mark this version as the latest"
                    >
                      {latest ? "✓ LATEST" : "Set Latest"}
                    </button>
                  ) : (
                    latest && (
                      <span
                        className="text-xs font-semibold rounded-full px-3 py-1.5 bg-green-100 text-green-700 border border-green-300"
                        title="The newest date is the one used"
                      >
                        ✓ LATEST
                      </span>
                    )
                  )}

                  <SaveButton
                    size="sm"
                    showLabel={saving && row.file instanceof File ? undefined : false}
                    onClick={() => save(row)}
                    aria-label={saving ? "Saving..." : "Save"}
                    title={saving ? `Uploading ${progress}%` : "Save changes"}
                    disabled={!row.editable}
                    loading={saving}
                  >
                    <span className="text-xs">{progress}%</span>
                  </SaveButton>

                  {row.editable ? (
                    <CloseButton
                      showLabel={false}
                      size="sm"
                      onClick={() => cancelEdit(row)}
                      title="Cancel editing"
                      aria-label="Cancel"
                    />
                  ) : (
                    <EditButton
                      onClick={() => patch(row.id, { editable: true })}
                      title="Edit this entry"
                      aria-label="Edit"
                    />
                  )}

                  <DeleteButton
                    onClick={() => remove(row)}
                    title="Delete this entry permanently"
                    aria-label="Delete"
                  />
                </div>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
