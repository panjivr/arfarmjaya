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

test("event albums and sponsor proof survive edit and duplicate with separate identifiers", () => {
  const photo = { id: "p01", image: "data:image/jpeg;base64,AAAA", caption: "Foto panggung", date: "2026-12-11", source: "https://example.test/rekap" };
  const sponsor = { id: "s01", name: "Mitra", deliverables: [], exposurePoints: [], activities: [], testimonials: [], printEvidence: [photo], digitalEvidence: [{ ...photo, id: "d01", caption: "Unggahan mitra" }] };
  const value = { ...event, activityPhotos: [photo], sponsors: [sponsor] };
  const saved = useUiStore.getState().saveEventReport(value);
  assert.ok(saved.ok && saved.event);
  const edit = useUiStore.getState().saveEventReport({ ...value, id: saved.event.id, reportTheme: DEFAULT_REPORT_THEME });
  assert.deepEqual(edit.event?.activityPhotos, [photo]);
  assert.deepEqual(edit.event?.sponsors[0].digitalEvidence, sponsor.digitalEvidence);
  const copy = useUiStore.getState().duplicateEventReport(saved.event.id);
  assert.notEqual(copy.event?.activityPhotos?.[0].id, photo.id);
  assert.notEqual(copy.event?.sponsors[0].printEvidence?.[0].id, photo.id);
  assert.equal(copy.event?.sponsors[0].digitalEvidence?.[0].caption, "Unggahan mitra");
});

test("photo validation rejects non-raster payloads, unsafe source URLs, and album overflows", () => {
  const photo = { id: "p01", image: "data:image/jpeg;base64,AAAA", caption: "Cetak poster" };
  assert.ok(buildEventRecord({ ...event, activityPhotos: [photo] }).ok);
  for (const image of ["https://example.test/img.jpg", "data:image/svg+xml;base64,AAAA", "data:image/jpeg;base64," + "A".repeat(150000)]) {
    assert.equal(buildEventRecord({ ...event, activityPhotos: [{ ...photo, image }] }).ok, false);
  }
  for (const source of ["javascript:alert(1)", "http://example.test", "https://user:pass@example.test"]) {
    assert.equal(buildEventRecord({ ...event, activityPhotos: [{ ...photo, source }] }).ok, false);
  }
  assert.equal(buildEventRecord({ ...event, activityPhotos: Array.from({ length: 13 }, (_, i) => ({ ...photo, id: String(i) })) }).ok, false);
  const large = { ...photo, image: "data:image/jpeg;base64," + "A".repeat(149976) };
  const album = Array.from({ length: 12 }, (_, i) => ({ ...large, id: String(i) }));
  const sponsor = { id: "s", name: "Mitra", deliverables: [], exposurePoints: [], activities: [], testimonials: [], printEvidence: album, digitalEvidence: album };
  assert.equal(buildEventRecord({ ...event, activityPhotos: album, sponsors: [sponsor] }).ok, false);
});

// ── Regresi dari branch fix/laporan-event-hapus ──────────────────────────
// Draft persis seperti yang dikirim page.tsx saat Ubah: SponsorEventInput + id.
const editDraft = {
  id: "evt-123",
  name: "TEST-HAPUS",
  startDate: "2026-12-08",
  endDate: "2026-12-08",
  location: "Ponorogo",
  organizer: "Panitia",
  summary: "",
  audienceNote: "",
  socialNote: "",
  closingNote: "",
  mediaCoverage: [],
  sponsors: [
    {
      id: "s1",
      name: "Sponsor A",
      deliverables: [{ id: "d1", promise: "Logo di backdrop", status: "Terpenuhi" }],
      exposurePoints: [],
      activities: [],
      testimonials: [],
    },
  ],
};

test("edit draft carrying the event id saves (regression: strict schema rejected unknown key id)", () => {
  const result = buildEventRecord(editDraft as never);
  assert.equal(result.ok, true, result.message);
  assert.equal(result.value?.name, "TEST-HAPUS");
  // `id` tidak bocor ke nilai tersimpan.
  assert.equal("id" in (result.value as Record<string, unknown>), false);
});
test("create draft without id still saves", () => {
  const { id: _id, ...createDraft } = editDraft;
  void _id;
  const result = buildEventRecord(createDraft as never);
  assert.equal(result.ok, true, result.message);
});
test("end date before start date is still rejected", () => {
  const result = buildEventRecord({ ...editDraft, endDate: "2026-12-01" } as never);
  assert.equal(result.ok, false);
  assert.match(result.message ?? "", /Tanggal selesai/);
});
test("empty child rows are dropped, filled rows are kept", () => {
  const result = buildEventRecord({
    ...editDraft,
    sponsors: [
      {
        id: "s1",
        name: "Sponsor A",
        deliverables: [
          { id: "d1", promise: "Logo di backdrop", status: "Terpenuhi" },
          { id: "d2", promise: "   ", status: "Terpenuhi" },
        ],
        exposurePoints: [],
        activities: [],
        testimonials: [],
      },
      { id: "s2", name: "   ", deliverables: [], exposurePoints: [], activities: [], testimonials: [] },
    ],
  } as never);
  assert.equal(result.ok, true, result.message);
  assert.equal(result.value?.sponsors.length, 1);
  assert.equal(result.value?.sponsors[0].deliverables.length, 1);
});
