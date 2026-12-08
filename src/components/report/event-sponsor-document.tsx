"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import type { EventReportPhoto, EventReportTheme, EventSponsor, SponsorEvent } from "@/lib/types";
import { DELIVERABLE_STATUSES, attainment, deliverableSummary, isEventPhoto, isReportImage, photoSource, reportInk, reportLink, resolveReportTheme } from "@/lib/event-reports";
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

function PhotoAlbum({ title, code, photos }: { title: string; code: string; photos?: EventReportPhoto[] }) {
  const items = (photos ?? []).filter((photo) => isEventPhoto(photo.image));
  if (!items.length) return null;
  const rows = Array.from({ length: Math.ceil(items.length / 2) }, (_, index) => items.slice(index * 2, index * 2 + 2));
  return <Section title={title}>
    <div className="event-doc-album">
      {rows.map((row, rowIndex) => (
        <div className="event-doc-album-row" key={row[0].id}>
          {row.map((photo, index) => {
            const href = photoSource(photo.source);
            return <figure className="event-doc-album-photo" key={photo.id}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.image} alt={photo.caption} />
              <figcaption>
                <span className="event-proof-number">{code}{String(rowIndex * 2 + index + 1).padStart(2, "0")}</span>
                <div><strong>{photo.caption}</strong>
                  {photo.date && <span className="event-doc-detail">{formatLongDate(photo.date)}</span>}
                  {href && <a className="event-doc-detail" href={href} target="_blank" rel="noopener noreferrer">Buka sumber asli</a>}
                </div>
              </figcaption>
            </figure>;
          })}
        </div>
      ))}
    </div>
  </Section>;
}

const STATUS_TONES = ["#15785c", "#116398", "#b45309", "#58667b", "#b52b44"] as const;

