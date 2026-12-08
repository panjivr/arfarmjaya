import assert from "node:assert/strict";
import { test } from "node:test";
import { attainment, buildEventRecord, DEFAULT_REPORT_THEME, reportInk, reportLink, resolveReportTheme } from "../src/lib/event-reports";
import { useUiStore } from "../src/lib/store";
import type { SponsorEventInput } from "../src/lib/types";

const event: SponsorEventInput = {
  name: "Festival Contoh", organizer: "Panitia", location: "Paseban",
  startDate: "2026-12-11", endDate: "2026-12-12", visitorCount: 0,
  mediaCoverage: [], sponsors: [],
};

test("existing reports without a theme work and retain an explicit zero", () => {
  const result = buildEventRecord(event);
  assert.equal(result.ok, true);
  assert.equal(result.value?.visitorCount, 0);
  assert.deepEqual(resolveReportTheme(result.value?.reportTheme), DEFAULT_REPORT_THEME);
});

test("validates report color tokens, safe links, contrast, and real calendar dates", () => {
  const theme = { ...DEFAULT_REPORT_THEME, primary: "#FC750A", accent: "#00244f", layout: "minimal" as const };
  assert.deepEqual(buildEventRecord({ ...event, reportTheme: theme }).value?.reportTheme, theme);
  assert.equal(buildEventRecord({ ...event, reportTheme: { ...theme, accent: "url(https://example.test)" } }).ok, false);
  assert.equal(buildEventRecord({ ...event, startDate: "2026-02-30" }).ok, false);
  assert.equal(reportInk("#EEEEEE"), "#000000");
  assert.equal(reportInk("#112238"), "#FFFFFF");
  assert.equal(reportLink("https://example.test/proof"), "https://example.test/proof");
  assert.equal(reportLink("javascript:alert(1)"), undefined);
});

test("partial sponsor or media rows do not silently discard user input", () => {
  assert.equal(buildEventRecord({ ...event, mediaCoverage: [{ id: "l", media: "", title: "Liputan acara" }] }).ok, false);
  assert.equal(buildEventRecord({ ...event, sponsors: [{ id: "s", name: "", level: "Gold", deliverables: [], exposurePoints: [], activities: [], testimonials: [] }] }).ok, false);
});

test("edits existing event and saves a theme without duplicating it", () => {
  const initial = useUiStore.getState().saveEventReport(event);
  assert.ok(initial.ok && initial.event);
  const id = initial.event.id;
  const result = useUiStore.getState().saveEventReport({ ...event, id, location: "Lapangan", reportTheme: DEFAULT_REPORT_THEME });
  assert.ok(result.ok && result.event);
  assert.equal(result.event.id, id);
  const records = useUiStore.getState().eventReports.filter((e) => e.id === id);
  assert.equal(records.length, 1);
  assert.equal(records[0].location, "Lapangan");
  assert.deepEqual(records[0].reportTheme, DEFAULT_REPORT_THEME);
});

test("report branding preserves bounded raster assets and rejects remote or SVG input", () => {
  const theme = {
    ...DEFAULT_REPORT_THEME, documentLabel: "Laporan Kemitraan", coverFit: "contain" as const,
    coverImage: "data:image/jpeg;base64,AAAA", eventLogo: "data:image/png;base64,AAAA",
  };
  assert.deepEqual(buildEventRecord({ ...event, reportTheme: theme }).value?.reportTheme, theme);
  assert.equal(buildEventRecord({ ...event, reportTheme: { ...theme, coverImage: "https://example.test/photo" } }).ok, false);
  assert.equal(buildEventRecord({ ...event, reportTheme: { ...theme, eventLogo: "data:image/svg+xml;base64,AAAA" } }).ok, false);
  assert.equal(buildEventRecord({ ...event, reportTheme: { ...theme, eventLogo: "data:image/png;base64," + "A".repeat(38000) } }).ok, false);
});

test("KPI preserves zero and does not fabricate a percentage for missing or zero targets", () => {
  const details = { objective: "Tingkatkan jangkauan", metrics: [{ id: "m", label: "Interaksi", target: 0, actual: 0 }], days: [] };
  assert.equal(buildEventRecord({ ...event, reportDetails: details }).value?.reportDetails?.metrics[0].actual, 0);
  assert.equal(attainment(0, 10), undefined);
  assert.equal(attainment(100, undefined), undefined);
  assert.equal(attainment(100, 0), 0);
  assert.equal(attainment(200, 250), 125);
});

test("daily dates must be unique and inside the festival window", () => {
  const details = { metrics: [], days: [{ id: "one", date: "2026-12-12", visitors: 0 }] };
  assert.equal(buildEventRecord({ ...event, reportDetails: details }).ok, true);
  assert.equal(buildEventRecord({ ...event, reportDetails: { ...details, days: [...details.days, { id: "two", date: "2026-12-12" }] } }).ok, false);
  assert.equal(buildEventRecord({ ...event, reportDetails: { ...details, days: [{ id: "two", date: "2026-12-13" }] } }).ok, false);
});

test("follow-ups stay with the selected sponsor and nested IDs are renewed on duplication", () => {
  const followUp = { id: "action", action: "Kirim dokumentasi", status: "Berjalan" as const, owner: "Media", dueDate: "2026-12-15" };
  const detail = { metrics: [{ id: "m", label: "Peserta", target: 15, actual: 10 }], days: [{ id: "d", date: "2026-12-11" }] };
  const one = { id: "one", name: "A", deliverables: [], exposurePoints: [], activities: [], testimonials: [], followUps: [followUp] };
  const saved = useUiStore.getState().saveEventReport({ ...event, reportDetails: detail, sponsors: [one, { ...one, id: "two", name: "B", followUps: [] }] });
  assert.ok(saved.ok && saved.event);
  const copy = useUiStore.getState().duplicateEventReport(saved.event.id);
  assert.ok(copy.ok && copy.event);
  assert.notEqual(copy.event.reportDetails?.metrics[0].id, detail.metrics[0].id);
  assert.notEqual(copy.event.reportDetails?.days[0].id, detail.days[0].id);
  assert.notEqual(copy.event.sponsors[0].followUps?.[0].id, followUp.id);
  assert.equal(copy.event.sponsors[0].followUps?.[0].owner, "Media");
  assert.deepEqual(copy.event.sponsors[1].followUps, []);
});
