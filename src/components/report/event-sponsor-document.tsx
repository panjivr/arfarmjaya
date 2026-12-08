"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import type { EventReportTheme, EventSponsor, SponsorEvent } from "@/lib/types";
import { DELIVERABLE_STATUSES, deliverableSummary, isReportImage, reportInk, reportLink, resolveReportTheme } from "@/lib/event-reports";
import { formatLongDate } from "@/lib/letters";
import { numberFmt } from "@/lib/utils";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="event-doc-section"><h2><span>{title}</span></h2>{children}</section>;
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="event-doc-metric"><span>{label}</span><strong>{value}</strong></div>;
}

function Fact({ label, value }: { label: string; value: string }) {
  return <div className="event-doc-fact"><dt>{label}</dt><dd>{value}</dd></div>;
}

function EvidenceLink({ url, children }: { url?: string; children: ReactNode }) {
  const href = reportLink(url);
  return href ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> : null;
}

function Proof({ url, caption, number }: { url: string; caption: string; number: number }) {
  const href = reportLink(url);
  const [failed, setFailed] = useState<string>();
  if (!href) return null;
  return (
    <figure className="event-doc-proof">
      {failed !== href && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={href} alt={caption} referrerPolicy="no-referrer" onError={() => setFailed(href)} />
      )}
      <figcaption><span className="event-proof-number">B{String(number).padStart(2, "0")}</span><div><strong>{caption}</strong><br /><EvidenceLink url={href}>{failed === href ? "Foto tidak tampil · buka tautan sumber" : "Buka tautan sumber"}</EvidenceLink></div></figcaption>
    </figure>
  );
}

const STATUS_TONES = ["#15785c", "#116398", "#b45309", "#58667b", "#b52b44"] as const;

const fmt = (value?: number) => value === undefined ? "—" : numberFmt.format(value);
const empty = (label: string) => <p className="event-doc-muted">{label}</p>;