const fmt = (value?: number) => value === undefined ? "—" : numberFmt.format(value);
const metricFmt = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });
const metricValue = (value?: number, unit?: string) => value === undefined ? "—" : `${metricFmt.format(value)}${unit ? ` ${unit}` : ""}`;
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
  const details = event.reportDetails;
  const metrics = details?.metrics ?? [];
  const days = [...(details?.days ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  const actions = sponsor.followUps ?? [];
  const openActions = actions.filter((action) => action.status !== "Selesai").length;
  const vars = { "--event-primary": t.primary, "--event-accent": t.accent, "--event-cover-ink": reportInk(t.primary), "--event-accent-ink": reportInk(t.accent) } as CSSProperties;
  return (
    <article className={`report-doc event-doc event-doc--${t.layout}`} style={vars}>
      <header className={`event-doc-cover${coverImage ? " event-doc-cover--artwork" : ""}`}>
        <div className="event-cover-content">
          <div className="event-cover-top">
            <div className="event-cover-brand">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {eventLogo && <img src={eventLogo} alt="Logo acara" />}
              <p>Dokumen pasca-acara</p>
            </div>
            <span>{event.startDate.slice(0, 4)}</span>
          </div>
          <div className="event-cover-title">
            <p className="event-doc-kicker">{documentLabel}</p>
            <h1 className={event.name.length > 138 ? "event-cover-title--compact" : event.name.length > 84 ? "event-cover-title--long" : undefined}>{event.name}</h1>
            <p className="event-cover-period"><span>{period}</span><span>{event.location}</span></p>
          </div>
          {coverImage ? (
            <div className={`event-cover-artwork event-cover-artwork--${t.coverFit ?? "cover"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={coverImage} alt="Key visual atau dokumentasi acara" />
            </div>
          ) : (
            <svg aria-hidden="true" className="event-cover-signature" viewBox="0 0 700 260" preserveAspectRatio="xMidYMid slice">
              <rect width="700" height="260" rx="5" fill="var(--event-primary)" />
              <g fill="none" stroke="var(--event-accent)" strokeWidth="1.6">
                {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => <circle key={i} cx="482" cy="250" r={56 + i * 22} />)}
              </g>
              <path fill="var(--event-accent)" d="M39 41h34v5H39zm0 15h17v5H39z" />
            </svg>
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
      <div className="event-doc-masthead"><strong>{event.name}</strong><span>{sponsor.name}</span></div>
      <div className="event-doc-intro"><p>Ikhtisar acara</p><strong>Hasil yang tercatat</strong></div>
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

      {(details?.objective || details?.outcome) && <Section title="Tujuan & Evaluasi Event">
        <div className="event-doc-narrative">
          {details.objective && <div><h3>Tujuan</h3><p className="event-doc-copy">{details.objective}</p></div>}
          {details.outcome && <div><h3>Hasil utama</h3><p className="event-doc-copy">{details.outcome}</p></div>}
        </div>
      </Section>}

      {(metrics.length > 0 || details?.methodology) && <Section title="Target vs Realisasi Event">
        {metrics.length > 0 && (
          <table className="event-doc-table event-doc-kpi">
            <thead><tr><th scope="col">Indikator / sumber</th><th scope="col">Target</th><th scope="col">Realisasi</th><th scope="col">Capaian</th></tr></thead>
            <tbody>{metrics.map((item) => {
              const ratio = attainment(item.target, item.actual);
              return <tr key={item.id}>
                <td><strong>{item.label}</strong>{item.source && <span className="event-doc-detail">Sumber: {item.source}</span>}</td>
                <td>{metricValue(item.target, item.unit)}</td><td>{metricValue(item.actual, item.unit)}</td>
                <td>{ratio === undefined ? "—" : <strong>{metricFmt.format(ratio)}%</strong>}</td>
              </tr>;
            })}</tbody>
          </table>
        )}
        {details?.methodology && <p className="event-doc-method"><strong>Cara ukur & batasan data</strong><span>{details.methodology}</span></p>}
      </Section>}

      {days.length > 0 && <Section title="Rekap per Hari">
        <div className="event-doc-timeline">
          {days.map((day) => <div className="event-doc-day" key={day.id}>
            <div><h3>{formatLongDate(day.date)}</h3>
              {day.visitors !== undefined && <p>{fmt(day.visitors)} pengunjung tercatat</p>}</div>
            {(day.programs || day.highlight) && <div>
              {day.programs && <p className="event-doc-copy"><strong>Program: </strong>{day.programs}</p>}
              {day.highlight && <p className="event-doc-copy"><strong>Sorotan: </strong>{day.highlight}</p>}
            </div>}
          </div>)}
        </div>
      </Section>}

      {(event.visitorCount !== undefined || event.audienceNote || !t.hideEmpty) && (
        <Section title="Profil Audiens">
          <dl className="event-doc-facts"><Fact label="Jumlah pengunjung" value={event.visitorCount === undefined ? "Belum dicatat" : `${fmt(event.visitorCount)} orang`} /></dl>
          {event.audienceNote ? <p className="event-doc-copy">{event.audienceNote}</p> : empty("Profil audiens belum dicatat.")}
        </Section>
      )}

      <PhotoAlbum title="Dokumentasi Kegiatan" code="K" photos={event.activityPhotos} />

      <div className="event-doc-divider"><span>Bagian kemitraan</span><strong>Hasil untuk {sponsor.name}</strong></div>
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

      <PhotoAlbum title="Bukti Cetak & Fisik Sponsor" code="C" photos={sponsor.printEvidence} />
      <PhotoAlbum title="Bukti Digital Sponsor" code="D" photos={sponsor.digitalEvidence} />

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
      {actions.length > 0 && <Section title="Tindak Lanjut Sponsor">
        <p className="event-doc-method"><strong>{openActions} belum selesai</strong><span>{actions.length - openActions} dari {actions.length} tindakan sudah selesai.</span></p>
        <table className="event-doc-table event-doc-actions">
          <thead><tr><th scope="col">Tindakan</th><th scope="col">PIC / tenggat</th><th scope="col">Status</th></tr></thead>
          <tbody>{actions.map((action) => <tr key={action.id}>
            <td><strong>{action.action}</strong>{action.note && <span className="event-doc-detail">{action.note}</span>}</td>
            <td>{action.owner || "—"}{action.dueDate && <span className="event-doc-detail">{formatLongDate(action.dueDate)}</span>}</td>
            <td>{action.status}</td>
          </tr>)}</tbody>
        </table>
      </Section>}
      <div className="event-doc-closing">
      <Section title={actions.length ? "Penutup" : "Penutup & Tindak Lanjut"}>
        <p className="event-doc-copy">{event.closingNote || `Terima kasih kepada ${sponsor.name} atas dukungannya pada ${event.name}. Kami terbuka untuk evaluasi bersama dan pembahasan kolaborasi berikutnya.`}</p>
      </Section>
      <footer className="event-doc-footer"><strong>{event.organizer}</strong><span>Dokumen ini disusun khusus untuk {sponsor.name}.</span></footer>
      </div>
      </div>
    </article>
  );
}
