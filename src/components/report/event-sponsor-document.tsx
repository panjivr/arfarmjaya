"use client";

import type { EventSponsor, SponsorEvent } from "@/lib/types";
import { DELIVERABLE_STATUS_SYMBOL, deliverableSummary } from "@/lib/event-reports";
import { formatLongDate } from "@/lib/letters";
import { numberFmt } from "@/lib/utils";

const ink = "#1f2937";
const inkMuted = "#5b6472";
const line = "#cbd0d8";
const accent = "#007a4b";
const softBg = "#f3f7f4";

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2
      className="mb-2 mt-6 text-[13px] font-bold uppercase tracking-wide"
      style={{ color: accent, borderBottom: `2px solid ${accent}`, paddingBottom: 4 }}
    >
      {children}
    </h2>
  );
}

function FactRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2 py-[3px] text-[11.5px]">
      <span className="w-[150px] shrink-0" style={{ color: inkMuted }}>{label}</span>
      <span className="shrink-0" style={{ color: inkMuted }}>:</span>
      <span className="min-w-0 flex-1 font-semibold" style={{ color: ink }}>{value}</span>
    </div>
  );
}

/** Foto bukti dari URL: tampilkan gambarnya, dan selalu sertakan alamatnya
 *  sebagai teks agar tetap bisa ditelusuri dari salinan kertas. */