/** Shared by the on-screen preview and the A4 print portal. Only the selected sponsor is rendered. */
export function EventSponsorDocument({ event, sponsor, theme }: { event: SponsorEvent; sponsor: EventSponsor; theme?: EventReportTheme }) {
  const t = resolveReportTheme(theme ?? event.reportTheme);
  const sum = deliverableSummary(event, sponsor.id);
  const growth = event.followersBefore !== undefined && event.followersAfter !== undefined ? event.followersAfter - event.followersBefore : undefined;
  const period = event.startDate === event.endDate ? formatLongDate(event.startDate) : `${formatLongDate(event.startDate)} – ${formatLongDate(event.endDate)}`;
  const social = [event.followersBefore, event.followersAfter, event.reach, event.engagement].some((n) => n !== undefined) || Boolean(event.socialNote?.trim());
  const deliverableProof = sponsor.deliverables.flatMap((d, i) => reportLink(d.photoUrl) ? [{ key: `d-${d.id}`, url: d.photoUrl!, caption: `Komitmen ${String(i + 1).padStart(2, "0")} · ${d.promise}` }] : []);
  const exposureProof = sponsor.exposurePoints.flatMap((p) => reportLink(p.photoUrl) ? [{ key: `p-${p.id}`, url: p.photoUrl!, caption: p.point }] : []);
  const photos = [...deliverableProof, ...exposureProof];
  const coverImage = isReportImage(t.coverImage, "coverImage") ? t.coverImage : undefined;
  const eventLogo = isReportImage(t.eventLogo, "eventLogo") ? t.eventLogo : undefined;
  const documentLabel = t.documentLabel?.trim() || "Laporan Realisasi Kemitraan";
  const followUp = sum.counts["Sebagian"] + sum.counts["Tidak terpenuhi"];
  const vars = { "--event-primary": t.primary, "--event-accent": t.accent, "--event-cover-ink": reportInk(t.primary), "--event-accent-ink": reportInk(t.accent) } as CSSProperties;
  return (
    <article className={`report-doc event-doc event-doc--${t.layout}`} style={vars}>
      <header className={`event-doc-cover${coverImage ? " event-doc-cover--artwork" : ""}`}>
        <svg aria-hidden="true" className="event-cover-motif" viewBox="0 0 360 690" preserveAspectRatio="xMaxYMid slice">
          <g fill="none" stroke="currentColor" strokeWidth="1.4">
            <path d="M395 40C147 47 178 247 352 300S502 533 301 609 87 803 352 806" />
            <path d="M387 55C161 63 189 242 358 292S512 518 309 595 111 774 358 778" />
            <path d="M380 70C174 79 202 236 363 283S519 504 319 582 134 744 363 748" />
            <path d="M372 85C189 94 215 230 370 274S525 489 328 570 157 714 370 720" />
            <path d="M365 100C201 112 228 224 375 266S533 473 337 555 179 684 375 690" />
            <path d="M358 115C214 126 240 218 381 257S542 459 344 542 203 656 381 662" />
            <path d="M350 131C229 143 252 212 387 249S549 444 353 529 226 625 387 633" />
            <path d="M344 146C243 159 266 205 393 239S554 430 362 515 250 596 393 605" />
          </g>
          <path d="M395 198C277 175 275 322 409 330M394 527C267 555 266 624 395 630" fill="none" stroke="currentColor" strokeWidth="23" opacity=".13" />
        </svg>
        <div className="event-cover-content">
          <div className="event-cover-top">
            <div className="event-cover-brand">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {eventLogo && <img src={eventLogo} alt="Logo acara" />}
              <p><b aria-hidden="true" /> Laporan pasca-acara</p>
            </div>
            <span>{event.startDate.slice(0, 4)}</span>
          </div>
          <div className="event-cover-title">
            <p className="event-doc-kicker">{documentLabel}</p>
            <h1>{event.name}</h1>
            <p className="event-cover-period">{period}<br />{event.location}</p>
          </div>
          {coverImage && (
            <div className={`event-cover-artwork event-cover-artwork--${t.coverFit ?? "cover"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={coverImage} alt="Key visual atau dokumentasi acara" />
            </div>
          )}
          <div className="event-cover-bottom">
            <div className="event-doc-recipient">
              <span className="event-cover-label">Disiapkan untuk</span>
              <strong>{sponsor.name}</strong>
              {sponsor.level && <span>{sponsor.level}</span>}
              {t.showContact && sponsor.contact && <span>PIC: {sponsor.contact}</span>}
            </div>
            <div className="event-cover-organizer"><span className="event-cover-label">Disusun oleh</span><strong>{event.organizer}</strong></div>
          </div>
        </div>
      </header>

      <div className="event-doc-body">
      <div className="event-doc-masthead"><strong>{event.name}</strong><span>Laporan sponsor / {sponsor.name}</span></div>
      <Section title="Ringkasan Eksekutif">
        {event.summary && <p className="event-doc-lead">{event.summary}</p>}
        <div className="event-doc-metrics">
          <Metric label="Komitmen terpenuhi" value={sum.total ? `${sum.done} / ${sum.total}` : "—"} />
          <Metric label="Pengunjung tercatat" value={fmt(event.visitorCount)} />
          <Metric label="Jangkauan tercatat" value={fmt(event.reach)} />
          <Metric label="Interaksi tercatat" value={fmt(event.engagement)} />
        </div>
        <dl className="event-doc-facts">
          <Fact label="Periode kegiatan" value={period} />
          <Fact label="Lokasi" value={event.location} />
          <Fact label="Penyelenggara" value={event.organizer} />
          <Fact label="Data diperbarui" value={formatLongDate(event.updatedAt.slice(0, 10))} />
        </dl>
      </Section>

      {(event.visitorCount !== undefined || event.audienceNote || !t.hideEmpty) && (
        <Section title="Profil Audiens">
          <dl className="event-doc-facts"><Fact label="Jumlah pengunjung" value={event.visitorCount === undefined ? "Belum dicatat" : `${fmt(event.visitorCount)} orang`} /></dl>
          {event.audienceNote ? <p className="event-doc-copy">{event.audienceNote}</p> : empty("Profil audiens belum dicatat.")}
        </Section>
      )}

      <Section title="Realisasi Komitmen Sponsor">
        {sum.total ? <>
          <div className="event-doc-progress">
            <div className="event-doc-progress-head"><strong>{Math.round(sum.done / sum.total * 100)}%</strong><span>komitmen terpenuhi atau terlampaui<br /><b>{sum.done} dari {sum.total} komitmen</b></span></div>
            <div className="event-doc-progress-bar" aria-hidden="true">
              {DELIVERABLE_STATUSES.map((s, i) => sum.counts[s] > 0 && <span key={s} style={{ flexGrow: sum.counts[s], backgroundColor: STATUS_TONES[i] }} />)}
            </div>
            <ul className="event-doc-statuses">
              {DELIVERABLE_STATUSES.map((s, i) => <li key={s}><i style={{ backgroundColor: STATUS_TONES[i] }} aria-hidden="true" /><b>{sum.counts[s]}</b> {s}</li>)}
            </ul>
          </div>
          {followUp > 0 && <p className="event-doc-follow-up">
            <strong>Perlu ditinjau:</strong> {followUp} komitmen berstatus sebagian atau tidak terpenuhi. Lihat catatan realisasi di bawah.
          </p>}
          <table className="event-doc-table">
            <thead><tr><th scope="col">No.</th><th scope="col">Komitmen & status</th><th scope="col">Realisasi & bukti</th></tr></thead>
            <tbody>{sponsor.deliverables.map((d, i) => (
              <tr key={d.id}><td>{String(i + 1).padStart(2, "0")}</td><td><strong>{d.promise}</strong><span className="event-doc-status" style={{ color: STATUS_TONES[DELIVERABLE_STATUSES.indexOf(d.status)] }}>{d.status}</span></td>
                <td>{d.realization || "Belum dicatat"}
                  {d.placement && <span className="event-doc-detail">Titik: {d.placement}</span>}
                  {d.reason && <span className="event-doc-detail">Catatan: {d.reason}</span>}
                  {reportLink(d.photoUrl) && <EvidenceLink url={d.photoUrl}>Bukti B{String(deliverableProof.findIndex((p) => p.key === `d-${d.id}`) + 1).padStart(2, "0")}</EvidenceLink>}
                </td></tr>
            ))}</tbody>
          </table>
        </> : empty("Belum ada komitmen yang dicatat untuk sponsor ini.")}
      </Section>

      {(sponsor.exposurePoints.length > 0 || photos.length > 0 || !t.hideEmpty) && (
        <Section title="Eksposur & Dokumentasi">
          {sponsor.exposurePoints.length > 0 && <ul className="event-doc-list">{sponsor.exposurePoints.map((p) =>
            <li key={p.id}><strong>{p.point}</strong>{p.note && <span className="event-doc-detail">{p.note}</span>}</li>
          )}</ul>}
          {photos.length > 0 ? <div className="event-doc-gallery">{photos.map((p, i) => <Proof key={p.key} url={p.url} caption={p.caption} number={i + 1} />)}</div> : empty("Belum ada foto bukti yang bisa ditampilkan.")}
        </Section>
      )}

      {(social || event.mediaCoverage.length > 0 || !t.hideEmpty) && (
        <Section title="Media & Performa Digital">
          {social ? <>
            <dl className="event-doc-facts">
              <Fact label="Pengikut sebelum" value={fmt(event.followersBefore)} /><Fact label="Pengikut sesudah" value={fmt(event.followersAfter)} />
              <Fact label="Perubahan pengikut" value={growth === undefined ? "—" : `${growth > 0 ? "+" : ""}${fmt(growth)}`} />
              <Fact label="Jangkauan / interaksi" value={`${fmt(event.reach)} / ${fmt(event.engagement)}`} />
            </dl>
            {event.socialNote && <p className="event-doc-copy">Sumber / konteks: {event.socialNote}</p>}
          </> : empty("Angka media sosial belum dicatat.")}
          {event.mediaCoverage.length > 0 && <ul className="event-doc-list">{event.mediaCoverage.map((m) =>
            <li key={m.id}><strong>{m.media}</strong>{m.title && <span className="event-doc-detail">{m.title}</span>}<EvidenceLink url={m.url}>Buka liputan</EvidenceLink></li>
          )}</ul>}
        </Section>
      )}

      {(sponsor.activities.length > 0 || !t.hideEmpty) && <Section title="Aktivasi Sponsor">
        {sponsor.activities.length ? <ul className="event-doc-list">{sponsor.activities.map((a) => <li key={a.id}><strong>{a.activity}</strong>{a.detail && <span className="event-doc-detail">{a.detail}</span>}</li>)}</ul> : empty("Belum ada aktivasi yang dicatat.")}
      </Section>}
      {(sponsor.testimonials.length > 0 || !t.hideEmpty) && <Section title="Testimoni">
        {sponsor.testimonials.length ? sponsor.testimonials.map((item) => <blockquote key={item.id}><p>“{item.quote}”</p><cite>{item.name}{item.role ? ` · ${item.role}` : ""}</cite></blockquote>) : empty("Belum ada testimoni yang dicatat.")}
      </Section>}
      <Section title="Penutup & Tindak Lanjut">
        <p className="event-doc-copy">{event.closingNote || `Terima kasih kepada ${sponsor.name} atas dukungannya pada ${event.name}. Kami terbuka untuk evaluasi bersama dan pembahasan kolaborasi berikutnya.`}</p>
      </Section>
      <footer className="event-doc-footer"><strong>{event.organizer}</strong><span>Dokumen ini disusun khusus untuk {sponsor.name}.</span></footer>
      </div>
    </article>
  );
}
