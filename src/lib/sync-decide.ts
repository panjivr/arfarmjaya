export type SyncDecision = "push-local" | "adopt-server" | "conflict";
export type SyncInputs = {
  localStr: string;
  baseline: string;
  hasServerData: boolean;
  serverUpdatedAt: string | null;
  serverStr?: string;
  metaSyncedAt?: string;
  metaSig?: string;
  /** Tanda akuisisi terakhir yang tersimpan awet bersama data lokal (IndexedDB),
   *  bukan di sessionStorage per-tab. Tanpa ini, tab/sesi baru tidak bisa
   *  membedakan "saya sengaja menghapus" dari "cache saya usang". */
  durableAckSig?: string;
  durableAckUpdatedAt?: string;
  /** The acknowledged server snapshot could not be persisted on this device. */
  metaCacheFailed?: boolean;
  /** Local data is still exactly the factory seed (no real records entered). */
  localPristine?: boolean;
  localSig: string;
};

export function decideSync(i: SyncInputs): SyncDecision {
  const editedDuringLoad = i.localStr !== i.baseline;
  // "Kotor" juga dihitung dari tanda akuisisi yang awet: data lokal yang
  // berbeda dari snapshot terakhir yang diakui server adalah edit yang belum
  // terkirim — termasuk hapus — walau tab/sesi ini baru dibuka dan tidak
  // punya metadata sessionStorage sama sekali.
  const dirty = editedDuringLoad || Boolean(i.metaSig && i.localSig !== i.metaSig) ||
    Boolean(i.durableAckSig && i.localSig !== i.durableAckSig);
  // A previously populated server disappearing may mean the wrong database or
  // an outage/reset. Never silently seed it from a potentially stale device.
  if (!i.hasServerData) return i.metaSyncedAt ? "conflict" : "push-local";
  // A lost response or another tab may already have saved exactly this data.
  // Matching validated snapshots need no manual conflict reconciliation.
  if (i.serverStr === i.localStr) return "adopt-server";
  // A device still holding only the factory seed has no real work to protect:
  // the seed is reproducible from the app itself, so adopting the server can
  // never lose data. Without this, any incidental mutation before the first
  // successful sync traps a new device in a permanent conflict.
  if (i.localPristine) return "adopt-server";
  // An older durable cache is not an offline edit. Never upload it over the
  // newer acknowledged server snapshot after a quota failure and reload.
  if (i.metaCacheFailed && dirty) return "conflict";
  // Stempel akuisisi terakhir: sessionStorage dulu, tanda awet sebagai
  // cadangan bila tab/sesi baru belum punya metadata.
  const lastAckAt = i.metaSyncedAt ?? i.durableAckUpdatedAt;
  const unchanged = Boolean(i.serverUpdatedAt) && i.serverUpdatedAt === lastAckAt;
  if (dirty) return unchanged ? "push-local" : "conflict";
  // Record counts are not versions. Deleting records is also a legitimate edit.
  return "adopt-server";
}