function PhotoProof({ url, caption }: { url: string; caption: string }) {
  return (
    <figure className="w-[220px]" style={{ breakInside: "avoid" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={caption} className="max-h-[160px] w-full rounded border object-cover" style={{ borderColor: line }} />
      <figcaption className="mt-1 text-[9px] leading-snug" style={{ color: inkMuted }}>
        {caption}
        <br />
        <span className="break-all">{url}</span>
      </figcaption>
    </figure>
  );
}

/**
 * Laporan pasca-acara untuk SATU sponsor, mengikuti urutan audit laporan
 * sponsor: sampul → ringkasan → acara sekilas → pengunjung & audiens →
 * tabel janji vs realisasi → bukti eksposur → media & media sosial →
 * aktivitas sponsor → testimoni → penutup. Tanpa nominal uang sponsor.
 */
export function EventSponsorDocument({ event, sponsor }: { event: SponsorEvent; sponsor: EventSponsor }) {
  const summary = deliverableSummary(event, sponsor.id);
  const followerGrowth =
    event.followersBefore !== undefined && event.followersAfter !== undefined
      ? event.followersAfter - event.followersBefore
      : undefined;
  const hasSocial =
    event.followersBefore !== undefined || event.followersAfter !== undefined ||
    event.reach !== undefined || event.engagement !== undefined || Boolean(event.socialNote?.trim());
  const period =
    event.startDate === event.endDate
      ? formatLongDate(event.startDate)
      : `${formatLongDate(event.startDate)} – ${formatLongDate(event.endDate)}`;

  return (
    <div className="report-doc mx-auto max-w-[820px] bg-white p-8 text-[12px] leading-relaxed" style={{ color: ink }}>
      {/* ── 1. Sampul ─────────────────────────────────────────────────── */}
      <header className="pb-5 text-center" style={{ borderBottom: `3px solid ${accent}` }}>
        <p className="text-[11px] font-bold uppercase tracking-[0.2em]" style={{ color: accent }}>
          Laporan Event untuk Sponsor
        </p>
        <h1 className="mt-2 text-[24px] font-extrabold leading-tight">{event.name}</h1>
        <p className="mt-1 text-[13px]" style={{ color: inkMuted }}>
          {period} · {event.location}
        </p>
        <div className="mx-auto mt-4 max-w-[520px] rounded-lg px-4 py-3" style={{ background: softBg }}>
          <p className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: inkMuted }}>
            Laporan ini disiapkan khusus untuk
          </p>
          <p className="text-[18px] font-bold leading-snug">{sponsor.name}</p>
          {sponsor.level && <p className="text-[11.5px]" style={{ color: inkMuted }}>{sponsor.level}</p>}
          {sponsor.contact && <p className="text-[11px]" style={{ color: inkMuted }}>Kontak: {sponsor.contact}</p>}
        </div>
        <p className="mt-3 text-[10.5px]" style={{ color: inkMuted }}>
          Penyelenggara: {event.organizer} · Tanggal laporan: {formatLongDate(new Date().toISOString().slice(0, 10))}
        </p>
      </header>

      {/* ── 2. Ringkasan ──────────────────────────────────────────────── */}
      <SectionTitle>Ringkasan</SectionTitle>
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-lg border p-3 text-center" style={{ borderColor: line }}>
          <p className="text-[20px] font-extrabold" style={{ color: accent }}>
            {summary.total > 0 ? `${summary.done}/${summary.total}` : "-"}
          </p>
          <p className="text-[10px] leading-snug" style={{ color: inkMuted }}>janji terpenuhi / terpenuhi lebih dari total janji</p>
        </div>
        <div className="rounded-lg border p-3 text-center" style={{ borderColor: line }}>
          <p className="text-[20px] font-extrabold" style={{ color: accent }}>
            {event.visitorCount ? numberFmt.format(event.visitorCount) : "-"}
          </p>
          <p className="text-[10px] leading-snug" style={{ color: inkMuted }}>pengunjung hadir selama acara</p>
        </div>
        <div className="rounded-lg border p-3 text-center" style={{ borderColor: line }}>
          <p className="text-[20px] font-extrabold" style={{ color: accent }}>
            {followerGrowth !== undefined ? `${followerGrowth >= 0 ? "+" : ""}${numberFmt.format(followerGrowth)}` : "-"}
          </p>
          <p className="text-[10px] leading-snug" style={{ color: inkMuted }}>pertumbuhan pengikut akun acara</p>
        </div>
      </div>
      {event.summary?.trim() && <p className="mt-3 whitespace-pre-line">{event.summary}</p>}

      {/* ── 3. Acara sekilas ──────────────────────────────────────────── */}
      <SectionTitle>Acara Sekilas</SectionTitle>
      <FactRow label="Nama acara" value={event.name} />
      <FactRow label="Tanggal" value={period} />
      <FactRow label="Lokasi" value={event.location} />
      <FactRow label="Penyelenggara" value={event.organizer} />

      {/* ── 4. Pengunjung & audiens ───────────────────────────────────── */}
      <SectionTitle>Pengunjung &amp; Audiens</SectionTitle>
      <FactRow label="Jumlah pengunjung" value={event.visitorCount ? `${numberFmt.format(event.visitorCount)} orang` : "Belum dicatat"} />
      {event.audienceNote?.trim()
        ? <p className="whitespace-pre-line">{event.audienceNote}</p>
        : <p style={{ color: inkMuted }}>Profil audiens belum dicatat.</p>}

      {/* ── 5. Tabel janji vs realisasi ───────────────────────────────── */}
      <SectionTitle>Janji vs Realisasi</SectionTitle>
      {sponsor.deliverables.length === 0 ? (
        <p style={{ color: inkMuted }}>Belum ada janji yang dicatat untuk sponsor ini.</p>
      ) : (
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr style={{ background: softBg }}>
              <th className="border px-2 py-1.5 text-left" style={{ borderColor: line }}>No</th>
              <th className="border px-2 py-1.5 text-left" style={{ borderColor: line }}>Janji di Kesepakatan</th>
              <th className="border px-2 py-1.5 text-left" style={{ borderColor: line }}>Realisasi</th>
              <th className="border px-2 py-1.5 text-left" style={{ borderColor: line }}>Status</th>
              <th className="border px-2 py-1.5 text-left" style={{ borderColor: line }}>Bukti / Titik</th>
            </tr>
          </thead>
          <tbody>
            {sponsor.deliverables.map((d, i) => (
              <tr key={d.id}>
                <td className="border px-2 py-1.5 align-top" style={{ borderColor: line }}>{i + 1}</td>
                <td className="border px-2 py-1.5 align-top font-semibold" style={{ borderColor: line }}>{d.promise}</td>
                <td className="border px-2 py-1.5 align-top" style={{ borderColor: line }}>
                  {d.realization?.trim() || "-"}
                  {d.reason?.trim() && (
                    <span className="mt-1 block" style={{ color: inkMuted }}>
                      Catatan: {d.reason}
                    </span>
                  )}
                </td>
                <td className="border px-2 py-1.5 align-top" style={{ borderColor: line }}>
                  <span className="font-bold">{DELIVERABLE_STATUS_SYMBOL[d.status]} {d.status}</span>
                </td>
                <td className="border px-2 py-1.5 align-top" style={{ borderColor: line }}>
                  {d.placement?.trim() || "-"}
                  {d.photoUrl?.trim() && <span className="mt-1 block break-all text-[9px]" style={{ color: inkMuted }}>{d.photoUrl}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {/* ── 6. Bukti eksposur ─────────────────────────────────────────── */}
      <SectionTitle>Bukti Eksposur Sponsor</SectionTitle>
      {sponsor.exposurePoints.length === 0 ? (
        <p style={{ color: inkMuted }}>Belum ada titik eksposur yang dicatat.</p>
      ) : (
        <>
          <ul className="list-disc pl-5">
            {sponsor.exposurePoints.map((p) => (
              <li key={p.id} className="py-[2px]">
                <span className="font-semibold">{p.point}</span>
                {p.note?.trim() && <span style={{ color: inkMuted }}> — {p.note}</span>}
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-3">
            {sponsor.exposurePoints.filter((p) => p.photoUrl?.trim()).map((p) => (
              <PhotoProof key={p.id} url={p.photoUrl!} caption={`Logo di ${p.point}`} />
            ))}
          </div>
        </>
      )}

      {/* ── 7. Media & media sosial ───────────────────────────────────── */}
      <SectionTitle>Media &amp; Media Sosial</SectionTitle>
      {hasSocial ? (
        <div>
          <FactRow label="Pengikut sebelum acara" value={event.followersBefore !== undefined ? numberFmt.format(event.followersBefore) : "-"} />
          <FactRow label="Pengikut sesudah acara" value={event.followersAfter !== undefined ? numberFmt.format(event.followersAfter) : "-"} />
          <FactRow label="Jangkauan (reach)" value={event.reach !== undefined ? numberFmt.format(event.reach) : "-"} />
          <FactRow label="Interaksi (engagement)" value={event.engagement !== undefined ? numberFmt.format(event.engagement) : "-"} />
          {event.socialNote?.trim() && <p className="mt-1" style={{ color: inkMuted }}>{event.socialNote}</p>}
        </div>
      ) : (
        <p style={{ color: inkMuted }}>Angka media sosial belum dicatat.</p>
      )}
      {event.mediaCoverage.length > 0 && (
        <div className="mt-3">
          <p className="mb-1 font-semibold">Liputan media:</p>
          <ul className="list-disc pl-5">
            {event.mediaCoverage.map((m) => (
              <li key={m.id} className="py-[2px]">
                <span className="font-semibold">{m.media}</span>
                {m.title?.trim() && <> — {m.title}</>}
                {m.url?.trim() && <span className="block break-all text-[10px]" style={{ color: inkMuted }}>{m.url}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* ── 8. Aktivitas sponsor di lokasi ────────────────────────────── */}
      <SectionTitle>Aktivitas Sponsor di Lokasi</SectionTitle>
      {sponsor.activities.length === 0 ? (
        <p style={{ color: inkMuted }}>Tidak ada aktivitas/aktivasi sponsor yang dicatat.</p>
      ) : (
        <ul className="list-disc pl-5">
          {sponsor.activities.map((a) => (
            <li key={a.id} className="py-[2px]">
              <span className="font-semibold">{a.activity}</span>
              {a.detail?.trim() && <span className="block whitespace-pre-line" style={{ color: inkMuted }}>{a.detail}</span>}
            </li>
          ))}
        </ul>
      )}

      {/* ── 9. Testimoni ──────────────────────────────────────────────── */}
      <SectionTitle>Testimoni &amp; Kesan</SectionTitle>
      {sponsor.testimonials.length === 0 ? (
        <p style={{ color: inkMuted }}>Belum ada testimoni yang dicatat.</p>
      ) : (
        <div className="space-y-3">
          {sponsor.testimonials.map((t) => (
            <blockquote key={t.id} className="border-l-4 pl-3" style={{ borderColor: accent, breakInside: "avoid" }}>
              <p className="italic">&ldquo;{t.quote}&rdquo;</p>
              <cite className="text-[11px] not-italic" style={{ color: inkMuted }}>
                — {t.name}{t.role?.trim() ? `, ${t.role}` : ""}
              </cite>
            </blockquote>
          ))}
        </div>
      )}

      {/* ── 10. Penutup ───────────────────────────────────────────────── */}
      <SectionTitle>Penutup</SectionTitle>
      {event.closingNote?.trim()
        ? <p className="whitespace-pre-line">{event.closingNote}</p>
        : (
          <p>
            Terima kasih kepada {sponsor.name} atas kepercayaan dan dukungannya pada {event.name}.
            Kami berharap kerja sama ini berlanjut pada edisi berikutnya, dan kami siap berdiskusi
            untuk evaluasi serta rencana ke depan.
          </p>
        )}
      <p className="mt-6 text-[10px]" style={{ color: inkMuted }}>
        Laporan ini disusun oleh {event.organizer} berdasarkan catatan dan dokumentasi selama acara berlangsung.
        Angka media sosial berasal dari tangkapan layar/export resmi platform terkait.
      </p>
    </div>
  );
}
