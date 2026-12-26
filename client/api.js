export async function request(body) {
  const res = await fetch(
    body ? "/api/actions" : "/api/workspace",
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const data = await res.json().catch(() => null);
  const invalid =
    "Unexpected server response. Refresh to confirm the workspace state before retrying.";
  if (!data || typeof data !== "object" || res.status >= 500)
    throw Error(invalid);
  if (!res.ok) {
    if (
      body?.action === "import" &&
      (data.code === "CSV_VALIDATION" || data.code === "CSV_CONFLICT") &&
      data.details?.message
    ) {
      const location = [
        data.record != null && `Record ${data.record}`,
        data.field,
      ].filter(Boolean);
      throw Error([...location, data.details.message].join(" — "));
    }
    throw Error(typeof data.error === "string" ? data.error : invalid);
  }
  const workspace = body ? data.data : data;
  if (
    !Array.isArray(workspace?.records) ||
    !Array.isArray(workspace.alerts) ||
    !Array.isArray(workspace.history) ||
    !workspace.budgets ||
    !Number.isInteger(workspace.version)
  )
    throw Error(invalid);
  return data;
}
