(function () {
  "use strict";

  const isEntry = entry => entry.journalKind === "activity_log";
  const isSummary = entry => Boolean(entry.activityLogSourceJournalId);
  const anchorTime = entry => entry.activityLogPlacement?.anchorTime || entry.createdAt || "";

  function orderDayEntries(entries) {
    const byCreation = [...entries].sort((left, right) =>
      String(left.createdAt || "").localeCompare(String(right.createdAt || "")) ||
      String(left.id || "").localeCompare(String(right.id || ""))
    );
    const entriesById = new Map(byCreation.filter(entry => entry.id).map(entry => [entry.id, entry]));
    const insertionsByAnchor = new Map();
    const roots = [];

    for (const entry of byCreation) {
      const placement = entry.activityLogPlacement;
      const anchor = entriesById.get(placement?.anchorId);
      if (!anchor || anchor === entry) {
        roots.push(entry);
        continue;
      }
      if (!insertionsByAnchor.has(anchor)) insertionsByAnchor.set(anchor, { before: [], after: [] });
      const insertions = insertionsByAnchor.get(anchor);
      insertions[placement.side === "before" ? "before" : "after"].push(entry);
    }

    const visible = [];
    const visited = new Set();
    function visit(entry) {
      if (visited.has(entry)) return;
      visited.add(entry);
      const insertions = insertionsByAnchor.get(entry);
      insertions?.before.forEach(visit);
      // A soft-deleted anchor still determines its supplements' positions.
      if (!entry.deletedAt) visible.push(entry);
      if (insertions) {
        // Visit newer "after" insertions first so they sit closest to their anchor.
        for (let index = insertions.after.length - 1; index >= 0; index--) visit(insertions.after[index]);
      }
    }

    // If an anchor has been purged, its saved time still locates the supplement.
    roots.sort((left, right) => anchorTime(left).localeCompare(anchorTime(right))).forEach(visit);
    byCreation.forEach(visit);
    return visible;
  }

  function dayStamp(entries) {
    return entries.reduce((latest, entry) => {
      const time = anchorTime(entry);
      return time > latest ? time : latest;
    }, "");
  }

  function recordedTime(entry) {
    return new Date(entry.createdAt).toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" });
  }

  const lineLabel = entry => isSummary(entry) ? "まとめ" : entry.activityLogPlacement ? "追記" : recordedTime(entry);
  const copyText = entries => entries.map(entry => `${lineLabel(entry)}　${entry.text}`).join("\n");

  window.SimpleStepActivityLog = { isEntry, isSummary, orderDayEntries, dayStamp, recordedTime, lineLabel, copyText };
})();
